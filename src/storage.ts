// Browser storage can be unavailable (private windows, blocked site data), so every access is guarded.

import type { TimerSettings } from "./focus/timer";
import { DEFAULT_SETTINGS, sanitizeSettings } from "./focus/timer";
import type { DailyList } from "./daily/daily";
import { EMPTY_DAILY_LIST, isDailyList } from "./daily/daily";
import type { SavedEvent } from "./events/bigEvents";
import type { BlockingSettings } from "./focus/blocking";
import { DEFAULT_BLOCKING, sanitizeBlocking } from "./focus/blocking";
import type { ReminderSettings } from "./reminders/reminders";
import { DEFAULT_REMINDER_SETTINGS, sanitizeReminderSettings } from "./reminders/reminders";
import { isSavedEvent } from "./events/bigEvents";
import type { OwlAssignment } from "./owl";
import { cleanOwlAssignments } from "./owl";
import type { Cs124Homework } from "./cs124";
import { cleanCs124Homework } from "./cs124";
import type { SiteItem, TaughtSite } from "./sites/taughtSites";
import { cleanSiteItemsBySite, cleanTaughtSites } from "./sites/taughtSites";
import type { Deck } from "./study/decks";
import type { Forecast, SavedForecast, WeatherSettings } from "./weather/weather";
import { cleanSavedForecast, sanitizeWeatherSettings } from "./weather/weather";
import type { ThemeSettings } from "./theme/theme";
import { EMPTY_THEME, sanitizeTheme } from "./theme/theme";
import { isDeck } from "./study/decks";
import type { TabLayout } from "./layout/tabs";
import { sanitizeSimplify } from "./layout/simplify";
import type { Estimates } from "./estimates";
import { sanitizeEstimates } from "./estimates";
import type { ManualAssignment } from "./manualAssignments";
import type { Snoozes } from "./snooze";
import type { CloudSettings } from "./reminders/cloud";
import { EMPTY_CLOUD, sanitizeCloud } from "./reminders/cloud";
import type { StepLists } from "./steps/steps";
import { sanitizeStepLists } from "./steps/steps";
import type { ClassTime } from "./schedule/schedule";
import { sanitizeClassTimes } from "./schedule/schedule";
import type { TrashItem } from "./trash/trash";
import { sanitizeTrash } from "./trash/trash";
import type { EmailPin, EmailSnooze } from "./email/keep";
import { sanitizeEmailSnoozes, sanitizePins } from "./email/keep";
import type { HealthEvent } from "./health/log";
import { sanitizeHealthLog } from "./health/log";
import type { FocusSession } from "./focus/stats";
import { sanitizeSessions } from "./focus/stats";
import type { GradeClass } from "./grades/grades";
import { sanitizeGrades } from "./grades/grades";
import type { StudyPlan } from "./study/plan";
import { sanitizePlans } from "./study/plan";
import { sanitizeSnoozes } from "./snooze";
import { sanitizeManualAssignments } from "./manualAssignments";
import { DEFAULT_LAYOUT, sanitizeLayout } from "./layout/tabs";
import type { StickyNote } from "./study/notes";
import { sanitizeNotes } from "./study/notes";
import { sanitizeProgress } from "./study/review";
import { savedKey } from "./guest";
import type { SyncBase } from "./sync/dataSync";
import { sanitizeSyncBase } from "./sync/dataSync";

const FEED_URL_KEY = "canvasFeedUrl";
const DONE_IDS_KEY = "doneAssignmentIds";
const TIMER_SETTINGS_KEY = "focusTimerSettings";
const DECKS_KEY = "flashcardDecks";
const THEME_KEY = "theme";

export function loadTheme(): ThemeSettings {
  try {
    return sanitizeTheme(JSON.parse(localStorage.getItem(savedKey(THEME_KEY)) ?? "null"));
  } catch {
    return EMPTY_THEME;
  }
}

export function saveTheme(theme: ThemeSettings): void {
  try {
    localStorage.setItem(savedKey(THEME_KEY), JSON.stringify(theme));
  } catch {
    // Without storage, the theme lasts only until the page is closed.
  }
}

// The background photo is stored on its own because it's much bigger than everything else.
const PHOTO_KEY = "themePhoto";

export function loadPhoto(): string | null {
  try {
    const photo = localStorage.getItem(savedKey(PHOTO_KEY));
    return photo?.startsWith("data:image/") ? photo : null;
  } catch {
    return null;
  }
}

// Returns false if the browser has no room to save the photo.
export function savePhoto(photo: string | null): boolean {
  try {
    if (photo) {
      localStorage.setItem(savedKey(PHOTO_KEY), photo);
    } else {
      localStorage.removeItem(savedKey(PHOTO_KEY));
    }
    return true;
  } catch {
    return false;
  }
}

const REMINDER_SETTINGS_KEY = "reminderSettings";
const SENT_REMINDERS_KEY = "sentReminderKeys";
const REMINDER_LOG_KEY = "reminderLog";

export interface ReminderLogEntry {
  sentAt: number;
  title: string;
  // Where it went, or what failed.
  result: string;
}

export function loadReminderSettings(): ReminderSettings {
  try {
    return sanitizeReminderSettings(JSON.parse(localStorage.getItem(savedKey(REMINDER_SETTINGS_KEY)) ?? "null"));
  } catch {
    return DEFAULT_REMINDER_SETTINGS;
  }
}

export function saveReminderSettings(settings: ReminderSettings): void {
  try {
    localStorage.setItem(savedKey(REMINDER_SETTINGS_KEY), JSON.stringify(settings));
  } catch {
    // Without storage, settings last only until the page is closed.
  }
}

export function loadSentReminderKeys(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(SENT_REMINDERS_KEY)) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((key): key is string => typeof key === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveSentReminderKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(savedKey(SENT_REMINDERS_KEY), JSON.stringify([...keys].slice(-500)));
  } catch {
    // Without storage, a reminder could be sent again after a reload.
  }
}

export function loadReminderLog(): ReminderLogEntry[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(REMINDER_LOG_KEY)) ?? "[]");
    return Array.isArray(stored)
      ? stored.filter((entry): entry is ReminderLogEntry => typeof entry?.sentAt === "number" && typeof entry.title === "string" && typeof entry.result === "string")
      : [];
  } catch {
    return [];
  }
}

export function saveReminderLog(log: ReminderLogEntry[]): void {
  try {
    localStorage.setItem(savedKey(REMINDER_LOG_KEY), JSON.stringify(log.slice(0, 20)));
  } catch {
    // The log is only for showing recent reminders.
  }
}

const EVENTS_KEY = "bigEvents";
const HIDDEN_EVENTS_KEY = "hiddenBigEventIds";
const HANDLED_EMAIL_EXAMS_KEY = "handledEmailExamIds";

// Exam suggestions from email that were added or dismissed, so they aren't suggested again.
export function loadHandledEmailExamIds(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(HANDLED_EMAIL_EXAMS_KEY)) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveHandledEmailExamIds(ids: Set<string>): void {
  try {
    localStorage.setItem(savedKey(HANDLED_EMAIL_EXAMS_KEY), JSON.stringify([...ids].slice(-500)));
  } catch {
    // Without storage, suggestions may come back when the page is reopened.
  }
}

export function loadSavedEvents(): SavedEvent[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(EVENTS_KEY)) ?? "[]");
    return Array.isArray(stored) ? stored.filter(isSavedEvent) : [];
  } catch {
    return [];
  }
}

export function saveSavedEvents(events: SavedEvent[]): void {
  try {
    localStorage.setItem(savedKey(EVENTS_KEY), JSON.stringify(events));
  } catch {
    // Without storage, events last only until the page is closed.
  }
}

export function loadHiddenEventIds(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(HIDDEN_EVENTS_KEY)) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveHiddenEventIds(ids: Set<string>): void {
  try {
    localStorage.setItem(savedKey(HIDDEN_EVENTS_KEY), JSON.stringify([...ids]));
  } catch {
    // Without storage, hidden events come back when the page is reopened.
  }
}

const BLOCKING_KEY = "focusBlocking";

export function loadBlocking(): BlockingSettings {
  try {
    return sanitizeBlocking(JSON.parse(localStorage.getItem(savedKey(BLOCKING_KEY)) ?? "null"));
  } catch {
    return DEFAULT_BLOCKING;
  }
}

export function saveBlocking(settings: BlockingSettings): void {
  try {
    localStorage.setItem(savedKey(BLOCKING_KEY), JSON.stringify(settings));
  } catch {
    // Without storage, the site list lasts only until the page is closed.
  }
}

const NOTES_KEY = "stickyNotes";

export function loadNotes(): StickyNote[] {
  try {
    return sanitizeNotes(JSON.parse(localStorage.getItem(savedKey(NOTES_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

// Returns false if the browser had no room to save.
export function saveNotes(notes: StickyNote[]): boolean {
  try {
    localStorage.setItem(savedKey(NOTES_KEY), JSON.stringify(notes));
    return true;
  } catch {
    return false;
  }
}

const TAB_LAYOUT_KEY = "tabLayout";

export function loadTabLayout(): TabLayout {
  try {
    return sanitizeLayout(JSON.parse(localStorage.getItem(savedKey(TAB_LAYOUT_KEY)) ?? "null"));
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function saveTabLayout(layout: TabLayout): void {
  try {
    localStorage.setItem(savedKey(TAB_LAYOUT_KEY), JSON.stringify(layout));
  } catch {
    // Without storage, the layout lasts only until the page is closed.
  }
}

const MANUAL_ASSIGNMENTS_KEY = "manualAssignments";

export function loadManualAssignments(): ManualAssignment[] {
  try {
    return sanitizeManualAssignments(JSON.parse(localStorage.getItem(savedKey(MANUAL_ASSIGNMENTS_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveManualAssignments(assignments: ManualAssignment[]): void {
  try {
    localStorage.setItem(savedKey(MANUAL_ASSIGNMENTS_KEY), JSON.stringify(assignments));
  } catch {
    // Without storage, added assignments last only until the page is closed.
  }
}

const ESTIMATES_KEY = "timeEstimates";

export function loadEstimates(): Estimates {
  try {
    return sanitizeEstimates(JSON.parse(localStorage.getItem(savedKey(ESTIMATES_KEY)) ?? "{}"));
  } catch {
    return {};
  }
}

export function saveEstimates(estimates: Estimates): void {
  try {
    localStorage.setItem(savedKey(ESTIMATES_KEY), JSON.stringify(estimates));
  } catch {
    // Without storage, estimates last only until the page is closed.
  }
}

const SNOOZES_KEY = "snoozedAssignments";

export function loadSnoozes(): Snoozes {
  try {
    return sanitizeSnoozes(JSON.parse(localStorage.getItem(savedKey(SNOOZES_KEY)) ?? "{}"));
  } catch {
    return {};
  }
}

export function saveSnoozes(snoozes: Snoozes): void {
  try {
    localStorage.setItem(savedKey(SNOOZES_KEY), JSON.stringify(snoozes));
  } catch {
    // Without storage, snoozes last only until the page is closed.
  }
}

// Your grades in each class (🎓 Grades), synced and backed up with everything else.
const GRADES_KEY = "grades";

export function loadGrades(): GradeClass[] {
  try {
    return sanitizeGrades(JSON.parse(localStorage.getItem(savedKey(GRADES_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveGrades(classes: GradeClass[]): void {
  try {
    localStorage.setItem(savedKey(GRADES_KEY), JSON.stringify(classes));
  } catch {
    // Without storage, grades last only until the page is closed.
  }
}

// When this device last asked Canvas for grades. Kept on this device only, so a check that finds
// nothing new doesn't count as a change to sync.
const GRADES_CHECKED_KEY = "gradesCheckedAt";

export function loadGradesCheckedAt(): number {
  try {
    const value = Number(localStorage.getItem(savedKey(GRADES_CHECKED_KEY)));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

// One of a fixed set of choices kept on this device only; the first is used when nothing (or
// something unknown) is saved.
function loadDeviceChoice<T extends string>(key: string, choices: readonly T[]): T {
  try {
    const value = localStorage.getItem(savedKey(key));
    return choices.find((choice) => choice === value) ?? choices[0];
  } catch {
    return choices[0];
  }
}

function saveDeviceChoice(key: string, value: string): void {
  try {
    localStorage.setItem(savedKey(key), value);
  } catch {
    // Without storage, the first choice is used next time.
  }
}

// How the Grades tab looks (2026-11-17, Ryan's request), chosen per device.
export const GRADE_LOOKS = ["cards", "compact", "bold"] as const;
export type GradeLook = (typeof GRADE_LOOKS)[number];
const GRADES_LOOK_KEY = "gradesLook";

export const loadGradesLook = (): GradeLook => loadDeviceChoice(GRADES_LOOK_KEY, GRADE_LOOKS);
export const saveGradesLook = (look: GradeLook): void => saveDeviceChoice(GRADES_LOOK_KEY, look);

// The font in the Grades tab's boxes (2026-11-17, Ryan's request), chosen per device.
export const GRADE_FONTS = ["default", "rounded", "typewriter", "serif", "handwritten"] as const;
export type GradeFont = (typeof GRADE_FONTS)[number];
const GRADES_FONT_KEY = "gradesFont";

export const loadGradesFont = (): GradeFont => loadDeviceChoice(GRADES_FONT_KEY, GRADE_FONTS);
export const saveGradesFont = (font: GradeFont): void => saveDeviceChoice(GRADES_FONT_KEY, font);

export function saveGradesCheckedAt(time: number): void {
  try {
    localStorage.setItem(savedKey(GRADES_CHECKED_KEY), String(time));
  } catch {
    // Without storage, Canvas is asked again next time the tab opens.
  }
}

const STUDY_PLANS_KEY = "studyPlans";

export function loadStudyPlans(): StudyPlan[] {
  try {
    return sanitizePlans(JSON.parse(localStorage.getItem(savedKey(STUDY_PLANS_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveStudyPlans(plans: StudyPlan[]): void {
  try {
    localStorage.setItem(savedKey(STUDY_PLANS_KEY), JSON.stringify(plans));
  } catch {
    // Without storage, study plans last only until the page is closed.
  }
}

const FOCUS_SESSIONS_KEY = "focusSessions";

export function loadFocusSessions(): FocusSession[] {
  try {
    return sanitizeSessions(JSON.parse(localStorage.getItem(savedKey(FOCUS_SESSIONS_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveFocusSessions(sessions: FocusSession[]): void {
  try {
    localStorage.setItem(savedKey(FOCUS_SESSIONS_KEY), JSON.stringify(sessions));
  } catch {
    // Without storage, stats last only until the page is closed.
  }
}

const PINNED_EMAILS_KEY = "pinnedEmails";
const SNOOZED_EMAILS_KEY = "snoozedEmails";

export function loadPinnedEmails(): EmailPin[] {
  try {
    return sanitizePins(JSON.parse(localStorage.getItem(savedKey(PINNED_EMAILS_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function savePinnedEmails(pins: EmailPin[]): void {
  try {
    localStorage.setItem(savedKey(PINNED_EMAILS_KEY), JSON.stringify(pins));
  } catch {
    // Without storage, pins last only until the page is closed.
  }
}

export function loadSnoozedEmails(): EmailSnooze[] {
  try {
    return sanitizeEmailSnoozes(JSON.parse(localStorage.getItem(savedKey(SNOOZED_EMAILS_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveSnoozedEmails(snoozes: EmailSnooze[]): void {
  try {
    localStorage.setItem(savedKey(SNOOZED_EMAILS_KEY), JSON.stringify(snoozes));
  } catch {
    // Without storage, email snoozes last only until the page is closed.
  }
}

const TRASH_KEY = "trash";

export function loadTrash(): TrashItem[] {
  try {
    return sanitizeTrash(JSON.parse(localStorage.getItem(savedKey(TRASH_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveTrash(trash: TrashItem[]): void {
  try {
    localStorage.setItem(savedKey(TRASH_KEY), JSON.stringify(trash));
  } catch {
    // Without storage, the Trash lasts only until the page is closed.
  }
}

const CLASS_SCHEDULE_KEY = "classSchedule";

export function loadClassTimes(): ClassTime[] {
  try {
    return sanitizeClassTimes(JSON.parse(localStorage.getItem(savedKey(CLASS_SCHEDULE_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveClassTimes(times: ClassTime[]): void {
  try {
    localStorage.setItem(savedKey(CLASS_SCHEDULE_KEY), JSON.stringify(times));
  } catch {
    // Without storage, the schedule lasts only until the page is closed.
  }
}

const STEPS_KEY = "assignmentSteps";

export function loadStepLists(): StepLists {
  try {
    return sanitizeStepLists(JSON.parse(localStorage.getItem(savedKey(STEPS_KEY)) ?? "{}"));
  } catch {
    return {};
  }
}

export function saveStepLists(lists: StepLists): void {
  try {
    localStorage.setItem(savedKey(STEPS_KEY), JSON.stringify(lists));
  } catch {
    // Without storage, steps last only until the page is closed.
  }
}

const CLOUD_KEY = "cloudReminders";

export function loadCloud(): CloudSettings {
  try {
    return sanitizeCloud(JSON.parse(localStorage.getItem(savedKey(CLOUD_KEY)) ?? "null"));
  } catch {
    return EMPTY_CLOUD;
  }
}

export function saveCloud(cloud: CloudSettings): void {
  try {
    localStorage.setItem(savedKey(CLOUD_KEY), JSON.stringify(cloud));
  } catch {
    // Without storage, the cloud settings last only until the page is closed.
  }
}

const AUTO_MARKED_KEY = "autoMarkedIds";

// Assignments the app has already checked off for you because you submitted them on Canvas.
export function loadAutoMarked(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(AUTO_MARKED_KEY)) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveAutoMarked(ids: Set<string>): void {
  try {
    localStorage.setItem(savedKey(AUTO_MARKED_KEY), JSON.stringify([...ids]));
  } catch {
    // Without storage, the app may check the same submission off again next time.
  }
}

const OWL_ASSIGNMENTS_KEY = "owlAssignments";

// The OWL assignments from the extension's last check, so they stay listed between checks.
export function loadOwlAssignments(): OwlAssignment[] {
  try {
    return cleanOwlAssignments(JSON.parse(localStorage.getItem(savedKey(OWL_ASSIGNMENTS_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveOwlAssignments(owlAssignments: OwlAssignment[]): void {
  try {
    localStorage.setItem(savedKey(OWL_ASSIGNMENTS_KEY), JSON.stringify(owlAssignments));
  } catch {
    // Without storage, OWL assignments show up again after the next check.
  }
}

const CS124_HOMEWORK_KEY = "cs124Homework";

// The CS 124 homework from the extension's last check, so it stays listed between checks.
export function loadCs124Homework(): Cs124Homework[] {
  try {
    return cleanCs124Homework(JSON.parse(localStorage.getItem(savedKey(CS124_HOMEWORK_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveCs124Homework(homework: Cs124Homework[]): void {
  try {
    localStorage.setItem(savedKey(CS124_HOMEWORK_KEY), JSON.stringify(homework));
  } catch {
    // Without storage, CS 124 homework shows up again after the next check.
  }
}

const CUSTOM_TASK_KEY = "focusCustomTask";

export function loadCustomTask(): string {
  try {
    return localStorage.getItem(savedKey(CUSTOM_TASK_KEY)) ?? "";
  } catch {
    return "";
  }
}

export function saveCustomTask(task: string): void {
  try {
    localStorage.setItem(savedKey(CUSTOM_TASK_KEY), task);
  } catch {
    // Without storage, the typed task lasts only until the page is closed.
  }
}

const DAILY_LIST_KEY = "dailyList";

export function loadDailyList(): DailyList {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(DAILY_LIST_KEY)) ?? "null");
    return isDailyList(stored) ? stored : EMPTY_DAILY_LIST;
  } catch {
    return EMPTY_DAILY_LIST;
  }
}

export function saveDailyList(list: DailyList): void {
  try {
    localStorage.setItem(savedKey(DAILY_LIST_KEY), JSON.stringify(list));
  } catch {
    // Without storage, the list lasts only until the page is closed.
  }
}

const OPEN_SECTIONS_KEY = "openSections";

// Which folding sections are open ("focus:blocked": true); ones not listed use their default.
export function loadOpenSections(): Record<string, boolean> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(savedKey(OPEN_SECTIONS_KEY)) ?? "null");
    if (typeof saved !== "object" || saved === null || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"));
  } catch {
    return {};
  }
}

export function saveOpenSection(id: string, open: boolean): void {
  try {
    localStorage.setItem(savedKey(OPEN_SECTIONS_KEY), JSON.stringify({ ...loadOpenSections(), [id]: open }));
  } catch {
    // Without storage, sections go back to their defaults when the page is closed.
  }
}

const GROUPING_KEY = "assignmentGrouping";

export type Grouping = "due" | "class" | "week";

export function loadGrouping(): Grouping {
  try {
    const saved = localStorage.getItem(savedKey(GROUPING_KEY));
    return saved === "class" || saved === "week" ? saved : "due";
  } catch {
    return "due";
  }
}

export function saveGrouping(grouping: Grouping): void {
  try {
    localStorage.setItem(savedKey(GROUPING_KEY), grouping);
  } catch {
    // Without storage, the choice lasts only until the page is closed.
  }
}

const SEEN_EMAILS_KEY = "seenEmailIds";
// Only the newest ones matter, since the Email tab shows two weeks of mail.
const MAX_SEEN_EMAILS = 1000;

export function loadSeenEmailIds(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(SEEN_EMAILS_KEY)) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveSeenEmailIds(ids: Set<string>): void {
  try {
    localStorage.setItem(savedKey(SEEN_EMAILS_KEY), JSON.stringify([...ids].slice(-MAX_SEEN_EMAILS)));
  } catch {
    // Without storage, "seen" lasts only until the page is closed.
  }
}

export function loadDecks(): Deck[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(DECKS_KEY)) ?? "[]");
    // Broken review progress is dropped rather than losing the whole deck.
    return Array.isArray(stored) ? stored.filter(isDeck).map((deck) => ({ ...deck, progress: sanitizeProgress(deck.progress) })) : [];
  } catch {
    return [];
  }
}

export function saveDecks(decks: Deck[]): void {
  try {
    localStorage.setItem(savedKey(DECKS_KEY), JSON.stringify(decks));
  } catch {
    // Without storage, decks last only until the page is closed.
  }
}

export function loadTimerSettings(): TimerSettings {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(TIMER_SETTINGS_KEY)) ?? "{}");
    return sanitizeSettings(typeof stored === "object" && stored !== null ? stored : {});
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveTimerSettings(settings: TimerSettings): void {
  try {
    localStorage.setItem(savedKey(TIMER_SETTINGS_KEY), JSON.stringify(settings));
  } catch {
    // Without storage, settings last only until the page is closed.
  }
}

export function loadFeedUrl(): string {
  try {
    return localStorage.getItem(savedKey(FEED_URL_KEY)) ?? "";
  } catch {
    return "";
  }
}

export function saveFeedUrl(url: string): void {
  try {
    if (url) {
      localStorage.setItem(savedKey(FEED_URL_KEY), url);
    } else {
      localStorage.removeItem(savedKey(FEED_URL_KEY));
    }
  } catch {
    // Without storage the link just isn't remembered between visits.
  }
}

export function loadDoneIds(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey(DONE_IDS_KEY)) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveDoneIds(ids: Set<string>): void {
  try {
    localStorage.setItem(savedKey(DONE_IDS_KEY), JSON.stringify([...ids]));
  } catch {
    // Without storage, check-offs last only until the page is closed.
  }
}

// Every key the app saves, so a backup can copy all of it. Add new keys here too.
const SITES_OFF_KEY = "sitesOff";

// The sites (like "owl" or "cs124") you've turned off in ☰ More → 🌐 Sites: the extension doesn't
// open them, and their assignments are hidden.
export function loadSitesOff(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(savedKey(SITES_OFF_KEY)) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((site): site is string => typeof site === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveSitesOff(sites: Set<string>): void {
  try {
    localStorage.setItem(savedKey(SITES_OFF_KEY), JSON.stringify([...sites]));
  } catch {
    // Without storage, every site is checked again after a reload.
  }
}

const TAUGHT_SITES_KEY = "taughtSites";
const SITE_ITEMS_KEY = "taughtSiteItems";

// Websites taught in 🌐 Sites → Add a website.
export function loadTaughtSites(): TaughtSite[] {
  try {
    return cleanTaughtSites(JSON.parse(localStorage.getItem(savedKey(TAUGHT_SITES_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveTaughtSites(sites: TaughtSite[]): void {
  try {
    localStorage.setItem(savedKey(TAUGHT_SITES_KEY), JSON.stringify(sites));
  } catch {
    // Without storage, taught sites last only until the page is closed.
  }
}

// What each taught site listed at its last check, so its assignments stay listed between checks.
export function loadSiteItems(): Record<string, SiteItem[]> {
  try {
    return cleanSiteItemsBySite(JSON.parse(localStorage.getItem(savedKey(SITE_ITEMS_KEY)) ?? "{}"));
  } catch {
    return {};
  }
}

export function saveSiteItems(items: Record<string, SiteItem[]>): void {
  try {
    localStorage.setItem(savedKey(SITE_ITEMS_KEY), JSON.stringify(items));
  } catch {
    // Without storage, a site's assignments show up again after the next check.
  }
}

const WEATHER_SETTINGS_KEY = "weatherSettings";
const WEATHER_FORECAST_KEY = "weatherForecast";

// The city, °F or °C, and the switches on the 🌤️ Weather tab.
export function loadWeatherSettings(): WeatherSettings {
  try {
    return sanitizeWeatherSettings(JSON.parse(localStorage.getItem(savedKey(WEATHER_SETTINGS_KEY)) ?? "null"));
  } catch {
    return sanitizeWeatherSettings(null);
  }
}

export function saveWeatherSettings(settings: WeatherSettings): void {
  try {
    localStorage.setItem(savedKey(WEATHER_SETTINGS_KEY), JSON.stringify(settings));
  } catch {
    // Without storage, the city has to be picked again after a reload.
  }
}

// The last forecast, so the weather shows right away when the app opens (not in backups; it's
// fetched again anyway).
export function loadWeatherForecast(): Forecast | null {
  try {
    return cleanSavedForecast(JSON.parse(localStorage.getItem(savedKey(WEATHER_FORECAST_KEY)) ?? "null"));
  } catch {
    return null;
  }
}

export function saveWeatherForecast(saved: SavedForecast): void {
  try {
    localStorage.setItem(savedKey(WEATHER_FORECAST_KEY), JSON.stringify(saved));
  } catch {
    // Without storage, the forecast is fetched again on the next visit.
  }
}

const SIMPLIFY_KEY = "simplifyHidden";

// The sections and features hidden in ☰ More → 🧹 Simplify.
export function loadSimplifyHidden(): string[] {
  try {
    return sanitizeSimplify(JSON.parse(localStorage.getItem(savedKey(SIMPLIFY_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveSimplifyHidden(hidden: string[]): void {
  try {
    localStorage.setItem(savedKey(SIMPLIFY_KEY), JSON.stringify(hidden));
  } catch {
    // Without storage, hidden things come back after a reload.
  }
}

export const SAVED_KEYS = [
  FEED_URL_KEY,
  DONE_IDS_KEY,
  TIMER_SETTINGS_KEY,
  DECKS_KEY,
  THEME_KEY,
  PHOTO_KEY,
  REMINDER_SETTINGS_KEY,
  SENT_REMINDERS_KEY,
  REMINDER_LOG_KEY,
  EVENTS_KEY,
  HIDDEN_EVENTS_KEY,
  HANDLED_EMAIL_EXAMS_KEY,
  BLOCKING_KEY,
  NOTES_KEY,
  TAB_LAYOUT_KEY,
  MANUAL_ASSIGNMENTS_KEY,
  ESTIMATES_KEY,
  SNOOZES_KEY,
  STUDY_PLANS_KEY,
  FOCUS_SESSIONS_KEY,
  PINNED_EMAILS_KEY,
  SNOOZED_EMAILS_KEY,
  TRASH_KEY,
  CLASS_SCHEDULE_KEY,
  STEPS_KEY,
  CLOUD_KEY,
  AUTO_MARKED_KEY,
  CUSTOM_TASK_KEY,
  DAILY_LIST_KEY,
  GROUPING_KEY,
  SEEN_EMAILS_KEY,
  OPEN_SECTIONS_KEY,
  SITES_OFF_KEY,
  TAUGHT_SITES_KEY,
  WEATHER_SETTINGS_KEY,
  SIMPLIFY_KEY,
  GRADES_KEY,
];

// What the laptop and phone keep in step (sync/useDataSync.ts): everything saved except the photo
// background (large; Ryan's choice), the cloud settings themselves, and this device's reminder
// log, plus the lists the Edge extension finds, so the phone shows OWL, CS 124, and taught sites.
const NOT_SYNCED = new Set([PHOTO_KEY, CLOUD_KEY, REMINDER_LOG_KEY]);
export const SYNC_KEYS = [...SAVED_KEYS.filter((key) => !NOT_SYNCED.has(key)), OWL_ASSIGNMENTS_KEY, CS124_HOMEWORK_KEY, SITE_ITEMS_KEY];

// The last copy this device and the cloud agreed on (sync/dataSync.ts). Guests never sync.
const SYNC_BASE_KEY = "dataSyncBase";

export function loadSyncBase(): SyncBase | null {
  try {
    return sanitizeSyncBase(JSON.parse(localStorage.getItem(SYNC_BASE_KEY) ?? "null"));
  } catch {
    return null;
  }
}

export function saveSyncBase(base: SyncBase): void {
  try {
    localStorage.setItem(SYNC_BASE_KEY, JSON.stringify(base));
  } catch {
    // Without room for it, the next sync merges as if this device were new, which loses nothing.
  }
}

export function readSaved(key: string): string | null {
  try {
    return localStorage.getItem(savedKey(key));
  } catch {
    return null;
  }
}

// Returns false if the browser refused (no storage, or out of room).
export function writeSaved(key: string, value: string | null): boolean {
  try {
    if (value === null) {
      localStorage.removeItem(savedKey(key));
    } else {
      localStorage.setItem(savedKey(key), value);
    }
    return true;
  } catch {
    return false;
  }
}

// ☰ More → 🩺 Health's record of background checks (health/log.ts). It belongs to this device, so
// it isn't in SAVED_KEYS: not backed up and not synced.
const HEALTH_LOG_KEY = "healthLog";

export function loadHealthLog(): HealthEvent[] {
  try {
    return sanitizeHealthLog(JSON.parse(localStorage.getItem(savedKey(HEALTH_LOG_KEY)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveHealthLog(log: HealthEvent[]): void {
  try {
    localStorage.setItem(savedKey(HEALTH_LOG_KEY), JSON.stringify(log));
  } catch {
    // Without storage the log lasts until the page reloads.
  }
}

// A random name for this browser, so the cloud keeps each device's Health log apart
// (health/upload.ts). Like the log itself, it isn't backed up or synced.
const DEVICE_ID_KEY = "healthDeviceId";

export function loadDeviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_ID_KEY);
    if (saved && /^[a-z0-9]{12}$/.test(saved)) return saved;
    const made = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => "abcdefghijklmnopqrstuvwxyz0123456789"[byte % 36]).join("");
    localStorage.setItem(DEVICE_ID_KEY, made);
    return made;
  } catch {
    return "nostorage000";
  }
}
