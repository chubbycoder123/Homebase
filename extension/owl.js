// Reads your Cengage OWL assignments and which ones you've submitted. OWL has no sign-in of its own
// here: Canvas opens it from a course module, so this asks Canvas for that same link, opens it in a
// background tab for a moment (which signs this browser in to OWL), and reads OWL's assignment table.

import { CANVAS, getAll, parseCanvasJson } from "./canvas.js";

export const CENGAGE_LAUNCH = "https://gateway.cengage.com/";
const OWL_HOST = /(^|\.)cengagenow\.com$/;
const OWL_NAME = /\bowl\b/i;
// How long OWL gets to open before giving up.
const OPEN_WAIT_MS = 30_000;
// Edge stops an extension's background script after about 30 seconds without any extension
// activity; a small call this often keeps it running while it waits for OWL.
const KEEP_ALIVE_MS = 10_000;

export class OwlError extends Error {}

// The module item that opens OWL in each of your current courses.
export async function findOwlCourses(fetchFn) {
  const courses = await getAll(`${CANVAS}/api/v1/users/self/courses?enrollment_state=active&per_page=100`, fetchFn);
  const found = [];
  for (const course of courses) {
    let modules;
    try {
      modules = await getAll(`${CANVAS}/api/v1/courses/${course.id}/modules?include[]=items&per_page=100`, fetchFn);
    } catch {
      // Some courses hide their modules; they can't have an OWL link anyway.
      continue;
    }
    // Cengage also runs WebAssign and eBooks through the same address, so the link (or its module)
    // has to say OWL.
    const item = modules
      .flatMap((module) => (module.items ?? []).map((each) => ({ ...each, moduleName: module.name ?? "" })))
      .find((each) => each.type === "ExternalTool" && (each.external_url ?? "").startsWith(CENGAGE_LAUNCH) && OWL_NAME.test(`${each.title ?? ""} ${each.moduleName}`));
    if (item) found.push({ courseId: course.id, course: course.course_code ?? course.name ?? "", moduleItemId: item.id });
  }
  return found;
}

// A one-time link from Canvas that opens OWL, like clicking the module.
async function launchUrl(owlCourse, fetchFn) {
  const response = await fetchFn(`${CANVAS}/api/v1/courses/${owlCourse.courseId}/external_tools/sessionless_launch?launch_type=module_item&module_item_id=${owlCourse.moduleItemId}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new OwlError(`Canvas wouldn't open OWL (${response.status}).`);
  const { url } = parseCanvasJson(await response.text());
  if (typeof url !== "string" || !url.startsWith(`${CANVAS}/`)) throw new OwlError("Canvas wouldn't open OWL.");
  return url;
}

// Opens the link in a background tab (through launch.html, which sends it to OWL), waits until OWL
// has loaded, closes the tab, and gives OWL's address (the browser stays signed in to OWL for a
// while afterward).
export function openOwl(url, tabs = chrome.tabs) {
  return new Promise((resolve, reject) => {
    let tabId = null;
    const finish = (settle) => {
      clearTimeout(timer);
      clearInterval(keepAlive);
      tabs.onUpdated.removeListener(listen);
      if (tabId !== null) tabs.remove(tabId).catch(() => {});
      settle();
    };
    const listen = (updatedId, info, tab) => {
      if (updatedId !== tabId || info.status !== "complete") return;
      try {
        const address = new URL(tab.url ?? "");
        if (address.protocol === "https:" && OWL_HOST.test(address.hostname) && address.pathname.startsWith("/ilrn/")) finish(() => resolve(address.origin));
      } catch {
        // Not a normal web address yet; keep waiting.
      }
    };
    const timer = setTimeout(() => finish(() => reject(new OwlError("OWL took too long to open. Click Refresh to try again."))), OPEN_WAIT_MS);
    const keepAlive = setInterval(() => tabs.query({ active: true }).catch(() => {}), KEEP_ALIVE_MS);
    tabs.onUpdated.addListener(listen);
    tabs
      .create({ url: chrome.runtime.getURL(`launch.html?from=${encodeURIComponent(url)}`), active: false })
      .then((tab) => {
        tabId = tab.id;
      })
      .catch(() => finish(() => reject(new OwlError("Couldn't open OWL in a tab."))));
  });
}

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

function cellText(row, header) {
  const match = new RegExp(`<td[^>]*headers="${header}"[^>]*>([\\s\\S]*?)</td>`, "i").exec(row);
  if (!match) return null;
  return match[1]
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, (entity) => ENTITIES[entity] ?? " ")
    .replace(/\s+/g, " ")
    .trim();
}

// OWL writes due dates like "11/5/26 9:00 PM"; this gives the day as "2026-11-05".
export function owlDay(text) {
  const match = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(text ?? "");
  if (!match) return null;
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  return `${year}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`;
}

// The time in "11/5/26 9:00 PM" as "21:00", or "" if there isn't one.
export function owlTime(text) {
  const match = /(\d{1,2}):(\d{2})\s*([AP])M/i.exec(text ?? "");
  if (!match) return "";
  const hour = (Number(match[1]) % 12) + (match[3].toUpperCase() === "P" ? 12 : 0);
  return `${String(hour).padStart(2, "0")}:${match[2]}`;
}

// OWL's own number for an assignment, from its Take/Practice form or its score link.
function owlId(row) {
  const match = /name="id"[^>]*value="(\d+)"|value="(\d+)"[^>]*name="id"|assignmentId=(\d+)/.exec(row);
  return match ? (match[1] ?? match[2] ?? match[3]) : null;
}

// Every assignment in OWL's assignment table: its id, name, real due day and time, and whether
// it's submitted. OWL's page can list the table twice, so each assignment is kept once.
export function parseOwlAssignments(html) {
  const withoutScripts = html.replace(/<script[\s\S]*?<\/script>/gi, "");
  const assignments = new Map();
  for (const row of withoutScripts.split(/<tr[\s>]/i).slice(1)) {
    const title = cellText(row, "assignmentName");
    const dueText = cellText(row, "takableDate");
    const day = owlDay(dueText);
    const submissions = Number.parseInt(cellText(row, "submissions") ?? "", 10);
    if (!title || !day || Number.isNaN(submissions)) continue;
    const id = owlId(row) ?? `${title}|${day}`;
    assignments.set(id, { id, title, day, time: owlTime(dueText), submitted: submissions > 0 });
  }
  return [...assignments.values()];
}

// The page that lists all assignments (not just the ones you can take now), if OWL links to it.
export function allAssignmentsPath(html) {
  const match = /filterMode=all(?:&amp;|&)studentCourseSelector=(\d+)/.exec(html);
  return match ? `/ilrn/takeAssignment/assignmentOverview.do?filterMode=all&studentCourseSelector=${match[1]}` : null;
}

async function readOwlPage(url, fetchFn) {
  const response = await fetchFn(url, { credentials: "include" });
  if (!response.ok) throw new OwlError(`OWL answered with an error (${response.status}).`);
  return response.text();
}

// Every OWL assignment in every course with an OWL module, with its class and the Canvas page
// that opens OWL: { id, course, title, day, time, submitted, link }.
export async function fetchOwlAssignments(fetchFn = fetch, open = openOwl) {
  const all = [];
  for (const owlCourse of await findOwlCourses(fetchFn)) {
    const origin = await open(await launchUrl(owlCourse, fetchFn));
    const overview = await readOwlPage(`${origin}/ilrn/takeAssignment/assignmentOverview.do`, fetchFn);
    const allPath = allAssignmentsPath(overview);
    const html = allPath ? await readOwlPage(`${origin}${allPath}`, fetchFn) : overview;
    const link = `${CANVAS}/courses/${owlCourse.courseId}/modules/items/${owlCourse.moduleItemId}`;
    for (const assignment of parseOwlAssignments(html)) all.push({ ...assignment, course: owlCourse.course, link });
  }
  return all;
}
