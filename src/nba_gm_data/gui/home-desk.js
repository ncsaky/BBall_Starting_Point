/* home-desk.js: the pieces that tie Home's sideways page together.
   1. The screen picker. Home is four screens side by side (card-pages.js homeLayout names where each starts): Today,
      Roster, League, Office. The picker sits left of the date; a click glides the strip there, the chosen one follows
      the scrolling, and the strip always comes to rest on a whole screen. On any other page the picker is one button
      that leads back to Home (the sidebar has no page buttons, user 2026-12-08).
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

  // ---- 1. The screen picker.
  const SCREENS = {today: "Today", team: "Roster", league: "League", office: "Office"};
  const homePage = () => document.querySelector('[data-pages-page="home"]:not([hidden])');
  const holderOf = () => homePage()?.querySelector(".pages-full-holder.is-strip") || null;
  const columnsOf = (box) => [...(box?.querySelectorAll("[data-home-screen]") || [])].filter((column) => column.querySelector(".pages-slot"));
  const reduced = () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  let picker = null;

  // Slide Home to a screen ("trades") or to the column holding a section ("team-block").
  function jump(target, {smooth = true} = {}) {
    let box = holderOf();
    if (!box) { globalThis.CardPages?.go?.("home"); box = holderOf(); }
    const el = box?.querySelector(`[data-home-screen="${target}"]`) || box?.querySelector(`[data-pages-slot="${target}"]`)?.closest("[data-share]");
    if (!box || !el) return false;
    const left = box.scrollLeft + el.getBoundingClientRect().left - box.getBoundingClientRect().left;
    box.scrollTo({left: Math.round(left), behavior: smooth && !reduced() ? "smooth" : "auto"});
    return true;
  }

  function mark() {
    const box = holderOf();
    if (!box || !picker?.isConnected) return;
    const columns = columnsOf(box), line = box.getBoundingClientRect().left + box.clientWidth * .4;
    let chosen = columns[0];
    for (const column of columns) if (column.getBoundingClientRect().left <= line) chosen = column;
    if (box.scrollLeft + box.clientWidth >= box.scrollWidth - 4) chosen = columns.at(-1);
    for (const button of picker.querySelectorAll("[data-home-jump]")) button.setAttribute("aria-pressed", String(button.dataset.homeJump === chosen?.dataset.homeScreen));
    globalThis.ArenaBackdrop?.place?.();   // the arena behind the glass slides with the screens (arena.js)
  }

  // The page on screen, and whether it is one of Home's own (Today, or the draft, free agency... while they are on).
  function awayFromHome() {
    const id = document.querySelector("[data-pages-page]:not([hidden])")?.dataset.pagesPage || "";
    const page = (globalThis.CardPages?.PAGES || []).find((item) => item.id === id);
    return Boolean(page) && page.group !== "home";
  }

  // The strip comes to rest on a whole screen (user, 2026-12-08: a half-scrolled screen "looks amateurish"). A push
  // of an eighth of a screen is enough to move on to the next one; less falls back.
  let settled = 0, resting = 0;
  function rest(box) {
    const columns = columnsOf(box);
    if (columns.length < 2 || box.pagesLaying) return;
    const base = box.getBoundingClientRect().left - box.scrollLeft;
    const lefts = columns.map((column) => column.getBoundingClientRect().left - base);
    const from = lefts[Math.min(settled, lefts.length - 1)], moved = box.scrollLeft - from;
    let target = lefts.reduce((best, left, index) => (Math.abs(left - box.scrollLeft) < Math.abs(lefts[best] - box.scrollLeft) ? index : best), 0);
    const step = (lefts[1] - lefts[0]) || box.clientWidth;
    if (target === settled && Math.abs(moved) > step * .125) target = Math.max(0, Math.min(lefts.length - 1, settled + Math.sign(moved)));
    settled = target;
    const left = Math.min(Math.round(lefts[target]), box.scrollWidth - box.clientWidth);
    if (Math.abs(left - box.scrollLeft) > 1) box.scrollTo({left, behavior: reduced() ? "auto" : "smooth"});
  }

  // Called whenever the page changes or is laid out again (card-pages.js).
  function sync() {
    const box = holderOf(), columns = columnsOf(box);
    const sheet = document.querySelector(".pages-sheet");
    const away = awayFromHome();
    if (!sheet || (!away && columns.length < 2)) { picker?.remove(); return; }
    if (!picker) {
      picker = document.createElement("nav");
      picker.className = "home-screens";
      picker.setAttribute("aria-label", "Home screens");
    }
    // Beside the date when the clock is up (its left third is free); otherwise a row of its own above the page.
    const clock = sheet.querySelector(":scope > .day-clock");
    if (clock ? picker.parentNode !== clock : picker.parentNode !== sheet) (clock || sheet).prepend(picker);
    picker.classList.toggle("is-row", !clock);
    picker.classList.toggle("is-away", away);
    const ids = away ? "@home" : columns.map((column) => column.dataset.homeScreen).join(",");
    if (picker.dataset.ids !== ids) {
      picker.dataset.ids = ids;
      picker.innerHTML = away
        ? `<button type="button" data-home-back><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Home</button>`
        : ids.split(",").map((id) => `<button type="button" data-home-jump="${attr(id)}" aria-pressed="false">${esc(SCREENS[id] || id)}</button>`).join("")
          + `<button type="button" class="home-more" data-home-more aria-haspopup="dialog" title="The team's and the league's other pages">More</button>`;
    }
    // The clock mounts after the first page is drawn: move in beside the date when it does.
    if (!sheet.homeDeskWatch) {
      sheet.homeDeskWatch = true;
      new MutationObserver(() => { if (picker?.isConnected && picker.parentNode === sheet && sheet.querySelector(":scope > .day-clock")) sync(); }).observe(sheet, {childList: true});
    }
    if (away || !box) { globalThis.ArenaBackdrop?.place?.(); return; }
    if (!box.homeDeskWatch) {
      box.homeDeskWatch = true;
      let queued = false;
      box.addEventListener("scroll", () => {
        clearTimeout(resting);
        resting = setTimeout(() => rest(box), 140);
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; mark(); });
      }, {passive: true});
    }
    mark();
  }

  // "More": the pages that are not one of Home's screens (the team's profile and identity, the league's news, trades,
  // playoffs and record book), as a short list. The sidebar's Home / Team / League buttons are gone (user, 2026-12-08).
  function openMore() {
    const pages = globalThis.CardPages?.otherPages?.() || [];
    if (!pages.length) return;
    const groups = [...new Set(pages.map((page) => page.group))];
    const body = `<div class="desk-more">${groups.map((group) => `<section><h3>${esc(group)}</h3>
      ${pages.filter((page) => page.group === group).map((page) => `<button type="button" data-home-page="${attr(page.id)}">${esc(page.label)}</button>`).join("")}</section>`).join("")}</div>`;
    state.modal = {kind: "teamWants", title: "More pages", subtitle: "", body, flyFrom: ".home-screens [data-home-more]"};
    renderModal();
    if (typeof standingsFlight === "function") standingsFlight(toolRoot()?.querySelector(".modal-shell"), false, state.modal.flyFrom);
  }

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
      </div>`).join("");
    const picks = data.picks || [];
    const pickRows = picks.map((pick) => {
      const label = pick.label || `${pick.season} R${pick.round} ${pick.original_team_abbrev || ""}`;
      return `<div class="desk-row is-pick${listed.has(pick.id) ? " is-listed" : ""}" role="row" title="${attr(label)}">
        <span class="desk-face desk-pick-art">${typeof teamBlockPickIcon === "function" ? teamBlockPickIcon(pick) : ""}</span>
        <span class="desk-name">${esc(typeof compactPickEntitlementLabel === "function" ? compactPickEntitlementLabel(pick) : label)}</span>
        <span class="desk-value">${blockValueBar(pick.trade_value)}</span>
        ${toggle(pick.id, "pick", listed.has(pick.id), full, editable, label)}
      </div>`;
    }).join("");
    return `<section class="desk desk-tool desk-assets" data-desk-assets>
      <header class="desk-tool-head"><span class="desk-count"><b>${listed.size}</b> of ${BLOCK_ROOM} on your block</span>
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
    if (!panel) return;
    panel.innerHTML = awardsMarkup();
    if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(panel);
  }

  // ---- Clicks (one listener for the picker, the assets list and the Recommended buttons).
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const jumpButton = target.closest(".home-screens [data-home-jump]");
    if (jumpButton) { jump(jumpButton.dataset.homeJump); return; }
    if (target.closest(".home-screens [data-home-back]")) { globalThis.CardPages?.go?.("home"); return; }
    if (target.closest(".home-screens [data-home-more]")) { openMore(); return; }
    const page = target.closest(".desk-more [data-home-page]");
    if (page) { closeModal(); globalThis.CardPages?.go?.(page.dataset.homePage); return; }
    const teamPill = target.closest("[data-desk-team]");
    if (teamPill) {
      const [code, index] = teamPill.dataset.deskTeam.split(":");
      state.homeAwardTeam = {...(state.homeAwardTeam || {}), [code]: Number(index)};
      refreshAwards();
      return;
    }
    // Looking for trades for an asset leaves the tool for the trade room: closing that does not lead back here.
    if (target.closest(".desk-tool [data-block-find-trade]")) state.homeTool = null;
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

  globalThis.HomeDesk = Object.freeze({jump, sync, mark, openTool, assetsMarkup, wantsMarkup, refreshAssets, openRecommended, blockBody, wantsBody, awardsMarkup, refreshAwards, SCREENS, TOOLS});
})();
