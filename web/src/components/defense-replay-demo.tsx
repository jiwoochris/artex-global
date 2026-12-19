"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { useLocale } from "next-intl";

import { DefenseReplayEvidence, useReplayHistory } from "@/components/defense-replay-evidence";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ReplayEvidence } from "@/lib/mock/defense-evidence-schema";
import {
  advancePlaybook,
  defaultApprovalWindowMs,
  initialExecution,
  type PlaybookExecution,
  playbookVersion,
} from "@/lib/mock/defense-playbook";
import {
  assessTelemetry,
  compareDetections,
  detectionVersion,
  type ResponseAction,
  replayEvents,
  replayVariants,
  type Scenario,
  scenarios,
  scoreDetections,
  type Variant,
} from "@/lib/mock/defense-replay";
import { type DefenseCheckpoint, restoreDefenseCheckpoint } from "@/lib/mock/defense-session";

const labels = {
  identity: ["계정 이상 징후", "Unusual account activity"],
  supplier: ["공급업체 침해 통보", "Supplier incident notice"],
  recovery: ["핵심 서비스 중단", "Critical service outage"],
  routine: ["정상 활동", "Routine activity"],
  review: ["정상 대조군의 점검 신호", "Benign review signal"],
  incident: ["훈련용 이상 징후", "Simulated incident signal"],
  ready: ["대응 요청 가능", "Ready for a response request"],
  pending: ["승인 대기", "Awaiting approval"],
  verified: ["대응 후 모의 상태 확인 완료", "Simulated response state verified"],
  denied: ["승인 거부", "Approval denied"],
  expired: ["승인 기한 만료 · 모의 상태 변경 없음", "Approval expired · no simulated state change"],
  "rolled-back": ["롤백 완료 · 초기 상태 확인", "Rollback complete · initial state verified"],
  "rollback-failed": ["롤백 실패 · 초기 상태를 확인하지 못함", "Rollback failed · initial state not verified"],
  failed: ["실패: 예상 상태가 관측되지 않음", "Failed: expected state was not observed"],
  "no-alert": ["후보 규칙이 경보를 생성하지 않음", "Candidate rule produced no alert"],
} as const;

interface Run {
  id: string;
  events: ReturnType<typeof replayEvents>;
  startedAt: string;
  execution: PlaybookExecution;
  actions: ReplayEvidence["actions"];
  interventions: NonNullable<ReplayEvidence["interventions"]>;
  delivered: NonNullable<ReplayEvidence["deliveries"]>;
  elapsedMs: number;
  resumedAt: number | null;
}

export function DefenseReplayDemo() {
  const korean = useLocale() === "ko";
  const label = (key: keyof typeof labels) => labels[key][korean ? 0 : 1];
  const [scenario, setScenario] = useState<Scenario>("identity");
  const [variant, setVariant] = useState<Variant>("standard");
  const [degraded, setDegraded] = useState(false);
  const [rollbackFault, setRollbackFault] = useState(false);
  const [approvalWindowMs, setApprovalWindowMs] =
    useState<DefenseCheckpoint["approvalWindowMs"]>(defaultApprovalWindowMs);
  const [run, setRun] = useState<Run | null>(null);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [checkpointError, setCheckpointError] = useState(false);

  useEffect(() => {
    try {
      const checkpoint = restoreDefenseCheckpoint(window.sessionStorage.getItem("artex_defense_checkpoint_v1"));
      if (checkpoint) {
        setScenario(checkpoint.scenario);
        setVariant(checkpoint.variant);
        setDegraded(checkpoint.degraded);
        setRollbackFault(checkpoint.rollbackFault);
        setApprovalWindowMs(checkpoint.approvalWindowMs);
        setRun(checkpoint.run);
        setRestored(true);
      }
    } catch {
      setCheckpointError(true);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    function save() {
      try {
        const key = "artex_defense_checkpoint_v1";
        if (!run) {
          window.sessionStorage.removeItem(key);
          return;
        }
        const consumed = run.resumedAt === null ? 0 : Math.max(0, performance.now() - run.resumedAt);
        const checkpoint: DefenseCheckpoint = {
          version: 1,
          detectionVersion,
          playbookVersion,
          scenario,
          variant,
          degraded,
          rollbackFault,
          approvalWindowMs,
          run: { ...run, elapsedMs: run.elapsedMs + consumed, resumedAt: null },
        };
        window.sessionStorage.setItem(key, JSON.stringify(checkpoint));
      } catch {
        setCheckpointError(true);
      }
    }
    save();
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, [ready, run, scenario, variant, degraded, rollbackFault, approvalWindowMs]);

  const { history, addEvidence } = useReplayHistory();
  const visible = run?.delivered.length ?? 0;
  const nextEvent = run?.events[visible];
  const resumedAt = run?.resumedAt;
  const elapsedMs = run?.elapsedMs ?? 0;
  const runId = run?.id;
  useEffect(() => {
    if (!nextEvent || resumedAt == null) return;
    const delay = Math.max(0, nextEvent.offsetMs - elapsedMs - (performance.now() - resumedAt));
    const timer = window.setTimeout(() => {
      const at = new Date().toISOString();
      setRun((current) => {
        if (!current || current.id !== runId || current.resumedAt !== resumedAt || current.delivered.length !== visible)
          return current;
        return { ...current, delivered: [...current.delivered, { eventId: nextEvent.id, at }] };
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [nextEvent, resumedAt, elapsedMs, runId, visible]);

  const finished = run !== null && visible === run.events.length;
  const detections = compareDetections(run?.events.slice(0, visible) ?? []);
  const telemetry = finished && run ? assessTelemetry(run.events) : null;
  const unassessable = telemetry?.assessable === false;
  const active = !unassessable && (run?.execution.state === "ready" || run?.execution.state === "pending");

  function toggleReplay() {
    if (!run || finished) return;
    const now = performance.now();
    const at = new Date().toISOString();
    setRun((current) => {
      if (!current || current.id !== run.id || current.delivered.length === current.events.length) return current;
      const resumedAt = current.resumedAt;
      return {
        ...current,
        elapsedMs: current.elapsedMs + (resumedAt === null ? 0 : now - resumedAt),
        resumedAt: resumedAt === null ? now : null,
        interventions: [...current.interventions, { kind: resumedAt === null ? "resume" : "pause", at }],
      };
    });
  }

  function addMessage() {
    const text = message.trim();
    if (!run || !active || !text) return;
    const at = new Date().toISOString();
    setRun((current) =>
      current && current.id === run.id
        ? { ...current, interventions: [...current.interventions, { kind: "message", at, message: text }] }
        : current,
    );
    setMessage("");
  }

  function archive(current: Run, result: ReplayEvidence["result"]) {
    const events = current.events.slice(0, visible);
    addEvidence({
      schemaVersion: 1,
      detectionVersion,
      runId: current.id,
      scenario,
      variant,
      startedAt: current.startedAt,
      endedAt: new Date().toISOString(),
      result,
      simulateMissingState: degraded,
      playbookVersion,
      simulatedAssetState: current.execution.assetState,
      responseReason: current.execution.reason,
      simulatedChanges: current.execution.changes,
      approvalDeadlineMs: current.execution.approvalDeadlineMs,
      approvalWindowMs,
      simulateRollbackMissingState: rollbackFault,
      events,
      detection: result === "unassessable" ? {} : scoreDetections(events),
      telemetry: result !== "aborted" ? assessTelemetry(events) : undefined,
      actions: current.actions,
      interventions: current.interventions,
      deliveries: current.delivered,
    });
  }

  function respond(action: ResponseAction) {
    if (!run || !finished || unassessable) return;
    const target = detections.candidate[0]?.asset ?? null;
    const nowMs = Date.now();
    const execution = advancePlaybook(run.execution, {
      scenario,
      alertAsset: target,
      requestedAsset: target,
      action,
      omitStateChange: action === "rollback" ? rollbackFault : degraded,
      nowMs,
      approvalWindowMs,
    });
    const response = execution.state;
    const recordedAction = response === "expired" ? "expire" : action;
    const observedState =
      recordedAction === "approve"
        ? response === "verified"
        : recordedAction === "rollback"
          ? response === "rolled-back"
          : null;
    if (response === run.execution.state) return;
    const updated: Run = {
      ...run,
      execution,
      actions: [
        ...run.actions,
        { action: recordedAction, at: new Date(nowMs).toISOString(), target, observedState, state: response },
      ],
    };
    setRun(updated);
    if (response !== "pending" && response !== "ready") archive(updated, response);
  }

  const approvalDeadline = run?.execution.state === "pending" ? run.execution.approvalDeadlineMs : null;
  const expireApproval = useEffectEvent(() => respond("expire"));
  useEffect(() => {
    if (approvalDeadline == null) return;
    let timer: number;
    function check(deadline: number) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) expireApproval();
      else timer = window.setTimeout(() => check(deadline), remaining);
    }
    check(approvalDeadline);
    return () => window.clearTimeout(timer);
  }, [approvalDeadline]);

  function endRun() {
    if (run && (run.execution.state === "ready" || run.execution.state === "pending")) {
      if (approvalDeadline !== null && Date.now() >= approvalDeadline) respond("expire");
      else archive(run, unassessable ? "unassessable" : "aborted");
    }
    setRun(null);
    setRestored(false);
    setMessage("");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{korean ? "방어 훈련 레인지" : "Defense training range"}</CardTitle>
        <CardDescription>
          {korean
            ? "합성 이벤트를 재생해 탐지 규칙을 비교하고 승인부터 모의 대응 상태 확인까지 검증합니다."
            : "Replay synthetic events, compare detection rules, and verify approval and simulated response state."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {restored && (
          <p role="status" className="text-sm">
            {korean ? "이 탭의 훈련을 복원했습니다." : "Restored this tab’s exercise."}
            {!finished &&
              (korean ? " 남은 이벤트는 재생 재개를 누르면 이어집니다." : " Resume to continue the remaining events.")}
          </p>
        )}
        {checkpointError && (
          <p role="status" className="text-sm">
            {korean
              ? "브라우저 세션 저장소에 접근할 수 없어 새로고침 후 복원이 제한됩니다."
              : "Browser session storage is unavailable. Refresh recovery may not work."}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            {korean ? "레인지 시나리오" : "Range scenario"}
            <select
              className="rounded-md border bg-background px-2 py-1"
              disabled={!ready || Boolean(run)}
              value={scenario}
              onChange={(event) => {
                const next = scenarios.find((item) => item === event.target.value);
                if (next) setScenario(next);
              }}
            >
              {scenarios.map((item) => (
                <option key={item} value={item}>
                  {label(item)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {korean ? "이벤트 조건" : "Event condition"}
            <select
              className="rounded-md border bg-background px-2 py-1"
              disabled={!ready || Boolean(run)}
              value={variant}
              onChange={(event) => {
                const next = replayVariants.find((value) => value === event.target.value);
                if (next) setVariant(next);
              }}
            >
              <option value="standard">{korean ? "기본 재생" : "Standard replay"}</option>
              <option value="delayed">{korean ? "이상 징후 지연" : "Delayed incident signal"}</option>
              <option value="missing-signal">{korean ? "이상 징후 수집 누락" : "Missing incident telemetry"}</option>
              <option value="duplicate-signal">
                {korean ? "이상 징후 중복 수신" : "Duplicate incident telemetry"}
              </option>
              <option value="unexpected-signal">{korean ? "미등록 이벤트 수신" : "Unexpected event"}</option>
              <option value="reordered">{korean ? "이벤트 순서 뒤바뀜" : "Out-of-order telemetry"}</option>
            </select>
          </label>
          <label className="flex items-center gap-2 py-2 text-sm">
            <input
              type="checkbox"
              checked={degraded}
              disabled={!ready || Boolean(run)}
              onChange={(event) => setDegraded(event.target.checked)}
            />
            {korean ? "대응 상태 미반영 모의" : "Simulate missing response state"}
          </label>
          <label className="flex items-center gap-2 py-2 text-sm">
            <input
              type="checkbox"
              checked={rollbackFault}
              disabled={!ready || Boolean(run)}
              onChange={(event) => setRollbackFault(event.target.checked)}
            />
            {korean ? "롤백 상태 미반영 모의" : "Simulate missing rollback state"}
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {korean ? "승인 제한 시간" : "Approval time limit"}
            <select
              className="rounded-md border bg-background px-2 py-1"
              disabled={!ready || Boolean(run)}
              value={approvalWindowMs}
              onChange={(event) => setApprovalWindowMs(event.target.value === "5000" ? 5000 : defaultApprovalWindowMs)}
            >
              <option value={defaultApprovalWindowMs}>{korean ? "30초" : "30 seconds"}</option>
              <option value={5000}>{korean ? "5초" : "5 seconds"}</option>
            </select>
          </label>
          <Button
            disabled={!ready || Boolean(run)}
            onClick={() => {
              setMessage("");
              setRun({
                id: crypto.randomUUID(),
                events: replayEvents(scenario, variant),
                execution: initialExecution,
                startedAt: new Date().toISOString(),
                actions: [],
                interventions: [],
                delivered: [],
                elapsedMs: 0,
                resumedAt: performance.now(),
              });
            }}
          >
            {korean ? "이벤트 재생" : "Replay events"}
          </Button>
          {run && (
            <Button
              variant="outline"
              onClick={() => {
                endRun();
              }}
            >
              {korean ? "실행 종료" : "End run"}
            </Button>
          )}
        </div>
        {run && (
          <div className="space-y-3" aria-live="polite">
            <p className="break-all text-muted-foreground text-xs">Run {run.id}</p>
            {active && (
              <fieldset className="space-y-2 rounded-md border p-3">
                <legend className="px-1 font-medium text-sm">{korean ? "교관 제어" : "Instructor controls"}</legend>
                {!finished && (
                  <Button variant="outline" onClick={toggleReplay}>
                    {run.resumedAt === null
                      ? korean
                        ? "재생 재개"
                        : "Resume replay"
                      : korean
                        ? "재생 일시정지"
                        : "Pause replay"}
                  </Button>
                )}
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    addMessage();
                  }}
                >
                  <label className="flex flex-col gap-1 text-sm">
                    {korean ? "상황 메시지" : "Exercise message"}
                    <input
                      className="rounded-md border bg-background px-2 py-1"
                      maxLength={240}
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                    />
                  </label>
                  <Button type="submit" variant="outline" disabled={!message.trim()}>
                    {korean ? "상황 메시지 추가" : "Add exercise message"}
                  </Button>
                </form>
              </fieldset>
            )}
            {run.interventions.some((item) => item.kind === "message") && (
              <ul className="space-y-1 text-sm">
                {run.interventions.map(
                  (item, index) =>
                    item.kind === "message" && (
                      <li key={`${item.at}:${index}`}>
                        {korean ? "교관" : "Instructor"} · {item.message}
                      </li>
                    ),
                )}
              </ul>
            )}
            <ol className="space-y-1 text-sm">
              {run.events.slice(0, visible).map((event, index) => (
                <li key={`${event.id}:${index}`}>
                  {(event.offsetMs / 1000).toFixed(2)}s · {label(event.signal)} · {event.asset}
                </li>
              ))}
            </ol>
            {unassessable && (
              <div role="status" className="space-y-1 rounded-md border p-3 text-sm">
                <p className="font-medium">
                  {korean ? "수집 품질 문제로 판정 보류" : "Assessment withheld due to telemetry quality"}
                </p>
                <p>
                  {korean ? "수집 이벤트" : "Received events"} {telemetry.received}/{telemetry.expected.length}
                  {" · "}
                  {korean ? "누락 ID" : "Missing IDs"} {telemetry.missing.join(", ") || "—"}
                  {" · "}
                  {korean ? "중복 ID" : "Duplicate IDs"} {telemetry.duplicates.join(", ") || "—"}
                  {" · "}
                  {korean ? "미등록 ID" : "Unexpected IDs"} {telemetry.unexpected.join(", ") || "—"}
                </p>
                <Button size="sm" variant="outline" onClick={endRun}>
                  {korean ? "판정 보류 기록 저장" : "Save unassessable result"}
                </Button>
              </div>
            )}
            {finished && !unassessable && (
              <table className="text-left text-sm">
                <thead>
                  <tr>
                    <th className="pr-5">{korean ? "규칙" : "Rule"}</th>
                    <th className="pr-5">{korean ? "기대 경보" : "Expected alerts"}</th>
                    <th>{korean ? "오탐" : "False positives"}</th>
                  </tr>
                </thead>
                <tbody>
                  {(["baseline", "candidate"] as const).map((rule) => (
                    <tr key={rule}>
                      <th className="pr-5 font-normal">
                        {rule === "baseline" ? (korean ? "기준선" : "Baseline") : korean ? "후보" : "Candidate"}
                      </th>
                      <td>{detections[rule].filter((event) => event.signal === "incident").length}</td>
                      <td>{detections[rule].filter((event) => event.signal !== "incident").length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {finished && !unassessable && (
              <>
                <ol className="space-y-1 text-sm">
                  {(run.actions.length ? run.actions.map((entry) => entry.state) : [run.execution.state]).map(
                    (check) => (
                      <li key={check}>{label(check)}</li>
                    ),
                  )}
                </ol>
                {(run.execution.state === "verified" ||
                  run.execution.state === "rolled-back" ||
                  run.execution.state === "rollback-failed") && (
                  <p className="text-sm">
                    {korean ? "확인된 모의 자산 상태" : "Verified mock asset state"} · {run.execution.assetState}
                  </p>
                )}
                {approvalDeadline !== null && (
                  <p className="text-sm">
                    {korean ? "승인 만료 시각" : "Approval expires at"} ·{" "}
                    {new Date(approvalDeadline).toLocaleTimeString(korean ? "ko-KR" : "en", {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {run.execution.state === "verified" && (
                    <Button variant="outline" onClick={() => respond("rollback")}>
                      {korean ? "모의 대응 롤백 및 검증" : "Roll back simulated response and verify"}
                    </Button>
                  )}
                  {run.execution.state === "ready" && (
                    <Button onClick={() => respond("request")}>{korean ? "대응 요청" : "Request response"}</Button>
                  )}
                  {run.execution.state === "pending" && (
                    <>
                      <Button onClick={() => respond("approve")}>
                        {korean ? "승인 및 상태 검증" : "Approve and verify"}
                      </Button>
                      <Button variant="outline" onClick={() => respond("deny")}>
                        {korean ? "승인 거부" : "Deny approval"}
                      </Button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}
        <DefenseReplayEvidence korean={korean} history={history} scenarioLabel={label} />
      </CardContent>
    </Card>
  );
}
