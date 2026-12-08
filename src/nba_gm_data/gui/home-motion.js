/* home-motion.js: what changes on Home arrives where you can see it (user, 2026-12-04: "if you blink, you miss it").
   A new box score slides in as the old one leaves; a new headline or a storyline that moved on drops into its list
   from the top and glows for a moment. The page is redrawn from scratch by several callers (a sim, the day clock, the
   late answers for the market and the box score), so this compares what is on screen with what was there before and
   animates the difference. The storylines and headlines also drift slowly
   down from the newest, and go back to the top when something new arrives. Nothing new is announced while Home is off screen or under a window: it waits until it can be seen. */
(function () {
  "use strict";
  const MOVE = 560, SWAP = 760, GLOW = 4200, STAGGER = 110, PATIENCE = 90000;
  const EASE = "cubic-bezier(.2, .8, .2, 1)";

  // The drift: pixels a second, the wait at the bottom, and how fast it goes back to the top.
  const DRIFT = 14, REST = 3500, RETURN = 520, HELD = 4000;

  // ---- Pure: which rows are news. `seen` holds every row as it has ever read, so one that only changes place, drops
  // out and comes back, or returns to an earlier wording is not news again.
  const identity = (row) => `${row.key}\n${row.mark}`;
  function changed(seen, rows) {
    return rows.filter((row) => !seen.has(identity(row))).map((row) => row.key);
  }

  // One frame of a list's drift. `s` is {pos, until, back}; `max` how far it can scroll. Returns the new `s`.
  function drift(s, max, now, dt) {
    if (max <= 0) return {pos: 0, until: 0, back: null};
    if (s.back) {
      const t = Math.min(1, (now - s.back.start) / RETURN);
      const pos = s.back.from * (1 - t) * (1 - t);
      return t < 1 ? {...s, pos} : {pos: 0, until: Math.max(s.until, now + REST), back: null};
    }
    if (now < s.until) return {...s, pos: Math.min(s.pos, max)};
    if (s.pos >= max - .5) return s.atEnd ? {pos: max, until: 0, back: {from: max, start: now}} : {pos: max, until: now + REST, back: null, atEnd: true};
    return {pos: Math.min(max, s.pos + DRIFT * dt), until: 0, back: null};
  }

  if (typeof module !== "undefined" && module.exports) module.exports = {changed, drift};
  if (typeof document === "undefined") return;

  const LISTS = [
    {name: "news", list: ".front-headlines", row: ".front-headline", key: (el) => el.dataset.frontNews, mark: () => "",
      ready: () => true},
    {name: "stories", list: ".front-storylist", row: ".front-story", key: (el) => el.dataset.frontStory,
      // The kind and day of its newest step: a count or wording that shifts is the same news.
      mark: (el) => el.dataset.storyNews || "",
      // Half the storylines come from later answers: until they are in, there is nothing to compare against.
      ready: () => Boolean(app()?.data?.homeStories && app()?.data?.tradeMarket)},
  ];
  const app = () => (typeof state !== "undefined" ? state : null);
  const memory = {save: "", box: null, seen: {}, tops: {}};
  let effects = [];
  let timer = 0;
  const reduced = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  function onScreen(el) {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }
  // A window over Home (the sim recap, an offer, a slideshow) hides the change: hold it until the window closes.
  function covered(el) {
    const rect = el.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(rect.height / 2, 200));
    return Boolean(hit) && !el.contains(hit);
  }

  // ---- What is on screen now, set against what was there.
  function compare(front) {
    const section = front.querySelector(".front-box");
    // The one-line "Won 112-104" stand-in is not a box score: it is neither remembered nor animated.
    const sig = section?.querySelector(":scope > .front-box-teams") ? section.dataset.frontBoxid : "";
    if (sig && (!memory.box || memory.box.sig !== sig || memory.box.node !== section)) {
      if (memory.box && memory.box.sig !== sig) {
        effects = effects.filter((fx) => fx.kind !== "box");
        effects.push({kind: "box", old: memory.box.copy, start: null, life: SWAP});
      }
      const copy = section.cloneNode(true);
      copy.querySelector(":scope > .front-box-ghost")?.remove();
      memory.box = {sig, node: section, copy};
    }
    for (const spec of LISTS) {
      const list = listOf(spec);
      if (!spec.ready()) continue;
      const rows = list ? [...list.querySelectorAll(spec.row)].map((el) => ({el, key: spec.key(el), mark: spec.mark(el)})) : [];
      const tops = new Map(rows.map((row) => [row.key, row.el.offsetTop - list.offsetTop]));
      const seen = memory.seen[spec.name];
      if (!seen) {
        memory.seen[spec.name] = new Set(rows.map(identity));
        memory.tops[spec.name] = tops;
        continue;
      }
      const fresh = changed(seen, rows);
      const before = memory.tops[spec.name];
      const moved = rows.some((row) => before.has(row.key) && before.get(row.key) !== tops.get(row.key));
      for (const row of rows) seen.add(identity(row));
      memory.tops[spec.name] = tops;
      if (!fresh.length && !moved) continue;
      if (!fresh.length && effects.some((fx) => fx.kind === spec.name)) continue;
      effects = effects.filter((fx) => fx.kind !== spec.name);
      effects.push({kind: spec.name, spec, fresh, from: before, start: null, life: fresh.length ? GLOW + STAGGER * 5 : MOVE});
    }
  }

  // ---- Playing an effect on whatever the page holds right now. A redraw halfway through picks up where it was.
  function run(node, frames, options, at, playing) {
    const animation = node.animate(frames, {easing: EASE, fill: "backwards", ...options});
    animation.currentTime = at;
    if (!playing) animation.pause();
    return animation;
  }

  function paintBox(front, fx, at, playing) {
    const section = front.querySelector(".front-box");
    if (!section) return [];
    section.querySelector(":scope > .front-box-ghost")?.remove();
    const incoming = [...section.children];
    const ghost = document.createElement("div");
    ghost.className = "front-box-ghost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    ghost.append(...[...fx.old.cloneNode(true).children]);
    section.append(ghost);
    const out = run(ghost, [{opacity: 1, transform: "none"}, {opacity: 0, transform: "translateX(-56px)"}], {duration: 300, easing: "ease-in", fill: "both"}, at, playing);
    out.finished.then(() => ghost.remove(), () => {});
    return [out, ...incoming.map((node) => run(node, [{opacity: 0, transform: "translateX(56px)"}, {opacity: 1, transform: "none"}], {duration: SWAP - 280, delay: 280}, at, playing))];
  }

  function paintList(front, fx, at, playing) {
    const list = listOf(fx.spec);
    if (!list) return [];
    const fresh = new Set(fx.fresh);
    const made = [];
    let order = 0;
    for (const row of list.querySelectorAll(fx.spec.row)) {
      const key = fx.spec.key(row);
      row.querySelector(":scope > .front-flash")?.remove();
      const was = fx.from.get(key);
      const shift = was === undefined ? 0 : was - (row.offsetTop - list.offsetTop);
      if (fresh.has(key)) {
        const delay = RETURN * .7 + Math.min(order, 5) * STAGGER;   // after the list is back at the top
        order += 1;
        const rise = shift || -row.offsetHeight;
        made.push(run(row, [{opacity: 0, transform: `translateY(${rise}px)`}, {opacity: 1, transform: "none"}], {duration: MOVE, delay}, at, playing));
        const flash = document.createElement("i");
        flash.className = "front-flash";
        flash.setAttribute("aria-hidden", "true");
        row.append(flash);
        const glow = run(flash, [{opacity: 0}, {opacity: 1, offset: .08}, {opacity: 1, offset: .65}, {opacity: 0}], {duration: GLOW, delay, easing: "linear"}, at, playing);
        glow.finished.then(() => flash.remove(), () => {});
        made.push(glow);
      } else if (shift) {
        made.push(run(row, [{transform: `translateY(${shift}px)`}, {transform: "none"}], {duration: MOVE}, at, playing));
      }
    }
    return made;
  }

  function paint(front, fx, now, playing) {
    fx.made?.forEach((animation) => animation.cancel());
    fx.made = (fx.kind === "box" ? paintBox : paintList)(front, fx, fx.start === null ? 0 : now - fx.start, playing);
  }

  // ---- The drift. A redraw replaces the lists, so each one's place is kept here and put back.
  const feeds = {};
  const feed = (name) => (feeds[name] ||= {pos: 0, until: 0, back: null, node: null});
  // Storylines sit in their own column of Home's strip now (2026-12-08): a list is looked for in both panels.
  const PANELS = ":is(.season-front-panel, .season-home-stories-panel)";
  function listOf(spec) { return document.querySelector(`${PANELS} ${spec.list}`); }
  function toTop(spec, now) {
    const s = feed(spec.name);
    Object.assign(s, {back: {from: s.pos, start: now}, atEnd: false, until: now + GLOW});
    if (reduced()) Object.assign(s, {pos: 0, back: null});
  }
  function restore() {
    for (const spec of LISTS) {
      const node = listOf(spec), s = feed(spec.name);
      if (node && node !== s.node && onScreen(node)) { s.node = node; node.scrollTop = s.pos; }
    }
  }
  let last = 0;
  function frame(now) {
    const dt = Math.min(.1, Math.max(0, (now - (last || now)) / 1000));
    last = now;
    restore();
    for (const spec of LISTS) {
      const node = listOf(spec), s = feed(spec.name);
      if (!node || !onScreen(node)) continue;
      // Under the pointer, or with the keyboard in it, the list is yours: it waits, then carries on from there.
      if (!s.back && node.matches(":hover, :focus-within")) { Object.assign(s, {pos: node.scrollTop, until: now + HELD, atEnd: false}); continue; }
      if (reduced()) { s.pos = node.scrollTop; continue; }
      // During a sim the lists stay at the top (UI notes Dec 7, 9th batch): no drift; what is new drops in up there.
      if (app()?.simulationRunning) {
        if (s.pos > .5 && !s.back) s.back = {from: s.pos, start: now};
        if (s.back) {
          const t = Math.min(1, (now - s.back.start) / RETURN);
          s.pos = s.back.from * (1 - t) * (1 - t);
          if (t >= 1) s.back = null;
        } else s.pos = 0;
        Object.assign(s, {until: now + REST, atEnd: false});
        if (Math.abs(node.scrollTop - s.pos) >= .5) node.scrollTop = s.pos;
        continue;
      }
      Object.assign(s, {atEnd: false}, drift(s, node.scrollHeight - node.clientHeight, now, dt));
      if (Math.abs(node.scrollTop - s.pos) >= .5) node.scrollTop = s.pos;
    }
    window.requestAnimationFrame(frame);
  }

  // `redrawn`: the page has just changed, so running effects must be put back on the new elements.
  function check(redrawn) {
    const front = document.querySelector(".season-front-panel .front");
    const save = app()?.currentSave || "";
    if (save !== memory.save) { Object.assign(memory, {save, box: null, seen: {}, tops: {}}); effects = []; for (const name of Object.keys(feeds)) delete feeds[name]; }
    if (!save || !front || !onScreen(front)) return;
    restore();
    const known = new Set(effects);
    compare(front);
    const now = performance.now();
    effects = effects.filter((fx) => fx.start === null || now - fx.start < fx.life);
    if (reduced()) effects = [];
    if (!effects.length) return;
    const hidden = covered(front);
    for (const fx of effects) {
      // Something left lying over Home must not hold the change back for good.
      fx.since ??= now;
      const starting = fx.start === null && (!hidden || now - fx.since > PATIENCE);
      if (starting) fx.start = now;
      if (starting && fx.fresh?.length) toTop(fx.spec, now);
      if (redrawn || starting || !known.has(fx)) paint(front, fx, now, fx.start !== null);
    }
  }

  // Our own additions (the old box score on its way out, the glow) are not a redraw.
  const ours = (node) => node.nodeType === 1 && (node.classList.contains("front-box-ghost") || node.classList.contains("front-flash"));
  const redraws = (record) => record.target.closest?.(PANELS) || [...record.addedNodes].some((node) => node.nodeType === 1 && (node.matches?.(PANELS) || node.querySelector?.(PANELS)));
  const watch = new MutationObserver((records) => {
    // Called before the browser paints, so the new page is never shown for a frame ahead of its entrance.
    const real = records.filter((record) => ![...record.addedNodes, ...record.removedNodes].every(ours));
    if (real.length) check(real.some(redraws));
  });
  const start = () => {
    watch.observe(document.body, {childList: true, subtree: true});
    window.requestAnimationFrame(frame);
    // Coming back to Home or closing a window need not change any element: look again a few times a second.
    if (!timer) timer = window.setInterval(() => check(false), 250);
  };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  globalThis.HomeMotion = Object.freeze({changed, drift, _memory: memory});
})();
