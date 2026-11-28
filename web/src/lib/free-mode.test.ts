import { describe, expect, it } from "vitest";

import { freeProfiles, isFreeProfile, pickableProfiles } from "./free-mode";
import type { LLMProfile } from "./types";

function profile(overrides: Partial<LLMProfile>): LLMProfile {
  return {
    id: "1",
    name: "p",
    format: "openai",
    model: "gpt",
    rate_per_second: 1,
    rate_per_minute: 60,
    is_default: false,
    ...overrides,
  };
}

describe("isFreeProfile", () => {
  it.each<[string, Partial<LLMProfile>, boolean]>([
    ["local backend (localhost)", { base_url: "http://localhost:11434/v1" }, true],
    ["local backend", { base_url: "http://127.0.0.1:1234/v1" }, true],
    ["opencode go", { base_url: "https://opencode.ai/inference/go/openai/v1" }, true],
    ["z.ai coding plan", { base_url: "https://api.z.ai/api/coding/paas/v4" }, true],
    [
      "openrouter :free model",
      { base_url: "https://openrouter.ai/api/v1", model: "deepseek/deepseek-chat:free" },
      true,
    ],
    ["openrouter :FREE upper-case", { base_url: "https://openrouter.ai/api/v1", model: "x/y:FREE" }, true],
    ["openrouter paid model", { base_url: "https://openrouter.ai/api/v1", model: "anthropic/claude" }, false],
    ["venice metered api", { base_url: "https://api.venice.ai/api/v1" }, false],
    ["openai", { base_url: "https://api.openai.com/v1" }, false],
    ["anthropic", { base_url: "https://api.anthropic.com" }, false],
    ["unknown host", { base_url: "https://example.org/v1" }, false],
    ["freestyle is not :free", { base_url: "https://openrouter.ai/api/v1", model: "a/freestyle" }, false],
  ])("%s", (_name, overrides, expected) => {
    expect(isFreeProfile(profile(overrides))).toBe(expected);
  });
});

describe("freeProfiles / pickableProfiles", () => {
  const list = [
    profile({ id: "1", base_url: "http://127.0.0.1:1234/v1" }), // free
    profile({ id: "2", base_url: "https://api.openai.com/v1" }), // paid
  ];
  it("freeProfiles keeps only free", () => {
    expect(freeProfiles(list).map((p) => p.id)).toEqual(["1"]);
  });
  it("pickableProfiles filters only when freeMode is on", () => {
    expect(pickableProfiles(list, false)).toHaveLength(2);
    expect(pickableProfiles(list, true).map((p) => p.id)).toEqual(["1"]);
  });
});
