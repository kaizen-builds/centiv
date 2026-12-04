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
};

export type Revised = {
  headline: string;
  points: string[];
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
  if (typeof r.spread === "number" && r.spread >= 15) {
    out.push({ id: id(), kind: "consensus", text: `Reviewers disagreed by ${r.spread} points, so the score is uncertain.` });
  }
  for (const c of r.checks ?? []) {
    if (!c.ok && c.check && c.check !== "not near a threshold") {
      out.push({ id: id(), kind: "check", text: `${c.check}: ${c.detail}` });
    }
  }
  if (r.reason) out.push({ id: id(), kind: "verdict", text: r.reason.slice(0, 400) });
  return out.slice(0, 8);
}

function fromOutcome(o: PollOutcome): Review {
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

/* ---------- The "review" graph: answer each critique from held data only ---------- */

const SYSTEM = `You revise a short research brief after an independent review. Reply with ONLY compact JSON, no markdown:
{"responses":[{"critiqueId":"c1","status":"addressed"|"partly"|"not","response":"one short sentence, British English","followUpTopic":"one or two plain words, only if more data is needed"}],
 "revised":{"headline":"one sentence","points":["2 to 4 short points"],"confidence":"high"|"medium"|"low","limits":["what this brief cannot say"]}}

Rules:
- Use ONLY the SOURCE excerpt. Do not add any fact, figure, date or name that is not in it.
- Answer every critique by id. "addressed" only if the revised brief really fixes it from the source. If it needs data you do not have, say "not" and give a followUpTopic.
- If the excerpt is mostly old, promotional or off-topic, say so in limits and lower the confidence.
- Do not raise confidence just because you revised. The reviewers' confidence is context, not a target.
- Do not treat forecasts as facts. Mark claims as the source's own claims.`;

const STATUS = new Set(["addressed", "partly", "not"]);
const CONF = new Set(["high", "medium", "low"]);

export async function improve(input: { question: string; topic: string; source: string; critiques: Critique[] }): Promise<Improvement> {
  const critiques = input.critiques.slice(0, 8).map((c) => ({ id: c.id, text: c.text.slice(0, 400) }));
  const out = await chat({
    graph: "review",
    task: "review",
    system: SYSTEM,
    user: JSON.stringify({ question: input.question, topic: input.topic, SOURCE: input.source, critiques }),
    maxTokens: 900,
    temperature: 0.2,
    timeoutMs: 40_000,
  });
  if (!out) {
    return { via: "none", responses: [], revised: null, droppedPoints: 0, note: "SERV Reasoning is not configured or did not answer, so nothing was revised." };
  }
  const parsed = parseJson<{ responses?: Response[]; revised?: Partial<Revised> }>(out.content);
  if (!parsed?.revised || !Array.isArray(parsed.revised.points)) {
    return { via: out.via, responses: [], revised: null, droppedPoints: 0, note: "The reply was not usable, so nothing was revised." };
  }

  const ids = new Set(critiques.map((c) => c.id));
  const responses: Response[] = (parsed.responses ?? [])
    .filter((r) => r && ids.has(r.critiqueId) && STATUS.has(r.status))
    .map((r) => ({
      critiqueId: r.critiqueId,
      status: r.status,
      response: String(r.response ?? "").slice(0, 300),
      followUpTopic: r.followUpTopic && /^[a-z0-9 -]{2,31}$/i.test(r.followUpTopic.trim()) ? r.followUpTopic.trim().toLowerCase() : undefined,
    }));
  // Any critique the model skipped counts as not addressed.
  for (const c of critiques) {
    if (!responses.some((r) => r.critiqueId === c.id)) {
      responses.push({ critiqueId: c.id, status: "not", response: "Not answered in the revision." });
    }
  }

  const kept: string[] = [];
  let dropped = 0;
  for (const p of parsed.revised.points.slice(0, 4).map(String)) {
    if (unsupportedFigures(p, input.source).length) dropped++;
    else kept.push(p.slice(0, 600));
  }
  const headline = String(parsed.revised.headline ?? "").slice(0, 240);
  const headlineOk = unsupportedFigures(headline, input.source).length === 0;
  const confidence: Confidence = CONF.has(String(parsed.revised.confidence)) ? (parsed.revised.confidence as Confidence) : "low";

  return {
    via: out.via,
    responses,
    revised: {
      headline: headlineOk ? headline : "Revised brief (headline removed: it held a figure the source does not).",
      points: kept,
      confidence,
      limits: (parsed.revised.limits ?? []).slice(0, 4).map((l) => String(l).slice(0, 240)),
    },
    droppedPoints: dropped,
    note: dropped
      ? `${dropped} point${dropped === 1 ? "" : "s"} dropped by a code check: they held a figure that is not in the paid excerpt.`
      : "Code check passed: every figure in the revision appears in the paid excerpt.",
  };
}

export function revisedAsText(r: Revised): string {
  return [r.headline, ...r.points.map((p, i) => `${i + 1}. ${p}`), r.limits.length ? `Limits: ${r.limits.join(" ")}` : ""].filter(Boolean).join("\n");
}

/** "What changed", counted in code from the recorded steps. Nothing is written by a model. */
export function whatChanged(before: Review, imp: Improvement, after?: Review) {
  const rows: { label: string; before: string; after: string }[] = [];
  const answered = imp.responses.filter((r) => r.status === "addressed").length;
  const partly = imp.responses.filter((r) => r.status === "partly").length;
  rows.push({ label: "Critiques answered", before: `0 of ${imp.responses.length}`, after: `${answered} addressed, ${partly} partly` });
  rows.push({ label: "Needs more data", before: "—", after: `${imp.responses.filter((r) => r.followUpTopic).length} follow-up topics` });
  if (before.confidence && imp.revised) rows.push({ label: "Confidence", before: before.confidence, after: imp.revised.confidence });
  if (typeof before.score === "number") {
    rows.push({ label: "Reppo score", before: `${before.score}/100`, after: typeof after?.score === "number" ? `${after.score}/100` : "not re-reviewed" });
  }
  return rows;
}
