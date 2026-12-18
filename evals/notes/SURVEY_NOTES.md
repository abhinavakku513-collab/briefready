# Survey requests: how this set was made

## Where the messages came from

We shared a short Google Form with friends, family and teachers on 17 Dec 2026. It asked for one message a person would send to a freelancer: a real one they had sent or received, or one they wrote for the form. The form did not collect names or emails. Every response ticked: "I agree this text can be used in a public student test set, with names and details removed."

- 61 responses came in (the last five arrived on the morning of 18 Dec). The form was closed at about noon on 18 Dec.
- 23 were removed:
  - 7 were junk or not a message ("Yes", "Idk", "Sample", "Nice", "Wifi", "ChatGPT", "I would appreciate it").
  - 3 copied the example ideas or sample line we had given in the form or the share message.
  - 2 were text pasted from an AI tool or a prompt to one, not a client message.
  - 3 were not project requests (a customer asking for a shop link, a general enquiry, and a one-line complaint about an existing logo).
  - 8 were near-copies of another kept message (for example five almost identical "simple website for my small business" messages). We kept one or two per pattern.
- 1 is kept as an edge case (E01): a freelancer's sales pitch, not a client request.
- **37 requests remain (S01 to S37).**

## Real or written

- `self_reported_real` (14): the person said it is a real message they sent or received for a job. The form is anonymous, so we cannot check this, and we do not call these verified.
- `volunteer` (23): the person wrote it for this form.

By expected type: 10 branding, 10 restaurant or small business, 8 website, 5 mobile app, 4 general.

## Cleaning

- Three business names were replaced with made-up ones. No other names, phone numbers, emails or links were in the kept messages.
- Spelling and wording were not changed.

## Columns

- `form_category`: what the person picked in the form. It was sometimes wrong (for example a bakery logo request filed under "mobile app").
- `expected_type`: the checklist the request should get, decided from the message itself. Proposed by Claude, checked by Shreya before any run.
- `full_label`: `yes` for 15 requests (3 per type) that also get expected statuses for every checklist item.

## How it is used

- **Held-out set.** No detection or labelling rule was written while looking at these messages.
- All 37 are used to measure type detection. The 15 marked `full_label` are also used to measure label agreement.
- Labels drafted by Claude before running the tool, reviewed by the team.
