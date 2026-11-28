"use client";

import * as React from "react";

import { llmSourceOf } from "@/lib/llm-source";
import type { LLMProfile } from "@/lib/types";

// ARTEX-Free: a second dashboard that runs the SAME tasks against the SAME backend, but
// only exposes cost-free models. It is the very same Next.js build served on a second
// port (default :8780); an instance decides it is "free" by comparing its own
// window.location.port against NEXT_PUBLIC_ARTEX_FREE_PORTS (baked once, identical for
// every instance — so the flag differs purely by which port answered the request).

function freePorts(): Set<string> {
  const raw = process.env.NEXT_PUBLIC_ARTEX_FREE_PORTS ?? "8780";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

// Client-only: the server prerender has no port, so this returns false there and the real
// value lands on mount (see FreeModeProvider) — keeping the first client paint in sync
// with the server markup.
export function detectFreeMode(): boolean {
  if (typeof window === "undefined") return false;
  return freePorts().has(window.location.port);
}

const FreeModeContext = React.createContext(false);

export function FreeModeProvider({ children }: { children: React.ReactNode }) {
  const [free, setFree] = React.useState(false);
  React.useEffect(() => setFree(detectFreeMode()), []);
  return React.createElement(FreeModeContext.Provider, { value: free }, children);
}

export function useFreeMode(): boolean {
  return React.useContext(FreeModeContext);
}

// A profile is "free" when it costs nothing per token: a flat-subscription or local
// source (a local backend, OpenCode Go, Z.ai coding plan), or an
// explicitly free model endpoint such as OpenRouter's ":free" variants. Everything
// metered (Venice API, OpenAI, Anthropic, Unquant, normal OpenRouter, unknown hosts) is
// treated as paid. Refine FREE_SOURCE_KINDS / the ":free" rule as more free routes land.
const FREE_SOURCE_KINDS: ReadonlySet<string> = new Set(["local", "opencode", "zai"]);

export function isFreeProfile(profile: LLMProfile): boolean {
  if (profile.model.trim().toLowerCase().endsWith(":free")) return true;
  return FREE_SOURCE_KINDS.has(llmSourceOf(profile.base_url).kind);
}

export function freeProfiles(list: LLMProfile[]): LLMProfile[] {
  return list.filter(isFreeProfile);
}

// Options a picker should offer: free-only in ARTEX-Free, otherwise the full list. Pass
// the value of useFreeMode(). Resolution/display code must keep using the full list so
// tasks already run on a paid model still render their real model.
export function pickableProfiles(list: LLMProfile[], freeMode: boolean): LLMProfile[] {
  return freeMode ? freeProfiles(list) : list;
}
