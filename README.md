# BriefReady

BriefReady turns a vague client request into a draft brief that separates what the client confirmed, left unclear or did not say.
Every Confirmed or Unclear point shows the client's exact words, so nothing is presented as agreed without a quote.

**Live link:** <https://briefready-one-sooty.vercel.app/> (no login, no key)

To try it, open the link, click **Vague website**, then **Analyse request**.

Team hackmeduo: KA Abhinav and Shreya Chandel. The full Round 3 write-up is in
[docs/ROUND3_SUBMISSION.md](docs/ROUND3_SUBMISSION.md).

## Requirements

- Node.js 22.12 or newer, below 25 (check with `node --version`)
- git

You do not need an API key.

## Run it on your computer

```bash
git clone https://github.com/abhinavakku513-collab/briefready.git
cd briefready
npm install
npm run dev
```

Open **http://localhost:5173**. Stop the app with Ctrl+C.

`npm run dev` starts the page on port 5173 and the API on port 8787. If 5173 is taken, the terminal prints the address
to open instead. Port 8787 must be free.

To run the production build instead, on one port:

```bash
npm run build
npm start
```

Open **http://localhost:8787**.

## Run the tests

```bash
npm test
```

Expected result: 1,176 tests pass in 53 files. The tests use no network and no key.

## Run the evals

The evals compare the tool's labels with the labels we expect.

```bash
node evals/run_eval.js --provider fake --set all
node evals/run_eval.js --provider fake --set survey
```

- `--provider fake` means the offline rules: no key, no cost.
- The first command runs every set and rewrites the main and types reports. The second rewrites the survey report. The
  reports are in [evals/results/](evals/results/).
- Only dates and timings should change. To undo that, run `git restore evals/results`.
- To run one set, use `main`, `types`, `survey`, `merge` or `drift`. See [evals/README.md](evals/README.md).

| Set | Agreement with the expected labels |
|---|---|
| Survey requests, held out (15 requests) | 107/144 (74.3%) |
| Main set (15 requests) | 72/79 (91.1%) |
| Project types set (17 requests) | 158/172 (91.9%) |

The survey figure is the best guide to new requests, because no rule was written while looking at those messages. The
other two sets were known while we wrote the rules, so their numbers are likely too high.

## What works offline

Everything in the six steps below works with no API key. The app labels requests with fixed rules, not an AI model, and
the live link runs the same way. After `npm install`, the local app needs no internet connection, except for voice
dictation, which uses the browser's speech service.

There is also a code path that uses Claude for the first analysis. It is unit-tested but has **never been run against the
real API**. To try it, run `cp .env.example .env`, set `LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` in `.env`, and
restart the app. It costs money. Never commit `.env`.

## The six steps

1. **Paste** the client's request, or click an example.
2. **Review** each checklist item: Confirmed, Unclear, Missing or Unverified, with the client's words highlighted.
3. **Edit the draft brief**, then copy, download or print it.
4. **Merge the client's reply.** Open points are filled only when the reply's exact words back them up. If the reply
   contradicts a confirmed point, you see both quotes and choose.
5. **Copy the questions** for the client, most important first.
6. **Check a later message** for new requests, changed values and dropped items that go beyond the brief.

On screen, the reply box sits under the draft brief without a number, so the numbered headings run from 1 to 5.

## The five project types

BriefReady detects the type and shows the words that led to it. You can change it with a dropdown.

| Type | Checklist items |
|---|---|
| Website | 10 |
| Mobile app | 11 |
| Logo and branding | 11 |
| Restaurant or small business site | 10 |
| General (anything else) | 6 |

## Folder map

```
api/        request handlers: analyze, merge, drift, health
lib/        shared logic: quote check, checklists, type detection, labelling, merge, drift
web/        the React page
server/     local Node server for the API and the built page
evals/      eval runner, with data/, results/ and notes/
docs/       product, engineering and history documents (start at docs/README.md)
scripts/    optional check against the real Anthropic API (needs a key, costs money)
```

Unit tests sit next to the code they test.

## Known limits

- **Labels can be wrong.** On the held-out survey requests, the rules matched 13 of 26 expected Confirmed labels, 20 of 36
  Unclear and 74 of 82 Missing. Check each point before you rely on it.
- **A real quote can still have the wrong label.** The quote check proves the client wrote the words, not that they
  answer that checklist item.
- **English only.** Other languages show a warning, and labels may be wrong.
- **Size:** 3,000 words per message, 100 KB per request and 10 client replies per brief.
- **Rate limit:** 20 requests per 10 minutes per visitor for each of analyse, merge and the later-message check. It is
  counted per server instance, so it is approximate on the live link.
- **Nothing is saved on our server.** Work stays in the browser tab and is lost when the tab closes. There are no accounts
  or sharing links.
- **Voice dictation** needs a browser with speech recognition, and may send audio to the browser's speech provider. We have
  tested it only in desktop Chrome and iPhone Safari.

## How this was built

Built by Abhinav and Shreya with Claude as a coding assistant; the test sets, labels, decisions and checks are ours.

Claude drafted the held-out labels before the tool was run on those requests, and we reviewed them. Details are in
[docs/ROUND3_SUBMISSION.md](docs/ROUND3_SUBMISSION.md).
