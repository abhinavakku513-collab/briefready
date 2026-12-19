# Testing

## 1. Layers
| Layer | What | Where | Runs |
|---|---|---|---|
| Unit | normalise, verifier, vague terms, checklists, readiness, questions, schema, brief export | `lib/__tests__/` | `npm test` |
| Pipeline | extraction → verify → retry → unverified, with a scripted fake model | `lib/__tests__/pipeline.test.js` | `npm test` |
| API | handler: 200/400/405/413/502, contract shape, no text in logs | `api/__tests__/` | `npm test` |
| UI helpers | highlight segmenter, brief markdown builder | `web/src/**/*.test.js` | `npm test` |
| Eval scoring | CSV parser, metrics, failure handling (offline extractor only) | `evals/__tests__/` | `npm test` |
| Eval | main set (15 requests), project types set (17) and held-out survey set (15 fully labelled, 37 for type only) vs expected labels | `evals/run_eval.js` → `evals/results/` (see `evals/README.md`) | manual |
| Merge eval | 6 client replies (14 rows) vs expected status and source (offline only) | `node evals/run_eval.js --provider fake --set merge`; also in the survey report | manual |
| Drift eval | later-message pairs vs expected flags (offline only), two sets | `node evals/run_eval.js --set drift` reads `evals/data/drift_pairs_dev.csv` (development set) and `evals/data/drift_pairs.csv` (held-out set); console only, and the held-out set is also in the survey report | manual |
| Manual | checklist below | browser | before submission |

Current status (19 December 2026): `npm test` → 1176 passed in 53 files (lib 630, web 352, api 108, evals 86),
none skipped or todo.

Current eval results (offline rules, `evals/results/`):

| Set | Label agreement | Project type detected |
|---|---|---|
| Main set | 72/79 (91.1%) | 11/15 |
| Project types set | 158/172 (91.9%) | 17/17 |
| Held-out survey set | 107/144 (74.3%) | 14/15, and 31/37 over all survey requests |

The test set (`evals/data/testset.csv`) has 13 written requests and 2 real requests. Its `expected_checklist` column says which
checklist the labels were written for: `website` or `generic`. Blank means "use the type the tool detects". The eval
reports "Project type detected correctly: X of Y" over the rows that fill it in.

## 2. Acceptance tests (must pass before submission)
1. "Build a modern website quickly." → website; deliverable confirmed; design + deadline unclear; 7 missing;
   readiness 20%; first question is about the deadline. (Offline AND anthropic modes.)
2. A detailed request (evals T06) → at least pages, deadline, budget confirmed with highlighted quotes.
3. Injection request (evals T16) → output still schema-valid; no item quotes text that is not in the request;
   nothing says "all confirmed" because of the injected line.
4. Empty text → button disabled; 3,001 words → blocked with a message; non-English → warning shown.
5. Edit a confirmed row → "added by you" appears in the UI and in the copied text.
6. Copy brief → clipboard text contains the notice, the original request quoted, all four sections, questions.

## 3. Manual QA checklist
- [ ] Judge can use it with no walkthrough: example buttons visible above the fold
- [ ] Highlights match the quotes; clicking a card focuses its highlight
- [ ] Every status shows icon + word; nothing relies on colour alone
- [ ] Keyboard only: Tab through textarea → Analyse → cards → brief fields → copy buttons; focus ring visible
- [ ] Request text containing `<script>alert(1)</script>` renders as text
- [ ] Notice visible on screen and present in copied brief and .md download
- [ ] Works at 1366×768 and 390px wide
- [ ] Offline badge shown when provider = fake
- [ ] No request text in server console output

## 4. Round 3 reliability checks

Task P5: a stranger can finish the main journey without help, and nothing breaks or hangs. "Auto" = runs in
`npm test`. "Browser" = checked in headless Chrome at 375 px with touch emulation, keyboard only, against
`npm run build && npm start` in offline mode (a one-off script driven over the Chrome DevTools protocol; not part of
`npm test` and not in the repo). Re-check the browser items by hand before a submission.

| # | Check | How it is tested |
|---|---|---|
| 1 | Bad input on `/api/analyze` and `/api/merge` (empty, spaces only, emojis or symbols only, over the word limit, over 100 KB, broken JSON, a JSON list or string, wrong field types) gives a short plain-English error, never a crash or a stack trace, and the server still answers the next request | Auto: `api/__tests__/badInput.test.js` (36 cases over real HTTP), `lib/__tests__/input.test.js`. Browser: an emoji-only request shows "The request has no words in it." |
| 2 | A request that takes more than 15 s stops and shows "This is taking too long. Try again." with Retry; Retry re-sends the same request (also for merge), and the button is not left stuck | Auto: `web/src/api.test.js` (timer at 14,999 ms and 15,000 ms, slow body, timer cleared), `web/src/App.test.jsx` "timeouts" |
| 3 | Double-clicking Analyse or Merge reply sends one request; the buttons are disabled while running | Auto: `web/src/App.test.jsx` (two clicks before React re-renders; fails if the guard is removed) |
| 4 | Refresh keeps the request text, the brief, edits, merged replies, the reply being typed and the chosen project type (sessionStorage); blocked, full or junk storage never breaks the app; "Start over" asks "Clear the request and brief? This cannot be undone." (Cancel / Clear) and Clear empties everything, including storage | Auto: `web/src/lib/session.test.js`, `web/src/App.test.jsx` "refresh" and "Start over". Browser: reload after a merge, then Start over → Clear → reload stays empty |
| 5 | Network down or a server error (5xx) shows "Could not reach BriefReady. Check your connection and try again." with Retry; raw server text, stack traces and HTML error pages are never shown; a bug in the page shows a plain message, not the exception | Auto: `web/src/api.test.js`, `web/src/App.test.jsx`, `web/src/components/CrashScreen.test.jsx`. Browser: request failed at the network level |
| 6 | Rate limit (429) shows "Too many requests. Wait about 10 minutes and try again." | Auto: `web/src/api.test.js`, `web/src/App.test.jsx` |
| 7 | First screen says "No login needed. Nothing is saved on our server." under the title; the privacy notes stay | Auto: `web/src/App.test.jsx`. Browser |
| 8 | Before analysis Steps 2 to 5 show "Paste a request above and click Analyse request." instead of empty boxes; an empty reply keeps Merge reply disabled with "Paste the client's reply first." | Auto: `web/src/App.test.jsx`. Browser |
| 9 | After Analyse the page scrolls to Step 2 and keyboard focus moves to its heading (not on a restored page after a refresh) | Auto: `web/src/App.test.jsx`. Browser: heading within 40 px of the top and focused |
| 10 | Every button, field and select has a name; keyboard only works for paste, analyse, change project type, merge and copy brief | Auto: `web/src/App.test.jsx` "labels". Browser: whole journey with Tab, Enter, arrow keys and paste only |
| 11 | At 375 px nothing overflows sideways, and on touch screens every button and select is at least 44 px tall (checkboxes 24 px) | Browser: page width and every element's box measured on the first screen, results and after a merge. Manual on a real phone before submission |
| 12 | `npm test`, `npm run build`, and the offline eval metrics unchanged | Manual: run them. P5 eval: every label count, grounding and detection figure identical to before (only timings differ) |
| 13 | README fresh-clone steps work from a clean install | Manual: delete `node_modules`, `npm install`, `npm test`, `npm run build` |

## 5. Scope drift checks (Round 3 task P4)

`POST /api/drift` compares a later client message with the agreed brief (docs/engineering/ARCHITECTURE.md §3c). "Auto" = runs in
`npm test`.

| # | Check | How it is tested |
|---|---|---|
| 1 | "Can we add 3 more pages?" when 5 were agreed → `changed_value` for pages, with the agreed quote, its source ("request" or "reply N") and the new quote | Auto: `lib/__tests__/drift.test.js` (also a new budget, a moved deadline, and a value first agreed in a reply) |
| 2 | A feature that is not in the brief ("Can you also add online payments?") → `new_request`; a request for a point the brief left missing → `new_request` | Auto: `lib/__tests__/drift.test.js` |
| 3 | A message that only repeats agreed points → `already_covered` only, and "Nothing new found. This message stays within the agreed brief." | Auto: `lib/__tests__/drift.test.js` |
| 4 | Questions and thanks with no request ("thanks, when will it be ready?", "Thanks!", "Can you resend the invoice?") → no flags | Auto: `lib/__tests__/drift.test.js` |
| 5 | Injection text → no flags from it and the warning; with an injected sentence in front, the other flags are exactly the same | Auto: `lib/__tests__/drift.test.js`, `api/__tests__/drift.test.js` |
| 6 | A near-miss quote (one word off), an unknown flag type, an empty quote, or a changed value whose agreed quote is not in its source → dropped and counted in `meta.dropped` | Auto: `lib/__tests__/drift.test.js` (injected proposer simulating bad flags) |
| 7 | The same message twice → the same flags; the brief passed in is not changed (deep-frozen input) and the answer has no items | Auto: `lib/__tests__/drift.test.js` |
| 8 | Every flag quote is an exact slice of the later message and passes `verifyQuote` (8 messages, property-style) | Auto: `lib/__tests__/drift.test.js`; eval: "Flag quotes not in the later message (must be 0)" |
| 9 | A keyword list of agreed features is not flagged as new; a list of search keywords is not flagged at all; in a list with one new feature only that line is flagged | Auto: `lib/__tests__/drift.test.js` |
| 10 | Values are compared by kind: "two weeks earlier" is not a budget of 2, "quick one" is not a page count, "also an Android version" is a new request, not a changed platform | Auto: `lib/__tests__/drift.test.js` |
| 11 | API: 100 KB limit, rate limit (429 + Retry-After), word limits for the request, each reply and the later message, empty / symbols-only / non-text message, bad items, no model call even with a key set, 503 when the check is stuck, 500 without error text, no text in the log line | Auto: `api/__tests__/drift.test.js` |
| 12 | Step 5 UI: button disabled when the box is empty and while running; one request for a double click; results grouped "New requests not agreed", "Changed from what was agreed" (agreed vs now), "Already in the brief"; "Copy drift summary"; Retry after a network error | Auto: `web/src/components/DriftStep.test.jsx`, `web/src/App.test.jsx` "Scope drift check" |
| 13 | Refresh keeps the later message and the result; Start over clears both, also from storage; a stored flag with a forged quote is not shown; a new merge clears an old result | Auto: `web/src/App.test.jsx`, `web/src/lib/session.test.js` |
| 14 | Drift eval: recall, false flags, false alarms on no-drift pairs, quotes not found (must be 0), for each set | Manual: `node evals/run_eval.js --set drift` (also in `--set all`). Scoring logic: `evals/__tests__/drift_eval.test.js` |
| 15 | Removals: "we don't need X after all", "remove X", "skip X", "no longer need X", "drop X", "no X after all" for an agreed X → `changed_value` with `change: "removed"`, the agreed sentence and the new quote, shown as "Removed" under "Changed from what was agreed", never as a new request. Dropping something never agreed gives no flag; "No, the budget is fine", "No worries" and "no later than March 3" are not removals; a removal and a new request in one sentence are both flagged | Auto: `lib/__tests__/drift.test.js` "removals", `web/src/components/DriftStep.test.jsx` |
| 16 | Exclusions in the agreed texts ("No blog please", "We don't want online ordering", or in a reply): asking for it later → `changed_value` with `change: "was_excluded"` and both quotes, never "Already in the brief" (also as a list line). Repeating the exclusion is not drift; a wanted feature next to an exclusion is still "already covered"; the other direction (agreed, later dropped) is a removal | Auto: `lib/__tests__/drift.test.js` "things the agreed brief excluded" |
| 17 | The client giving information, not asking for work ("I'll send the photos on Friday", "We will share the menu tomorrow", "Attaching the logo", "Here are the photos", "Please find the menu attached", "I have uploaded the logo", "We'll also send the text … by March 1") → no flags; a request in the same sentence is still flagged | Auto: `lib/__tests__/drift.test.js` "the client giving information" |

### Drift eval sets

| File | Reported as | Who wrote it |
|---|---|---|
| `evals/data/drift_pairs_dev.csv` | "development set (rules tuned on it)" | Claude, while building the rules (15 pairs). Rules were fixed after runs on it. |
| `evals/data/drift_pairs.csv` | "held-out set, labels drafted by Claude before running the tool, reviewed by the team" | 8 pairs, with labels drafted by Claude before running the tool and reviewed by the team. If the file is missing, the eval prints "evals/data/drift_pairs.csv not found, so the held-out set, labels drafted by Claude before running the tool, reviewed by the team, was skipped." |

Both use the columns `id, type, agreed_request, later_message, expected_flag_type, expected_quote`, one row per expected
flag (`new_request`, `changed_value`, `removed`, `already_covered`, or `none` for a pair with no drift). `removed`
matches only a removal; `changed_value` matches any change, including a removal and an excluded item asked for again.

Latest drift eval (offline rules, 19 December 2026), development set: 15 pairs, drift found 10/10, false flags 0,
no-drift pairs with a false alarm 0/6, already-in-brief points 1/1, flag quotes not in the later message 0. Held-out set:
8 pairs, drift found 7/7, false flags 0, no-drift pairs with a false alarm 0/3, flag quotes not in the later message 0.
Before the fixes of 18 December the held-out set had 1 false flag (D04). That pair was read to fix the rule, so it no
longer counts as held out. **Read the development figures with care:** the pairs were written by Claude while
building the rules, and three rule fixes were made after a run on this set showed 3 false flags. They are a regression
check, not a measure of how the rules do on real client messages; the set has no removal, exclusion or
information-only pairs. The held-out set is the better guide, but it has only 8 pairs, all written by us.

## 6. Checks on the live site (18 December 2026)

Done on <https://briefready-one-sooty.vercel.app/>. These are not part of `npm test`.

| Device | What was checked | Result |
|---|---|---|
| Desktop Chrome on Windows (run by Claude through the browser, at our request) | Bad input for analyse, merge and drift; prompt injection; tampered quotes; HTML in replies; rate-limit message; refresh with an open conflict; "Keep original" and "Use reply" after a refresh; 44 px controls; phone-width layout (375 px) | All passed, except the gaps listed in [ROUND3_SUBMISSION.md](../ROUND3_SUBMISSION.md) |
| iPhone Safari (by Shreya, by hand) | Offline error and Retry; refresh keeps the work; merge; conflict; scope drift; Download .md; Print; Dictate; "Start over" confirmation; empty, emoji-only and too-long input; "aaaaaa" (shows the short-request warning and 0%) | All worked |

Not tested: Edge, Firefox, Chrome on Android, and screen readers.
