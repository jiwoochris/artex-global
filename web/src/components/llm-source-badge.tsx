"use client";

import * as React from "react";

import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { llmSourceOf, llmSourceText } from "@/lib/llm-source";
import type { LLMProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

// Local backends (no token cost) in green, the metered Venice API in amber. Everything
// else stays neutral.
const TONE: Partial<Record<string, string>> = {
  local: "border-emerald-500/50 text-emerald-600 dark:text-emerald-400",
  "venice-api": "border-amber-500/60 text-amber-600 dark:text-amber-400",
};

// Stable per locale, so it can sit in memo dependency lists.
export function useLLMSourceLabel() {
  const t = useTranslations("llmSource");
  return React.useCallback(
    (profile: Pick<LLMProfile, "base_url">) =>
      llmSourceText(llmSourceOf(profile.base_url), { api: t("api"), local: t("local") }),
    [t],
  );
}

// LLMSourceBadge shows where a profile's calls go, with a tooltip explaining the route.
export function LLMSourceBadge({ profile, className }: { profile: Pick<LLMProfile, "base_url">; className?: string }) {
  const t = useTranslations("llmSource");
  const source = llmSourceOf(profile.base_url);
  const label = llmSourceText(source, { api: t("api"), local: t("local") });
  let hint: string = profile.base_url ?? "";
  if (source.kind === "venice-api") hint = t("apiHint");
  return (
    <Badge
      variant="outline"
      className={cn("h-5 shrink-0 px-1.5 text-[11px] font-normal", TONE[source.kind], className)}
      title={hint}
    >
      {label}
    </Badge>
  );
}

// ProfileOptionLabel is one row in a model picker: the profile's title from the LLM page,
// its model id, and where the calls go.
export function ProfileOptionLabel({ profile }: { profile: Pick<LLMProfile, "name" | "model" | "base_url"> }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate text-sm font-medium" title={profile.name}>
          {profile.name}
        </span>
        <LLMSourceBadge profile={profile} />
      </span>
      {profile.model && profile.model !== profile.name && (
        <span className="text-muted-foreground truncate font-mono text-[11px]">{profile.model}</span>
      )}
    </span>
  );
}
