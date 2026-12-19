import {
  type ResponseAction,
  type ResponseState,
  type Scenario,
  scenarioAssets,
  scenarios,
  transitionResponse,
} from "./defense-replay";

export const playbookVersion = "demo-response-v3";

const desiredStates = {
  identity: "protected",
  supplier: "isolated",
  recovery: "restored",
} as const;

type AssetState = "initial" | (typeof desiredStates)[Scenario];

interface Exercise {
  scenario: Scenario;
  alertAsset: string | null;
  requestedAsset: string | null;
  action: ResponseAction;
  omitStateChange?: boolean;
  nowMs: number;
  approvalWindowMs?: number;
}

export interface PlaybookExecution {
  state: ResponseState;
  assetState: AssetState;
  changes: number;
  approvalDeadlineMs: number | null;
  reason:
    | "no-alert"
    | "approval-pending"
    | "approval-denied"
    | "approval-expired"
    | "target-mismatch"
    | "rollback-target-mismatch"
    | "rollback-state-not-observed"
    | "rollback-verified"
    | "state-not-observed"
    | "verified"
    | null;
}

export const defaultApprovalWindowMs = 30_000;
export const initialExecution: PlaybookExecution = {
  state: "ready",
  assetState: "initial",
  changes: 0,
  approvalDeadlineMs: null,
  reason: null,
};

export function advancePlaybook(previous: PlaybookExecution, exercise: Exercise): PlaybookExecution {
  const { action, alertAsset, requestedAsset, scenario, omitStateChange, nowMs } = exercise;
  const hasAlert = alertAsset !== null;
  const expectedAsset = scenarioAssets[scenario];
  const expectedState = desiredStates[scenario];
  if (action === "rollback") {
    if (previous.state !== "verified") return previous;
    if (requestedAsset !== expectedAsset || alertAsset !== expectedAsset) {
      return { ...previous, state: "rollback-failed", reason: "rollback-target-mismatch" };
    }
    if (omitStateChange) {
      return { ...previous, state: "rollback-failed", reason: "rollback-state-not-observed" };
    }
    return {
      ...previous,
      state: "rolled-back",
      assetState: "initial",
      changes: previous.changes + 1,
      reason: "rollback-verified",
    };
  }
  if (previous.state === "ready" && action === "request") {
    return {
      ...previous,
      state: transitionResponse(previous.state, action, hasAlert, false),
      reason: hasAlert ? "approval-pending" : "no-alert",
      approvalDeadlineMs: hasAlert ? nowMs + (exercise.approvalWindowMs ?? defaultApprovalWindowMs) : null,
    };
  }
  if (previous.state !== "pending") return previous;
  if (previous.approvalDeadlineMs !== null && nowMs >= previous.approvalDeadlineMs) {
    return { ...previous, state: "expired", reason: "approval-expired" };
  }
  if (action === "request" || action === "expire") return previous;
  if (action === "deny") {
    return { ...previous, state: "denied", reason: "approval-denied" };
  }

  if (alertAsset !== expectedAsset || requestedAsset !== expectedAsset) {
    return { ...previous, state: "failed", reason: "target-mismatch" };
  }

  const assetState = omitStateChange ? previous.assetState : expectedState;
  const verified = assetState === expectedState;
  return {
    ...previous,
    state: transitionResponse(previous.state, action, hasAlert, verified),
    assetState,
    changes: previous.changes + Number(assetState !== previous.assetState),
    reason: verified ? "verified" : "state-not-observed",
  };
}

export const playbookCases = [
  "success",
  "missing-state",
  "wrong-target",
  "duplicate",
  "denied",
  "no-alert",
  "expired",
  "rollback",
  "rollback-duplicate",
  "rollback-wrong-target",
  "rollback-missing-state",
] as const;
type PlaybookCase = (typeof playbookCases)[number];

export function runPlaybookRegression() {
  const expected: Record<PlaybookCase, { state: ResponseState; changes: number; reason: PlaybookExecution["reason"] }> =
    {
      success: { state: "verified", changes: 1, reason: "verified" },
      "missing-state": { state: "failed", changes: 0, reason: "state-not-observed" },
      "wrong-target": { state: "failed", changes: 0, reason: "target-mismatch" },
      duplicate: { state: "verified", changes: 1, reason: "verified" },
      expired: { state: "expired", changes: 0, reason: "approval-expired" },
      rollback: { state: "rolled-back", changes: 2, reason: "rollback-verified" },
      "rollback-duplicate": { state: "rolled-back", changes: 2, reason: "rollback-verified" },
      "rollback-wrong-target": { state: "rollback-failed", changes: 1, reason: "rollback-target-mismatch" },
      "rollback-missing-state": { state: "rollback-failed", changes: 1, reason: "rollback-state-not-observed" },
      denied: { state: "denied", changes: 0, reason: "approval-denied" },
      "no-alert": { state: "no-alert", changes: 0, reason: "no-alert" },
    };
  return scenarios.flatMap((scenario) =>
    playbookCases.map((condition) => {
      const asset = scenarioAssets[scenario];
      const exercise: Exercise = {
        scenario,
        alertAsset: condition === "no-alert" ? null : asset,
        requestedAsset: condition === "wrong-target" ? "demo-unrelated-asset" : asset,
        action: condition === "denied" ? "deny" : "approve",
        omitStateChange: condition === "missing-state",
        nowMs: condition === "expired" ? defaultApprovalWindowMs : 1000,
      };
      let result = advancePlaybook(initialExecution, { ...exercise, action: "request", nowMs: 0 });
      result = advancePlaybook(result, exercise);
      if (condition === "duplicate") result = advancePlaybook(result, exercise);
      if (condition.startsWith("rollback")) {
        const rollback: Exercise = {
          ...exercise,
          action: "rollback",
          requestedAsset: condition === "rollback-wrong-target" ? "demo-unrelated-asset" : asset,
          omitStateChange: condition === "rollback-missing-state",
        };
        result = advancePlaybook(result, rollback);
        if (condition === "rollback-duplicate") result = advancePlaybook(result, rollback);
      }
      const target = expected[condition];
      const expectedAssetState =
        target.state === "verified" || target.state === "rollback-failed" ? desiredStates[scenario] : "initial";
      return {
        scenario,
        condition,
        result,
        expected: target,
        passed:
          result.state === target.state &&
          result.changes === target.changes &&
          result.reason === target.reason &&
          result.assetState === expectedAssetState,
      };
    }),
  );
}
