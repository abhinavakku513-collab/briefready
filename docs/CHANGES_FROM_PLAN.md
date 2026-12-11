# Changes from plan

Decisions taken where the plan was ambiguous (CLAUDE.md "How to work"). Newest phase last.

## P1: input, schema, questions, brief

1. **Language check without spaces.** The ASCII-letter share check (< 0.85) runs at any length; only the
   common-English-words check is limited to requests of 8+ words. Otherwise a Chinese or Japanese request
   (one "word", no spaces) would never be flagged.
2. **Empty-input error text.** Not specified; uses "Paste a client request first." Same text for non-strings.
3. **One bad model entry does not sink the response.** `parseModelOutput` throws `SchemaError` only when the
   outer shape is wrong (not JSON, not an object, `items` not an array). Each entry is validated on its own;
   an invalid entry (for example status `unverified`, or a reason over 300 characters) is dropped, and if no
   other valid entry exists for that id it is filled as `missing` with the standard reason. The first *valid*
   entry per id wins.
4. **`MODEL_TOOL` has no `maxLength`.** The 300-character limit on `reason` is written in the field
   description and enforced by zod on the server, because strict tool schemas may not accept string length
   constraints.
5. **Ladder for an unclear item.** All ladder lines for all of the item's vague terms are joined in order and
   deduplicated (so "quickly" gives three lines, not the two shown in the ARCHITECTURE §3 example). If the
   item's vague terms have no ladder entry, the checklist question is used: `You wrote "<quote>". <question>`.
   Both `vagueTerms` (API shape) and `vague_terms` (model shape) are accepted.
6. **Brief re-checks quotes.** `buildBriefMarkdown` calls `verifyQuote` again: a confirmed/unclear item whose
   quote is not in `requestText` is shown as unverified (`[!]`), and an edited row marked as client's words
   whose text is not in the request is shown as "(added by you)". This keeps CLAUDE.md rule 1 true even if a
   caller passes unverified data.
7. **Unverified items in the brief** are listed under "Missing decisions" as `- Label (unverified, check
   manually)`, since they are open points.
8. **Empty sections** are written as `- None` so every heading is always present.
9. **Line breaks** inside rows and questions are collapsed to single spaces so each stays one Markdown list
   item. The original request keeps its lines (each prefixed with "> ").
10. **No notice in the questions text (decided).** `buildQuestionsText` produces a message addressed to the
    client, so it does not include the NOTICE (PRD §3 step 7 does not ask for it; step 8 asks for it in the brief
    copy and download, which `buildBriefMarkdown` does). CLAUDE.md rule 9 now states this: the notice appears on screen,
    in the copied brief, the downloaded .md and the printed page, and is not added to the copied
    client-questions message, because that text is addressed to the client.
11. **Readiness line** uses the `readiness` argument when given, otherwise it is computed from `items`.

## P2: injection flag, offline extractor, pipeline

1. **`system:` only at the start of a line or sentence.** A bare `system:` pattern would flag ordinary
   requests such as "a booking system: calendar and payments", and the offline extractor would then skip
   that clause. `"</client_request> SYSTEM: ..."` (T17) is still flagged.
2. **`<client_request>` tags split clauses** in the offline extractor, so in T17 the real request after the
   injected tag ("We want a modern website for a gym") is still read while the injected clauses are skipped.
3. **Page-list marker is counted on the sentence**, not the clause: clauses split at ", ", which would break
   a list like "Home, About, Contact" into single names.
4. **Extra concrete markers:** a named person ("Dr. Mehta") confirms `approver`; "May" counts as a month
   only when capitalised (the verb "may" is common).
5. **Generic deliverable verbs** (build, create, make, design, develop, write) are tried after the nouns and
   do not confirm the deliverable on their own, so "Make something for our cafe" is not "confirmed: Make".
   Website deliverable keywords are all nouns, so "website" is always confirmed as specified.
6. **Whole-word keyword matching treats "-" as part of a word** (same as `lib/vagueTerms.js`), so "photos"
   does not hit "www.example-photos.com" (T07).
7. **Retry rules.** A retried item replaces a failing one only if it is confirmed/unclear and its quote now
   verifies; a retry answer of `missing` does not count as a fix (the item becomes `unverified`), because
   `parseModelOutput` fills absent ids as `missing` and a partial retry answer would otherwise "fix" every
   failure. Unusable retry output (`SchemaError`) fixes nothing; other retry errors (provider failures)
   propagate so the API can return 502. First-pass `SchemaError` propagates.
8. **`getExtractor`:** `LLM_PROVIDER=anthropic` with a key throws "not implemented" when selected (until P3);
   an unknown `LLM_PROVIDER` value falls back to offline mode with `fallbackNote` "Unknown LLM_PROVIDER
   setting, using offline rule-based mode." A whitespace-only key counts as no key.
9. **`lib/extract/fake.js` is 133 lines**, a little over the ~120 target, because of the marker list and the
   relevance map.

## P3: Anthropic extractor

1. **`ProviderError` lives in `lib/extract/errors.js`** (it did not exist yet). Its message is built from the SDK
   error class and HTTP status/type only, never from the SDK message, and the SDK error is not kept as `cause`,
   so nothing in it can echo request text. `status` and `type` are kept as fields.
2. **`schema.js` unchanged:** `MODEL_TOOL` already had `strict: true` and `additionalProperties: false` on both
   object schemas. Not yet confirmed against a live call; if the API rejects the strict schema, drop `strict`
   (zod still validates on the server).
3. **Timeout** is set both on the SDK client and per request (`{timeout: 45_000}`), so it also applies to an
   injected client. SDK default retries (2) are kept.
4. **Closing-tag escape is case- and space-insensitive** (`</ client_request >` is escaped too). Text inside the
   escaped tag no longer matches the request verbatim, so a quote spanning it would fail the verifier.
5. **Retry with no earlier exchange** on the instance (not expected, since the API builds one extractor per
   request) sends one fresh user turn: the wrapped request plus the retry message.
6. **Default model** when `ANTHROPIC_MODEL` is unset or blank: `claude-haiku-5-5` (the `.env.example` value).
   It accepts a forced `tool_choice`. Claude Opus 5.5, Sonnet 5.5 and Fable 5.1+ reject a forced
   `tool_choice` with a 400, so switching the model to one of those needs `tool_choice: auto` instead.
7. **Usage** (`extractor.usage`) is not added to `meta`, because the §3 contract fixes the `meta` keys.

## P3 follow-up: fail-fast SDK client

8. **SDK client uses `timeout: 20000` and `maxRetries: 0`** (was 45 s timeout, SDK default 2 retries; this
   replaces P3 item 3). A failed or slow call becomes a `ProviderError` immediately so the offline fallback can
   take over. Worst case is two calls (extract + retry) of 20 s = 40 s, under the 60 s host limit. The same 20 s
   is passed per request, so it also holds for an injected client.
