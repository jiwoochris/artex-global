import { playbookCases, playbookVersion, runPlaybookRegression } from "./defense-playbook";
import {
  detectionConditions,
  detectionVersion,
  runRegressionPack,
  runTelemetryRegression,
  scenarios,
  telemetryConditions,
  telemetryVersion,
} from "./defense-replay";

function caseKey(scenario: string, condition: string) {
  return JSON.stringify([scenario, condition]);
}

function summarize(
  cases: readonly { scenario: string; condition: string; passed: boolean }[],
  conditions: readonly string[],
) {
  const expectedKeys = scenarios.flatMap((scenario) => conditions.map((condition) => caseKey(scenario, condition)));
  const actualKeys = new Set(cases.map((item) => caseKey(item.scenario, item.condition)));
  const expected = expectedKeys.length;
  const passed = cases.filter((item) => item.passed).length;
  const complete = cases.length === expected && expectedKeys.every((key) => actualKeys.has(key));
  return { expected, total: cases.length, unique: actualKeys.size, passed, complete };
}

export function buildDefenseReadiness(
  detection = runRegressionPack(),
  response = runPlaybookRegression(),
  telemetry = runTelemetryRegression(),
) {
  const detectionSummary = summarize(detection, detectionConditions);
  const responseSummary = summarize(response, playbookCases);
  const telemetrySummary = summarize(telemetry, telemetryConditions);
  const passed = [detectionSummary, responseSummary, telemetrySummary].every(
    (suite) => suite.complete && suite.passed === suite.expected,
  );
  return {
    schemaVersion: 1,
    scope: "local-simulation",
    verdict: passed ? ("passed" as const) : ("failed" as const),
    detection: { version: detectionVersion, ...detectionSummary, cases: detection },
    response: { version: playbookVersion, ...responseSummary, cases: response },
    telemetry: { version: telemetryVersion, ...telemetrySummary, cases: telemetry },
  };
}

export type DefenseReadiness = ReturnType<typeof buildDefenseReadiness>;

export function formatDefenseReadiness(report: DefenseReadiness): string {
  const lines = [
    "## ARTEX defensive regression",
    "",
    `**Verdict:** ${report.verdict}`,
    "",
    ...(["detection", "response", "telemetry"] as const).map((name) => {
      const suite = report[name];
      return `- ${name} (${suite.version}): ${suite.passed}/${suite.expected} passed, ${suite.unique}/${suite.expected} unique cases`;
    }),
  ];

  if (report.verdict === "failed") {
    lines.push("", "### Issues", "");
    for (const [name, suite] of [
      ["detection", report.detection],
      ["response", report.response],
      ["telemetry", report.telemetry],
    ] as const) {
      if (!suite.complete) lines.push(`- ${name}: suite coverage is incomplete or duplicated.`);
      for (const item of suite.cases) {
        if (item.passed) continue;
        const expected = "expectedAlertIds" in item ? item.expectedAlertIds : item.expected;
        const actual = "candidateAlertIds" in item ? item.candidateAlertIds : item.result;
        lines.push(
          `- ${name} / ${item.scenario} / ${item.condition}: expected \`${JSON.stringify(expected)}\`, observed \`${JSON.stringify(actual)}\`.`,
        );
      }
    }
  }
  return lines.join("\n") + "\n";
}
