# AI Daily ☕ — NestJS + SQLite + Groq + Discord

A local-first daily AI news digest that discovers official announcements and selected open-source releases, deduplicates items, scores relevance, uses Groq to draft concise summaries, and posts to Discord only when qualifying stories exist.

## Features

- NestJS + TypeScript
- SQLite persistence with Prisma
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

## Prerequisites

- **Node.js**: Version 20.19+, 22.13+, or 24+ (matching project engine requirements)
- **npm** (included with Node.js)
- **Groq API Key**: [Groq Console](https://console.groq.com/keys)
- **Discord Webhook URL**: A Discord channel webhook for posting digests

## Setup Instructions

1. Clone or extract the repository and open a terminal in the project root directory.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create and configure your environment file:
   - Create a `.env` file in the project root (you can reference `.env.example` if available or configure required variables).
   - Set required variables: `GROQ_API_KEY`, `DISCORD_WEBHOOK_URL`, and `ADMIN_TOKEN`.
   - Configure sources (`RSS_FEEDS`, `GITHUB_REPOS`, etc.) as needed.
4. Generate the Prisma client and initialize/update the SQLite database schema:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   ```
5. Build the project:
   ```bash
   npm run build
   ```

## Project Scripts & Available Commands

The following commands are defined in `package.json` and supported by the project configuration:

### Development & Execution
- **`npm run start:dev`**: Start the application in development mode with watch-mode enabled (`nest start --watch`).
- **`npm run start:debug`**: Start the application in debug mode (`nest start --debug --watch`).
- **`npm run start`**: Run the compiled production application (`node dist/main.js`).

### Build, Lint, & Formatting
- **`npm run build`**: Compile the TypeScript NestJS application (`nest build`).
- **`npm run lint`**: Run ESLint across source files (`eslint "src/**/*.ts"`).
- **`npm run format`**: Format source files with Prettier (`prettier --write "src/**/*.ts"`).

### Database Management (Prisma)
- **`npm run prisma:generate`**: Generate Prisma client artifacts (`prisma generate`).
- **`npm run prisma:migrate`**: Create and apply database migrations (`prisma migrate dev`).
- **`npm run prisma:studio`**: Open Prisma Studio to inspect and manage the database (`prisma studio`).

### Manual Digest Execution
- **`npm run digest:run`**: Run a one-shot manual digest script after building (`node dist/scripts/run-digest.js`).

## Usage & API Endpoints

When running the application (`npm run start:dev` or `npm run start`), the following endpoints are available:

- **Health Check**:
  ```bash
  curl http://localhost:3000/api/health
  ```
- **Trigger Manual Digest (Protected)**:
  ```bash
  curl -X POST http://localhost:3000/api/admin/run \
    -H "x-admin-token: YOUR_ADMIN_TOKEN"
  ```
- **View Recent Digests (Protected)**:
  ```bash
  curl http://localhost:3000/api/admin/recent \
    -H "x-admin-token: YOUR_ADMIN_TOKEN"
  ```

## Source Configuration & Environment Variables

- `RSS_FEEDS`: JSON array of `{ "name", "url", "domain", "category" }`
- `GITHUB_REPOS`: comma-separated repository names such as `ollama/ollama,huggingface/transformers`
- `GITHUB_TOKEN`: optional, improves GitHub API rate limit
- `LOOKBACK_HOURS`: default 36 hours
- `MIN_SCORE`: default 65
- `MAX_ITEMS`: clamped to 0–5

Suggested feed categories: `tools`, `research`, `open-source`.

## Security

- Never commit `.env` or expose secrets (`DISCORD_WEBHOOK_URL`, `GROQ_API_KEY`, `ADMIN_TOKEN`).
- Restrict the manual administrative endpoints using a secure shared token.
- Do not send private or sensitive content to the LLM.
- Verify source URLs and feed domains.
