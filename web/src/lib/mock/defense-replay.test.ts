import { describe, expect, it } from "vitest";

import {
  assessTelemetry,
  compareDetections,
  replayEvents,
  runRegressionPack,
  transitionResponse,
} from "./defense-replay";

describe("defense replay", () => {
  it("detects a delayed incident without matching the benign control", () => {
    const events = replayEvents("identity", "delayed");
    expect(events).toEqual(replayEvents("identity", "delayed"));
    const { baseline, candidate } = compareDetections(events);
    expect(baseline.map((event) => event.signal)).toEqual(["review"]);
    expect(candidate.map((event) => event.signal)).toEqual(["incident"]);
  });

  it("covers all scenarios with standard, delayed, and benign-only conditions", () => {
    const checks = runRegressionPack();
    expect(checks).toHaveLength(9);
    expect(checks.every((item) => item.passed)).toBe(true);
    expect(checks.filter((item) => item.condition === "benign-only").map((item) => item.candidateAlertIds)).toEqual([
      [],
      [],
      [],
    ]);
  });

  it("requires an alert and approval, and distinguishes denial from failed verification", () => {
    expect(transitionResponse("ready", "request", false, false)).toBe("no-alert");
    expect(transitionResponse("ready", "approve", true, true)).toBe("ready");
    expect(transitionResponse("ready", "request", true, false)).toBe("pending");
    expect(transitionResponse("pending", "deny", true, true)).toBe("denied");
    expect(transitionResponse("denied", "approve", true, true)).toBe("denied");
    expect(transitionResponse("pending", "approve", true, false)).toBe("failed");
    expect(transitionResponse("pending", "approve", true, true)).toBe("verified");
  });
});

describe("replay telemetry quality", () => {
  it("distinguishes a missing incident from a delayed but complete replay", () => {
    expect(assessTelemetry(replayEvents("identity", "missing-signal"))).toEqual({
      expected: [1, 2, 3],
      received: 2,
      missing: [3],
      duplicates: [],
      unexpected: [],
      assessable: false,
    });
    expect(assessTelemetry(replayEvents("identity", "delayed")).assessable).toBe(true);
  });

  it("rejects duplicate or unplanned event IDs without depending on arrival order", () => {
    expect(assessTelemetry([{ id: 3 }, { id: 1 }, { id: 2 }]).assessable).toBe(true);
    expect(assessTelemetry([{ id: 1 }, { id: 1 }, { id: 2 }, { id: 4 }])).toMatchObject({
      missing: [3],
      duplicates: [1],
      unexpected: [4],
      assessable: false,
    });
  });
});
