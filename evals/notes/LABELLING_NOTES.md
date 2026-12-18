# Labelling notes for testset_types.csv

These notes explain how the expected labels in `testset_types.csv` were set.

## What is in the file

- 17 requests: 5 mobile app (A01 to A05), 5 logo and branding (L01 to L05), 5 restaurant or small business site (R01 to R05), and 2 general (G01, G02).
- One row per checklist item, 172 rows in total.
- All 17 requests were written by us (`real_or_written` = `written`). They are not real client messages.
- Business and person names are made up. Where a request mentions another brand as a style reference, that brand name is made up too.
- R02 (nail salon) and R04 (bike repair shop) are labelled `restaurant` on purpose. That type covers small local businesses, not only food places.
- The labels were set by hand before running the tool. We did not change a label to match the tool's output.

## Columns

`id, type, real_or_written, request, expected_type, item, expected_status, quote`

- `expected_type`: the checklist the tool should pick: `mobile_app`, `branding`, `restaurant` or `generic`.
- `item`: the checklist item id, exactly as in `docs/product/CHECKLISTS_ROUND3.md`.
- `quote`: the exact words from the request that back the label. It is empty for Missing rows.

## Status rules

- **Confirmed**: the request gives a clear, usable answer for the item.
- **Unclear**: the item is mentioned, but the answer is vague, uncertain, contradicts itself, or gives more than one option.
- **Missing**: the item is not mentioned at all.

## Specific rules

- **Combined items** (for example "pages", "booking and ordering", "files and ownership"): Confirmed when the main part is concrete. Unclear when only a side part is given or the main part is vague. Missing when nothing is said.
- **Deadlines**: Confirmed only with a date, or a number or end point ("by June 10", "in 2 weeks", "by end of next month"). "Next month", "ASAP", "fast" and "whenever" are Unclear.
- **Budget**: Confirmed with an amount or a firm cap ("Rs 25,000", "2L max", "around 12k"). A range that depends on something, a "maybe", or "isn't huge" is Unclear.
- **Style words alone** ("cute", "nice", "simple", "calm", "practical UI") are Unclear. Style with a concrete reference or colours ("warm dark theme similar to ...") is Confirmed.
- **Two people deciding**, or approval by "whoever likes it", is Unclear for the decision maker.
- **The client changes their mind in the same message** ("red and yellow, no wait black and white"): Unclear, with the quote covering both choices.
- **Every quote must appear word for word in the request.** We checked this with a script for all 172 rows.

## Counts

Confirmed 70, Unclear 44, Missing 58.
