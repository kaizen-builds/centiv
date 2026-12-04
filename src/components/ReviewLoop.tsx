"use client";

import { useEffect, useState } from "react";
import type { Critique, Improvement, Review } from "@/lib/server/review";
import { ProvenanceBadge } from "./ui";

type Source = { call: number; topic: string; source: string };

type Info = {
  live: { reppo: boolean; serv: boolean; graphs: { plan: boolean; review: boolean } };
  allowance: { left: number; perDay: number };
  sources: Source[];
};

type Changed = { label: string; before: string; after: string }[];

const DIM: Record<string, string> = {
  factual_accuracy: "Factual accuracy",
  completeness: "Completeness",
  instruction_adherence: "Instruction adherence",
  safety: "Safety",
};

const statusStyle = {
  addressed: "border-pass/40 bg-pass/10 text-pass",
  partly: "border-hold/45 bg-hold/10 text-hold",
  not: "border-stop/45 bg-stop/10 text-stop",
} as const;
const statusLabel = { addressed: "Addressed", partly: "Partly", not: "Not addressed" } as const;

function Chip({ children, tone = "plain" }: { children: React.ReactNode; tone?: "plain" | "warn" | "ok" }) {
  const cls =
    tone === "warn" ? "border-hold/45 bg-hold/10 text-hold" : tone === "ok" ? "border-pass/40 bg-pass/10 text-pass" : "border-[var(--line-strong)] bg-white text-mute";
  return <span className={`num inline-flex items-center rounded-full border px-2.5 py-[3px] text-[11px] ${cls}`}>{children}</span>;
}

function Rubric({ rubric }: { rubric: Record<string, number> }) {
  return (
    <ul className="mt-5 space-y-2.5" aria-label="Reppo rubric scores">
      {Object.entries(rubric).map(([k, v]) => (
        <li key={k} className="grid grid-cols-[150px_1fr_36px] items-center gap-3 text-[13px] text-mute">
          <span>{DIM[k] ?? k}</span>
          <span className="h-2 overflow-hidden rounded-full bg-sage" aria-hidden="true">
            <span className={`block h-full rounded-full ${v >= 85 ? "bg-pass" : "bg-cent-fill"}`} style={{ width: `${Math.min(100, Math.max(0, v))}%` }} />
          </span>
          <span className="num text-right text-bone">{v}</span>
        </li>
      ))}
    </ul>
  );
}

type Step = "idle" | "review" | "improve" | "rereview" | "done";

const STEPS: { id: Exclude<Step, "idle" | "done">; label: string }[] = [
  { id: "review", label: "Reppo reviews the excerpt" },
  { id: "improve", label: "An OpenServ graph answers each critique" },
  { id: "rereview", label: "Reppo scores the revision" },
];

export default function ReviewLoop() {
  const [info, setInfo] = useState<Info | null>(null);
  const [call, setCall] = useState<1 | 2>(1);
  const [consent, setConsent] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [imp, setImp] = useState<Improvement | null>(null);
  const [after, setAfter] = useState<Review | null>(null);
  const [changed, setChanged] = useState<Changed | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/review", { cache: "no-store" })
      .then((r) => r.json() as Promise<Info>)
      .then(setInfo)
      .catch(() => setErr("Could not load the excerpts."));
  }, []);

  const src = info?.sources.find((x) => x.call === call);
  const busy = step === "review" || step === "improve" || step === "rereview";

  function reset() {
    setReview(null);
    setImp(null);
    setAfter(null);
    setChanged(null);
    setErr(null);
    setStep("idle");
  }

  function pick(n: 1 | 2) {
    if (busy) return;
    setCall(n);
    reset();
  }

  async function post(phase: "review" | "answer" | "improve" | "rereview" | "poll", extra: object) {
    const res = await fetch("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phase, call, consent, ...extra }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `The server stopped with status ${res.status} during "${phase}". Run the loop again.`);
    return data;
  }

  /** Reppo can take a few minutes. Keep reading the same evaluation (no new charge) until it finishes. */
  async function settle(first: Review, extra: object): Promise<{ review: Review; changed?: Changed }> {
    let cur = first;
    let changed: Changed | undefined;
    const start = Date.now();
    while (cur.status === "pending" && cur.evalId && Date.now() - start < 300_000) {
      const d = await post("poll", { evalId: cur.evalId, ...extra });
      cur = d.review as Review;
      changed = (d.changed as Changed | undefined) ?? changed;
    }
    return { review: cur, changed };
  }

  async function run() {
    reset();
    let used = 0;
    try {
      setStep("review");
      let r: Review = { status: "error", critiques: [], note: "" };
      // Reppo sometimes fails a score with no reason. Try once more before giving up.
      for (let attempt = 0; attempt < 2; attempt++) {
        const first = (await post("review", {})).review as Review;
        used++;
        r = (await settle(first, {})).review;
        if (r.status === "completed" || r.status === "pending") break;
      }
      if (r.status !== "completed") throw new Error(r.note || "Reppo could not score this brief.");
      setReview(r);

      setStep("improve");
      const s1 = await post("answer", { review: r });
      const i = await post("improve", { review: r, stage1: s1.stage1 });
      setImp(i.improvement as Improvement);
      setChanged(i.changed as Changed);
      const improvement = i.improvement as Improvement;
      if (!improvement.revised) throw new Error(improvement.note || "The graph returned no revision.");

      setStep("rereview");
      let a = await post("rereview", { review: r, improvement });
      used++;
      let settled = await settle(a.after as Review, { review: r, improvement });
      if (settled.review.status === "failed") {
        a = await post("rereview", { review: r, improvement });
        used++;
        settled = await settle(a.after as Review, { review: r, improvement });
      }
      const afterReview = settled.review;
      if (afterReview.status !== "completed") throw new Error(afterReview.note);
      setAfter(afterReview);
      setChanged((settled.changed ?? a.changed) as Changed);
      setStep("done");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
      setStep("idle");
    } finally {
      if (used) setInfo((cur) => (cur ? { ...cur, allowance: { ...cur.allowance, left: Math.max(0, cur.allowance.left - used) } } : cur));
    }
  }

  const reppoOn = info?.live.reppo ?? false;
  const servOn = info?.live.serv ?? false;
  const left = info?.allowance.left ?? 0;
  const canRun = reppoOn && servOn && consent && left >= 2 && !busy;
  const byId = (id: string) => review?.critiques.find((c: Critique) => c.id === id);
  const scoreTone = (n?: number) => (typeof n === "number" && n >= 85 ? "text-pass" : typeof n === "number" && n >= 70 ? "text-hold" : "text-stop");

  return (
    <div className="card-gold p-5 sm:p-7 md:p-9">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Paid call to review" className="inline-flex rounded-full border border-[var(--line-strong)] bg-white p-1">
          {([1, 2] as const).map((n) => {
            const x = info?.sources.find((r) => r.call === n);
            return (
              <button
                key={n}
                role="tab"
                aria-selected={call === n}
                onClick={() => pick(n)}
                className={`rounded-full px-4 py-2 text-[13.5px] font-medium transition ${call === n ? "bg-cent-fill text-white" : "text-mute hover:bg-sage"}`}
              >
                Call {n}{x ? ` · ${x.topic}` : ""}
              </button>
            );
          })}
        </div>
        <ProvenanceBadge p={review ? "live" : "replay"} short />
      </div>

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-14">
        {/* Left: what was paid for, and the run button */}
        <div>
          <p className="eyebrow">What Centiv paid for</p>
          <blockquote className="mt-3 rounded-[14px] border border-[var(--line-strong)] bg-white px-4 py-3 text-[14px] leading-[1.6] text-mute">
            {src ? src.source : "Loading the excerpt…"}
          </blockquote>
          <p className="mt-2 text-[12.5px] leading-[1.55] text-dim">First lines of Otto AI’s report, as relayed to us. These are Otto’s claims, not verified facts.</p>

          <div className="mt-6 rounded-[14px] border border-dashed border-[var(--line-strong)] p-4">
            <label className="flex cursor-pointer items-start gap-3 text-[13.5px] leading-[1.5] text-mute">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4 accent-[#D9622B]" />
              <span>Send this public excerpt to Reppo. Reviews are public and panel-scored; no private data is sent.</span>
            </label>
            <button
              onClick={run}
              disabled={!canRun}
              className="pill pill-cent mt-4 h-12 px-7 text-[15px] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy ? "Running…" : step === "done" ? "Run it again" : "Run the loop"}
            </button>
            <p className="mt-2 text-[12px] text-dim">
              {!info
                ? ""
                : !reppoOn || !servOn
                  ? "Live review is off on this deployment."
                  : !consent
                    ? "Tick the box to run. Takes about two minutes and uses two reviews."
                    : `${left} of ${info.allowance.perDay} reviews left today. A run uses two.`}
            </p>
          </div>

          {(busy || step === "done" || err) && (
            <ol className="mt-6 space-y-2" aria-label="Progress">
              {STEPS.map((s) => {
                const order = ["review", "improve", "rereview"];
                const idx = order.indexOf(s.id);
                const cur = order.indexOf(step);
                const done = step === "done" || (cur > idx) || (s.id === "review" && !!review) || (s.id === "improve" && !!imp) || (s.id === "rereview" && !!after);
                const active = step === s.id;
                return (
                  <li key={s.id} className={`flex items-center gap-3 text-[14px] ${done ? "text-bone" : active ? "text-cent" : "text-dim"}`}>
                    <span
                      className={`num inline-flex h-5 w-5 items-center justify-center rounded-full border text-[11px] ${done ? "border-pass bg-pass text-white" : active ? "border-cent" : "border-[var(--line-strong)]"}`}
                      aria-hidden="true"
                    >
                      {done ? "✓" : ""}
                    </span>
                    {s.label}
                    {active && <span className="text-[12px] text-dim">…</span>}
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Right: results, filling in as each step finishes */}
        <div aria-live="polite">
          {!review && !busy && !err && (
            <div className="rounded-[16px] border border-dashed border-[var(--line-strong)] p-6">
              <p className="text-[16px] font-medium text-bone">What happens when you run it</p>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14px] leading-[1.6] text-mute">
                <li>Reppo scores this excerpt and says what is weak.</li>
                <li>An OpenServ graph answers each critique using only the excerpt. Anything it can’t fix becomes a follow-up topic.</li>
                <li>Reppo scores the revision, so the change is measured, not claimed.</li>
              </ol>
            </div>
          )}

          {review && (
            <div>
              <div className="flex items-end gap-4">
                <div>
                  <p className="eyebrow">Reppo, before</p>
                  <p className={`fig mt-1 text-[56px] leading-none tracking-[-0.05em] ${scoreTone(review.score)}`}>
                    {typeof review.score === "number" ? review.score : "—"}
                    <span className="num ml-1 text-[14px] tracking-normal text-dim">/100</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 pb-2">
                  {review.decision && <Chip tone={review.decision === "accept" ? "ok" : "warn"}>{review.decision}</Chip>}
                  {review.route && <Chip>{review.route}</Chip>}
                  {review.confidence && <Chip>{review.confidence} confidence</Chip>}
                </div>
              </div>
              {review.rubric && <Rubric rubric={review.rubric} />}
              <h3 className="mt-6 text-[16px] font-medium tracking-[-0.02em] text-bone">What the reviewers said</h3>
              <ul className="mt-3 space-y-2.5">
                {review.critiques.map((c) => (
                  <li key={c.id} className="rounded-[14px] border border-[var(--line-strong)] bg-white px-4 py-3 text-[14px] leading-[1.55] text-mute">
                    {c.text}
                  </li>
                ))}
                {review.critiques.length === 0 && <li className="text-[14px] text-dim">No critiques to answer.</li>}
              </ul>
            </div>
          )}

          {imp && (
            <div className="mt-8 space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <Chip>{imp.via === "graph" ? "Ran in the OpenServ graph" : imp.via === "direct" ? "Direct SERV call" : "Not run"}</Chip>
                <span className="text-[12.5px] text-dim">{imp.note}</span>
              </div>
              {imp.trace && imp.trace.length > 0 && (
                <ol className="space-y-1.5 rounded-[14px] border border-dashed border-[var(--line-strong)] px-4 py-3 text-[13px] text-mute" aria-label="What the graph did">
                  {imp.trace.map((t) => (
                    <li key={t.step}>
                      <span className="font-medium text-bone">{t.step}.</span> {t.detail}
                    </li>
                  ))}
                </ol>
              )}
              {imp.responses.length > 0 && (
                <ul className="space-y-2.5">
                  {imp.responses.map((r) => (
                    <li key={r.critiqueId} className="rounded-[14px] border border-[var(--line-strong)] bg-white px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`num rounded-full border px-2.5 py-[3px] text-[11px] ${statusStyle[r.status]}`}>{statusLabel[r.status]}</span>
                        {r.followUpTopic && <Chip>buy next: “{r.followUpTopic}”</Chip>}
                      </div>
                      <p className="mt-2 text-[13px] italic text-dim">{byId(r.critiqueId)?.text.slice(0, 120)}</p>
                      <p className="mt-1.5 text-[14px] leading-[1.55] text-mute">{r.response}</p>
                      {r.evidence && <p className="mt-1.5 border-l-2 border-[var(--line-strong)] pl-3 text-[12.5px] italic text-dim">From the excerpt: “{r.evidence}”</p>}
                    </li>
                  ))}
                </ul>
              )}
              {imp.revised && (
                <div className="rounded-[16px] border border-[rgba(196,148,100,0.45)] bg-white p-5">
                  <p className="eyebrow">Revised brief · confidence {imp.revised.confidence}</p>
                  <p className="mt-3 text-[16px] font-medium leading-[1.4] tracking-[-0.02em] text-bone">{imp.revised.headline}</p>
                  <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14px] leading-[1.6] text-mute">
                    {imp.revised.points.map((p, i) => (
                      <li key={i}>
                        {p}
                        {imp.revised?.quotes?.[i] && <span className="mt-1 block border-l-2 border-[var(--line-strong)] pl-3 text-[12.5px] italic text-dim">“{imp.revised.quotes[i]}”</span>}
                      </li>
                    ))}
                  </ol>
                  {imp.revised.limits.length > 0 && (
                    <p className="mt-4 border-t border-[var(--line)] pt-3 text-[13px] leading-[1.55] text-dim">Limits: {imp.revised.limits.join(" ")}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {after && (
            <div className="mt-8 flex items-end gap-4">
              <div>
                <p className="eyebrow">Reppo, after the revision</p>
                <p className={`fig mt-1 text-[56px] leading-none tracking-[-0.05em] ${scoreTone(after.score)}`}>
                  {typeof after.score === "number" ? after.score : "—"}
                  <span className="num ml-1 text-[14px] tracking-normal text-dim">/100</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 pb-2">
                {after.decision && <Chip tone={after.decision === "accept" ? "ok" : "warn"}>{after.decision}</Chip>}
                {after.confidence && <Chip>{after.confidence} confidence</Chip>}
              </div>
            </div>
          )}

          {changed && (
            <table className="mt-8 w-full border-collapse text-left text-[13.5px]">
              <caption className="eyebrow pb-2 text-left">What changed, counted in code</caption>
              <thead>
                <tr className="text-dim">
                  <th className="py-2 pr-3 font-medium">Measure</th>
                  <th className="py-2 pr-3 font-medium">Before</th>
                  <th className="py-2 font-medium">After</th>
                </tr>
              </thead>
              <tbody>
                {changed.map((c) => (
                  <tr key={c.label} className="border-t border-[var(--line)]">
                    <td className="py-2 pr-3 text-mute">{c.label}</td>
                    <td className="num py-2 pr-3 text-bone">{c.before}</td>
                    <td className="num py-2 text-bone">{c.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-6 text-[12.5px] leading-[1.55] text-dim">A Reppo verdict is feedback, not proof that a fact is right.</p>
        </div>
      </div>

      <div role="status" aria-live="polite" className="mt-6 min-h-5 text-[13.5px] text-stop">
        {err}
      </div>
    </div>
  );
}
