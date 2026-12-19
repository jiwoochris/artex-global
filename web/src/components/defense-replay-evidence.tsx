"use client";

import { useEffect, useId, useState } from "react";

import { z } from "zod";

import { DefenseImprovementTasks } from "@/components/defense-improvement-tasks";
import { Button } from "@/components/ui/button";
import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";
import { type ReplayEvidence, replayEvidenceSchema as record } from "@/lib/mock/defense-evidence-schema";
import { type EvidenceIssue, verifyImportedEvidence } from "@/lib/mock/defense-evidence-verification";
import { buildDefenseReadiness, type DefenseReadiness } from "@/lib/mock/defense-readiness";

export type { ReplayEvidence } from "@/lib/mock/defense-evidence-schema";

const historyKey = "artex_defense_replay_history_v1";

function readHistory(): ReplayEvidence[] {
  try {
    const raw = getLocalStorageValue(historyKey);
    const parsed = z.array(record).safeParse(raw ? JSON.parse(raw) : []);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function saveReplayEvidence(entry: ReplayEvidence): ReplayEvidence[] {
  const entries = [entry, ...readHistory().filter((item) => item.runId !== entry.runId)].slice(0, 20);
  setLocalStorageValue(historyKey, JSON.stringify(entries));
  return entries;
}

export function useReplayHistory() {
  const [history, setHistory] = useState<ReplayEvidence[]>([]);
  useEffect(() => {
    setHistory(readHistory());
    function refresh(event: StorageEvent) {
      if (event.key === historyKey || event.key === null) setHistory(readHistory());
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  return { history, addEvidence: (entry: ReplayEvidence) => setHistory(saveReplayEvidence(entry)) };
}

const conditionLabels = {
  standard: ["기본", "Standard"],
  delayed: ["지연", "Delayed"],
  "missing-signal": ["수집 누락", "Missing telemetry"],
  "duplicate-signal": ["중복 수신", "Duplicate telemetry"],
  "unexpected-signal": ["미등록 이벤트", "Unexpected event"],
  reordered: ["순서 뒤바뀜", "Out of order"],
  "benign-only": ["정상 대조군", "Benign only"],
} as const;

const playbookLabels = {
  rollback: ["정상 롤백", "Successful rollback"],
  "rollback-duplicate": ["중복 롤백", "Duplicate rollback"],
  "rollback-wrong-target": ["롤백 대상 불일치", "Wrong rollback target"],
  "rollback-missing-state": ["롤백 상태 미반영", "Missing rollback state"],
  success: ["정상 승인", "Approved"],
  "missing-state": ["상태 미반영", "State missing"],
  "wrong-target": ["대상 불일치", "Wrong target"],
  duplicate: ["중복 승인", "Duplicate approval"],
  denied: ["승인 거부", "Denied"],
  expired: ["승인 만료", "Approval expired"],
  "no-alert": ["경보 없음", "No alert"],
} as const;

const results = {
  "rolled-back": ["롤백 확인", "Rollback verified"],
  "rollback-failed": ["롤백 검증 실패", "Rollback failed"],
  verified: ["검증 완료", "Verified"],
  failed: ["검증 실패", "Verification failed"],
  denied: ["승인 거부", "Denied"],
  expired: ["승인 만료", "Approval expired"],
  "no-alert": ["경보 없음", "No alert"],
  aborted: ["중단", "Aborted"],
  unassessable: ["수집 품질 · 판정 보류", "Telemetry quality · unassessable"],
} as const;

const eventLabels = {
  routine: ["정상 활동", "Routine activity"],
  review: ["정상 대조군", "Benign review"],
  incident: ["훈련용 이상 징후", "Simulated incident"],
} as const;

const interventionLabels = {
  pause: ["재생 일시정지", "Replay paused"],
  resume: ["재생 재개", "Replay resumed"],
  message: ["교관 메시지", "Instructor message"],
} as const;

const actionLabels = {
  rollback: ["모의 대응 롤백", "Simulated response rollback"],
  request: ["대응 요청", "Response requested"],
  approve: ["대응 승인", "Response approved"],
  deny: ["승인 거부", "Approval denied"],
  expire: ["승인 기한 만료", "Approval deadline elapsed"],
} as const;

function ReviewTimeline({ entry, korean }: { entry: ReplayEvidence; korean: boolean }) {
  const language = korean ? 0 : 1;
  const deliveries = entry.deliveries ?? [];
  const started = Date.parse(entry.startedAt);
  const timeline = [
    ...entry.events.map((event, index) => ({
      at: Date.parse(deliveries[index]?.eventId === event.id ? deliveries[index].at : "") || started + event.offsetMs,
      text: `${eventLabels[event.signal][language]} · ${event.asset}`,
    })),
    ...(entry.interventions ?? []).map((item) => ({
      at: Date.parse(item.at),
      text:
        item.kind === "message"
          ? `${interventionLabels.message[language]} · ${item.message}`
          : interventionLabels[item.kind][language],
    })),
    ...entry.actions.map((item) => ({
      at: Date.parse(item.at),
      text: `${actionLabels[item.action][language]}${item.target ? ` · ${item.target}` : ""}${item.state in results ? ` · ${results[item.state as keyof typeof results][language]}` : ""}`,
    })),
  ].sort((a, b) => a.at - b.at);

  return (
    <details className="text-sm">
      <summary>{korean ? "사후 리뷰 타임라인" : "After-action timeline"}</summary>
      <ol className="mt-2 space-y-1 pl-4">
        {timeline.map((item, index) => (
          <li key={`${item.at}:${index}`}>
            {Number.isFinite(started) && Number.isFinite(item.at)
              ? `+${(Math.max(0, item.at - started) / 1000).toFixed(2)}s · `
              : ""}
            {item.text}
          </li>
        ))}
      </ol>
    </details>
  );
}

const verificationLabels = {
  verified: ["재계산 일치", "Recalculation matched"],
  "version-limited": ["버전 차이로 일부 검증 제한", "Limited verification due to different versions"],
} as const;

const issueLabels = {
  time: ["실행 시각", "timestamps"],
  events: ["이벤트 목록", "event list"],
  detection: ["탐지 집계", "detection totals"],
  telemetry: ["수집 품질", "telemetry quality"],
  response: ["대응 단계", "response steps"],
} as const;

export function DefenseReplayEvidence({
  korean,
  history,
  scenarioLabel,
}: {
  korean: boolean;
  history: ReplayEvidence[];
  scenarioLabel: (scenario: ReplayEvidence["scenario"]) => string;
}) {
  const [report, setReport] = useState<DefenseReadiness | null>(null);
  const regression = report?.detection;
  const playbook = report?.response;
  const telemetry = report?.telemetry;
  const [referenceId, setReferenceId] = useState("");
  const [candidateId, setCandidateId] = useState("");
  const [imported, setImported] = useState<{ entry: ReplayEvidence; status: keyof typeof verificationLabels }[]>([]);
  const [importStatus, setImportStatus] = useState<keyof typeof verificationLabels | "invalid" | "mismatch" | null>(
    null,
  );
  const [importIssues, setImportIssues] = useState<EvidenceIssue[]>([]);
  const importId = useId();
  const language = korean ? 0 : 1;
  const available = [
    ...history,
    ...imported.map(({ entry }) => entry).filter((entry) => !history.some((local) => local.runId === entry.runId)),
  ];
  const reference = available.find((entry) => entry.runId === referenceId);
  const alternatives = reference
    ? available.filter((entry) => entry.runId !== reference.runId && entry.scenario === reference.scenario)
    : [];
  const candidate = alternatives.find((entry) => entry.runId === candidateId);
  const allPassed = report?.verdict === "passed";

  async function importEvidence(file: File) {
    if (file.size > 128 * 1024) {
      setImportStatus("invalid");
      return;
    }
    try {
      const entry = record.parse(JSON.parse(await file.text()));
      const { status, issues } = verifyImportedEvidence(entry);
      setImportStatus(status);
      setImportIssues(issues);
      if (status !== "mismatch") {
        setImported((previous) =>
          [{ entry, status }, ...previous.filter((item) => item.entry.runId !== entry.runId)].slice(0, 20),
        );
      }
    } catch {
      setImportStatus("invalid");
    }
  }

  function describe(entry: ReplayEvidence) {
    const status = history.some((local) => local.runId === entry.runId)
      ? undefined
      : imported.find((item) => item.entry.runId === entry.runId)?.status;
    return `${scenarioLabel(entry.scenario)} · ${conditionLabels[entry.variant][language]} · ${results[entry.result][language]} · ${entry.runId.slice(0, 8)}${status ? ` · ${verificationLabels[status][language]}` : ""}`;
  }

  function download(data: ReplayEvidence | DefenseReadiness, name: string) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-semibold text-sm">
          {korean ? "탐지·대응 회귀 검사" : "Detection and response regression"}
        </h3>
        <Button variant="outline" onClick={() => setReport(buildDefenseReadiness())}>
          {korean ? "회귀 검사 실행" : "Run regression suite"}
        </Button>
        {report && (
          <Button variant="outline" onClick={() => download(report, "artex-defense-readiness.json")}>
            {korean ? "회귀 보고서 JSON 다운로드" : "Download regression report JSON"}
          </Button>
        )}
      </div>
      {regression && (
        <div aria-live="polite" className="space-y-2 text-sm">
          <p>
            {korean ? "통과" : "Passed"} {regression.passed}/{regression.expected} · {regression.version}
          </p>
          <ul className="grid gap-1 sm:grid-cols-3">
            {regression.cases.map((item) => (
              <li key={`${item.scenario}:${item.condition}`}>
                {scenarioLabel(item.scenario)} · {conditionLabels[item.condition][language]} · {item.passed ? "✓" : "✗"}
                {!item.passed && ` (${item.candidateAlertIds.join(", ")} / ${item.expectedAlertIds.join(", ")})`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {playbook && (
        <div aria-live="polite" className="space-y-2 text-sm">
          <p>
            {korean ? "대응 검사 통과" : "Response checks passed"} {playbook.passed}/{playbook.expected} ·{" "}
            {playbook.version}
          </p>
          <p className="font-medium">
            {allPassed
              ? korean
                ? "종합 판정 통과"
                : "Overall verdict: passed"
              : korean
                ? "종합 판정 실패"
                : "Overall verdict: failed"}
          </p>
          {(!regression?.complete || !playbook.complete || !telemetry?.complete) && (
            <p>
              {korean ? "검사 사례가 누락되었거나 중복되었습니다." : "Some expected checks are missing or duplicated."}
            </p>
          )}
          <details>
            <summary>{korean ? "대응 검사 상세" : "Response check details"}</summary>
            <ul className="grid gap-1 pt-2 sm:grid-cols-3">
              {playbook.cases.map((item) => (
                <li key={`${item.scenario}:${item.condition}`}>
                  {scenarioLabel(item.scenario)} · {playbookLabels[item.condition][language]} ·{" "}
                  {item.passed ? "✓" : "✗"}
                  {!item.passed && ` (${item.result.reason} / ${item.expected.reason})`}
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
      {telemetry && (
        <details className="space-y-2 text-sm">
          <summary>
            {korean ? "수집 품질 검사 통과" : "Telemetry checks passed"} {telemetry.passed}/{telemetry.expected} ·{" "}
            {telemetry.version}
          </summary>
          <ul className="grid gap-1 pt-2 sm:grid-cols-3">
            {telemetry.cases.map((item) => (
              <li key={`${item.scenario}:${item.condition}`}>
                {scenarioLabel(item.scenario)} · {conditionLabels[item.condition][language]} · {item.passed ? "✓" : "✗"}
                {!item.passed && ` (${JSON.stringify(item.result)} / ${JSON.stringify(item.expected)})`}
              </li>
            ))}
          </ul>
        </details>
      )}
      <section className="space-y-3 border-t pt-4">
        <h3 className="font-semibold text-sm">{korean ? "실행 비교" : "Compare runs"}</h3>
        <label htmlFor={importId} className="block text-sm">
          {korean ? "팀원이 공유한 증거 JSON 불러오기" : "Import a teammate’s evidence JSON"}
        </label>
        <input
          id={importId}
          type="file"
          accept=".json,application/json"
          className="block max-w-full text-sm"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importEvidence(file);
          }}
        />
        {importStatus && (
          <p role="status" className="text-sm">
            {importStatus === "invalid"
              ? korean
                ? "지원되는 ARTEX 실행 증거 JSON(128KB 이하)을 선택하세요."
                : "Choose a supported ARTEX evidence JSON file up to 128 KB."
              : importStatus === "mismatch"
                ? `${korean ? "증거 불일치로 가져오기 거부" : "Import rejected due to inconsistent evidence"} · ${importIssues.map((issue) => issueLabels[issue][language]).join(", ")}`
                : verificationLabels[importStatus][language]}
          </p>
        )}
        {available.length > 0 && (
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm">
              {korean ? "기준 실행" : "Reference run"}
              <select
                className="rounded-md border bg-background px-2 py-1"
                value={reference?.runId ?? ""}
                onChange={(event) => {
                  setReferenceId(event.target.value);
                  setCandidateId("");
                }}
              >
                <option value="">{korean ? "실행 선택" : "Select a run"}</option>
                {available.map((entry) => (
                  <option key={entry.runId} value={entry.runId}>
                    {describe(entry)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {korean ? "비교 실행" : "Comparison run"}
              <select
                className="rounded-md border bg-background px-2 py-1"
                disabled={!alternatives.length}
                value={candidate?.runId ?? ""}
                onChange={(event) => setCandidateId(event.target.value)}
              >
                <option value="">
                  {alternatives.length
                    ? korean
                      ? "실행 선택"
                      : "Select a run"
                    : korean
                      ? "동일 시나리오의 실행 필요"
                      : "Requires another run of the same scenario"}
                </option>
                {alternatives.map((entry) => (
                  <option key={entry.runId} value={entry.runId}>
                    {describe(entry)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {reference && candidate && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                {korean ? "같은 시나리오의 실행 비교" : "Comparison of runs for the same scenario"}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{korean ? "항목" : "Measure"}</th>
                  <th scope="col">{korean ? "기준 실행" : "Reference"}</th>
                  <th scope="col">{korean ? "비교 실행" : "Comparison"}</th>
                </tr>
              </thead>
              <tbody>
                {[
                  [
                    korean ? "재생 조건" : "Replay condition",
                    ...[reference, candidate].map((entry) => conditionLabels[entry.variant][language]),
                  ],
                  [
                    korean ? "상태 미반영 모의" : "Missing state simulated",
                    ...[reference, candidate].map((entry) =>
                      entry.simulateMissingState ? (korean ? "예" : "Yes") : korean ? "아니요" : "No",
                    ),
                  ],
                  [
                    korean ? "탐지 규칙 / 플레이북" : "Detection / playbook",
                    ...[reference, candidate].map(
                      (entry) => `${entry.detectionVersion} / ${entry.playbookVersion ?? "—"}`,
                    ),
                  ],
                  [
                    korean ? "기대 경보 누락" : "Missed expected alerts",
                    ...[reference, candidate].map((entry) =>
                      entry.result !== "aborted" && entry.result !== "unassessable" && entry.detection.candidate
                        ? Math.max(
                            0,
                            entry.events.filter((event) => event.signal === "incident").length -
                              entry.detection.candidate.matched,
                          )
                        : "—",
                    ),
                  ],
                  [
                    korean ? "오탐" : "False positives",
                    ...[reference, candidate].map((entry) =>
                      entry.result !== "aborted" && entry.result !== "unassessable"
                        ? (entry.detection.candidate?.falsePositives ?? "—")
                        : "—",
                    ),
                  ],
                  [
                    korean ? "대응 결과" : "Response result",
                    ...[reference, candidate].map((entry) => results[entry.result][language]),
                  ],
                  [
                    korean ? "모의 자산 상태" : "Mock asset state",
                    ...[reference, candidate].map((entry) => entry.simulatedAssetState ?? "—"),
                  ],
                ].map(([title, left, right]) => (
                  <tr key={title} className="border-t">
                    <th scope="row" className="py-1 pr-3 font-normal">
                      {title}
                    </th>
                    <td className="pr-3">{left}</td>
                    <td>{right}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <h3 className="font-semibold text-sm">{korean ? "실행 이력" : "Run history"}</h3>
      {available.length === 0 && (
        <p className="text-muted-foreground text-sm">{korean ? "저장된 실행이 없습니다." : "No saved runs."}</p>
      )}
      <ul className="space-y-2">
        {available.map((entry) => (
          <li key={entry.runId} className="space-y-2 rounded-md border p-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{describe(entry)}</span>
              <Button size="sm" variant="outline" onClick={() => download(entry, `artex-evidence-${entry.runId}.json`)}>
                {korean ? "증거 JSON 다운로드" : "Download evidence JSON"}
              </Button>
            </div>
            {entry.telemetry && !entry.telemetry.assessable && (
              <p>
                {korean ? "누락 ID" : "Missing IDs"} {entry.telemetry.missing.join(", ") || "—"}
                {" · "}
                {korean ? "중복 ID" : "Duplicate IDs"} {entry.telemetry.duplicates.join(", ") || "—"}
                {" · "}
                {korean ? "미등록 ID" : "Unexpected IDs"} {entry.telemetry.unexpected.join(", ") || "—"}
              </p>
            )}
            <ReviewTimeline entry={entry} korean={korean} />
          </li>
        ))}
      </ul>
      <DefenseImprovementTasks korean={korean} history={history} scenarioLabel={scenarioLabel} />
    </section>
  );
}
