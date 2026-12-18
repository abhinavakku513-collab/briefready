# Labelling notes for the survey set and the merge and drift files

## Who set these labels

These labels were drafted by Claude (an AI assistant) from the rules in `evals/notes/LABELLING_NOTES.md` and the checklist ids in `docs/product/CHECKLISTS_ROUND3.md`. The team then reviewed them. They were written before the tool was run on these requests, and no label was changed after seeing the tool's output. They are not labels by independent human annotators, and we do not describe them that way.

## Files

- `testset_survey.csv`: expected status and quote for each checklist item, for 15 of the survey requests (3 per type, ids S01 to S33). Same columns as `testset_types.csv`. The `real_or_written` column says `self_reported_real` or `volunteer`, taken from each person's own answer in the form.
- `survey_requests.csv`: all 37 usable survey requests with an expected type, used to measure type detection.
- `merge_cases.csv`: 6 cases for the answer merge. Columns: `id, type, request, reply, item, expected_status_after, expected_source`. `expected_status_after` can be `conflict`, which means the original is kept and a conflict is shown. `expected_source` is `request`, `reply`, or empty when the item stays Missing.
- `drift_pairs.csv`: 8 pairs for the scope drift check. Columns: `id, type, agreed_request, later_message, expected_flag_type, expected_quote`. One row per expected flag. `none` means no flag. `removed` means the client dropped an agreed item. A request for something the agreed brief excluded is labelled `changed_value`. All requests in these two files were written by us.

## Rules used

Same as `evals/notes/LABELLING_NOTES.md`, plus:
- A question asking for a price or time ("let me know the cost and how long it takes") does not fill the budget or deadline item. Those stay Missing.
- "I haven't decided on the budget yet" or "budget is not huge" is Unclear.
- A hedge ("ideally", "preferably", "maybe") on the main value makes the item Unclear.
- A business type alone ("my food stall") is Unclear for business and audience.
- Approval steps inside the client's own workflow (for example a hospital request flow) do not fill the project approver item.
- Every quote is word for word from the request (checked with a script).

## Known limits

- The survey set is small: 15 fully labelled requests, 37 for type only.
- 14 of the 37 are self-reported real. We could not check that.
- Labels were drafted by an AI and reviewed by the team, so they carry that team's reading of the rules.
