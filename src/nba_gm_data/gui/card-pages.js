/* Pages layout (branch sidebar-pages, 2026-11-24).

   The free-floating card board becomes an app: a sidebar of pages on the left, one page at a time filling the rest of the
   screen. Every card the board used to float is "dissolved" onto a page: the same card element, the same size and
   contents, just without its window frame, under a plain section title. A page is rows and columns of cards at their own
   sizes; the whole page scales as one piece to fit the screen, so nothing is ever stretched and the text size matches
   across the cards on a page. List-like cards (the prospect board, the calendar, the league wire feed) may grow into spare
   height or width: they show more rows, never bigger ones.

   Fixed places for controls: the sidebar holds the team, the date and phase, Player Finder, the pages and Settings; a
   page's own controls sit at the right of its title; the one obvious next step is always at the bottom right of the
   footer, which is one piece with the sidebar (the league wire ticker beside it).

   The sidebar is the game's spine (user, 2026-11-26): the phase, the to-do list (progress.js), then only a few pages
   (the year strip runs across the top of every page): Home, Team, League. Each of those is a short row of tabs at its title, and a tab shows one
   thing (or a couple that belong together) at full size, instead of many cards forced onto one page. The bottom-right
   button only moves time; when a job blocks it, it names the job and opens it.

   Step screens (Set The Roster, the draft, free agency...) are not listed in the sidebar (user,
   2026-11-24): they open from Home's to-do list and lead back to it.

   card-board.js still builds every window frame and keeps the pop-ups (player cards, extension cards) as windows; this
   module only takes the frames of the cards that belong on pages. Pop-ups that are modals (box scores, the trade room,
   Settings, Player Finder) are untouched. */
(() => {
  "use strict";

  const MODE_KEY = "nbaGmLayoutMode";
  const GAP = 28;            // design pixels between cards
  const MAX_SCALE = 1.22;    // a sparse page may grow this much
  const MIN_SCALE = .7;      // below this the page scrolls instead of shrinking further
  const FULL_MAX_SCALE = 1.25;   // a full-size page on a large screen grows this much, no further
  const lastTab = new Map();         // per save and sidebar page: the tab last open on it
  const lastPage = new Map();        // per save, this session only: a save always opens on Home
  const lastOnScreen = new Map();    // per save: the page on screen when the board was last drawn (pass 2, 2026-12-13)
  const lastBlocking = new Map();    // per save: the jobs that were blocking the clock at the last render
  let homeCalled = false;            // the game stopped by itself (deadline day, season end): the next render lands on Home
  let tickerSeen = 0;                // the footer ticker's width when last laid out (every render builds a new footer)
  let attached = null;
  const DETAIL = "@player";          // the page a player's card fills
  const openDetails = new Map();     // per save: the player pages opened on top of each other

  const root = () => (typeof document !== "undefined" ? document.documentElement : null);
  const enabled = () => {
    const html = root();
    // Pages is the only layout (user, 2026-12-08): a stored "board" choice is ignored.
    if (html && html.dataset.layout !== "pages") html.dataset.layout = "pages";
    return true;
  };
  const setMode = (mode) => {
    const value = mode === "board" ? "board" : "pages";
    const html = root();
    if (html) html.dataset.layout = value;
    try { localStorage.setItem(MODE_KEY, value); } catch { /* preference only */ }
  };

  // ---- Page definitions. Strings are card ids; row() lays cards side by side, col() stacks them. card() options:
  //   expanded  show the card's expanded form (the board's + button) on this page
  //   grow      "h" | "w" | "both": the card takes spare height / width (lists only; text never scales up for it)
  //   link      page id: the section title becomes a link to that page (a summary card on Home)
  //   bare      no section title (the page title already names it)
  //   quiet     the title's space is kept (columns stay level) but its words hidden (the card carries its own title)
  const row = (...items) => ({type: "row", items});
  const col = (...items) => ({type: "col", items});
  const card = (id, options = {}) => ({type: "card", id, ...options});
  // Full-size pages (UI polish pass, Stage C): the page is laid out at real sizes (13px rows, 11px table headings)
  // and its sections share the page's width and height, instead of fixed-size cards scaled down as one picture. A
  // layout marked full: {fits, roomy} is drawn at scale 1 on any page area between those two sizes; a smaller area
  // shrinks the whole page, a larger one grows it a little. Its rows and columns take options:
  //   basis  fixed width (in a row) or height (in a column), in pixels
  //   fill   takes what is left
  // and a section that is a picture (the payroll chart, the draft-assets grid) keeps its proportions:
  //   natural  "fit": drawn at its own size, enlarged as one piece to fit the room it is given
  //            "width": enlarged to the section's width; its height follows
  //   size     [w, h]: the picture's own size, when the board's default (which moves with the window) would change it
  const rowOf = (options, ...items) => ({type: "row", items, ...options});
  const stripScreens = new Map();   // strip page id -> how many screens it had: one fewer (the bracket gone) starts over
  const stripLeft = new Map();   // strip page id -> how far it was scrolled (kept through redraws and sims)
  const colOf = (options, ...items) => ({type: "col", items, ...options});

  // app.js keeps its state in a top-level binding (not a window property).
  const appState = () => (typeof state !== "undefined" ? state : null);
  // Re-signing and free agency, when the market has its own Home tab.
  const freeAgencyOn = () => typeof dashboardPhaseKind === "function" && dashboardPhaseKind() === "free_agency";

  // Home is the only place (user, 2026-12-08: the Team and League pages are gone; "the user will just be on home all
  // the time"). A page here is a tab of Home: Today all year, and a room of its own while a phase has one. The "now"
  // group (step screens and slideshows) opens from the to-do list.
  const GROUPS = [
    ["home", "Home"],
  ];

  const PAGES = [
    // The step screens, in the order they follow one another.
    {id: "staff-retention", group: "now", step: true, label: "Staff Retention", layout: () => ({full: {fits: [1220, 600], roomy: [1500, 900]}, ...row(card("phase-staff_retention-decision", {bare: true, fill: true}))})},
    // The draft, the offseason checklist, free agency and the playoffs take over Home while they are on (user,
    // 2026-11-26): each is a Home tab, listed first, and it is where Home lands (phaseHome).
    {id: "draft-room", group: "home", phaseHome: true, label: "Draft", layout: draftRoomLayout},
    // The fantasy draft is where a new fantasy league starts: Home lands on it, like the rookie draft.
    {id: "fantasy-draft", group: "home", phaseHome: true, label: "Draft", layout: () => ({full: {fits: [1220, 620], roomy: [1500, 900]}, ...col(
      card("phase-fantasy_draft-control", {bare: true}),
      rowOf({fill: true}, colOf({fill: true}, card("phase-fantasy_draft-board", {fill: true, title: "Players"})),
        colOf({basis: 290}, card("phase-fantasy_draft-roster", {fill: true, title: "Your Roster"})),
        colOf({basis: 200}, card("phase-fantasy_draft-ticker", {fill: true, title: "Picks"}))))})},
    // The Who-to-keep checklist page is gone (UI notes Dec 11): its decisions are on Home's depth chart (Roster moves),
    // a rival's offer sheet is at the top of Free Agency. Old links to it land on the depth chart.
    {id: "free-agency", group: "home", phaseHome: true, label: "Free Agency", when: () => freeAgencyOn() && (typeof signingsOpen !== "function" || signingsOpen()), layout: () => ({full: {fits: [1220, 660], roomy: [1500, 900]}, ...row(
      // No section headings (UI notes Dec 10, evening: the tab, the to-do and the year strip already say "Free
      // agency"): the market starts with its cap table, the side column with the payroll chart over the wire.
      colOf({fill: true}, card("phase-free_agency-market", {fill: true, bare: true})),
      colOf({basis: 360}, card("phase-free_agency-wire", {fill: true, bare: true})))})},
    // The same market and wire the rest of the year, opened by the sidebar's Free agents tool (UI notes Dec 10 night:
    // "current free agents should be a tool to access to sign"). Not a tab: the tool is the way in.
    // A pop-up over the page you came from, closed with its ×, Escape or a click outside (UI notes Dec 11: "Free agents
    // should be a popup you can close. This is an inescapable page right now").
    {id: "free-agents", group: "home", hiddenTab: true, popup: true, label: "Free Agents", when: () => !freeAgencyOn() && Boolean(appState()?.data?.freeagency) && (typeof signingsOpen !== "function" || signingsOpen()), layout: () => ({full: {fits: [1220, 660], roomy: [1500, 900]}, ...row(
      colOf({fill: true}, card("phase-free_agency-market", {fill: true, bare: true})),
      colOf({basis: 360}, card("phase-free_agency-wire", {fill: true, bare: true})))})},
    // Set The Roster is gone (user, 2026-12-08, night: "done on the home page somehow, not have its own page"): the rookie
    // options and extensions are on the depth chart's contract lines (home-depth.js); its to-do rows open that view.
    // Slideshows open by themselves when they are due (and from Settings).
    {id: "outlook", group: "now", label: "Preseason Outlook", slideshow: "outlook"},
    {id: "recap", group: "now", label: "Year-End Recap", slideshow: "recap"},

    // Home: what is happening.
    // The bracket, with the playoff stats and injuries under it; the page scrolls (user, 2026-12-09: "put those tables
    // under the bracket"). The tables are filled before Game 1 and move while days are simmed (app-sim.js).
    // Home keeps landing on itself in the playoffs (Pass 9): the bracket is also its first screen (homeLayout), and this
    // tab is the full view with the playoff tables.
    {id: "home-playoffs", group: "home", label: "Playoffs", when: () => ["play_in", "playoffs"].includes(String(appState()?.home?.save?.phase || "")), layout: () => ({full: {fits: [1100, 480], roomy: [1500, 900], tall: 1120}, ...col(
      colOf({basis: 500}, card("phase-playoffs-bracket", {bare: true, fill: true, natural: "fit", size: [1456, 524]})),
      rowOf({basis: 560}, colOf({fill: true}, card("phase-playoffs-leaders", {fill: true})),
        colOf({basis: 640}, card("phase-playoffs-injuries", {fill: true}))))})},
    {id: "home", group: "home", label: "Today", layout: homeLayout},
    // The Set Minutes table is gone (user, 2026-12-08): Home's depth chart is where your players are, and links to the
    // old table land on it (TEAM_VIEWS below). Releases and two-way places are the chart's "Roster moves" line.
    // The Schedule page is gone (user, 2026-12-07): the month calendar is on Today.

    // The Team pages (Identity, Profile) and the League pages (News, Trades, Record Book) are gone (user, 2026-12-08,
    // late: "Remove those pages"). The Set Minutes, Schedule, Development, Draft and Front Office pages went earlier.
  ];

  const phaseHasGames = () => {
    const phase = String(appState()?.home?.save?.phase || "");
    return !(phase && typeof window !== "undefined" && window.GameProgress?.PHASES?.[phase]?.games === false);
  };

  // Home's Today tab is the front page all year (home-front.js; user, 2026-11-26): while games are played it leads
  // with your results, from the lottery to training camp with the payroll and the roster. Contracts, the payroll
  // chart and your picks are one click away under Front Office.
  // Home is one page that scrolls sideways (user, 2026-12-07: "scrolling side to side should work by default"): Today
  // fills the screen, then each Players table (Minutes, Roster, Stats, Contracts, Two-way) at about two thirds of a
  // screen. share: a column's width in screens; the strip is as wide as the columns add up to. Where you leave it is
  // kept through redraws and sims.
  // Home is three screens (user, 2026-12-08, evening notes: "think hard about the optimal way to organize game
  // functions"; the fourth, Office, joined Roster on 2026-12-09): Today, Roster, League. Each shows things once, at Today's density; what completes an action
  // (the trade block, the wants, the trade tools) is a tool in the sidebar, not a screen.
  function homeLayout(ctx) {
    const has = (id) => ctx.available(id);
    // A screen is a column of the strip; its share is its width in pages (home-desk.js scrolls to one by name). Home does
    // not snap to them: it is one page that scrolls sideways. What stands side by side inside a screen is a row of parts.
    const screen = (name, share, ...items) => colOf({share, screen: name}, ...items);
    const side = (part, ...items) => colOf({share: part}, ...items);
    const columns = [
      // The playoffs, while they are on: the bracket and your next matchup, first on the bar (user, 2026-12-23: Playoffs, Today, Roster).
      // Home still opens on Today.
      ...(["play_in", "playoffs"].includes(String(appState()?.home?.save?.phase || "")) && has("phase-playoffs-bracket")
        ? [screen("bracket", 1,
          colOf({fill: true}, card("phase-playoffs-bracket", {bare: true, fill: true, natural: "fit", size: [1456, 524]})),
          ...(has("phase-playoffs-matchup") ? [colOf({basis: 256}, card("phase-playoffs-matchup", {bare: true, fill: true}))] : []))]
        : []),
      screen("today", 1, card("front", {bare: true, fill: true})),
      // Roster: the depth chart at a page's width, then two columns of cells beside it: your staff, and the best of the
      // coming draft class (user, 2026-12-09: "a column next to the staff").
      screen("team", 2.36, rowOf({fill: true},
        side(1, card("depth", {bare: true, fill: true})),
        ...(has("home-staff") ? [side(.46, card("home-staff", {bare: true, fill: true}))] : []),
        ...(has("prospects") ? [side(.9, card("prospects", {bare: true, expanded: true, fill: true}))] : []))),
      // The League screen (the storylines) is gone: they took the rotation's place on Today (user, 2026-12-10).
    ];
    return {full: {fits: [1180, 660], roomy: [1500, 900], strip: true}, ...row(...columns)};
  }


  // The draft room, by state: the lottery (a picture, enlarged), draft night (the prospect board and the order of
  // picks), and the results (every selection, the draft-night trades). All three are full-size pages.
  function draftRoomLayout(ctx) {
    const has = (id) => ctx.available(id);
    if (has("phase-draft-lottery")) return {full: {fits: [900, 520], roomy: [1500, 900]}, ...row(card("phase-draft-lottery", {bare: true, fill: true, natural: "fit", size: [700, 454]}))};
    if (has("phase-draft-summary")) return {full: {fits: [1100, 560], roomy: [1500, 900]}, ...row(
      colOf({fill: true}, card("phase-draft-summary", {fill: true, quiet: true})),
      colOf({basis: 340}, card("phase-draft-trades", {fill: true, quiet: true})))};
    return {full: {fits: [1220, 600], roomy: [1500, 900]}, ...row(
      colOf({fill: true}, card("phase-draft-board", {fill: true})),
      colOf({basis: 260}, card("phase-draft-order", {fill: true, quiet: true})))};
  }

  const layoutIds = (node, out = []) => {
    if (!node) return out;
    if (node.type === "card") out.push(node.id);
    else (node.items || []).forEach(item => layoutIds(typeof item === "string" ? card(item) : item, out));
    return out;
  };
  // Every id any page can show (whatever the phase): these frames belong to the pages, not the board.
  // "opponent", "standings", "minutes", "roster", "stats" and "contracts" are on no page now (Home's depth chart took
  // the last four's place), nor "week" (the month on Today took its place); listed here so they wait out of sight instead of
  // floating over one.
  const PAGE_CARD_IDS = new Set(["opponent", "standings", "week", "storylines", "home-stories", "home-awards", "minutes", "roster", "stats", "contracts", "payroll", "league-block", "team-block", "team-wants", "phase-cutdown-decision", "phase-playoffs-matchup", "award-mvp", "award-dpoy", "award-roty", "executives", "home-staff", "league-wire", "picks", "prospects", "development", "phase-draft-lottery", "phase-draft-summary", "phase-draft-trades", "phase-draft-board", "phase-draft-order",
    // The cards of the pages that are gone (the team's heat maps, signals and morale): out of sight too.
    "identity", "signals", "morale"]);
  for (const page of PAGES) if (page.layout) layoutIds(page.layout({available: () => false}), []).forEach(id => PAGE_CARD_IDS.add(id));

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));

  // A list scrolled down (the depth chart, the award races) is where you left it when a player's page closes (UI notes
  // Dec 11). Pass 4 (the June walkthrough): a signing on his page refreshes Home behind it, so by Back the depth chart
  // is a new list and went back to the top. The list is found again by its page, classes and place among its likes,
  // and lined up on the rows that were at its top: the middle of what they each need, so the one player who moved (the
  // one just signed, now with the roster) doesn't pull it off by a row.
  const keptScrolls = new Map();
  const scrollKey = (node) => `${node.tagName.toLowerCase()}${[...node.classList].filter(c => !c.startsWith("is-")).map(c => `.${CSS.escape(c)}`).join("")}`;
  const scaleOf = (node) => (node.offsetHeight ? node.getBoundingClientRect().height / node.offsetHeight : 1) || 1;
  function rowsAtTop(node) {
    const box = node.getBoundingClientRect(), scale = scaleOf(node), seen = new Set(), rows = [];
    // Depth chart rows carry data-depth-id (data-player-id is only on some of their buttons); other lists data-player-id.
    for (const row of node.querySelectorAll("[data-depth-id], [data-player-id]")) {
      const id = row.dataset.depthId || row.dataset.playerId;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const r = row.getBoundingClientRect();
      if (r.bottom <= box.top + 1) continue;
      if (r.top >= box.bottom || rows.length >= 7) break;
      rows.push([id, (r.top - box.top) / scale]);
    }
    return rows;
  }
  // Every list scrolled down in a page, noted while it is on screen.
  function noteScrolls(el, pageId = el?.dataset?.pagesPage || "") {
    const saved = [];
    if (!el) return saved;
    const keyed = typeof CSS !== "undefined" && typeof CSS.escape === "function";
    for (const node of el.querySelectorAll("*")) {
      if (!(node.scrollTop > 0)) continue;
      const key = keyed && node.classList.length ? scrollKey(node) : "";
      saved.push({node, top: node.scrollTop, el, pageId, key, index: key ? [...el.querySelectorAll(key)].indexOf(node) : -1, rows: keyed ? rowsAtTop(node) : []});
    }
    return saved;
  }
  function putBack(saved) {
    let node = saved.node.isConnected ? saved.node : null;
    if (!node && saved.key) {
      const root = saved.el.isConnected ? saved.el
        : (saved.pageId && typeof document !== "undefined" ? document.querySelector(`[data-pages-page="${CSS.escape(saved.pageId)}"]`) : null);
      node = root?.querySelectorAll(saved.key)[saved.index] || null;
    }
    if (!node || node.scrollTop || node.scrollHeight <= node.clientHeight) return;
    // At the top (scrollTop 0), a row's distance below the list's top edge is its place in the list.
    const box = node.getBoundingClientRect(), scale = scaleOf(node), wants = [];
    for (const [id, offset] of saved.rows) {
      const row = node.querySelector(`[data-depth-id="${CSS.escape(id)}"], [data-player-id="${CSS.escape(id)}"]`);
      if (row) wants.push((row.getBoundingClientRect().top - box.top) / scale - offset);
    }
    wants.sort((a, b) => a - b);
    node.scrollTop = wants.length ? wants[Math.floor(wants.length / 2)] : saved.top;
  }
  // A redraw of Home after a signing: the lists on screen keep their rows through it. They are noted when the old board
  // is taken down (CardBoard.unmount, before the new markup goes in), so a Back pressed while the refresh is on its way
  // is covered too (the June walkthrough: Back at 13.6 s, the redraw at 14-16 s, the chart at its top). While a player's
  // page is up nothing is noted here: Back finds the list itself (keptScrolls).
  let keeping = 0, carried = [];
  function noteForRedraw(el, pageId) {
    if (!keeping) return;
    const noted = noteScrolls(el, pageId);
    if (noted.length) carried = noted;
  }
  async function keepScrolls(run) {
    keeping += 1;
    if (keeping === 1) carried = [];
    try { return await run(); } finally {
      keeping -= 1;
      if (!keeping && carried.length) {
        const saved = carried;
        carried = [];
        if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(() => saved.forEach(putBack)));
        else saved.forEach(putBack);
      }
    }
  }

  function attach(ctx) {
    const {dashboard, board, toolbar, nodes, frames, layout, options} = ctx;
    const saveKey = String(options.save || "preview");
    const owned = new Set([...nodes.keys()].filter(id => PAGE_CARD_IDS.has(id)));
    const expandedNow = new Map();
    const shownCards = new Set();
    let currentPage = null;
    let previewReturn = null;
    const onScreenBefore = lastOnScreen.get(saveKey);   // the page on screen before this drawing of the board
    let detailShown = false;
    let resizeFrame = 0;
    let disposed = false;

    let detailStack = [];
    let returnPage = null;
    let popupReturn = null;            // the page a pop-up page (popup: true) sits over, and goes back to on close
    const isPopupPage = (id) => Boolean(PAGES.find(item => item.id === id)?.popup);
    const node = (id) => nodes.get(id);
    const isLocked = (id) => Boolean(ctx.locked(id));
    const available = (id) => {
      const entry = node(id);
      if (!entry) return false;
      return entry.galleryVisible !== false;
    };
    const slideshowRow = (kind) => (typeof seasonSlideshowsAvailable === "function" ? seasonSlideshowsAvailable() : []).find(row => row.kind === kind);
    const pageCtx = {available};
    const pageLayout = (page) => page.layout ? normalize(page.layout(pageCtx)) : null;
    const normalize = (item) => typeof item === "string" ? card(item) : item.items ? {...item, items: item.items.map(normalize)} : item;
    // A page is listed when one of its cards is there to show (phase rooms appear and disappear with their phase).
    const SLIDESHOW_PHASES = {
      outlook: ["preseason", "regular_season", "play_in", "playoffs"],
      recap: ["playoffs", "draft_lottery", "draft", "re_signing", "free_agency", "offseason", "training_camp"],
    };
    const pageAvailable = (page) => {
      if (page.slideshow) {
        const phase = String(appState()?.home?.save?.phase || "");
        return Boolean(slideshowRow(page.slideshow)) && (!phase || SLIDESHOW_PHASES[page.slideshow].includes(phase));
      }
      if (page.when && !page.when()) return false;
      const ids = layoutIds(pageLayout(page));
      return ids.some(available);
    };
    const pageLabel = (page) => typeof page.label === "function" ? page.label() : page.label;
    const isStep = (page) => Boolean(page.step);
    const groupOf = (page) => !page || isStep(page) ? null : page.group;
    const groupPages = (group) => visiblePages().filter(page => groupOf(page) === group && !page.hiddenTab);
    const groupLabel = (group) => GROUPS.find(([id]) => id === group)?.[1] || "";
    const stepPages = () => visiblePages().filter(isStep);
    // Old page names that are now lines on Home's depth chart (to-do links, Home's blocks, windows other code opens).
    const TEAM_VIEWS = {minutes: "minutes", roster: "ratings", stats: "stats", contracts: "contracts", morale: "morale"};
    const teamViewFor = (id) => Object.hasOwn(TEAM_VIEWS, id) ? TEAM_VIEWS[id] : null;
    // The old Opening Roster, Payroll and Trades pages are places on Home now.
    const MOVED = new Set(["roster-moves", "free-agency-checklist", "payroll", "trades"]);
    const onHome = (id) => Boolean(teamViewFor(id)) || MOVED.has(id);

    // ---- The sidebar: the old top bar turned on its side (its buttons keep their wiring).
    const header = dashboard.querySelector(".season-command-header");
    header.classList.add("pages-sidebar");
    const club = header.querySelector(".season-command-club");
    const actions = header.querySelector(".season-command-actions");
    const finder = actions?.querySelector("[data-dashboard-player-finder]");
    const settings = actions?.querySelector("[data-dashboard-settings]");
    const deadline = actions?.querySelector("[data-trade-deadline-open]");
    const nav = document.createElement("nav");
    nav.className = "pages-nav";
    nav.setAttribute("aria-label", "Pages");
    if (finder) {
      finder.classList.add("pages-finder");
      finder.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.4 10.4 14 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span>Find a player</span>`;
    }
    // The phase, the year and the to-do list (progress.js), then the pages, then the search field.
    const progressEl = document.createElement("section");
    progressEl.className = "pages-progress";
    progressEl.innerHTML = `<aside class="progress-rail"></aside>`;
    club.after(progressEl);
    progressEl.after(nav);
    // Tools (user, 2026-12-08: with the pages' displays moved to Home, the sidebar holds tools): each opens a pop-up
    // from any page. The trade tools were buttons over the trade block; the rest were buttons spread over Home.
    const tools = document.createElement("section");
    tools.className = "pages-tools";
    tools.setAttribute("aria-label", "Tools");
    const toolIcon = (paths) => `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
    const TOOLS = [
      ['data-pages-trade="finder"', `<circle cx="8" cy="8" r="5.6"/><circle cx="8" cy="8" r="1.7"/><path d="M8 1v2.2M8 12.8V15M1 8h2.2M12.8 8H15"/>`, "Trade Finder"],
      ['data-pages-trade="builder"', `<path d="M3 5.4h9.6M10 2.8l2.6 2.6L10 8M13 10.6H3.4M6 8l-2.6 2.6L6 13.2"/>`, "Trade Builder"],
      ['data-pages-tool="block"', `<path d="M2.4 8.4V2.8h5.4l6 6-5.4 5.4Z"/><circle cx="5.4" cy="5.8" r=".9"/>`, "Trade block"],
      ['data-pages-tool="wants"', `<path d="M8 2.2 9.7 6l4.1.4-3.1 2.7.9 4-3.6-2.1-3.6 2.1.9-4L2.2 6.4 6.3 6Z"/>`, "Trade wants"],
      ['data-pages-tool="rest"', `<path d="M12.6 9.6A5.2 5.2 0 0 1 6.4 3.4a5.2 5.2 0 1 0 6.2 6.2Z"/>`, "Coach rest"],
      ['data-pages-tool="hurt"', `<path d="M8 1.8 14 13.4H2Z"/><path d="M8 6.4v3.2M8 11.4v.1"/>`, "Stop when hurt"],
      ['data-pages-tool="freeagents"', `<circle cx="6.2" cy="5.4" r="2.4"/><path d="M1.8 13.6c.4-2.6 2.2-4.2 4.4-4.2s4 1.6 4.4 4.2M11.6 5.2v4.4M9.4 7.4h4.4"/>`, "Free agents"],
      ['data-pages-tool="recordbook"', `<path d="M3 2.4h8.2a1.8 1.8 0 0 1 1.8 1.8v9.4H4.8A1.8 1.8 0 0 1 3 11.8Z"/><path d="M3 11.8a1.8 1.8 0 0 1 1.8-1.8H13M6.2 5.2h4.2"/>`, "Record book"],
    ];
    // Coach rest and Stop when hurt show their choice at the right edge; a click opens the choice (openGameTool).
    const toolState = (id) => {
      if (id === "rest") return typeof coachRestsPlayers === "function" && coachRestsPlayers() ? "On" : "Off";
      if (id === "hurt") return ({starters: "Starters", chosen: "My list"})[appState()?.home?.game_settings?.injury_stop] || "Off";
      return "";
    };
    tools.innerHTML = `<h3>Tools</h3>${TOOLS.map(([attr, icon, label]) => {
      const id = /data-pages-tool="(\w+)"/.exec(attr)?.[1];
      const status = id === "rest" || id === "hurt" ? `<small class="pages-tool-state" data-tool-state="${id}"></small>` : "";
      return `<button type="button" class="pages-tool" ${attr}>${toolIcon(icon)}<span>${label}</span>${status}</button>`;
    }).join("")}`;
    nav.after(tools);
    if (finder) tools.querySelector("h3").after(finder);
    // The trade tools stay in their places while trading is closed, dimmed, so the list never jumps.
    const syncTools = () => {
      tools.querySelectorAll('[data-pages-trade], [data-pages-tool="block"], [data-pages-tool="wants"]').forEach((button) => {
        const open = tradingNow();
        button.disabled = !open;
        button.title = open ? "" : "Trading is closed";
      });
      tools.querySelectorAll("[data-tool-state]").forEach((el) => { el.textContent = toolState(el.dataset.toolState); });
      tools.querySelectorAll('[data-pages-tool="freeagents"]').forEach((button) => {
        const open = typeof signingsOpen !== "function" || signingsOpen();
        button.disabled = !open;
        button.title = open ? "" : "Signings are closed";
      });
    };
    document.addEventListener("game-tool-changed", syncTools);
    const runTool = (id) => {
      const fail = (error) => { if (typeof showToast === "function") showToast(error?.message || String(error), true); };
      try {
        if (id === "block" || id === "wants") globalThis.HomeDesk?.openTool?.(id);
        else if ((id === "rest" || id === "hurt") && typeof openGameTool === "function") openGameTool(id);
        else if (id === "recordbook") globalThis.RecordBook?.open?.();
        else if (id === "freeagents" && typeof openFreeAgentsTool === "function") Promise.resolve(openFreeAgentsTool()).catch(fail);
      } catch (error) { fail(error); }
    };
    // The manual (manual.js): contract terms, league rules and the game's own ideas, open at any time, above Settings.
    const manualButton = document.createElement("button");
    manualButton.type = "button";
    manualButton.className = "pages-slideshows pages-manual";
    manualButton.title = "Manual (press ? anywhere)";
    manualButton.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3.2c1.9-.5 3.7-.3 5.5.8 1.8-1.1 3.6-1.3 5.5-.8v9c-1.9-.5-3.7-.3-5.5.8-1.8-1.1-3.6-1.3-5.5-.8Z M8 4v9" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg><span>Manual</span>`;
    manualButton.addEventListener("click", () => globalThis.Manual?.open());
    if (settings) settings.before(manualButton); else actions?.append(manualButton);
    if (settings) {
      settings.classList.add("pages-settings");
      settings.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 5.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8Zm5.6 3.3-.1-1.8 1.3-1-1.3-2.3-1.6.5-1.5-.9L10 1.8H7.4L6.9 3.4l-1.5.9-1.6-.5L2.5 6.1l1.3 1-.1 1.8-1.2 1 1.3 2.3 1.6-.5 1.5.9.5 1.6H10l.4-1.6 1.5-.9 1.6.5 1.3-2.3Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg><span>Settings</span>`;
    }

    // ---- The page area: a title row with the page's own controls, the pages, and the footer (ticker + next step).
    const shell = document.createElement("section");
    shell.className = "pages-shell";
    shell.innerHTML = `<div class="pages-sheet">
        <div class="pages-year"></div>
        <header class="pages-head"><h1 class="pages-title"></h1><div class="pages-tabs" role="tablist"></div><div class="pages-controls"></div></header>
        <div class="pages-viewport"></div>
      </div>
      <footer class="pages-foot"><div class="pages-ticker"></div></footer>
      <div class="pages-holding" hidden></div>`;
    header.after(shell);
    const titleEl = shell.querySelector(".pages-title");
    const controlsEl = shell.querySelector(".pages-controls");
    const tabsEl = shell.querySelector(".pages-tabs");
    const viewport = shell.querySelector(".pages-viewport");
    const foot = shell.querySelector(".pages-foot");
    const ticker = shell.querySelector(".pages-ticker");
    let tickerWidth = tickerSeen;      // the last footer's: the observer corrects it, before the page is painted, if it changed
    const holding = shell.querySelector(".pages-holding");
    dashboard.classList.add("is-pages");

    // ---- The next step, always at the bottom right: the board's own tool bar, cut down to Sim (or the phase's
    // buttons). The gallery, window switcher, layouts and snap belong to the board only.
    for (const selector of [".card-board-gallery-toggle", "[data-window-switcher-open]", ".card-board-layout-control", "[data-board-snap]", "[data-trade-menu]"]) toolbar.querySelector(selector)?.remove();
    toolbar.classList.add("pages-dock");
    const simControl = toolbar.querySelector("[data-sim-menu]");
    if (simControl) {
      const postseason = String(options.phaseContext).includes(":postseason-v2:");
      const disabled = options.toolbarActions?.simulationDisabled ? " disabled" : "";
      const primary = document.createElement("button");
      primary.type = "button";
      primary.className = "pages-next is-primary";
      primary.dataset.advance = "next-event";
      if (disabled) primary.disabled = true;
      primary.innerHTML = `<span>${postseason ? "Sim One Game Per Series" : "Sim To Next Event"}</span>`;
      simControl.before(primary);
      const trigger = simControl.querySelector("[data-sim-menu-trigger]");
      if (trigger) {
        trigger.classList.add("pages-next-more");
        trigger.setAttribute("aria-label", "More ways to sim");
        trigger.title = "More ways to sim";
        trigger.innerHTML = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 7.5 6 4.5 9 7.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      }
    }
    // The one button (progress.js): the main button is the last in the row, so it sits at the far right; the quieter
    // ones (a week, a month, finish the draft) stand to its left. The deadline-day button is gone: the main button
    // says "Sim past the deadline" and Home's list carries the warning.
    const phaseActions = toolbar.querySelector(".card-board-phase-actions");
    (phaseActions?.querySelector(".progress-go") || phaseActions?.querySelector("button"))?.classList.add("is-primary");
    if (deadline) (phaseActions?.querySelector(".progress-go") ? deadline.remove() : toolbar.prepend(deadline));
    foot.append(toolbar);

    // ---- Pages.
    const pageEls = new Map();
    const slotsByPage = new Map();
    const visiblePages = () => PAGES.filter(pageAvailable);

    const tradingNow = () => {
      const legal = typeof clipboardLegalActions === "function" ? clipboardLegalActions() : null;
      return !options.toolbarActions?.tradeDisabled && (!legal || !legal.size || legal.has("trades") || legal.has("draft_trades"));
    };

    // In a full-size page a section or a column takes a fixed share (basis) or what is left (fill).
    const share = (el, item, full) => {
      if (!full) return;
      if (item.basis) el.style.flex = `0 0 ${item.basis}px`;
      else if (item.share) { el.style.flex = `${item.share} 1 0`; el.dataset.share = String(item.share); if (item.screen) el.dataset.homeScreen = item.screen; }
      else if (item.fill) el.classList.add("is-fill");
    };

    function buildNode(item, parent, page, full = false) {
      if (item.type === "card") {
        if (!available(item.id)) return null;
        const entry = node(item.id);
        const slot = document.createElement("section");
        slot.className = "pages-slot";
        slot.dataset.pagesSlot = item.id;
        const bare = item.bare || (layoutIds(pageLayout(page)).filter(available).length === 1);
        if (!bare) {
          const head = document.createElement("header");
          head.className = "pages-slot-head";
          const title = esc(item.title || entry.title || item.id);
          // A section named like its page keeps its place (the columns stay level) but not the repeated words.
          if (item.quiet || (item.title || entry.title || "") === (page.title || pageLabel(page))) head.classList.add("is-echo");
          // What the section is for sits behind a small "i" (the tips the first-run tour used to read out).
          const tip = typeof PAGE_SECTION_TIPS !== "undefined" ? PAGE_SECTION_TIPS[item.id] : "";
          const info = tip ? `<span class="ss-info pages-slot-info"><i class="g-info" tabindex="0" aria-label="${esc(tip)}">i</i><span class="ss-info-tip" aria-hidden="true">${esc(tip)}</span></span>` : "";
          head.innerHTML = `<span class="pages-slot-name">${item.link
            ? `<button type="button" class="pages-slot-link" data-pages-go="${esc(item.link)}">${title}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`
            : `<h2>${title}</h2>`}${info}</span>`;
          // The league's stat leaders, beside the last award race (the button was on League > Awards).
          if (item.id === "award-roty" && typeof openLeagueLeadersModal === "function") {
            const leaders = document.createElement("button");
            leaders.type = "button";
            leaders.className = "pages-draft-picks";
            leaders.dataset.pagesLeaders = "";
            leaders.textContent = "League Leaders";
            head.append(leaders);
          }
          if (item.id === "prospects") {
            const picks = document.createElement("button");
            picks.type = "button";
            picks.className = "pages-draft-picks";
            picks.textContent = "Your draft picks";
            picks.addEventListener("click", () => globalThis.openDraftPicksModal?.());
            head.append(picks);
          }
          slot.append(head);
        }
        const body = document.createElement("div");
        body.className = "pages-slot-body";
        slot.append(body);
        slot.dataset.grow = item.grow || "";
        if (full && item.natural) slot.classList.add("is-natural");
        slot.pagesItem = item;
        share(slot, item, full);
        parent.append(slot);
        slotsByPage.get(page.id).push(slot);
        return {grow: item.grow || ""};
      }
      const box = document.createElement("div");
      box.className = item.type === "row" ? "pages-row" : "pages-col";
      let growH = false, growW = false;
      for (const child of item.items) {
        const result = buildNode(child, box, page, full);
        if (!result) continue;
        if (/h|both/.test(result.grow)) growH = true;
        if (/w|both/.test(result.grow)) growW = true;
      }
      if (!box.childElementCount) return null;
      const grow = growH && growW ? "both" : growH ? "h" : growW ? "w" : "";
      box.dataset.grow = grow;
      share(box, item, full);
      parent.append(box);
      return {grow};
    }

    function buildPages() {
      viewport.replaceChildren();
      pageEls.clear();
      slotsByPage.clear();
      for (const page of visiblePages()) {
        const el = document.createElement("div");
        el.className = "pages-page";
        el.dataset.pagesPage = page.id;
        el.hidden = true;
        if (!page.slideshow) {
          const stage = document.createElement("div");
          stage.className = "pages-stage";
          const tree = pageLayout(page);
          const full = tree?.full || null;
          if (full && page.popup) {
            // Its own title bar and close, like the game's other pop-ups; the layout measures the box's body.
            stage.pagesFull = full;
            stage.classList.add("is-full");
            el.classList.add("is-full", "is-popup");
            el.innerHTML = `<div class="pages-popup-box" role="dialog" aria-label="${esc(pageLabel(page))}"><header class="pages-popup-head"><h2>${esc(pageLabel(page))}</h2><button type="button" class="pages-popup-close card-board-control card-board-close" data-pages-popup-close aria-label="Close ${esc(pageLabel(page))}" title="Close"><img src="/assets/window-icons/x.svg" alt="" aria-hidden="true"></button></header><div class="pages-popup-body"><div class="pages-full-holder"></div></div></div>`;
            el.querySelector(".pages-full-holder").append(stage);
          } else if (full) {
            stage.pagesFull = full;
            stage.classList.add("is-full");
            el.classList.add("is-full");
            el.innerHTML = `<div class="pages-full-holder"></div>`;
            el.firstElementChild.append(stage);
          } else el.append(stage);
          slotsByPage.set(page.id, []);
          const result = buildNode(tree, stage, page, Boolean(full));
          el.dataset.grow = result?.grow || "";
        } else {
          el.classList.add("is-slideshow");
          slotsByPage.set(page.id, []);
        }
        viewport.append(el);
        pageEls.set(page.id, el);
      }
      const detail = document.createElement("div");
      detail.className = "pages-page pages-detail";
      detail.dataset.pagesPage = DETAIL;
      detail.hidden = true;
      detail.innerHTML = `<div class="pages-stage"></div>`;
      viewport.append(detail);
      pageEls.set(DETAIL, detail);
      // Every owned frame lives somewhere in the page area (refreshes find cards by their window id); a card not on any
      // listed page waits in a hidden holding area.
      for (const id of owned) {
        const frame = frames.get(id);
        frame.classList.add("is-page-card");
        const home = id === "league-wire" ? null : firstSlot(id);
        (home ? home.querySelector(".pages-slot-body") : holding).append(frame);
      }
      if (owned.has("league-wire")) placeTicker();
      renderProgress();
      renderNav();
    }

    // The year strip and sidebar to-do list, drawn by progress.js from the save.
    const progress = () => (typeof window !== "undefined" ? window.GameProgress : null);
    function renderProgress() {
      if (!progress()) { progressEl.hidden = true; return; }
      // The year strip runs across the top of the page (user, 2026-11-26), not in the sidebar.
      shell.querySelector(".pages-year").innerHTML = progress().yearMarkup();
      progressEl.querySelector(".progress-rail").innerHTML = progress().listMarkup((pageId) => pageEls.has(onHome(pageId) ? "home" : pageId));
      // The market day under the date (progress.js dateNote), while free agency's market is open.
      const dated = document.querySelector(".pages-sidebar .season-command-date");
      if (dated) {
        const note = progress().dateNote?.() || "";
        let line = dated.querySelector(".season-command-day");
        if (!note) line?.remove();
        else {
          if (!line) { line = document.createElement("span"); line.className = "season-command-day"; dated.querySelector("time")?.after(line); }
          line.textContent = note;
        }
      }
      markJobs();
    }

    // The to-do row whose page is open stands out (user, 2026-12-08). Several rows can lead to one page (the rookie
    // extension and the rookie options both open the Contracts view): the one you pressed is the one marked.
    let openedJob = -1;
    function markJobs() {
      const rows = [...progressEl.querySelectorAll(".progress-todo button.progress-job[data-pages-go]")];
      const here = rows.filter(row => row.dataset.pagesGo === currentPage);
      const pick = here.includes(rows[openedJob]) ? rows[openedJob] : here[0] || null;
      for (const row of rows) {
        row.classList.toggle("is-here", row === pick);
        if (row === pick) row.setAttribute("aria-current", "page"); else row.removeAttribute("aria-current");
      }
    }

    const firstSlot = (id) => {
      for (const slots of slotsByPage.values()) for (const slot of slots) if (slot.dataset.pagesSlot === id) return slot;
      return null;
    };
    const slotOn = (pageId, id) => (slotsByPage.get(pageId) || []).find(slot => slot.dataset.pagesSlot === id) || null;

    // ---- Sizes. A card's natural size is the board's default window size (its expanded size where the page asks).
    function naturalSize(id, expanded) {
      const item = ctx.defaults[id] || layout[id];
      if (!item) return {width: 320, height: 240};
      // The board opens its starter windows (Calendar, Standings...) at least this wide; so does a page.
      const base = {width: Math.max(item.width, ctx.starterMinWidths?.[id] || 0), height: item.height, scale: 1, expanded: false};
      if (expanded && ctx.EXPANDABLE_CARDS.has(id)) {
        const copy = structuredClone(base);
        ctx.toggleWindowExpansion(copy, id);
        return {width: copy.width, height: copy.height};
      }
      return {width: base.width, height: base.height};
    }

    function sizeFrame(id, width, height) {
      const frame = frames.get(id), entry = node(id);
      if (!frame || !entry) return;
      const w = Math.round(width), h = Math.round(height);
      // zoom: a full-size page may have enlarged this card as a picture; at a set size it is back to its own.
      Object.assign(frame.style, {width: `${w}px`, height: `${h}px`, left: "", top: "", zIndex: "", zoom: ""});
      const body = frame.querySelector(".card-board-body");
      Object.assign(body.style, {left: "0px", top: "0px", width: `${w}px`, height: `${h}px`, transform: "none"});
      Object.assign(entry.card.style, {width: `${w}px`, height: `${h}px`});
      if (id === "staff") entry.card.style.setProperty("--staff-compact-height", `${naturalSize("staff", false).height}px`);
    }

    // Cards whose height follows their contents (the board fits these too): Player Development ends at its last row.
    const FIT_HEIGHT = new Set(["development", "team-wants"]);
    function contentHeight(id) {
      const panel = node(id)?.card;
      if (!panel || !panel.isConnected) return 0;
      const before = panel.style.height;
      panel.style.height = "auto";
      const height = panel.offsetHeight;
      panel.style.height = before;
      return height;
    }

    // A full-size page: its sections share the page area; the frames follow their sections (the stylesheet sizes
    // them), so no pixel sizes are written. One scale for the page, 1 unless the area is smaller than the layout
    // fits in or larger than roomy.
    function clearFrame(id) {
      const frame = frames.get(id), entry = node(id);
      if (!frame || !entry) return;
      Object.assign(frame.style, {width: "", height: "", left: "", top: "", zIndex: "", zoom: ""});
      Object.assign(frame.querySelector(".card-board-body").style, {left: "", top: "", width: "", height: "", transform: ""});
      Object.assign(entry.card.style, {width: "", height: ""});
    }
    // What a table's row height was worked out from. While none of it moves, the height it was given stays right: clearing
    // and setting it again restyled every cell twice, about ten times while a save opened (2026-12-24).
    const rowBasis = (table) => {
      const body = table.closest(".pages-slot-body"), rows = table.tBodies[0]?.rows;
      return [rows?.length || 0, body?.clientWidth, body?.clientHeight, table.offsetWidth, table.offsetHeight].join("|");
    };
    const rowSettled = (table) => Boolean(table.pagesRow) && table.pagesRow.first === table.tBodies[0]?.rows[0]
      && table.style.getPropertyValue("--full-row-px") === table.pagesRow.px && table.pagesRow.basis === rowBasis(table);
    function layoutFull(el, stage, slots) {
      el.classList.remove("is-growing", "is-scrolling");
      const settled = new Set();
      for (const slot of slots) if (!slot.pagesItem.natural) for (const table of slot.querySelectorAll("table")) if (table.pagesRow && rowSettled(table)) settled.add(table);
      // The bracket: the series your team plays in carries a mark the style can pick out.
      const mine = appState()?.home?.save?.user_team;
      const mineId = String(mine?.id ?? mine?.team_id ?? mine ?? "");
      for (const card of stage.querySelectorAll(".series-card")) {
        const yours = Boolean(mineId) && [...card.querySelectorAll(".series-team[data-team-id]")].some(row => row.dataset.teamId === mineId);
        if (yours) card.dataset.yours = "true"; else delete card.dataset.yours;
      }
      for (const slot of slots) {
        const body = slot.querySelector(".pages-slot-body");
        Object.assign(body.style, {minWidth: "", minHeight: "", height: ""});
        if (slot.pagesItem.natural) continue;
        clearFrame(slot.dataset.pagesSlot);
        // A table stretches its rows to share the height, up to the lone-table row height: it needs its row count.
        for (const table of slot.querySelectorAll("table")) {
          if (settled.has(table)) continue;
          table.style.setProperty("--full-rows", String(table.tBodies[0]?.rows.length || 1));
          table.style.removeProperty("--full-row-px");
        }
      }
      const holder = stage.parentElement, area = holder.parentElement;
      // A strip page keeps where you left it: read before the sizes are cleared (that clamps the scroll to 0), and the
      // scrolls the layout itself causes are not counted as yours.
      holder.pagesLaying = true;
      if (stage.pagesFull.strip && holder.scrollLeft) stripLeft.set(stage.closest("[data-pages-page]")?.dataset.pagesPage, holder.scrollLeft);
      holder.style.width = holder.style.height = "";
      let width = area.clientWidth, height = area.clientHeight;
      if (area === el) {
        const style = getComputedStyle(viewport);
        width = viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        height = viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      }
      width = Math.max(200, width);
      height = Math.max(200, height);
      const {fits, roomy} = stage.pagesFull;
      // A strip page: as wide as its columns' shares add up to (in screens), only the columns that have a section.
      const stripColumns = stage.pagesFull.strip ? [...stage.querySelectorAll(":scope > .pages-row > [data-share]")].filter((column) => column.querySelector(".pages-slot")) : [];
      const strip = stripColumns.reduce((sum, column) => sum + Number(column.dataset.share), 0) || 1;
      // The gaps between a strip's columns are added on top, so a column of share 1 is exactly a screen wide and the
      // next one starts just past the edge (it used to peek in, or leave a blank edge, by a share of the gaps).
      // The strip's own gap is read: the holder is marked a strip first. A page drawn afresh (the end of every sim) was
      // measured with the plain page's narrower gap, so its columns came out 10 px narrow and widened a moment later
      // with the next layout: all of Home slid sideways after each sim (pass 3, 2026-12-14).
      holder.classList.toggle("is-strip", strip > 1);
      const stripGaps = stripColumns.length > 1 ? (stripColumns.length - 1) * (parseFloat(getComputedStyle(stripColumns[0].parentElement).columnGap) || 0) : 0;
      const small = Math.min(width / fits[0], height / fits[1]);
      const large = Math.min(width / roomy[0], height / roomy[1]);
      const scale = Math.max(MIN_SCALE, Math.min(FULL_MAX_SCALE, small < 1 ? small : large > 1 ? large : 1));
      // A strip page: as many screens wide as it has panels; the holder scrolls sideways and keeps its place.
      const stripId = stage.closest("[data-pages-page]")?.dataset.pagesPage;
      // When a screen goes (the playoffs are over), a place kept on or past it would open part-way along another.
      const screens = stage.querySelectorAll("[data-home-screen]").length;
      if (screens && stripScreens.has(stripId) && screens !== stripScreens.get(stripId)) stripLeft.delete(stripId);
      if (screens) stripScreens.set(stripId, screens);
      const stageWidth = Math.floor(width * strip / scale) + stripGaps;
      stage.style.width = `${stageWidth}px`;
      // A shrunk strip is laid out wider than it is drawn, and the scroller counted that: you could slide past the last
      // section into blank space (1280x720, 2026-12-23). The margin takes the difference back.
      stage.style.marginRight = strip > 1 && scale < 1 ? `-${Math.floor(stageWidth * (1 - scale))}px` : "";
      // A tall page (the playoffs: the bracket with its tables under it) is taller than the screen and scrolls up and down.
      const tall = Math.max(Math.floor(height / scale), stage.pagesFull.tall || 0);
      stage.style.height = `${tall}px`;
      stage.style.transform = scale === 1 ? "none" : `scale(${scale})`;
      holder.classList.toggle("is-tall", tall * scale > height + 1);
      holder.style.width = `${width}px`;
      holder.style.height = `${height}px`;
      if (strip > 1) {
        holder.scrollLeft = stripLeft.get(stripId) || 0;
        // No place of your own yet: Home opens on Today; in the playoffs it opens on the bracket, the first screen.
        const opening = !stripLeft.has(stripId) && !holder.querySelector?.('[data-home-screen="bracket"]')
          && holder.querySelector?.('[data-home-screen="today"]');
        if (opening) holder.scrollLeft += opening.getBoundingClientRect().left - holder.getBoundingClientRect().left;
        if (!holder.pagesStripWatch) {
          holder.pagesStripWatch = true;
          holder.addEventListener("scroll", () => { if (!holder.pagesLaying) stripLeft.set(stripId, holder.scrollLeft); }, {passive: true});
          wireStrip(holder);
        }
      }
      requestAnimationFrame(() => { holder.pagesLaying = false; });
      el.style.setProperty("--pages-scale", String(scale));
      dashboard.style.setProperty("--pages-scale", String(scale));
      // Pictures keep their proportions: each is drawn at its own size and enlarged as one piece. Those that follow
      // their width first (their height then moves the sections around them), then those that fit a given room.
      for (const mode of ["width", "fit"]) for (const slot of slots) {
        if (slot.pagesItem.natural !== mode || slot.hidden) continue;
        const id = slot.dataset.pagesSlot, frame = frames.get(id), body = slot.querySelector(".pages-slot-body");
        const size = slot.pagesItem.size ? {width: slot.pagesItem.size[0], height: slot.pagesItem.size[1]} : naturalSize(id, Boolean(slot.pagesItem.expanded));
        sizeFrame(id, size.width, size.height);
        if (FIT_HEIGHT.has(id)) { const fitted = contentHeight(id); if (fitted > 60) { size.height = fitted; sizeFrame(id, size.width, fitted); } }
        const zoom = Math.min(slot.pagesItem.maxZoom || 2, mode === "width" ? body.clientWidth / size.width : Math.min(body.clientWidth / size.width, body.clientHeight / size.height));
        if (mode === "width") body.style.height = `${Math.round(size.height * zoom)}px`;
        frame.style.zoom = String(Math.max(.5, zoom));
      }
      // Headshots fill their row: they need the height the rows came out at.
      // A table that kept its height is checked again now that the page is laid out: if its room changed, it is measured afresh.
      for (const table of settled) if (!rowSettled(table)) { settled.delete(table); table.style.removeProperty("--full-row-px"); }
      // Everything is measured first and written after: each height written restyles its whole table, and measuring the
      // next one in between made the page work that out again for every table (2026-12-25).
      const heights = slots.flatMap((slot) => [...slot.querySelectorAll("table")]).filter((table) => !settled.has(table))
        .map((table) => [table, table.tBodies[0]?.rows[0]?.offsetHeight]);
      // The prospect board is a long list that scrolls: its rows are as many as fit, each 34px to 42px, so the last
      // visible row is not cut.
      const lists = [...stage.querySelectorAll(".season-prospect-list-expanded, .draft-prospect-scroll, .draft-summary-scroll, .fa-market-scroll")].map((list) => {
        const table = list.querySelector("table");
        const legend = list.querySelector(".season-prospect-legend");
        return !table || settled.has(table) || !list.clientHeight ? null : [table, list.clientHeight - 26 - (legend ? legend.offsetHeight : 0)];
      }).filter(Boolean);
      for (const [table, rowHeight] of heights) if (rowHeight) table.style.setProperty("--full-row-px", `${rowHeight}px`);
      for (const [table, room] of lists) {
        const count = Math.max(1, Math.floor(room / 34));
        const rowPx = Math.min(42, room / count);
        table.style.setProperty("--prospect-row", `${rowPx.toFixed(2)}px`);
        table.style.setProperty("--full-row-px", `${rowPx.toFixed(2)}px`);
      }
      const measured = slots.flatMap((slot) => slot.pagesItem.natural ? [] : [...slot.querySelectorAll("table")]).filter((table) => !settled.has(table));
      for (const table of measured) {
        const px = table.style.getPropertyValue("--full-row-px");
        table.pagesRow = px ? {first: table.tBodies[0]?.rows[0], px, basis: rowBasis(table)} : null;
      }
    }

    function setExpanded(id, expanded) {
      if (!ctx.EXPANDABLE_CARDS.has(id)) return;
      if ((expandedNow.get(id) || false) === expanded) return;
      expandedNow.set(id, expanded);
      options.onExpandedChange?.(id, expanded, node(id).card);
    }

    function placeTicker() {
      const frame = frames.get("league-wire");
      if (!frame) return;
      if (currentPage && slotOn(currentPage, "league-wire")) return;
      setExpanded("league-wire", false);
      ticker.append(frame);
      ticker.hidden = false;
      const width = Math.max(200, tickerWidth || ticker.clientWidth || 600);
      sizeFrame("league-wire", width, 31);
    }

    // Anything floating over a page (a coach card) hears that the page changed.
    function announcePage(pageId) {
      if (typeof CustomEvent === "function") document.dispatchEvent?.(new CustomEvent("gm:pagechange", {detail: {page: pageId}}));
    }

    // ---- Player pages: the player's card fills the page, scaled as one piece; Back returns to where you were.
    function layoutDetail() {
      const id = detailStack.at(-1), el = pageEls.get(DETAIL), stage = el?.querySelector(".pages-stage");
      if (!id || !stage || !frames.get(id)) return;
      const item = layout[id] || {};
      const width = item.width || 2100, height = item.height || 1270;
      sizeFrame(id, width, height);
      const style = getComputedStyle(viewport);
      const availableWidth = Math.max(200, viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
      const availableHeight = Math.max(200, viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
      const scale = Math.min(1, availableWidth / width, availableHeight / height);
      stage.style.transform = `scale(${scale})`;
      el.style.width = `${Math.floor(width * scale)}px`;
      el.style.height = `${Math.floor(height * scale)}px`;
      el.style.margin = "0 auto";
      dashboard.style.setProperty("--pages-scale", String(scale));
    }

    function showDetail(id, {reopen = false} = {}) {
      const frame = frames.get(id);
      if (!frame) return false;
      // A slideshow that stepped aside for this player (its "Back to" button is up) keeps its place.
      const suspended = document.getElementById("ssReturn");
      if (!suspended) closeSlideshowFor();
      // A player's page on screen when the board is drawn again stays on screen without fading in again.
      pageEls.get(DETAIL).classList.toggle("is-still", !detailShown && onScreenBefore === DETAIL);
      detailShown = true;
      lastOnScreen.set(saveKey, DETAIL);
      if (currentPage !== DETAIL) { returnPage = currentPage; if (!reopen || !keptScrolls.has(saveKey)) rememberScrolls(pageEls.get(currentPage), currentPage); announcePage(DETAIL); }
      detailStack = [...detailStack.filter(other => other !== id && layout[other]?.visible), id];
      openDetails.set(saveKey, [...detailStack]);
      currentPage = DETAIL;
      owned.add(id);
      frame.classList.add("is-page-card", "is-detail-card");
      for (const [pageId, el] of pageEls) el.hidden = pageId !== DETAIL;
      const stage = pageEls.get(DETAIL).querySelector(".pages-stage");
      for (const other of [...stage.children]) if (other !== frame) holding.append(other);
      stage.append(frame);
      paint(id);
      shell.classList.add("is-detail");
      titleEl.closest(".pages-head")?.classList.remove("is-home", "is-bare");   // Home hides its title; a player's name and Back show
      renderDetailHead(frame);
      detailWatch.disconnect();
      detailWatch.observe(frame, {childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"]});
      controlsEl.innerHTML = `<button type="button" class="pages-control pages-detail-back" data-pages-detail-back><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>${suspended ? esc(suspended.textContent.replace(/^\W+/, "")) : "Back"}</button>`;
      foot.classList.toggle("has-ticker", owned.has("league-wire"));
      if (owned.has("league-wire")) placeTicker();
      layoutDetail();
      viewport.scrollTo?.(0, 0);
      renderNav();
      return true;
    }

    // A player's page is headed like every other page: his name is the title, and his card's own pages (Season,
    // Ratings, Health) are the tabs. Before this the header kept the tabs of the page you came from.
    function renderDetailHead(frame) {
      // A card whose pages sit in one sideways strip has no tabs (UI notes Dec 10 night): you scroll to a page.
      const pages = frame?.querySelector("[data-player-pages].is-page-strip") ? [] : [...(frame?.querySelectorAll("[data-player-pages] [data-player-page]") || [])];
      titleEl.textContent = (frame?.querySelector(".approved-profile-name h3") || frame?.querySelector(".approved-profile-name"))?.textContent.trim() || "";
      tabsEl.hidden = pages.length < 2;
      tabsEl.setAttribute("aria-label", "Player pages");
      const short = (title) => String(title || "").split(/[,&]/)[0].trim();
      const markup = pages.length < 2 ? "" : pages.map((page, index) => `<button type="button" role="tab" data-pages-card-page="${index}" aria-selected="${!page.hidden}"><span class="pages-tab-text" data-text="${esc(short(page.dataset.pageTitle))}">${esc(short(page.dataset.pageTitle))}</span></button>`).join("");
      if (tabsEl.innerHTML !== markup) tabsEl.innerHTML = markup;
    }
    // The card fills in after it opens (its details are fetched) and changes page: keep the header in step.
    let detailFrame = 0;
    const detailWatch = new MutationObserver(() => {
      cancelAnimationFrame(detailFrame);
      detailFrame = requestAnimationFrame(() => { if (currentPage === DETAIL) renderDetailHead(frames.get(detailStack.at(-1))); });
    });

    // Back (or the card's own close): the player under this one, else the page you came from.
    function closeDetail(id) {
      const wasShown = currentPage === DETAIL && detailStack.at(-1) === id;
      detailStack = detailStack.filter(other => other !== id);
      openDetails.set(saveKey, [...detailStack]);
      if (frames.get(id)) holding.append(frames.get(id));
      if (!wasShown) return;
      if (detailStack.length) { showDetail(detailStack.at(-1)); return; }
      const slideshow = document.getElementById("ssReturn");
      if (slideshow) { leaveDetails(); currentPage = null; slideshow.click(); }
      showPage(PAGES.some(page => page.id === returnPage) ? returnPage : "home", {keepSlideshow: Boolean(slideshow)});
      restoreScrolls();
    }

    // A list scrolled down (the depth chart, the award races) is where you left it when a player's page closes (UI
    // notes Dec 11: "after opening a player's card and closing it you should stay on the scrolling of this"). Hiding a
    // page drops its lists' scroll, so it is noted as the player's page opens and put back once the page is shown again.
    // Pass 4 (the June walkthrough): kept outside this board (keptScrolls), since a signing's refresh draws the whole
    // board again behind his page; the board that comes back reopens his page without noting anything over it.
    function rememberScrolls(el, pageId) {
      keptScrolls.set(saveKey, noteScrolls(el, pageId));
    }
    function restoreScrolls() {
      const saved = keptScrolls.get(saveKey) || [];
      keptScrolls.delete(saveKey);
      if (!saved.length) return;
      requestAnimationFrame(() => requestAnimationFrame(() => saved.forEach(putBack)));
    }

    // Moving to a sidebar page leaves every player page.
    function leaveDetails() {
      const leaving = detailStack;
      detailStack = [];
      openDetails.delete(saveKey);
      shell.classList.remove("is-detail");
      for (const id of leaving) {
        if (frames.get(id)) holding.append(frames.get(id));
        ctx.hideDetail?.(id);
      }
    }

    // Lay the current page out: natural sizes first, one scale for the whole page, then growing cards fill.
    function layoutPage() {
      if (!currentPage) return;
      if (currentPage === DETAIL) return layoutDetail();
      const el = pageEls.get(currentPage);
      const stage = el?.querySelector(".pages-stage");
      if (!stage) return;
      const slots = slotsByPage.get(currentPage) || [];
      if (stage.pagesFull) return layoutFull(el, stage, slots);
      el.classList.remove("is-growing", "is-scrolling");
      stage.style.transform = "none";
      stage.style.width = stage.style.height = "";
      for (const slot of slots) {
        const id = slot.dataset.pagesSlot, item = slot.pagesItem, size = naturalSize(id, Boolean(item.expanded));
        if (item.height) size.height = item.height;
        if (item.width) size.width = item.width;
        if (item.minHeight) size.height = Math.min(size.height, item.minHeight);
        if (item.minWidth) size.width = Math.min(size.width, item.minWidth);
        sizeFrame(id, size.width, size.height);
        if (FIT_HEIGHT.has(id)) {
          const fitted = contentHeight(id);
          if (fitted > 60) { size.height = fitted; sizeFrame(id, size.width, fitted); }
        }
        const body = slot.querySelector(".pages-slot-body");
        body.style.minWidth = `${size.width}px`;
        body.style.minHeight = `${size.height}px`;
      }
      const naturalWidth = stage.offsetWidth, naturalHeight = stage.offsetHeight;
      const style = getComputedStyle(viewport);
      const holder = el;
      const availableWidth = Math.max(200, viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
      const availableHeight = Math.max(200, viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
      const grows = el.dataset.grow || "";
      const fit = Math.min(availableWidth / Math.max(1, naturalWidth), availableHeight / Math.max(1, naturalHeight));
      // Growing pages never enlarge their text to fill: they show more instead.
      const scale = Math.max(MIN_SCALE, Math.min(grows ? 1 : MAX_SCALE, fit));
      if (grows) {
        el.classList.add("is-growing");
        stage.style.width = `${/w|both/.test(grows) ? Math.max(naturalWidth, availableWidth / scale) : naturalWidth}px`;
        stage.style.height = `${/h|both/.test(grows) ? Math.max(naturalHeight, availableHeight / scale) : naturalHeight}px`;
        for (const slot of slots) {
          if (!slot.dataset.grow) continue;
          const body = slot.querySelector(".pages-slot-body");
          sizeFrame(slot.dataset.pagesSlot, body.clientWidth, body.clientHeight);
        }
      }
      const width = stage.offsetWidth * scale, height = stage.offsetHeight * scale;
      stage.style.transform = `scale(${scale})`;
      el.style.setProperty("--pages-scale", String(scale));
      holder.style.width = `${Math.ceil(width)}px`;
      holder.style.height = `${Math.ceil(height)}px`;
      el.classList.toggle("is-scrolling", height > availableHeight + 2 || width > availableWidth + 2);
      dashboard.style.setProperty("--pages-scale", String(scale));
    }

    // The sidebar lists the few pages; each opens on the tab last used there. The tabs sit at the page's title.
    const tabKey = (group) => `${saveKey}:${group}`;
    function renderNav() {
      syncTools();
      globalThis.HomeDesk?.sync?.();   // Home's screen picker shows on Home only
      // The Home / Team / League buttons are gone (user, 2026-12-08: the player lives on Home); pages open from the
      // to-do list and from links, and CardPages.go(id) still opens any of them.
      nav.hidden = true;
      nav.innerHTML = "";
    }
    function renderTabs(page) {
      const group = groupOf(page);
      const items = group ? groupPages(group) : [];
      tabsEl.hidden = items.length < 2;
      tabsEl.setAttribute("aria-label", `${groupLabel(group)} tabs`);
      tabsEl.innerHTML = items.length < 2 ? "" : items.map(item => `<button type="button" role="tab" data-pages-go="${item.id}" aria-selected="${item.id === page.id}"><span class="pages-tab-text" data-text="${esc(pageLabel(item))}">${esc(pageLabel(item))}</span></button>`).join("");
    }

    // The page the sidebar marks: an open slideshow counts as its page (it can open by itself at the start of a season).
    function shownPageId() {
      const show = window.SeasonSlideshow?.isOpen?.() ? window.SeasonSlideshow.current?.() : null;
      if (show) {
        // A slideshow can become available after the pages were built (a new season's outlook): no page element needed.
        const page = PAGES.find(item => item.slideshow === show.kind);
        if (page) return page.id;
      }
      return currentPage;
    }

    function badgeFor(page) {
      const required = layoutIds(pageLayout(page)).some(id => node(id)?.required && available(id));
      if (required) return `<em class="pages-nav-badge is-alert" title="A decision is required">!</em>`;
      return "";
    }

    function renderControls(page) {
      controlsEl.replaceChildren();
      // Every card on the page locked (trading closed, no staff changes now): say so where the page's controls live.
      const pageIds = page?.layout ? layoutIds(pageLayout(page)).filter(available) : [];
      const allLocked = pageIds.length > 0 && pageIds.every(isLocked);
      const lockNote = allLocked ? `<span class="pages-note">Not available right now</span>` : "";
      if (lockNote) controlsEl.insertAdjacentHTML("afterbegin", lockNote);
      if (page && isStep(page) && pageEls.has("home")) controlsEl.insertAdjacentHTML("afterbegin", `<button type="button" class="pages-control pages-step-home" data-pages-go="home"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Home</button>`);
    }

    // Moving between the tabs at the top slides the new screen in from the side its tab is on.
    function slideIn(el, from, to) {
      const group = groupOf(PAGES.find(item => item.id === to));
      if (!el?.animate || !group || from === to || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      const order = groupPages(group).map(item => item.id);
      if (!order.includes(from)) return;
      const side = order.indexOf(to) > order.indexOf(from) ? 1 : -1;
      el.animate([{transform: `translateX(${side * 45}%)`, opacity: 0}, {transform: "translateX(0)", opacity: 1}], {duration: 320, easing: "cubic-bezier(.22,.8,.28,1)"});
    }

    function showPage(pageId, {focus = false, fromNav = false, keepSlideshow = false} = {}) {
      if (teamViewFor(pageId)) return showTeam(teamViewFor(pageId));
      if (pageId === "roster-moves" || pageId === "free-agency-checklist") return showTeam("moves");
      // The trade block is a sidebar tool now (user, 2026-12-08, evening): an old link to it lands on Home and opens it.
      if (pageId === "trades") { const shown = showPage("home"); globalThis.HomeDesk?.openTool?.("block"); return shown; }
      if (pageId === "payroll") { const shown = showColumn("depth"); if (shown) globalThis.HomeDepth?.openPayroll?.(); return shown; }
      const page = PAGES.find(item => item.id === pageId);
      if (page?.slideshow) {
        openSlideshow(page);
        return true;
      }
      if (!page || !pageEls.has(pageId)) return false;
      if (!keepSlideshow) closeSlideshowFor();
      const fromDetail = currentPage === DETAIL;
      if (currentPage === DETAIL) leaveDetails();
      const previous = currentPage;
      currentPage = pageId;
      if (previous !== pageId) announcePage(pageId);
      // A pop-up page sits over the page you were on, which stays in view (and in the header) behind it.
      const popup = Boolean(page.popup);
      if (popup && previous !== pageId) {
        const under = fromDetail ? returnPage : previous;
        popupReturn = under && pageEls.has(under) && !isPopupPage(under) ? under : (pageEls.has(popupReturn) ? popupReturn : "home");
      }
      const shown = popup ? PAGES.find(item => item.id === popupReturn) || page : page;
      shell.classList.toggle("has-popup-page", popup);
      // While a save is still loading only Home exists: don't let that overwrite the page you were on.
      if (options.phaseContext != null) lastPage.set(saveKey, popup ? shown.id : pageId);
      for (const [id, el] of pageEls) el.hidden = id !== pageId && !(popup && id === shown.id);
      // The page already on screen, drawn again with fresh numbers (the end of a sim, the clock's new day), does not
      // fade in again: the fade started from nothing, so the whole board went blank for a frame (pass 2, 2026-12-13).
      // Going to another page, or back to this one later, still fades.
      const redrawn = previous === null && onScreenBefore === pageId;
      for (const id of [pageId, shown.id]) pageEls.get(id)?.classList.toggle("is-still", redrawn);
      lastOnScreen.set(saveKey, pageId);
      const group = groupOf(shown);
      if (group && options.phaseContext != null && !popup) lastTab.set(tabKey(group), pageId);
      titleEl.textContent = shown.hiddenTab ? pageLabel(shown) : groupLabel(group) || shown.title || pageLabel(shown);
      titleEl.closest(".pages-head")?.classList.toggle("is-home", group === "home" && !shown.hiddenTab);
      // Home with nothing but Today has no bar at all (user, 2026-12-07): the page starts at the top of the sheet.
      titleEl.closest(".pages-head")?.classList.toggle("is-bare", group === "home" && !shown.hiddenTab && groupPages(group).length < 2);
      renderTabs(shown);
      renderControls(shown);
      // Move the page's cards in (a card can sit on more than one page), in the form this page wants.
      const slots = slotsByPage.get(pageId) || [];
      for (const slot of slots) {
        const id = slot.dataset.pagesSlot;
        setExpanded(id, Boolean(slot.pagesItem.expanded));
        // A card already in its place stays put: moving it again had the browser restyle it whole, and Back from a
        // player restyled all of Home (pass 1, 2026-12-13).
        const body = slot.querySelector(".pages-slot-body"), frame = frames.get(id);
        if (frame && frame.parentElement !== body) body.append(frame);
        paint(id);
      }
      if (owned.has("league-wire") && !slotOn(pageId, "league-wire")) placeTicker();
      foot.classList.toggle("has-ticker", owned.has("league-wire") && !slotOn(pageId, "league-wire"));
      layoutPage();
      // Cards that load on opening (Stats, Contracts, the opening roster) load now.
      const opened = new Set(slots.map(slot => slot.dataset.pagesSlot));
      if (foot.classList.contains("has-ticker")) opened.add("league-wire");
      for (const id of opened) {
        if (!shownCards.has(id) || previous !== pageId) options.onOpen?.(id, node(id).card);
        shownCards.add(id);
      }
      renderNav();
      markJobs();
      if (fromNav) { viewport.scrollTo?.(0, 0); slideIn(pageEls.get(pageId), previous, pageId); }
      if (focus) titleEl.focus?.({preventScroll: true});
      return true;
    }

    // Home, slid along to one of its columns.
    function showColumn(id) {
      if (!showPage("home", {fromNav: currentPage !== "home"})) return false;
      const slot = slotOn("home", id);
      const holder = slot?.closest(".pages-full-holder");
      const slide = () => { holder.scrollLeft += slot.getBoundingClientRect().left - holder.getBoundingClientRect().left; };
      if (holder) { slide(); window.requestAnimationFrame?.(slide); }
      return true;
    }
    // Your team's depth chart, with the line asked for ticked.
    function showTeam(view) {
      if (!showColumn("depth")) return false;
      globalThis.HomeDepth?.show?.(view);
      return true;
    }

    // The slideshow fills the page area; the sidebar stays live so another page closes it.
    let slideshowReturn = null;
    function openSlideshow(page) {
      if (typeof openLatestSeasonSlideshow !== "function") return;
      slideshowReturn = currentPage;
      nav.querySelectorAll(".pages-nav-item").forEach(item => item.classList.toggle("is-current", item.dataset.pagesGo === page.id));
      openLatestSeasonSlideshow(page.slideshow);
    }
    // Opening by itself or from Settings: the sidebar follows the slideshow's open state.
    const slideshowRoot = document.getElementById("seasonSlideshow");
    const slideshowWatch = slideshowRoot ? new MutationObserver(() => { if (!disposed) renderNav(); }) : null;
    slideshowWatch?.observe(slideshowRoot, {attributes: true, attributeFilter: ["hidden"]});
    function closeSlideshowFor() {
      if (window.SeasonSlideshow?.isOpen?.()) window.SeasonSlideshow.close();
    }
    const onSlideshowClosed = (event) => {
      if (disposed) return;
      renderNav();
      const outlook = event.detail;
      // Leaving the preseason slideshow, however it is left, starts you on your first job (user, 2026-12-04).
      const save = appState()?.home?.save;
      const preseason = save?.phase === "preseason" && ["outlook", "welcome"].includes(outlook?.kind);
      if (outlook?.season === save?.season && (preseason || (outlook?.completed && outlook.kind === "outlook"))) goFirstJob();
    };
    // Your to-do page: the top job's.
    function goFirstJob() {
      const job = progressEl.querySelector(".progress-todo button.progress-job[data-pages-go]:not(:disabled, .is-done, .is-shut)");
      const target = job?.dataset.pagesGo;
      if (!target || !showPage(target, {fromNav: true})) return false;
      for (const el of shell.querySelectorAll("*")) if (el.scrollTop) el.scrollTop = 0;
      return true;
    }
    window.addEventListener("season-slideshow-closed", onSlideshowClosed);

    function pageFor(id, {expanded = false} = {}) {
      const pages = visiblePages().filter(page => slotOn(page.id, id));
      if (!pages.length) return null;
      if (currentPage && pages.some(page => page.id === currentPage) && !expanded) return currentPage;
      const wantsExpanded = pages.find(page => (slotOn(page.id, id)?.pagesItem.expanded));
      return (expanded && wantsExpanded ? wantsExpanded : pages[0]).id;
    }

    function show(id, opts = {}) {
      if (teamViewFor(id)) return showPage(id);
      if (id === "phase-cutdown-decision") return showPage("roster-moves");
      if (id === "payroll") return showPage("payroll");
      if (id === "league-block" || id === "team-block") return showPage("trades");
      if (id === "team-wants") { const shown = showPage("home"); globalThis.HomeDesk?.openTool?.("wants"); return shown; }
      const pageId = pageFor(id, opts);
      if (!pageId) return false;
      const changed = pageId !== currentPage;
      showPage(pageId);
      const slot = slotOn(pageId, id);
      if (slot && (changed || opts.expanded)) {
        slot.classList.remove("is-flash");
        void slot.offsetWidth;
        slot.classList.add("is-flash");
        slot.scrollIntoView?.({block: "nearest", inline: "nearest"});
      }
      return true;
    }

    function paint(id) {
      const frame = frames.get(id), entry = node(id);
      if (!frame || !entry) return;
      frame.hidden = false;
      const lockedNow = isLocked(id);
      frame.classList.toggle("is-phase-locked", lockedNow);
      frame.classList.remove("is-minimized");
      entry.card.inert = lockedNow;
      if (lockedNow) entry.card.querySelectorAll("button, input, select, textarea").forEach(control => control.disabled = true);
      const slot = frame.closest(".pages-slot");
      slot?.classList.toggle("is-locked", lockedNow);
    }

    // ---- Wiring.
    function goBack() {
      const id = detailStack.at(-1), frame = frames.get(id);
      // A comparison on his page is a level of its own: Back ends it and stays on his page, the next Back leaves it.
      // Back went from a comparison straight to the page before his (pass 3, 2026-12-14).
      const versus = globalThis.CardVersus, base = frame?.querySelector?.("[data-card-versus]")?.dataset.cardVersus;
      if (base && versus?.current?.(base)) { versus.clear(); return; }
      ctx.closeDetail?.(id);
      globalThis.backFromPlayerPage?.(frame);
    }
    function closePopupPage() {
      if (!isPopupPage(currentPage)) return false;
      return showPage(pageEls.has(popupReturn) ? popupReturn : "home");
    }
    const onClick = (event) => {
      if (event.target.closest("[data-pages-detail-back]")) {
        event.preventDefault();
        goBack();
        return;
      }
      // A pop-up page closes with its × or a click on the dimmed page around it.
      if (event.target.closest("[data-pages-popup-close]") || (event.target.matches?.(".pages-page.is-popup") && isPopupPage(currentPage))) {
        event.preventDefault();
        closePopupPage();
        return;
      }
      const cardTab = event.target.closest("[data-pages-card-page]");
      if (cardTab && currentPage === DETAIL) {
        const frame = frames.get(detailStack.at(-1));
        const holder = frame && [frame, ...frame.querySelectorAll("*")].find(el => typeof el._showPlayerCardPage === "function");
        holder?._showPlayerCardPage(Number(cardTab.dataset.pagesCardPage));
        renderDetailHead(frame);
        return;
      }
      const go = event.target.closest("[data-pages-go]");
      if (go && dashboard.contains(go)) {
        event.preventDefault();
        openedJob = go.matches(".progress-todo .progress-job") ? [...progressEl.querySelectorAll(".progress-todo button.progress-job[data-pages-go]")].indexOf(go) : -1;
        showPage(go.dataset.pagesGo, {fromNav: true});
        return;
      }
      if (event.target.closest("[data-pages-leaders]") && typeof openLeagueLeadersModal === "function") {
        Promise.resolve(openLeagueLeadersModal()).catch(error => typeof showToast === "function" && showToast(error.message || String(error), true));
        return;
      }
      const tool = event.target.closest("[data-pages-tool]");
      if (tool) { runTool(tool.dataset.pagesTool); return; }
      const trade = event.target.closest("[data-pages-trade]");
      if (trade && !trade.disabled) {
        const action = trade.dataset.pagesTrade;
        options.onTradeMenuAction?.(action);
      }
    };
    dashboard.addEventListener("click", onClick);
    // The sidebar stays usable while the slideshow fills the page area.
    const onSlideshowNav = (event) => {
      if (!window.SeasonSlideshow?.isOpen?.()) return;
      const go = event.target.closest?.("[data-pages-go]");
      if (!go || !dashboard.contains(go)) return;
      event.preventDefault();
      event.stopPropagation();
      window.SeasonSlideshow.close();
      showPage(go.dataset.pagesGo, {fromNav: true});
    };
    document.addEventListener("click", onSlideshowNav, true);
    const onKey = (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector("#modalRoot [role=dialog]") || window.SeasonSlideshow?.isOpen?.()) return;
      // A pop-up card is up: Escape closes it (interface.js), and the page behind it stays where it is.
      if (dashboard.classList?.contains("has-popup-card")) return;
      if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
      if (event.key === "Escape" && currentPage === DETAIL) { event.preventDefault(); goBack(); return; }
      if (event.key === "Escape" && isPopupPage(currentPage)) { event.preventDefault(); closePopupPage(); return; }
      // [ and ] step through Home's screens, then through the pages when there are others (a phase's room, a step).
      if (event.key !== "[" && event.key !== "]") return;
      if (currentPage === "home" && globalThis.HomeDesk?.step?.(event.key === "]" ? 1 : -1)) { event.preventDefault(); return; }
      const pages = visiblePages().filter(page => !page.slideshow);
      if (pages.length < 2) return;
      const index = pages.findIndex(page => page.id === currentPage);
      const next = pages[(index + (event.key === "]" ? 1 : -1) + pages.length) % pages.length];
      if (next) { event.preventDefault(); showPage(next.id, {fromNav: true}); }
    };
    document.addEventListener("keydown", onKey);
    // The Assistant GM's phone keeps clear of the next-step button, however wide the phase's buttons are.
    // The width goes in a rule of the phone's own: written on the document it made the browser restyle the whole page each
    // time the button's words changed, eight times in a week's sim (2026-12-25).
    let dockStyle = document.getElementById("pages-dock-width"), dockWidth = null;
    if (!dockStyle) { dockStyle = document.createElement("style"); dockStyle.id = "pages-dock-width"; document.head?.append(dockStyle); }
    const dockObserver = new ResizeObserver(() => {
      const width = Math.ceil(toolbar.offsetWidth || 0);
      if (width === dockWidth) return;
      dockWidth = width;
      dockStyle.textContent = `.assistant-gm-phone { --pages-dock-w: ${width}px; }`;
    });
    dockObserver.observe(toolbar);
    // The footer ticker's width, kept by an observer: measuring it while a page was being built laid the whole page
    // out twice more at the end of every sim (about 70 ms, pass 3, 2026-12-14). The observer reads it after the page's
    // own layout, where it costs nothing.
    const tickerObserver = new ResizeObserver(() => {
      const width = ticker.clientWidth;
      if (!width) return;
      tickerSeen = width;
      if (width === tickerWidth && frames.get("league-wire")?.style.width === `${Math.max(200, width)}px`) return;
      tickerWidth = width;
      if (!disposed && foot.classList.contains("has-ticker") && frames.get("league-wire")?.parentElement === ticker) sizeFrame("league-wire", Math.max(200, width), 31);
    });
    tickerObserver.observe(ticker);
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        if (disposed) return;
        layoutPage();
        if (foot.classList.contains("has-ticker")) sizeFrame("league-wire", Math.max(200, ticker.clientWidth || 600), 31);
      });
    });
    observer.observe(viewport);
    // A full-size page sizes itself from its contents (how many rows a table has): when a section's contents arrive
    // or change, lay the page out again.
    // During a sim the page changes many times a second; laying it out again each time (every size cleared, then the
    // whole page measured) was a good part of the work the page did while simming, so it waits a second at most
    // (the speed pass, 2026-12-10). The pages hold their sizes from one day to the next.
    let fullFrame = 0, fullTimer = 0;
    const layoutChanged = () => { fullFrame = 0; if (!disposed && pageEls.get(currentPage)?.classList.contains("is-full")) layoutPage(); };
    // Draft-night playback swaps panels for each pick the same way (pass 2, 2026-12-13: about 300 ms of layout a pick).
    const fullWatch = new MutationObserver(() => {
      if (appState()?.simulationRunning || appState()?.draftPlaybackRunning) {
        if (!fullTimer) fullTimer = setTimeout(() => { fullTimer = 0; cancelAnimationFrame(fullFrame); fullFrame = requestAnimationFrame(layoutChanged); }, 1000);
        return;
      }
      cancelAnimationFrame(fullFrame);
      fullFrame = requestAnimationFrame(layoutChanged);
    });

    buildPages();
    for (const el of pageEls.values()) if (el.classList.contains("is-full")) fullWatch.observe(el.querySelector(".pages-stage"), {childList: true, subtree: true});

    // ---- Which page opens. Home is where you land: when a save loads, when a new phase begins, and whenever a job
    // starts to block the clock (Stage A decision 1). Otherwise you stay on the page you were on, so a sim run from
    // Schedule or a pick made in the draft room does not throw you out of it. A step screen that is still there after a
    // phase change (the draft room, from the lottery to the board to the results) keeps you too.
    // Where Home lands: the phase's own tab while one is on (the draft, the checklist, free agency, the playoffs),
    // Today otherwise.
    const homeId = () => visiblePages().find(page => page.phaseHome && groupOf(page) === "home")?.id || "home";
    function landingPage() {
      const listed = visiblePages().filter(page => !page.slideshow);
      const remembered = lastPage.get(saveKey);
      const stays = remembered && listed.some(page => page.id === remembered);
      const blocking = progress()?.blockingKey?.() || "";
      const newlyBlocked = blocking && blocking !== (lastBlocking.get(saveKey) || "");
      lastBlocking.set(saveKey, blocking);
      if (newlyBlocked && lastPage.has(saveKey)) window.GameSound?.play("must");
      const called = homeCalled;
      homeCalled = false;
      if (!listed.some(page => page.id === "home")) return stays ? remembered : listed[0]?.id || "home";
      if (!stays || newlyBlocked || called) return homeId();
      if (ctx.entering && !isStep(listed.find(page => page.id === remembered))) return homeId();
      return remembered;
    }

    const api = {
      homeId,
      owns: (id) => owned.has(id),
      showDetail,
      closeDetail,
      paint,
      show,
      showPage,
      isShown: (id) => (currentPage === DETAIL && detailStack.at(-1) === id) || Boolean(currentPage && slotOn(currentPage, id)) || (id === "league-wire" && foot.classList.contains("has-ticker")),
      fitContent: (id) => { if (currentPage && slotOn(currentPage, id)) layoutPage(); },
      updateOfferCount() {   // waiting offers are counted in the To Do list only (user, 2026-12-05)
        renderProgress();   // the to-do list's "N waiting" line (it lagged after a trade talk was answered)
        renderNav();
        const page = PAGES.find(item => item.id === currentPage);
        if (page) { renderTabs(page); renderControls(page); }
      },
      preview(id) {
        if (!previewReturn) previewReturn = currentPage;
        show(id);
      },
      endPreview() {
        if (previewReturn && previewReturn !== currentPage) showPage(previewReturn);
        previewReturn = null;
      },
      ready() {
        // A player page open before a refresh (or restored with the save) opens again over its page.
        const open = [...nodes.keys()].filter(id => id.startsWith("player-card-") && layout[id]?.visible && !node(id).card.classList.contains("clipboard-player-card--coach"));
        const remembered = (openDetails.get(saveKey) || []).filter(id => open.includes(id));
        // A new save's Welcome is only left by finishing or skipping it, so a redraw behind it never closes it.
        showPage(landingPage(), {keepSlideshow: document.body.classList.contains("welcome-locked")});
        for (const id of [...open.filter(id => !remembered.includes(id)), ...remembered]) showDetail(id, {reopen: true});
      },
      dispose() {
        if (currentPage && currentPage !== DETAIL) noteForRedraw(pageEls.get(currentPage), currentPage);
        disposed = true;
        if (attached === api) attached = null;
        observer.disconnect();
        tickerObserver.disconnect();
        fullWatch.disconnect();
        cancelAnimationFrame(fullFrame);
        dockObserver.disconnect();
        slideshowWatch?.disconnect();
        cancelAnimationFrame(resizeFrame);
        dashboard.removeEventListener("click", onClick);
        document.removeEventListener("click", onSlideshowNav, true);
        document.removeEventListener("keydown", onKey);
        window.removeEventListener("season-slideshow-closed", onSlideshowClosed);
      },
      current: () => currentPage,
      goFirstJob,
      renderProgress,
    };
    attached = api;
    return api;
  }

  // The game stopped by itself: show Home now, and keep it through the render that follows.
  function landHome() {
    homeCalled = true;
    try { attached?.showPage(attached.homeId?.() || "home"); } catch { /* the next render lands there */ }
  }

  // Open a tab by its id (the to-do list's jobs, scripts).
  const go = (pageId) => Boolean(attached?.showPage(pageId));

  const goFirstJob = () => Boolean(attached?.goFirstJob());

  // A sideways strip (Home, and a player's pages): a mouse wheel or a sideways swipe moves it, and a list in it that
  // scrolls up and down takes the wheel only once clicked.
  function wireStrip(holder) {
    if (holder.pagesStripWired) return;
    holder.pagesStripWired = true;
    // A mouse wheel or a sideways swipe moves the strip, wherever the pointer is (UI notes Dec 7, 8th batch: a
    // list under the pointer used to catch the wheel and stop the strip). A list that scrolls up and down takes
    // the wheel only once it is clicked, and lets go when the pointer leaves it. A box with nothing to scroll never
    // takes it: its sideways swipe used to be swallowed there, stranding you on the page (user, 2026-12-07).
    const overflows = (node) => node.scrollHeight > node.clientHeight + 1;
    const listUnder = (target) => {
      for (let node = target; node && node !== holder; node = node.parentElement) {
        if (node.classList.contains("depth-body")) continue;   // home-depth.js has its own click-to-scroll
        if (node.classList.contains("front-storylist")) return node;   // always click-to-scroll, long or short
        if (overflows(node) && /(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
      }
      return null;
    };
    const widerThanItsBox = (target) => {
      for (let node = target; node && node !== holder; node = node.parentElement) {
        if (node.scrollWidth > node.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(node).overflowX)) return true;
      }
      return false;
    };
    holder.addEventListener("wheel", (event) => {
      const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      // A clicked list keeps the wheel wherever the mouse goes, until Escape or a click elsewhere
      // (user, 2026-12-08): the strip holds still and an up-and-down wheel scrolls that list.
      const held = holder.querySelector(".is-scroll-on");
      if (held && overflows(held)) {
        if (sideways ? widerThanItsBox(event.target) : held.contains(event.target)) return;
        if (!sideways) held.scrollTop += event.deltaY;
        event.preventDefault();
        return;
      }
      if (sideways && widerThanItsBox(event.target)) return;
      holder.scrollLeft += sideways ? event.deltaX : event.deltaY;
      event.preventDefault();
    }, {passive: false});
    // A drop-down in a list (an award race) belongs to the list even before it is long enough to scroll: opening it is
    // what makes it long, and the list keeps the wheel (UI notes Dec 11: "when you click a drop down you are still on
    // this page, you shouldn't need to click to scroll again").
    const dropDownList = (target) => {
      if (!target.closest?.("summary")) return null;
      for (let node = target; node && node !== holder; node = node.parentElement) {
        if (node.classList.contains("depth-body")) return null;
        if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
      }
      return null;
    };
    // A drop-down that holds its own scrolling list (Your job's "What moved it") gives that list the wheel once it has
    // opened: the list inside is what grows, not the box around it (pass 4, 2026-12-14: the wheel moved the whole page
    // instead). Decided on "toggle", after the click: at the press the drop-down is still closed and its list unmeasured.
    holder.addEventListener("toggle", (event) => {
      const box = event.target;
      if (box?.tagName !== "DETAILS" || !holder.contains(box)) return;
      if (!box.open) { box.querySelectorAll(".is-scroll-on").forEach((node) => node.classList.remove("is-scroll-on")); return; }
      const inside = [...box.querySelectorAll("*")].find((node) => node.scrollHeight > node.clientHeight && /(auto|scroll)/.test(getComputedStyle(node).overflowY));
      if (!inside) return;
      holder.querySelectorAll(".is-scroll-on").forEach((node) => { if (node !== inside) node.classList.remove("is-scroll-on"); });
      inside.classList.add("is-scroll-on");
    }, true);
    holder.addEventListener("pointerdown", (event) => {
      // Under the "Click to scroll" veil the list ignores the pointer (so nothing in it lights up or shows a tip): the
      // press lands on the list's parent, and the veiled list is the one pressed (Pass 3).
      const veiled = veiledAt(event);
      const list = (veiled && !veiled.classList.contains("depth-body") ? veiled : null) || listUnder(event.target) || dropDownList(event.target) || event.target.closest?.(".is-scroll-on");
      holder.querySelectorAll(".is-scroll-on").forEach((node) => { if (node !== list) node.classList.remove("is-scroll-on"); });
      if (!list || list.classList.contains("is-scroll-on")) return;
      list.classList.add("is-scroll-on");
      // Taking the wheel brings the whole screen holding the list into view (UI notes Dec 11): no half-scrolled strip.
      // Not on a press on a control that acts on this click (DIRECT): sliding now would move it out from under the
      // pointer and lose the click (pass 1, Dec 13). A drop-down (an award race) lines it up once its click has opened
      // it (review, round 2); other controls never slide it, since a menu or card they open closes on any scroll
      // (review, round 3). A name or button under the veil only takes the wheel, so its press lines the screen up.
      const control = event.target.closest?.(DIRECT);
      if (!control) globalThis.HomeDesk?.snapTo?.(list);
      else if (control.matches("summary")) globalThis.HomeDesk?.snapAfterPress?.(control, list);
    });
  }

  // "Click to scroll" (user, 2026-12-07): wherever the wheel moves the strip until you click (the lists above, and Home's
  // depth chart), hovering washes the area white and says so, and that first click only takes the wheel: it opens
  // nothing. Sliders, boxes and menus work at once.
  // What acts on its first click inside a scrolling strip (clickToScroll) and never slides the strip on its press. Names
  // and other buttons are not on it: their first click only takes the wheel (the Dec 7 rule; pass 1 let them act at
  // once and the user restored the rule on Dec 13).
  // A sign-and-trade's and the cap sheet's own buttons are a form's, not a list's: they act at once too. The check's
  // answer makes the panel long enough to scroll, and the next press (Propose) was thrown away (pass 9.1).
  const DIRECT = "input, select, label, summary, .season-minute-rest, .depth-release, .depth-deal, [data-fa-edge] button, [data-fa-renounce]";

  // The area the veil covers right now (null when none), and where the pointer is. Shared with wireStrip's press.
  let veiledArea = null;
  const lastPoint = {x: -1, y: -1};
  const pointIn = (area, x, y) => {
    if (!area?.isConnected) return false;
    const box = area.getBoundingClientRect();
    return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  };
  const veiledAt = (event) => veiledArea && !event.target.closest?.(DIRECT) && pointIn(veiledArea, event.clientX, event.clientY) ? veiledArea : null;

  function clickToScroll() {
    if (typeof document === "undefined" || !document.addEventListener) return;
    const STRIP = ".pages-full-holder.is-strip, .player-page-strip";
    // A contract button opens its menu at once too (UI notes Dec 10 night), and so does a drop-down (an award race): the
    // same click opens it and gives its list the wheel (UI notes Dec 11).
    const waiting = (target) => {
      const holder = target.closest?.(STRIP);
      if (!holder || target.closest(DIRECT)) return null;
      const chart = target.closest(".season-depth-panel .depth-body");
      // The team chart and Home's storylines ask for the click whether or not they are long enough to scroll today.
      if (chart) return chart.closest(".depth").hasAttribute("data-scrolling") ? null : chart;
      const stories = target.closest(".front-storylist");
      if (stories) return stories.classList.contains("is-scroll-on") ? null : stories;
      for (let node = target; node && node !== holder; node = node.parentElement) {
        if (node.scrollHeight > node.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node.classList.contains("is-scroll-on") ? null : node;
      }
      return null;
    };
    // Where the pointer is, for an element that hides under the veil: the area is still the thing to cover.
    const stillWaiting = (area) => {
      if (!area?.isConnected) return false;
      if (area.classList.contains("depth-body")) return !area.closest(".depth").hasAttribute("data-scrolling");
      return !area.classList.contains("is-scroll-on");
    };
    // The area the veil covers for a pointer event: its own element's area, else the one already under the veil.
    const areaFor = (event) => {
      const target = event.target;
      if (!target?.closest) return null;
      const direct = Boolean(target.closest(DIRECT)) && Boolean(target.closest(STRIP));
      const inHolder = Boolean(target.closest(STRIP));
      const own = waiting(target);
      const kept = inHolder && veiledArea && stillWaiting(veiledArea) ? veiledArea : null;
      const inside = kept ? pointIn(kept, event.clientX, event.clientY) : false;
      return globalThis.RotationHold.veilFor({area: own, direct, over: kept, inside});
    };
    let veil = null, over = null, taking = false, keep = null;
    // While the veil is up its area is marked and ignores the pointer (card-pages.css), so the rows under it neither light
    // up on hover nor show a tooltip: only the veil answers (UI notes Dec 10; pass 3).
    const marks = document.getElementsByClassName("is-veiled");   // live: costs nothing when empty
    const hide = () => {
      veil?.remove(); keep?.disconnect(); veil = null; over = null; veiledArea = null;
      // Every mark, not only the current area's: a chart copied or redrawn while the veil was up can carry a stale one,
      // and a marked area ignores the pointer for good.
      while (marks.length) marks[0].classList.remove("is-veiled");
    };
    const place = () => {
      if (!veil || !over?.isConnected) return;
      const box = over.getBoundingClientRect();
      Object.assign(veil.style, {visibility: "", left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`});
    };
    const show = (area) => {
      if (area === over) { if (!area.classList.contains("is-veiled")) area.classList.add("is-veiled"); place(); return; }
      hide();
      over = area;
      veiledArea = area;
      area.classList.add("is-veiled");
      veil = document.createElement("div");
      veil.className = "scroll-veil";
      veil.setAttribute("aria-hidden", "true");
      veil.innerHTML = "<b>Click to scroll</b>";
      document.body.appendChild(veil);
      place();
      // A chart redrawn in place can drop the mark with the rest of its attributes: it is put back.
      if (typeof MutationObserver === "function") {
        keep ||= new MutationObserver(() => { if (over && !over.classList.contains("is-veiled")) over.classList.add("is-veiled"); });
        keep.observe(area, {attributes: true, attributeFilter: ["class"]});
      }
    };
    // The veil follows what is under a pointer that has not moved: the chart redrawn during a sim, a key that lets go
    // of the wheel, the wheel stopping, a screen sliding into place. It asks which element is under the pointer again
    // (the old area may be gone) and covers whatever is waiting there.
    let timer = 0;
    const sync = () => {
      timer = 0;
      if (lastPoint.x < 0) return;
      if (over && !over.isConnected) hide();
      // A veiled area ignores the pointer, so ask what sits at the point with every mark off.
      const marked = over;
      while (marks.length) marks[0].classList.remove("is-veiled");
      const at = document.elementFromPoint(lastPoint.x, lastPoint.y);
      if (marked?.isConnected) marked.classList.add("is-veiled");
      if (!at || at.closest("#modalRoot, [role='menu'], .ask-confirm-root, .depth-deal-pop, .depth-plan-pop, .scroll-veil")) { if (!at?.closest?.(".scroll-veil")) hide(); return; }
      const area = waiting(at);
      if (area && !at.closest(DIRECT)) show(area); else hide();
    };
    const later = (ms = 30) => { clearTimeout(timer); timer = setTimeout(sync, ms); };
    window.addEventListener("pointermove", (event) => {
      lastPoint.x = event.clientX; lastPoint.y = event.clientY;
      const area = areaFor(event);
      if (area) show(area); else hide();
    }, {capture: true, passive: true});
    // A wheel moves the strip under a still pointer: no veil while it moves, and the veil is asked for again once it stops.
    // The veil's wash hides at once, but its area keeps ignoring the pointer, so nothing lights up while the page moves.
    window.addEventListener("wheel", () => { if (veil) veil.style.visibility = "hidden"; later(180); }, {capture: true, passive: true});
    document.documentElement.addEventListener("pointerleave", () => { lastPoint.x = -1; hide(); });
    // Noted before the click handlers that take the wheel run, so the click that follows can be held back.
    window.addEventListener("pointerdown", (event) => {
      lastPoint.x = event.clientX; lastPoint.y = event.clientY;
      taking = Boolean(areaFor(event));
    }, true);
    // A press that never becomes a click (dragged away, cancelled) must not hold back a later click from the keyboard.
    const letGo = () => setTimeout(() => { taking = false; }, 0);
    window.addEventListener("pointerup", letGo, true);
    window.addEventListener("pointercancel", letGo, true);
    window.addEventListener("click", (event) => {
      if (!taking) return;
      taking = false;
      hide();
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        document.querySelectorAll(":is(.pages-full-holder.is-strip, .player-page-strip) .is-scroll-on").forEach((node) => node.classList.remove("is-scroll-on"));
        later();
      }
    });
    window.addEventListener("resize", () => later());
    document.addEventListener("scroll", () => { if (over) later(); }, true);
    // A redraw under a pointer that has not moved: the veiled area is gone from the page, so the veil asks again.
    if (typeof MutationObserver === "function") {
      const gone = new MutationObserver(() => { if (over && !over.isConnected) later(); });
      const start = () => document.body && gone.observe(document.body, {childList: true, subtree: true});
      if (document.body) start(); else document.addEventListener("DOMContentLoaded", start, {once: true});
    }
  }
  clickToScroll();

  window.CardPages = Object.freeze({enabled, setMode, attach, landHome, go, goFirstJob, wireStrip, current: () => attached?.current?.() ?? null,
    // The sidebar's job list and the year strip, redrawn where they are (a draft pick's room; app-clipboard.js).
    refreshProgress: () => attached?.renderProgress?.(), keepScrolls, PAGES, GROUPS, PAGE_CARD_IDS});
  enabled();
})();
