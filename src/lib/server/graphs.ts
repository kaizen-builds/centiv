/**
 * OpenServ Graph Sharding client (Centiv v2).
 *
 * Centiv's work is split into three graphs. Code does the deterministic steps,
 * decisions make the fixed-choice calls, and agents only write text:
 *
 *   plan    — pick the Otto topic (agent) and buy / skip / decline (decision)
 *   spend   — x402 quote, Kite Passport cap check, receipt (code)
 *   review  — Reppo critique -> follow-up plan -> revised brief (agent + code)
 *
 * A graph is called like a model: its `gr_…` id goes in the `model` field of an
 * OpenAI-compatible chat completion on SERV Reasoning. If a graph id is not set,
 * or the graph call fails, the same request is retried once against the direct
 * SERV model, and the result says which path ran ("graph" or "direct").
 *
 * UNVERIFIED: the request shape above follows how other builds describe graph
 * calls. Confirm it against your OpenServ console before you rely on it.
 */

const BASE = process.env.SERV_BASE_URL?.trim() || "https://inference-api.openserv.ai/v1";
const DIRECT_MODEL = process.env.SERV_MODEL?.trim() || "gpt-5.4-mini";

export type GraphName = "plan" | "spend" | "review";
export type Via = "graph" | "direct";

const ENV_KEY: Record<GraphName, string> = {
  plan: "CENTIV_GRAPH_PLAN",
  spend: "CENTIV_GRAPH_SPEND",
  review: "CENTIV_GRAPH_REVIEW",
};

/** A graph id from env, or null if unset, malformed, or switched off with CENTIV_GRAPHS=0. */
export function graphId(name: GraphName): string | null {
  if (process.env.CENTIV_GRAPHS?.trim() === "0") return null;
  const id = process.env[ENV_KEY[name]]?.trim();
  return id && /^gr_[A-Za-z0-9_-]+$/.test(id) ? id : null;
}

/** For the status endpoint and the UI: which graphs are configured. Never exposes ids. */
export function graphStatus(): Record<GraphName, boolean> {
  return { plan: !!graphId("plan"), spend: !!graphId("spend"), review: !!graphId("review") };
}

export type ChatInput = {
  graph: GraphName;
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
};

export type ChatOutput = { content: string; via: Via } | null;

async function call(model: string, input: ChatInput, key: string): Promise<string | null> {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: input.temperature ?? 0.2,
      max_completion_tokens: input.maxTokens ?? 400,
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.user },
      ],
    }),
    signal: AbortSignal.timeout(input.timeoutMs ?? 25_000),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "");
    console.error("SERV call failed", model.startsWith("gr_") ? "graph" : "direct", res.status, err.slice(0, 200));
    return null;
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content?.trim();
  return content || null;
}

/** One chat call: the graph if configured, else (or on failure) the direct model. Null if both fail. */
export async function chat(input: ChatInput): Promise<ChatOutput> {
  const key = process.env.SERV_API_KEY?.trim();
  if (!key) return null;
  const gid = graphId(input.graph);
  try {
    if (gid) {
      const out = await call(gid, input, key);
      if (out) return { content: out, via: "graph" };
    }
    const out = await call(DIRECT_MODEL, input, key);
    return out ? { content: out, via: "direct" } : null;
  } catch (e) {
    console.error("SERV chat failed", e);
    return null;
  }
}

/** First {...} block in a model reply, parsed. Null if there is none or it is not valid JSON. */
export function parseJson<T>(raw: string): T | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
