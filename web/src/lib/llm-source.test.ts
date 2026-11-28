import { describe, expect, it } from "vitest";

import { llmSourceOf, llmSourceText } from "./llm-source";

const labels = { api: "API", local: "Local" };

describe("llmSourceOf", () => {
  it.each([
    ["http://localhost:11434/v1", "local"],
    ["https://api.venice.ai/api/v1", "venice-api"],
    ["http://host.docker.internal:8000/v1", "local"],
    ["https://opencode.ai/inference/go/openai/v1", "opencode"],
    ["https://api.z.ai/api/coding/paas/v4", "zai"],
    ["https://openrouter.ai/api/v1", "openrouter"],
    ["https://api.openai.com/v1", "openai"],
    ["https://api.anthropic.com", "anthropic"],
    ["https://api.unquant.io/v1", "unquant"],
    ["https://example.org/v1", "other"],
    ["", "other"],
    ["not a url", "other"],
  ])("%s → %s", (url, kind) => {
    expect(llmSourceOf(url).kind).toBe(kind);
  });

  it("labels the metered Venice API and local backends", () => {
    expect(llmSourceText(llmSourceOf("https://api.venice.ai/api/v1"), labels)).toBe("Venice · API");
    expect(llmSourceText(llmSourceOf("http://host.docker.internal:8000/v1"), labels)).toBe("Local :8000");
  });
});
