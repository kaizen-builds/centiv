# Centiv v2 — SERV Hackathon 02 Expansion Round (Kite track)

**Research that pays in cents, and can stop.**

Live site: https://centiv-app.vercel.app · Code: https://github.com/kaizen-builds/centiv

## What it is

Centiv is a research agent that buys data one call at a time inside a Kite Passport spending cap. When a call would break the cap, Kite Passport refuses it and no money moves. v2 adds a second step after payment: Reppo reviews what Centiv bought, and a graph answers the critique using only the data Centiv already paid for.

## The Kite Passport evidence (real, 4 Dec 2026, Base)

Question: "Why's BTC crashing?" Session capped at $0.001 per call and $0.002 in total, scoped to Otto AI `/filtered-news`.

| Call | Topic | Outcome | Proof |
| --- | --- | --- | --- |
| 1 | bitcoin price | Paid 0.001 USDC | [Basescan](https://basescan.org/tx/0x154b8285780f6459950d1ccfa7361d885da23507aa693ff175d47cd64628bf0d), block 66084501 |
| 2 | btc liquidations | Paid 0.001 USDC | [Basescan](https://basescan.org/tx/0x231266a972b6ed97154bf22be21a3cc0de534464b46f4c43135f88f9b8b93ee1), block 66084604 |
| 3 | etf outflows | Refused by Kite Passport (`session_total_exceeded`) | No transaction. No money moved. |

Both payments were checked on Basescan: status success, 0.001 USDC each, from the session wallet to Otto AI's address. The session was driven by a separate agent that chose the topics. The Centiv planning graph did not choose them in this run.

An earlier real run (12 Nov 2026) is kept in `evidence/` and `/api/evidence`.

## How Graph Sharding is used

Two OpenServ graphs, created in the SERV Reasoning console and called through `POST /v1/responses` by `gr_` id:

- **plan** — topic (agent), buy / skip / decline (decision)
- **review (v2, `centiv-review-v2`)** — one parallel run per critique: an agent finds the supporting passage, a decision step sets addressed / partly / not, and a script checks the quote against the paid excerpt. A second task writes the revised brief quote-first, and a script drops any point without a verbatim quote and sets confidence. Each run takes about a minute, so on the site a step that runs out of time falls back to the direct SERV model, and the trace says which one ran.

Payments are not a graph. Kite Passport's `kpass` runs as local code. Critique extraction, the figure check and the "what changed" count are plain code. If a graph call fails, Centiv falls back to a direct SERV call and the UI says which path ran. Code: `src/lib/server/graphs.ts`.

## The review loop (live on the site)

1. Reppo reviews a paid excerpt (consent required; reviews are public).
2. Code turns Reppo's rubric scores and verdict into critiques.
3. The review graph answers each critique in its own parallel run, from held data only, and names a follow-up topic when it needs more data.
4. Code checks every quote against the paid excerpt and drops any figure that is not in it.
5. Reppo scores the revision, so the change is measured.

One live run on the BTC excerpt (4 Dec 2026): Reppo scored the original 51 / 100 (reject), 4 critiques were answered by the OpenServ graph in parallel, code verified a real quote for 1 of 4, and Reppo scored the revision 81 / 100 (accept, medium confidence). Reppo is noisy: the same excerpt scored 31, 26, 42, 44, 50, 51 and 53 on different runs, and a score can fail with no reason. It is feedback, not proof that any fact is right.

## Honest limits

- The public site never spends money. Live payments are owner-only.
- The review loop uses data already paid for; follow-up purchases are proposals.
- Otto AI's reports are Otto's claims, not verified by Centiv. A Reppo verdict is feedback, not proof.
- The 4 Dec run's topics were chosen by a separate agent, not by the plan graph.
