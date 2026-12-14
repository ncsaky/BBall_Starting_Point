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
  const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const reduced = () => Boolean(motionQuery?.matches);

  function onScreen(el) {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }
  // A window over Home (the sim recap, an offer, a slideshow) hides the change: hold it until the window closes.
  function covered(el) {
    // During a sim the page is held still (nothing opens over Home), and with the pointer switched off everywhere the
    // point test below would only ever find the page itself: Home counts as uncovered.
    if (document.body.classList.contains("simulation-live")) return false;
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
    ghost.dataset.morphKeep = "";   // an update in place (morph.js) leaves it to finish its slide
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
    const rows = [...list.querySelectorAll(fx.spec.row)];
    for (const row of rows) row.querySelector(":scope > .front-flash")?.remove();
    // Every place is read before anything moves, so the list is laid out once, not once a row (the speed pass, 2026-12-10).
    const base = list.offsetTop;
    const places = rows.map((row) => ({row, key: fx.spec.key(row), top: row.offsetTop - base, height: row.offsetHeight}));
    for (const {row, key, top, height} of places) {
      const was = fx.from.get(key);
      const shift = was === undefined ? 0 : was - top;
      if (fresh.has(key)) {
        const delay = RETURN * .7 + Math.min(order, 5) * STAGGER;   // after the list is back at the top
        order += 1;
        const rise = shift || -height;
        made.push(run(row, [{opacity: 0, transform: `translateY(${rise}px)`}, {opacity: 1, transform: "none"}], {duration: MOVE, delay}, at, playing));
        const flash = document.createElement("i");
        flash.className = "front-flash";
        flash.setAttribute("aria-hidden", "true");
        flash.dataset.morphKeep = "";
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

  // What an effect is drawn on: the box score's tables, or a list's first row. A redraw that replaces them needs the
  // effect drawn again; one that leaves them (a name shortened, a drop-down fitted) does not.
  const targetOf = (front, fx) => fx.kind === "box" ? front.querySelector(".front-box > .front-box-teams") : listOf(fx.spec)?.querySelector(fx.spec.row) || null;
  function paint(front, fx, now, playing) {
    fx.target = targetOf(front, fx);
    fx.made?.forEach((animation) => animation.cancel());
    fx.made = (fx.kind === "box" ? paintBox : paintList)(front, fx, fx.start === null ? 0 : now - fx.start, playing);
  }

  // ---- The drift. A redraw replaces the lists, so each one's place is kept here and put back.
  const feeds = {};
  const feed = (name) => (feeds[name] ||= {pos: 0, until: 0, back: null, node: null});
  // The storylines are on Today again (2026-12-10).
  const PANELS = ".season-front-panel";
  // Each list is looked up again only after the page changed (the observer below marks it) or once it left the page:
  // searching the whole page for both lists every frame was 2.9 s of a week's sim (pass 2, 2026-12-13).
  const found = new Map();
  let lookAgain = true;
  function listOf(spec) {
    if (lookAgain) { found.clear(); lookAgain = false; }
    let node = found.get(spec.name);
    if (node === undefined || (node && !node.isConnected)) {
      node = document.querySelector(`${PANELS} ${spec.list}`);
      found.set(spec.name, node);
    }
    return node;
  }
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
  // Whether a list is in view, as an IntersectionObserver reports it: measuring each list every frame made the page lay
  // itself out every frame while a sim was changing it (the speed pass, 2026-12-10).
  const inView = new WeakMap();
  const sight = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => { for (const entry of entries) inView.set(entry.target, entry.isIntersecting); }) : null;
  // A panel drawn afresh (the whole page is, at the end of every sim) has no report yet: it is measured once, here, so
  // its entrance is set up before its first paint. Waiting for the report showed the finished list for a frame or more
  // (667 ms in one sim), then hid it and dropped it in (pass 3, 2026-12-14). The report then takes over.
  function shown(node, s) {
    if (!sight) return onScreen(node);
    if (s.sighted !== node) { if (s.sighted) sight.unobserve(s.sighted); sight.observe(node); s.sighted = node; }
    let seen = inView.get(node);
    if (seen === undefined) {
      const rect = node.getBoundingClientRect();
      seen = rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 && rect.left < innerWidth && rect.top < innerHeight;
      inView.set(node, seen);
    }
    return seen;
  }
  let last = 0;
  function frame(now) {
    const dt = Math.min(.1, Math.max(0, (now - (last || now)) / 1000));
    last = now;
    restore();
    for (const spec of LISTS) {
      const node = listOf(spec), s = feed(spec.name);
      if (!node || !shown(node, s)) continue;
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
        // Written only when it changes: reading or setting the place makes the page lay itself out.
        if (s.put !== s.pos || s.putOn !== node) { node.scrollTop = s.pos; s.put = s.pos; s.putOn = node; }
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
    // In view, as the IntersectionObserver last reported it (measuring it on every change made the page lay itself out
    // each time). Home on another screen holds its news until it is back, as a window over it does.
    if (!save || !front || !(sight ? shown(front.closest(PANELS) || front, feed("front")) : onScreen(front))) return;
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
      if (starting || !known.has(fx) || (redrawn && targetOf(front, fx) !== fx.target)) paint(front, fx, now, fx.start !== null);
    }
  }

  // Our own additions (the old box score on its way out, the glow) are not a redraw.
  // Nor are a drop-down's own button (glass-select.js) or a box-score name fitted to its column (home-front.js): neither
  // moves a row, and each used to measure every list again (pass 2, 2026-12-13).
  const ours = (node) => node.nodeType === 1 && (node.classList.contains("front-box-ghost") || node.classList.contains("front-flash") || node.classList.contains("glass-select"));
  const fitting = (record) => Boolean(record.target.closest?.(".front-box-name"));
  const redraws = (record) => record.target.closest?.(PANELS) || [...record.addedNodes].some((node) => node.nodeType === 1 && (node.matches?.(PANELS) || node.querySelector?.(PANELS)));
  const watch = new MutationObserver((records) => {
    lookAgain = true;
    // Called before the browser paints, so the new page is never shown for a frame ahead of its entrance.
    // Changes elsewhere (the scores bar, the clock, the Stop button) cannot change what Home shows: they are left alone.
    const real = records.filter((record) => !fitting(record) && ![...record.addedNodes, ...record.removedNodes].every(ours));
    if (real.some(redraws)) check(true);
  });
  const start = () => {
    watch.observe(document.body, {childList: true, subtree: true});
    window.requestAnimationFrame(frame);
    // Coming back to Home or closing a window need not change any element: look again a few times a second.
    // Not during a sim (the page is held still, so nothing opens or closes) or while the window is hidden.
    if (!timer) timer = window.setInterval(() => { if (!document.hidden && !app()?.simulationRunning) check(false); }, 250);
  };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  globalThis.HomeMotion = Object.freeze({changed, drift, _memory: memory});
})();
