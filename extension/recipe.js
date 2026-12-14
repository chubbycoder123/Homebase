// How a taught website is read. When you teach a site, you click one assignment's name, its due
// date, and what shows it's done; learnRecipe turns those clicks into a "recipe" of page patterns
// that find every similar assignment, and readItems uses a recipe to read them on each Refresh.
//
// This file is injected into the website's tab, so it's a plain script that puts its functions on
// globalThis.courseworkRecipe (Edge can't inject modules).

(() => {
  // Class names that change from one visit to the next (generated ones like "css-1x2y3z" or
  // "sc-a1b2c3") or that only describe a passing state, so they can't be part of a pattern.
  const UNSTABLE_CLASS = /^(css-|sc-|jsx-|svelte-|emotion-)|[0-9a-f]{6,}|\d{3,}|^(active|selected|hover|hovered|focus|focused|open|visited|current|is-.*|has-.*)$/i;
  // Parts of an SVG drawing; a click on one means its whole icon.
  const SVG_PART = /^(path|g|use|circle|rect|line|polyline|polygon|ellipse|text|tspan)$/i;
  // Attributes worth matching on when telling done from not done, like data-status="done".
  const SHORT_VALUE = /^[\w-]{1,24}$/;

  const cssEscape = (text) => (globalThis.CSS && CSS.escape ? CSS.escape(text) : String(text).replace(/[^\w-]/g, (character) => `\\${character}`));

  function stableClasses(element) {
    return [...element.classList].filter((name) => !UNSTABLE_CLASS.test(name)).sort();
  }

  // A pattern for elements shaped like this one: its tag, steady classes, and data-* attribute names.
  function shapeOf(element) {
    const tag = element.tagName.toLowerCase();
    const classes = stableClasses(element).map((name) => `.${cssEscape(name)}`).join("");
    const dataNames = [...element.attributes]
      .map((attribute) => attribute.name)
      .filter((name) => name.startsWith("data-") && name !== "data-coursework-picker")
      .sort()
      .map((name) => `[${cssEscape(name)}]`)
      .join("");
    return `${tag}${classes}${dataNames}`;
  }

  // An SVG part, or a tiny icon wrapper around one, stands for the whole icon.
  function wholeIcon(element) {
    let current = element;
    while (current.parentElement && SVG_PART.test(current.tagName)) current = current.parentElement;
    return current;
  }

  function ancestorsOf(element) {
    const list = [];
    for (let current = element; current; current = current.parentElement) list.push(current);
    return list;
  }

  function commonAncestor(elements) {
    const [first, ...rest] = elements;
    return ancestorsOf(first).find((candidate) => rest.every((other) => candidate.contains(other))) ?? first.ownerDocument.body;
  }

  // The pattern from an item down to something inside it, like ":scope > a > kbd"; "" means the item itself.
  function pathFrom(root, element) {
    const steps = [];
    for (let current = element; current && current !== root; current = current.parentElement) steps.unshift(shapeOf(current));
    return steps.length === 0 ? "" : `:scope > ${steps.join(" > ")}`;
  }

  // The values that likely tell done from not done: short data-* and state attributes on the marker.
  function doneConditions(element) {
    return [...element.attributes]
      .filter((attribute) => (attribute.name.startsWith("data-") || ["aria-checked", "aria-pressed", "checked", "data-state"].includes(attribute.name)) && attribute.name !== "data-coursework-picker")
      .filter((attribute) => SHORT_VALUE.test(attribute.value))
      .map((attribute) => `[${cssEscape(attribute.name)}="${cssEscape(attribute.value)}"]`)
      .join("");
  }

  // The marker you clicked, or the nearest element around it (inside the item) that says whether
  // it's done with an attribute like data-status="done".
  function doneMarker(clicked, root) {
    const icon = wholeIcon(clicked);
    for (let current = icon; current && current !== root; current = current.parentElement) {
      if (doneConditions(current) !== "") return current;
    }
    return icon;
  }

  // Turns your three clicks into a recipe. done is null when the site doesn't show what's done.
  // Gives { item, title, date, done, doneText } patterns, or an error message.
  function learnRecipe(titleElement, dateElement, doneElement) {
    if (!titleElement || !dateElement) return { error: "Click an assignment's name and its due date first." };
    const document = titleElement.ownerDocument;
    const clicked = [titleElement, dateElement, ...(doneElement ? [wholeIcon(doneElement)] : [])];
    // The item is the smallest part of the page that holds all the clicks and repeats on the page.
    let root = commonAncestor(clicked);
    while (root.parentElement && root !== document.body && document.querySelectorAll(shapeOf(root)).length < 2) root = root.parentElement;
    if (root === document.body || root === document.documentElement) {
      return { error: "Couldn't find other items like that one. Try clicking right on the assignment's name, its date, and its done mark, all on the same assignment." };
    }
    const item = shapeOf(root);
    let done = null;
    let doneText = null;
    if (doneElement) {
      const marker = doneMarker(doneElement, root);
      const path = pathFrom(root, marker);
      const conditions = doneConditions(marker);
      done = path === "" ? `:scope${conditions}` : `${path}${conditions}`;
      // Without an attribute to go by, a short word like "Submitted" tells done from "Not submitted"
      // (an icon with no text just has to be there).
      const words = textOf(marker);
      if (conditions === "" && words !== "" && words.length <= 40) doneText = words.toLowerCase();
    }
    return { item, title: pathFrom(root, titleElement), date: pathFrom(root, dateElement), done, doneText };
  }

  function find(root, path) {
    if (path === "") return root;
    try {
      return root.querySelector(path);
    } catch {
      return null;
    }
  }

  function textOf(element) {
    return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
  }

  function linkOf(element, root) {
    const anchor = element?.closest?.("a[href]") ?? element?.querySelector?.("a[href]") ?? root.querySelector("a[href]");
    try {
      const url = new URL(anchor?.getAttribute("href") ?? "", root.ownerDocument.baseURI);
      return url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  }

  // Every item the recipe finds: { title, date, done, link }, the title and date as written on the page.
  function readItems(recipe, document = globalThis.document) {
    let roots;
    try {
      roots = [...document.querySelectorAll(recipe.item)];
    } catch {
      return [];
    }
    return roots.flatMap((root) => {
      const titleElement = find(root, recipe.title);
      const title = textOf(titleElement);
      const date = textOf(find(root, recipe.date));
      if (title === "" || date === "") return [];
      let done = false;
      if (recipe.done) {
        try {
          // ":scope[…]" means the item itself carries the mark; anything else is inside it.
          const onItem = recipe.done === ":scope" || recipe.done.startsWith(":scope[");
          const marker = onItem ? (recipe.done === ":scope" || root.matches(recipe.done.slice(":scope".length)) ? root : null) : root.querySelector(recipe.done);
          done = marker !== null && (!recipe.doneText || textOf(marker).toLowerCase() === recipe.doneText);
        } catch {
          done = false;
        }
      }
      return [{ title: title.slice(0, 300), date: date.slice(0, 120), done, link: linkOf(titleElement, root) }];
    });
  }

  // Waits for the page to finish showing its items (many sites fill them in after loading), then
  // reads them. Gives up after about 20 seconds and reads whatever is there.
  async function waitAndRead(recipe) {
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    let previous = "";
    for (let waited = 0; waited < 20_000; waited += 1000) {
      const items = readItems(recipe);
      const now = JSON.stringify(items);
      if (items.length > 0 && now === previous) return items;
      previous = now;
      await pause(1000);
    }
    return readItems(recipe);
  }

  globalThis.courseworkRecipe = { learnRecipe, readItems, waitAndRead, shapeOf };
})();
