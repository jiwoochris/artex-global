// Where an LLM profile's requests actually go, read from its base URL: a known hosted
// provider, a local backend (any loopback / host.docker.internal address), or another host.
export type LLMSourceKind =
  | "venice-api"
  | "local"
  | "opencode"
  | "zai"
  | "openrouter"
  | "openai"
  | "anthropic"
  | "unquant"
  | "other";

export interface LLMSource {
  kind: LLMSourceKind;
  // Provider name shown as-is (proper noun); "local" carries the port, "other" the host.
  name: string;
  port?: string;
  host?: string;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]", "host.docker.internal"]);

const PROVIDERS: { match: (host: string) => boolean; kind: LLMSourceKind; name: string }[] = [
  { match: (h) => h === "api.venice.ai" || h.endsWith(".venice.ai"), kind: "venice-api", name: "Venice" },
  { match: (h) => h === "opencode.ai" || h.endsWith(".opencode.ai"), kind: "opencode", name: "OpenCode Go" },
  { match: (h) => h === "api.z.ai" || h.endsWith(".z.ai"), kind: "zai", name: "Z.ai" },
  { match: (h) => h === "openrouter.ai" || h.endsWith(".openrouter.ai"), kind: "openrouter", name: "OpenRouter" },
  { match: (h) => h === "api.openai.com", kind: "openai", name: "OpenAI" },
  { match: (h) => h === "api.anthropic.com", kind: "anthropic", name: "Anthropic" },
  { match: (h) => h === "api.unquant.io" || h.endsWith(".unquant.io"), kind: "unquant", name: "Unquant" },
];

export function llmSourceOf(baseUrl?: string): LLMSource {
  let url: URL | null = null;
  try {
    url = baseUrl ? new URL(baseUrl) : null;
  } catch {
    url = null;
  }
  if (!url) return { kind: "other", name: baseUrl ? baseUrl : "—" };
  const host = url.hostname.toLowerCase();
  const port = url.port;
  if (LOCAL_HOSTS.has(host)) {
    return { kind: "local", name: "Local", port: port || (url.protocol === "https:" ? "443" : "80") };
  }
  const provider = PROVIDERS.find((p) => p.match(host));
  if (provider) return { kind: provider.kind, name: provider.name };
  return { kind: "other", name: host, host };
}

// Plain-text label used where markup is not possible (search matching, tooltips).
export function llmSourceText(source: LLMSource, labels: { api: string; local: string }): string {
  switch (source.kind) {
    case "venice-api":
      return `Venice · ${labels.api}`;
    case "local":
      return `${labels.local} :${source.port}`;
    default:
      return source.name;
  }
}
