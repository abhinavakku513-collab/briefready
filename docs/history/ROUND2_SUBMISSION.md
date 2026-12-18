# BriefReady: Round 2 submission

Team hackmeduo: KA Abhinav, Shreya Chandel.

BriefReady turns one vague client request into a draft brief. Every confirmed or unclear point shows the client's
exact words. Anything the client did not say is marked Missing, not guessed.

**The public build uses no AI model.** It labels requests with fixed rules (offline mode). The model path, which uses
Claude, is built and unit-tested with a scripted model. It has not been run against the real API.

## 1. Working project link

Hosted: <https://briefready-one-sooty.vercel.app/>

Mode of the hosted link: offline mode, rule-based, with no AI model. We checked this on 12 December 2026.

To try it, open the link, click "Vague website", then "Analyse request". No login is needed.

Run it locally (Node.js 22.12 or newer; no API key needed):

```bash
npm install
cp .env.example .env
npm run build
npm start
```

Open http://localhost:8787 and follow the same steps.
For development, run `npm run dev` and open http://localhost:5173.

## 2. Source-code repository

<https://github.com/abhinavakku513-collab/briefready>

## 3. Updated project PDF

Updated PDF: hackmeduo Round 2.pdf (link in the submission form)

The replacement text for each changed section, and the screenshot list, are in
[ROUND1_UPDATES.md](ROUND1_UPDATES.md).

## 4. Completed features

**Core**
- Paste screen: word counter, 3,000-word limit, privacy hint and three example buttons.
- Split view: the original request with highlights on the left, the checklist on the right.
- Labelled list: each item has a status, the client's exact quote and a one-line reason. It can be filtered by status.
- "Show in request": jumps from an item to its words in the original text.
- Editable brief: filled only from Confirmed items. Anything the user changes or adds is marked "added by you".
- Client questions: ranked, with the top five under "Send first". Each can be edited or left out, then copied as one message.
- Copy brief, download it as a `.md` file, or print it. The fixed "not a contract" notice is in all three.

**Cheap views**
- Readiness score, with the arithmetic shown.
- Vagueness ladder: sharper questions for each vague word.
- Why-this-label line, marked "rule-based reason, not verified" in the public build. In the model path it says "model
  reasoning, not verified".

**Bonus: voice dictation**
- A "Dictate" button fills the request box by voice, in Indian, US or UK English. The user checks the text, then
  analyses it as usual. Quotes are checked against the final text in the box.
- The button is hidden when the browser has no speech recognition. A short note is shown instead.
- Voice input uses the browser's built-in speech recognition. In Chrome the audio goes to Google's speech service, not
  to our server. BriefReady never receives or stores audio.
- The button is on the hosted link. We tested voice input in desktop Chrome with a real microphone, and it worked. It is
  not available in Safari on iPhone, where the keyboard's own microphone button can be used instead, and we have not
  tested Edge or Android Chrome.

**Reliability, in the public build**
- Verifier: a quote must be found in the request, or it is not shown as the client's words.
- The browser checks each quote against the request again before showing it.
- Rate limit: 20 requests per 10 minutes per visitor.
- Input caps: 3,000 words and 100 KB per request.
- The page shows an "Offline mode" badge and the line "Offline mode: rule-based labelling, no AI model."

**Reliability, in the model path** (built and unit-tested, not run against the real API)
- One retry for failed quotes. If a quote fails again, the item becomes Unverified and shows a warning.
- Schema check: the server validates the model's answer with zod.
- Forced tool call: the model can only answer through one fixed tool.
- Offline fallback: rule-based labelling takes over when there is no key, the daily cap is reached or the model call
  fails. The user sees a warning or an "Offline mode" badge.
- Daily cap: 300 model analyses per day.
- The API key stays on the server. No file under `web/` reads it, and it is not in the built page.

The rate limit and daily cap are counted in memory, separately on each server instance. They stop casual abuse, not a
determined attacker.

**Not yet done**
- Any run of the model path against the real API, including an evaluation. All results so far are from offline mode.
- The full 20-request test set. It has 13 written requests and 2 real requests.
- Labels made by two people (see "First results" in section 5).
- Survey, interviews and time study results.
- Answer merge, scope drift check and client confirmation sheet.

## 5. Technology and implementation details

| Area | Choice |
|---|---|
| Front end | React 19.3.1, Vite 8.4.2, Tailwind CSS 4.3.5 |
| Server | Plain Node.js handlers. The same code runs under our local Node server and as Vercel functions |
| Labelling in the public build | Our own rule-based labeller (offline mode), no AI model |
| Model path (built, not run against the real API) | Claude through the Anthropic API, model id `claude-haiku-5-5` (set in `.env.example`) |
| Model client | `@anthropic-ai/sdk` 1.20.0 |
| Schema check | zod 4.6.7 |
| Voice input | The browser's Web Speech API. No library and no server code |
| Tests | Vitest 5.1.2 |
| Storage | None. No database and no accounts |

**Request flow**

```
Browser: paste text, click "Analyse request"
  -> POST /api/analyze
  -> rate limit, size, word and language checks
  -> choose the website or generic checklist
  -> label each item (offline rules in the public build; Claude in the model path)
  -> check the answer against the schema
  -> verify every quote; retry once; otherwise mark Unverified
  -> build the questions and readiness score with fixed rules
Browser: check quotes again, then show the split view, brief and questions
```

**Verifier rules**
- The request and the quote are both normalised: lower case, single spaces, plain quote marks and dashes.
- The quote must then appear inside the request. A paraphrase fails.
- A match returns its position, so the page shows and highlights the client's original characters.
- Missing items never carry a quote. Unverified items score 0.

**Prompt-injection controls**
- In the model path, the request is sent inside `<client_request>` tags, and the model is told it is data. A closing tag typed inside the
  request is escaped.
- The model fills in only the status, quote, reason and vague words. Our code writes the questions and the brief.
- Invented quotes fail the verifier.
- Text that looks like instructions to the tool triggers a warning on screen.
- These controls lower the risk. They do not remove it.

**Privacy**
- Requests are not stored. Server logs hold counts, timings and statuses, not request text.
- In model mode the text goes to Anthropic. The page footer says so and links Anthropic's Commercial Terms.
- In offline mode, which the public build uses, the text goes only to our server.
- Voice input uses the browser's built-in speech recognition. In Chrome the audio goes to Google's speech service, not
  to our server. BriefReady never receives or stores audio.
- The page asks users to remove names and contact details before pasting.

**Accessibility**
- Every status has an icon and a word. Highlights differ by underline style as well as colour.
- All controls are standard buttons, checkboxes, menus and text fields, with a visible focus outline. Results are announced to
  screen readers.
- We calculated the contrast of 17 text and background colour pairs. The lowest is 4.77:1, for the placeholder text.
- Screen reader test: Not done.

**Hosting**
- The public build runs on Vercel, in offline mode. Any Node host also works with `npm run build` and `npm start`.
- The steps and the post-deploy check are in [DEPLOY.md](../engineering/DEPLOY.md).
- The host needs `LLM_PROVIDER`, `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` for model mode.

**Tests**
- `npm test` on 13 December 2026: 484 passed in 28 files.
- They cover the verifier, pipeline, API, evaluation scoring and page components. They use no network, and the model is
  replaced by a scripted one. There are no automated browser tests.

**First results, offline mode only** (13 December 2026, N = 15: 13 written requests and 2 real requests)

| Measure | Result |
|---|---|
| Quotes found in the request | 50/50 (100.0%) |
| Invented quotes | 0 |
| Agreement with the expected labels, all 15 rows | 71/79 (89.9%) |
| Agreement, 13 written starter rows | 58/63 (92.1%) |
| Agreement, 2 real rows | 13/16 (81.3%) |
| Project type detected correctly | 1 of 2 (the rows that record the expected checklist) |
| Vague words found (recall) | 16/17 (94.1%) |
| Flagged words that were correct (precision) | 16/16 (100.0%) |

How to read them:
- They describe the rules, not the model.
- The offline rules were tuned on the 13 starter requests but not on the 2 real ones. Two real requests are too few to
  show how the tool does on real client messages.
- The expected labels for the two real requests were set by one person (KA Abhinav), starting from a draft suggested
  with AI help. The labels for the 13 starter requests came with the starter kit and have not been independently
  reviewed.
- The real rows exposed a project-type detection problem. T22 asks for CRM hosting, but it mentions the client's current
  website, so the tool used the website checklist. That checklist has no Scope or Inputs item, so both count as
  disagreements. Fixing this is part of Round 3 improvement 2 (section 7).
- T22's deliverable was marked Confirmed from the quote "website", even though the job is CRM hosting: right status,
  wrong job. It still counts as an agreement, because agreement compares statuses only.

The full report is [LATEST_RESULTS_fake.md](../../evals/results/LATEST_RESULTS_fake.md).

## 6. Changes from the Round 1 plan

| Promised in Round 1 | What shipped | Why |
|---|---|---|
| A language model labels every request | Offline rules label requests in the public build. The model path is built and unit-tested, but not run against the real API | The page works with no key and no cost |
| A ranked list of questions | Questions built from fixed checklist text and the client's quote, not written by the model | Nothing can be invented in a message sent to the client |
| A brief the user can edit and questions they can copy | Copy, download as `.md`, and print for the brief; copy for the questions | Users need to get the brief out of the page |
| Serverless function on Vercel | Hosted on Vercel. The same handlers also run on a local Node server | Anyone can run the full app without a Vercel account |
| No limit on use | Rate limit and daily model cap | The link is public, and each call would cost money if the model were turned on |
| One retry when a quote fails | One retry, 20 seconds per call, and no extra retries by the SDK | Two slow calls still finish inside the 60-second host limit |
| The verifier checks quotes on the server | The browser and the copied brief check them again | A mismatch can never appear as the client's words |
| The notice appears on every export | On screen, in the copied brief, the download and the printed page. Not in the copied questions | The questions are addressed to the client |
| Name the provider's retention policy | The footer names Anthropic and links its Commercial Terms. It states no retention period | Not read yet. The footer links Anthropic's Commercial Terms. |
| Measure on 20 requests in build week 3 | 13 written requests and 2 real requests. Offline mode only | The other 5 are not written or collected yet |
| Two people label every request | The expected labels for the two real requests were set by one person (KA Abhinav), starting from a draft suggested with AI help. The labels for the 13 starter requests came with the starter kit and have not been independently reviewed. | Not done. |
| Answer merge in build week 4 | Moved to Round 3 | It was second on our Round 1 cut list. The core flow came first |

Smaller decisions are recorded in [CHANGES_FROM_PLAN.md](CHANGES_FROM_PLAN.md).

**Still planned from Round 1**

| Item | Collected so far |
|---|---|
| Survey (target 15 to 20) | Not done. |
| Interviews (target 3 to 5) | Not done. |
| Test set (target 20) | 13 written requests and 2 real requests |
| Two-person labelling | Not recorded. No agreement between labellers has been measured |
| Time study (target 5 to 8 freelancers) | Not started. |
| Model evaluation | Not run. The model path has not been run against the real API |

## 7. Three major improvements for Round 3

### 1. Answer merge with a diff
- **Problem:** After the client replies, the brief is out of date and the freelancer has to read everything again.
- **Behaviour:** The user pastes the reply. It goes through the same verifier. Items that now have a verified quote move
  to Confirmed. A diff shows the old status, the new status and the new quote.
- **Test:** For the reply "The deadline is 14 March", Deadline moves from Unclear to Confirmed, the new quote verifies
  against the reply, and the diff lists it. A reply with an unrelated sentence changes nothing.

### 2. Checklists for more project types
- **Problem:** We have only a website checklist and a short generic one. An app, logo or video request gets the generic
  one, so the brief never asks about things like platforms. A "web app" request gets the website one and is asked for a
  page list. The Missing items do not fit the work. One of our two real requests (T22) showed this: it asks for CRM
  hosting, but the word "website" was enough to select the website checklist.
- **Behaviour:** BriefReady detects the project type from the job asked for, not from any mention of a website. It uses a
  separate checklist for app, design and video requests.
- **Test:** "We need a mobile app for deliveries" is detected as an app. It asks about platforms (iOS/Android), accounts
  and backend, and does not ask for a page count. T22 is detected as a general project, and its deliverable quote names
  the CRM hosting. The test set gains 5 non-website requests, and agreement is reported
  per type.

### 3. Scope drift check
- **Problem:** After kickoff, clients add things in new messages. The freelancer cannot easily show what was agreed.
- **Behaviour:** The user pastes a later client message. Each new ask is compared with the Confirmed items. It is shown
  as "inside scope", or as a possible change request with the new quote.
- **Test:** With "five pages" confirmed, the message "can you also add a blog and a sixth page" flags the sixth page as
  a possible change request with a verified quote.

**Also on the roadmap:** a client confirmation sheet, and cleaning quoted replies out of pasted email threads.

## 8. Team contributions and disclosure

**Contributions**

We built BriefReady together as a team of two and shared the work equally. We followed the roles from our Round 1
plan.

KA Abhinav: product, research and front end (test set, split view, highlights, editor and the documents).  
Shreya Chandel: back end, model and evaluation (schema, extraction prompt, verifier, retry logic, model integration and metric runs).  
Both of us: testing and checking the final product.

The application was built with an AI assistant (Claude Code) from a starter kit and a series of prompts. The starter
kit, which included the quote verifier, the checklists, the 13 starter test requests and the main build prompts, was
generated with Claude. KA Abhinav ran the prompts one at a time, reviewed and tested each result, set up the
repository and the live deployment on Vercel, and made all commits from his machine, so the history shows one author.
The main build prompts (P0 to P10) are in docs/build-process. The later prompts, for voice input, icons, wording fixes
and the real test requests, are not saved there. The expected labels for the two real requests were set by one person,
starting from a draft suggested with AI help.

**Use of AI**
- The Round 1 document was drafted with an AI assistant.
- The starter kit was generated with Claude. It holds the docs, the safety core (verifier, checklists, vague words,
  readiness score), the prompts, and the 13 test requests with their labels. We have changed one label since.
- The first commit contains the starter kit and the first build phases (P0 to P2) together.
- The app was built with Claude Code from those prompts. They are in
  [CLAUDE_CODE_PROMPTS.md](../build-process/CLAUDE_CODE_PROMPTS.md).
- This document was also drafted with Claude Code.
- KA Abhinav ran the build prompts and reviewed and tested each step. We both checked the final product. The team made
  the scope and design decisions.

**Libraries:** React, Vite, Tailwind CSS, zod, Vitest and `@anthropic-ai/sdk`. `concurrently` runs the two development
servers.

**Model in the product:** none in the public build, which runs on fixed rules. The model path is set up for Claude, model id
`claude-haiku-5-5`. It is built and unit-tested, but it has not been run against the real API.
