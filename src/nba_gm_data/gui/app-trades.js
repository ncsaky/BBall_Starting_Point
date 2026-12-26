/* app-trades.js: the trade room: deal sides, salary picture, market, builder, finder, payroll effects, offers. Split out of app.js (2026-11-30); loads after it, in index.html order. */
// TRADE-ROOM REDO (2026-11-23): one window with three tools. The builder's deal is the hero (what each team gives,
// its salary picture and the partner's answer); asset lists sit underneath. Tabs are a light tint with an underline.
function tradeRoomModalBody() {
  if (globalThis.TradeDesk?.on?.()) return globalThis.TradeDesk.shell();   // the page in trade-desk.js
  const user = userTeam();
  const market = Boolean(state.tradeMarketOpen);
  const pocketed = !market && Boolean(state.tradePocketOpen);   // PASS6-PLAN: the Pocketed tab (trade-pocket.js)
  const finder = state.tradeTab === "finder" && !market && !pocketed;
  const acquiring = Boolean(state.tradeFinderTargetTeam);
  const scope = acquiring ? state.tradeFinderTargetTeam : state.tradeFinderScope || "";
  const partnerOptions = state.teams
    .filter((team) => team.abbrev !== user && (finder || !(state.tradeAdditionalTeams || []).includes(team.abbrev)))
    .map((team) => `<option value="${escapeAttr(team.abbrev)}" ${team.abbrev === (finder ? scope : state.tradePartner) ? "selected" : ""}>${escapeHtml(team.abbrev)} ${escapeHtml(team.name || "")}</option>`)
    .join("");
  const tab = (active) => `aria-pressed="${active}" class="${active ? "active" : ""}"`;
  const extraTeams = state.teams.filter(team => team.abbrev !== user && team.abbrev !== state.tradePartner && !(state.tradeAdditionalTeams || []).includes(team.abbrev));
  return `
    <div class="trade-room-toolbar tr-toolbar">
      <div class="trade-room-mode">
        <div class="tabs tr-tabs" aria-label="Trade tools"><button type="button" data-trade-tab="builder" ${tab(!finder && !market && !pocketed)}>Builder</button><button type="button" data-trade-tab="finder" ${tab(finder)}>Finder</button>${globalThis.TradePocket ? `<button type="button" data-trade-pocket ${tab(pocketed)}>Pocketed</button>` : ""}</div>
        ${!finder && !market && !pocketed && state.tradeWorkspaceDrafts?.finder ? '<button type="button" class="tr-text-button" data-back-finder>‹ Back to results</button>' : ""}
      </div>
      ${finder ? `
        <div class="tr-toolbar-controls">
          <label class="trade-finder-mode"><select id="tradeFinderMode" aria-label="Trade Finder mode"><option value="shop" ${!acquiring ? "selected" : ""}>Shop my assets</option><option value="acquire" ${acquiring ? "selected" : ""}>Get another team's assets</option></select></label>
          <div class="trade-partner-navigation">
            <button type="button" class="tr-step" data-trade-team-step="-1" aria-label="Previous Trade Finder team">‹</button>
            ${scope && teamLogoSrc(scope) ? `<img src="${escapeAttr(teamLogoSrc(scope))}" alt="" />` : ""}
            <label class="trade-partner-field" for="tradeFinderTeam"><span class="sr-only">${acquiring ? "Target team" : "Search teams"}</span><select id="tradeFinderTeam">${!acquiring ? `<option value="" ${!scope ? "selected" : ""}>All ${state.teams.length - 1} teams</option>` : ""}${partnerOptions}</select></label>
            <button type="button" class="tr-step" data-trade-team-step="1" aria-label="Next Trade Finder team">›</button>
          </div>
        </div>` : market ? `
        <div class="tr-toolbar-controls">
          <div class="trade-partner-navigation">
            <button type="button" class="tr-step" data-trade-team-step="-1" aria-label="Previous team">‹</button>
            ${teamLogoSrc(state.tradePartner) ? `<img src="${escapeAttr(teamLogoSrc(state.tradePartner))}" alt="" />` : ""}
            <label class="trade-partner-field" for="tradePartner"><span class="sr-only">Front office to read</span><select id="tradePartner">${partnerOptions}</select></label>
            <button type="button" class="tr-step" data-trade-team-step="1" aria-label="Next team">›</button>
          </div>
        </div>` : pocketed ? `<div class="tr-toolbar-controls"></div>` : `
        <div class="tr-toolbar-controls">
          <div class="trade-add-participant"><select id="tradeAddTeam" aria-label="Additional trade team"><option value="">Add a team…</option>${extraTeams.map(team => `<option value="${escapeAttr(team.abbrev)}">${escapeHtml(team.abbrev)} ${escapeHtml(team.name || "")}</option>`).join("")}</select><button type="button" class="tr-text-button" data-trade-add-team aria-label="Add team to trade" ${(state.tradeAdditionalTeams || []).length >= 4 ? "disabled" : ""}>Add</button></div>
        </div>`}
    </div>
    <div id="tradeBody" class="tr-body"></div>`;
}

// Whether two or more outgoing salaries must be added together to take back what comes in: each arrival (minimum
// contracts aside) has to fit inside one outgoing salary, which may cover several of them (transactions.py).
function combinesSalaries(outgoing, incoming, slack = 0, cover = salary => salary) {
  const room = outgoing.map(a => a.trade_pay?.credit || 0).filter(n => n > 0).map(cover);
  if (room.length < 2) return false;
  const items = incoming.filter(a => !a.trade_pay?.minimum).map(a => a.trade_pay?.salary || 0).sort((a, b) => b - a);
  const place = (i, spare) => i === items.length || room.some((free, k) => {
    const over = Math.max(0, items[i] - Math.max(0, free));
    if (over > spare + 1) return false;
    room[k] = free - items[i];
    const placed = place(i + 1, spare - over);
    room[k] = free;
    return placed;
  });
  return !place(0, slack);
}

// Use the transaction check's dollar amounts throughout. Only the display uses
// millions. A partial guarantee reduces matching credit, not the payroll sent.
function tradeSalaryFlow(team, payload = {}, sends = [], receives = []) {
  const cap = payload.cap || {}, facts = payload.trade_payroll;
  const season = facts?.season || cap.season || Object.keys(payload.cap_by_year || {}).sort()[0] || "";
  const dollars = n => tradeKnownNumber(n) === null ? null : Math.round(n * 1e6);
  const millions = n => n == null ? null : n / 1e6;
  const outgoing = sends.filter(a => a.kind === "player"), incoming = receives.filter(a => a.kind === "player");
  const sum = (list, read) => {
    let total = 0;
    for (const asset of list) {
      const n = read(asset);
      if (n == null) return null;
      total += n;
    }
    return total;
  };
  const salary = asset => facts ? asset.trade_pay?.salary : dollars(asset.salary_by_year?.[season]);
  const out = sum(outgoing, salary), back = sum(incoming, salary);
  const credit = facts ? sum(outgoing, a => a.trade_pay?.credit) : out;
  const payroll = facts?.payroll ?? dollars(cap.salary_total_millions);
  const tax = facts?.tax ?? dollars(cap.tax_line_millions);
  const hard = facts?.hard ?? dollars(cap.hard_cap_millions);
  const raw = tradeKnownNumber(cap.triggered_hard_cap?.amount ?? cap.triggered_hard_cap);
  const triggered = facts ? facts.triggered : raw == null || raw > 10000 ? raw : dollars(raw);
  const after = payroll == null || out == null || back == null ? null : payroll - out + back;
  const limit = credit == null ? null : Math.max(facts?.floor ?? 7500000, credit * (facts?.multiplier ?? 1.25) + (facts?.plus ?? 5000000));
  // The aprons and hard caps go by their own payroll: cap charges and qualifying offers still out (trade_payroll.py).
  const charge = asset => asset.trade_pay?.charge ?? salary(asset);
  const apron = facts?.apron ?? payroll;
  const apronAfter = after == null ? null : apron - sum(outgoing, charge) + sum(incoming, charge);
  const players = Array.isArray(payload.players) ? payload.players.length : null;
  const moved = incoming.length - outgoing.length;
  const rosterAfter = players == null ? null : players + moved;
  const flow = {team, season, out: millions(out), incoming: millions(back), credit: millions(credit), payroll: millions(payroll),
    after: millions(after), tax: millions(tax), hard: millions(triggered == null ? hard : Math.min(triggered, hard ?? Infinity)),
    apronAfter: millions(apronAfter ?? apron), limit: millions(limit), rosterNow: players, rosterAfter, triggered: triggered != null};
  const result = (tone, status) => ({...flow, tone, status});
  // Rounded up, so doing what the line says is always enough.
  const least = n => money(Math.ceil((n - 1) / 100000) / 10);
  const gap = n => n < 50000 ? (n < 1000 ? "under $1K" : `$${Math.ceil(n / 1000)}K`) : least(n);
  const offers = (line) => facts?.offers && apronAfter > line && apronAfter - facts.offers <= line
    ? ` (its ${money(millions(facts.offers))} in qualifying offers counts: withdrawing would fix this)` : "";
  if (!sends.length && !receives.length) return result("", "");
  if (facts?.unresolved) return result("unknown", "Waived salary unresolved");
  if (after == null || credit == null || tax == null || hard == null) return result("unknown", "Salary unknown");
  if (after > tax && back > limit) {
    // What the picker can act on: guaranteed salary this team must still send to cover what it takes back.
    const need = Math.max(1, (back - (facts?.plus ?? 5000000)) / (facts?.multiplier ?? 1.25) - credit);
    return {...result("bad", `Takes back ${gap(back - limit)} too much`), fix: `${team} must send ${gap(need)} more`};
  }
  if (facts?.second != null && apronAfter > facts.second && combinesSalaries(outgoing, incoming, facts.slack)) {
    const need = Math.max(0, back - facts.slack);
    return {...result("bad", "Over the second apron"),
      fix: `${team} can't add salaries together: send one player who makes at least ${least(need)}, or get ${least(apronAfter - facts.second)} under${offers(facts.second)}`};
  }
  if (apronAfter > hard && apronAfter > apron + 250000) return {...result("bad", `${gap(apronAfter - hard)} over the hard cap`),
    fix: `${team} can't take back more than it sends up here: send ${gap(apronAfter - apron - 250000)} more, or finish ${gap(apronAfter - hard)} lower${offers(hard)}`};
  if (triggered != null && apronAfter > triggered + 1 && apronAfter > apron + 1) return {...result("bad", `${gap(apronAfter - triggered)} over the hard cap`),
    ...(offers(triggered) ? {fix: `${team} is over its hard cap${offers(triggered)}`} : {})};
  const reserve = facts?.reserve;
  if (reserve) {
    const fill = change => Math.max(0, reserve.places - reserve.active - change) * reserve.salary;
    const need = apronAfter + fill(moved);
    if (need > triggered + 1 && need > apron + fill(0) + 1) return result("bad", "No room to fill roster");
  }
  for (const [i, year] of (facts?.future || []).entries()) {
    if (year.payroll == null) continue;
    const sent = sum(outgoing, a => a.trade_pay.future[i]), received = sum(incoming, a => a.trade_pay.future[i]);
    if (sent == null || received == null) continue;
    const next = year.payroll - sent + received;
    if (next > year.hard + 2500000 && next > year.payroll + 250000) return result("bad", `Over ${year.season} hard cap`);
  }
  if (players != null && moved < 0 && rosterAfter < (facts?.minimum ?? 12)) return result("bad", `Roster drops to ${rosterAfter}`);
  if (facts?.maximum != null && moved > 0 && rosterAfter > facts.maximum) return result("bad", `Roster rises to ${rosterAfter}`);
  // Legal, and it adds salaries together: the team is hard capped at the second apron from then on. Said before the offer.
  const caps = facts?.second != null && facts.cap != null && after > facts.cap && apronAfter <= facts.second
    && combinesSalaries(outgoing, incoming, 0, salary => Math.max(facts.floor, salary * facts.multiplier + facts.plus));
  return {...result("good", after <= tax ? "Under the tax" : back ? "Salaries match" : "Salary works"),
    ...(caps ? {warn: `Combining salaries hard caps ${team} at ${money(millions(facts.second))} this season`} : {})};
}

// Salary picture in the payroll-chart language: before and after bars on one 0-based scale, dashed tax (gold) and
// hard-cap (red) lines, what leaves hatched, what arrives in blue. One status line; the numbers sit in hover text.
function tradeSalaryGauge(flow, {bars = true} = {}) {
  if (flow.payroll === null) return `<div class="tr-salary is-unknown"><div class="tr-salary-line"><span>Payroll</span><strong>—</strong></div></div>`;
  const kept = flow.payroll - (flow.out || 0);
  const after = flow.after ?? flow.payroll;
  const top = Math.max(1, flow.payroll, after, flow.hard || 0, flow.tax || 0) * 1.06;
  const pct = value => `${Math.max(0, Math.min(100, Number(value || 0) / top * 100)).toFixed(2)}%`;
  const line = (value, cls, label) => value === null ? "" : `<i class="tr-salary-mark ${cls}" style="left:${pct(value)}" title="${escapeAttr(`${label} ${money(value)}`)}"><span>${label}</span></i>`;
  const limitText = flow.tax !== null && after > flow.tax && flow.limit !== null ? ` · can take back up to ${money(flow.limit)}` : "";
  const detail = `Payroll ${money(flow.payroll)}${flow.after !== null && (flow.out || flow.incoming) ? ` → ${money(flow.after)}` : ""} · sends ${money(flow.out || 0)} · takes back ${money(flow.incoming || 0)}${limitText}${flow.tax !== null ? ` · tax line ${money(flow.tax)}` : ""}${flow.hard !== null ? ` · ${flow.triggered ? "its own hard cap" : "hard cap"} ${money(flow.hard)}` : ""}`;
  const counted = flow.apronAfter ?? after;
  const room = flow.hard === null ? "" : `${money(Math.abs(flow.hard - counted))} ${counted <= flow.hard ? "under" : "over"} the hard cap`;
  const mark = flow.tone === "good" ? "✓" : flow.tone === "bad" ? "✕" : "";
  return `<div class="tr-salary" title="${escapeAttr(detail)}">
    <div class="tr-salary-line"><span>Payroll</span><strong>${money(flow.payroll)}${flow.after !== null && (flow.out || flow.incoming) ? ` <em>→</em> ${money(flow.after)}` : ""}</strong>
      ${flow.out ? `<span class="tr-salary-out" title="This season's salary going out in this deal">Sends <b>${money(flow.out)}</b></span>` : ""}<span class="tr-salary-status${flow.tone ? ` is-${flow.tone}` : ""}" title="${escapeAttr(globalThis.ExceptionHelp?.salaryMatch(flow) || "")}">${mark ? `<b aria-hidden="true">${mark}</b>` : ""}${escapeHtml(flow.status || room)}</span>${globalThis.Manual?.hint("salary-match") || ""}</div>
    ${flow.fix || flow.warn ? `<p class="tr-salary-note${flow.fix ? " is-bad" : " is-warn"}">${escapeHtml(flow.fix || flow.warn)}</p>` : ""}
    ${bars ? `<div class="tr-salary-bars" role="img" aria-label="${escapeAttr(detail)}">
      <div class="tr-salary-bar is-before"><i class="tr-kept" style="width:${pct(kept)}"></i>${flow.out ? `<i class="tr-out" style="width:${pct(flow.out)}" title="${escapeAttr(`Sends ${money(flow.out)}`)}"></i>` : ""}</div>
      <div class="tr-salary-bar is-after"><i class="tr-kept" style="width:${pct(kept)}"></i>${flow.incoming ? `<i class="tr-in" style="width:${pct(flow.incoming)}" title="${escapeAttr(`Takes back ${money(flow.incoming)}`)}"></i>` : ""}</div>
      ${line(flow.tax, "is-tax", "Tax")}${line(flow.hard, "is-hard", "Hard cap")}
    </div>` : ""}
  </div>`;
}

// One side of the deal: who gives what, as compact tiles, with that team's salary picture underneath.
function tradeDealSide(row, participants, fresh = "", options = {}) {
  const {team, side, payload = {}, selected = []} = row;
  const multi = participants.length > 2;
  const receives = tradeReceivedAssets(team, participants);
  const flow = tradeSalaryFlow(team, payload, selected, receives);
  const record = payload.record || {};
  const recordText = `${Number(record.wins || 0)}-${Number(record.losses || 0)}`;
  const logo = teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : "";
  const partnerPicker = side === "to" ? `<div class="trade-partner-navigation tr-partner-picker">
      <button type="button" class="tr-step" data-trade-team-step="-1" aria-label="Previous trade partner">‹</button>
      <button type="button" class="tr-side-team" data-trade-team-roster="${escapeAttr(team)}" title="${escapeAttr(`${team} roster · ${recordText}`)}">${logo}</button>
      <label class="trade-partner-field" for="tradePartner"><span class="sr-only">Trade partner</span><select id="tradePartner">${state.teams.filter(item => item.abbrev !== userTeam() && !(state.tradeAdditionalTeams || []).includes(item.abbrev)).map(item => `<option value="${escapeAttr(item.abbrev)}" ${item.abbrev === state.tradePartner ? "selected" : ""}>${escapeHtml(item.abbrev)}</option>`).join("")}</select></label>
      <button type="button" class="tr-step" data-trade-team-step="1" aria-label="Next trade partner">›</button>
    </div>` : `<button type="button" class="tr-side-team" data-trade-team-roster="${escapeAttr(team)}" title="${escapeAttr(`${team} roster · ${recordText}`)}">${logo}<strong>${escapeHtml(team)}</strong></button>`;
  const sideHead = options.plain ? `<button type="button" class="tr-side-team" data-trade-team-roster="${escapeAttr(team)}" title="${escapeAttr(`${team} roster · ${recordText}`)}">${logo}<strong>${escapeHtml(team)}</strong></button>` : partnerPicker;
  const remove = side.startsWith("extra:") ? `<button type="button" class="tr-text-button tr-side-remove" data-trade-remove-team="${escapeAttr(team)}" aria-label="Remove ${escapeAttr(team)} from trade" title="Remove ${escapeAttr(team)}">×</button>` : "";
  const stakeList = multi ? [] : tradeSwapStakes(row, participants);
  const counted = [...selected, ...stakeList.filter(stake => stake.value !== null).map(stake => ({name: stake.mine, trade_value: stake.value}))];
  const total = selectedTradeValue(counted);
  const colorOf = (index) => TRADE_ASSET_COLORS[index % TRADE_ASSET_COLORS.length];
  // The shared comparison (player-compare.js): the players in this deal side by side, shown once, on the partner's side.
  const dealPlayers = participants.flatMap(item => item.selected || []).filter(asset => asset.kind === "player").map(asset => asset.id).slice(0, 3);
  const compare = side === "to" && dealPlayers.length >= 2 ? `<button type="button" class="tr-text-button tr-side-compare" data-compare-open="${escapeAttr(dealPlayers.join(","))}" title="Put the players in this deal side by side">Compare</button>` : "";
  const stakes = stakeList.map((stake, index) => tradeSwapStakeTile(stake, row, colorOf(selected.length + index))).join("");
  // Pieces that left the deal (a Pocketed deal restored, or a trade since: trade-pocket.js, trade-fresh.js), struck
  // through with what happened: under the deal's tiles, or at the top when nothing of this side is left.
  const gone = options.plain ? "" : (globalThis.TradePocket?.goneTiles?.(team) || "") + (globalThis.TradeFresh?.goneTiles?.(team) || "");
  const tiles = selected.length || stakes
    ? tradeTilesMerged(selected).map((asset, index) => tradeDealTile(asset, {removeSide: side, routeFrom: multi ? team : "", fresh: fresh === `${side}:${asset.kind}:${asset.id}`, color: colorOf(index)})).join("") + stakes
    : options.plain ? `<li class="tr-tiles-empty"><span>Nothing yet. Tick players or picks in ${escapeHtml(team)}'s list.</span></li>`
    : `<li class="tr-tiles-empty"><button type="button" class="tr-text-button" data-trade-roster-side="${escapeAttr(side)}" data-trade-view="pick">Choose from ${escapeHtml(team)}'s list</button></li>`;
  return `<section class="tr-side${state.tradeRosterSide === side ? " is-picking" : ""}" data-tr-side="${escapeAttr(side)}" ${teamBrandStyle(team)}>
    <header class="tr-side-head">${sideHead}<span class="tr-side-verb">gives</span>${counted.length ? tradeSideTotalBar(counted, total, participants, colorOf, team) : ""}${compare}${remove}</header>
    <ul class="tr-tiles" data-trade-scroll="selected-${escapeAttr(side)}" aria-label="${escapeAttr(team)} gives">${selected.length || stakes ? `<li class="tr-tiles-head" aria-hidden="true"><span></span><span>Player</span>${participants.length > 2 ? "<span>To</span>" : ""}<span>Roles</span><span>Value</span><span>OVR</span><span>Contract</span>${remove || side ? "<span></span>" : ""}</li>` : ""}${selected.length || stakes ? tiles + gone : gone + tiles}</ul>
    ${tradeSalaryGauge(flow, {bars: false})}
    ${globalThis.ContractTalks?.promiseWarningMarkup?.(selected, participants.map(item => item.selected)) || ""}
    ${globalThis.ContractTalks?.favouriteWarningMarkup?.(selected, participants.map(item => item.selected), state.tradeCandidate) || ""}
  </section>`;
}

// A swap right one team gives another is written on the giver's pick, but the receiver's own pick of that year and
// round goes into it too: if the swap is used, the giver ends up with it. That pick shows on the receiver's side as a
// tile of its own (UI notes Dec 9), with no remove button: taking the swap off the giver's pick takes this tile away.
// Its value (UI notes Dec 9, night): the giver's tile carries the giver's whole pick, so this one carries what the giver
// gets back, the lower of the two picks on average: the giver's pick less what the engine says the swap is worth to
// the receiver. The two sides then differ by exactly the swap's worth, as the engine counts it.
function tradeSwapWorth(pickId) {
  const proposal = state.tradeCandidate?.proposal || {};
  const assets = [...(proposal.from_assets || []), ...(proposal.to_assets || []), ...(proposal.transfers || []).flatMap(leg => leg.assets || [])];
  const swap = assets.find(asset => asset.kind === "pick_swap" && (asset.team_a_pick_id || asset.primary_pick_id) === pickId);
  return swap ? tradeKnownNumber(swap.trade_value) : null;
}

function tradeSwapStakes(row, participants) {
  const rules = (state.tradePickRules || []).filter(rule => rule.enabled !== false && rule.type === "pick_swap" && rule.other_pick_id);
  if (!rules.length) return [];
  const payload = row.payload || {};
  const own = [...(payload.picks || []), ...(payload.assets || []).filter(asset => asset.kind === "pick")];
  const short = asset => typeof tradePickText === "function" ? tradePickText(asset).short : asset.label || asset.id;
  return rules.map(rule => {
    const pick = own.find(asset => asset.id === rule.other_pick_id);
    const giver = participants.find(item => item.team !== row.team && (item.selected || []).some(asset => asset.kind === "pick" && asset.id === rule.pick_id));
    if (!pick || !giver) return null;
    const given = giver.selected.find(asset => asset.id === rule.pick_id);
    const worth = tradeSwapWorth(rule.pick_id), listed = tradeKnownNumber(given.trade_value);
    const value = worth === null || listed === null ? null : Math.max(0, listed - worth);
    return {rule, pick, giver: giver.team, mine: short(pick), theirs: short(given), value, worth};
  }).filter(Boolean);
}

function tradeSwapStakeTile(stake, row, color = "") {
  const {rule, pick, giver, mine, theirs, value, worth} = stake;
  const full = rule.benefit === "worse"
    ? `If ${mine} is the earlier pick, the two change hands: ${giver} gets ${mine} and ${row.team} gets ${theirs}. Otherwise each team keeps its own.`
    : `If ${theirs} is the earlier pick, the two change hands: ${row.team} gets ${theirs} and ${giver} gets ${mine}. Otherwise each team keeps its own.`;
  const glyph = typeof draftAssetGlyph === "function" ? draftAssetGlyph(pick, true, true) : "";
  const title = value === null ? "Worked out once the deal is checked"
    : `What ${giver} gets back, on average the ${rule.benefit === "worse" ? "better" : "lower"} of the two picks: ${theirs} (${(value + worth).toFixed(1)}) less the swap's worth to ${row.team} (${worth.toFixed(1)})`;
  const shown = value === null ? `<span class="tr-tile-value is-empty" title="${escapeAttr(title)}">…</span>`
    : tradeValueBar(value, color).replace(/^<span class="tr-tile-value" title="[^"]*"/, `<span class="tr-tile-value" title="${escapeAttr(title)}"`);
  return `<li class="tr-tile is-pick is-swap-stake"><span class="tr-tile-face">${glyph}</span><span class="tr-tile-main"><strong class="tr-tile-name">${escapeHtml(mine)}</strong></span>`
    + `<span class="tr-tile-roles tr-tile-terms"><span class="tr-tile-note">Swap · ${escapeHtml(giver)} may get it</span></span>${shown}`
    + `<span class="tr-tile-ovr"></span><span class="tr-tile-contract tr-tile-terms"><details class="tr-tile-details"><summary>Details</summary><p>${escapeHtml(full)}</p></details></span></li>`;
}

// The side's total listed value: the number, then one bar made of each asset's segment in that asset's colour. Every
// side shares one scale (the larger of 120 and the biggest side), so the two bars compare at a glance.
function tradeSideTotalBar(selected, total, participants, colorOf, team) {
  const scale = Math.max(TRADE_VALUE_SCALE, total, ...participants.map(row => selectedTradeValue(row.selected || [])));
  const segments = selected.map((asset, index) => {
    const value = Math.max(0, tradeKnownNumber(asset.trade_value) || 0);
    const name = asset.name || asset.label || "Asset";
    return value ? `<b style="width:${(value / scale * 100).toFixed(2)}%;background:${colorOf(index)}" title="${escapeAttr(`${name}: ${value.toFixed(1)}`)}"></b>` : "";
  }).join("");
  return `<span class="tr-side-total" title="Listed trade value of what ${escapeAttr(team)} gives (before fit and role)"><strong>${total.toFixed(1)}</strong><i class="tr-side-total-bar" role="img" aria-label="${escapeAttr(`Total value ${total.toFixed(1)}`)}">${segments}</i></span>`;
}

function tradeLowerTabs(page) {
  const labels = ["Assets", "Value", "Payroll", "Team identity"];
  return `<nav class="tr-lower-tabs" aria-label="Trade details">${labels.map((label, index) => `<button type="button" data-trade-page="${index}" aria-pressed="${page === index}" class="${page === index ? "active" : ""}">${label}</button>`).join("")}</nav>`;
}

function tradeTeamPickerTabs(participants, current) {
  return `<div class="trade-roster-switch tr-team-tabs" aria-label="Team asset lists">${participants.map(({side, team, selected}) => `<span class="trade-participant-tab"><button type="button" data-trade-roster-side="${escapeAttr(side)}" aria-pressed="${current === side}" class="${current === side ? "active" : ""}">${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : ""}<strong>${escapeHtml(team)}</strong>${selected.length ? `<small>${selected.length}</small>` : ""}</button></span>`).join("")}</div>`;
}

async function openTradeMarketBoard() {
  await openTradeRoomModal(state.tradeTab || "builder", {market: true});
  if (state.modal?.kind !== "tradeRoom" || !state.currentSave) return;
  await loadTradeMarket(true);
}

async function openTradeRoomModal(tab = state.tradeTab || "builder", options = {}) {
  state.tradeMarketOpen = Boolean(options.market);
  state.tradePocketOpen = Boolean(options.pocket);
  state.tradeOffersOpen = Boolean(options.offers);   // the Offers tab of trade-desk.js
  state.tradeListOpen = options.list || "";   // its Block and Wants tabs (trade-desk-lists.js)
  // PASS61-DESK: a conversation opens here through TradeOffer.open (trade-offer.js: options.nego, its deal put in the
  // tiles by options.prepare once the rosters are in). It stays with the Builder until another deal is started here.
  const keptNego = !options.nego && !options.targetTeam && !options.targetPlayerId && !options.targetPickId && state.tradeNego?.save === state.currentSave ? state.tradeNego : null;
  state.tradeNego = options.nego || keptNego;
  if (state.tradeAdditionalSave !== state.currentSave) {
    state.tradeAdditionalSave = state.currentSave;
    state.tradeAdditionalTeams = [];
    state.tradeExtraSelections = {};
    state.tradeAssetRoutes = {};
    state.tradePickRules = [];
    state.data.tradeAdditionalAssets = {};
  }
  if (!["trades", "draft_trades"].some(action => clipboardLegalActions().has(action))) {
    showToast("Trading is unavailable during this phase.", true);
    return;
  }
  if (state.tradeTab !== tab) {
    rememberTradeWorkspace();
    restoreTradeWorkspace(tab);
  }
  state.tradeTab = tab;
  if (options.targetTeam || options.targetPlayerId || options.targetPickId) {
    state.tradeFinderTargetTeam = options.targetTeam && teamLabel(options.targetTeam) !== userTeam() ? teamLabel(options.targetTeam) : null;
    if (state.tradeFinderTargetTeam) state.tradePartner = state.tradeFinderTargetTeam;
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
    state.selectedFrom = [];
    state.selectedTo = [];
  }
  syncDefaultPartner();
  if (!(await loadTradeRoomAssets())) return;
  if (options.targetPlayerId || options.targetPickId) {
    const side = state.tradeFinderTargetTeam ? "To" : "From";
    state[`selected${side}`] = hydrateTradeSelection([{kind:options.targetPickId ? "pick" : "player",id:options.targetPickId || options.targetPlayerId}], state.data[side === "From" ? "tradeUser" : "tradePartner"]);
  }
  if (options.prepare && !(await options.prepare())) return;
  state.modal = {
    kind: "tradeRoom",
    title: "Trade Room",
    subtitle: "",
    body: tradeRoomModalBody(),
  };
  renderModal();
  // A conversation kept from before is read again: days may have passed, or it may have ended.
  if (keptNego && state.tradeNego === keptNego && !state.simulationRunning) globalThis.TradeOffer?.refresh?.().catch(() => {});
  globalThis.TradeFresh?.reopened?.()?.catch?.(() => {});  // PASS61-STALE: a read a move cleared meanwhile is checked again
}

function rememberTradeWorkspace() {
  state.tradeWorkspaceDrafts ||= {};
  state.tradeWorkspaceDrafts[state.tradeTab] = {
    save: state.currentSave,
    partner: state.tradePartner,
    selectedFrom: [...state.selectedFrom], selectedTo: [...state.selectedTo],
    additionalTeams:[...(state.tradeAdditionalTeams || [])],
    extraSelections:Object.fromEntries(Object.entries(state.tradeExtraSelections || {}).map(([team,items]) => [team,[...items]])),
    assetRoutes:{...(state.tradeAssetRoutes || {})}, rosterSide:state.tradeRosterSide,
    candidate: state.tradeCandidate,
    pickRules:(state.tradePickRules || []).map(rule=>({...rule,fallback_pick_ids:[...(rule.fallback_pick_ids || [])]})),
    targetTeam: state.tradeFinderTargetTeam || null,
    scope: state.tradeFinderScope || "",
    results: state.tradeResults, searchCompleted: state.tradeSearchCompleted,
    nearLegal: state.tradeNearLegal || [], noElse: {...(state.tradeFinderNoElse || {})},
    resultScroll: els.modalRoot?.querySelector("#tradeResults")?.scrollTop || 0,
  };
}

function restoreTradeWorkspace(tab) {
  const stored = state.tradeWorkspaceDrafts?.[tab];
  const draft = stored?.save === state.currentSave ? stored : null;
  state.tradeAdditionalTeams = tab === "builder" ? [...(draft?.additionalTeams || [])] : [];
  state.tradeExtraSelections = tab === "builder" ? Object.fromEntries(Object.entries(draft?.extraSelections || {}).map(([team,items]) => [team,[...items]])) : {};
  state.tradeAssetRoutes = tab === "builder" ? {...(draft?.assetRoutes || {})} : {};
  state.tradeRosterSide = tab === "builder" ? draft?.rosterSide || "from" : "from";
  state.tradePickRules = (draft?.pickRules || state.tradePickRules || []).map(rule=>({...rule,fallback_pick_ids:[...(rule.fallback_pick_ids || [])]}));
  if (!draft) {
    state.tradeCandidate = null;
    if (tab === "finder") {
      state.tradeFinderTargetTeam = null;
      state.tradeFinderScope = "";
      if (state.selectedFrom.length > 5) {
        state.selectedFrom = state.selectedFrom.slice(0, 5);
        showToast("Trade Finder starts with the first five selected assets. Your full builder package is saved.");
      }
      state.selectedTo = [];
      state.tradeResults = [];
      state.tradeSearchCompleted = false;
    }
    return;
  }
  state.tradePartner = draft.partner;
  state.selectedFrom = [...draft.selectedFrom];
  state.selectedTo = [...draft.selectedTo];
  state.tradeCandidate = draft.candidate;
  if (tab === "finder") {
    state.tradeFinderTargetTeam = draft.targetTeam;
    state.tradeFinderScope = draft.scope;
    state.tradeResults = draft.results;
    state.tradeSearchCompleted = draft.searchCompleted;
    state.tradeNearLegal = draft.nearLegal || [];
    state.tradeFinderNoElse = {...(draft.noElse || {})};
  }
}

// A team's assets as the Trade Room last loaded them, kept until anything changes the save (a sim day, a trade, a
// setting; Smooth.changes) or the date moves. Opening the room again, or switching back to a partner already looked
// at, shows at once instead of waiting about two seconds for both teams again (pass 2, 2026-12-13).
const tradeAssetsKept = new Map();
function tradeAssetsKey(team) {
  // PASS61-STALE: and the league's change counter: a trade made in talks (not a save-changing request) moves pieces too.
  return [state.currentSave || "", state.home?.save?.current_date || "", globalThis.Smooth?.changes ?? "", globalThis.TradeFresh?.known ?? "", teamLabel(team)].join("|");
}
const tradeAssetsCopy = (value) => (typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value)));
async function tradeAssetsFor(team) {
  // Without the save-change count (smooth.js) nothing can be known to be current: always ask.
  const keeping = typeof globalThis.Smooth?.changes === "number";
  const key = tradeAssetsKey(team);
  const kept = keeping && tradeAssetsKept.get(key);
  if (kept) return tradeAssetsCopy(kept);
  const payload = await action("team_assets", {...savePayload(), team});
  if (keeping && payload && tradeAssetsKey(team) === key && !globalThis.TradeFresh?.behind?.(payload)) {  // PASS61-STALE: not a list from before a move
    const day = key.slice(0, key.lastIndexOf("|") + 1);
    for (const old of [...tradeAssetsKept.keys()]) if (!old.startsWith(day)) tradeAssetsKept.delete(old);
    tradeAssetsKept.set(key, tradeAssetsCopy(payload));
  }
  return payload;
}

async function loadTradeRoomAssets() {
  const save = state.currentSave;
  const partner = state.tradePartner;
  const [userAssets, partnerAssets] = await Promise.all([tradeAssetsFor(userTeam()), tradeAssetsFor(partner)]);
  if (save !== state.currentSave || partner !== state.tradePartner) return false;
  state.data.tradeUser = userAssets;
  state.data.tradePartner = partnerAssets;
  // PASS61-STALE: a piece a trade or release took is said (trade-fresh.js shows it struck through), never silently lost.
  const currentAssets = (items, payload, team) => items.map(item => {
    const found = (payload.assets || []).find(asset => asset.kind === item.kind && asset.id === item.id);
    if (!found) globalThis.TradeFresh?.dropped?.(team, item);
    return found;
  }).filter(Boolean);
  state.selectedFrom = currentAssets(state.selectedFrom, userAssets, userTeam());
  state.selectedTo = currentAssets(state.selectedTo, partnerAssets, partner);
  for (const team of state.tradeAdditionalTeams || []) {
    const extra = await tradeAssetsFor(team);
    if (save !== state.currentSave || partner !== state.tradePartner) return false;
    state.data.tradeAdditionalAssets ||= {};
    state.data.tradeAdditionalAssets[team] = extra;
    state.tradeExtraSelections ||= {};
    state.tradeExtraSelections[team] = currentAssets(state.tradeExtraSelections[team] || [],extra,team);
  }
  pruneTradePickRules();
  return true;
}

async function switchTradeWorkspace(tab) {
  if (state.tradeListOpen) { state.tradeListOpen = ""; if (tab === state.tradeTab) return renderTradeRoom(); }
  if (state.tradeOffersOpen) { state.tradeOffersOpen = false; if (tab === state.tradeTab) return renderTradeRoom(); }   // the Offers tab of trade-desk.js
  if (tab === state.tradeTab) return;
  const loadedPartner = state.tradePartner;
  rememberTradeWorkspace();
  restoreTradeWorkspace(tab);
  state.tradeTab = tab;
  if (loadedPartner !== state.tradePartner || !state.data.tradeUser || !state.data.tradePartner) {
    state.data.tradePartner = {};
    renderTradeRoom();
    if (!(await loadTradeRoomAssets())) return;
  }
  renderTradeRoom();
  if (tab === "finder") {
    const results = els.modalRoot?.querySelector("#tradeResults");
    if (results) results.scrollTop = state.tradeWorkspaceDrafts?.finder?.resultScroll || 0;
  }
}

async function setTradeWorkspaceTeam(team) {
  if (state.tradeTab === "builder" && (state.tradeAdditionalTeams || []).includes(team)) return showToast("That team is already in this trade.",true);
  if (state.tradeTab === "finder" && !state.tradeFinderTargetTeam) {
    const searched = state.tradeSearchCompleted;
    state.tradeFinderScope = team;
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
    if (team && (state.tradePickRules || []).length) {
      const save = state.currentSave;
      const payload = await action('team_assets',{...savePayload(),team});
      if (save !== state.currentSave || team !== state.tradeFinderScope) return;
      state.data.tradeRuleCounterparty = {team,payload};
    }
    state.tradeFinderSearching = Boolean(searched && state.selectedFrom.length);
    renderTradeRoom();
    if (searched && state.selectedFrom.length) {
      try { await runTradeSearch(); }
      finally {
        if (state.tradeFinderSearching) { state.tradeFinderSearching = false; renderTradeRoom(); }
      }
    }
    return;
  }
  state.tradePartner = team;
  if (state.tradeTab === "finder") {
    state.tradeFinderTargetTeam = team;
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
  }
  state.selectedTo = [];
  state.tradeCandidate = null;
  state.data.tradePartner = {};
  renderTradeRoom();
  if (!(await loadTradeRoomAssets())) return;
  renderTradeRoom();
}

// The Finder searches with your assets (shop them) or another team's (get them). Your own pick is kept for coming back.
async function setTradeFinderMode(acquire) {
  if (acquire) {
    state.tradeFinderShopSelection = [...state.selectedFrom];
    state.tradeFinderTargetTeam = state.tradePartner;
    state.selectedTo = [];
    await loadTradeRoomAssets();
  } else {
    state.tradeFinderTargetTeam = null;
    state.selectedFrom = [...(state.tradeFinderShopSelection || state.selectedFrom)];
    state.selectedTo = [];
  }
  state.tradeResults = [];
  state.tradeSearchCompleted = false;
  pruneTradePickRules();
  renderTradeRoom();
}

async function stepTradeWorkspaceTeam(direction) {
  const finderShop = state.tradeTab === "finder" && !state.tradeFinderTargetTeam;
  const teams = state.teams.filter(team => team.abbrev !== userTeam() && (state.tradeTab !== "builder" || !(state.tradeAdditionalTeams || []).includes(team.abbrev))).map(team => team.abbrev);
  const choices = finderShop ? ["", ...teams] : teams;
  if (!choices.length) return;
  const current = finderShop ? state.tradeFinderScope || "" : state.tradePartner;
  const index = Math.max(0, choices.indexOf(current));
  await setTradeWorkspaceTeam(choices[(index + direction + choices.length) % choices.length]);
}

function renderTradeRoom() {
  if (state.modal?.kind !== "tradeRoom") return;
  if (globalThis.TradeDesk?.repaint?.()) return;
  const scroll = [...(els.modalRoot?.querySelectorAll?.("[data-trade-scroll], .modal-body") || [])].map(node => [node.dataset.tradeScroll || "modal", node.scrollTop, node.scrollLeft]);
  const focused = typeof document !== "undefined" ? document.activeElement : null;
  const focusAsset = focused?.dataset?.assetId;
  const focusSide = focused?.dataset?.assetSide;
  const focusRule = focused?.dataset?.pickKey;
  const focusRuleField = focused?.dataset?.pickField;
  state.modal = {
    ...state.modal,
    body: tradeRoomModalBody(),
  };
  renderModal();
  for (const [key, top, left] of scroll) {
    const node = [...(els.modalRoot?.querySelectorAll?.("[data-trade-scroll], .modal-body") || [])].find(item => (item.dataset.tradeScroll || "modal") === key);
    if (node) { node.scrollTop = top; node.scrollLeft = left; }
  }
  if (focusAsset && focusSide) [...(els.modalRoot?.querySelectorAll?.("[data-asset-side]") || [])].find(node => node.dataset.assetId === focusAsset && node.dataset.assetSide === focusSide)?.focus({preventScroll:true});
  if (focusRule && focusRuleField) [...(els.modalRoot?.querySelectorAll?.('[data-pick-key]') || [])].find(node=>node.dataset.pickKey===focusRule && node.dataset.pickField===focusRuleField)?.focus({preventScroll:true});
}

function wireTradeRoom() {
  if (globalThis.TradeDesk?.on?.() && globalThis.TradeDesk.mount()) return;
  const root = els.modalRoot;
  alignTradeWants(root);
  requestAnimationFrame(() => alignTradeWants(root));
  // Round 9: "Add or change players" lives in the top bar, beside Add a team.
  root.querySelector("[data-trade-view-switch]")?.addEventListener("click", (event) => { state.tradeView = event.currentTarget.dataset.tradeViewSwitch; renderTradeRoom(); });
  root.querySelectorAll(".tr-steps [data-offer-view]").forEach(button => button.addEventListener("click", () => chooseOfferView(button.dataset.offerView)));
  const partner = root.querySelector("#tradePartner");
  const handle = task => Promise.resolve(task).catch(error => showToast(error.message || String(error), true));
  root.querySelector("[data-trade-add-team]")?.addEventListener("click", () => handle(addTradeParticipant(root.querySelector("#tradeAddTeam")?.value)));
  partner?.addEventListener("change", event => handle(setTradeWorkspaceTeam(event.target.value)));
  root.querySelector("#tradeFinderTeam")?.addEventListener("change", event => handle(setTradeWorkspaceTeam(event.target.value)));
  root.querySelectorAll("[data-trade-team-step]").forEach(button => button.addEventListener("click", () => handle(stepTradeWorkspaceTeam(Number(button.dataset.tradeTeamStep)))));
  root.querySelectorAll("[data-trade-roster-side]").forEach(button => button.addEventListener("click", () => {
    state.tradeRosterSide = button.dataset.tradeRosterSide;
    renderTradeRoom();
  }));
  root.querySelector("[data-back-finder]")?.addEventListener("click", () => handle(switchTradeWorkspace("finder")));
  root.querySelector("#tradeFinderMode")?.addEventListener("change", event => handle(setTradeFinderMode(event.target.value === "acquire")));
  root.querySelector(".tabs")?.addEventListener("click", (event) => {
    if (event.target.closest("button[data-trade-pocket]")) return globalThis.TradePocket?.open?.();
    const button = event.target.closest("button[data-trade-tab]");
    if (!button) return;
    const wasMarket = state.tradeMarketOpen || state.tradePocketOpen;
    state.tradeMarketOpen = false;
    state.tradePocketOpen = false;
    if (wasMarket && button.dataset.tradeTab === state.tradeTab) return renderTradeRoom();
    handle(switchTradeWorkspace(button.dataset.tradeTab));
  });
  if (state.tradeMarketOpen) renderTradeMarket(root);
  else if (state.tradePocketOpen && globalThis.TradePocket) globalThis.TradePocket.render(root);
  else if (state.tradeTab === "finder") renderTradeFinder(root);
  else renderTradeBuilder(root);
}

// TRADE-MARKET: the Trade Market board. Players being shopped, who is interested, how far talks have gone and
// your own offer's standing, final offers waiting for you, and your assistant GM's read on each front office
// (words only; the read sharpens with your dealings with that team).
async function loadTradeMarket(force = false) {
  if (state.data.tradeMarket && !force) return state.data.tradeMarket;
  const save = state.currentSave;
  const result = await action("trade_market", savePayload());
  if (save !== state.currentSave) return null;
  state.data.tradeMarket = result;
  if (state.modal?.kind === "tradeRoom") renderTradeRoom();
  return result;
}

// TRADE-FOLLOWUPS: the same read on another team's page (its dashboard header): words only, sharpening with your
// dealings with that team, describing the traits its trade decisions actually use.
function teamFrontOfficeButton(read) {
  const first = (read?.lines || [])[0]?.text || "No clear read yet. Deal with them to learn more.";
  return `<button type="button" class="team-front-office-button" data-team-front-office title="${escapeAttr(textValue(first))}">Front Office</button>`;
}

function openTeamFrontOfficeRead() {
  const dash = state.data.dashboard || {};
  const read = dash.front_office_read;
  if (!read) return;
  const team = teamLabel(dash.team || state.dashboardTeam);
  const note = `<p class="team-front-office-note">How ${escapeHtml(dashboardTeamName(team) || team)}'s front office deals, as your assistant GM sees it. The read gets sharper the more you deal with them (offers, counters, trades).</p>`;
  state.modal = {kind: "teamFrontOffice", title: `${team} Front Office`, body: `<section class="team-front-office-read">${note}${frontOfficeReadMarkup(read, "Your assistant GM's read")}</section>`};
  renderModal();
}

function frontOfficeReadMarkup(read, title = "Front-office read") {
  const lines = read?.lines || [];
  if (!lines.length) return `<div class="front-office-read"><strong>${escapeHtml(title)}</strong><span>No clear read yet. Deal with them to learn more.</span></div>`;
  const precision = {reputation: "from its reputation", rough: "from your first dealings", sharp: "from several dealings"}[read.precision] || "";
  return `<div class="front-office-read"><strong>${escapeHtml(title)}${read.abbrev ? ` · ${escapeHtml(read.abbrev)}` : ""}</strong>${precision ? `<small>${escapeHtml(precision)}</small>` : ""}<ul>${lines.map(line => `<li>${escapeHtml(textValue(line.text))}</li>`).join("")}</ul></div>`;
}

function renderTradeMarket(root) {
  const body = root.querySelector("#tradeBody");
  if (!body) return;
  const board = state.data.tradeMarket;
  if (!board) {
    body.innerHTML = `<div class="trade-results-empty"><strong>Loading the trade market…</strong></div>`;
    return;
  }
  // The Market as a page of its own (trade-market.js): a row a player, the teams circling him, and a way straight
  // into an offer. The table below stays as the fallback.
  if (globalThis.TradeMarketView?.markup) {
    body.innerHTML = globalThis.TradeMarketView.markup(board, {partner: state.tradePartner, readMarkup: frontOfficeReadMarkup});
    body.querySelector("[data-open-trade-offers]")?.addEventListener("click", () => openTradeOffersModal().catch(error => showToast(error.message || String(error), true)));
    body.querySelectorAll("[data-market-build]").forEach(button => button.addEventListener("click", () => openTradeRoomModal("builder", {targetTeam: button.dataset.marketBuild, targetPlayerId: button.dataset.marketPlayer}).catch(error => showToast(error.message || String(error), true))));
    wireDashboardPlayerCards(body);
    return;
  }
  const rows = board.shopped || [];
  const stage = row => row.stage === "sold" ? `Sold to ${row.sold_to || "another team"}` : row.stage === "bidding war" ? `Bidding war${row.rounds ? ` · ${row.rounds} round${row.rounds === 1 ? "" : "s"}` : ""}` : "Taking offers";
  const yoursLabel = row => row.your_offer === "leading" ? "Your offer leads" : row.your_offer === "outbid" ? "You have been outbid" : row.you_interested ? "You asked" : "";
  // BIDWAR-PRICE: why your offer leads or trails, in the seller's own terms (the same comparison the seller makes).
  const yours = row => row.your_offer_note ? html(`<span class="trade-market-yours">${escapeHtml(yoursLabel(row))}<small style="display:block;opacity:.8">${escapeHtml(textValue(row.your_offer_note))}</small></span>`) : yoursLabel(row);
  const stageCell = row => row.sale_note ? html(`<span title="${escapeAttr(textValue(row.sale_note))}">${escapeHtml(stage(row))}</span>`) : stage(row);
  const shopped = table(["Player", "Team", "Why he is available", "Interested", "Stage", "Decision by", "Your offer"], rows, row => [
    html(`<span class="trade-market-player">${playerHeadshotMarkup(row, "player-headshot")}<span>${escapeHtml(textValue(row.player_name))}${row.overall != null ? ` <b class="tr-rating" style="color:${tradeRatingColor(row.overall)}">${escapeHtml(String(Math.round(Number(row.overall))))}</b>` : ""}</span></span>`),
    textValue(row.team),
    (row.why || []).join("; "),
    html(`<span title="${escapeAttr((row.interested || []).join(", "))}">${escapeHtml(String(row.interested_count || 0))} team${row.interested_count === 1 ? "" : "s"}</span>`),
    stageCell(row),
    textValue(row.decide_by || ""),
    yours(row),
  ], "trade-market-table");
  const finals = (board.final_offers || []).map(row => `<li><strong>${escapeHtml(textValue(row.team))}</strong> ${escapeHtml(textValue(row.text))}${row.why ? `<div>${escapeHtml(textValue(row.why))}</div>` : ""}</li>`).join("");
  const partnerRead = (board.front_offices || {})[state.tradePartner];
  body.innerHTML = `<div class="trade-market-board tr-market" data-trade-scroll="market">
      <section class="trade-market-section tr-market-main"><h4 title="Teams shop players they have a reason to move. Make your offer in the Trade Builder: it is compared with every other team's offer.">Players on the market <span class="ext-info" aria-hidden="true">i</span></h4>${rows.length ? shopped : `<p class="trade-results-empty">No team is shopping a player right now.</p>`}</section>
      <div class="tr-market-side">
        ${finals ? `<section class="trade-market-section"><h4>Final offers waiting for you</h4><ul class="trade-market-finals">${finals}</ul><div class="tr-market-actions"><button type="button" class="tr-button is-primary" data-open-trade-offers>Review offers</button></div></section>` : ""}
        <section class="trade-market-section">${frontOfficeReadMarkup(partnerRead, "Your assistant GM's read")}</section>
      </div>
    </div>`;
  body.querySelector("[data-open-trade-offers]")?.addEventListener("click", () => openTradeOffersModal().catch(error => showToast(error.message || String(error), true)));
  body.querySelectorAll("[data-sort-table]").forEach(button => button.addEventListener("click", () => {
    const key = button.dataset.sortTable, index = Number(button.dataset.sortIndex);
    const current = state.sorts[key];
    state.sorts[key] = {index, direction: current?.index === index && current.direction === "desc" ? "asc" : "desc"};
    renderTradeRoom();
  }));
}

// Preview checkboxes without editing the offer or starting a conversation.
// A match means the salary and roster checks pass on BOTH sides. Picks,
// prices and the other GM's decision still belong to The deal.
function tradeSalaryOptions(participants) {
  if (participants.length !== 2 || !participants.every(p => p.payload?.trade_payroll)) return null;
  const [left, right] = participants;
  const choices = participants.map(p => new Map(p.payload.players.map(a => [a.id, a])));
  const selected = participants.map((p, i) => p.selected.map(a => a.kind === "player" ? choices[i].get(a.id) || a : a));
  if (!selected.some(list => list.some(a => a.kind === "player"))) return null;
  const check = (a, b) => {
    const flows = [tradeSalaryFlow(left.team, left.payload, a, b), tradeSalaryFlow(right.team, right.payload, b, a)];
    const hold = [...a, ...b].find(asset => asset.trade_hold);
    const issue = flows.find(f => f.tone === "unknown") || flows.find(f => f.tone === "bad");
    const text = hold ? `${hold.name} can't move yet`
      : issue ? issue.fix || `${issue.team} · ${issue.status}` : flows.every(f => !f.tone) ? "No players left" : "Salaries fit";
    const why = issue && !hold ? `${issue.team} · ${issue.status}` : text;
    return {flows, text, why, fits: !hold && !issue, hold, issue};
  };
  const base = check(...selected);
  const entries = new Map(), available = [];
  choices.forEach((players, side) => {
    const list = selected[side];
    for (const asset of players.values()) {
      const remove = list.some(a => a.id === asset.id);
      if (!remove && asset.trade_hold) continue;
      const next = [...selected];
      next[side] = remove ? list.filter(a => a.id !== asset.id) : [...list, asset];
      const entry = {side, asset, remove, preview: check(...next), partners: []};
      entries.set(asset.id, entry);
      if (!remove && asset.trade_pay?.salary != null) available.push(entry);
    }
  });
  const singles = available.filter(e => e.preview.fits);
  let pairs = 0;
  // If no single contract works, find pairs on the same roster. Picking
  // either half turns its partners into single matches on the next draw.
  if (!base.fits && !base.hold && base.issue?.tone === "bad" && !singles.length) {
    for (const [i, a] of available.entries()) {
      for (const b of available.slice(i + 1)) {
        if (a.side !== b.side) continue;
        const next = [...selected];
        next[a.side] = [...selected[a.side], a.asset, b.asset];
        if (!check(...next).fits) continue;
        a.partners.push(b.asset);
        b.partners.push(a.asset);
        pairs++;
      }
    }
  }
  const mark = !base.fits && !base.hold && base.issue?.tone === "bad";
  const pairable = available.filter(e => e.partners.length).length;
  return {base, entries, singles: mark ? singles.length : 0, pairs, pairMarks: pairable > 0 && pairable <= 4};
}

function tradeFitSummary(options, participants) {
  const {base, singles, pairs} = options;
  const sides = base.flows.map((f, i) => {
    const n = participants[i].selected.length;
    const sends = n && f.out != null ? ` · ${money(f.out)}` : "";
    return `<span class="tr-fit-side"><strong>${escapeHtml(f.team)}${sends}</strong><small>${n ? `${n} asset${n === 1 ? "" : "s"}` : "nothing yet"}</small></span>`;
  });
  const hint = singles ? `${singles} player${singles === 1 ? "" : "s"} fit${singles === 1 ? "s" : ""}`
    : pairs ? (options.pairMarks ? `${pairs} pair${pairs === 1 ? "" : "s"} fit${pairs === 1 ? "s" : ""}` : "Takes two players") : "";
  const note = base.fits ? "✓ Salaries fit" : base.text;
  return `<span class="tr-fit-summary" role="status" title="${escapeAttr(base.fits ? note : base.why)}">
    ${sides[0]}<span class="tr-fit-result" data-fits="${base.fits}"><strong>${escapeHtml(note)}</strong>
    ${hint ? `<small><i aria-hidden="true">${pairs ? "2" : "$"}</i>${hint}</small>` : ""}</span>${sides[1]}
  </span>`;
}

function tradeFitPreview(entry) {
  const {asset, preview, remove, partners} = entry;
  const player = p => `${playerHeadshotMarkup(p, "tr-fit-face")}<strong>${escapeHtml(p.name)}</strong><b>${p.trade_pay?.salary == null ? "—" : money(p.trade_pay.salary / 1e6)}</b>`;
  const line = preview.fits && preview.text === "Salaries fit" ? "✓ Salaries fit" : preview.text;
  return `<div class="tr-fit-who"><em>${remove ? "−" : "+"}</em>${player(asset)}</div>
    <div class="tr-fit-totals">${preview.flows.map(f => `<span>${escapeHtml(f.team)} sends <b>${money(f.out) || "—"}</b></span>`).join("")}</div>
    ${partners.length ? `<small>${partners.length === 1 ? "Pair with" : "Pair with one of"}</small>
    ${partners.slice(0, 4).map(p => `<div class="tr-fit-who">${player(p)}</div>`).join("")}
    ${partners.length > 4 ? `<small>+ ${partners.length - 4} more</small>` : ""}` :
    `<strong class="tr-fit-outcome" data-fits="${preview.fits}">${escapeHtml(line)}</strong>`}`;
}

function wireTradeSalaryOptions(body, options) {
  const page = body.querySelector(".tr-page-pick");
  const card = document.createElement("div");
  card.className = "tr-fit-preview";
  card.setAttribute("aria-hidden", "true");
  card.hidden = true;
  page.append(card);
  let timer;
  const hide = () => { clearTimeout(timer); card.hidden = true; };
  const show = (row, entry) => {
    hide();
    // Stay on the other side of the seam so the player and his alternatives
    // stay visible. The preview belongs to this draw and leaves with it.
    if (!row.isConnected) return;
    const rect = row.getBoundingClientRect(), box = page.getBoundingClientRect();
    card.innerHTML = tradeFitPreview(entry);
    card.hidden = false;
    const left = entry.side === 0 ? rect.right - box.left + 16 : rect.left - box.left - 16 - card.offsetWidth;
    const top = rect.top - box.top + (rect.height - card.offsetHeight) / 2;
    card.style.left = Math.max(0, Math.min(left, box.width - card.offsetWidth)) + "px";
    card.style.top = Math.max(0, Math.min(top, box.height - card.offsetHeight)) + "px";
  };
  page.addEventListener("scroll", hide, true);
  for (const input of page.querySelectorAll('[data-asset-kind="player"][data-asset-side]')) {
    const entry = options.entries.get(input.dataset.assetId);
    const row = input.closest("tr");
    if (!row || !entry || input.disabled) continue;
    const {preview, partners, remove} = entry;
    const match = !remove && options.singles > 0 && preview.fits;
    if (match || (partners.length && options.pairMarks)) row.dataset.salaryFit = match ? "$" : "2";
    const detail = partners.length ? `Salary fits with ${partners.map(p => p.name).join(" or ")}` : preview.text;
    input.setAttribute("aria-description", detail);
    // A click redraws the picker under the pointer. Wait for motion so we
    // don't immediately preview undoing the choice the GM just made.
    let over = false;
    row.addEventListener("pointermove", event => {
      if (over || event.pointerType === "touch") return;
      over = true;
      hide();
      timer = setTimeout(() => show(row, entry), 280);
    });
    row.addEventListener("pointerleave", () => { over = false; hide(); });
    input.addEventListener("focus", () => { if (input.matches(":focus-visible")) show(row, entry); });
    input.addEventListener("blur", hide);
  }
}

function renderTradeBuilder(root) {
  const body = root.querySelector("#tradeBody");
  if (!body) return;
  const userAssets = state.data.tradeUser || {};
  const partnerAssets = state.data.tradePartner || {};
  const participants = tradeWorkspaceParticipants();
  const multi = participants.length > 2;
  const current = participants.find(team => team.side === state.tradeRosterSide) || participants[0];
  const page = Math.max(0, Math.min(3, Number(state.tradeInsightPage || 0)));
  const candidate = state.tradeCandidate;
  const userId = state.home?.save?.user_team?.id;
  const partnerAnswers = (candidate?.evaluations || []).filter(row => row.perspective_team_id !== userId && teamLabel(row.perspective_team_id) !== userTeam());
  const canApply = candidate?.legality?.status === "legal" && partnerAnswers.length > 0 && partnerAnswers.every(row => row.accepted);
  const empty = !participants.some(row => row.selected.length);
  const hasPicks = participants.some(row => row.selected.some(asset => asset.kind !== "player")) || (state.tradePickRules || []).length;
  const fresh = state.tradeFreshAsset || "";
  state.tradeFreshAsset = "";
  const freshVerdict = Boolean(state.tradeVerdictFresh);
  state.tradeVerdictFresh = false;
  // PASS6-NEGO: Check is private (the assistant's read); Make offer sends the deal for real (trade-offer.js).
  const read = candidate?.private_read;
  const blocked = read ? read.legal === false : candidate?.legality?.status === "illegal";
  // PASS61-DESK: a conversation open here (trade-offer.js) holds the right column: the thread, their first offer and
  // every move, with the deal in the tiles to change; two teams or more. It ends here when its team leaves the deal.
  const nego = globalThis.TradeOffer?.active?.() || null;
  if (!nego && state.tradeNego?.save === state.currentSave && state.tradeTab === "builder") state.tradeNego = null;
  // Three steps (user, 2026-11-26): "the checkbox list of assets and the page showing the assets that have been
  // selected should be separate, and then the what-it-does section is still separate from that". state.tradeView:
  // "pick" (both teams' lists), "deal" (what each side gives, the salary check, the other side's answer) and
  // "effect" (what the trade would mean for a team, in sections).
  if (!["pick", "deal", "effect"].includes(state.tradeView)) state.tradeView = empty && !nego ? "pick" : "deal";
  const view = empty && !nego ? "pick" : state.tradeView;
  const strip = participants.map(row => `<button type="button" class="tr-strip-side${row.side === current.side ? " is-current" : ""}" data-trade-roster-side="${escapeAttr(row.side)}">${teamLogoSrc(row.team) ? `<img src="${escapeAttr(teamLogoSrc(row.team))}" alt="" />` : ""}<strong>${escapeHtml(row.team)}</strong><span>${row.selected.length ? row.selected.map(asset => escapeHtml(asset.kind === "player" ? (asset.name || "").split(" ").slice(-1)[0] : tradePickText(asset).short)).join(", ") : "nothing yet"}</span></button>`).join('<i aria-hidden="true">⇄</i>');
  const step = (target, number, label) => `<button type="button" data-trade-view="${target}" ${view === target ? 'aria-current="step"' : ""} ${target !== "pick" && empty && !(nego && target === "deal") ? "disabled" : ""}><i>${number}</i>${label}</button>`;
  const fit = view === "pick" ? tradeSalaryOptions(participants) : null;
  const counts = participants.map(row => `<span><b>${escapeHtml(row.team)}</b> ${row.selected.length ? `gives ${row.selected.length}` : "nothing yet"}</span>`).join("");
  // The deal page gets the game's "show for each player" toggles (UI notes Dec 9, night), shared with the offers pop-up.
  const onward = view === "pick" ? `<span class="tr-steps-count">${fit ? tradeFitSummary(fit, participants) : counts}</span><button type="button" class="tr-button is-primary" data-trade-view="deal" ${empty && !nego ? "disabled" : ""}>The deal ›</button>`
    : view === "deal" && typeof offerViewsBar === "function" ? offerViewsBar() : "";
  const steps = `<nav class="tr-steps" aria-label="Trade steps">${step("pick", 1, "Pick assets")}${step("deal", 2, "The deal")}${step("effect", 3, "What it does")}<span class="tr-steps-onward">${onward}</span></nav>`;
  // Two teams: both lists side by side. More teams: one list at a time, chosen from the strip.
  const lists = multi
    ? `<div class="tr-pick-bar"><div class="tr-strip">${strip}</div></div>${assetColumn(`${current.team} gives`, current.payload, current.side, current.team)}`
    : participants.map(row => assetColumn(`${row.team} gives`, row.payload, row.side, row.team, row.side === "to" ? {tabs: tradePartnerPicker(row.team, row.payload)} : {})).join("");
  body.innerHTML = view === "pick" ? `
    <div class="trade-builder-layout tr-builder tr-page-pick${multi ? " is-multi" : ""}">
      ${steps}
      <div class="tr-pick-body" style="--tr-lists:${multi ? 1 : participants.length}">${lists}</div>
      ${tradePickTermsPopover()}
    </div>` : view === "deal" ? `
    <div class="trade-builder-layout tr-builder tr-page-deal${multi ? " is-multi" : ""}">
      ${steps}
      <div class="tr-deal-body">
        <section class="tr-stage" style="--tr-sides:${participants.length}">
          ${participants.map(row => tradeDealSide(row, participants, fresh)).join("")}
        </section>
        <aside class="tr-verdict${freshVerdict ? " is-fresh" : ""}${nego ? " tn-aside" : ""}" aria-label="${nego ? escapeAttr(`Talks with ${nego.partner}`) : "The other side's answer"}">
          ${nego ? globalThis.TradeOffer.panel(nego) : `<div id="tradeRead">${tradeReadout(candidate)}</div>
          <div class="tr-verdict-actions">
            <label class="trade-final-toggle" title="A final offer gets a yes or no, never a counter-offer."><input type="checkbox" id="tradeFinalOffer" ${state.tradeFinalOffer ? "checked" : ""}> Final offer</label>
            <button type="button" id="evaluateTrade" class="tr-text-button" title="Your assistant's read. Nothing is sent." ${tradePickRuleErrors().length || empty ? "disabled" : ""}>Check</button>
            ${canApply && !read ? "" : `<button type="button" class="tr-button is-primary" data-make-offer title="Send this deal to ${escapeAttr(multi ? "every team" : state.tradePartner)}. They answer for real and remember it." ${tradePickRuleErrors().length || empty || blocked ? "disabled" : ""}>Make offer</button>`}
          </div>`}
        </aside>
      </div>
      ${tradePickTermsPopover()}
    </div>` : `
    <div class="trade-builder-layout tr-builder tr-page-effect${multi ? " is-multi" : ""}">
      ${steps}
      ${tradeEffectPage(participants, candidate, multi)}
      ${tradePickTermsPopover()}
    </div>`;
  wireTradePickTermsPopover(body);
  tradeFitAfterRender(body, view);
  tradeLockerAfterRender(body, view);
  body.querySelectorAll("[data-trade-view]").forEach(button => button.addEventListener("click", () => { state.tradeView = button.dataset.tradeView; if (state.tradeView === "effect") state.tradePayrollPlayed = false; renderTradeRoom(); }));
  body.querySelector("[data-trade-payroll-replay]")?.addEventListener("click", () => {
    const section = body.querySelector(".tr-payroll");
    section.classList.remove("is-playing", "is-settled");
    void section.offsetWidth;
    section.classList.add("is-playing");
  });
  if (view === "effect" && !state.tradePayrollPlayed) state.tradePayrollPlayed = true;
  body.querySelectorAll("[data-trade-roster-side]").forEach(button => button.addEventListener("click", () => { state.tradeRosterSide = button.dataset.tradeRosterSide; state.tradeView = "pick"; renderTradeRoom(); }));
  body.querySelectorAll("[data-trade-remove-team]").forEach(button => button.addEventListener("click", () => removeTradeParticipant(button.dataset.tradeRemoveTeam)));
  body.querySelectorAll("[data-trade-page]").forEach(button => button.addEventListener("click", () => { state.tradeInsightPage = Number(button.dataset.tradePage); renderTradeRoom(); }));
  const handle = task => Promise.resolve(task).catch(error => showToast(error.message || String(error), true));
  body.querySelector("#tradePartner")?.addEventListener("change", event => handle(setTradeWorkspaceTeam(event.target.value)));
  body.querySelectorAll("[data-trade-team-step]").forEach(button => button.addEventListener("click", () => handle(stepTradeWorkspaceTeam(Number(button.dataset.tradeTeamStep)))));
  body.querySelectorAll("[data-trade-identity-team]").forEach(button => button.addEventListener("click", () => { state.tradeIdentityTeam = button.dataset.tradeIdentityTeam; renderTradeRoom(); }));
  body.querySelector("[data-trade-identity-retry]")?.addEventListener("click", () => loadTradeIdentity(true));
  if (view === "effect") {
    loadTradeIdentity().catch(error => showToast(error.message, true));
    loadTradeImpact().catch(error => showToast(error.message, true));
  }
  body.querySelectorAll("[data-trade-effect-tab]").forEach(button => button.addEventListener("click", () => { state.tradeEffectTab = button.dataset.tradeEffectTab; if (state.tradeEffectTab === "money") state.tradePayrollPlayed = false; renderTradeRoom(); }));
  // The pair of maps is drawn at its own size and enlarged as one piece to the width it is given.
  const maps = body.querySelector(".trade-identity-fade .trade-identity-comparison");
  if (maps) {
    maps.style.zoom = "";
    const room = maps.parentElement.clientWidth, own = maps.offsetWidth;
    const page = body.querySelector(".tr-effect-body");
    const tall = page ? page.getBoundingClientRect().bottom - maps.getBoundingClientRect().top - 12 : Infinity;
    if (room > 0 && own > 0) maps.style.zoom = String(Math.max(.7, Math.min(2.2, room / own * .95, tall / Math.max(1, maps.offsetHeight))));
  }
  body.querySelector("[data-trade-impact-retry]")?.addEventListener("click", () => loadTradeImpact(true).catch(error => showToast(error.message, true)));
  body.querySelectorAll("[data-trade-fade]").forEach(button => button.addEventListener("click", () => {
    state.tradeFade = button.dataset.tradeFade;
    const box = body.querySelector(".trade-identity-fade");
    if (box) box.dataset.fade = state.tradeFade;
    body.querySelectorAll("[data-trade-fade]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
  }));
  if (fit) wireTradeSalaryOptions(body, fit);
  wireTradeAssetControls(body);
  body.querySelector("#tradeFinalOffer")?.addEventListener("change", event => { state.tradeFinalOffer = Boolean(event.target.checked); });
  body.querySelector("#evaluateTrade")?.addEventListener("click", () => evaluateBuiltTrade().catch(error => showToast(error.message || String(error), true)));
  body.querySelector("#applyBuiltTrade")?.addEventListener("click", () => applyCandidate(state.tradeCandidate, "builder").catch(error => showToast(error.message || String(error), true)));
  body.querySelector("#acceptCounterTrade")?.addEventListener("click", () => applyCandidate(state.tradeCandidate?.counter_offer, "counter").catch(error => showToast(error.message || String(error), true)));
  body.querySelector("#editCounterTrade")?.addEventListener("click", () => editCounterOffer());
  globalThis.TradeOffer?.wire?.(body);
  body.querySelector("#declineCounterTrade")?.addEventListener("click", () => { state.tradeCandidate = {...state.tradeCandidate, counter_offer: null}; state.tradeCounterChain = null; showToast("Counter-offer declined"); tradeResponseEffect("declined"); renderTradeRoom(); });
  body.querySelectorAll("[data-trade-team-roster]").forEach((button) => button.addEventListener("click", () => openTeamRosterCard(button.dataset.tradeTeamRoster)));
  wireDashboardPlayerCards(body);
  globalThis.TradeHelp?.afterBuilder?.(body, {view, multi, candidate});  // PASS2-1213: Find pick years, Send elsewhere
  globalThis.TradePocket?.afterBuilder?.(body, {view, multi, candidate, empty});  // PASS6-PLAN: Pocket, a restored deal
  globalThis.TradeFresh?.afterBuilder?.(body, {view, empty});  // PASS61-STALE: what a move took out of this deal
}

// The trade partner's picker (previous / logo / select / next): in the deal's side header, and at the head of the
// partner's list on the deal page.
function tradePartnerPicker(team, payload = {}) {
  const record = payload.record || {};
  const recordText = `${Number(record.wins || 0)}-${Number(record.losses || 0)}`;
  const logo = teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : "";
  return `<div class="trade-partner-navigation tr-partner-picker">
      <button type="button" class="tr-step" data-trade-team-step="-1" aria-label="Previous trade partner">‹</button>
      <button type="button" class="tr-side-team" data-trade-team-roster="${escapeAttr(team)}" title="${escapeAttr(`${team} roster · ${recordText}`)}">${logo}</button>
      <label class="trade-partner-field" for="tradePartner"><span class="sr-only">Trade partner</span><select id="tradePartner">${state.teams.filter(item => item.abbrev !== userTeam() && !(state.tradeAdditionalTeams || []).includes(item.abbrev)).map(item => `<option value="${escapeAttr(item.abbrev)}" ${item.abbrev === state.tradePartner ? "selected" : ""}>${escapeHtml(item.abbrev)}</option>`).join("")}</select></label>
      <button type="button" class="tr-step" data-trade-team-step="1" aria-label="Next trade partner">›</button>
      <strong class="tr-picker-verb">gives</strong>
    </div>`;
}

// ---- "What it does": one page for what the trade would mean for a team (user, 2026-11-26). Everything on it is
// computed by the game: the team ratings and the coach's minutes come from the trade_team_impact action
// (team_identity_report and team_rotation_projection on the roster as it would be); the payroll and the values are
// the ones the deal page uses. The game has no forecast of four factors or of morale after a trade, so neither is
// shown here.
const TRADE_EFFECT_RATINGS = [
  ["overall", "Overall", true], ["offense", "Offense", true], ["defense", "Defense", true], ["depth", "Depth", true],
  ["spacing", "Spacing"], ["creation", "Shot creation"], ["playmaking", "Playmaking"], ["rim_pressure", "Rim pressure"],
  ["rebounding", "Rebounding"], ["rim_protection", "Rim protection"], ["on_ball_defense", "On-ball defense"],
  ["team_defense", "Team defense"], ["athleticism", "Athleticism"],
];

function tradeImpactRequest(participants = tradeWorkspaceParticipants()) {
  const legs = new Map();
  for (const row of participants) for (const asset of row.selected) {
    if (asset.kind !== "player") continue;
    const to = tradeAssetDestination(row.team, asset, participants);
    if (!legs.has(to)) legs.set(to, []);
    legs.get(to).push(String(asset.id));
  }
  return {teams: participants.map(row => row.team), moves: [...legs].map(([to_team, player_ids]) => ({to_team, player_ids: player_ids.sort()}))};
}

async function loadTradeImpact(force = false) {
  const request = tradeImpactRequest();
  const key = JSON.stringify([state.currentSave, state.home?.save?.current_date, request]);
  if (!force && state.tradeImpact?.key === key) return;
  const impact = {key, status: "loading", data: null, error: ""};
  state.tradeImpact = impact;
  const save = state.currentSave;
  try {
    impact.data = await action("trade_team_impact", {...savePayload(), ...request});
    impact.status = "ready";
  } catch (error) {
    impact.status = "error";
    impact.error = error.message || "The change could not be worked out.";
  }
  if (state.tradeImpact === impact && save === state.currentSave && state.modal?.kind === "tradeRoom" && state.tradeView === "effect") renderTradeRoom();
}

// The team's ratings before and after, as rows {id, label, main, before, after, change, rankBefore, rankAfter, moved},
// and the coach's minutes that change; null while the game is still working it out.
function tradeEffectData(team) {
  const impact = state.tradeImpact;
  const key = JSON.stringify([state.currentSave, state.home?.save?.current_date, tradeImpactRequest()]);
  if (!impact || impact.key !== key || impact.status === "loading") return {wait: `<p class="tr-effect-wait" role="status">Working out the change…</p>`};
  if (impact.status === "error") return {wait: `<p class="tr-effect-wait" role="status">${escapeHtml(impact.error)} <button type="button" class="tr-text-button" data-trade-impact-retry>Try again</button></p>`};
  const row = (impact.data?.teams || []).find(item => item.abbrev === team);
  if (!row) return {wait: `<p class="tr-effect-wait">No ratings for ${escapeHtml(team)}.</p>`};
  const ratings = TRADE_EFFECT_RATINGS.map(([id, label, main]) => {
    // The four headline ratings are shown on the shared 25-99 team scale (team-rating.js); the rest stay as the engine has them.
    const shown = (value) => main ? TeamRating.display(value) : Number(value);
    const before = shown(row.before.metrics?.[id]), after = shown(row.after.metrics?.[id]);
    if (!Number.isFinite(before) || !Number.isFinite(after)) return null;
    const rankBefore = Number(row.before.ranks?.[id]) || 0, rankAfter = Number(row.after.ranks?.[id]) || 0;
    return {id, label, main: Boolean(main), before, after, change: Math.round((after - before) * 10) / 10, rankBefore, rankAfter, moved: rankAfter && rankBefore ? rankBefore - rankAfter : 0};
  }).filter(Boolean);
  const moved = new Set(impact.data.moved_player_ids || []);
  const minutes = (row.minutes || []).map(item => ({...item, change: Number(item.after || 0) - Number(item.before || 0), traded: moved.has(item.player_id)}))
    .filter(item => Math.abs(item.change) >= 0.5).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  return {ratings, minutes, count: Number(impact.data.league_team_count || 30)};
}

// "What it does" › The team: the four headline ratings large, then every other rating and who plays.
function tradeEffectTeam(team) {
  const data = tradeEffectData(team);
  // Fit with the user's own team (teammate chips), a quiet block under the headline ratings.
  const fit = team === userTeam() ? `<div class="tr-fit-slot" data-trade-fit-slot="section">${tradeFitSectionHtml()}</div>` : "";
  if (data.wait) return `<div class="tr-effect-team">${data.wait}${fit}</div>`;
  const ordinal = (n) => { const ends = ["th", "st", "nd", "rd"], v = n % 100; return n + (ends[(v - 20) % 10] || ends[v] || ends[0]); };
  const tone = (value) => value > 0 ? " is-up" : value < 0 ? " is-down" : "";
  const signed = (value, digits = 1) => value ? `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}` : "–";
  const rank = (item) => item.rankBefore ? `${ordinal(item.rankBefore)}${item.moved ? ` <i aria-hidden="true">→</i> ${ordinal(item.rankAfter)}` : ""}` : "";
  const heroes = data.ratings.filter(item => item.main).map(item => `<div class="tr-effect-hero">
      <small>${item.label}</small>
      <span class="tr-effect-hero-figure"><em>${item.before.toFixed(1)}</em><i aria-hidden="true">→</i><b>${item.after.toFixed(1)}</b></span>
      <span class="tr-effect-hero-foot"><b class="tr-effect-change${tone(item.change)}">${signed(item.change)}</b><span class="tr-effect-rank${tone(item.moved)}" title="League rank of ${data.count}">${rank(item)}</span></span>
    </div>`).join("");
  // Beside each rating, where it sits now (the tick) and after the trade (the bar), on the scale the ratings share.
  const low = 40, high = 85;
  const place = (value) => Math.max(0, Math.min(100, (value - low) / (high - low) * 100)).toFixed(1);
  const bar = (item) => `<td class="tr-effect-bar${tone(item.change)}" aria-hidden="true"><i><u style="width:${place(item.after)}%"></u><s style="left:${place(item.before)}%"></s></i></td>`;
  const rest = data.ratings.filter(item => !item.main).map(item => `<tr><th scope="row">${item.label}</th>${bar(item)}<td>${item.before.toFixed(1)}</td><td><b>${item.after.toFixed(1)}</b></td>
      <td class="tr-effect-change${tone(item.change)}">${signed(item.change)}</td><td class="tr-effect-rank${tone(item.moved)}" title="League rank of ${data.count}">${rank(item)}</td></tr>`).join("");
  const minuteBar = (item) => `<td class="tr-effect-bar${tone(item.change)}" aria-hidden="true"><i><u style="width:${Math.min(100, Number(item.after || 0) / 40 * 100).toFixed(1)}%"></u><s style="left:${Math.min(100, Number(item.before || 0) / 40 * 100).toFixed(1)}%"></s></i></td>`;
  const minuteRows = data.minutes.slice(0, 12).map(item => `<tr><th scope="row">${escapeHtml(item.name || "")}${item.traded ? `<small>${item.after == null ? "leaves" : "arrives"}</small>` : ""}</th>${minuteBar(item)}<td>${item.before == null ? "–" : Number(item.before).toFixed(0)}</td><td><b>${item.after == null ? "–" : Number(item.after).toFixed(0)}</b></td>
      <td class="tr-effect-change${tone(item.change)}">${signed(item.change, 0)}</td></tr>`).join("");
  return `<div class="tr-effect-team">
      <div class="tr-effect-heroes">${heroes}</div>
      ${fit}
      <section><h4>Every rating</h4>
        <table class="tr-effect-table" data-no-sort aria-label="${escapeAttr(team)} team ratings before and after the trade"><thead><tr><th scope="col">Rating</th><th scope="col" aria-hidden="true"></th><th scope="col">Now</th><th scope="col">After</th><th scope="col">Change</th><th scope="col">League rank</th></tr></thead><tbody>${rest}</tbody></table></section>
      <section><h4 title="Minutes a game as the next game would play them, now and with the new roster. Today's injuries count here; the fit map uses everyone available.">Who plays</h4>
        ${minuteRows ? `<table class="tr-effect-table tr-effect-minutes" data-no-sort aria-label="Minutes a game before and after the trade"><thead><tr><th scope="col">Player</th><th scope="col" aria-hidden="true"></th><th scope="col">Now</th><th scope="col">After</th><th scope="col">Change</th></tr></thead><tbody>${minuteRows}</tbody></table>` : `<p class="tr-effect-wait">Nobody's minutes change.</p>`}</section>
    </div>`;
}

// "What it does" › The money: the team's payroll over four seasons, each team's salary check, and the values.
function tradeEffectMoney(participants, viewed, candidate, multi) {
  const value = multi ? tradeMultiValuePreview(participants) : `<div class="trade-team-decisions">${(candidate?.evaluations || []).map(tradeEvaluationPanel).join("")}</div>${tradeSegmentedValueBoard(candidate, state.selectedFrom, state.selectedTo, userTeam(), state.tradePartner)}`;
  const checks = participants.map(row => `<div class="tr-effect-check"><strong>${teamLogoSrc(row.team) ? `<img src="${escapeAttr(teamLogoSrc(row.team))}" alt="" />` : ""}${escapeHtml(row.team)}</strong>${tradeSalaryGauge(tradeSalaryFlow(row.team, row.payload, row.selected, tradeReceivedAssets(row.team, participants)), {bars: false})}</div>`).join("");
  return `<div class="tr-effect-money">
      <section class="tr-lower-body" data-trade-page-body="0">${tradePayrollAnimation(participants, viewed.team)}</section>
      <section class="tr-effect-money-side">
        <h4>Salary check</h4><div class="tr-effect-checks">${checks}</div>
        <h4>Value</h4><div class="tr-effect-value tr-lower-body" data-trade-page-body="1"><div class="tr-value-page">${value}</div></div>
      </section>
    </div>`;
}

function tradeEffectPage(participants, candidate, multi) {
  const context = tradeIdentityContext();
  const viewed = participants.find(row => row.side === context.side) || participants[0];
  const tab = ["team", "court", "money"].includes(state.tradeEffectTab) ? state.tradeEffectTab : "team";
  const names = (row) => row.selected.length ? row.selected.map(asset => escapeHtml(asset.kind === "player" ? asset.name || "" : tradePickText(asset).short)).join(", ") : "nothing";
  const teams = `<div class="tr-effect-teams" role="tablist" aria-label="Whose team">${participants.map(row => `<button type="button" role="tab" data-trade-identity-team="${escapeAttr(row.side)}" aria-selected="${row.side === viewed.side}">${teamLogoSrc(row.team) ? `<img src="${escapeAttr(teamLogoSrc(row.team))}" alt="" />` : ""}<span>${escapeHtml(row.team)}</span></button>`).join("")}</div>`;
  const tabs = `<div class="tr-effect-tabs" role="tablist" aria-label="What it does">${[["team", "The team"], ["court", "On the court"], ["money", "The money"]].map(([id, label]) => `<button type="button" role="tab" data-trade-effect-tab="${id}" aria-selected="${tab === id}">${label}</button>`).join("")}</div>`;
  const summary = participants.map(row => `<span><b>${escapeHtml(row.team)}</b> gives ${names(row)}</span>`).join('<i aria-hidden="true">⇄</i>');
  const section = tab === "team" ? tradeEffectTeam(viewed.team)
    : tab === "court" ? `<div class="tr-effect-court tr-lower-body" data-trade-page-body="3"><div class="tr-identity-page">${tradeIdentityPage({openMinutes: true})}</div></div>`
    : tradeEffectMoney(participants, viewed, candidate, multi);
  return `<header class="tr-effect-head">${teams}${tabs}<p class="tr-effect-summary">${summary}</p></header>
    <div class="tr-effect-body" data-effect-tab="${tab}">${section}</div>`;
}

function tradePickParticipants() {
  if (state.tradeTab !== 'finder') return tradeWorkspaceParticipants().map(row=>({...row,receiverFor:asset=>tradeAssetDestination(row.team,asset)}));
  const target=state.tradeFinderTargetTeam, owner=target || userTeam(), other=target?userTeam():state.tradeFinderScope;
  const payload=state.data[target?'tradePartner':'tradeUser'] || {};
  const otherPayload=target?state.data.tradeUser:state.data.tradeRuleCounterparty?.team===other?state.data.tradeRuleCounterparty?.payload:other===state.tradePartner?state.data.tradePartner:{};
  return [{team:owner,payload,selected:target?state.selectedTo:state.selectedFrom,recipient:other},
    ...(other?[{team:other,payload:otherPayload || {},selected:[],recipient:owner}]:[])];
}

// Round 10: a pick's conditions (protection or swap right) are set in a pop-up that opens when the pick is added from
// the asset list, or from the pick's "Conditions" link in the deal, instead of a Draft Terms bar under the deal.
function tradePickRulePrefix(pickId) { return `pick-${String(pickId).replace(/[^A-Za-z0-9_]/g, "_")}-`; }
function tradePickRuleSummary(pickId) {
  const rule = (state.tradePickRules || []).find(row => row.pick_id === pickId && row.enabled !== false);
  if (!rule) return "";
  return rule.type === "protected_pick" ? `Protected #${rule.from}–${rule.through}` : rule.type === "pick_swap" ? "Swap right" : "";
}
function tradePickTermsPopover() {
  const pickId = state.tradePickTermsFor;
  if (!pickId || (state.tradeTab === "finder" && !globalThis.TradeDesk?.on?.()) || !globalThis.TradePickTerms) return "";
  const rows = tradePickParticipants();
  const owner = rows.find(row => (row.selected || []).some(asset => asset.kind === "pick" && asset.id === pickId));
  const pick = owner?.selected.find(asset => asset.id === pickId);
  if (!pick || !TradePickTerms.eligible(pick)) { state.tradePickTermsFor = ""; return ""; }
  const only = rows.map(row => ({...row, selected: (row.selected || []).filter(asset => asset.kind === "pick" && asset.id === pickId)}));
  const rules = (state.tradePickRules || []).filter(rule => rule.pick_id === pickId);
  const title = typeof tradePickText === "function" ? tradePickText(pick).short : pick.label || pickId;
  const editor = rules.length ? TradePickTerms.markup(only, rules) : "";
  const swaps = TradePickTerms.swapsFor ? TradePickTerms.swapsFor(pickId, only) : {choices: [true], text: ""};
  return `<div class="tr-terms-pop" role="dialog" aria-label="Conditions for ${escapeAttr(title)}"><div class="tr-terms-card">
    <header><strong>Conditions for ${escapeHtml(title)}</strong><span>${escapeHtml(owner.team)} gives this pick</span></header>
    ${editor || `<p class="tr-terms-none">No conditions: the pick conveys as it is.</p>`}
    <footer>${rules.length ? "" : `<button type="button" class="tr-text-button" data-pick-terms-add="protected_pick">Add protection</button>${swaps.choices.length ? `<button type="button" class="tr-text-button" data-pick-terms-add="pick_swap">Add a swap right</button>` : `<span class="tr-terms-noswap">${escapeHtml(swaps.text)}</span>`}`}<button type="button" class="tr-button is-primary" data-pick-terms-close>Done</button></footer>
  </div></div>`;
}
function wireTradePickTermsPopover(body) {
  const pickId = state.tradePickTermsFor;
  body.querySelectorAll("[data-pick-terms-open]").forEach(button => button.addEventListener("click", event => {
    event.stopPropagation();
    state.tradePickTermsFor = button.dataset.pickTermsOpen;
    renderTradeRoom();
  }));
  body.querySelector("[data-pick-terms-close]")?.addEventListener("click", () => { state.tradePickTermsFor = ""; renderTradeRoom(); });
  body.querySelector(".tr-terms-pop")?.addEventListener("click", event => { if (event.target.classList.contains("tr-terms-pop")) { state.tradePickTermsFor = ""; renderTradeRoom(); } });
  body.querySelectorAll("[data-pick-terms-add]").forEach(button => button.addEventListener("click", () => {
    const owner = tradePickParticipants().find(row => (row.selected || []).some(asset => asset.id === pickId));
    const pick = owner?.selected.find(asset => asset.id === pickId);
    if (!pick) return;
    const low = Number(pick.round) === 1 ? 1 : 31;
    const type = button.dataset.pickTermsAdd;
    state.tradePickRules = [...(state.tradePickRules || []).filter(rule => rule.pick_id !== pickId), type === "pick_swap"
      ? {key: `${tradePickRulePrefix(pickId)}1`, pick_id: pickId, type, other_pick_id: "", benefit: "better", enabled: true}
      : {key: `${tradePickRulePrefix(pickId)}1`, pick_id: pickId, type, from: low, through: low + 3, fallback_pick_ids: [], enabled: true}];
    state.tradeCandidate = null;
    renderTradeRoom();
  }));
}

function tradePickTermsMarkup() { return globalThis.TradePickTerms?.markup(tradePickParticipants(),state.tradePickRules || []) || ''; }
function tradePickRuleErrors() { return globalThis.TradePickTerms?.errors(state.tradePickRules || [],tradePickParticipants()) || []; }
function tradePickRulesRequest() { return globalThis.TradePickTerms?.request(state.tradePickRules || []) || []; }
function pruneTradePickRules() {
  if (globalThis.TradePickTerms) state.tradePickRules=TradePickTerms.prune(state.tradePickRules || [],tradePickParticipants());
}
function wireTradePickTerms(root) {
  globalThis.TradePickTerms?.wire(root,tradePickParticipants(),state.tradePickRules || [],(rules,focus)=>{
    state.tradePickRules=rules;
    state.tradeCandidate=null;
    state.tradeResults=[];
    state.tradeSearchCompleted=false;
    renderTradeRoom();
    if (focus) {
      const control=focus.add?els.modalRoot.querySelector('[data-pick-add]'):[...els.modalRoot.querySelectorAll('[data-pick-key]')].find(n=>n.dataset.pickKey===focus.key && n.dataset.pickField===focus.field);
      control?.focus({preventScroll:true});
    }
    loadTradeRuleCounterparty().catch(error=>showToast(error.message,true));
  });
}

async function loadTradeRuleCounterparty() {
  const team=state.tradeFinderScope, save=state.currentSave;
  if (state.tradeTab!=='finder' || state.tradeFinderTargetTeam || !team || state.data.tradeRuleCounterparty?.team===team) return;
  const payload=await action('team_assets',{...savePayload(),team});
  if (save!==state.currentSave || team!==state.tradeFinderScope || state.tradeTab!=='finder') return;
  state.data.tradeRuleCounterparty={team,payload};
  renderTradeRoom();
}

function tradeWorkspaceParticipants() {
  return [
    {team:userTeam(),side:"from",payload:state.data.tradeUser || {},selected:state.selectedFrom},
    {team:state.tradePartner,side:"to",payload:state.data.tradePartner || {},selected:state.selectedTo},
    ...(state.tradeAdditionalTeams || []).map(team => ({team,side:`extra:${team}`,payload:state.data.tradeAdditionalAssets?.[team] || {},selected:state.tradeExtraSelections?.[team] || []})),
  ];
}

function tradeRouteKey(owner, asset) { return `${owner}:${asset.kind}:${asset.id}`; }

function tradeAssetDestination(owner, asset, participants = tradeWorkspaceParticipants()) {
  const destination = state.tradeAssetRoutes?.[tradeRouteKey(owner,asset)];
  const others = participants.filter(row => row.team !== owner);
  if (others.some(row => row.team === destination)) return destination;
  const normal = owner === userTeam() ? state.tradePartner : userTeam();
  return others.find(row => row.team === normal)?.team || others[0]?.team || "";
}

function tradeReceivedAssets(team, participants = tradeWorkspaceParticipants()) {
  return participants.flatMap(sender => sender.team === team ? [] : sender.selected.filter(asset => tradeAssetDestination(sender.team,asset,participants) === team));
}

function tradeSidePayload(side) {
  if (side === "from") return state.data.tradeUser || {};
  if (side === "to") return state.data.tradePartner || {};
  return state.data.tradeAdditionalAssets?.[String(side).replace(/^extra:/,"")] || {};
}

async function addTradeParticipant(team) {
  if (!team || !state.teams.some(row => row.abbrev === team)) return;
  if (tradeWorkspaceParticipants().some(row => row.team === team)) return showToast("That team is already in this trade.",true);
  if ((state.tradeAdditionalTeams || []).length >= 4) return showToast("A trade can include at most six teams.", true);
  const save = state.currentSave;
  const payload = await action("team_assets", {...savePayload(),team});
  if (save !== state.currentSave || state.tradeTab !== "builder" || (state.tradeAdditionalTeams || []).length >= 4 || tradeWorkspaceParticipants().some(row => row.team === team)) return;
  state.tradeAdditionalTeams ||= [];
  state.tradeAdditionalTeams.push(team);
  state.tradeExtraSelections ||= {};
  state.tradeExtraSelections[team] = [];
  state.data.tradeAdditionalAssets ||= {};
  state.data.tradeAdditionalAssets[team] = payload;
  state.tradeRosterSide = `extra:${team}`;
  state.tradeCandidate = null;
  state.tradeIdentityPreview = null;
  renderTradeRoom();
}

function removeTradeParticipant(team) {
  if (!(state.tradeAdditionalTeams || []).includes(team)) return;
  let resetDestination = false;
  state.tradeAdditionalTeams = (state.tradeAdditionalTeams || []).filter(item => item !== team);
  if (state.tradeExtraSelections) delete state.tradeExtraSelections[team];
  for (const [key,destination] of Object.entries(state.tradeAssetRoutes || {})) {
    if (destination === team) resetDestination = true;
    if (key.startsWith(`${team}:`) || destination === team) delete state.tradeAssetRoutes[key];
  }
  if (state.tradeRosterSide === `extra:${team}`) state.tradeRosterSide = "from";
  pruneTradePickRules();
  state.tradeCandidate = null;
  state.tradeIdentityPreview = null;
  renderTradeRoom();
  if (resetDestination) showToast(`${team} removed; affected destinations reset.`);
}

function tradeMultiValuePreview(participants) {
  const totals = participants.map(row => ({...row,receives:tradeReceivedAssets(row.team,participants)}));
  const maximum = Math.max(1,...totals.flatMap(row => [selectedTradeValue(row.selected),selectedTradeValue(row.receives)]));
  return `<div class="trade-team-decisions">${(state.tradeCandidate?.evaluations || []).map(tradeEvaluationPanel).join("")}</div><section class="trade-multi-value"><header>Listed asset values</header>${totals.map(row => {
    const sent=selectedTradeValue(row.selected),received=selectedTradeValue(row.receives),delta=received-sent;
    return `<section><h4>${escapeHtml(row.team)}</h4><div class="trade-multi-value-flow"><span>Sends ${sent.toFixed(1)}</span><i aria-label="Outgoing listed value"><b style="width:${sent/maximum*100}%"></b></i><span>Receives ${received.toFixed(1)}</span><i class="receives" aria-label="Incoming listed value"><b style="width:${received/maximum*100}%"></b></i><strong>${delta>=0?"+":""}${delta.toFixed(1)} listed value change</strong></div></section>`;
  }).join("")}</section>`;
}

function tradeTeamHeading(team, payload) {
  const record = payload.record || {};
  const wins = Number(record.wins || 0);
  const losses = Number(record.losses || 0);
  return `<button type="button" class="approved-trade-team" data-trade-team-roster="${escapeAttr(team)}">${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="${escapeAttr(team)} logo" />` : ""}<span><strong>${escapeHtml(team)}</strong><small>${wins}-${losses} · ${record.conference_rank ? `#${escapeHtml(record.conference_rank)} conference` : "season record"}</small></span></button>`;
}

// Round 10: a team is always its logo with its abbreviation; a pick is its logo mark with its short name.
function tradeValueTeamMark(team) {
  const logo = teamLogoSrc(team);
  return `<span class="tr-team-mark">${logo ? `<img src="${escapeAttr(logo)}" alt="" />` : ""}<b>${escapeHtml(team)}</b></span>`;
}
function tradeValueAssetLabel(detail, source) {
  const full = detail.label || detail.id || "";
  if (source && source.kind !== "player" && typeof tradePickText === "function") {
    const glyph = typeof draftAssetGlyph === "function" ? draftAssetGlyph(source, true, true) : "";
    return `<span class="tr-value-asset is-pick" title="${escapeAttr(full)}"><span class="tr-value-face">${glyph}</span><span>${escapeHtml(tradePickText(source).short)}</span></span>`;
  }
  return `<span class="tr-value-asset" title="${escapeAttr(full)}">${escapeHtml(full)}</span>`;
}

function tradeSegmentedValueBoard(candidate, outgoing, incoming, outgoingTeam, incomingTeam) {
  const breakdown = candidate?.value_breakdown || {};
  const archived = Object.keys(breakdown).length && breakdown.version !== 2;
  const normalized = (row, fallback) => row?.asset_details?.length
    ? row.asset_details
    : fallback.map((asset) => ({
        id: asset.id,
        label: asset.label || asset.id,
        adjusted_value: Number(asset.trade_value || 0),
        components: { asset_value: Number(asset.trade_value || 0) },
      }));
  const rows = [
    [outgoingTeam, normalized(breakdown.to_team_receives, outgoing), incomingTeam, breakdown.to_team_receives],
    [incomingTeam, normalized(breakdown.from_team_receives, incoming), outgoingTeam, breakdown.from_team_receives],
  ];
  const all = rows.flatMap(([, details]) => details);
  const maximum = Math.max(1, ...all.map((asset) => Math.max(
    Object.values(asset.components || {}).filter((value) => Number(value) > 0).reduce((sum, value) => sum + Number(value), 0),
    Object.values(asset.components || {}).filter((value) => Number(value) < 0).reduce((sum, value) => sum + Math.abs(Number(value)), 0),
  )), ...rows.map(([, details]) => Math.abs(details.reduce((sum, asset) => sum + Number(asset.adjusted_value || 0), 0))));
  // Round 10: single assets are drawn against the largest single asset (not the team total), so their bars spread
  // out; the team totals have their own scale. With no negative parts anywhere, the bars use the full width.
  const partSum = (asset, sign) => Object.values(asset.components || {}).filter((value) => sign * Number(value) > 0).reduce((sum, value) => sum + Math.abs(Number(value)), 0);
  const assetMaximum = Math.max(1, ...all.map((asset) => Math.max(partSum(asset, 1), partSum(asset, -1))));
  const totalMaximum = Math.max(1, ...rows.map(([, details, , pack]) => Math.abs(pack?.total == null ? details.reduce((sum, asset) => sum + Number(asset.adjusted_value || 0), 0) : Number(pack.total))));
  const sourceAssets = new Map([...(outgoing || []), ...(incoming || [])].map((asset) => [asset.id, asset]));
  const positiveOnly = all.every((asset) => partSum(asset, -1) < 0.005);
  void maximum;
  const labels = { quality: "Quality", age_upside: "Age and growth value", contract: "Contract", scarcity: "Scarcity", playoffs: "Playoffs", health: "Health", fit: "Fit", role: "Projected role", retention: "Recent acquisition", draft_capital: "Draft capital", swap_value: "Swap value", asset_value: "Asset value" };
  const explanations = {quality:"Current on-court contribution.",age_upside:"Age curve and remaining development; older players can have a negative age adjustment even with no upside remaining.",contract:"Salary value relative to contribution, not salary in dollars.",scarcity:"How difficult this skill set is to replace.",playoffs:"Contribution expected to translate to playoff basketball.",health:"Injury risk reduces value.",fit:"Fit with this team's needs.",role:"Change from the listed value for the projected role after outgoing players leave. Fewer usable minutes can mean a large reduction; this is not a ratings penalty.",retention:"Extra cost of moving a recently acquired player.",draft_capital:"Pick value including year, projected position and protections.",swap_value:"Value of the swap right, not ownership of an extra pick."};
  // Round 7: a listed value (before the other team answers) is drawn in the asset's own colour, the one beside it in
  // the deal, never grey.
  const bar = (components, tint = "", scale = assetMaximum) => {
    const entries = Object.entries(components || {}).filter(([, value]) => Math.abs(Number(value)) >= 0.005);
    const positive = entries.filter(([, value]) => Number(value) > 0);
    const negative = entries.filter(([, value]) => Number(value) < 0).reverse();
    return `<div class="trade-value-diverging"><span class="negative-side">${negative.map(([key, value]) => `<i class="value-${escapeAttr(key)}" style="width:${clampNumber(Math.abs(Number(value)) / scale * 100, 0, 100)}%" title="${escapeAttr(`${labels[key] || rowLabel(key)} ${Number(value).toFixed(1)}`)}"></i>`).join("")}</span><b></b><span class="positive-side">${positive.map(([key, value]) => `<i class="value-${escapeAttr(key)}" style="width:${clampNumber(Number(value) / scale * 100, 0, 100)}%${tint && key === "asset_value" ? `;background:${tint}` : ""}" title="${escapeAttr(`${labels[key] || rowLabel(key)} +${Number(value).toFixed(1)}`)}"></i>`).join("")}</span></div>`;
  };
  const componentKeys = [...new Set(all.flatMap((asset) => Object.keys(asset.components || {})))];
  return `<section class="approved-trade-values${positiveOnly ? " is-positive-only" : ""}"><header>${archived ? 'Archived asset estimates' : 'Receiving-team asset values'}</header>${archived ? '<p class="trade-value-help">This saved offer uses the older chart calculation. Review it in the builder and evaluate again for corrected totals; these archived bars are not the decision ledger.</p>' : ''}<details class="trade-value-help"><summary>What changes the listed value?</summary><p>Listed value is a market reference, not OVR or dollars. These bars show value to the receiving team: right adds value, left subtracts it. Age, upside, contract and health are already included in the reference value; the colored segments explain that value, not extra bonuses. Projected role and fit depend on the destination roster. Package adjustment discounts a bundle of depth relative to a concentrated return. Strategy is separate, so this total is not an acceptance score.</p></details>${rows.map(([team, details, destination, pack]) => {
    const subtotal = details.reduce((sum, asset) => sum + Number(asset.adjusted_value || 0), 0);
    const net = pack?.total == null ? subtotal : Number(pack.total);
    const adjustment = net-subtotal;
    return `<div class="trade-value-team"><strong title="${escapeAttr(`Valued by ${destination}`)}">${tradeValueTeamMark(team)} sends</strong>${details.length ? details.map((asset, index) => `<div class="approved-value-row" title="${escapeAttr(`${asset.listed_value == null ? '' : `Listed ${Number(asset.listed_value).toFixed(1)} · `}${asset.expected_role || ''}`)}">${tradeValueAssetLabel(asset, sourceAssets.get(asset.id))}${bar(asset.components, typeof TRADE_ASSET_COLORS === "object" ? TRADE_ASSET_COLORS[index % TRADE_ASSET_COLORS.length] : "")}<em>${Number(asset.adjusted_value || 0).toFixed(1)}</em></div>`).join("") : `<div class="trade-value-empty">No assets selected</div>`}${Math.abs(adjustment)>.05 ? `<div class="approved-value-row"><span>Package adjustment</span>${bar({asset_value:adjustment}, "", totalMaximum)}<em>${adjustment.toFixed(1)}</em></div>` : ''}<div class="approved-value-row net"><span>Roster value</span>${bar({ asset_value: net }, "#9ec9ff", totalMaximum)}<em>${net.toFixed(1)}</em></div></div>`;
  }).join("")}<footer>${componentKeys.map((key) => `<span class="value-${escapeAttr(key)}" title="${escapeAttr(explanations[key] || labels[key] || rowLabel(key))}">${escapeHtml(labels[key] || rowLabel(key))}</span>`).join("")}</footer><details class="trade-value-help"><summary>Value components</summary><dl>${componentKeys.filter(key=>explanations[key]).map(key=>`<div><dt>${escapeHtml(labels[key])}</dt><dd>${escapeHtml(explanations[key])}</dd></div>`).join('')}</dl></details></section>`;
}

function tradeCapImpactRows(payload, receives, sends, seasons) {
  const salaryDelta = (season) => receives.reduce((sum, item) => sum + Number(item.salary_by_year?.[season] || 0), 0) - sends.reduce((sum, item) => sum + Number(item.salary_by_year?.[season] || 0), 0);
  const knownSalaries = [...receives,...sends].every(item => item.kind !== "player" || Object.keys(item.salary_by_year || {}).length > 0);
  return seasons.map((season) => {
    const cap = payload.cap_by_year?.[season] || {};
    const delta = knownSalaries ? salaryDelta(season) : null;
    return {
      season,
      delta,
      payroll: cap.salary_total_millions == null || delta === null ? null : Number(cap.salary_total_millions) + delta,
      players: !payload.players ? null : payload.players.length + receives.filter((item) => item.kind === "player").length - sends.filter((item) => item.kind === "player").length,
      tax: cap.tax_space_millions == null || delta === null ? null : Number(cap.tax_space_millions) - delta,
      hard: cap.hard_cap_space_millions == null || delta === null ? null : Number(cap.hard_cap_space_millions) - delta,
    };
  });
}

function tradeCapDeltaChart(rows) {
  const maxDelta = Math.max(1, ...rows.map((row) => Math.abs(Number(row.delta || 0))));
  return `<div class="trade-cap-delta-chart">${rows.map((row) => {
    const delta = Number(row.delta || 0);
    const height = clampNumber(Math.abs(delta) / maxDelta * 44, delta ? 5 : 0, 44);
    return `<div class="trade-cap-delta-year"><span>${escapeHtml(shortSeasonLabel(row.season))}</span><div class="trade-cap-delta-track"><b></b>${delta > 0 ? `<i class="salary-added" style="height:${height}%"></i>` : delta < 0 ? `<i class="space-gained" style="height:${height}%"></i>` : ""}</div><strong class="${delta > 0 ? "negative" : delta < 0 ? "positive" : ""}">${delta ? `${delta > 0 ? "+" : "−"}${money(Math.abs(delta))}` : "—"}</strong></div>`;
  }).join("")}<div class="trade-cap-delta-legend"><span class="salary-added">Added salary</span><span class="space-gained">Cap space gained</span></div></div>`;
}

function tradeCapImpactTeam(team, payload, rows) {
  return `<div class="approved-trade-cap-team"><strong>${escapeHtml(team)}</strong>${tradeCapDeltaChart(rows)}<table><thead><tr><th>Year</th><th>Payroll</th><th>Players</th><th>Tax room</th><th>Hard-cap room</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${escapeHtml(shortSeasonLabel(row.season))}</td><td>${row.payroll === null ? "—" : money(row.payroll)} <small class="${row.delta > 0 ? "negative" : row.delta < 0 ? "positive" : ""}">${row.delta ? `${row.delta > 0 ? "+" : "−"}${money(Math.abs(row.delta))}` : ""}</small></td><td>${row.players ?? "—"}</td><td class="${row.tax < 0 ? "negative" : "positive"}">${row.tax === null ? "—" : signedMoney(row.tax)}</td><td class="${row.hard < 0 ? "negative" : "positive"}">${row.hard === null ? "—" : signedMoney(row.hard)}</td></tr>`).join("")}</tbody></table></div>`;
}

function tradeFourYearImplications(userPayload, partnerPayload, outgoing, incoming, participants = null) {
  const seasons = [...new Set((participants || [{payload:userPayload},{payload:partnerPayload}]).flatMap(row => Object.keys(row.payload.cap_by_year || {})))].sort().slice(0, 4);
  const teams = participants ? participants.map(row => ({team:row.team,payload:row.payload,sends:row.selected,receives:tradeReceivedAssets(row.team,participants)})) : [
    {team:userTeam(),payload:userPayload,receives:incoming,sends:outgoing},
    {team:state.tradePartner,payload:partnerPayload,receives:outgoing,sends:incoming},
  ];
  teams.forEach(team => { team.after = tradeCapImpactRows(team.payload, team.receives, team.sends, seasons); });
  const colorPlayerIds = [...new Set(teams.flatMap(team => [...(team.payload.players || []),...team.receives.filter(asset => asset.kind === "player")].map(player => player.id)))].sort();
  const scaleMaximum = Math.max(1,...teams.flatMap(team => seasons.flatMap((season,index) => {
    const cap = team.payload.cap_by_year?.[season] || {};
    return [Number(cap.salary_total_millions || 0), Number(cap.tax_line_millions || 0), Number(cap.hard_cap_millions || 0), team.after[index].payroll || 0];
  }))) * 1.06;
  const charts = teams.map(({team,payload,receives,sends,after}) => [false,true].map(changed => {
    const removed = new Set(sends.filter(asset => asset.kind === "player").map(asset => asset.id));
    const roster = changed ? [...(payload.players || []).filter(player => !removed.has(player.id)), ...receives.filter(asset => asset.kind === "player")] : payload.players || [];
    const payroll = Object.fromEntries(seasons.map((season,index) => [season,changed ? after[index].payroll : payload.cap_by_year?.[season]?.salary_total_millions]));
    const known = seasons.length === 4 && Object.values(payroll).every(value => tradeKnownNumber(value) !== null);
    return `<section class="trade-payroll-frame"><header>${escapeHtml(team)} · ${changed ? "After" : "Before"}</header>${known ? salaryHorizonChart({seasons,rows:roster,capByYear:payload.cap_by_year || {},payrollByYear:payroll,scaleMaximum,colorPlayerIds}) : '<div class="trade-package-empty">Scheduled payroll unavailable</div>'}</section>`;
  }).join("")).join("");
  const ledger = teams.map(({team,after}) => `<section><h4>${escapeHtml(team)} after trade</h4><table><thead><tr><th>Year</th><th>Payroll</th><th>Change</th><th>Tax room</th><th>Hard-cap room</th></tr></thead><tbody>${after.map(row => `<tr><th>${escapeHtml(shortSeasonLabel(row.season))}</th><td>${row.payroll === null ? "—" : money(row.payroll)}</td><td class="${row.delta > 0 ? "negative" : "positive"}">${row.delta === null ? "—" : signedMoney(row.delta)}</td><td class="${row.tax < 0 ? "negative" : "positive"}">${row.tax === null ? "—" : signedMoney(row.tax)}</td><td class="${row.hard < 0 ? "negative" : "positive"}">${row.hard === null ? "—" : signedMoney(row.hard)}</td></tr>`).join("")}</tbody></table></section>`).join("");
  return `<section class="approved-trade-cap"><div class="trade-payroll-plots" tabindex="0" aria-label="Four-year payroll before and after trade">${charts}</div><div class="trade-payroll-ledgers">${ledger}</div></section>`;
}

// The trade's payroll change, animated (taste deck round 2: payroll always in the four-year segmented chart, and the
// change from the trade animated so you see it happen). One frame per team: its payroll today with the players it
// sends outlined, which then gives way to its payroll after the trade with the arrivals outlined. Plays once on
// opening; the Replay button plays it again. Same chart, colours and scale as the payroll window.
function tradePayrollAnimation(participants, only = "") {
  const seasons = [...new Set(participants.flatMap(row => Object.keys(row.payload?.cap_by_year || {})))].sort().slice(0, 4);
  if (seasons.length < 4) return `<div class="trade-package-empty">Scheduled payroll unavailable</div>`;
  const teams = participants.map(row => {
    const receives = tradeReceivedAssets(row.team, participants);
    return {team: row.team, payload: row.payload || {}, sends: row.selected, receives, after: tradeCapImpactRows(row.payload || {}, receives, row.selected, seasons)};
  });
  const colorPlayerIds = [...new Set(teams.flatMap(team => [...(team.payload.players || []), ...team.receives.filter(asset => asset.kind === "player")].map(player => player.id)))].sort();
  const scaleMaximum = Math.max(1, ...teams.flatMap(team => seasons.flatMap((season, index) => {
    const cap = team.payload.cap_by_year?.[season] || {};
    return [Number(cap.salary_total_millions || 0), Number(cap.tax_line_millions || 0), Number(cap.hard_cap_millions || 0), team.after[index].payroll || 0];
  }))) * 1.06;
  const frames = teams.filter(({team}) => !only || team === only).map(({team, payload, sends, receives, after}) => {
    const leaving = sends.filter(asset => asset.kind === "player").map(asset => String(asset.id));
    const arriving = receives.filter(asset => asset.kind === "player").map(asset => String(asset.id));
    const removed = new Set(leaving);
    const chart = (changed) => salaryHorizonChart({seasons, capByYear: payload.cap_by_year || {}, scaleMaximum, colorPlayerIds,
      rows: changed ? [...(payload.players || []).filter(player => !removed.has(String(player.id))), ...receives.filter(asset => asset.kind === "player")] : payload.players || [],
      payrollByYear: Object.fromEntries(seasons.map((season, index) => [season, changed ? after[index].payroll : payload.cap_by_year?.[season]?.salary_total_millions])),
      markIds: Object.fromEntries((changed ? arriving : leaving).map(id => [id, changed ? "is-arriving" : "is-leaving"]))});
    const first = after[0] || {};
    const change = first.delta === null || first.delta === undefined ? "" : `<b class="${first.delta > 0 ? "is-up" : first.delta < 0 ? "is-down" : ""}">${signedMoney(first.delta)}</b>`;
    return `<figure class="tr-payroll-frame" ${teamBrandStyle(team)}>
        <figcaption>${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : ""}<strong>${escapeHtml(team)}</strong>${change}<span class="tr-payroll-phase"><em class="is-before">Now</em><em class="is-after">After the trade</em></span></figcaption>
        <div class="tr-payroll-stage"><div class="tr-payroll-layer is-before">${chart(false)}</div><div class="tr-payroll-layer is-after">${chart(true)}</div></div>
        ${tradePayrollTable(payload, after, seasons)}
      </figure>`;
  }).join("");
  return `<section class="tr-payroll${state.tradePayrollPlayed ? " is-settled" : " is-playing"}" aria-label="Four-year payroll, now and after the trade">
      <header class="tr-payroll-head"><h4>Payroll, next four seasons</h4><button type="button" class="tr-text-button" data-trade-payroll-replay>Replay</button></header>
      <div class="tr-payroll-frames" style="--tr-frames:${only ? 1 : teams.length}">${frames}</div>
    </section>`;
}

// Round 11: the Finder shows the same four-season payroll chart as the deal (same proportions, colours and scale): the
// shopped players outlined in today's payroll, or the targets added and outlined, with the small now / after table.
function tradeFinderPayrollChart(targetMode, selection) {
  const payload = state.data.tradeUser || {};
  const seasons = Object.keys(payload.cap_by_year || {}).sort().slice(0, 4);
  if (seasons.length < 4 || typeof salaryHorizonChart !== "function") return "";
  const receives = targetMode ? selection : [];
  const sends = targetMode ? [] : selection;
  const after = tradeCapImpactRows(payload, receives, sends, seasons);
  const players = payload.players || [];
  const arriving = receives.filter(asset => asset.kind === "player");
  const colorPlayerIds = [...new Set([...players, ...arriving].map(player => player.id))].sort();
  const scaleMaximum = Math.max(1, ...seasons.flatMap((season, index) => {
    const cap = payload.cap_by_year?.[season] || {};
    return [Number(cap.salary_total_millions || 0), Number(cap.tax_line_millions || 0), Number(cap.hard_cap_millions || 0), after[index].payroll || 0];
  })) * 1.06;
  const marked = (targetMode ? arriving : sends.filter(asset => asset.kind === "player")).map(asset => String(asset.id));
  const chart = salaryHorizonChart({seasons, capByYear: payload.cap_by_year || {}, scaleMaximum, colorPlayerIds,
    rows: targetMode ? [...players, ...arriving] : players,
    payrollByYear: Object.fromEntries(seasons.map((season, index) => [season, targetMode ? after[index].payroll : payload.cap_by_year?.[season]?.salary_total_millions])),
    markIds: Object.fromEntries(marked.map(id => [id, targetMode ? "is-arriving" : "is-leaving"]))});
  return `<div class="tr-finder-payroll${marked.length ? " is-shopping" : ""}">${chart}${tradePayrollTable(payload, after, seasons)}</div>`;
}

// Under each payroll chart (round 4): the four seasons as a small table, payroll now, after the trade, and the change.
function tradePayrollTable(payload, after, seasons) {
  const rows = seasons.map((season, index) => {
    const now = tradeKnownNumber(payload.cap_by_year?.[season]?.salary_total_millions);
    const row = after[index] || {};
    const delta = row.delta === null || row.delta === undefined ? null : Number(row.delta);
    const tone = delta > 0.05 ? "is-up" : delta < -0.05 ? "is-down" : "";
    return `<tr><th scope="row">${escapeHtml(shortSeasonLabel(season))}</th><td>${now === null ? "—" : money(now)}</td><td>${row.payroll === null || row.payroll === undefined ? "—" : money(row.payroll)}</td><td class="${tone}">${delta === null ? "—" : Math.abs(delta) < 0.05 ? "—" : signedMoney(delta)}</td></tr>`;
  }).join("");
  return `<table class="tr-payroll-table"><thead><tr><th>Season</th><th>Now</th><th>After</th><th>Change</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// The asset list for one team: every player and pick it could send. Table rules: one dark header line, centred
// columns (the name left), every header sorts, sorted column shaded and bold, stripes, whole-row hover. A row click
// adds or removes the asset; the name opens the player card.
const TRADE_ASSET_SORTS = {
  name: asset => String(asset.name || asset.label || "").toLowerCase(),
  pos: asset => asset.kind === "player" ? String(asset.position || "") : null,
  age: asset => tradeKnownNumber(asset.age),
  height: asset => { const match = String(asset.height || "").match(/(\d+)'(\d+)/); return match ? Number(match[1]) * 12 + Number(match[2]) : null; },
  roles: asset => asset.kind === "player" ? String(asset.primary_off_role || "") : null,
  ovr: asset => tradeKnownNumber(asset.overall ?? asset.ratings?.overall),
  off: asset => tradeKnownNumber(asset.offense ?? asset.ratings?.offense),
  def: asset => tradeKnownNumber(asset.defense ?? asset.ratings?.defense),
  runway: asset => tradeKnownNumber(asset.upside_remaining),
  injury: asset => tradeKnownNumber(asset.health_risk),
  contract: asset => {
    // The salary of the contract season now (the first paid season on or after it), not the first one ever signed.
    const from = typeof contractSeasonNow === "function" ? contractSeasonNow() : "";
    const values = Object.entries(asset.salary_by_year || {}).filter(([season, value]) => (!from || season >= from) && Number(value) > 0).sort(([a], [b]) => a.localeCompare(b)).map(([, value]) => Number(value));
    return values.length ? values[0] : null;
  },
  value: asset => tradeKnownNumber(asset.trade_value),
};
const TRADE_ASSET_ASCENDING = new Set(["name", "pos", "roles", "injury"]);

function sortTradeAssets(assets, sort) {
  // The Stats, Contracts and Outlook columns carry their own reader.
  const view = typeof tradeSortView === "function" ? tradeSortView(sort?.key) : "";
  const read = TRADE_ASSET_SORTS[sort?.key] || (view && tradeViewColumns(view, assets).find(column => column.key === sort.key)?.read);
  if (!read) return assets;
  const direction = sort.dir === "asc" ? 1 : -1;
  return [...assets].sort((a, b) => {
    const left = read(a), right = read(b);
    if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1;
    return (typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right))) * direction;
  });
}

function assetColumn(title, payload, side, team, options = {}) {
  const allAssets = payload.assets || [];
  const chosenFilter = state.tradeAssetFilters?.[side] || "all";
  const filter = chosenFilter === "swaps" ? "picks" : chosenFilter;
  // A swap right is listed in the row of a pick it swaps (its label already names the swap), and moves with it; one
  // on picks the team doesn't own stays its own row, under Picks. No Swaps tab (UI notes Dec 11).
  const merged = tradeSwapMergedIds(payload);
  const listed = allAssets.filter((asset) => !merged.has(asset.id));
  const assets = listed.filter((asset) => {
    if (filter === "players") return asset.kind === "player";
    if (filter === "picks") return asset.kind !== "player";
    return true;
  });
  const sort = state.tradeAssetSorts?.[side] || {key: "value", dir: "desc"};
  const counts = {all: listed.length, players: listed.filter(a => a.kind === "player").length, picks: listed.filter(a => a.kind !== "player").length};
  const filters = [["all", "All"], ["players", "Players"], ["picks", "Picks"]].filter(([value]) => value === "all" || counts[value] || filter === value);
  // Round 6 ("I never like scrolling"): the list shows the rows that fit, with pages, instead of a scrolling list.
  // All rows are rendered; fitTradeAssetPages() hides the ones off the current page and fills in the pager.
  const sorted = sortTradeAssets(assets, sort);
  const shown = tradeShownViews();
  const views = filter === "all" || filter === "players" ? `<div class="tr-views"><div class="tr-filter" role="group" aria-label="What to show for each player">${TRADE_ASSET_VIEWS.map(([value, label]) => `<button type="button" data-trade-columns="${value}" aria-pressed="${shown.includes(value)}" class="${shown.includes(value) ? "active" : ""}">${label}</button>`).join("")}</div></div>` : "";
  return `
    <section class="trade-asset-column tr-picker" ${teamBrandStyle(team)}>
      <header class="tr-picker-head">
        ${options.tabs || `<div class="trade-team-lockup"${globalThis.teamPageAttr?.(team) ?? ""}>${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : ""}<strong>${escapeHtml(title)}</strong></div>`}
        <div class="tr-filter" role="group" aria-label="${escapeAttr(title)} filter">${filters.map(([value, label]) => `<button type="button" data-asset-filter-side="${escapeAttr(side)}" data-asset-filter="${value}" aria-pressed="${filter === value}" class="${filter === value ? "active" : ""}">${label}</button>`).join("")}</div>
        <nav class="tr-pager" data-asset-pager="${escapeAttr(side)}" aria-label="${escapeAttr(title)} pages" hidden></nav>
      </header>
      ${views}
      ${typeof tradeWantsStrip === 'function' ? tradeWantsStrip(payload) : ''}
      <div class="trade-asset-list is-paged" data-trade-scroll="catalog-${escapeAttr(side)}" data-trade-fit-side="${escapeAttr(side)}" aria-label="${escapeAttr(title)}">
        ${assets.length ? tradeAssetTable(sorted, {side, label: title, sort, views: shown}) : `<div class="trade-list-empty">No ${filter === "all" ? "tradeable assets" : escapeHtml(filter)} available for ${escapeHtml(team)}.</div>`}
      </div>
    </section>`;
}

// Pages for the trade asset lists: as many rows as fit in the list's room, the rest on further pages. Works on the
// rendered rows in place (no re-render, so it never interrupts the trade room while it loads).
function alignTradeWants(root) {
  // The two sides' "wants" lines can run to different heights (two lines against three): the shorter one is padded so
  // both tables start at the same height and their headers sit side by side (pass 4, 2026-12-14).
  const strips = [...root.querySelectorAll(".tr-picker > .trade-wants-strip")];
  strips.forEach((strip) => { strip.style.minHeight = ""; });
  if (strips.length > 1) {
    const tall = Math.max(...strips.map((strip) => strip.getBoundingClientRect().height));
    if (tall > 0) strips.forEach((strip) => { strip.style.minHeight = `${Math.ceil(tall)}px`; });
  }
}

function fitTradeAssetPages(root) {
  alignTradeWants(root);
  root.querySelectorAll("[data-trade-fit-side]").forEach((list) => {
    const side = list.dataset.tradeFitSide;
    const rows = [...list.querySelectorAll("tbody > tr")];
    const pager = root.querySelector(`[data-asset-pager="${CSS.escape(side)}"]`);
    if (!rows.length || !pager) return;
    rows.forEach(row => { row.hidden = false; });
    // With lines under the players, picks are shorter than players: size the page by the tallest row.
    const rowHeight = (list.querySelector("table.is-stacked") ? Math.max(...rows.map(row => row.offsetHeight)) : rows[0].offsetHeight) || 34;
    if (!list.clientHeight) return;
    const room = list.clientHeight - (list.querySelector("thead")?.offsetHeight || 0) - 2;
    const size = Math.max(4, Math.floor(room / rowHeight));
    const pages = Math.max(1, Math.ceil(rows.length / size));
    state.tradeAssetPages ||= {};
    const page = Math.min(pages - 1, Math.max(0, Number(state.tradeAssetPages[side]) || 0));
    state.tradeAssetPages[side] = page;
    rows.forEach((row, index) => { row.hidden = index < page * size || index >= (page + 1) * size; });
    pager.hidden = pages < 2;
    if (pages < 2) { pager.innerHTML = ""; return; }
    const button = (target, label, aria) => `<button type="button" data-asset-page="${target}" aria-label="${escapeAttr(aria)}"${target === page ? ' aria-current="page" class="active"' : ""}${target < 0 || target >= pages ? " disabled" : ""}>${label}</button>`;
    pager.innerHTML = button(page - 1, "‹", "Previous page") + Array.from({length: pages}, (_, index) => button(index, String(index + 1), `Page ${index + 1}`)).join("") + button(page + 1, "›", "Next page");
    pager.querySelectorAll("[data-asset-page]").forEach(control => control.addEventListener("click", () => {
      state.tradeAssetPages[side] = Number(control.dataset.assetPage) || 0;
      fitTradeAssetPages(root);
    }));
  });
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("resize", () => { if (state.modal?.kind === "tradeRoom" && els.modalRoot) fitTradeAssetPages(els.modalRoot); });
}

function assetButton(asset, side, maxValue = 100, team = "") {
  return tradeAssetRow(asset, {side});
}

function renderTradeFinder(root) {
  const body = root.querySelector("#tradeBody");
  if (!body) return;
  const targetMode = Boolean(state.tradeFinderTargetTeam);
  const finderTeam = targetMode ? state.tradeFinderTargetTeam : userTeam();
  const selection = targetMode ? state.selectedTo : state.selectedFrom;
  const side = targetMode ? "to" : "from";
  const userAssets = state.data[targetMode ? "tradePartner" : "tradeUser"] || {};
  const seasons = Object.keys(userAssets.cap_by_year || {}).sort().slice(0, 4);
  const capRows = targetMode
    ? tradeCapImpactRows(state.data.tradeUser || {}, selection, [], Object.keys(state.data.tradeUser?.cap_by_year || {}).sort().slice(0, 4))
    : tradeCapImpactRows(userAssets, [], selection, seasons);
  const fresh = state.tradeFreshAsset || "";
  state.tradeFreshAsset = "";
  const scopeName = state.tradeFinderScope || "the league";
  // Two steps, like the Builder (checkpoint 14, "finish the trade room"): what you shop or want on the first page, the
  // trades the game found on the second, so each has the whole window. state.tradeFinderView is "pick" or "results".
  const searching = Boolean(state.tradeFinderSearching);
  const searched = state.tradeSearchCompleted || searching;
  const view = state.tradeFinderView === "results" && searched ? "results" : "pick";
  const step = (target, number, label, count = "") => `<button type="button" data-finder-view="${target}" ${view === target ? 'aria-current="step"' : ""} ${target === "results" && !searched ? "disabled" : ""}><i>${number}</i>${label}${count === "" ? "" : `<b class="tr-steps-found">${count}</b>`}</button>`;
  const clear = `<button id="clearTradeMarket" type="button" class="tr-text-button" ${selection.length || state.tradeResults.length ? "" : "disabled"}>Clear</button>`;
  const find = `<button id="runTrade" type="button" class="tr-button is-primary" ${selection.length && !tradePickRuleErrors().length ? "" : "disabled"}>Find trades</button>`;
  // Found trades get the game's "show for each player" tick boxes (UI notes Dec 10), shared with the offers pop-up.
  const views = view === "results" && state.tradeResults.length && typeof offerViewsBar === "function" ? offerViewsBar() : "";
  const steps = `<nav class="tr-steps" aria-label="Finder steps">${step("pick", 1, "Pick assets")}${step("results", 2, "Found trades", state.tradeResults.length || "")}<span class="tr-steps-onward">${views}${clear}${view === "pick" ? find : ""}</span></nav>`;
  body.innerHTML = view === "pick" ? `
    <div class="trade-finder-layout tr-finder tr-finder-page is-pick">
      ${steps}
      <div class="tr-finder-body">
        ${assetColumn(`${finderTeam} ${targetMode ? "target" : "available"} assets`, userAssets, side, finderTeam)}
        <section class="trade-finder-brief tr-finder-brief" data-trade-scroll="finder-brief" ${teamBrandStyle(userTeam())}>
          <header class="tr-side-head"><span class="tr-side-team"${globalThis.teamPageAttr?.(finderTeam) ?? ""}>${teamLogoSrc(finderTeam) ? `<img src="${escapeAttr(teamLogoSrc(finderTeam))}" alt="" />` : ""}<strong>${targetMode ? `Get from ${escapeHtml(finderTeam)}` : `Shop to ${escapeHtml(scopeName)}`}</strong></span><span class="trade-selection-count">${selection.length} of 2</span></header>
          <ul class="tr-tiles" data-trade-scroll="selected-${escapeAttr(side)}">${selection.length ? tradeTilesMerged(selection).map(asset => tradeDealTile(asset, {removeSide: side, fresh: fresh === `${side}:${asset.kind}:${asset.id}`})).join("") : `<li class="tr-tiles-empty"><span>Choose up to five assets from the list</span></li>`}</ul>
          ${selection.some(asset => asset.kind !== "player") || (state.tradePickRules || []).length ? tradePickTermsMarkup() : ""}
          <div class="trade-finder-cap"><header>${teamLogoSrc(userTeam()) ? `<img src="${escapeAttr(teamLogoSrc(userTeam()))}" alt="" />` : ""}<span>${escapeHtml(userTeam())} payroll, next four seasons</span></header>${tradeFinderPayrollChart(targetMode, selection) || tradeCapDeltaChart(capRows)}</div>
        </section>
      </div>
    </div>` : `
    <div class="trade-finder-layout tr-finder tr-finder-page is-results">
      ${steps}
      <section class="trade-finder-results tr-finder-results">
        <div id="tradeResults" class="trade-results-list" data-trade-scroll="finder-results" aria-live="polite">${searching ? `<p class="tr-effect-wait" role="status">Finding trades…</p>` : tradeResultCards(state.tradeResults)}</div>
      </section>
    </div>`;
  wireTradeAssetControls(body);
  wireTradeInsightPagers(body);
  body.querySelectorAll(".tr-steps [data-offer-view]").forEach(button => button.addEventListener("click", () => chooseOfferView(button.dataset.offerView)));
  body.querySelectorAll("[data-finder-view]").forEach(button => button.addEventListener("click", () => { state.tradeFinderView = button.dataset.finderView; renderTradeRoom(); }));
  body.querySelector("#runTrade")?.addEventListener("click", () => runTradeSearch().catch(error => showToast(error.message || String(error), true)));
  // "Just get rid of it" (UI notes Dec 9): the same search again, with offers worth less than the package allowed.
  body.querySelector("[data-finder-give-away]")?.addEventListener("click", async () => {
    state.tradeFinderSearching = true;
    renderTradeRoom();
    try { await runTradeSearch({giveAway: true}); }
    catch (error) { showToast(error.message || String(error), true); }
    finally { if (state.tradeFinderSearching) { state.tradeFinderSearching = false; renderTradeRoom(); } }
  });
  body.querySelector("#clearTradeMarket").addEventListener("click", () => {
    state.tradePickRules = [];
    state.selectedFrom = [];
    state.selectedTo = [];
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
    state.tradeFinderView = "pick";
    renderTradeRoom();
  });
  globalThis.TradeHelp?.wireFinder?.(body);
  body.querySelectorAll("[data-inspect-finder]").forEach((button) => {
    button.addEventListener("click", () => inspectFinderTrade(Number(button.dataset.inspectFinder)).catch(error => showToast(error.message || String(error), true)));
  });
  // TRADE-ANYTHING-ELSE: a near-legal offer opens in the builder to be fixed; "Anything else?" asks a found trade's
  // team for a different package of about the same value.
  body.querySelectorAll("[data-inspect-near]").forEach((button) => {
    button.addEventListener("click", () => inspectFinderTrade(Number(button.dataset.inspectNear), state.tradeNearLegal || []).catch(error => showToast(error.message || String(error), true)));
  });
  body.querySelectorAll("[data-finder-else]").forEach((button) => {
    button.addEventListener("click", () => openFinderElse(button.closest("[data-finder-card]"), Number(button.dataset.finderElse)));
  });
  wireDashboardPlayerCards(body);
}

function openFinderElse(card, index) {
  const candidate = state.tradeResults[index];
  const proposal = candidate?.proposal || {};
  if (!card || !candidate || card.querySelector(".tr-unwanted")) return;
  const groups = finderElseGroups(proposal);
  if (!groups.length) return;
  const footer = card.querySelector(":scope > footer");  // its own footer, not one inside the trade analysis
  footer?.setAttribute("hidden", "");
  footer?.insertAdjacentHTML("beforebegin", unwantedPickerMarkup(groups));
  const picker = card.querySelector(".tr-unwanted");
  const close = () => { picker?.remove(); footer?.removeAttribute("hidden"); };
  wireUnwantedPicker(picker, (unwanted) => askFinderElse(index, unwanted, picker).catch(error => { showToast(error.message || String(error), true); close(); }), close);
}

async function askFinderElse(index, unwanted, picker) {
  const candidate = state.tradeResults[index];
  if (!candidate) return;
  const save = state.currentSave;
  picker.querySelectorAll("button").forEach(button => { button.disabled = true; });
  const result = await action("trade_finder_alternative", {...savePayload(), candidate, unwanted, seed: 7});
  if (save !== state.currentSave || state.tradeResults[index] !== candidate) return;
  state.tradeFinderNoElse = {...(state.tradeFinderNoElse || {})};
  if (result.status === "found" && result.candidate) {
    state.tradeResults[index] = result.candidate;
    delete state.tradeFinderNoElse[result.candidate.proposal?.id];
  } else {
    state.tradeFinderNoElse[candidate.proposal?.id] = result.text || "They don't have anything else at that value.";
  }
  const scroll = els.modalRoot?.querySelector("#tradeResults")?.scrollTop || 0;
  renderTradeRoom();
  const list = els.modalRoot?.querySelector("#tradeResults");
  if (list) list.scrollTop = scroll;
  const card = els.modalRoot?.querySelector(`[data-finder-card="${index}"]`);
  if (card && result.status === "found") { card.classList.add("is-fresh"); setTimeout(() => card.classList.remove("is-fresh"), 1300); }
}

function hydrateTradeSelection(specs, payload) {
  const assets = payload?.assets || [];
  return (specs || []).map((spec) => {
    const id = spec.id || spec.value;
    return assets.find((asset) => asset.kind === spec.kind && (asset.id === id || asset.value === id)) || {
      ...spec,
      id,
      label: spec.label || spec.name || id,
      trade_value: Number(spec.trade_value || 0),
      salary_by_year: spec.salary_by_year || {},
      option_by_year: spec.option_by_year || {},
    };
  });
}

async function inspectFinderTrade(index, list = state.tradeResults) {
  const candidate = list[index];
  const proposal = candidate?.proposal || {};
  if (!candidate) return;
  rememberTradeWorkspace();
  if (proposal.transfers?.length) return inspectFinderMultiTeam(candidate, proposal.transfers);
  const fromTeam = teamLabel(proposal.from_team_id || proposal.from_team || "");
  const toTeam = teamLabel(proposal.to_team_id || proposal.to_team || "");
  const userIsFrom = fromTeam === userTeam();
  const previousPartner = state.tradePartner;
  state.tradePartner = userIsFrom ? toTeam : fromTeam;
  if (previousPartner !== state.tradePartner || !state.data.tradePartner?.assets) await loadTradeRoomAssets();
  const originals = specs => (specs || []).map(spec=>{
    const term=(candidate.pick_obligation_terms || []).find(t=>t.id===(spec.id || spec.value) && t.pending_asset_grant);
    return term ? {kind:'pick',id:term.primary_pick_id || term.team_a_pick_id} : spec;
  });
  state.selectedFrom = hydrateTradeSelection(originals(userIsFrom ? proposal.from_assets : proposal.to_assets), state.data.tradeUser);
  state.selectedTo = hydrateTradeSelection(originals(userIsFrom ? proposal.to_assets : proposal.from_assets), state.data.tradePartner);
  state.tradePickRules = (candidate.ui_pick_rules || []).map((rule,i)=>({...rule,key:`condition-${i+1}`,enabled:true,fallback_pick_ids:[...(rule.fallback_pick_ids || [])]}));
  // PASS61-STALE: a found deal a move touched since it was found is checked again in the builder, not taken as agreed.
  state.tradeCandidate = globalThis.TradeFresh?.opened ? globalThis.TradeFresh.opened(candidate) : candidate;
  state.tradeTab = "builder";
  renderTradeRoom();
}

// A three-team deal from the finder (user, 2026-12-07) opens with every team in the builder: the user's main partner
// is the team the user sends to, the rest join as extra teams, and each asset keeps the team it goes to. PASS61-DESK:
// in a conversation the main partner stays the team the talks are with (`partner`).
async function inspectFinderMultiTeam(candidate, legs, partner = "") {
  if (!await loadTradeLegs(legs, partner)) return;
  state.tradeCandidate = globalThis.TradeFresh?.opened ? globalThis.TradeFresh.opened(candidate) : candidate;  // PASS61-STALE
  state.tradeTab = "builder";
  renderTradeRoom();
}

// Every team's part of a deal in the builder's lists (nothing drawn): the main partner is `partner` when it is in the
// deal, else the team the user sends to. False when the rosters could not be loaded for it.
async function loadTradeLegs(legs, partner = "") {
  const user = userTeam();
  const assetOf = spec => ({kind: spec.kind, id: spec.id ?? spec.value});
  const teams = [...new Set(legs.flatMap(leg => [teamLabel(leg.from_team_id), teamLabel(leg.to_team_id)]))];
  const firstTo = legs.find(leg => teamLabel(leg.from_team_id) === user)?.to_team_id;
  state.tradePartner = partner && teams.includes(partner) && partner !== user ? partner : firstTo ? teamLabel(firstTo) : teams.find(team => team !== user);
  state.tradeAdditionalTeams = teams.filter(team => team !== user && team !== state.tradePartner);
  state.tradeExtraSelections = {};
  state.tradeAssetRoutes = {};
  state.selectedFrom = [];
  state.selectedTo = [];
  if (!await loadTradeRoomAssets()) return false;
  const sent = (team, payload) => hydrateTradeSelection(
    legs.filter(leg => teamLabel(leg.from_team_id) === team).flatMap(leg => leg.assets.map(assetOf)), payload);
  state.selectedFrom = sent(user, state.data.tradeUser);
  state.selectedTo = sent(state.tradePartner, state.data.tradePartner);
  for (const team of state.tradeAdditionalTeams) state.tradeExtraSelections[team] = sent(team, state.data.tradeAdditionalAssets?.[team]);
  for (const leg of legs) for (const spec of leg.assets) {
    state.tradeAssetRoutes[tradeRouteKey(teamLabel(leg.from_team_id), assetOf(spec))] = teamLabel(leg.to_team_id);
  }
  state.tradePickRules = [];
  return true;
}

// The deal on the Builder as the server takes it: two teams, or every team's legs (three-team deals).
function builtTradeRequest() {
  if (!(state.tradeAdditionalTeams || []).length) return {from_team:userTeam(),to_team:state.tradePartner,
    from_assets:state.selectedFrom.map(assetSpec),to_assets:state.selectedTo.map(assetSpec),pick_rules:tradePickRulesRequest()};
  const transfers = [];
  for (const row of tradeWorkspaceParticipants()) for (const asset of row.selected) {
    const to = tradeAssetDestination(row.team,asset);
    let leg = transfers.find(leg => leg.from_team_id === row.team && leg.to_team_id === to);
    if (!leg) { leg = {from_team_id:row.team,to_team_id:to,assets:[]}; transfers.push(leg); }
    leg.assets.push(assetSpec(asset));
  }
  return {transfers,pick_rules:tradePickRulesRequest()};
}

// "Check" (PASS6-NEGO): private. The answer is the assistant GM's read of each team, the trade rules and the money;
// nothing is sent to the other team or remembered by it. "Make offer" (trade-offer.js) is the real thing.
async function evaluateBuiltTrade() {
  if (!tradeWorkspaceParticipants().some(row => row.selected.length)) return showToast("Select at least one asset.", true);
  if (tradePickRuleErrors().length) return showToast(tradePickRuleErrors()[0].message,true);
  const save = state.currentSave, partner = state.tradePartner;
  const selectionKey = JSON.stringify(builtTradeRequest());
  const result = await action("evaluate_trade", {...savePayload(), ...builtTradeRequest(), seed: 7});
  if (save !== state.currentSave || partner !== state.tradePartner) return;
  if (selectionKey !== JSON.stringify(builtTradeRequest())) return;
  // PASS61-STALE: a read computed before a move that touched this deal is not shown as its read (trade-fresh.js).
  if (globalThis.TradeFresh && !(await globalThis.TradeFresh.current(result))) {
    if (save === state.currentSave && state.tradeCandidate === null) renderTradeRoom();
    return;
  }
  if (save !== state.currentSave || partner !== state.tradePartner || selectionKey !== JSON.stringify(builtTradeRequest())) return;
  result.headline = tradeHeadline(result);
  state.tradeCandidate = result;
  state.tradeVerdictFresh = true;
  renderTradeRoom();
}

function editCounterOffer() {
  const proposal = state.tradeCandidate?.counter_offer?.proposal;
  if (proposal) loadProposalIntoBuilder(proposal);
}

// A deal (his counter) loaded into the Builder's two lists, to change and send back.
function loadProposalIntoBuilder(proposal) {
  if (!proposal) return;
  const specs = assets => (assets || []).map(asset => ({kind: asset.kind, id: asset.id || asset.value}));
  const userIsFrom = teamLabel(proposal.from_team_id) === userTeam();
  state.selectedFrom = hydrateTradeSelection(specs(userIsFrom ? proposal.from_assets : proposal.to_assets), state.data.tradeUser);
  state.selectedTo = hydrateTradeSelection(specs(userIsFrom ? proposal.to_assets : proposal.from_assets), state.data.tradePartner);
  state.tradeCandidate = null;
  state.tradeInsightPage = 0;
  renderTradeRoom();
}

async function runTradeSearch({giveAway = false} = {}) {
  const selection = state.tradeFinderTargetTeam ? state.selectedTo : state.selectedFrom;
  if (!selection.length) return showToast("Select at least one asset.", true);
  if (tradePickRuleErrors().length) return showToast(tradePickRuleErrors()[0].message,true);
  const save = state.currentSave, target = state.tradeFinderTargetTeam || null, scope = state.tradeFinderScope || "";
  const selectionKey = JSON.stringify([selection.map(asset => `${asset.kind}:${asset.id}`).sort(),tradePickRulesRequest()]);
  const data = await action("find_trade_for_assets", {
    ...savePayload(),
    seller_team: state.tradeFinderTargetTeam || userTeam(),
    for_team: userTeam(),
    buyer_team: state.tradeFinderTargetTeam ? undefined : state.tradeFinderScope || undefined,
    assets: selection.map(assetSpec),
    pick_rules:tradePickRulesRequest(),
    limit: 12,
    seed: 7,
    ...(giveAway && !state.tradeFinderTargetTeam ? {give_away: true} : {near_legal: true}),
  });
  if (save !== state.currentSave || target !== (state.tradeFinderTargetTeam || null) || scope !== (state.tradeFinderScope || "")) return;
  const currentSelection = state.tradeFinderTargetTeam ? state.selectedTo : state.selectedFrom;
  if (selectionKey !== JSON.stringify([currentSelection.map(asset => `${asset.kind}:${asset.id}`).sort(),tradePickRulesRequest()])) return;
  state.tradeFinderSearching = false;
  state.tradeResults = data.candidates || data.offers || [];
  state.tradeSearchCompleted = true;
  // PASS61-STALE: moves since this search was computed are marked on its deals (a late answer is never shown as current).
  globalThis.TradeFresh?.markResults?.([...state.tradeResults, ...(data.near_legal || [])], data.league_seq).then((marked) => { if (marked) renderTradeRoom(); }).catch(() => {});
  state.tradeNearLegal = data.near_legal || [];
  state.tradeFinderNoElse = {};
  state.tradeFinderGaveAway = Boolean(giveAway);
  state.tradeFinderBlocked = data.unavailable || [];
  state.tradeFinderBlockedFrom = data.unavailable_from || [];
  state.tradeFinderView = "results";
  renderTradeRoom();
}

async function applyCandidate(candidate, source) {
  if (!candidate) return;
  if (state.tradeTab === 'builder' && (state.tradeAdditionalTeams || []).length && !candidate.proposal?.transfers) {
    return showToast('Evaluate the complete multi-team package before submitting.',true);
  }
  const save = state.currentSave;
  if (candidate.promise_warnings?.length && !await askConfirm(globalThis.ContractTalks?.breakLine?.(candidate.promise_warnings) || "This breaks a promise you made.", {confirmLabel: "Make the trade"})) return;
  const result = await action("apply_trade_candidate", { ...savePayload(), candidate, source });
  if (save !== state.currentSave) return;
  if (result.status !== "applied") {
    showToast(result.notes || result.result?.notes || `Trade not completed: ${rowLabel(result.status)}`, true);
    return;
  }
  await afterTradeDone(result);
}

// After a trade the user made in the Trade Room (Accept trade on a Builder deal, a finder deal or an offer's answer).
async function afterTradeDone(result) {
  // In the trade room the deal is sealed with the handshake while the room clears behind it (user, 2026-12-07).
  const celebration = state.modal?.kind === "tradeRoom" ? tradeDealCelebration() : null;
  // A talk the trade overtook (it used a player or pick you just sent away) closes, and the page says so (pass 1).
  const closedTalks = (result.closed_offers || []).filter(Boolean);
  if (!celebration) { showToast(closedTalks.length ? `Trade completed. ${closedTalks.join(" ")}` : "Trade completed"); tradeResponseEffect("accepted"); }
  else if (closedTalks.length) setTimeout(() => showToast(closedTalks.join(" ")), 1600);
  globalThis.ContractTalks?.afterTrade?.(result);
  state.tradeCounterChain = null;
  state.tradeNego = null;
  state.selectedFrom = [];
  state.selectedTo = [];
  state.tradeExtraSelections = {};
  state.tradeAssetRoutes = {};
  state.tradeCandidate = null;
  state.tradeIdentityPreview = null;
  state.tradeResults = [];
  state.tradeSearchCompleted = false;
  state.tradeWorkspaceDrafts = {};
  state.tradePickRules = [];
  await refreshHome();
  if (state.modal?.kind === "tradeRoom") {
    await loadTradeAssets();
    renderTradeRoom();
  }
  if (celebration) await celebration.finish();
  if (result.standing_note) showToast(result.standing_note);
}

// The handshake and a check mark over the trade room, then the empty builder comes up from under it.
function tradeDealCelebration() {
  const shell = els.modalRoot?.querySelector(".modal-shell.modal-trade-room");
  if (!shell || typeof staffHandshakeArt !== "function") return null;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const layer = document.createElement("div");
  layer.className = "tr-deal-done staff-outcome--accepted";
  layer.setAttribute("role", "status");
  layer.innerHTML = `<div class="staff-result-art" aria-hidden="true">${staffHandshakeArt()}<svg class="staff-result-mark" viewBox="0 0 240 240" aria-hidden="true"><circle class="staff-result-halo" cx="120" cy="120" r="101"/><path class="staff-result-check" pathLength="1" d="m56 121 43 43 86-91"/></svg></div><h2>Deal done</h2>`;
  // On the page itself, over the window: redrawing the trade room underneath replaces the window.
  const box = shell.getBoundingClientRect();
  Object.assign(layer.style, {left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, borderRadius: getComputedStyle(shell).borderRadius});
  document.body.append(layer);
  const shown = new Promise((resolve) => setTimeout(resolve, still ? 500 : 2700));
  return {
    async finish() {
      await shown;
      const room = els.modalRoot?.querySelector(".modal-shell.modal-trade-room #tradeBody");
      layer.classList.add("is-leaving");
      room?.animate?.([{opacity: 0, transform: "translateY(10px)"}, {opacity: 1, transform: "none"}], {duration: still ? 1 : 500, easing: "cubic-bezier(.2, .8, .2, 1)"});
      await new Promise((resolve) => setTimeout(resolve, still ? 1 : 450));
      layer.remove();
    },
  };
}

function renderOffers() {
  const offers = state.data.offers?.offers || [];
  els.content.innerHTML = `
    <section class="section featured">
      ${tradeOffersList(offers)}
    </section>`;
  wireOfferButtons(els.content, offers);
}

function tradeOffersList(offers) {
  return `<div class="trade-offers-list">${offers.length ? offerViewsBar() : ""}${globalThis.TradeTalks?.offMarketMarkup?.() || ""}${offers.length ? offers.map((offer, index) => tradeFitOfferCard(offerCard(offer, index), offer)).join("") : `<div class="trade-offers-empty"><strong>Your desk is clear.</strong><span>No active AI offers to your team.</span></div>`}</div>`;
}

function tradeOffersModalBody(offers) {
  return tradeOffersList(offers);
}

async function openTradeOffersModal() {
  if (globalThis.TradeDesk && await globalThis.TradeDesk.openOffers()) return;   // the Trade Room's Offers tab
  if (!state.data.dashboardOffers) {
    state.data.dashboardOffers = await action("user_trade_offers", savePayload());
  }
  const offers = state.data.dashboardOffers?.offers || [];
  window.CardBoard?.updateOfferCount(offers.length);
  state.modal = {
    kind: "tradeOffers",
    title: "AI Trade Offers To You",
    subtitle: "",
    offers,
    body: "",
  };
  state.modal.body = tradeOffersModalBody(offers);   // after the modal is set: the tiles check which pop-up they are in
  renderModal();
}

// Redraws the offers pop-up. A card that is leaving slides out and folds away first; when it was the last one,
// the pop-up then shrinks to its empty size instead of jumping.
function redrawTradeOffers() {
  const keep = new Set((state.modal?.offers || []).map(offer => String(offer.proposal?.id || offer.id || "")));
  const leaving = [...(els.modalRoot?.querySelectorAll?.(".trade-offers-list > [data-talk-id]") || [])].filter(card => !keep.has(card.dataset.talkId));
  if (!leaving.length || !leaving[0].animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return drawTradeOffers();
  const modal = state.modal;
  // The last talk leaving slides out where it is and the window then takes its empty size in one move. Folding it away
  // first shrank the window to a sliver, and the empty window then grew back out of it (pass 3, 2026-12-14).
  const last = keep.size === 0;
  Promise.all(leaving.map(card => {
    const height = `${card.getBoundingClientRect().height}px`;
    return card.animate(last ? [
      {opacity: 1, transform: "none"},
      {opacity: 0, transform: "translateX(48px)"},
    ] : [
      {height, minHeight: 0, opacity: 1, transform: "none", marginBottom: "0px"},
      {height, minHeight: 0, opacity: 0, transform: "translateX(48px)", marginBottom: "0px", offset: .5},
      {height: "0px", minHeight: 0, opacity: 0, transform: "translateX(48px)", marginBottom: "-10px", borderWidth: 0},
    ], {duration: last ? 230 : 460, easing: "ease-in-out", fill: "forwards"}).finished;
  })).catch(() => {}).then(() => { if (state.modal === modal) drawTradeOffers(); });
}

function drawTradeOffers() {
  const old = els.modalRoot?.querySelector(".modal-trade-offers:not(.is-empty)");
  const from = old?.getBoundingClientRect();
  const scrollTop = els.modalRoot?.querySelector(".modal-shell")?.scrollTop || 0;
  renderModal();
  const drawn = els.modalRoot?.querySelector(".modal-shell");
  if (drawn) drawn.scrollTop = scrollTop;
  const shell = els.modalRoot?.querySelector(".modal-trade-offers.is-empty");
  if (!from?.width || !shell?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  shell.style.animation = "none";
  const to = shell.getBoundingClientRect();
  const size = (rect) => ({width: `${rect.width}px`, minWidth: `${rect.width}px`, height: `${rect.height}px`});
  shell.animate([size(from), size(to)], {duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)"});
}

function returnToPlayerTradeContext(context) {
  if (!context) return;
  // Back where it was in the window (app-player-card.js notes how far down it was).
  const place = () => { const body = context.scroll && typeof els !== "undefined" ? els.modalRoot?.querySelector(".modal-body") : null; if (body) body.scrollTop = context.scroll; };
  if (context.kind === "tradeOffers") return openTradeOffersModal().then(place);
  if (context.kind !== "tradeRoom") return;
  state.tradeTab = context.activeTab || state.tradeTab || "builder";
  const {scroll, ...modal} = context;
  state.modal = {...modal, body:tradeRoomModalBody()};
  renderModal();
  place();
  globalThis.TradeFresh?.reopened?.()?.catch?.(() => {});  // PASS61-STALE: lists from before a move are read again
}

function wireOfferButtons(root, offers) {
  wireDashboardPlayerCards(root);
  root.querySelectorAll("[data-offer-view]").forEach(button => button.addEventListener("click", () => chooseOfferView(button.dataset.offerView)));
  wireTradeInsightPagers(root);
  globalThis.TradeTalks?.wire(root, offers);
  globalThis.TradeHelp?.wireOffers?.(root, offers);  // PASS2-1213: Send <player> elsewhere
  root.querySelectorAll("[data-offer-accept]").forEach((button) => {
    button.addEventListener("click", () => respondOffer(offers[Number(button.dataset.offerAccept)], "accept").catch(error => showToast(error.message, true)));
  });
  root.querySelectorAll("[data-offer-reject]").forEach((button) => {
    button.addEventListener("click", () => respondOffer(offers[Number(button.dataset.offerReject)], "reject").catch(error => showToast(error.message, true)));
  });
}

async function respondOffer(offer, decision) {
  const proposalId = offer?.proposal?.id || offer?.id;
  const currentSave = state.currentSave, inboxModal = state.modal;
  if (decision === "accept" && offer?.promise_warnings?.length && !await askConfirm(globalThis.ContractTalks?.breakLine?.(offer.promise_warnings) || "This breaks a promise you made.", {confirmLabel: "Make the trade"})) return;
  const result = await action("respond_user_trade_offer", { ...savePayload(), proposal_id: proposalId, decision, ...(decision === "reject" ? {summary_only:true} : {}) });
  if (state.currentSave !== currentSave) return;
  // PASS1-1213: an offer that no longer applies (its player traded away, a piece moved) is closed with the game's
  // reason, and the inbox it sends back is the one shown: the closed offer leaves it.
  if (["unavailable", "not_found"].includes(result.status)) {
    showToast(result.reason || "That offer is no longer open.", true);
    const remaining = result.offers || await action("user_trade_offers", savePayload());
    if (state.currentSave !== currentSave) return;
    globalThis.TradeTalks?.showInbox?.(remaining);
    return;
  }
  if (decision === "accept" && result.status !== "applied") {
    showToast(result.result?.notes || `Trade not completed: ${rowLabel(result.status)}`, true);
    return;
  }
  if (decision === "reject") {
    let remaining = result.offers;
    if (!remaining && Array.isArray(result.pending_offer_ids)) {
      const pendingIds = new Set(result.pending_offer_ids);
      const known = (inboxModal?.kind === "tradeOffers" || globalThis.TradeDesk?.inbox?.() ? inboxModal.offers : state.data.offers?.offers) || state.data.dashboardOffers?.offers || [];
      const offers = known.filter(item => pendingIds.has(item.proposal?.id || item.id));
      remaining = {offer_count:result.offer_count, offers};
      // Another manager may have added an offer since this inbox was opened.
      if (offers.length !== pendingIds.size) remaining = await action("user_trade_offers", savePayload());
      if (state.currentSave !== currentSave) return;
    }
    if (!remaining) throw new Error("The offer inbox could not be updated. Please reopen it.");
    state.data.offers = remaining;
    state.data.dashboardOffers = remaining;
    const count = Number(remaining.offer_count ?? remaining.offers.length);
    for (const counts of [state.home?.save?.pending_counts, state.home?.pending?.pending_counts]) {
      if (counts) counts.user_trade_offers = count;
    }
    window.CardBoard?.updateOfferCount(count);
    showToast(result.status === "rejected" ? "Offer declined" : `Offer ${rowLabel(result.status)}`);
    if (result.status === "rejected") tradeResponseEffect("declined");
    if (state.modal === inboxModal && state.modal?.kind === "tradeOffers") {
      const scrollTop = els.modalRoot?.querySelector(".modal-shell")?.scrollTop || 0;
      state.modal.offers = remaining.offers;
      state.modal.body = tradeOffersModalBody(remaining.offers);
      redrawTradeOffers();
      const shell = els.modalRoot?.querySelector(".modal-shell");
      if (shell) shell.scrollTop = scrollTop;
    } else if (globalThis.TradeDesk?.inbox?.()) {
      state.modal.offers = remaining.offers;
      renderTradeRoom();
    } else if (state.view === "offers") renderOffers();
    return;
  }
  if (result.status === "applied") globalThis.TradeDesk?.accepted?.(offer);
  state.data.offers = result.offers;
  state.data.dashboardOffers = result.offers;
  window.CardBoard?.updateOfferCount(Number(result.offers?.offers?.length || 0));
  // PASS61-STALE: the talks this trade closed are said (before, they vanished from the list without a word).
  showToast(result.status === "applied" ? ["Trade completed.", ...(result.closed_offers || [])].join(" ") : `Offer ${rowLabel(result.status)}`, result.status !== "applied");
  if (result.status === "applied") { tradeResponseEffect("accepted"); globalThis.ContractTalks?.afterTrade?.(result); }
  if (state.modal?.kind === "tradeOffers") {
    await refreshHome();
    const offers = state.data.dashboardOffers?.offers || [];
    state.modal = {
      kind: "tradeOffers",
      title: "AI Trade Offers To You",
      subtitle: "",
      offers,
      body: tradeOffersModalBody(offers),
    };
    redrawTradeOffers();
    return;
  }
  await refreshHome();
  if (globalThis.TradeDesk?.inbox?.()) {
    state.modal.offers = state.data.dashboardOffers?.offers || [];
    renderTradeRoom();
  }
}



// ---- Fit: the basketball case of a trade for the user's own team (user, 2026-12-13). The game's move_fit action reads
// how the players joining and the players leaving change each teammate's fit (screens, rolls, spacing, who draws the
// best defender, rim protection, shot sharing). It is shown as chips in "What it does" › The team, as a one-line hint
// beside the deal's answer, and, for a counter-offer, as only what the counter changes against your own offer.
const TRADE_FIT_SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
function tradeFitShort(name) {
  const parts = String(name || "").split(/\s+/).filter(Boolean);
  while (parts.length > 1 && TRADE_FIT_SUFFIX.test(parts[parts.length - 1])) parts.pop();
  return parts[parts.length - 1] || "";
}

// What the user's team sends (its own players) and gets (players that end up with it), as player ids.
function tradeFitRequest(participants = tradeWorkspaceParticipants()) {
  const mine = participants.find(row => row.team === userTeam());
  if (!mine) return {without: [], adding: []};
  const ids = assets => (assets || []).filter(asset => asset.kind === "player").map(asset => String(asset.id)).sort();
  return {without: ids(mine.selected), adding: ids(tradeReceivedAssets(mine.team, participants))};
}
const tradeFitKey = (request) => JSON.stringify([state.currentSave, state.home?.save?.current_date, request]);
function tradeFitCurrent() {
  const request = tradeFitRequest();
  if (!request.without.length && !request.adding.length) return {request, fit: null};
  const fit = state.tradeFit;
  return {request, fit: fit && fit.key === tradeFitKey(request) ? fit : null};
}

async function loadTradeFit(force = false) {
  if (state.simulationRunning) return;
  const {request, fit: known} = tradeFitCurrent();
  if (!request.without.length && !request.adding.length) return;
  if (known && !force && known.status !== "error") return;
  // OFFER-PROTO-1215: a deal asked about before (an undo, a player put back) answers at once from what is known.
  const ready = globalThis.RosterFit?.cached(request);
  const fit = {key: tradeFitKey(request), status: ready ? "ready" : "loading", data: ready || null};
  state.tradeFit = fit;
  tradeFitRefresh();
  if (ready) return;
  const save = state.currentSave;
  try {
    const data = await globalThis.RosterFit.load(request);
    if (data === null) { if (state.tradeFit === fit) state.tradeFit = null; return; }
    fit.data = data;
    fit.status = "ready";
  } catch (error) {
    fit.status = "error";
  }
  // An answer that comes back after the deal changed is kept for later but not shown.
  if (state.tradeFit === fit && save === state.currentSave) tradeFitRefresh();
}

// The counter-offer's own fit read, for the differences against your offer. PASS61-DESK: in a conversation, his deal on
// the table while you change the tiles (TradeOffer.theirTable), three teams too.
function tradeCounterRequest() {
  const proposal = globalThis.TradeOffer?.theirTable?.() || state.tradeCandidate?.counter_offer?.proposal;
  if (!proposal) return null;
  const players = assets => (assets || []).filter(asset => asset.kind === "player").map(asset => String(asset.id || asset.value)).sort();
  if (proposal.transfers) {
    const legs = proposal.transfers;
    return {without: players(legs.filter(leg => teamLabel(leg.from_team_id) === userTeam()).flatMap(leg => leg.assets || [])),
      adding: players(legs.filter(leg => teamLabel(leg.to_team_id) === userTeam()).flatMap(leg => leg.assets || []))};
  }
  const userIsFrom = teamLabel(proposal.from_team_id) === userTeam();
  return {without: players(userIsFrom ? proposal.from_assets : proposal.to_assets), adding: players(userIsFrom ? proposal.to_assets : proposal.from_assets)};
}
async function loadCounterFit() {
  if (state.simulationRunning) return;
  const request = tradeCounterRequest();
  if (!request || (!request.without.length && !request.adding.length)) return;
  const key = tradeFitKey(request);
  if (state.tradeCounterFit?.key === key && state.tradeCounterFit.status !== "error") return;
  const ready = globalThis.RosterFit?.cached(request);
  const fit = {key, status: ready ? "ready" : "loading", data: ready || null};
  state.tradeCounterFit = fit;
  if (ready) { tradeFitRefresh(); return; }
  const save = state.currentSave;
  try {
    const data = await globalThis.RosterFit.load(request);
    if (data === null) { if (state.tradeCounterFit === fit) state.tradeCounterFit = null; return; }
    fit.data = data;
    fit.status = "ready";
  } catch (error) {
    fit.status = "error";
  }
  if (state.tradeCounterFit === fit && save === state.currentSave) tradeFitRefresh();
}

// OFFER-PROTO-1215: the deal's one line beside its answer is its biggest change for a teammate who stays (no tally of
// pluses and clashes: a count said nothing about which mattered). Nothing changes, nothing is shown.
function tradeFitHintHtml() {
  const {fit} = tradeFitCurrent();
  if (!fit || fit.status !== "ready") return "";
  const line = globalThis.RosterFit?.headline(fit.data);
  if (!line) return "";
  return `<button type="button" class="tr-fit-link" data-trade-fit-open title="What the deal changes for the players who stay"><span class="rf-hint is-${escapeAttr(line.tone)}"><span class="rf-mark" aria-hidden="true"></span><span>${escapeHtml(line.text)}</span></span> <i aria-hidden="true">›</i></button>`;
}

// "What it does" › The team: what changes for each player who stays, once per name, the clear changes first; what a
// backup still covers is one quiet line.
function tradeFitSectionHtml() {
  const {request, fit} = tradeFitCurrent();
  if (!request.without.length && !request.adding.length) return "";
  if (!fit || fit.status === "loading") return `<section class="tr-fit"><h4>Fit with your team</h4><p class="tr-effect-wait" role="status">Working out the fit…</p></section>`;
  if (fit.status === "error") return `<section class="tr-fit"><h4>Fit with your team</h4><p class="tr-effect-wait">The fit could not be worked out. <button type="button" class="tr-text-button" data-trade-fit-retry>Try again</button></p></section>`;
  const {rows} = globalThis.RosterFit.changeRows(fit.data, {limit: 5});
  return `<section class="tr-fit" aria-label="Fit with your team"><h4>Fit with your team</h4>${rows.length ? globalThis.RosterFit.list(rows) : `<p class="tr-fit-quiet">Nothing the game counts changes for the players who stay.</p>`}${tradeFitMapHtml(request)}</section>`;
}

// PASS 6 (user, Dec 15): the five now and the five the game will play after the deal (trade-fit.js, the fit map's read
// of the move): place by place, the projected role of each player who moves, what the five changes, and the links it
// gains and loses, with the full map one click away. Replaces PASS 5's "On the floor after the deal" list.
function tradeFitMapHtml(request) {
  if (!globalThis.TradeFit || !request.adding.length && !request.without.length) return "";
  const data = TradeFit.get(request);
  if (data) return TradeFit.summaryHtml(data, request);
  // Asked once per deal: a read that failed (or came back empty) waits for the deal to change (review, Dec 15:
  // each redraw asked again, without end).
  const known = state.tradeFitMap;
  if (known?.key === tradeFitKey(request) && known.status !== "loading") return "";
  loadTradeFitMap(request).catch(() => {});
  return "";
}
async function loadTradeFitMap(request) {
  if (state.simulationRunning || !globalThis.TradeFit) return;
  const key = tradeFitKey(request);
  if (state.tradeFitMap?.key === key && state.tradeFitMap.status === "loading") return;
  const map = {key, status: "loading"};
  state.tradeFitMap = map;
  try {
    await TradeFit.load(request);
    map.status = "ready";
  } catch (error) {
    map.status = "error";
  }
  // Only the deal on the page now is drawn: an answer for a deal since changed waits in TradeFit for a later visit.
  if (state.tradeFitMap === map && tradeFitKey(tradeFitRequest()) === key) tradeFitRefresh();
}

// PASS 6: an offer or a talk's proposal on the desk gets the Fit map for the deal (the five now and after it), beside
// its package: in a talk before its insights or its moves, in an offer before Decline and Accept.
function tradeFitOfferCard(html, offer) {
  const button = globalThis.TradeFit?.offerButton(offer?.talk ? offer.talk.current?.proposal : offer?.proposal) || "";
  if (!button || (offer?.talk && offer.talk.stage !== "offer")) return html;
  for (const spot of ['<div class="tt-insights">', '<div class="tt-moves', '<div class="incoming-offer-analysis-row">']) {
    const at = html.indexOf(spot);
    if (at >= 0) return html.slice(0, at) + button + html.slice(at);
  }
  const end = html.lastIndexOf("</article>");
  return end >= 0 ? html.slice(0, end) + button + html.slice(end) : html + button;
}

// What the counter changes in the fit versus your own offer: the clear lines one has and the other doesn't.
function tradeFitDifferences(own, counter) {
  const mine = new Set(globalThis.RosterFit?.loudTexts(own) || []), theirs = new Set(globalThis.RosterFit?.loudTexts(counter) || []);
  const word = globalThis.TradeOffer?.theirTable?.() ? "their offer" : "their counter";   // PASS61-DESK: in a conversation
  return [...[...theirs].filter(text => !mine.has(text)).map(text => `With ${word}: ${text}.`),
    ...[...mine].filter(text => !theirs.has(text)).map(text => `${word[0].toUpperCase()}${word.slice(1)} avoids: ${text}.`)];
}
function tradeCounterFitHtml() {
  const own = tradeFitCurrent().fit, counter = state.tradeCounterFit;
  const request = tradeCounterRequest();
  if (!own || own.status !== "ready" || !request || !counter || counter.key !== tradeFitKey(request) || counter.status !== "ready") return "";
  const lines = tradeFitDifferences(own.data, counter.data);
  if (!lines.length) return "";
  return lines.slice(0, 2).map(line => `<p class="tr-fit-counter-line">${escapeHtml(line)}</p>`).join("") + (lines.length > 2 ? `<p class="tr-fit-quiet">${lines.length - 2} more in the fit</p>` : "");
}

// Fill every Fit slot on the page from what is known (a fetch that finishes while the page is open redraws only these).
function tradeFitRefresh() {
  if (state.modal?.kind !== "tradeRoom") return;
  document.querySelectorAll("[data-trade-fit-slot]").forEach(node => {
    const kind = node.dataset.tradeFitSlot;
    node.innerHTML = kind === "hint" ? tradeFitHintHtml() : kind === "counter" ? tradeCounterFitHtml() : kind === "map" ? (globalThis.TradeFit?.button(tradeFitRequest()) || "") : tradeFitSectionHtml();
  });
}
// After the trade page is drawn: put the hint and the counter lines in their places and fetch what they need. PASS 6:
// the steps bar holds the Fit map for the deal as it stands (read a moment after the deal stops changing).
// PASS7 (locker room): a few plain lines in the side panel on how your players are likely to take the deal. Nothing is
// drawn unless there is something to say (a face of the team, a close friend, a recent commitment, a granted request,
// a player who has been trouble), and never a number: the real reaction depends on each player.
function tradeLockerPaint(aside, lines) {
  aside?.querySelector(".tr-locker")?.remove();
  if (!aside || !lines?.length) return;
  // PASS14: why buyers offer less sits above the room's reaction: it is about the price, not the room.
  const price = lines.filter(line => line.tone === "price").map(line => `<p class="tr-price-why">${escapeHtml(line.text)}</p>`).join("");
  const room = lines.filter(line => line.tone !== "price");
  const list = room.length ? `<h4>Locker room</h4><ul>${room.map(line => `<li${line.tone === "calm" ? ' class="is-calm"' : ""}>${escapeHtml(line.text)}</li>`).join("")}</ul>` : "";
  const html = `<section class="tr-locker" aria-label="${room.length ? "Locker room" : "Price"}">${price}${list}</section>`;
  const actions = aside.querySelector(".tr-verdict-actions");
  if (actions) actions.insertAdjacentHTML("beforebegin", html); else aside.insertAdjacentHTML("beforeend", html);
}

function tradeLockerAfterRender(body, view) {
  if (view !== "deal" || state.tradeTab !== "builder") return;
  const aside = body.querySelector(".tr-verdict");
  const request = tradeImpactRequest();
  if (!aside || !request.moves.length) return;
  const key = JSON.stringify([state.currentSave, state.home?.save?.current_date, request]);
  const cached = state.tradeLocker;
  if (cached?.key === key) {
    if (cached.status === "ready") tradeLockerPaint(aside, cached.lines);
  } else {
    const entry = {key, status: "loading", lines: []};
    state.tradeLocker = entry;
    action("trade_locker_note", {...savePayload(), ...request}).then(result => {
      entry.status = "ready";
      entry.lines = result?.lines || [];
      if (state.tradeLocker === entry && state.modal?.kind === "tradeRoom" && state.tradeView === "deal") tradeLockerPaint(document.querySelector("#modalRoot .tr-verdict"), entry.lines);
    }).catch(() => { entry.status = "error"; });
  }
  // The talks panel redraws itself inside the aside: put the note back when it does.
  if (typeof MutationObserver === "function" && !aside.dataset.lockerWatch) {
    aside.dataset.lockerWatch = "1";
    new MutationObserver(() => {
      const now = state.tradeLocker;
      if (now?.status === "ready" && now.lines.length && !aside.querySelector(".tr-locker") && aside.isConnected) tradeLockerPaint(aside, now.lines);
    }).observe(aside, {childList: true, subtree: true});
  }
}

function tradeFitAfterRender(body, view) {
  if (state.tradeTab !== "builder") return;
  if (globalThis.TradeFit) {
    const request = tradeFitRequest();
    TradeFit.prefetch(request);
    if (!body.querySelector('[data-trade-fit-slot="map"]')) body.querySelector(".tr-steps-onward")?.insertAdjacentHTML("beforebegin", `<span class="tr-fit-map-slot" data-trade-fit-slot="map">${TradeFit.button(request)}</span>`);
  }
  if (view === "deal") {
    body.querySelector(".tr-verdict #tradeRead")?.insertAdjacentHTML("afterend", `<div class="tr-fit-hint" data-trade-fit-slot="hint">${tradeFitHintHtml()}</div>`);
    body.querySelector("#editCounterTrade")?.closest(".trade-counter-offer")?.querySelector("p")?.insertAdjacentHTML("afterend", `<div class="tr-fit-counter" data-trade-fit-slot="counter">${tradeCounterFitHtml()}</div>`);
  }
  if (view === "deal" || view === "effect") {
    loadTradeFit().catch(() => {});
    if (view === "deal" && tradeCounterRequest()) loadCounterFit().catch(() => {});
  }
}
if (typeof document !== "undefined") {
  document.addEventListener("click", (event) => {
    if (event.target.closest?.("[data-trade-fit-retry]")) { state.tradeFitMap = null; loadTradeFit(true).catch(() => {}); return; }
    if (!event.target.closest?.("[data-trade-fit-open]") || state.modal?.kind !== "tradeRoom") return;
    state.tradeView = "effect"; state.tradeEffectTab = "team"; state.tradeIdentityTeam = "from";
    renderTradeRoom();
  });
}
