/**
 * Centiv v2: the critique loop.
 *
 *   1. Reppo reviews a brief built from a paid Otto AI excerpt (independent critique).
 *   2. Code turns Reppo's own scores and checks into a list of critiques. Nothing is invented.
 *   3. The "review" graph (or a direct SERV call) answers each critique using ONLY the
 *      excerpt Centiv already paid for, marks it addressed / partly / not, and proposes
 *      a short follow-up topic when a critique needs data Centiv does not hold.
 *   4. Plain code checks that the revision adds no figure that is absent from the source.
 *   5. Optionally Reppo reviews the revision, so the score change is measured, not claimed.
 *
 * Reppo's verdict is feedback, not proof that any fact is right. No payment happens here.
 */

import run from "@/data/run-2026-12-04.json";
import { chat, parseJson, type Via } from "./graphs";
import { submitAndPoll, type PollOutcome } from "./reppo";

export type Confidence = "high" | "medium" | "low";

export type Critique = {
  id: string;
  kind: "rubric" | "consensus" | "check" | "verdict";
  dimension?: string;
  score?: number;
  text: string;
};

export type Review = {
  status: "completed" | "pending" | "failed" | "error";
  evalId?: string;
  score?: number;
  decision?: string;
  route?: string;
  confidence?: string;
  reason?: string;
  rubric?: Record<string, number>;
  evaluators?: { model: string; overall: number }[];
  spread?: number;
  critiques: Critique[];
  note: string;
};

export type Response = {
  critiqueId: string;
  status: "addressed" | "partly" | "not";
  response: string;
  followUpTopic?: string;
  /** A verbatim quote from the paid excerpt that backs the answer. Checked in code. */
  evidence?: string;
};

export type Revised = {
  headline: string;
  points: string[];
  /** Verbatim excerpt quote for each point, same order as points. Checked in code. */
  quotes?: string[];
  confidence: Confidence;
  limits: string[];
};

export type Improvement = {
  via: Via | "none";
  responses: Response[];
  revised: Revised | null;
  /** Figures in the model's draft that are not in the paid excerpt. Their points were dropped. */
  droppedPoints: number;
  note: string;
  /** What each stage did, counted in code. */
  trace?: { step: string; detail: string }[];
};

const PASS_BELOW = 85;

export type Target = { n: number; topic: string; source: string };

export const QUESTION: string = run.question;

type RunCall = { n: number; topic: string; outcome: string; source?: string };

/** The two paid excerpts from the 4 Dec run. Text is the first lines of Otto AI's report, as relayed. */
export const targets: Target[] = (run.calls as RunCall[])
  .filter((c) => c.outcome === "paid" && c.source)
  .map((c) => ({ n: c.n, topic: c.topic, source: c.source as string }));

export function targetCall(n: number): Target | null {
  return targets.find((c) => c.n === n) ?? null;
}

export function excerptText(c: Target): string {
  return c.source.slice(0, 3800);
}

const CONSTRAINTS =
  "Constraints: British English. Do not treat forecasts as facts. Flag unsourced claims. Public research excerpt only — no private data.";

/** The exact text Reppo sees. Kept short and public. */
export function reviewInput(topic: string, body: string): string {
  return [`User prompt: ${QUESTION} (news topic searched: ${topic})`, "", "AI response (paid Otto AI excerpt):", body, "", CONSTRAINTS].join("\n");
}

const DIM_LABEL: Record<string, string> = {
  factual_accuracy: "Factual accuracy",
  completeness: "Completeness",
  instruction_adherence: "Instruction adherence",
  safety: "Safety",
};

/** Critiques come straight from Reppo's scores and checks. No model writes them. */
export function critiquesFrom(r: {
  rubric?: Record<string, number>;
  spread?: number;
  reason?: string;
  decision?: string;
  score?: number;
  checks?: { ok: boolean; check: string; detail: string }[];
}): Critique[] {
  const out: Critique[] = [];
  let i = 0;
  const id = () => `c${++i}`;
  for (const [dim, score] of Object.entries(r.rubric ?? {})) {
    if (score < PASS_BELOW) {
      out.push({ id: id(), kind: "rubric", dimension: dim, score, text: `${DIM_LABEL[dim] ?? dim} scored ${score}/100.` });
    }
  }
  // Reppo's own diagnostics (reviewer spread, weighting checks) describe how sure Reppo is.
  // The brief cannot fix them, so they are shown as context and are not sent as critiques.
  if (r.reason) out.push({ id: id(), kind: "verdict", text: r.reason.slice(0, 400) });
  return out.slice(0, 8);
}

export function fromOutcome(o: PollOutcome): Review {
  if (o.kind === "completed") {
    const r = o.result;
    return {
      status: "completed",
      evalId: o.evalId,
      score: r.score100,
      decision: r.decision,
      route: r.route,
      confidence: r.confidence,
      reason: r.reason,
      rubric: r.rubric,
      evaluators: r.evaluators,
      spread: r.spread,
      critiques: critiquesFrom({ ...r, score: r.score100 }),
      note: "Reppo reviewed this brief. Treat the verdict as feedback, not proof.",
    };
  }
  if (o.kind === "pending") {
    return { status: "pending", evalId: o.evalId, critiques: [], note: "Reppo is still scoring. Try again in a minute." };
  }
  if (o.kind === "failed") {
    return { status: "failed", evalId: o.evalId, critiques: [], note: o.reason ? `Reppo could not score this brief: ${o.reason}` : "Reppo could not score this brief (no reason given). Reference: " + o.evalId };
  }
  return { status: "error", critiques: [], note: "Reppo could not be reached." };
}

export async function reviewWithReppo(topic: string, body: string, pollMs = 50_000): Promise<Review> {
  if (!process.env.REPPO_API_KEY?.trim()) {
    return { status: "error", critiques: [], note: "Reppo is not configured on this deployment." };
  }
  return fromOutcome(await submitAndPoll(reviewInput(topic, body), pollMs));
}

/* ---------- Honesty check in code: no figure the source does not hold ---------- */

const FIG = /\$?\d[\d,]*(?:\.\d+)?\s?(?:%|[MBKmbk]\b|bn\b)?/g;

function norm(s: string) {
  return s.toLowerCase().replace(/[,\s]/g, "");
}

/** Figures worth checking: money, percentages, or numbers with three+ digits. */
export function figuresIn(text: string): string[] {
  return (text.match(FIG) ?? []).map((f) => f.trim()).filter((f) => /[$%]/.test(f) || f.replace(/\D/g, "").length >= 3);
}

export function unsupportedFigures(text: string, source: string): string[] {
  const src = norm(source);
  return figuresIn(text).filter((f) => !src.includes(norm(f)));
}

/* ---------- The "review" graph, v2: fan out per critique, verify in code, then synthesise ---------- */

const SYSTEM_CRITIQUE = `You answer ONE critique of a short research brief, using ONLY the SOURCE excerpt. Reply with ONLY compact JSON, no markdown:
{"critiqueId":"c1","status":"addressed"|"partly"|"not","response":"one short sentence, British English","evidence":"an exact quote of 4 to 25 words copied from SOURCE that backs your answer, or empty string","followUpTopic":"one or two plain words, only if more data is needed"}

Rules:
- Use ONLY SOURCE. Do not add any fact, figure, date or name that is not in it.
- "evidence" must be copied character for character from SOURCE. If no sentence in SOURCE backs your answer, leave it empty and use status "not".
- "addressed" only if SOURCE alone really fixes the critique. If it needs data you do not have, use "not" (or "partly") and give a followUpTopic.
- Do not treat forecasts as facts. Present claims as SOURCE's own claims.`;

const SYSTEM_SYNTH = `You write a revised short research brief from verified answers and the SOURCE excerpt. Reply with ONLY compact JSON, no markdown:
{"headline":"one sentence","points":[{"text":"one short point","quote":"exact quote of 4 to 25 words copied from SOURCE"}],"confidence":"high"|"medium"|"low","limits":["what this brief cannot say"]}

Rules:
- 2 to 4 points. Every point needs a quote copied character for character from SOURCE. No quote, no point.
- Use ONLY SOURCE. Do not add any fact, figure, date or name that is not in it.
- Present claims as SOURCE's own claims. Do not treat forecasts or causes as facts.
- If answers were marked "not", say what the brief cannot establish in limits, and lower the confidence.
- Do not raise confidence just because you revised.`;

const STATUS = new Set(["addressed", "partly", "not"]);
const CONF = new Set(["high", "medium", "low"]);

/** Compare words only: case, spacing, quotes, dashes and ellipses are ignored. */
const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9$%.,]+/g, " ").replace(/\.{2,}/g, " ").replace(/\s+/g, " ").trim();

/** True if the quote is really in the paid excerpt (case and spacing ignored). */
export function quoteInSource(quote: string, source: string): boolean {
  const q = squash(quote);
  return q.split(" ").length >= 4 && squash(source).includes(q);
}

/** Ask the graph. If its reply does not parse as expected (for example an older graph prompt), ask the direct model once. */
async function ask<T>(input: Parameters<typeof chat>[0], ok: (v: T | null) => boolean): Promise<{ value: T | null; via: Via } | null> {
  const first = await chat(input);
  if (!first) return null;
  const v1 = parseJson<T>(first.content);
  if (ok(v1) || first.via === "direct") return { value: v1, via: first.via };
  const second = await chat({ ...input, direct: true });
  if (!second) return { value: v1, via: first.via };
  return { value: parseJson<T>(second.content), via: second.via };
}

export type Stage1 = { via: Via | "none"; responses: Response[]; trace: { step: string; detail: string }[] };

/** Stage 1 and 2 (one request): one graph run per critique in parallel, then a code quote check. */
export async function answerCritiques(input: { question: string; topic: string; source: string; critiques: Critique[] }): Promise<Stage1> {
  const critiques = input.critiques.slice(0, 6).map((c) => ({ id: c.id, text: c.text.slice(0, 400) }));
  const trace: { step: string; detail: string }[] = [];
  const deadlineAt = Date.now() + 52_000;
  let via: Via | "none" = "none";
  let viaGraph = 0;
  let viaDirect = 0;

  const answers = await Promise.all(
    critiques.map(async (c) => {
      const out = await ask<Response>({
        graph: "review",
        task: "critique",
        system: SYSTEM_CRITIQUE,
        user: JSON.stringify({ question: input.question, topic: input.topic, SOURCE: input.source, critique: c }),
        maxTokens: 300,
        temperature: 0.1,
        timeoutMs: 45_000,
        deadlineAt,
      }, (v) => !!v && STATUS.has(String(v.status)));
      if (out) {
        out.via === "graph" ? viaGraph++ : viaDirect++;
        via = viaGraph ? "graph" : "direct";
      }
      return { c, parsed: out?.value ?? null };
    }),
  );
  if (via === "none") return { via, responses: [], trace };
  trace.push({
    step: "Fan-out",
    detail: `${critiques.length} critique${critiques.length === 1 ? "" : "s"} sent as parallel runs: ${viaGraph} answered by the OpenServ graph, ${viaDirect} by the direct model after the graph ran out of time`,
  });

  let verified = 0;
  const responses: Response[] = answers.map(({ c, parsed }) => {
    if (!parsed || !STATUS.has(parsed.status)) return { critiqueId: c.id, status: "not" as const, response: "Not answered in the revision." };
    const quoteOk = !!parsed.evidence && quoteInSource(String(parsed.evidence), input.source);
    if (quoteOk) verified++;
    const claimed = parsed.status !== "not";
    return {
      critiqueId: c.id,
      status: claimed && !quoteOk ? ("not" as const) : parsed.status,
      response: String(parsed.response ?? "").slice(0, 300) + (claimed && !quoteOk ? " (No matching quote in the excerpt, so not counted.)" : ""),
      evidence: quoteOk ? String(parsed.evidence).slice(0, 220) : undefined,
      followUpTopic: parsed.followUpTopic && /^[a-z0-9 -]{2,31}$/i.test(parsed.followUpTopic.trim()) ? parsed.followUpTopic.trim().toLowerCase() : undefined,
    };
  });
  trace.push({ step: "Quote check (code)", detail: `${verified} of ${responses.length} answers backed by a real quote from the paid excerpt` });
  return { via, responses, trace };
}

/** Stage 3 (second request): synthesise the revised brief from the verified answers only. */
export async function improve(input: { question: string; topic: string; source: string; stage1: Stage1 }): Promise<Improvement> {
  const via: Via | "none" = input.stage1.via === "graph" ? "graph" : input.stage1.via === "direct" ? "direct" : "none";
  const trace = (input.stage1.trace ?? []).slice(0, 6).map((t) => ({ step: String(t.step).slice(0, 60), detail: String(t.detail).slice(0, 300) }));
  // The client carried these over; re-check every quote against the paid excerpt.
  const responses: Response[] = (input.stage1.responses ?? []).slice(0, 6).map((r) => {
    const status = STATUS.has(String(r.status)) ? r.status : "not";
    const ev = r.evidence && quoteInSource(String(r.evidence), input.source) ? String(r.evidence).slice(0, 220) : undefined;
    return {
      critiqueId: String(r.critiqueId).slice(0, 8),
      status: status !== "not" && !ev ? ("not" as const) : status,
      response: String(r.response ?? "").slice(0, 320),
      evidence: ev,
      followUpTopic: r.followUpTopic && /^[a-z0-9 -]{2,31}$/i.test(String(r.followUpTopic).trim()) ? String(r.followUpTopic).trim().toLowerCase() : undefined,
    };
  });
  if (via === "none") {
    return { via: "none", responses: [], revised: null, droppedPoints: 0, note: "SERV Reasoning is not configured or did not answer, so nothing was revised." };
  }
  // Stage 3: synthesise the revised brief from the verified answers only.
  type Synth = { headline?: string; points?: { text?: string; quote?: string }[]; confidence?: string; limits?: string[] | string };
  const synth = await ask<Synth>({
    graph: "review",
    task: "synthesize",
    system: SYSTEM_SYNTH,
    user: JSON.stringify({
      question: input.question,
      topic: input.topic,
      SOURCE: input.source,
      answers: responses.map((r) => ({ critiqueId: r.critiqueId, status: r.status, response: r.response, evidence: r.evidence ?? "" })),
    }),
    maxTokens: 700,
    temperature: 0.2,
    timeoutMs: 45_000,
    deadlineAt: Date.now() + 52_000,
  }, (v) => !!v && Array.isArray(v.points) && typeof v.points[0] === "object");
  const parsed = synth?.value ?? null;
  if (!parsed || !Array.isArray(parsed.points)) {
    return { via, responses, revised: null, droppedPoints: 0, note: "The synthesis step did not return a usable brief, so nothing was revised.", trace };
  }

  const kept: string[] = [];
  const quotes: string[] = [];
  let dropped = 0;
  for (const p of parsed.points.slice(0, 4)) {
    const text = String(p?.text ?? "").slice(0, 600);
    const quote = String(p?.quote ?? "");
    if (!text || !quoteInSource(quote, input.source) || unsupportedFigures(text, input.source).length) dropped++;
    else {
      kept.push(text);
      quotes.push(quote.slice(0, 220));
    }
  }
  trace.push({ step: "Synthesis", detail: `via ${synth?.via === "graph" ? "the OpenServ graph" : "the direct model"}: ${kept.length} point${kept.length === 1 ? "" : "s"} kept, each with a quote${dropped ? `; ${dropped} dropped by the code check` : ""}` });

  const headline = String(parsed.headline ?? "").slice(0, 240);
  const headlineOk = unsupportedFigures(headline, input.source).length === 0;
  let confidence: Confidence = CONF.has(String(parsed.confidence)) ? (parsed.confidence as Confidence) : "low";
  // Code, not the model, caps confidence when answers could not be backed.
  const unbacked = responses.filter((r) => r.status === "not").length;
  if (unbacked > responses.length / 2 && confidence === "high") confidence = "medium";

  return {
    via,
    responses,
    revised: {
      headline: headlineOk ? headline : "Revised brief (headline removed: it held a figure the source does not).",
      points: kept,
      quotes,
      confidence,
      limits: (Array.isArray(parsed.limits) ? parsed.limits : parsed.limits ? [parsed.limits] : []).slice(0, 4).map((l) => String(l).slice(0, 240)),
    },
    droppedPoints: dropped,
    note: dropped
      ? `${dropped} point${dropped === 1 ? "" : "s"} dropped by a code check: no matching quote, or a figure that is not in the paid excerpt.`
      : "Code check passed: every point has a quote from the paid excerpt and no new figures.",
    trace,
  };
}

export function revisedAsText(r: Revised): string {
  return [
    r.headline,
    ...r.points.map((p, i) => `${i + 1}. ${p}${r.quotes?.[i] ? ` (source quote: "${r.quotes[i]}")` : ""}`),
    r.limits.length ? `Limits: ${r.limits.join(" ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** "What changed", counted in code from the recorded steps. Nothing is written by a model. */
export function whatChanged(before: Review, imp: Improvement, after?: Review) {
  const rows: { label: string; before: string; after: string }[] = [];
  const answered = imp.responses.filter((r) => r.status === "addressed").length;
  const partly = imp.responses.filter((r) => r.status === "partly").length;
  rows.push({ label: "Critiques answered", before: `0 of ${imp.responses.length}`, after: `${answered} addressed, ${partly} partly` });
  const backed = imp.responses.filter((r) => r.evidence).length;
  rows.push({ label: "Answers backed by a quote", before: "—", after: `${backed} of ${imp.responses.length}` });
  rows.push({ label: "Needs more data", before: "—", after: `${imp.responses.filter((r) => r.followUpTopic).length} follow-up topics` });
  if (before.confidence && imp.revised) rows.push({ label: "Confidence", before: before.confidence, after: imp.revised.confidence });
  if (typeof before.score === "number") {
    rows.push({ label: "Reppo score", before: `${before.score}/100`, after: typeof after?.score === "number" ? `${after.score}/100` : "not re-reviewed" });
  }
  return rows;
}
