import { describe, expect, it } from "vitest";

import type { ReplayEvidence } from "./defense-evidence-schema";
import { verifyImportedEvidence } from "./defense-evidence-verification";
import { playbookVersion } from "./defense-playbook";
import { assessTelemetry, detectionVersion, replayEvents, scoreDetections } from "./defense-replay";

const events = replayEvents("identity", "standard");
const telemetry = assessTelemetry(events);
const requestAt = "2026-12-11T00:00:02.000Z";
const good: ReplayEvidence = {
  schemaVersion: 1,
  runId: "94718447-be7f-4119-8ec1-46ba19f9f38f",
  scenario: "identity",
  variant: "standard",
  startedAt: "2026-12-11T00:00:00.000Z",
  endedAt: "2026-12-11T00:00:04.000Z",
  detectionVersion,
  playbookVersion,
  result: "verified",
  simulateMissingState: false,
  events,
  detection: scoreDetections(events),
  telemetry,
  simulatedAssetState: "protected",
  simulatedChanges: 1,
  approvalWindowMs: 5000,
  approvalDeadlineMs: Date.parse(requestAt) + 5000,
  responseReason: "verified",
  actions: [
    { action: "request", at: requestAt, target: "demo-account-01", observedState: null, state: "pending" },
    {
      action: "approve",
      at: "2026-12-11T00:00:03.000Z",
      target: "demo-account-01",
      observedState: true,
      state: "verified",
    },
  ],
};

describe("imported defensive evidence", () => {
  it("checks scores and playbook state, while marking older versions as limited", () => {
    expect(verifyImportedEvidence(good)).toEqual({ status: "verified", issues: [] });
    expect(verifyImportedEvidence({ ...good, playbookVersion: "previous" })).toEqual({
      status: "version-limited",
      issues: [],
    });
  });

  it("rejects inconsistent events or metrics, including current scores in a legacy response record", () => {
    expect(verifyImportedEvidence({ ...good, playbookVersion: "previous", detection: {} })).toEqual({
      status: "mismatch",
      issues: ["detection"],
    });
    expect(
      verifyImportedEvidence({ ...good, events: [{ ...events[0], asset: "other" }, ...events.slice(1)] }).issues,
    ).toContain("events");
    expect(verifyImportedEvidence({ ...good, telemetry: { ...telemetry, received: 99 } }).issues).toContain(
      "telemetry",
    );
  });

  it("rejects missing approval, stale approval and false claims about the final state", () => {
    expect(verifyImportedEvidence({ ...good, actions: good.actions.slice(1) }).issues).toContain("response");
    expect(
      verifyImportedEvidence({
        ...good,
        endedAt: "2026-12-11T00:00:10.000Z",
        actions: [good.actions[0], { ...good.actions[1], at: "2026-12-11T00:00:08.000Z" }],
      }).issues,
    ).toContain("response");
    expect(verifyImportedEvidence({ ...good, simulatedChanges: 0 }).issues).toContain("response");
  });
});
