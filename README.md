# Homebase

Homebase gathers a college student's coursework into one place: every Canvas assignment in a single
list sorted by due date, the emails that actually matter, and tools for focusing and studying. I
built it for myself as a University of Illinois student, so it reads Illinois Canvas
(`canvas.illinois.edu`) calendar feeds.

<!-- Screenshot goes here -->

## Try it

Open **https://coursework-dashboard.coursework.workers.dev**. To look around without connecting
anything, choose **☰ More → 👤 Try as a guest**: you get an empty copy of the app, and everything is
erased when you leave. To see your own assignments, paste your Canvas calendar feed link (Canvas →
Calendar → **Calendar Feed**). The link stays in your browser.

Some parts need more setup:

- **Email** signs in to Gmail through a Google app that is still in testing, so it only works for
  accounts I have added, or with your own Google keys when you run it from the code.
- **Site blocking, automatic check-off of submitted work, and Grades** need the companion Edge or
  Chrome extension, which the app offers to download.

## Run it from the code

You need [Node.js](https://nodejs.org/) (LTS).

```bash
npm install
npm run dev      # then open http://localhost:5173
npm test         # unit and screen tests
npm run build
```

Gmail, the extension, cloud reminders, and deploying are set up as described under
[Setup details](#setup-details) below.

## Built with

TypeScript, React, and Vite; a small server on Cloudflare Workers that fetches the Canvas feed
(Canvas doesn't let browsers read it directly); a Manifest V3 browser extension; and Vitest and
Playwright for tests.

## How it was built

I built Homebase by directing [Claude Code](https://claude.com/claude-code): I decided what to
build and checked the results, and Claude wrote the code. The session logs in
[.claude-sessions/](.claude-sessions/) are the record of how, cleaned of private details before
publication. [PLAN.md](PLAN.md) has the feature history and the decisions along the way.

## Setup details

### Canvas feed

Paste your Canvas calendar feed link (Canvas → Calendar → **Calendar Feed**, bottom right). The link
is private: the app keeps it only in your browser, and it is never stored in this repository.

### Email (Gmail)

The Email tab reads Gmail directly from the browser with read-only access. It needs a Google OAuth
client ID and client secret:

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and enable the **Gmail API**.
2. Under **Google Auth Platform**, set up the consent screen (audience: External) and add your Gmail address as a **test user**.
3. Under **Clients**, create an OAuth client of type **Web application** with `http://localhost:5173` as an authorized JavaScript origin.
4. Copy `.env.example` to `.env`. Put the client ID in `VITE_GOOGLE_CLIENT_ID` and the client secret in `GOOGLE_CLIENT_SECRET`. Restart `npm run dev`.

The client secret lets the app's server keep you signed in: it trades Google's one-time sign-in code
for a long-lived refresh token, which it keeps in an HttpOnly cookie, and hands the page short-lived
access tokens. The secret is only read by the server, never sent to the browser, and `.env` is never
committed. While the Google app is in Testing mode, Google ends the saved sign-in after 7 days.

### Flashcards

The Study tab makes flashcards from pasted notes by finding definitions written in common patterns
(`Term: definition`, `Term - definition`, `Term is a …`, `Term means …`, `Term refers to …`) in
`src/study/extract.ts`. It runs in the browser, so there is no API key or cost. Decks are saved in
the browser's `localStorage`.

### Browser extension (site blocking during focus)

A web page can't block other sites, so the Focus tab works with a small extension in `extension/`.
While a focus session is counting down, it sends the sites on your block list (Focus → Timer
settings) to a "Back to focus" page; breaks, pauses, and the end of the session unblock them, even
if the app was closed.

1. On the Focus tab, click **Download blocker extension (.zip)** in the Blocked sites card and extract it (or use this project's `extension` folder directly).
2. Open `edge://extensions` (or `chrome://extensions`), turn on **Developer mode**, click **Load unpacked**, and choose the `coursework-focus-blocker` folder.
3. Reload the app. The Blocked sites card shows "Extension connected".

**Updating by itself (on the computer with this project):** load the project's own `extension`
folder with **Load unpacked** instead of a downloaded copy. Every 5 minutes, and whenever Homebase
opens, the extension checks whether `extension/manifest.json` has a newer version than the one
running; if so it reloads itself and the open Homebase tabs (`extension/selfUpdate.js`). A
downloaded copy never changes, so it never reloads. Edge only updates other copies automatically if
the extension is published in its store.

The block list can be edited in the app's Blocked sites card or in the extension's pop-up (click its
toolbar icon); the two stay in sync, keeping whichever changed most recently. The zip is built in the
browser by `src/focus/zip.ts` from the files in `extension/`.

### Automatic check-off (submitted on Canvas)

The Canvas calendar feed doesn't say what you've submitted, and Illinois doesn't let students make
Canvas access tokens. So the extension asks Canvas using your browser's sign-in. Each time Canvas
loads in the app, assignments you've submitted are checked off, with Undo; one you uncheck stays
unchecked. You need to be signed in to Canvas in that browser. Without the extension, nothing
changes.

### Cloud reminders (when the app is closed)

A free Cloudflare Worker in `cloud/` sends email reminders even when the app isn't open, using the
list the app syncs to it plus your Canvas feed. Setup steps: [cloud/README.md](cloud/README.md).

### Install as an app

With the app open in Edge or Chrome, click the install icon at the right end of the address bar (or
the browser menu → Apps → Install this site as an app). It opens in its own window with the Homebase
icon. A copy run from the code needs `npm run dev` running; the online version doesn't. The icons in
`public/` are a navy house with an orange roof and a check mark on cream; `icon.svg` is the design,
and the PNGs are made from it.

### How it works

- `src/ics.ts` reads the calendar feed (iCalendar format).
- `src/assignments.ts` keeps the assignments, cleans up course names, and sorts them into Overdue / Next 7 days / Later.
- Canvas doesn't let web pages read the feed directly (no CORS headers), so `server/canvasFeed.ts` fetches it on the app's behalf at `/api/canvas-feed`. It refuses any link that isn't a `canvas.illinois.edu` calendar feed.
- Check-offs are saved in the browser's `localStorage`.

### Deploying

The app is online at https://coursework-dashboard.coursework.workers.dev, on a free Cloudflare Worker
(`wrangler.toml`, `server/worker.ts`). The worker serves the built app from `dist/` and answers the
same `/api` routes as the dev server (both use `server/api.ts`). The reminder worker in `cloud/` is
separate.

First time only:

1. Sign in to Cloudflare: `npx wrangler login`.
2. Give the worker the Google keys (paste each value from `.env` when asked):
   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
3. In Google Cloud → APIs & Services → Credentials → your OAuth client, add the worker's address under **Authorized JavaScript origins**.

Then, after every change:

```bash
npm run deploy
```

This builds the app (with the Google client ID from `.env`) and uploads it.
