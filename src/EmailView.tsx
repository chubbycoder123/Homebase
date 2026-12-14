import { Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Classification, EmailSummary, Importance } from "./email/classify";
import { classifyEmail, SECTION_LIMIT, shownInSection } from "./email/classify";
import type { GmailSession } from "./email/gmail";
import { isGuest } from "./guest";
import { GmailAuthError, googleClientId, resumeGmailSession, searchGmail, sentThreadIds, signOutOfGmail } from "./email/gmail";
import { startGmailSignIn, takeSignInMessage } from "./email/signInReturn";
import { CompactContext } from "./density";
import { formatDateTime, plural, timeAgo } from "./format";
import { recordHealth } from "./health/store";
import type { SectionOrder } from "./layout/tabs";
import { loadPinnedEmails, loadSeenEmailIds, loadSnoozedEmails, savePinnedEmails, saveSeenEmailIds, saveSnoozedEmails } from "./storage";
import type { EmailPin, EmailSnooze } from "./email/keep";
import { fromSaved, isEmailSnoozed, pinEmail, pruneSnoozes, returnedEmails, snoozeEmail, unpinEmail, wakeEmail } from "./email/keep";
import SnoozeChoices, { snoozeDayFormat } from "./SnoozeChoices";
import { useShown } from "./layout/simplify";
import { useMinute } from "./clock";

// Recent mail, skipping the Promotions and Social tabs, which are never coursework.
const IMPORTANT_QUERY = "newer_than:14d -category:promotions -category:social";
// Replies count as important when they answer something you sent in the last 30 days.
const SENT_LOOKBACK_DAYS = 30;
const IMPORTANT_LOOKBACK = 75;
const SEARCH_LIMIT = 25;
const CHECK_EVERY_MS = 2 * 60 * 1000;
// How often to look whether a check is due. Looking only every 2 minutes would skip a check
// whenever the last one took a moment to answer, so mail came every 4 minutes.
const LOOK_EVERY_MS = 15 * 1000;
const RENEW_BEFORE_EXPIRY_MS = 60 * 1000;
const LONG_DESCRIPTION_CHARACTERS = 180;
// Compact mode previews two lines, so shorter descriptions already need "Show more".
const LONG_DESCRIPTION_CHARACTERS_COMPACT = 110;

const IMPORTANCE_SECTIONS = [
  { importance: "mandatory", title: "Mandatory", empty: "Nothing mandatory in the last two weeks." },
  { importance: "useful", title: "Useful info", empty: "No useful-info emails in the last two weeks." },
] as const;

type LoadState = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; emails: EmailSummary[] };
type SessionState = "resuming" | "signedOut" | "signedIn";

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message !== "Failed to fetch" ? error.message : "Couldn't reach Gmail. Check your internet connection.";
}

interface EmailViewProps {
  courses: string[];
  // The order of Pinned, Search, Mandatory, and Useful info (set in the Layout panel).
  sectionOrder: SectionOrder["email"];
  // Recent mail, for finding exam dates to suggest in Big events.
  onEmailsLoaded: (emails: EmailSummary[]) => void;
  // How many important emails haven't been marked seen, or null when email isn't connected.
  onNewImportantChange: (count: number | null) => void;
  // Opens the Add assignment form filled in from an email.
  onAddAsAssignment: (email: EmailSummary) => void;
}

export default function EmailView({ courses, sectionOrder, onEmailsLoaded, onNewImportantChange, onAddAsAssignment }: EmailViewProps) {
  const guest = isGuest();
  const [sessionState, setSessionState] = useState<SessionState>(googleClientId ? "resuming" : "signedOut");
  // Coming back from Google's page with a problem shows it here (signInReturn.ts).
  const [signInError, setSignInError] = useState(() => takeSignInMessage("email"));
  const [recent, setRecent] = useState<LoadState>({ kind: "idle" });
  // The conversations you've written in, so replies to you count as important.
  const [sentThreads, setSentThreads] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<LoadState>({ kind: "idle" });
  const [checking, setChecking] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [checkError, setCheckError] = useState("");
  const sessionRef = useRef<GmailSession | null>(null);
  const lastCheckedRef = useRef(0);

  const [pins, setPins] = useState(loadPinnedEmails);
  const [emailSnoozes, setEmailSnoozes] = useState(() => pruneSnoozes(loadSnoozedEmails(), new Date()));
  // The shared minute clock, so snoozed emails come back while the app is open.
  const now = useMinute();
  const pinnedIds = useMemo(() => new Set(pins.map((pin) => pin.email.id)), [pins]);

  // Recent mail, plus snoozed emails that have come back (they may be older than two weeks).
  const important = useMemo(() => {
    if (recent.kind !== "ready") {
      return [];
    }
    const recentIds = new Set(recent.emails.map((email) => email.id));
    const all = [...recent.emails, ...returnedEmails(emailSnoozes, now).filter((email) => !recentIds.has(email.id))];
    return all
      .map((email) => ({ email, classification: classifyEmail(email, courses, sentThreads) }))
      .filter(({ classification }) => classification.importance !== null)
      .sort((a, b) => {
        // Mandatory first, newest first within each label.
        const rank = (c: Classification) => (c.importance === "mandatory" ? 0 : 1);
        return rank(a.classification) - rank(b.classification) || b.email.date.getTime() - a.email.date.getTime();
      });
  }, [recent, courses, sentThreads, emailSnoozes, now]);

  // Recent school mail the rules left out, newest first, for the "Filtered out" list.
  const filteredOut = useMemo(() => {
    if (recent.kind !== "ready") return [];
    return recent.emails
      .map((email) => ({ email, reason: classifyEmail(email, courses, sentThreads).skipped }))
      .filter((item): item is { email: EmailSummary; reason: string } => item.reason !== null)
      .sort((a, b) => b.email.date.getTime() - a.email.date.getTime());
  }, [recent, courses, sentThreads]);

  useEffect(() => {
    if (recent.kind === "ready") {
      onEmailsLoaded(recent.emails);
    }
  }, [recent, onEmailsLoaded]);

  const [seenIds, setSeenIds] = useState(loadSeenEmailIds);
  const [showSeen, setShowSeen] = useState(false);
  // Sections opened past their first few emails with "Show more".
  const [showAllIn, setShowAllIn] = useState<Partial<Record<Importance, boolean>>>({});
  // The last Seen, Pin, or Snooze change, so it can be undone.
  const [seenNotice, setSeenNotice] = useState<{ message: string; previous: { seenIds: Set<string>; pins: EmailPin[]; snoozes: EmailSnooze[] } } | null>(null);

  // Snoozed emails don't count as new until they come back.
  useEffect(() => {
    onNewImportantChange(
      recent.kind === "ready" ? important.filter(({ email }) => !seenIds.has(email.id) && !isEmailSnoozed(emailSnoozes, email.id, now)).length : null,
    );
  }, [recent, important, seenIds, emailSnoozes, now, onNewImportantChange]);

  function remember(message: string) {
    setSeenNotice({ message, previous: { seenIds, pins, snoozes: emailSnoozes } });
  }

  function changeSeen(next: Set<string>, message: string) {
    remember(message);
    setSeenIds(next);
    saveSeenEmailIds(next);
  }

  function changePins(next: EmailPin[], message: string) {
    remember(message);
    setPins(next);
    savePinnedEmails(next);
  }

  function changeSnoozes(next: EmailSnooze[], message: string) {
    remember(message);
    setEmailSnoozes(next);
    saveSnoozedEmails(next);
  }

  function togglePin(email: EmailSummary) {
    if (pinnedIds.has(email.id)) {
      changePins(unpinEmail(pins, email.id), "Unpinned the email.");
    } else {
      changePins(pinEmail(pins, email, new Date()), "Pinned the email to the top.");
    }
  }

  function snooze(email: EmailSummary, until: number) {
    changeSnoozes(snoozeEmail(emailSnoozes, email, until), `Snoozed the email until ${snoozeDayFormat.format(until)}.`);
  }

  function wake(id: string) {
    changeSnoozes(wakeEmail(emailSnoozes, id, new Date()), "The email is back in your list.");
  }

  // What the Pin and Snooze buttons on a card do.
  const keepActions = { pinnedIds, onTogglePin: togglePin, onSnooze: snooze };

  function toggleSeen(email: EmailSummary) {
    const next = new Set(seenIds);
    if (next.delete(email.id)) {
      changeSeen(next, "Moved the email back to your list.");
    } else {
      next.add(email.id);
      changeSeen(next, "Marked the email as seen.");
    }
  }

  function markAllSeen(emails: EmailSummary[]) {
    changeSeen(new Set([...seenIds, ...emails.map((email) => email.id)]), `Marked ${emails.length} emails as seen.`);
  }

  function undoSeen() {
    if (seenNotice) {
      const { previous } = seenNotice;
      setSeenIds(previous.seenIds);
      saveSeenEmailIds(previous.seenIds);
      setPins(previous.pins);
      savePinnedEmails(previous.pins);
      setEmailSnoozes(previous.snoozes);
      saveSnoozedEmails(previous.snoozes);
      setSeenNotice(null);
    }
  }

  const endSession = useCallback((message: string) => {
    sessionRef.current = null;
    setSessionState("signedOut");
    setSignInError(message);
    setRecent({ kind: "idle" });
    setSearchResults({ kind: "idle" });
    setLastChecked(null);
  }, []);

  // Returns a usable access token, quietly renewing it from the saved sign-in when it's about to expire.
  const accessToken = useCallback(
    async (forceRenew = false): Promise<string | null> => {
      const current = sessionRef.current;
      if (current && !forceRenew && current.expiresAt - Date.now() > RENEW_BEFORE_EXPIRY_MS) {
        return current.accessToken;
      }
      const renewed = await resumeGmailSession();
      if (!renewed) {
        endSession("Your Google sign-in expired. Sign in again.");
        return null;
      }
      sessionRef.current = renewed;
      return renewed.accessToken;
    },
    [endSession],
  );

  // Searches Gmail, renewing the sign-in once if Gmail says the access token is no longer valid.
  // Returns null if the user is no longer signed in.
  const signedIn = useCallback(
    async <T,>(request: (token: string) => Promise<T>): Promise<T | null> => {
      const token = await accessToken();
      if (!token) {
        return null;
      }
      try {
        return await request(token);
      } catch (error) {
        if (!(error instanceof GmailAuthError)) {
          throw error;
        }
        const renewedToken = await accessToken(true);
        return renewedToken ? request(renewedToken) : null;
      }
    },
    [accessToken],
  );
  const searchSignedIn = useCallback(
    (gmailQuery: string, limit: number) => signedIn((token) => searchGmail(token, gmailQuery, limit)),
    [signedIn],
  );

  // Checks recent mail for important emails. The current list stays visible while checking,
  // and a failed check keeps the last good list instead of replacing it with an error.
  const checkRecent = useCallback(async () => {
    setChecking(true);
    setRecent((previous) => (previous.kind === "ready" ? previous : { kind: "loading" }));
    const startedAt = Date.now();
    try {
      const [emails, threads] = await Promise.all([
        searchSignedIn(IMPORTANT_QUERY, IMPORTANT_LOOKBACK),
        // If this one fails, the last list of your conversations is kept.
        signedIn((token) => sentThreadIds(token, SENT_LOOKBACK_DAYS)).catch(() => null),
      ]);
      if (threads) setSentThreads(threads);
      if (emails) {
        recordHealth("email", "ok", `Checked, ${plural(emails.length, "important email")} in the last 14 days`, Date.now() - startedAt);
        setRecent({ kind: "ready", emails });
        setCheckError("");
        lastCheckedRef.current = Date.now();
        setLastChecked(new Date());
      } else recordHealth("email", "warn", "Signed out of Gmail, so email isn't being checked");
    } catch (error) {
      recordHealth("email", "error", `Couldn't check email: ${errorMessage(error)}`, Date.now() - startedAt);
      setCheckError(errorMessage(error));
      setRecent((previous) => (previous.kind === "ready" ? previous : { kind: "error", message: errorMessage(error) }));
    } finally {
      setChecking(false);
    }
  }, [searchSignedIn, signedIn]);

  // Picks up a saved sign-in when the page opens, so the user doesn't have to sign in again.
  useEffect(() => {
    // A guest never picks up the owner's saved Gmail sign-in.
    if (!googleClientId || guest) {
      return;
    }
    let cancelled = false;
    resumeGmailSession()
      .then((session) => {
        if (cancelled) return;
        if (session) {
          sessionRef.current = session;
          setSessionState("signedIn");
          void checkRecent();
        } else {
          setSessionState("signedOut");
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSessionState("signedOut");
        setSignInError(errorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [checkRecent]);

  // Checks every 2 minutes while signed in. Checks are skipped while the browser tab is hidden,
  // and one runs as soon as the tab is visible again if a check is overdue.
  useEffect(() => {
    if (sessionState !== "signedIn") {
      return;
    }
    const checkIfDue = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheckedRef.current >= CHECK_EVERY_MS) {
        void checkRecent();
      }
    };
    const timer = window.setInterval(checkIfDue, LOOK_EVERY_MS);
    document.addEventListener("visibilitychange", checkIfDue);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", checkIfDue);
    };
  }, [sessionState, checkRecent]);

  function signIn() {
    setSignInError("");
    startGmailSignIn("email");
  }

  async function signOut() {
    try {
      await signOutOfGmail();
    } finally {
      endSession("");
    }
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    if (!query.trim()) {
      return;
    }
    setSearchResults({ kind: "loading" });
    try {
      const emails = await searchSignedIn(query.trim(), SEARCH_LIMIT);
      if (emails) {
        setSearchResults({ kind: "ready", emails });
      }
    } catch (error) {
      setSearchResults({ kind: "error", message: errorMessage(error) });
    }
  }

  // Signing in here would replace the owner's Gmail sign-in on this browser, so guests don't.
  if (guest) {
    return (
      <p className="status">
        Email is off in guest mode, so the owner's Gmail stays private. Everything else works: try the other tabs, or leave guest mode in ☰ More.
      </p>
    );
  }

  if (!googleClientId) {
    return (
      <p className="status">
        Email isn't set up yet: this copy of the app needs a Google client ID in its <code>.env</code> file. See the README for how to create one.
      </p>
    );
  }

  if (sessionState === "resuming") {
    return <p className="status">Signing you in to Gmail…</p>;
  }

  if (sessionState === "signedOut") {
    return (
      <div className="email-signin">
        <h2 className="view-title">Email</h2>
        <p>
          Sign in with Google to see mandatory and useful emails from the last two weeks and to search your inbox. The app reads your mail, sends email only for
          reminders you turn on in 🔔 Reminders, never deletes anything, and keeps you signed in on this browser until you sign out.
        </p>
        {signInError && (
          <p className="field-error" role="alert">
            {signInError}
          </p>
        )}
        <button type="button" onClick={signIn}>
          Sign in with Google
        </button>
      </div>
    );
  }

  return (
    <div>
      <header className="header">
        <h2 className="view-title">Email</h2>
        <div className="header-actions">
          <button type="button" onClick={() => void checkRecent()} disabled={checking}>
            {checking ? "Checking…" : "Refresh"}
          </button>
          <button type="button" className="secondary" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </header>
      {lastChecked && (
        <p className="last-checked">
          Showing the last 14 days · last checked {formatDateTime(lastChecked, false)}, checks every 2 minutes
          {checkError && <span className="field-error"> · Last check failed: {checkError}</span>}
        </p>
      )}

      {sectionOrder.map((section) => {
        if (section === "pinned") {
          if (pins.length === 0) return null;
          // The newest copy of each pinned email, if it's still in recent mail.
          const fresh = new Map(recent.kind === "ready" ? recent.emails.map((email) => [email.id, email]) : []);
          const items = pins.map((pin) => {
            const email = fresh.get(pin.email.id) ?? fromSaved(pin.email);
            return { email, classification: classifyEmail(email, courses, sentThreads) };
          });
          return (
            <section key="pinned" className="section email-section pinned">
              <div className="section-header">
                <h2>
                  📌 Pinned <span className="count">{pins.length}</span>
                </h2>
              </div>
              <EmailList items={items} showBadges seenIds={seenIds} onToggleSeen={toggleSeen} onAddAsAssignment={onAddAsAssignment} keep={keepActions} />
            </section>
          );
        }
        if (section === "search") {
          return (
            <Fragment key="search">
              <form className="search" onSubmit={(event) => void search(event)} role="search">
                <label htmlFor="email-search" className="visually-hidden">
                  Search your email
                </label>
                <input id="email-search" type="search" placeholder="Search email, e.g. quiz or from:canvas" value={query} onChange={(event) => setQuery(event.target.value)} />
                <button type="submit" disabled={!query.trim() || searchResults.kind === "loading"}>
                  {searchResults.kind === "loading" ? "Searching…" : "Search"}
                </button>
              </form>
              {searchResults.kind !== "idle" && (
                <section className="section">
                  <div className="section-header">
                    <h2>Search results</h2>
                    <button type="button" className="secondary small" onClick={() => setSearchResults({ kind: "idle" })}>
                      Clear
                    </button>
                  </div>
                  <EmailListState state={searchResults} emptyMessage="No emails match that search." courses={courses} onAddAsAssignment={onAddAsAssignment} />
                </section>
              )}
            </Fragment>
          );
        }

        // Loading messages and the "show seen" controls appear once, above whichever of
        // Mandatory / Useful info comes first.
        const first = section === sectionOrder.find((id) => id !== "search" && id !== "pinned");
        if (recent.kind !== "ready") {
          return first ? (
            <section key={section} className="section">
              <EmailListState state={recent} emptyMessage="" courses={courses} onAddAsAssignment={onAddAsAssignment} />
            </section>
          ) : null;
        }
        if (important.length === 0) {
          return first ? (
            <p key={section} className="status">
              No mandatory or useful emails in the last two weeks.
            </p>
          ) : null;
        }
        const { importance, title, empty } = IMPORTANCE_SECTIONS.find((s) => s.importance === section)!;
        // Pinned emails move to Pinned, and snoozed ones are hidden until they come back.
        const inSection = important.filter(
          ({ email, classification }) => classification.importance === importance && !pinnedIds.has(email.id) && !isEmailSnoozed(emailSnoozes, email.id, now),
        );
        const unseen = inSection.filter(({ email }) => !seenIds.has(email.id));
        const items = showSeen ? inSection : unseen;
        const { shown, more } = shownInSection(items, showAllIn[importance] === true);
        return (
          <Fragment key={section}>
            {first && (
              <div className="seen-controls">
                {seenNotice && (
                  <span role="status">
                    {seenNotice.message}{" "}
                    <button type="button" className="link-button" onClick={undoSeen}>
                      Undo
                    </button>
                  </span>
                )}
                <label className="checkbox">
                  <input type="checkbox" checked={showSeen} onChange={(event) => setShowSeen(event.target.checked)} />
                  Show seen emails ({important.filter(({ email }) => seenIds.has(email.id)).length})
                </label>
              </div>
            )}
            <section className={`section email-section ${importance}`}>
              <div className="section-header">
                <h2>
                  {title} <span className="count">{unseen.length}</span>
                </h2>
                {unseen.length > 1 && (
                  <button type="button" className="secondary small" onClick={() => markAllSeen(unseen.map(({ email }) => email))}>
                    Mark all seen
                  </button>
                )}
              </div>
              {items.length === 0 ? (
                <p className="status">{inSection.length > 0 ? "You've seen everything here." : empty}</p>
              ) : (
                <EmailList items={shown} showBadges={false} seenIds={seenIds} onToggleSeen={toggleSeen} onAddAsAssignment={onAddAsAssignment} keep={keepActions} />
              )}
              {more > 0 && (
                <button type="button" className="secondary small" onClick={() => setShowAllIn({ ...showAllIn, [importance]: true })}>
                  Show {more} more
                </button>
              )}
              {showAllIn[importance] && shown.length > SECTION_LIMIT && (
                <button type="button" className="secondary small" onClick={() => setShowAllIn({ ...showAllIn, [importance]: false })}>
                  Show fewer
                </button>
              )}
            </section>
          </Fragment>
        );
      })}

      <FilteredEmails items={filteredOut} />
      <SnoozedEmails snoozes={emailSnoozes.filter((snooze) => snooze.until > now.getTime())} onWake={wake} />
    </div>
  );
}

// School mail the importance rules left out, with why, so you can check nothing real was missed.
function FilteredEmails({ items }: { items: { email: EmailSummary; reason: string }[] }) {
  if (items.length === 0) return null;
  return (
    <details className="completed snoozed-list filtered-list">
      <summary>🔎 Filtered out ({items.length})</summary>
      <p className="help">School emails that didn't look like something you have to do. If one should have counted, tell Claude which and why.</p>
      <ul>
        {items.map(({ email, reason }) => (
          <li key={email.id}>
            <a className="snoozed-title" href={email.link} target="_blank" rel="noreferrer">
              {email.subject || "(no subject)"}
            </a>
            <span className="snoozed-meta">
              {senderName(email.from)} · {reason}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function SnoozedEmails({ snoozes, onWake }: { snoozes: EmailSnooze[]; onWake: (id: string) => void }) {
  if (snoozes.length === 0) return null;
  return (
    <details className="completed snoozed-list">
      <summary>💤 Snoozed ({snoozes.length})</summary>
      <ul>
        {[...snoozes]
          .sort((a, b) => a.until - b.until)
          .map(({ email, until }) => (
            <li key={email.id}>
              <span className="snoozed-title">{email.subject || "(no subject)"}</span>
              <span className="snoozed-meta">
                {senderName(email.from)} · back {snoozeDayFormat.format(until)}
              </span>
              <button type="button" className="secondary small" onClick={() => onWake(email.id)}>
                Bring back now
              </button>
            </li>
          ))}
      </ul>
    </details>
  );
}

interface EmailListStateProps {
  state: LoadState;
  emptyMessage: string;
  courses: string[];
  onAddAsAssignment: (email: EmailSummary) => void;
}

function EmailListState({ state, emptyMessage, courses, onAddAsAssignment }: EmailListStateProps) {
  if (state.kind === "loading") {
    return <p className="status">Loading emails…</p>;
  }
  if (state.kind === "error") {
    return (
      <p className="error" role="alert">
        {state.message}
      </p>
    );
  }
  if (state.kind === "ready") {
    return state.emails.length === 0 ? (
      <p className="status">{emptyMessage}</p>
    ) : (
      <EmailList items={state.emails.map((email) => ({ email, classification: classifyEmail(email, courses) }))} showBadges onAddAsAssignment={onAddAsAssignment} />
    );
  }
  return null;
}

function senderName(from: string): string {
  return /^"?([^"<]+?)"?\s*</.exec(from)?.[1] ?? from;
}

interface EmailListProps {
  items: { email: EmailSummary; classification: Classification }[];
  showBadges: boolean;
  // Search results leave these out: "seen" only applies to the Mandatory and Useful info lists.
  seenIds?: Set<string>;
  onToggleSeen?: (email: EmailSummary) => void;
  onAddAsAssignment: (email: EmailSummary) => void;
  // Pin and Snooze, for the Pinned, Mandatory, and Useful info lists (not search results).
  keep?: KeepActions;
}

interface KeepActions {
  pinnedIds: Set<string>;
  onTogglePin: (email: EmailSummary) => void;
  onSnooze: (email: EmailSummary, until: number) => void;
}

function EmailList({ items, showBadges, seenIds, onToggleSeen, onAddAsAssignment, keep }: EmailListProps) {
  return (
    <ul className="emails">
      {items.map(({ email, classification }) => (
        <EmailCard
          key={email.id}
          email={email}
          classification={classification}
          showBadge={showBadges}
          seen={seenIds?.has(email.id) ?? false}
          onToggleSeen={onToggleSeen && (() => onToggleSeen(email))}
          onAddAsAssignment={() => onAddAsAssignment(email)}
          pinned={keep?.pinnedIds.has(email.id) ?? false}
          onTogglePin={keep && (() => keep.onTogglePin(email))}
          onSnooze={keep && ((until: number) => keep.onSnooze(email, until))}
        />
      ))}
    </ul>
  );
}

interface EmailCardProps {
  email: EmailSummary;
  classification: Classification;
  showBadge: boolean;
  seen: boolean;
  onToggleSeen?: () => void;
  onAddAsAssignment: () => void;
  pinned: boolean;
  onTogglePin?: () => void;
  onSnooze?: (until: number) => void;
}

function EmailCard({ email, classification, showBadge, seen, onToggleSeen, onAddAsAssignment, pinned, onTogglePin, onSnooze }: EmailCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [snoozing, setSnoozing] = useState(false);
  const compact = useContext(CompactContext);
  const shown = useShown();
  const description = email.snippet || email.subject;
  const long = description.length > (compact ? LONG_DESCRIPTION_CHARACTERS_COMPACT : LONG_DESCRIPTION_CHARACTERS);

  return (
    <li className={`${classification.importance ?? ""} ${seen ? "seen" : ""}`}>
      <div className="email-top">
        <span className="email-sender">{senderName(email.from)}</span>
        <span className="email-top-right">
          <time className="email-time" dateTime={email.date.toISOString()} title={formatDateTime(email.date, false)}>
            {timeAgo(email.date, new Date())}
          </time>
          {onTogglePin && shown("email:pinned") && (
            <button
              type="button"
              className={pinned ? "small" : "secondary small"}
              onClick={onTogglePin}
              aria-pressed={pinned}
              aria-label={`${pinned ? "Unpin" : "Pin"} “${email.subject}”`}
              title={pinned ? "Unpin" : "Pin to the top"}
            >
              📌{pinned ? " Unpin" : ""}
            </button>
          )}
          {onSnooze && !pinned && shown("email-snooze") && (
            <button
              type="button"
              className="secondary small"
              onClick={() => setSnoozing(!snoozing)}
              aria-expanded={snoozing}
              aria-label={`Snooze “${email.subject}”`}
              title="Snooze: hide it until another day"
            >
              💤
            </button>
          )}
          {onToggleSeen && (
            <button type="button" className="secondary small" onClick={onToggleSeen} aria-label={`${seen ? "Unmark" : "Mark"} “${email.subject}” as seen`}>
              {seen ? "Unsee" : "Seen"}
            </button>
          )}
        </span>
      </div>
      {snoozing && onSnooze && (
        <SnoozeChoices
          now={new Date()}
          onSnooze={(until) => {
            setSnoozing(false);
            onSnooze(until);
          }}
          onCancel={() => setSnoozing(false)}
        />
      )}
      {/* What the email says is the biggest text; who sent it and when are secondary. */}
      <a href={email.link} target="_blank" rel="noreferrer" className={`email-description ${long && !expanded ? "clamped" : ""}`}>
        {description}
      </a>
      {long && (
        <button type="button" className="link-button show-more" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
      <div className="email-footer">
        {showBadge && classification.importance && (
          <span className={`badge ${classification.importance}`}>{classification.importance === "mandatory" ? "Mandatory" : "Useful info"}</span>
        )}
        <span className="email-subject">{email.subject}</span>
        {shown("email-to-assignment") && (
          <button type="button" className="link-button add-as-assignment" onClick={onAddAsAssignment}>
            + Add as assignment
          </button>
        )}
      </div>
      {classification.reasons.length > 0 && <p className="reasons">Why: {classification.reasons.join(", ")}</p>}
    </li>
  );
}
