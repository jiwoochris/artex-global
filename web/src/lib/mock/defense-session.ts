import { z } from "zod";

import { replayEvidenceSchema } from "./defense-evidence-schema";
import { defaultApprovalWindowMs, playbookVersion } from "./defense-playbook";
import { detectionVersion } from "./defense-replay";

const evidence = replayEvidenceSchema.shape;
const checkpointSchema = z.object({
  version: z.literal(1),
  detectionVersion: z.literal(detectionVersion),
  playbookVersion: z.literal(playbookVersion),
  scenario: evidence.scenario,
  variant: evidence.variant,
  degraded: z.boolean(),
  rollbackFault: z.boolean(),
  approvalWindowMs: z.union([z.literal(5000), z.literal(defaultApprovalWindowMs)]),
  run: z.object({
    id: evidence.runId,
    startedAt: z.iso.datetime(),
    events: evidence.events.min(1).max(100),
    actions: evidence.actions,
    interventions: evidence.interventions.unwrap(),
    delivered: evidence.deliveries.unwrap(),
    elapsedMs: z.number().nonnegative(),
    resumedAt: z.number().nullable(),
    execution: z.object({
      state: evidence.actions.element.shape.state,
      assetState: z.enum(["initial", "protected", "isolated", "restored"]),
      changes: z.number().int().min(0).max(2),
      approvalDeadlineMs: z.number().nullable(),
      reason: z
        .enum([
          "no-alert",
          "approval-pending",
          "approval-denied",
          "approval-expired",
          "target-mismatch",
          "rollback-target-mismatch",
          "rollback-state-not-observed",
          "rollback-verified",
          "state-not-observed",
          "verified",
        ])
        .nullable(),
    }),
  }),
});

export type DefenseCheckpoint = z.infer<typeof checkpointSchema>;

export function restoreDefenseCheckpoint(raw: string | null): DefenseCheckpoint | null {
  if (!raw) return null;
  try {
    const result = checkpointSchema.safeParse(JSON.parse(raw));
    if (!result.success) return null;
    const checkpoint = result.data;
    const { run } = checkpoint;
    const { state, approvalDeadlineMs } = run.execution;
    if (
      run.delivered.length > run.events.length ||
      run.delivered.some((delivery, index) => delivery.eventId !== run.events[index].id) ||
      (state === "pending" && (approvalDeadlineMs === null || run.delivered.length !== run.events.length)) ||
      (run.actions.at(-1)?.state ?? "ready") !== state
    )
      return null;

    // Reload pauses undelivered events. The approval deadline is wall-clock time and is preserved.
    return { ...checkpoint, run: { ...run, resumedAt: null } };
  } catch {
    return null;
  }
}
