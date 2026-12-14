import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { Assignment, AssignmentGroups, Urgency } from "./assignments";
import { groupAssignments, groupByCourse, splitTitle, toAssignments } from "./assignments";
import type { BigEvent } from "./events/bigEvents";
import { bigEventsFromCanvas } from "./events/bigEvents";
import { isCanvasFeedUrl } from "./feedUrl";
import { courseColorClasses, withMoreCourses } from "./courseColors";
import type { ClassTime } from "./schedule/schedule";
import type { Step, StepLists } from "./steps/steps";
import { AllStepsDone, StepsChecklist, StepsProgress } from "./StepsChecklist";
import WeekCalendar from "./WeekCalendar";
import type { ManualAssignment } from "./manualAssignments";
import type { AssignmentDraft } from "./email/toAssignment";
import { tooOldProblem } from "./manualAssignments";
import { expandManual, hideFarWeeks, isManualId, isRepeatingId, manualIdOf, MAX_COURSE_LENGTH, MAX_TITLE_LENGTH, manualProblem, weeksAfter } from "./manualAssignments";
import { formatDateTime, plural, relativeDay } from "./format";
import { recordHealth } from "./health/store";
import { parseIcs } from "./ics";
import type { Grouping } from "./storage";
import { autoMark } from "./canvasDone";
import { requestSubmitted } from "./canvasSubmitted";
import { cs124DoneIds, cs124ToAssignments } from "./cs124";
import type { SiteItem, TaughtSite } from "./sites/taughtSites";
import { siteDoneIds, siteItemsToAssignments, siteSwitchId } from "./sites/taughtSites";
import { owlSubmittedIds, owlToAssignments } from "./owl";
import { loadAutoMarked, saveAutoMarked } from "./storage";
import { loadCs124Homework, loadDoneIds, loadEstimates, loadFeedUrl, loadGrouping, loadManualAssignments, loadOwlAssignments, loadSnoozes, saveCs124Homework, saveDoneIds, saveEstimates, saveFeedUrl, saveGrouping, saveManualAssignments, saveOwlAssignments, saveSnoozes } from "./storage";
import type { Snoozes } from "./snooze";
import { activeSnoozes, isSnoozed } from "./snooze";
import SnoozeChoices, { snoozeDayFormat } from "./SnoozeChoices";
import { useShown } from "./layout/simplify";
import { useMinute, useSameEachMinute } from "./clock";
import type { DayLoad, Estimates } from "./estimates";
import { BUSY_DAY_MINUTES, dayLoads, ESTIMATE_OPTIONS, formatMinutes } from "./estimates";
import { moveToTrash, restoredAssignment, takeOutOfTrash, useTrashRestore } from "./trash/bin";
import { insertAt } from "./trash/trash";

const GROUPINGS: { id: Grouping; label: string }[] = [
  { id: "due", label: "Due date" },
  { id: "class", label: "Class" },
  { id: "week", label: "Week" },
];

type LoadState = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };

// Loads the Canvas feed: its assignments, plus exams and other big events found in it.
async function fetchFeed(feedUrl: string): Promise<{ assignments: Assignment[]; bigEvents: BigEvent[] }> {
  const response = await fetch("/api/canvas-feed", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: feedUrl }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(text || `Something went wrong loading the feed (${response.status}).`);
  }
  const events = parseIcs(text);
  return { assignments: toAssignments(events), bigEvents: bigEventsFromCanvas(events, splitTitle) };
}

export interface AddAssignmentRequest {
  count: number;
  // Filled-in values, when the request came from an email.
  draft?: AssignmentDraft;
}

interface AssignmentsViewProps {
  // Opens the Add assignment form each time its count goes up (the A shortcut, or an email).
  addRequest: AddAssignmentRequest;
  // Big events and class times, shown on the week calendar.
  bigEvents: BigEvent[];
  classTimes: ClassTime[];
  // Each assignment's checklist of steps.
  stepLists: StepLists;
  onStepsChange: (assignmentId: string, steps: Step[]) => void;
  // Checks an assignment off when its count goes up (from the Focus tab's "Mark done").
  markDoneRequest: { count: number; id: string };
  // Every assignment (for course names), the to-do groups (for the Focus tab), and whether the
  // Canvas list is still loading for the first time.
  onAssignmentsChange: (all: Assignment[], todo: AssignmentGroups, loading: boolean) => void;
  // Exams and other big events found in the feed (for the Big events section).
  onBigEventsChange: (events: BigEvent[]) => void;
  // Sites turned off in 🌐 Sites (like "owl"): not checked, and their assignments hidden.
  sitesOff: Set<string>;
  // Websites taught in 🌐 Sites, and what each listed at its last check (by site id).
  taughtSites: TaughtSite[];
  siteItems: Record<string, SiteItem[]>;
  onSiteItemsChange: (items: Record<string, SiteItem[]>) => void;
}

// "Canvas", "Canvas and OWL", or "Canvas, OWL, and CS 124".
function joinNames(names: string[]): string {
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

export default function AssignmentsView({ addRequest, bigEvents, classTimes, stepLists, onStepsChange, markDoneRequest, onAssignmentsChange, onBigEventsChange, sitesOff, taughtSites, siteItems, onSiteItemsChange }: AssignmentsViewProps) {
  const [feedUrl, setFeedUrl] = useState(loadFeedUrl);
  const [canvasAssignments, setCanvasAssignments] = useState<Assignment[]>([]);
  // Assignments added by hand (like OWL homework) are listed with the Canvas ones.
  const [manual, setManual] = useState(loadManualAssignments);
  // Always the newest list, for restoring from the Trash.
  const latestManual = useRef(manual);
  // OWL assignments from the extension's last check (saved, so they stay listed in between).
  const [owl, setOwl] = useState(loadOwlAssignments);
  const owlOn = !sitesOff.has("owl");
  const owlRows = useMemo(() => (owlOn ? owlToAssignments(owl) : []), [owl, owlOn]);
  // CS 124 homework from cs124.org, the same way.
  const [cs124, setCs124] = useState(loadCs124Homework);
  const cs124On = !sitesOff.has("cs124");
  const cs124Rows = useMemo(() => (cs124On ? cs124ToAssignments(cs124) : []), [cs124, cs124On]);
  // Taught websites that are turned on, and their assignments from the last check.
  const taughtOn = useMemo(() => taughtSites.filter((site) => !sitesOff.has(siteSwitchId(site))), [taughtSites, sitesOff]);
  const taughtRows = useMemo(() => taughtOn.flatMap((site) => siteItemsToAssignments(site, siteItems[site.id] ?? [], new Date())), [taughtOn, siteItems]);
  const [estimates, setEstimates] = useState(loadEstimates);
  const [snoozes, setSnoozes] = useState(() => activeSnoozes(loadSnoozes(), new Date()));
  useEffect(() => {
    if (addRequest.count > 0) {
      setAdding(true);
      document.getElementById("assignments-title")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [addRequest]);
  const [snoozeNotice, setSnoozeNotice] = useState<{ message: string; previous: Snoozes } | null>(null);
  const [adding, setAdding] = useState(false);
  // undoTrash is a deleted assignment, which leaves the Trash again if Undo is clicked.
  const [manualNotice, setManualNotice] = useState<{ message: string; undo?: ManualAssignment[]; undoTrash?: string } | null>(null);
  const assignments = useMemo(() => [...canvasAssignments, ...owlRows, ...cs124Rows, ...taughtRows, ...hideFarWeeks(manual.flatMap(expandManual), new Date())], [canvasAssignments, owlRows, cs124Rows, taughtRows, manual]);
  // The calendar shows every week of a repeating assignment, not just the next ones.
  const calendarAssignments = useMemo(() => [...canvasAssignments, ...owlRows, ...cs124Rows, ...taughtRows, ...manual.flatMap(expandManual)], [canvasAssignments, owlRows, cs124Rows, taughtRows, manual]);
  const [doneIds, setDoneIds] = useState(loadDoneIds);
  const [chosenGrouping, setGrouping] = useState<Grouping>(loadGrouping);
  const shown = useShown();
  // With Show by hidden in 🧹 Simplify, the list is always by due date.
  const grouping = shown("show-by") ? chosenGrouping : "due";
  const [loadState, setLoadState] = useState<LoadState>({ kind: "idle" });
  const [lastChange, setLastChange] = useState<{ message: string; previousDoneIds: Set<string> } | null>(null);
  // Automatic check-off of work finished on Canvas, OWL, and cs124.org, through the browser extension.
  const [autoDone, setAutoDone] = useState<{ state: "off" | "checking" | "ok" | "error"; message: string }>({ state: "off", message: "" });
  const latestDone = useRef(doneIds);
  const latestSitesOff = useRef(sitesOff);
  const latestTaught = useRef(taughtOn);
  const latestSiteItems = useRef(siteItems);
  // Every assignment (all weeks), for matching to OWL without rechecking on each edit.
  const latestAssignments = useRef(calendarAssignments);
  const latestCanvas = useRef(canvasAssignments);
  useEffect(() => {
    latestCanvas.current = canvasAssignments;
    latestDone.current = doneIds;
    latestSitesOff.current = sitesOff;
    latestTaught.current = taughtOn;
    latestSiteItems.current = siteItems;
    latestAssignments.current = calendarAssignments;
  });
  const now = useMinute();
  // Counts finished Canvas loads, so the check for finished work runs after each one, even when
  // the feed has no assignments in it (OWL and CS 124 are still checked then).
  const [feedLoads, setFeedLoads] = useState(0);

  const load = useCallback(async (url: string) => {
    setLoadState({ kind: "loading" });
    const startedAt = Date.now();
    try {
      const feed = await fetchFeed(url);
      setCanvasAssignments(feed.assignments);
      recordHealth(
        "canvas",
        feed.assignments.length > 0 ? "ok" : "warn",
        feed.assignments.length > 0 ? `Loaded ${plural(feed.assignments.length, "assignment")}` : "Canvas sent 0 assignments. If you have work due, check your feed link.",
        Date.now() - startedAt,
      );
      setFeedLoads((count) => count + 1);
      onBigEventsChange(feed.bigEvents);
      setLoadState({ kind: "ready" });
    } catch (error) {
      const message = error instanceof Error && error.message !== "Failed to fetch" ? error.message : "Couldn't reach the app's server. Is it still running?";
      recordHealth("canvas", "error", `Couldn't load Canvas: ${message}`, Date.now() - startedAt);
      setLoadState({ kind: "error", message });
    }
  }, [onBigEventsChange]);

  useEffect(() => {
    if (feedUrl) {
      void load(feedUrl);
    }
  }, [feedUrl, load]);

  // Without a Canvas link there's no Canvas load to wait for, so taught websites are checked when the page opens.
  const checkWithoutCanvas = !feedUrl && taughtOn.length > 0;

  // After each Canvas load, asks the extension which assignments are submitted and checks those
  // off (with Undo). Without the extension, nothing changes.
  useEffect(() => {
    if (feedLoads === 0 && !checkWithoutCanvas) return;
    let cancelled = false;
    void (async () => {
      const off = latestSitesOff.current;
      const taught = latestTaught.current;
      const checking = joinNames([
        ...(checkWithoutCanvas ? [] : ["Canvas"]),
        ...(off.has("owl") ? [] : ["OWL"]),
        ...(off.has("cs124") ? [] : ["CS 124"]),
        ...taught.map((site) => site.name),
      ]);
      const received = await requestSubmitted(
        () => {
          if (!cancelled) setAutoDone({ state: "checking", message: `Checking ${checking} for finished work…` });
        },
        [...off],
        taught,
      );
      if (cancelled) return;
      if (received.kind === "no-extension") {
        setAutoDone({ state: "off", message: "" });
        return;
      }
      if (received.kind === "error") {
        setAutoDone({ state: "error", message: received.message });
        return;
      }
      // An older extension checks every site anyway; what comes back from a turned-off site is ignored.
      const answer = {
        ...received,
        ...(off.has("owl") ? { owl: [], owlChecked: false, owlError: undefined } : {}),
        ...(off.has("cs124") ? { cs124: [], cs124Checked: false, cs124Error: undefined } : {}),
      };
      // OWL's list replaces the saved one only when OWL could be read.
      if (answer.owlChecked && !answer.owlError) {
        setOwl(answer.owl);
        saveOwlAssignments(answer.owl);
      }
      // cs124.org's list replaces the saved one only when it could be read, like OWL's.
      if (answer.cs124Checked && !answer.cs124Error) {
        setCs124(answer.cs124);
        saveCs124Homework(answer.cs124);
      }
      // Each taught site's list replaces its saved one when the site could be read.
      const readSites = taught.filter((site) => {
        const siteResult = answer.sites[site.id];
        return siteResult !== undefined && "items" in siteResult;
      });
      const nextItems = { ...latestSiteItems.current };
      for (const site of readSites) {
        const siteResult = answer.sites[site.id];
        if ("items" in siteResult) nextItems[site.id] = siteResult.items;
      }
      if (readSites.length > 0) onSiteItemsChange(nextItems);
      const taughtNow = new Date();
      const siteIds = new Map(readSites.map((site) => [site.name, siteDoneIds(site, nextItems[site.id] ?? [], taughtNow)]));
      const taughtIds = [...siteIds.values()].flat();
      const taughtRowsNow = readSites.flatMap((site) => siteItemsToAssignments(site, nextItems[site.id] ?? [], taughtNow));
      const known = [...latestAssignments.current, ...owlToAssignments(answer.owl), ...cs124ToAssignments(answer.cs124), ...taughtRowsNow];
      // Submitted OWL assignments, and assignments you added that match one.
      const owlIds = owlSubmittedIds(known, answer.owl);
      const cs124Ids = cs124DoneIds(answer.cs124);
      const listed = new Set([...latestCanvas.current.map((assignment) => assignment.id), ...owlIds, ...cs124Ids, ...taughtIds]);
      const previous = latestDone.current;
      const result = autoMark(previous, loadAutoMarked(), [...answer.submitted, ...owlIds, ...cs124Ids, ...taughtIds], listed);
      saveAutoMarked(result.autoMarked);
      const checkedAt = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      const checkedSites = [
        ...(checkWithoutCanvas ? [] : ["Canvas"]),
        ...(answer.owlChecked && !answer.owlError ? ["OWL"] : []),
        ...(answer.cs124Checked && !answer.cs124Error ? ["CS 124"] : []),
        ...readSites.map((site) => site.name),
      ];
      const siteProblems = taught.flatMap((site) => {
        const siteResult = answer.sites[site.id];
        return siteResult && "error" in siteResult ? [`couldn't check ${site.name}: ${siteResult.error}`] : [];
      });
      const problems = [
        ...(answer.owlError ? [`couldn't check OWL: ${answer.owlError}`] : []),
        ...(answer.cs124Error ? [`couldn't check CS 124: ${answer.cs124Error}`] : []),
        ...siteProblems,
      ];
      setAutoDone(
        problems.length > 0
          ? {
              state: "error",
              message: checkedSites.length > 0 ? `Checked ${joinNames(checkedSites)} at ${checkedAt}, but ${problems.join(" Also ")}` : `At ${checkedAt}, ${problems.join(" Also ")}`,
            }
          : { state: "ok", message: `Checked ${joinNames(checkedSites)} for finished work at ${checkedAt}.` },
      );
      if (result.newlyMarked.length > 0) {
        // Counted by id: OWL and CS 124 homework is in both the list and the extension's answer, so
        // counting matching rows would count each one twice.
        const titleOf = new Map(known.map((assignment) => [assignment.id, assignment.title]));
        const fromSite = (id: string) => (owlIds.includes(id) ? "OWL" : cs124Ids.includes(id) ? "cs124.org" : ([...siteIds].find(([, ids]) => ids.includes(id))?.[0] ?? "Canvas"));
        const site = joinNames([...new Set(result.newlyMarked.map(fromSite))]);
        const [onlyId] = result.newlyMarked;
        const message =
          result.newlyMarked.length === 1
            ? `Checked off “${titleOf.get(onlyId) ?? "an assignment"}” because you finished it on ${site}.`
            : `Checked off ${result.newlyMarked.length} assignments you finished on ${site}.`;
        setLastChange({ message, previousDoneIds: previous });
        setDoneIds(result.doneIds);
        saveDoneIds(result.doneIds);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [feedLoads, checkWithoutCanvas, onSiteItemsChange]);

  // Items a website shows as done get checked off as soon as they're known, including right after
  // the site is taught (each one only once, like the rest of automatic check-off).
  useEffect(() => {
    const at = new Date();
    const doneBySite = taughtOn.map((site) => ({ site, ids: siteDoneIds(site, siteItems[site.id] ?? [], at) }));
    const ids = doneBySite.flatMap(({ ids: siteIds }) => siteIds);
    if (ids.length === 0) return;
    const previous = latestDone.current;
    const result = autoMark(previous, loadAutoMarked(), ids, new Set(ids));
    saveAutoMarked(result.autoMarked);
    if (result.newlyMarked.length === 0) return;
    const sites = joinNames(doneBySite.filter(({ ids: siteIds }) => siteIds.some((id) => result.newlyMarked.includes(id))).map(({ site }) => site.name));
    const count = result.newlyMarked.length;
    setLastChange({ message: `Checked off ${count} assignment${count === 1 ? "" : "s"} you finished on ${sites}.`, previousDoneIds: previous });
    setDoneIds(result.doneIds);
    saveDoneIds(result.doneIds);
  }, [taughtOn, siteItems]);

  // Snoozed assignments are left out of every list (and the Focus tab) until they come back.
  // Regrouped each minute (a due time passing moves an assignment to Overdue), but only a real
  // move counts as a change for the rest of the app.
  const groupsNow = useMemo(
    () => groupAssignments(assignments.filter((assignment) => !isSnoozed(snoozes, assignment.id, now)), doneIds, now),
    [assignments, doneIds, snoozes, now],
  );
  const groupIds = Object.values(groupsNow)
    .map((group: Assignment[]) => group.map((assignment) => assignment.id).join(","))
    .join("|");
  const groups = useSameEachMinute(groupsNow, [assignments, doneIds, snoozes], groupIds);
  const snoozed = useMemo(
    () => assignments.filter((assignment) => isSnoozed(snoozes, assignment.id, now) && !doneIds.has(assignment.id)).sort((a, b) => snoozes[a.id] - snoozes[b.id]),
    [assignments, doneIds, snoozes, now],
  );

  // Brings snoozed assignments back when their day starts, even if the app stays open.
  useEffect(() => {
    if (Object.keys(snoozes).length === 0) return;
    const timer = window.setInterval(() => {
      const current = activeSnoozes(snoozes, new Date());
      if (Object.keys(current).length !== Object.keys(snoozes).length) {
        setSnoozes(current);
        saveSnoozes(current);
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [snoozes]);
  // Schedule-only classes get colors after the others, matching the Class schedule section.
  const courseColors = useMemo(
    () => withMoreCourses(courseColorClasses(assignments.map((a) => a.course)), classTimes.map((time) => time.course)),
    [assignments, classTimes],
  );
  const colorOf = (course: string) => courseColors.get(course);

  const firstLoad = feedUrl !== "" && canvasAssignments.length === 0 && (loadState.kind === "idle" || loadState.kind === "loading");
  useEffect(() => {
    onAssignmentsChange(assignments, groups, firstLoad);
  }, [assignments, groups, firstLoad, onAssignmentsChange]);

  function updateDone(next: Set<string>, message: string) {
    setLastChange({ message, previousDoneIds: doneIds });
    setDoneIds(next);
    saveDoneIds(next);
  }

  function toggleDone(assignment: Assignment) {
    const next = new Set(doneIds);
    if (next.has(assignment.id)) {
      next.delete(assignment.id);
      updateDone(next, `Marked “${assignment.title}” as not done.`);
    } else {
      next.add(assignment.id);
      updateDone(next, `Marked “${assignment.title}” as done.`);
    }
  }

  // Marks an assignment done for the Focus tab (skipping one already done). Only a new request
  // does this, so the latest list and check-offs are read through a ref.
  const latest = useRef({ assignments, doneIds, toggleDone });
  useEffect(() => {
    latest.current = { assignments, doneIds, toggleDone };
  });
  useEffect(() => {
    if (markDoneRequest.count === 0) return;
    const { assignments: all, doneIds: done, toggleDone: toggle } = latest.current;
    const assignment = all.find((a) => a.id === markDoneRequest.id);
    if (assignment && !done.has(assignment.id)) toggle(assignment);
  }, [markDoneRequest]);

  function markAllOverdueDone() {
    const count = groups.overdue.length;
    updateDone(new Set([...doneIds, ...groups.overdue.map((a) => a.id)]), `Marked ${count} overdue assignment${count === 1 ? "" : "s"} as done.`);
  }

  function undoLastChange() {
    if (lastChange) {
      setDoneIds(lastChange.previousDoneIds);
      saveDoneIds(lastChange.previousDoneIds);
      setLastChange(null);
    }
  }

  function changeEstimate(assignment: Assignment, minutes: number | null) {
    const next = { ...estimates };
    if (minutes) next[assignment.id] = minutes;
    else delete next[assignment.id];
    setEstimates(next);
    saveEstimates(next);
  }

  function updateSnoozes(next: Snoozes, message: string) {
    setSnoozeNotice({ message, previous: snoozes });
    setSnoozes(next);
    saveSnoozes(next);
  }

  function snooze(assignment: Assignment, until: number) {
    updateSnoozes({ ...activeSnoozes(snoozes, new Date()), [assignment.id]: until }, `Snoozed “${assignment.title}” until ${snoozeDayFormat.format(until)}.`);
  }

  function wake(assignment: Assignment) {
    const next = { ...snoozes };
    delete next[assignment.id];
    updateSnoozes(next, `“${assignment.title}” is back in your list.`);
  }

  function updateManual(next: ManualAssignment[]) {
    latestManual.current = next;
    setManual(next);
    saveManualAssignments(next);
  }

  useTrashRestore("assignment", (item) => {
    const assignment = restoredAssignment(item);
    if (assignment) updateManual(insertAt(latestManual.current, assignment, item.index));
  });

  function addManual(assignment: ManualAssignment) {
    updateManual([...manual, assignment]);
    setManualNotice({ message: `Added “${assignment.title}”.` });
    setAdding(false);
  }

  function removeManual(assignment: Assignment) {
    // Deleting any week of a repeating assignment deletes every week.
    const every = isRepeatingId(assignment.id) ? " (every week)" : "";
    const deleted = manual.find((m) => m.id === manualIdOf(assignment.id));
    if (deleted) {
      moveToTrash({ kind: "assignment", id: deleted.id, label: deleted.title, course: deleted.course, index: manual.indexOf(deleted), data: deleted });
    }
    setManualNotice({ message: `Deleted “${assignment.title}”${every}.`, undo: manual, undoTrash: deleted?.id });
    updateManual(manual.filter((m) => m.id !== manualIdOf(assignment.id)));
  }

  function changeFeedUrl(url: string) {
    saveFeedUrl(url);
    setFeedUrl(url);
    setCanvasAssignments([]);
    setLoadState({ kind: "idle" });
  }

  const nothingToDo = groups.overdue.length + groups.nextSevenDays.length + groups.later.length === 0;

  // The same list settings for every section.
  const shared = { doneIds, now, onToggle: toggleDone, colorOf, onRemove: removeManual, estimates, onEstimate: changeEstimate, onSnooze: snooze, stepLists, onStepsChange };

  return (
    <div>
      <header className="header">
        <h2 className="view-title" id="assignments-title">Assignments</h2>
        <div className="header-actions">
          {(shown("add-assignment") || adding) && (
            <button type="button" className={adding ? "secondary" : ""} onClick={() => setAdding(!adding)} aria-expanded={adding}>
              {adding ? "Cancel" : "+ Add assignment"}
            </button>
          )}
          {feedUrl && (
            <>
              <button type="button" className="secondary" onClick={() => void load(feedUrl)} disabled={loadState.kind === "loading"}>
                {loadState.kind === "loading" ? "Refreshing…" : "Refresh"}
              </button>
              <button type="button" className="secondary" onClick={() => changeFeedUrl("")}>
                Change feed link
              </button>
            </>
          )}
        </div>
      </header>

      {/* Assignments added by hand work without Canvas, so the link setup sits above the list. */}
      {!feedUrl && <FeedSetup onSave={changeFeedUrl} />}

      {adding && (
        <AddAssignmentForm
          key={addRequest.count}
          draft={addRequest.draft}
          courses={[...new Set(assignments.map((a) => a.course).filter(Boolean))].sort()}
          onAdd={addManual}
        />
      )}

      {manualNotice && (
        <div className="notice" role="status">
          <span>{manualNotice.message}</span>
          {manualNotice.undo && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                updateManual(manualNotice.undo!);
                if (manualNotice.undoTrash) takeOutOfTrash("assignment", manualNotice.undoTrash);
                setManualNotice(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}

      {snoozeNotice && (
        <div className="notice" role="status">
          <span>{snoozeNotice.message}</span>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setSnoozes(snoozeNotice.previous);
              saveSnoozes(snoozeNotice.previous);
              setSnoozeNotice(null);
            }}
          >
            Undo
          </button>
        </div>
      )}

      {lastChange && (
        <div className="notice" role="status">
          <span>{lastChange.message}</span>
          <button type="button" className="link-button" onClick={undoLastChange}>
            Undo
          </button>
        </div>
      )}

      {(feedUrl || taughtOn.length > 0) && autoDone.state !== "off" && (
        <p className={autoDone.state === "error" ? "field-error auto-done" : "help auto-done"} role="status">
          {autoDone.state === "ok" ? "✓ " : ""}
          {autoDone.message}
        </p>
      )}

      {loadState.kind === "loading" && assignments.length === 0 && <p className="status">Loading your Canvas assignments…</p>}

      {loadState.kind === "error" && (
        <div className="error" role="alert">
          <p>{loadState.message}</p>
          <button type="button" onClick={() => void load(feedUrl)}>
            Try again
          </button>
        </div>
      )}

      {loadState.kind === "ready" && nothingToDo && <p className="status">Nothing due. You're all caught up!</p>}

      {shown("show-by") && (!nothingToDo || grouping === "week") && (
        <div className="grouping" role="group" aria-label="Show assignments by">
          <span>Show by</span>
          {GROUPINGS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={grouping === id ? "small" : "secondary small"}
              aria-pressed={grouping === id}
              onClick={() => {
                setGrouping(id);
                saveGrouping(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {grouping === "week" && (
        <WeekCalendar
          assignments={calendarAssignments}
          events={bigEvents}
          classTimes={classTimes}
          doneIds={doneIds}
          snoozes={snoozes}
          estimates={estimates}
          now={now}
          onToggle={toggleDone}
          colorOf={colorOf}
        />
      )}

      {grouping === "class" &&
        groupByCourse(groups).map(({ course, items }) => {
          const urgency = new Map(items.map((item) => [item.assignment.id, item.urgency]));
          return (
            <AssignmentSection
              key={course}
              title={course}
              tone="by-class"
              colorClass={colorOf(course)}
              assignments={items.map((item) => item.assignment)}
              {...shared}
              urgencyOf={(assignment) => urgency.get(assignment.id)}
              hideCourse
            />
          );
        })}

      {grouping === "due" && groups.overdue.length > 0 && (
        <AssignmentSection
          title="Overdue"
          tone="overdue"
          assignments={groups.overdue}
          {...shared}
          action={
            <button type="button" className="secondary small" onClick={markAllOverdueDone}>
              Mark all done
            </button>
          }
        />
      )}
      {grouping === "due" && groups.nextSevenDays.length > 0 && (
        <AssignmentSection
          title="Due in the next 7 days"
          tone="soon"
          assignments={groups.nextSevenDays}
          {...shared}
          intro={shown("estimates") ? <WeekLoad loads={dayLoads(groups.nextSevenDays, estimates, doneIds, now)} /> : undefined}
        />
      )}
      {grouping === "due" && groups.later.length > 0 && (
        <AssignmentSection title="Later" tone="later" assignments={groups.later} {...shared} />
      )}
      {snoozed.length > 0 && (
        <details className="completed snoozed-list">
          <summary>💤 Snoozed ({snoozed.length})</summary>
          <ul>
            {snoozed.map((assignment) => (
              <li key={assignment.id}>
                <span className="snoozed-title">{assignment.title}</span>
                <span className="snoozed-meta">
                  {assignment.course && `${assignment.course} · `}back {snoozeDayFormat.format(snoozes[assignment.id])}, due {relativeDay(assignment.due, now)}
                </span>
                <button type="button" className="secondary small" onClick={() => wake(assignment)}>
                  Bring back now
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {grouping !== "week" && groups.completedUpcoming.length > 0 && (
        <details className="completed">
          <summary>Completed ({groups.completedUpcoming.length})</summary>
          <AssignmentList assignments={groups.completedUpcoming} {...shared} />
        </details>
      )}
    </div>
  );
}

function FeedSetup({ onSave }: { onSave: (url: string) => void }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!isCanvasFeedUrl(draft)) {
      setError("That doesn't look like a Canvas calendar feed link. It should start with https://canvas.illinois.edu/feeds/calendars/ and end in .ics.");
      return;
    }
    onSave(draft.trim());
  }

  return (
    <div className="feed-setup">
      <p>Connect Canvas to see every assignment in one list, soonest first. Homework that isn't on Canvas can be added with + Add assignment, with or without it.</p>
      <form className="setup" onSubmit={submit} noValidate>
        <label htmlFor="feed-url">Your Canvas calendar feed link</label>
        <input
          id="feed-url"
          type="url"
          placeholder="https://canvas.illinois.edu/feeds/calendars/…ics"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setError("");
          }}
          aria-invalid={error !== ""}
          aria-describedby="feed-url-help"
        />
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <p id="feed-url-help" className="help">
          To find it: open Canvas, go to <strong>Calendar</strong>, and click <strong>Calendar Feed</strong> at the bottom right. Copy the link
          it shows. Keep it private, because anyone with it can see your calendar. This app stores it only in this browser.
        </p>
        <button type="submit">Show my assignments</button>
      </form>
    </div>
  );
}

interface ListProps {
  assignments: Assignment[];
  doneIds: Set<string>;
  now: Date;
  onToggle: (assignment: Assignment) => void;
  // In the by-class view, labels each row with how urgent it is (the sections are classes, not due dates).
  urgencyOf?: (assignment: Assignment) => Urgency | undefined;
  hideCourse?: boolean;
  colorOf: (course: string) => string | undefined;
  // Deletes an assignment the user added by hand.
  onRemove: (assignment: Assignment) => void;
  estimates: Estimates;
  onEstimate: (assignment: Assignment, minutes: number | null) => void;
  onSnooze: (assignment: Assignment, until: number) => void;
  stepLists: StepLists;
  onStepsChange: (assignmentId: string, steps: Step[]) => void;
}

function AssignmentSection({ title, tone, action, intro, colorClass, ...listProps }: ListProps & { title: string; tone: string; action?: ReactNode; intro?: ReactNode; colorClass?: string }) {
  return (
    <section className={`section ${tone} ${colorClass ?? ""}`} id={colorClass ? undefined : `assignments-${tone}`}>
      <div className="section-header">
        <h2>
          {colorClass && <span className="course-dot" aria-hidden="true" />}
          {title} <span className="count">{listProps.assignments.length}</span>
        </h2>
        {action}
      </div>
      {intro}
      <AssignmentList {...listProps} />
    </section>
  );
}

function AssignmentList({ assignments, doneIds, now, onToggle, urgencyOf, hideCourse, colorOf, onRemove, estimates, onEstimate, onSnooze, stepLists, onStepsChange }: ListProps) {
  // The assignment whose snooze choices are open.
  const [snoozingId, setSnoozingId] = useState<string | null>(null);
  // The assignment whose steps checklist is open.
  const [stepsOpenId, setStepsOpenId] = useState<string | null>(null);
  const shown = useShown();
  return (
    <ul className="assignments">
      {assignments.map((assignment) => {
        const steps = stepLists[assignment.id] ?? [];
        const done = doneIds.has(assignment.id);
        // In the by-class view, a label shows how urgent each assignment is.
        const urgency = urgencyOf?.(assignment);
        return (
          <li key={assignment.id} data-search-id={`assignment:${assignment.id}`} className={[done ? "done" : "", colorOf(assignment.course) ?? ""].join(" ").trim() || undefined}>
            <input
              type="checkbox"
              checked={done}
              onChange={() => onToggle(assignment)}
              aria-label={`Mark “${assignment.title}” as ${done ? "not done" : "done"}`}
            />
            <div className="assignment-text">
              {assignment.url ? (
                <a href={assignment.url} target="_blank" rel="noreferrer" className="title">
                  {assignment.title}
                </a>
              ) : (
                <span className="title">{assignment.title}</span>
              )}
              <div className="meta">
                {assignment.course && !hideCourse && <span className="course">{assignment.course}</span>}
                <span>
                  Due {formatDateTime(assignment.due, assignment.allDay)} ({relativeDay(assignment.due, now)})
                </span>
                {!done && urgency && urgency !== "later" && <span className={`due-tag ${urgency}`}>{urgency === "overdue" ? "Overdue" : "Due soon"}</span>}
                {!done && shown("estimates") && <EstimatePicker assignment={assignment} minutes={estimates[assignment.id]} onChange={onEstimate} />}
                {isManualId(assignment.id) && <span className="added-by-you">{isRepeatingId(assignment.id) ? "added by you · weekly" : "added by you"}</span>}
                {shown("steps") && steps.length > 0 && <StepsProgress steps={steps} />}
                {shown("steps") && (
                  <button
                    type="button"
                    className="link-button steps-toggle"
                    onClick={() => setStepsOpenId(stepsOpenId === assignment.id ? null : assignment.id)}
                    aria-expanded={stepsOpenId === assignment.id}
                    aria-label={`Steps for “${assignment.title}”`}
                  >
                    ☑ Steps
                  </button>
                )}
              </div>
              {shown("steps") && stepsOpenId === assignment.id && <StepsChecklist title={assignment.title} steps={steps} onChange={(next) => onStepsChange(assignment.id, next)} />}
              {!done && shown("steps") && steps.length > 0 && steps.every((step) => step.done) && <AllStepsDone onMarkDone={() => onToggle(assignment)} />}
              {snoozingId === assignment.id && (
                <SnoozeChoices
                  now={now}
                  onSnooze={(until) => {
                    setSnoozingId(null);
                    onSnooze(assignment, until);
                  }}
                  onCancel={() => setSnoozingId(null)}
                />
              )}
            </div>
            {!done && shown("snooze") && (
              <button
                type="button"
                className="icon-button snooze-button"
                onClick={() => setSnoozingId(snoozingId === assignment.id ? null : assignment.id)}
                aria-expanded={snoozingId === assignment.id}
                aria-label={`Snooze “${assignment.title}”`}
                title="Snooze: hide it until another day"
              >
                💤
              </button>
            )}
            {isManualId(assignment.id) && (
              <button type="button" className="icon-button remove-assignment" onClick={() => onRemove(assignment)} aria-label={`Delete “${assignment.title}”${isRepeatingId(assignment.id) ? " (every week)" : ""}`} title={isRepeatingId(assignment.id) ? "Delete every week" : "Delete"}>
                ×
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function AddAssignmentForm({ courses, onAdd, draft }: { courses: string[]; onAdd: (assignment: ManualAssignment) => void; draft?: AssignmentDraft }) {
  const [title, setTitle] = useState(draft?.title ?? "");
  const [course, setCourse] = useState(draft?.course ?? "");
  const [day, setDay] = useState(draft?.day ?? "");
  const [time, setTime] = useState(draft?.time ?? "");
  const [url, setUrl] = useState(draft?.url ?? "");
  const [repeats, setRepeats] = useState(false);
  const [repeatUntil, setRepeatUntil] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const until = repeats ? repeatUntil : "";
    if (repeats && !repeatUntil) {
      setError("Pick when it stops repeating.");
      return;
    }
    const problem = manualProblem(title, day, time, url, until) ?? tooOldProblem(day, until, new Date());
    if (problem) {
      setError(problem);
      return;
    }
    onAdd({ id: crypto.randomUUID(), title: title.trim(), course: course.trim().slice(0, MAX_COURSE_LENGTH), day, time, url: url.trim(), repeatUntil: until });
  }

  return (
    <form className="event-form" onSubmit={submit} noValidate>
      {draft ? (
        <p className="help add-assignment-help">
          Filled in from the email “{draft.source}”. {draft.day ? "Check the details" : "Pick the due date"}, then click Add assignment.
        </p>
      ) : (
        <p className="help add-assignment-help">For homework that isn't on Canvas, like Cengage OWL. It works just like a Canvas assignment: check it off, focus on it, and get reminders.</p>
      )}
      <div className="event-form-row">
        <label className="event-field wide">
          <span>Name</span>
          <input
            type="text"
            value={title}
            maxLength={MAX_TITLE_LENGTH + 20}
            placeholder="e.g. OWL Chapter 5 homework"
            onChange={(event) => {
              setTitle(event.target.value);
              setError("");
            }}
            autoFocus
          />
        </label>
      </div>
      <div className="event-form-row">
        <label className="event-field">
          <span>Class</span>
          <input type="text" list="assignment-classes" value={course} maxLength={MAX_COURSE_LENGTH} placeholder="e.g. CHEM 202" onChange={(event) => setCourse(event.target.value)} />
          <datalist id="assignment-classes">
            {courses.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
        <label className="event-field">
          <span>Due date</span>
          <input
            type="date"
            value={day}
            onChange={(event) => {
              setDay(event.target.value);
              setError("");
            }}
          />
        </label>
        <label className="event-field">
          <span>Time (optional)</span>
          <input type="time" value={time} onChange={(event) => setTime(event.target.value)} />
        </label>
      </div>
      <div className="event-form-row repeat-row">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={repeats}
            onChange={(event) => {
              setRepeats(event.target.checked);
              // Suggest about the rest of the semester; it can be changed.
              if (event.target.checked && !repeatUntil) setRepeatUntil(weeksAfter(day, 8));
              setError("");
            }}
          />
          Repeats every week
        </label>
        {repeats && (
          <label className="event-field">
            <span>Last week it's due</span>
            <input
              type="date"
              value={repeatUntil}
              min={day || undefined}
              onChange={(event) => {
                setRepeatUntil(event.target.value);
                setError("");
              }}
            />
          </label>
        )}
      </div>
      <div className="event-form-row">
        <label className="event-field wide">
          <span>Link (optional)</span>
          <input type="url" value={url} placeholder="https://…" onChange={(event) => setUrl(event.target.value)} />
        </label>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="small">
        Add assignment
      </button>
    </form>
  );
}

function EstimatePicker({ assignment, minutes, onChange }: { assignment: Assignment; minutes: number | undefined; onChange: (assignment: Assignment, minutes: number | null) => void }) {
  const longest = ESTIMATE_OPTIONS[ESTIMATE_OPTIONS.length - 1];
  return (
    <select
      className={minutes ? "estimate set" : "estimate"}
      value={minutes ?? ""}
      onChange={(event) => onChange(assignment, event.target.value ? Number(event.target.value) : null)}
      aria-label={`How long “${assignment.title}” will take`}
      title="How long will this take?"
    >
      <option value="">⏱ ?</option>
      {ESTIMATE_OPTIONS.map((option) => (
        <option key={option} value={option}>
          ⏱ {formatMinutes(option)}
          {option === longest ? "+" : ""}
        </option>
      ))}
    </select>
  );
}

const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short" });

// How much estimated work is due on each of the next 7 days, with busy days marked.
function WeekLoad({ loads }: { loads: DayLoad[] }) {
  if (loads.every((load) => load.minutes === 0)) {
    return <p className="help week-load-hint">Set ⏱ on assignments to see how busy each day is.</p>;
  }
  return (
    <ol className="week-load" aria-label="Estimated work per day">
      {loads.map((load, index) => {
        const busy = load.minutes > BUSY_DAY_MINUTES;
        const name = index === 0 ? "Today" : weekdayFormat.format(load.day);
        const extra = load.unestimated > 0 ? ` + ${load.unestimated} not estimated` : "";
        return (
          <li
            key={load.day.getTime()}
            className={busy ? "busy" : load.minutes > 0 ? "some" : undefined}
            title={`${name}: ${load.minutes ? formatMinutes(load.minutes) : "nothing estimated"}${extra}${busy ? " (a busy day)" : ""}`}
          >
            <span className="week-load-day">{name}</span>
            <span className="week-load-time">{load.minutes ? formatMinutes(load.minutes) : "—"}</span>
            {busy && <span className="week-load-warning">busy</span>}
          </li>
        );
      })}
    </ol>
  );
}
