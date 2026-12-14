// Opens OWL in this tab. Canvas's own launch page sends OWL's sign-in into a frame, which Edge
// won't let OWL leave in a background tab, so this sends the same sign-in form to the whole tab.

import { CANVAS } from "./canvas.js";
import { CENGAGE_LAUNCH } from "./owl.js";

const status = document.getElementById("status");
const from = new URLSearchParams(location.search).get("from") ?? "";

try {
  if (!from.startsWith(`${CANVAS}/`)) throw new Error("not a Canvas link");
  const response = await fetch(from, { credentials: "include" });
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  const form = page.querySelector("form#tool_form");
  if (!form || !(form.getAttribute("action") ?? "").startsWith(CENGAGE_LAUNCH)) throw new Error("no OWL form");
  const launch = document.importNode(form, true);
  launch.target = "_self";
  document.body.append(launch);
  launch.submit();
} catch {
  status.textContent = "Couldn't open OWL from Canvas. Sign in to Canvas in Edge, then click Refresh in the app.";
}
