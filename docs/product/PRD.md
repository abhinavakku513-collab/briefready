# BriefReady: product requirements (Round 2)

Source: Round 1 planning document (hackmeduo, 8 Dec 2026). This file is the build-facing summary.
It describes the Round 2 scope. What Round 3 added is in [ROUND3_SUBMISSION.md](../ROUND3_SUBMISSION.md).

## 1. Problem
Freelancers and small teams get requests like "Build a modern website quickly." The gaps (pages, content,
style, date) appear after work starts, causing unpaid rework and disputes.

## 2. Users
- **Persona A, solo web designer:** needs a request-specific checklist, questions answerable in one reply,
  a short record of what was agreed.
- **Persona B, three-person agency:** needs one shared brief, a clear split between what the client said and
  what is open, and one question list to send as one message.

## 3. The Round 2 workflow (this is what is scored)
1. User opens the link. Sees a short explanation, a text area, and "Try an example" buttons. No login.
2. Pastes a request (English, ≤ 3,000 words). Length and language are checked; warnings shown.
3. Clicks **Analyse request**. Loading state, then results.
4. **Split view:** original text on the left with quoted phrases highlighted (underline + colour) and vague
   words marked; labelled checklist on the right (status, quote, "why this label" line, vagueness ladder).
5. **Readiness score** with arithmetic and the note "measures checklist coverage, not request quality".
6. **Draft brief** (editable): original request quoted; confirmed requirements (prefilled ONLY from Confirmed
   items, each with the client's words); unclear wording; missing decisions; deliverables checklist; questions.
   Anything the user types is marked "added by you".
7. **Client questions:** ranked; top 5 marked "send first"; copy as one message.
8. **Copy brief** (plain text / Markdown) and **Download .md**. Fixed notice included.
Nothing is stored after the session.

## 4. Status definitions (use exactly these in prompt, code and evaluation)
| Status | Rule | Quote |
|---|---|---|
| confirmed | Client's words state a concrete value two people would build the same way (number, date, named tool, named page). | exact, verified |
| unclear | Topic mentioned, but the words are vague or could be read more than one way. | exact, verified |
| missing | Checklist item the request never touches. | none |
| unverified | Model's quote failed verification twice. Shown as a warning, never as client words. | none (warning) |

Confirmed test: *could two developers read this phrase and build different things?* If yes → unclear.
Examples: "modern website" → design direction unclear; "five pages" → pages confirmed; "by 14 March" → deadline confirmed.

## 5. Worked example (acceptance test)
Request: "Build a modern website quickly."
- Confirmed: deliverable ("website"). Unclear: design direction ("modern"), deadline ("quickly").
- Missing: pages, content owner, features, budget, hosting and domain, reference sites, approver.
- Readiness 2/10 = 20%. Top questions: deadline date, page list, content owner, budget, reference sites.

## 6. Features and priority (Round 1 §6.4, cut line §11.4)
| Feature | Priority | Round 2 |
|---|---|---|
| Split view with highlights | Core | build |
| Labelled list with quote + reason | Core | build |
| Editable brief, "added by you" | Core | build |
| Ranked client questions, copy | Core | build |
| Readiness score with arithmetic | Cheap view | build |
| Vagueness ladder | Cheap view | build |
| Why-this-label line | Cheap view | build |
| Copy / download brief (.md) | Needed for "copy it" | build |
| Offline mode (rule-based, no key) | New, demo fallback | build |
| Voice input: "Dictate" fills the request box (browser speech service; tested in desktop Chrome and iPhone Safari only; disabled, with a message, when the browser has no speech recognition) | Cheap view / New | build |
| Rate limit, daily model cap, offline fallback when the model fails | Reliability | build |
| Client confirmation sheet | Cut third | Not built; on the roadmap |
| Answer merge | Cut second | Built in Round 3 |
| Scope drift check | Cut first | Built in Round 3 |

## 7. Non-goals for Round 2
Accounts, saved history, databases, non-English support, email-thread stripping, other project types beyond
website + generic. (Round 3 added mobile app, branding, and restaurant or small business.)
