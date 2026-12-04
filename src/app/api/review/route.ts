import { NextResponse } from "next/server";
import { graphStatus } from "@/lib/server/graphs";
import {
  excerptText,
  improve,
  revisedAsText,
  reviewWithReppo,
  targetCall,
  unsupportedFigures,
  whatChanged,
  type Critique,
  type Improvement,
  type Review,
} from "@/lib/server/review";
import { reppoConfigured } from "@/lib/server/reppo";
import { paidCalls } from "@/lib/verified-run";

export const maxDuration = 60;

/**
 * Independent review of a paid excerpt, then an improvement that uses only data
 * Centiv already paid for. No payment happens on this route.
 *
 * Limits (in memory, per server instance — a guard, not a guarantee):
 *   - consent is required, because Reppo evaluations are public / panel-scored
 *   - CENTIV_REVIEW_DAILY_MAX Reppo submissions a day (default 20)
 *   - 6 requests an hour per IP
 */

const hits = new Map<string, number[]>();
let day = "";
let used = 0;

function today() {
  return new Date().toISOString().slice(0, 10);
}
function dailyMax() {
  const n = Number(process.env.CENTIV_REVIEW_DAILY_MAX);
  return Number.isFinite(n) && n > 0 ? n : 20;
}
function rollDay() {
  if (day !== today()) {
    day = today();
    used = 0;
  }
}
function ipOk(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= 6) return false;
  recent.push(now);
  hits.set(ip, recent);
  return true;
}

/** What Reppo already said about the two paid excerpts in the recorded run. Real, replayed. */
function recorded() {
  return paidCalls.map((c) => ({
    call: c.n,
    topic: c.topic,
    score: c.reppo?.score100 ?? null,
    decision: c.reppo?.decision ?? null,
    route: c.reppo?.route ?? null,
    confidence: c.reppo?.confidence ?? null,
    evalId: c.reppo?.evalId ?? null,
    note: c.reppo?.note ?? null,
  }));
}

export function GET() {
  rollDay();
  return NextResponse.json(
    {
      live: { reppo: reppoConfigured(), serv: Boolean(process.env.SERV_API_KEY?.trim()), graphs: graphStatus() },
      allowance: { left: Math.max(0, dailyMax() - used), perDay: dailyMax() },
      recorded: recorded(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

type Body = {
  phase?: "review" | "improve" | "rereview";
  call?: number;
  consent?: boolean;
  review?: Review;
  improvement?: Improvement;
};

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 30_000) return NextResponse.json({ error: "Request too large." }, { status: 413 });
  let body: Body;
  try {
    body = JSON.parse(raw) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const call = targetCall(Number(body.call));
  if (!call) return NextResponse.json({ error: "Unknown call. Use 1 or 2." }, { status: 400 });
  if (body.phase !== "review" && body.phase !== "improve" && body.phase !== "rereview") {
    return NextResponse.json({ error: "Unknown phase." }, { status: 400 });
  }
  if (body.phase !== "improve" && body.consent !== true) {
    return NextResponse.json(
      { error: "Consent needed: Reppo evaluations are public and panel-scored. Do not send private data." },
      { status: 400 },
    );
  }

  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (!ipOk(ip)) return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });

  rollDay();
  const source = excerptText(call);
  const question = "What's moving in the crypto and ETH ETF market this week?";

  if (body.phase === "review") {
    if (used >= dailyMax()) return NextResponse.json({ error: "Today's review allowance is used up." }, { status: 429 });
    used++;
    const review = await reviewWithReppo(call.topic, source);
    return NextResponse.json({ review });
  }

  if (body.phase === "improve") {
    const before = body.review;
    if (!before || !Array.isArray(before.critiques)) return NextResponse.json({ error: "Send the review first." }, { status: 400 });
    const critiques: Critique[] = before.critiques.slice(0, 8).map((c, i) => ({
      id: String(c.id || `c${i + 1}`).slice(0, 8),
      kind: c.kind,
      dimension: c.dimension,
      score: c.score,
      text: String(c.text || "").slice(0, 400),
    }));
    const improvement = await improve({ question, topic: call.topic, source, critiques });
    return NextResponse.json({ improvement, changed: whatChanged(before, improvement) });
  }

  // rereview
  const before = body.review;
  const imp = body.improvement;
  if (!before || !imp?.revised) return NextResponse.json({ error: "Nothing to re-review." }, { status: 400 });
  if (used >= dailyMax()) return NextResponse.json({ error: "Today's review allowance is used up." }, { status: 429 });
  used++;
  // Re-score the code-checked revision, not whatever the client sent.
  const revised = { ...imp.revised, points: imp.revised.points.slice(0, 4).map(String) };
  const text = revisedAsText(revised).slice(0, 2500);
  if (unsupportedFigures(text, source).length) {
    return NextResponse.json({ error: "The revision holds a figure that is not in the paid excerpt." }, { status: 400 });
  }
  const after = await reviewWithReppo(call.topic, text);
  return NextResponse.json({ after, changed: whatChanged(before, imp, after) });
}
