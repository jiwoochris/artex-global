import { type Scenario, scenarioAssets, type Variant } from "./defense-replay";

export interface ImprovementSource {
  runId: string;
  scenario: Scenario;
  variant: Variant;
  createdAt: string;
}

interface RetestEvidence {
  runId: string;
  scenario: Scenario;
  variant: Variant;
  startedAt: string;
  endedAt: string;
  result: string;
  events: readonly { signal: string }[];
  detection: Record<string, { matched: number; falsePositives: number }>;
  actions: readonly { action: string; observedState: boolean | null; target: string | null }[];
}

export function isPassingRetest(task: ImprovementSource, evidence: RetestEvidence) {
  const expected = evidence.events.filter((event) => event.signal === "incident").length;
  const candidate = evidence.detection.candidate;
  const start = Date.parse(evidence.startedAt);
  return (
    evidence.runId !== task.runId &&
    evidence.scenario === task.scenario &&
    evidence.variant === task.variant &&
    start > Date.parse(task.createdAt) &&
    Date.parse(evidence.endedAt) >= start &&
    evidence.result === "verified" &&
    expected > 0 &&
    candidate?.matched === expected &&
    candidate.falsePositives === 0 &&
    evidence.actions.some(
      (action) =>
        action.action === "approve" && action.observedState === true && action.target === scenarioAssets[task.scenario],
    )
  );
}

export interface EvidenceSummary {
  runId: string;
  startedAt: string;
  endedAt: string;
  result: string;
  detectionVersion: string;
  playbookVersion: string | null;
  simulateMissingState: boolean;
  expectedAlerts: number;
  matchedAlerts: number | null;
  falsePositives: number | null;
  responseReason: string | null;
  simulatedAssetState: string | null;
  approvedTarget: string | null;
  observedState: boolean | null;
}

export function summarizeEvidence(
  evidence: RetestEvidence & {
    detectionVersion: string;
    playbookVersion?: string;
    simulateMissingState: boolean;
    responseReason?: string | null;
    simulatedAssetState?: string;
  },
): EvidenceSummary {
  const approval = evidence.actions.find((action) => action.action === "approve");
  return {
    runId: evidence.runId,
    startedAt: evidence.startedAt,
    endedAt: evidence.endedAt,
    result: evidence.result,
    detectionVersion: evidence.detectionVersion,
    playbookVersion: evidence.playbookVersion ?? null,
    simulateMissingState: evidence.simulateMissingState,
    expectedAlerts: evidence.events.filter((event) => event.signal === "incident").length,
    matchedAlerts: evidence.detection.candidate?.matched ?? null,
    falsePositives: evidence.detection.candidate?.falsePositives ?? null,
    responseReason: evidence.responseReason ?? null,
    simulatedAssetState: evidence.simulatedAssetState ?? null,
    approvedTarget: approval?.target ?? null,
    observedState: approval?.observedState ?? null,
  };
}

export function buildClosureReport(
  task: ImprovementSource & {
    title: string;
    owner: string;
    due: string;
    sourceResult: string;
    sourceFault: boolean;
    sourceEvidence?: EvidenceSummary;
    closure: { runId: string; at: string; fault: boolean; evidence?: EvidenceSummary };
  },
) {
  return {
    schemaVersion: 1,
    type: "artex-improvement-closure",
    scope: "local-simulation",
    task: {
      title: task.title,
      owner: task.owner,
      due: task.due,
      scenario: task.scenario,
      replayCondition: task.variant,
      createdAt: task.createdAt,
      closedAt: task.closure.at,
    },
    source: {
      runId: task.runId,
      result: task.sourceResult,
      simulateMissingState: task.sourceFault,
      evidence: task.sourceEvidence ?? null,
    },
    retest: {
      runId: task.closure.runId,
      simulateMissingState: task.closure.fault,
      evidence: task.closure.evidence ?? null,
    },
    conditions: {
      simulatedFaultSettingChanged: task.sourceFault !== task.closure.fault,
      evidenceComplete: Boolean(task.sourceEvidence && task.closure.evidence),
    },
  };
}
