/**
 * OpenServ Graph Sharding client (Centiv v2).
 *
 * Two of Centiv's steps run as graphs. A graph is one system prompt that OpenServ
 * splits into agent, decision and script steps (see docs/graphs/*.md for the prompts):
 *
 *   plan    — pick the Otto topic (agent) and buy / skip / decline (decision),
 *             routed by the `task` field ("topic" or "decide")
 *   review  — fans out one agent run per Reppo critique ("critique"), then writes the
 *             revised brief from the verified answers ("synthesize")
 *
 * Verified against the OpenServ Graphs guide (console.openserv.ai/graphs/docs):
 *   - a graph is called like a model: POST {SERV_BASE_URL}/responses with the graph's
 *     `gr_…` id as `model`
 *   - the run input goes in `instructions` (a JSON string); user messages are ignored
 *   - no streaming
 * If a graph id is not set, or the graph call fails, the same step is retried once as a
 * direct SERV chat completion (system + user messages), and the result says which path ran.
 *
 * The payment step (x402 quote, Kite Passport cap check, kpass) is NOT a graph.
 * It runs as local code on the owner's machine, because kpass cannot run in a hosted graph.
 */

const BASE = process.env.SERV_BASE_URL?.trim() || "https://inference-api.openserv.ai/v1";
const DIRECT_MODEL = process.env.SERV_MODEL?.trim() || "gpt-5.4-mini";

export type GraphName = "plan" | "review";
export type Via = "graph" | "direct";

const ENV_KEY: Record<GraphName, string> = {
  plan: "CENTIV_GRAPH_PLAN",
  review: "CENTIV_GRAPH_REVIEW",
};

/** A graph id from env, or null if unset, malformed, or switched off with CENTIV_GRAPHS=0. */
/**
 * The v2 review graph ("centiv-review-v2" in the OpenServ console). It is committed here so the
 * deployment uses it without a settings change. A graph id is not a secret: running it needs the
 * SERV API key. CENTIV_GRAPH_REVIEW_V2 overrides it, and CENTIV_GRAPHS=0 switches graphs off.
 */
const REVIEW_V2_DEFAULT = "gr_ec335dfba33720ea";

export function graphId(name: GraphName): string | null {
  if (process.env.CENTIV_GRAPHS?.trim() === "0") return null;
  if (name === "review") {
    const v2 = process.env.CENTIV_GRAPH_REVIEW_V2?.trim() || REVIEW_V2_DEFAULT;
    return /^gr_[A-Za-z0-9_-]+$/.test(v2) ? v2 : null;
  }
  const id = process.env[ENV_KEY[name]]?.trim();
  return id && /^gr_[A-Za-z0-9_-]+$/.test(id) ? id : null;
}

/** For the status endpoint and the UI: which graphs are configured. Never exposes ids. */
export function graphStatus(): Record<GraphName, boolean> {
  return { plan: !!graphId("plan"), review: !!graphId("review") };
}

export type ChatInput = {
  graph: GraphName;
  /** Routes the plan graph: "topic" | "decide". The review graph uses "review". */
  task: "topic" | "decide" | "review" | "critique" | "synthesize";
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  /** Absolute time (ms) by which the whole call, graph then fallback, must be over. */
  deadlineAt?: number;
  /** Skip the graph and call the direct model. */
  direct?: boolean;
};

export type ChatOutput = { content: string; via: Via } | null;

function textOf(data: unknown): string | null {
  const d = data as {
    output_text?: unknown;
    output?: { content?: { type?: string; text?: string }[] }[];
    choices?: { message?: { content?: string } }[];
  };
  if (typeof d.output_text === "string" && d.output_text.trim()) return d.output_text.trim();
  const fromOutput = (d.output ?? [])
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text" && typeof c.text === "string")
    .map((c) => c.text as string)
    .join("")
    .trim();
  if (fromOutput) return fromOutput;
  const chat = d.choices?.[0]?.message?.content?.trim();
  return chat || null;
}

async function post(path: string, body: object, key: string, timeoutMs: number): Promise<string | null> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "");
    console.error("SERV call failed", path, res.status, err.slice(0, 200));
    return null;
  }
  return textOf(await res.json());
}

/** A graph run: the JSON input goes in `instructions`. */
function callGraph(gid: string, input: ChatInput, key: string): Promise<string | null> {
  let payload: object;
  try {
    payload = { task: input.task, ...(JSON.parse(input.user) as object) };
  } catch {
    payload = { task: input.task, input: input.user };
  }
  return post("/responses", { model: gid, instructions: JSON.stringify(payload) }, key, input.timeoutMs ?? 45_000);
}

/** A direct SERV chat completion with the same instructions as the graph prompt. */
function callDirect(input: ChatInput, key: string): Promise<string | null> {
  return post(
    "/chat/completions",
    {
      model: DIRECT_MODEL,
      temperature: input.temperature ?? 0.2,
      max_completion_tokens: input.maxTokens ?? 400,
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.user },
      ],
    },
    key,
    input.timeoutMs ?? 25_000,
  );
}

/** One call: the graph if configured, else (or on failure) the direct model. Null if both fail. */
export async function chat(input: ChatInput): Promise<ChatOutput> {
  const key = process.env.SERV_API_KEY?.trim();
  if (!key) return null;
  const gid = input.direct ? null : graphId(input.graph);
  try {
    const left = () => (input.deadlineAt ? input.deadlineAt - Date.now() : Infinity);
    if (gid) {
      // Leave room for the direct model if the graph is slow.
      const cap = input.deadlineAt ? Math.max(3_000, left() - 9_000) : input.timeoutMs ?? 45_000;
      const out = await callGraph(gid, { ...input, timeoutMs: Math.min(input.timeoutMs ?? 45_000, cap) }, key).catch(() => null);
      if (out) return { content: out, via: "graph" };
    }
    const out = await callDirect({ ...input, timeoutMs: input.deadlineAt ? Math.max(4_000, left() - 1_500) : input.timeoutMs }, key);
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
