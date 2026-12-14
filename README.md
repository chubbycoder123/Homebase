# Homebase

A web app that collects all of your Canvas assignments into one list sorted by due date. Overdue work you haven't checked off appears at the top, followed by what's due in the next 7 days and everything after that.

## Setup

You need [Node.js](https://nodejs.org/) (LTS). Then, from this folder:

```bash
npm install
```

## Run

```bash
npm run dev
```

Open http://localhost:5173 and paste your Canvas calendar feed link (Canvas → Calendar → **Calendar Feed**, bottom right). The link is private: the app keeps it only in your browser, and it is never stored in this repository.

## Email setup (Gmail)

The Email tab reads Gmail directly from the browser with read-only access. It needs a Google OAuth client ID and client secret:

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and enable the **Gmail API**.
2. Under **Google Auth Platform**, set up the consent screen (audience: External) and add your Gmail address as a **test user**.
3. Under **Clients**, create an OAuth client of type **Web application** with `http://localhost:5173` as an authorized JavaScript origin.
4. Copy `.env.example` to `.env`. Put the client ID in `VITE_GOOGLE_CLIENT_ID` and the client secret in `GOOGLE_CLIENT_SECRET`. Restart `npm run dev`.

The client secret lets the app's server keep you signed in: it trades Google's one-time sign-in code for a long-lived refresh token, which it keeps in an HttpOnly cookie, and hands the page short-lived access tokens. The secret is only read by the server, never sent to the browser, and `.env` is never committed. While the Google app is in Testing mode, Google ends the saved sign-in after 7 days.

## Flashcards

The Study tab makes flashcards from pasted notes by finding definitions written in common patterns (`Term: definition`, `Term - definition`, `Term is a …`, `Term means …`, `Term refers to …`) in `src/study/extract.ts`. It runs in the browser, so there is no API key or cost. Decks are saved in the browser's `localStorage`.

## Site blocking during focus (Edge or Chrome extension)

A web page can't block other sites, so the Focus tab works with a small extension in `extension/`. While a focus session is counting down, it sends the sites on your block list (Focus → Timer settings) to a "Back to focus" page; breaks, pauses, and the end of the session unblock them, even if the app was closed.

1. On the Focus tab, click **Download blocker extension (.zip)** in the Blocked sites card and extract it (or use this project's `extension` folder directly).
2. Open `edge://extensions` (or `chrome://extensions`), turn on **Developer mode**, click **Load unpacked**, and choose the `coursework-focus-blocker` folder.
3. Reload the app. The Blocked sites card shows "Extension connected".

**Updating by itself (on the laptop with this project):** load the project's own `extension` folder with **Load unpacked** instead of a downloaded copy. Every 5 minutes, and whenever Homebase opens, the extension checks whether `extension/manifest.json` has a newer version than the one running; if so it reloads itself and the open Homebase tabs (`extension/selfUpdate.js`). A downloaded copy never changes, so it never reloads. Edge only updates other copies automatically if the extension is published in its store.

The block list can be edited in the app's Blocked sites card or in the extension's pop-up (click its toolbar icon); the two stay in sync, keeping whichever changed most recently. The zip is built in the browser by `src/focus/zip.ts` from the files in `extension/`.

## Automatic check-off (submitted on Canvas)

The Canvas calendar feed doesn't say what you've submitted, and Illinois doesn't let students make Canvas access tokens. So the Coursework browser extension (version 1.2 or later, the same one that blocks sites during focus) asks Canvas using your Edge sign-in. Each time Canvas loads in the app, assignments you've submitted are checked off, with Undo; one you uncheck stays unchecked. You need to be signed in to Canvas in Edge. Without the extension, nothing changes.

## Cloud reminders (when the app is closed)

A free Cloudflare Worker in `cloud/` sends phone and email reminders even when the app isn't open, using the list the app syncs to it plus your Canvas feed. Setup steps: [cloud/README.md](cloud/README.md).

## Install as an app

With the app running, open it in Edge or Chrome and click the install icon at the right end of the address bar (or the browser menu → Apps → Install this site as an app). It opens in its own window with the Homebase icon. On your laptop it needs `npm run dev` running; the online version (see Deploying) works anywhere, including "Add to Home screen" on a phone. The icons in `public/` are a navy house with an orange roof and a check mark on cream; `icon.svg` is the design, and the PNGs are made from it.

## Test and build

```bash
npm test
npm run build
```

## How it works

- `src/ics.ts` reads the calendar feed (iCalendar format).
- `src/assignments.ts` keeps the assignments, cleans up course names, and sorts them into Overdue / Next 7 days / Later.
- Canvas doesn't let web pages read the feed directly (no CORS headers), so `server/canvasFeed.ts` fetches it on the app's behalf at `/api/canvas-feed`. It refuses any link that isn't a `canvas.illinois.edu` calendar feed.
- Check-offs are saved in the browser's `localStorage`.

## Deploying

The app is online at https://coursework-dashboard.coursework.workers.dev, on a free Cloudflare Worker (`wrangler.toml`, `server/worker.ts`). The worker serves the built app from `dist/` and answers the same `/api` routes as the dev server (both use `server/api.ts`). The reminder worker in `cloud/` is separate.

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
