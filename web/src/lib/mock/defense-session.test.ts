import { describe, expect, it } from "vitest";

import { initialExecution, playbookVersion } from "./defense-playbook";
import { detectionVersion, replayEvents } from "./defense-replay";
import { type DefenseCheckpoint, restoreDefenseCheckpoint } from "./defense-session";

const startedAt = "2026-12-11T00:00:00.000Z";
const checkpoint: DefenseCheckpoint = {
  version: 1,
  detectionVersion,
  playbookVersion,
  scenario: "identity",
  variant: "delayed",
  degraded: false,
  rollbackFault: false,
  approvalWindowMs: 5000,
  run: {
    id: "8d847951-4e51-441d-9467-2c9f22eacf0c",
    startedAt,
    events: replayEvents("identity", "delayed"),
    actions: [],
    interventions: [{ kind: "message", at: startedAt, message: "Review account context" }],
    delivered: [{ eventId: 1, at: startedAt }],
    elapsedMs: 200,
    resumedAt: 100,
    execution: initialExecution,
  },
};

describe("defense session checkpoints", () => {
  it("restores delivered events and interventions with the replay paused", () => {
    const restored = restoreDefenseCheckpoint(JSON.stringify(checkpoint));
    expect(restored?.run).toMatchObject({
      delivered: checkpoint.run.delivered,
      interventions: checkpoint.run.interventions,
      elapsedMs: 200,
      resumedAt: null,
    });
  });

  it("keeps the original approval deadline for a restored pending request", () => {
    const run: DefenseCheckpoint["run"] = {
      ...checkpoint.run,
      delivered: checkpoint.run.events.map((event) => ({ eventId: event.id, at: startedAt })),
      actions: [{ action: "request", state: "pending", at: startedAt, target: "demo-account-01", observedState: null }],
      execution: { ...initialExecution, state: "pending", reason: "approval-pending", approvalDeadlineMs: 12345 },
    };
    const restored = restoreDefenseCheckpoint(JSON.stringify({ ...checkpoint, run }));
    expect(restored?.run.execution).toMatchObject({ state: "pending", approvalDeadlineMs: 12345 });
    expect(restoreDefenseCheckpoint(JSON.stringify({ ...checkpoint, run: { ...run, delivered: [] } }))).toBeNull();
  });

  it("rejects incompatible versions, malformed data, and mismatched deliveries", () => {
    expect(restoreDefenseCheckpoint("{")).toBeNull();
    expect(restoreDefenseCheckpoint(JSON.stringify({ ...checkpoint, playbookVersion: "old" }))).toBeNull();
    expect(
      restoreDefenseCheckpoint(
        JSON.stringify({
          ...checkpoint,
          run: { ...checkpoint.run, delivered: [{ eventId: 3, at: startedAt }] },
        }),
      ),
    ).toBeNull();
  });
});
