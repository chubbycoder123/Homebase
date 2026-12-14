// How to install the Coursework extension, or swap in a newer one. Shown in the extension notice at
// the top of the app and in Focus → Blocked sites.

import { EXTENSION_FOLDER } from "./focus/extensionFolder";

export function downloadExtension(): void {
  void import("./focus/extensionDownload").then((download) => download.downloadExtension());
}

export default function ExtensionSetupSteps({ updating }: { updating: boolean }) {
  if (updating) {
    return (
      <ol className="extension-setup">
        <li>
          Click <strong>Download extension</strong>, open the download, and choose <strong>Extract all</strong>.
        </li>
        <li>
          Extract it to the same place as last time and choose <strong>Replace the files</strong>. (If you don&apos;t remember where, <code>edge://extensions</code> shows
          it under the extension.)
        </li>
        <li>
          In <code>edge://extensions</code>, click <strong>Reload</strong> (↻) on Coursework Focus Blocker.
        </li>
        <li>Reload this page.</li>
      </ol>
    );
  }
  return (
    <ol className="extension-setup">
      <li>
        Click <strong>Download extension</strong>, then open the download and choose <strong>Extract all</strong>. That makes a <code>{EXTENSION_FOLDER}</code> folder.
      </li>
      <li>
        In Edge, open <code>edge://extensions</code> (Chrome: <code>chrome://extensions</code>) and turn on <strong>Developer mode</strong>.
      </li>
      <li>
        Click <strong>Load unpacked</strong> and choose the <code>{EXTENSION_FOLDER}</code> folder.
      </li>
      <li>Reload this page.</li>
    </ol>
  );
}
