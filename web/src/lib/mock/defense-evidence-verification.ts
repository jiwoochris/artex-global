import type { ReplayEvidence } from "./defense-evidence-schema";
import { advancePlaybook, defaultApprovalWindowMs, initialExecution, playbookVersion } from "./defense-playbook";
import { assessTelemetry, detectionVersion, replayEvents, scenarioAssets, scoreDetections } from "./defense-replay";

export type EvidenceIssue = "time" | "events" | "detection" | "telemetry" | "response";

function sameIds(left: readonly number[], right: readonly number[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

export function verifyImportedEvidence(record: ReplayEvidence) {
  const issues: EvidenceIssue[] = [];
  const start = Date.parse(record.startedAt);
  const end = Date.parse(record.endedAt);
  const timestamps = [
    ...(record.deliveries ?? []).map((entry) => entry.at),
    ...(record.interventions ?? []).map((entry) => entry.at),
    ...record.actions.map((entry) => entry.at),
  ];
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end < start ||
    timestamps.some((at) => !(Date.parse(at) >= start && Date.parse(at) <= end))
  )
    issues.push("time");

  if (
    record.deliveries &&
    (record.deliveries.length !== record.events.length ||
      record.deliveries.some((item, index) => item.eventId !== record.events[index].id))
  )
    issues.push("events");

  const checksDetection = record.detectionVersion === detectionVersion;
  const checksResponse = record.playbookVersion === playbookVersion;
  if (checksDetection) {
    const fixture = replayEvents(record.scenario, record.variant);
    if (
      (record.result !== "aborted" && fixture.length !== record.events.length) ||
      record.events.some((item, index) => {
        const expected = fixture[index];
        return (
          !expected ||
          item.id !== expected.id ||
          item.signal !== expected.signal ||
          item.asset !== expected.asset ||
          item.confidence !== expected.confidence ||
          item.offsetMs !== expected.offsetMs
        );
      })
    ) {
      if (!issues.includes("events")) issues.push("events");
    }
    const scores = record.result === "unassessable" ? {} : scoreDetections(record.events);
    if (
      Object.keys(scores).length !== Object.keys(record.detection).length ||
      Object.entries(scores).some(([rule, expected]) => {
        const actual = record.detection[rule];
        return (
          !actual ||
          actual.matched !== expected.matched ||
          actual.falsePositives !== expected.falsePositives ||
          !sameIds(actual.alertIds, expected.alertIds)
        );
      })
    )
      issues.push("detection");

    const telemetry = assessTelemetry(record.events);
    if (
      (record.result === "unassessable" && telemetry.assessable) ||
      (record.result !== "unassessable" && record.result !== "aborted" && !telemetry.assessable) ||
      (record.telemetry &&
        (record.telemetry.received !== telemetry.received ||
          record.telemetry.assessable !== telemetry.assessable ||
          (["expected", "missing", "duplicates", "unexpected"] as const).some(
            (key) => !sameIds(record.telemetry?.[key] ?? [], telemetry[key]),
          )))
    )
      issues.push("telemetry");
  }

  // A local re-execution checks consistency. It does not establish who created the file.
  if (checksDetection && checksResponse) {
    const target = scoreDetections(record.events).candidate.alertIds.length ? scenarioAssets[record.scenario] : null;
    let state = initialExecution;
    let lastActionAt = start;
    let actionMismatch = false;
    for (const action of record.actions) {
      const actionAt = Date.parse(action.at);
      const windowMs = record.approvalWindowMs ?? defaultApprovalWindowMs;
      const explicitRequestAt = record.approvalDeadlineMs == null ? actionAt : record.approvalDeadlineMs - windowMs;
      // Older exports sampled the request timestamp just after calculating the deadline.
      const nowMs =
        action.action === "request" && explicitRequestAt <= actionAt && actionAt - explicitRequestAt <= 25
          ? explicitRequestAt
          : actionAt;
      const next = advancePlaybook(state, {
        scenario: record.scenario,
        alertAsset: target,
        requestedAsset: action.target,
        action: action.action,
        omitStateChange:
          action.action === "rollback" ? record.simulateRollbackMissingState : record.simulateMissingState,
        approvalWindowMs: record.approvalWindowMs,
        nowMs,
      });
      const observed =
        action.action === "approve"
          ? next.state === "verified"
          : action.action === "rollback"
            ? next.state === "rolled-back"
            : null;
      if (
        actionAt < lastActionAt ||
        action.target !== target ||
        next === state ||
        action.state !== next.state ||
        observed !== action.observedState
      )
        actionMismatch = true;
      lastActionAt = actionAt;
      state = next;
    }
    const finalMatches =
      record.result === "aborted"
        ? state.state === "ready" || state.state === "pending"
        : record.result === "unassessable"
          ? state.state === "ready"
          : record.result === state.state;
    // Newer evidence includes these state fields. Older files can omit them.
    if (
      actionMismatch ||
      !finalMatches ||
      (record.simulatedAssetState !== undefined && record.simulatedAssetState !== state.assetState) ||
      (record.simulatedChanges !== undefined && record.simulatedChanges !== state.changes) ||
      (record.responseReason !== undefined && record.responseReason !== state.reason) ||
      (record.approvalDeadlineMs !== undefined && record.approvalDeadlineMs !== state.approvalDeadlineMs)
    )
      issues.push("response");
  }

  return {
    issues,
    status: issues.length
      ? ("mismatch" as const)
      : checksDetection && checksResponse
        ? ("verified" as const)
        : ("version-limited" as const),
  };
}
