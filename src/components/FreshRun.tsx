import data from "@/data/run-2026-12-04.json";
import Reveal from "./Reveal";

type Call = {
  n: number;
  topic: string;
  why: string;
  outcome: string;
  usdc?: string;
  tx_hash?: string;
  block?: number;
  source_count?: number;
  excerpt?: string;
  error_code?: string;
};
const calls = data.calls as Call[];

const scan = (h: string) => `https://basescan.org/tx/${h}`;
const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

export default function FreshRun() {
  return (
    <div className="mt-12 grid gap-5 md:grid-cols-3">
      {calls.map((c, i) => {
        const paid = c.outcome === "paid";
        return (
          <Reveal key={c.n} delay={i * 60}>
            <article className={`card-gold flex h-full flex-col p-6 ${paid ? "bg-paper" : "bg-[#FFE3DA]"}`}>
              <p className="text-[13px] text-mute">Call {c.n} · {paid ? "paid" : "refused"}</p>
              <h3 className="mt-2 text-[28px] leading-[1.02] text-bone">{c.topic}</h3>
              <p className="mt-3 text-[14px] leading-[1.55] text-mute">{c.why}</p>
              {paid ? (
                <>
                  <p className="mt-5 text-[14px] leading-[1.6] text-bone">{c.excerpt}</p>
                  <p className="mt-3 text-[12px] text-mute">Otto AI report, trimmed · {c.source_count} sources</p>
                  <dl className="mt-5 space-y-1 text-[13px]">
                    <div className="flex justify-between gap-3"><dt className="text-mute">Paid</dt><dd className="num">{c.usdc} USDC on Base</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-mute">Block</dt><dd className="num">{c.block}</dd></div>
                  </dl>
                  <a className="num mt-4 text-[13px] underline underline-offset-4" href={scan(c.tx_hash!)} target="_blank" rel="noreferrer">
                    {short(c.tx_hash!)} on Basescan
                  </a>
                </>
              ) : (
                <>
                  <p className="num mt-5 text-[15px] text-stop">{c.error_code}</p>
                  <p className="mt-2 text-[14px] leading-[1.55] text-bone">Kite Passport refused it before signing. No money moved, no transaction.</p>
                </>
              )}
            </article>
          </Reveal>
        );
      })}
    </div>
  );
}
