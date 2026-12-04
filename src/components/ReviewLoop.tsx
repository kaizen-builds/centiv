"use client";

import { useEffect, useState } from "react";
import type { Critique, Improvement, Review } from "@/lib/server/review";
import { ProvenanceBadge } from "./ui";

type Recorded = {
  call: number;
  topic: string;
  score: number | null;
  decision: string | null;
  route: string | null;
  confidence: string | null;
  evalId: string | null;
  note: string | null;
};

type Info = {
  live: { reppo: boolean; serv: boolean; graphs: { plan: boolean; spend: boolean; review: boolean } };
  allowance: { left: number; perDay: number };
  recorded: Recorded[];
};

type Changed = { label: string; before: string; after: string }[];

const DIM: Record<string, string> = {
  factual_accuracy: "Factual accuracy",
  completeness: "Completeness",
  instruction_adherence: "Instruction adherence",
  safety: "Safety",
};

function fromRecorded(r: Recorded): Review {
  return {
    status: "completed",
    evalId: r.evalId ?? undefined,
    score: r.score ?? undefined,
    decision: r.decision ?? undefined,
    route: r.route ?? undefined,
    confidence: r.confidence ?? undefined,
    reason: r.note ?? undefined,
    critiques: r.note ? [{ id: "c1", kind: "verdict", text: r.note }] : [],
    note: "Recorded: Reppo scored this excerpt after it was paid for, in the 12 Nov 2026 run.",
  };
}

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

function Score({ review, label }: { review: Review; label: string }) {
  const s = review.score;
  const tone = typeof s === "number" && s >= 85 ? "text-pass" : typeof s === "number" && s >= 70 ? "text-hold" : "text-stop";
  return (
    <div className="flex items-end gap-4">
      <div>
        <p className="eyebrow">{label}</p>
        <p className={`fig mt-1 text-[56px] leading-none tracking-[-0.05em] ${tone}`}>
          {typeof s === "number" ? s : "—"}
          <span className="num ml-1 text-[14px] tracking-normal text-dim">/100</span>
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5 pb-2">
        {review.decision && <Chip tone={review.decision === "accept" ? "ok" : "warn"}>{review.decision}</Chip>}
        {review.route && <Chip>{review.route}</Chip>}
        {review.confidence && <Chip>{review.confidence} confidence</Chip>}
      </div>
    </div>
  );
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

export default function ReviewLoop() {
  const [info, setInfo] = useState<Info | null>(null);
  const [call, setCall] = useState<1 | 2>(1);
  const [consent, setConsent] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [live, setLive] = useState(false);
  const [imp, setImp] = useState<Improvement | null>(null);
  const [after, setAfter] = useState<Review | null>(null);
  const [changed, setChanged] = useState<Changed | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/review", { cache: "no-store" })
      .then((r) => r.json() as Promise<Info>)
      .then(setInfo)
      .catch(() => setErr("Could not load the recorded reviews."));
  }, []);

  const rec = info?.recorded.find((r) => r.call === call);
  const current = review ?? (rec ? fromRecorded(rec) : null);

  function pick(n: 1 | 2) {
    setCall(n);
    setReview(null);
    setLive(false);
    setImp(null);
    setAfter(null);
    setChanged(null);
    setErr(null);
  }

  async function post(phase: "review" | "improve" | "rereview", extra: object) {
    setBusy(phase);
    setErr(null);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phase, call, consent, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error ?? "Something went wrong.");
        return null;
      }
      return data;
    } catch {
      setErr("Network error. Try again.");
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function runReview() {
    const data = await post("review", {});
    if (!data) return;
    const r = data.review as Review;
    if (r.status === "completed") {
      setReview(r);
      setLive(true);
      setImp(null);
      setAfter(null);
      setChanged(null);
      if (info) setInfo({ ...info, allowance: { ...info.allowance, left: Math.max(0, info.allowance.left - 1) } });
    } else setErr(r.note);
  }

  async function runImprove() {
    if (!current) return;
    const data = await post("improve", { review: current });
    if (!data) return;
    setImp(data.improvement as Improvement);
    setChanged(data.changed as Changed);
    setAfter(null);
  }

  async function runRereview() {
    if (!current || !imp) return;
    const data = await post("rereview", { review: current, improvement: imp });
    if (!data) return;
    const a = data.after as Review;
    if (a.status === "completed") {
      setAfter(a);
      setChanged(data.changed as Changed);
    } else setErr(a.note);
  }

  const reppoOn = info?.live.reppo ?? false;
  const servOn = info?.live.serv ?? false;
  const left = info?.allowance.left ?? 0;
  const byId = (id: string) => current?.critiques.find((c: Critique) => c.id === id);

  return (
    <div className="card-gold p-5 sm:p-7 md:p-9">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Paid call to review" className="inline-flex rounded-full border border-[var(--line-strong)] bg-white p-1">
          {([1, 2] as const).map((n) => {
            const r = info?.recorded.find((x) => x.call === n);
            return (
              <button
                key={n}
                role="tab"
                aria-selected={call === n}
                onClick={() => pick(n)}
                className={`rounded-full px-4 py-2 text-[13.5px] font-medium transition ${call === n ? "bg-cent-fill text-white" : "text-mute hover:bg-sage"}`}
              >
                Call {n}{r ? ` · ${r.topic}` : ""}
              </button>
            );
          })}
        </div>
        <ProvenanceBadge p={live ? "live" : "replay"} short />
      </div>

      {!current ? (
        <p className="mt-8 text-[15px] text-dim">{err ?? "Loading the recorded review…"}</p>
      ) : (
        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-14">
          {/* Left: the independent review */}
          <div>
            <Score review={current} label={live ? "Reppo, just now" : "Reppo, recorded"} />
            {current.rubric && <Rubric rubric={current.rubric} />}
            {typeof current.spread === "number" && current.spread > 0 && (
              <p className="mt-4 text-[13px] text-mute">Reviewers disagreed by {current.spread} points.</p>
            )}
            <h3 className="mt-7 text-[17px] font-medium tracking-[-0.02em] text-bone">What the reviewers said</h3>
            <ul className="mt-3 space-y-2.5">
              {current.critiques.map((c) => (
                <li key={c.id} className="rounded-[14px] border border-[var(--line-strong)] bg-white px-4 py-3 text-[14px] leading-[1.55] text-mute">
                  {c.text}
                </li>
              ))}
              {current.critiques.length === 0 && <li className="text-[14px] text-dim">No critiques to answer.</li>}
            </ul>
            <p className="mt-4 text-[12.5px] leading-[1.55] text-dim">{current.note} A verdict is feedback, not proof that a fact is right.</p>

            <div className="mt-6 rounded-[14px] border border-dashed border-[var(--line-strong)] p-4">
              <label className="flex cursor-pointer items-start gap-3 text-[13.5px] leading-[1.5] text-mute">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4 accent-[#D9622B]" />
                <span>Send this public excerpt to Reppo for a new review. Reviews are public and panel-scored; no private data is sent.</span>
              </label>
              <button
                onClick={runReview}
                disabled={!reppoOn || !consent || left < 1 || busy !== null}
                className="pill pill-outline mt-4 h-11 px-5 text-[14px] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busy === "review" ? "Reppo is scoring… up to a minute" : "Review again, live"}
              </button>
              <p className="mt-2 text-[12px] text-dim">
                {!info ? "" : !reppoOn ? "Live review is off on this deployment. The scores above are real, from the recorded run." : `${left} of ${info.allowance.perDay} reviews left today.`}
              </p>
            </div>
          </div>

          {/* Right: the improvement */}
          <div>
            <p className="eyebrow text-cent">Then it answers back</p>
            <h3 className="mt-3 text-[24px] font-normal leading-[1.1] tracking-[-0.03em] text-bone">Revise using only what was already paid for.</h3>
            <p className="mt-3 text-[14.5px] leading-[1.6] text-mute">
              Each critique gets a status. Anything that needs new data becomes a follow-up topic, not an invented claim. A code check drops any figure the paid excerpt does not hold.
            </p>
            <button
              onClick={runImprove}
              disabled={!servOn || busy !== null || current.critiques.length === 0}
              className="pill pill-cent mt-5 h-11 px-6 text-[14px] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy === "improve" ? "Revising…" : "Revise from held data"}
            </button>
            {info && !servOn && <p className="mt-2 text-[12px] text-dim">SERV Reasoning is not configured on this deployment, so revising is off.</p>}

            {imp && (
              <div className="mt-7 space-y-6" aria-live="polite">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip>{imp.via === "graph" ? "Ran in a graph" : imp.via === "direct" ? "Direct SERV call" : "Not run"}</Chip>
                  <span className="text-[12.5px] text-dim">{imp.note}</span>
                </div>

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
                        <li key={i}>{p}</li>
                      ))}
                    </ol>
                    {imp.revised.limits.length > 0 && (
                      <p className="mt-4 border-t border-[var(--line)] pt-3 text-[13px] leading-[1.55] text-dim">Limits: {imp.revised.limits.join(" ")}</p>
                    )}
                  </div>
                )}

                {imp.revised && (
                  <div>
                    <button
                      onClick={runRereview}
                      disabled={!reppoOn || !consent || left < 1 || busy !== null}
                      className="pill pill-outline h-11 px-5 text-[14px] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {busy === "rereview" ? "Reppo is scoring… up to a minute" : "Have Reppo review the revision"}
                    </button>
                    <p className="mt-2 text-[12px] text-dim">Needs the consent box ticked on the left. Counts as one review.</p>
                  </div>
                )}

                {after && (
                  <p className="text-[14px] text-mute">
                    Re-reviewed: <span className="fig text-bone">{after.score}/100</span>, {after.decision}, {after.confidence} confidence.
                  </p>
                )}

                {changed && (
                  <table className="w-full border-collapse text-left text-[13.5px]">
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
              </div>
            )}
          </div>
        </div>
      )}

      <div role="status" aria-live="polite" className="mt-6 min-h-5 text-[13.5px] text-stop">
        {err}
      </div>
    </div>
  );
}
