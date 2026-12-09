/* The arena behind the glass, alive (UI polish pass, 2026-11-26; user: "a more alive background so it feels less
   static"). One fixed layer behind the whole game holds the team's arena picture:
     - it drifts slowly (pushes in nine percent and slides over forty seconds, then back);
     - it cross-fades when the picture changes (a new phase of the year shows a different spot of the arena, where
       the team has more than one photo: assets/arenas/phases.json);
     - it slides sideways as you move across Home's screens (Today at one end, Office at the other), so changing
       screen moves you through the building; any other page leans it up a little.
   Settings > Look > Background movement switches the drift and the lean off; so does the computer's own
   reduced-motion setting (the cross-fade then becomes a cut). The tables and text never move.
   Your team's championship banners hang in the picture (arena-banners.js: real titles and those won in the save);
   the picture changes when you win another. */
(() => {
  "use strict";
  const SEASON = new Set(["fantasy_draft", "preseason", "regular_season"]);
  const PLAYOFFS = new Set(["play_in", "playoffs"]);
  // How far the picture slides from Home's first screen to its last, and where it leans on any other page: percent.
  const SLIDE = 2.4, AWAY = [0, -1.2];
  const VERSION = "3";   // bump when the pictures in assets/arenas/ are rebuilt: browsers keep the old ones otherwise
  let phases = null, layer = null, shown = "", front = 0, last = null, placed = "";

  // Which of a team's pictures a phase shows: its playoff or offseason photo when it has one, else the season's.
  function fileFor(team, phase, table = phases) {
    const kind = PLAYOFFS.has(phase) ? "playoffs" : SEASON.has(phase) || !phase ? "" : "offseason";
    return (kind && table?.[team]?.[kind]) || `${team}.jpg`;
  }

  const urlFor = (team, phase) => `/assets/arenas/${fileFor(team, phase)}?v=${VERSION}`;

  function ensure() {
    if (layer || typeof document === "undefined" || !document.body) return layer;
    layer = document.createElement("div");
    layer.id = "arenaBackdrop";
    layer.setAttribute("aria-hidden", "true");
    // Two pictures as <img> (the game's look sheets strip background images from every element).
    layer.innerHTML = `<img class="arena-layer" alt="" decoding="async"><img class="arena-layer" alt="" decoding="async">`;
    document.body.prepend(layer);
    return layer;
  }

  // Titles your team has won in this save (the save summary), for its banners; other teams' arenas show real ones.
  function savedTitles(team) {
    const save = typeof state !== "undefined" ? state?.home?.save : null;
    return save && save.user_team?.abbrev === team ? save.titles_in_save || [] : [];
  }

  function show(team, phase) {
    if (!ensure() || !team) return;
    last = [team, phase];
    const file = fileFor(team, phase), base = urlFor(team, phase), titles = savedTitles(team);
    const banners = globalThis.ArenaBanners;
    const url = banners ? banners.keyFor(team, file, base, titles) : base;   // what is on show, as a key
    place();
    if (url === shown) return;
    shown = url;
    const next = layer.children[1 - front], previous = layer.children[front];
    const swap = () => {
      if (shown !== url) return;                      // a newer picture was asked for meanwhile
      front = 1 - front;
      next.classList.add("is-on");
      previous.classList.remove("is-on");
      document.documentElement.dataset.arenaLive = "1";
    };
    next.onload = swap;
    next.onerror = () => { if (shown === url) shown = ""; };   // keep what is on show; try again at the next render
    // The banners are painted into the picture first (once a session); until then what is on show stays.
    Promise.resolve(banners ? banners.pictureUrl(team, file, base, titles) : base).then((src) => { if (shown === url) next.src = src; });
  }

  function hide() {
    shown = "";
    delete document.documentElement.dataset.arenaLive;
    if (layer) for (const item of layer.children) item.classList.remove("is-on");
  }

  // Slide with Home's sideways scroll (home-desk.js calls this as it moves); lean on any other page.
  function place() {
    if (!layer) return;
    const box = document.querySelector('[data-pages-page="home"]:not([hidden]) .pages-full-holder.is-strip');
    const away = Boolean(document.querySelector(".home-screens.is-away"));
    const reach = box ? box.scrollWidth - box.clientWidth : 0;
    const along = reach > 0 ? Math.max(0, Math.min(1, box.scrollLeft / reach)) : 0;
    const [x, y] = away ? AWAY : reach > 0 ? [SLIDE - 2 * SLIDE * along, 0] : [0, 0];
    const spot = `${x.toFixed(2)}%,${y}%`;
    if (spot === placed) return;      // asked on every scroll of Home's strip
    placed = spot;
    layer.style.setProperty("--arena-x", `${x.toFixed(2)}%`);
    layer.style.setProperty("--arena-y", `${y}%`);
  }

  if (typeof document !== "undefined") {
    const later = () => requestAnimationFrame(place);
    document.addEventListener("click", (event) => { if (event.target.closest?.("[data-pages-go]")) later(); });
    document.addEventListener("keydown", (event) => { if (event.key === "[" || event.key === "]") later(); });
    window.addEventListener("arena-banners-ready", () => { if (last) show(...last); });
    fetch("/assets/arenas/phases.json", {cache: "no-cache"}).then((response) => response.ok ? response.json() : {}).then((table) => {
      phases = table || {};
      window.dispatchEvent(new Event("arena-phases-ready"));
    }).catch(() => { phases = {}; });
  }

  window.ArenaBackdrop = Object.freeze({show, hide, place, fileFor, urlFor});
})();
