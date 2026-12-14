import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { Assignment, AssignmentGroups } from "./assignments";
import AssignmentsView from "./AssignmentsView";
import BigEventsView, { UpcomingEventsWatcher } from "./BigEventsView";
import { courseColorClasses, withMoreCourses } from "./courseColors";
import DailyListView from "./DailyListView";
import type { EmailSummary } from "./email/classify";
import type { BigEvent } from "./events/bigEvents";
import { EVENT_KINDS } from "./events/bigEvents";
import EmailView from "./EmailView";
import FocusView from "./FocusView";
import RemindersPanel from "./RemindersPanel";
import type { ReminderItem, ReminderSettings } from "./reminders/reminders";
import { useReminders } from "./reminders/useReminders";
import { useCloudSync } from "./reminders/useCloudSync";
import type { CloudSettings } from "./reminders/cloud";
import type { ReminderLogEntry } from "./storage";
import { loadCloud, saveCloud } from "./storage";
import { loadClassTimes, loadDailyList, loadNotes, loadStepLists, saveClassTimes, saveStepLists } from "./storage";
import { loadSimplifyHidden, loadWeatherSettings, saveSimplifyHidden, saveWeatherSettings } from "./storage";
import { loadDecks, loadPhoto, loadReminderLog, loadReminderSettings, loadSiteItems, loadSitesOff, loadTaughtSites, loadStudyPlans, loadTabLayout, loadTheme, saveReminderLog, saveReminderSettings, saveSiteItems, saveSitesOff, saveTaughtSites, saveStudyPlans, saveTabLayout, saveTheme } from "./storage";
import type { StudyPlan } from "./study/plan";
import { currentPlans, makePlan } from "./study/plan";
import GradesView from "./GradesView";
import StudyView from "./StudyView";
import ThemeEditor from "./ThemeEditor";
import LayoutPanel from "./LayoutPanel";
import BackupPanel from "./BackupPanel";
import HealthPanel from "./HealthPanel";
import { cloudWarning } from "./health/status";
import { useCloudHealth } from "./health/useCloudHealth";
import { useHealthUpload } from "./health/upload";
import SitesPanel from "./SitesPanel";
import SimplifyPanel from "./SimplifyPanel";
import { hidingItem, SimplifyContext } from "./layout/simplify";
import type { SiteItem } from "./sites/taughtSites";
import ScheduleView from "./ScheduleView";
import type { Step } from "./steps/steps";
import { withSteps } from "./steps/steps";
import type { ClassTime } from "./schedule/schedule";
import { restoredClass, useTrashRestore } from "./trash/bin";
import { insertAt } from "./trash/trash";
import { CompactContext } from "./density";
import TodaySummary from "./TodaySummary";
import ShortcutsPanel from "./ShortcutsPanel";
import GuidePanel from "./GuidePanel";
import SearchPanel from "./SearchPanel";
import type { SearchItem } from "./search/search";
import { tabOfResult } from "./search/search";
import { collectSearchItems } from "./search/collect";
import { FEATURES } from "./guide/features";
import type { Feature, GuidePanel as PanelName } from "./guide/features";
import { shortcutFor } from "./shortcuts";
import type { AddAssignmentRequest } from "./AssignmentsView";
import { signInReturn } from "./email/signInReturn";
import ExtensionNotice from "./ExtensionNotice";
import { draftFromEmail } from "./email/toAssignment";
import Fold, { openFoldsAround } from "./layout/Fold";
import MoreMenu from "./layout/MoreMenu";
import { endGuestMode, isGuest, startGuestMode } from "./guest";
import { dailySummary, eventsSummary, scheduleSummary } from "./layout/foldSummaries";
import type { TabLayout } from "./layout/tabs";
import { placementOn, startingTab, visibleTabs } from "./layout/tabs";
import TabBar from "./TabBar";
import type { ThemeSettings, ThemeTab } from "./theme/theme";
import { colorsForTab, DEFAULT_DARK_CARD, DEFAULT_LIGHT_CARD, isDarkNow, THEME_VARIABLES, themeVariables } from "./theme/theme";
import WeatherCard from "./WeatherCard";
import WeatherEffects from "./WeatherEffects";
import WeatherView from "./WeatherView";
import { useWeather } from "./weather/useWeather";
import { activeMood, weatherThemeVariables } from "./weather/weather";

type Tab = ThemeTab;

// Below this width a side bar would crowd the page, so it moves to the top.
const NARROW_SCREEN = "(max-width: 720px)";

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

const NO_GROUPS: AssignmentGroups = { overdue: [], nextSevenDays: [], later: [], completedUpcoming: [] };

interface AppProps {
  // The tab to stay on when the app reloads its saved data for changes from the other device (main.tsx).
  initialTab?: Tab;
  onTabChange?: (tab: Tab) => void;
}

export default function App({ initialTab, onTabChange }: AppProps) {
  // Whether someone is trying the app as a guest (it doesn't change without a reload).
  const guest = isGuest();
  const [layout, setLayout] = useState(loadTabLayout);
  const [tab, setTab] = useState<Tab>(() => {
    const saved = loadTabLayout();
    // Coming back from Google's sign-in page opens the Email tab it started from.
    const fromSignIn = signInReturn()?.from === "email" ? "email" : undefined;
    const wanted = initialTab ?? fromSignIn;
    return wanted && visibleTabs(saved).includes(wanted) ? wanted : startingTab(saved);
  });
  useEffect(() => {
    onTabChange?.(tab);
  }, [tab, onTabChange]);
  const [editingLayout, setEditingLayout] = useState(false);
  const [editingBackup, setEditingBackup] = useState(false);
  const [showingHealth, setShowingHealth] = useState(false);
  const [editingSites, setEditingSites] = useState(false);
  const [editingSimplify, setEditingSimplify] = useState(false);
  // What's hidden in ☰ More → 🧹 Simplify, and a switch there to point at (from the Guide or Search).
  const [simplifyHidden, setSimplifyHidden] = useState(loadSimplifyHidden);
  const [simplifyFocus, setSimplifyFocus] = useState({ count: 0, id: "" });
  const shown = (id: string) => !simplifyHidden.includes(id);
  // Sites turned off in 🌐 Sites: not checked, and their assignments hidden.
  const [sitesOff, setSitesOff] = useState(loadSitesOff);
  // Websites taught in 🌐 Sites, and what each listed at its last check.
  const [taughtSites, setTaughtSites] = useState(loadTaughtSites);
  const [siteItems, setSiteItems] = useState(loadSiteItems);
  const [showingShortcuts, setShowingShortcuts] = useState(false);
  const [showingGuide, setShowingGuide] = useState(false);
  const [showingSearch, setShowingSearch] = useState(false);
  const [studyViewRequest, setStudyViewRequest] = useState<{ count: number; view: "flashcards" | "notes"; noteId?: string }>({ count: 0, view: "flashcards" });
  // Counters that ask a tab to open its "add" form; each press of the shortcut bumps one.
  const [addAssignmentRequest, setAddAssignmentRequest] = useState<AddAssignmentRequest>({ count: 0 });
  const [newNoteRequest, setNewNoteRequest] = useState(0);
  const narrow = useMediaQuery(NARROW_SCREEN);
  const placement = placementOn(layout.placement, narrow);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  // The same to-do list the Assignments tab shows, so finished work never appears in the Focus tab.
  const [todo, setTodo] = useState<AssignmentGroups>(NO_GROUPS);
  const [assignmentsLoading, setAssignmentsLoading] = useState(true);
  const [theme, setTheme] = useState(loadTheme);
  const [editingTheme, setEditingTheme] = useState(false);
  const [photo, setPhoto] = useState(loadPhoto);
  const [canvasEvents, setCanvasEvents] = useState<BigEvent[]>([]);
  const [emails, setEmails] = useState<EmailSummary[]>([]);
  const [newImportantEmails, setNewImportantEmails] = useState<number | null>(null);
  const [dailyList, setDailyList] = useState(loadDailyList);
  const [studyPlans, setStudyPlans] = useState(() => currentPlans(loadStudyPlans(), new Date()));
  const [classTimes, setClassTimes] = useState(loadClassTimes);
  const [stepLists, setStepLists] = useState(loadStepLists);
  // "Mark done" in the Focus tab asks the Assignments list to check an assignment off.
  const [markDoneRequest, setMarkDoneRequest] = useState<{ count: number; id: string }>({ count: 0, id: "" });
  const [upcomingEvents, setUpcomingEvents] = useState<BigEvent[]>([]);
  const [reminderSettings, setReminderSettings] = useState(loadReminderSettings);
  const [reminderLog, setReminderLog] = useState(loadReminderLog);
  const [editingReminders, setEditingReminders] = useState(() => signInReturn()?.from === "reminders");
  const [weatherSettings, setWeatherSettings] = useState(loadWeatherSettings);
  const weather = useWeather(weatherSettings.place);
  // The weather look the theme uses (see Weather theme in the Weather tab's settings), or null for none.
  const weatherMood = activeMood(weatherSettings.themeMode, weather.state.kind === "ready" ? weather.state.forecast : null);

  // Everything that can get a reminder: unfinished assignments that aren't overdue, and big events.
  const reminderItems = useMemo<ReminderItem[]>(() => {
    const assignments = [...todo.nextSevenDays, ...todo.later].map((a) => ({ id: a.id, title: a.title, course: a.course, due: a.due, label: "Assignment", url: a.url }));
    const events = upcomingEvents.map((event) => {
      // An exam or event with no time gets its reminders as if it starts at 8 AM.
      const due = event.hasTime || event.kind === "deadline" ? event.date : new Date(event.date.getFullYear(), event.date.getMonth(), event.date.getDate(), 8, 0);
      return { id: event.id, title: event.title, course: event.course, due, label: EVENT_KINDS.find((kind) => kind.id === event.kind)?.label ?? "Event" };
    });
    return [...assignments, ...events];
  }, [todo, upcomingEvents]);

  const logReminder = useCallback((entry: ReminderLogEntry) => {
    setReminderLog((previous) => {
      const next = [entry, ...previous].slice(0, 20);
      saveReminderLog(next);
      return next;
    });
  }, []);
  const [cloud, setCloud] = useState(loadCloud);
  const cloudSync = useCloudSync(cloud, reminderSettings, reminderItems);
  const cloudHealth = useCloudHealth(cloud);
  useHealthUpload(cloud);
  // A cloud problem is shown once; it comes back only if something about it changes.
  const [dismissedCloudWarning, setDismissedCloudWarning] = useState("");
  const cloudWarningText = cloudWarning(cloudHealth.health, new Date());
  const cloudStatus = cloudHealth.health.status;
  const cloudWarningKey = cloudStatus ? `${cloudStatus.lastRunAt}|${cloudStatus.lastError}|${cloudStatus.canvasCount}` : "";
  useReminders(reminderItems, reminderSettings, logReminder, cloud.connected);

  function changeCloud(next: CloudSettings) {
    setCloud(next);
    saveCloud(next);
  }

  // Stays the same function between renders, so the Assignments tab doesn't check the sites again on every change.
  const changeSiteItems = useCallback((next: Record<string, SiteItem[]>) => {
    setSiteItems(next);
    saveSiteItems(next);
  }, []);

  function changeReminderSettings(next: ReminderSettings) {
    setReminderSettings(next);
    saveReminderSettings(next);
  }

  const courses = useMemo(() => [...new Set(assignments.map((a) => a.course).filter(Boolean))], [assignments]);
  // Class colors for the schedule, including classes that have no assignments.
  const classColors = useMemo(() => withMoreCourses(courseColorClasses(courses), classTimes.map((time) => time.course)), [courses, classTimes]);
  const classColorOf = useCallback((course: string) => classColors.get(course), [classColors]);
  const handleAssignmentsChange = useCallback((all: Assignment[], groups: AssignmentGroups, loading: boolean) => {
    setAssignments(all);
    setTodo(groups);
    setAssignmentsLoading(loading);
  }, []);

  // Light or dark right now. The clock is checked every 30 seconds so "Dark from 7 PM" switches on
  // its own while the app is open.
  const computerIsDark = useMediaQuery("(prefers-color-scheme: dark)");
  const [clock, setClock] = useState(() => new Date());
  const watchingClock = theme.appearance.mode === "auto" && theme.appearance.autoBy === "time";
  useEffect(() => {
    if (!watchingClock) return;
    setClock(new Date());
    const timer = window.setInterval(() => setClock(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, [watchingClock]);
  const dark = isDarkNow(theme.appearance, clock, computerIsDark);

  // Applies the chosen theme for the open tab; anything not chosen keeps the default look. Runs
  // before the page is drawn, so it never flashes the wrong mode.
  useLayoutEffect(() => {
    document.documentElement.dataset.mode = dark ? "dark" : "light";
    document.documentElement.dataset.density = layout.density;
    document.documentElement.dataset.motion = weatherSettings.motion;
    if (weatherMood) {
      document.documentElement.dataset.weather = weatherMood;
    } else {
      delete document.documentElement.dataset.weather;
    }
    const variables = themeVariables(theme, tab, courseColorClasses(courses), photo, dark);
    // The weather's colors go over the theme's; turning it off brings the theme's colors back.
    if (weatherMood) {
      const card = variables["--surface"] ?? (dark ? DEFAULT_DARK_CARD : DEFAULT_LIGHT_CARD);
      Object.assign(variables, weatherThemeVariables(weatherMood, dark, card, colorsForTab(theme, tab, dark)));
    }
    const root = document.documentElement.style;
    for (const name of THEME_VARIABLES) {
      if (variables[name]) {
        root.setProperty(name, variables[name]);
      } else {
        root.removeProperty(name);
      }
    }
  }, [theme, tab, courses, photo, dark, layout.density, weatherMood, weatherSettings.motion]);

  // Each tab's sections in order, without the ones hidden in Simplify.
  const sections = useMemo(() => {
    const visible = <T extends string>(tab: string, order: T[]) => order.filter((section) => !simplifyHidden.includes(`${tab}:${section}`));
    const { assignments, email, focus, study, grades, weather } = layout.sections;
    return { assignments: visible("assignments", assignments), email: visible("email", email), focus: visible("focus", focus), study: visible("study", study), grades: visible("grades", grades), weather: visible("weather", weather) };
  }, [layout.sections, simplifyHidden]);

  function changeSimplify(next: string[]) {
    setSimplifyHidden(next);
    saveSimplifyHidden(next);
  }

  function openSimplifyAt(id: string) {
    setShowingGuide(false);
    setEditingSimplify(true);
    setSimplifyFocus((focus) => ({ count: focus.count + 1, id }));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // From the Guide's "Show it again": turns the switch back on and shows where it is in Simplify.
  function showAgain(id: string) {
    changeSimplify(simplifyHidden.filter((other) => other !== id));
    openSimplifyAt(id);
  }

  function changeLayout(next: TabLayout) {
    setLayout(next);
    saveTabLayout(next);
  }

  // Remembers the tab in use, for "open the tab I used last".
  function selectTab(next: Tab) {
    setTab(next);
    changeLayout({ ...layout, lastTab: next });
  }

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      const action = shortcutFor({ key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, target: event.target as HTMLElement | null });
      if (!action) return;
      if (action.kind === "close") {
        setShowingShortcuts(false);
        setShowingGuide(false);
        setShowingSearch(false);
        return;
      }
      event.preventDefault();
      if (action.kind === "search") {
        setShowingSearch(true);
      } else if (action.kind === "help") {
        setShowingShortcuts((showing) => !showing);
      } else if (action.kind === "tab") {
        const tabs = visibleTabs(layout);
        if (action.index < tabs.length) selectTab(tabs[action.index]);
      } else if (action.kind === "addAssignment") {
        if (visibleTabs(layout).includes("assignments") && shown("add-assignment")) {
          selectTab("assignments");
          setAddAssignmentRequest((request) => ({ count: request.count + 1 }));
        }
      } else if (visibleTabs(layout).includes("study") && shown("study-notes")) {
        selectTab("study");
        setNewNoteRequest((count) => count + 1);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });

  // Uses the latest lists, so two quick changes in a row both stick.
  const changeSteps = useCallback((assignmentId: string, steps: Step[]) => {
    setStepLists((current) => {
      const next = withSteps(current, assignmentId, steps);
      saveStepLists(next);
      return next;
    });
  }, []);

  function changeClassTimes(next: ClassTime[]) {
    setClassTimes(next);
    saveClassTimes(next);
  }

  useTrashRestore("class", (item) => {
    const time = restoredClass(item);
    if (time) changeClassTimes(insertAt(classTimes, time, item.index));
  });

  function changeStudyPlans(next: StudyPlan[]) {
    setStudyPlans(next);
    saveStudyPlans(next);
  }

  // Uses the flashcard decks as they are right now.
  function makeStudyPlan(event: BigEvent) {
    changeStudyPlans([...studyPlans.filter((plan) => plan.eventId !== event.id), makePlan(event, loadDecks(), new Date(), crypto.randomUUID())]);
  }

  // What Search looks through, gathered when it opens. Daily tasks, notes, and decks are read from
  // storage, which their tabs keep up to date.
  // Results on a hidden tab are left out (they couldn't be opened); Search says how many.
  const [searchItems, hiddenSearchItems] = useMemo(() => {
    if (!showingSearch) return [[], []];
    const all = collectSearchItems({ assignments, events: upcomingEvents, dailyTasks: loadDailyList().tasks, notes: loadNotes(), decks: loadDecks(), classTimes, features: FEATURES });
    const featureTab = (id: string) => FEATURES.find((feature) => feature.id === id)?.goTo?.tab;
    // The Simplify switch each kind of result lives under, if any.
    const simplifyPart: Partial<Record<SearchItem["kind"], string>> = { daily: "assignments:today", event: "assignments:events", class: "assignments:schedule", note: "study-notes" };
    const onHiddenTab = (item: SearchItem) => {
      const part = simplifyPart[item.kind];
      return layout.hidden.includes(tabOfResult(item, featureTab) as TabLayout["hidden"][number]) || (part !== undefined && simplifyHidden.includes(part));
    };
    // Hidden features stay findable, marked hidden; choosing one opens Simplify.
    const marked = all.map((item) => (item.kind === "feature" && hidingItem(item.id, simplifyHidden) ? { ...item, detail: `Hidden in 🧹 Simplify · ${item.detail}` } : item));
    return [marked.filter((item) => !onHiddenTab(item)), marked.filter(onHiddenTab)];
  }, [showingSearch, assignments, upcomingEvents, classTimes, layout.hidden, simplifyHidden]);

  // Scrolls to something on the page and highlights it for a moment; if it isn't showing (for
  // example in the Week view), scrolls to its section instead.
  function reveal(selector: string, fallbackId: string) {
    window.setTimeout(() => {
      const element = document.querySelector<HTMLElement>(selector) ?? document.getElementById(fallbackId);
      if (!element) return;
      openFoldsAround(element);
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      element.classList.remove("search-flash");
      void element.offsetWidth; // restarts the highlight if it's already showing
      element.classList.add("search-flash");
      window.setTimeout(() => element.classList.remove("search-flash"), 2200);
    }, 120);
  }

  function goToSearchResult(item: SearchItem) {
    setShowingSearch(false);
    switch (item.kind) {
      case "feature": {
        const feature = FEATURES.find((other) => other.id === item.id);
        if (feature) goToFeature(feature);
        return;
      }
      case "note":
        selectTab("study");
        setStudyViewRequest((request) => ({ count: request.count + 1, view: "notes", noteId: item.id }));
        reveal(`[data-search-id="note:${item.id}"]`, "notes-title");
        return;
      case "flashcard":
        selectTab("study");
        setStudyViewRequest((request) => ({ count: request.count + 1, view: "flashcards" }));
        reveal(`[data-search-id="deck:${item.id.split("#")[0]}"]`, "notes");
        return;
      case "event":
        selectTab("assignments");
        reveal(`[data-search-id="event:${item.id}"]`, "big-events");
        return;
      case "daily":
        selectTab("assignments");
        reveal(`[data-search-id="daily:${item.id}"]`, "daily");
        return;
      case "class":
        selectTab("assignments");
        reveal(`[data-search-id="class:${item.id}"]`, "class-schedule");
        return;
      case "assignment":
        selectTab("assignments");
        reveal(`[data-search-id="assignment:${CSS.escape(item.id)}"]`, "assignments-title");
        return;
    }
  }

  // "+ Add as assignment" on an email opens the Add assignment form, filled in from the email.
  function addAssignmentFromEmail(email: EmailSummary) {
    selectTab("assignments");
    setAddAssignmentRequest((request) => ({ count: request.count + 1, draft: draftFromEmail(email, courses) }));
  }

  // Opens one ☰ More panel and closes the others, so they don't pile up (fresh-eyes test,
  // 2026-11-13); null closes them all.
  function showOnlyPanel(panel: PanelName | null) {
    setShowingGuide(panel === "guide");
    setEditingReminders(panel === "reminders");
    setEditingTheme(panel === "theme");
    setEditingLayout(panel === "layout");
    setEditingBackup(panel === "backup");
    setShowingHealth(panel === "health");
    setEditingSites(panel === "sites");
    setEditingSimplify(panel === "simplify");
    setShowingShortcuts(panel === "shortcuts");
  }

  // "Go there" in the Guide: opens the feature's panel, or its tab and section.
  function goToFeature(feature: Feature) {
    const hiddenBy = hidingItem(feature.id, simplifyHidden);
    if (hiddenBy) {
      openSimplifyAt(hiddenBy.id);
      return;
    }
    const target = feature.goTo;
    if (!target) return;
    setShowingGuide(target.panel === "guide");
    if (target.panel) {
      showOnlyPanel(target.panel);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (target.tab) selectTab(target.tab);
    const studyView = target.studyView;
    if (studyView) setStudyViewRequest((request) => ({ count: request.count + 1, view: studyView }));
    // Waits a moment so the tab (and Study view) has switched before scrolling.
    window.setTimeout(() => {
      const element = target.anchor ? document.getElementById(target.anchor) : null;
      if (element) {
        openFoldsAround(element);
        element.scrollIntoView({ behavior: "smooth", block: "start" });
      } else window.scrollTo({ top: 0, behavior: "smooth" });
    }, 50);
  }

  // If the open tab gets hidden, switch to the first one still showing.
  useEffect(() => {
    if (!visibleTabs(layout).includes(tab)) {
      setTab(visibleTabs(layout)[0]);
    }
  }, [layout, tab]);

  // Guest mode switches every screen to a separate, empty set of data, so the page reloads.
  function tryAsGuest() {
    startGuestMode();
    window.location.reload();
  }

  function leaveGuestMode() {
    endGuestMode();
    window.location.reload();
  }

  function changeTheme(next: ThemeSettings) {
    setTheme(next);
    saveTheme(next);
  }

  // All views stay mounted so switching tabs keeps their data, and the timer keeps running.
  return (
    <CompactContext.Provider value={layout.density === "compact"}>
    <SimplifyContext.Provider value={simplifyHidden}>
    <div className={`app-shell placement-${placement}`}>
      {weatherMood && <WeatherEffects mood={weatherMood} />}
      <header className="app-header">
        <div className="app-header-inner">
          <div className="app-title-row">
            <h1>Homebase</h1>
            <div className="header-buttons">
              {shown("search") && (
                <button type="button" className="theme-button" onClick={() => setShowingSearch(true)} title="Search everything (press /)">
                  <span aria-hidden="true">🔍</span> Search
                </button>
              )}
              <MoreMenu
                items={[
                  { id: "guide", icon: "📖", label: "Guide", open: showingGuide, onSelect: () => showOnlyPanel(showingGuide ? null : "guide") },
                  { id: "reminders", icon: "🔔", label: "Reminders", open: editingReminders, onSelect: () => showOnlyPanel(editingReminders ? null : "reminders") },
                  { id: "theme", icon: "🎨", label: "Theme", open: editingTheme, onSelect: () => showOnlyPanel(editingTheme ? null : "theme") },
                  { id: "layout", icon: "⚙️", label: "Layout", open: editingLayout, onSelect: () => showOnlyPanel(editingLayout ? null : "layout") },
                  { id: "simplify", icon: "🧹", label: "Simplify", open: editingSimplify, onSelect: () => showOnlyPanel(editingSimplify ? null : "simplify") },
                  { id: "sites", icon: "🌐", label: "Sites", open: editingSites, onSelect: () => showOnlyPanel(editingSites ? null : "sites") },
                  { id: "backup", icon: "💾", label: "Backup", open: editingBackup, onSelect: () => showOnlyPanel(editingBackup ? null : "backup") },
                  { id: "health", icon: "🩺", label: "Health", open: showingHealth, onSelect: () => showOnlyPanel(showingHealth ? null : "health") },
                  guest
                    ? { id: "guest", icon: "👤", label: "Exit guest mode", open: false, onSelect: leaveGuestMode }
                    : { id: "guest", icon: "👤", label: "Try as a guest", open: false, onSelect: tryAsGuest },
                ].filter((item) => shown(`more:${item.id}`) || (guest && item.id === "guest"))}
              />
            </div>
          </div>
          {placement === "top" && <TabBar layout={layout} active={tab} onSelect={selectTab} orientation="horizontal" />}
        </div>
      </header>
      <div className="app-body">
        {placement === "left" && (
          <aside className="app-sidebar">
            <TabBar layout={layout} active={tab} onSelect={selectTab} orientation="vertical" />
          </aside>
        )}
        <main className="page">
          {cloudWarningText && shown("more:health") && cloudWarningKey !== dismissedCloudWarning && (
            <div className="notice cloud-warning" role="alert">
              <span>
                <strong>Cloud reminders:</strong> {cloudWarningText}
              </span>
              <span className="button-row">
                <button type="button" className="secondary small" onClick={() => setShowingHealth(true)}>
                  Open Health
                </button>
                <button type="button" className="secondary small" onClick={() => setDismissedCloudWarning(cloudWarningKey)}>
                  Dismiss
                </button>
              </span>
            </div>
          )}
          {!guest && <ExtensionNotice />}
          {guest && (
            <div className="notice guest-banner" role="status" aria-label="Guest mode">
              <span>
                <strong>Guest mode:</strong> your own data is hidden, and nothing here changes it. Email, Canvas checks, and cloud reminders are off.
              </span>
              <button type="button" className="secondary small" onClick={leaveGuestMode}>
                Exit guest mode
              </button>
            </div>
          )}
          {showingSearch && <SearchPanel items={searchItems} hiddenItems={hiddenSearchItems} onGo={goToSearchResult} onClose={() => setShowingSearch(false)} />}
          {showingGuide && <GuidePanel layout={layout} onGoTo={goToFeature} onShowAgain={showAgain} onClose={() => setShowingGuide(false)} />}
          {showingShortcuts && <ShortcutsPanel onClose={() => setShowingShortcuts(false)} />}
          {editingBackup && <BackupPanel onClose={() => setEditingBackup(false)} />}
          {showingHealth && <HealthPanel cloud={cloudHealth.health} onRefreshCloud={cloudHealth.refresh} onClose={() => setShowingHealth(false)} />}
          {editingSites && (
            <SitesPanel
              sitesOff={sitesOff}
              onChange={(next) => {
                setSitesOff(next);
                saveSitesOff(next);
              }}
              taughtSites={taughtSites}
              onAddSite={(site, items) => {
                const nextSites = [...taughtSites.filter((other) => other.id !== site.id), site];
                setTaughtSites(nextSites);
                saveTaughtSites(nextSites);
                if (items.length > 0) changeSiteItems({ ...siteItems, [site.id]: items });
              }}
              onRemoveSite={(site) => {
                const nextSites = taughtSites.filter((other) => other.id !== site.id);
                setTaughtSites(nextSites);
                saveTaughtSites(nextSites);
                const nextItems = { ...siteItems };
                delete nextItems[site.id];
                changeSiteItems(nextItems);
              }}
              onClose={() => setEditingSites(false)}
            />
          )}
          {editingSimplify && (
            <SimplifyPanel hidden={simplifyHidden} onChange={changeSimplify} layout={layout} onLayoutChange={changeLayout} focus={simplifyFocus} onClose={() => setEditingSimplify(false)} />
          )}
          {editingLayout && <LayoutPanel layout={layout} onChange={changeLayout} onClose={() => setEditingLayout(false)} />}
          {editingReminders && (
            <RemindersPanel
              settings={reminderSettings}
              onChange={changeReminderSettings}
              log={reminderLog}
              cloud={cloud}
              onCloudChange={changeCloud}
              cloudSync={cloudSync}
              onClose={() => setEditingReminders(false)}
            />
          )}
          {editingTheme && (
            <ThemeEditor
              theme={theme}
              onChange={changeTheme}
              photo={photo}
              onPhotoChange={setPhoto}
              courses={courses}
              currentTab={tab}
              dark={dark}
              onClose={() => setEditingTheme(false)}
            />
          )}
          <div role="tabpanel" hidden={tab !== "assignments"}>
            {/* Exam and event reminders keep going while Big events is hidden in Simplify. */}
            {!sections.assignments.includes("events") && <UpcomingEventsWatcher canvasEvents={canvasEvents} onUpcomingChange={setUpcomingEvents} />}
            {shown("weather-card") && (
              <WeatherCard state={weather.state} unit={weatherSettings.unit} onOpen={visibleTabs(layout).includes("weather") ? () => selectTab("weather") : null} />
            )}
            {shown("today-summary") && (
              <TodaySummary loading={assignmentsLoading} todo={todo} events={upcomingEvents} newImportantEmails={newImportantEmails} onOpenEmail={() => selectTab("email")} />
            )}
            {sections.assignments.map((section) => (
              <Fragment key={section}>
                {section === "today" && (
                  <Fold id="assignments:today" title="Daily tasks" summary={(now) => dailySummary(dailyList, classTimes, now, studyPlans)}>
                    <DailyListView studyPlans={studyPlans} onStudyPlansChange={changeStudyPlans} classTimes={classTimes} colorOf={classColorOf} onListChange={setDailyList} />
                  </Fold>
                )}
                {section === "schedule" && (
                  <Fold id="assignments:schedule" title="Class schedule" summary={(now) => scheduleSummary(classTimes, now)}>
                    <ScheduleView classTimes={classTimes} onChange={changeClassTimes} courses={courses} colorOf={classColorOf} />
                  </Fold>
                )}
                {section === "events" && (
                  <Fold id="assignments:events" title="Big events" summary={eventsSummary(upcomingEvents)}>
                    <BigEventsView
                      canvasEvents={canvasEvents}
                      emails={emails}
                      courses={courses}
                      onUpcomingChange={setUpcomingEvents}
                      studyPlans={studyPlans}
                      onMakeStudyPlan={makeStudyPlan}
                      onRemoveStudyPlan={(plan) => changeStudyPlans(studyPlans.filter((other) => other.id !== plan.id))}
                    />
                  </Fold>
                )}
                {section === "assignments" && <AssignmentsView addRequest={addAssignmentRequest} bigEvents={upcomingEvents} classTimes={classTimes} stepLists={stepLists} onStepsChange={changeSteps} markDoneRequest={markDoneRequest} onAssignmentsChange={handleAssignmentsChange} onBigEventsChange={setCanvasEvents} sitesOff={sitesOff} taughtSites={taughtSites} siteItems={siteItems} onSiteItemsChange={changeSiteItems} />}
              </Fragment>
            ))}
          </div>
          <div role="tabpanel" hidden={tab !== "email"}>
            <EmailView courses={courses} sectionOrder={sections.email} onEmailsLoaded={setEmails} onNewImportantChange={setNewImportantEmails} onAddAsAssignment={addAssignmentFromEmail} />
          </div>
          <div role="tabpanel" hidden={tab !== "focus"}>
            <FocusView
              todo={todo}
              courses={courses}
              sectionOrder={sections.focus}
              stepLists={stepLists}
              onStepsChange={changeSteps}
              onMarkDone={(id) => setMarkDoneRequest((request) => ({ count: request.count + 1, id }))}
            />
          </div>
          <div role="tabpanel" hidden={tab !== "study"}>
            <StudyView courses={courses} sectionOrder={sections.study} newNoteRequest={newNoteRequest} viewRequest={studyViewRequest} />
          </div>
          <div role="tabpanel" hidden={tab !== "grades"}>
            <GradesView active={tab === "grades"} classColorOf={classColorOf} sectionOrder={sections.grades} />
          </div>
          <div role="tabpanel" hidden={tab !== "weather"}>
            <WeatherView
              settings={weatherSettings}
              onSettingsChange={(next) => {
                setWeatherSettings(next);
                saveWeatherSettings(next);
              }}
              state={weather.state}
              onRefresh={weather.refresh}
              sectionOrder={sections.weather}
              shownOnAssignments={shown("weather-card")}
              onShownOnAssignmentsChange={(show) => changeSimplify(show ? simplifyHidden.filter((id) => id !== "weather-card") : [...simplifyHidden, "weather-card"])}
            />
          </div>
          {!narrow && shown("shortcut-tip") && (
            <p className="help shortcut-hint">
              Tip: press <kbd>?</kbd> for keyboard shortcuts, or open ☰ More → 📖 Guide to see everything the app can do.
            </p>
          )}
        </main>
        {placement === "right" && (
          <aside className="app-sidebar">
            <TabBar layout={layout} active={tab} onSelect={selectTab} orientation="vertical" />
          </aside>
        )}
      </div>
      {placement === "bottom" && (
        <div className="bottom-bar">
          <TabBar layout={layout} active={tab} onSelect={selectTab} orientation="bottom" />
        </div>
      )}
    </div>
    </SimplifyContext.Provider>
    </CompactContext.Provider>
  );
}
