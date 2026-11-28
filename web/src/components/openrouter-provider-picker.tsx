"use client";

import * as React from "react";

import { RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import {
  buildRouting,
  parseRouting,
  pricePerMillion,
  type RoutingMode,
  type RoutingSort,
  type RoutingState,
} from "@/lib/openrouter-routing";
import type { OpenRouterEndpoint } from "@/lib/types";
import { cn } from "@/lib/utils";

const NO_SORT = "__none__";

// useOpenRouterEndpoints loads the providers serving `model` from OpenRouter (via the
// backend) when `enabled`; reload() refetches.
export function useOpenRouterEndpoints(model: string, enabled: boolean) {
  const [endpoints, setEndpoints] = React.useState<OpenRouterEndpoint[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    void version;
    const id = model.trim();
    if (!enabled || !id.includes("/")) return;
    let alive = true;
    setLoading(true);
    setError("");
    api
      .openRouterEndpoints(id)
      .then((rows) => alive && setEndpoints(rows))
      .catch((e) => alive && setError((e as Error).message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [model, enabled, version]);
  return { endpoints, loading, error, reload: () => setVersion((v) => v + 1) };
}

// OpenRouterProviderPicker edits a profile's OpenRouter provider routing. `value` and
// `onChange` carry the stored JSON text ("" = OpenRouter's default routing).
export function OpenRouterProviderPicker({
  model,
  value,
  onChange,
}: {
  model: string;
  value: string;
  onChange: (routing: string) => void;
}) {
  const t = useTranslations("openRouter");
  const state = parseRouting(value);
  const { endpoints, loading, error, reload } = useOpenRouterEndpoints(model, true);
  const update = (patch: Partial<RoutingState>) => onChange(buildRouting({ ...state, ...patch }));
  const toggle = (tag: string, checked: boolean) =>
    update({ providers: checked ? [...state.providers, tag] : state.providers.filter((p) => p !== tag) });
  const known = new Set(endpoints.map((e) => e.tag));
  // Picked providers that OpenRouter no longer lists stay visible so they can be removed.
  const missing = state.providers.filter((p) => !known.has(p));

  return (
    <div className="grid gap-3 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <Label className="text-sm">{t("title")}</Label>
          <p className="text-muted-foreground text-xs">{t("hint")}</p>
        </div>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          onClick={reload}
          disabled={loading}
          aria-label={t("reload")}
        >
          {loading ? <Spinner /> : <RefreshCwIcon />}
        </Button>
      </div>

      {error && <p className="text-destructive text-xs">{t("loadFailed", { error })}</p>}
      {!model.includes("/") && <p className="text-muted-foreground text-xs">{t("needModel")}</p>}

      <div className="grid max-h-64 gap-1 overflow-y-auto">
        {endpoints.map((e) => {
          const index = state.providers.indexOf(e.tag);
          const checked = index >= 0;
          return (
            <label
              key={e.tag}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-xs",
                checked && "border-primary/50 bg-primary/5",
                e.status !== 0 && "opacity-60",
              )}
            >
              <Checkbox checked={checked} onCheckedChange={(c) => toggle(e.tag, c === true)} />
              <span className="w-5 shrink-0 text-center font-mono text-[11px] tabular-nums">
                {checked ? `${index + 1}.` : ""}
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-medium text-sm">{e.provider_name}</span>{" "}
                <span className="text-muted-foreground font-mono">{e.tag}</span>
              </span>
              {e.quantization && <Badge variant="outline">{e.quantization}</Badge>}
              <span className="text-muted-foreground shrink-0 tabular-nums" title={t("priceTitle")}>
                {pricePerMillion(e.prompt_price)} / {pricePerMillion(e.completion_price)}
              </span>
              {e.context_length ? (
                <span className="text-muted-foreground hidden shrink-0 tabular-nums sm:inline">
                  {Math.round(e.context_length / 1000)}K
                </span>
              ) : null}
            </label>
          );
        })}
        {missing.map((tag) => (
          <label key={tag} className="flex items-center gap-2 rounded-md border border-dashed px-2 py-1.5 text-xs">
            <Checkbox checked onCheckedChange={() => toggle(tag, false)} />
            <span className="font-mono">{tag}</span>
            <span className="text-muted-foreground">{t("notListed")}</span>
          </label>
        ))}
        {!loading && !error && endpoints.length === 0 && model.includes("/") && (
          <p className="text-muted-foreground text-xs">{t("none")}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Select
          value={state.mode}
          onValueChange={(v) => update({ mode: v as RoutingMode })}
          disabled={state.providers.length === 0}
        >
          <SelectTrigger size="sm" className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="prefer">{t("mode.prefer")}</SelectItem>
            <SelectItem value="only">{t("mode.only")}</SelectItem>
          </SelectContent>
        </Select>
        {state.mode === "prefer" && state.providers.length > 0 && (
          <Label className="flex items-center gap-2 text-xs font-normal">
            <Switch
              size="sm"
              checked={state.allowFallbacks}
              onCheckedChange={(c) => update({ allowFallbacks: c === true })}
            />
            {t("allowFallbacks")}
          </Label>
        )}
        <Select
          value={state.sort || NO_SORT}
          onValueChange={(v) => update({ sort: v === NO_SORT ? "" : (v as RoutingSort) })}
        >
          <SelectTrigger size="sm" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_SORT}>{t("sort.none")}</SelectItem>
            <SelectItem value="price">{t("sort.price")}</SelectItem>
            <SelectItem value="throughput">{t("sort.throughput")}</SelectItem>
            <SelectItem value="latency">{t("sort.latency")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <code className="text-muted-foreground block truncate font-mono text-[11px]" title={value || t("auto")}>
        provider: {value || t("auto")}
      </code>
    </div>
  );
}

// Short summary of a routing for the profile card, e.g. "DeepInfra → Cohere · only".
export function routingSummary(
  raw: string | undefined,
  nameOf: (tag: string) => string,
  labels: { auto: string; only: string; noFallback: string },
): string {
  const state = parseRouting(raw);
  if (state.providers.length === 0) return state.sort ? `${labels.auto} · ${state.sort}` : labels.auto;
  const names = state.providers.map(nameOf).join(" → ");
  if (state.mode === "only") return `${names} · ${labels.only}`;
  return state.allowFallbacks ? names : `${names} · ${labels.noFallback}`;
}
