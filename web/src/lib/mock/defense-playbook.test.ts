import { describe, expect, it } from "vitest";

import { advancePlaybook, initialExecution, runPlaybookRegression } from "./defense-playbook";

describe("mock defensive playbooks", () => {
  it("verifies all response contracts across the three scenarios", () => {
    const checks = runPlaybookRegression();
    expect(checks).toHaveLength(33);
    expect(checks.filter((check) => !check.passed)).toEqual([]);
    expect(checks.filter((check) => check.condition === "success").map((check) => check.result.assetState)).toEqual([
      "protected",
      "isolated",
      "restored",
    ]);
  });

  it("requires an alert, matching target, and approval before changing state", () => {
    const input = {
      scenario: "supplier",
      alertAsset: "demo-connector-01",
      requestedAsset: "demo-connector-01",
      action: "approve",
      nowMs: 1000,
    } as const;
    expect(advancePlaybook(initialExecution, input)).toBe(initialExecution);
    const pending = advancePlaybook(initialExecution, { ...input, action: "request" });
    expect(advancePlaybook(pending, { ...input, alertAsset: null })).toMatchObject({
      state: "failed",
      reason: "target-mismatch",
      assetState: "initial",
      changes: 0,
    });
    const verified = advancePlaybook(pending, input);
    expect(verified).toMatchObject({ state: "verified", assetState: "isolated", changes: 1 });
    expect(advancePlaybook(verified, input)).toBe(verified);
  });
  it("rejects approval at the deadline and ignores a premature expiry tick", () => {
    const request = {
      scenario: "identity",
      alertAsset: "demo-account-01",
      requestedAsset: "demo-account-01",
      action: "request",
      nowMs: 1000,
      approvalWindowMs: 5000,
    } as const;
    const pending = advancePlaybook(initialExecution, request);
    expect(pending.approvalDeadlineMs).toBe(6000);
    expect(advancePlaybook(pending, { ...request, action: "expire", nowMs: 5999 })).toBe(pending);
    expect(advancePlaybook(pending, { ...request, action: "approve", nowMs: 5999 }).state).toBe("verified");
    expect(advancePlaybook(pending, { ...request, action: "approve", nowMs: 6000 })).toMatchObject({
      state: "expired",
      reason: "approval-expired",
      changes: 0,
      assetState: "initial",
    });
  });
});
