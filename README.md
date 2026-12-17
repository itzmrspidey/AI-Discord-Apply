# AI Daily ☕ — NestJS + SQLite + Groq + Discord

A local-first daily AI news digest that discovers official announcements and selected open-source releases, deduplicates items, scores relevance, uses Groq to draft concise summaries, and posts to Discord only when qualifying stories exist.

## Features

- NestJS + TypeScript
- SQLite persistence with Prisma (database file persists on your self-hosted runner)
- RSS/Atom source adapters and GitHub Releases API adapter
- Configurable source list and repositories
- Canonical URL normalization and duplicate suppression
- Deterministic relevance scoring before LLM use
- Groq structured JSON summaries
- Discord webhook publisher with rate-limit retry and message chunking
- Daily schedule at 08:00 `Asia/Kolkata`
- No empty Discord messages
- Protected manual run and recent-digest endpoints

> This is a practical starter, not a guarantee that every default RSS URL works forever. Validate feed URLs and source terms during setup. RSS feed membership alone is not enough to prove an item is official: this implementation only marks a feed item official when its linked URL is on the configured publisher domain. GitHub releases are fetched from GitHub's API for explicitly configured repositories.

## Requirements

- Node.js 20.19+, 22.13+, or 24+
- A Windows PC that can be online at the scheduled run time, or another supported self-hosted runner
- Groq API key: https://console.groq.com/keys
- Discord channel webhook

## GitHub Actions with a persistent local SQLite file

The included workflow is configured for a **Windows x64 self-hosted runner**. This is intentional: GitHub-hosted runners are temporary, but your own runner keeps `prisma/dev.db` on disk between runs.

1. Push this project to a GitHub repository.
2. In the repository, open **Settings → Secrets and variables → Actions**. Add repository secrets `GROQ_API_KEY` and `DISCORD_WEBHOOK_URL`. Add variables `GROQ_MODEL`, `RSS_FEEDS`, and `GITHUB_REPOS` if you want to override the defaults. Do not create a `DATABASE_URL` secret for the included workflow.
3. Open **Settings → Actions → Runners → New self-hosted runner**, choose Windows and x64, then follow GitHub's current instructions to download and configure the runner on your PC. Keep the default labels `self-hosted`, `Windows`, and `X64`.
4. Start the runner (or install and start its service using GitHub's instructions). Your PC must be awake, online, and the runner connected when the job runs.
5. In **Actions → AI Daily Digest**, select **Run workflow** once to test. The daily schedule is 02:30 UTC (08:00 India time).

The workflow sets `clean: false` for checkout so the ignored SQLite database is not removed between runs. Avoid running multiple copies of the bot against the same database at once. Back up `prisma/dev.db` periodically if its history matters.

## Setup

1. Extract the ZIP and open a terminal in the project directory.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env`. The default `DATABASE_URL="file:./dev.db"` stores the database at `prisma/dev.db`; no database server or database API key is required.
4. Add your `GROQ_API_KEY`, `DISCORD_WEBHOOK_URL`, and `ADMIN_TOKEN` to `.env`.
5. Edit `RSS_FEEDS` to keep the source feeds you want. The value must be a valid JSON array in one line when used in `.env`. `GITHUB_REPOS` is comma-separated.
6. Generate Prisma client and create/update the SQLite schema:

   ```bash
   npx prisma generate
   npx prisma db push
   ```

7. Start the app:

   ```bash
   npm run start:dev
   ```

The in-app scheduler runs at 08:00 every day in `Asia/Kolkata` while the NestJS process is running. The included GitHub Actions workflow instead runs a one-shot digest at 08:00 IST on a Windows self-hosted runner and does not start the permanent scheduler. If using the workflow, do not also keep `npm run start:dev` running at 08:00, or both schedulers could attempt a post.

## Test a manual digest

You can trigger a run locally without the API endpoint:

```bash
npm run build
npm run digest:run
```

Or start the app and send a protected HTTP request:

```bash
curl -X POST http://localhost:3000/api/admin/run \
  -H "x-admin-token: YOUR_ADMIN_TOKEN"
```

Health check:

```bash
curl http://localhost:3000/api/health
```

Recent digests:

```bash
curl http://localhost:3000/api/admin/recent \
  -H "x-admin-token: YOUR_ADMIN_TOKEN"
```

## Source configuration

- `RSS_FEEDS`: JSON array of `{ "name", "url", "domain", "category" }`
- `GITHUB_REPOS`: comma-separated repository names such as `ollama/ollama,huggingface/transformers`
- `GITHUB_TOKEN`: optional, improves GitHub API rate limit
- `LOOKBACK_HOURS`: default 36 hours
- `MIN_SCORE`: default 65
- `MAX_ITEMS`: clamped to 0–5

Suggested feed categories: `tools`, `research`, `open-source`. Configure publisher-owned announcement feeds and reputable primary research sources. For GitHub, only add projects whose releases you genuinely want to track.

## Environment variables

See `.env.example`.

## How scoring works

The deterministic score starts at 35, increases for concrete launch/release/feature/research terms, recency, and research/open-source categories, and penalizes promotional or low-signal terms. Items under `MIN_SCORE` never reach Groq. Adjust thresholds after inspecting real candidates.

Groq is instructed to only select supplied candidates and to return item IDs. The application validates IDs, sections, score threshold, and item count. LLM output should still be reviewed during initial testing.

## Security

- Never commit `.env`.
- Never expose `DISCORD_WEBHOOK_URL`, `GROQ_API_KEY`, or `ADMIN_TOKEN`.
- For GitHub Actions, store `GROQ_API_KEY` and `DISCORD_WEBHOOK_URL` in repository Actions secrets. Set `GROQ_MODEL`, `RSS_FEEDS`, and `GITHUB_REPOS` as repository Actions variables. `DATABASE_URL` is set to `file:./dev.db` by the workflow, so no database secret is needed.
- Restrict the manual endpoint from public exposure; it uses a shared token and is intended for trusted/private use.
- Do not send private or sensitive content to the LLM.
- Verify source URLs and feed domains; avoid arbitrary user-submitted feed URLs.

## Known limitations / next hardening steps

- Initial implementation uses a title + canonical URL fingerprint and exact URL uniqueness. It does not yet semantically cluster different URLs covering the same story.
- RSS source URLs can change and some feeds may be unavailable; check logs and update configuration.
- `RSS_FEEDS` must be valid JSON in `.env`.
- GitHub release descriptions are source content and should be treated as untrusted text.
- If a Discord post succeeds but the database transaction fails afterward, a retry can duplicate the Discord message. For stronger delivery guarantees, add a publication outbox and reconciliation step.
- A full Discord bot with slash commands is not included; webhook publishing is sufficient for scheduled digests.
- The included workflow uses a self-hosted Windows runner and `actions/checkout` with `clean: false` so the ignored SQLite file remains in the runner workspace. Do not manually delete `prisma/dev.db`; back it up occasionally if preserving deduplication history matters. Keep the runner PC powered on, connected to the internet, and the runner service online at the scheduled time. Self-hosted jobs use your PC resources and do not consume GitHub-hosted runner minutes, but GitHub Actions still has service-level limits and scheduled jobs can be delayed.
