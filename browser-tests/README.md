# Browser tests

Real-browser tests for Homebase (Playwright + Chromium), run locally. They don't run on GitHub
Actions.

| Command | What it does |
| --- | --- |
| `npm run tasks` | Every `*.task.ts` file at phone and laptop size, about 45 seconds:<br>• `everyday`: Canvas link, add and check off, daily tasks, flashcards, Simplify, dark mode<br>• `findAndSave`: Search, keyboard shortcuts, backup and restore<br>• `looks`: screenshots compared with saved pictures (`looks.task.ts-snapshots/`)<br>• `time`: one evening on a fake clock, across a due time, a focus session, and midnight<br>• `email`: the Email tab against a stand-in Gmail, including Gmail down and an expired sign-in<br>• `extension`: the Edge extension loaded into Chromium (laptop only)<br>• `bigSemester`: 600 assignments and 40 decks, timing 100 check-offs |
| `npm run simulate` | The simulated user: random but realistic actions (150 per screen size), checking after each one that the app agrees with what it did. About 30 seconds. `SIM_STEPS=300` for more, `SIM_SEED=4242` to repeat a run exactly. |
| `npm run daily` | Both, at most once a day. The scheduled task runs this. |
| `npm run mutate` | Stryker mutation testing of the logic tests (not a browser test; about 11 minutes). |

They test the online app with made-up data: Canvas and Gmail are answered inside the browser
(`serveFakeCanvas`, `serveFakeGmail` in `setup.ts`), and a fresh browser has no real sign-in or
cloud link, so they never touch real accounts. To test the
laptop copy instead: `HOMEBASE_URL=http://localhost:5173 npm run tasks`.

**After changing how a screen looks on purpose**, save new pictures for `looks`:
`npx playwright test --config playwright.config.ts looks --update-snapshots`, and look at them
before committing.

**Reports** are in `test-reports/` (not committed): `tasks/html` and `simulate/html` have the full
report with screenshots of any failure; open `index.html`. `daily-log.txt` is the last daily run's
output.

**Results in 🩺 Health.** After each run, `run.ts` sends a short summary to the cloud worker. It
needs one line in `.env` (never committed):

```
HOMEBASE_CLOUD_LINK=<the link code from ☰ More → 🔔 Reminders → Link another device>
```

**The daily run** is a Windows scheduled task, "Homebase daily tests", that runs at sign-in,
unlock, and 8 AM, at most once a day. Set it up or remove it with:

```
powershell -ExecutionPolicy Bypass -File browser-tests\schedule-daily.ps1
powershell -ExecutionPolicy Bypass -File browser-tests\schedule-daily.ps1 -Remove
```
