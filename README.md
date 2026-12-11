# BriefReady (Round 2 starter kit)

Turn a vague client request into a draft brief where every line traces back to what the client said.
Team hackmeduo: KA Abhinav, Shreya Chandel.

Paste a request such as "Build a modern website quickly." BriefReady returns: the original request with
quoted phrases highlighted, a checklist where each item is **Confirmed**, **Unclear**, **Missing** or
**Unverified**, a readiness score, an editable draft brief, and ranked questions to send to the client.
Rule: **no quote, no claim**. Every Confirmed/Unclear item carries an exact quote that a verifier has found
in the original text.

Status: **starter kit**. The safety core (normaliser, verifier, checklists, vague-word ladder, readiness score)
is implemented and tested (25 tests). The rest is built phase by phase with `prompts/CLAUDE_CODE_PROMPTS.md`.

## Quick start
```bash
npm install
cp .env.example .env         # keep LLM_PROVIDER=fake to start (no key needed)
npm test                     # 25 passed
npm run dev                  # web http://localhost:5173 · API http://localhost:8787
```
Full instructions: [docs/SETUP.md](docs/SETUP.md).

## Documents
| File | What it covers |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Rules Claude Code follows in this repo |
| [docs/PRD.md](docs/PRD.md) | Workflow, status rules, features, worked example |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, model call, API contract, verifier + retry |
| [docs/DESIGN.md](docs/DESIGN.md) | Screen layout, status visuals, highlight rules, copy format |
| [docs/SECURITY.md](docs/SECURITY.md) | Injection, privacy, over-trust, accessibility controls |
| [docs/TESTING.md](docs/TESTING.md) | Test layers, acceptance tests, manual QA |
| [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) | Phases P0–P10 with exit checks |
| [docs/SETUP.md](docs/SETUP.md) | Install, run, git, Claude Code |
| [docs/ROUND2_SUBMISSION.md](docs/ROUND2_SUBMISSION.md) | Submission template (filled in P9) |
| [prompts/CLAUDE_CODE_PROMPTS.md](prompts/CLAUDE_CODE_PROMPTS.md) | Ready prompts per phase |
| [evals/testset.csv](evals/testset.csv) | Seed test set (13 written requests, to grow to 20) |

## Layout
```
lib/        shared logic: normalise, verifier, checklists, vague terms, readiness (+ later: input, schema,
            questions, brief, extract/, pipeline)
api/        serverless-style handlers (plain Node req/res) — P4
server/     local Node server: /api/* + static web/dist
web/        React + Vite + Tailwind app
evals/      test set and (P8) eval runner
prompts/    Claude Code prompts
docs/       project documents
```
