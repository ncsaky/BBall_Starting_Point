/* talk-dock.js: while a contract talk (contract-talks.js) or a rookie option decision (option-page.js) is the open page,
   its moves live in the bottom-right action area, in place of the sim buttons (user, 2026-12-03). The page keeps its
   own copy of each move as a button marked data-dock="main|more" (with data-dock-hint for the consequences and
   data-dock-sub for one tiny line on the main one); this file draws those into the action area and passes each press
   back to the page's own button, so there is one set of handlers. When the page is not on screen the action area gets
   its sim buttons back. If there is no action area (no pages layout) nothing is taken over and the page's buttons stay. */
(function () {
  "use strict";
  const HOSTS = "[data-ct-host], [data-op-host]";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  let current = null;   // {bar, ours, stash, host, sources, key}

  // The first talk page that is really on screen (not a hidden page, not behind a dialog).
  function visibleHost() {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return null;
    for (const host of document.querySelectorAll(HOSTS)) {
      if (!host.isConnected || host.offsetParent === null || host.closest("[inert], [hidden]")) continue;
      return host;
    }
    return null;
  }

  // The page's moves, in the order the action area shows them: the quieter ones first, the main one last (far right).
  function moves(host) {
    const found = [...host.querySelectorAll("[data-dock]")];
    const main = found.filter((b) => b.dataset.dock === "main");
    const rest = found.filter((b) => b.dataset.dock !== "main");
    const lead = main[0] || null;
    return [...rest.concat(main.slice(1)), ...(lead ? [lead] : [])].map((source) => ({
      source,
      main: source === lead,
      label: (source.dataset.dockLabel || source.textContent || "").replace(/\s+/g, " ").trim(),
      hint: source.dataset.dockHint || "",
      sub: source.dataset.dockSub || "",
    }));
  }

  // In the page's own slot (a grid of equal buttons) every move carries its one-line effect; in the action area only the main one does.
  function buttonMarkup(m, i, inSlot) {
    const hint = m.hint ? `${m.label}. ${m.hint}` : m.label;
    return `<button type="button" class="ui-command talk-${m.main ? "main is-primary" : "more"}" data-dock-i="${i}" title="${esc(m.hint || m.label)}" aria-label="${esc(hint)}"${m.source.disabled ? " disabled" : ""}><b>${esc(m.label)}</b>${(m.main || inSlot) && m.sub ? `<small>${esc(m.sub)}</small>` : ""}</button>`;
  }

  // Only touch the class when it changes: a write of the same value still wakes the observer below.
  const undock = (host) => { if (host?.classList?.contains("is-docked")) host.classList.remove("is-docked"); };

  function release() {
    const c = current;
    current = null;
    if (!c) return;
    undock(c.host);
    if (c.ours.parentNode === c.bar) { c.ours.remove(); c.bar.append(...c.stash); }
    document.documentElement.removeAttribute("data-talk-dock");
  }

  function press(event) {
    const button = event.target.closest?.("button[data-dock-i]");
    if (!button || !current || button.disabled) return;
    const m = current.moves[Number(button.dataset.dockI)];
    if (m?.source?.isConnected && !m.source.disabled) m.source.click();
  }

  // An extension talk takes the bottom-right sim buttons away while it is the open page (user, 2026-12-08): the page
  // marks itself with data-ct-nosim, and the stylesheet hides the buttons. Free-agent talks keep them (time moves there).
  let simQuiet = false;
  function quietSim(host) {
    const on = Boolean(host && typeof host.querySelector === "function" && host.querySelector("[data-ct-nosim]"));
    if (on === simQuiet) return;
    simQuiet = on;
    if (on) document.documentElement.setAttribute("data-talk-nosim", "");
    else document.documentElement.removeAttribute("data-talk-nosim");
  }

  function sync() {
    if (typeof document === "undefined") return;
    const host = visibleHost();
    quietSim(host);
    // A talk page with a place of its own for its buttons (contract talks: the foot of "Your move", UI notes Dec 7)
    // gets them there and the action area keeps its sim buttons; otherwise they take over the action area.
    const slot = typeof host?.querySelector === "function" ? host.querySelector("[data-talk-dock-slot]") : null;
    const bar = host ? slot || document.querySelector(".pages-dock") : null;
    const list = host && bar ? moves(host) : [];
    if (!list.length) { release(); return; }
    if (current && (current.bar !== bar || !current.bar.isConnected || current.ours.parentNode !== bar)) {
      // The board was drawn again: its new buttons are the ones to put back later.
      if (current.host !== host) undock(current.host);
      current = null;
    }
    if (!current) {
      const ours = document.createElement("div");
      ours.className = "card-board-phase-actions talk-dock";
      ours.addEventListener("click", press);
      current = {bar, ours, stash: [...bar.childNodes], host, moves: [], key: ""};
      bar.replaceChildren(ours);
    }
    if (current.host !== host) { undock(current.host); current.host = host; }
    if (!host.classList.contains("is-docked")) host.classList.add("is-docked");
    if (slot) document.documentElement.removeAttribute("data-talk-dock");
    else document.documentElement.setAttribute("data-talk-dock", "");
    const key = list.map((m) => `${m.main ? "!" : ""}${m.label}|${m.hint}|${m.sub}`).join("\n");
    const ours = current.ours;
    if (key !== current.key) {
      const focused = ours.contains(document.activeElement) ? document.activeElement.querySelector("b")?.textContent : null;
      current.key = key;
      current.moves = list;
      ours.innerHTML = list.map((m, i) => buttonMarkup(m, i, Boolean(slot))).join("");
      if (focused != null) [...ours.querySelectorAll("button")].find((b) => b.querySelector("b")?.textContent === focused)?.focus();
    } else {
      current.moves = list;
      ours.querySelectorAll("button[data-dock-i]").forEach((b, i) => { const off = list[i].source.disabled; if (b.disabled !== off) b.disabled = off; });
    }
  }

  if (typeof MutationObserver === "function" && typeof document !== "undefined") {
    const start = () => {
      // At most once a frame (before it is painted): during a sim the page changes many times a frame, and each look
      // went over the whole page (the speed pass, 2026-12-10).
      let queued = 0;
      const run = () => { queued = 0; try { sync(); } catch { /* the page keeps its own buttons */ } };
      new MutationObserver(() => { if (typeof requestAnimationFrame !== "function") run(); else if (!queued) queued = requestAnimationFrame(run); })
        .observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class", "style", "inert", "disabled", "data-dock-hint", "data-dock-sub"]});
      sync();
    };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start, {once: true});
  }

  globalThis.TalkDock = Object.freeze({sync, release, moves, visibleHost, get active() { return Boolean(current); }});
})();
