# Testing

## 1. Layers
| Layer | What | Where | Runs |
|---|---|---|---|
| Unit | normalise, verifier, vague terms, checklists, readiness, questions, schema, brief export | `lib/__tests__/` | `npm test` |
| Pipeline | extraction → verify → retry → unverified, with a scripted fake model | `lib/__tests__/pipeline.test.js` | `npm test` |
| API | handler: 200/400/405/413/502, contract shape, no text in logs | `api/__tests__/` | `npm test` |
| UI helpers | highlight segmenter, brief markdown builder | `web/src/**/*.test.js` | `npm test` |
| Eval scoring | CSV parser, metrics, failure handling (offline extractor only) | `evals/__tests__/` | `npm test` |
| Eval | test set (target 20 requests) vs expected labels | `evals/run_eval.js` → `evals/LATEST_RESULTS_<provider>.md` (`fake` or `anthropic`) | manual |
| Manual | checklist below | browser | before submission |

Current status (Round 3 P5): `npm test` → 841 passed in 42 files (lib 386, web 304, api 85, evals 66).

The test set (`evals/testset.csv`) has 13 written requests and 2 real requests. Its `expected_checklist` column says which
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
| 1 | Bad input on `/api/analyze` and `/api/merge` (empty, spaces only, emojis or symbols only, over the word limit, over 100 KB, broken JSON, a JSON list or string, wrong field types) gives a short plain-English error, never a crash or a stack trace, and the server still answers the next request | Auto: `api/__tests__/badInput.test.js` (34 cases over real HTTP), `lib/__tests__/input.test.js`. Browser: an emoji-only request shows "The request has no words in it." |
| 2 | A request that takes more than 15 s stops and shows "This is taking too long. Try again." with Retry; Retry re-sends the same request (also for merge), and the button is not left stuck | Auto: `web/src/api.test.js` (timer at 14,999 ms and 15,000 ms, slow body, timer cleared), `web/src/App.test.jsx` "timeouts" |
| 3 | Double-clicking Analyse or Merge reply sends one request; the buttons are disabled while running | Auto: `web/src/App.test.jsx` (two clicks before React re-renders; fails if the guard is removed) |
| 4 | Refresh keeps the request text, the brief, edits, merged replies, the reply being typed and the chosen project type (sessionStorage); blocked, full or junk storage never breaks the app; "Start over" asks "Clear the request and brief? This cannot be undone." (Cancel / Clear) and Clear empties everything, including storage | Auto: `web/src/lib/session.test.js`, `web/src/App.test.jsx` "refresh" and "Start over". Browser: reload after a merge, then Start over → Clear → reload stays empty |
| 5 | Network down or a server error (5xx) shows "Could not reach BriefReady. Check your connection and try again." with Retry; raw server text, stack traces and HTML error pages are never shown; a bug in the page shows a plain message, not the exception | Auto: `web/src/api.test.js`, `web/src/App.test.jsx`, `web/src/components/CrashScreen.test.jsx`. Browser: request failed at the network level |
| 6 | Rate limit (429) shows "Too many requests. Wait about 10 minutes and try again." | Auto: `web/src/api.test.js`, `web/src/App.test.jsx` |
| 7 | First screen says "No login needed. Nothing is saved on our server." under the title; the privacy notes stay | Auto: `web/src/App.test.jsx`. Browser |
| 8 | Before analysis Steps 2 to 4 show "Paste a request above and click Analyse request." instead of empty boxes; an empty reply keeps Merge reply disabled with "Paste the client's reply first." | Auto: `web/src/App.test.jsx`. Browser |
| 9 | After Analyse the page scrolls to Step 2 and keyboard focus moves to its heading (not on a restored page after a refresh) | Auto: `web/src/App.test.jsx`. Browser: heading within 40 px of the top and focused |
| 10 | Every button, field and select has a name; keyboard only works for paste, analyse, change project type, merge and copy brief | Auto: `web/src/App.test.jsx` "labels". Browser: whole journey with Tab, Enter, arrow keys and paste only |
| 11 | At 375 px nothing overflows sideways, and on touch screens every button and select is at least 44 px tall (checkboxes 24 px) | Browser: page width and every element's box measured on the first screen, results and after a merge. Manual on a real phone before submission |
| 12 | `npm test`, `npm run build`, and the offline eval metrics unchanged | Manual: run them. P5 eval: every label count, grounding and detection figure identical to before (only timings differ) |
| 13 | README fresh-clone steps work from a clean install | Manual: delete `node_modules`, `npm install`, `npm test`, `npm run build` |
