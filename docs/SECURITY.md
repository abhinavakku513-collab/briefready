# Responsible design and security (Round 1 §9)

| Risk | Control in code | Test |
|---|---|---|
| Prompt injection in pasted text | Request inside `<client_request>` tags; system prompt says it is data; forced tool call; zod validation; verifier rejects any quote not in the request; questions/brief text never come from the model | pipeline + eval T16, T17 |
| Invented facts | No quote, no claim; unverified status; brief prefilled only from confirmed items | verifier tests, eval invention count |
| API key leak | Key only in server env; `web/` never imports server code; `.env` git-ignored and denied to Claude Code | grep check in P7 |
| Request text in logs | Server logs only counts/timings/verifier stats | API test asserts console output has no request text |
| XSS from pasted text | React text nodes only; no `dangerouslySetInnerHTML` | P7 grep + manual `<script>` paste |
| Over-trust | Fixed notice on screen and in every copy/export; "model reasoning, not verified" or "rule-based reason, not verified" label on reason lines; coverage note next to score | manual QA |
| Abuse / cost | Body ≤ 100 KB, ≤ 3,000 words, max_tokens cap, one retry max | API tests |
| Privacy | No storage, no accounts, no analytics on text; hint to remove names/contacts before pasting. Anthropic receives the text when provider = anthropic and handles it under its Commercial Terms (https://www.anthropic.com/legal/commercial-terms), not its consumer privacy policy: say so and link the terms in the UI footer and submission. Voice input uses the browser's speech service, which may send audio to its provider; BriefReady itself never receives or stores audio, and the footer says so | footer test + manual |
| Accessibility | Icon + text for each status, underlines on highlights, focus rings, keyboard flow, contrast ≥ 4.5:1, aria-live for results | manual QA |
