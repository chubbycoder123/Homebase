// Asks Canvas which assignments you've submitted, using the Canvas sign-in already in this browser
// (Illinois doesn't let students make access tokens). The Coursework Dashboard uses the answer to
// check those assignments off.

export const CANVAS = "https://canvas.illinois.edu";
// A safety limit on pages of results, so a strange answer can't loop forever.
const MAX_PAGES = 20;

export class CanvasError extends Error {}

// Canvas puts "while(1);" in front of JSON it sends to signed-in browsers, to stop other sites
// from reading it; this takes it off before reading the JSON.
export function parseCanvasJson(text) {
  return JSON.parse(text.replace(/^while\(1\);/, ""));
}

// Submitted, being reviewed, graded, or excused all count as done.
export function isDone(submission) {
  if (!submission) return false;
  return Boolean(submission.submitted_at) || submission.excused === true || ["submitted", "pending_review", "graded"].includes(submission.workflow_state ?? "");
}

// The calendar feed names assignments "event-assignment-<id>", so the ids are turned into that.
export function feedId(assignmentId) {
  return `event-assignment-${assignmentId}`;
}

// The next page's address from Canvas's Link header, only if it's still Canvas's API.
export function nextPage(linkHeader) {
  const match = /<([^>]+)>;\s*rel="next"/.exec(linkHeader ?? "");
  return match && match[1].startsWith(`${CANVAS}/api/v1/`) ? match[1] : null;
}

export async function getAll(firstUrl, fetchFn) {
  const results = [];
  let url = firstUrl;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const response = await fetchFn(url, { credentials: "include", headers: { Accept: "application/json" } });
    // Signed out: Canvas answers 401, or sends its sign-in page instead of data.
    if (response.status === 401 || response.redirected || !(response.headers.get("Content-Type") ?? "").includes("json")) {
      throw new CanvasError("Sign in to Canvas in Edge, then click Refresh in the app.");
    }
    if (!response.ok) throw new CanvasError(`Canvas answered with an error (${response.status}).`);
    results.push(...parseCanvasJson(await response.text()));
    url = nextPage(response.headers.get("Link"));
  }
  return results;
}

// The feed ids of every assignment you've submitted in your current courses.
export async function fetchSubmitted(fetchFn = fetch) {
  const courses = await getAll(`${CANVAS}/api/v1/users/self/courses?enrollment_state=active&per_page=100`, fetchFn);
  const submitted = [];
  for (const course of courses) {
    const assignments = await getAll(`${CANVAS}/api/v1/courses/${course.id}/assignments?include[]=submission&per_page=100`, fetchFn);
    for (const assignment of assignments) {
      if (isDone(assignment.submission)) submitted.push(feedId(assignment.id));
    }
  }
  return submitted;
}
