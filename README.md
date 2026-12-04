# Centiv

**Research that pays in cents, and can stop.**

Centiv is a research agent that buys data one call at a time inside a [Kite Passport](https://docs.gokite.ai/passport) spending cap. When a call would break the cap, Kite refuses it and no money moves. After it pays, Reppo reviews what it bought and an OpenServ graph answers the critique using only the data it already paid for.

Built for **SERV Hackathon 02, Kite track** (Expansion Round: Graph Sharding).

[Live site](https://centiv-app.vercel.app) · [Receipts](https://centiv-app.vercel.app/#proof) · [Submission notes](SUBMISSION.md)

## Proof: a real run on Base (4 Dec 2026)

Question: "Why's BTC crashing?" Session capped at **$0.001 per call, $0.002 in total**, scoped to Otto AI `/filtered-news`. The session was approved with a passkey.

| Call | Topic | Outcome | Receipt |
| --- | --- | --- | --- |
| 1 | bitcoin price | Paid 0.001 USDC | [0x154b…bf0d](https://basescan.org/tx/0x154b8285780f6459950d1ccfa7361d885da23507aa693ff175d47cd64628bf0d), block 66,084,501 |
| 2 | btc liquidations | Paid 0.001 USDC | [0x2312…3ee1](https://basescan.org/tx/0x231266a972b6ed97154bf22be21a3cc0de534464b46f4c43135f88f9b8b93ee1), block 66,084,604 |
| 3 | etf outflows | **Refused by Kite Passport** | `session_total_exceeded`, no transaction, no money moved |

Both payments were checked on Basescan (status success, 0.001 USDC, session wallet to Otto AI). In this run a separate agent chose the topics; the Centiv `plan` graph did not. Data: [`src/data/run-2026-12-04.json`](src/data/run-2026-12-04.json).

Earlier real runs (10 and 12 Nov 2026, including Reppo scores of 55 and 82 on the 12 Nov excerpts) are archived in [`evidence/`](evidence/) and served at `/api/evidence`.

![Kite Passport: the spending cap](docs/kite-flow.png)

## How it works

```mermaid
flowchart LR
  Q[Question] --> P[plan graph<br/>pick topic, buy or decline]
  P --> K[Kite Passport<br/>capped x402 payment in USDC]
  K -->|within cap| D[Otto AI data]
  K -.->|over cap| R[Refused, no money moves]
  D --> V[Reppo review]
  V --> C[Critiques from Reppo's scores]
  C --> G[review graph<br/>answer from held data only]
  G --> F[Code figure check]
  F --> V2[Reppo scores the revision]
```

- **Pay inside a cap.** Kite Passport holds the limit. Centiv runs `kpass` as local code (there is no public HTTP API), and only the owner can arm live payments.
- **Get judged.** Reppo reviews the excerpt. Code turns its rubric scores and verdict into a critique list. No model writes the critiques.
- **Answer back.** The `review` graph answers each critique using only the paid excerpt, marks it addressed, partly or not, and names a follow-up topic when it needs more data.
- **Check in code.** A figure check drops any number that is not in the paid excerpt. A table counts what changed.

### Reppo, the judge

![Reppo: the independent judge](docs/reppo-flow.png)

### Graph Sharding

![OpenServ graph: Graph Sharding in Centiv](docs/graph-flow.png)

Two OpenServ graphs, created in the [SERV Reasoning console](https://console.openserv.ai/graphs) from the prompts in [`docs/graphs/`](docs/graphs/):

| Graph | Job |
| --- | --- |
| `plan` | Topic agent, then a buy / skip / decline decision |
| `review` (v2) | One parallel run per critique (agent, decision, quote-check script), then a quote-first revised brief with a script that drops unquoted points and sets confidence |

A graph is called with `POST /v1/responses`: its `gr_` id goes in `model` and the task is sent as a JSON string in `instructions`, as in the [OpenServ Graphs guide](https://console.openserv.ai/graphs/docs). Each graph run takes about a minute, so a step that runs out of time (the site has a 60 second limit per request) falls back to a direct SERV call, and the trace in the UI says which path ran. Code: [`src/lib/server/graphs.ts`](src/lib/server/graphs.ts). Payments are not a graph.

## Honest labels

Every run, receipt and audit row carries one badge:

| Badge | Meaning | Where |
| --- | --- | --- |
| **Live · real payment** | A real x402 payment through an owner-approved Kite Passport session | Owner-only, local (`/api/live`). Never on the public site |
| **Replay · real on-chain run** | A replay of a real run, with real Basescan receipts. Spends nothing | The receipts section, `/app?demo=1`, the audit trail |
| **Simulated · no funds move** | A stand-in that never pretends to be a real payment. Receipts start with `sim_` and are never linked | Leftover local catalogue paths |

The public site never spends money. The review loop spends none either. Otto AI's reports are Otto's claims, not facts Centiv has verified, and a Reppo verdict is feedback, not proof.

## Run it

```bash
cp .env.example .env.local   # optional keys
npm install
npm run dev                  # http://localhost:3000
npm run build && npm start
```

Without keys the app runs in explicit simulated mode. With `SERV_API_KEY` and `REPPO_API_KEY` set, the review loop on the landing page runs live (each review uses Reppo credits).

### Live payments (owner only, local)

`/api/live` refuses unless every gate passes: not on Vercel, `CENTIV_LIVE_TOKEN` of 24+ characters sent as a bearer token, `CENTIV_LIVE_SESSION_ID` naming a passkey-approved session, a `localhost` request, `kpass` installed, the quote within `CENTIV_LIVE_MAX_PER_CALL_USDC` and the total within `CENTIV_LIVE_MAX_TOTAL_USDC`, and a rate limit of one call every 3 seconds. Centiv runs `kpass session execute --session-id … --no-browser` and never passes `--use-allowance`. Keep the Kite balance small.

Create and approve a capped session with the `kpass` CLI ([reference](https://docs.gokite.ai/reference/kpass-cli)), approve it with your passkey, then:

```bash
export CENTIV_LIVE_TOKEN=$(openssl rand -hex 16)
export CENTIV_LIVE_SESSION_ID=agent_session_…
npm run build && npm start     # http://localhost:3000/app
```

## Environment variables

See [`.env.example`](.env.example). **Never commit secrets.**

| Variable | Purpose |
| --- | --- |
| `SERV_API_KEY` | SERV Reasoning ([docs](https://docs.openserv.ai/serv-reasoning/api), [console](https://console.openserv.ai/)) |
| `SERV_MODEL` | Optional model id for direct calls |
| `CENTIV_GRAPH_PLAN` / `CENTIV_GRAPH_REVIEW_V2` | OpenServ graph ids (`gr_…`). Unset means direct SERV calls |
| `CENTIV_GRAPHS` | Set to `0` to switch graphs off without removing the ids |
| `REPPO_API_KEY` | Reppo Evaluation API ([agents.md](https://eval.reppo.xyz/agents.md)). Reviews are public, so never send private data |
| `CENTIV_REVIEW_DAILY_MAX` | Reppo reviews a day from the public site (default 20) |
| `CENTIV_LIVE_TOKEN`, `CENTIV_LIVE_SESSION_ID` | Arm owner-only live payments locally. Never set on Vercel |
| `CENTIV_LIVE_MAX_PER_CALL_USDC` / `_MAX_TOTAL_USDC` / `_MAX_SESSION_USDC` | Centiv's own live limits (defaults 0.01 / 0.05 / 0.10) |
| `X402_DATA_URL`, `X402_FUNDING_PRICE_USDC`, `X402_PAY_TO` | Optional x402 data source settings |
| `KITE_NETWORK`, `KPASS_BIN` | Network hint and `kpass` location |

## Routes

| Route | What it does |
| --- | --- |
| `/` | Landing: receipts, then the review loop |
| `/app?demo=1` | Autoplay replay of a recorded run. No money moves |
| `/app?ask=1` | Workspace without autoplay |
| `GET /api/status` | Engine mode, integrations, replay evidence, live gate |
| `GET\|POST /api/review` | Reppo review, graph revision and re-review of a paid excerpt (consent required, no payment) |
| `GET /api/evidence` | Sanitised evidence of the recorded runs |
| `GET\|POST /api/live` | Owner-only live payment. Disabled on Vercel |

## Structure

```
src/lib/server/graphs.ts      Graph Sharding client (/v1/responses, direct fallback)
src/lib/server/review.ts      critique loop: critiques, revision, figure check, what changed
src/lib/server/reppo.ts       Reppo Evaluation API client
src/lib/server/serv.ts        SERV Reasoning spend / skip / decline
src/lib/server/live.ts        owner-gated live payments via kpass (local only)
src/lib/server/passport.ts    session + mid-task cap enforcement
src/data/                     recorded run evidence (JSON)
src/components/Landing.tsx    landing page
src/components/ReviewLoop.tsx the review loop UI
docs/graphs/                  the two graph prompts
evidence/                     archived on-chain evidence
```

## Docs used

[Hackathon](https://www.openserv.ai/hackathon-2) · [SERV Reasoning](https://docs.openserv.ai/serv-reasoning/api) · [Kite Passport](https://docs.gokite.ai/passport) · [Reppo Evaluation](https://docs.reppo.ai/concepts/evaluation-api)

Released under the [MIT License](LICENSE).
