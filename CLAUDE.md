# Homebase

A personal web app that gathers my coursework into one place.

## The App

- **What it does:** assignments and deadlines from Canvas, Cengage OWL, cs124.org and other sites I teach it, in one chronological task list; important emails (course announcements and mandatory items) from my @illinois.edu address (forwarded to Gmail) and Gmail; plus Focus, Study, Grades and Weather tabs, reminders, and a theme editor. `PLAN.md` has the full feature list, decisions, and history.
- **Platform and stack:** web app in TypeScript + React, built with Vite. A small server (`server/api.ts`) answers `/api` routes, such as fetching the Canvas feed, since Canvas blocks browsers from reading it directly. The same routes run in the Vite dev server and in a Cloudflare Worker (`server/worker.ts`, `wrangler.toml`) that serves the online copy.
- **Companion pieces:** an Edge/Chrome extension in `extension/` (site blocking during focus, Canvas/OWL/site checks, grades), and a separate Cloudflare Worker in `cloud/` that sends reminders while the app is closed.
- **Next:** see **Next** in `PLAN.md`.

## Run, Test, Deploy

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit and screen tests (Vitest)
npm run build
npm run tasks      # real-browser tests (Playwright), see browser-tests/README.md
npm run deploy     # build and publish to Cloudflare
```

`README.md` has the setup details (Gmail OAuth keys in `.env`, the extension, the cloud worker).

## Standing Corrections

- I say what done looks like before I ask for a change.
- Every new or changed feature gets an entry in the 📖 Guide catalog (`src/guide/features.ts`): what it does, where to find it, and the day it was added (2026-10-20).
- Before implementing a plan, state it in a sentence or two and wait for me to speak up (2026-10-26).
- Don't teach as we work; explain what was built or decided only when I ask, and ask me questions about it only when I ask you to (2026-12-07).

## Keeping PLAN.md

`PLAN.md` is the running plan and history, and Claude keeps it. Read it at the start of a session and update it when something changes, before committing:

- **The app:** what it does and why.
- **Done:** features that work, newest last, one line each, dated.
- **Next:** what to build next, in order.
- **Decisions:** each significant choice, with the reason and the alternatives considered.
- **Problems:** bugs or obstacles that took real effort, what caused them, and how they were resolved.

Do not invent progress or reasons I did not give; if a reason is unclear, ask.

## Conventions

- **Code:** follow standard TypeScript style and formatting; treat compiler and linter warnings as bugs and fix the cause; descriptive names; no dead code or TODOs that won't get done; extract a helper when five or more lines repeat.
- **Tests:** add at least one test for each feature, focused on what a user does and sees. When fixing a bug, add a test that fails without the fix. Build and run the tests before committing.
- **Every state:** each screen handles loading, empty, populated, and error, and every action gives visible feedback. A first-time user should be able to use a screen without being told how.
- **Security:** no secrets in source code or chat (they go in `.env`, which git ignores, or in Wrangler secrets); validate input; HTTPS only; don't log tokens or personal data.
- **Git:** commits are small, build, and explain why. Keep `.env`, `dist/`, and `node_modules/` out of git. Never force-push or rewrite history.
