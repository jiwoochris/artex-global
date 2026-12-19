export const scenarios = ["identity", "supplier", "recovery"] as const;
export type Scenario = (typeof scenarios)[number];
export const telemetryConditions = [
  "standard",
  "missing-signal",
  "duplicate-signal",
  "unexpected-signal",
  "reordered",
] as const;
export const replayVariants = [...telemetryConditions, "delayed"] as const;
export const telemetryVersion = "demo-telemetry-v1";
export type Variant = (typeof replayVariants)[number];
export const replayManifestEventIds = [1, 2, 3] as const;
export type Signal = "routine" | "review" | "incident";

export const scenarioAssets: Record<Scenario, string> = {
  identity: "demo-account-01",
  supplier: "demo-connector-01",
  recovery: "demo-service-01",
};

export interface ReplayEvent {
  id: number;
  signal: Signal;
  confidence: number;
  offsetMs: number;
  asset: string;
}

export function replayEvents(scenario: Scenario, variant: Variant): ReplayEvent[] {
  const asset = scenarioAssets[scenario];
  const events: ReplayEvent[] = [
    { id: 1, signal: "routine", confidence: 10, offsetMs: 0, asset },
    { id: 2, signal: "review", confidence: 60, offsetMs: 550, asset },
    { id: 3, signal: "incident", confidence: 95, offsetMs: variant === "delayed" ? 2300 : 1100, asset },
  ];
  switch (variant) {
    case "missing-signal":
      return events.slice(0, 2);
    case "duplicate-signal":
      return [...events, { ...events[2], offsetMs: 1450 }];
    case "unexpected-signal":
      return [...events, { ...events[0], id: 99, offsetMs: 1450 }];
    case "reordered":
      return [events[0], { ...events[2], offsetMs: 550 }, { ...events[1], offsetMs: 1100 }];
    default:
      return events;
  }
}

export function assessTelemetry(
  events: readonly Pick<ReplayEvent, "id">[],
  expected: readonly number[] = replayManifestEventIds,
) {
  const seen = new Set<number>();
  const duplicates = new Set<number>();
  const expectedIds = new Set(expected);
  for (const event of events) {
    if (seen.has(event.id)) duplicates.add(event.id);
    seen.add(event.id);
  }
  const missing = [...expectedIds].filter((id) => !seen.has(id));
  const unexpected = [...seen].filter((id) => !expectedIds.has(id));
  const assessable = missing.length === 0 && duplicates.size === 0 && unexpected.length === 0;
  return {
    expected: [...expectedIds],
    received: events.length,
    missing,
    duplicates: [...duplicates],
    unexpected,
    assessable,
  };
}

export function runTelemetryRegression() {
  return scenarios.flatMap((scenario) =>
    telemetryConditions.map((condition) => {
      const result = assessTelemetry(replayEvents(scenario, condition));
      const expected = {
        received:
          condition === "missing-signal"
            ? 2
            : condition === "duplicate-signal" || condition === "unexpected-signal"
              ? 4
              : 3,
        missing: condition === "missing-signal" ? [3] : [],
        duplicates: condition === "duplicate-signal" ? [3] : [],
        unexpected: condition === "unexpected-signal" ? [99] : [],
        assessable: condition === "standard" || condition === "reordered",
      };
      const passed =
        result.received === expected.received &&
        result.assessable === expected.assessable &&
        (["missing", "duplicates", "unexpected"] as const).every(
          (kind) =>
            result[kind].length === expected[kind].length &&
            result[kind].every((id, index) => id === expected[kind][index]),
        );
      return { scenario, condition, expected, result, passed };
    }),
  );
}

export function compareDetections(events: readonly ReplayEvent[]) {
  return {
    baseline: events.filter((event) => event.confidence >= 50 && event.offsetMs <= 1500),
    candidate: events.filter((event) => event.confidence >= 90),
  };
}

export type ResponseState =
  | "ready"
  | "pending"
  | "verified"
  | "denied"
  | "expired"
  | "rolled-back"
  | "rollback-failed"
  | "failed"
  | "no-alert";
export type ResponseAction = "request" | "approve" | "deny" | "expire" | "rollback";

export function transitionResponse(
  state: ResponseState,
  action: ResponseAction,
  hasAlert: boolean,
  observed: boolean,
): ResponseState {
  if (state === "ready" && action === "request") return hasAlert ? "pending" : "no-alert";
  if (state !== "pending") return state;
  if (action === "deny") return "denied";
  if (action === "approve") return observed ? "verified" : "failed";
  return state;
}

export const detectionVersion = "demo-detection-v1";

export function scoreDetections(events: readonly ReplayEvent[]) {
  const detections = compareDetections(events);
  return Object.fromEntries(
    (["baseline", "candidate"] as const).map((rule) => {
      const alerts = detections[rule];
      return [
        rule,
        {
          alertIds: alerts.map((event) => event.id),
          matched: alerts.filter((event) => event.signal === "incident").length,
          falsePositives: alerts.filter((event) => event.signal !== "incident").length,
        },
      ];
    }),
  );
}

export const detectionConditions = ["standard", "delayed", "benign-only"] as const;

export function runRegressionPack() {
  return scenarios.flatMap((scenario) =>
    detectionConditions.map((condition) => {
      const fullReplay = replayEvents(scenario, condition === "delayed" ? "delayed" : "standard");
      const events =
        condition === "benign-only" ? fullReplay.filter((event) => event.signal !== "incident") : fullReplay;
      const expectedAlertIds = condition === "benign-only" ? [] : [3];
      const { candidate } = scoreDetections(events);
      return {
        scenario,
        condition,
        expectedAlertIds,
        candidateAlertIds: candidate.alertIds,
        passed:
          candidate.alertIds.length === expectedAlertIds.length &&
          candidate.alertIds.every((id, index) => id === expectedAlertIds[index]),
      };
    }),
  );
}
