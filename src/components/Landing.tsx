import Link from "next/link";
import type { ReactNode } from "react";
import { Suspense } from "react";
import Faq from "./Faq";
import { CentivWordmark } from "./Logo";
import { RealVsSimulated, RealVsSimulatedFallback } from "./RealVsSimulated";
import Reveal from "./Reveal";
import ReviewLoop from "./ReviewLoop";
import { GITHUB_REPO, GitHubMark } from "./StatusStrip";
import StatusPill, { StatusPillFallback } from "./StatusPill";
import { ProvenanceBadge } from "./ui";
import CapProgress, { recordedCapState } from "./CapProgress";
import VerifiedRun from "./VerifiedRun";
import { declinedCall, paidCalls, VERIFIED_RUN } from "@/lib/verified-run";

const NE = () => (
  <svg className="ne" width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
    <path d="M2 8 8 2M3.5 2H8v4.5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const primary = "pill pill-cent h-12 px-7 text-[15px]";
const outline = "pill pill-outline h-12 px-7 text-[15px]";
const shell = "mx-auto max-w-[1280px] px-4 sm:px-6 md:px-8";
const chapter = "px-4 py-24 sm:px-6 md:px-8 md:py-36";

function SectionHead({
  label,
  id,
  title,
  children,
  split = false,
}: {
  label: string;
  id: string;
  title: ReactNode;
  children?: ReactNode;
  split?: boolean;
}) {
  if (split) {
    return (
      <Reveal className="grid items-start gap-6 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] md:gap-16 lg:gap-24">
        <div>
          <p className="eyebrow text-cent">{label}</p>
          <h2 id={id} className="mt-5 text-[40px] font-normal leading-[1.02] tracking-[-0.045em] text-bone md:text-[56px] lg:text-[60px]">
            {title}
          </h2>
        </div>
        {children && <div className="max-w-[460px] text-[16px] leading-[1.65] text-mute md:pt-10">{children}</div>}
      </Reveal>
    );
  }
  return (
    <Reveal className="max-w-[780px]">
      <p className="eyebrow text-cent">{label}</p>
      <h2 id={id} className="mt-5 text-[40px] font-normal leading-[1.02] tracking-[-0.045em] text-bone md:text-[56px] lg:text-[60px]">
        {title}
      </h2>
      {children && <div className="mt-6 max-w-[540px] text-[16px] leading-[1.65] text-mute">{children}</div>}
    </Reveal>
  );
}

type Who = "Code" | "Reppo" | "Agent" | "Decision";

const loop: { t: string; s: string; who: Who }[] = [
  {
    t: "Pay inside the cap",
    s: "Kite Passport holds the limit you approved with a passkey. Each x402 call is paid in USDC, or refused when it would break the cap. No money moves on a refusal.",
    who: "Code",
  },
  {
    t: "Get judged",
    s: "Reppo reviews what was bought, using independent evaluators. You get a score, a confidence level, and the reasons it was marked down.",
    who: "Reppo",
  },
  {
    t: "Answer back",
    s: "Centiv answers each critique from the data it already paid for. If a critique needs data it lacks, it says so and names the next call to buy. It never invents a claim.",
    who: "Agent",
  },
  {
    t: "Show what changed",
    s: "Code counts the difference: critiques addressed, follow-ups needed, confidence before and after. A code check drops any figure the paid data does not hold.",
    who: "Code",
  },
];

const graphs: { name: string; job: string; nodes: { n: string; k: Who }[] }[] = [
  {
    name: "plan",
    job: "Pick the call",
    nodes: [
      { n: "Choose a short Otto topic", k: "Agent" },
      { n: "Buy, skip or decline", k: "Decision" },
    ],
  },
  {
    name: "spend",
    job: "Pay or stop",
    nodes: [
      { n: "x402 quote", k: "Code" },
      { n: "Kite Passport cap check", k: "Code" },
      { n: "Receipt and audit row", k: "Code" },
    ],
  },
  {
    name: "review",
    job: "Judge and improve",
    nodes: [
      { n: "Turn Reppo scores into critiques", k: "Code" },
      { n: "Answer each critique", k: "Agent" },
      { n: "Figure check against the source", k: "Code" },
      { n: "Count what changed", k: "Code" },
    ],
  },
];

const whoStyle: Record<Who, string> = {
  Code: "border-[var(--line-strong)] bg-white text-mute",
  Decision: "border-cent/35 bg-cent/[0.08] text-cent",
  Agent: "border-pass/40 bg-pass/10 text-pass",
  Reppo: "border-hold/45 bg-hold/10 text-hold",
};

function WhoChip({ k }: { k: Who }) {
  return <span className={`num inline-flex rounded-full border px-2.5 py-[3px] text-[11px] ${whoStyle[k]}`}>{k}</span>;
}

const partners: { name: string; role: string; href: string }[] = [
  { name: "Kite Passport", role: "The cap you approve with a passkey.", href: "https://docs.gokite.ai/passport" },
  { name: "SERV Reasoning", role: "Picks topics and weighs each call.", href: "https://docs.openserv.ai/serv-reasoning/api" },
  { name: "Reppo", role: "Independent review of what was bought.", href: "https://eval.reppo.xyz/agents.md" },
  { name: "Otto AI", role: "The news feed the recorded run paid.", href: "https://x402.ottoai.services/filtered-news?topic=ethereum%20etf" },
];

const DEMO_VIDEO_URL = "";
const X_POST_URL = "";

const footerLinks: { label: string; href: string }[] = [
  { label: "GitHub", href: GITHUB_REPO },
  ...(DEMO_VIDEO_URL ? [{ label: "Demo video", href: DEMO_VIDEO_URL }] : []),
  ...(X_POST_URL ? [{ label: "X post", href: X_POST_URL }] : []),
];

const resources: { label: string; href: string; external?: boolean; note: string }[] = [
  { label: "Source code", href: GITHUB_REPO, external: true, note: "Public repo on GitHub, MIT licence" },
  { label: "Evidence JSON", href: "/api/evidence", note: "The recorded run, checked against Base" },
];

const nav: [string, string][] = [
  ["#how", "The loop"],
  ["#graphs", "Graphs"],
  ["#try", "Try it"],
  ["#verified-run", "Proof"],
  ["#faq", "FAQ"],
];

/** The real Reppo scores from the 12 Nov run: the evidence the v2 loop starts from. */
function HeroEvidence() {
  const refused = declinedCall?.error_code ?? "session_total_exceeded";
  return (
    <figure className="term" aria-label="Recorded Reppo reviews of the two paid calls, and the refused third call">
      <figcaption className="term-bar">
        <span className="truncate">Recorded run · 12 Nov 2026, 19:38 WAT</span>
        <span className="shrink-0">Replay</span>
      </figcaption>
      <div className="term-body">
        <p className="term-q">“{VERIFIED_RUN.question}”</p>
        <ol className="mt-4 space-y-4">
          {paidCalls.map((c) => (
            <li key={c.tx_hash}>
              <p className="term-pay">
                Call {c.n} · “{c.topic}” · paid {Number(c.price_usdc).toFixed(3)} USDC
              </p>
              {c.reppo && (
                <p className="term-reppo mt-1">
                  Reppo {c.reppo.score100}/100 · {c.reppo.decision} · {c.reppo.route} · {c.reppo.confidence} confidence
                </p>
              )}
              {c.reppo?.note && <p className="term-note mt-1" style={{ paddingLeft: 0 }}>{c.reppo.note.replace(/ Reppo scored the excerpt after payment and did not undo it\.$/, "")}</p>}
            </li>
          ))}
          {declinedCall && (
            <li className="term-refuse">
              Call {declinedCall.n} · Kite Passport refused · {refused} · no money moved
            </li>
          )}
        </ol>
        <p className="term-foot">v2 starts here: answer these critiques from the data already bought.</p>
      </div>
    </figure>
  );
}

export default function Landing() {
  const paid = paidCalls.length;
  const declined = declinedCall ? 1 : 0;
  const spent = VERIFIED_RUN.passport.usage_after.spent_total_usdc;
  const code = declinedCall?.error_code ?? "session_total_exceeded";
  const cap = recordedCapState();

  return (
    <div className="min-h-screen bg-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>
      <header className="fixed inset-x-0 top-0 z-40 border-b border-[rgba(196,148,100,0.18)] bg-[rgba(255,249,240,0.88)] backdrop-blur-sm">
        <div className={`flex h-[64px] items-center justify-between gap-3 ${shell}`}>
          <Link href="/" aria-label="Centiv home" className="shrink-0 rounded-lg">
            <CentivWordmark size={22} />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-0.5 text-[14px] font-medium lg:flex">
            {nav.map(([h, l]) => (
              <a key={h} href={h} className="whitespace-nowrap rounded-full px-3.5 py-2 text-mute transition hover:bg-sage hover:text-bone">
                {l}
              </a>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Suspense fallback={<StatusPillFallback className="mr-1 hidden md:inline-flex" />}>
              <StatusPill className="mr-1 hidden md:inline-flex" />
            </Suspense>
            <Link href="/app?demo=1" className="pill pill-cent h-11 px-5 text-[14px]">
              Replay payments
            </Link>
          </div>
        </div>
      </header>

      <main id="main" className="pt-[64px]">
        {/* 1. Hero: the claim, and the real evidence it starts from */}
        <section id="hero" className="relative" aria-labelledby="landing-title">
          <div className={`grid items-center gap-10 pb-14 pt-10 sm:gap-12 md:pb-20 md:pt-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-14 lg:pt-16 ${shell}`}>
            <div className="max-w-[640px]">
              <p className="eyebrow rise text-cent" style={{ animationDelay: "40ms" }}>
                Centiv v2 · SERV Hackathon 02 Expansion Round
              </p>
              <h1
                id="landing-title"
                className="rise mt-5 text-[42px] font-normal leading-[0.98] tracking-[-0.05em] text-bone sm:text-[58px] lg:text-[68px]"
                style={{ animationDelay: "90ms" }}
              >
                Research that pays in cents, gets <span className="serif-em">judged,</span> and fixes itself.
              </h1>
              <p className="rise mt-6 max-w-[520px] text-pretty text-[17px] leading-[1.55] text-mute" style={{ animationDelay: "180ms" }}>
                Centiv buys data one call at a time, inside a cap you approve with Kite Passport. Reppo reviews what it bought. Centiv answers the critique using only what it already paid for, and says what it still can’t know.
              </p>
              <div className="rise mt-9 flex flex-wrap items-center gap-3" style={{ animationDelay: "270ms" }}>
                <a href="#try" className={primary}>
                  Try the review loop
                </a>
                <a href="#verified-run" className={outline}>
                  See the receipts
                </a>
              </div>
              <p className="rise mt-5 max-w-[460px] text-[13px] leading-[1.55] text-dim" style={{ animationDelay: "330ms" }}>
                The scores on the right are real, from a run on Base. This page never spends.{" "}
                <a href="#real" className="font-medium text-cent underline decoration-cent/30 underline-offset-[3px] hover:decoration-cent">
                  What’s real, and what’s simulated
                </a>
              </p>
            </div>
            <div className="rise min-w-0" style={{ animationDelay: "220ms" }}>
              <HeroEvidence />
            </div>
          </div>
        </section>

        <section id="built" aria-label="Built with" className="border-y border-[rgba(196,148,100,0.25)]">
          <div className={`${shell} py-10 md:py-14`}>
            <p className="eyebrow text-center text-dim">Built with Kite Passport, OpenServ SERV Reasoning and Graph Sharding, Reppo and Otto AI</p>
            <ul className="mt-8 grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-4 sm:gap-12">
              {partners.map((b) => (
                <li key={b.name} className="text-center sm:text-left">
                  <a href={b.href} target="_blank" rel="noopener noreferrer" className="group block">
                    <p className="text-[18px] font-medium tracking-[-0.03em] text-bone transition group-hover:text-cent md:text-[20px]">{b.name}</p>
                    <p className="mt-1.5 text-[13px] leading-[1.45] text-mute">{b.role}</p>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 2. The loop */}
        <section id="how" className="scroll-mt-20" aria-labelledby="how-title">
          <div className={`${shell} ${chapter}`}>
            <SectionHead split label="The loop" id="how-title" title={<>Spend, get judged, <span className="serif-em">answer back.</span></>}>
              <p>
                A spending agent that only trusts itself has no way to improve. Centiv hands its work to an independent reviewer, then has to answer what the reviewer found.
              </p>
            </SectionHead>
            <ol className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-4 md:gap-6">
              {loop.map((l, i) => (
                <Reveal as="li" key={l.t} delay={i * 80} className="card-gold flex flex-col p-7">
                  <div className="flex items-center justify-between">
                    <span className="num text-[12px] text-dim">0{i + 1}</span>
                    <WhoChip k={l.who} />
                  </div>
                  <h3 className="mt-6 text-[22px] font-medium tracking-[-0.03em] text-bone">{l.t}</h3>
                  <p className="mt-3 flex-1 text-[15px] leading-[1.65] text-mute">{l.s}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* 3. Graph Sharding */}
        <section id="graphs" className="scroll-mt-20 border-t border-[rgba(196,148,100,0.25)]" aria-labelledby="graphs-title">
          <div className={`${shell} ${chapter}`}>
            <SectionHead split label="Graph Sharding" id="graphs-title" title={<>Three graphs. Each step uses the <span className="serif-em">right tool.</span></>}>
              <p>
                Code does the deterministic work. Decisions make fixed-choice calls. Agents only write text. Each graph is called like a model on SERV Reasoning, and every run says whether it ran in a graph or as a direct call.
              </p>
            </SectionHead>
            <ul className="mt-14 grid gap-5 lg:grid-cols-3 lg:gap-6">
              {graphs.map((g, i) => (
                <Reveal as="li" key={g.name} delay={i * 80} className="card-gold p-7">
                  <p className="num text-[12px] text-cent">centiv-{g.name}</p>
                  <h3 className="mt-2 text-[22px] font-medium tracking-[-0.03em] text-bone">{g.job}</h3>
                  <ol className="mt-5 space-y-2.5">
                    {g.nodes.map((n, j) => (
                      <li key={n.n} className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--line-strong)] bg-white px-3.5 py-2.5 text-[14px] text-bone">
                        <span className="flex items-center gap-2.5">
                          <span className="num text-[11px] text-dim">{j + 1}</span>
                          {n.n}
                        </span>
                        <WhoChip k={n.k} />
                      </li>
                    ))}
                  </ol>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        {/* 4. Try it */}
        <section id="try" className="scroll-mt-20 border-t border-[rgba(196,148,100,0.25)]" aria-labelledby="try-title">
          <div className={`${shell} ${chapter}`}>
            <SectionHead label="Try the loop" id="try-title" title={<>Read the review. Then watch it <span className="serif-em">answer.</span></>}>
              <p>
                These are Reppo’s real scores for the two excerpts Centiv paid for. Revise one from the data it already holds, and have Reppo re-score the result. Nothing here spends money.
              </p>
            </SectionHead>
            <Reveal delay={60} className="mt-12">
              <ReviewLoop />
            </Reveal>
          </div>
        </section>

        {/* 7. Proof + 8. stats */}
        <section id="verified-run" className="scroll-mt-20 border-t border-[rgba(196,148,100,0.25)]" aria-labelledby="proof-title">
          <div className={`${shell} ${chapter}`}>
            <SectionHead label="The receipts" id="proof-title" title={<>Two paid. Call 3 <span className="serif-em">refused.</span></>}>
              <p>
                12 Nov 2026, 19:38 WAT. SERV chose a topic and said spend on each call. Two payments of 0.001 USDC settled on Base. Kite Passport refused the third call with {code}. Call-by-call receipts are collapsed below.
              </p>
            </SectionHead>
            <Reveal delay={60} className="mx-auto mt-12 max-w-[560px]">
              <CapProgress spent={cap.spent} cap={cap.cap} blocked={cap.blocked} />
            </Reveal>
            <Reveal delay={80} className="stat-grid mt-16 grid-cols-2 md:grid-cols-4">
              <div className="stat-cell">
                <p className="fig text-[40px] leading-none tracking-[-0.05em] text-bone md:text-[52px]">{paid}</p>
                <p className="mt-3 text-[13px] text-mute">paid calls</p>
              </div>
              <div className="stat-cell">
                <p className="fig text-[40px] leading-none tracking-[-0.05em] text-bone md:text-[52px]">${spent}</p>
                <p className="mt-3 text-[13px] text-mute">USDC spent on Base</p>
              </div>
              <div className="stat-cell">
                <p className="fig text-[40px] leading-none tracking-[-0.05em] text-bone md:text-[52px]">{declined}</p>
                <p className="mt-3 text-[13px] text-mute">call refused</p>
              </div>
              <div className="stat-cell">
                <p className="num text-[15px] leading-tight text-stop md:text-[18px]">{code}</p>
                <p className="mt-3 text-[13px] text-mute">no money moved</p>
              </div>
            </Reveal>
            <Reveal delay={120} className="mt-14">
              <VerifiedRun collapseReplies receipts hideLead />
            </Reveal>
          </div>
        </section>

        {/* 9. Honest labels */}
        <section id="real" className="scroll-mt-20 border-t border-[rgba(196,148,100,0.25)]" aria-labelledby="real-title">
          <div className={`${shell} ${chapter}`}>
            <SectionHead label="Honest labels" id="real-title" title={<>What’s real, and what’s <span className="serif-em">simulated</span></>}>
              <p>Every result on this site carries one of three labels.</p>
            </SectionHead>
            <Reveal className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px] text-mute">
              <span className="inline-flex items-center gap-2">
                <ProvenanceBadge p="live" short title="Live · real calls" /> real calls, right now
              </span>
              <span className="inline-flex items-center gap-2">
                <ProvenanceBadge p="replay" short /> a real past run, replayed
              </span>
              <span className="inline-flex items-center gap-2">
                <ProvenanceBadge p="simulated" short /> no real money or service
              </span>
            </Reveal>
            <Reveal delay={100} className="mt-10">
              <Suspense fallback={<RealVsSimulatedFallback />}>
                <RealVsSimulated />
              </Suspense>
            </Reveal>
          </div>
        </section>

        <section id="faq" className="scroll-mt-20 border-t border-[rgba(196,148,100,0.25)]" aria-labelledby="faq-title">
          <div className={`grid items-start gap-12 lg:grid-cols-[minmax(0,0.72fr)_minmax(0,1.28fr)] lg:gap-24 ${shell} ${chapter}`}>
            <SectionHead label="FAQ" id="faq-title" title={<>Questions.</>}>
              <p>What’s real on this page, what the partners did, and how to run it yourself.</p>
            </SectionHead>
            <div>
              <Reveal delay={80}>
                <Faq />
              </Reveal>
              <Reveal delay={140} className="mt-10">
                <ul className="divide-y divide-[rgba(196,148,100,0.25)] overflow-hidden rounded-[18px] border border-[rgba(196,148,100,0.45)] bg-white">
                  {resources.map((r) => {
                    const inner = (
                      <>
                        <span className="flex items-center gap-2.5 text-[15px] font-medium text-bone">
                          {r.label === "Source code" && <GitHubMark size={16} />}
                          {r.label}
                        </span>
                        <span className="flex items-center gap-3 text-[13.5px] text-dim">
                          <span className="hidden sm:inline">{r.note}</span>
                          <span className="text-cent">
                            <NE />
                          </span>
                        </span>
                      </>
                    );
                    const cls = "flex min-h-14 items-center justify-between gap-4 px-5 py-3 transition hover:bg-[#fffaf0] sm:px-6";
                    return (
                      <li key={r.label}>
                        {r.external ? (
                          <a href={r.href} target="_blank" rel="noopener noreferrer" className={cls}>
                            {inner}
                          </a>
                        ) : (
                          <a href={r.href} className={cls}>
                            {inner}
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Reveal>
            </div>
          </div>
        </section>

        {/* 10. Closing CTA */}
        <section id="cta" className="border-t border-[rgba(196,148,100,0.25)]" aria-labelledby="cta-title">
          <div className={`text-center ${shell} ${chapter}`}>
            <Reveal>
              <p className="eyebrow text-cent">Try it</p>
              <h2 id="cta-title" className="mx-auto mt-5 max-w-[16ch] text-[44px] font-normal leading-[1.02] tracking-[-0.05em] text-bone md:text-[64px]">
                Spend small. Get <span className="serif-em">checked.</span>
              </h2>
              <p className="mx-auto mt-6 max-w-[460px] text-[16px] leading-[1.65] text-mute">
                The review loop runs on data Centiv already paid for. The payment replay shows the real 12 Nov run, step by step. No money moves on this site.
              </p>
              <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
                <a href="#try" className={primary}>
                  Try the review loop
                </a>
                <Link href="/app?demo=1" className={outline}>
                  Replay the payments
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="border-t border-[rgba(196,148,100,0.3)]">
        <div className={`grid gap-10 py-16 md:grid-cols-[minmax(0,1.3fr)_repeat(2,minmax(0,0.7fr))] ${shell}`}>
          <div>
            <CentivWordmark size={18} />
            <p className="mt-5 max-w-[360px] text-[13.5px] leading-[1.65] text-dim">
              The recorded run is a replay of real Base payments, with SERV Reasoning before each call. Reppo scores on the two that paid are a quality record — they do not decide later calls, and they do not block or undo a payment. The public demo replays that same run. No money moves.
            </p>
            <p className="mt-3 text-[13px] text-mute">Built on Kite Passport · SERV Reasoning and Graph Sharding · x402 · Reppo</p>
            <p className="mt-2 text-[13px] text-dim">SERV Hackathon 02 · Expansion Round (Graph Sharding)</p>
          </div>
          <div>
            <p className="eyebrow text-dim">On this page</p>
            <ul className="mt-4 space-y-2.5 text-[14px]">
              {nav.map(([h, l]) => (
                <li key={h}>
                  <a href={h} className="text-mute transition hover:text-cent">
                    {l}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="eyebrow text-dim">Links</p>
            <ul className="mt-4 space-y-2.5 text-[14px]">
              {footerLinks.map((l) => (
                <li key={l.label}>
                  <a
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-cent underline decoration-cent/30 underline-offset-[3px] hover:decoration-cent"
                  >
                    {l.label === "GitHub" && <GitHubMark size={13} />}
                    {l.label}
                  </a>
                </li>
              ))}
              <li>
                <a href="/api/evidence" className="text-mute transition hover:text-cent">
                  Evidence JSON
                </a>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
