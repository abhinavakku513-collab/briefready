# Deploying BriefReady

Pick one option. Both run the same handlers from `api/`.

| | A) Vercel | B) Render or Railway |
|---|---|---|
| How it runs | Static page from `web/dist`, plus one function per file in `api/` | One Node server (`npm start`) for the page and the API |
| Rate limit and daily cap | Counted per function instance, so looser | One instance, so one count. Resets on restart |
| Watch out for | Preview URLs ask visitors to log in to Vercel | Render's free plan sleeps after 15 minutes without traffic; the next visit takes about a minute |

Platform details below were checked against the hosts' documentation in December 2026. Menu names may change.

## 1. Before you deploy

1. **Set a monthly spend limit in the Anthropic console:** <https://platform.claude.com/spending/spend-limits> →
   **Monthly spend limit** → **Set limit** or **Adjust limit**. Do this before the link is public. The limits inside
   the app are counted in memory and are best-effort, especially on serverless. The console limit is the real ceiling.
   When it is reached, the app should show offline results with a warning.
2. Run `npm test` and `npm run build`. Both must pass.
3. Commit your changes. Run `git status` and check that `.env` is not listed.

### Environment variables

Set these in the host's dashboard. Never commit them and never upload `.env`.

| Name | Value |
|---|---|
| `LLM_PROVIDER` | `anthropic` |
| `ANTHROPIC_API_KEY` | your key. Mark it as secret if the host offers that |
| `ANTHROPIC_MODEL` | `claude-haiku-5-5`, or the model you tested with |

- Optional: `RATE_LIMIT` (default 20 requests per 10 minutes per address), `MODEL_DAILY_CAP` (300), `MAX_WORDS` (3000).
- Do not set `PORT` (the host provides it) or `NODE_ENV`.
- People on the same Wi-Fi usually share one address. For a demo in one room, raise `RATE_LIMIT`, for example to 100.

## 2. Option A: Vercel

`vercel.json` already sets the build command, the output folder and a 60-second function limit.

1. Install the CLI and deploy from the repo root (the folder with `vercel.json`):
   ```
   npm i -g vercel
   vercel
   ```
   Log in when asked, create a new project, and accept the detected settings. If PowerShell blocks the script, type
   `vercel.cmd` instead of `vercel`.

   **The first deployment of a new project goes to production, even without `--prod`.** With no variables set yet,
   it runs in offline mode, so it costs nothing.
2. In the Vercel dashboard, open the project → **Settings** → **Environment Variables**. Add the three variables for
   **Production** and **Preview**. Choose **Secret** for the key.
3. Deploy again. Variable changes only reach new deployments:
   ```
   vercel --prod
   ```
4. Share the **production domain** shown on the project page (like `your-project.vercel.app`). Do not share the long
   URL of a single deployment: by default, those and preview URLs are only open to people logged in to your Vercel team.
5. In the deployment's **Source** tab, check that `.env` is not there. `.vercelignore` keeps it out; Vercel's default
   ignore list covers `.env.local` but not `.env`.

## 3. Option B: Render or Railway

Both deploy from GitHub, so push your commit first.

### Render

1. **New** → **Web Service** → connect the repository.
2. Language **Node**. Build command: `npm install && npm run build`. Start command: `npm start`.
3. Add the three environment variables.
4. Optional: set the health check path to `/api/health`.
5. Create the service and open the `onrender.com` URL.

### Railway

1. **New Project** → deploy from the GitHub repository.
2. In the service settings, set the build command to `npm install && npm run build` and the start command to `npm start`.
3. Add the three environment variables, plus `RAILPACK_NO_SPA` = `1`. Railway's builder treats Vite projects as static
   sites. Without this variable and the start command it may serve only the page, and `/api` will not work.
4. Deploy, then **Settings** → **Networking** → **Generate Domain**.

If a build fails with "vite: not found", use `npm install --include=dev && npm run build` as the build command.

## 4. Request text and logs

BriefReady logs only counts, timings and status totals. The pasted text travels in the POST body, never in the URL.

We found no request-body logging in the three hosts' documentation, and so no switch to turn off:

| Host | What its request logs list |
|---|---|
| Vercel | Method, path, status, search parameters, browser, plus the app's own log lines. Kept 1 hour on Hobby |
| Render | Method, status, URL, client address. Request logs need a Pro workspace |
| Railway | Method, path, status, client address, byte counts |

Do not add a log drain, tracing or a monitoring tool that records request bodies. After your first real analysis, open
the host's logs and check that the pasted text does not appear.

## 5. Visitor address behind the host's proxy

The rate limiter (`clientKey` in `lib/rateLimit.js`) needs the visitor's address, not the proxy's. Each host does this
differently:

| Host | Header used | Why |
|---|---|---|
| Vercel | first entry of `x-forwarded-for` | Vercel overwrites this header, so a visitor cannot forge it |
| Render | `cf-connecting-ip` | Render's proxy only appends to `x-forwarded-for`, so a visitor can forge the first entry and get a fresh limit each time. Cloudflare, in front of Render, sets `cf-connecting-ip` and rejects requests that bring their own |
| Railway | `x-real-ip` | The header Railway documents for the client's address |
| Local or other host | first entry of `x-forwarded-for`, else the socket address | Can be forged if no proxy overwrites it. Check this before using another host |

The app recognises Render by the `RENDER` variable and Railway by `RAILWAY_ENVIRONMENT_NAME`. The hosts set both
themselves. If the header is missing on Render or Railway, the limiter uses the socket address, which may be shared by
many visitors.

This is tested with simulated headers (`lib/__tests__/rateLimit.test.js`), not yet on a live host. **Check it after
deploying.** This sends 21 empty requests, each with a different forged address. They never reach the model, so they are
free. Run it in PowerShell with your URL:

```powershell
1..21 | ForEach-Object { curl.exe -s -o NUL -w "%{http_code} " -X POST -H "Content-Type: application/json" -H "X-Forwarded-For: 198.51.100.$_" -d "{}" "https://YOUR-URL/api/analyze" }
```

- **Expected:** `400` twenty times, then `429`. (If you changed `RATE_LIMIT`, send that many plus one.)
- **All `400` on Render or Railway:** the forged address was accepted. Fix this before sharing the link.
- **All `400` on Vercel:** may only mean the requests reached several instances. Run it again.
- Then open the site on a phone **using mobile data** and analyse an example. It should work. If it is also blocked, the
  limiter is seeing the proxy's address for everyone.
- Your own connection stays blocked for up to 10 minutes after this check.

## 6. Post-deploy check

Do this in a **private window** and again on a **phone**:

- [ ] Open the URL. The page loads without a login, and the "Offline mode" badge is not shown.
- [ ] Click **Vague website**, then **Analyse request**. Results appear, with no warning about offline mode.
- [ ] Edit a row in the brief.
- [ ] Copy the brief and paste it somewhere. Your edit and the "Draft for discussion" notice are both there.

`https://YOUR-URL/api/health` should return JSON with `"provider":"anthropic"` and `"offline":false`. If it returns a web
page, the API is not running. This only shows that a key is set; the analysis above shows that the key works.

### Check that it works without the key

1. Remove `ANTHROPIC_API_KEY` in the host's dashboard. Leave `LLM_PROVIDER` as `anthropic`.
2. Redeploy: on Vercel run `vercel --prod`; on Render or Railway, save and deploy the change.
3. Reload the page and analyse **Vague website** again.
   - [ ] The "Offline mode" badge is shown.
   - [ ] A full result appears with the warning "No API key found, using offline rule-based mode."
4. Put the key back, redeploy, and check that `/api/health` shows `"offline":false` again.

## 7. If something is wrong

| What you see | Likely cause |
|---|---|
| "Offline mode" although the key is set | The variables were added after the last deployment (redeploy), or `LLM_PROVIDER` is not `anthropic` |
| "The model service failed, so this result uses offline rule-based mode." | Wrong key or model name, the spend limit was reached, or the Anthropic API is down |
| "The daily model limit has been reached…" | `MODEL_DAILY_CAP` was reached. It resets at 00:00 UTC |
| "Too many requests from your connection…" | `RATE_LIMIT` was reached for that address. Wait up to 10 minutes |
| Visitors see a Vercel login page | You shared a deployment or preview URL. Share the production domain |

If the key was ever exposed, revoke it in the Anthropic console, create a new one, update the host and redeploy.
