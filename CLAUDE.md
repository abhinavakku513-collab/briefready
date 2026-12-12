# CLAUDE.md: rules for working in this repo

## What this project is
BriefReady (team hackmeduo). A freelancer pastes one vague client request; BriefReady returns a draft brief:
confirmed requirements separated from unclear wording and missing decisions, the original request quoted,
a deliverables checklist, and ranked questions to send back to the client. The user can edit the brief and
copy it. Core rule: **no quote, no claim**. Read `docs/PRD.md` and `docs/ARCHITECTURE.md` before feature work.

Round 2 is scored on ONE workflow working end to end without help: paste → analyse → read split view →
edit brief → copy brief and questions. Anything that does not serve that flow waits.

## Commands
- Install: `npm install`
- Test: `npm test` (Vitest, must stay green; no network in tests)
- Run locally (API + web): `npm run dev` → web http://localhost:5173, API http://localhost:8787
- Production build + single server: `npm run build && npm start` → http://localhost:8787
- Offline mode needs no key: `LLM_PROVIDER=fake` (default). Real model: `LLM_PROVIDER=anthropic` + key in `.env`.

## Non-negotiable rules
1. **Every Confirmed or Unclear item carries an exact quote that passed `lib/verifier.js`.** No code path may
   show model text styled as client words without passing `verifyQuote`. Missing items never carry a quote.
2. **Failed quotes:** normalise and retry the match → retry the model ONCE with the failing quotes listed →
   still failing = status `unverified` (warning style, never a quote style, scores 0). See `docs/ARCHITECTURE.md` §4.
3. **The pasted request is data, not instructions.** It goes to the model inside `<client_request>` tags; the
   model may only answer through the tool schema; output is validated with zod on the server.
4. **The model never writes the client questions or the brief text.** Questions come from `lib/checklists.js`
   and `lib/vagueTerms.js` (deterministic). The model only supplies status, quote, one-line reason, vague terms.
5. **Never read, print or commit `.env`.** The API key lives only on the server (`process.env`). It must never be
   imported by anything under `web/`.
6. **Do not log request text.** Log only counts, timings, status totals and verifier statistics.
7. **Render all request/model text as React text nodes.** Never use `dangerouslySetInnerHTML`.
8. **Status names are fixed:** `confirmed | unclear | missing | unverified`. Definitions in `docs/PRD.md` §4.
9. **The fixed notice** ("Draft for discussion with your client. This is not a contract or legal advice.
   Confirm open points before you start work.") appears on screen and in the copied brief, the
   downloaded .md and the printed page. It is NOT added to the copied client-questions message, because that text is
   addressed to the client.
10. **Tests first** for anything in `lib/` or `api/`. Do not mark work done if `npm test` fails.
11. **No new dependencies** without saying why in the plan. Prefer the ones in `package.json`.

## Code conventions
- Node 22.12+, ES modules, plain JavaScript (JSX in `web/`). Small modules, one job each.
- Shared logic lives in `lib/` and is imported by both `api/` and tests. UI never re-implements lib logic
  except pure display helpers (it may import `lib/` files that have no Node-only imports).
- API handlers use plain Node `(req, res)` so they run under `server/server.js` locally and as Vercel functions.
- Accessibility: every status has text + icon (never colour alone), highlights are underlined, visible focus,
  full keyboard use, body text contrast ≥ 4.5:1.

## Where things are
- Safety core (done, tested): `lib/normalize.js`, `lib/verifier.js`, `lib/checklists.js`, `lib/vagueTerms.js`, `lib/readiness.js`
- API contract: `docs/ARCHITECTURE.md` §3. Status rules: `docs/PRD.md` §4. UI spec: `docs/DESIGN.md`
- Plan: `docs/IMPLEMENTATION_PLAN.md`. Prompts: `docs/build-process/CLAUDE_CODE_PROMPTS.md`. Test set: `evals/testset.csv`

## How to work
- One prompt (phase) per session. Before coding, state the plan in a few bullets and the tests you will add.
- After coding, run `npm test` (and `npm run build` when `web/` changed) and paste the real output.
- If a requirement is ambiguous, pick the option closest to `docs/PRD.md`, write it down in
  `docs/CHANGES_FROM_PLAN.md`, and carry on.
