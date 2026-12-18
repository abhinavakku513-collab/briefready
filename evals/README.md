# Evals

These scripts run BriefReady on labelled requests and count how often it agrees with the labels.

- `run_eval.js` is the runner. `metrics.js` does the scoring and `csv.js` reads the CSV files.
- `data/` has the test sets, `results/` the saved reports, and `notes/` how the labels were made.
- `runs/` has the full output of each run. It contains request text, so git ignores it.
- `__tests__/` has tests for the runner. `npm test` runs them.

## How to run

Run these from the repo root. `--provider fake` uses the offline rules: no key, no cost.

| Command | What it runs | Report it rewrites |
|---|---|---|
| `node evals/run_eval.js --provider fake --set all` | Every set below | The main and types reports |
| `node evals/run_eval.js --provider fake --set main` | `testset.csv` | `results/LATEST_RESULTS_fake.md` |
| `node evals/run_eval.js --provider fake --set types` | `testset_types.csv` | `results/LATEST_RESULTS_TYPES_fake.md` |
| `node evals/run_eval.js --provider fake --set survey` | The four held-out files | `results/LATEST_RESULTS_SURVEY_fake.md` |
| `node evals/run_eval.js --provider fake --set merge` | `merge_cases.csv` | None, prints only |
| `node evals/run_eval.js --provider fake --set drift` | `drift_pairs_dev.csv` and `drift_pairs.csv` | None, prints only |

- `--set all` prints the survey results but does not rewrite the survey report. Use `--set survey` for that.
- `--ids T01,A03` runs only those requests. A partial run does not rewrite a report.
- `--title "..."` sets the heading of the survey report.
- `--provider anthropic` uses the real model. It needs a key in `.env` and costs money. Survey type detection, merge and
  drift always use the offline rules.

## The CSV files

| File in `data/` | What it is | Held out? |
|---|---|---|
| `testset.csv` | 15 requests (13 written, 2 real) with expected labels | No. The offline rules were tuned on the 13 written ones |
| `testset_types.csv` | 17 written requests for the mobile app, branding, restaurant and general checklists | No. The rules were corrected while looking at it |
| `testset_survey.csv` | Expected labels for 15 of the survey requests, 3 per project type | Yes |
| `survey_requests.csv` | 37 survey requests with their expected project type, plus one message that is not a request (E01) | Yes, except E01 |
| `merge_cases.csv` | 6 client replies (14 rows) and what each should change in the brief | Yes, except M02 and M04 |
| `drift_pairs.csv` | 8 pairs of an agreed request and a later message, with the changes that should be flagged | Yes, except D04 |
| `drift_pairs_dev.csv` | 15 more pairs of the same kind | No. The drift rules were tuned on it |

## Which results are held-out

Held-out means no rule was written or changed while looking at that data.

- `results/RESULTS_SURVEY_fake_before_fixes.md` is the first run on the four held-out files, before any fix.
- `results/LATEST_RESULTS_SURVEY_fake.md` is the run after four fixes. The fixes came from reading the failures in M02,
  M04, E01 and D04, so those cases no longer count as held-out for those rules.
- `results/LATEST_RESULTS_fake.md` and `results/LATEST_RESULTS_TYPES_fake.md` are not held-out. Expect their numbers to
  be higher than on new requests.

The survey, merge and drift labels were drafted by an AI assistant and reviewed by the team. They are not independent
human labels. See [LABELLING_NOTES_SURVEY.md](notes/LABELLING_NOTES_SURVEY.md),
[SURVEY_NOTES.md](notes/SURVEY_NOTES.md) and [LABELLING_NOTES.md](notes/LABELLING_NOTES.md) (for `testset_types.csv`).
