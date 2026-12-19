"use client";

import { useEffect, useState } from "react";

import { z } from "zod";

import type { ReplayEvidence } from "@/components/defense-replay-evidence";
import { Button } from "@/components/ui/button";
import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";
import { buildClosureReport, isPassingRetest, summarizeEvidence } from "@/lib/mock/defense-improvement";
import { replayVariants, scenarios } from "@/lib/mock/defense-replay";

const key = "artex_defense_improvements_v1";
const evidenceSchema = z.object({
  runId: z.string().uuid(),
  startedAt: z.string(),
  endedAt: z.string(),
  result: z.string(),
  detectionVersion: z.string(),
  playbookVersion: z.string().nullable(),
  simulateMissingState: z.boolean(),
  expectedAlerts: z.number(),
  matchedAlerts: z.number().nullable(),
  falsePositives: z.number().nullable(),
  responseReason: z.string().nullable(),
  simulatedAssetState: z.string().nullable(),
  approvedTarget: z.string().nullable(),
  observedState: z.boolean().nullable(),
});
const taskSchema = z.object({
  runId: z.string().uuid(),
  scenario: z.enum(scenarios),
  variant: z.enum(replayVariants),
  createdAt: z.string(),
  sourceResult: z.enum(["failed", "no-alert"]),
  sourceFault: z.boolean(),
  title: z.string().trim().min(1).max(120),
  owner: z.string().trim().min(1).max(60),
  due: z.iso.date(),
  sourceEvidence: evidenceSchema.optional(),
  closure: z
    .object({ runId: z.string().uuid(), at: z.string(), fault: z.boolean(), evidence: evidenceSchema.optional() })
    .optional(),
});
type Task = z.infer<typeof taskSchema>;

function readTasks(): Task[] {
  try {
    const stored = getLocalStorageValue(key);
    const parsed = z.array(taskSchema).safeParse(stored ? JSON.parse(stored) : []);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function DefenseImprovementTasks({
  korean,
  history,
  scenarioLabel,
}: {
  korean: boolean;
  history: ReplayEvidence[];
  scenarioLabel: (scenario: ReplayEvidence["scenario"]) => string;
}) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const restore = () => setTasks(readTasks());
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) restore();
    };
    restore();
    setReady(true);
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const sources = history.filter(
    (entry) =>
      (entry.result === "failed" || entry.result === "no-alert") && !tasks.some((task) => task.runId === entry.runId),
  );

  function save(next: Task[]) {
    setLocalStorageValue(key, JSON.stringify(next));
    setTasks(next);
  }

  function create(data: FormData) {
    const source = sources.find((entry) => entry.runId === sourceId);
    if (!source) return false;
    const parsed = taskSchema.safeParse({
      runId: source.runId,
      scenario: source.scenario,
      variant: source.variant,
      createdAt: new Date().toISOString(),
      sourceResult: source.result,
      sourceFault: source.simulateMissingState,
      sourceEvidence: summarizeEvidence(source),
      title: data.get("title"),
      owner: data.get("owner"),
      due: data.get("due"),
    });
    if (!parsed.success) {
      setNotice(korean ? "제목, 담당자, 재검증 기한을 확인하세요." : "Check the title, owner, and retest deadline.");
      return false;
    }
    const current = readTasks();
    if (current.some((item) => item.runId === source.runId)) {
      setTasks(current);
      return false;
    }
    save([parsed.data, ...current]);
    setSourceId("");
    setNotice(korean ? "개선 과제를 등록했습니다." : "Improvement task created.");
    return true;
  }

  function close(task: Task, retest: ReplayEvidence) {
    if (!isPassingRetest(task, retest)) return;
    save(
      readTasks().map((item) =>
        item.runId === task.runId && !item.closure
          ? {
              ...item,
              sourceEvidence: item.sourceEvidence ?? sourceEvidence(item),
              closure: {
                runId: retest.runId,
                at: new Date().toISOString(),
                fault: retest.simulateMissingState,
                evidence: summarizeEvidence(retest),
              },
            }
          : item,
      ),
    );
    setNotice(korean ? "재검증 근거를 연결하고 과제를 완료했습니다." : "Task closed with retest evidence.");
  }

  function sourceEvidence(task: Task) {
    const source = history.find((entry) => entry.runId === task.runId);
    return source ? summarizeEvidence(source) : undefined;
  }

  function reportsFor(task: Task) {
    if (!task.closure) return null;
    const retest = history.find((entry) => entry.runId === task.closure?.runId);
    return buildClosureReport({
      ...task,
      sourceEvidence: task.sourceEvidence ?? sourceEvidence(task),
      closure: {
        ...task.closure,
        evidence: task.closure.evidence ?? (retest ? summarizeEvidence(retest) : undefined),
      },
    });
  }

  function downloadReport(task: Task) {
    const report = reportsFor(task);
    if (!report) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `artex-closure-${task.runId}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const completed = tasks.filter((task) => task.closure).length;
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold text-sm">{korean ? "개선 과제와 재검증" : "Improvements and retesting"}</h3>
      <p className="text-muted-foreground text-sm">
        {korean
          ? "실패 기록에서 과제를 등록하세요. 등록 후 같은 시나리오와 재생 조건에서 탐지 및 대응 검증을 통과해야 완료할 수 있습니다."
          : "Create a task from a failed run. Close it with a later run that passes detection and response under the same scenario and replay condition."}
      </p>
      {ready && tasks.length > 0 && (
        <p className="text-sm">
          {korean ? "재검증 대기" : "Awaiting retest"} {tasks.length - completed} · {korean ? "완료" : "Closed"}{" "}
          {completed}
        </p>
      )}
      {ready && sources.length > 0 && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (create(new FormData(event.currentTarget))) event.currentTarget.reset();
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            {korean ? "실패 실행" : "Failed run"}
            <select
              required
              value={sourceId}
              onChange={(event) => setSourceId(event.target.value)}
              className="rounded-md border bg-background px-2 py-1"
            >
              <option value="">{korean ? "실행 선택" : "Select a run"}</option>
              {sources.map((entry) => (
                <option key={entry.runId} value={entry.runId}>
                  {scenarioLabel(entry.scenario)} · {entry.runId.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          {(
            [
              ["title", "text", 120, "개선 과제 제목", "Task title"],
              ["owner", "text", 60, "담당자", "Owner"],
              ["due", "date", undefined, "재검증 기한", "Retest deadline"],
            ] as const
          ).map(([name, type, maxLength, ko, en]) => (
            <label key={name} className="flex flex-col gap-1 text-sm">
              {korean ? ko : en}
              <input
                required
                name={name}
                type={type}
                maxLength={maxLength}
                className="rounded-md border bg-background px-2 py-1"
              />
            </label>
          ))}
          <Button type="submit">{korean ? "개선 과제 등록" : "Create improvement task"}</Button>
        </form>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {ready && tasks.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {korean ? "등록된 개선 과제가 없습니다." : "No improvement tasks."}
        </p>
      )}
      <ul className="space-y-2">
        {tasks.map((task) => {
          const retests = task.closure ? [] : history.filter((entry) => isPassingRetest(task, entry));
          return (
            <li key={task.runId} className="space-y-2 rounded-md border p-3 text-sm">
              <p className="font-medium">
                {task.title} ·{" "}
                {task.closure ? (korean ? "완료" : "Closed") : korean ? "재검증 대기" : "Awaiting retest"}
              </p>
              <p>
                {scenarioLabel(task.scenario)} · {task.owner} · {task.due}
              </p>
              <p>
                {korean ? "원본 실행" : "Source run"} <code>{task.runId.slice(0, 8)}</code>
              </p>
              {task.closure && (
                <div className="space-y-2">
                  <p>
                    {korean ? "재검증 근거" : "Retest evidence"} <code>{task.closure.runId.slice(0, 8)}</code>
                    {task.sourceFault !== task.closure.fault &&
                      (korean ? " · 모의 장애 설정 변경" : " · Simulated fault setting changed")}
                  </p>
                  {!reportsFor(task)?.conditions.evidenceComplete && (
                    <p className="text-muted-foreground">
                      {korean
                        ? "이전 완료 기록의 일부 증거를 사용할 수 없습니다."
                        : "Some evidence from this earlier closure is unavailable."}
                    </p>
                  )}
                  <Button size="sm" variant="outline" onClick={() => downloadReport(task)}>
                    {korean ? "완료 보고서 JSON 다운로드" : "Download closure report JSON"}
                  </Button>
                </div>
              )}
              {!task.closure &&
                retests.map((entry) => (
                  <Button key={entry.runId} size="sm" variant="outline" onClick={() => close(task, entry)}>
                    {korean ? "재검증으로 완료" : "Close with retest"} · {entry.runId.slice(0, 8)}
                  </Button>
                ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
