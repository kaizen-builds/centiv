# Centiv v2 — Expansion Round submission

**Research that pays in cents, gets judged, and fixes itself.**

Live site: https://centiv-gilt.vercel.app · Code: https://github.com/kaizen-builds/centiv

## What it is

Centiv is a research agent that buys data one call at a time inside a Kite Passport spending cap. v2 adds an independent review: Reppo scores what Centiv bought, and Centiv answers the critique using only the data it already paid for.

## The evidence it starts from (real, 12 Nov 2026, 19:38 WAT, Base)

| Call | Topic | Outcome | Reppo |
| --- | --- | --- | --- |
| 1 | eth etf | Paid 0.001 USDC | 55 / 100, reject, block, medium confidence |
| 2 | crypto flows | Paid 0.001 USDC | 82 / 100, accept, review, low confidence (evaluators disagreed) |
| 3 | fund flows | Refused by Kite Passport (`session_total_exceeded`) | — |

Receipts: `evidence/verified-run.json` and `/api/evidence`.

## How Graph Sharding is used

Two graphs:

- **plan** — topic (agent), buy / skip / decline (decision)
- **review** — answer each Reppo critique and write the revised brief (agent)

Payments are not a graph. Kite Passport's `kpass` runs as local code on the owner's machine. Critique extraction, the figure check and the "what changed" count are plain code.

Graphs are called by `gr_` id through SERV Reasoning, with a direct-call fallback that the UI reports. Code: `src/lib/server/graphs.ts`.

## The critique loop

1. Reppo reviews a paid excerpt (consent required; reviews are public).
2. Code turns Reppo's rubric scores and checks into critiques.
3. The review graph answers each from held data only, marks it addressed / partly / not, and names follow-up topics it would need to buy.
4. A code check drops any figure that is not in the paid excerpt.
5. Optionally Reppo re-reviews the revision.

## Honest limits

- The public site never spends money. Live payments are owner-only and local.
- The review loop uses data already paid for; follow-up purchases are proposals.
- The paid replies are Otto AI's claims, not verified by Centiv. A Reppo verdict is feedback, not proof.
- [TO FILL AFTER YOUR LIVE RUN] A real before/after (Reppo score on the revision, critiques addressed) once you run it with keys set. Do not quote numbers until you have them.

## Disclosure

[kaizen to fill in any Kite / OpenServ / Reppo affiliation, or "none"]
