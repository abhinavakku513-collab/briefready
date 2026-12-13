# Replacement text for the Round 1 PDF

Each heading names the place in the PDF. Replace what is there with the text below it.

## Page 1: title and status line

Round 2 Project Document

Submitted before the 14 December 2026 deadline

Status: the core workflow is built. A user can paste a request, read the split view, edit the brief, and copy the brief
and questions. The survey, interviews and time study were not done in Round 2.

Live link: https://briefready-one-sooty.vercel.app/

Source code: https://github.com/abhinavakku513-collab/briefready

The public build runs in offline mode: fixed rules label the request, with no AI model. The model path, which uses
Claude, is built and unit-tested, but it has not been run against the real API. First results cover offline mode only.

## New section after the Summary: What changed since Round 1

Round 1 was a plan. The core workflow and the three cheap views are now built.

We added five things that were not in the plan:

- **Offline mode.** Simple rules label the request, with no AI model. The public build runs this way. The model path is
  built and unit-tested, but it has not been run against the real API.
- **Fixed questions.** Client questions come from our checklist and the client's quote. The model does not write them.
- **Ways to take the brief out.** The user can copy it, download it or print it.
- **Limits on use.** A rate limit protects the public link. A daily cap is ready for when the model is turned on.
- **Voice dictation (bonus).** The user can speak the request instead of typing it. Voice input uses the browser's
  built-in speech recognition. In Chrome the audio goes to Google's speech service, not to our server. BriefReady never
  receives or stores audio. It worked in desktop Chrome with a real microphone. It is not available in Safari on iPhone.
  Edge and Android Chrome are not tested.

Three planned features moved to later rounds: answer merge, the scope drift check and the client confirmation sheet.

The evaluation is behind plan. The test set has 13 written requests and 2 real requests. The target is 20. We have run
all 15, in offline mode only. The expected labels for the two real requests were set by one person (KA Abhinav),
starting from a draft suggested with AI help. The labels for the 13 starter requests came with the starter kit and have
not been independently reviewed. Two people have not labelled them yet.

## Section 3: Evidence and its current status

| Method | Target | Collected so far | Due |
|---|---|---|---|
| Freelancer survey | 15 to 20 responses | Not done. | 18 Dec 2026 |
| Short interviews | 3 to 5 people | Not done. | 22 Dec 2026 |
| Anonymised real requests | 5 to 10 requests | 2 real requests (13 Dec 2026) | 22 Dec 2026 |
| Full test set | 20 requests, two labellers | 13 written requests and 2 real requests (13 Dec 2026). No two-person labels recorded | 29 Dec 2026 |
| Time-to-questions pilot | 5 to 8 freelancers | Not started. | Build week 4 |

**Did H4 hold?** Not measured yet. H4 says a freelancer would trust a brief more if they could see the client's exact
words beside each point. Survey question 10 tests it.
Survey: Not done.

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
| Offline mode | Rule-based labelling with no AI model or key | New | Built. The public build uses this |
| Model labelling | Claude labels the request; failed quotes are retried once | Core | Built and unit-tested. Not run against the real API |
| Voice dictation | Fills the request box by voice, using the browser's speech recognition. Hidden when the browser has none | New, bonus | Built. Tested in desktop Chrome only |
| Rate limit and daily cap | Limits use of a public link. The daily cap counts model calls only | New | Built |
| Checklists by project type | Website and generic checklists work. App, design and video do not have their own | Round 3 | Partly built |
| Client confirmation sheet | A page the client uses to confirm open points | Later | Not built |
| Answer merge | The client's reply upgrades items that pass the verifier | Round 3 | Not built |
| Scope drift check | Compares later client messages with the brief | Round 3 | Not built |

## Section 8.6: Tech stack

| Area | Choice | Notes |
|---|---|---|
| Front end | React 19.3.1, Vite 8.4.2, Tailwind CSS 4.3.5 | Served as static files |
| Labelling in the public build | Our own rule-based labeller (offline mode) | No AI model. In the model path it also takes over when there is no key, the daily cap is reached or the model fails |
| Language model | Claude through the Anthropic API. Model id: `claude-haiku-5-5` | Built and unit-tested, not run against the real API. Set on the server with `ANTHROPIC_MODEL`. Some other Claude models reject a forced tool call, so a switch may need a code change |
| Structured output | One forced tool call with a strict JSON schema, then a zod 4.6.7 check on the server | Model path only. Two layers, so a malformed answer is caught |
| Voice input | The browser's Web Speech API | No library and no server code |
| Server and hosting | Plain Node.js handlers. Run on Vercel or any Node host | No database, no accounts. A model key, if set, stays on the server. Hosted at https://briefready-one-sooty.vercel.app/ |
| Verifier | Custom JavaScript, 44 lines plus a 52-line text normaliser | Unit tests include known bad quotes |
| Tests | Vitest 5.1.2 | 484 tests pass in 28 files (13 December 2026) |
| Cost and latency | Not measured for the model | Offline mode: mean 25 ms per request, N = 15 |

## Section 10: first results (add after the metrics table)

**First results: offline mode, 13 December 2026, N = 15 (13 written requests and 2 real requests)**

| Metric | Target | Result |
|---|---|---|
| Grounding rate | 100% | 50/50 (100.0%) |
| Invention count (quotes not in the request) | 0 | 0 |
| Agreement with the expected labels, all 15 rows | Reported | 71/79 (89.9%) |
| Agreement, 13 written starter rows | Reported | 58/63 (92.1%) |
| Agreement, 2 real rows | Reported | 13/16 (81.3%) |
| Agreement, expected Confirmed | Reported | 27/29 (93.1%) |
| Agreement, expected Unclear | Reported | 15/20 (75.0%) |
| Agreement, expected Missing | Reported | 29/30 (96.7%) |
| Vague-term recall | Reported | 16/17 (94.1%), over 8 requests |
| Vague-term precision | Reported | 16/16 (100.0%), over 8 requests |
| Project type detected correctly | Reported | 1 of 2 (the rows that record the expected checklist) |
| Verifier first-pass rejection rate | Reported | 0/50 (0.0%) |
| Agreement with human reviewers | Reported | Not measured yet |
| Quote-support rate | Reported | Not measured yet |
| Time to write client questions | Reported | Not measured yet. Time study: Not started. |

How to read these numbers:

- They come from the offline rules, not from an AI model. The model path has not been run against the real API.
- The offline rules were tuned on the 13 starter requests but not on the 2 real ones. Two real requests are too few to
  show how the tool does on real client messages.
- The expected labels for the two real requests were set by one person (KA Abhinav), starting from a draft suggested
  with AI help. The labels for the 13 starter requests came with the starter kit and have not been independently
  reviewed. They are not the two-person human labels this section plans.
- The offline rules copy quotes straight from the request, so a 0% rejection rate is expected. It says nothing about
  how often the model proposes a bad quote.
- The test set has 13 written requests and 2 real requests: 6 very vague, 3 fairly detailed, 2 contradictory, 2 injected,
  and 2 non-English or messy requests. The planned mix still needs 2 detailed, 3 contradictory and 1 injected request.

The tool disagreed with the labels eight times:

| Request | Item | Label | Tool |
|---|---|---|---|
| T03 | Design direction | Unclear | Missing |
| T06 | Design direction | Missing | Unclear |
| T11 | Pages | Unclear | Confirmed |
| T11 | Budget | Confirmed | Unclear |
| T12 | Deadline | Unclear | Confirmed |
| T21 (real) | Design direction | Unclear | Missing |
| T22 (real) | Scope | Confirmed | Not on the checklist used |
| T22 (real) | Inputs | Unclear | Not on the checklist used |

The two wrong Confirmed labels, T11 and T12, matter most. Both requests contradict themselves, and the rules do not
notice contradictions.

The real rows exposed a project-type detection problem. T22 asks for CRM hosting, but it mentions the client's current
website, so the tool used the website checklist instead of the general one. That checklist has no Scope or Inputs item.
The deliverable was also marked Confirmed from the quote "website", even though the job is CRM hosting: right status,
wrong job. It still counts as an agreement, because agreement compares statuses only. Fixing the detection is part of
Round 3 improvement 2, checklists for more project types.

## Section 11.2: Timeline

"Open" means the work is not finished but its due date has not passed. Build commits so far are dated 11 and
12 December 2026.

| Planned for | Work | Status on 13 Dec 2026 |
|---|---|---|
| Pre-build | Survey, interviews, real requests | Open. Survey: Not done. Interviews: Not done. Real requests: 2 |
| Pre-build | Test set labelling | Open. 13 written requests and 2 real requests. Two-person labelling: Not done. |
| Build week 1 | Ledger schema; verifier with unit tests | Done |
| Build week 1 | First five requests through the extraction prompt | Slipped. 15 requests ran in offline mode. The model path has not been run against the real API |
| Build week 2 | Structured output and retry logic | Done. Tested with a scripted model |
| Build week 2 | Split view with highlights | Done |
| Build week 3 | Editable brief, ranked questions, readiness score | Done |
| Build week 3 | Full test set run; labels fixed where the test exposes a problem | Slipped. 15 of 20 requests run, offline only; eight disagreements are open |
| Build week 4 | Answer merge | Slipped. Moved to Round 3, as the cut line allowed |
| Build week 4 | Accessibility pass | Done in code. Screen reader test: Not done. |
| Build week 4 | Time-to-questions study | Slipped. New date: Not scheduled |
| Build week 4 | Demo and document polish | Slipped: no demo video was recorded. The live link and the written documents are the demo. |

## Section 14: Use of AI tools

The Round 1 document was drafted with an AI assistant. The team reviewed it.

The starter kit for the code was generated with Claude. It included the project docs, the safety core (verifier,
checklists, vague-word list and readiness score), the build prompts, and 13 test requests with their expected labels.
The first commit contains this starter kit together with the first build phases.

The app was then built with Claude Code from those prompts. The Round 2 documents were also drafted with Claude Code.

KA Abhinav ran the build prompts and reviewed and tested each step. We both checked the final product. The team made the
scope and design decisions.

The public build of the product uses no AI model. It labels requests with fixed rules. The model path is set up for
Claude through the Anthropic API, model id `claude-haiku-5-5`. It is built and unit-tested, but it has not been run
against the real API.

The main libraries are React, Vite, Tailwind CSS, zod, Vitest and `@anthropic-ai/sdk`.

## Other sentences that are now out of date

| Where | Replace with |
|---|---|
| Section 1, paragraph starting "Round 1 asks for a plan" | This document covers the problem, the evidence, the users, the solution, the technical approach, the responsible design choices, the first results and what comes next. |
| Section 1, last paragraph | The survey, interviews and time study were not done in Round 2. The alternatives table still marks tools we have not tested. |
| Section 5, "BriefReady (planned)" | BriefReady |
| Section 7, last paragraph ("Later, the user can paste the client's reply") | Pasting the client's reply is planned for Round 3. |
| Section 9, "We will not say nothing is stored until..." | BriefReady stores no requests, and its logs hold no request text. The public build uses no AI model, so the text goes only to our server. In model mode Anthropic would receive the text under its Commercial Terms. Voice input uses the browser's built-in speech recognition. In Chrome the audio goes to Google's speech service, not to our server. BriefReady never receives or stores audio. Anthropic's retention terms: Not read yet. The footer links Anthropic's Commercial Terms. |
| Section 9, "A fixed notice appears on screen and on every export" | A fixed notice appears on screen, in the copied brief, in the download and on the printed page. It is not in the copied questions, because those are addressed to the client. |
| Section 9, "Screen reader output has been tested in at least one reader" | Screen reader test: Not done. (Delete the original sentence.) |
| Section 13, open items | Survey, interviews, existing AI brief tools: Not done. Test set: partly done (13 written requests with starter-kit labels, and 2 real requests labelled by one person). Model version pinned and hosting: hosting on Vercel done, model not used in the live product. Anthropic data terms: not quoted yet. Team details and roles: done. Round rules and AI-use disclosure: done. |

## Screenshot walkthrough

Open https://briefready-one-sooty.vercel.app/, or start the app with `npm run build`, then `npm start`, and open
http://localhost:8787. The expected results below are for offline mode, which the live link uses.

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
5. **Copied brief.** Without reloading, click "Copy brief" and wait for "Copied". Paste into Notepad. Capture the
   notice at the top and the two lines ending in "(added by you)". Take two captures if they do not fit in one.
6. **Phone.** Open the live link on a phone. Run "Vague website" and capture the original request stacked above the
   readiness score and checklist.
