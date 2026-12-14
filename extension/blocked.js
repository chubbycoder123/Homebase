// Shows how long the focus session has left on the blocked page, and links back to the page
// that was blocked once the session is over.

const clock = document.getElementById("clock");
const message = document.getElementById("message");
const reopen = document.getElementById("reopen");

// The blocked address arrives as ?from=..., sometimes encoded and sometimes not.
function blockedAddress() {
  const raw = window.location.search.startsWith("?from=") ? window.location.search.slice("?from=".length) : "";
  for (const candidate of [raw, decodeURIComponent(raw)]) {
    try {
      const url = new URL(candidate);
      if (url.protocol === "http:" || url.protocol === "https:") return url.href;
    } catch {
      // Try the next form.
    }
  }
  return null;
}

async function update() {
  const { focus } = await chrome.storage.local.get("focus");
  const left = (focus?.endsAt ?? 0) - Date.now();
  if (!focus?.active || left <= 0) {
    clock.textContent = "Done!";
    message.textContent = "Your focus session is over, so this site isn't blocked anymore.";
    const address = blockedAddress();
    if (address) {
      reopen.href = address;
      reopen.hidden = false;
    }
    return;
  }
  const seconds = Math.ceil(left / 1000);
  clock.textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

void update();
setInterval(() => void update(), 1000);
