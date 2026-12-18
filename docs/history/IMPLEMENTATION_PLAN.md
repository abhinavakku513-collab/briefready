# Implementation plan (Round 2)

Each phase has an exit check. Do them in order; one Claude Code session per phase. The matching prompt is in
`docs/build-process/CLAUDE_CODE_PROMPTS.md`. Commit after every green exit check.

| Phase | Name | Prompt | Exit check |
|---|---|---|---|
| 0 | Repo check | P0 | `npm test` → 25 passed; `npm run dev` shows placeholder page; `/api/health` ok |
| 1 | Input checks, schema, questions, brief model | P1 | new unit tests green |
| 2 | Offline extractor + pipeline (verify, retry, unverified) | P2 | pipeline tests green; T01 offline gives readiness 20% |
| 3 | Anthropic extractor (tool use) | P3 | unit tests with mocked SDK green; one live call works with a key |
| 4 | API handler + local server + Vercel function | P4 | curl returns contract JSON; error codes tested |
| 5 | UI: paste screen + split view + highlights | P5 | paste → analyse → highlighted split view in browser |
| 6 | UI: editable brief, questions, copy, download | P6 | full workflow end to end; copy text contains all sections |
| 7 | Responsible design + accessibility + polish | P7 | manual QA checklist (TESTING.md §3) ticked |
| 8 | Evaluation runner | P8 | `node evals/run_eval.js` prints metrics for the test set |
| 9 | Submission documents | P9 | `docs/history/ROUND2_SUBMISSION.md` complete |
| 10 | Hosting (later) | P10 | public URL works for a judge with no help |

Cut line (from Round 1 §11.4): phases 0–6 are the scored workflow and must ship. Phase 7 is required for
trust/accessibility claims. Phase 8 may run with fewer than 20 requests (report the real number).
Answer merge, confirmation sheet and scope drift are Round 3.
