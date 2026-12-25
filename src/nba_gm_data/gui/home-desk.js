/* home-desk.js: the pieces that tie Home's sideways page together.
   1. Home is one page that scrolls sideways (card-pages.js homeLayout): Today, Roster, League, Office side by side.
      It has no buttons of its own and does not snap (user, 2026-12-08, night: "I want just the one page that scrolls
      horizontally"). The arena behind the glass slides with the scroll. On any other page one button leads back to
      Home (the sidebar has no page buttons, user 2026-12-08); [ and ] still move a screen at a time.
   2. Two tools that open from the sidebar (user, 2026-12-08: the block and the wants "are tools rather than things to
      put on the home page"): "Trade block" lists every player and pick you could trade, most valuable first, each
      with a button that puts it on your block or takes it off; "Trade wants" is the wants list with its editor.
   3. "Recommended" in both tools: what a front office in your place would publish, shown first, then accepted in one
      click. The block comes from the score computer teams use for their own blocks (the server sends it with the
      team's assets); the wants are the suggestions the wants editor already offered one at a time.
   4. The award races on the League screen: every race as a small table (the leader and the next three), and the
      All-NBA, All-Defense and All-Rookie teams as they would be picked today (dashboard_metrics.award_watch_payload). */
(() => {
  "use strict";

  const esc = (value) => escapeHtml(value ?? "");
  const attr = (value) => escapeAttr(value ?? "");
  const BLOCK_ROOM = 6;   // players and picks together (set_team_block)

  // ---- 1. The sideways page.
  const SCREENS = {bracket: "Playoffs", today: "Today", team: "Roster"};
  const homePage = () => document.querySelector('[data-pages-page="home"]:not([hidden])');
  const holderOf = () => homePage()?.querySelector(".pages-full-holder.is-strip") || null;
  const columnsOf = (box) => [...(box?.querySelectorAll("[data-home-screen]") || [])].filter((column) => column.querySelector(".pages-slot"));
  const reduced = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  let picker = null;

  // Slide Home to a screen ("office") or to the column holding a section ("team-block").
  function jump(target, {smooth = true} = {}) {
    let box = holderOf();
    if (!box) { globalThis.CardPages?.go?.("home"); box = holderOf(); }
    const el = box?.querySelector(`[data-home-screen="${target}"]`) || box?.querySelector(`[data-pages-slot="${target}"]`)?.closest("[data-share]");
    if (!box || !el) return false;
    const left = box.scrollLeft + el.getBoundingClientRect().left - box.getBoundingClientRect().left;
    box.scrollTo({left: Math.round(left), behavior: smooth && !reduced() ? "smooth" : "auto"});
    return true;
  }

  // A list or the depth chart that takes the wheel on a click brings its whole screen into view (UI notes Dec 11: "snap
  // it horizontally onto the page so we don't end up ... needing to press escape just to scroll a small amount"). The
  // strip itself still never snaps while you scroll it; only this click lines a screen up.
  function snapTo(el) {
    const box = holderOf();
    const screen = el?.closest?.("[data-home-screen]");
    if (!box || !screen || !box.contains(screen)) return false;
    if (Math.abs(screen.getBoundingClientRect().left - box.getBoundingClientRect().left) < 2) return false;
    return jump(screen.dataset.homeScreen);
  }

  // A press on a drop-down acts first, then its screen lines up (pass 1: sliding the strip on the press moved the
  // drop-down out from under the pointer and lost the click). Only when the press ends on the same drop-down; a press
  // that is cancelled or dragged away leaves nothing behind for a later click.
  function snapAfterPress(control, el) {
    const up = (event) => {
      window.removeEventListener("pointercancel", cancel, true);
      if (!control.isConnected || !control.contains(event.target)) return;
      setTimeout(() => { if (!document.querySelector(".pages-shell.is-detail")) snapTo(el); }, 0);
    };
    const cancel = () => window.removeEventListener("pointerup", up, true);
    window.addEventListener("pointerup", up, {once: true, capture: true});
    window.addEventListener("pointercancel", cancel, {once: true, capture: true});
  }

  // The screen most in view: the last one whose left edge is past the two-fifths line; the last when scrolled to the end.
  function chosenIndex(box, columns) {
    const line = box.getBoundingClientRect().left + box.clientWidth * .4;
    let at = 0;
    columns.forEach((column, index) => { if (column.getBoundingClientRect().left <= line) at = index; });
    if (box.scrollLeft + box.clientWidth >= box.scrollWidth - 4) at = columns.length - 1;
    return at;
  }

  // In the playoffs the two tabs name what is on screen: the bracket is Home's first screen, so scrolling to it lights
  // Playoffs (the tab itself still opens the bracket with its tables), and scrolling on lights Today.
  function light() {
    const box = holderOf(), tabs = document.querySelector(".pages-tabs");
    const columns = columnsOf(box);
    if (!tabs || !columns.some((column) => column.dataset.homeScreen === "bracket")) return;
    const on = columns[chosenIndex(box, columns)].dataset.homeScreen === "bracket" ? "home-playoffs" : "home";
    for (const tab of tabs.querySelectorAll("[data-pages-go]")) tab.setAttribute("aria-selected", String(tab.dataset.pagesGo === on));
  }

  // One screen back or on ([ and ] on the keyboard). False at either end.
  function step(by) {
    const box = holderOf(), columns = columnsOf(box);
    if (!box || columns.length < 2) return false;
    const next = columns[chosenIndex(box, columns) + by];
    return Boolean(next) && jump(next.dataset.homeScreen);
  }

  // The arena behind the glass slides with the scroll (arena.js).
  const mark = () => globalThis.ArenaBackdrop?.place?.();

  // The page on screen, and whether it is one of Home's own (Today, or the draft, free agency... while they are on).
  // The only others are the step screens (keep or replace your coach): the picker is a Home button there.
  function awayFromHome() {
    const id = document.querySelector("[data-pages-page]:not([hidden])")?.dataset.pagesPage || "";
    const page = (globalThis.CardPages?.PAGES || []).find((item) => item.id === id);
    return Boolean(page) && page.group !== "home";
  }

  // Called whenever the page changes or is laid out again (card-pages.js).
  function sync() {
    const box = holderOf();
    const sheet = document.querySelector(".pages-sheet");
    const away = awayFromHome();
    if (!sheet || !away) picker?.remove();
    if (!sheet) return;
    if (away) {
      if (!picker) {
        picker = document.createElement("nav");
        picker.className = "home-screens";
        picker.setAttribute("aria-label", "Home");
        picker.innerHTML = `<button type="button" data-home-back><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Home</button>`;
      }
      // Beside the date when the clock is up (its left third is free); otherwise a row of its own above the page.
      const clock = sheet.querySelector(":scope > .day-clock");
      if (clock ? picker.parentNode !== clock : picker.parentNode !== sheet) (clock || sheet).prepend(picker);
      picker.classList.toggle("is-row", !clock);
      picker.classList.add("is-away");
      // The clock mounts after the first page is drawn: move in beside the date when it does.
      if (!sheet.homeDeskWatch) {
        sheet.homeDeskWatch = true;
        new MutationObserver(() => { if (picker?.isConnected && picker.parentNode === sheet && sheet.querySelector(":scope > .day-clock")) sync(); }).observe(sheet, {childList: true});
      }
      globalThis.ArenaBackdrop?.place?.();
      return;
    }
    if (!box) { globalThis.ArenaBackdrop?.place?.(); return; }
    if (!box.homeDeskWatch) {
      box.homeDeskWatch = true;
      let queued = false;
      box.addEventListener("scroll", () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; mark(); light(); });
      }, {passive: true});
    }
    // Placed just before the next paint: measured here, in the middle of a redraw, it laid the page out an extra time
    // (about 50 ms at the end of every sim, pass 3, 2026-12-14).
    requestAnimationFrame(() => { mark(); light(); });
  }

  // Today means the Today screen, also when Home was left on the bracket. After the page has been laid out again.
  if (typeof document !== "undefined") document.addEventListener("click", (event) => {
    if (event.target.closest?.('.pages-tabs [data-pages-go="home"]')) setTimeout(() => { jump("today"); }, 80);
  }, true);

  // ---- 2. The trade block tool: your assets, each with its place on the block.
  function payload() {
    const saved = state.data?.assetsDesktop;
    if (!saved?.payload || saved.dashboard !== state.data.dashboard) return null;
    if (typeof assetsContextKey === "function" && saved.key !== assetsContextKey()) return null;
    return saved.payload;
  }
  const mine = (data) => Boolean(data) && teamLabel(data.team) === userTeam();
  const onBlock = (data) => new Set([...(data?.team_block_player_ids || []), ...(data?.team_block_pick_ids || [])]);
  const SORTS = {
    name: (row) => String(row.name || "").split(" ").slice(-1)[0].toLowerCase(),
    position: (row) => ["PG", "SG", "SF", "PF", "C"].indexOf(String(row.position || "").split(/[/-]/)[0]),
    age: (row) => Number(row.age) || 0,
    overall: (row) => Number(row.ratings?.overall) || 0,
    value: (row) => Number(row.trade_value) || 0,
  };
  const sortNow = () => state.homeAssetsSort || {key: "value", direction: "desc"};

  function toggle(id, kind, listed, full, editable, label) {
    if (!editable) return listed ? `<b class="desk-on">On block</b>` : "<span></span>";
    if (listed) return `<span class="desk-listed"><button type="button" class="desk-find" data-block-find-trade="${attr(id)}" data-block-kind="${kind}" data-block-team="${attr(userTeam())}" title="Find trades for ${attr(label)}">Find</button><button type="button" class="desk-toggle is-on" data-desk-block="${attr(id)}" data-desk-kind="${kind}" data-desk-remove aria-pressed="true" title="Take ${attr(label)} off your block">On block</button></span>`;
    return `<button type="button" class="desk-toggle" data-desk-block="${attr(id)}" data-desk-kind="${kind}" aria-pressed="false" ${full ? `disabled title="Your block holds ${BLOCK_ROOM}"` : `title="Put ${attr(label)} on your block"`}>Add</button>`;
  }

  // A pick's picture in the block list: its team's badge, or for a swap the first two teams' badges overlapped (the label
  // beside it names them all). The full swap glyph (every team, an arrow) is too wide for this column (user, 2026-12-09).
  function pickArt(pick) {
    if (typeof pickLogoMarkup !== "function") return "";
    const view = pick.pick_presentation || {};
    const swap = pick.kind === "pick_swap" || Boolean(view.is_swap) || Boolean(view.nested_entitlement);
    const listed = pick.kind === "pick_swap" && !pick.display_only ? view.asset_team_abbrevs : view.team_abbrevs;
    const named = pick.original_team_abbrevs || (pick.original_team_ids || []).map((id) => String(id).replace(/^team_/, "").toUpperCase());
    const own = typeof pickTeamAbbrev === "function" ? pickTeamAbbrev(pick) : "";
    let teams = [...new Set((listed?.length ? listed : swap && named.length ? named : [own]).filter(Boolean))];
    if (view.front_team_abbrev && teams.includes(view.front_team_abbrev)) teams = [view.front_team_abbrev, ...teams.filter((team) => team !== view.front_team_abbrev)];
    const shown = swap ? teams.slice(0, 2) : teams.slice(0, 1);
    return `<span class="draft-asset-glyph desk-pick-glyph${shown.length > 1 ? " is-pair" : ""}"><span class="draft-asset-logos">${shown.map((team, index) => pickLogoMarkup(team, shown.length - index)).join("")}</span></span>`;
  }

  // ---- "Show for each player" tick boxes (UI notes Dec 11: "these player tables should have the checkboxes we have in
  // the rest of our game"). The same boxes and lines as the offers, the free-agent market and the offseason checklist
  // (OFFER_VIEWS and offerReadoutLines, app-trade-tiles.js): a line under each player for each box ticked, any number at
  // once, none by default so the lists stay compact. The table already has an OVR column, so Ratings is OFF and DEF and
  // Outlook has no "Now" (no figure twice).
  const blockViewList = () => (typeof OFFER_VIEWS !== "undefined" ? OFFER_VIEWS : []);
  const blockShownViews = () => blockViewList().map(([id]) => id).filter((id) => (state.blockViews || []).includes(id));
  const blockViewsBar = () => {
    const shown = blockShownViews();
    return `<div class="desk-views"><span>Show</span><div class="tr-filter" role="group" aria-label="What to show for each player">${blockViewList().map(([id, label]) => `<button type="button" data-desk-show="${id}" aria-pressed="${shown.includes(id)}" class="${shown.includes(id) ? "active" : ""}">${label}</button>`).join("")}</div></div>`;
  };
  const blockAssets = new Map();
  function blockReadoutLines(asset) {
    if (typeof offerReadoutLines !== "function") return "";
    const saved = state.offerViews;
    state.offerViews = blockShownViews();
    try { return offerReadoutLines(asset, {overall: true}); } finally { state.offerViews = saved; }
  }
  // Other teams' rows carry OFF and DEF on the row itself; the lines read them from `ratings` as your own rows do.
  function blockReadout(row) {
    const asset = {...row, id: row.id || row.player_id, ratings: row.ratings || {overall: row.overall, offense: row.offense, defense: row.defense}};
    blockAssets.set(String(asset.id), asset);
    return `<div class="desk-readout" role="row"><span class="ck-readout desk-ro" data-desk-asset="${attr(asset.id)}">${blockReadoutLines(asset)}</span></div>`;
  }
  // Projected ratings arrive a moment after they are first asked for (offerOutlookCell): draw them in when they do.
  function settleBlockOutlook(tries = 8) {
    const waiting = () => [...(toolRoot()?.querySelectorAll('.desk-ro [data-offer-show="outlook"] .tr-ro-body') || [])].filter((body) => /…/.test(body.textContent));
    if (!waiting().length || tries <= 0) return;
    setTimeout(() => {
      waiting().forEach((body) => { body.innerHTML = offerOutlookCell(body.closest(".desk-ro").dataset.deskAsset, {now: false}); });
      settleBlockOutlook(tries - 1);
    }, 700);
  }
  function chooseBlockView(view) {
    if (!blockViewList().some(([id]) => id === view)) return;
    const shown = blockShownViews();
    state.blockViews = shown.includes(view) ? shown.filter((id) => id !== view) : [...shown, view];
    toolRoot()?.querySelectorAll("[data-desk-show]").forEach((button) => {
      const on = state.blockViews.includes(button.dataset.deskShow);
      button.setAttribute("aria-pressed", String(on));
      button.classList.toggle("active", on);
    });
    toolRoot()?.querySelectorAll(".desk-ro[data-desk-asset]").forEach((box) => {
      const asset = blockAssets.get(box.dataset.deskAsset);
      if (asset) box.innerHTML = blockReadoutLines(asset);
    });
    settleBlockOutlook();
  }

  // ---- Another tab: any other team's block (user, 2026-12-11). Arrows and a drop-down step through the teams; the
  // first stop is the league's best players on the block. The pop-up keeps its size: this is the same fixed-height desk.
  const blockViewTabs = (view) => `<div class="rb-pill" role="group" aria-label="Whose block">${[["mine", "Your block"], ["others", "Other teams"]].map(([id, text]) => `<button type="button" data-desk-view="${id}" aria-pressed="${id === view}">${text}</button>`).join("")}</div>`;
  const otherTeams = () => (state.teams || []).map((team) => team.abbrev).filter((abbrev) => abbrev && abbrev !== userTeam()).sort();
  const othersStops = () => ["", ...otherTeams()];   // "" is the league-wide list
  const othersStop = () => (othersStops().includes(state.homeBlockTeam) ? state.homeBlockTeam : "");
  function othersBlockMarkup(data) {
    const stops = othersStops(), team = othersStop(), all = data.league_block || [];
    const rows = (team ? all.filter((row) => row.team_abbrev === team) : [...all].sort((a, b) => (Number(b.trade_value) || 0) - (Number(a.trade_value) || 0)).slice(0, 12))
      .sort((a, b) => (Number(b.trade_value) || 0) - (Number(a.trade_value) || 0));
    const options = stops.map((stop) => `<option value="${attr(stop)}"${stop === team ? " selected" : ""}>${stop ? esc(stop) : "Top of the league"}</option>`).join("");
    const body = rows.map((row) => `<div class="desk-row" role="row">
        <span class="desk-face">${playerHeadshotMarkup(row, "roster-player-headshot")}</span>
        <button type="button" class="desk-name" data-dashboard-player-card="${attr(row.player_id)}">${playerNameWithInjuryMarkup(row)}</button>
        <span>${esc(row.position || "—")}</span><span>${Math.floor(Number(row.age) || 0) || "—"}</span>
        <span class="desk-rating">${compactRatingBar(row.overall)}</span>
        <span class="desk-value">${blockValueBar(row.trade_value)}</span>
        <span class="desk-listed"><button type="button" class="desk-find" data-block-find-trade="${attr(row.player_id)}" data-block-kind="player" data-block-team="${attr(row.team_abbrev)}" title="Find trades for ${attr(row.name)}">Find</button></span>
      </div>${blockReadout(row)}`).join("");
    return `<section class="desk desk-tool desk-assets is-others" data-desk-assets>
      <header class="desk-tool-head">${blockViewTabs("others")}${blockViewsBar()}
        <span class="desk-team-step"><button type="button" data-desk-team-step="-1" aria-label="Previous team">‹</button><select data-desk-team-pick aria-label="Team">${options}</select><button type="button" data-desk-team-step="1" aria-label="Next team">›</button></span>
        <span class="desk-count"><b>${rows.length}</b> on ${team ? `<span class="team-link"${typeof teamPageAttr === "function" ? teamPageAttr(team) : ""}>${esc(team)}</span>'s` : "the league's"} block</span></header>
      <div class="desk-table is-players">
        <div class="desk-cols" role="row"><span></span><span class="is-left">Player</span><span>Pos</span><span>Age</span><span>OVR</span><span>Value</span><span>Trade</span></div>
        <div class="desk-rows">${body || `<p class="front-none">${team ? esc(team) + " has nobody on the block." : "Nobody is on the block around the league."}</p>`}</div>
      </div>
    </section>`;
  }

  function assetsMarkup() {
    const data = payload();
    const editable = mine(data) && !state.simulationRunning;
    if (!data) return `<section class="desk desk-tool desk-assets" data-desk-assets><p class="front-none">${esc(typeof assetsErrorForContext === "function" && assetsErrorForContext() || "Loading…")}</p></section>`;
    const listed = onBlock(data), full = listed.size >= BLOCK_ROOM;
    const sort = sortNow(), by = SORTS[sort.key] || SORTS.value, way = sort.direction === "asc" ? 1 : -1;
    const players = [...(data.players || [])].sort((a, b) => {
      const left = by(a), right = by(b);
      return (left < right ? -1 : left > right ? 1 : 0) * way || (Number(b.trade_value) || 0) - (Number(a.trade_value) || 0);
    });
    const head = (key, label) => `<span${sort.key === key ? ` aria-sort="${sort.direction === "asc" ? "ascending" : "descending"}"` : ""}><button type="button" data-desk-sort="${key}">${label}</button></span>`;
    const playerRows = players.map((row) => `<div class="desk-row${listed.has(row.id) ? " is-listed" : ""}" role="row">
        <span class="desk-face">${playerHeadshotMarkup(row, "roster-player-headshot")}</span>
        <button type="button" class="desk-name" data-dashboard-player-card="${attr(row.id)}">${playerNameWithInjuryMarkup(row)}</button>
        <span>${esc(row.position || "—")}</span><span>${Math.floor(Number(row.age) || 0) || "—"}</span>
        <span class="desk-rating">${compactRatingBar(row.ratings?.overall)}</span>
        <span class="desk-value">${blockValueBar(row.trade_value)}</span>
        ${toggle(row.id, "player", listed.has(row.id), full, editable, row.name)}
      </div>${blockReadout(row)}`).join("");
    const picks = data.picks || [];
    const pickRows = picks.map((pick) => {
      const label = pick.label || `${pick.season} R${pick.round} ${pick.original_team_abbrev || ""}`;
      return `<div class="desk-row is-pick${listed.has(pick.id) ? " is-listed" : ""}" role="row" title="${attr(label)}">
        <span class="desk-face desk-pick-art">${pickArt(pick)}</span>
        <span class="desk-name">${esc(typeof compactPickEntitlementLabel === "function" ? compactPickEntitlementLabel(pick) : label)}</span>
        <span class="desk-value">${blockValueBar(pick.trade_value)}</span>
        ${toggle(pick.id, "pick", listed.has(pick.id), full, editable, label)}
      </div>`;
    }).join("");
    if (state.homeBlockView === "others") return othersBlockMarkup(data);
    return `<section class="desk desk-tool desk-assets" data-desk-assets>
      <header class="desk-tool-head">${blockViewTabs("mine")}<span class="desk-count"><b>${listed.size}</b> of ${BLOCK_ROOM} on your block</span>${blockViewsBar()}
        ${editable ? `<button type="button" class="desk-button is-star" data-home-recommend="block">Recommended</button>` : ""}</header>
      <div class="desk-table is-players">
        <div class="desk-cols" role="row"><span></span>${head("name", "Player")}${head("position", "Pos")}${head("age", "Age")}${head("overall", "OVR")}${head("value", "Value")}<span>Block</span></div>
        <div class="desk-rows">${playerRows || `<p class="front-none">Nobody on the roster.</p>`}</div>
      </div>
      <div class="desk-table is-picks">
        <div class="desk-cols" role="row"><span></span><span class="is-left">Draft pick</span><span>Value</span><span>Block</span></div>
        <div class="desk-rows">${pickRows || `<p class="front-none">No picks you can trade.</p>`}</div>
      </div>
    </section>`;
  }

  // The two lists keep where they were scrolled to through a redraw (a block change redraws the list).
  const tops = [0, 0];
  const toolRoot = () => (typeof els !== "undefined" && els.modalRoot) || document.getElementById("modalRoot");
  const lists = () => [...(toolRoot()?.querySelectorAll(".desk-assets .desk-rows") || [])];
  document.addEventListener("scroll", (event) => {
    if (!event.target?.classList?.contains("desk-rows")) return;
    const index = lists().indexOf(event.target);
    if (index >= 0) tops[index] = event.target.scrollTop;
  }, true);
  const restoreTops = () => lists().forEach((list, index) => { if (tops[index] && !list.scrollTop) list.scrollTop = tops[index]; });

  // ---- The two tools. A tool is a pop-up; a pop-up opened from inside it (Recommended, the wants editor) leads back
  // to it when it closes.
  const TOOLS = {block: "Trade block", wants: "Trade wants"};
  function wantsMarkup() {
    const assets = payload() || state.data?.tradeUser || null;
    return `<section class="desk desk-tool desk-wants assets-wants" data-desk-wants>
      <header class="desk-tool-head"><button type="button" class="desk-button is-star" data-home-recommend="wants">Recommended</button></header>
      <div class="assets-panel-body">${typeof teamWantsMarkup === "function" ? teamWantsMarkup(assets) : ""}</div>
    </section>`;
  }
  function wireTool(kind) {
    const root = toolRoot();
    if (!root) return;
    if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(root);
    if (kind === "block" && typeof wireLeagueBlockControls === "function") wireLeagueBlockControls(root);
    if (kind === "wants" && typeof wireTeamWants === "function") wireTeamWants(root, payload() || state.data?.tradeUser || null);
    restoreTops();
    if (kind === "block") settleBlockOutlook();
  }
  function drawTool(kind, fly = "") {
    watchPopUps();
    state.homeTool = kind;
    state.modal = {kind: "teamWants", title: TOOLS[kind], subtitle: "", body: kind === "block" ? assetsMarkup() : wantsMarkup(), homeTool: kind, flyFrom: fly};
    renderModal();
    if (fly && typeof standingsFlight === "function") standingsFlight(toolRoot()?.querySelector(".modal-shell"), false, fly);
    wireTool(kind);
  }
  async function openTool(kind, {fly = `.pages-tool[data-pages-tool="${kind}"]`} = {}) {
    if (!TOOLS[kind] || !state.currentSave) return;
    try {
      if (await globalThis.TradeDesk?.openList?.(kind)) return;   // a tab of the Trade Room (trade-desk-lists.js)
      if (kind === "wants") state.wantsTeam = userTeam();
      drawTool(kind, fly);
      if (!payload() && typeof loadAssetsDesktop === "function") {
        await loadAssetsDesktop();
        if (state.modal?.homeTool === kind) refreshAssets();
      }
    } catch (error) { showToast(error.message || String(error), true); }
  }
  // Called after the assets are read again or the block or the wants change (assets-desktop.js): the open tool redraws.
  function refreshAssets() {
    const kind = state.modal?.homeTool;
    const body = kind && toolRoot()?.querySelector(kind === "block" ? "[data-desk-assets]" : "[data-desk-wants]");
    if (!body) return;
    body.outerHTML = kind === "block" ? assetsMarkup() : wantsMarkup();
    wireTool(kind);
  }
  // When a pop-up that was opened from a tool closes, the tool comes back; closing the tool itself ends it.
  let toolShown = false;
  function watchPopUps() {
    const root = toolRoot();
    if (!root || root.homeDeskWatch) return;
    root.homeDeskWatch = true;
    new MutationObserver(() => {
      if (state.modal) { toolShown = Boolean(state.modal.homeTool); return; }
      const back = !toolShown && state.homeTool;
      toolShown = false;
      if (back && !state.simulationRunning) drawTool(back); else state.homeTool = null;
    }).observe(root, {childList: true});
  }

  // ---- 3. Recommended.
  // The block a front office in your place would list. Players the server scored (team_block_recommendation), most
  // pressing first; picks are left to you.
  function blockRecommendation(data) {
    const byId = new Map((data?.players || []).map((row) => [row.id, row]));
    return (data?.block_recommendation || []).map((row) => ({...row, player: byId.get(row.player_id)})).filter((row) => row.player).slice(0, BLOCK_ROOM);
  }
  const sameSet = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

  function blockBody(data) {
    const rows = blockRecommendation(data), current = data.team_block_player_ids || [];
    if (!rows.length) return `<section class="desk-rec"><p class="desk-rec-none">Nobody on your roster stands out as a player to shop right now.</p>
      <div class="desk-rec-foot"><button type="button" class="desk-rec-no" data-close-modal>Close</button></div></section>`;
    const same = sameSet(rows.map((row) => row.player_id), current) && !(data.team_block_pick_ids || []).length;
    return `<section class="desk-rec" data-desk-rec="block">
      <div class="desk-rec-rows">${rows.map((row) => `<label class="desk-rec-row">
        <input type="checkbox" data-desk-rec-id="${attr(row.player_id)}" checked />
        <span class="desk-face">${playerHeadshotMarkup(row.player, "roster-player-headshot")}</span>
        <span class="desk-rec-who"><b>${esc(row.player.name)}</b><small>${esc([row.player.position, Math.floor(Number(row.player.age) || 0) || "", row.player.contract].filter(Boolean).join(" · "))}</small></span>
        <span class="desk-rec-why">${row.reasons.map(esc).join("<br>")}</span>
        <span class="desk-value">${blockValueBar(row.player.trade_value)}</span>
      </label>`).join("")}</div>
      <div class="desk-rec-foot"><span role="alert" data-desk-rec-error></span>
        <span class="desk-rec-note">${same ? "This is your block now." : current.length || (data.team_block_pick_ids || []).length ? "Replaces what is on your block now." : ""}</span>
        <button type="button" class="desk-rec-no" data-close-modal>Cancel</button>
        <button type="button" class="desk-rec-go" data-desk-rec-apply="block">Use this block</button></div>
    </section>`;
  }

  // A suggestion in a few plain words (the engine's own reason is the fallback), over its exact terms.
  const SKILL_WORDS = {range: "shooting", passing: "passing", defense: "defense on the ball", rim_deterrence: "rim protection", rebounding: "rebounding", creation: "shot creation"};
  function wantHeadline(row) {
    const id = String(row.id || "");
    if (id === "ai_injury") return "Cover for an injured player";
    if (id === "ai_draft") return row.quality === "premium" ? "Top first-round picks" : "First-round picks";
    if (id === "ai_youth") return "A young player with room to grow";
    if (id === "ai_upgrade") return "An upgrade in the rotation";
    if (id.startsWith("ai_skill_")) return `More ${SKILL_WORDS[id.slice(9)] || id.slice(9).replace(/_/g, " ")}`;
    return String(row.reason || "").replace(/\.$/, "");
  }
  const wantTerms = (row, roster) => wantDescription(row, roster).replace(/>=/g, "≥").replace(/<=/g, "≤");

  function wantsBody(wants) {
    const rows = wants?.suggestions || [];
    if (!rows.length) return `<section class="desk-rec"><p class="desk-rec-none">No wants to suggest right now.</p>
      <div class="desk-rec-foot"><button type="button" class="desk-rec-no" data-close-modal>Close</button></div></section>`;
    return `<section class="desk-rec" data-desk-rec="wants">
      <div class="desk-rec-rows">${rows.map((row, index) => `<label class="desk-rec-row is-want">
        <input type="checkbox" data-desk-rec-id="${index}" checked />
        <span class="desk-rec-who"><b>${esc(wantHeadline(row) || wantTerms(row, wants.roster))}</b><small>${esc(wantTerms(row, wants.roster))}</small></span>
      </label>`).join("")}</div>
      <div class="desk-rec-foot"><span role="alert" data-desk-rec-error></span>
        <span class="desk-rec-note">${(wants.entries || []).length ? "Replaces the wants you have published." : ""}</span>
        <button type="button" class="desk-rec-no" data-close-modal>Cancel</button>
        <button type="button" class="desk-rec-go" data-desk-rec-apply="wants">Use these wants</button></div>
    </section>`;
  }

  async function openRecommended(kind) {
    try {
      if (kind === "block") {
        const data = payload() || state.data?.tradeUser;
        if (!mine(data)) { showToast("Your team's assets are still loading.", true); return; }
        state.homeRecommend = {kind, data};
        state.modal = {kind: "teamWants", title: "Recommended trade block", subtitle: "", body: blockBody(data)};
      } else {
        const wants = await readTeamWants(userTeam());
        if (!wants) return;
        state.homeRecommend = {kind, wants};
        state.modal = {kind: "teamWants", title: "Recommended wants", subtitle: "", body: wantsBody(wants)};
      }
      renderModal();
    } catch (error) { showToast(error.message || String(error), true); }
  }

  async function applyRecommended(button) {
    const rec = state.homeRecommend, root = button.closest("[data-desk-rec]");
    if (!rec || !root) return;
    const ticked = [...root.querySelectorAll("[data-desk-rec-id]:checked")].map((input) => input.dataset.deskRecId);
    const fail = (message) => { root.querySelector("[data-desk-rec-error]").textContent = message; button.disabled = false; };
    button.disabled = true;
    try {
      if (rec.kind === "block") {
        // The picks you listed yourself stay while they fit beside the players.
        const picks = (rec.data.team_block_pick_ids || []).slice(0, Math.max(0, BLOCK_ROOM - ticked.length));
        const result = await action("set_team_block", {...savePayload(), team: userTeam(), player_ids: ticked, pick_ids: picks});
        if (result.status !== "updated") throw new Error(result.reason || "Could not update the trade block.");
        rec.data.team_block_player_ids = result.team_block_player_ids;
        rec.data.team_block_pick_ids = result.team_block_pick_ids;
        closeModal();
        refreshAssetsSurface();
        showToast(ticked.length ? `${ticked.length} player${ticked.length === 1 ? "" : "s"} on your trade block.` : "Your trade block is empty.");
      } else {
        const stamp = Date.now();
        const entries = ticked.map((index) => ({...structuredClone(rec.wants.suggestions[Number(index)]), id: `want_${globalThis.crypto?.randomUUID?.() || `${stamp}_${index}`}`}));
        await saveTeamWants(entries, rec.wants.revision);
        closeModal();
        showToast(entries.length ? `${entries.length} want${entries.length === 1 ? "" : "s"} published.` : "Your wants are cleared.");
      }
      state.homeRecommend = null;
    } catch (error) { fail(error.message || String(error)); }
  }

  // ---- 4. The award races (League screen): nine small tables, three across. The five player awards show the top
  // five with the numbers the award is judged on and the week's move; Coach and Executive of the Year share a cell
  // (the top two of each, with the record and how far the team is ahead of what was expected of it); the last row is
  // the All-NBA, All-Defense and All-Rookie teams as they would be picked today, five names each, with a pill for the
  // second and third teams. Nothing here is computed in the browser: the rows are the server's.
  const PLAYER_STATS = [["points", "PTS"], ["rebounds", "REB"], ["assists", "AST"]];
  const RACES = [
    ["MVP", "MVP", "Most Valuable Player", PLAYER_STATS],
    ["DPOY", "Defensive Player", "Defensive Player of the Year", [["defense", "DEF", true], ["steals", "STL"], ["blocks", "BLK"]]],
    ["ROTY", "Rookie", "Rookie of the Year", PLAYER_STATS],
    ["SMOY", "Sixth Man", "Sixth Man of the Year", PLAYER_STATS],
    ["MIP", "Most Improved", "Most Improved Player", PLAYER_STATS],
  ];
  const STAFF_RACES = [["COTY", "Coach", "Coach of the Year"], ["EOY", "Executive", "Executive of the Year"]];
  const TEAMS = [["ALL_NBA", "All-NBA"], ["ALL_DEF", "All-Defense"], ["ALL_ROOKIE", "All-Rookie"]];
  const ORDINALS = ["1st", "2nd", "3rd"];
  const RACE_DEPTH = 5, STAFF_DEPTH = 2;
  const leaders = () => state.data?.dashboardSummaryLeaders || null;
  const ink = (value) => (typeof ratingInkColor === "function" ? ratingInkColor(Math.max(0, Math.min(100, (Number(value) - 60) / 38 * 100))) : "inherit");
  const raceName = (row) => String(row.player_name || row.name || "—");
  // A leaderboard's short name: the surname ("Gilgeous-Alexander", "Jackson Jr."); the full name is the row's tip.
  const surname = (name) => { const parts = String(name).trim().split(/\s+/); return parts.length > 1 ? parts.slice(1).join(" ") : parts[0] || "—"; };
  function raceFace(row) {
    const team = row.team_abbrev || "";
    const src = row.headshot_url || (typeof teamLogoSrc === "function" ? teamLogoSrc(team) : "");
    return `<span class="desk-race-face${row.headshot_url ? "" : " is-logo"}" aria-hidden="true">${src ? `<img src="${attr(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}</span>`;
  }
  function raceTeam(row) {
    const team = row.team_abbrev || "";
    const src = typeof teamLogoSrc === "function" ? teamLogoSrc(team) : "";
    return `<span class="desk-race-team" title="${attr(team)}">${src ? `<img src="${attr(src)}" alt="${attr(team)}" loading="lazy" decoding="async">` : esc(team || "—")}</span>`;
  }
  function raceMove(row) {
    const change = Number(row.rank_change);
    if (row.rank_change == null || !Number.isFinite(change) || !change) return `<span class="desk-race-move"></span>`;
    return `<span class="desk-race-move ${change > 0 ? "is-up" : "is-down"}" title="${change > 0 ? "Up" : "Down"} ${Math.abs(change)} since last week">${change > 0 ? "▲" : "▼"}${Math.abs(change)}</span>`;
  }
  const none = () => `<p class="front-none">${leaders() ? "Starts with the season's first games." : "Loading…"}</p>`;
  function raceBlock([code, short, long, stats], rows) {
    const shown = (rows || []).slice(0, RACE_DEPTH);
    // The week's move is drawn where the race keeps last week's ranks (MVP, Defensive Player, Rookie).
    const moves = shown.some((row) => row.previous_week_rank != null || row.rank_change != null);
    const body = shown.map((row, index) => {
      const cells = stats.map(([key, label, rating]) => {
        const raw = row.stats?.[key], number = Number(raw);
        const known = raw != null && raw !== "" && Number.isFinite(number);
        return `<span class="desk-race-stat" title="${attr(label)}"${known && rating ? ` style="color:${ink(number)}"` : ""}>${known ? number.toFixed(rating ? 0 : 1) : "—"}</span>`;
      }).join("");
      return `<button type="button" class="desk-race-row${index ? "" : " is-leader"}" data-dashboard-player-card="${attr(row.player_id)}" title="${attr(`${raceName(row)}, ${row.team_abbrev || ""}`)}">${raceFace(row)}<span class="desk-race-name">${esc(surname(raceName(row)))}</span>${raceTeam(row)}${cells}${moves ? raceMove(row) : ""}</button>`;
    }).join("");
    return `<section class="desk-race${moves ? " has-moves" : ""}" data-race="${attr(code)}" style="--race-stats:${stats.length}">
      <div class="desk-race-head" role="row"><h3 title="${attr(long)}">${esc(short)}</h3>${stats.map(([, label]) => `<span>${esc(label)}</span>`).join("")}${moves ? "<span></span>" : ""}</div>
      ${body || none()}
    </section>`;
  }
  // A coach or an executive: his record and how many wins his team is ahead of what was expected of it (on this
  // pace, over 82 games). He has no player card, so the row is not a button.
  function staffBlock([code, short, long], rows) {
    const shown = (rows || []).slice(0, STAFF_DEPTH);
    const body = shown.map((row, index) => {
      const stats = row.stats || {}, gap = Number(stats.wins_above_expected);
      const record = stats.wins != null && stats.losses != null ? `${Number(stats.wins).toFixed(0)}–${Number(stats.losses).toFixed(0)}` : "—";
      const ahead = Number.isFinite(gap) ? `<span class="desk-race-stat is-gap ${gap > 0 ? "is-up" : gap < 0 ? "is-down" : ""}" title="On pace for ${Math.abs(gap).toFixed(0)} ${gap < 0 ? "fewer" : "more"} wins than expected">${gap > 0 ? "+" : gap < 0 ? "−" : ""}${Math.abs(gap).toFixed(0)}</span>` : `<span class="desk-race-stat is-gap">—</span>`;
      return `<div class="desk-race-row${index ? "" : " is-leader"}${row.is_user ? " is-mine" : ""}" title="${attr(`${raceName(row)}, ${row.team_abbrev || ""}`)}">${raceFace(row)}<span class="desk-race-name">${esc(raceName(row))}${row.is_user ? `<em>You</em>` : ""}</span>${raceTeam(row)}<span class="desk-race-stat is-record">${record}</span>${ahead}</div>`;
    }).join("");
    return `<section class="desk-race is-staff" data-race="${attr(code)}">
      <div class="desk-race-head" role="row"><h3 title="${attr(long)}">${esc(short)}</h3><span>W–L</span><span title="Wins ahead of what was expected, on this pace">+/−</span></div>
      ${body || none()}
    </section>`;
  }
  function teamBlock([code, label], teams) {
    const count = Math.max(1, (teams || []).length);
    const picked = Math.min(Number(state.homeAwardTeam?.[code]) || 0, count - 1);
    const rows = (teams || [])[picked] || [];
    const pills = count > 1 ? `<span class="desk-race-pills" role="group" aria-label="${attr(label)} team">${Array.from({length: count}, (_, index) => `<button type="button" data-desk-team="${attr(code)}:${index}" aria-pressed="${index === picked}">${ORDINALS[index] || index + 1}</button>`).join("")}</span>` : "";
    return `<section class="desk-race is-team" data-race="${attr(code)}">
      <div class="desk-race-head" role="row"><h3>${esc(label)}</h3>${pills}</div>
      ${rows.map((row) => `<button type="button" class="desk-race-row" data-dashboard-player-card="${attr(row.player_id)}">${raceFace(row)}<span class="desk-race-name">${esc(raceName(row))}</span>${raceTeam(row)}</button>`).join("") || none()}
    </section>`;
  }
  function awardsMarkup() {
    const data = leaders() || {}, races = data.award_races || {}, teams = data.award_teams || {};
    // The three races the game has always tracked are always drawn; the others once the server sends them.
    const listed = RACES.filter(([code]) => ["MVP", "DPOY", "ROTY"].includes(code) || Array.isArray(races[code]));
    const staff = STAFF_RACES.filter(([code]) => Array.isArray(races[code]));
    const teamList = TEAMS.filter(([code]) => Array.isArray(teams[code]));
    return `<div class="front is-solo desk"><section class="front-block desk-awards" data-desk-awards>
      <h2><span>Award races</span><small>If the votes were counted today</small>
        <button type="button" class="desk-button" data-pages-leaders>League leaders</button></h2>
      <div class="desk-races">${listed.map((race) => raceBlock(race, races[race[0]])).join("")}
        ${staff.length ? `<div class="desk-race-pair">${staff.map((race) => staffBlock(race, races[race[0]])).join("")}</div>` : ""}
        ${teamList.map((team) => teamBlock(team, teams[team[0]])).join("")}</div>
    </section></div>`;
  }
  function refreshAwards() {
    const panel = document.querySelector(".season-home-awards-panel");
    if (panel) {
      panel.innerHTML = awardsMarkup();
      if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(panel);
    }
    // The Awards tab of Today's storylines shows the same races.
    if (document.querySelector(".season-front-panel .front-stories.is-awards")) globalThis.HomeFront?.repaint?.();
  }

  // ---- The Awards tab of Home's storylines (user, 2026-12-09): one line for each award with its leader, and under a
  // drop-down the next three (the five of a team for the All-NBA, All-Defense and All-Rookie), bulleted. The numbers
  // are the same server rows the League screen's tables used; nothing is worked out here.
  const NEXT = 3;
  const openAwards = () => (state.homeAwardOpen ||= new Set());
  const statWords = {points: "pts", rebounds: "reb", assists: "ast", steals: "stl", blocks: "blk", defense: "DEF"};
  const statText = (row, stats) => stats.map(([key, , rating]) => {
    const number = Number(row.stats?.[key]);
    return Number.isFinite(number) ? `<span class="aw-stat"${rating ? ` style="color:${ink(number)}"` : ""}><b>${number.toFixed(rating ? 0 : 1)}</b><small>${esc(statWords[key] || key)}</small></span>` : `<span class="aw-stat"><b>—</b></span>`;
  }).join("");
  const awardFace = (row) => {
    const src = row.headshot_url || (typeof teamLogoSrc === "function" ? teamLogoSrc(row.team_abbrev || "") : "");
    return `<span class="aw-face${row.headshot_url ? "" : " is-logo"}" aria-hidden="true">${src ? `<img src="${attr(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}</span>`;
  };
  const awardTeam = (row) => {
    const src = typeof teamLogoSrc === "function" ? teamLogoSrc(row.team_abbrev || "") : "";
    return `<span class="aw-team" title="${attr(row.team_abbrev || "")}">${src ? `<img src="${attr(src)}" alt="${attr(row.team_abbrev || "")}" loading="lazy" decoding="async">` : esc(row.team_abbrev || "")}</span>`;
  };
  const awardOpen = (code) => openAwards().has(code) ? " open" : "";
  // A player's race: the leader on the line, the next three as bullets.
  function awardPlayerLine([code, short, long, stats], rows) {
    const list = rows || [];
    if (!list.length) return `<div class="aw-line is-empty" data-award="${attr(code)}"><span class="aw-name" title="${attr(long)}">${esc(short)}</span><span class="aw-none">${leaders() ? "Starts with the season's first games" : "Loading…"}</span></div>`;
    const [first, ...rest] = list;
    const bullets = rest.slice(0, NEXT).map((row) => `<li><button type="button" class="aw-row" data-dashboard-player-card="${attr(row.player_id)}" title="${attr(`${raceName(row)}, ${row.team_abbrev || ""}`)}"><span class="aw-who">${esc(raceName(row))}</span>${awardTeam(row)}${statText(row, stats)}</button></li>`).join("");
    return `<details class="aw-race" data-award="${attr(code)}"${awardOpen(code)}>
      <summary><span class="aw-name" title="${attr(long)}">${esc(short)}</span><button type="button" class="aw-lead" data-dashboard-player-card="${attr(first.player_id)}" title="${attr(`${raceName(first)}, ${first.team_abbrev || ""}`)}">${awardFace(first)}<span class="aw-who">${esc(raceName(first))}</span>${awardTeam(first)}</button></summary>
      <ul class="aw-list">${bullets || `<li class="aw-none">Nobody else yet</li>`}</ul></details>`;
  }
  // Coach and Executive of the Year: the leader's record on the line; the next ones with theirs.
  function awardStaffLine([code, short, long], rows) {
    const list = rows || [];
    if (!list.length) return `<div class="aw-line is-empty" data-award="${attr(code)}"><span class="aw-name" title="${attr(long)}">${esc(short)}</span><span class="aw-none">${leaders() ? "Starts with the season's first games" : "Loading…"}</span></div>`;
    const record = (row) => { const stats = row.stats || {}; return stats.wins != null && stats.losses != null ? `${Number(stats.wins).toFixed(0)}–${Number(stats.losses).toFixed(0)}` : "—"; };
    const [first, ...rest] = list;
    const bullets = rest.slice(0, NEXT).map((row) => `<li><span class="aw-row${row.is_user ? " is-mine" : ""}"><span class="aw-who">${esc(raceName(row))}${row.is_user ? ` <em>You</em>` : ""}</span>${awardTeam(row)}<span class="aw-stat"><b>${esc(record(row))}</b></span></span></li>`).join("");
    return `<details class="aw-race" data-award="${attr(code)}"${awardOpen(code)}>
      <summary><span class="aw-name" title="${attr(long)}">${esc(short)}</span><span class="aw-lead is-plain${first.is_user ? " is-mine" : ""}">${awardFace(first)}<span class="aw-who">${esc(raceName(first))}${first.is_user ? ` <em>You</em>` : ""}</span>${awardTeam(first)}</span></summary>
      <ul class="aw-list">${bullets || `<li class="aw-none">Nobody else yet</li>`}</ul></details>`;
  }
  // An all-league team: five bullets, with the 1st, 2nd and 3rd teams to pick between.
  function awardTeamLine([code, label], teams) {
    const list = teams || [];
    if (!list.length) return `<div class="aw-line is-empty" data-award="${attr(code)}"><span class="aw-name">${esc(label)}</span><span class="aw-none">${leaders() ? "Starts with the season's first games" : "Loading…"}</span></div>`;
    const count = Math.max(1, list.length);
    const picked = Math.min(Number(state.homeAwardTeam?.[code]) || 0, count - 1);
    const pills = count > 1 ? `<span class="desk-race-pills aw-pills" role="group" aria-label="${attr(label)} team">${Array.from({length: count}, (_, index) => `<button type="button" data-desk-team="${attr(code)}:${index}" aria-pressed="${index === picked}">${ORDINALS[index] || index + 1}</button>`).join("")}</span>` : "";
    const bullets = (list[picked] || []).map((row) => `<li><button type="button" class="aw-row" data-dashboard-player-card="${attr(row.player_id)}" title="${attr(`${raceName(row)}, ${row.team_abbrev || ""}`)}"><span class="aw-who">${esc(raceName(row))}</span>${awardTeam(row)}</button></li>`).join("");
    return `<details class="aw-race is-team" data-award="${attr(code)}"${awardOpen(code)}>
      <summary><span class="aw-name">${esc(label)}</span><span class="aw-lead is-plain"><span class="aw-who">${ORDINALS[picked] || picked + 1} team</span></span></summary>
      ${pills}<ul class="aw-list">${bullets || `<li class="aw-none">Nobody yet</li>`}</ul></details>`;
  }
  function awardLinesMarkup() {
    const data = leaders() || {}, races = data.award_races || {}, teams = data.award_teams || {};
    const listed = RACES.filter(([code]) => ["MVP", "DPOY", "ROTY"].includes(code) || Array.isArray(races[code]));
    const staff = STAFF_RACES.filter(([code]) => Array.isArray(races[code]));
    const teamList = TEAMS.filter(([code]) => Array.isArray(teams[code]));
    return `<div class="aw-head"><span>If the votes were counted today</span><button type="button" class="desk-button" data-pages-leaders>League leaders</button></div>
      <div class="aw-lines">${listed.map((race) => awardPlayerLine(race, races[race[0]])).join("")}${staff.map((race) => awardStaffLine(race, races[race[0]])).join("")}${teamList.map((team) => awardTeamLine(team, teams[team[0]])).join("")}</div>`;
  }
  // Where each drop-down was left stays through redraws (the toggle event does not bubble: capture it).
  document.addEventListener("toggle", (event) => {
    const box = event.target;
    if (!(box instanceof Element) || !box.matches(".aw-race")) return;
    if (box.open) openAwards().add(box.dataset.award); else openAwards().delete(box.dataset.award);
  }, true);

  // ---- Clicks (one listener for the picker, the assets list and the Recommended buttons).
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest(".home-screens [data-home-back]")) { globalThis.CardPages?.go?.("home"); return; }
    const teamPill = target.closest("[data-desk-team]");
    if (teamPill) {
      const [code, index] = teamPill.dataset.deskTeam.split(":");
      state.homeAwardTeam = {...(state.homeAwardTeam || {}), [code]: Number(index)};
      refreshAwards();
      return;
    }
    // Looking for trades for an asset leaves the tool for the trade room: closing that does not lead back here.
    if (target.closest(".desk-tool [data-block-find-trade]")) state.homeTool = null;
    const show = target.closest("[data-desk-show]");
    if (show) { chooseBlockView(show.dataset.deskShow); return; }
    const view = target.closest("[data-desk-view]");
    if (view) { state.homeBlockView = view.dataset.deskView; refreshAssets(); return; }
    const step = target.closest("[data-desk-team-step]");
    if (step) {
      const stops = othersStops(), at = Math.max(0, stops.indexOf(othersStop()));
      state.homeBlockTeam = stops[(at + Number(step.dataset.deskTeamStep) + stops.length) % stops.length];
      refreshAssets();
      return;
    }
    const recommend = target.closest("[data-home-recommend]");
    if (recommend) { openRecommended(recommend.dataset.homeRecommend); return; }
    const apply = target.closest("[data-desk-rec-apply]");
    if (apply && !apply.disabled) { applyRecommended(apply); return; }
    const sort = target.closest("[data-desk-sort]");
    if (sort) {
      const prior = sortNow(), key = sort.dataset.deskSort;
      state.homeAssetsSort = {key, direction: prior.key === key ? (prior.direction === "desc" ? "asc" : "desc") : key === "name" || key === "position" ? "asc" : "desc"};
      refreshAssets();
      return;
    }
    const block = target.closest("[data-desk-block]");
    if (block && !block.disabled && typeof updateTeamBlock === "function") {
      block.disabled = true;
      updateTeamBlock(block.dataset.deskBlock, block.hasAttribute("data-desk-remove"), block.dataset.deskKind || "player");
    }
  });

  document.addEventListener("change", (event) => {
    const pick = event.target instanceof Element ? event.target.closest("[data-desk-team-pick]") : null;
    if (!pick) return;
    state.homeBlockTeam = pick.value;
    refreshAssets();
  });

  // A link on one screen that lands on another (Your job's Roster figure) leaves a way back: a small chip at the top
  // left of the page that slides to where you came from. It goes when you are back there, or move on by hand.
  function jumpWithBack(target, label) {
    const box = holderOf(), page = homePage();
    if (!box || !page) return false;
    const origin = Math.round(box.scrollLeft);
    page.querySelector(".home-back-chip")?.remove();
    if (!jump(target)) return false;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "home-back-chip";
    chip.textContent = `\u2039 ${label}`;
    chip.title = `Back to ${label}`;
    const drop = () => { chip.remove(); box.removeEventListener("scroll", watch); };
    const watch = () => { if (Math.abs(box.scrollLeft - origin) < 40) drop(); };
    chip.addEventListener("click", () => { box.scrollTo({left: origin, behavior: reduced() ? "auto" : "smooth"}); });
    page.appendChild(chip);
    // Not while the slide itself is moving: the strip passes through places on its way.
    setTimeout(() => box.addEventListener("scroll", watch), 700);
    return true;
  }

  globalThis.HomeDesk = Object.freeze({jumpWithBack, jump, snapTo, snapAfterPress, step, sync, mark, openTool, assetsMarkup, wantsMarkup, refreshAssets, openRecommended, blockBody, wantsBody, awardsMarkup, awardLinesMarkup, refreshAwards, SCREENS, TOOLS});
})();
