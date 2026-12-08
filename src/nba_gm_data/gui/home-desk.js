/* home-desk.js: the pieces that tie Home's sideways page together (user, 2026-12-08: "a lot of what we have is rough,
   but good bones"). Three things:
   1. The screen picker. Home is six screens side by side (card-pages.js homeLayout names where each starts): Today,
      Roster, Trades, League, Prospects, Office. The picker sits left of the date; a click glides the strip there and
      the chosen one follows the scrolling.
   2. "Your assets" on the Trades screen: every player and pick you could trade, most valuable first, each with a
      button that puts it on your block or takes it off. It stands beside the block and the wants.
   3. "Recommended" on the block and on the wants: what a front office in your place would publish, shown first, then
      accepted in one click. The block comes from the score computer teams use for their own blocks (the server sends
      it with the team's assets); the wants are the suggestions the wants editor already offered one at a time. */
(() => {
  "use strict";

  const esc = (value) => escapeHtml(value ?? "");
  const attr = (value) => escapeAttr(value ?? "");
  const BLOCK_ROOM = 6;   // players and picks together (set_team_block)

  // ---- 1. The screen picker.
  const SCREENS = {today: "Today", team: "Roster", trades: "Trades", league: "League", prospects: "Prospects", office: "Office"};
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
    for (const button of picker.children) button.setAttribute("aria-pressed", String(button.dataset.homeJump === chosen?.dataset.homeScreen));
  }

  // Called whenever the page changes or is laid out again (card-pages.js): the picker is on Home's strip only.
  function sync() {
    const box = holderOf(), columns = columnsOf(box);
    const sheet = document.querySelector(".pages-sheet");
    restoreTops();
    if (!sheet || columns.length < 2) { picker?.remove(); return; }
    if (!picker) {
      picker = document.createElement("nav");
      picker.className = "home-screens";
      picker.setAttribute("aria-label", "Home screens");
    }
    // Beside the date when the clock is up (its left third is free); otherwise a row of its own above the page.
    const clock = sheet.querySelector(":scope > .day-clock");
    if (clock ? picker.parentNode !== clock : picker.parentNode !== sheet) (clock || sheet).prepend(picker);
    picker.classList.toggle("is-row", !clock);
    const ids = columns.map((column) => column.dataset.homeScreen).join(",");
    if (picker.dataset.ids !== ids) {
      picker.dataset.ids = ids;
      picker.innerHTML = ids.split(",").map((id) => `<button type="button" data-home-jump="${attr(id)}" aria-pressed="false">${esc(SCREENS[id] || id)}</button>`).join("");
    }
    // The clock mounts after the first page is drawn: move in beside the date when it does.
    if (!sheet.homeDeskWatch) {
      sheet.homeDeskWatch = true;
      new MutationObserver(() => { if (picker?.isConnected && picker.parentNode === sheet && sheet.querySelector(":scope > .day-clock")) sync(); }).observe(sheet, {childList: true});
    }
    if (!box.homeDeskWatch) {
      box.homeDeskWatch = true;
      let queued = false;
      box.addEventListener("scroll", () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; mark(); });
      }, {passive: true});
    }
    mark();
  }

  // ---- 2. Your assets.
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
    if (listed) return `<button type="button" class="desk-toggle is-on" data-desk-block="${attr(id)}" data-desk-kind="${kind}" data-desk-remove aria-pressed="true" title="Take ${attr(label)} off your block">On block</button>`;
    return `<button type="button" class="desk-toggle" data-desk-block="${attr(id)}" data-desk-kind="${kind}" aria-pressed="false" ${full ? `disabled title="Your block holds ${BLOCK_ROOM}"` : `title="Put ${attr(label)} on your block"`}>Add</button>`;
  }

  function assetsMarkup() {
    const data = payload();
    const editable = mine(data) && !state.simulationRunning;
    const title = !data || mine(data) ? "Your assets" : `${esc(teamLabel(data.team))} assets`;
    if (!data) return `<div class="front is-solo desk"><section class="front-block desk-assets"><h2><span>${title}</span></h2><p class="front-none">${esc(typeof assetsErrorForContext === "function" && assetsErrorForContext() || "Loading…")}</p></section></div>`;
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
    return `<div class="front is-solo desk"><section class="front-block desk-assets" data-desk-assets>
      <h2><span>${title}</span><small>${listed.size} of ${BLOCK_ROOM} on the block</small></h2>
      <div class="desk-table is-players">
        <div class="desk-cols" role="row"><span></span>${head("name", "Player")}${head("position", "Pos")}${head("age", "Age")}${head("overall", "OVR")}${head("value", "Value")}<span>Block</span></div>
        <div class="desk-rows">${playerRows || `<p class="front-none">Nobody on the roster.</p>`}</div>
      </div>
      <div class="desk-table is-picks">
        <div class="desk-cols" role="row"><span></span><span class="is-left">Draft pick</span><span>Value</span><span>Block</span></div>
        <div class="desk-rows">${pickRows || `<p class="front-none">No picks you can trade.</p>`}</div>
      </div>
    </section></div>`;
  }

  // The two lists keep where they were scrolled to through a redraw (a block change redraws the dashboard).
  const tops = [0, 0];
  const lists = () => [...document.querySelectorAll(".season-home-assets-panel .desk-rows")];
  document.addEventListener("scroll", (event) => {
    if (!event.target?.classList?.contains("desk-rows")) return;
    const index = lists().indexOf(event.target);
    if (index >= 0) tops[index] = event.target.scrollTop;
  }, true);
  const restoreTops = () => lists().forEach((list, index) => { if (tops[index] && !list.scrollTop) list.scrollTop = tops[index]; });
  function refreshAssets() {
    const panel = document.querySelector(".season-home-assets-panel");
    if (!panel) return;
    panel.innerHTML = assetsMarkup();
    restoreTops();
    if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(panel);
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
        state.modal = {kind: "teamWants", title: "Recommended trade block", subtitle: "", body: blockBody(data), flyFrom: '[data-home-recommend="block"]'};
      } else {
        const wants = await readTeamWants(userTeam());
        if (!wants) return;
        state.homeRecommend = {kind, wants};
        state.modal = {kind: "teamWants", title: "Recommended wants", subtitle: "", body: wantsBody(wants), flyFrom: '[data-home-recommend="wants"]'};
      }
      renderModal();
      if (typeof standingsFlight === "function") standingsFlight(els.modalRoot?.querySelector(".modal-shell"), false, state.modal.flyFrom);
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

  // ---- Clicks (one listener for the picker, the assets list and the Recommended buttons).
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const jumpButton = target.closest(".home-screens [data-home-jump]");
    if (jumpButton) { jump(jumpButton.dataset.homeJump); return; }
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

  globalThis.HomeDesk = Object.freeze({jump, sync, mark, assetsMarkup, refreshAssets, openRecommended, blockBody, wantsBody, SCREENS});
})();
