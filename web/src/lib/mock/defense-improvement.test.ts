import { describe, expect, it } from "vitest";

import { buildClosureReport, isPassingRetest, summarizeEvidence } from "./defense-improvement";

const task = {
  runId: "original",
  scenario: "identity",
  variant: "delayed",
  createdAt: "2026-12-11T00:00:00Z",
} as const;
const passing = {
  runId: "follow-up",
  scenario: "identity",
  variant: "delayed",
  startedAt: "2026-12-11T00:01:00Z",
  endedAt: "2026-12-11T00:02:00Z",
  result: "verified",
  events: [{ signal: "incident" }],
  detection: { candidate: { matched: 1, falsePositives: 0 } },
  actions: [{ action: "approve", observedState: true, target: "demo-account-01" }],
} as const;

describe("improvement task retests", () => {
  it("requires a separate, later run of the same scenario and replay condition", () => {
    expect(isPassingRetest(task, passing)).toBe(true);
    expect(isPassingRetest(task, { ...passing, runId: task.runId })).toBe(false);
    expect(isPassingRetest(task, { ...passing, startedAt: task.createdAt })).toBe(false);
    expect(isPassingRetest(task, { ...passing, scenario: "supplier" })).toBe(false);
    expect(isPassingRetest(task, { ...passing, variant: "standard" })).toBe(false);
  });

  it("rejects false positives, missing incidents, and unverified or mismatched actions", () => {
    expect(isPassingRetest(task, { ...passing, detection: { candidate: { matched: 1, falsePositives: 1 } } })).toBe(
      false,
    );
    expect(isPassingRetest(task, { ...passing, events: [] })).toBe(false);
    expect(isPassingRetest(task, { ...passing, actions: [{ ...passing.actions[0], observedState: false }] })).toBe(
      false,
    );
    expect(
      isPassingRetest(task, { ...passing, actions: [{ ...passing.actions[0], target: "demo-connector-01" }] }),
    ).toBe(false);
  });
});

describe("closure reporting", () => {
  it("preserves both run summaries and discloses the changed simulated fault setting", () => {
    const evidence = summarizeEvidence({ ...passing, detectionVersion: "v1", simulateMissingState: false });
    const report = buildClosureReport({
      ...task,
      title: "Verify response",
      owner: "Instructor",
      due: "2026-12-18",
      sourceResult: "failed",
      sourceFault: true,
      sourceEvidence: {
        ...evidence,
        runId: task.runId,
        result: "failed",
        observedState: false,
        simulateMissingState: true,
      },
      closure: { runId: passing.runId, at: passing.endedAt, fault: false, evidence },
    });
    expect(report.source.evidence?.observedState).toBe(false);
    expect(report.retest.evidence?.approvedTarget).toBe("demo-account-01");
    expect(report.conditions).toEqual({ simulatedFaultSettingChanged: true, evidenceComplete: true });
  });

  it("keeps legacy closure IDs and represents unavailable evidence as null", () => {
    const report = buildClosureReport({
      ...task,
      title: "Legacy task",
      owner: "Instructor",
      due: "2026-12-18",
      sourceResult: "failed",
      sourceFault: false,
      closure: { runId: passing.runId, at: passing.endedAt, fault: false },
    });
    expect(report.source).toMatchObject({ runId: task.runId, evidence: null });
    expect(report.retest).toMatchObject({ runId: passing.runId, evidence: null });
    expect(report.conditions.evidenceComplete).toBe(false);
  });
});
