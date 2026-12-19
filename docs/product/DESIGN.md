# UI design

This is the Round 2 design. Round 3 added a project type picker in Step 2, a "Client replied? Update the brief" box under
Step 3, and Step 5, "Later message from the client? Check for new requests".

## 1. Layout (desktop ≥ 1024px)
```
┌ Header: BriefReady · "Every line traces back to what the client said" · [Offline mode] badge ─┐
│ Notice bar (fixed): Draft for discussion with your client. This is not a contract or legal advice. │
│                     Confirm open points before you start work.                                     │
├─ Step 1: Paste ───────────────────────────────────────────────────────────────────────────────────┤
│ [textarea, 3,000-word counter]  [Try: Vague website] [Try: Clinic website] [Try: Injection]       │
│ Privacy hint: remove names, emails, phone and account numbers before pasting.  [Analyse request]  │
├─ Step 2: Review (split view) ─────────────────────────────────────────────────────────────────────┤
│ LEFT: Original request                │ RIGHT: Readiness 20% (arithmetic, coverage note)          │
│  text with highlights:                │  Filter: All · Confirmed · Unclear · Missing · Unverified │
│   confirmed = green bg + solid underl.│  Item cards: [icon+STATUS] Label                          │
│   unclear   = amber bg + dashed underl│    “quote” (blockquote style, only if verified)           │
│   vague word = dotted underline       │    Why this label: … (who gave the reason,                │
│  clicking a card scrolls/flashes span │     "not verified"; see below)                            │
│                                       │    Sharper questions (ladder) for vague words             │
├─ Step 3: Brief (editable) ───────────────────────────────── [Copy brief] [Download .md] ─────────┤
│ Original request (blockquote) · Deliverables checklist (status icon + word per item)             │
│ Confirmed requirements: one editable row per confirmed item (prefilled with client words)        │
│   edited row → badge "added by you"; [+ Add a point] → "added by you"                            │
│ Unclear wording · Missing decisions (read-only lists from items)                                 │
├─ Step 4: Questions for the client ─────────────────────────────── [Copy questions] ─────────────┤
│ 1–5 "Send first", then "Also ask". Each editable checkbox to include/exclude.                    │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```
Mobile: split view stacks (request above list).

"Why this label" ends with who gave the reason, taken from `meta.provider` of that result:
- offline rules (`fake`): "(rule-based reason, not verified)". This includes results that fell back from the model.
- model: "(model reasoning, not verified)".

## 2. Status visuals (never colour alone)
| Status | Icon | Text label | Colours (Tailwind) |
|---|---|---|---|
| confirmed | check mark | Confirmed | emerald-50 bg, emerald-800 text, solid underline |
| unclear | question mark | Unclear | amber-50 bg, amber-900 text, dashed underline |
| missing | dash | Missing | slate-100 bg, slate-700 text |
| unverified | warning triangle | Unverified | rose-50 bg, rose-800 text, no quote styling |

Icons are inline SVGs from `web/src/components/Icon.jsx`, never emoji or symbol characters. They are decorative
(`aria-hidden`); the word next to them carries the meaning.

## 3. Highlight rendering
Build non-overlapping segments in one pass from item spans + vague-term spans (sort by start; when spans
overlap, the earlier/longer span wins and later ones are clipped). Render as `<mark>` elements with text
children (no innerHTML). Each mark has `title` and `aria-label` with its status and label.

## 4. States
Empty ("How it works" line and examples above the textarea) · validating (word counter red past limit, button
disabled) · loading (spinner + "Reading the request and checking every quote…", button disabled) · error (message +
"Retry"; mentions offline mode when the server is in model mode) · results (scrolled to and focused; server
warnings shown under the Step 2 heading).

## 5. Copy format (plain text / Markdown)
```
# Draft brief
> Draft for discussion with your client. This is not a contract or legal advice. Confirm open points before you start work.

## Original request
> (each line of the request prefixed with "> ")

## Deliverables checklist
- [x] Deliverable: "website"
- [~] Design direction: To be confirmed (client wrote "modern")
- [ ] Pages / page count: To be confirmed
- [!] Budget: To be confirmed (check manually)

## Confirmed requirements
- Deliverable: "website" (client's words)
- Extra hosting notes (added by you)

## Unclear wording
- Design direction: "modern"

## Missing decisions
- Pages / page count

## Questions for the client
1. ...

Readiness: 20% (1 confirmed × 1 + 2 unclear × 0.5 = 2 of 10). Measures checklist coverage, not request quality.
```
With no confirmed requirement, that section starts with `- To be confirmed`, followed by any points the user added.
Other empty sections read `- None`.
