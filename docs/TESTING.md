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

Current status: `npm test` → 484 passed in 28 files (lib 222, web 186, evals 50, api 26).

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
