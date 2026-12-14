// Coming back from Google's sign-in page (server/googleRedirect.ts): the address ends in
// ?gmail=<outcome>&from=<email|reminders>. The app opens where the sign-in started, shows what
// happened there, and takes the ?gmail part off the address so a reload doesn't show it again.

export type SignInFrom = "email" | "reminders";

export interface SignInReturn {
  from: SignInFrom;
  // What to show; empty when the sign-in worked.
  message: string;
}

// Only these fixed messages are shown, never text from the address, so a link can't put words in
// the app's mouth.
const MESSAGES: Record<string, string> = {
  "signed-in": "",
  cancelled: "Google sign-in didn't finish. Nothing was changed; try again when you're ready.",
  expired: "That sign-in took too long or was started somewhere else. Try signing in again.",
  failed: "Google didn't accept the sign-in. Try again, and if it keeps happening, make sure your Google account is on the app's test-user list.",
  setup: "Google sign-in isn't set up on this copy of the app (it needs the Google keys; see the README).",
};

let found: SignInReturn | null | undefined;
const taken = new Set<SignInFrom>();

// What the address said when the app opened (read once).
export function signInReturn(): SignInReturn | null {
  if (found !== undefined) return found;
  found = null;
  try {
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("gmail");
    if (outcome === null) return found;
    params.delete("gmail");
    const from = params.get("from") === "reminders" ? "reminders" : "email";
    params.delete("from");
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
    found = { from, message: MESSAGES[outcome] ?? MESSAGES.failed };
  } catch {
    // Without an address to read, there's nothing to show.
  }
  return found;
}

// The message for the place the sign-in started, once (a tab opened again later doesn't repeat it),
// or whenSignedIn if it worked.
export function takeSignInMessage(from: SignInFrom, whenSignedIn = ""): string {
  const result = signInReturn();
  if (!result || result.from !== from || taken.has(from)) return "";
  taken.add(from);
  return result.message || whenSignedIn;
}

// Tests start each case fresh.
export function forgetSignInReturn(): void {
  found = undefined;
  taken.clear();
}

// Leaves for Google's sign-in page in this tab; the app opens again when Google sends it back.
export function startGmailSignIn(from: SignInFrom): void {
  window.location.assign(`/api/google/start?from=${from}`);
}
