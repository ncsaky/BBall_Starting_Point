/* manual.js: the in-game manual (user, round 5, 2026-12-04): a searchable reference for contract terms, NBA rules and how
   this game works. It is a pop-up of its own (not the shared modal), so it opens over any page, a slideshow or another
   pop-up without leaving it, and closing it puts you back where you were.

   Other screens use:  Manual.open("qualifying-offer")   open an entry (no id: the search page)
                       Manual.hint("qualifying-offer")   markup for a small "?" button that opens that entry
                       Manual.hintForKind("rookie_option")   the same, for an offseason item kind
   Keyboard: ? opens it (when not typing), / jumps to the search, Up and Down move through terms, Enter opens the first
   match, Alt+Left goes back, Esc clears the search and then closes.
   Words: manual-content.js. Figures and dates: the "manual_figures" action (manual_figures.py), so nothing that changes
   by season is typed into the text. */
(function () {
  "use strict";
  const KIND_TO_ENTRY = {
    qualifying_offer: "qualifying-offer", two_way_qualifying_offer: "two-way-contract", rookie_option: "rookie-option",
    team_option: "team-option", player_option_result: "player-option", rookie_extension: "extension",
    own_free_agent: "bird-rights", two_way_places: "two-way-contract",
  };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
  const content = () => globalThis.ManualContent || {groups: [], entries: []};
  const byId = (id) => content().entries.find((entry) => entry.id === id) || null;

  let root = null;            // the overlay element while open
  let figures = null;         // the game's numbers for this save (manual_figures)
    let loading = false;
  let query = "";
  let currentId = "";
  let history = [];           // earlier entries, for Back
  let returnFocus = null;

  // ---- Figures -------------------------------------------------------------------------------------------------
  const money = (value) => `$${Number(value).toFixed(3).replace(/\.?0+$/, "")}M`;
  function dateWords(iso) {
    const [y, m, d] = String(iso).split("-").map(Number);
    if (!y || !m || !d) return String(iso);
    const words = new Date(y, m - 1, d).toLocaleDateString("en-US", {month: "long", day: "numeric"});
    const nowYear = Number(String(figures?.today || "").slice(0, 4));
    return nowYear && y !== nowYear ? `${words}, ${y}` : words;
  }
  function token(kind, name) {
    if (name === "season") return figures?.season ? String(figures.season) : "this season";
    if (!figures) return kind === "$" ? "this season's figure" : kind === "d:" ? "its date" : "the game's figure";
    if (kind === "$") { const v = figures.cap_millions?.[name] ?? figures.rates?.[name]; return v != null ? money(v) : ""; }
    if (kind === "d:") return figures.dates?.[name] ? dateWords(figures.dates[name]) : "its date";
    return figures.rates?.[name] != null ? String(figures.rates[name]) : "";
  }
  // Read again at each opening (the date moves), keeping the last numbers on screen until the new ones arrive.
  async function loadFigures() {
    const game = typeof state !== "undefined" ? state : null;
    if (loading || typeof action !== "function" || !game?.currentSave || game.simulationRunning) return;   // page requests slow a sim
    loading = true;
    try {
      figures = await action("manual_figures", typeof savePayload === "function" ? savePayload() : {}, {quiet: true});
    } catch { /* the text still reads: figures show as "this season's figure" */ }
    loading = false;
    if (root) render();
  }

  // ---- Text ------------------------------------------------------------------------------------------------------
  function textOf(item) {
    if (typeof item === "string") return item;
    const row = item?.reuse ? globalThis.ExceptionHelp?.get(item.reuse) : null;
    return row ? row.what : "";
  }
  // A link with no words of its own reads as part of the sentence: "Waived salary" becomes "waived salary".
  const inSentence = (term) => (/^(Bird|Early|Non-|G League|Arenas)/.test(term) ? term : term.charAt(0).toLowerCase() + term.slice(1));
  function markup(text) {
    return esc(text)
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (all, id, words) => {
        const entry = byId(id);
        const label = words || (entry ? inSentence(entry.term) : id);
        return entry ? `<button type="button" class="manual-link" data-manual-go="${esc(id)}">${label}</button>` : label;
      })
      .replace(/\{(\$|d:|n:)?([a-z_0-9]+)\}/g, (all, kind, name) => esc(token(kind || "", name)));
  }
  const plain = (text) => String(text).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (a, id, words) => words || byId(id)?.term || id)
    .replace(/\{(\$|d:|n:)?([a-z_0-9]+)\}/g, "");

  // ---- Search ----------------------------------------------------------------------------------------------------
  const STOP_WORDS = new Set(["what", "whats", "is", "are", "a", "an", "the", "how", "do", "does", "to", "of", "my", "i", "for", "and", "in", "on", "work", "works", "mean", "means"]);
  function matches(text) {
    // A question works too: "what is a qualifying offer?" looks for "qualifying offer".
    const typed = text.toLowerCase().replace(/[^a-z0-9%$\- ]+/g, " ").split(/\s+/).filter(Boolean);
    const words = typed.filter((word) => !STOP_WORDS.has(word));
    if (!words.length && typed.length) words.push(...typed);
    if (!words.length) return content().entries.map((entry) => ({entry, score: 0}));
    const rows = [];
    for (const entry of content().entries) {
      const term = entry.term.toLowerCase();
      const aka = (entry.aka || []).join(" ").toLowerCase();
      const body = (entry.text || []).map((item) => plain(textOf(item))).join(" ").toLowerCase();
      let score = 0;
      let all = true;
      for (const word of words) {
        let part = 0;
        if (term.startsWith(word)) part = 6;
        else if (term.includes(word)) part = 4;
        else if (aka.includes(word)) part = 3;
        else if (body.includes(word)) part = 1;
        if (!part) { all = false; break; }
        score += part;
      }
      if (all) rows.push({entry, score});
    }
    return rows.sort((a, b) => b.score - a.score);
  }

  // ---- Drawing ---------------------------------------------------------------------------------------------------
  function listMarkup(rows) {
    if (!rows.length) return `<p class="manual-none">Nothing matches. Try one word, such as "cap" or "option".</p>`;
    const groups = query.trim() ? [{id: "", title: ""}] : content().groups;
    return groups.map((group) => {
      const items = rows.filter((row) => !group.id || row.entry.group === group.id);
      if (!items.length) return "";
      return `${group.title ? `<h3 class="manual-group">${esc(group.title)}</h3>` : ""}<ul class="manual-terms">${items.map(({entry}) =>
        `<li><button type="button" data-manual-go="${esc(entry.id)}"${entry.id === currentId ? ' aria-current="true"' : ""}>${esc(entry.term)}</button></li>`).join("")}</ul>`;
    }).join("");
  }
  function detailMarkup() {
    const entry = byId(currentId);
    if (!entry) {
      const start = ["qualifying-offer", "bird-rights", "cap-hold", "salary-match", "luxury-tax", "team-window"].map(byId).filter(Boolean);
      return `<div class="manual-entry manual-home"><h2>Manual</h2>
        <p>Look up a contract term, a league rule or an idea from the game. Search, or pick a term on the left.</p>
        <p class="manual-start">${start.map((e) => `<button type="button" class="manual-chip" data-manual-go="${esc(e.id)}">${esc(e.term)}</button>`).join("")}</p>
        <p class="manual-keys"><kbd>?</kbd> open anywhere &nbsp; <kbd>/</kbd> search &nbsp; <kbd>↑</kbd><kbd>↓</kbd> move &nbsp; <kbd>Esc</kbd> close</p></div>`;
    }
    const group = content().groups.find((g) => g.id === entry.group);
    const related = (entry.related || []).map(byId).filter(Boolean);
    return `<article class="manual-entry" aria-labelledby="manualEntryTitle">
      ${history.length ? `<button type="button" class="manual-back" data-manual-back>‹ Back</button>` : ""}
      <p class="manual-kicker">${esc(group?.title || "")}</p>
      <h2 id="manualEntryTitle" tabindex="-1">${esc(entry.term)}</h2>
      ${(entry.text || []).map((item) => textOf(item)).filter(Boolean).map((t) => `<p>${markup(t)}</p>`).join("")}
      ${related.length ? `<div class="manual-related"><span>Related</span>${related.map((e) => `<button type="button" class="manual-chip" data-manual-go="${esc(e.id)}">${esc(e.term)}</button>`).join("")}</div>` : ""}
    </article>`;
  }
  function render() {
    if (!root) return;
    const list = root.querySelector("[data-manual-list]");
    const detail = root.querySelector("[data-manual-detail]");
    const scroll = list.scrollTop;
    list.innerHTML = listMarkup(matches(query));
    list.scrollTop = scroll;
    const before = detail.dataset.shown;
    detail.innerHTML = detailMarkup();
    if (before !== currentId) detail.scrollTop = 0;
    detail.dataset.shown = currentId;
    list.querySelector('[aria-current="true"]')?.scrollIntoView?.({block: "nearest"});
  }
  function go(id, {remember = true} = {}) {
    if (!byId(id) || id === currentId) return;
    if (remember && currentId) history.push(currentId);
    currentId = id;
    render();
  }
  function back() {
    const id = history.pop();
    if (!id) return;
    currentId = id;
    render();
  }

  // ---- Open and close --------------------------------------------------------------------------------------------
  function build() {
    const el = document.createElement("div");
    el.id = "manualRoot";
    el.className = "manual-overlay";
    el.innerHTML = `<div class="manual-panel" role="dialog" aria-modal="true" aria-label="Manual">
      <header class="manual-head">
        <strong>Manual</strong>
        <input type="search" class="manual-search" placeholder="Search terms, rules and ideas" aria-label="Search the manual" autocomplete="off" spellcheck="false" />
        <button type="button" class="manual-close" data-manual-close aria-label="Close the manual" title="Close (Esc)">×</button>
      </header>
      <div class="manual-body">
        <div class="manual-list" data-manual-list role="navigation" aria-label="Terms"></div>
        <div class="manual-detail" data-manual-detail aria-live="polite"></div>
      </div>
    </div>`;
    el.addEventListener("click", (event) => {
      if (event.target === el || event.target.closest("[data-manual-close]")) { close(); return; }
      const link = event.target.closest("[data-manual-go]");
      if (link) { go(link.dataset.manualGo); if (link.closest("[data-manual-list]")) return; root?.querySelector("[data-manual-detail] h2")?.focus({preventScroll: true}); return; }
      if (event.target.closest("[data-manual-back]")) back();
    });
    el.querySelector(".manual-search").addEventListener("input", (event) => { query = event.target.value; render(); });
    return el;
  }
  function open(id) {
    if (!content().entries.length) return;
    if (!root) {
      returnFocus = document.activeElement;
      query = ""; history = []; currentId = "";
      root = build();
      document.body.append(root);
    }
    if (id && byId(id)) { if (currentId && currentId !== id) history.push(currentId); currentId = id; }
    render();
    const search = root.querySelector(".manual-search");
    if (id && byId(id)) root.querySelector("[data-manual-detail] h2")?.focus({preventScroll: true}); else search.focus();
    loadFigures();
  }
  function close() {
    if (!root) return;
    root.remove();
    root = null;
    const back = returnFocus;
    returnFocus = null;
    if (back && document.contains(back) && typeof back.focus === "function") back.focus({preventScroll: true});
  }
  const isOpen = () => Boolean(root);
  const toggle = () => (root ? close() : open());

  function hint(id, label) {
    const entry = byId(id);
    if (!entry) return "";
    const words = label || entry.term;
    return `<button type="button" class="manual-hint" data-manual="${esc(id)}" aria-label="${esc(`Manual: ${words}`)}" title="What is this? Open the manual: ${esc(words)}">?</button>`;
  }
  const hintForKind = (kind) => (KIND_TO_ENTRY[kind] ? hint(KIND_TO_ENTRY[kind]) : "");

  // ---- Keyboard and clicks (one listener each, for the whole page) ------------------------------------------------
  const typing = (el) => Boolean(el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName)));
  document.addEventListener("keydown", (event) => {
    if (!root) {
      if (event.key === "?" && !event.metaKey && !event.ctrlKey && !event.altKey && !typing(event.target)) { event.preventDefault(); open(); }
      return;
    }
    const search = root.querySelector(".manual-search");
    const key = event.key;
    if (key === "Escape") {
      event.preventDefault(); event.stopPropagation();
      if (query) { query = ""; search.value = ""; render(); search.focus(); } else close();
      return;
    }
    if (key === "Tab") {
      const items = [...root.querySelectorAll("button, input, [tabindex]:not([tabindex='-1'])")].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      event.stopPropagation();
      return;
    }
    if (key === "/" && document.activeElement !== search) { event.preventDefault(); search.focus(); search.select(); event.stopPropagation(); return; }
    if (key === "ArrowLeft" && event.altKey) { event.preventDefault(); back(); event.stopPropagation(); return; }
    if (key === "ArrowDown" || key === "ArrowUp") {
      const buttons = [...root.querySelectorAll("[data-manual-list] [data-manual-go]")];
      if (buttons.length) {
        event.preventDefault();
        const at = buttons.indexOf(document.activeElement);
        const next = key === "ArrowDown" ? (at < 0 ? 0 : Math.min(buttons.length - 1, at + 1)) : (at <= 0 ? 0 : at - 1);
        buttons[next].focus();
        go(buttons[next].dataset.manualGo, {remember: false});
        root.querySelector("[data-manual-list] [aria-current='true']")?.focus();
      }
      event.stopPropagation();
      return;
    }
    if (key === "Enter" && document.activeElement === search) {
      const first = matches(query)[0];
      if (first) { event.preventDefault(); go(first.entry.id); root.querySelector("[data-manual-detail] h2")?.focus({preventScroll: true}); }
      event.stopPropagation();
      return;
    }
    event.stopPropagation();    // the rest of the game's shortcuts stay quiet while the manual is up
  }, true);
  document.addEventListener("click", (event) => {
    const hintButton = event.target.closest?.("[data-manual]");
    if (!hintButton) return;
    event.preventDefault();
    event.stopPropagation();
    open(hintButton.dataset.manual);
  }, true);

  globalThis.Manual = Object.freeze({open, close, toggle, isOpen, hint, hintForKind, search: (text) => matches(text).map((row) => row.entry.id), ids: () => content().entries.map((entry) => entry.id)});
})();
