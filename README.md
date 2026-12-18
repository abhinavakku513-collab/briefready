# BriefReady

BriefReady turns a vague client request into a draft brief. You paste a message such as "Build a modern website
quickly." It marks each checklist item as **Confirmed**, **Unclear**, **Missing** or **Unverified**, and shows the
client's exact words for every Confirmed or Unclear item. You can then edit the brief, copy it, and copy a ranked list
of questions for the client. The rule is **no quote, no claim**: if a quote is not in the original text, it is never
shown as the client's words.

Team hackmeduo: KA Abhinav, Shreya Chandel.

**Live link:** <https://briefready-one-sooty.vercel.app/>

**No login needed.** Nothing is saved on our server. Your current work is kept in this browser tab only
(sessionStorage), so a refresh does not lose it; closing the tab or clicking "Start over" deletes it.

**Try it:** open the link, click "Vague website", then "Analyse request". No login or key needed.

**No AI model in the public build.** The live link labels requests with fixed rules (offline mode). The code path that
uses Claude is built and unit-tested, but it has not been run against the real API.

## Quick start

### From a fresh clone (offline mode, no key)

You need Node.js 22.12 or newer (`node --version`) and git.

```bash
git clone https://github.com/abhinavakku513-collab/briefready.git
cd briefready
npm install
npm test
npm run dev
```

Then open **http://localhost:5173** in your browser. `npm run dev` starts both the page (port 5173) and the API
(port 8787); stop it with Ctrl+C. If 5173 is already taken, Vite uses the next free port (5174, ...) and prints the
address to open. With no `.env` file the app runs in offline mode: rule-based labelling, no AI model,
no key, no cost.

### What each step of the app does

1. **Paste the client request.** Paste an email or chat message (or click an example). "Analyse request" sends it to
   the server, which labels each checklist item; nothing is stored there.
2. **Review.** Shows each item as Confirmed, Unclear, Missing or Unverified, with the client's exact words underlined in
   the request. You can switch the project type (website, mobile app, branding, restaurant, general).
3. **Draft brief.** Edit the confirmed points, add your own, then copy, download (.md) or print the brief.
   **Client replied?** Paste the client's answer and "Merge reply" fills in open points, only where the reply's exact
   words back them up.
4. **Questions for the client.** A ranked list of questions about what is unclear or missing; tick the ones you want
   and copy them as a message.

"Start over" (under Step 1) clears the request, the brief and everything saved in the tab, after asking you to confirm.

### Known limits

- **Offline mode is rule-based.** The public build uses fixed rules, not an AI model, so labels can be wrong; check
  Unclear and Unverified points. The Claude path is built and unit-tested but has not been run against the real API.
- **Tuned for English.** Other languages show a warning, and labels may be wrong.
- **One request at a time, up to 3,000 words** (request body up to 100 KB). Up to 10 client replies per brief.
- **Requests stop after 15 seconds** with "This is taking too long. Try again." and a Retry button.
- **Rate limit:** 20 requests per 10 minutes per connection for analyse, and the same again for merge. The limit is
  kept per server instance, so it is best-effort on serverless hosts.
- **Nothing is kept after the tab closes.** There are no accounts, no history and no sharing links.
- **Voice input** works only in browsers with speech recognition (Chrome, Edge, Safari) and may send audio to the
  browser's speech service.

### Setup with a key (optional)

You need Node.js 22.12 or newer. No API key is needed for offline mode.

```bash
npm install
cp .env.example .env
```

To use Claude instead of the offline rules, edit `.env`: set `LLM_PROVIDER=anthropic` and add your
`ANTHROPIC_API_KEY`. The model is set by `ANTHROPIC_MODEL`. Never commit `.env`. We have not run this path against the
real API yet.

### Run

Build and run the app at http://localhost:8787:

```bash
npm run build
npm start
```

Other commands:

| Command | What it does |
|---|---|
| `npm run dev` | Development mode: page on http://localhost:5173, API on http://localhost:8787 |
| `npm test` | Runs the tests (841 passed). No network or key needed |
| `node evals/run_eval.js --provider fake` | Runs the test set in offline mode and rewrites `evals/results/LATEST_RESULTS_fake.md` |
| `node evals/run_eval.js --provider anthropic` | Runs the test set with Claude. Needs a key and costs money |

## Results so far

These are offline-mode results from 13 December 2026. The test set has 13 written requests and 2 real requests.

| Rows | Agreement with the expected labels |
|---|---|
| 2 real requests | 13/16 (81.3%) |
| 13 written starter requests | 58/63 (92.1%) |
| All 15 | 71/79 (89.9%) |

- The expected labels for the two real requests were set by one person (KA Abhinav), starting from a draft suggested
  with AI help. The labels for the 13 starter requests came with the starter kit and have not been independently
  reviewed.
- The offline rules were tuned on the 13 starter requests but not on the 2 real ones.
- The real rows exposed a project-type detection problem. One real request (T22) asks for CRM hosting, but the tool used
  the website checklist. It also marked the deliverable Confirmed from the quote "website": right status, wrong job.
  Fixing this is part of Round 3 improvement 2 in [docs/history/ROUND2_SUBMISSION.md](docs/history/ROUND2_SUBMISSION.md).

The full report is [evals/results/LATEST_RESULTS_fake.md](evals/results/LATEST_RESULTS_fake.md).

## Documents

| File | What it covers |
|---|---|
| [docs/history/ROUND2_SUBMISSION.md](docs/history/ROUND2_SUBMISSION.md) | Round 2 submission: features, results, changes, next steps, disclosure |
| [docs/history/ROUND1_UPDATES.md](docs/history/ROUND1_UPDATES.md) | Replacement text for the Round 1 PDF, and the screenshot list |
| [docs/product/PRD.md](docs/product/PRD.md) | Workflow, status rules and features |
| [docs/engineering/ARCHITECTURE.md](docs/engineering/ARCHITECTURE.md) | Components, model call, API, verifier and retry |
| [docs/history/CHANGES_FROM_PLAN.md](docs/history/CHANGES_FROM_PLAN.md) | Decisions made during the build |
| [docs/product/DESIGN.md](docs/product/DESIGN.md) | Screen layout, status styles and copy format |
| [docs/engineering/SECURITY.md](docs/engineering/SECURITY.md) | Prompt injection, privacy and accessibility controls |
| [docs/engineering/TESTING.md](docs/engineering/TESTING.md) | Test layers, acceptance tests and manual checks |
| [docs/engineering/SETUP.md](docs/engineering/SETUP.md) | Longer setup notes |
| [docs/engineering/DEPLOY.md](docs/engineering/DEPLOY.md) | Hosting on Vercel, Render or Railway, and the post-deploy check |
| [docs/history/IMPLEMENTATION_PLAN.md](docs/history/IMPLEMENTATION_PLAN.md) | Build phases |
| [evals/results/LATEST_RESULTS_fake.md](evals/results/LATEST_RESULTS_fake.md) | Latest offline-mode results |
| [docs/build-process/](docs/build-process/README.md) | Prompts used to build the app, phase by phase |

## Layout

```
lib/        shared logic: verifier, checklists, labelling, questions, brief
api/        request handlers (local server and Vercel)
server/     local Node server: /api/* and the built page
web/        React app
evals/      evaluation runner, with data/, results/ and notes/ (see evals/README.md)
scripts/    optional live check against the Anthropic API
docs/       project documents (see docs/README.md); docs/build-process/ holds the Claude Code prompts
```

## How this was built

The team designed BriefReady in Round 1. The core checking logic and the first docs came from an AI-assisted starter kit
made with Claude. The app was then built phase by phase with Claude Code, from the prompts in
[docs/build-process/](docs/build-process/README.md). The team made the scope decisions. KA Abhinav ran the build
prompts and reviewed and tested each step. We both checked the final product. The full disclosure is in section 8 of
[docs/history/ROUND2_SUBMISSION.md](docs/history/ROUND2_SUBMISSION.md).
