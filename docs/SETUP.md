# Setup

## 1. Requirements
- Node.js 22.12 or newer (`node -v`). Git. VS Code (optional). Claude Code installed.
- An Anthropic API key only for real-model mode (https://console.anthropic.com). Offline mode needs none.

## 2. First run
```bash
unzip briefready-starter.zip && cd briefready
npm install
cp .env.example .env          # Windows PowerShell: copy .env.example .env
npm test                      # 375 passed
npm run dev                   # web http://localhost:5173  ·  API http://localhost:8787/api/health
```

## 3. Real model mode
Edit `.env` yourself (Claude Code is denied from reading it):
```
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=<pinned model id from docs.claude.com>
```
Restart `npm run dev`. The header badge changes from "Offline mode" to the model name.

## 4. Git
```bash
git init && git add . && git commit -m "BriefReady starter kit"
# create an empty GitHub repo, then:
git remote add origin https://github.com/<you>/briefready.git
git push -u origin main
```
`.env` is in `.gitignore`. Check with `git status` before every push.

## 5. Claude Code
Open a terminal in the repo root and run `claude`. It reads `CLAUDE.md` automatically. Paste one prompt from
`docs/build-process/CLAUDE_CODE_PROMPTS.md` per session. Read its plan before letting it edit. Commit after each green phase.
