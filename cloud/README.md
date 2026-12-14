# Cloud reminders

A small Cloudflare Worker that emails your reminders (from your Gmail) even when the app is closed,
so your phone's mail app shows them. Every 5 minutes it reads your Canvas feed and the list the app
last synced to it (added assignments, big events, check-offs, and snoozes), and emails any reminder
that's due — one day and one hour before, once each. While it's connected, the app itself sends
only desktop and phone (ntfy) reminders, so no email arrives twice.

It doesn't send ntfy phone notifications: ntfy.sh turns away requests from Cloudflare's servers
(429 "too many requests" or 522 timeouts, since all workers share a few addresses), so ntfy stays
with the app while it's open.

Everything here runs on Cloudflare's free plan.

## What it stores

In your Cloudflare account's key-value storage (only you can see it): the synced reminder list,
your Canvas feed link, your ntfy topic and email address, which reminders were already sent, and a
send-only Gmail permission. Secrets (the sync key and Google client secret) are kept as Worker
secrets, never in this repository.

## Setup (about 15 minutes)

Run these from the `cloud` folder (`cd cloud`).

1. **Make a free Cloudflare account** at https://dash.cloudflare.com/sign-up, then open
   **Workers & Pages** once so it gives you a `workers.dev` subdomain.
2. **Sign in from the terminal:** `npx wrangler login` (approve it in the browser tab that opens).
3. **Make the storage:** `npx wrangler kv namespace create REMINDERS`, then put the `id` it prints
   into `wrangler.toml` in place of `REPLACE_WITH_KV_ID`.
4. **Upload the worker:** `npx wrangler deploy`. It prints the worker's address, like
   `https://coursework-reminders.yourname.workers.dev`.
5. **Add the secrets** (each command asks you to paste the value):
   - `npx wrangler secret put SYNC_KEY` — the sync key shown in the app under 🔔 Reminders → ☁️ Cloud reminders.
   - `npx wrangler secret put GOOGLE_CLIENT_ID` — the same value as `VITE_GOOGLE_CLIENT_ID` in `.env`.
   - `npx wrangler secret put GOOGLE_CLIENT_SECRET` — the same value as `GOOGLE_CLIENT_SECRET` in `.env`.
6. **Let Google send you back to the worker:** in Google Cloud Console → APIs & Services →
   Credentials → your OAuth client, add this **Authorized redirect URI**:
   `https://coursework-reminders.yourname.workers.dev/google/callback` (your worker's address).
7. **Connect the app:** 🔔 Reminders → ☁️ Cloud reminders → paste the worker's address →
   **Connect**. Then **Connect Gmail to cloud** (approve in the Google tab) and **Send a cloud test**.

Email reminders have to be turned on in the Reminders panel; the cloud uses that setting and address.

## Good to know

- **Gmail permission every 7 days:** while the Google project's consent screen is in *Testing*,
  Google expires saved permissions after 7 days. When that happens the Reminders panel says
  "needs reconnecting"; click **Connect Gmail to cloud** again. To stop that, set the consent
  screen to *In production* (Google shows an "unverified app" warning that only you will see).
- **Hosting the app later:** add its address to `ALLOWED_ORIGINS` in `wrangler.toml` and deploy again.
- **Logs:** `npx wrangler tail` shows the worker's activity live.
- **Turning it off:** 🔔 Reminders → **Turn off cloud reminders** (the app sends phone and email
  itself again while open). `npx wrangler delete` removes the worker.

## Code

- `src/worker.ts` — the requests the app makes (`/sync`, `/status`, `/test`, `/google/start`), the
  Google callback, and the 5-minute check.
- `src/core.ts` — checking synced data, combining it with Canvas, timezones, and the sync key.
- `src/google.ts` — the send-only Gmail connection.
- It reuses the app's own Canvas feed reader and reminder rules from `../src`, so both decide the
  same way. Tests: `npm test` from the project folder; type-check: `npx tsc -p cloud`.
