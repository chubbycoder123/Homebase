// Guest mode lets someone else try the app on this computer without seeing or changing the owner's
// things: everything a guest saves goes under its own names ("guest:…"), and the owner's Gmail
// sign-in, Edge extension, and cloud reminders are never used. Leaving erases the guest's data.

const GUEST_FLAG = "guestMode";
const GUEST_PREFIX = "guest:";

export function isGuest(): boolean {
  try {
    return localStorage.getItem(GUEST_FLAG) === "on";
  } catch {
    return false;
  }
}

// The name something is saved under: the owner's own, or the guest's copy.
export function savedKey(key: string): string {
  return isGuest() ? `${GUEST_PREFIX}${key}` : key;
}

function eraseGuestData(): void {
  const guestKeys = Object.keys(localStorage).filter((key) => key.startsWith(GUEST_PREFIX));
  for (const key of guestKeys) localStorage.removeItem(key);
}

// Both start from a clean guest space, so each guest begins like a first visit. The page reloads
// afterward (in the app) so every screen picks up the other set of data.
export function startGuestMode(): void {
  try {
    eraseGuestData();
    localStorage.setItem(GUEST_FLAG, "on");
  } catch {
    // Without storage there is nothing saved to protect, and guest mode can't be remembered.
  }
}

export function endGuestMode(): void {
  try {
    eraseGuestData();
    localStorage.removeItem(GUEST_FLAG);
  } catch {
    // Nothing was saved, so there's nothing to erase.
  }
}
