import { z } from "zod";

import { replayVariants, scenarios } from "./defense-replay";

const score = z.object({ alertIds: z.array(z.number()), matched: z.number(), falsePositives: z.number() });
export const replayEvidenceSchema = z.object({
  schemaVersion: z.literal(1),
  detectionVersion: z.string(),
  runId: z.string().uuid(),
  scenario: z.enum(scenarios),
  variant: z.enum(replayVariants),
  startedAt: z.string(),
  endedAt: z.string(),
  result: z.enum([
    "verified",
    "failed",
    "denied",
    "no-alert",
    "aborted",
    "unassessable",
    "expired",
    "rolled-back",
    "rollback-failed",
  ]),
  simulateMissingState: z.boolean(),
  simulateRollbackMissingState: z.boolean().optional(),
  playbookVersion: z.string().optional(),
  simulatedAssetState: z.string().optional(),
  responseReason: z.string().nullable().optional(),
  simulatedChanges: z.number().optional(),
  approvalDeadlineMs: z.number().nullable().optional(),
  approvalWindowMs: z.number().optional(),
  events: z.array(
    z.object({
      id: z.number(),
      signal: z.enum(["routine", "review", "incident"]),
      confidence: z.number(),
      offsetMs: z.number(),
      asset: z.string(),
    }),
  ),
  detection: z.record(z.string(), score),
  telemetry: z
    .object({
      expected: z.array(z.number()),
      received: z.number(),
      missing: z.array(z.number()),
      duplicates: z.array(z.number()),
      unexpected: z.array(z.number()),
      assessable: z.boolean(),
    })
    .optional(),
  deliveries: z.array(z.object({ eventId: z.number(), at: z.string() })).optional(),
  interventions: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("pause"), at: z.string() }),
        z.object({ kind: z.literal("resume"), at: z.string() }),
        z.object({ kind: z.literal("message"), at: z.string(), message: z.string().max(240) }),
      ]),
    )
    .optional(),
  actions: z.array(
    z.object({
      action: z.enum(["request", "approve", "deny", "expire", "rollback"]),
      state: z.enum([
        "ready",
        "pending",
        "verified",
        "denied",
        "failed",
        "no-alert",
        "expired",
        "rolled-back",
        "rollback-failed",
      ]),
      at: z.string(),
      target: z.string().nullable(),
      observedState: z.boolean().nullable(),
    }),
  ),
});

export type ReplayEvidence = z.infer<typeof replayEvidenceSchema>;
