"use client";

import * as React from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { CopyIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { ProfileOptionLabel } from "@/components/llm-source-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, api } from "@/lib/api";
import { pickableProfiles, useFreeMode } from "@/lib/free-mode";
import type { LLMProfile, Task } from "@/lib/types";

// "copy": start a fresh task that repeats this test on another model.
// "continue": keep this task and carry on from where it stopped on another model.
export type TaskRerunMode = "copy" | "continue";

const TERMINAL_STATUSES = new Set(["done", "failed", "timeout"]);
const NAME_MAX = 200;

function profileLabel(profile: LLMProfile) {
  return profile.model || profile.name;
}

// rerunTaskName is "<task name>-<model>", kept within the backend's 200-character limit.
export function rerunTaskName(task: Task, model: string) {
  const base = (task.name?.trim() || task.description.trim() || `#${task.id}`).replace(/\s+/g, " ");
  const suffix = `-${model}`;
  return base.slice(0, Math.max(1, NAME_MAX - suffix.length)) + suffix;
}

// copyTaskWithModel creates a new task with the same test definition on one model. The
// task-level intercept rules are copied too: they limit the test's scope, so a copy that
// silently lost them would test more than the original. The copy records which task it
// came from (copy_of_task_id) so the list can badge it.
// With start=false the copy is paused right after it is created, to be started later.
export async function copyTaskWithModel(task: Task, profile: LLMProfile, start = true): Promise<Task> {
  const [fresh, rules] = await Promise.all([api.task(task.id), api.taskInterceptRules(task.id)]);
  const profileId = Number(profile.id);
  const created = await api.createTask({
    name: rerunTaskName(fresh, profileLabel(profile)),
    categoryId: fresh.category_id ?? undefined,
    description: fresh.description,
    goal: fresh.goal,
    llmProfileIds: [profileId],
    sourceTaskIds: fresh.source_task_ids ?? [],
    companyIds: fresh.company_ids ?? [],
    coverageEnabled: fresh.coverage_enabled ?? true,
    timeoutSeconds: fresh.timeout_seconds ?? 0,
    planHeartbeatSeconds: fresh.plan_heartbeat_seconds ?? 0,
    copyOfTaskId: fresh.id,
    interceptRules: rules.map((rule) => ({
      action: rule.action ?? "block",
      kind: rule.kind,
      pattern: rule.pattern,
      note: rule.note,
      enabled: rule.enabled,
    })),
  });
  if (!start) await api.controlTask(created.id, "pause");
  return created;
}

export type ContinueOutcome = "switched" | "resumed" | "revived" | "nothingToWake";

// continueTaskWithModel moves the task onto one model and makes it run again:
// running/queued tasks just use the new model from their next LLM call, paused tasks are
// resumed, and finished tasks are woken. The task API has no direct "revive" call, so a
// finished task is woken by re-running its blocked work, or, if there is none, by
// re-saving its first goal unchanged, which makes the planner re-check the goals.
// ponytail: goal re-save is a wake-up workaround; a backend "continue" endpoint is the clean upgrade.
// With start=false only the model changes; the task is neither resumed nor woken.
export async function continueTaskWithModel(
  task: Task,
  profile: LLMProfile,
  paused: boolean,
  start = true,
): Promise<ContinueOutcome> {
  const profileId = Number(profile.id);
  if (!start) {
    await api.updateTaskLLMProfiles(task.id, [profileId], profileId);
    return "switched";
  }
  // Newer backends do the switch + resume/revive in one call; older ones return 404/405
  // and the steps below run instead.
  try {
    const { outcome } = await api.continueTask(task.id, profileId);
    return outcome;
  } catch (error) {
    if (!(error instanceof ApiError) || (error.status !== 404 && error.status !== 405)) throw error;
  }
  await api.updateTaskLLMProfiles(task.id, [profileId], profileId);
  if (TERMINAL_STATUSES.has(task.status)) {
    const rerun = await api.rerunBlocked(task.id);
    if (rerun.reopened > 0) return "revived";
    const { goals } = await api.taskGoals(task.id);
    const goal = goals[0];
    if (!goal) return "nothingToWake";
    await api.updateGoal(task.id, goal.id, goal.text, goal.vulnclass);
    return "revived";
  }
  if (paused || task.status === "paused") {
    await api.controlTask(task.id, "resume");
    return "resumed";
  }
  return "switched";
}

export function TaskModelRerunDialog({
  task,
  profiles,
  mode,
  open,
  onOpenChange,
  paused = false,
  onDone,
}: {
  task: Task;
  profiles: LLMProfile[];
  mode: TaskRerunMode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  paused?: boolean;
  onDone?: () => void;
}) {
  const t = useTranslations("taskRerun");
  const router = useRouter();
  const freeMode = useFreeMode();
  // In ARTEX-Free only cost-free models are selectable; the current (possibly paid) model
  // still resolves elsewhere from the full list.
  const pickable = React.useMemo(() => pickableProfiles(profiles, freeMode), [profiles, freeMode]);
  const [profileId, setProfileId] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [start, setStart] = React.useState(true);
  const currentId = task.active_llm_profile_id ?? task.llm_profile_id;
  const profile = pickable.find((p) => p.id === profileId);

  // Preselect the first model that differs from the one the task runs on now.
  React.useEffect(() => {
    if (!open) return;
    const other = pickable.find((p) => Number(p.id) !== currentId) ?? pickable[0];
    setProfileId(other ? other.id : "");
    setStart(true);
  }, [open, pickable, currentId]);

  async function confirm() {
    if (!profile || pending) return;
    setPending(true);
    const model = profileLabel(profile);
    try {
      if (mode === "copy") {
        const created = await copyTaskWithModel(task, profile, start);
        toast.success(t("copied", { id: created.id, model }), {
          action: {
            label: t("open"),
            onClick: () => router.push(`/function/tasks/detail?id=${encodeURIComponent(created.id)}`),
          },
        });
      } else {
        const outcome = await continueTaskWithModel(task, profile, paused, start);
        if (outcome === "nothingToWake") toast.warning(t("switchedOnly", { id: task.id, model }));
        else toast.success(t("continued", { id: task.id, model }));
      }
      onOpenChange(false);
      onDone?.();
    } catch (error) {
      const msg = (error as Error).message;
      toast.error(mode === "copy" ? t("copyFailed", { msg }) : t("continueFailed", { msg }));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "copy" ? t("copyTitle", { id: task.id }) : t("continueTitle", { id: task.id })}
          </DialogTitle>
          <DialogDescription>{mode === "copy" ? t("copyDesc") : t("continueDesc")}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor={`rerun-model-${task.id}`}>{t("modelLabel")}</FieldLabel>
          <Select value={profileId} onValueChange={setProfileId} disabled={pending}>
            <SelectTrigger id={`rerun-model-${task.id}`} className="h-auto min-h-9 w-full py-1.5">
              <SelectValue placeholder={t("modelPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {pickable.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    <ProfileOptionLabel profile={p} />
                    {Number(p.id) === currentId && (
                      <span className="text-muted-foreground text-xs">({t("currentModel")})</span>
                    )}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {mode === "copy" && profile && (
          <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
            {t("newName")}:{" "}
            <span className="text-foreground font-medium">{rerunTaskName(task, profileLabel(profile))}</span>
          </p>
        )}
        <StartNowField mode={mode} checked={start} disabled={pending} onCheckedChange={setStart} />
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button disabled={!profile || pending} onClick={() => void confirm()}>
            {pending && <Spinner data-icon="inline-start" />}
            {mode === "copy" ? t("confirmCopy") : t("confirmContinue")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Status groups for the bulk dialog. Each group says what "continue" does to its tasks;
// "copy" treats every group the same (a new task per selected one).
type StatusGroup = "active" | "paused" | "finished" | "created";
const STATUS_GROUPS: StatusGroup[] = ["active", "paused", "finished", "created"];

function statusGroupOf(task: Task): StatusGroup {
  if (TERMINAL_STATUSES.has(task.status)) return "finished";
  if (task.status === "paused" || task.paused) return "paused";
  if (task.status === "created") return "created";
  return "active";
}

// BulkTaskModelRerunDialog runs "rerun" (copy) or "continue" on several selected tasks.
// Tasks run one after another; a failure is reported and the rest still run.
export function BulkTaskModelRerunDialog({
  tasks,
  profiles,
  mode,
  open,
  onOpenChange,
  onDone,
}: {
  tasks: Task[];
  profiles: LLMProfile[];
  mode: TaskRerunMode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: (succeededIds: string[]) => void;
}) {
  const t = useTranslations("taskRerun");
  const freeMode = useFreeMode();
  const pickable = React.useMemo(() => pickableProfiles(profiles, freeMode), [profiles, freeMode]);
  const [profileId, setProfileId] = React.useState("");
  const [included, setIncluded] = React.useState<Set<StatusGroup>>(() => new Set(STATUS_GROUPS));
  const [start, setStart] = React.useState(true);
  const [pending, setPending] = React.useState(false);
  const [done, setDone] = React.useState(0);
  const profile = pickable.find((p) => p.id === profileId);

  const groups = React.useMemo(() => {
    const map = new Map<StatusGroup, Task[]>();
    for (const task of tasks) {
      const group = statusGroupOf(task);
      map.set(group, [...(map.get(group) ?? []), task]);
    }
    return STATUS_GROUPS.filter((group) => map.has(group)).map((group) => ({ group, tasks: map.get(group) ?? [] }));
  }, [tasks]);
  const targets = groups.filter((g) => included.has(g.group)).flatMap((g) => g.tasks);

  React.useEffect(() => {
    if (!open) return;
    setIncluded(new Set(STATUS_GROUPS));
    setStart(true);
    setDone(0);
    setProfileId((current) => current || pickable[0]?.id || "");
  }, [open, pickable]);

  async function confirm() {
    if (!profile || pending || targets.length === 0) return;
    setPending(true);
    setDone(0);
    const model = profileLabel(profile);
    const succeeded: string[] = [];
    const failed: string[] = [];
    for (const task of targets) {
      try {
        if (mode === "copy") await copyTaskWithModel(task, profile, start);
        else await continueTaskWithModel(task, profile, Boolean(task.paused), start);
        succeeded.push(task.id);
      } catch (error) {
        failed.push(`#${task.id} (${(error as Error).message})`);
      }
      setDone(succeeded.length + failed.length);
    }
    setPending(false);
    if (succeeded.length > 0) {
      toast.success(
        mode === "copy"
          ? t("bulkCopied", { count: succeeded.length, model })
          : t("bulkContinued", { count: succeeded.length, model }),
      );
    }
    if (failed.length > 0) {
      toast.error(t("bulkFailed", { count: failed.length, items: failed.slice(0, 3).join(", ") }));
    }
    onOpenChange(false);
    onDone?.(succeeded);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "copy"
              ? t("bulkCopyTitle", { count: tasks.length })
              : t("bulkContinueTitle", { count: tasks.length })}
          </DialogTitle>
          <DialogDescription>{mode === "copy" ? t("bulkCopyDesc") : t("bulkContinueDesc")}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="bulk-rerun-model">{t("modelLabel")}</FieldLabel>
          <Select value={profileId} onValueChange={setProfileId} disabled={pending}>
            <SelectTrigger id="bulk-rerun-model" className="h-auto min-h-9 w-full py-1.5">
              <SelectValue placeholder={t("modelPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {pickable.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    <ProfileOptionLabel profile={p} />
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <div className="flex flex-col gap-2">
          {groups.map(({ group, tasks: groupTasks }) => (
            <label key={group} className="flex items-start gap-2 text-sm">
              <Checkbox
                className="mt-0.5"
                checked={included.has(group)}
                disabled={pending}
                onCheckedChange={(checked) =>
                  setIncluded((current) => {
                    const next = new Set(current);
                    if (checked === true) next.add(group);
                    else next.delete(group);
                    return next;
                  })
                }
              />
              <span className="flex flex-col">
                <span className="font-medium">{t(`group.${group}`, { count: groupTasks.length })}</span>
                <span className="text-muted-foreground text-xs">
                  {mode === "copy" ? t("groupEffect.copy") : t(`groupEffect.${group}`)}
                </span>
              </span>
            </label>
          ))}
        </div>
        <StartNowField mode={mode} checked={start} disabled={pending} onCheckedChange={setStart} />
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button disabled={!profile || pending || targets.length === 0} onClick={() => void confirm()}>
            {pending && <Spinner data-icon="inline-start" />}
            {pending
              ? t("bulkProgress", { done, total: targets.length })
              : mode === "copy"
                ? t("bulkConfirmCopy", { count: targets.length })
                : t("bulkConfirmContinue", { count: targets.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// "Start right away": on = run on the new model now; off = copies are created paused and
// continued tasks only switch model, to be started later.
function StartNowField({
  mode,
  checked,
  disabled,
  onCheckedChange,
}: {
  mode: TaskRerunMode;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const t = useTranslations("taskRerun");
  return (
    <label className="flex items-start gap-2 rounded-md border p-2.5 text-sm">
      <Checkbox
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(next === true)}
      />
      <span className="flex flex-col">
        <span className="font-medium">{t("startNow")}</span>
        <span className="text-muted-foreground text-xs">
          {checked ? t("startNowOn") : mode === "copy" ? t("startNowOffCopy") : t("startNowOffContinue")}
        </span>
      </span>
    </label>
  );
}

// CopyOfBadge marks a task created by "rerun with another model" and links to the task
// it was copied from.
export function CopyOfBadge({ sourceId, sourceName }: { sourceId: string; sourceName?: string }) {
  const t = useTranslations("taskRerun");
  return (
    <Link
      href={`/function/tasks/detail?id=${encodeURIComponent(sourceId)}`}
      className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      title={t("copyBadgeTitle", { id: sourceId, name: sourceName ?? "—" })}
      onClick={(event) => event.stopPropagation()}
    >
      <Badge
        variant="outline"
        className="h-5 gap-1 border-sky-500/50 px-1.5 text-[10px] font-normal text-sky-600 hover:bg-sky-500/10 dark:text-sky-400"
      >
        <CopyIcon className="size-3" />
        {t("copyBadge", { id: sourceId })}
      </Badge>
    </Link>
  );
}
