import { buildDefenseReadiness, formatDefenseReadiness } from "../lib/mock/defense-readiness";
import { appendFileSync, writeFileSync } from "node:fs";

const report = buildDefenseReadiness();
const summary = formatDefenseReadiness(report);
const output = process.argv[2];

if (output) writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
process.stdout.write(summary);
if (report.verdict === "failed") process.exitCode = 1;
