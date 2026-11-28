// The OpenRouter "provider" routing object a profile stores (as JSON text), reduced to
// what the LLM page lets you pick. Docs: openrouter.ai/docs/features/provider-routing.
//   prefer: try these providers in this order, then (if allowed) fall back to others.
//   only:   use only these providers, in this order.
// Values are endpoint tags from OpenRouter's endpoints API, e.g. "deepinfra/fp8".
export type RoutingMode = "prefer" | "only";
export type RoutingSort = "" | "price" | "throughput" | "latency";

export interface RoutingState {
  providers: string[];
  mode: RoutingMode;
  allowFallbacks: boolean;
  sort: RoutingSort;
}

export const EMPTY_ROUTING: RoutingState = { providers: [], mode: "prefer", allowFallbacks: true, sort: "" };

const SORTS = new Set<RoutingSort>(["price", "throughput", "latency"]);

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v !== "") : [];
}

export function parseRouting(raw?: string): RoutingState {
  if (!raw?.trim()) return EMPTY_ROUTING;
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return EMPTY_ROUTING;
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return EMPTY_ROUTING;
  const only = strings(obj.only);
  const order = strings(obj.order);
  const sort = typeof obj.sort === "string" && SORTS.has(obj.sort as RoutingSort) ? (obj.sort as RoutingSort) : "";
  if (only.length > 0) {
    // "only" keeps its own priority in "order" when both are set.
    const ordered = [...order.filter((p) => only.includes(p)), ...only.filter((p) => !order.includes(p))];
    return { providers: ordered, mode: "only", allowFallbacks: false, sort };
  }
  return { providers: order, mode: "prefer", allowFallbacks: obj.allow_fallbacks !== false, sort };
}

// buildRouting turns the picker state back into the stored JSON ("" = default routing).
export function buildRouting(state: RoutingState): string {
  const obj: Record<string, unknown> = {};
  if (state.providers.length > 0) {
    obj.order = state.providers;
    if (state.mode === "only") {
      obj.only = state.providers;
      obj.allow_fallbacks = false;
    } else if (!state.allowFallbacks) {
      obj.allow_fallbacks = false;
    }
  }
  if (state.sort) obj.sort = state.sort;
  return Object.keys(obj).length > 0 ? JSON.stringify(obj) : "";
}

// Per-token USD price as dollars per million tokens, e.g. "0.00000014" → "$0.14".
export function pricePerMillion(perToken?: string): string {
  const n = Number(perToken);
  if (!perToken || !Number.isFinite(n)) return "—";
  const perM = n * 1_000_000;
  return `$${perM < 0.01 && perM > 0 ? perM.toPrecision(2) : Number(perM.toFixed(3))}`;
}
