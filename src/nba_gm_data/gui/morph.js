/* morph.js: update a part of the page in place from its new markup (pass 2, Dec 13).
   The user, after a second season: "watching the screen flicker through a sim still feels bad". Home's panels redrew
   themselves by throwing their contents away (innerHTML) and building them again, on every sim event and again at
   the end: every picture was made again (and blinked while it decoded), lists lost their scroll, a hovered row lost
   its hover, and running animations started over. Morph.update(panel, markup) keeps every element whose place and
   kind are unchanged, edits only the text and attributes that differ, moves rows that moved (matched by their ids),
   and adds or removes only what really came or went. Nothing is drawn in between: the panel goes from the old
   picture to the new one in one frame.
   - Elements are matched by an identity attribute where they carry one (KEYS), otherwise by position and tag.
   - An attribute ending in "wired" is the page's own mark that an element's listeners are attached: it is kept, so
     wiring that checks it (wireDashboardPlayerCards and the like) does not attach a second listener. Callers must
     only re-run wiring that checks such a mark, or that attaches to the panel itself.
   - A field the user is typing in keeps its value; a picture whose address is unchanged is never reloaded.
   - What other code added to the live page is kept (pass 3, 2026-12-14): a drop-down's glass button and the marks
     on its hidden <select> (glass-select.js), and anything marked data-morph-keep (home-motion.js's outgoing box score
     and glow). Rebuilt, the drop-down showed as a plain grey box for a frame and lost an open menu; the box score's
     slide-out was cut off.
   Returns true when anything changed. */
(() => {
  "use strict";
  const KEYS = ["id", "data-key", "data-depth-id", "data-minute-row", "data-board-window", "data-standing-team-id",
    "data-dashboard-player-card", "data-front-player", "data-box-score", "data-game-id", "data-team-id", "data-player-id",
    "data-bracket-series", "data-house-key"];
  const KEEP = /wired$/i;
  // A <select> that glass-select.js has given a glass button: these marks are its, not the markup's.
  const GLASS_KEEP = new Set(["data-glass-select", "tabindex"]);
  // Classes the page's own code puts on for a moment (a ring arriving, a drop-down's hidden <select>): never the
  // markup's to take away or to add.
  const RUNTIME_CLASSES = new Set(["glass-select-native", "is-arriving", "is-sliding"]);
  function classWanted(live, next) {
    const tokens = (next.getAttribute("class") || "").split(/\s+/).filter((token) => token && !RUNTIME_CLASSES.has(token));
    for (const token of live.classList) if (RUNTIME_CLASSES.has(token)) tokens.push(token);
    return tokens.join(" ");
  }
  const glassy = (node) => node.nodeName === "SELECT" && node.hasAttribute("data-glass-select");
  const kept = (node) => node.nodeType === 1 && node.hasAttribute("data-morph-keep");
  let changes = 0;

  function keyOf(node) {
    if (!node || node.nodeType !== 1) return null;
    for (const name of KEYS) {
      const value = node.getAttribute(name);
      if (value) return `${node.nodeName}|${name}|${value}`;
    }
    return null;
  }
  function syncAttributes(live, next) {
    const glass = glassy(live);
    for (const {name} of [...live.attributes]) {
      if (!next.hasAttribute(name) && !KEEP.test(name) && name !== "class" && !(glass && GLASS_KEEP.has(name))) { live.removeAttribute(name); changes += 1; }
    }
    for (const {name, value} of [...next.attributes]) {
      if (name === "class" || (glass && GLASS_KEEP.has(name))) continue;
      if (live.getAttribute(name) !== value) { live.setAttribute(name, value); changes += 1; }
    }
    if (live.hasAttribute("class") || next.hasAttribute("class")) {
      const wanted = classWanted(live, next);
      if ((live.getAttribute("class") || "") !== wanted) {
        if (wanted || next.hasAttribute("class")) live.setAttribute("class", wanted); else live.removeAttribute("class");
        changes += 1;
      }
    }
  }
  function syncField(live, next) {
    const doc = live.ownerDocument;
    if (doc && doc.activeElement === live) return;   // the user is in it
    if (live.nodeName === "INPUT" || live.nodeName === "TEXTAREA") {
      const value = next.getAttribute("value") ?? (live.nodeName === "TEXTAREA" ? next.textContent : "");
      if (live.value !== value) { live.value = value; changes += 1; }
      const checked = next.hasAttribute("checked");
      if ((live.type === "checkbox" || live.type === "radio") && live.checked !== checked) { live.checked = checked; changes += 1; }
    }
  }
  function morphNode(live, next) {
    if (live.nodeType !== next.nodeType || live.nodeName !== next.nodeName) {
      live.replaceWith(next);
      changes += 1;
      return next;
    }
    if (live.nodeType === 3 || live.nodeType === 8) {
      if (live.nodeValue !== next.nodeValue) { live.nodeValue = next.nodeValue; changes += 1; }
      return live;
    }
    if (live.nodeType !== 1) return live;
    syncAttributes(live, next);
    if (live.nodeName === "INPUT" || live.nodeName === "TEXTAREA" || live.nodeName === "SELECT") syncField(live, next);
    if (live.nodeName === "TEXTAREA") return live;
    morphChildren(live, next);
    if (live.nodeName === "SELECT") {
      const chosen = [...next.querySelectorAll("option")].findIndex((option) => option.hasAttribute("selected"));
      if (chosen >= 0 && live.selectedIndex !== chosen && live.ownerDocument?.activeElement !== live) {
        live.selectedIndex = chosen;
        changes += 1;
        if (glassy(live)) globalThis.GlassSelect?.sync?.(live);   // its button shows the new choice
      }
    }
    return live;
  }
  function morphChildren(live, next) {
    const incoming = [...next.childNodes];
    const keyed = new Map();
    // A drop-down's glass button goes wherever its <select> goes, and only with it.
    const buttons = new Map(), skip = new Set();
    for (const child of live.childNodes) {
      const key = keyOf(child);
      if (key && !keyed.has(key)) keyed.set(key, child);
      if (kept(child)) skip.add(child);
      else if (child.nodeType === 1 && glassy(child) && child.nextElementSibling?.classList.contains("glass-select")) {
        buttons.set(child, child.nextElementSibling);
        skip.add(child.nextElementSibling);
      }
    }
    const used = new Set();
    let cursor = live.firstChild;
    for (const node of incoming) {
      while (cursor && (used.has(cursor) || skip.has(cursor))) cursor = cursor.nextSibling;
      const key = keyOf(node);
      let match = null;
      if (key) {
        const candidate = keyed.get(key);
        if (candidate && !used.has(candidate)) match = candidate;
      } else if (cursor && !keyOf(cursor) && cursor.nodeName === node.nodeName) {
        match = cursor;
      }
      if (match) {
        used.add(match);
        if (match !== cursor) { live.insertBefore(match, cursor); changes += 1; }
        const placed = morphNode(match, node);
        used.add(placed);
        const button = placed === match ? buttons.get(match) : null;
        if (button) {
          if (placed.nextSibling !== button) { live.insertBefore(button, placed.nextSibling); changes += 1; }
          used.add(button);
          cursor = button.nextSibling;
        } else cursor = placed.nextSibling;
      } else {
        live.insertBefore(node, cursor);
        used.add(node);
        changes += 1;
      }
    }
    for (const child of [...live.childNodes]) {
      if (!used.has(child) && !kept(child)) { child.remove(); changes += 1; }
    }
  }
  function parse(markup, host) {
    const doc = host.ownerDocument;
    const template = doc.createElement("template");
    template.innerHTML = markup;
    return template.content;
  }

  // Make host's contents match `markup` (a string) or `next` (an element whose children are the new contents).
  function update(host, markup) {
    if (!host) return false;
    const next = typeof markup === "string" ? parse(markup, host) : markup;
    changes = 0;
    morphChildren(host, next);
    return changes > 0;
  }
  // Make the element `live` itself match `next` (same tag), attributes included.
  function element(live, next) {
    if (!live || !next) return false;
    changes = 0;
    morphNode(live, next);
    return changes > 0;
  }

  globalThis.Morph = Object.freeze({update, element, keyOf});
})();
