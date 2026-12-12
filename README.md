# BriefReady

BriefReady turns a vague client request into a draft brief. You paste a message such as "Build a modern website
quickly." It marks each checklist item as **Confirmed**, **Unclear**, **Missing** or **Unverified**, and shows the
client's exact words for every Confirmed or Unclear item. You can then edit the brief, copy it, and copy a ranked list
of questions for the client. The rule is **no quote, no claim**: if a quote is not in the original text, it is never
shown as the client's words.

Team hackmeduo: KA Abhinav, Shreya Chandel.

**Hosted link:** [fill in: public URL]

## Setup

You need Node.js 22.12 or newer. No API key is needed for offline mode.

```bash
npm install
cp .env.example .env
```

To use Claude instead of the offline rules, edit `.env`: set `LLM_PROVIDER=anthropic` and add your
`ANTHROPIC_API_KEY`. The model is set by `ANTHROPIC_MODEL`. Never commit `.env`.

## Run

Build and run the app at http://localhost:8787:

```bash
npm run build
npm start
```

Other commands:

| Command | What it does |
|---|---|
| `npm run dev` | Development mode: page on http://localhost:5173, API on http://localhost:8787 |
| `npm test` | Runs the tests (375 passed). No network or key needed |
| `node evals/run_eval.js --provider fake` | Runs the test set in offline mode and rewrites `evals/LATEST_RESULTS_fake.md` |
| `node evals/run_eval.js --provider anthropic` | Runs the test set with Claude. Needs a key and costs money |

## Documents

| File | What it covers |
|---|---|
| [docs/ROUND2_SUBMISSION.md](docs/ROUND2_SUBMISSION.md) | Round 2 submission: features, results, changes, next steps, disclosure |
| [docs/ROUND1_UPDATES.md](docs/ROUND1_UPDATES.md) | Replacement text for the Round 1 PDF, and the screenshot list |
| [docs/PRD.md](docs/PRD.md) | Workflow, status rules and features |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, model call, API, verifier and retry |
| [docs/CHANGES_FROM_PLAN.md](docs/CHANGES_FROM_PLAN.md) | Decisions made during the build |
| [docs/DESIGN.md](docs/DESIGN.md) | Screen layout, status styles and copy format |
| [docs/SECURITY.md](docs/SECURITY.md) | Prompt injection, privacy and accessibility controls |
| [docs/TESTING.md](docs/TESTING.md) | Test layers, acceptance tests and manual checks |
| [docs/SETUP.md](docs/SETUP.md) | Longer setup notes |
| [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) | Build phases |
| [evals/LATEST_RESULTS_fake.md](evals/LATEST_RESULTS_fake.md) | Latest offline-mode results |
| [prompts/CLAUDE_CODE_PROMPTS.md](prompts/CLAUDE_CODE_PROMPTS.md) | Prompts used to build the app |

## Layout

```
lib/        shared logic: verifier, checklists, labelling, questions, brief
api/        request handlers (local server and Vercel)
server/     local Node server: /api/* and the built page
web/        React app
evals/      test set, evaluation runner and results
scripts/    optional live check against the Anthropic API
prompts/    Claude Code prompts
docs/       project documents
```
