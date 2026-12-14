// Packages the blocker extension (the extension/ folder) as a .zip the user can download from the app.
// The app loads this only when Download is clicked, since it carries every extension file.

import backgroundJs from "../../extension/background.js?raw";
import canvasJs from "../../extension/canvas.js?raw";
import gradesJs from "../../extension/grades.js?raw";
import blockedHtml from "../../extension/blocked.html?raw";
import blockedJs from "../../extension/blocked.js?raw";
import contentJs from "../../extension/content.js?raw";
import cs124Js from "../../extension/cs124.js?raw";
import launchHtml from "../../extension/launch.html?raw";
import launchJs from "../../extension/launch.js?raw";
import manifestJson from "../../extension/manifest.json?raw";
import owlJs from "../../extension/owl.js?raw";
import popupHtml from "../../extension/popup.html?raw";
import pickerJs from "../../extension/picker.js?raw";
import popupJs from "../../extension/popup.js?raw";
import recipeJs from "../../extension/recipe.js?raw";
import selfUpdateJs from "../../extension/selfUpdate.js?raw";
import sitesJs from "../../extension/sites.js?raw";
import { EXTENSION_FOLDER } from "./extensionFolder";
import { makeZip } from "./zip";


export const FILES: [string, string][] = [
  ["manifest.json", manifestJson],
  ["background.js", backgroundJs],
  ["canvas.js", canvasJs],
  ["grades.js", gradesJs],
  ["owl.js", owlJs],
  ["cs124.js", cs124Js],
  ["sites.js", sitesJs],
  ["recipe.js", recipeJs],
  ["selfUpdate.js", selfUpdateJs],
  ["picker.js", pickerJs],
  ["launch.html", launchHtml],
  ["launch.js", launchJs],
  ["content.js", contentJs],
  ["blocked.html", blockedHtml],
  ["blocked.js", blockedJs],
  ["popup.html", popupHtml],
  ["popup.js", popupJs],
];

export function downloadExtension(): void {
  const zip = makeZip(FILES.map(([name, content]) => ({ name: `${EXTENSION_FOLDER}/${name}`, content })));
  const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${EXTENSION_FOLDER}.zip`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
