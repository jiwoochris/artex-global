import { describe, expect, it } from "vitest";

import { buildRouting, EMPTY_ROUTING, parseRouting, pricePerMillion } from "./openrouter-routing";

describe("openrouter routing", () => {
  it("round-trips prefer with fallbacks", () => {
    const state = {
      providers: ["deepinfra/fp8", "cohere/fp8"],
      mode: "prefer" as const,
      allowFallbacks: true,
      sort: "" as const,
    };
    const raw = buildRouting(state);
    expect(JSON.parse(raw)).toEqual({ order: ["deepinfra/fp8", "cohere/fp8"] });
    expect(parseRouting(raw)).toEqual(state);
  });

  it("round-trips prefer without fallbacks and a sort", () => {
    const state = { providers: ["venice/fp8"], mode: "prefer" as const, allowFallbacks: false, sort: "price" as const };
    expect(JSON.parse(buildRouting(state))).toEqual({ order: ["venice/fp8"], allow_fallbacks: false, sort: "price" });
    expect(parseRouting(buildRouting(state))).toEqual(state);
  });

  it("round-trips only", () => {
    const state = {
      providers: ["xiaomi/fp8", "deepinfra/fp8"],
      mode: "only" as const,
      allowFallbacks: false,
      sort: "" as const,
    };
    expect(JSON.parse(buildRouting(state))).toEqual({
      order: ["xiaomi/fp8", "deepinfra/fp8"],
      only: ["xiaomi/fp8", "deepinfra/fp8"],
      allow_fallbacks: false,
    });
    expect(parseRouting(buildRouting(state))).toEqual(state);
  });

  it("treats empty or broken input as default routing", () => {
    expect(buildRouting(EMPTY_ROUTING)).toBe("");
    expect(parseRouting("")).toEqual(EMPTY_ROUTING);
    expect(parseRouting("{bad")).toEqual(EMPTY_ROUTING);
    expect(parseRouting("[1]")).toEqual(EMPTY_ROUTING);
  });

  it("formats per-million prices", () => {
    expect(pricePerMillion("0.00000014")).toBe("$0.14");
    expect(pricePerMillion("0.00000028")).toBe("$0.28");
    expect(pricePerMillion("0")).toBe("$0");
    expect(pricePerMillion(undefined)).toBe("—");
  });
});
