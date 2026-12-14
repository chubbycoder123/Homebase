// Reads your CS 124 homework from cs124.org/lessons, which only shows it to signed-in students
// and fills in each lesson's "Homework complete" check after the page loads. So this opens the
// page in a background tab for a moment, waits for the checks, reads the lesson headings, and
// closes the tab.

export const LESSONS_URL = "https://www.cs124.org/lessons";
const SITE = "https://www.cs124.org";
// How long the page gets to load and show the checks before giving up.
const OPEN_WAIT_MS = 30_000;
// Keeps Edge from stopping the extension's background script while it waits (see owl.js).
const KEEP_ALIVE_MS = 10_000;

export class Cs124Error extends Error {}

// Runs inside the cs124.org tab: waits until the lessons and their checks have shown up (the list
// stops changing for a second), then gives each lesson heading's id, date, title, link, and status.
async function readLessonHeadings() {
  const read = () =>
    [...document.querySelectorAll("h3[data-et-id]")].map((heading) => {
      const status = heading.querySelector("[data-status]");
      const link = heading.querySelector("a[href]");
      return {
        id: heading.getAttribute("data-et-id") ?? "",
        date: heading.querySelector("kbd")?.textContent ?? "",
        title: link?.textContent ?? heading.textContent ?? "",
        href: link?.getAttribute("href") ?? "",
        status: status?.getAttribute("data-status") ?? null,
      };
    });
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let previous = "";
  for (let waited = 0; waited < 20_000; waited += 1000) {
    const lessons = read();
    const now = JSON.stringify(lessons);
    if (lessons.some((lesson) => lesson.status !== null) && now === previous) return { lessons };
    if (lessons.length === 0 && /Access Restricted/i.test(document.body?.innerText ?? "") && waited >= 5000) return { signedOut: true };
    previous = now;
    await pause(1000);
  }
  return { lessons: read() };
}

// Opens the lessons page in a background tab and gives what readLessonHeadings found.
export function readLessonsPage(tabs = chrome.tabs, scripting = chrome.scripting) {
  return new Promise((resolve, reject) => {
    let tabId = null;
    let reading = false;
    const finish = (settle) => {
      clearTimeout(timer);
      clearInterval(keepAlive);
      tabs.onUpdated.removeListener(listen);
      if (tabId !== null) tabs.remove(tabId).catch(() => {});
      settle();
    };
    const listen = (updatedId, info, tab) => {
      if (reading || updatedId !== tabId || info.status !== "complete" || !(tab.url ?? "").startsWith(`${SITE}/lessons`)) return;
      reading = true;
      scripting
        .executeScript({ target: { tabId }, func: readLessonHeadings })
        .then(([answer]) => finish(() => resolve(answer?.result ?? { lessons: [] })))
        .catch(() => finish(() => reject(new Cs124Error("Couldn't read cs124.org. Click Refresh to try again."))));
    };
    const timer = setTimeout(() => finish(() => reject(new Cs124Error("cs124.org took too long to open. Click Refresh to try again."))), OPEN_WAIT_MS);
    const keepAlive = setInterval(() => tabs.query({ active: true }).catch(() => {}), KEEP_ALIVE_MS);
    tabs.onUpdated.addListener(listen);
    tabs
      .create({ url: LESSONS_URL, active: false })
      .then((tab) => {
        tabId = tab.id;
      })
      .catch(() => finish(() => reject(new Cs124Error("Couldn't open cs124.org in a tab."))));
  });
}

// "Thu 11/05/2026" as "2026-11-05".
export function lessonDay(text) {
  const match = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text ?? "");
  return match ? `${match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}` : null;
}

// The lessons that have homework (the ones cs124.org gives a status): { id, title, lessonDay, done, link }.
// A lesson's title comes after the date, as in "Thu 11/05/2026: Trees".
export function cs124Homework(lessons) {
  return (lessons ?? []).flatMap((lesson) => {
    const day = lessonDay(lesson.date);
    if (!lesson.id || !day || lesson.status === null || lesson.status === undefined) return [];
    const title = (lesson.title ?? "").replace(/^.*?\d{4}\s*:\s*/, "").replace(/\s+/g, " ").trim();
    const link = (lesson.href ?? "").startsWith("/lessons/") ? `${SITE}${lesson.href}` : LESSONS_URL;
    return [{ id: lesson.id, title: title || "Lesson", lessonDay: day, done: lesson.status === "done", link }];
  });
}

export async function fetchCs124Homework(read = readLessonsPage) {
  const answer = await read();
  if (answer.signedOut) throw new Cs124Error("Sign in to cs124.org in Edge, then click Refresh.");
  return cs124Homework(answer.lessons);
}
