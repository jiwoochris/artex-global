"use client";

import * as React from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  ArchiveIcon,
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CopyIcon,
  CopyPlusIcon,
  CpuIcon,
  ExternalLinkIcon,
  EyeIcon,
  FolderInputIcon,
  GripVerticalIcon,
  Loader2Icon,
  PaperclipIcon,
  PauseIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  PlayIcon,
  PlusIcon,
  SaveIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  StarIcon,
  StepForwardIcon,
  TagsIcon,
  Trash2Icon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { AssetInterceptRulesEditor } from "@/components/asset-intercept-rules-editor";
import { ProfileOptionLabel, useLLMSourceLabel } from "@/components/llm-source-badge";
import { StatusBadge } from "@/components/status-badge";
import { TablePagination } from "@/components/table-pagination";
import { TaskLLMProfileChain } from "@/components/task-llm-profile-chain";
import {
  BulkTaskModelRerunDialog,
  CopyOfBadge,
  TaskModelRerunDialog,
  type TaskRerunMode,
} from "@/components/task-model-rerun-dialog";
import { TaskTemplateControls } from "@/components/task-template-controls";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError, api } from "@/lib/api";
import { pickableProfiles, useFreeMode } from "@/lib/free-mode";
import { setSelectedFirst, useListInfiniteScroll, useSelectedFirst } from "@/lib/list-scroll";
import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";
import { type SortDirection, useStoredSortPreference } from "@/lib/sort-preference";
import type {
  AssetInterceptRuleInput,
  ChatAttachment,
  Company,
  DeleteTaskOptions,
  DeleteTaskResult,
  LLMProfile,
  Task,
  TaskArchive,
  TaskArchiveState,
  TaskCategory,
  TaskStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";

// fmtBytes renders a human file size for the upload manifest.
function fmtBytes(n: number): string {
  if (n >= 1 << 20) return `${(n / (1 << 20)).toFixed(1)} MB`;
  if (n >= 1 << 10) return `${(n / (1 << 10)).toFixed(1)} KB`;
  return `${n} B`;
}

// appendUploads folds newly-uploaded files' ABSOLUTE paths into the description as a
// Read/Bash-friendly manifest — the worker opens them by path. Keeps one marked block
// (tasksPage.upload.marker): first upload adds the header, later uploads append bullets
// under it. The marker/hint come from the active locale so the description seed matches
// the UI language; the includes() check reuses the same translated marker.
function appendUploads(desc: string, atts: ChatAttachment[], t: Translator): string {
  const marker = t("upload.marker");
  const bullets = atts.map((a) => `- ${a.abs ?? a.path} (${fmtBytes(a.size)})`).join("\n");
  if (desc.includes(marker)) {
    return `${desc.replace(/\s*$/, "")}\n${bullets}\n`;
  }
  const head = desc.trim() ? `${desc.replace(/\s*$/, "")}\n\n` : "";
  return `${head}${marker} ${t("upload.hint")}\n${bullets}\n`;
}

// POLL_MS is the task-list refresh interval. Task state moves on the server (planner /
// worker), so the list has to be pulled; 10s is plenty for status / 进度 / token 变化.
const POLL_MS = 10_000;
const MAX_SOURCE_TASKS = 8;

// fmtTokens renders a compact token count (1234 → 1.2k, 2_000_000 → 2M).
function fmtTokens(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k";
  return String(n);
}

// fmtDuration renders a run duration in seconds as a compact human string.
function fmtDuration(sec: number): string {
  if (sec <= 0) return "—";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// taskDuration is the task's run duration in seconds: created → now while running,
// created → completion for a finished task, else created → last activity. 0 when it
// never ran (no activity yet).
function taskDuration(task: Task, nowSec: number): number {
  const start = task.created_unix ?? 0;
  if (!start) return 0;
  const end =
    task.status === "running"
      ? nowSec
      : task.completed_unix && task.completed_unix > 0
        ? task.completed_unix
        : (task.last_activity_unix ?? 0);
  return end > start ? end - start : 0;
}

// deleteDetails takes only the countable part of the result so callers can pass an
// aggregate accumulated over a bulk delete.
type DeleteCounts = Omit<DeleteTaskResult, "deleted" | "cleanup_warning">;

// 모듈 레벨 함수는 hook 을 호출할 수 없으므로, 번역 함수를 인자로 받아 사용자 노출
// 문자열을 한국어로 만든다(approval-records 선례).
type Translator = ReturnType<typeof useTranslations>;

function deleteDetails(t: Translator, result: DeleteCounts): string[] {
  const details: string[] = [];
  if (result.assets_deleted > 0) details.push(t("delete.detailAssets", { n: result.assets_deleted }));
  if (result.assets_detached > 0) details.push(t("delete.detailAssetsDetached", { n: result.assets_detached }));
  if (result.traffic_deleted > 0) details.push(t("delete.detailTraffic", { n: result.traffic_deleted }));
  if (result.files_deleted) details.push(t("delete.detailFiles"));
  if (result.findings_deleted > 0) details.push(t("delete.detailFindings", { n: result.findings_deleted }));
  if (result.llm_records_deleted > 0) details.push(t("delete.detailLlm", { n: result.llm_records_deleted }));
  return details;
}

function deleteSummary(t: Translator, result: DeleteTaskResult): string {
  const details = deleteDetails(t, result);
  return details.length > 0 ? t("delete.summary", { details: details.join(", ") }) : t("delete.summaryBare");
}

// fmtDateTime renders a unix-seconds timestamp as a compact local date-time
// (MM-DD HH:mm), or "—" when unset.
function fmtDateTime(unix?: number): string {
  if (!unix || unix <= 0) return "—";
  const d = new Date(unix * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// 상태 필터 옵션. 라벨은 렌더 시점에 status.task 네임스페이스로 번역하므로 여기서는
// 값(순서 포함)만 둔다.
const STATUS_OPTIONS: readonly TaskStatus[] = ["created", "queued", "running", "paused", "done", "failed", "timeout"];

// Select 不接受空字符串 value,所以「无分类」在筛选器、新建表单和批量移动里
// 统一用这个哨兵值,提交时再翻译成后端的 null。
const UNCATEGORIZED_VALUE = "uncategorized";

// 可暂停 = 非终态且未暂停,与后端 applyTaskControlWithCause 的门控一致
// (done/failed/timeout 为终态);paused 才可继续。行内按钮与批量控制共用此判断,
// 两边不会出现一个可点、另一个不可点的分歧。
const PAUSABLE_STATUSES = new Set<TaskStatus>(["created", "queued", "running"]);
const ARCHIVABLE_STATUSES = new Set<TaskStatus>(["paused", "done", "failed", "timeout"]);

function taskControlAction(status: TaskStatus): "pause" | "resume" | null {
  if (status === "paused") return "resume";
  if (PAUSABLE_STATUSES.has(status)) return "pause";
  return null;
}

type TaskSortField =
  | "id"
  | "priority"
  | "name"
  | "model"
  | "created"
  | "duration"
  | "status"
  | "goals"
  | "findings"
  | "workers"
  | "tokens";

const TASK_SORT_FIELDS: readonly TaskSortField[] = [
  "id",
  "priority",
  "name",
  "model",
  "created",
  "duration",
  "status",
  "goals",
  "findings",
  "workers",
  "tokens",
];
// Text columns read naturally A→Z on the first click; numeric ones start with the largest.
const TEXT_SORT_FIELDS = new Set<TaskSortField>(["name", "model"]);
const TASK_SORT_PREFERENCE_KEY = "artex_task_list_sort";
const TASK_FILTER_PREFERENCE_KEY = "artex_task_list_filters";

const TASK_STATUS_RANK = new Map(STATUS_OPTIONS.map((status, index) => [status, index]));

function taskIsPinned(task: Task): boolean {
  return task.pinned ?? Boolean(task.pinned_at);
}

function compareTaskIDs(left: string, right: string): number {
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
}

function taskCreatedUnix(task: Task): number {
  if (task.created_unix) return task.created_unix;
  const parsed = Date.parse(task.created_at);
  return Number.isNaN(parsed) ? 0 : Math.floor(parsed / 1000);
}

function taskDisplayName(task: Task): string {
  return (task.name?.trim() || task.description).trim();
}

function taskTokenTotal(task: Task): number {
  const tokens = task.tokens;
  if (!tokens) return 0;
  return tokens.input_tokens + tokens.output_tokens + tokens.cache_read_tokens;
}

function compareFindings(left: Task, right: Task): number {
  const a = left.findings;
  const b = right.findings;
  return (
    (a?.critical ?? 0) - (b?.critical ?? 0) ||
    (a?.high ?? 0) - (b?.high ?? 0) ||
    (a?.medium ?? 0) - (b?.medium ?? 0) ||
    (a?.low ?? 0) - (b?.low ?? 0)
  );
}

function compareGoals(left: Task, right: Task): number {
  const ratio = (task: Task) => (task.goals_total ? (task.goals_met ?? 0) / task.goals_total : 0);
  return ratio(left) - ratio(right) || (left.goals_total ?? 0) - (right.goals_total ?? 0);
}

function compareTasks(
  left: Task,
  right: Task,
  field: TaskSortField,
  direction: SortDirection,
  nowSec: number,
  modelOf: (task: Task) => string,
): number {
  const leftPinned = taskIsPinned(left);
  const rightPinned = taskIsPinned(right);
  if (leftPinned !== rightPinned) return leftPinned ? -1 : 1;
  if (leftPinned && left.pinned_at !== right.pinned_at) {
    return (right.pinned_at ?? "").localeCompare(left.pinned_at ?? "");
  }

  let compared = 0;
  switch (field) {
    case "created":
      compared = taskCreatedUnix(left) - taskCreatedUnix(right);
      break;
    case "duration":
      compared = taskDuration(left, nowSec) - taskDuration(right, nowSec);
      break;
    case "status":
      compared =
        (TASK_STATUS_RANK.get(left.status) ?? 0) - (TASK_STATUS_RANK.get(right.status) ?? 0) ||
        // Inside the queue, keep admission order (#1 first in ascending order).
        (left.queue_position ?? 0) - (right.queue_position ?? 0);
      break;
    case "name":
      compared = taskDisplayName(left).localeCompare(taskDisplayName(right), undefined, {
        numeric: true,
        sensitivity: "base",
      });
      break;
    case "model":
      compared = modelOf(left).localeCompare(modelOf(right), undefined, { numeric: true, sensitivity: "base" });
      break;
    case "goals":
      compared = compareGoals(left, right);
      break;
    case "findings":
      compared = compareFindings(left, right);
      break;
    case "workers":
      compared = (left.in_flight ?? 0) - (right.in_flight ?? 0);
      break;
    case "tokens":
      compared = taskTokenTotal(left) - taskTokenTotal(right);
      break;
    case "priority":
      compared = (left.priority ?? 0) - (right.priority ?? 0);
      break;
    default:
      compared = compareTaskIDs(left.id, right.id);
  }
  if (compared !== 0) return direction === "asc" ? compared : -compared;
  return -compareTaskIDs(left.id, right.id);
}

function resolveTaskModel(
  task: Task,
  profileMap: Map<number, LLMProfile>,
  defaultProfile?: LLMProfile,
): {
  profile?: LLMProfile;
  isDefault: boolean;
  extraCount: number;
  chainLabel: string;
} {
  const chain = task.llm_profile_ids ?? [];
  const explicitId = task.active_llm_profile_id ?? task.llm_profile_id ?? chain[0];
  const profile = explicitId != null ? profileMap.get(explicitId) : defaultProfile;
  const isDefault = explicitId == null;
  const extraCount = chain.length > 1 ? chain.length - 1 : 0;
  const chainNames = chain
    .map((id) => {
      const p = profileMap.get(id);
      return p ? `${p.name} (${p.model})` : `#${id}`;
    })
    .join(" → ");
  return { profile, isDefault, extraCount, chainLabel: chainNames };
}

export default function TasksPage() {
  const t = useTranslations("tasksPage");
  const ts = useTranslations("status");
  const [activeTab, setActiveTab] = React.useState("current");
  const [tasks, setTasks] = React.useState<Task[]>([]);
  const [categories, setCategories] = React.useState<TaskCategory[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = React.useState(false);
  const [llmProfiles, setLlmProfiles] = React.useState<LLMProfile[]>([]);
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<TaskStatus | "all">("all");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [filtersHydrated, setFiltersHydrated] = React.useState(false);
  const [sortPreference, setSortPreference] = useStoredSortPreference(
    TASK_SORT_PREFERENCE_KEY,
    TASK_SORT_FIELDS,
    "id",
    "desc",
  );
  const { field: sortField, direction: sortDirection } = sortPreference;
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  // Infinite scroll (Settings → task list): show the first visibleCount rows and reveal
  // pageSize more each time the sentinel under the table nears the viewport.
  const infiniteScroll = useListInfiniteScroll();
  const [visibleCount, setVisibleCount] = React.useState(20);
  // Selected tasks float to the top (toolbar switch). floatIds lags the live selection
  // while a drag-select is in progress so rows never move under the pointer.
  const selectedFirst = useSelectedFirst();
  const [dragActive, setDragActive] = React.useState(false);
  const [floatIds, setFloatIds] = React.useState<Set<string>>(() => new Set());
  const [nowSec, setNowSec] = React.useState(() => Math.floor(Date.now() / 1000));
  const [batchControlling, setBatchControlling] = React.useState<"pause" | "resume" | null>(null);
  const [movingCategory, setMovingCategory] = React.useState(false);

  React.useEffect(() => {
    const raw = getLocalStorageValue(TASK_FILTER_PREFERENCE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { status?: unknown; category?: unknown };
        if (parsed.status === "all" || STATUS_OPTIONS.some((status) => status === parsed.status)) {
          setStatusFilter(parsed.status as TaskStatus | "all");
        }
        if (
          typeof parsed.category === "string" &&
          (parsed.category === "all" || parsed.category === UNCATEGORIZED_VALUE || /^\d+$/.test(parsed.category))
        ) {
          setCategoryFilter(parsed.category);
        }
      } catch {
        // Ignore malformed or legacy preferences and retain the defaults.
      }
    }
    setFiltersHydrated(true);
  }, []);

  React.useEffect(() => {
    if (!filtersHydrated) return;
    setLocalStorageValue(
      TASK_FILTER_PREFERENCE_KEY,
      JSON.stringify({ status: statusFilter, category: categoryFilter }),
    );
  }, [categoryFilter, filtersHydrated, statusFilter]);

  const profileMap = React.useMemo(() => {
    const map = new Map<number, LLMProfile>();
    for (const p of llmProfiles) {
      const idNum = Number(p.id);
      if (Number.isFinite(idNum)) map.set(idNum, p);
    }
    return map;
  }, [llmProfiles]);

  const defaultLLMProfile = React.useMemo(() => llmProfiles.find((p) => p.is_default), [llmProfiles]);

  // ARTEX-Free: model pickers offer only cost-free profiles. Resolution/display keeps the
  // full list (profileMap / defaultLLMProfile) so tasks already run on a paid model still
  // render their real model.
  const freeMode = useFreeMode();
  const pickerProfiles = React.useMemo(() => pickableProfiles(llmProfiles, freeMode), [llmProfiles, freeMode]);

  const sourceLabelOf = useLLMSourceLabel();
  // For the "copy of #id" badge: the original's display name.
  const taskNameById = React.useMemo(
    () => new Map(tasks.map((task) => [task.id, task.name?.trim() || task.description])),
    [tasks],
  );
  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (categoryFilter === UNCATEGORIZED_VALUE && t.category_id != null) return false;
      if (
        categoryFilter !== "all" &&
        categoryFilter !== UNCATEGORIZED_VALUE &&
        String(t.category_id) !== categoryFilter
      )
        return false;
      if (!q) return true;
      const resolved = resolveTaskModel(t, profileMap, defaultLLMProfile);
      return (
        (t.name ?? "").toLowerCase().includes(q) ||
        (t.category_name ?? "").toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.goal.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        (resolved.profile?.model ?? "").toLowerCase().includes(q) ||
        (resolved.profile?.name ?? "").toLowerCase().includes(q) ||
        (resolved.profile ? sourceLabelOf(resolved.profile).toLowerCase().includes(q) : false)
      );
    });
  }, [tasks, query, statusFilter, categoryFilter, profileMap, defaultLLMProfile, sourceLabelOf]);

  const sortNowSec = sortField === "duration" ? nowSec : 0;
  const ordered = React.useMemo(() => {
    // Tasks on the default profile sort last by model ("~" after letters).
    const modelOf = (task: Task) => {
      const profile = resolveTaskModel(task, profileMap, defaultLLMProfile).profile;
      return profile ? profile.model || profile.name : "~";
    };
    const sorted = [...filtered].sort((left, right) =>
      compareTasks(left, right, sortField, sortDirection, sortNowSec, modelOf),
    );
    if (!selectedFirst || floatIds.size === 0) return sorted;
    return [...sorted.filter((task) => floatIds.has(task.id)), ...sorted.filter((task) => !floatIds.has(task.id))];
  }, [filtered, sortDirection, sortField, sortNowSec, profileMap, defaultLLMProfile, selectedFirst, floatIds]);

  const sortTasksBy = React.useCallback(
    (field: TaskSortField) => {
      setSortPreference((current) => {
        if (current.field !== field) return { field, direction: TEXT_SORT_FIELDS.has(field) ? "asc" : "desc" };
        return { field, direction: current.direction === "asc" ? "desc" : "asc" };
      });
    },
    [setSortPreference],
  );

  // reset to page 1 whenever filters or ordering change
  // biome-ignore lint/correctness/useExhaustiveDependencies: both filters intentionally reset pagination.
  React.useEffect(() => {
    setPage(1);
  }, [query, statusFilter, categoryFilter, sortField, sortDirection]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: filters, ordering and mode intentionally restart the loaded window.
  React.useEffect(() => {
    setVisibleCount(pageSize);
  }, [query, statusFilter, categoryFilter, sortField, sortDirection, pageSize, infiniteScroll]);

  const paginated = React.useMemo(
    () => (infiniteScroll ? ordered.slice(0, visibleCount) : ordered.slice((page - 1) * pageSize, page * pageSize)),
    [infiniteScroll, ordered, page, pageSize, visibleCount],
  );

  const loadMoreRef = React.useRef<HTMLDivElement>(null);
  const hasMore = infiniteScroll && visibleCount < ordered.length;
  // Re-created after every batch: a new observer reports the sentinel's current state, so
  // a tall screen keeps loading until the viewport is filled.
  // biome-ignore lint/correctness/useExhaustiveDependencies: visibleCount re-arms the observer after each batch.
  React.useEffect(() => {
    const el = loadMoreRef.current;
    if (!hasMore || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setVisibleCount((count) => count + pageSize);
      },
      { rootMargin: "0px 0px 600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, pageSize, visibleCount]);

  // 多选删除:选择跨翻页/筛选保留,只在任务真的消失(被删或后端不再返回)时收敛。
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());

  React.useEffect(() => {
    if (!dragActive) setFloatIds(selectedIds);
  }, [dragActive, selectedIds]);

  // Clicking anywhere outside the task list card (menus, dialogs and toasts excepted) or
  // pressing Esc clears the selection.
  const listCardRef = React.useRef<HTMLDivElement>(null);

  // User-resized column widths (px by column key), kept in this browser.
  const [columnWidths, setColumnWidths] = React.useState<ColumnWidths>({});
  const [columnWidthsLoaded, setColumnWidthsLoaded] = React.useState(false);
  React.useEffect(() => {
    try {
      const raw = getLocalStorageValue(TASK_COLUMN_WIDTHS_KEY);
      if (raw) setColumnWidths(JSON.parse(raw) as ColumnWidths);
    } catch {
      // Ignore a malformed value and keep the default widths.
    }
    setColumnWidthsLoaded(true);
  }, []);
  React.useEffect(() => {
    if (columnWidthsLoaded) setLocalStorageValue(TASK_COLUMN_WIDTHS_KEY, JSON.stringify(columnWidths));
  }, [columnWidths, columnWidthsLoaded]);
  const columnWidthContext = React.useMemo(
    () => ({
      widths: columnWidths,
      setWidth: (key: string, width: number) => setColumnWidths((current) => ({ ...current, [key]: width })),
      resetWidth: (key: string) =>
        setColumnWidths((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        }),
    }),
    [columnWidths],
  );

  // User-reordered columns, kept in this browser.
  const [columnOrder, setColumnOrder] = React.useState<string[]>(() => [...DEFAULT_COLUMN_ORDER]);
  const [columnOrderLoaded, setColumnOrderLoaded] = React.useState(false);
  React.useEffect(() => {
    try {
      const raw = getLocalStorageValue(TASK_COLUMN_ORDER_KEY);
      if (raw) setColumnOrder(normalizeColumnOrder(JSON.parse(raw)));
    } catch {
      // Ignore a malformed value and keep the default order.
    }
    setColumnOrderLoaded(true);
  }, []);
  React.useEffect(() => {
    if (columnOrderLoaded) setLocalStorageValue(TASK_COLUMN_ORDER_KEY, JSON.stringify(columnOrder));
  }, [columnOrder, columnOrderLoaded]);
  const isDefaultOrder = columnOrder.join(",") === DEFAULT_COLUMN_ORDER.join(",");

  // Drag-to-reorder a column by its header. Mouse events with a ~6px threshold (native HTML5
  // drag is hard to drive and clashes with the resize handle); commit only on mouseup.
  const [dragColKey, setDragColKey] = React.useState<string | null>(null);
  const [dropMarker, setDropMarker] = React.useState<DropMarker | null>(null);
  const markerRef = React.useRef<DropMarker | null>(null);
  const computeMarker = React.useCallback((clientX: number): DropMarker | null => {
    const ths = Array.from(document.querySelectorAll<HTMLElement>("th[data-col-key]"))
      .map((th) => ({ key: th.dataset.colKey ?? "", rect: th.getBoundingClientRect() }))
      .filter((it) => it.rect.width > 0 && it.key && it.key !== "select");
    if (ths.length === 0) return null;
    for (const it of ths) {
      if (clientX < it.rect.left + it.rect.width / 2) return { key: it.key, side: "left" };
    }
    return { key: ths[ths.length - 1].key, side: "right" };
  }, []);
  const startColumnDrag = React.useCallback(
    (colKey: string, event: React.MouseEvent) => {
      if (event.button !== 0 || colKey === "select") return;
      const startX = event.clientX;
      let dragging = false;
      const move = (e: MouseEvent) => {
        if (!dragging && Math.abs(e.clientX - startX) < 6) return;
        if (!dragging) {
          dragging = true;
          setDragColKey(colKey);
          document.body.style.userSelect = "none";
          document.body.style.cursor = "grabbing";
        }
        const m = computeMarker(e.clientX);
        markerRef.current = m;
        setDropMarker(m);
      };
      const end = () => {
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", end);
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
        if (dragging) {
          // Swallow the click that mouseup would otherwise fire on the header, so the drop
          // does not also trigger a sort.
          const swallow = (ce: MouseEvent) => {
            ce.stopPropagation();
            ce.preventDefault();
            window.removeEventListener("click", swallow, true);
          };
          window.addEventListener("click", swallow, true);
          const m = markerRef.current;
          if (m && m.key !== colKey) {
            setColumnOrder((prev) => {
              const arr = prev.filter((k) => k !== colKey);
              const base = arr.indexOf(m.key);
              if (base < 0) return prev;
              let idx = m.side === "left" ? base : base + 1;
              if (idx < 1) idx = 1; // keep "select" pinned first
              arr.splice(idx, 0, colKey);
              return arr;
            });
          }
        }
        markerRef.current = null;
        setDragColKey(null);
        setDropMarker(null);
      };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", end);
    },
    [computeMarker],
  );
  const columnDragContext = React.useMemo(
    () => ({ startDrag: startColumnDrag, dragColKey, marker: dropMarker }),
    [startColumnDrag, dragColKey, dropMarker],
  );

  // The table keeps fixed column widths and scrolls sideways when the card is narrower;
  // track whether it can scroll left/right to show the header scroll buttons.
  const tableAreaRef = React.useRef<HTMLDivElement>(null);
  const [tableScroll, setTableScroll] = React.useState({ left: false, right: false });
  const tableContainer = () =>
    tableAreaRef.current?.querySelector<HTMLElement>("[data-slot='table-container']") ?? null;
  const hasTable = tasks.length > 0 && filtered.length > 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-attach when the table mounts or unmounts.
  React.useEffect(() => {
    const el = tableAreaRef.current?.querySelector<HTMLElement>("[data-slot='table-container']");
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setTableScroll((current) => (current.left === left && current.right === right ? current : { left, right }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    const table = el.querySelector("table");
    if (table) observer.observe(table);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [hasTable]);
  const scrollTable = (direction: 1 | -1) => {
    const el = tableContainer();
    el?.scrollBy({ left: direction * Math.max(200, el.clientWidth * 0.6), behavior: "smooth" });
  };
  const hasSelection = selectedIds.size > 0;
  React.useEffect(() => {
    if (!hasSelection) return;
    const keep =
      "[role='menu'], [role='dialog'], [role='alertdialog'], [role='listbox'], [data-sonner-toaster], [data-radix-popper-content-wrapper]";
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || listCardRef.current?.contains(target) || target.closest(keep)) return;
      setSelectedIds(new Set());
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("[role='dialog'], [role='alertdialog'], [role='menu']"))
        return;
      setSelectedIds(new Set());
    };
    // Capture phase: runs before an open dialog/menu handles the same Esc and closes, so
    // Esc that closes a dialog does not also clear the selection.
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [hasSelection]);

  React.useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const live = new Set(tasks.map((t) => t.id));
      const next = new Set([...prev].filter((id) => live.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [tasks]);

  const toggleSelected = React.useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const pageIds = React.useMemo(() => paginated.map((t) => t.id), [paginated]);
  const pageSelectedCount = React.useMemo(
    () => pageIds.filter((id) => selectedIds.has(id)).length,
    [pageIds, selectedIds],
  );
  let headerChecked: boolean | "indeterminate" = false;
  if (pageIds.length > 0 && pageSelectedCount === pageIds.length) {
    headerChecked = true;
  } else if (pageSelectedCount > 0) {
    headerChecked = "indeterminate";
  }

  const toggleSelectedPage = React.useCallback(
    (checked: boolean) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of pageIds) {
          if (checked) next.add(id);
          else next.delete(id);
        }
        return next;
      });
    },
    [pageIds],
  );

  // Drag-to-select: press on a row and drag up/down; every row between the press row and
  // the pointer takes the press row's new state (select, or unselect when it started
  // selected). Near the top/bottom edge of the scroll area the list scrolls on its own.
  // Latest values go through refs so the row callback stays stable for React.memo.
  const pageIdsRef = React.useRef(pageIds);
  const selectedIdsRef = React.useRef(selectedIds);
  React.useEffect(() => {
    pageIdsRef.current = pageIds;
    selectedIdsRef.current = selectedIds;
  }, [pageIds, selectedIds]);

  const startRowDrag = React.useCallback((id: string, event: React.MouseEvent<HTMLTableRowElement>) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select, [contenteditable='true'], [role='menuitem']")) return;
    const onCheckbox = Boolean(target.closest("[role='checkbox']"));
    const onLink = Boolean(target.closest("a"));
    // Other buttons (pause, pin, delete…) keep their own click; dragging from them is ignored.
    if (!onCheckbox && target.closest("button")) return;
    const anchor = pageIdsRef.current.indexOf(id);
    if (anchor < 0) return;
    // Stops the browser's native link drag and text selection while sweeping rows.
    if (onLink) event.preventDefault();

    const base = new Set(selectedIdsRef.current);
    const mode = !base.has(id);
    const row = event.currentTarget;
    const scroller = findScrollParent(row);
    let last = anchor;
    let moved = false;
    let pointerY = event.clientY;
    let pointerX = event.clientX;
    let frame = 0;

    const applyRange = (index: number) => {
      if (index === last) return;
      last = index;
      if (index !== anchor) moved = true;
      const ids = pageIdsRef.current;
      const [lo, hi] = anchor < index ? [anchor, index] : [index, anchor];
      const next = new Set(base);
      for (let i = lo; i <= hi; i++) {
        if (mode) next.add(ids[i]);
        else next.delete(ids[i]);
      }
      setSelectedIds(next);
    };
    const rowUnderPointer = () => {
      const el = document.elementFromPoint(pointerX, pointerY)?.closest<HTMLElement>("tr[data-task-index]");
      if (el) applyRange(Number(el.dataset.taskIndex));
    };
    const edgeScroll = () => {
      frame = 0;
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      const bottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight;
      const edge = 48;
      let dy = 0;
      if (pointerY < top + edge) dy = -Math.ceil((top + edge - pointerY) / 3);
      else if (pointerY > bottom - edge) dy = Math.ceil((pointerY - (bottom - edge)) / 3);
      if (dy === 0) return;
      if (scroller) scroller.scrollTop += dy;
      else window.scrollBy(0, dy);
      rowUnderPointer();
      frame = requestAnimationFrame(edgeScroll);
    };
    const onMove = (e: MouseEvent) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
      rowUnderPointer();
      if (moved && !frame) frame = requestAnimationFrame(edgeScroll);
    };
    const prevUserSelect = document.body.style.userSelect;
    const onUp = () => {
      setDragActive(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (frame) cancelAnimationFrame(frame);
      document.body.style.userSelect = prevUserSelect;
      // A plain click on the row body toggles it; checkbox and link clicks keep their own behaviour.
      if (!moved && !onCheckbox && !onLink) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      }
    };
    document.body.style.userSelect = "none";
    setDragActive(true);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, []);

  // lastRef holds the previous poll's serialized payload: the list is re-fetched every
  // POLL_MS but usually comes back unchanged, and setTasks on an identical payload would
  // re-render the whole page for nothing. Bail out when it matches.
  const lastRef = React.useRef<string>("");

  const load = React.useCallback(() => {
    api
      .tasks()
      .then((r) => {
        const next = r.tasks.map((t) => (t.id === r.active ? { ...t, active: true } : t));
        const sig = JSON.stringify(next);
        if (sig === lastRef.current) return;
        lastRef.current = sig;
        setTasks(next);
      })
      .catch(() => {
        // Polling is best-effort; the next interval retries automatically.
      });
  }, []);

  // Manual queue priority (settable next to the ID) and queue reorder (▲▼ when the
  // "Queued" filter is active). Both write the task's priority; IDs are never touched.
  const queuedOrder = React.useMemo(
    () =>
      tasks
        .filter((task) => task.status === "queued")
        .sort((a, b) => (a.queue_position ?? 0) - (b.queue_position ?? 0))
        .map((task) => task.id),
    [tasks],
  );
  // Largest priority in view — the green→red importance scale is relative to it.
  const maxPriority = React.useMemo(() => tasks.reduce((m, task) => Math.max(m, task.priority ?? 0), 0), [tasks]);
  const setTaskPriority = React.useCallback(
    async (id: string, priority: number) => {
      try {
        await api.setTaskPriority(id, priority);
        load();
      } catch (error) {
        toast.error(t("priority.setFailed", { msg: (error as Error).message }));
      }
    },
    [load, t],
  );
  const moveQueued = React.useCallback(
    async (id: string, dir: "up" | "down") => {
      const order = [...queuedOrder];
      const i = order.indexOf(id);
      if (i < 0) return;
      const j = dir === "up" ? i - 1 : i + 1;
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      try {
        await api.reorderQueue(order);
        load();
      } catch (error) {
        toast.error(t("priority.setFailed", { msg: (error as Error).message }));
      }
    },
    [queuedOrder, load, t],
  );

  const loadCategories = React.useCallback(() => {
    api
      .taskCategories()
      .then((next) => {
        setCategories(next);
        setCategoriesLoaded(true);
      })
      .catch(() => {
        // Category management remains retryable without blocking the task list.
      });
  }, []);

  const loadLLMProfiles = React.useCallback(() => {
    api
      .llmProfiles()
      .then((next) => {
        setLlmProfiles(next);
      })
      .catch(() => {
        // Model badges gracefully fall back to profile id when profiles fail to load.
      });
  }, []);

  React.useEffect(() => {
    load();
    loadCategories();
    loadLLMProfiles();
    const i = setInterval(load, POLL_MS);
    return () => clearInterval(i);
  }, [load, loadCategories, loadLLMProfiles]);

  const refreshCategoriesAndTasks = React.useCallback(() => {
    lastRef.current = "";
    loadCategories();
    load();
  }, [load, loadCategories]);

  const applyTaskCategoryMove = React.useCallback(
    (taskID: string, category: TaskCategory | null) => {
      setTasks((current) => {
        const next = current.map((task) =>
          task.id === taskID ? { ...task, category_id: category?.id, category_name: category?.name } : task,
        );
        lastRef.current = JSON.stringify(next);
        return next;
      });
      loadCategories();
    },
    [loadCategories],
  );

  React.useEffect(() => {
    if (!categoriesLoaded) return;
    if (categoryFilter === "all" || categoryFilter === UNCATEGORIZED_VALUE) return;
    if (!categories.some((category) => String(category.id) === categoryFilter)) setCategoryFilter("all");
  }, [categories, categoriesLoaded, categoryFilter]);

  // 只在确有 running 任务时才每秒 tick——其余情况「运行时长」是静态值,空转的 tick 会白白
  // 重渲染整张表。
  const hasRunning = React.useMemo(() => tasks.some((t) => t.status === "running"), [tasks]);

  // tick every second so running tasks' 运行时长 counts up live.
  React.useEffect(() => {
    if (!hasRunning) return;
    setNowSec(Math.floor(Date.now() / 1000));
    const i = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(i);
  }, [hasRunning]);

  const deleteTask = React.useCallback(
    async (id: string, options: DeleteTaskOptions) => {
      try {
        const result = await api.deleteTask(id, options);
        if (result.cleanup_warning) {
          toast.warning(t("toast.deleteWarn", { summary: deleteSummary(t, result), warning: result.cleanup_warning }));
        } else {
          toast.success(deleteSummary(t, result));
        }
        load();
      } catch (e) {
        toast.error(t("toast.deleteFailed", { msg: (e as Error).message }));
        throw e;
      }
    },
    [load, t],
  );

  // controlTask 是行内暂停/继续:批量走 controlTasksBatch,单行走单任务接口,省去
  // 「先勾选再点批量」。清空 lastRef 让下一次轮询即使负载相同也照单接收,否则状态
  // 回写会被去重挡掉、按钮看起来没反应。
  const controlTask = React.useCallback(
    async (id: string, action: "pause" | "resume") => {
      try {
        const result = await api.controlTask(id, action);
        toast.success(
          action === "pause"
            ? t("toast.paused", { id })
            : t("toast.resumed", { id, queued: result.queued ? "yes" : "no" }),
        );
      } catch (e) {
        toast.error(t("toast.controlFailed", { action, msg: (e as Error).message }));
      } finally {
        // 无论成败都刷新:失败多半是状态已变化,重新拉取才能让按钮回到正确形态。
        lastRef.current = "";
        load();
      }
    },
    [load, t],
  );

  // After a rerun the new or revived task must show up at once, not on the next poll.
  const refreshAfterRerun = React.useCallback(() => {
    lastRef.current = "";
    load();
  }, [load]);

  const renameTask = React.useCallback(
    async (task: Task, name: string) => {
      try {
        await api.renameTask(task.id, name);
        toast.success(t("toast.renamed", { id: task.id }));
        lastRef.current = "";
        load();
      } catch (error) {
        toast.error(t("toast.renameFailed", { msg: (error as Error).message }));
        throw error;
      }
    },
    [load, t],
  );

  const toggleTaskPinned = React.useCallback(
    async (task: Task) => {
      const pinned = taskIsPinned(task);
      try {
        await api.pinTask(task.id, !pinned);
        toast.success(pinned ? t("toast.unpinned", { id: task.id }) : t("toast.pinned", { id: task.id }));
        lastRef.current = "";
        load();
      } catch (error) {
        toast.error(t("toast.pinFailed", { pinned: pinned ? "yes" : "no", msg: (error as Error).message }));
        throw error;
      }
    },
    [load, t],
  );

  const queueTaskArchive = React.useCallback(
    async (task: Task) => {
      try {
        await api.archiveTask(task.id);
        toast.success(t("toast.archiveQueued", { id: task.id }));
        setActiveTab("archived");
        lastRef.current = "";
        load();
      } catch (error) {
        toast.error(t("toast.archiveFailed", { msg: (error as Error).message }));
        throw error;
      }
    },
    [load, t],
  );

  const switchTaskModel = React.useCallback(
    async (task: Task, profile: LLMProfile) => {
      const profileId = Number(profile.id);
      try {
        await api.updateTaskLLMProfiles(task.id, [profileId], profileId);
        toast.success(t("contextMenu.modelUpdated", { id: task.id, model: profile.model || profile.name }));
        lastRef.current = "";
        load();
      } catch (error) {
        toast.error(t("contextMenu.modelFailed", { msg: (error as Error).message }));
      }
    },
    [load, t],
  );

  const moveSingleTaskCategory = React.useCallback(
    async (task: Task, category: TaskCategory | null) => {
      try {
        await api.updateTaskCategory(task.id, category?.id);
        applyTaskCategoryMove(task.id, category);
        toast.success(
          t("contextMenu.categoryUpdated", {
            id: task.id,
            target: category?.name ?? t("filter.uncategorized"),
          }),
        );
      } catch (error) {
        toast.error(t("contextMenu.categoryFailed", { msg: (error as Error).message }));
      }
    },
    [applyTaskCategoryMove, t],
  );

  // deleteTasks 逐个删除所选任务:后端没有批量接口,且单次删除会连带清理资产/流量/文件,
  // 串行执行以免一次性打爆后端;成功的从选中集移除,失败的保留以便重试。
  const deleteTasks = React.useCallback(
    async (ids: string[], options: DeleteTaskOptions, onProgress: (done: number) => void) => {
      const total: DeleteCounts = {
        assets_deleted: 0,
        assets_detached: 0,
        traffic_deleted: 0,
        files_deleted: false,
        findings_deleted: 0,
        llm_records_deleted: 0,
      };
      const deleted: string[] = [];
      const failed: { id: string; message: string }[] = [];
      const warnings: string[] = [];

      for (const id of ids) {
        try {
          const r = await api.deleteTask(id, options);
          total.assets_deleted += r.assets_deleted;
          total.assets_detached += r.assets_detached;
          total.traffic_deleted += r.traffic_deleted;
          total.files_deleted = total.files_deleted || r.files_deleted;
          total.findings_deleted += r.findings_deleted;
          total.llm_records_deleted += r.llm_records_deleted;
          if (r.cleanup_warning) warnings.push(`#${id}: ${r.cleanup_warning}`);
          deleted.push(id);
        } catch (e) {
          failed.push({ id, message: (e as Error).message });
        }
        onProgress(deleted.length + failed.length);
      }

      if (deleted.length > 0) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const id of deleted) next.delete(id);
          return next;
        });
        const details = deleteDetails(t, total);
        const summary =
          details.length > 0
            ? t("batch.deletedDetails", { count: deleted.length, details: details.join(", ") })
            : t("batch.deleted", { count: deleted.length });
        if (warnings.length > 0) {
          toast.warning(t("batch.deleteWarn", { summary, warnings: warnings.join(", ") }));
        } else {
          toast.success(summary);
        }
      }
      if (failed.length > 0) {
        const items = failed
          .slice(0, 3)
          .map((f) => `#${f.id} (${f.message})`)
          .join(", ");
        toast.error(
          t("batch.deleteFailed", { count: failed.length, items, truncated: failed.length > 3 ? "yes" : "no" }),
        );
      }
      load();
    },
    [load, t],
  );

  const selectedTasks = React.useMemo(() => tasks.filter((task) => selectedIds.has(task.id)), [tasks, selectedIds]);
  const pausableTaskIDs = React.useMemo(
    () => selectedTasks.filter((task) => taskControlAction(task.status) === "pause").map((task) => task.id),
    [selectedTasks],
  );
  const resumableTaskIDs = React.useMemo(
    () => selectedTasks.filter((task) => taskControlAction(task.status) === "resume").map((task) => task.id),
    [selectedTasks],
  );
  const archivableTaskIDs = React.useMemo(
    () => selectedTasks.filter((task) => ARCHIVABLE_STATUSES.has(task.status) && !task.queued).map((task) => task.id),
    [selectedTasks],
  );

  const archiveSelectedTasks = React.useCallback(async () => {
    if (archivableTaskIDs.length === 0) return;
    const result = await api.archiveTasks(archivableTaskIDs);
    const succeeded = result.items.filter((item) => item.ok);
    const failed = result.items.filter((item) => !item.ok);
    if (succeeded.length > 0) toast.success(t("batch.archiveQueued", { count: succeeded.length }));
    if (failed.length > 0) {
      const items = failed
        .slice(0, 3)
        .map((item) => `#${item.id} (${item.error || t("batch.statusChanged")})`)
        .join(", ");
      toast.error(t("batch.archiveFailed", { count: failed.length, items }));
    }
    setSelectedIds(new Set());
    setActiveTab("archived");
    lastRef.current = "";
    load();
  }, [archivableTaskIDs, load, t]);

  const controlSelectedTasks = React.useCallback(
    async (action: "pause" | "resume", ids: string[]) => {
      if (ids.length === 0 || batchControlling) return;
      if (ids.length > 100) {
        toast.error(t("batch.controlLimit"));
        return;
      }
      setBatchControlling(action);
      try {
        const result = await api.controlTasksBatch(ids, action);
        const succeeded = result.items.filter((item) => item.ok);
        const failed = result.items.filter((item) => !item.ok);
        if (succeeded.length > 0) {
          toast.success(
            action === "pause"
              ? t("batch.paused", { count: succeeded.length })
              : t("batch.resumed", {
                  count: succeeded.length,
                  queued: succeeded.some((item) => item.queued) ? "yes" : "no",
                }),
          );
        }
        if (failed.length > 0) {
          const items = failed
            .slice(0, 3)
            .map((item) => `#${item.id} (${item.error || t("batch.statusChanged")})`)
            .join(", ");
          toast.error(
            t("batch.controlFailed", { count: failed.length, items, truncated: failed.length > 3 ? "yes" : "no" }),
          );
        }
        lastRef.current = "";
        load();
      } catch (error) {
        toast.error(t("batch.controlBatchFailed", { action, msg: (error as Error).message }));
      } finally {
        setBatchControlling(null);
      }
    },
    [batchControlling, load, t],
  );

  // 后端把整批分类写入放在一个事务里，所以失败项只可能是勾选后又被删掉的任务。
  const moveSelectedTasksCategory = React.useCallback(
    async (categoryID?: number) => {
      const ids = [...selectedIds];
      if (ids.length === 0 || movingCategory) return;
      if (ids.length > 100) {
        toast.error(t("batch.moveLimit"));
        return;
      }
      setMovingCategory(true);
      try {
        const result = await api.updateTasksCategory(ids, categoryID);
        const succeeded = result.items.filter((item) => item.ok);
        const failed = result.items.filter((item) => !item.ok);
        const target = result.category?.name ?? t("filter.uncategorized");
        if (succeeded.length > 0) {
          toast.success(t("batch.moved", { count: succeeded.length, target }));
          setSelectedIds(new Set());
        }
        if (failed.length > 0) {
          const items = failed
            .slice(0, 3)
            .map((item) => `#${item.id} (${item.error || t("batch.taskGone")})`)
            .join(", ");
          toast.error(
            t("batch.moveFailed", { count: failed.length, items, truncated: failed.length > 3 ? "yes" : "no" }),
          );
        }
        refreshCategoriesAndTasks();
      } catch (error) {
        toast.error(t("batch.moveCategoryFailed", { msg: (error as Error).message }));
      } finally {
        setMovingCategory(false);
      }
    },
    [movingCategory, refreshCategoriesAndTasks, selectedIds, t],
  );

  // Right-click on a row that is part of a multi-selection applies the menu to every
  // selected task. These run per task (the backend has no batch pin/model endpoint) and
  // report one toast for the whole set.
  const [bulkArchiveOpen, setBulkArchiveOpen] = React.useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const [bulkRerunMode, setBulkRerunMode] = React.useState<TaskRerunMode | null>(null);

  const runForSelected = React.useCallback(
    async (call: (task: Task) => Promise<unknown>, success: (count: number) => string) => {
      const failed: string[] = [];
      let ok = 0;
      for (const task of selectedTasks) {
        try {
          await call(task);
          ok++;
        } catch (error) {
          failed.push(`#${task.id} (${(error as Error).message})`);
        }
      }
      if (ok > 0) toast.success(success(ok));
      if (failed.length > 0) {
        toast.error(t("contextMenu.bulkFailed", { count: failed.length, items: failed.slice(0, 3).join(", ") }));
      }
      lastRef.current = "";
      load();
    },
    [load, selectedTasks, t],
  );

  const bulkMenu = React.useMemo<BulkMenuState>(() => {
    const allPinned = selectedTasks.length > 0 && selectedTasks.every(taskIsPinned);
    return {
      count: selectedTasks.length,
      pausableIDs: pausableTaskIDs,
      resumableIDs: resumableTaskIDs,
      archivableCount: archivableTaskIDs.length,
      allPinned,
      categories,
      llmProfiles: pickerProfiles,
      busy: batchControlling !== null || movingCategory,
      onControl: (action, ids) => void controlSelectedTasks(action, ids),
      onTogglePinned: () =>
        void runForSelected(
          (task) => api.pinTask(task.id, !allPinned),
          (count) => t("contextMenu.bulkPinDone", { count }),
        ),
      onSwitchModel: (profile) =>
        void runForSelected(
          (task) => api.updateTaskLLMProfiles(task.id, [Number(profile.id)], Number(profile.id)),
          (count) => t("contextMenu.bulkModelUpdated", { count, model: profile.model || profile.name }),
        ),
      onMoveCategory: (categoryID) => void moveSelectedTasksCategory(categoryID),
      onCopyIds: () => {
        const ids = selectedTasks.map((task) => task.id);
        if (typeof navigator !== "undefined" && navigator.clipboard) {
          void navigator.clipboard
            .writeText(ids.join(", "))
            .then(() => toast.success(t("contextMenu.bulkCopiedIds", { count: ids.length })));
        }
      },
      onArchive: () => setBulkArchiveOpen(true),
      onDelete: () => setBulkDeleteOpen(true),
      onRerun: (mode) => setBulkRerunMode(mode),
    };
  }, [
    archivableTaskIDs.length,
    batchControlling,
    categories,
    controlSelectedTasks,
    pickerProfiles,
    moveSelectedTasksCategory,
    movingCategory,
    pausableTaskIDs,
    resumableTaskIDs,
    runForSelected,
    selectedTasks,
    t,
  ]);

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-4">
      <TabsList className="mx-4 lg:mx-6">
        <TabsTrigger value="current">{t("tab.current")}</TabsTrigger>
        <TabsTrigger value="archived">{t("tab.archived")}</TabsTrigger>
      </TabsList>
      <TabsContent value="current">
        <Card ref={listCardRef}>
          <CardContent className="flex flex-col gap-3 px-0 pt-4 sm:gap-4 sm:pt-6">
            <div className="flex flex-wrap items-center gap-2 px-3 lg:px-6">
              <div className="relative min-w-0 flex-1 basis-40 sm:max-w-xs">
                <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
                <Input
                  placeholder={t("filter.searchPlaceholder")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-8"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label={t("filter.clearSearch")}
                    className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2"
                  >
                    <XIcon className="size-4" />
                  </button>
                )}
              </div>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as TaskStatus | "all")}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder={t("filter.statusPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">{t("filter.allStatus")}</SelectItem>
                    {STATUS_OPTIONS.map((status) => (
                      <SelectItem key={status} value={status}>
                        {ts(`task.${status}`)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder={t("filter.categoryPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">{t("filter.allCategory")}</SelectItem>
                    <SelectItem value={UNCATEGORIZED_VALUE}>{t("filter.uncategorized")}</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={String(category.id)}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <span className="text-muted-foreground text-xs tabular-nums">
                {t("count", { shown: filtered.length, total: tasks.length })}
              </span>
              <Label className="text-muted-foreground flex items-center gap-1.5 text-xs font-normal">
                <Switch
                  size="sm"
                  checked={selectedFirst}
                  onCheckedChange={(checked) => setSelectedFirst(checked === true)}
                />
                {t("selectedFirst")}
              </Label>
              <Button
                size="sm"
                variant={sortField === "priority" ? "secondary" : "ghost"}
                className="h-7 text-xs"
                onClick={() => sortTasksBy("priority")}
                title={t("sortByPriorityTitle")}
              >
                <ArrowDownIcon className="size-3.5" />
                {t("sortByPriority")}
              </Button>
              {Object.keys(columnWidths).length > 0 && (
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setColumnWidths({})}>
                  {t("resetColumnWidths")}
                </Button>
              )}
              {!isDefaultOrder && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() => setColumnOrder([...DEFAULT_COLUMN_ORDER])}
                >
                  {t("resetColumnOrder")}
                </Button>
              )}
              {selectedIds.size > 0 && (
                <>
                  <span className="text-xs tabular-nums">{t("selected", { count: selectedIds.size })}</span>
                  <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
                    {t("clearSelection")}
                  </Button>
                  {pausableTaskIDs.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={batchControlling !== null}
                      onClick={() => void controlSelectedTasks("pause", pausableTaskIDs)}
                    >
                      {batchControlling === "pause" ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <PauseIcon data-icon="inline-start" />
                      )}
                      {t("batchPause", { count: pausableTaskIDs.length })}
                    </Button>
                  )}
                  {resumableTaskIDs.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={batchControlling !== null}
                      onClick={() => void controlSelectedTasks("resume", resumableTaskIDs)}
                    >
                      {batchControlling === "resume" ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <PlayIcon data-icon="inline-start" />
                      )}
                      {t("batchResume", { count: resumableTaskIDs.length })}
                    </Button>
                  )}
                  {archivableTaskIDs.length > 0 && (
                    <ArchiveConfirmDialog
                      count={archivableTaskIDs.length}
                      onConfirm={archiveSelectedTasks}
                      open={bulkArchiveOpen}
                      onOpenChange={setBulkArchiveOpen}
                      trigger={
                        <Button size="sm" variant="outline">
                          <ArchiveIcon data-icon="inline-start" />
                          {t("batchArchive", { count: archivableTaskIDs.length })}
                        </Button>
                      }
                    />
                  )}
                  <MoveTasksCategoryDialog
                    categories={categories}
                    count={selectedIds.size}
                    moving={movingCategory}
                    onMove={moveSelectedTasksCategory}
                  />
                  {bulkRerunMode && (
                    <BulkTaskModelRerunDialog
                      tasks={selectedTasks}
                      profiles={llmProfiles}
                      mode={bulkRerunMode}
                      open
                      onOpenChange={(open) => {
                        if (!open) setBulkRerunMode(null);
                      }}
                      onDone={(succeeded) => {
                        // Finished ids leave the selection; failures stay selected for a retry.
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          for (const id of succeeded) next.delete(id);
                          return next;
                        });
                        refreshAfterRerun();
                      }}
                    />
                  )}
                  <BulkDeleteTasksDialog
                    ids={[...selectedIds]}
                    onDelete={deleteTasks}
                    open={bulkDeleteOpen}
                    onOpenChange={setBulkDeleteOpen}
                  />
                </>
              )}
              <ConcurrencySettingsDialog />
              <CategoryManagementSheet
                categories={categories}
                tasks={tasks}
                onChanged={refreshCategoriesAndTasks}
                onTaskMoved={applyTaskCategoryMove}
              />
              <CreateTaskSheet
                tasks={tasks}
                categories={categories}
                onCreated={refreshCategoriesAndTasks}
                onCategoriesChanged={refreshCategoriesAndTasks}
              />
            </div>

            {tasks.length === 0 ? (
              <div className="text-muted-foreground mx-4 flex items-center justify-center rounded-lg border border-dashed py-20 text-sm lg:mx-6">
                {t("empty.noTasks")}
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-muted-foreground mx-4 flex items-center justify-center rounded-lg border border-dashed py-20 text-sm lg:mx-6">
                {t("empty.noMatch")}
              </div>
            ) : (
              /* @container 로 표가 차지하는 "본문" 폭에 반응한다(뷰포트가 아니라).
                 사이드바가 펼쳐지면 같은 뷰포트라도 본문이 좁아지므로, 뷰포트 기준
                 반응형으로는 중간 폭에서 열이 겹친다. 폭이 좁아지면 우선순위 낮은 열
                 (설명·목표 진행도·Worker·생성/실행 시각·Token)부터 숨겨, 고정된 「동작」
                 열이 다른 열 위에 겹치지 않게 한다. */
              <ColumnWidthContext.Provider value={columnWidthContext}>
                <ColumnOrderContext.Provider value={columnOrder}>
                  <ColumnDragContext.Provider value={columnDragContext}>
                    <BulkMenuContext.Provider value={bulkMenu}>
                      <div ref={tableAreaRef} className="@container relative min-w-0">
                        {/* Left/right scroll buttons over the header row, shown only when the table is
                      wider than the card and can scroll that way. */}
                        {tableScroll.left && (
                          <Button
                            size="icon-sm"
                            variant="outline"
                            className="bg-background/90 absolute top-1.5 left-1 z-20 rounded-full shadow-sm"
                            aria-label={t("scrollLeft")}
                            onClick={() => scrollTable(-1)}
                          >
                            <ChevronLeftIcon />
                          </Button>
                        )}
                        {tableScroll.right && (
                          <Button
                            size="icon-sm"
                            variant="outline"
                            className="bg-background/90 absolute top-1.5 right-1 z-20 rounded-full shadow-sm"
                            aria-label={t("scrollRight")}
                            onClick={() => scrollTable(1)}
                          >
                            <ChevronRightIcon />
                          </Button>
                        )}
                        {/* Fixed column widths must leave room for the auto-width Name column: when
                    they summed past the table width, Name collapsed to 0px and the headers
                    drew over each other. Wide labels (Findings C/H/M/L, Token, Description)
                    now appear only once the container is wide enough, and every header
                    clips with an ellipsis instead of spilling into its neighbour. */}
                        <Table className="w-full table-fixed **:data-[slot='table-cell']:px-1.5 @3xl:**:data-[slot='table-cell']:px-2.5 @6xl:**:data-[slot='table-cell']:px-3.5 **:data-[slot='table-head']:overflow-hidden **:data-[slot='table-head']:text-ellipsis **:data-[slot='table-head']:px-1.5 @3xl:**:data-[slot='table-head']:px-2.5 @6xl:**:data-[slot='table-head']:px-3.5">
                          <TableHeader className="[&_tr]:border-t">
                            <TableRow>
                              {(() => {
                                const headCells: Record<string, React.ReactNode> = {
                                  select: (
                                    <ResizableTableHead colKey="select" className="w-8 @3xl:w-9 @6xl:w-11">
                                      <Checkbox
                                        checked={headerChecked}
                                        onCheckedChange={(checked) => toggleSelectedPage(checked === true)}
                                        aria-label={t("table.selectAllAria")}
                                      />
                                    </ResizableTableHead>
                                  ),
                                  id: (
                                    <SortableTaskHead
                                      field="id"
                                      label="ID"
                                      activeField={sortField}
                                      direction={sortDirection}
                                      className="w-12 font-mono @3xl:w-15"
                                      onSort={sortTasksBy}
                                    />
                                  ),
                                  priority: (
                                    <SortableTaskHead
                                      field="priority"
                                      label={t("table.priority")}
                                      title={t("table.priorityTitle")}
                                      align="center"
                                      activeField={sortField}
                                      direction={sortDirection}
                                      className="w-[58px] @3xl:w-[64px]"
                                      onSort={sortTasksBy}
                                    >
                                      <span className="hidden @xl:inline">{t("table.priority")}</span>
                                      <span className="@xl:hidden">{t("table.priorityShort")}</span>
                                    </SortableTaskHead>
                                  ),
                                  name: (
                                    <SortableTaskHead
                                      field="name"
                                      label={t("table.name")}
                                      activeField={sortField}
                                      direction={sortDirection}
                                      onSort={sortTasksBy}
                                      className="w-[220px] @3xl:w-[260px]"
                                    />
                                  ),
                                  description: (
                                    <ResizableTableHead
                                      colKey="description"
                                      className="hidden w-[200px] @min-[100rem]:table-cell"
                                    >
                                      {t("table.description")}
                                    </ResizableTableHead>
                                  ),
                                  goal: (
                                    <ResizableTableHead colKey="goal" className="hidden w-[180px] @2xl:table-cell">
                                      {t("table.target")}
                                    </ResizableTableHead>
                                  ),
                                  model: (
                                    <SortableTaskHead
                                      field="model"
                                      label={t("table.model")}
                                      activeField={sortField}
                                      direction={sortDirection}
                                      onSort={sortTasksBy}
                                      className="w-[150px] @2xl:w-[170px]"
                                    />
                                  ),
                                  status: (
                                    <SortableTaskHead
                                      field="status"
                                      label={t("table.status")}
                                      activeField={sortField}
                                      direction={sortDirection}
                                      className="w-[78px] @3xl:w-[92px]"
                                      onSort={sortTasksBy}
                                    />
                                  ),
                                  goals: (
                                    <SortableTaskHead
                                      field="goals"
                                      label={t("table.goalProgress")}
                                      title={t("table.goalProgress")}
                                      align="center"
                                      activeField={sortField}
                                      direction={sortDirection}
                                      onSort={sortTasksBy}
                                      className="hidden w-[64px] @xl:table-cell @5xl:w-[76px] @min-[120rem]:w-[112px]"
                                    >
                                      <span className="hidden @min-[120rem]:inline">{t("table.goalProgress")}</span>
                                      <span className="@min-[120rem]:hidden">{t("table.goalProgressShort")}</span>
                                    </SortableTaskHead>
                                  ),
                                  findings: (
                                    <SortableTaskHead
                                      field="findings"
                                      label={t("table.findings")}
                                      title={t("table.findingsTitle")}
                                      align="center"
                                      activeField={sortField}
                                      direction={sortDirection}
                                      onSort={sortTasksBy}
                                      className="w-[88px] @5xl:w-[96px] @min-[120rem]:w-[190px]"
                                    >
                                      <span className="hidden @min-[120rem]:inline">
                                        {t("table.findings")}{" "}
                                        <span className="text-muted-foreground font-normal">
                                          {t("table.findingsSub")}
                                        </span>
                                      </span>
                                      <span className="@min-[120rem]:hidden">{t("table.findingsShort")}</span>
                                    </SortableTaskHead>
                                  ),
                                  workers: (
                                    <SortableTaskHead
                                      field="workers"
                                      label={t("table.runningWorker")}
                                      title={t("table.runningWorker")}
                                      align="center"
                                      activeField={sortField}
                                      direction={sortDirection}
                                      onSort={sortTasksBy}
                                      className="hidden w-[48px] @3xl:table-cell @5xl:w-[56px] @min-[120rem]:w-[136px]"
                                    >
                                      <span className="hidden @min-[120rem]:inline">{t("table.runningWorker")}</span>
                                      <span className="@min-[120rem]:hidden">{t("table.runningWorkerShort")}</span>
                                    </SortableTaskHead>
                                  ),
                                  created: (
                                    <SortableTaskHead
                                      field="created"
                                      label={t("table.created")}
                                      activeField={sortField}
                                      direction={sortDirection}
                                      align="right"
                                      className="hidden w-[104px] @6xl:table-cell"
                                      onSort={sortTasksBy}
                                    />
                                  ),
                                  duration: (
                                    <SortableTaskHead
                                      field="duration"
                                      label={t("table.duration")}
                                      activeField={sortField}
                                      direction={sortDirection}
                                      align="right"
                                      className="hidden w-[96px] @6xl:table-cell"
                                      onSort={sortTasksBy}
                                    />
                                  ),
                                  tokens: (
                                    <SortableTaskHead
                                      field="tokens"
                                      label="Token"
                                      title={t("table.tokensTitle")}
                                      align="right"
                                      activeField={sortField}
                                      direction={sortDirection}
                                      onSort={sortTasksBy}
                                      className="hidden w-[84px] @7xl:table-cell @min-[112rem]:w-[150px]"
                                    />
                                  ),
                                  actions: (
                                    <ResizableTableHead
                                      colKey="actions"
                                      className="w-[92px] text-right @3xl:w-[100px] @5xl:w-[200px]"
                                    >
                                      {t("table.actions")}
                                    </ResizableTableHead>
                                  ),
                                };
                                return columnOrder.map((k) => <React.Fragment key={k}>{headCells[k]}</React.Fragment>);
                              })()}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {paginated.map((task, index) => (
                              <TaskRow
                                key={task.id}
                                task={task}
                                rowIndex={index}
                                onRowMouseDown={startRowDrag}
                                multiSelected={selectedIds.size > 1 && selectedIds.has(task.id)}
                                copySourceName={
                                  task.copy_of_task_id ? taskNameById.get(task.copy_of_task_id) : undefined
                                }
                                // running 任务才吃 nowSec;其余行传 0 —— props 不变,memo 就能拦下每秒 tick
                                // 带来的整表重渲染,只让在跑的那几行走时长。
                                nowSec={task.status === "running" ? nowSec : 0}
                                profileMap={profileMap}
                                defaultLLMProfile={defaultLLMProfile}
                                llmProfiles={pickerProfiles}
                                categories={categories}
                                onDelete={deleteTask}
                                onControl={controlTask}
                                onRename={renameTask}
                                onTogglePinned={toggleTaskPinned}
                                onArchive={queueTaskArchive}
                                onSwitchModel={switchTaskModel}
                                onMoveCategory={moveSingleTaskCategory}
                                onRefresh={refreshAfterRerun}
                                selected={selectedIds.has(task.id)}
                                onSelectedChange={toggleSelected}
                                priority={task.priority ?? 0}
                                maxPriority={maxPriority}
                                showQueueControls={statusFilter === "queued"}
                                onSetPriority={setTaskPriority}
                                onMoveQueued={moveQueued}
                              />
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </BulkMenuContext.Provider>
                  </ColumnDragContext.Provider>
                </ColumnOrderContext.Provider>
              </ColumnWidthContext.Provider>
            )}
            {hasMore && <div ref={loadMoreRef} aria-hidden className="h-px" />}
            <TablePagination
              page={page}
              pageSize={pageSize}
              total={filtered.length}
              infiniteShown={infiniteScroll ? paginated.length : undefined}
              onPageChange={setPage}
              onPageSizeChange={(nextPageSize) => {
                setPageSize(nextPageSize);
                setPage(1);
              }}
            />
            {/* Always-visible count while tasks are selected, even after scrolling the list. */}
            {selectedIds.size > 0 && (
              <div className="bg-background fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border px-4 py-1.5 text-sm shadow-lg">
                <span className="font-medium tabular-nums">{t("selected", { count: selectedIds.size })}</span>
                <Button size="sm" variant="ghost" className="h-7" onClick={() => setSelectedIds(new Set())}>
                  {t("clearSelection")}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="archived">
        <TaskArchivesPanel onChanged={load} />
      </TabsContent>
    </Tabs>
  );
}

// findScrollParent returns the nearest ancestor that scrolls vertically, or null when the
// window itself scrolls. Drag-to-select uses it to auto-scroll near the list's edges.
function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let node = el?.parentElement ?? null; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

function taskSortIcon(active: boolean, direction: SortDirection) {
  if (!active) {
    // Inactive columns show the icon only on hover so narrow headers keep their label.
    return <ArrowUpDownIcon className="hidden size-3.5 shrink-0 opacity-60 group-hover/sort:inline-block" />;
  }
  if (direction === "asc") return <ArrowUpIcon className="size-3.5 shrink-0" />;
  return <ArrowDownIcon className="size-3.5 shrink-0" />;
}

// Column widths the user dragged on the tasks table, by column key (px). Columns without
// an entry keep their responsive default widths. Stored in this browser only.
const TASK_COLUMN_WIDTHS_KEY = "artex_tasks_column_widths";
const MIN_COLUMN_WIDTH = 36;

type ColumnWidths = Record<string, number>;
const ColumnWidthContext = React.createContext<{
  widths: ColumnWidths;
  setWidth: (key: string, width: number) => void;
  resetWidth: (key: string) => void;
} | null>(null);

function useColumnWidthStyle(key: string): React.CSSProperties | undefined {
  const width = React.useContext(ColumnWidthContext)?.widths[key];
  return width ? { width } : undefined;
}

// User-reorderable column order. The header cells and the body cells are both emitted
// by mapping over this one key list, so dragging a header moves its whole column. Widths
// are keyed the same way, so a moved column keeps its width.
const TASK_COLUMN_ORDER_KEY = "artex_tasks_column_order";
const DEFAULT_COLUMN_ORDER = [
  "select",
  "id",
  "priority",
  "name",
  "description",
  "goal",
  "model",
  "status",
  "goals",
  "findings",
  "workers",
  "created",
  "duration",
  "tokens",
  "actions",
] as const;

// Keep only known keys, drop dupes, force "select" first, and append any key missing from a
// stale saved order — otherwise a column added later would silently never render.
function normalizeColumnOrder(input: unknown): string[] {
  const known = new Set<string>(DEFAULT_COLUMN_ORDER);
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(input)) {
    for (const k of input) {
      if (typeof k === "string" && known.has(k) && !seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
  }
  for (const k of DEFAULT_COLUMN_ORDER) if (!seen.has(k)) out.push(k);
  return ["select", ...out.filter((k) => k !== "select")];
}

type DropMarker = { key: string; side: "left" | "right" };

// Stable: holds only the order array, so TaskRow (memoized) re-renders on an actual reorder,
// not on every mouse move during a drag.
const ColumnOrderContext = React.createContext<string[]>(DEFAULT_COLUMN_ORDER as unknown as string[]);
function useColumnOrder(): string[] {
  return React.useContext(ColumnOrderContext);
}

// Volatile: changes on every drag move. Used only by the header cells.
const ColumnDragContext = React.createContext<{
  startDrag: (colKey: string, event: React.MouseEvent) => void;
  dragColKey: string | null;
  marker: DropMarker | null;
} | null>(null);

// ColumnResizeHandle is the drag strip on a header's right edge: drag to resize the
// column, double-click to return it to its default width.
function ColumnResizeHandle({ colKey }: { colKey: string }) {
  const t = useTranslations("tasksPage");
  const ctx = React.useContext(ColumnWidthContext);
  if (!ctx) return null;
  const start = (event: React.MouseEvent<HTMLSpanElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const th = event.currentTarget.closest("th");
    if (!th) return;
    const startX = event.clientX;
    const startWidth = th.getBoundingClientRect().width;
    const move = (e: MouseEvent) =>
      ctx.setWidth(colKey, Math.max(MIN_COLUMN_WIDTH, Math.round(startWidth + e.clientX - startX)));
    const end = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", end);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", end);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: pointer-only resize strip; the table stays usable without it.
    <span
      aria-hidden
      title={t("resizeColumn")}
      onMouseDown={start}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation();
        ctx.resetWidth(colKey);
      }}
      className="absolute top-0 right-0 z-10 h-full w-2 cursor-col-resize select-none after:absolute after:inset-y-2 after:right-0 after:w-px after:bg-border hover:after:w-0.5 hover:after:bg-primary"
    />
  );
}

// Shared drag wiring for a header cell: mousedown starts a reorder, and an insertion line is
// drawn when this column is the current drop target. "select" is pinned, so it never drags.
function useColumnDragProps(colKey: string) {
  const ctx = React.useContext(ColumnDragContext);
  const movable = colKey !== "select";
  const onMouseDown = (e: React.MouseEvent) => {
    if (movable) ctx?.startDrag(colKey, e);
  };
  const line =
    ctx?.dragColKey && ctx.marker?.key === colKey ? (
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-primary",
          ctx.marker.side === "left" ? "-left-px" : "-right-px",
        )}
      />
    ) : null;
  return {
    onMouseDown,
    line,
    className: cn(movable && "cursor-grab", ctx?.dragColKey === colKey && "opacity-40"),
  };
}

function ResizableTableHead({
  colKey,
  className,
  children,
}: {
  colKey: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const drag = useColumnDragProps(colKey);
  return (
    <TableHead
      data-col-key={colKey}
      className={cn("relative", drag.className, className)}
      style={useColumnWidthStyle(colKey)}
      onMouseDown={drag.onMouseDown}
    >
      <ColumnResizeHandle colKey={colKey} />
      {drag.line}
      {children}
    </TableHead>
  );
}

function SortableTaskHead({
  field,
  label,
  activeField,
  direction,
  align = "left",
  className,
  title,
  children,
  onSort,
  colKey,
}: {
  colKey?: string;
  field: TaskSortField;
  label: string;
  activeField: TaskSortField;
  direction: SortDirection;
  align?: "left" | "right" | "center";
  className?: string;
  title?: string;
  children?: React.ReactNode;
  onSort: (field: TaskSortField) => void;
}) {
  const t = useTranslations("tasksPage");
  const key = colKey ?? field;
  const drag = useColumnDragProps(key);
  const active = activeField === field;
  let ariaSort: React.AriaAttributes["aria-sort"] = "none";
  if (active) ariaSort = direction === "asc" ? "ascending" : "descending";

  let actionLabel = t("sort.default", { label });
  if (active) actionLabel = t("sort.active", { label, direction });

  return (
    <TableHead
      data-col-key={key}
      className={cn("relative", drag.className, className)}
      aria-sort={ariaSort}
      title={title}
      style={useColumnWidthStyle(key)}
      onMouseDown={drag.onMouseDown}
    >
      <ColumnResizeHandle colKey={key} />
      {drag.line}
      <button
        type="button"
        className={cn(
          "group/sort inline-flex h-full w-full min-w-0 items-center gap-1 outline-none focus-visible:underline",
          align === "right" && "justify-end",
          align === "center" && "justify-center",
        )}
        aria-label={actionLabel}
        onClick={() => onSort(field)}
      >
        <span className="min-w-0 truncate">{children ?? label}</span>
        {taskSortIcon(active, direction)}
      </button>
    </TableHead>
  );
}

function ConcurrencySettingsDialog() {
  const t = useTranslations("tasksPage");
  const [open, setOpen] = React.useState(false);
  const [enabled, setEnabled] = React.useState(false);
  const [limit, setLimit] = React.useState("5");
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    api
      .settings()
      .then((settings) => {
        setEnabled(!!settings.task_concurrency_enabled);
        setLimit(String(settings.task_concurrency_limit ?? 5));
      })
      .catch(() => {
        // Keep the dialog usable with defaults; reopening retries the request.
      })
      .finally(() => setLoading(false));
  }, [open]);

  async function save() {
    const nextLimit = Math.max(1, Math.floor(Number(limit) || 5));
    setSaving(true);
    try {
      await api.setSettings({ task_concurrency_enabled: enabled, task_concurrency_limit: nextLimit });
      toast.success(enabled ? t("concurrency.enabledToast", { count: nextLimit }) : t("concurrency.disabledToast"));
      setOpen(false);
    } catch (error) {
      toast.error(t("concurrency.saveFailed", { msg: (error as Error).message }));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="ml-auto" aria-label={t("concurrency.aria")}>
          <SlidersHorizontalIcon /> {t("concurrency.trigger")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("concurrency.title")}</DialogTitle>
          <DialogDescription>{t("concurrency.description")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 py-2">
          <div className="flex items-center justify-between gap-4">
            <div className="grid gap-1">
              <Label htmlFor="task-concurrency-enabled">{t("concurrency.enableLabel")}</Label>
              <span className="text-muted-foreground text-xs">{t("concurrency.defaultOff")}</span>
            </div>
            <Switch id="task-concurrency-enabled" checked={enabled} onCheckedChange={setEnabled} disabled={loading} />
          </div>
          {enabled && (
            <div className="grid gap-2">
              <Label htmlFor="task-concurrency-limit">{t("concurrency.limitLabel")}</Label>
              <Input
                id="task-concurrency-limit"
                type="number"
                min={1}
                className="w-32"
                value={limit}
                onChange={(event) => setLimit(event.target.value)}
                disabled={loading}
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t("concurrency.cancel")}</Button>
          </DialogClose>
          <Button onClick={save} disabled={loading || saving}>
            {saving && <Loader2Icon className="animate-spin" />} {t("concurrency.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// TaskRow renders one row of the task table. Memoized so the per-second 运行时长 tick and
// the POLL_MS list refresh only re-render the rows whose data actually moved — a table page
// is 20 rows × (StatusBadge + Link + a Radix AlertDialog tree), far too heavy to rebuild
// wholesale on every parent render.
// PriorityControl sits next to the task ID: a settable manual queue priority (click to
// edit; higher = admitted sooner), plus ▲▼ reorder buttons shown only on the Queued
// filter. Its mousedown stops propagation so touching it never starts the row drag-select.
// importanceStyle maps a priority onto a green→red scale (highest = green), relative to the
// largest priority currently in view, for an at-a-glance "most important first" read.
function importanceStyle(priority: number, maxPriority: number): React.CSSProperties | undefined {
  if (priority <= 0 || maxPriority <= 0) return undefined;
  const ratio = Math.max(0, Math.min(1, priority / maxPriority));
  const hue = Math.round(ratio * 140); // 0 = red (least), 140 = green (most important)
  return {
    backgroundColor: `hsl(${hue} 72% 45% / 0.18)`,
    color: `hsl(${hue} 70% 38%)`,
    borderColor: `hsl(${hue} 65% 45% / 0.45)`,
  };
}

function PriorityControl({
  taskId,
  priority,
  maxPriority,
  showMove,
  onSet,
  onMove,
}: {
  taskId: string;
  priority: number;
  maxPriority: number;
  showMove: boolean;
  onSet: (id: string, priority: number) => void;
  onMove: (id: string, dir: "up" | "down") => void;
}) {
  const t = useTranslations("tasksPage");
  const [editing, setEditing] = React.useState(false);
  const [val, setVal] = React.useState(String(priority));
  React.useEffect(() => {
    if (!editing) setVal(String(priority));
  }, [priority, editing]);
  const color = importanceStyle(priority, maxPriority);
  const commit = () => {
    setEditing(false);
    const n = Math.max(0, Math.trunc(Number(val))); // priority is a non-negative rank
    if (val.trim() !== "" && Number.isFinite(n) && n !== priority) onSet(taskId, n);
    else setVal(String(priority));
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: pointer guard so the priority control never starts a row drag.
    <span className="flex items-center gap-0.5" onMouseDown={(e) => e.stopPropagation()}>
      {editing ? (
        <Input
          autoFocus
          type="number"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") {
              setEditing(false);
              setVal(String(priority));
            }
          }}
          className="h-5 w-12 px-1 text-[11px] tabular-nums"
          aria-label={t("priority.edit")}
        />
      ) : (
        <button
          type="button"
          title={t("priority.edit")}
          onClick={() => setEditing(true)}
          style={color}
          className={cn(
            "rounded border px-1 text-[10px] font-medium tabular-nums",
            color ? "border" : "border-transparent text-muted-foreground hover:bg-muted",
          )}
        >
          P{priority}
        </button>
      )}
      {showMove && (
        <span className="flex flex-col leading-none">
          <button
            type="button"
            title={t("priority.moveUp")}
            onClick={() => onMove(taskId, "up")}
            className="text-muted-foreground hover:text-foreground"
          >
            <ChevronUpIcon className="size-3" />
          </button>
          <button
            type="button"
            title={t("priority.moveDown")}
            onClick={() => onMove(taskId, "down")}
            className="text-muted-foreground hover:text-foreground"
          >
            <ChevronDownIcon className="size-3" />
          </button>
        </span>
      )}
    </span>
  );
}

const TaskRow = React.memo(function TaskRow({
  task,
  nowSec,
  profileMap,
  defaultLLMProfile,
  llmProfiles,
  categories,
  onDelete,
  onControl,
  onRename,
  onTogglePinned,
  onArchive,
  onSwitchModel,
  onMoveCategory,
  onRefresh,
  selected,
  onSelectedChange,
  rowIndex,
  onRowMouseDown,
  multiSelected,
  copySourceName,
  priority,
  maxPriority,
  showQueueControls,
  onSetPriority,
  onMoveQueued,
}: {
  task: Task;
  copySourceName?: string;
  priority: number;
  maxPriority: number;
  showQueueControls: boolean;
  onSetPriority: (id: string, priority: number) => void;
  onMoveQueued: (id: string, dir: "up" | "down") => void;
  rowIndex: number;
  onRowMouseDown: (id: string, event: React.MouseEvent<HTMLTableRowElement>) => void;
  multiSelected: boolean;
  nowSec: number;
  profileMap: Map<number, LLMProfile>;
  defaultLLMProfile?: LLMProfile;
  llmProfiles: LLMProfile[];
  categories: TaskCategory[];
  onDelete: (id: string, options: DeleteTaskOptions) => Promise<void>;
  onControl: (id: string, action: "pause" | "resume") => Promise<void>;
  onRename: (task: Task, name: string) => Promise<void>;
  onTogglePinned: (task: Task) => Promise<void>;
  onArchive: (task: Task) => Promise<void>;
  onSwitchModel: (task: Task, profile: LLMProfile) => Promise<void>;
  onMoveCategory: (task: Task, category: TaskCategory | null) => Promise<void>;
  onRefresh: () => void;
  selected: boolean;
  onSelectedChange: (id: string, checked: boolean) => void;
}) {
  const t = useTranslations("tasksPage");
  const tRerun = useTranslations("taskRerun");
  const sourceLabel = useLLMSourceLabel();
  const router = useRouter();
  const columnOrder = useColumnOrder();
  const [renaming, setRenaming] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [rerunMode, setRerunMode] = React.useState<TaskRerunMode | null>(null);

  const detailHref = `/function/tasks/detail?id=${encodeURIComponent(task.id)}`;
  const controlAction = taskControlAction(task.status);
  const pinned = taskIsPinned(task);
  const archiveReason = archiveBlockReason(t, task);
  const resolvedModel = resolveTaskModel(task, profileMap, defaultLLMProfile);
  const activeProfileId = resolvedModel.profile ? Number(resolvedModel.profile.id) : undefined;
  const modelLabel = resolvedModel.profile
    ? resolvedModel.profile.model || resolvedModel.profile.name
    : t("row.modelDefault");
  const modelTooltip = resolvedModel.profile
    ? [
        `${resolvedModel.profile.name} (${resolvedModel.profile.model})`,
        sourceLabel(resolvedModel.profile),
        resolvedModel.isDefault ? `[${t("row.modelDefault")}]` : "",
        resolvedModel.chainLabel ? `Chain: ${resolvedModel.chainLabel}` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : t("row.modelDefault");

  const copyText = (value: string, message: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(value).then(() => toast.success(message));
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <TableRow
          className="group border-border/60 data-[state=open]:bg-muted/70"
          data-state={selected ? "selected" : undefined}
          data-task-index={rowIndex}
          onMouseDown={(event) => onRowMouseDown(task.id, event)}
        >
          {(() => {
            const bodyCells: Record<string, React.ReactNode> = {
              select: (
                <TableCell>
                  <Checkbox
                    checked={selected}
                    onCheckedChange={(checked) => onSelectedChange(task.id, checked === true)}
                    aria-label={t("row.selectAria", { id: task.id })}
                  />
                </TableCell>
              ),
              id: (
                <TableCell className="overflow-hidden">
                  <code className="bg-muted rounded px-1 py-0.5 font-mono text-xs">{task.id}</code>
                </TableCell>
              ),
              priority: (
                <TableCell className="overflow-hidden text-center">
                  <PriorityControl
                    taskId={task.id}
                    priority={priority}
                    maxPriority={maxPriority}
                    showMove={showQueueControls}
                    onSet={onSetPriority}
                    onMove={onMoveQueued}
                  />
                </TableCell>
              ),
              name: (
                <TableCell className="min-w-0 overflow-hidden font-medium">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <TaskNameEditor task={task} onRename={onRename} editing={renaming} onEditingChange={setRenaming} />
                    {task.copy_of_task_id && (
                      <CopyOfBadge sourceId={task.copy_of_task_id} sourceName={copySourceName} />
                    )}
                    {task.active && <StarIcon className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />}
                    {pinned && <PinIcon className="text-primary size-3.5 shrink-0" aria-label={t("row.pinnedBadge")} />}
                  </div>
                </TableCell>
              ),
              description: (
                <TableCell className="text-muted-foreground hidden overflow-hidden @min-[100rem]:table-cell">
                  <Link
                    href={detailHref}
                    className="block truncate rounded-sm hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    title={task.description}
                  >
                    {task.description}
                  </Link>
                </TableCell>
              ),
              goal: (
                <TableCell className="text-muted-foreground hidden truncate @2xl:table-cell" title={task.goal}>
                  {task.goal}
                </TableCell>
              ),
              model: (
                <TableCell className="min-w-0 overflow-hidden" title={modelTooltip}>
                  <div className="flex min-w-0 items-center gap-1">
                    {/* Clicking the model opens the model actions; mousedown is stopped so it does not start a drag-select. */}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="min-w-0 max-w-full rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={t("contextMenu.switchModel")}
                          onMouseDown={(event) => event.stopPropagation()}
                        >
                          <Badge
                            variant={resolvedModel.isDefault ? "outline" : "secondary"}
                            className={cn(
                              "h-5 max-w-full cursor-pointer truncate px-1.5 font-mono text-[11px] font-normal hover:border-ring",
                              resolvedModel.isDefault && "text-muted-foreground",
                            )}
                          >
                            <span className="truncate">{modelLabel}</span>
                          </Badge>
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-60">
                        <DropdownMenuSub>
                          <DropdownMenuSubTrigger>
                            <CpuIcon />
                            <span>{t("contextMenu.switchModel")}</span>
                          </DropdownMenuSubTrigger>
                          <DropdownMenuSubContent className="max-h-80 w-80 overflow-y-auto">
                            {llmProfiles.length === 0 ? (
                              <DropdownMenuItem disabled>{t("contextMenu.noProfiles")}</DropdownMenuItem>
                            ) : (
                              llmProfiles.map((profile) => (
                                <DropdownMenuItem
                                  key={profile.id}
                                  onSelect={() => void onSwitchModel(task, profile)}
                                  className="justify-between gap-2"
                                >
                                  <ProfileOptionLabel profile={profile} />
                                  {activeProfileId === Number(profile.id) && !resolvedModel.isDefault && (
                                    <CheckIcon className="text-primary size-3.5 shrink-0" />
                                  )}
                                </DropdownMenuItem>
                              ))
                            )}
                          </DropdownMenuSubContent>
                        </DropdownMenuSub>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem disabled={llmProfiles.length === 0} onSelect={() => setRerunMode("copy")}>
                          <CopyPlusIcon />
                          <span>{tRerun("copyAction")}</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={llmProfiles.length === 0} onSelect={() => setRerunMode("continue")}>
                          <StepForwardIcon />
                          <span>{tRerun("continueAction")}</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    {resolvedModel.extraCount > 0 && (
                      <span className="text-muted-foreground shrink-0 text-[10px] tabular-nums">
                        +{resolvedModel.extraCount}
                      </span>
                    )}
                  </div>
                </TableCell>
              ),
              status: (
                <TableCell className="overflow-hidden">
                  <span className="inline-flex items-center gap-1">
                    <StatusBadge domain="task" value={task.status} dot />
                    {task.queue_position ? (
                      <span
                        className="text-muted-foreground font-mono text-[10px] tabular-nums"
                        title={t("row.queuePosition", { position: task.queue_position })}
                      >
                        #{task.queue_position}
                      </span>
                    ) : null}
                  </span>
                </TableCell>
              ),
              goals: (
                <TableCell className="text-muted-foreground hidden text-center text-xs tabular-nums @xl:table-cell">
                  {typeof task.goals_total === "number" && task.goals_total > 0 ? (
                    `${task.goals_met}/${task.goals_total}`
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              ),
              findings: (
                <TableCell className="overflow-hidden text-center text-xs tabular-nums">
                  {(() => {
                    const f = task.findings;
                    const total = f ? f.critical + f.high + f.medium + f.low : 0;
                    if (!f || total === 0) return <span className="text-muted-foreground">0</span>;
                    // Each non-zero count links to this task's findings of that severity.
                    const seg = (n: number, cls: string, severity: string) =>
                      n > 0 ? (
                        <Link
                          href={`/function/findings?task=${encodeURIComponent(task.id)}&severity=${severity}`}
                          className={cn(
                            cls,
                            "rounded-sm px-px hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          )}
                          title={t(`row.openFindings.${severity}`)}
                        >
                          {n}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">{n}</span>
                      );
                    return (
                      <span className="font-medium whitespace-nowrap" title={t("table.findingsTitle")}>
                        {seg(f.critical, "text-rose-600 dark:text-rose-400", "critical")}
                        <span className="text-muted-foreground">/</span>
                        {seg(f.high, "text-red-600 dark:text-red-400", "high")}
                        <span className="text-muted-foreground">/</span>
                        {seg(f.medium, "text-amber-600 dark:text-amber-400", "medium")}
                        <span className="text-muted-foreground">/</span>
                        {seg(f.low, "text-slate-600 dark:text-slate-400", "low")}
                      </span>
                    );
                  })()}
                </TableCell>
              ),
              workers: (
                <TableCell className="hidden text-center text-xs tabular-nums @3xl:table-cell">
                  {task.in_flight && task.in_flight > 0 ? (
                    <span className="text-foreground font-medium">{task.in_flight}</span>
                  ) : (
                    <span className="text-muted-foreground">0</span>
                  )}
                </TableCell>
              ),
              created: (
                <TableCell className="text-muted-foreground hidden text-right text-xs whitespace-nowrap tabular-nums @6xl:table-cell">
                  {fmtDateTime(task.created_unix)}
                </TableCell>
              ),
              duration: (
                <TableCell className="hidden text-right text-xs whitespace-nowrap tabular-nums @6xl:table-cell">
                  {(() => {
                    const secs = taskDuration(task, nowSec);
                    if (secs <= 0) return <span className="text-muted-foreground">—</span>;
                    return (
                      <span className={task.status === "running" ? "text-foreground" : "text-muted-foreground"}>
                        {fmtDuration(secs)}
                      </span>
                    );
                  })()}
                </TableCell>
              ),
              tokens: (
                <TableCell
                  className="hidden overflow-hidden text-right text-xs whitespace-nowrap tabular-nums @7xl:table-cell"
                  title={
                    task.tokens
                      ? t("row.tokenTitle", {
                          input: task.tokens.input_tokens,
                          cache: task.tokens.cache_read_tokens,
                          output: task.tokens.output_tokens,
                        })
                      : undefined
                  }
                >
                  {task.tokens && (
                    <span className="text-foreground @min-[112rem]:hidden">{fmtTokens(taskTokenTotal(task))}</span>
                  )}
                  {task.tokens ? (
                    <span className="text-muted-foreground hidden @min-[112rem]:inline">
                      {t("row.tokenIn")} <span className="text-foreground">{fmtTokens(task.tokens.input_tokens)}</span>
                      {` · ${t("row.tokenCache")} `}
                      <span className="text-foreground">{fmtTokens(task.tokens.cache_read_tokens)}</span>
                      {` · ${t("row.tokenOut")} `}
                      <span className="text-foreground">{fmtTokens(task.tokens.output_tokens)}</span>
                    </span>
                  ) : (
                    "—"
                  )}
                </TableCell>
              ),
              actions: (
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-0.5">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      className="@5xl:size-8"
                      asChild
                      aria-label={t("row.viewDetail")}
                      title={t("row.viewDetail")}
                    >
                      <Link href={detailHref}>
                        <EyeIcon />
                      </Link>
                    </Button>
                    <TaskControlButton task={task} onControl={onControl} compact />
                    <span className="hidden @5xl:inline-flex">
                      <TaskPinAction task={task} onTogglePinned={onTogglePinned} />
                    </span>
                    <span className="hidden @5xl:inline-flex">
                      <TaskArchiveAction
                        task={task}
                        onArchive={onArchive}
                        open={archiveOpen}
                        onOpenChange={setArchiveOpen}
                      />
                    </span>
                    <DeleteTaskDialog
                      task={task}
                      onDelete={onDelete}
                      open={deleteOpen}
                      onOpenChange={setDeleteOpen}
                      compact
                    />
                  </div>
                </TableCell>
              ),
            };
            return columnOrder.map((k) => <React.Fragment key={k}>{bodyCells[k]}</React.Fragment>);
          })()}
        </TableRow>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        {multiSelected ? (
          <BulkTaskMenuItems />
        ) : (
          <>
            <ContextMenuLabel className="truncate font-mono">
              #{task.id} · {task.name?.trim() || t("row.unnamed")}
            </ContextMenuLabel>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => router.push(detailHref)}>
              <EyeIcon />
              <span>{t("row.viewDetail")}</span>
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => window.open(detailHref, "_blank", "noopener,noreferrer")}>
              <ExternalLinkIcon />
              <span>{t("contextMenu.openNewTab")}</span>
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem
              disabled={!controlAction}
              onSelect={() => {
                if (controlAction) void onControl(task.id, controlAction);
              }}
            >
              {controlAction === "resume" ? <PlayIcon /> : <PauseIcon />}
              <span>{controlAction === "resume" ? t("row.resumeTask") : t("row.pauseTask")}</span>
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => setRenaming(true)}>
              <PencilIcon />
              <span>{t("row.renameTitle")}</span>
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => void onTogglePinned(task)}>
              {pinned ? <PinOffIcon /> : <PinIcon />}
              <span>{pinned ? t("row.unpinTitle") : t("row.pinTitle")}</span>
            </ContextMenuItem>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                <CpuIcon />
                <span>{t("contextMenu.switchModel")}</span>
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="max-h-80 w-80 overflow-y-auto">
                {llmProfiles.length === 0 ? (
                  <ContextMenuItem disabled>{t("contextMenu.noProfiles")}</ContextMenuItem>
                ) : (
                  llmProfiles.map((profile) => {
                    const isSelected = activeProfileId === Number(profile.id) && !resolvedModel.isDefault;
                    return (
                      <ContextMenuItem
                        key={profile.id}
                        onSelect={() => void onSwitchModel(task, profile)}
                        className="justify-between gap-2"
                      >
                        <ProfileOptionLabel profile={profile} />
                        {isSelected && <CheckIcon className="text-primary size-3.5 shrink-0" />}
                      </ContextMenuItem>
                    );
                  })
                )}
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuItem disabled={llmProfiles.length === 0} onSelect={() => setRerunMode("copy")}>
              <CopyPlusIcon />
              <span>{tRerun("copyAction")}</span>
            </ContextMenuItem>
            <ContextMenuItem disabled={llmProfiles.length === 0} onSelect={() => setRerunMode("continue")}>
              <StepForwardIcon />
              <span>{tRerun("continueAction")}</span>
            </ContextMenuItem>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                <FolderInputIcon />
                <span>{t("contextMenu.changeCategory")}</span>
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="max-h-64 w-52 overflow-y-auto">
                <ContextMenuItem onSelect={() => void onMoveCategory(task, null)} className="justify-between gap-2">
                  <span>{t("filter.uncategorized")}</span>
                  {task.category_id == null && <CheckIcon className="text-primary size-3.5 shrink-0" />}
                </ContextMenuItem>
                {categories.map((category) => (
                  <ContextMenuItem
                    key={category.id}
                    onSelect={() => void onMoveCategory(task, category)}
                    className="justify-between gap-2"
                  >
                    <span className="truncate">{category.name}</span>
                    {task.category_id === category.id && <CheckIcon className="text-primary size-3.5 shrink-0" />}
                  </ContextMenuItem>
                ))}
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => copyText(task.id, t("contextMenu.copiedId", { id: task.id }))}>
              <CopyIcon />
              <span>{t("contextMenu.copyId")}</span>
            </ContextMenuItem>
            <ContextMenuItem
              onSelect={() => copyText(task.name?.trim() || task.description || task.id, t("contextMenu.copiedName"))}
            >
              <CopyIcon />
              <span>{t("contextMenu.copyName")}</span>
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem disabled={Boolean(archiveReason)} onSelect={() => setArchiveOpen(true)}>
              <ArchiveIcon />
              <span>{t("contextMenu.archive")}</span>
            </ContextMenuItem>
            <ContextMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
              <Trash2Icon />
              <span>{t("contextMenu.delete")}</span>
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
      {rerunMode && (
        <TaskModelRerunDialog
          task={task}
          profiles={llmProfiles}
          mode={rerunMode}
          open
          onOpenChange={(open) => {
            if (!open) setRerunMode(null);
          }}
          paused={task.paused}
          onDone={onRefresh}
        />
      )}
    </ContextMenu>
  );
});

type BulkMenuState = {
  count: number;
  pausableIDs: string[];
  resumableIDs: string[];
  archivableCount: number;
  allPinned: boolean;
  categories: TaskCategory[];
  llmProfiles: LLMProfile[];
  busy: boolean;
  onControl: (action: "pause" | "resume", ids: string[]) => void;
  onTogglePinned: () => void;
  onSwitchModel: (profile: LLMProfile) => void;
  onMoveCategory: (categoryID?: number) => void;
  onCopyIds: () => void;
  onArchive: () => void;
  onDelete: () => void;
  onRerun: (mode: TaskRerunMode) => void;
};

// Read only by the open context menu, so a selection change re-renders that menu and not
// every memoized TaskRow.
const BulkMenuContext = React.createContext<BulkMenuState | null>(null);

function BulkTaskMenuItems() {
  const t = useTranslations("tasksPage");
  const tRerun = useTranslations("taskRerun");
  const bulk = React.useContext(BulkMenuContext);
  if (!bulk) return null;
  return (
    <>
      <ContextMenuLabel className="truncate">{t("selected", { count: bulk.count })}</ContextMenuLabel>
      <ContextMenuSeparator />
      <ContextMenuItem
        disabled={bulk.busy || bulk.pausableIDs.length === 0}
        onSelect={() => bulk.onControl("pause", bulk.pausableIDs)}
      >
        <PauseIcon />
        <span>{t("batchPause", { count: bulk.pausableIDs.length })}</span>
      </ContextMenuItem>
      <ContextMenuItem
        disabled={bulk.busy || bulk.resumableIDs.length === 0}
        onSelect={() => bulk.onControl("resume", bulk.resumableIDs)}
      >
        <PlayIcon />
        <span>{t("batchResume", { count: bulk.resumableIDs.length })}</span>
      </ContextMenuItem>
      <ContextMenuItem onSelect={bulk.onTogglePinned}>
        {bulk.allPinned ? <PinOffIcon /> : <PinIcon />}
        <span>
          {bulk.allPinned
            ? t("contextMenu.bulkUnpin", { count: bulk.count })
            : t("contextMenu.bulkPin", { count: bulk.count })}
        </span>
      </ContextMenuItem>
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <CpuIcon />
          <span>{t("contextMenu.switchModel")}</span>
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="max-h-80 w-80 overflow-y-auto">
          {bulk.llmProfiles.length === 0 ? (
            <ContextMenuItem disabled>{t("contextMenu.noProfiles")}</ContextMenuItem>
          ) : (
            bulk.llmProfiles.map((profile) => (
              <ContextMenuItem key={profile.id} onSelect={() => bulk.onSwitchModel(profile)}>
                <ProfileOptionLabel profile={profile} />
              </ContextMenuItem>
            ))
          )}
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuItem disabled={bulk.llmProfiles.length === 0} onSelect={() => bulk.onRerun("copy")}>
        <CopyPlusIcon />
        <span>{tRerun("copyAction")}</span>
      </ContextMenuItem>
      <ContextMenuItem disabled={bulk.llmProfiles.length === 0} onSelect={() => bulk.onRerun("continue")}>
        <StepForwardIcon />
        <span>{tRerun("continueAction")}</span>
      </ContextMenuItem>
      <ContextMenuSub>
        <ContextMenuSubTrigger disabled={bulk.busy}>
          <FolderInputIcon />
          <span>{t("contextMenu.changeCategory")}</span>
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="max-h-64 w-52 overflow-y-auto">
          <ContextMenuItem onSelect={() => bulk.onMoveCategory(undefined)}>
            <span>{t("filter.uncategorized")}</span>
          </ContextMenuItem>
          {bulk.categories.map((category) => (
            <ContextMenuItem key={category.id} onSelect={() => bulk.onMoveCategory(category.id)}>
              <span className="truncate">{category.name}</span>
            </ContextMenuItem>
          ))}
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={bulk.onCopyIds}>
        <CopyIcon />
        <span>{t("contextMenu.bulkCopyIds", { count: bulk.count })}</span>
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem disabled={bulk.archivableCount === 0} onSelect={bulk.onArchive}>
        <ArchiveIcon />
        <span>{t("batchArchive", { count: bulk.archivableCount })}</span>
      </ContextMenuItem>
      <ContextMenuItem variant="destructive" onSelect={bulk.onDelete}>
        <Trash2Icon />
        <span>{t("bulkDelete.trigger", { count: bulk.count })}</span>
      </ContextMenuItem>
    </>
  );
}

function TaskNameEditor({
  task,
  onRename,
  editing: controlledEditing,
  onEditingChange,
}: {
  task: Task;
  onRename: (task: Task, name: string) => Promise<void>;
  editing?: boolean;
  onEditingChange?: (next: boolean) => void;
}) {
  const t = useTranslations("tasksPage");
  const [internalEditing, setInternalEditing] = React.useState(false);
  const editing = controlledEditing ?? internalEditing;
  const setEditing = React.useCallback(
    (next: boolean) => {
      if (onEditingChange) onEditingChange(next);
      else setInternalEditing(next);
    },
    [onEditingChange],
  );
  const [name, setName] = React.useState(task.name ?? "");
  const [saving, setSaving] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const cancelOnBlurRef = React.useRef(false);

  React.useEffect(() => {
    if (!editing) setName(task.name ?? "");
  }, [editing, task.name]);

  async function finishEditing() {
    if (cancelOnBlurRef.current) {
      cancelOnBlurRef.current = false;
      setName(task.name ?? "");
      setEditing(false);
      return;
    }

    const next = name.trim();
    if (!next || next === task.name?.trim()) {
      setName(task.name ?? "");
      setEditing(false);
      return;
    }

    setSaving(true);
    try {
      await onRename(task, next);
      setEditing(false);
    } catch {
      requestAnimationFrame(() => inputRef.current?.focus());
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <Input
          ref={inputRef}
          value={name}
          maxLength={200}
          autoFocus
          disabled={saving}
          aria-label={t("row.nameAria", { id: task.id })}
          className="h-7 min-w-28 max-w-48 px-2 font-medium"
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => void finishEditing()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              event.preventDefault();
              cancelOnBlurRef.current = true;
              event.currentTarget.blur();
            }
          }}
        />
        {saving && <Spinner className="shrink-0" />}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      <Link
        href={`/function/tasks/detail?id=${encodeURIComponent(task.id)}`}
        className="min-w-0 truncate rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        title={task.name?.trim() ? task.name : task.description}
      >
        {task.name?.trim() ? task.name : <span className="text-muted-foreground">{t("row.unnamed")}</span>}
      </Link>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="shrink-0 opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
        aria-label={t("row.renameAria", { id: task.id })}
        title={t("row.renameTitle")}
        onClick={() => {
          setName(task.name ?? "");
          setEditing(true);
        }}
      >
        <PencilIcon />
      </Button>
    </div>
  );
}

function taskPinIcon(pinning: boolean, pinned: boolean) {
  if (pinning) return <Spinner />;
  if (pinned) return <PinOffIcon />;
  return <PinIcon />;
}

function TaskPinAction({ task, onTogglePinned }: { task: Task; onTogglePinned: (task: Task) => Promise<void> }) {
  const t = useTranslations("tasksPage");
  const [pinning, setPinning] = React.useState(false);
  const pinned = taskIsPinned(task);

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={pinning}
      aria-label={pinned ? t("row.unpinAria", { id: task.id }) : t("row.pinAria", { id: task.id })}
      title={pinned ? t("row.unpinTitle") : t("row.pinTitle")}
      onClick={async () => {
        setPinning(true);
        try {
          await onTogglePinned(task);
        } finally {
          setPinning(false);
        }
      }}
    >
      {taskPinIcon(pinning, pinned)}
    </Button>
  );
}

// 三态图标分开写而非嵌套三元:仓库 Biome 基线禁 noNestedTernary。
function taskControlIcon(pending: boolean, action: "pause" | "resume" | null) {
  if (pending) return <Loader2Icon className="animate-spin" />;
  if (action === "resume") return <PlayIcon />;
  return <PauseIcon />;
}

// TaskControlButton 是行内的暂停/继续开关。终态任务渲染为 disabled 而不是隐藏,
// 这样各行操作列宽度一致,按钮位置不会随状态跳动。
function TaskControlButton({
  task,
  onControl,
  compact,
}: {
  task: Task;
  onControl: (id: string, action: "pause" | "resume") => Promise<void>;
  compact?: boolean;
}) {
  const t = useTranslations("tasksPage");
  const [pending, setPending] = React.useState(false);
  const action = taskControlAction(task.status);
  const label = action === "resume" ? t("row.resumeTask") : t("row.pauseTask");
  return (
    <Button
      size={compact ? "icon-xs" : "icon"}
      variant="ghost"
      className={compact ? "@5xl:size-8" : undefined}
      aria-label={label}
      title={action ? label : t("row.controlDisabled")}
      disabled={!action || pending}
      onClick={async () => {
        if (!action) return;
        setPending(true);
        try {
          await onControl(task.id, action);
        } finally {
          setPending(false);
        }
      }}
    >
      {taskControlIcon(pending, action)}
    </Button>
  );
}

function archiveBlockReason(t: Translator, task: Task): string {
  if (task.queued) return t("archiveBlock.queued");
  if (!ARCHIVABLE_STATUSES.has(task.status)) return t("archiveBlock.running");
  if (task.archive_blocked_by_task_id) {
    return t("archiveBlock.inherited", { id: task.archive_blocked_by_task_id });
  }
  return "";
}

function ArchiveConfirmDialog({
  count,
  trigger,
  onConfirm,
  open: controlledOpen,
  onOpenChange,
}: {
  count: number;
  trigger: React.ReactNode;
  onConfirm: () => Promise<void>;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
}) {
  const t = useTranslations("tasksPage");
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    else setInternalOpen(next);
  };
  const [pending, setPending] = React.useState(false);
  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("archiveDialog.title", { count })}</AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            {t("archiveDialog.description")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{t("archiveDialog.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={async (event) => {
              event.preventDefault();
              setPending(true);
              try {
                await onConfirm();
                setOpen(false);
              } finally {
                setPending(false);
              }
            }}
          >
            {pending && <Spinner data-icon="inline-start" />}
            {t("archiveDialog.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function TaskArchiveAction({
  task,
  onArchive,
  open,
  onOpenChange,
}: {
  task: Task;
  onArchive: (task: Task) => Promise<void>;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
}) {
  const t = useTranslations("tasksPage");
  const reason = archiveBlockReason(t, task);
  const trigger = (
    <Button size="icon" variant="ghost" disabled={Boolean(reason)} aria-label={t("row.archiveAria", { id: task.id })}>
      <ArchiveIcon />
    </Button>
  );
  if (reason) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">{trigger}</span>
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    );
  }
  return (
    <ArchiveConfirmDialog
      count={1}
      trigger={trigger}
      onConfirm={() => onArchive(task)}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}

const ARCHIVE_PROCESSING_STATES = new Set<TaskArchiveState>([
  "archive_queued",
  "archiving",
  "restore_queued",
  "restoring",
  "delete_queued",
  "deleting",
]);

const ARCHIVE_FAILED_STATES = new Set<TaskArchiveState>(["archive_failed", "restore_failed", "delete_failed"]);

function archiveStateLabel(t: Translator, state: TaskArchiveState): string {
  return t(`archive.state.${state}`);
}

function ArchiveStateBadge({ state }: { state: TaskArchiveState }) {
  const t = useTranslations("tasksPage");
  let variant: "default" | "secondary" | "destructive" | "outline" = "outline";
  if (state === "ready") variant = "secondary";
  if (ARCHIVE_PROCESSING_STATES.has(state)) variant = "default";
  if (ARCHIVE_FAILED_STATES.has(state)) variant = "destructive";
  return <Badge variant={variant}>{archiveStateLabel(t, state)}</Badge>;
}

function formatArchiveBytes(bytes: number): string {
  if (bytes <= 0) return "—";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function archiveCompressionLabel(t: Translator, archive: TaskArchive): string {
  if (archive.original_size <= 0 || archive.compressed_size <= 0) return "—";
  const saved = Math.max(0, 100 - (archive.compressed_size / archive.original_size) * 100);
  return t("archive.compression", { size: formatArchiveBytes(archive.compressed_size), percent: saved.toFixed(0) });
}

function archiveDataTotal(archive: TaskArchive): number {
  return Object.values(archive.data_counts).reduce((sum, value) => sum + (Number(value) || 0), 0);
}

function archiveDate(value?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

function ArchiveDeleteDialog({
  archives,
  onConfirm,
  trigger,
}: {
  archives: TaskArchive[];
  onConfirm: () => Promise<void>;
  trigger: React.ReactNode;
}) {
  const t = useTranslations("tasksPage");
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const rows = archives.reduce((sum, archive) => sum + archiveDataTotal(archive), 0);
  const bytes = archives.reduce((sum, archive) => sum + archive.compressed_size, 0);
  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("archive.deleteTitle", { count: archives.length })}</AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            {t("archive.deleteDescription", { size: formatArchiveBytes(bytes), rows: rows.toLocaleString() })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{t("archive.deleteCancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={async (event) => {
              event.preventDefault();
              setPending(true);
              try {
                await onConfirm();
                setOpen(false);
              } finally {
                setPending(false);
              }
            }}
          >
            {pending && <Spinner data-icon="inline-start" />}
            {t("archive.deleteConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function TaskArchivesPanel({ onChanged }: { onChanged: () => void }) {
  const t = useTranslations("tasksPage");
  const [archives, setArchives] = React.useState<TaskArchive[]>([]);
  const [query, setQuery] = React.useState("");
  const [stateFilter, setStateFilter] = React.useState("all");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [total, setTotal] = React.useState(0);
  const [selected, setSelected] = React.useState<Set<number>>(() => new Set());
  const [loading, setLoading] = React.useState(true);
  const pendingRestoreIDs = React.useRef(new Set<number>());

  const load = React.useCallback(async () => {
    try {
      const result = await api.taskArchives({
        page,
        size: pageSize,
        q: query.trim(),
        state: stateFilter === "all" ? undefined : stateFilter,
      });
      setArchives(result.items);
      setTotal(result.total);
      setSelected((current) => {
        const visible = new Set(result.items.map((archive) => archive.id));
        return new Set([...current].filter((id) => visible.has(id)));
      });
      const pending = [...pendingRestoreIDs.current];
      if (pending.length > 0) {
        const states = await Promise.allSettled(pending.map((id) => api.taskArchive(id)));
        let restored = false;
        states.forEach((state, index) => {
          // 복원이 끝나면 보관 항목이 사라져 404 가 된다(문구는 표시 언어에 따라 달라짐).
          if (state.status !== "rejected" || !(state.reason instanceof ApiError)) return;
          if (state.reason.status !== 404) return;
          pendingRestoreIDs.current.delete(pending[index]);
          restored = true;
        });
        if (restored) onChanged();
      }
    } catch (error) {
      toast.error(t("archive.loadFailed", { msg: (error as Error).message }));
    } finally {
      setLoading(false);
    }
  }, [onChanged, page, pageSize, query, stateFilter, t]);

  React.useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 2_000);
    return () => clearInterval(timer);
  }, [load]);

  const selectable = React.useMemo(
    () => archives.filter((archive) => !ARCHIVE_PROCESSING_STATES.has(archive.state)),
    [archives],
  );
  const selectedArchives = React.useMemo(
    () => archives.filter((archive) => selected.has(archive.id)),
    [archives, selected],
  );
  const restorable = selectedArchives.filter(
    (archive) => archive.state === "ready" || archive.state === "restore_failed",
  );
  const deletable = selectedArchives.filter(
    (archive) => archive.state === "ready" || archive.state === "delete_failed",
  );
  const selectedAll = selectable.length > 0 && selectable.every((archive) => selected.has(archive.id));
  const selectedSome = selectable.some((archive) => selected.has(archive.id));

  const afterAction = React.useCallback(() => {
    setSelected(new Set());
    void load();
    onChanged();
  }, [load, onChanged]);

  async function restoreMany(items: TaskArchive[]) {
    try {
      const result =
        items.length === 1
          ? {
              items: [
                {
                  id: String(items[0].id),
                  ok: true,
                  queued: true,
                  archive_id: (await api.restoreTaskArchive(items[0].id)).id,
                },
              ],
            }
          : await api.restoreTaskArchives(items.map((archive) => archive.id));
      const succeeded = result.items.filter((item) => item.ok).length;
      const failed = result.items.length - succeeded;
      for (const item of result.items) {
        const archiveID = Number(item.archive_id ?? item.id);
        if (item.ok && Number.isSafeInteger(archiveID) && archiveID > 0) pendingRestoreIDs.current.add(archiveID);
      }
      if (succeeded > 0) toast.success(t("archive.restoreQueued", { count: succeeded }));
      if (failed > 0) toast.error(t("archive.restoreRejected", { count: failed }));
      afterAction();
    } catch (error) {
      toast.error(t("archive.restoreFailed", { msg: (error as Error).message }));
    }
  }

  async function deleteMany(items: TaskArchive[]) {
    try {
      const result =
        items.length === 1
          ? {
              items: [
                {
                  id: String(items[0].id),
                  ok: true,
                  queued: true,
                  archive_id: (await api.deleteTaskArchive(items[0].id)).id,
                },
              ],
            }
          : await api.deleteTaskArchives(items.map((archive) => archive.id));
      const succeeded = result.items.filter((item) => item.ok).length;
      const failed = result.items.length - succeeded;
      if (succeeded > 0) toast.success(t("archive.deleteQueued", { count: succeeded }));
      if (failed > 0) toast.error(t("archive.deleteRejected", { count: failed }));
      afterAction();
    } catch (error) {
      toast.error(t("archive.permDeleteFailed", { msg: (error as Error).message }));
      throw error;
    }
  }

  async function retry(archive: TaskArchive) {
    try {
      if (archive.state === "archive_failed") await api.archiveTask(String(archive.task_id));
      if (archive.state === "restore_failed") await api.restoreTaskArchive(archive.id);
      if (archive.state === "delete_failed") await api.deleteTaskArchive(archive.id);
      toast.success(t("archive.retryQueued"));
      afterAction();
    } catch (error) {
      toast.error(t("archive.retryFailed", { msg: (error as Error).message }));
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 px-0 pt-6">
        <div className="flex flex-wrap items-center gap-2 px-4 lg:px-6">
          <div className="relative w-full sm:max-w-xs">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder={t("archive.searchPlaceholder")}
              className="pl-8"
            />
          </div>
          <Select
            value={stateFilter}
            onValueChange={(value) => {
              setStateFilter(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder={t("archive.statePlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">{t("archive.allStates")}</SelectItem>
                <SelectItem value="archive_queued">{t("archive.state.archive_queued")}</SelectItem>
                <SelectItem value="archiving">{t("archive.state.archiving")}</SelectItem>
                <SelectItem value="ready">{t("archive.state.ready")}</SelectItem>
                <SelectItem value="restore_queued">{t("archive.state.restore_queued")}</SelectItem>
                <SelectItem value="restoring">{t("archive.state.restoring")}</SelectItem>
                <SelectItem value="delete_queued">{t("archive.state.delete_queued")}</SelectItem>
                <SelectItem value="deleting">{t("archive.state.deleting")}</SelectItem>
                <SelectItem value="archive_failed">{t("archive.state.archive_failed")}</SelectItem>
                <SelectItem value="restore_failed">{t("archive.state.restore_failed")}</SelectItem>
                <SelectItem value="delete_failed">{t("archive.state.delete_failed")}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <span className="text-muted-foreground text-xs tabular-nums">{t("archive.total", { count: total })}</span>
          {selectedArchives.length > 0 && (
            <>
              <span className="text-xs tabular-nums">{t("archive.selected", { count: selectedArchives.length })}</span>
              {restorable.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => void restoreMany(restorable)}>
                  <Undo2Icon data-icon="inline-start" />
                  {t("archive.restore", { count: restorable.length })}
                </Button>
              )}
              {deletable.length > 0 && (
                <ArchiveDeleteDialog
                  archives={deletable}
                  onConfirm={() => deleteMany(deletable)}
                  trigger={
                    <Button size="sm" variant="destructive">
                      <Trash2Icon data-icon="inline-start" />
                      {t("archive.deleteSelected", { count: deletable.length })}
                    </Button>
                  }
                />
              )}
            </>
          )}
        </div>
        {loading ? (
          <div className="flex justify-center py-20">
            <Spinner />
          </div>
        ) : archives.length === 0 ? (
          <Empty className="mx-4 border border-dashed lg:mx-6">
            <EmptyHeader>
              <EmptyTitle>{t("archive.emptyTitle")}</EmptyTitle>
              <EmptyDescription>{t("archive.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table className="**:data-[slot='table-cell']:px-4 **:data-[slot='table-head']:px-4">
            <TableHeader className="[&_tr]:border-t">
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={selectedAll || (selectedSome ? "indeterminate" : false)}
                    onCheckedChange={(checked) =>
                      setSelected(checked === true ? new Set(selectable.map((archive) => archive.id)) : new Set())
                    }
                    aria-label={t("archive.selectPageAria")}
                  />
                </TableHead>
                <TableHead>{t("archive.colTask")}</TableHead>
                <TableHead>{t("archive.colOriginalStatus")}</TableHead>
                <TableHead>{t("archive.colCategory")}</TableHead>
                <TableHead>{t("archive.colArchivedAt")}</TableHead>
                <TableHead>{t("archive.colCompressedSize")}</TableHead>
                <TableHead>{t("archive.colDataCount")}</TableHead>
                <TableHead className="min-w-44">{t("archive.colProcessingState")}</TableHead>
                <TableHead className="text-right">{t("archive.colActions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {archives.map((archive) => {
                const processing = ARCHIVE_PROCESSING_STATES.has(archive.state);
                const canRestore = archive.state === "ready" || archive.state === "restore_failed";
                const canDelete = archive.state === "ready" || archive.state === "delete_failed";
                return (
                  <TableRow key={archive.id} data-state={selected.has(archive.id) ? "selected" : undefined}>
                    <TableCell>
                      <Checkbox
                        checked={selected.has(archive.id)}
                        disabled={processing}
                        onCheckedChange={(checked) =>
                          setSelected((current) => {
                            const next = new Set(current);
                            if (checked === true) next.add(archive.id);
                            else next.delete(archive.id);
                            return next;
                          })
                        }
                        aria-label={t("archive.selectRowAria", { id: archive.task_id })}
                      />
                    </TableCell>
                    <TableCell className="max-w-sm">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate font-medium">
                          {archive.task_name || archive.task_description || t("taskRef", { id: archive.task_id })}
                        </span>
                        <span className="text-muted-foreground truncate text-xs">
                          #{archive.task_id} · {archive.task_description}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge domain="task" value={archive.original_status} dot />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {archive.category_name || t("archive.uncategorized")}
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-nowrap text-xs">
                      {archiveDate(archive.archived_at || archive.requested_at)}
                    </TableCell>
                    <TableCell
                      className="whitespace-nowrap text-xs"
                      title={t("archive.originalSizeTitle", { size: formatArchiveBytes(archive.original_size) })}
                    >
                      {archiveCompressionLabel(t, archive)}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">{archiveDataTotal(archive).toLocaleString()}</TableCell>
                    <TableCell>
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <ArchiveStateBadge state={archive.state} />
                        {processing && <Progress value={archive.progress} />}
                        {archive.error && (
                          <p className="text-destructive text-xs [overflow-wrap:anywhere]">{archive.error}</p>
                        )}
                        {[...new Set(archive.warnings ?? [])].map((warning) => (
                          <p
                            key={warning}
                            className="text-amber-700 text-xs [overflow-wrap:anywhere] dark:text-amber-400"
                          >
                            {warning}
                          </p>
                        ))}
                        <span className="text-muted-foreground text-xs">
                          {archive.phase} · {archive.progress}%
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-0.5">
                        {ARCHIVE_FAILED_STATES.has(archive.state) && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => void retry(archive)}
                            aria-label={t("archive.retryAria")}
                            title={t("archive.retryTitle")}
                          >
                            <Undo2Icon />
                          </Button>
                        )}
                        {canRestore && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => void restoreMany([archive])}
                            aria-label={t("archive.restoreAria")}
                            title={t("archive.restoreTitle")}
                          >
                            <Undo2Icon />
                          </Button>
                        )}
                        {canDelete && (
                          <ArchiveDeleteDialog
                            archives={[archive]}
                            onConfirm={() => deleteMany([archive])}
                            trigger={
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label={t("archive.permDeleteAria")}
                                title={t("archive.permDeleteTitle")}
                              >
                                <Trash2Icon />
                              </Button>
                            }
                          />
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        <TablePagination
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </CardContent>
    </Card>
  );
}

const emptyDeleteOptions = (): DeleteTaskOptions => ({
  delete_assets: false,
  delete_traffic: false,
  delete_files: false,
  delete_findings: false,
  delete_llm_records: false,
});

const deleteOptionKeys: (keyof DeleteTaskOptions)[] = [
  "delete_assets",
  "delete_traffic",
  "delete_files",
  "delete_findings",
  "delete_llm_records",
];

// DeleteOptionFields renders the「同时清理关联数据」checkbox block shared by the
// single-task and bulk delete dialogs. idPrefix keeps the label/input ids unique when
// several dialogs live in the same table.
function DeleteOptionFields({
  idPrefix,
  options,
  onOptionsChange,
  disabled,
}: {
  idPrefix: string;
  options: DeleteTaskOptions;
  onOptionsChange: React.Dispatch<React.SetStateAction<DeleteTaskOptions>>;
  disabled: boolean;
}) {
  const t = useTranslations("tasksPage");
  const selectedCount = deleteOptionKeys.filter((key) => options[key]).length;
  let allChecked: boolean | "indeterminate" = false;
  if (selectedCount === deleteOptionKeys.length) {
    allChecked = true;
  } else if (selectedCount > 0) {
    allChecked = "indeterminate";
  }

  const updateOption = (key: keyof DeleteTaskOptions, checked: boolean) => {
    onOptionsChange((current) => ({ ...current, [key]: checked }));
  };

  const updateAllOptions = (checked: boolean) => {
    onOptionsChange({
      delete_assets: checked,
      delete_traffic: checked,
      delete_files: checked,
      delete_findings: checked,
      delete_llm_records: checked,
    });
  };

  return (
    <FieldSet disabled={disabled}>
      <FieldLegend variant="label">{t("deleteOptions.legend")}</FieldLegend>
      <FieldGroup className="gap-3">
        <Field orientation="horizontal">
          <Checkbox
            id={`delete-all-${idPrefix}`}
            checked={allChecked}
            onCheckedChange={(checked) => updateAllOptions(checked === true)}
          />
          <FieldContent>
            <FieldLabel htmlFor={`delete-all-${idPrefix}`}>{t("deleteOptions.allLabel")}</FieldLabel>
            <FieldDescription>{t("deleteOptions.allDescription")}</FieldDescription>
          </FieldContent>
        </Field>
        <Field orientation="horizontal">
          <Checkbox
            id={`delete-assets-${idPrefix}`}
            checked={options.delete_assets}
            onCheckedChange={(checked) => updateOption("delete_assets", checked === true)}
          />
          <FieldContent>
            <FieldLabel htmlFor={`delete-assets-${idPrefix}`}>{t("deleteOptions.assetsLabel")}</FieldLabel>
            <FieldDescription>{t("deleteOptions.assetsDescription")}</FieldDescription>
          </FieldContent>
        </Field>
        <Field orientation="horizontal">
          <Checkbox
            id={`delete-traffic-${idPrefix}`}
            checked={options.delete_traffic}
            onCheckedChange={(checked) => updateOption("delete_traffic", checked === true)}
          />
          <FieldContent>
            <FieldLabel htmlFor={`delete-traffic-${idPrefix}`}>{t("deleteOptions.trafficLabel")}</FieldLabel>
            <FieldDescription>{t("deleteOptions.trafficDescription")}</FieldDescription>
          </FieldContent>
        </Field>
        <Field orientation="horizontal">
          <Checkbox
            id={`delete-files-${idPrefix}`}
            checked={options.delete_files}
            onCheckedChange={(checked) => updateOption("delete_files", checked === true)}
          />
          <FieldContent>
            <FieldLabel htmlFor={`delete-files-${idPrefix}`}>{t("deleteOptions.filesLabel")}</FieldLabel>
            <FieldDescription>{t("deleteOptions.filesDescription")}</FieldDescription>
          </FieldContent>
        </Field>
        <Field orientation="horizontal">
          <Checkbox
            id={`delete-findings-${idPrefix}`}
            checked={options.delete_findings}
            onCheckedChange={(checked) => updateOption("delete_findings", checked === true)}
          />
          <FieldContent>
            <FieldLabel htmlFor={`delete-findings-${idPrefix}`}>{t("deleteOptions.findingsLabel")}</FieldLabel>
            <FieldDescription>{t("deleteOptions.findingsDescription")}</FieldDescription>
          </FieldContent>
        </Field>
        <Field orientation="horizontal">
          <Checkbox
            id={`delete-llm-records-${idPrefix}`}
            checked={options.delete_llm_records}
            onCheckedChange={(checked) => updateOption("delete_llm_records", checked === true)}
          />
          <FieldContent>
            <FieldLabel htmlFor={`delete-llm-records-${idPrefix}`}>{t("deleteOptions.llmLabel")}</FieldLabel>
            <FieldDescription>{t("deleteOptions.llmDescription")}</FieldDescription>
          </FieldContent>
        </Field>
      </FieldGroup>
    </FieldSet>
  );
}

function DeleteTaskDialog({
  task,
  onDelete,
  open: controlledOpen,
  onOpenChange,
  compact,
}: {
  task: Task;
  onDelete: (id: string, options: DeleteTaskOptions) => Promise<void>;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  compact?: boolean;
}) {
  const t = useTranslations("tasksPage");
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    else setInternalOpen(next);
  };
  const [deleting, setDeleting] = React.useState(false);
  const [options, setOptions] = React.useState<DeleteTaskOptions>(emptyDeleteOptions);

  const handleOpenChange = (next: boolean) => {
    if (deleting) return;
    setOpen(next);
    if (next) setOptions(emptyDeleteOptions());
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(task.id, options);
      setOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogTrigger asChild>
        <Button
          size={compact ? "icon-xs" : "icon"}
          variant="outline"
          className={compact ? "@5xl:size-8" : undefined}
          aria-label={t("deleteDialog.aria")}
        >
          <Trash2Icon className="text-destructive" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("deleteDialog.title", { id: task.id })}</AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            {task.description ? (
              <>
                「
                <span className="break-all">
                  {task.description.length > 80 ? `${task.description.slice(0, 80)}…` : task.description}
                </span>
                」{t("deleteDialog.descSuffix")}
              </>
            ) : (
              t("deleteDialog.descNoTask")
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <DeleteOptionFields idPrefix={task.id} options={options} onOptionsChange={setOptions} disabled={deleting} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{t("deleteDialog.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleting}
            onClick={(event) => {
              event.preventDefault();
              void handleDelete();
            }}
          >
            {deleting && <Spinner data-icon="inline-start" />}
            {deleting ? t("deleteDialog.deleting") : t("deleteDialog.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// BulkDeleteTasksDialog deletes every checked task with one shared set of cleanup options.
// The backend has no batch endpoint, so deletion runs one task at a time (see deleteTasks)
// and the button shows live progress.
// MoveTasksCategoryDialog confirms a target before applying, so a mis-click on a
// large selection cannot silently re-file every task. UNCATEGORIZED_VALUE stands
// in for "no category" because Select rejects an empty string value.
function MoveTasksCategoryDialog({
  categories,
  count,
  moving,
  onMove,
}: {
  categories: TaskCategory[];
  count: number;
  moving: boolean;
  onMove: (categoryID?: number) => Promise<void>;
}) {
  const t = useTranslations("tasksPage");
  const [open, setOpen] = React.useState(false);
  const [target, setTarget] = React.useState(UNCATEGORIZED_VALUE);

  const handleOpenChange = (next: boolean) => {
    if (moving) return;
    setOpen(next);
    if (next) setTarget(UNCATEGORIZED_VALUE);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <FolderInputIcon data-icon="inline-start" /> {t("move.trigger")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("move.title", { count })}</DialogTitle>
          <DialogDescription>{t("move.description")}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="bulk-category">{t("move.targetLabel")}</FieldLabel>
          <Select value={target} onValueChange={setTarget} disabled={moving}>
            <SelectTrigger id="bulk-category" className="w-full">
              <SelectValue placeholder={t("move.selectPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={UNCATEGORIZED_VALUE}>{t("move.uncategorized")}</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={String(category.id)}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {categories.length === 0 && <FieldDescription>{t("move.noCategory")}</FieldDescription>}
        </Field>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" disabled={moving}>
              {t("move.cancel")}
            </Button>
          </DialogClose>
          <Button
            disabled={moving}
            onClick={() => {
              void onMove(target === UNCATEGORIZED_VALUE ? undefined : Number(target)).then(() => setOpen(false));
            }}
          >
            {moving && <Spinner data-icon="inline-start" />}
            {t("move.move")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BulkDeleteTasksDialog({
  ids,
  onDelete,
  open: controlledOpen,
  onOpenChange,
}: {
  ids: string[];
  onDelete: (ids: string[], options: DeleteTaskOptions, onProgress: (done: number) => void) => Promise<void>;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
}) {
  const t = useTranslations("tasksPage");
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    else setInternalOpen(next);
  };
  const [deleting, setDeleting] = React.useState(false);
  const [done, setDone] = React.useState(0);
  const [options, setOptions] = React.useState<DeleteTaskOptions>(emptyDeleteOptions);

  const handleOpenChange = (next: boolean) => {
    if (deleting) return;
    setOpen(next);
  };
  // Reset on every open, including opens driven from the row context menu.
  React.useEffect(() => {
    if (!open) return;
    setOptions(emptyDeleteOptions());
    setDone(0);
  }, [open]);

  const handleDelete = async () => {
    setDeleting(true);
    setDone(0);
    try {
      await onDelete(ids, options, setDone);
      setOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Trash2Icon className="text-destructive" /> {t("bulkDelete.trigger", { count: ids.length })}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[85vh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("bulkDelete.title", { count: ids.length })}</AlertDialogTitle>
          <AlertDialogDescription>{t("bulkDelete.description")}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="text-muted-foreground flex flex-wrap gap-1 text-xs">
          {ids.slice(0, 30).map((id) => (
            <code key={id} className="bg-muted rounded px-1.5 py-0.5 font-mono">
              #{id}
            </code>
          ))}
          {ids.length > 30 && <span className="self-center">{t("bulkDelete.more", { count: ids.length })}</span>}
        </div>
        <DeleteOptionFields idPrefix="bulk" options={options} onOptionsChange={setOptions} disabled={deleting} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{t("bulkDelete.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleting}
            onClick={(event) => {
              event.preventDefault();
              void handleDelete();
            }}
          >
            {deleting && <Spinner data-icon="inline-start" />}
            {deleting
              ? t("bulkDelete.progress", { done, total: ids.length })
              : t("bulkDelete.confirm", { count: ids.length })}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// CreateTaskSheet is the 新建任务 drawer. Its form state lives HERE, not in TasksPage: with
// 描述/目标 held by the page component every keystroke re-rendered the whole task table
// behind the drawer (plus its sticky column and 20 AlertDialog trees), which showed up as
// input lag. Now typing only re-renders the drawer.
function SourceTaskPicker({
  tasks,
  value,
  onValueChange,
  portalContainer,
}: {
  tasks: Task[];
  value: string[];
  onValueChange: (value: string[]) => void;
  portalContainer?: React.RefObject<HTMLElement | null>;
}) {
  const t = useTranslations("tasksPage");
  const tasksByID = React.useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const taskIDs = React.useMemo(() => tasks.map((task) => task.id), [tasks]);
  const atLimit = value.length >= MAX_SOURCE_TASKS;

  const handleValueChange = (next: string[]) => {
    onValueChange(next.slice(0, MAX_SOURCE_TASKS));
  };

  return (
    <Combobox
      items={taskIDs}
      itemToStringValue={(taskID) => {
        const task = tasksByID.get(taskID);
        return task ? `${task.id} ${task.description} ${task.goal}` : taskID;
      }}
      multiple
      value={value}
      onValueChange={handleValueChange}
    >
      <ComboboxChips>
        <ComboboxValue>
          {value.map((taskID) => (
            <ComboboxChip key={taskID}>#{taskID}</ComboboxChip>
          ))}
        </ComboboxValue>
        <ComboboxChipsInput
          id="source-tasks"
          placeholder={atLimit ? t("sourcePicker.atLimit", { max: MAX_SOURCE_TASKS }) : t("sourcePicker.placeholder")}
          disabled={atLimit}
        />
      </ComboboxChips>
      <ComboboxContent portalContainer={portalContainer}>
        <ComboboxEmpty>{t("sourcePicker.empty")}</ComboboxEmpty>
        <ComboboxList>
          {(taskID) => {
            const task = tasksByID.get(taskID);
            return (
              <ComboboxItem key={taskID} value={taskID} disabled={atLimit && !value.includes(taskID)}>
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      #{taskID} · {task?.description ?? t("sourcePicker.unknownTask")}
                    </p>
                    {task?.goal && <p className="text-muted-foreground truncate text-xs">{task.goal}</p>}
                  </div>
                  {task && <StatusBadge domain="task" value={task.status} />}
                </div>
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

// CategoryPicker 是新建任务里的单选分类选择器：可搜索已有分类；输入库里没有的名称后
// 回车（或点下拉里的「创建」）即时新建分类并选中，选中项以可移除的 tag 展示。分类是
// 全局资源，这里即时创建与「分类管理」里手动新建等价。只允许一个分类。
function CategoryPicker({
  categories,
  value,
  onValueChange,
  onCategoryCreated,
  portalContainer,
}: {
  categories: TaskCategory[];
  value?: number;
  onValueChange: (categoryID?: number) => void;
  onCategoryCreated: () => void;
  portalContainer?: React.RefObject<HTMLElement | null>;
}) {
  const t = useTranslations("tasksPage");
  const [inputValue, setInputValue] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  // 新建的分类要等父层重新拉取才回流到 categories，先本地留一份，避免选中的 chip 和
  // 下拉在这段窗口里显示成「未知分类」。
  const [localExtra, setLocalExtra] = React.useState<TaskCategory[]>([]);

  const allCategories = React.useMemo(() => {
    const byID = new Map<number, TaskCategory>();
    for (const category of categories) byID.set(category.id, category);
    for (const category of localExtra) if (!byID.has(category.id)) byID.set(category.id, category);
    return [...byID.values()];
  }, [categories, localExtra]);

  const byID = React.useMemo(() => new Map(allCategories.map((c) => [String(c.id), c])), [allCategories]);
  const categoryIDs = React.useMemo(() => allCategories.map((c) => String(c.id)), [allCategories]);
  const selectedIDs = value != null ? [String(value)] : [];

  const trimmed = inputValue.trim();
  const lower = trimmed.toLowerCase();
  // 与 base-ui 默认子串过滤保持一致，用来判断「有没有相关分类」。
  const matchCount = trimmed
    ? allCategories.filter((c) => c.name.toLowerCase().includes(lower)).length
    : allCategories.length;

  const createAndSelect = async () => {
    if (!trimmed || creating) return;
    // 精确同名已存在则直接选中，不重复创建。
    const existing = allCategories.find((c) => c.name.toLowerCase() === lower);
    if (existing) {
      onValueChange(existing.id);
      setInputValue("");
      return;
    }
    setCreating(true);
    try {
      const created = await api.createTaskCategory(trimmed);
      setLocalExtra((prev) => [...prev, created]);
      onValueChange(created.id);
      setInputValue("");
      onCategoryCreated();
      toast.success(t("categoryPicker.created", { name: created.name }));
    } catch (e) {
      toast.error(t("categoryPicker.createFailed", { msg: (e as Error).message }));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Combobox
      items={categoryIDs}
      itemToStringValue={(id) => byID.get(id)?.name ?? id}
      multiple
      value={selectedIDs}
      onValueChange={(next: string[]) => {
        // 单选：取最新选中的一个；移除 chip（清空）则回到未分类。
        const last = next[next.length - 1];
        onValueChange(last ? Number(last) : undefined);
        setInputValue("");
      }}
      inputValue={inputValue}
      onInputValueChange={setInputValue}
    >
      <ComboboxChips>
        <ComboboxValue>
          {selectedIDs.map((id) => (
            <ComboboxChip key={id}>{byID.get(id)?.name ?? t("categoryPicker.unknown")}</ComboboxChip>
          ))}
        </ComboboxValue>
        <ComboboxChipsInput
          id="task-category"
          placeholder={selectedIDs.length ? "" : t("categoryPicker.placeholder")}
          onKeyDown={(e) => {
            // 完全无匹配时回车 = 创建；有匹配项时保留 base-ui 的「回车选中高亮项」。
            if (e.key === "Enter" && matchCount === 0 && trimmed) {
              e.preventDefault();
              void createAndSelect();
            }
          }}
        />
      </ComboboxChips>
      <ComboboxContent portalContainer={portalContainer}>
        <ComboboxList>
          {(id: string) => (
            <ComboboxItem key={id} value={id}>
              {byID.get(id)?.name ?? id}
            </ComboboxItem>
          )}
        </ComboboxList>
        {matchCount === 0 &&
          (trimmed ? (
            <button
              type="button"
              disabled={creating}
              onClick={() => void createAndSelect()}
              className="flex w-full items-center gap-2 px-2 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
            >
              {creating ? <Spinner className="size-4" /> : <PlusIcon className="size-4" />}
              {t("categoryPicker.create", { name: trimmed })}
            </button>
          ) : (
            <div className="px-2 py-2 text-sm text-muted-foreground">{t("categoryPicker.hint")}</div>
          ))}
      </ComboboxContent>
    </Combobox>
  );
}

// IP/CIDR/ICP stay as identifiers; domain/keyword come from the translation catalog.
const COMPANY_SCOPE_LABELS: Record<string, string> = {
  ip: "IP",
  cidr: "CIDR",
  icp: "ICP",
};

function companyScopeLabel(t: Translator, kind: string): string {
  if (kind === "domain") return t("companyPicker.scopeDomain");
  if (kind === "keyword") return t("companyPicker.scopeKeyword");
  return COMPANY_SCOPE_LABELS[kind] ?? kind;
}

function companyScopeSummary(t: Translator, company: Company): string {
  const rows = company.scope ?? [];
  if (rows.length === 0) return t("companyPicker.scopeNone");
  const preview = rows.slice(0, 3).map((row) => {
    const value = row.raw || row.value || row.domain || row.net || "";
    return t("companyPicker.scopeEntry", { label: companyScopeLabel(t, row.kind), value });
  });
  const base = preview.join(" · ");
  if (rows.length > preview.length) {
    return `${base} · ${t("companyPicker.scopeMore", { count: rows.length - preview.length })}`;
  }
  return base;
}

function CompanyPicker({
  companies,
  value,
  onValueChange,
  portalContainer,
}: {
  companies: Company[];
  value: number[];
  onValueChange: (value: number[]) => void;
  portalContainer?: React.RefObject<HTMLElement | null>;
}) {
  const t = useTranslations("tasksPage");
  const companiesByID = React.useMemo(
    () => new Map(companies.map((company) => [String(company.id), company])),
    [companies],
  );
  const companyIDs = React.useMemo(() => companies.map((company) => String(company.id)), [companies]);
  const selectedIDs = React.useMemo(() => value.map(String), [value]);

  return (
    <Combobox
      items={companyIDs}
      itemToStringValue={(companyID) => {
        const company = companiesByID.get(companyID);
        return company ? `${company.name} ${companyScopeSummary(t, company)}` : companyID;
      }}
      multiple
      value={selectedIDs}
      onValueChange={(next) => onValueChange(next.map(Number).filter(Number.isFinite))}
    >
      <ComboboxChips>
        <ComboboxValue>
          {selectedIDs.map((companyID) => (
            <ComboboxChip key={companyID}>
              {companiesByID.get(companyID)?.name ?? t("companyPicker.fallback", { id: companyID })}
            </ComboboxChip>
          ))}
        </ComboboxValue>
        <ComboboxChipsInput id="task-companies" placeholder={t("companyPicker.placeholder")} />
      </ComboboxChips>
      <ComboboxContent portalContainer={portalContainer}>
        <ComboboxEmpty>{t("companyPicker.empty")}</ComboboxEmpty>
        <ComboboxList>
          {(companyID) => {
            const company = companiesByID.get(companyID);
            return (
              <ComboboxItem key={companyID} value={companyID}>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {company?.name ?? t("companyPicker.fallback", { id: companyID })}
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                      {t("companyPicker.assetCount", { count: company?.asset_count ?? 0 })}
                    </span>
                  </div>
                  {company && (
                    <span className="text-muted-foreground truncate text-xs" title={companyScopeSummary(t, company)}>
                      {companyScopeSummary(t, company)}
                    </span>
                  )}
                </div>
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

type CategoryManagementView = number | "uncategorized" | "new";

function CategoryDropTarget({
  value,
  name,
  count,
  selected,
  disabled,
  onSelect,
}: {
  value: string;
  name: string;
  count: number;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations("tasksPage");
  const { isOver, setNodeRef } = useDroppable({ id: `category:${value}`, disabled });

  return (
    <button
      ref={setNodeRef}
      type="button"
      className={cn(
        "min-w-0 rounded-md border border-transparent px-2.5 py-2 text-left transition-colors",
        selected ? "bg-accent text-accent-foreground" : "hover:bg-accent/50",
        isOver && "border-primary bg-primary/10 text-foreground",
      )}
      onClick={onSelect}
    >
      <span className="block truncate font-medium text-sm">{name}</span>
      <span className="block truncate text-muted-foreground text-xs">
        {isOver ? t("categoryManage.dropHint") : t("categoryManage.taskCount", { count })}
      </span>
    </button>
  );
}

function DraggableCategoryTask({ task, disabled, moving }: { task: Task; disabled: boolean; moving: boolean }) {
  const t = useTranslations("tasksPage");
  const { attributes, isDragging, listeners, setNodeRef } = useDraggable({
    id: `task:${task.id}`,
    disabled,
  });

  return (
    <Item ref={setNodeRef} variant="outline" size="sm" className={cn(isDragging && "opacity-40")}>
      <ItemMedia className="group-has-data-[slot=item-description]/item:self-center group-has-data-[slot=item-description]/item:translate-y-0">
        {moving ? (
          <Spinner />
        ) : (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            className="touch-none cursor-grab active:cursor-grabbing"
            disabled={disabled}
            {...listeners}
            {...attributes}
            aria-label={t("categoryManage.dragAria", { id: task.id })}
            title={t("categoryManage.dragTitle")}
          >
            <GripVerticalIcon />
          </Button>
        )}
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="w-full min-w-0">
          <Link href={`/function/tasks/detail?id=${encodeURIComponent(task.id)}`} className="truncate hover:underline">
            {task.name?.trim() || task.description || t("taskRef", { id: task.id })}
          </Link>
        </ItemTitle>
        <ItemDescription className="line-clamp-1">
          #{task.id} · {task.description}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <StatusBadge domain="task" value={task.status} />
      </ItemActions>
    </Item>
  );
}

function CategoryTaskDragPreview({ task }: { task: Task }) {
  const t = useTranslations("tasksPage");
  return (
    <Item variant="outline" size="sm" className="w-80 bg-background shadow-lg">
      <ItemMedia className="group-has-data-[slot=item-description]/item:self-center group-has-data-[slot=item-description]/item:translate-y-0">
        <GripVerticalIcon className="size-4 text-muted-foreground" />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="w-full min-w-0 truncate">
          {task.name?.trim() || task.description || t("taskRef", { id: task.id })}
        </ItemTitle>
        <ItemDescription className="line-clamp-1">#{task.id}</ItemDescription>
      </ItemContent>
    </Item>
  );
}

function CategoryManagementSheet({
  categories,
  tasks,
  onChanged,
  onTaskMoved,
}: {
  categories: TaskCategory[];
  tasks: Task[];
  onChanged: () => void;
  onTaskMoved: (taskID: string, category: TaskCategory | null) => void;
}) {
  const t = useTranslations("tasksPage");
  const [open, setOpen] = React.useState(false);
  const [selectedView, setSelectedView] = React.useState<CategoryManagementView>("new");
  const [draftName, setDraftName] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [movingTaskID, setMovingTaskID] = React.useState<string | null>(null);
  const [activeTaskID, setActiveTaskID] = React.useState<string | null>(null);
  const wasOpen = React.useRef(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  React.useEffect(() => {
    if (open && !wasOpen.current) {
      const first = categories[0];
      if (first) {
        setSelectedView(first.id);
        setDraftName(first.name);
      } else if (tasks.some((task) => task.category_id == null)) {
        setSelectedView("uncategorized");
        setDraftName("");
      } else {
        setSelectedView("new");
        setDraftName("");
      }
    }
    wasOpen.current = open;
  }, [categories, open, tasks]);

  const selectedCategory = React.useMemo(
    () =>
      typeof selectedView === "number" ? (categories.find((category) => category.id === selectedView) ?? null) : null,
    [categories, selectedView],
  );

  const uncategorizedCount = React.useMemo(() => tasks.filter((task) => task.category_id == null).length, [tasks]);

  const visibleTasks = React.useMemo(() => {
    if (selectedView === "uncategorized") return tasks.filter((task) => task.category_id == null);
    if (typeof selectedView === "number") return tasks.filter((task) => task.category_id === selectedView);
    return [];
  }, [selectedView, tasks]);

  const activeTask = React.useMemo(() => tasks.find((task) => task.id === activeTaskID) ?? null, [activeTaskID, tasks]);

  const selectCategory = (category: TaskCategory) => {
    setSelectedView(category.id);
    setDraftName(category.name);
  };

  const selectUncategorized = () => {
    setSelectedView("uncategorized");
    setDraftName("");
  };

  const startNew = () => {
    setSelectedView("new");
    setDraftName("");
  };

  async function saveCategory() {
    const name = draftName.trim();
    if (!name || saving || selectedView === "uncategorized") return;
    setSaving(true);
    try {
      if (selectedView === "new") {
        const created = await api.createTaskCategory(name);
        setSelectedView(created.id);
        setDraftName(created.name);
        toast.success(t("categoryManage.created"));
      } else {
        const updated = await api.renameTaskCategory(selectedView, name);
        setDraftName(updated.name);
        toast.success(t("categoryManage.updated"));
      }
      onChanged();
    } catch (error) {
      const msg = (error as Error).message;
      toast.error(
        selectedView === "new" ? t("categoryManage.createFailed", { msg }) : t("categoryManage.updateFailed", { msg }),
      );
    } finally {
      setSaving(false);
    }
  }

  async function deleteCategory() {
    if (!selectedCategory || deleting) return;
    const deletedID = selectedCategory.id;
    setDeleting(true);
    try {
      await api.deleteTaskCategory(deletedID);
      const next = categories.find((category) => category.id !== deletedID);
      if (next) selectCategory(next);
      else selectUncategorized();
      toast.success(t("categoryManage.deleted"));
      setDeleteOpen(false);
      onChanged();
    } catch (error) {
      toast.error(t("categoryManage.deleteFailed", { msg: (error as Error).message }));
    } finally {
      setDeleting(false);
    }
  }

  async function moveTask(task: Task, destination: string) {
    if (movingTaskID) return;
    const category =
      destination === "uncategorized" ? null : (categories.find((item) => item.id === Number(destination)) ?? null);
    if (destination !== "uncategorized" && !category) {
      toast.error(t("categoryManage.targetMissing"));
      return;
    }
    if (task.category_id === category?.id || (task.category_id == null && category == null)) return;

    setMovingTaskID(task.id);
    try {
      await api.updateTaskCategory(task.id, category?.id);
      onTaskMoved(task.id, category);
      toast.success(
        t("categoryManage.moved", { id: task.id, name: category?.name ?? t("categoryManage.uncategorized") }),
      );
    } catch (error) {
      toast.error(t("categoryManage.moveFailed", { msg: (error as Error).message }));
    } finally {
      setMovingTaskID(null);
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const id = String(event.active.id);
    setActiveTaskID(id.startsWith("task:") ? id.slice("task:".length) : null);
  }

  function handleDragEnd(event: DragEndEvent) {
    const activeID = String(event.active.id);
    const taskID = activeID.startsWith("task:") ? activeID.slice("task:".length) : null;
    setActiveTaskID(null);
    if (!taskID || !event.over) return;
    const destination = String(event.over.id);
    if (!destination.startsWith("category:")) return;
    const task = tasks.find((item) => item.id === taskID);
    if (!task) return;
    void moveTask(task, destination.slice("category:".length));
  }

  const saveLabel = saving
    ? t("categoryManage.saving")
    : selectedView === "new"
      ? t("categoryManage.create")
      : t("categoryManage.save");

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button size="sm" variant="outline">
            <TagsIcon data-icon="inline-start" />
            {t("categoryManage.trigger")}
          </Button>
        </SheetTrigger>
        <SheetContent className="grid h-full w-full! max-w-none! grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:w-[48rem]! sm:max-w-[48rem]!">
          <SheetHeader className="border-b px-6 py-5">
            <SheetTitle>{t("categoryManage.title")}</SheetTitle>
            <SheetDescription>{t("categoryManage.description")}</SheetDescription>
          </SheetHeader>
          <DndContext
            sensors={sensors}
            onDragStart={handleDragStart}
            onDragCancel={() => setActiveTaskID(null)}
            onDragEnd={handleDragEnd}
          >
            <div className="grid min-h-0 overflow-y-auto lg:grid-cols-[15rem_minmax(0,1fr)] lg:overflow-hidden">
              <div className="flex min-h-0 flex-col border-b p-3 lg:border-r lg:border-b-0">
                <Button type="button" variant="outline" className="w-full" onClick={startNew}>
                  <PlusIcon data-icon="inline-start" />
                  {t("categoryManage.newCategory")}
                </Button>
                <ScrollArea className="mt-2 max-h-44 lg:max-h-none lg:flex-1">
                  <div className="flex flex-col gap-1 pr-2">
                    <CategoryDropTarget
                      value="uncategorized"
                      name={t("categoryManage.uncategorized")}
                      count={uncategorizedCount}
                      selected={selectedView === "uncategorized"}
                      disabled={movingTaskID != null}
                      onSelect={selectUncategorized}
                    />
                    {categories.map((category) => (
                      <CategoryDropTarget
                        key={category.id}
                        value={String(category.id)}
                        name={category.name}
                        count={category.task_count}
                        selected={selectedView === category.id}
                        disabled={movingTaskID != null}
                        onSelect={() => selectCategory(category)}
                      />
                    ))}
                  </div>
                </ScrollArea>
              </div>
              <ScrollArea className="min-h-0">
                <FieldGroup className="p-6">
                  {selectedView !== "uncategorized" && (
                    <Field>
                      <FieldLabel htmlFor="task-category-name">{t("categoryManage.nameLabel")}</FieldLabel>
                      <Input
                        id="task-category-name"
                        value={draftName}
                        onChange={(event) => setDraftName(event.target.value)}
                        placeholder={t("categoryManage.namePlaceholder")}
                        maxLength={80}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") void saveCategory();
                        }}
                      />
                      <FieldDescription>
                        {selectedCategory
                          ? t("categoryManage.renameHint", { count: selectedCategory.task_count })
                          : t("categoryManage.createHint")}
                      </FieldDescription>
                    </Field>
                  )}
                  {selectedView !== "new" && (
                    <Field>
                      <div className="flex flex-wrap items-end justify-between gap-2">
                        <div className="flex min-w-0 flex-col gap-1">
                          <FieldLabel>
                            {selectedCategory
                              ? t("categoryManage.categoryTasks")
                              : t("categoryManage.uncategorizedTasks")}
                          </FieldLabel>
                          <FieldDescription>
                            {selectedCategory
                              ? t("categoryManage.categoryTaskCount", { count: visibleTasks.length })
                              : t("categoryManage.uncategorizedTaskCount", { count: visibleTasks.length })}
                          </FieldDescription>
                        </div>
                      </div>
                      {visibleTasks.length === 0 ? (
                        <Empty className="min-h-36 border">
                          <EmptyHeader>
                            <EmptyTitle>
                              {selectedCategory
                                ? t("categoryManage.emptyCategoryTitle")
                                : t("categoryManage.emptyUncategorizedTitle")}
                            </EmptyTitle>
                            <EmptyDescription>{t("categoryManage.emptyDescription")}</EmptyDescription>
                          </EmptyHeader>
                        </Empty>
                      ) : (
                        <ItemGroup className="gap-2">
                          {visibleTasks.map((task) => (
                            <DraggableCategoryTask
                              key={task.id}
                              task={task}
                              moving={movingTaskID === task.id}
                              disabled={movingTaskID != null}
                            />
                          ))}
                        </ItemGroup>
                      )}
                    </Field>
                  )}
                </FieldGroup>
              </ScrollArea>
            </div>
            <DragOverlay>{activeTask ? <CategoryTaskDragPreview task={activeTask} /> : null}</DragOverlay>
          </DndContext>
          <SheetFooter className="border-t px-6 py-4 sm:flex-row sm:items-center">
            {selectedCategory && (
              <Button
                type="button"
                variant="destructive"
                className="sm:mr-auto"
                disabled={saving || deleting}
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2Icon data-icon="inline-start" />
                {t("categoryManage.deleteCategory")}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("categoryManage.close")}
            </Button>
            {selectedView !== "uncategorized" && (
              <Button
                type="button"
                disabled={!draftName.trim() || saving || deleting}
                onClick={() => void saveCategory()}
              >
                {saving ? <Spinner data-icon="inline-start" /> : <SaveIcon data-icon="inline-start" />}
                {saveLabel}
              </Button>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("categoryManage.deleteTitle", {
                name: selectedCategory?.name || t("categoryManage.unnamedCategory"),
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("categoryManage.deleteDescription", { count: selectedCategory?.task_count ?? 0 })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("categoryManage.deleteCancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void deleteCategory();
              }}
            >
              {deleting && <Spinner data-icon="inline-start" />}
              {deleting ? t("categoryManage.deleting") : t("categoryManage.deleteConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function CreateTaskSheet({
  tasks,
  categories,
  onCreated,
  onCategoriesChanged,
}: {
  tasks: Task[];
  categories: TaskCategory[];
  onCreated: () => void;
  onCategoriesChanged: () => void;
}) {
  const t = useTranslations("tasksPage");
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [categoryID, setCategoryID] = React.useState<number | undefined>(undefined);
  const [description, setDescription] = React.useState("");
  const [goal, setGoal] = React.useState("");
  const [selectedTemplateID, setSelectedTemplateID] = React.useState<number | null>(null);
  const [profiles, setProfiles] = React.useState<LLMProfile[]>([]);
  const freeMode = useFreeMode();
  // ARTEX-Free: the new-task model chain offers only cost-free profiles.
  const pickableProfileList = React.useMemo(() => pickableProfiles(profiles, freeMode), [profiles, freeMode]);
  const [companies, setCompanies] = React.useState<Company[]>([]);
  const [sourceTaskIDs, setSourceTaskIDs] = React.useState<string[]>([]);
  const [companyIDs, setCompanyIDs] = React.useState<number[]>([]);
  const [llmProfileIDs, setLLMProfileIDs] = React.useState<string[]>([]);
  const [creating, setCreating] = React.useState(false);
  const [timeoutMin, setTimeoutMin] = React.useState(""); // 任务级超时(分钟);空/0 = 不限时
  const [heartbeatMin, setHeartbeatMin] = React.useState("10"); // planner 心跳(分钟);默认10,下限10(与后端一致)
  const [seedFirstIntent, setSeedFirstIntent] = React.useState(false); // 创建时下发种子意图,worker 免等首轮 planner 直接开跑;默认关闭,走标准先规划再执行
  const [coverageEnabled, setCoverageEnabled] = React.useState(true); // 资产覆盖度功能;默认开。关闭=不计算/展示覆盖度、不累积范围、隐藏范围类工具(company 关联不受影响)
  const [interceptRules, setInterceptRules] = React.useState<AssetInterceptRuleInput[]>([]); // 任务级资产拦截规则(仅本任务生效,不进全局表)
  // 方式1 文件上传:建任务前把文件暂存到 drafts/<draftId>/uploads/,拿回绝对路径追加进描述。
  const [uploading, setUploading] = React.useState(false);
  const [uploadCount, setUploadCount] = React.useState(0);
  const draftIdRef = React.useRef<string>("");
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const sheetContentRef = React.useRef<HTMLDivElement>(null);

  // load LLM profiles once for the create-task profile picker.
  React.useEffect(() => {
    api
      .llmProfiles()
      .then(setProfiles)
      .catch(() => setProfiles([]));
    api
      .companies()
      .then(setCompanies)
      .catch(() => setCompanies([]));
  }, []);

  // pickFiles uploads the chosen files into this draft's staging dir and appends their
  // absolute paths to the description; the task's agents open them by path via Read/Bash.
  async function pickFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    // crypto.randomUUID 仅在安全上下文可用(https/localhost);经 IP+http 访问时降级。
    if (!draftIdRef.current) {
      draftIdRef.current =
        globalThis.crypto?.randomUUID?.() ?? `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    }
    setUploading(true);
    try {
      const r = await api.chatUpload("staging", draftIdRef.current, Array.from(files));
      setDescription((prev) => appendUploads(prev, r.attachments, t));
      setUploadCount((n) => n + r.attachments.length);
    } catch (e) {
      toast.error(t("upload.failed", { msg: (e as Error).message }));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = ""; // allow re-picking the same file
    }
  }

  async function createTask() {
    if (!description.trim() || !goal.trim()) {
      toast.error(t("create.validateRequired"));
      return;
    }
    if (sourceTaskIDs.length > MAX_SOURCE_TASKS) {
      toast.error(t("create.validateSourceLimit", { max: MAX_SOURCE_TASKS }));
      return;
    }
    setCreating(true);
    try {
      const timeoutSec = Math.max(0, Math.floor(Number(timeoutMin) || 0)) * 60;
      const heartbeatSec = Math.max(10, Math.floor(Number(heartbeatMin) || 10)) * 60; // 下限 10min，与后端归一一致
      await api.createTask({
        name: name.trim(),
        categoryId: categoryID,
        description: description.trim(),
        goal: goal.trim(),
        llmProfileIds: llmProfileIDs.map(Number),
        sourceTaskIds: sourceTaskIDs,
        companyIds: companyIDs,
        timeoutSeconds: timeoutSec,
        seedFirstIntent,
        planHeartbeatSeconds: heartbeatSec,
        coverageEnabled,
        interceptRules: interceptRules
          .map((r) => ({ ...r, pattern: r.pattern.trim() }))
          .filter((r) => r.pattern !== ""),
      });
      toast.success(t("create.createdToast"));
      setName("");
      setCategoryID(undefined);
      setDescription("");
      setGoal("");
      setSelectedTemplateID(null);
      setSourceTaskIDs([]);
      setCompanyIDs([]);
      setLLMProfileIDs([]);
      setTimeoutMin("");
      setHeartbeatMin("10");
      setSeedFirstIntent(false);
      setCoverageEnabled(true);
      setInterceptRules([]);
      setUploadCount(0);
      draftIdRef.current = "";
      setOpen(false);
      onCreated();
    } catch (e) {
      toast.error(t("create.createFailed", { msg: (e as Error).message }));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button size="sm">
          <PlusIcon /> {t("create.newTask")}
        </Button>
      </SheetTrigger>
      {/* 45vw 宽的右侧抽屉:整屏高度可滚动,长表单不再受弹窗高度限制。窄屏退化为全宽。
            内容为 flex 列:头/脚固定,中间字段区 flex-1 独立滚动。 */}
      <SheetContent
        ref={sheetContentRef}
        side="right"
        className="w-full! max-w-none! gap-0 p-0 sm:w-[45vw]! sm:max-w-[45vw]!"
      >
        <SheetHeader className="border-b p-6">
          <SheetTitle>{t("create.newTask")}</SheetTitle>
          <SheetDescription>{t("create.description")}</SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid gap-5">
            <TaskTemplateControls
              description={description}
              goal={goal}
              categoryID={categoryID}
              interceptRules={interceptRules}
              selectedTemplateID={selectedTemplateID}
              onSelectedTemplateIDChange={setSelectedTemplateID}
              onApply={(template) => {
                setDescription(template.description);
                setGoal(template.goal);
                setCategoryID(template.category_id ?? undefined);
                setInterceptRules(template.intercept_rules ?? []);
                setUploadCount(0);
              }}
              portalContainer={sheetContentRef}
            />
            <div className="grid gap-2">
              <Label htmlFor="name">{t("create.nameLabel")}</Label>
              <Input
                id="name"
                placeholder={t("create.namePlaceholder")}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <Field>
              <FieldLabel htmlFor="task-category">{t("create.categoryLabel")}</FieldLabel>
              <CategoryPicker
                categories={categories}
                value={categoryID}
                onValueChange={setCategoryID}
                onCategoryCreated={onCategoriesChanged}
                portalContainer={sheetContentRef}
              />
              <FieldDescription>{t("create.categoryHint")}</FieldDescription>
            </Field>
            <div className="grid gap-2">
              <Label htmlFor="description">{t("create.descLabel")}</Label>
              <Textarea
                id="description"
                className="min-h-32"
                placeholder={t("create.descPlaceholder")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              {/* 上传文件(可多选):暂存到 drafts/,把绝对路径追加进上方描述,worker 据此 Read/Bash 打开。 */}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => void pickFiles(e.target.files)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? <Loader2Icon className="animate-spin" /> : <PaperclipIcon />}
                  {t("create.uploadButton")}
                </Button>
                <span className="text-muted-foreground text-xs">
                  {uploadCount > 0 ? t("create.uploadDone", { count: uploadCount }) : t("create.uploadIdle")}
                </span>
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="goal">{t("create.goalLabel")}</Label>
              <Textarea
                id="goal"
                className="min-h-32"
                placeholder={t("create.goalPlaceholder")}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
              />
            </div>
            <Field>
              <FieldLabel htmlFor="source-tasks">{t("create.sourceLabel")}</FieldLabel>
              <SourceTaskPicker
                tasks={tasks}
                value={sourceTaskIDs}
                onValueChange={setSourceTaskIDs}
                portalContainer={sheetContentRef}
              />
              <FieldDescription>{t("create.sourceHint", { max: MAX_SOURCE_TASKS })}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="task-companies">{t("create.companyLabel")}</FieldLabel>
              <CompanyPicker
                companies={companies}
                value={companyIDs}
                onValueChange={setCompanyIDs}
                portalContainer={sheetContentRef}
              />
              <FieldDescription>{t("create.companyHint")}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="task-intercept-rules">{t("create.interceptLabel")}</FieldLabel>
              <AssetInterceptRulesEditor value={interceptRules} onChange={setInterceptRules} />
              <FieldDescription>{t("create.interceptHint")}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="llm-profiles">{t("create.llmLabel")}</FieldLabel>
              <TaskLLMProfileChain
                profiles={pickableProfileList}
                value={llmProfileIDs}
                onValueChange={setLLMProfileIDs}
                inputId="llm-profiles"
                portalContainer={sheetContentRef}
              />
              <FieldDescription>{t("create.llmHint")}</FieldDescription>
            </Field>

            {/* 高级参数默认折叠:超时/心跳/首个意图,展开才占空间,常用路径保持清爽。 */}
            <Collapsible>
              <CollapsibleTrigger className="group flex w-full items-center gap-2 border-t pt-4 text-sm font-medium">
                <ChevronRightIcon className="text-muted-foreground size-4 transition-transform group-data-[state=open]:rotate-90" />
                {t("create.advanced")}
                <span className="text-muted-foreground ml-auto text-xs font-normal">{t("create.advancedSub")}</span>
              </CollapsibleTrigger>
              <CollapsibleContent className="grid gap-5 pt-5">
                <div className="grid gap-2">
                  <Label htmlFor="timeout-min">{t("create.timeoutLabel")}</Label>
                  <Input
                    id="timeout-min"
                    type="number"
                    min={0}
                    className="w-40"
                    placeholder={t("create.timeoutPlaceholder")}
                    value={timeoutMin}
                    onChange={(e) => setTimeoutMin(e.target.value)}
                  />
                  <p className="text-muted-foreground text-xs">{t("create.timeoutHint")}</p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="heartbeat-min">{t("create.heartbeatLabel")}</Label>
                  <Input
                    id="heartbeat-min"
                    type="number"
                    min={10}
                    className="w-40"
                    placeholder={t("create.heartbeatPlaceholder")}
                    value={heartbeatMin}
                    onChange={(e) => setHeartbeatMin(e.target.value)}
                  />
                  <p className="text-muted-foreground text-xs">{t("create.heartbeatHint")}</p>
                </div>
                <div className="grid gap-2">
                  <label htmlFor="seed-first-intent" className="flex items-center gap-2 text-sm">
                    <Checkbox
                      id="seed-first-intent"
                      checked={seedFirstIntent}
                      onCheckedChange={(v) => setSeedFirstIntent(!!v)}
                    />
                    {t("create.seedLabel")}
                  </label>
                  <p className="text-muted-foreground text-xs">{t("create.seedHint")}</p>
                </div>
                <div className="grid gap-2">
                  <label htmlFor="coverage-enabled" className="flex items-center gap-2 text-sm">
                    <Checkbox
                      id="coverage-enabled"
                      checked={coverageEnabled}
                      onCheckedChange={(v) => setCoverageEnabled(!!v)}
                    />
                    {t("create.coverageLabel")}
                  </label>
                  <p className="text-muted-foreground text-xs">{t("create.coverageHint")}</p>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>

        <SheetFooter className="flex-row justify-end gap-2 border-t p-4">
          <SheetClose asChild>
            <Button variant="outline">{t("create.cancel")}</Button>
          </SheetClose>
          <Button onClick={createTask} disabled={creating || uploading}>
            {creating && <Spinner data-icon="inline-start" />}
            {creating ? t("create.creating") : t("create.create")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
