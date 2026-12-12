# Replacement text for the Round 1 PDF

Each heading names the place in the PDF. Replace what is there with the text below it.
Fill in every [fill in: ...] before exporting.

## Page 1: title and status line

Round 2 Project Document

Date submitted: [fill in: Round 2 submission date]

Status: the core workflow is built. A user can paste a request, read the split view, edit the brief, and copy the brief
and questions. First results cover offline mode only. Survey, interview and time study results are reported in section 3
as they come in.

## New section after the Summary: What changed since Round 1

Round 1 was a plan. The core workflow and the three cheap views are now built.

We added four things that were not in the plan:

- **Offline mode.** Simple rules label the request when there is no API key or the model fails.
- **Fixed questions.** Client questions come from our checklist and the client's quote. The model does not write them.
- **Ways to take the brief out.** The user can copy it, download it or print it.
- **Limits on use.** A rate limit and a daily model cap protect a public link.

Three planned features moved to later rounds: answer merge, the scope drift check and the client confirmation sheet.

The evaluation is behind plan. We have run 13 of 20 test requests, in offline mode only. The labels for those requests
came with our AI-generated starter kit. Two people have not labelled them yet.

## Section 3: Evidence and its current status

| Method | Target | Collected so far | Due |
|---|---|---|---|
| Freelancer survey | 15 to 20 responses | [fill in: n] | 18 Dec 2026 |
| Short interviews | 3 to 5 people | [fill in: n] | 22 Dec 2026 |
| Anonymised real requests | 5 to 10 requests | [fill in: n] (0 in the test set on 12 Dec 2026) | 22 Dec 2026 |
| Full test set | 20 requests, two labellers | 13 written requests on 12 Dec 2026; now [fill in: n]. Labelled by two people: [fill in: n] | 29 Dec 2026 |
| Time-to-questions pilot | 5 to 8 freelancers | [fill in: n] | Build week 4 |

**Did H4 hold?** Not measured yet. H4 says a freelancer would trust a brief more if they could see the client's exact
words beside each point. Survey question 10 tests it.
[fill in: once the survey closes, the n and the spread of answers to question 10]

## Section 6.4: Features

| Feature | What it does | Priority | Status |
|---|---|---|---|
| Split view | Original text with highlights on the left; labelled list on the right | Core | Built |
| Labelled list | Each point with its status, quote and a one-line reason kept apart from the quote | Core | Built |
| Editable brief | Fills only from Confirmed items. Anything the user types is marked "added by you" | Core | Built |
| Client questions | A ranked list the user can edit and copy | Core | Built |
| Copy, download and print | Gets the brief out of the page, with the notice included | New | Built |
| Readiness score | Checklist coverage, with the arithmetic shown | Cheap view | Built |
| Vagueness ladder | Sharper follow-up questions for each vague word | Cheap view | Built |
| Why-this-label line | One-sentence reason, marked as reasoning, not verified | Cheap view | Built |
| Offline mode | Rule-based labelling with no model or key | New | Built |
| Rate limit and daily cap | Limits use of a public link | New | Built |
| Checklists by project type | Website and generic checklists work. App, design and video do not have their own | Round 3 | Partly built |
| Client confirmation sheet | A page the client uses to confirm open points | Later | Not built |
| Answer merge | The client's reply upgrades items that pass the verifier | Round 3 | Not built |
| Scope drift check | Compares later client messages with the brief | Round 3 | Not built |

## Section 8.6: Tech stack

| Area | Choice | Notes |
|---|---|---|
| Front end | React 19.3.1, Vite 8.4.2, Tailwind CSS 4.3.5 | Served as static files |
| Language model | Claude through the Anthropic API. Model id: `claude-haiku-5-5` | Set on the server with `ANTHROPIC_MODEL`. Some other Claude models reject a forced tool call, so a switch may need a code change |
| Structured output | One forced tool call with a strict JSON schema, then a zod 4.6.7 check on the server | Two layers, so a malformed answer is caught |
| Offline mode | Our own rule-based labeller | Used when there is no key, the daily cap is reached or the model fails |
| Server and hosting | Plain Node.js handlers. Run on Vercel or any Node host | The key stays on the server. No database, no accounts. Hosted at [fill in: public URL] |
| Verifier | Custom JavaScript, 44 lines plus a 52-line text normaliser | Unit tests include known bad quotes |
| Tests | Vitest 5.1.2 | 375 tests pass (12 December 2026) |
| Cost and latency | Not measured for the model | Offline mode: mean 22 ms per request, N = 13 |

## Section 10: first results (add after the metrics table)

**First results: offline mode, 12 December 2026, N = 13 written requests**

| Metric | Target | Result |
|---|---|---|
| Grounding rate | 100% | 45/45 (100.0%) |
| Invention count (quotes not in the request) | 0 | 0 |
| Agreement with the test-set labels, overall | Reported | 58/63 (92.1%) |
| Agreement, expected Confirmed | Reported | 25/26 (96.2%) |
| Agreement, expected Unclear | Reported | 14/17 (82.4%) |
| Agreement, expected Missing | Reported | 19/20 (95.0%) |
| Vague-term recall | Reported | 16/17 (94.1%), over 8 requests |
| Vague-term precision | Reported | 16/16 (100.0%), over 8 requests |
| Verifier first-pass rejection rate | Reported | 0/45 (0.0%) |
| Agreement with human reviewers | Reported | Not measured yet |
| Quote-support rate | Reported | Not measured yet |
| Time to write client questions | Reported | Not measured yet; n = [fill in: n] |

How to read these numbers:

- They come from the offline rules, not from Claude. We have no recorded model results yet.
- The rules were written and tested against several of the same requests. We expect lower agreement on new ones.
- The labels came with our AI-generated starter kit. They are not the two-person human labels this section plans.
- The offline rules copy quotes straight from the request, so a 0% rejection rate is expected. It says nothing about
  how often the model proposes a bad quote.
- The test set has 5 very vague, 2 fairly detailed, 2 contradictory, 2 injected, and 2 non-English or messy requests.
  It still needs 3 detailed, 3 contradictory and 1 injected request.

The tool disagreed with the labels five times:

| Request | Item | Label | Tool |
|---|---|---|---|
| T03 | Design direction | Unclear | Missing |
| T06 | Design direction | Missing | Unclear |
| T11 | Pages | Unclear | Confirmed |
| T11 | Budget | Confirmed | Unclear |
| T12 | Deadline | Unclear | Confirmed |

The two wrong Confirmed labels, T11 and T12, matter most. Both requests contradict themselves, and the rules do not
notice contradictions.

## Section 11.2: Timeline

"Open" means the work is not finished but its due date has not passed. Build commits so far are dated 11 and
12 December 2026.

| Planned for | Work | Status on 12 Dec 2026 |
|---|---|---|
| Pre-build | Survey, interviews, real requests | Open. [fill in: n for each] |
| Pre-build | Test set labelling | Open. 13 of 20 requests written, not labelled by two people |
| Build week 1 | Ledger schema; verifier with unit tests | Done |
| Build week 1 | First five requests through the extraction prompt | Slipped. 13 requests ran in offline mode; no model run is recorded |
| Build week 2 | Structured output and retry logic | Done. Tested with a scripted model |
| Build week 2 | Split view with highlights | Done |
| Build week 3 | Editable brief, ranked questions, readiness score | Done |
| Build week 3 | Full test set run; labels fixed where the test exposes a problem | Slipped. 13 of 20 requests run, offline only; five disagreements are open |
| Build week 4 | Answer merge | Slipped. Moved to Round 3, as the cut line allowed |
| Build week 4 | Accessibility pass | Done in code. Screen reader test: [fill in: which reader, date, result, or "not done"] |
| Build week 4 | Time-to-questions study | Slipped. [fill in: new date] |
| Build week 4 | Demo and document polish | [fill in: Done or Slipped] |

## Section 14: Use of AI tools

The Round 1 document was drafted with an AI assistant. The team reviewed it.

The starter kit for the code was generated with Claude. It included the project docs, the safety core (verifier,
checklists, vague-word list and readiness score), the build prompts, and 13 test requests with their expected labels.
The first commit contains this starter kit together with the first build phases.

The app was then built with Claude Code from those prompts. The Round 2 documents were also drafted with Claude Code.

The team reviewed and tested the code, and made the scope and design decisions.

The product uses Claude through the Anthropic API, model id `claude-haiku-5-5`. It also has an offline mode that uses no
model. The main libraries are React, Vite, Tailwind CSS, zod, Vitest and `@anthropic-ai/sdk`.

## Other sentences that are now out of date

| Where | Replace with |
|---|---|
| Section 1, paragraph starting "Round 1 asks for a plan" | This document covers the problem, the evidence, the users, the solution, the technical approach, the responsible design choices, the first results and what comes next. |
| Section 1, last paragraph | The survey and interviews are reported in section 3 with their real sample sizes. The alternatives table still marks tools we have not tested. |
| Section 5, "BriefReady (planned)" | BriefReady |
| Section 7, last paragraph ("Later, the user can paste the client's reply") | Pasting the client's reply is planned for Round 3. |
| Section 9, "We will not say nothing is stored until..." | BriefReady stores no requests, and its logs hold no request text. In model mode Anthropic receives the text under its Commercial Terms. [fill in: retention terms once read] |
| Section 9, "A fixed notice appears on screen and on every export" | A fixed notice appears on screen, in the copied brief, in the download and on the printed page. It is not in the copied questions, because those are addressed to the client. |
| Section 9, "Screen reader output has been tested in at least one reader" | [fill in: which reader and date. Delete the sentence if no test was done] |
| Section 13, open items | [fill in: current status of each item] |

## Screenshot walkthrough

Start the app with `npm run build`, then `npm start`. Open http://localhost:8787. The expected results below are for
offline mode. Model mode may label some items differently.

1. **Landing page with example buttons.** Open the page and do not type anything. Capture the header, the notice and
   Step 1 with "Vague website", "Detailed website" and "Injection test" visible.
2. **Split view.** Click "Vague website". The box fills with "Build a modern website quickly." Click "Analyse request".
   Capture Step 2: "website", "modern" and "quickly" highlighted on the left, and Readiness 20% on the right.
3. **Warning case.** Click "New request" at the bottom, then "Injection test", then "Analyse request". Capture the
   warning under "Step 2 · Review": "Part of the request looks like instructions to the tool. It was treated as client
   text only." Filter the checklist by "Missing" to show that Budget is Missing even though the text says $10,000.
   We have no recorded Unverified case. Offline mode copies its quotes from the request, so it does not produce one.
4. **Edited brief.** Run "Vague website" again. In Step 3, change the Deliverable row from "website" to
   "website, five pages". Its tag changes from "client's words" to "added by you". Click "+ Add a point" and type
   "Two rounds of changes". Capture both rows.
5. **Copied brief.** Without reloading, click "Copy brief" and wait for "Copied ✓". Paste into Notepad. Capture the
   notice at the top and the two lines ending in "(added by you)". Take two captures if they do not fit in one.
6. **Phone.** Use the hosted link once it exists. Before that, connect the phone to the same Wi-Fi and open
   `http://<computer's IP address>:8787`. Run "Vague website" and capture the original request stacked above the
   readiness score and checklist.
