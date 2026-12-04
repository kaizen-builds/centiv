import Link from "next/link";
import { Suspense } from "react";
import { CentivWordmark } from "./Logo";
import Reveal from "./Reveal";
import ReviewLoop from "./ReviewLoop";
import FreshRun from "./FreshRun";
import { GITHUB_REPO, GitHubMark } from "./StatusStrip";
import StatusPill, { StatusPillFallback } from "./StatusPill";
import run from "@/data/run-2026-12-04.json";

type RunCall = { n: number; topic: string; outcome: string; usdc?: string; error_code?: string };
const runCalls = run.calls as RunCall[];

const primary = "pill pill-ink h-12 px-7 text-[15px]";
const shell = "mx-auto max-w-[1280px] px-4 sm:px-6 md:px-8";
const chapter = "px-4 py-20 sm:px-6 md:px-8 md:py-28";

/** Receipt of the real 4 Dec run. Amounts and codes are the ones checked on Basescan and reported by Kite Passport. */
function Receipt() {
  const paid = runCalls.filter((c) => c.outcome === "paid");
  const refused = runCalls.find((c) => c.outcome === "refused");
  return (
    <div className="receipt-wrap mx-auto max-w-[400px]">
      <figure className="receipt print" aria-label="Receipt of the 4 December run: two paid calls and a refused third call">
        <figcaption>
          <p className="text-[15px] font-bold">Centiv research run</p>
          <p className="text-[12px] opacity-70">4 Dec 2026, 19:01 WAT, Base</p>
        </figcaption>
        <p className="mt-3 text-[13px] leading-[1.45]">“{run.question}”</p>
        <hr className="receipt-rule" />
        {paid.map((c) => (
          <div key={c.n} className="receipt-row mt-2">
            <span>
              Call {c.n}, {c.topic}
            </span>
            <span>{c.usdc} USDC</span>
          </div>
        ))}
        <hr className="receipt-rule" />
        {refused && (
          <>
            <div className="receipt-row">
              <span>Call {refused.n}, refused</span>
              <span className="receipt-stamp stamp-in" style={{ animationDelay: "700ms" }}>
                0.000 USDC
              </span>
            </div>
            <p className="mt-1 text-[12px] opacity-75">Kite Passport: {refused.error_code}</p>
          </>
        )}
        <hr className="receipt-rule" />
        <div className="receipt-row text-[14px] font-bold">
          <span>Spent</span>
          <span>
            {run.spent_usdc} of {run.caps.total_usdc} USDC
          </span>
        </div>
      </figure>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="landing min-h-screen bg-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>
      <header className="fixed inset-x-0 top-0 z-40 border-b border-[rgba(196,148,100,0.18)] bg-[rgba(255,249,240,0.88)] backdrop-blur-sm">
        <div className={`flex h-[64px] items-center justify-between gap-3 ${shell}`}>
          <Link href="/" aria-label="Centiv home" className="shrink-0 rounded-lg">
            <CentivWordmark size={22} />
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <Suspense fallback={<StatusPillFallback className="mr-1 hidden md:inline-flex" />}>
              <StatusPill className="mr-1 hidden md:inline-flex" />
            </Suspense>
            <a
              href={GITHUB_REPO}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-[14px] font-medium text-mute hover:bg-sage hover:text-bone"
            >
              <GitHubMark size={14} />
              GitHub
            </a>
          </div>
        </div>
      </header>

      <main id="main" className="pt-[64px]">
        <section id="hero" className="bg-sun" aria-labelledby="landing-title">
          <div className={`grid items-center gap-12 pb-16 pt-12 md:pb-24 md:pt-16 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-10 ${shell}`}>
            <div>
              <h1
                id="landing-title"
                className="rise text-[52px] leading-[0.92] text-espresso sm:text-[84px] lg:text-[104px]"
                style={{ animationDelay: "60ms" }}
              >
                Research that pays in cents, and can stop.
              </h1>
              <p className="rise mt-7 max-w-[480px] text-[18px] leading-[1.5] text-espresso/85" style={{ animationDelay: "160ms" }}>
                Centiv buys data one call at a time, inside a spending cap you approve with Kite Passport. When a call would break the cap, Kite refuses it and no money moves.
              </p>
              <div className="rise mt-9" style={{ animationDelay: "240ms" }}>
                <a href="#proof" className={primary}>
                  See the receipts
                </a>
              </div>
            </div>
            <div className="rise min-w-0" style={{ animationDelay: "200ms" }}>
              <Receipt />
            </div>
          </div>
        </section>

        <section id="proof" className="scroll-mt-20" aria-labelledby="proof-title">
          <div className={`${shell} ${chapter}`}>
            <Reveal className="max-w-[640px]">
              <h2 id="proof-title" className="text-[40px] leading-[0.98] text-bone md:text-[60px]">
                Two paid. One refused by Kite.
              </h2>
              <p className="mt-5 text-[16px] leading-[1.65] text-mute">
                Two payments of 0.001 USDC settled on Base, each checked on Basescan. A $0.002 Kite Passport session refused the third call with session_total_exceeded. No money moved on it.
              </p>
            </Reveal>
            <FreshRun />
            <Reveal delay={80} className="mt-10 max-w-[720px]">
              <p className="text-[14px] leading-[1.65] text-mute">
                A separate agent chose the topics in this run, not the Centiv planning graph. The text above is Otto AI’s report as relayed to us, trimmed. These are Otto’s claims, not verified facts. A Reppo score is feedback, not proof.
              </p>
            </Reveal>
          </div>
        </section>

        <section id="try" className="scroll-mt-20 border-t border-[rgba(196,148,100,0.25)] bg-paper" aria-labelledby="try-title">
          <div className={`${shell} ${chapter}`}>
            <Reveal className="max-w-[640px]">
              <h2 id="try-title" className="text-[40px] leading-[0.98] text-bone md:text-[60px]">
                After it pays, it checks its work.
              </h2>
              <p className="mt-5 text-[16px] leading-[1.65] text-mute">
                Reppo reviews what Centiv bought. An OpenServ graph answers each critique using only that data, and Reppo scores the revision. Nothing here spends money.
              </p>
            </Reveal>
            <Reveal delay={60} className="mt-10">
              <ReviewLoop />
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="border-t border-[rgba(196,148,100,0.3)]">
        <div className={`flex flex-col gap-6 py-12 md:flex-row md:items-start md:justify-between ${shell}`}>
          <div className="max-w-[460px]">
            <CentivWordmark size={18} />
            <p className="mt-4 text-[13.5px] leading-[1.65] text-dim">
              The payments are real. The review loop spends nothing. Live, Replay and Simulated labels say which is which. Built for the SERV Hackathon 02 Expansion Round.
            </p>
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-[14px]">
            <li>
              <Link href="/app?demo=1" className="text-mute hover:text-cent">
                Earlier run, 12 Nov
              </Link>
            </li>
            <li>
              <a href="/api/evidence" className="text-mute hover:text-cent">
                Evidence JSON
              </a>
            </li>
            <li>
              <a href={GITHUB_REPO} target="_blank" rel="noopener noreferrer" className="font-medium text-cent underline underline-offset-[3px]">
                GitHub
              </a>
            </li>
          </ul>
        </div>
      </footer>
    </div>
  );
}
