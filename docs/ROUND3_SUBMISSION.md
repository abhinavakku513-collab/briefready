# BriefReady: Round 3 submission

Team hackmeduo: KA Abhinav, Shreya Chandel.

- Live link: <https://briefready-one-sooty.vercel.app/>
- Code: <https://github.com/abhinavakku513-collab/briefready>
- How to run it: [README.md](../README.md)

BriefReady turns a vague client request into a draft brief. Every Confirmed or Unclear point shows the client's exact
words. In Round 3 the brief also stays useful after the first message: it can take in the client's reply, and it can check
later messages for work that was not agreed.

**The public build uses no AI model.** Fixed rules label the text. A code path that uses Claude is built and unit-tested,
but it has never been run against the real API. Every result below is for the fixed rules.

## 1. The three improvements: committed and delivered

The commitments are from section 18 of our submitted Round 2 PDF. Some extra tests come from our Round 2 notes in the repo
(docs/history/ROUND2_SUBMISSION.md).

### Improvement 1: answer merge

| Committed in the Round 2 PDF, section 18.1 | Delivered |
|---|---|
| **What it is:** "The user pastes the client's reply to the questions. BriefReady matches each answer to an open item, checks the quote against the reply with the same verifier, and upgrades the item to Confirmed when it passes. It then shows what changed." | Yes. A "What changed" panel shows the old status, the new status and the new quote. A vague or hedged answer ("maybe 20k") moves an item to Unclear at most |
| **How we will show it works:** "Test replies that answer some questions, contradict the request, or answer nothing, with tests that no item is upgraded without a verified quote." | Yes. `evals/data/merge_cases.csv` has all three kinds of reply. The quote check runs on every reply. Wrong upgrades: 1 before fixes, 0 after |

**Extra tests from our Round 2 notes**

| Test | Result |
|---|---|
| "The deadline is 14 March" moves Deadline from Unclear to Confirmed | Passes |
| An unrelated sentence changes nothing | Passes. The page says "No new answers found in this reply." |

We also added:
- **Conflicts.** If a reply gives a different value for a confirmed point, the brief does not change. The user sees both
  quotes and picks one.
- **Several replies.** Up to 10 per brief. Each quote shows which message it came from.

### Improvement 2: checklists for more project types

| Committed in the Round 2 PDF, section 18.2 | Delivered |
|---|---|
| **What it is:** "We will add checklists for mobile apps, logo and branding work, and restaurant or small business sites, and detect the type from the request even when it is not named." | Yes, all three checklists: mobile app (11 items), logo and branding (11 items), restaurant or small business (10 items). The type is detected with weighted keywords. The page shows the words that led to the choice, and the user can change the type |
| **How we will show it works:** "A labelled set of requests for each new type, including real ones where people allow it, with the label results reported per type." | Yes, with few real requests. Types set, all written by us: mobile app 53/55, branding 52/55, restaurant or small business 46/50. Held-out survey set: 25/33, 26/33 and 20/30. The survey has 14 self-reported real requests, which we could not verify. All 14 test type detection, but only 4 have full labels: 1 mobile app, 1 branding, 2 general and no restaurant or small business |

**Extra tests from our Round 2 notes**

| Test | Result |
|---|---|
| "We need a mobile app for deliveries" is an app, asks about platforms, accounts and backend, and not about page count | Passes |
| The CRM hosting request (T22) is general, and its deliverable quote names the CRM | Passes. The quote is "set up an online CRM" |
| Add 5 non-website requests and report agreement per type | Added 17: 5 app, 5 branding, 5 restaurant or small business, 2 general |

An earlier draft of our Round 2 notes in the repo (docs/history/ROUND2_SUBMISSION.md) listed video instead of restaurant or
small business; the submitted PDF did not. We did not build a video checklist.

### Improvement 3: scope drift check

| Committed in the Round 2 PDF, section 18.3 | Delivered |
|---|---|
| **What it is:** "The user pastes a later message from the client. BriefReady compares it with the agreed brief and flags anything new that was not agreed, quoting the exact line." | Yes, in three groups: new requests, changed from what was agreed, already in the brief. It can miss requests, as the real example in section 4 shows |
| **How we will show it works:** "Test pairs of a brief and a later message, with hand-marked new requests, checking that every flag quotes the later message exactly." | Yes, except that we did not mark the requests by hand. There are 8 held-out pairs, with labels drafted by Claude and reviewed by the team, and 15 development pairs written by Claude. The tool found 7/7 and 10/10 of the expected changes. Every flag quote is checked against the later message, and none failed |

**Extra tests from our Round 2 notes**

| Test | Result |
|---|---|
| With "five pages" confirmed, "can you also add a blog and a sixth page" flags the sixth page | **Partly.** The sentence is flagged as one new request, with a verified quote that covers both the blog and the sixth page. The sixth page does not get its own flag, and it is not shown as a change from five pages |

While re-running this test we found two related gaps:
- "We need 5 pages" style wording with a digit is Confirmed, but "We need five pages" in words is marked Unclear.
- "Can we make it 6 pages?" is shown as a change to the agreed page count. "Can you add a sixth page" is shown as a new
  request.

We also added:
- **Dropped items.** "We don't need the booking after all" is shown as removed.
- **Excluded items.** Asking for something the client had ruled out ("no blog please") is shown as a change.
- **A copyable summary** of the differences to send to the client.

## 2. Features that work today

- Paste a request, or load one of three examples
- Dictate a request by voice, in browsers with speech recognition
- Detect one of five project types and show the words behind the choice
- Change the project type and re-run the analysis
- Label each checklist item Confirmed, Unclear, Missing or Unverified
- Show the client's exact words for each Confirmed or Unclear item, highlighted in the request
- Show a readiness score with its arithmetic
- Edit the draft brief, with anything the user types marked "added by you"
- Copy, download (.md) or print the brief
- Merge up to 10 client replies into the brief
- Show what each reply changed
- Show conflicts with both quotes and let the user choose
- Build a ranked list of client questions to edit and copy
- Check a later message for new, changed, dropped or previously excluded work
- Copy a summary of scope changes
- Warn when pasted text tries to give the tool instructions
- Refuse a message that is clearly not a client request, such as a sales pitch
- Keep the work after a page refresh, in the same browser tab
- Clear everything with "Start over"
- Show a plain message for bad input, timeouts, lost connection and rate limits, with Retry where it can help

## 3. Technical architecture and implementation

```
Browser (React)
  POST /api/analyze   request           -> items, questions, readiness score
  POST /api/merge     brief + reply     -> updated items, changes, conflicts
  POST /api/drift     brief + message   -> flags only; the brief does not change
Server (plain Node handlers, no database)
  check input -> detect type -> label with rules -> check every quote -> build questions and score
```

| Part | Choice |
|---|---|
| Page | React 19, Vite 8, Tailwind CSS 4 |
| Server | Plain Node.js handlers. The same files run locally and as Vercel functions |
| Labelling | Our own fixed rules in `lib/` |
| Model path | Claude through the Anthropic API, for the first analysis only. Not run against the real API |
| Input checks | zod 4 |
| Tests | Vitest 5 |
| Storage | None on the server. The browser tab keeps the current work |

**How the main parts work**
- **Quote check.** A quote must appear in the message it is said to come from. Only letter case, spacing and the style of
  quote marks and dashes may differ. If it does not match, it is never shown as the client's words.
- **Type detection.** Each type has strong, medium and weak keywords. A type wins only with at least 2 points and a lead of
  2 points. Otherwise the general checklist is used.
- **Merge.** The browser sends the brief back with the reply, and the server checks every quote again. A changed or forged
  brief cannot add a false quote.
- **Drift check.** The later message is split into sentences and list lines. Requests are compared with the agreed items by
  value (pages, budget, dates) and by words that are not in the agreed text.
- **Questions and brief text** come from fixed templates and the client's quotes. No model writes them.

Full details are in [ARCHITECTURE.md](engineering/ARCHITECTURE.md) and [SECURITY.md](engineering/SECURITY.md).

## 4. Testing

### Unit tests

`npm test` passes 1,176 tests in 53 files. At the end of Round 2 it was 484 tests in 28 files. Nothing is skipped. The
tests use no network.

| Folder | Files | Tests |
|---|---|---|
| `lib/` | 22 | 630 |
| `web/` | 20 | 352 |
| `api/` | 5 | 108 |
| `evals/` | 6 | 86 |

### Summary of label agreement

| Set | Requests | Agreement | Type detected correctly | Seen while writing rules? |
|---|---|---|---|---|
| Main set | 15 (13 written, 2 real) | 72/79 (91.1%) | 11/15 | The 13 written ones, yes |
| Project types set | 17 (all written by us) | 158/172 (91.9%) | 17/17 | Yes |
| **Survey set** | 15 fully labelled | **107/144 (74.3%)** | 14/15 | **No** |

In all three sets, every quote shown was found in the request and no quote was invented. This shows that the quotes are
real. It does not show that the labels are right.

**Main set.** Round 2 was 71/79. The one extra match is in the 2 real requests (13/16 to 14/16). The eval now scores each
request on the checklist its labels were written for, so this is not a clean before-and-after gain. Three of the four type
mismatches are on purpose: a salon, a clinic and a bakery now get the small business checklist.

**Project types set.** Mobile app 53/55, branding 52/55, restaurant or small business 46/50, general 7/12. We corrected the
rules while looking at this set, so the numbers are likely too high.

### Held-out survey set

Held out means that no rule was written while looking at the messages. We ran an anonymous form and got 61 responses. After
removing junk, copies and messages that were not requests, we kept 37 requests and one edge case.

- **14 are self-reported real** and **23 were written by volunteers for the form.** We could not check the 14.
- All 37 test type detection. 15 of them, 3 per type, have a label for every checklist item.
- **Claude drafted the labels before the tool was run, and the team reviewed them.** They are not independent human labels.

| Measure | Result |
|---|---|
| Label agreement, before any fixes | **107/144 (74.3%)** |
| Items we expected to be Confirmed | 13/26 (50.0%) |
| Items we expected to be Unclear | 20/36 (55.6%) |
| Items we expected to be Missing | 74/82 (90.2%) |
| Type detected correctly, all 37 | 31/37 (83.8%) |

Agreement is still 74.3% after the fixes below. The fixes were for merge, drift and non-requests, not for these labels.

By type: website 26/30, branding 26/33, mobile app 25/33, restaurant or small business 20/30, general 10/18.

The rules are best at noticing what is missing. When the client did give an answer, the rules matched our label only about
half the time.

### Merge and drift held-out sets, before and after fixes

We wrote these small sets ourselves: 6 reply cases with 14 expected results, and 8 drift pairs.

| Measure | Before fixes | After fixes |
|---|---|---|
| Merge: expected result | 12/14 | 14/14 |
| Merge: wrong upgrades | 1 | 0 |
| Merge: conflicts caught | 0/1 | 1/1 |
| Drift: expected changes found | 7/7 | 7/7 |
| Drift: false flags | 1 | 0 |
| Drift: false alarms on pairs with no change | 0/3 | 0/3 |
| Sales pitch turned into a brief (survey edge case) | 1 of 1 | 0 of 1 |

**The "after" column is not a held-out result.** We read the four failing cases (M02 and M04 in merge, D04 in drift, and the
sales pitch E01) to find the causes, so they no longer count as unseen. Only the "before" column shows how the rules did on
new text.

### One real client example, before and after fixes

A client gave written consent to use two WhatsApp messages about changes to an existing website. Names and links were
removed. We treated the first list as the agreed work and the second as the later message. Their order is assumed, and
neither is an original project brief. Before running the tool, Claude listed 7 new requests it should flag and 3 unclear
cases that count neither way.

| | Before fixes | After fixes |
|---|---|---|
| Expected new requests flagged | 1 of 7 | 6 of 7 |
| "My initial feedback and view." wrongly flagged | No | No |

- Both counts include the flag for point 1, which quotes the scroll banner and the line about running ads together.
- Still missed after the fixes: "Add about page".
- The fixes came from reading this example, so **it no longer counts as unseen.**
- It also shows wrong labels that are still there. The tool marked a bartender's price ("Starting from Rs.5000 for full
  day") as the Confirmed project budget. It took "to live bar service" as a deadline clue. One removal flag quoted an
  unrelated agreed sentence.

The messages and the expected list are in [REAL_EXAMPLE.md](../evals/notes/REAL_EXAMPLE.md). That file does not record the
results. We measured them on 19 December 2026 by running the code from just before the fixes (commit `e3bf44d`) and just
after (`f2a2166`), with the project type the tool detected (general).

### Live checks

- **Desktop Chrome on Windows, 18 December 2026, live site, run by Claude through the browser, at our request:** bad input for analyse, merge and drift; prompt
  injection; tampered quotes; HTML in replies; the rate-limit message; refresh with an open conflict; "Keep original" and
  "Use reply" after a refresh; 44 px controls; and the layout at phone width (375 px). All passed, except for the gaps
  listed in this document.
- **iPhone Safari, 18 December 2026, live site, by Shreya, by hand:** the offline error and Retry; refresh keeps the work;
  merge; conflict; scope drift; Download .md; Print; Dictate; the "Start over" confirmation; empty, emoji-only and too-long
  input; and "aaaaaa", which shows the short-request warning and a 0% score. All worked.
- **Live API, 19 December 2026:** the live page serves the same script and style files as a fresh build of commit
  `f2a2166`. Example requests sent to the live analyse, merge and drift addresses gave the same results as our local copy.
- **Fresh clone, 19 December 2026:** every command in the README for offline use worked in a new clone on Windows with Node
  24.
- **Small screen, 17 December 2026:** the main journey was run in headless Chrome at 375 px wide, with keyboard only,
  against a local build.

### What was not tested

- The Claude path against the real API: no accuracy, cost or speed figures.
- Edge, Firefox and Chrome on Android.
- Voice dictation outside desktop Chrome and iPhone Safari.
- Screen readers.
- Automated browser tests: the page tests in `npm test` use a small simulated page, not a real browser.
- Heavy use by many people at once.
- Whether the tool saves freelancers time. No time study or interviews were done.
- Agreement between independent human labellers.

## 5. What else changed after Round 2

- **Round 2 bugs.** "With" no longer makes a clear feature Unclear. "Feedback" no longer counts as naming an approver.
  Browsers without dictation now show a message.
- **Errors.** Requests stop after 15 seconds and offer Retry. Bad input gives a short plain message. A page crash shows a
  "Start over" screen.
- **Refresh.** Work, edits, merged replies and open conflicts stay after a page refresh.
- **Non-requests.** A greeting or a clear sales pitch is refused instead of turned into a brief.
- **List numbers.** The "8)" at the start of a line is no longer read as a page count or an amount.
- **Phones.** Buttons and menus are at least 44 px tall on touch screens.
- **First-time use.** Each empty step explains what it will show and what to do first.
- **Evidence.** We added the survey, the project types set, the merge and drift sets, and the real example.
- **Repository.** Documents and evals are grouped into folders.

## 6. Known gaps

- The rules matched only half of the expected Confirmed labels on new requests.
- No AI model has been run in the product.
- Two requests joined in one sentence can become one flag, as in the "sixth page" test.
- Page counts written as words are often marked Unclear.
- A quote can be real and still be attached to the wrong checklist item.
- The test sets are small. One changed label moves survey agreement by 0.7 points.
- English only.
- Email threads must be cleaned by hand before pasting.
- Work is lost when the tab closes, and a brief cannot be shared by link.
- The client confirmation sheet, on our Round 1 plan, is not built.
- The rate limit is counted per server instance, so it does not stop a determined attacker.

## 7. Roadmap

1. **Run the model path.** Run Claude on the same test sets and measure accuracy, cost per request and response time. Compare
   it with the 74.3% the rules reach on the survey set before deciding whether to turn it on.
2. **Call summaries and AI notes as input.** Accept meeting notes as well as messages. A summary is not the client's own
   wording, so its quotes need a separate label.
3. **Client confirmation sheet.** A one-page list of agreed points for the client to confirm.
4. **Email thread cleaning.** Remove quoted replies and signatures before the analysis.
5. **More project types.** Video is the first candidate.
6. **Save and share.** Keep a brief after the tab closes and send it by link. This needs storage, so it also needs privacy
   and deletion rules.
7. **Hindi and other languages.** New rules or a model, with a labelled test set for each language.
8. **Ask for style examples.** Style and taste can't be judged from text. When a client writes "modern", ask for two or three
   examples they like.
