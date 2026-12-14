// The bar that teaches the app a new website. It's injected into the site's tab (after recipe.js)
// and walks you through three clicks on one assignment: its name, its due date, and what shows it's
// done. Clicks on the page are caught so links don't open; whatever the mouse is over is outlined.

(() => {
  if (globalThis.courseworkPickerOpen) return;
  globalThis.courseworkPickerOpen = true;
  const { learnRecipe, readItems } = globalThis.courseworkRecipe;

  const STEPS = [
    { key: "title", color: "#2563eb", text: "Step 1 of 3: click the <b>name</b> of one assignment." },
    { key: "date", color: "#d97706", text: "Step 2 of 3: click that assignment's <b>due date</b> (it can be the same spot as the name)." },
    { key: "done", color: "#16a34a", text: "Step 3 of 3: click what shows it's <b>done</b>, like a check mark or “Submitted”." },
  ];
  const picked = { title: null, date: null, done: null };
  let step = 0;
  let recipe = null;

  // The bar lives in its own shadow root so the site's styles can't change it.
  const host = document.createElement("div");
  host.setAttribute("data-coursework-picker", "");
  host.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:2147483647;";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      .bar { font: 15px/1.4 system-ui, sans-serif; background: #13294b; color: #fff; padding: 10px 14px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; box-shadow: 0 2px 10px rgba(0,0,0,.3); }
      .text { flex: 1 1 320px; }
      button { font: inherit; border: 0; border-radius: 6px; padding: 6px 12px; cursor: pointer; background: #fff; color: #13294b; }
      button.primary { background: #ff5f05; color: #fff; font-weight: 600; }
      button[hidden] { display: none; }
    </style>
    <div class="bar" role="dialog" aria-label="Teach Coursework this website">
      <span class="text" aria-live="polite"></span>
      <button type="button" data-action="no-done" hidden>This site doesn't show it</button>
      <button type="button" data-action="finish" class="primary" hidden>Finish</button>
      <button type="button" data-action="back">Back</button>
      <button type="button" data-action="cancel">Cancel</button>
    </div>`;
  document.documentElement.append(host);
  const text = shadow.querySelector(".text");
  const button = (action) => shadow.querySelector(`[data-action="${action}"]`);

  // Outlines drawn over the page (not on the site's own elements, so nothing about them changes).
  function outlineBox(color, dashed) {
    const box = document.createElement("div");
    box.setAttribute("data-coursework-picker", "");
    box.style.cssText = `position:absolute;pointer-events:none;z-index:2147483646;border:3px ${dashed ? "dashed" : "solid"} ${color};border-radius:4px;display:none;`;
    document.documentElement.append(box);
    return box;
  }
  const hoverBox = outlineBox("#ff5f05", true);
  const pickedBoxes = Object.fromEntries(STEPS.map((each) => [each.key, outlineBox(each.color, false)]));

  function place(box, element) {
    if (!element) {
      box.style.display = "none";
      return;
    }
    const rect = element.getBoundingClientRect();
    Object.assign(box.style, { display: "block", left: `${rect.left + scrollX - 3}px`, top: `${rect.top + scrollY - 3}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  }

  function show() {
    for (const each of STEPS) place(pickedBoxes[each.key], picked[each.key]);
    button("no-done").hidden = step !== 2;
    button("finish").hidden = recipe === null || recipe.error !== undefined;
    button("back").hidden = step === 0;
    if (step < 3) {
      text.innerHTML = STEPS[step].text;
      return;
    }
    if (recipe.error) {
      text.textContent = `${recipe.error} Click Back to try again.`;
      return;
    }
    const items = readItems(recipe);
    const done = items.filter((item) => item.done).length;
    text.textContent =
      items.length < 2
        ? `Found only ${items.length} item like that. Click Back and try clicking right on the name and date of a different assignment.`
        : `Found ${items.length} items${recipe.done ? `, ${done} done` : ""}. If that sounds right, click Finish.`;
    if (items.length < 2) button("finish").hidden = true;
  }

  const ours = (event) => event.composedPath().some((node) => node === host || node?.hasAttribute?.("data-coursework-picker"));

  function onMove(event) {
    if (step >= 3 || ours(event)) return place(hoverBox, null);
    place(hoverBox, event.target);
  }

  function onClick(event) {
    if (ours(event)) return;
    // Keeps the site from following the click (opening a link, submitting, and so on).
    event.preventDefault();
    event.stopImmediatePropagation();
    if (step >= 3) return;
    picked[STEPS[step].key] = event.target;
    step += 1;
    if (step === 3) recipe = learnRecipe(picked.title, picked.date, picked.done);
    show();
  }

  function close(message) {
    clearInterval(follow);
    removeEventListener("mousemove", onMove, true);
    for (const type of ["click", "mousedown", "mouseup", "pointerdown", "pointerup"]) removeEventListener(type, type === "click" ? onClick : swallow, true);
    host.remove();
    hoverBox.remove();
    for (const box of Object.values(pickedBoxes)) box.remove();
    globalThis.courseworkPickerOpen = false;
    chrome.runtime.sendMessage({ type: "site-taught", ...message });
  }

  // Presses on the page shouldn't start anything on the site either.
  function swallow(event) {
    if (ours(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  shadow.addEventListener("click", (event) => {
    const action = event.target?.closest?.("button")?.dataset.action;
    if (action === "no-done") {
      picked.done = null;
      step = 3;
      recipe = learnRecipe(picked.title, picked.date, null);
    } else if (action === "back") {
      step = Math.max(0, step - 1);
      picked[STEPS[step].key] = null;
      recipe = null;
    } else if (action === "finish" && recipe && !recipe.error) {
      close({ recipe, items: readItems(recipe) });
      return;
    } else if (action === "cancel") {
      close({ cancelled: true });
      return;
    }
    show();
  });

  // Many sites shift things around as they finish loading, so the outlines keep following what you picked.
  const follow = setInterval(() => {
    for (const each of STEPS) place(pickedBoxes[each.key], picked[each.key]);
  }, 300);
  addEventListener("mousemove", onMove, true);
  addEventListener("click", onClick, true);
  for (const type of ["mousedown", "mouseup", "pointerdown", "pointerup"]) addEventListener(type, swallow, true);
  show();
})();
