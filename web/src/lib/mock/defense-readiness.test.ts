import { describe, expect, it } from "vitest";

import { buildDefenseReadiness, formatDefenseReadiness } from "./defense-readiness";
import { runRegressionPack, runTelemetryRegression } from "./defense-replay";

describe("defensive regression readiness", () => {
  it("uses the same complete simulation suites for the browser and CI", () => {
    const report = buildDefenseReadiness();
    expect(report.verdict).toBe("passed");
    expect(report.detection).toMatchObject({ passed: 9, expected: 9, complete: true });
    expect(report.response).toMatchObject({ passed: 33, expected: 33, complete: true });
    expect(report.telemetry).toMatchObject({ passed: 15, expected: 15, complete: true });
  });

  it("rejects missing and duplicate scenario conditions even if all supplied results pass", () => {
    const checks = runRegressionPack();
    expect(buildDefenseReadiness(checks.slice(1)).verdict).toBe("failed");
    expect(buildDefenseReadiness([checks[1], ...checks.slice(1)]).detection.complete).toBe(false);
  });

  it("fails the overall verdict when a telemetry check is missing", () => {
    const report = buildDefenseReadiness(undefined, undefined, runTelemetryRegression().slice(1));
    expect(report.verdict).toBe("failed");
    expect(report.telemetry.complete).toBe(false);
    expect(formatDefenseReadiness(report)).toContain("telemetry: suite coverage is incomplete");
  });

  it("reports the expected and observed result of a failing check", () => {
    const checks = runRegressionPack();
    const report = buildDefenseReadiness([{ ...checks[0], passed: false, candidateAlertIds: [] }, ...checks.slice(1)]);
    expect(report.verdict).toBe("failed");
    expect(formatDefenseReadiness(report)).toContain("identity / standard: expected `[3]`, observed `[]`");
  });
});
