/* app-free-agency.js: free agency: market table, offer builder, signing page, cap sheet, sign-and-trade. Split out of app.js (2026-11-30); loads after it, in index.html order. */
async function openFreeAgencyFromStopOne() {
  const items = state.data.freeagency?.offseason_checklist?.items || [];
  const waiting = items.filter((item) => item.status === "pending");
  if (waiting.length) {
    const lines = waiting.map((item) => `• ${item.name}: ${item.default || "no decision"}`).join("\n");
    if (!await askConfirm(`These are still undecided and take their default when free agency opens:\n${lines}\n\nOpen free agency?`)) return;
  }
  await advanceReSigning("open_market");
}

// The sidebar's Free agents tool (UI notes Dec 10 night): who you can sign right now, from any page. In free agency it
// is the market's own tab; the rest of the year the same table and signing wire on a page the tool opens, read fresh.
async function openFreeAgentsTool() {
  if (!state.currentSave) return;
  const pages = globalThis.CardPages;
  if (dashboardPhaseKind() === "free_agency") { pages?.go?.("free-agency"); return; }
  state.data.freeagency = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
  renderDashboard();
  if (!pages?.go?.("free-agents")) showToast("Signings are closed right now.", true);
}

// After an offer made from the Free agents page (outside the market days) the game stays there, with the room read
// again, rather than going back to Home.
async function refreshFreeAgencyAfterOffer(nextRoom) {
  const pages = globalThis.CardPages;
  const onTool = pages?.current?.() === "free-agents";
  // Pass 4: a signing closes his page first and Home is drawn again after; the depth chart keeps its rows through it
  // (it went back to the top).
  if (typeof pages?.keepScrolls === "function") await pages.keepScrolls(() => refreshDashboardAfterPhaseMutation("freeagency", nextRoom));
  else await refreshDashboardAfterPhaseMutation("freeagency", nextRoom);
  if (!onTool || dashboardPhaseKind() === "free_agency") return;
  state.data.freeagency = nextRoom;
  renderDashboard();
  pages?.go?.("free-agents");
}

function freeAgencyMinimum(room = state.data.freeagency || {}) {
  return Number(room.offer_rules?.minimum_aav_millions ?? 1.9);
}

// The largest salary the cap rule allows (the league minimum is always allowed).
function freeAgencyMaxOffer(room = state.data.freeagency || {}) {
  return Math.max(freeAgencyMinimum(room), Number(room.cap?.max_offer_aav_millions ?? freeAgencyMinimum(room)));
}

// Rosters are cut to the season maximum before opening night (15).
function freeAgencyRosterMaximum(room = state.data.freeagency || {}) {
  return Number(room.offer_rules?.season_roster_maximum ?? 15);
}

// Open roster spots under the season maximum. Your own expiring players in the re-signing window are not on the
// roster yet, so re-signing one takes a spot too.
function freeAgencyOpenRosterSpots(room = state.data.freeagency || {}) {
  const count = Number(room.roster_count);
  return room.roster_count != null && Number.isFinite(count) ? Math.max(0, freeAgencyRosterMaximum(room) - count) : Infinity;
}

// His legal salary range from your team (cap_ledger via the room payload: his minimum by years of service, and the most
// any legal way to pay lets you offer him: Bird rights, cap room or an exception's remaining budget).
function freeAgencyPlayerMinimum(player, room = state.data.freeagency || {}) {
  const value = Number(player?.legal?.min_millions);
  // Rounded up to the slider's tenth: rounding down offered a salary under his real minimum, which nothing can pay.
  return Number.isFinite(value) && value > 0 ? Math.ceil(value * 10 - 1e-6) / 10 : freeAgencyMinimum(room);
}

function freeAgencyPlayerMaximum(player, room = state.data.freeagency || {}) {
  const value = Number(player?.legal?.most_you_can_pay_millions);
  const top = Number.isFinite(value) && value > 0 ? value : Math.max(freeAgencyMaxOffer(room), Number(player?.bird_rights?.limit_millions || 0));
  // Rounded down to the slider's tenth, so the top of the slider is a salary that can really be paid.
  return Math.max(freeAgencyPlayerMinimum(player, room), Math.floor(top * 10 + 1e-6) / 10);
}

// PASS 5: the ask the page shows. Never under his minimum salary (an ask under it is the old flat league minimum, not
// his): at or under his minimum he asks for his minimum, and says so.
function freeAgencyShownAsk(player, room = state.data.freeagency || {}) {
  const minimum = freeAgencyPlayerMinimum(player, room);
  const ask = Number(player?.ask_millions);
  if (!Number.isFinite(ask) || ask <= minimum + 0.05) return {millions: minimum, atMinimum: true};
  return {millions: ask, atMinimum: false};
}

// PASS 5: what he is likely to cost, from public figures only: his ask while the market days run (what rival teams bid
// against), otherwise the market estimate from real deals, never under his minimum. No private floor.
function freeAgencyKnownPrice(player, room = state.data.freeagency || {}) {
  const minimum = freeAgencyPlayerMinimum(player, room);
  if (freeAgencyBidding(room)) return Math.max(minimum, freeAgencyShownAsk(player, room).millions);
  const estimate = Number(player?.market?.millions);
  return Math.max(minimum, Number.isFinite(estimate) ? estimate : minimum);
}

// The most you can legally pay him in year one today (Bird rights, cap room or an exception's budget); null: no way.
function freeAgencyCanPay(player) {
  const value = Number(player?.legal?.most_you_can_pay_millions);
  return Number.isFinite(value) && value > 0 ? value : null;
}

// "Fits our room" (PASS 5): his likely price (above) is within what you can legally pay him today, and you have an open
// roster spot. It says nothing about whether he would sign: no private floor goes into it.
function freeAgencyPlayerFitsRoom(player, room) {
  const most = freeAgencyCanPay(player);
  return most !== null && freeAgencyKnownPrice(player, room) <= most + 1e-9 && freeAgencyOpenRosterSpots(room) > 0;
}

function phaseFreeAgencyMarketCard(room = state.data.freeagency || {}) {
  const { phase, exclusive, completed } = freeAgencyRoomState(room);
  const rows = freeAgencyMarketRows(room);
  const total = (room.candidates || []).length;
  const cap = room.cap || {};
  const ledger = room.cap_ledger?.current || {};
  const title = exclusive ? "Your Free Agents" : phase === "free_agency" ? "Free Agency" : "Current Free Agents";
  const calendar = room.offseason_checklist?.calendar || {};
  const day = exclusive
    ? `Own-team talks · other teams from ${shortDate(calendar.market_opens) || "June 30"}`
    : phase === "free_agency" ? (completed ? "Market days over" : `Market day ${room.state?.day || 1} of ${room.state?.day_count || 5}`) : rowLabel(phase || "regular_season");
  const note = exclusive
    ? "Only your own free agents for now: Bird rights let you go over the cap and the tax to keep them (never past a hard cap you triggered). A deal is official as soon as he agrees."
    : phase === "free_agency"
      ? (completed ? "Free agency is over. Advance to the next phase from the top bar." : "Your offers are answered right away by the rule rival bids face: reach today's bar and beat the best bid.")
      : "Anyone still unsigned can sign with you now; he answers your offer right away.";
  const filters = state.freeAgentMarketFilters || {};
  const scopes = [
    ["market", "All", total],
    ["shortlist", "Shortlist", state.freeAgentShortlistIds.length],
    ...(freeAgencyBidding(room) ? [["bids", "Has bids", (room.candidates || []).filter((p) => Number(p.offer_count || 0) > 0).length]] : []),
    ["offers", "My offers", freeAgencyMyOfferIds(room).size],
  ];
  const compareMode = state.freeAgentCompareMode;
  const compared = state.freeAgentCompareIds.length;
  const compareLabel = !compareMode ? "Compare" : compared >= 2 ? `Compare ${compared}` : "Cancel compare";
  // UI notes Dec 10, evening: in free agency the title, the team logo (the sidebar has it), "Market day 2 of 5" in small
  // print and "110 of 110 players" are gone; the market day is under the date in the sidebar and on the sim button.
  // Before the market opens the title still says whose free agents these are.
  // The Free agents page (the sidebar tool) has its title in the page head.
  const heading = phase === "free_agency" || !exclusive ? "" : `<div class="fa-market-title"><div><p>${escapeHtml(day)}</p><h3>${escapeHtml(title)}${pageInfoMark(note)}</h3></div></div>`;
  return `<section class="fa-panel fa-market" data-free-agency-market-card aria-label="Free-agent market">
    <header class="fa-market-head">
      ${heading}
      ${freeAgencyBooksTable(room, cap, ledger)}
    </header>
    ${offerSheetDecisionMarkup(room)}
    <div class="fa-market-tools" role="group" aria-label="Filter and sort free agents">
      <div class="fa-scope" role="radiogroup" aria-label="Which players">${scopes.map(([scope, label, count]) => `<button type="button" role="radio" aria-checked="${state.freeAgentMarketScope === scope}" class="${state.freeAgentMarketScope === scope ? "is-active" : ""}" data-fa-market-scope="${scope}">${escapeHtml(label)} <b>${escapeHtml(count)}</b></button>`).join("")}</div>
      <label class="fa-filter-search"><span class="sr-only">Search players</span><input type="search" data-fa-filter-search value="${escapeAttr(filters.search || "")}" placeholder="Search players" autocomplete="off" /></label>
      <label><span>Pos</span><select data-fa-filter-position aria-label="Position">${[["all", "All"], ...FREE_AGENCY_POSITIONS.map((p) => [p, p])].map(([value, label]) => `<option value="${value}" ${(filters.position || "all") === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label><span>Age</span><select data-fa-filter-age aria-label="Maximum age">${[["", "Any"], ["24", "≤ 24"], ["27", "≤ 27"], ["30", "≤ 30"], ["33", "≤ 33"]].map(([value, label]) => `<option value="${value}" ${String(filters.maxAge || "") === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label><span>OVR ≥</span><input type="number" min="1" max="99" step="1" data-fa-filter-overall value="${escapeAttr(filters.minOverall || "")}" placeholder="Any" aria-label="Minimum overall rating" /></label>
      <label class="fa-filter-check" title="${escapeAttr(`Only players whose likely price fits what you can legally pay them today (the ask while the market days run, otherwise the market estimate; never under the minimum), while you have an open roster spot (${room.roster_count ?? "?"} of ${freeAgencyRosterMaximum(room)} used). It does not say whether a player would sign.`)}"><input type="checkbox" data-fa-filter-afford ${filters.afford ? "checked" : ""} /> <span>Fits our room</span></label>
      <button type="button" class="ui-command" data-fa-filter-reset>Reset</button>
      <button type="button" class="ui-command${compareMode ? " is-active" : ""}" data-fa-compare-toggle aria-pressed="${compareMode}">${escapeHtml(compareLabel)}</button>
      ${freeAgencyViewsBar()}
    </div>
    <div class="fa-market-scroll">${freeAgencyMarketTable(rows, room)}</div>
  </section>`;
}

// The cap position over the market, as a one-row table: a heading over each figure (user notes, 2026-12-09: "This
// table should be presented in a table"; it was a row of tiles).
function freeAgencyBooksTable(room, cap, ledger) {
  // What each money figure means and what it lets you do, behind an "i" on its heading (UI notes Dec 10: "if we have
  // $50M under the tax, why can't I spend all that?"). The rules are the engine's (cap_ledger.py, exception-help.js).
  const line = (value) => (Number(value) > 0 ? ` (${money(value)})` : "");
  const largest = money(freeAgencyMaxOffer(room));
  const info = {
    cap: `Space under the salary cap${line(ledger.salary_cap_millions)}. Only cap room lets you pay an outside free agent whatever fits in it. It already counts the cap holds for your own unsigned free agents and a minimum salary for each empty roster spot.`,
    tax: `How far your payroll is below the luxury tax line${line(cap.tax_line_millions ?? ledger.tax_line_millions)}. It is not money you can spend on outside free agents: a signing has to fit your cap room or one of your exceptions, so your largest offer today is ${largest}. It is room to re-sign your own players with Bird rights, and to take on salary in trades without matching it.`,
    apron: `Room below the first apron${line(ledger.first_apron_millions)}, the line above the tax. Signing someone with the full mid-level or the bi-annual exception hard-caps you here: your payroll can't pass it for the rest of the season.`,
    offer: `The most you can offer an outside free agent for his first season right now: your cap room or your biggest unused exception (such as the mid-level), whichever is larger, while staying under any apron you are held to. Your own free agents can get more with Bird rights.`,
    hard: ledger.hard_cap ? `You used an exception that hard-caps you at the ${ledger.hard_cap.level === "first_apron" ? "first" : "second"} apron${line(ledger.hard_cap.amount_millions)}: your payroll can't go over it for the rest of the season.` : "",
  };
  // Colour where it tells you something (UI notes Dec 10): room under a line in green, over it in red, the largest offer
  // (the money you can really spend) in the accent blue, a full roster in red; the place to play gets its meter.
  const room_tone = (value) => (!Number.isFinite(Number(value)) ? "" : Number(value) < 0 ? "over" : Number(value) > 0 ? "good" : "");
  const cells = [
    room.team_place ? {label: "Place to play", value: room.team_place.word, html: `${teamPlaceMeter(room.team_place)}${escapeHtml(room.team_place.word)}`, tone: teamPlaceTone(room.team_place), title: teamPlaceTitle(room.team_place)} : null,
    {label: "Roster", value: room.roster_count == null ? "—" : `${room.roster_count} / ${freeAgencyRosterMaximum(room)}`, tone: Number(room.roster_count) >= freeAgencyRosterMaximum(room) ? "over" : ""},
    {label: "Payroll", value: money(cap.salary_total_millions) || "—"},
    {label: "Cap room", value: signedMoney(ledger.cap_room_millions ?? cap.cap_room_millions) || "—", tone: room_tone(ledger.cap_room_millions ?? cap.cap_room_millions), info: info.cap},
    {label: "Under tax", value: signedMoney(cap.tax_space_millions) || "—", tone: room_tone(cap.tax_space_millions), info: info.tax},
    {label: "Under 1st apron", value: signedMoney(ledger.room_under_first_apron_millions) || "—", tone: room_tone(ledger.room_under_first_apron_millions), info: info.apron},
    ledger.hard_cap
      ? {label: "Hard-capped", value: `${ledger.hard_cap.level === "first_apron" ? "1st" : "2nd"} apron`, tone: "over", info: info.hard}
      : {label: "Largest offer", value: largest, tone: "accent", info: info.offer},
    cap.tax_payout && cap.tax_payout.tax_bill_millions > 0
      ? {label: `Tax bill ${shortSeasonLabel(cap.tax_payout.season)}`, value: signedMoney(-cap.tax_payout.tax_bill_millions), tone: "over"} : null,
  ].filter(Boolean);
  const season = room.signing_season || "next season";
  return `<table class="fa-books-table" data-no-sort aria-label="${escapeAttr(`${season} cap position`)}">`
    + `<thead><tr>${cells.map((cell) => `<th scope="col">${escapeHtml(cell.label)}${cell.info ? pageInfoMark(cell.info) : ""}</th>`).join("")}</tr></thead>`
    + `<tbody><tr>${cells.map((cell) => `<td${cell.tone ? ` class="is-${escapeAttr(cell.tone)}"` : ""}${cell.title ? ` title="${escapeAttr(cell.title)}"` : ""}>${cell.html || escapeHtml(cell.value)}</td>`).join("")}</tr></tbody></table>`;
}

function freeAgencyMyOfferIds(room) {
  return new Set([
    ...(room.user_offers || []).map((offer) => String(offer.player_id || "")),
    ...(room.user_offer_history || []).map((offer) => String(offer.player_id || "")),
  ].filter(Boolean));
}

// Re-signing and the market days: rival teams bid. The rest of the year a free agent answers your offer on his own.
function freeAgencyBidding(room = state.data.freeagency || {}) {
  return !room.phase || ["re_signing", "free_agency"].includes(String(room.phase));
}

// A free agent you bid on or were talking to who signs while the days go by gets a pop-up, with you or elsewhere (UI
// notes Dec 10, evening: "show some popup so it's not something the user would miss"). Before a sim: who you are in on,
// and the moves already on the wire; after it, the new signings of those players.
const freeAgencyMoveKey = (move) => `${move.date}|${move.player_id}|${move.kind}`;
function freeAgencyWatchList(room = state.data.freeagency || {}) {
  const ids = new Set([...freeAgencyMyOfferIds(room), ...(room.user_talk_ids || []).map(String)]);
  const players = new Map((room.candidates || []).filter((player) => ids.has(String(player.id))).map((player) => [String(player.id), player]));
  return {ids, players, seen: new Set((room.league_moves || []).map(freeAgencyMoveKey)), team: room.team?.id || ""};
}
function freeAgencySignedSince(watch, room) {
  if (!watch?.ids.size) return [];
  return (room?.league_moves || []).filter((move) => move.kind === "free_agent_signing" && watch.ids.has(String(move.player_id)) && !watch.seen.has(freeAgencyMoveKey(move)));
}
function showFreeAgencySignedModal(watch, room) {
  const moves = freeAgencySignedSince(watch, room);
  if (!moves.length) return false;
  const rows = moves.map((move) => {
    const player = watch.players.get(String(move.player_id)) || {id: move.player_id, name: move.player_name};
    const team = teamLabel((move.team_ids || [])[0]) || "";
    const ours = (move.team_ids || []).includes(watch.team);
    const logo = teamLogoSrc(team);
    const years = Number(move.years || 0);
    return `<tr class="${ours ? "is-ours" : ""}"><th scope="row"><span class="fa-signed-player">${playerHeadshotMarkup(player, "roster-player-headshot") || ""}<button type="button" class="trade-player-link" data-dashboard-player-card="${escapeAttr(move.player_id)}">${escapeHtml(move.player_name || player.name || "")}</button></span></th>
      <td><span class="fa-signed-team"${globalThis.teamPageAttr?.(team) ?? ""}>${logo ? `<img src="${escapeAttr(logo)}" alt="" />` : ""}${escapeHtml(ours ? `${team} (you)` : team)}</span></td>
      <td>${move.aav_millions ? `${escapeHtml(money(move.aav_millions))}${years ? ` × ${years}` : ""}` : "—"}</td>
      <td>${escapeHtml(shortDate(move.date) || move.date || "")}</td></tr>`;
  }).join("");
  const mine = moves.filter((move) => (move.team_ids || []).includes(watch.team)).length;
  const title = mine === moves.length ? (mine === 1 ? "He signed with you" : "They signed with you") : moves.length === 1 ? "A player you bid on signed" : "Players you bid on signed";
  state.modal = {kind: "faSigned", title, subtitle: "", body: `<table class="fa-signed-table" data-no-sort><thead><tr><th scope="col">Player</th><th scope="col">Signed with</th><th scope="col">Contract</th><th scope="col">Date</th></tr></thead><tbody>${rows}</tbody></table>`};
  renderModal();
  return true;
}

function scopedFreeAgencyCandidates(room) {
  const filters = state.freeAgentMarketFilters || {};
  const query = String(filters.search || "").trim().toLowerCase();
  const minimum = Number(filters.minOverall);
  const maxAge = Number(filters.maxAge);
  let candidates = (room.candidates || []).filter((candidate) => {
    if (query && !String(candidate.name || "").toLowerCase().includes(query)) return false;
    if (filters.position && filters.position !== "all" && !String(candidate.position || "").split("/").includes(filters.position)) return false;
    if (filters.minOverall !== "" && filters.minOverall != null && Number.isFinite(minimum) && Number(candidate.ratings?.overall || 0) < minimum) return false;
    if (filters.maxAge && Number.isFinite(maxAge) && Number(candidate.age || 0) > maxAge) return false;
    if (filters.afford && !freeAgencyPlayerFitsRoom(candidate, room)) return false;
    return true;
  });
  if (state.freeAgentMarketScope === "shortlist") {
    const shortlisted = new Set(state.freeAgentShortlistIds.map(String));
    candidates = candidates.filter((candidate) => shortlisted.has(String(candidate.id)));
  } else if (state.freeAgentMarketScope === "bids" && freeAgencyBidding(room)) {
    candidates = candidates.filter((candidate) => Number(candidate.offer_count || 0) > 0);
  } else if (state.freeAgentMarketScope === "offers") {
    const offered = freeAgencyMyOfferIds(room);
    candidates = candidates.filter((candidate) => offered.has(String(candidate.id)));
  }
  return candidates;
}

function freeAgencyMarketRows(room = state.data.freeagency || {}) {
  return sortFreeAgencyCandidates(scopedFreeAgencyCandidates(room));
}

// Rival-bid mood: his best bid's interest against the bar he needs today to sign it (the bar falls each day).
function freeAgencyMood(player, exclusive = false) {
  if (exclusive) return { tone: "rights", label: "Your rights", interest: null, bar: null, title: "Exclusive re-signing window: no other team may bid yet." };
  const offer = player.highest_offer;
  if (!offer) return { tone: "quiet", label: "No bids", interest: null, bar: null, title: "No team has bid on him yet." };
  const interest = Number(offer.interest_score || 0);
  const bar = Number(player.sign_bar_today);
  const ready = Number.isFinite(bar) && interest >= bar;
  return {
    tone: ready ? "hot" : "cool",
    label: ready ? "Ready to sign" : "Weighing bids",
    interest, bar: Number.isFinite(bar) ? bar : null,
    title: `Best bid: ${offer.team_abbrev || "—"}. ${ready ? "He is ready to sign it at the end of the day unless a better bid arrives." : "He is still weighing it."}`,
  };
}

function freeAgencyMoodCell(player, exclusive = false) {
  const mood = freeAgencyMood(player, exclusive);
  // No rival score or bar is printed: an interest level (Strong / Some / Watching) from the same two numbers.
  const level = mood.interest == null ? "" : globalThis.ContractTalks?.interestMarkup?.(globalThis.ContractTalks.interestLevel(mood.interest, mood.bar)) || "";
  return `<span class="fa-mood fa-mood-${mood.tone}" title="${escapeAttr(mood.title)}">${level || `<em>${escapeHtml(mood.label)}</em>`}</span>`;
}

function freeAgencyBidsCell(player, exclusive = false) {
  const offer = player.highest_offer;
  const count = Number(player.offer_count || 0);
  // FA-REAL slices 2-3: a restricted free agent signs elsewhere only on an offer sheet his team may match.
  if (player.offer_sheet_pending) {
    const sheet = player.offer_sheet_pending;
    return `<span class="fa-sheet-chip" title="${escapeAttr(`He signed an offer sheet with ${sheet.bidder_abbrev}; ${sheet.rights_abbrev} has until the end of ${sheet.match_deadline} to match.`)}">Sheet · ${escapeHtml(sheet.bidder_abbrev)}</span>`;
  }
  if (player.restricted && (!offer || !count)) {
    const holder = player.restricted.yours ? "you" : player.restricted.team_abbrev;
    return `<span class="fa-muted" title="${escapeAttr(holder === "you" ? "Your restricted free agent: other teams can sign him only to an offer sheet, which you may match." : `Restricted free agent of ${holder}: sign him to an offer sheet, which ${holder} may match.`)}">Restricted · ${escapeHtml(holder === "you" ? "yours" : holder)}</span>`;
  }
  if (!offer || !count) return `<span class="fa-muted">${exclusive ? "Exclusive" : "—"}</span>`;
  const logo = teamLogoSrc(offer.team_abbrev);
  return `<span class="fa-bids" title="${escapeAttr(`${count} live bid${count === 1 ? "" : "s"}; best: ${offer.team_abbrev}`)}"><b>${escapeHtml(count)}</b>${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(offer.team_abbrev || "")}"${globalThis.teamPageAttr?.(offer.team_abbrev) ?? ""} />` : ""}<span>${escapeHtml(offer.team_abbrev || "")}</span></span>`;
}

// The market's "show for each player" tick boxes (UI notes Dec 10: "somewhere in here we should have the checkboxes
// for the player information"). The same idea as the offers, the trade finder and the checklist: a line under each
// player for each box ticked. The table already shows his ratings, last season's numbers and his ask, so those boxes
// are not repeated (no figure twice); Health is the market's own: games a season he is expected to miss.
const FREE_AGENCY_VIEWS = [["minutes", "Minutes"], ["health", "Health"], ["outlook", "Outlook"], ["friends", "Friends"]];
const freeAgencyShownViews = () => FREE_AGENCY_VIEWS.map(([id]) => id).filter((id) => (state.freeAgentViews || []).includes(id));
function freeAgencyViewsBar() {
  const shown = freeAgencyShownViews();
  return `<div class="fa-views"><span>Show</span><div class="tr-filter" role="group" aria-label="What to show for each player">${FREE_AGENCY_VIEWS.map(([id, label]) => `<button type="button" data-fa-view="${id}" aria-pressed="${shown.includes(id)}" class="${shown.includes(id) ? "active" : ""}">${label}</button>`).join("")}</div></div>`;
}
function freeAgencyReadoutLines(player) {
  const shown = freeAgencyShownViews();
  const body = {
    minutes: () => { const minutes = Number(player.mpg); return Number(player.games) > 0 && minutes > 0 ? `<b>${minutes.toFixed(0)}</b><small>min a game last season</small>` : "<small>No games last season</small>"; },
    health: () => {
      const lost = Number(player.injury_body?.t), typical = Number(player.injury_body?.y);
      if (!Number.isFinite(lost)) return "<small>—</small>";
      const tone = Number.isFinite(typical) && lost > typical * 1.25 ? " is-warn" : Number.isFinite(typical) && lost < typical * 0.8 ? " is-good" : "";
      return `<b class="fa-ro-health${tone}">${lost.toFixed(0)}</b><small>games a season lost to injury${Number.isFinite(typical) ? ` · typical ${typical.toFixed(0)}` : ""}</small>`;
    },
    outlook: () => freeAgencyOutlookCell(player.id),
    friends: () => globalThis.PlayerFriends?.freeAgencyLine?.(player) || "<small>—</small>",   // PLAYER-FRIENDS
  };
  return shown.map((id) => `<span class="tr-ro-line" data-offer-show="${id}"><small class="tr-ro-label">${FREE_AGENCY_VIEWS.find(([view]) => view === id)[1]}</small><span class="tr-ro-body">${body[id]()}</span></span>`).join("");
}
// A second row under the player's, spanning the table; empty (and hidden) when nothing is ticked.
function freeAgencyReadoutRow(player, columns) {
  return `<tr class="fa-readout" data-fa-readout-for="${escapeAttr(player.id)}"><td colspan="${columns}"><span class="ck-readout fa-ro" data-fa-asset="${escapeAttr(player.id)}">${freeAgencyReadoutLines(player)}</span></td></tr>`;
}
// The Outlook line: projections are asked for twenty players at a time, in the table's order, so the rows on screen
// fill first and each batch is drawn in as it lands (one look-up for the whole market of 110 took over ten seconds).
// The figures share the offers' daily store (offerOutlookStore), so a player is projected once a day. No "Now": the
// row's OVR column is that figure.
let freeAgencyOutlookQueue = [], freeAgencyOutlookRunning = false;
function freeAgencyOutlookCell(id) {
  const store = offerOutlookStore();
  if (store.players[id]) return offerOutlookCell(id, {now: false});
  if (!store.asked.has(id)) {
    store.asked.add(id);
    freeAgencyOutlookQueue.push(id);
    if (!freeAgencyOutlookRunning) { freeAgencyOutlookRunning = true; setTimeout(loadFreeAgencyOutlooks, 0); }
  }
  return "<small>…</small>";
}
async function loadFreeAgencyOutlooks() {
  try {
    while (freeAgencyOutlookQueue.length) {
      const store = offerOutlookStore();
      // A sim is under way: page requests slow it, so the rest is asked again when the page is next drawn.
      if (state.simulationRunning) { freeAgencyOutlookQueue.forEach((id) => store.asked.delete(id)); freeAgencyOutlookQueue = []; break; }
      const ids = freeAgencyOutlookQueue.splice(0, 20);
      try {
        const result = await action("team_outlook", {...savePayload(), player_ids: ids});
        ids.forEach((id) => { store.players[id] = result.players?.[id] || []; });
      } catch { ids.forEach((id) => { store.players[id] = []; }); }
      ids.forEach((id) => document.querySelectorAll(`.fa-ro[data-fa-asset="${CSS.escape(id)}"] [data-offer-show="outlook"] .tr-ro-body`)
        .forEach((body) => { body.innerHTML = offerOutlookCell(id, {now: false}); }));
    }
  } finally { freeAgencyOutlookRunning = false; }
}

const FREE_AGENCY_MARKET_COLUMNS = [
  { key: "shortlist", label: "", sortable: false, width: 22, title: "Shortlist" },
  { key: "name", label: "Player", width: 146 },
  { key: "position", label: "Pos", width: 36 },
  { key: "age", label: "Age", width: 32 },
  { key: "overall", label: "OVR", width: 80, title: "Overall rating (the same number the roster tables show)" },
  { key: "offense", label: "OFF", width: 80 },
  { key: "defense", label: "DEF", width: 80 },
  { key: "production", label: "Last season", width: 66, title: "Points / rebounds / assists per game last season (sorts by points)" },
  { key: "market", label: "Market", width: 70, title: "An estimate from real signed deals of players like him (position, OVR and age), adjusted to this cap: the median, never under his minimum. Point at a figure for the deals behind it. Not his ask, and not what he would accept." },
  { key: "ask_millions", label: "Ask", width: 72, title: "His ask per season. While the market days run it is what rival teams bid against, and it moves each day. \"min\": he asks for his minimum salary." },
  { key: "can_pay", label: "You can pay", width: 82, title: "Exactly the most the signing rules let you pay him in year one today: Bird rights, cap room or an exception's remaining budget." },
  { key: "bids", label: "Bids", width: 90, title: "Live rival bids and the best one" },
  { key: "interest", label: "Interest", width: 104, title: "How keen he is on his best bid. Strong: he signs it at the end of the day unless a better bid arrives. Your own offers face the same rule: reach today's bar and beat the best bid." },
];

// PASS 5 cells. Market: the estimate from real deals ("≈" when the match had to widen past his position; "min" when the
// deals say his minimum; a dash when there are too few deals), the deals behind it on hover. Ask: never under his
// minimum. You can pay: the exact legal most.
function freeAgencyMarketCell(player) {
  const market = player.market || {};
  if (market.millions === null || market.millions === undefined) return `<span class="fa-muted" title="${escapeAttr(market.words || "No estimate")}">—</span>`;
  // His minimum as the slider and the Ask column round it (up to the tenth), so the two never disagree.
  const minimum = freeAgencyPlayerMinimum(player);
  const atMinimum = market.basis === "minimum" || Number(market.millions) <= minimum + 0.05;
  const value = Math.max(Number(market.millions), minimum);
  return `<span class="fa-market-est is-${escapeAttr(market.basis)}" title="${escapeAttr(market.words || "")}">${market.basis === "wider" && !atMinimum ? "≈" : ""}${escapeHtml(compactMarketMoney(value))}${atMinimum ? `<small class="fa-tag">min</small>` : ""}</span>`;
}
function freeAgencyAskCell(player, room) {
  const shown = freeAgencyShownAsk(player, room);
  const service = player.legal?.years_of_service;
  const title = shown.atMinimum ? `He asks for his minimum salary${service != null ? ` (${service} year${Number(service) === 1 ? "" : "s"} in the league)` : ""}.` : "His ask per season.";
  return `<span class="fa-ask" title="${escapeAttr(title)}"><strong>${escapeHtml(compactMarketMoney(shown.millions))}</strong>${shown.atMinimum ? `<small class="fa-tag">min</small>` : freeAgencyAskChange(player.ask_change_millions)}</span>`;
}
function freeAgencyCanPayCell(player, room) {
  const most = freeAgencyCanPay(player);
  if (most === null) return `<span class="fa-muted" title="No signing rule lets you pay him today">None</span>`;
  const short = most + 1e-9 < freeAgencyKnownPrice(player, room);
  return `<span class="fa-canpay${short ? " is-short" : ""}" title="${escapeAttr(`The most the rules let you pay him in year one today${player.legal?.at_price?.label ? ` (${player.legal.at_price.label})` : ""}.`)}">${escapeHtml(compactMarketMoney(most))}</span>`;
}

// Why the list is empty: a full roster empties "Fits our room" whatever the prices, so say that instead.
function freeAgencyEmptyWords(room) {
  const filters = state.freeAgentMarketFilters || {};
  if (filters.afford && freeAgencyOpenRosterSpots(room) <= 0) return `Your roster is full (${room.roster_count ?? "?"} of ${freeAgencyRosterMaximum(room)}): nobody fits until a spot opens.`;
  return "No players match these filters.";
}

function freeAgencyMarketTable(rows, room = state.data.freeagency || {}) {
  const { exclusive } = freeAgencyRoomState(room);
  const sort = state.freeAgentMarketSort || { key: "overall", direction: "desc" };
  // Rival bids only exist in the market days: the rest of the year (the Free agents tool) the columns would read "No
  // bids" on every row.
  const bidding = freeAgencyBidding(room);
  const columns = [
    ...(state.freeAgentCompareMode ? [{ key: "compare", label: "", sortable: false, width: 24, title: "Compare" }] : []),
    ...FREE_AGENCY_MARKET_COLUMNS.filter((column) => bidding || !["bids", "interest"].includes(column.key)),
  ];
  const width = columns.reduce((sum, column) => sum + column.width, 0);
  const sorted = (key) => (sort.key === key ? " is-sorted" : "");
  const head = columns.map((column) => {
    if (column.sortable === false) return `<th scope="col" class="fa-col-${column.key}"><span class="sr-only">${escapeHtml(column.title || column.key)}</span></th>`;
    const active = sort.key === column.key;
    const aria = active ? (sort.direction === "asc" ? "ascending" : "descending") : "none";
    return `<th scope="col" class="fa-col-${column.key}${sorted(column.key)}" aria-sort="${aria}"><button type="button" data-fa-market-sort="${column.key}"${column.title ? ` title="${escapeAttr(column.title)}"` : ""}>${escapeHtml(column.label)}${active ? `<i class="sort-tri" aria-hidden="true">${sort.direction === "asc" ? "▲" : "▼"}</i>` : ""}</button></th>`;
  }).join("");
  const body = rows.map((player) => {
    const ratings = player.ratings || {};
    const id = String(player.id);
    const selected = String(state.selectedFreeAgent || "") === id;
    const shortlisted = state.freeAgentShortlistIds.includes(player.id);
    const compared = state.freeAgentCompareIds.includes(player.id);
    const bar = (value) => `<span class="fa-rating player-rating-bar" style="${playerRatingBarStyle(value)}"><em>${draftMetric(value)}</em><i aria-hidden="true"><b style="${playerRatingBarStyle(value)}"></b></i></span>`;
    return `<tr class="${selected ? "is-selected" : ""}" data-fa-select="${escapeAttr(id)}" tabindex="${selected ? 0 : -1}" aria-selected="${selected}">
      ${state.freeAgentCompareMode ? `<td class="fa-cell fa-col-compare"><input type="checkbox" class="free-agency-compare-checkbox" data-fa-compare="${escapeAttr(id)}" tabindex="${selected ? 0 : -1}" aria-label="Compare ${escapeAttr(player.name)}" ${compared ? "checked" : ""} /></td>` : ""}
      <td class="fa-cell fa-col-shortlist"><button type="button" class="fa-star${shortlisted ? " is-active" : ""}" data-fa-shortlist="${escapeAttr(id)}" tabindex="${selected ? 0 : -1}" aria-pressed="${shortlisted}" aria-label="${shortlisted ? "Remove from" : "Add to"} shortlist: ${escapeAttr(player.name)}" title="${shortlisted ? "On your shortlist" : "Add to shortlist"}">${shortlisted ? "★" : "☆"}</button></td>
      <th scope="row" class="fa-cell fa-col-name${sorted("name")}"><span class="fa-player">${playerHeadshotMarkup(player, "roster-player-headshot") || playerHeadshotMarkup({ is_prospect: true }, "roster-player-headshot")}<button type="button" class="fa-player-name" data-fa-player-card="${escapeAttr(id)}" tabindex="${selected ? 0 : -1}" title="Open ${escapeAttr(player.name)}'s player card">${playerNameWithInjuryMarkup(player)}</button>${globalThis.PlayerFriends?.freeAgencyMark?.(player) || ""}</span></th>
      <td class="fa-cell${sorted("position")}">${escapeHtml(player.position || "—")}</td>
      <td class="fa-cell${sorted("age")}">${escapeHtml(Number.isFinite(Number(player.age)) ? Math.round(Number(player.age)) : "—")}</td>
      <td class="fa-cell${sorted("overall")}">${bar(ratings.overall)}</td>
      <td class="fa-cell${sorted("offense")}">${bar(ratings.offense ?? ratings.overall)}</td>
      <td class="fa-cell${sorted("defense")}">${bar(ratings.defense)}</td>
      <td class="fa-cell${sorted("production")}">${Number(player.games || 0) ? `${draftMetric(player.ppg)}/${draftMetric(player.rpg)}/${draftMetric(player.apg)}` : `<span class="fa-muted" title="No games played last season">—</span>`}</td>
      <td class="fa-cell${sorted("market")}">${freeAgencyMarketCell(player)}</td>
      <td class="fa-cell${sorted("ask_millions")}">${freeAgencyAskCell(player, room)}</td>
      <td class="fa-cell${sorted("can_pay")}">${freeAgencyCanPayCell(player, room)}</td>
      ${bidding ? `<td class="fa-cell${sorted("bids")}">${freeAgencyBidsCell(player, exclusive)}</td>
      <td class="fa-cell${sorted("interest")}">${freeAgencyMoodCell(player, exclusive)}</td>` : ""}
    </tr>${freeAgencyReadoutRow(player, columns.length)}`;
  }).join("");
  return `<table class="fa-market-table" style="min-width:${width}px" aria-label="Free agents" aria-rowcount="${rows.length}">
    <colgroup>${columns.map((column) => `<col style="width:${column.width}px">`).join("")}</colgroup>
    <thead><tr>${head}</tr></thead>
    <tbody>${body || `<tr><td colspan="${columns.length}" class="fa-empty">${escapeHtml(freeAgencyEmptyWords(room))}</td></tr>`}</tbody>
  </table>`;
}

function sortFreeAgencyCandidates(candidates) {
  const sort = state.freeAgentMarketSort || { key: "overall", direction: "desc" };
  const direction = sort.direction === "asc" ? 1 : -1;
  return [...candidates].sort((a, b) => {
    const av = freeAgencySortValue(a, sort.key);
    const bv = freeAgencySortValue(b, sort.key);
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * direction || String(a.name || "").localeCompare(String(b.name || ""));
    return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" }) * direction || String(a.name || "").localeCompare(String(b.name || ""));
  });
}

function freeAgencySortValue(player, key) {
  const ratings = player.ratings || {};
  if (key === "offense") return Number(ratings.offense ?? ratings.overall ?? 0);
  if (key in ratings) return Number(ratings[key] || 0);
  if (key === "production") return Number(player.ppg || 0);
  if (key === "interest") return Number(player.highest_offer?.interest_score || 0);
  if (key === "highest_offer") return Number(player.highest_offer?.aav_millions || 0);
  if (key === "bids") return Number(player.offer_count || 0) * 1000 + Number(player.highest_offer?.aav_millions || 0);
  if (key === "age") return Number(player.age || 0);
  if (key === "market") return player.market?.millions !== null && Number.isFinite(Number(player.market?.millions)) ? Math.max(Number(player.market.millions), freeAgencyPlayerMinimum(player)) : -1;
  if (key === "ask_millions") return freeAgencyShownAsk(player).millions;
  if (key === "can_pay") return freeAgencyCanPay(player) ?? -1;
  const value = player[key];
  return typeof value === "number" ? value : String(value || "");
}

// ---- Offer builder -------------------------------------------------------------------------------------------------

function roundOfferTenth(value) {
  return Math.round(Number(value || 0) * 10) / 10;
}

function freeAgencyOfferDraft(player, room = state.data.freeagency || {}) {
  if (!player) return null;
  state.freeAgentOfferDrafts ||= {};
  const key = `${state.currentSave || ""}:${room.phase || ""}:${player.id}`;
  if (!state.freeAgentOfferDrafts[key]) {
    const minimum = freeAgencyPlayerMinimum(player, room);
    const safe = Number.isFinite(Number(player.safe_years)) ? Number(player.safe_years) : 5;
    const sheet = player.offer_sheet;
    state.freeAgentOfferDrafts[key] = {
      aav: roundOfferTenth(clampNumber(Number((sheet ? sheet.want_millions : 0) || player.ask_millions || minimum), minimum, freeAgencyPlayerMaximum(player, room))),
      years: Math.max(sheet ? Number(sheet.min_years || 2) : player.bird_rights?.level === "early" ? 2 : 1, Math.min(4, safe || 1)),
      backload: false,  // FA-REAL slice 3: the Arenas year-3 jump (offer sheets to players with 1-2 years in the league)
      guaranteed: true,
      route: "",       // "" = the best legal way to pay (cap_ledger.quote picks it)
      // CONTRACT-TERMS: the salary path ("rising" = the largest legal raise, "flat", "declining" = the largest legal
      // decrease) and the final-season option ("none", "player", "team").
      path: "rising",
      option: "none",
      // Not touched yet: if the cap blocks these terms, the page moves to ones it allows (freeAgencyStartStep).
      auto: true,
    };
  }
  return state.freeAgentOfferDrafts[key];
}

// The signing page opens on an offer you can make (user, 2026-11-27). When the game says the opening terms cannot be
// paid, these are tried in turn, largest salary first: each way of paying that the cap sheet shows money in. The game's
// quote decides every one; nothing here says what is legal.
function freeAgencyStartCandidates(player, room, draft) {
  const minimum = freeAgencyPlayerMinimum(player, room);
  const fewest = player.offer_sheet ? Number(player.offer_sheet.min_years || 2) : 1;
  const books = room.cap_ledger?.current || {};
  const ways = [
    ...(player.bird_rights ? [{ most: Number(player.bird_rights.limit_millions), longest: draft.years }] : []),
    { most: Number(books.cap_room_millions), longest: draft.years },
    ...Object.values(books.exceptions || {}).filter((row) => row.available).map((row) => ({ most: Number(row.balance_millions), longest: Number(row.max_years) })),
    { most: minimum, longest: 2 },
  ];
  const seen = new Set([`${draft.aav}:${draft.years}`]);
  return ways.map((way) => ({
    aav: roundOfferTenth(Math.min(Number(draft.aav), Math.floor(way.most * 10 + 1e-6) / 10)),
    years: Math.max(fewest, Math.min(Number(draft.years), way.longest || draft.years)),
  })).filter((terms) => {
    const key = `${terms.aav}:${terms.years}`;
    if (!(terms.aav >= minimum - 1e-9) || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => b.aav - a.aav || b.years - a.years);
}

// One step of that search, after a quote arrives. True when the terms changed and the page should ask again. When
// nothing can be paid the opening terms come back, with the reasons.
function freeAgencyStartStep(player, room, draft, quote) {
  if (!draft.auto || !quote) return false;
  if (quote.ok || player.offer_sheet?.blocked_reason || player.signing_blocked_reason) { draft.auto = false; return false; }
  if (draft.auto === true) draft.auto = { first: { aav: draft.aav, years: draft.years }, left: freeAgencyStartCandidates(player, room, draft) };
  const next = draft.auto.left.shift();
  Object.assign(draft, next || draft.auto.first);
  if (!next) draft.auto = false;
  return true;
}

const CONTRACT_PATH_LABELS = { rising: "Rising", flat: "Flat", declining: "Declining" };
const CONTRACT_OPTION_LABELS = { none: "None", player: "Player option", team: "Team option" };

// Plain words for a salary path and option (the engine's contract_terms.describe says the same).
function contractShapeTitle(path, pct) {
  if (path === "flat") return "The same salary every season";
  if (path === "declining") return `The salary falls by ${pct}% of the first year each season (the largest legal decrease)`;
  return `The salary rises by ${pct}% of the first year each season (the largest legal raise)`;
}

function contractOptionTitle(option) {
  if (option === "player") return "Player option on the last season: he decides whether to play it (players like this)";
  if (option === "team") return "Team option on the last season: you decide whether to keep him (players count it as less money)";
  return "Every season is part of the deal";
}

// FA-REAL: legality comes from the engine's money calculator (action free_agent_offer_quote -> cap_ledger.quote), the
// same call submit_free_agent_offer makes, so the screen and the save agree. The room caches one quote per offer.
function freeAgencyQuoteKey(player, draft = {}) {
  return [state.currentSave || "", player?.id || "", roundOfferTenth(draft.aav).toFixed(1), Number(draft.years || 1), draft.route || "", draft.path || "rising", draft.option || "none", draft.guaranteed === false ? "n" : "g", draft.backload ? "b" : ""].join("|");
}

function freeAgencyQuote(player, draft = {}) {
  return state.freeAgentQuotes?.[freeAgencyQuoteKey(player, draft)] || null;
}

function freeAgencyRaisePct(player, draft = {}) {
  return (draft.path || "rising") === "flat" ? 0 : null;
}

// What the way you chose to pay (or the best legal one the game picked) allows, in one line.
function freeAgencyRouteHelp(route, quote) {
  const help = globalThis.ExceptionHelp;
  if (!help) return "";
  if (route && help.get(route)) return help.title(route);
  if (quote?.ok && help.get(quote.route)) return `Best legal way: ${help.title(quote.route)}`;
  return "";
}

function freeAgencyCapVerdict(quote, rules = {}) {
  if (rules.blocked_reason) return { ok: false, pending: false, limit: "review", message: rules.blocked_reason };
  if (!quote) return { ok: true, pending: true, limit: "", message: "" };
  return {
    ok: Boolean(quote.ok), pending: false, limit: quote.route || "", quote,
    message: quote.ok ? `Paid with ${quote.label || "a legal route"}.` : (quote.message || "Your team has no legal way to pay this."),
  };
}

function requestFreeAgencyQuote(player, draft, done) {
  if (!player || freeAgencyQuote(player, draft)) return;
  const key = freeAgencyQuoteKey(player, draft);
  clearTimeout(state.freeAgentQuoteTimer);
  state.freeAgentQuoteTimer = setTimeout(async () => {
    try {
      const result = await action("free_agent_offer_quote", {
        ...savePayload(), team: userTeam(), player_id: player.id, years: Number(draft.years || 1),
        aav_millions: roundOfferTenth(draft.aav), route: draft.route || "", raise_pct: freeAgencyRaisePct(player, draft),
        salary_path: draft.path || "rising", option: draft.option || "none", guaranteed: draft.guaranteed !== false,
        backload: Boolean(draft.backload),
      });
      state.freeAgentQuotes ||= {};
      state.freeAgentQuotes[key] = result.quote ? { ...result.quote, offer_sheet: result.offer_sheet || null, player_terms: result.player_terms || null } : null;
      if (freeAgencyQuoteKey(player, draft) === key) done?.();
    } catch (error) {
      console.warn("free_agent_offer_quote failed", error);
    }
  }, 160);
}

function freeAgencyCapSeasons(room = {}) {
  const start = String(room.signing_season || "");
  return Object.entries(room.cap_by_year || {})
    .filter(([season]) => !start || season >= start)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 5);
}

// Why an offer he turns down falls short, in the engine's own terms (play.user_offer_verdict, the rule his signing
// uses): his interest in your offer (salary against his ask, years against the length he prefers, your team) must
// reach today's bar and beat the best rival bid. In the market his bar starts high and drops each market day
// (free_agency_accept_threshold), so on the first days an offer at his ask can fall short: he holds out. Pass 4,
// phase 3: Bogoljub Marković at his own ask read "Not enough today"; the words now say which of these it is, and
// never the figure that signs him.
function freeAgencyShortfall(player, room, aav, terms, guaranteed, effect) {
  const ask = Number(player?.ask_millions);
  const rule = player?.offer_rule || {};
  const reason = terms?.verdict || "";
  const gtd = guaranteed ? "" : " (non-guaranteed)";
  const atAsk = Number.isFinite(ask) && aav >= ask - 1e-9;
  const rival = rule.best_rival;
  // Without the quote's reason, the binding one is whichever is higher: today's bar or the best rival's interest.
  const rivalBinds = Boolean(rival) && Number(rival.interest) >= Number(rule.bar);
  if (reason === "prefers_rival_bid" || (!reason && atAsk && rivalBinds)) {
    return { tone: "no", headline: "Another bid leads", detail: `${rival?.team_abbrev || "A rival"}'s bid interests him more today${gtd}. More money, or the length he prefers, can beat it.${effect}` };
  }
  if (!atAsk) return { tone: "no", headline: "Below his ask", detail: `He wants more from you on these terms${gtd}.${effect}` };
  if (rule.mode === "market") {
    const day = Number(room?.state?.day) || 1, last = Number(room?.state?.day_count) || 5;
    const when = day >= last ? "On the last market day he still holds out for more" : `It's market day ${day} of ${last}: early in free agency he holds out for his best offer, and each market day he asks less of an offer`;
    return { tone: "no", headline: "Holding out", detail: `${when}${gtd}. More money, or the length he prefers, can sign him sooner.${effect}` };
  }
  return { tone: "no", headline: "Not enough", detail: `At his ask he still wants more from you${gtd}: more money, or the length he prefers.${effect}` };
}

function freeAgencyAcceptFloor(player, years, key = "guaranteed") {
  const table = player?.accept_floor_by_years?.[key];
  const raw = table && Object.prototype.hasOwnProperty.call(table, String(years)) ? table[String(years)] : player?.accept_floor_offer_millions?.[key];
  return raw === null || raw === undefined || raw === "" ? Infinity : Number(raw);
}

function freeAgencyOfferPreview(player, room = {}, draft = {}) {
  const rules = room.offer_rules || {};
  const aav = roundOfferTenth(draft.aav);
  const maxYears = freeAgencyMaxYears(player, rules);
  const sheetTerms = player?.offer_sheet || null;
  const minYears = sheetTerms ? Number(sheetTerms.min_years || 2) : 1;
  const years = Math.max(minYears, Math.min(maxYears, Math.round(Number(draft.years || 1))));
  const guaranteed = sheetTerms ? true : draft.guaranteed !== false;
  const key = guaranteed ? "guaranteed" : "non_guaranteed";
  // The engine's floor for this length and guarantee (the AI bids' rule: today's bar and the best rival bid); null means
  // no salary wins him from you today.
  const safe = Number.isFinite(Number(player?.safe_years)) ? Number(player.safe_years) : 5;
  const quote = freeAgencyQuote(player, { ...draft, aav, years });
  // CONTRACT-TERMS: with a salary path or option other than the usual (rising, no option) the engine's quote says what
  // the shape is worth to him and the first-year salary he needs on these terms (play.user_offer_decision).
  const terms = sheetTerms ? null : quote?.player_terms || null;
  const usual = (draft.path || "rising") === "rising" && (draft.option || "none") === "none";
  const floor = terms ? (terms.floor_millions === null || terms.floor_millions === undefined ? Infinity : Number(terms.floor_millions))
    : usual ? freeAgencyAcceptFloor(player, years, key) : NaN;
  const floorOffer = floor;
  const cap = freeAgencyCapVerdict(quote, rules);
  const retires = years > safe;
  const optionProblem = terms?.option_problem || ((draft.option || "none") !== "none" && years < 2 ? "An option needs a contract of at least two seasons (the option is the last one)." : "");
  const accepts = !optionProblem && Number.isFinite(floor) && aav >= floor && !retires;
  const ratio = Number.isFinite(floor) && floor > 0 ? aav / floor : 0;
  const schedule = quote?.schedule || [];
  // The ledger's books by season (cap_ledger.cap_table): this season's cap payroll counts holds and empty-spot charges.
  const seasons = (room.cap_ledger?.by_year || []).map((row, index) => {
    const year = schedule[index];
    const salary = index < years ? Number(year ? year.salary_millions : aav) : 0;
    const charge = index < years ? Number(year ? year.cap_charge_millions : aav) : 0;
    const capRoom = index === 0 && quote?.ok && quote.cap_room_after_millions != null
      ? Number(quote.cap_room_after_millions) : Number(row.cap_room_millions || 0) - charge;
    return {
      season: row.season, salary, charge, payroll: Number(row.cap_payroll_millions || 0),
      after: Number(row.tax_payroll_millions || 0) + charge, capRoom,
      taxRoom: Number(row.room_under_tax_millions || 0) - charge,
      apronRoom: Number(row.room_under_first_apron_millions || 0) - charge,
      holds: Number(row.holds_millions || 0), hardCap: row.hard_cap,
    };
  });
  const total = schedule.length ? schedule.reduce((sum, row) => sum + Number(row.salary_millions || 0), 0) : aav * years;
  let verdict;
  const sheetQuote = quote?.offer_sheet || null;
  if (sheetTerms) {
    // FA-REAL slice 3: another team's restricted free agent signs only an offer sheet (offer_sheets.player_takes_sheet).
    const signs = sheetQuote ? sheetQuote.player_signs : aav >= Number(sheetTerms.want_millions || 0);
    if (sheetTerms.blocked_reason) verdict = { tone: "blocked", headline: "No offer sheet now", detail: sheetTerms.blocked_reason };
    else if (!cap.ok) verdict = { tone: "blocked", headline: sheetQuote && !sheetQuote.legal ? "Not a legal offer sheet" : "Blocked by the cap", detail: cap.message };
    else if (!signs) verdict = { tone: "no", headline: "He won't sign this sheet", detail: sheetQuote?.player_reason || "He wants more to sign a sheet now." };
    else verdict = { tone: "yes", headline: "He signs the offer sheet", detail: `${player.restricted?.team_abbrev || "His team"} then has until the end of the next day to match. ${cap.message || ""}`.trim() };
    return { playerId: player?.id, aav, years, maxYears, minYears, guaranteed, total, floor, floorOffer, safe, cap, quote, retires: false, accepts: signs && cap.ok, ratio, seasons, verdict,
      canSubmit: cap.ok && !sheetTerms.blocked_reason, offerSheet: sheetTerms };
  }
  const effect = terms?.effect ? ` ${terms.effect}` : "";
  if (player?.signing_blocked_reason) verdict = { tone: "blocked", headline: "Can't sign him", detail: player.signing_blocked_reason };
  else if (optionProblem) verdict = { tone: "blocked", headline: "Option not allowed", detail: optionProblem };
  else if (!cap.ok) verdict = { tone: "blocked", headline: "Blocked by the cap", detail: cap.message };
  else if (Number.isNaN(floor)) verdict = { tone: "pending", headline: "Checking his answer…", detail: "Working out what these terms are worth to him." };
  else if (retires) verdict = safe < 1
    ? { tone: "no", headline: "He turns this down", detail: "He plans to retire before the season starts; he will not sign a new contract." }
    : { tone: "no", headline: "He turns this down", detail: `He plans to retire after ${safe} season${safe === 1 ? "" : "s"}. Offer ${safe} year${safe === 1 ? "" : "s"} or fewer.` };
  else if (!accepts && !Number.isFinite(floor)) verdict = { tone: "no", headline: "He turns this down", detail: `No salary wins him from you today${player?.offer_rule?.best_rival ? `: ${player.offer_rule.best_rival.team_abbrev || "a rival"}'s bid interests him more` : ""}. His bar drops each day.` };
  // Pass 4, phase 2: the words never give the salary that signs him (the page says "about" his ask and one word).
  else if (!accepts) verdict = freeAgencyShortfall(player, room, aav, terms, guaranteed, effect);
  else verdict = { tone: "yes", headline: "He signs", detail: `He signs on these terms${guaranteed ? "" : " without a guarantee"}.${effect}${cap.message ? ` ${cap.message}` : ""}` };
  return { playerId: player?.id, ask: Number(player?.ask_millions), aav, years, maxYears, guaranteed, total, floor, floorOffer, safe, cap, quote, retires, accepts, ratio, seasons, verdict, terms,
    canSubmit: cap.ok && !player?.signing_blocked_reason && !optionProblem };
}

// CONTRACT-TERMS: one line under the selectors: the shape in words and what it does to his answer.
function freeAgencyShapeNote(preview, draft = {}) {
  const terms = preview.terms;
  const words = terms?.words || (preview.years < 2 ? "One season" : `${CONTRACT_PATH_LABELS[draft.path || "rising"]} salary, ${CONTRACT_OPTION_LABELS[draft.option || "none"].toLowerCase()}`);
  const value = terms && Math.abs(Number(terms.factor || 1) - 1) >= 0.005
    ? ` He counts these terms as ${Math.round(Math.abs(Number(terms.factor) - 1) * 100)}% ${Number(terms.factor) > 1 ? "more" : "less"} than the same first-year salary with the usual raises and no option.`
    : "";
  return `${words}. Salaries are saved year by year and the cap, tax and roster plans use them.${value}`;
}

// Only a team with full Bird rights may offer a fifth year (submit_free_agent_offer_action); everyone else offers four.
function freeAgencyMaxYears(player, rules = {}) {
  if (player?.offer_sheet) return Number(player.offer_sheet.max_years || 4);
  return Math.min(Number(rules.max_years || 5), Number(player?.bird_rights?.max_years || rules.outside_max_years || 4));
}

// One place to negotiate (user, 2026-11-27): a free agent is signed on his own page, the first tab, laid out like
// the contract extension page. There is no offer builder beside the market or the checklist any more.
// Pass 4, phase 2: the offer form is the "pay" view; Cap sheet and Other ways open in its place. Rival bids moved to
// the left column ("Also interested").
const FREE_AGENCY_SIGNING_VIEWS = [["pay", "Your offer"], ["cap", "Your cap sheet"], ["other", "Other ways"]];
const FREE_AGENCY_SIGNING_TITLES = {pay: "Your Offer", cap: "Your Cap Sheet", other: "Other Ways To Add Him"};

function freeAgencySigningTitle(player, room = state.data.freeagency || {}) {
  return player?.offer_sheet ? "Offer Sheet" : freeAgencyRoomState(room).exclusive ? "Re-signing Offer" : "Contract Offer";
}

function freeAgencySigningPage(room, player) {
  const title = freeAgencySigningTitle(player, room);
  return `<section class="player-card-page player-card-page--extension player-card-page--signing" data-player-page="0" data-page-title="${title}" aria-label="${title}">${freeAgencySigningLayout(room, player.id)}</section>`;
}

// What he asks for, beside your offer (pass 4, phase 2: the signing page in the talks layout). "About" his ask, never
// the exact salary that signs him: the verdict word says whether this offer does.
function freeAgencyFloorMarkup(player, preview) {
  const room = state.data.freeagency || {};
  const minimum = freeAgencyPlayerMinimum(player, room);
  const shown = freeAgencyShownAsk(player, room);
  const ask = shown.millions;
  const near = shown.atMinimum || ask <= minimum + 1.0;
  const service = player.legal?.years_of_service;
  const raise = Number(preview.quote?.raise_pct);
  const shape = preview.quote?.ok ? (raise > 0 ? `Rising ${raise}%` : raise < 0 ? `Declining ${-raise}%` : "Flat") : "";
  const terms = [shape, preview.guaranteed ? "" : "Non-guaranteed"].filter(Boolean).join(" · ");
  const gap = preview.verdict.tone === "yes" ? (preview.offerSheet ? "he signs the sheet" : "he signs at once") : freeAgencyVerdictWord(preview).toLowerCase();
  const years = service != null ? `${service} year${Number(service) === 1 ? "" : "s"} in the league` : "";
  const nearWords = shown.atMinimum ? `his minimum salary${years ? ` (${years})` : ""}` : near ? `near his minimum (${money(minimum)}${years ? `, ${years}` : ""})` : "";
  return `<div class="ct-table">
      <div class="ct-side is-you"><span class="ct-who">Your offer</span><b class="ct-fig">${escapeHtml(money(preview.aav))} × ${escapeHtml(preview.years)}</b>${terms ? `<span class="ct-terms">${escapeHtml(terms)}</span>` : ""}</div>
      <div class="ct-gap"><span>${escapeHtml(gap)}</span></div>
      <div class="ct-side is-him"><span class="ct-who">${shown.atMinimum ? "He asks for" : "He asks for about"}</span><b class="ct-fig">${Number.isFinite(ask) ? escapeHtml(money(ask)) : "—"}</b>${nearWords ? `<span class="ct-terms">${escapeHtml(nearWords)}</span>` : ""}</div>
    </div>`;
}

// The signing page (pass 4, phase 2), in the same two columns as the contract talks: where it stands on the left (his
// ask beside your offer, the other teams interested, your earlier offers, his fit), your offer on the right with one
// bar under it that holds the verdict word and the one button. Cap sheet and Other ways open in the offer column.
// Every hook the free-agency wiring uses (data-fa-*, data-signing-*) is kept.
function freeAgencySigningLayout(room, playerId) {
  const player = (room.candidates || []).find((candidate) => String(candidate.id) === String(playerId)) || null;
  if (!player) return `<div class="ct ct2 cx-sign" data-free-agency-builder data-fa-builder-player=""><p class="extension-analysis-empty">He is no longer a free agent.</p></div>`;
  const { exclusive, open } = freeAgencyRoomState(room);
  const draft = freeAgencyOfferDraft(player, room);
  const preview = freeAgencyOfferPreview(player, room, draft);
  const minimum = freeAgencyPlayerMinimum(player, room);
  const maximum = freeAgencyPlayerMaximum(player, room);
  const sheet = player.offer_sheet || null;
  const routes = (room.offer_rules?.routes || []).filter((row) => sheet ? (sheet.routes || []).includes(row.route) : (row.route !== "bird" || player.bird_rights));
  const legal = clipboardLegalActions().has("free_agent_signings");
  const shortlisted = state.freeAgentShortlistIds.includes(player.id);
  const safe = preview.safe;
  const ask = Number(player.ask_millions);
  const near = Number.isFinite(ask) && ask <= minimum + 1.0;
  const chip = (attrs, label, cls = "") => `<button type="button" class="ui-command cx-chip${cls ? ` ${cls}` : ""}" ${attrs}>${escapeHtml(label)}</button>`;
  const radio = (name, value, label, checked, disabled = false, title = "") => `<button type="button" role="radio" aria-checked="${checked}" class="${checked ? "is-active" : ""}" data-fa-offer-${name}="${escapeAttr(value)}" tabindex="${checked ? 0 : -1}"${disabled ? " disabled" : ""}${title ? ` title="${escapeAttr(title)}"` : ""}>${escapeHtml(label)}</button>`;
  const group = (labelled, buttons, n, extra = "") => `<div class="ct-long cx-seg cx-radios" role="radiogroup" ${labelled} style="--n:${n}"${extra}>${buttons}</div>`;
  const limit = `${money(minimum)} his minimum (${player.legal?.years_of_service ?? "?"} years in the league) to ${money(maximum)}, the most a legal way to pay lets you offer${Number(player.legal?.max_millions) > maximum + 0.05 ? ` (his maximum is ${money(player.legal.max_millions)})` : ""}.${player.bird_rights ? ` ${player.bird_rights.text}` : ""}`;
  const guaranteeWords = `Guaranteed: every season is owed in full, even if you release him. Non-guaranteed: each season becomes guaranteed on ${room.offer_rules?.non_guaranteed_until || "January 10"}; release him before then and you owe nothing. He asks more for that.`;
  const pct = Number(preview.terms?.max_raise ? Math.round(preview.terms.max_raise * 100) : (player.bird_rights && ["full", "early"].includes(player.bird_rights.level) ? 8 : 5));
  const path = draft.path || "rising";
  const option = draft.option || "none";
  const pathButtons = ["rising", "flat", "declining"].map((value) => radio("path", value, CONTRACT_PATH_LABELS[value], path === value, Boolean(sheet) && value === "declining", sheet && value === "declining" ? "Offer sheets rise or stay flat" : contractShapeTitle(value, pct))).join("");
  const optionButtons = ["none", "player", "team"].map((value) => radio("option", value, { none: "No option", player: "Player", team: "Team" }[value], option === value, Boolean(sheet) && value !== "none", sheet && value !== "none" ? "Offer sheets in this game carry no option" : contractOptionTitle(value))).join("");
  // Pass 4, phase 3: the same controls as contract talks, a Paid as select, a Fully guaranteed box and an option
  // select. The page's wiring (app-clipboard.js) listens to the radio buttons above, which stay in the page, hidden;
  // each control presses its matching button (wireFreeAgencyProxies), so the draft, quote and verdict follow as before.
  const pathSelect = `<select data-fa-proxy="path" aria-label="Salary path">${["rising", "flat", "declining"].map((value) => `<option value="${value}" title="${escapeAttr(sheet && value === "declining" ? "Offer sheets rise or stay flat" : contractShapeTitle(value, pct))}"${path === value ? " selected" : ""}${sheet && value === "declining" ? " disabled" : ""}>${CONTRACT_PATH_LABELS[value]}</option>`).join("")}</select>`;
  const optionSelect = `<select data-fa-proxy="option" aria-label="Option on the last season">${["none", "player", "team"].map((value) => `<option value="${value}" title="${escapeAttr(sheet && value !== "none" ? "Offer sheets in this game carry no option" : contractOptionTitle(value))}"${option === value ? " selected" : ""}${sheet && value !== "none" ? " disabled" : ""}>${{ none: "No option", player: "Player option", team: "Team option" }[value]}</option>`).join("")}</select>`;
  const yearButtons = [1, 2, 3, 4, 5].map((years) => radio("years", years, String(years), preview.years === years, years > preview.maxYears || years < (preview.minYears || 1), sheet && (years > preview.maxYears || years < preview.minYears) ? `An offer sheet runs ${preview.minYears} to ${preview.maxYears} seasons` : years > preview.maxYears ? "Only a team with full Bird rights can offer a fifth year" : years > safe ? `He plans to retire after ${safe} season${safe === 1 ? "" : "s"}; he refuses ${years} years` : "")).join("");
  const bids = (room.active_offers || [])
    .filter((offer) => String(offer.player_id || "") === String(player.id))
    .sort((a, b) => Number(b.interest_score || 0) - Number(a.interest_score || 0) || Number(b.aav_millions || 0) - Number(a.aav_millions || 0));
  const bar = Number(player.sign_bar_today);
  const history = (room.user_offer_history || []).filter((row) => String(row.player_id) === String(player.id));
  const lastResult = state.freeAgentOfferResults?.[`${state.currentSave || ""}:${player.id}`];
  const other = freeAgencyOtherDealsMarkup(player, room);
  const otherCount = freeAgencyOtherWaysCount(player);
  const view = ["cap", "other"].includes(state.freeAgentSigningView) && (state.freeAgentSigningView !== "other" || other) ? state.freeAgentSigningView : "pay";
  const rivals = exclusive
    ? `<p class="cx-none">No other team may bid yet</p>`
    : bids.length ? `<ol class="cx-rivals">${bids.slice(0, 5).map((offer, index) => {
        const team = teamLabel(offer.team_id || offer.team_abbrev || "");
        const logo = teamLogoSrc(team);
        const ready = Number.isFinite(bar) && Number(offer.interest_score || 0) >= bar;
        return `<li>${globalThis.ContractTalks?.rivalMarkup?.(team, globalThis.ContractTalks.interestLevel(Number(offer.interest_score || 0), bar), () => logo) || escapeHtml(team)}<small>${index === 0 ? (ready ? "Leading · ready to sign" : "Leading") : `Day ${escapeHtml(offer.day || 1)}`}</small></li>`;
      }).join("")}</ol>${bids.length > 5 ? `<p class="cx-none">${bids.length - 5} more</p>` : ""}`
    : `<p class="cx-none">None yet</p>`;
  const offers = [...(lastResult ? [lastResult] : []), ...history.filter((row) => !lastResult || row.date !== lastResult.date || Number(row.aav_millions) !== Number(lastResult.aav_millions))].slice(0, 4);
  const offersMarkup = offers.length ? `<div class="cx-block"><h4 class="cx-head">Your offers</h4><ol class="cx-history">${offers.map((row) => `<li><span>${escapeHtml(String(row.date || "").slice(5))}</span><b>${money(row.aav_millions)} × ${escapeHtml(row.years || 1)}${row.guaranteed === false ? " non-gtd" : ""}</b><em class="${row.accepted ? "is-yes" : "is-no"}">${escapeHtml(row.accepted ? "Signed" : row.decision === "retirement_risk" ? "Declined: retiring" : row.decision === "blocked" ? "Blocked" : "Declined")}</em></li>`).join("")}</ol></div>` : "";
  const head = sheet ? {text: "Offer sheet", tone: "accent"}
    : player.signing_blocked_reason ? {text: "Can't sign him now", tone: "bad"}
    : near ? {text: "He asks for about his minimum", tone: "good"}
    : {text: exclusive ? "Your rights" : "On the market", tone: "accent"};
  const star = exclusive ? "" : `<button type="button" class="ui-command cx-chip fa-star signing-star${shortlisted ? " is-active" : ""}" data-fa-shortlist="${escapeAttr(player.id)}" aria-pressed="${shortlisted}">${shortlisted ? "★ Shortlisted" : "☆ Shortlist"}</button>`;
  const back = `<div class="cx-wide-head">${chip('data-signing-tab="pay"', "Back to the offer")}</div>`;
  const routeSelect = `<select id="faOfferRoute" data-fa-offer-route aria-label="How you pay" title="${escapeAttr(freeAgencyRouteHelp(draft.route, preview.quote) || "Bird rights, cap room, the minimum, the mid-level or the bi-annual. The game picks the first legal one unless you choose.")}"><option value="">Best legal way</option>${routes.map((row) => `<option value="${escapeAttr(row.route)}" title="${escapeAttr(globalThis.ExceptionHelp?.title(row.route) || "")}" ${draft.route === row.route ? "selected" : ""}>${escapeHtml(row.short)}</option>`).join("")}</select>`;
  return `<div class="ct ct2 cx-sign" data-free-agency-builder data-fa-builder-player="${escapeAttr(player.id)}" aria-label="Contract offer for ${escapeAttr(player.name)}">
      <section class="ct-col cx-stand" aria-label="Where it stands">
        <div class="cx-title"><h4 class="ct-h">Where it stands</h4></div>
        <div class="cx-stand-body" data-ct-scroll>
          <div class="ct-status-block"><div class="ct-headrow"><h3 class="ct-state-head is-${head.tone}"><i aria-hidden="true"></i>${escapeHtml(head.text)}</h3>${star}</div>
            ${player.signing_blocked_reason ? `<p class="ct-state-sub">${escapeHtml(player.signing_blocked_reason)}</p>` : ""}
            <div data-fa-slot="floor">${freeAgencyFloorMarkup(player, preview)}</div></div>
          <div class="cx-block"><h4 class="cx-head">Also interested</h4>${rivals}</div>
          <div data-fa-slot="capnote">${freeAgencySignNoteMarkup(preview)}</div>
          ${offersMarkup}
          ${typeof freeAgencyFitSlot === "function" && !exclusive ? `<div class="cx-block">${freeAgencyFitSlot(player)}</div>` : ""}
        </div>
      </section>
      <section class="ct-col cx-offer" data-signing-open="${view}" aria-label="Your offer">
        <div class="cx-title"><h4 class="ct-h">Your offer</h4></div>
        <div class="cx-offer-body" data-ct-scroll data-signing-view="pay"${view === "pay" ? "" : " hidden"}>
          <div class="cx-form">
            ${sheet ? `<div class="cx-row cx-sheetrow"><span class="cx-label">Offer sheet</span><div class="cx-field">${freeAgencyOfferSheetMarkup(player, draft, preview)}</div></div>` : ""}
            <div class="cx-row cx-salary"><label class="cx-label" for="faOfferAav">Salary</label><div class="cx-field" title="${escapeAttr(limit)}">
              <div class="cx-salary-line"><span class="ct-box"><b>$</b><input id="faOfferAav" type="number" inputmode="decimal" min="${minimum.toFixed(1)}" max="${maximum.toFixed(1)}" step="0.1" value="${preview.aav.toFixed(1)}" data-fa-offer-aav><b>M</b></span></div>
              <div class="salary-track"><input type="range" tabindex="-1" min="${minimum.toFixed(1)}" max="${maximum.toFixed(1)}" step="0.1" value="${preview.aav.toFixed(1)}" data-fa-offer-range aria-label="Salary per season, in millions" />
                ${salaryMarksMarkup([
                  ...(Number.isFinite(ask) ? [{ label: "His ask", value: ask, attr: "data-fa-offer-set", title: `About what he asks for: ${money(ask)}` }] : []),
                  { label: "Minimum", value: minimum, attr: "data-fa-offer-set", title: `His minimum: ${money(minimum)}` },
                ])}</div></div></div>
            <div class="cx-row"><span class="cx-label" id="faOfferYearsLabel">Years</span><div class="cx-field cx-years">${group('aria-labelledby="faOfferYearsLabel"', yearButtons, 5)}
              <label class="cx-check" title="${escapeAttr(guaranteeWords)}"><input type="checkbox" data-fa-proxy="guarantee"${preview.guaranteed ? " checked" : ""}${sheet ? ' disabled title="Offer sheets are fully guaranteed"' : ""}><span>Fully guaranteed</span></label></div></div>
            <div class="cx-row"><span class="cx-label">Paid as</span><div class="cx-field cx-paid">${pathSelect}<span class="cx-route">${routeSelect}</span></div></div>
            <div class="cx-row"><span class="cx-label">Option</span><div class="cx-field cx-paid">${optionSelect}</div></div>
            <div class="cx-proxies" hidden>${group('aria-label="Salary path"', pathButtons, 3, " data-fa-path-group")}${group('aria-label="Guarantee"', `${radio("guarantee", "true", "Guaranteed", preview.guaranteed)}${radio("guarantee", "false", "Non-guaranteed", !preview.guaranteed, Boolean(sheet))}`, 2)}${group('aria-label="Option on the last season"', optionButtons, 3, " data-fa-option-group")}</div>
            <div class="cx-row"><span class="cx-label">By year</span><div class="cx-field ct-sched" data-fa-slot="pay">${freeAgencyPayMarkup(preview, sheet?.blocked_reason)}</div></div>
            <div class="cx-row cx-payrow"><span class="cx-label">Payroll</span><div class="cx-field has-links"><div class="cx-payroll" data-fa-slot="cap">${freeAgencyCapTableMarkup(preview)}</div>
              <div class="cx-links">${chip('data-signing-tab="cap"', "Cap sheet")}${other ? chip('data-signing-tab="other" title="Other ways to add him"', otherCount > 0 ? `Other ways · ${otherCount}` : "Other ways") : ""}</div></div></div>
          </div>
        </div>
        <div class="cx-wide signing-view" data-ct-scroll data-signing-view="cap"${view === "cap" ? "" : " hidden"}>${back}${freeAgencyCapSheetMarkup(room)}</div>
        ${other ? `<div class="cx-wide signing-view" data-ct-scroll data-signing-view="other"${view === "other" ? "" : " hidden"}>${back}${other}</div>` : ""}
        <div class="cx-bar"><div data-fa-slot="verdict">${freeAgencyVerdictMarkup(preview)}</div><span class="cx-gap"></span><div class="cx-foot" data-fa-offer-foot>${freeAgencyOfferFootMarkup(player, preview, { legal, open, exclusive })}</div></div>
      </section>
    </div>`;
}

// FA-REAL slice 4: the other ways to add a player: a two-way contract, a camp deal (Exhibit 10), a sign-and-trade.
// Every button shows the engine's own eligibility answer (two_way, camp, sign_and_trade). Open ways come first, each
// with its button; ways that are shut are one short line, not a row of disabled buttons (Pass 1, Dec 13).
function freeAgencyOtherWays(player) {
  const edge = player?.roster_edge;
  if (!edge) return {open: [], closed: []};
  const tw = edge.two_way || {};
  const camp = edge.camp || {};
  const snt = edge.sign_and_trade || {};
  const open = [], closed = [];
  (tw.ok ? open : closed).push({key: "two_way", label: "Two-way", reason: tw.reason || "Not available."});
  (camp.ok ? open : closed).push({key: "camp", label: "Camp invite", reason: camp.reason || "Not available."});
  if (snt.available) open.push({key: "snt", label: "Sign-and-trade", reason: ""});
  return {open, closed};
}

// The tab's count of ways that are really open, so a player's page says so before anyone opens the tab.
function freeAgencyOtherWaysCount(player) { return freeAgencyOtherWays(player).open.length; }

function freeAgencyOtherDealsMarkup(player, room = state.data.freeagency || {}) {
  const edge = player.roster_edge;
  if (!edge) return "";
  const legal = clipboardLegalActions().has("free_agent_signings") || ["offseason", "training_camp", "preseason"].includes(String(state.home?.save?.phase || ""));
  const tw = edge.two_way || {};
  const camp = edge.camp || {};
  const snt = edge.sign_and_trade || {};
  const {open, closed} = freeAgencyOtherWays(player);
  const rows = {
    two_way: () => `<div class="fa-edge-row"><div><strong>Two-way contract</strong><small>${escapeHtml(`${tw.warning ? `${tw.warning} ` : ""}${money(tw.pay_millions)} this season, outside the salary cap; up to 50 NBA games; he doesn't take one of your 15 spots.`)}</small></div>
    ${legal ? `<span class="fa-edge-buttons"><button type="button" class="ui-command" data-fa-two-way="1">Sign: 1 season</button>${tw.two_years ? `<button type="button" class="ui-command" data-fa-two-way="2">2 seasons</button>` : ""}</span>` : ""}</div>`,
    camp: () => `<div class="fa-edge-row"><div><strong>Camp invite (Exhibit 10)</strong><small>${escapeHtml(`One season at his minimum (${money(camp.salary_millions)}), not guaranteed. Cut him before opening night and he can join your G League affiliate for up to ${money((camp.bonus || 0) / 1e6)}; or move him to a two-way.`)}</small></div>
    ${legal ? `<span class="fa-edge-buttons"><button type="button" class="ui-command" data-fa-camp-invite>Invite to camp</button></span>` : ""}</div>`,
    snt: () => `<div class="fa-edge-row"><div><strong>Sign-and-trade</strong><small>${escapeHtml(snt.role === "sender"
    ? "You re-sign him with your rights and trade him to the team he wants to join, and get something back."
    : `${snt.rights_abbrev} re-signs him and trades him to you. Over the cap, you send salary back, plus a pick; you're hard-capped at the first apron.`)}</small></div>
    <span class="fa-edge-buttons"><button type="button" class="ui-command" data-fa-snt-open>${snt.role === "sender" ? "Find a partner" : `Ask ${escapeHtml(snt.rights_abbrev)}`}</button></span></div>
    ${state.signAndTrade?.player_id === String(player.id) ? freeAgencySignAndTradeMarkup(player, room) : ""}`,
  };
  const shut = closed.length ? `<p class="fa-edge-closed"><b>${open.length ? "Not open" : "Nothing else is open"}:</b> ${closed.map((way) => `${escapeHtml(way.label.toLowerCase())}: ${escapeHtml(String(way.reason).replace(/^He turns it down: /, "").replace(/\.$/, ""))}`).join(" · ")}.</p>` : "";
  return `<section class="approved-card-panel fa-builder-edge" data-fa-edge>${open.map((way) => rows[way.key]()).join("")}${shut}</section>`;
}

function freeAgencySignAndTradeMarkup(player, room) {
  const st = state.signAndTrade || {};
  const options = st.options || {};
  if (st.loading) return `<div class="fa-snt"><p class="fa-muted">Checking the rules…</p></div>`;
  if (options.available === false) return `<div class="fa-snt"><p class="fa-muted">${escapeHtml(options.reason || "")}</p></div>`;
  // Rules and money are exact. Who would agree is the assistant GM's guess until you propose it.
  const verdict = (terms, read, answer, most = "") => {
    if (!terms) return "";
    const lines = [...(terms.problems || []).map((t) => `<li class="is-no">${escapeHtml(t)}</li>`), ...(terms.notes || []).map((t) => `<li>${escapeHtml(t)}</li>`)];
    const schedule = (terms.schedule || []).map((row) => `${shortSeasonLabel(row.season)} ${money(row.salary / 1e6)}`).join(" · ");
    const refused = Boolean(answer) && !answer.ok;
    const tone = !terms.ok || refused || read?.band === "no" || read?.band === "short" ? "is-no" : read?.band === "yes" ? "is-ok" : "is-close";
    const head = !terms.ok ? "Not legal:" : refused ? `Turned down. ${escapeHtml(answer.reason || "")}` : `Legal. Your assistant GM: ${escapeHtml(read?.word || "")}. ${escapeHtml(read?.line || "")}`;
    return `<div class="fa-snt-verdict ${tone}"><p><b>${head}</b>${schedule ? ` ${most}${escapeHtml(schedule)}` : ""}</p><ul>${lines.filter((line) => !(terms.cap_note && line.includes("becomes hard-capped"))).join("")}</ul>${globalThis.capNoteMarkup?.(terms.cap_note) || ""}</div>`;  // PASS16: the note says the hard cap with its room
  };
  if (options.role === "sender") {
    const offer = (row) => `Up to ${money(row.salary_millions)} × ${row.years} for him; you get ${(row.assets || []).join(", ")}. ${row.read?.word || ""}: ${row.read?.line || ""}`;
    const note = (row) => row.tries?.note ? ` <b class="fa-snt-tries">${escapeHtml(row.tries.note)}</b>` : "";
    const rows = (options.receivers || []).map((row) => `<li class="${row.read?.band === "yes" ? "is-ok" : ""}"><b>${escapeHtml(row.abbrev)}</b><span>${escapeHtml(row.ok ? offer(row) : (row.problems || [])[0] || "Not legal")}${note(row)}</span>${row.ok ? `<button type="button" class="ui-command" data-fa-snt-propose="${escapeAttr(row.team_id)}" ${row.tries?.closed ? "disabled" : ""}>Propose</button>` : ""}</li>`).join("");
    return `<div class="fa-snt"><p class="fa-muted">Teams after him, what each would offer you and your assistant GM's read (he asks ${money(options.ask_millions)} a year; 5% raises, first year guaranteed):</p><ol class="fa-snt-teams">${rows || "<li>No team is after him.</li>"}</ol>${verdict(st.terms, st.read, st.answer, "At most ")}</div>`;
  }
  const picked = new Set(st.outgoing || []);
  const bench = options.bench || [];
  const years = Number(st.years || options.years);
  const tries = st.tries || options.tries;
  return `<div class="fa-snt"><p class="fa-muted">${escapeHtml(options.sender_abbrev || "")} re-signs him and trades him to you (he asks ${money(options.ask_millions)} a year). Over the cap, you send salary back:</p>
    <span class="fa-snt-terms"><label>First-year salary, $M <input type="number" inputmode="decimal" step="0.1" min="0" data-fa-snt-salary value="${escapeAttr(String(st.salary ?? options.ask_millions))}"></label>
    <label>Years <select data-fa-snt-years>${(options.year_choices || [options.years]).map((n) => `<option value="${n}" ${Number(n) === years ? "selected" : ""}>${n}</option>`).join("")}</select></label></span>
    <div class="fa-snt-players">${bench.map((row) => `<label><input type="checkbox" data-fa-snt-out="${escapeAttr(row.player_id)}" ${picked.has(String(row.player_id)) ? "checked" : ""}> ${escapeHtml(row.name || "")} <small>${money(row.salary_millions)}</small></label>`).join("") || "<small>No player you can trade.</small>"}</div>
    ${options.pick_id ? `<label class="fa-snt-pick"><input type="checkbox" data-fa-snt-pick ${st.pick ? "checked" : ""}> Add our next second-round pick</label>` : ""}
    <span class="fa-edge-buttons"><button type="button" class="ui-command" data-fa-snt-check>Check the rules</button><button type="button" class="ui-command" data-fa-snt-submit ${st.terms?.ok && !tries?.closed ? "" : "disabled"}>Propose the deal</button></span>
    ${tries?.note ? `<p class="fa-snt-tries">${escapeHtml(tries.note)}</p>` : ""}
    ${verdict(st.terms, st.read, st.answer)}</div>`;
}

// Any change to the offer (salary, years, players, pick) drops the last check: the words on screen and the propose
// button belonged to the old terms.
function freeAgencySignAndTradeChange(control) {
  const st = state.signAndTrade;
  if (!st || !control) return;
  if (control.hasAttribute("data-fa-snt-salary")) st.salary = control.value === "" ? undefined : Number(control.value);
  else if (control.hasAttribute("data-fa-snt-years")) st.years = Number(control.value);
  else if (control.hasAttribute("data-fa-snt-pick")) { st.pick = control.checked; st.pick_id = st.options?.pick_id || null; }
  else if (control.hasAttribute("data-fa-snt-out")) {
    const set = new Set(st.outgoing || []);
    if (control.checked) set.add(control.dataset.faSntOut); else set.delete(control.dataset.faSntOut);
    st.outgoing = [...set];
  }
  st.terms = null; st.read = null; st.answer = null;
  st.rev = (st.rev || 0) + 1;
  const panel = control.closest(".fa-snt");
  panel?.querySelector(".fa-snt-verdict")?.remove();
  panel?.querySelector("[data-fa-snt-submit]")?.setAttribute("disabled", "");
}

function freeAgencyWireSignAndTradeTerms(root) {
  root.querySelectorAll("[data-fa-snt-salary], [data-fa-snt-years], [data-fa-snt-out], [data-fa-snt-pick]").forEach((control) => {
    for (const kind of ["input", "change"]) control.addEventListener(kind, () => freeAgencySignAndTradeChange(control));
  });
}

// The last question names what changes hands.
function freeAgencySignAndTradeConfirm(player, terms, role, receiver, tries) {
  const assets = (terms.assets || []).join(", ");
  const pay = `${money(terms.salary / 1e6)} to start, ${terms.years} years`;
  const deal = role === "sender"
    ? `You send: ${player.name}. ${teamLabel(receiver)} signs him for no more than ${pay}.\nYou get: ${assets}.`
    : `You send: ${assets}.\nYou get: ${player.name}, ${pay}.`;
  return `Propose this sign-and-trade? If everyone agrees, it is official at once.\n\n${deal}\n\n${(terms.notes || []).join("\n")}${tries?.note ? `\n\n${tries.note}` : ""}`;
}

// Where he stands after an answer: kept on the team's row when you are trading him, on the panel when you are after him.
function freeAgencySignAndTradeTries(st, role, receiver, tries) {
  if (!tries) return;
  if (role !== "sender") { st.tries = tries; return; }
  const row = (st.options?.receivers || []).find((r) => r.team_id === receiver);
  if (row) row.tries = tries;
}

async function freeAgencySignAndTrade(player, step, extra = {}) {
  const st = state.signAndTrade = (state.signAndTrade?.player_id === String(player.id) ? state.signAndTrade : { player_id: String(player.id) });
  const rerender = () => refreshFreeAgencyPanels({ builder: true });
  if (step === "open") {
    st.loading = true; rerender();
    const result = await action("sign_and_trade_options", { ...savePayload(), team: userTeam(), player_id: player.id });
    st.loading = false;
    st.options = result.options || { available: false, reason: result.reason };
    rerender();
    // In a short window the opened panel sits below the fold of the Other view: bring it to the top of that view.
    requestAnimationFrame(() => {
      const panel = document.querySelector(".fa-snt");
      const box = panel?.closest(".extension-page-impact, .fa-builder-scroll");
      if (box) box.scrollTop += panel.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
    });
    return;
  }
  const options = st.options || {};
  const payload = {
    ...savePayload(), team: userTeam(), player_id: player.id,
    salary_millions: options.ask_millions, years: options.years,
  };
  if (options.role === "sender") {
    const row = (options.receivers || []).find((r) => r.team_id === extra.receiver) || {};
    Object.assign(payload, { sender: state.data.freeagency?.team?.id, receiver: extra.receiver, outgoing_ids: row.outgoing_ids || [], pick_ids: row.pick_ids || [], salary_millions: row.salary_millions, years: row.years });
  } else {
    Object.assign(payload, { salary_millions: st.salary ?? options.ask_millions, years: st.years || options.years, receiver: state.data.freeagency?.team?.id, outgoing_ids: st.outgoing || [], pick_ids: st.pick && st.pick_id ? [st.pick_id] : [] });
  }
  if (step === "check" || (options.role === "sender" && step === "propose" && !extra.confirmed)) {
    const rev = st.rev || 0;
    const result = await action("sign_and_trade_quote", payload);
    if ((st.rev || 0) !== rev) return;   // the terms changed while it was looking
    st.terms = result.terms; st.read = result.read; st.answer = null;
    freeAgencySignAndTradeTries(st, options.role, payload.receiver, result.tries);
    rerender();
    if (!(step === "propose" && result.terms?.ok && !result.tries?.closed)) return;
    if (!await askConfirm(freeAgencySignAndTradeConfirm(player, result.terms, options.role, extra.receiver, result.tries))) return;
  } else if (step === "submit") {
    if (!st.terms?.ok) return;
    if (!await askConfirm(freeAgencySignAndTradeConfirm(player, st.terms, options.role, payload.receiver, st.tries || options.tries))) return;
  }
  const done = await action("sign_and_trade_submit", payload);
  if (done.status !== "executed") {
    st.terms = done.terms || st.terms; st.read = null; st.answer = done.answer || { ok: false, reason: done.reason };
    freeAgencySignAndTradeTries(st, options.role, payload.receiver, done.tries);
    const why = done.reason || done.answer?.reason || "The sign-and-trade did not happen.";
    const next = done.answer?.who === "player" ? done.tries?.note : "";
    showToast(next ? `${why} ${next}` : why, true);
    rerender();
    return;
  }
  state.signAndTrade = null;
  closeSigningCards(player.id);
  showToast(`Sign-and-trade done: ${player.name}.`);
  const room = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
  await refreshDashboardAfterPhaseMutation("freeagency", room);
}

async function freeAgencyRosterEdgeSign(player, kind, years = 1) {
  const words = kind === "camp" ? `Invite ${player.name} to camp on an Exhibit 10 deal (one season at his minimum, not guaranteed)?`
    : `Sign ${player.name} to a ${years}-season two-way contract (outside the salary cap and your 15 spots)?`;
  const warning = kind === "camp" ? "" : player.roster_edge?.two_way?.warning || "";
  if (!await askConfirm(warning ? `${words}\n\n${warning}` : words)) return;
  const result = await action(kind === "camp" ? "camp_invite" : "two_way_sign", { ...savePayload(), team: userTeam(), player_id: player.id, years });
  if (!result || result.status !== "signed") {
    showToast(result?.reason || "Not allowed.", true);
    return;
  }
  showToast(kind === "camp" ? `${player.name} invited to camp` : `${player.name} signed to a two-way contract`);
  state.selectedFreeAgent = null;
  closeSigningCards(player.id);
  const room = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
  await refreshDashboardAfterPhaseMutation("freeagency", room);
}

// FA-REAL slice 3: the offer-sheet terms for another team's restricted free agent (offer_sheets.sheet_terms).
function freeAgencyOfferSheetMarkup(player, draft, preview) {
  const sheet = player.offer_sheet || {};
  const quoted = preview.quote?.offer_sheet;
  const backload = sheet.arenas ? `<div class="fa-offer-field"><small id="faOfferShapeLabel">Shape</small><div class="fa-segmented" role="radiogroup" aria-labelledby="faOfferShapeLabel">
      <button type="button" role="radio" aria-checked="${!draft.backload}" class="${draft.backload ? "" : "is-active"}" data-fa-offer-backload="0">Even raises</button>
      <button type="button" role="radio" aria-checked="${Boolean(draft.backload)}" class="${draft.backload ? "is-active" : ""}" data-fa-offer-backload="1" title="Year one at the full mid-level, year two 5% more, then a jump in year three (needs cap room for the average)">Year-3 jump</button></div>
      <p class="fa-offer-note">He has ${escapeHtml(sheet.years_of_service)} year${Number(sheet.years_of_service) === 1 ? "" : "s"} in the league: year one can't pass ${money(sheet.first_year_limit_millions)} (the Arenas rule). With the jump you count the average each year; ${escapeHtml(player.restricted?.team_abbrev || "his team")} would count the real salaries.</p></div>` : "";
  const schedule = quoted?.salaries_millions?.length ? `<p class="fa-offer-note"><b>Salary by year:</b> ${quoted.salaries_millions.map((v) => money(v)).join(" · ")}${quoted.backloaded ? ` · you count ${money(quoted.bidder_charges_millions[0])} each year` : ""}</p>` : "";
  return `<div class="fa-offer-sheet" data-fa-offer-sheet>
      <p class="fa-offer-note fa-offer-sheet-words"><b>Offer sheet.</b>${globalThis.Manual?.hint("offer-sheet") || ""} ${escapeHtml(sheet.words || "")}</p>
      <p class="fa-offer-note">His qualifying offer: ${money(sheet.qualifying_offer_millions)}.</p>
      ${backload}${schedule}
      ${sheet.blocked_reason ? `<p class="fa-offer-note fa-pay-blocked">${escapeHtml(sheet.blocked_reason)}</p>` : ""}
    </div>`;
}

// The verdict as one word or two (pass 4, phase 2): never the salary that signs him and never a percentage of it.
// The signing page's selects and checkbox press the hidden radio button they stand for (see freeAgencySigningLayout).
// One listener for the whole page, so a page drawn again needs no new wiring.
function wireFreeAgencyProxies(root = globalThis.document) {
  if (!root?.addEventListener || root.__faProxies) return;
  root.__faProxies = true;
  root.addEventListener("change", (event) => {
    const control = event.target?.closest?.("[data-fa-proxy]");
    const panel = control?.closest?.("[data-free-agency-builder]");
    if (!panel) return;
    const kind = control.dataset.faProxy;
    const value = kind === "guarantee" ? String(control.checked) : control.value;
    const button = [...panel.querySelectorAll(`[data-fa-offer-${kind}]`)].find((b) => b.getAttribute(`data-fa-offer-${kind}`) === value);
    if (button && !button.disabled) button.click();
  });
}
wireFreeAgencyProxies();

function freeAgencyVerdictWord(preview) {
  const verdict = preview.verdict || {};
  if (verdict.tone === "yes") return preview.offerSheet ? "He signs the sheet" : "He signs";
  if (verdict.tone === "pending") return "Checking…";
  if (verdict.tone === "blocked") return ["Blocked by the cap", "Not a legal offer sheet"].includes(verdict.headline) ? "Can't pay this" : verdict.headline === "Option not allowed" ? "Option not allowed" : "Can't sign him now";
  if (preview.retires) return "Too many years";
  if (!preview.offerSheet && !Number.isFinite(preview.floor)) return "Not today";
  // Below his ask, at his ask but holding out early in the market, a rival's bid ahead, or short for another reason
  // (freeAgencyShortfall): its headline is already one or two words.
  return ["Below his ask", "Holding out", "Another bid leads", "Not enough"].includes(verdict.headline) ? verdict.headline : "Below his ask";
}

function freeAgencyVerdictMarkup(preview) {
  const tone = { yes: "is-good", no: "is-warn", blocked: "is-bad" }[preview.verdict.tone] || "";
  return `<span class="ct-land cx-verdict ${tone}" role="status" aria-live="polite" title="${escapeAttr(preview.verdict.detail || "")}"><i aria-hidden="true"></i><b>${escapeHtml(freeAgencyVerdictWord(preview))}</b></span>`;
}

// The team's four-year payroll with this offer in it: the game's own segmented chart (as on Home and the cap pages),
// drawn by the contract talks code so both pages show the same thing. Its seasons are signed salaries and dead money,
// the payroll the tax and apron checks use; cap holds are not in the bars, so his own hold is never counted beside his
// new salary. The season-by-season cap room, holds and exceptions are on the Cap sheet.
function freeAgencyCapTableMarkup(preview) {
  const quote = preview.quote?.ok ? preview.quote : null;
  const start = String((state.data.freeagency || {}).signing_season || preview.seasons?.[0]?.season || "");
  return globalThis.ContractTalks?.payrollChart?.({
    playerId: preview.playerId, startSeason: start, years: preview.years, aav: preview.aav,
    schedule: quote?.schedule || null, option: preview.terms?.option || "none",
  }) || `<p class="cx-none">The payroll chart appears once your team's books are loaded.</p>`;
}

// PASS16: what this move stops you doing and what it adds in tax (cap_consequences.py), beside the button that commits.
// Nothing at all when it changes no limit and no tax.
function capNoteMarkup(note) {
  if (!note?.lines?.length) return "";
  const more = note.more?.length ? `<span class="cap-note-more" title="${escapeAttr(`Also: ${note.more.join(", ")}`)}">and ${note.more.length} more</span>` : "";
  return `<span class="cap-note">${note.lines.map((line) => `<span>${escapeHtml(line)}${more && line.startsWith("You can no longer") ? ` ${more}` : ""}</span>`).join("")}</span>`;
}

// The signing page shows it in the left column, where there is room, so the offer column keeps its payroll chart.
function freeAgencySignNoteMarkup(preview) {
  const note = preview.quote?.ok ? globalThis.capNoteMarkup?.(preview.quote.cap_note) || "" : "";
  return note ? `<div class="cx-block"><h4 class="cx-head">If you sign him</h4>${note}</div>` : "";
}

function freeAgencyPayMarkup(preview, said = "") {
  const quote = preview.quote;
  if (!quote) return `<p class="fa-muted fa-pay-pending">Checking how you can pay…</p>`;
  if (!quote.ok) return freeAgencyBlockedMarkup(quote, said);
  const shape = Number(quote.raise_pct) > 0 ? `${quote.raise_pct}% raises` : Number(quote.raise_pct) < 0 ? `${-quote.raise_pct}% decreases` : "flat";
  const option = preview.terms?.option && preview.terms.option !== "none" ? `, ${CONTRACT_OPTION_LABELS[preview.terms.option].toLowerCase()} on ${shortSeasonLabel(quote.schedule[quote.schedule.length - 1]?.season || "")}` : "";
  const what = globalThis.ExceptionHelp?.get(quote.route)?.what || "";
  const about = [`Paid with ${quote.label || "the best legal way"}${what ? `: ${what}` : ""}`, `${money(quote.total_millions)} total, ${shape}${option}`, quote.locks || "", quote.trade_eligible_date ? `Tradable from ${formatWrittenDate(quote.trade_eligible_date) || quote.trade_eligible_date}` : ""].filter(Boolean).map((part) => String(part).replace(/\.\s*$/, "")).join(". ") + ".";
  const seasons = quote.schedule.map((row) => `<span title="${escapeAttr(row.cap_charge_millions !== row.salary_millions ? `Counts ${money(row.cap_charge_millions)} on the cap: the league pays the rest of a veteran's one-year minimum` : "")}"><em>${escapeHtml(shortSeasonLabel(row.season))}</em> <b>${escapeHtml(money(row.salary_millions))}</b></span>`).join("");
  // How it is paid is an "i" beside the salaries, as in contract talks (pass 4, phase 3: the route's name on a second
  // line was cut off at 1280 x 720); a hard cap stays a word, because it binds the rest of your season.
  const info = globalThis.ContractTalks?.infoMark?.([[null, about]], "fa-pay-info") || `<span class="fa-paid-with">${escapeHtml(quote.label || "")}</span>`;
  return `<div class="ct-sched-line fa-pay-line">${seasons}${quote.hard_cap ? (quote.cap_note ? "" : `<span class="fa-paid-with is-lock">Hard cap</span>${info}`) : info}</div>`;
}

// No legal way to pay: the headline once, then one line per way. The game's message repeats every way's reason after
// its first sentence, so only that sentence heads the list when the list is there.
function freeAgencyBlockedMarkup(quote, said = "") {
  const rows = (quote.routes || []).filter((row) => row.reason && row.route !== "bird" || row.ok);
  const full = String(quote.message || "No legal way to pay this.");
  const repeats = rows.some((row) => row.reason && full.includes(`${row.short}: ${row.reason}`));
  const message = repeats ? full.split(/(?<=\.)\s/)[0] : full;
  return `${said && message === said ? "" : `<p class="fa-pay-blocked">${escapeHtml(message)}</p>`}<ul class="fa-pay-routes">${rows.map((row) => `<li class="${row.ok ? "is-ok" : ""}"><b title="${escapeAttr(globalThis.ExceptionHelp?.title(row.route) || "")}">${escapeHtml(row.short)}</b> ${escapeHtml(row.ok ? "would work" : row.reason)}</li>`).join("")}</ul>`;
}

// FA-REAL: your books as the cap ledger sees them, with the holds you can renounce (before/after room shown).
function freeAgencyCapSheetMarkup(room = state.data.freeagency || {}) {
  const ledger = room.cap_ledger || {};
  const now = ledger.current;
  if (!now) return "";
  const line = (label, value, title = "", wide = false) => `<div${wide ? ' class="is-wide"' : ""}${title ? ` title="${escapeAttr(title)}"` : ""}><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`;
  const order = ["non_taxpayer_mle", "taxpayer_mle", "room_mle", "bi_annual"];
  const exceptions = Object.entries(now.exceptions || {}).sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)).map(([key, row]) => `<tr class="${row.available ? "" : "is-off"}">
      <th scope="row" title="${escapeAttr(globalThis.ExceptionHelp?.title(key) || "")}">${escapeHtml(row.short)}</th><td>${money(row.amount_millions)}</td><td><strong>${money(row.balance_millions)}</strong></td><td>${escapeHtml(row.max_years)} yr</td>
      <td title="${escapeAttr(row.reason || (row.hard_cap ? `Using it hard-caps you at the ${row.hard_cap === "first_apron" ? "first" : "second"} apron for the season` : "No hard cap"))}">${escapeHtml(row.available ? (row.hard_cap ? `Hard-caps at ${row.hard_cap === "first_apron" ? "1st" : "2nd"} apron` : "Available") : (row.reason || "Not available"))}</td></tr>`).join("");
  const holds = (now.holds || []).map((hold) => `<tr>
      <th scope="row">${escapeHtml(hold.name || hold.player_id)}</th><td>${escapeHtml(String(hold.kind || "").replace("_bird", " Bird").replace(/^./, (c) => c.toUpperCase()))}</td>
      <td>${money(hold.amount_millions)}</td>
      <td>${hold.renounce ? signedMoney(hold.renounce.cap_room_after_millions) : "—"}</td>
      <td>${hold.renounce ? `<button type="button" class="ui-command" data-fa-renounce="${escapeAttr(hold.player_id)}" title="${escapeAttr(hold.renounce.loses)}">Renounce</button>` : ""}</td></tr>`).join("");
  return `<section class="approved-card-panel fa-cap-sheet" data-fa-cap-sheet aria-label="Your cap sheet ${escapeAttr(shortSeasonLabel(ledger.season))}">
    <dl class="fa-cap-lines">
      ${line("Signed salaries", money(now.signed_millions))}
      ${line("Dead money", `${money(now.dead_millions)}${(now.dead_items || []).map((item) => ` <small>${escapeHtml(item.name)}: ${escapeHtml(String(item.kind).toLowerCase())} to ${escapeHtml(shortSeasonLabel(item.last_season))}</small>`).join("")}`, (now.dead_items || []).map((item) => `${item.name}: ${money(item.amount_millions)}, ${String(item.kind).toLowerCase()}, through ${shortSeasonLabel(item.last_season)}`).join("; "), (now.dead_items || []).length > 0)}
      ${line("Cap holds", money(now.holds_millions), ledger.words?.hold || "")}
      ${line("Empty-spot charges", `${money(now.roster_charge_millions)}${now.empty_roster_spots ? ` <small>${escapeHtml(now.empty_roster_spots)} spot${now.empty_roster_spots === 1 ? "" : "s"}</small>` : ""}`)}
      ${line("Cap payroll", `<strong>${money(now.cap_payroll_millions)}</strong> <small>cap ${money(now.salary_cap_millions)}</small>`)}
      ${line("Cap room", `<strong class="${Number(now.cap_room_millions) < 0 ? "is-negative" : ""}">${signedMoney(now.cap_room_millions)}</strong>`, ledger.words?.cap_room || "")}
      ${line("Under the tax", signedMoney(now.room_under_tax_millions), `Tax line ${money(now.tax_line_millions)}`)}
      ${line("Under 1st / 2nd apron", `${signedMoney(now.room_under_first_apron_millions)} / ${signedMoney(now.room_under_second_apron_millions)}`, `Aprons ${money(now.first_apron_millions)} and ${money(now.second_apron_millions)}`)}
      ${line("Hard cap", now.hard_cap ? `<strong class="is-negative">${escapeHtml(now.hard_cap.words)} (${money(now.hard_cap.amount_millions)})</strong> <small>after ${escapeHtml(now.hard_cap.trigger || "an earlier move")}</small>` : "None this season", ledger.words?.hard_cap || "")}
    </dl>
    <table class="fa-cap-table fa-exception-table" aria-label="Exceptions this season">
      <colgroup><col style="width:28%"><col style="width:14%"><col style="width:14%"><col style="width:10%"><col style="width:34%"></colgroup>
      <thead><tr><th scope="col" title="${escapeAttr(ledger.words?.mid_level || "")}">Exception</th><th scope="col">Budget</th><th scope="col">Left</th><th scope="col">Years</th><th scope="col">Status</th></tr></thead>
      <tbody>${exceptions}</tbody>
    </table>
    <table class="fa-cap-table fa-hold-table" aria-label="Cap holds">
      <colgroup><col style="width:32%"><col style="width:18%"><col style="width:15%"><col style="width:17%"><col style="width:18%"></colgroup>
      <thead><tr><th scope="col">Cap hold</th><th scope="col">Rights</th><th scope="col">Hold</th><th scope="col" title="Your cap room if you renounce this hold">Room after</th><th scope="col"></th></tr></thead>
      <tbody>${holds || `<tr><td colspan="5" class="fa-empty">No cap holds: you hold no unsigned free agents' rights.</td></tr>`}</tbody>
    </table>
  </section>`;
}

// The one main button: Sign him (Re-sign him in your window), Sign offer sheet, or Make offer when this offer is below
// what signs him (he answers at once). The deal in figures is its tooltip; the By year row shows it.
function freeAgencyOfferFootMarkup(player, preview, { legal = true, open = true, exclusive = false } = {}) {
  const reason = !legal || !open ? (exclusive ? "" : "Signings are closed right now.") : "";
  const disabled = !legal || !open || !preview.canSubmit;
  const label = preview.offerSheet ? "Sign offer sheet" : preview.accepts ? (exclusive ? "Re-sign him" : "Sign him") : "Make offer";
  const deal = `${money(preview.aav)} first year × ${preview.years} yr${preview.years === 1 ? "" : "s"} · ${money(preview.total)} total · ${preview.guaranteed ? "guaranteed" : "non-guaranteed"}`;
  return `${reason ? `<span class="cx-closed">${escapeHtml(reason)}</span>` : ""}<button type="button" class="ct-main cx-main fa-submit${preview.accepts && !disabled ? " is-ready" : ""}" data-fa-submit-offer="${escapeAttr(player.id)}" title="${escapeAttr(deal)}" ${disabled ? "disabled" : ""}>${escapeHtml(label)}</button>`;
}

// ---- Signing wire --------------------------------------------------------------------------------------------------

function freeAgencyWireKind(kind) {
  if (FREE_AGENCY_SIGNING_KINDS.has(String(kind || ""))) return "signing";
  if (String(kind || "") === "trade") return "trade";
  return "other";
}

function sentenceCase(text) { const value = String(text || ""); return value.charAt(0).toUpperCase() + value.slice(1); }

function freeAgencySigningWirePanel(room = state.data.freeagency || {}) {
  const userId = room.team?.id || "";
  const filter = state.freeAgencyWireFilter || "all";
  const moves = (room.league_moves || room.recent_signings?.map((event) => ({
    date: event.date, kind: event.kind, headline: event.headline, team_ids: event.team_ids || [],
    player_name: event.details?.player_name, aav_millions: event.details?.aav_millions, years: event.details?.years,
  })) || []);
  const visible = moves.filter((move) => filter === "all" || (filter === "ours" ? (move.team_ids || []).includes(userId) : freeAgencyWireKind(move.kind) === filter));
  const offers = room.active_offers || [];
  const contested = new Set(offers.map((offer) => String(offer.player_id || ""))).size;
  const ready = (room.candidates || []).filter((player) => freeAgencyMood(player).tone === "hot").length;
  const { exclusive } = freeAgencyRoomState(room);
  const filters = [["all", "All"], ["signing", "Signings"], ["trade", "Trades"], ["ours", "Ours"]];
  // The team's four seasons of payroll over the wire, so it is in view while you shop (UI notes Dec 10, evening); the
  // checklist's own chart, for the same seasons.
  const payroll = typeof offseasonPayrollMarkup === "function" ? offseasonPayrollMarkup(room.stop || room.offseason_checklist?.stop || "decide_who_to_keep") : "";
  return `<section class="fa-panel fa-wire" data-free-agency-wire aria-label="Signing wire">
    ${payroll ? `<div class="fa-wire-payroll">${payroll}</div>` : ""}
    <header class="fa-wire-head">
      <h4>Signing Wire</h4>
      <p>${exclusive ? "Exclusive window: no outside bids yet" : `${escapeHtml(offers.length)} live bid${offers.length === 1 ? "" : "s"} on ${escapeHtml(contested)} player${contested === 1 ? "" : "s"} · ${escapeHtml(ready)} ready to sign`}</p>
      <div class="fa-scope" role="radiogroup" aria-label="Which moves">${filters.map(([value, label]) => `<button type="button" role="radio" aria-checked="${filter === value}" class="${filter === value ? "is-active" : ""}" data-fa-wire-filter="${value}">${label}</button>`).join("")}</div>
    </header>
    <ol class="fa-wire-list">${visible.map((move) => {
      const kind = freeAgencyWireKind(move.kind);
      const teams = (move.team_ids || []).map((id) => teamLabel(id)).filter(Boolean);
      const ours = (move.team_ids || []).includes(userId);
      const logos = teams.slice(0, 2).map((team) => teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="${escapeAttr(team)} logo" />` : `<b>${escapeHtml(team)}</b>`).join("");
      const title = kind === "signing" ? (move.player_name || String(move.headline || "").split(" signs")[0]) : kind === "trade" ? `Trade · ${teams.join(" / ")}` : rowLabel(move.kind);
      const terms = kind === "signing" && move.aav_millions
        ? `${teams[0] || ""} · ${money(move.aav_millions)}${move.years ? ` × ${move.years}` : ""}${move.years ? ` · ${money(Number(move.aav_millions) * Number(move.years))} total` : ""}`
        : String(move.headline || "").replace(/^Trade completed:\s*/, "");
      const when = freeAgencyWireDate(move.date, room.as_of_date);
      return `<li class="fa-wire-row fa-wire-${kind}${ours ? " is-ours" : ""}"><time datetime="${escapeAttr(when.date)}"${when.title ? ` title="${escapeAttr(when.title)}"` : ""}>${escapeHtml(when.label)}</time><span class="fa-wire-logos">${logos}</span><div${kind === "signing" && move.departure_text ? ' class="has-why"' : ""}><strong>${escapeHtml(title)}</strong><span title="${escapeAttr(move.headline || "")}">${escapeHtml(terms)}</span>${kind === "signing" && move.departure_text ? `<span class="fa-wire-why">${escapeHtml(sentenceCase(move.departure_text))}</span>` : ""}</div></li>`;
    }).join("") || `<li class="fa-empty">${moves.length ? "No moves of this kind yet." : "No league moves yet."}</li>`}</ol>
    ${freeAgencyWaiversBlock()}
  </section>`;
}

// ---- Waivers, under the wire (UI notes Dec 10: "cut the Signing Wire column in half vertically and add a Waivers
// section under it"). Who is on waivers today, when each clears and the contract a claim takes on. Claims and releases
// happen in the waiver window the button opens (openWaiverRoom). The list is asked for once a day, after the page draws.
const freeAgencyWaiversKey = () => `${state.currentSave || ""}|${state.home?.save?.current_date || ""}`;
function freeAgencyWaiversBlock() {
  const known = state.faWaivers?.key === freeAgencyWaiversKey() ? state.faWaivers : null;
  const players = known?.players || [];
  const rows = !known ? `<li class="fa-empty" role="status">Loading…</li>`
    : known.failed ? `<li class="fa-empty">The waiver list could not be loaded.</li>`
    : players.length ? players.map((row) => {
      const seasons = (row.contract || []).filter((item) => Number(item.salary) > 0);
      const first = seasons[0] ? Number(seasons[0].salary) / 1e6 : null;
      const terms = first != null ? `${money(first)}${seasons.length > 1 ? ` × ${seasons.length}` : ""}` : "Contract unknown";
      const clears = String(row.clearance_date || "");
      return `<li class="fa-wire-row fa-waiver-row${row.claimed ? " is-claimed" : ""}"><time datetime="${escapeAttr(clears)}" title="${escapeAttr(clears ? `Clears waivers ${clears}` : "")}">${escapeHtml(clears.slice(5).replace("-", "/"))}</time><div><strong>${escapeHtml(row.player_name || "Player")}</strong><span>${escapeHtml(terms)}${row.claimed ? " · your claim is in" : ""}</span></div></li>`;
    }).join("") : `<li class="fa-empty">Nobody is on waivers.</li>`;
  return `<section class="fa-waivers" data-fa-waivers aria-label="Waivers"><header class="fa-waivers-head"><h4>Waivers</h4><button type="button" class="ui-command" data-open-waivers title="Claim a player off waivers, or waive or buy out one of yours">Claims &amp; releases</button></header><ol class="fa-wire-list fa-waiver-list">${rows}</ol></section>`;
}
async function loadFreeAgencyWaivers() {
  const key = freeAgencyWaiversKey();
  if (state.faWaivers?.key === key || state.faWaiversLoading === key) return;
  // Requests made while a sim runs slow it down; the list waits for the next draw.
  if (state.simulationRunning || state.busy) return;
  state.faWaiversLoading = key;
  try {
    const room = await action("waiver_room", savePayload());
    state.faWaivers = {key, players: room?.players || []};
  } catch {
    state.faWaivers = {key, players: [], failed: true};
  }
  state.faWaiversLoading = null;
  if (key !== freeAgencyWaiversKey()) return;
  document.querySelectorAll("[data-fa-waivers]").forEach((node) => {
    node.outerHTML = freeAgencyWaiversBlock();
  });
  document.querySelectorAll("[data-fa-waivers] [data-open-waivers]").forEach((button) => button.addEventListener("click", openWaiverRoom));
}

// Wire dates: a move the game has already applied never shows a date after today (the engine records some offseason
// moves for 1 or 3 July while applying them when the re-signing window opens), and moves from another year say so.
function freeAgencyWireDate(value, today = "") {
  const recorded = String(value || "");
  const asOf = String(today || "");
  const date = asOf && recorded > asOf ? asOf : recorded;
  const label = !date ? "" : asOf && date.slice(0, 4) !== asOf.slice(0, 4)
    ? `${date.slice(5).replace("-", "/")}/${date.slice(2, 4)}`
    : date.slice(5).replace("-", "/");
  return { date, label, title: date !== recorded ? `Already done; recorded for ${recorded}` : "" };
}

function shortSeasonLabel(season) {
  const match = String(season || "").match(/(\d{4})-(\d{2,4})/);
  if (!match) return season || "—";
  return `${match[1].slice(-2)}-${match[2].slice(-2)}`;
}

function freeAgencyAskChange(value) {
  const change = Number(value || 0);
  if (!Number.isFinite(change) || Math.abs(change) < 0.05) return "";
  const direction = change > 0 ? "up" : "down";
  const arrow = change > 0 ? "▲" : "▼";
  return `<span class="ask-change ask-change-${direction}" title="${change > 0 ? "Up" : "Down"} ${money(Math.abs(change))} since yesterday"><span class="ask-change-arrows" aria-hidden="true"><i>${arrow}</i><i>${arrow}</i><i>${arrow}</i></span><b>${money(Math.abs(change))}</b></span>`;
}



// ---- Fit with your team (user, 2026-12-13; PASS 5, 2026-12-15): how this free agent would work beside named teammates,
// from the same read as Your Team's Fit (fit-map.js, lineup_fit): his role and, teammate by teammate, the four-colour
// icons in the five the two would most likely share, with the coach's projected minutes for him (PASS 6), and the full
// fit map with him added (trade-fit.js). One muted line when nothing is named. Filled in place when the answer
// arrives, so the offer controls are never redrawn.
function freeAgencyFitKey(playerId) { return JSON.stringify([state.currentSave, state.home?.save?.current_date, String(playerId)]); }
function freeAgencyFitHtml(playerId) {
  const fit = state.faFit?.[freeAgencyFitKey(playerId)];
  if (!fit || fit.status === "error" || !globalThis.FitMap) return "";
  if (fit.status === "loading") return `<p class="fa-fit-quiet" role="status">Working out the fit…</p>`;
  const map = globalThis.TradeFit ? `<p class="rf-map">${globalThis.TradeFit.button({adding: [String(playerId)]})}</p>` : "";
  return `<h5 class="fa-fit-head">Fit with your team</h5>${globalThis.FitMap.moveList(fit.data, [String(playerId)], {none: "Nothing the game's rules name with your players.", limit: 5})}${map}`;
}
function freeAgencyFitSlot(player) {
  if (!player?.id) return "";
  loadFreeAgencyFit(player.id).catch(() => {});
  return `<div class="fa-fit" data-fa-fit="${escapeAttr(player.id)}">${freeAgencyFitHtml(player.id)}</div>`;
}
async function loadFreeAgencyFit(playerId) {
  if (state.simulationRunning || !globalThis.FitMap) return;
  const key = freeAgencyFitKey(playerId);
  state.faFit = state.faFit || {};
  if (state.faFit[key] && state.faFit[key].status !== "error") return;
  const fit = {status: "loading", data: null};
  state.faFit[key] = fit;
  const paint = () => document.querySelectorAll("[data-fa-fit]").forEach((node) => { if (String(node.dataset.faFit) === String(playerId)) node.innerHTML = freeAgencyFitHtml(playerId); });
  paint();
  try {
    const data = await globalThis.FitMap.load({adding: [String(playerId)], focus: [String(playerId)], swaps: false});
    if (data === null) { delete state.faFit[key]; paint(); return; }
    fit.data = data;
    fit.status = "ready";
  } catch (error) {
    fit.status = "error";
  }
  if (state.faFit[key] === fit) paint();
}
