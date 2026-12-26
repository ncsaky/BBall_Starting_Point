/* app-trade-tiles.js: trade asset picking, deal tiles, offer and evaluation cards, staff and prospect card pieces. Split out of app.js (2026-11-30); loads after it, in index.html order. */
function wireTradeAssetControls(root) {
  wireTradePickTerms(root);
  root.querySelectorAll("[data-asset-side]").forEach((button) => {
    button.addEventListener("click", () => {
      toggleAsset(button.dataset.assetSide, button.dataset.assetKind, button.dataset.assetId);
      // The box flips on its own when clicked. If toggleAsset stopped early (the five-asset search limit, a locked talk subject)
      // nothing redrew it, so it would show a choice the deal doesn't hold: put it back to what the deal holds.
      if (button.isConnected && "checked" in button) {
        const held = selectedList(button.dataset.assetSide).some(item => String(item.id) === String(button.dataset.assetId));
        if (button.checked !== held) button.checked = held;
      }
    });
  });
  // A click anywhere on a list row adds or removes it (the name, contract details and controls keep their own clicks).
  root.querySelectorAll("tr[data-trade-row]").forEach(row => row.addEventListener("click", event => {
    if (event.target.closest("button, input, select, summary, details, a, label")) return;
    row.querySelector("[data-asset-side]")?.click();
  }));
  root.querySelectorAll("[data-remove-side]").forEach((button) => {
    button.addEventListener("click", () => removeAsset(button.dataset.removeSide, button.dataset.assetId));
  });
  // Round 8: the asset list scrolls again (the user allows it here), so no pages.
  root.querySelectorAll("[data-asset-filter-side]").forEach((control) => {
    const apply = value => { state.tradeAssetFilters ||= {}; state.tradeAssetFilters[control.dataset.assetFilterSide] = value || "all"; if (state.tradeAssetPages) state.tradeAssetPages[control.dataset.assetFilterSide] = 0; renderTradeRoom(); };
    if (control.tagName === "SELECT") control.addEventListener("change", () => apply(control.value));
    else control.addEventListener("click", () => apply(control.dataset.assetFilter));
  });
  root.querySelectorAll("[data-trade-columns]").forEach((button) => button.addEventListener("click", () => {
    // Tick boxes, as on Home's depth chart: any number at once, never none. The list keeps its order.
    const view = button.dataset.tradeColumns, shown = tradeShownViews();
    const next = shown.includes(view) ? shown.filter(id => id !== view) : [...shown, view];
    if (!next.length) return;
    state.tradeAssetViews = next;
    renderTradeRoom();
  }));
  root.querySelectorAll("th[data-trade-sort]").forEach((header) => {
    const sort = () => {
      const side = header.dataset.tradeSortSide, key = header.dataset.tradeSort;
      state.tradeAssetSorts ||= {};
      const current = state.tradeAssetSorts[side] || {key: "value", dir: "desc"};
      state.tradeAssetSorts[side] = {key, dir: current.key === key ? (current.dir === "asc" ? "desc" : "asc") : TRADE_ASSET_ASCENDING.has(key) ? "asc" : "desc"};
      if (state.tradeAssetPages) state.tradeAssetPages[side] = 0;
      renderTradeRoom();
    };
    header.addEventListener("click", sort);
    header.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); sort(); } });
  });
  root.querySelectorAll("[data-trade-destination]").forEach(select => select.addEventListener("change", () => {
    state.tradeAssetRoutes ||= {};
    state.tradeAssetRoutes[select.dataset.tradeDestination] = select.value;
    state.tradeCandidate = null;
    state.tradeIdentityPreview = null;
    renderTradeRoom();
  }));
}

function tradeCapStrip(cap) {
  const payroll = Number(cap.salary_total_millions || 0);
  const taxRoom = Number(cap.tax_space_millions || 0);
  const hardRoom = Number(cap.hard_cap_space_millions || 0);
  const limit = Math.max(1, payroll + Math.max(0, hardRoom));
  const payrollWidth = clampNumber((payroll / limit) * 100, 5, 100);
  return `
    <div class="trade-cap-strip">
      <div><span>Payroll</span><strong>${money(payroll)}</strong></div>
      <div class="${taxRoom < 0 ? "negative" : "positive"}"><span>Tax room</span><strong>${signedMoney(taxRoom)}</strong></div>
      <div class="${hardRoom < 0 ? "negative" : "positive"}"><span>Hard-cap room</span><strong>${signedMoney(hardRoom)}</strong></div>
      <i><b style="width:${payrollWidth.toFixed(1)}%"></b></i>
    </div>`;
}

function selectedTradeValue(items) {
  return items.reduce((sum, item) => sum + Number(item.trade_value || 0), 0);
}

function selectedPackage(title, items, side, team, teamPayload = null) {
  const total = selectedTradeValue(items);
  return `
    <section class="trade-selected-package ${teamPayload ? "trade-builder-package" : ""}" ${teamBrandStyle(team)}>
      ${teamPayload ? `<header class="trade-package-builder-header">
        ${tradeTeamHeading(team, teamPayload)}
        <div class="trade-package-total"><span>${escapeHtml(title)}</span><strong>${total.toFixed(1)}</strong></div>
      </header>` : `<header>
        <div>${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : ""}<span>${escapeHtml(title)}</span></div>
        <strong>${total.toFixed(1)}</strong>
      </header>`}
      <div class="trade-selected-list" data-trade-scroll="selected-${escapeAttr(side)}" tabindex="0" aria-label="${escapeAttr(title)}">
        ${items.length ? tradeAssetTable(items, {removeSide:side, label:title, routeFrom:(state.tradeAdditionalTeams || []).length ? team : null}) : `<div class="trade-package-empty"><p>No assets selected</p></div>`}
      </div>
    </section>`;
}

function tradePackageBalance(outgoing, incoming, outgoingTeam, incomingTeam) {
  const outValue = selectedTradeValue(outgoing);
  const inValue = selectedTradeValue(incoming);
  const maxValue = Math.max(1, outValue, inValue);
  const delta = inValue - outValue;
  return `
    <div class="trade-package-balance">
      <div class="trade-balance-labels"><span>${escapeHtml(outgoingTeam)} sends <b>${outValue.toFixed(1)}</b></span><strong class="${Math.abs(delta) < 5 ? "balanced" : delta > 0 ? "positive" : "negative"}">${delta >= 0 ? "+" : ""}${delta.toFixed(1)}</strong><span>${escapeHtml(incomingTeam)} sends <b>${inValue.toFixed(1)}</b></span></div>
      <div class="trade-balance-track"><i class="outgoing" style="width:${(outValue / maxValue * 50).toFixed(1)}%"></i><b></b><i class="incoming" style="width:${(inValue / maxValue * 50).toFixed(1)}%"></i></div>
      <small>Owner-context estimate · final evaluation includes fit, role, contract, and team direction</small>
    </div>`;
}

// A swap right belongs with its pick (UI notes Dec 11: "How is it possible to hold a swap right but not the pick? ...
// Trying to trade the swap right obviously means trading the right to whatever pick is involved"). A team's swap right
// shows inside the row of a pick it swaps, and when that pick leaves and the team would own neither pick of the pair,
// the right goes with it: the game's own rule (transactions.split_swap_right_issues), applied as you pick.
function tradeSwapRightsFor(payload, pickId) {
  return (payload?.assets || []).filter((asset) => asset.kind === "pick_swap" && (asset.pick_ids || []).includes(pickId));
}

function tradeSwapMergedIds(payload) {
  const picks = new Set((payload?.assets || []).filter((asset) => asset.kind === "pick").map((asset) => asset.id));
  return new Set((payload?.assets || []).filter((asset) => asset.kind === "pick_swap" && (asset.pick_ids || []).some((pid) => picks.has(pid))).map((asset) => asset.id));
}

// The tiles of a side: a swap right going with its pick is shown in the pick's tile, its value added in.
function tradeTilesMerged(selected) {
  const picks = new Set((selected || []).filter((item) => item.kind === "pick").map((item) => item.id));
  const merged = (selected || []).filter((item) => item.kind === "pick_swap" && (item.pick_ids || []).some((pid) => picks.has(pid)));
  return (selected || []).filter((item) => !merged.includes(item)).map((item) => {
    if (item.kind !== "pick") return item;
    const rights = merged.filter((right) => right.pick_ids[0] === item.id || (right.pick_ids.includes(item.id) && !picks.has(right.pick_ids[0])));
    return rights.length ? {...item, trade_value: Number(item.trade_value || 0) + rights.reduce((sum, right) => sum + Number(right.trade_value || 0), 0)} : item;
  });
}

function settleAllSwapRights() {
  const sides = typeof tradeWorkspaceParticipants === "function" ? tradeWorkspaceParticipants().map((row) => row.side) : ["from", "to"];
  sides.forEach(settleSwapRights);
}

function settleSwapRights(side) {
  const payload = tradeSidePayload(side);
  const list = selectedList(side);
  const team = typeof tradeWorkspaceParticipants === "function" ? tradeWorkspaceParticipants().find((row) => row.side === side)?.team : "";
  const sending = new Set(list.filter((item) => item.kind === "pick").map((item) => item.id));
  const owned = new Set((payload.assets || []).filter((asset) => asset.kind === "pick").map((asset) => asset.id));
  const coming = new Set(typeof tradeReceivedAssets === "function" && team ? tradeReceivedAssets(team).filter((item) => item.kind === "pick").map((item) => item.id) : []);
  for (const right of (payload.assets || []).filter((asset) => asset.kind === "pick_swap" && (asset.pick_ids || []).length)) {
    const pair = right.pick_ids;
    const leaving = pair.some((pid) => sending.has(pid));
    const keepsOne = pair.some((pid) => (owned.has(pid) && !sending.has(pid)) || coming.has(pid));
    const at = list.findIndex((item) => item.id === right.id);
    if (leaving && !keepsOne && at < 0) {
      list.push({...right, value: right.value || right.id, label: right.label || right.id, trade_value: Number(right.trade_value || 0), _with_pick: true});
      // In a trade of three or more teams it goes where its pick goes.
      const pick = list.find((item) => item.kind === "pick" && pair.includes(item.id));
      if (pick && team && state.tradeAssetRoutes?.[tradeRouteKey(team, pick)]) state.tradeAssetRoutes[tradeRouteKey(team, right)] = state.tradeAssetRoutes[tradeRouteKey(team, pick)];
    } else if (at >= 0 && list[at]._with_pick && (!leaving || keepsOne)) list.splice(at, 1);
  }
}

function toggleAsset(side, kind, id) {
  const source = tradeSidePayload(side);
  const asset = (source.assets || []).find((item) => item.id === id && item.kind === kind);
  if (!asset) return;
  const list = selectedList(side);
  const existing = list.findIndex((item) => item.id === id);
  if (existing >= 0 && talkSubjectLocked(side, id)) return;
  if (existing >= 0) list.splice(existing, 1);
  else {
    if (state.tradeTab === "finder" && list.filter((item) => !item._with_pick).length >= 5) return showToast("Trade Finder can search up to five assets at once.", true);
    state.tradeFreshAsset = `${side}:${asset.kind}:${asset.id}`;
    // PASS61-DESK: protections and swap rights in talks too (a counter carries its conditions).
    if (state.tradeTab !== "finder" && asset.kind === "pick" && globalThis.TradePickTerms?.eligible(asset)) state.tradePickTermsFor = asset.id;
    list.push({
      ...asset,
      kind: asset.kind,
      id: asset.id,
      value: asset.value || asset.id,
      label: asset.label || asset.name || asset.id,
      trade_value: Number(asset.trade_value || 0),
      position: asset.position || "",
      season: asset.season,
      round: asset.round,
      original_team_id: asset.original_team_id,
      original_team_abbrev: asset.original_team_abbrev,
      original_team_ids: asset.original_team_ids || [],
      original_team_abbrevs: asset.original_team_abbrevs || [],
      protection_summary: asset.protection_summary,
      condition_summary: asset.condition_summary,
      salary_by_year: asset.salary_by_year || {},
      option_by_year: asset.option_by_year || {},
      ratings: asset.ratings || {},
      overall: asset.ratings?.overall ?? asset.overall,
      pick_ids: asset.pick_ids,
    });
  }
  settleAllSwapRights();
  state.tradeCandidate = null;
  pruneTradePickRules();
  if (state.tradeTab === "finder") {
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
  }
  renderTradeRoom();
}

function selectedList(side) {
  if (String(side).startsWith("extra:")) {
    state.tradeExtraSelections ||= {};
    return state.tradeExtraSelections[String(side).slice(6)] ||= [];
  }
  return side === "from" ? state.selectedFrom : state.selectedTo;
}

// In trade talks the player the talks are about stays in the deal (trade_talks.your_package keeps him). PASS61-DESK:
// the conversation open in the Builder says who he is and on which side (TradeOffer.subject, trade-offer.js).
function isTalkSubject(side, id) {
  const lock = globalThis.TradeOffer?.subject?.();
  return Boolean(lock && side === lock.side && String(id) === String(lock.id));
}

function talkSubjectLocked(side, id) {
  if (!isTalkSubject(side, id)) return false;
  const who = selectedList(side).find((item) => String(item.id) === String(id));
  showToast(`These talks are about ${who?.name || "him"}: he stays in the deal.`, true);
  return true;
}

function removeAsset(side, id) {
  if (talkSubjectLocked(side, id)) return;
  const list = selectedList(side);
  const idx = list.findIndex((item) => item.id === id);
  if (idx >= 0) list.splice(idx, 1);
  settleAllSwapRights();
  pruneTradePickRules();
  state.tradeCandidate = null;
  if (state.tradeTab === "finder") {
    state.tradeResults = [];
    state.tradeSearchCompleted = false;
  }
  renderTradeRoom();
}

function assetSpec(asset) {
  return { kind: asset.kind, value: asset.value || asset.id };
}

// The other side's answer, at a glance: a half-dial, one headline word and one short line. PASS6-NEGO: a Check in the
// Builder is private, so it carries the assistant GM's read of each team (candidate.private_read: Would likely accept,
// Close, They'd want more, Well short, Not interested) and never their exact numbers; the needle sits at the read's
// place (left of the price mark when short, on it when it could go either way, right of it when he should take it).
// A deal the other side already said yes to (a Trade Finder deal) keeps Accept Trade. Everything else (the trade rules,
// how well your assistant knows that office, what he remembers of your offers) sits behind Details.
function tradeReadout(candidate, waiting = "Not asked yet") {
  const dial = (score, tone, label) => {
    const point = value => { const angle = Math.PI * (1 - value / 100); return [(90 + 70 * Math.cos(angle)).toFixed(1), (86 - 70 * Math.sin(angle)).toFixed(1)]; };
    const arc = (from, to, cls) => { const [x1, y1] = point(from), [x2, y2] = point(to); return `<path class="${cls}" d="M${x1} ${y1} A70 70 0 0 1 ${x2} ${y2}" />`; };
    const needle = score === null ? "" : `<g class="tr-dial-needle" style="--tr-needle:${(score * 1.8 - 90).toFixed(1)}deg"><line x1="90" y1="86" x2="90" y2="26" /><circle cx="90" cy="86" r="5" /></g>`;
    return `<svg class="tr-dial is-${tone}" viewBox="0 0 180 96" role="img" aria-label="${escapeHtml(label)}">${arc(0, 33, "tr-dial-far")}${arc(33, 49.4, "tr-dial-near")}${arc(50.6, 100, "tr-dial-yes")}<line class="tr-dial-price" x1="90" y1="8" x2="90" y2="24" />${needle}</svg>`;
  };
  if (!candidate) return `<div class="trade-evaluation-board tr-answer is-waiting" aria-live="polite">${dial(null, "waiting", waiting)}<strong class="tr-answer-word">${escapeHtml(waiting)}</strong></div>`;
  if (candidate.private_read) return tradeReadMarkup(candidate, candidate.private_read, dial);
  const legal = candidate.legality?.status || "unknown";
  const userId = state.home?.save?.user_team?.id;
  const partners = (candidate.evaluations || []).filter(row => row.perspective_team_id !== userId && teamLabel(row.perspective_team_id) !== userTeam());
  const canApply = legal === "legal" && partners.length > 0 && partners.every(row => row.accepted);
  const counter = canApply ? "" : tradeCounterOffer(candidate.counter_offer, candidate.counter_closed);
  const hasCounter = !canApply && Boolean(candidate.counter_offer?.proposal && !candidate.counter_offer.proposal.transfers);
  // PASS61-DESK: a team another person runs (multiplayer) keeps its numbers, as before Pass 6: its margin over its
  // price moves the needle and is said. A computer team's stay out (Pass 6).
  const person = row => !row.willingness_hidden && typeof tradePeopleRun === "function" && tradePeopleRun(row.perspective_team_id);
  const margins = partners.length && partners.every(person) ? partners.map(tradeMarginOf).filter(value => value !== null) : [];
  const margin = margins.length ? Math.min(...margins) : null;
  // PASS1-1213: a team that says no never has the needle in the green, even when the value clears its line.
  const rawScore = margin === null ? (canApply ? 72 : legal === "legal" ? 30 : null) : Math.max(2, Math.min(98, 50 + margin * 4.5));
  const score = rawScore !== null && !canApply && margin !== null ? Math.min(rawScore, 44) : rawScore;
  const refusal = partners.map(row => row.value_line_refusal).find(Boolean);
  const tone = legal !== "legal" ? "blocked" : canApply ? "yes" : hasCounter ? "counter" : "no";
  const word = legal !== "legal" ? "Not possible" : canApply ? (partners.length > 1 ? "All accept" : "Accepts") : hasCounter ? "Counters" : "Declines";
  const issues = [...(candidate.legality?.issues || []), ...(candidate.legality?.manual_review || [])];
  const reasons = partners.flatMap(row => (row.decision_reasons || []).filter(reason => person(row) || !/^net value/i.test(String(reason))));
  const line = legal !== "legal" ? textValue(issues[0] || "A trade rule blocks this deal.")
    : candidate.final_declined ? "Final offer declined."
    : !canApply && refusal ? textValue(refusal)
    : margin !== null && !(!canApply && margin >= 0 && reasons.length) ? `${Math.abs(margin).toFixed(1)} ${margin >= 0 ? "above" : "short of"} their price`
    : !canApply && reasons.length ? textValue(reasons[0]) : "";
  const many = partners.length > 1 ? `<ul class="tr-answer-teams">${partners.map(row => `<li class="${row.accepted ? "is-yes" : "is-no"}"><b>${escapeHtml(row.team_abbrev || teamLabel(row.perspective_team_id))}</b><span>${row.accepted ? "Yes" : "No"}</span>${tradeMarginMark(row, person(row))}</li>`).join("")}</ul>` : "";
  const details = [
    tradeLegalityBadge(candidate),
    tradeLegalityIssues(candidate),
    candidate.final_declined ? `<div class="trade-counter-offer trade-legality-issues"><strong>Final offer declined:</strong> ${escapeHtml(textValue(candidate.final_declined))}</div>` : "",
    candidate.partner_read ? frontOfficeReadMarkup(candidate.partner_read, "Your assistant GM's read") : "",
  ].join("");
  return `
    <div class="trade-evaluation-board tr-answer is-${tone}${hasCounter ? " has-counter" : ""}" aria-live="polite">
      ${dial(score, tone, word)}
      <strong class="tr-answer-word">${escapeHtml(word)}</strong>
      ${line ? `<span class="tr-answer-line">${escapeHtml(line)}</span>` : ""}
      ${many}
      ${candidate.market_competition?.text ? `<div class="trade-market-competition${candidate.market_competition.beaten ? " is-beaten" : ""}">${escapeHtml(textValue(candidate.market_competition.text))}</div>` : ""}
      ${canApply ? `<button type="button" id="applyBuiltTrade" class="tr-button is-primary trade-execute-button">Accept Trade</button>` : ""}
      ${counter}
      ${details.trim() ? `<details class="tr-details"><summary>Details</summary>${details}</details>` : ""}
    </div>`;
}

// PASS61-DESK: teams other people run (multiplayer). Their numbers are theirs to see in a deal with you, as before
// Pass 6; only computer teams' willingness is kept back (the server hides it: trade_offers.hide_willingness).
function tradePeopleRun(team) {
  const managers = (typeof state !== "undefined" ? state.multiplayer?.league?.managers : null) || [];
  const label = value => (typeof teamLabel === "function" ? teamLabel(value) : value);
  return Boolean(team) && managers.some(row => row.team_id && (row.team_id === team || label(row.team_id) === label(team)));
}

// One team's value margin over its price: what it gets minus what it gives (plus strategy and its manager's lean),
// against the price the deal needs; null when its numbers are not in the answer.
function tradeMarginOf(row) {
  const notes = String(row.notes || "");
  const read = pattern => { const match = notes.match(pattern); return match ? Number(match[1]) : null; };
  const known = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
  const net = known(row.net_value) ?? read(/net\s+([+-]?\d+(?:\.\d+)?)/i);
  const threshold = row.incoming_asset_value == null ? read(/threshold\s+([+-]?\d+(?:\.\d+)?)/i) ?? known(row.acceptance_threshold) : known(row.acceptance_threshold);
  return net !== null && threshold !== null ? net - threshold : null;
}

function tradeMarginMark(row, shown) {
  if (!shown) return "";
  const margin = tradeMarginOf(row);
  return `<em>${margin === null ? "—" : `${margin >= 0 ? "+" : "−"}${Math.abs(margin).toFixed(1)}`}</em>`;
}

// PASS6-NEGO: the private read (trade_offers.private_read). A deal the rules block says so first, then how he would
// see it if it were legal.
function tradeReadMarkup(candidate, read, dial) {
  const bands = globalThis.TradeOffer?.BANDS || {yes: {score: 78, tone: "yes"}, close: {score: 50, tone: "counter"}, more: {score: 36, tone: "no"}, short: {score: 17, tone: "no"}, no: {score: 6, tone: "no"}};
  const legal = read.legal !== false;
  const band = bands[read.band] || null;
  const tone = legal ? band?.tone || "no" : "blocked";
  const word = textValue(read.word || "");
  const teams = read.teams || [];
  const ifLegal = !legal && read.if_legal ? `<span class="tr-answer-if">If it were legal: <b>${escapeHtml(textValue(read.if_legal))}</b></span>` : "";
  // PASS61-DESK: a team another person runs is not read: its own answer and numbers are listed with the others.
  const people = (candidate.evaluations || []).filter(row => row.perspective_team_id && !row.willingness_hidden && typeof tradePeopleRun === "function" && tradePeopleRun(row.perspective_team_id));
  const peopleRows = people.map(row => `<li class="${row.accepted ? "is-yes" : "is-no"}"><b>${escapeHtml(row.team_abbrev || teamLabel(row.perspective_team_id))}</b><span>${row.accepted ? "Yes" : "No"}</span>${tradeMarginMark(row, true)}</li>`).join("");
  const many = teams.length + people.length > 1 ? `<ul class="tr-answer-teams">${teams.map(row => `<li class="is-${escapeAttr(row.band)}"><b>${escapeHtml(row.abbrev || teamLabel(row.team_id))}</b><span>${escapeHtml(textValue(row.word))}</span></li>`).join("")}${peopleRows}</ul>` : "";
  const notes = [...new Set(teams.flatMap(row => [row.market, row.memory]).filter(Boolean))];
  const known = [...new Set(teams.map(row => `${row.abbrev}: ${String(row.precision_words || "").toLowerCase()}`))];
  const remembered = read.remembered || [];
  const details = [
    tradeLegalityBadge(candidate),
    tradeLegalityIssues(candidate),
    teams.length > 1 || !candidate.partner_read ? `<div class="tr-read-basis"><strong>Your assistant's read</strong><span>${escapeHtml(known.join(" · "))}</span></div>` : "",
    remembered.length ? `<div class="tr-read-memory"><strong>What they remember</strong><ul>${remembered.map(text => `<li>${escapeHtml(textValue(text))}</li>`).join("")}</ul></div>` : "",
    candidate.partner_read ? frontOfficeReadMarkup(candidate.partner_read, "Your assistant GM's read") : "",
  ].join("");
  return `
    <div class="trade-evaluation-board tr-answer tr-read is-${tone}" aria-live="polite">
      ${dial(legal ? band?.score ?? null : null, tone, word)}
      <strong class="tr-answer-word">${escapeHtml(word)}</strong>
      ${read.line ? `<span class="tr-answer-line">${escapeHtml(textValue(read.line))}</span>` : ""}
      ${ifLegal}
      ${globalThis.capNoteMarkup?.(candidate.cap_note) || ""}
      ${many}
      ${notes.map(text => `<div class="trade-market-competition">${escapeHtml(textValue(text))}</div>`).join("")}
      <details class="tr-details"><summary>Details</summary>${details}</details>
    </div>`;
}

// Trade step 3: a partner that is a little short answers with a counter-offer. It is the exact deal the engine
// executes on Accept (the evaluated candidate), so the full package each side sends is listed, not just the change.
// Earlier counters in the same negotiation are listed above it; Edit loads it into the builder to answer it.
function tradeCounterOffer(counter, closed) {
  const earlier = (state.tradeCounterChain?.rounds || []).filter(row => row.text && row.package !== counter?.counter?.package);
  const history = earlier.length ? `<details class="tr-details"><summary>Earlier rounds</summary><ol class="trade-counter-history">${earlier.map(row => `<li>Round ${escapeHtml(textValue(row.round))}: ${escapeHtml(textValue(row.text))}</li>`).join("")}</ol></details>` : "";
  if (closed && !counter) return `<div class="trade-counter-offer trade-legality-issues">${history}<strong>No more counters:</strong> the partner has made its last counter-offer in this negotiation.</div>`;
  if (!counter || !counter.proposal || counter.proposal.transfers) return "";
  const proposal = counter.proposal;
  const names = assets => (assets || []).map(asset => escapeHtml(textValue(asset.label || asset.name || asset.id))).join(", ") || "nothing";
  const round = counter.counter?.rounds;
  return `<div class="trade-counter-offer" aria-live="polite">
      <p><strong>Counter-offer${round > 1 ? ` (round ${escapeHtml(textValue(round))})` : ""}:</strong> ${escapeHtml(textValue(counter.counter?.text || "The partner proposes a different package."))}${counter.counter?.last_round && !counter.counter?.final_offer ? " This is its last counter." : ""}</p>
      <div class="tr-counter-actions"><button type="button" id="declineCounterTrade" class="tr-text-button">Decline</button><button type="button" id="editCounterTrade" class="tr-text-button">Edit</button><button type="button" id="acceptCounterTrade" class="tr-button is-primary trade-execute-button">Accept counter</button></div>
      <details class="tr-details"><summary>Their package</summary><div class="tr-counter-package"><div>${escapeHtml(teamLabel(proposal.from_team_id))} sends: ${names(proposal.from_assets)}</div><div>${escapeHtml(teamLabel(proposal.to_team_id))} sends: ${names(proposal.to_assets)}</div></div></details>
      ${history}
    </div>`;
}

function tradeResultCards(results) {
  // Shopping your own assets, an empty search offers to look again for teams that would take them for less (UI notes
  // Dec 9: "willing to just get rid of").
  const blocked = state.tradeFinderBlocked || [];
  const giveAway = !state.tradeFinderTargetTeam && !state.tradeFinderGaveAway && !blocked.length
    ? `<button type="button" class="tr-button is-primary trade-give-away" data-finder-give-away title="Search again, allowing offers worth less than what you are shopping">Just get rid of it</button>` : "";
  const names = blocked.length > 1 ? `${blocked.slice(0, -1).join(", ")} and ${blocked.at(-1)}` : blocked[0];
  // When each can be moved (UI notes Dec 11: "say when he can be moved"); a day past a deadline still ahead says so.
  const blockedFrom = state.tradeFinderBlockedFrom || [];
  const deadline = typeof tradeDeadlineDate === "function" ? tradeDeadlineDate() : "";
  const today = String(state.home?.save?.current_date || "");
  const day = (value) => (typeof shortDate === "function" ? shortDate(value) : value);
  const dated = blocked.map((name) => {
    const when = blockedFrom.find((row) => row.name === name)?.date;
    if (!when) return null;
    const late = deadline && today && today <= deadline && when > deadline;
    return `${name} can be moved again from ${day(when)}${late ? `, after the ${day(deadline)} trade deadline: not before the offseason` : ""}.`;
  });
  const blockedText = dated.every(Boolean) ? dated.join(" ") : `${names} ${blocked.length > 1 ? "were" : "was"} traded or signed too recently to be moved again.`;
  const near = state.tradeSearchCompleted ? nearLegalSection(state.tradeNearLegal) : "";
  if (!results.length) return (state.tradeSearchCompleted
    ? blocked.length
      ? `<div class="trade-results-empty is-blocked"><strong><i class="trade-block-mark" aria-hidden="true">✕</i>Can't be traded yet</strong><p>${escapeHtml(blockedText)}</p></div>`
    : state.tradeFinderGaveAway && !state.tradeFinderTargetTeam
      ? `<div class="trade-results-empty"><strong>No takers</strong><p>No team would take this package, even for less. Adding a pick to it may help.</p></div>`
      : `<div class="trade-results-empty"><strong>No matching offers</strong><p>No legal, approved trades matched this package and team. Try another team or adjust the selected assets.</p>${giveAway}</div>`
    : `<div class="trade-results-empty"><strong>Select assets to find trades</strong><p>Choose up to five players or draft assets, then search. You can review each returned offer in the builder.</p></div>`) + near;
  return results.map((result, index) => tradeCandidateCard(result, index, "finder")).join("") + near;
}

// TRADE-ANYTHING-ELSE (user, 2026-12-11): offers a team would take on value that break a rule the user can fix, kept
// apart from the legal ones under the team's own words. Each names the rule in plain words; it opens in the builder.
function nearLegalSection(list) {
  if (!list?.length) return "";
  return `<section class="tr-near-legal" aria-label="Offers that break a trade rule"><header class="tr-near-head"><strong>We'd do these if you can make them legal</strong></header>${list.map(nearLegalCard).join("")}</section>`;
}

function nearLegalCard(candidate, index) {
  const proposal = candidate?.proposal || {};
  const rules = (candidate?.near_legal?.rules || []).map(rule => `<li><i class="trade-block-mark" aria-hidden="true">✕</i>${escapeHtml(rule.text)}</li>`).join("");
  return `<article class="trade-candidate-card market is-near-legal">
      <header class="trade-candidate-head"><div><strong>${escapeHtml(`${teamLabel(proposal.from_team_id || "")} ↔ ${teamLabel(proposal.to_team_id || "")}`)}</strong></div><span class="trade-legal-badge review">Breaks a rule</span></header>
      ${globalThis.TradeFresh?.cardNote?.(candidate) || ""}<ul class="tr-near-rules">${rules}</ul>
      <div class="tr-found-body">${incomingOfferPackage(tradeReceipts(proposal))}${tradeFoundPayroll(proposal)}</div>
      <footer><button type="button" data-inspect-near="${index}" class="tr-button is-primary trade-accept-button" ${globalThis.TradeFresh?.cardGone?.(candidate) ? "disabled" : ""}>Open in builder</button></footer>
    </article>`;
}

// "Close, but do you have anything else?" (TRADE-ANYTHING-ELSE, ANYTHING-ELSE-EVERYWHERE): the pieces you can rule
// out as small toggle tiles; the ones switched on are the ones you don't want. One group (a list of assets), or several
// ([{label, part, assets}]: a three-team deal, one team's part at a time: picking a piece of another part clears the
// first). Used by trade talks and by the finder's cards.
function unwantedPickerMarkup(input, label = "Not interested in") {
  const groups = Array.isArray(input) && Array.isArray(input[0]?.assets) ? input : [{label, part: "", assets: input || []}];
  const chip = (asset, part) => {
    const id = String(asset.id || asset.value || "");
    const data = `data-unwanted-id="${escapeAttr(id)}" data-unwanted-part="${escapeAttr(part || "")}" aria-pressed="false"`;
    if (asset.kind === "player") {
      const face = typeof playerHeadshotMarkup === "function" ? playerHeadshotMarkup(asset, "tt-chip-face") : "";
      const sub = [asset.position, asset.age != null ? asset.age : ""].filter(v => v !== "" && v != null).join(" · ");
      return `<button type="button" class="tt-pick" ${data}><span class="tt-pick-face">${face}</span><span class="tt-pick-text"><strong>${escapeHtml(asset.name || asset.label || id)}</strong><small>${escapeHtml(sub)}</small></span></button>`;
    }
    const text = tradePickText(asset);
    return `<button type="button" class="tt-pick is-draft" ${data}><span class="tt-pick-text"><strong>${escapeHtml(text.short)}</strong>${text.note ? `<small>${escapeHtml(text.note)}</small>` : ""}</span></button>`;
  };
  const body = groups.map(group => `<p class="tr-unwanted-label">${escapeHtml(group.label)}${group.team ? ` <span class="tr-unwanted-team">· ${escapeHtml(group.team)}</span>` : ""}</p><div class="tt-picks">${(group.assets || []).map(asset => chip(asset, group.part)).join("")}</div>`).join("");
  return `<div class="tr-unwanted">${body}<div class="tr-unwanted-moves"><button type="button" class="tr-text-button" data-unwanted-cancel>Cancel</button><button type="button" class="tr-button is-primary" data-unwanted-ask disabled>Ask for something else</button></div></div>`;
}

// The pieces "Anything else?" can ask about in a deal. Two teams: the team's pieces when you sell, yours when you buy.
// Three teams: each other team's part that touches you (what it sends you, what you send it). The pieces the search or
// the talk is about (`locked`) stay out.
function unwantedGroups(proposal, {buying = false, locked = []} = {}) {
  const mine = userTeam();
  const lockedIds = new Set((locked || []).filter(Boolean).map(String));
  const free = assets => (assets || []).filter(asset => !lockedIds.has(String(asset.id || asset.value || "")));
  if (!proposal) return [];
  if (!proposal.transfers) {
    const userIsFrom = teamLabel(proposal.from_team_id || proposal.from_team || "") === mine;
    const assets = free(userIsFrom === buying ? proposal.from_assets : proposal.to_assets);
    return assets.length ? [{label: buying ? "Rather keep" : "Not interested in", part: "", assets}] : [];
  }
  const groups = [];
  for (const leg of proposal.transfers) {
    const from = teamLabel(leg.from_team_id || ""), to = teamLabel(leg.to_team_id || "");
    if (from !== mine && to !== mine) continue;
    const assets = free(leg.assets);
    if (!assets.length) continue;
    const part = `${leg.from_team_id}>${leg.to_team_id}`;
    const same = groups.find(group => group.part === part);
    if (same) same.assets.push(...assets);
    else groups.push(to === mine ? {label: "Not interested in", team: `from ${from}`, part, assets}
      : {label: "Rather keep", team: `going to ${to}`, part, assets});
  }
  return groups;
}

function wireUnwantedPicker(root, onAsk, onCancel) {
  const chosen = new Set();
  let part = null;
  const ask = root.querySelector("[data-unwanted-ask]");
  const chips = [...root.querySelectorAll("[data-unwanted-id]")];
  const show = chip => { chip.classList.toggle("is-on", chosen.has(chip.dataset.unwantedId)); chip.setAttribute("aria-pressed", String(chosen.has(chip.dataset.unwantedId))); };
  chips.forEach(chip => chip.addEventListener("click", () => {
    const id = chip.dataset.unwantedId;
    const chipPart = chip.dataset.unwantedPart || "";
    if (!chosen.has(id) && chosen.size && chipPart !== part) chosen.clear();  // one team's part at a time
    if (chosen.has(id)) chosen.delete(id); else chosen.add(id);
    part = chosen.size ? chipPart : null;
    chips.forEach(show);
    if (ask) ask.disabled = !chosen.size;
  }));
  root.querySelector("[data-unwanted-cancel]")?.addEventListener("click", () => onCancel());
  ask?.addEventListener("click", () => { if (chosen.size) onAsk([...chosen]); });
}

function playerSummaryRatings(player) {
  const ratings = player.ratings || {};
  const offenseParts = [ratings.shooting, ratings.creation, ratings.passing].filter(value => value != null && Number.isFinite(Number(value))).map(Number);
  const header = player.inputs_profile?.header;
  const values = header ? [["OVR", header.ovr], ["OFF", header.off], ["DEF", header.def]] : [
    ["OVR", player.overall ?? ratings.overall],
    ["OFF", player.offense ?? ratings.offense ?? (offenseParts.length ? offenseParts.reduce((sum,value) => sum + value, 0) / offenseParts.length : null)],
    ["DEF", player.defense ?? ratings.defense],
  ];
  return `<span class="player-summary-ratings">${values.map(([label,value]) => `<span class="player-summary-rating"><small>${label}</small><span class="linked-rating assets-rating-bar player-rating-bar"><span class="bar-figure">${value == null ? "—" : draftMetric(value)}</span><i>${value == null ? "" : `<b style="${playerRatingBarStyle(value)}"></b>`}</i></span></span>`).join("")}</span>`;
}

// A player's contract from this season on, as every other screen reads it (contractSpan): signed seasons split where
// an extension begins, option years named after them, each season's salary on hover. Pass 4: it counted from his first
// salary ever, so Darius Acuff Jr. in 2033-34 read "$8.0M × 10 + player option" (his 2026-27 rookie salary).
function tradeAssetContract(asset) {
  const from = contractSeasonNow();
  const salaries = Object.entries(asset.salary_by_year || {}).filter(([season, value]) => (!from || season >= from) && Number(value) > 0);
  if (salaries.length) return contractSpanMarkup(asset, from, {stacked: true});
  if (!asset.contract_terms?.length) return escapeHtml(asset.contract || "—");
  const label = asset.contract_terms.map(term => `${money(Number(term.salary)/1_000_000)}\u00a0×\u00a0${term.years}`).join(", ");
  return `<span>${escapeHtml(label)}</span>`;
}

function tradeKnownNumber(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
}

// Each season still to pay, for a contract's Details list: salary, then an option or the start of an extension.
// (Called from code some tests run on its own, so the shared helpers are looked up, not assumed.)
function tradeAssetSeasons(asset) {
  const from = typeof contractSeasonNow === "function" ? contractSeasonNow() : "";
  const starts = new Set(typeof contractDealStarts === "function" ? contractDealStarts(asset) : []);
  return Object.entries(asset.salary_by_year || {}).filter(([season, value]) => (!from || season >= from) && Number(value) > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([season, amount], index) => {
      const option = typeof contractOptionFor === "function" ? contractOptionFor(asset, season) : null;
      const note = option ? option.name.toLowerCase() : index > 0 && starts.has(season) ? "extension begins" : "";
      return {season, amount: Number(amount), note};
    });
}

// The offers pop-up's tick boxes (user, 2026-12-09): the lines Home's depth chart can show under a player, under every
// player in an offer, so he can be read without opening his card. Any number at once, none to keep the tiles compact.
// Morale is left out: other teams' players keep it to themselves.
const OFFER_VIEWS = [["minutes", "Minutes"], ["ratings", "Ratings"], ["roles", "Roles"], ["contracts", "Contracts"], ["stats", "Stats"], ["outlook", "Outlook"]];
const offerShownViews = () => OFFER_VIEWS.map(([id]) => id).filter(id => (state.offerViews || ["ratings", "stats"]).includes(id));

function offerViewsBar() {
  const shown = offerShownViews();
  return `<div class="trade-offers-views"><span>Show for each player</span><div class="tr-filter" role="group" aria-label="What to show for each player">${OFFER_VIEWS.map(([id, label]) => `<button type="button" data-offer-view="${id}" aria-pressed="${shown.includes(id)}" class="${shown.includes(id) ? "active" : ""}">${label}</button>`).join("")}</div></div>`;
}

// The projected overalls, asked for once a day for whoever is on screen, then drawn into their lines.
let offerOutlookWait = null;
function offerOutlookStore() {
  const key = `${state.currentSave || ""}|${state.data?.dashboard?.current_date || ""}`;
  if (state.offerOutlook?.key !== key) state.offerOutlook = {key, players: {}, asked: new Set()};
  return state.offerOutlook;
}
// {now: false} leaves out "Now" where the row already shows his overall (the offseason checklist's OVR column).
function offerOutlookCell(id, {now = true} = {}) {
  const store = offerOutlookStore();
  const ahead = tradeOutlookSummary(store.players[id]);
  if (ahead) {
    const rated = value => `<b style="color:${tradeRatingColor(value)}">${Number(value).toFixed(1)}</b>`;
    return [...(now ? [["Now", ahead.now, outlookFieldTitle("now", ahead)]] : []), ["Peak", ahead.peak, outlookFieldTitle("peak", ahead)],
      ["Floor", ahead.low, outlookFieldTitle("low", ahead)], ["Ceiling", ahead.high, outlookFieldTitle("high", ahead)]]
      .map(([label, value, title]) => `<span class="tr-ro-pair" title="${escapeAttr(title)}"><small>${label}</small>${rated(value)}</span>`).join("");
  }
  if (store.players[id]) return `<small>—</small>`;
  if (!store.asked.has(id)) {
    store.asked.add(id);
    (offerOutlookWait ||= new Set()).add(id);
    setTimeout(() => {
      const ids = [...(offerOutlookWait || [])];
      offerOutlookWait = null;
      if (!ids.length) return;
      action("team_outlook", {...savePayload(), player_ids: ids}).then(result => ids.forEach(one => { store.players[one] = result.players?.[one] || []; }))
        .catch(() => ids.forEach(one => { store.players[one] = []; }))
        .finally(() => ids.forEach(one => document.querySelectorAll(`.tr-tile-readout[data-offer-asset="${CSS.escape(one)}"] [data-offer-show="outlook"] .tr-ro-body`).forEach(body => { body.innerHTML = offerOutlookCell(one); })));
    }, 0);
  }
  return `<small>…</small>`;
}

// `skip` drops what the page already shows in its own columns (UI notes Dec 10: the checklist has an OVR column, so its
// Ratings line is offense and defense only and its Outlook line has no "Now").
function offerReadoutLines(asset, skip = {}) {
  const one = value => Number.isFinite(Number(value)) ? Number(value).toFixed(1) : "—";
  const rate = (label, value) => {
    const number = Number(value);
    return `<span class="tr-ro-pair"><small>${label}</small>${Number.isFinite(number) && number > 0 ? `<b style="color:${tradeRatingColor(number)}">${number.toFixed(0)}</b>` : "<b>—</b>"}</span>`;
  };
  const body = {
    minutes: () => { const minutes = Number(asset.minutes_projection ?? asset.mpg); return minutes > 0 ? `<b>${minutes.toFixed(0)}</b><small>min a game</small>` : "<small>—</small>"; },
    ratings: () => (skip.overall ? "" : rate("OVR", asset.overall ?? asset.ratings?.overall)) + rate("OFF", asset.ratings?.offense) + rate("DEF", asset.ratings?.defense),
    roles: () => [asset.primary_off_role, asset.primary_def_role].filter(Boolean).map(role => { const [label, tone] = (typeof PLAYER_ROLE_CHIPS === "object" && PLAYER_ROLE_CHIPS[role]) || [role, "unknown"]; return `<span class="role-text role-${escapeAttr(tone)}">${escapeHtml(label)}</span>`; }).join("") || "<small>—</small>",
    contracts: () => {
      // From this season on, like the trade room's contract columns: a season already paid is not part of the deal.
      const from = (typeof contractSeasonNow === "function" ? contractSeasonNow() : state.home?.save?.season) || "";
      const paid = Object.entries(asset.salary_by_year || {}).filter(([season, value]) => season >= from && Number(value) > 0).sort(([a], [b]) => a.localeCompare(b));
      if (!paid.length) return `<small>${escapeHtml(asset.contract || "No contract")}</small>`;
      return paid.map(([season, value]) => {
        const option = typeof contractOptionFor === "function" ? contractOptionFor(asset, season) : null;
        return `<span class="tr-ro-pair"><small>${escapeHtml(shortSeasonLabel(season))}</small><b>${escapeHtml(money(value))}</b>${option ? `<em class="contract-option-words is-${option.who}-option" title="${escapeAttr(contractOptionMeaning(option, value))}">${option.who === "player" ? "PO" : "TO"}</em>` : ""}</span>`;
      }).join("");
    },
    // Offers send games / points_per_game; the Trade Room's lists send gp / ppg (UI notes Dec 9, night: same lines there).
    stats: () => Number(asset.games ?? asset.gp) > 0
      ? `<b>${one(asset.points_per_game ?? asset.ppg)}</b><small>pts</small><b>${one(asset.rebounds_per_game ?? asset.rpg)}</b><small>reb</small><b>${one(asset.assists_per_game ?? asset.apg)}</b><small>ast</small>`
      : "<small>No games yet</small>",
    outlook: () => offerOutlookCell(asset.id, {now: !skip.overall}),
  };
  return offerShownViews().map(id => `<span class="tr-ro-line" data-offer-show="${id}"><small class="tr-ro-label">${OFFER_VIEWS.find(([view]) => view === id)[1]}</small><span class="tr-ro-body">${body[id]()}</span></span>`).join("");
}

// The box under a player's tile in an offer. It is always drawn (empty when nothing is ticked), so a tick can fill it in place.
function offerReadout(asset) {
  state.offerAssets ||= new Map();
  state.offerAssets.set(String(asset.id), asset);
  return `<span class="tr-tile-readout" data-offer-asset="${escapeAttr(asset.id)}">${offerReadoutLines(asset)}</span>`;
}

function chooseOfferView(view) {
  if (!OFFER_VIEWS.some(([id]) => id === view)) return;
  const shown = offerShownViews();
  state.offerViews = shown.includes(view) ? shown.filter(id => id !== view) : [...shown, view];
  document.querySelectorAll("[data-offer-view]").forEach(button => {
    const on = state.offerViews.includes(button.dataset.offerView);
    button.setAttribute("aria-pressed", String(on));
    button.classList.toggle("active", on);
  });
  document.querySelectorAll(".tr-tile-readout[data-offer-asset]").forEach(box => {
    const asset = state.offerAssets?.get(box.dataset.offerAsset);
    if (asset) box.innerHTML = offerReadoutLines(asset);
  });
}

function tradeInsightPager(labels, page, key) {
  return `<nav class="trade-insight-pager" aria-label="Trade detail pages"><strong>${escapeHtml(labels[page])}</strong><span>${page + 1} / ${labels.length}</span><button type="button" class="ui-command trade-icon-button" data-trade-insight-step="-1" data-trade-insight-key="${escapeAttr(key)}" data-trade-insight-count="${labels.length}" aria-label="Previous trade detail page" title="Previous page" ${page === 0 ? "disabled" : ""}>&larr;</button><button type="button" class="ui-command trade-icon-button" data-trade-insight-step="1" data-trade-insight-key="${escapeAttr(key)}" data-trade-insight-count="${labels.length}" aria-label="Next trade detail page" title="Next page" ${page === labels.length - 1 ? "disabled" : ""}>&rarr;</button></nav>`;
}

function wireTradeInsightPagers(root) {
  root.querySelectorAll("[data-trade-insight-step]").forEach(button => button.addEventListener("click", () => {
    const key = button.dataset.tradeInsightKey;
    const current = key === "builder" ? state.tradeInsightPage || 0 : state.tradeOfferPages?.[key] || 0;
    const page = Math.max(0, Math.min(Number(button.dataset.tradeInsightCount) - 1, current + Number(button.dataset.tradeInsightStep)));
    if (key === "builder") state.tradeInsightPage = page;
    else { state.tradeOfferPages ||= {}; state.tradeOfferPages[key] = page; }
    if (state.modal?.kind === "tradeOffers") {
      state.modal.body = tradeOffersModalBody(state.modal.offers || []);
      renderModal();
    } else if (state.modal?.kind === "tradeRoom") renderTradeRoom();
    else renderOffers();
    const selector = `[data-trade-insight-key="${CSS.escape(key)}"][data-trade-insight-step="${button.dataset.tradeInsightStep}"]`;
    const target = els.modalRoot?.querySelector(selector) || els.content?.querySelector(selector);
    (target?.disabled ? target.parentElement.querySelector("button:not(:disabled)") : target)?.focus({preventScroll:true});
  }));
}

function tradeResponseEffect(result) {
  const toast = typeof document !== "undefined" ? document.getElementById("toast") : null;
  if (!toast) return;
  toast.classList.remove("trade-response-accepted", "trade-response-declined");
  void toast.offsetWidth;
  toast.classList.add(`trade-response-${result}`);
}

function tradeIdentityContext() {
  const participants = tradeWorkspaceParticipants();
  const wanted = state.tradeIdentityTeam === "partner" ? "to" : state.tradeIdentityTeam === "user" ? "from" : state.tradeIdentityTeam || "from";
  const participant = participants.find(row => row.side === wanted) || participants[0];
  const players = participant.payload.players || [];
  const outgoing = participant.selected;
  const incoming = tradeReceivedAssets(participant.team,participants);
  const team = participant.team;
  const after = window.TradeProjection.afterRoster(players, outgoing, incoming);
  const key = JSON.stringify([state.currentSave, state.home?.save?.current_date, team, players.map(row => [row.id,row.mpg,row.ratings,row.health]), outgoing.map(row => [row.kind,row.id]), incoming.map(row => [row.kind,row.id,row.mpg,row.ratings,row.health])]);
  return {key,team,side:participant.side,players,after,changed:outgoing.some(row => row.kind === "player") || incoming.some(row => row.kind === "player")};
}

function tradeIdentityPage(options = {}) {
  const context = tradeIdentityContext();
  const preview = state.tradeIdentityPreview;
  const toolbar = `<div class="trade-identity-toolbar"><div>${tradeWorkspaceParticipants().map(({side,team}) => `<button type="button" class="trade-identity-logo" data-trade-identity-team="${escapeAttr(side)}" aria-pressed="${context.side === side}" aria-label="${escapeAttr(team)}" title="${escapeAttr(team)}">${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : ""}<span>${escapeHtml(team)}</span></button>`).join("")}</div><span title="Illustrative minutes, not a saved rotation. Current injuries excluded; coaching, chemistry and lineups are not re-simulated.">Rotation-weighted projection · 240 minutes</span></div>`;
  if (preview?.key !== context.key || preview.status === "loading") return `${toolbar}<div class="trade-identity-empty" role="status">Loading player spatial profiles${preview?.loaded != null ? ` · ${preview.loaded}/${preview.total}` : ""}</div>`;
  if (preview.error) return `${toolbar}<div class="trade-identity-empty" role="status">${escapeHtml(preview.error)} <button type="button" class="ui-command" data-trade-identity-retry>Retry</button></div>`;
  const before = window.TradeProjection.rotation(context.players);
  const after = context.changed ? window.TradeProjection.rotation(context.after, true) : before;
  if (!before || !after) return `${toolbar}<div class="trade-identity-empty">At least five available players are required for a 240-minute projection.</div>`;
  const a = window.TradeProjection.combine(before, preview.profiles, `trade-${context.team}-before`);
  const b = window.TradeProjection.combine(after, preview.profiles, `trade-${context.team}-after`);
  if (!a || !b) return `${toolbar}<div class="trade-identity-empty">Complete spatial reference data is unavailable for this rotation.</div>`;
  const beforeById = new Map(before.map(row => [row.id,row.minutes]));
  // One pair of maps that fades from before to after and back (user, 2026-11-26: "have the heat fade from one to
  // the other instead of having them one on top of the other"); the switch holds either one.
  const fade = ["before", "after"].includes(state.tradeFade) ? state.tradeFade : "auto";
  const fadeSwitch = `<div class="tr-fade-switch" role="group" aria-label="Which maps">${[["before", "Before"], ["auto", "Fade"], ["after", "After"]].map(([value, label]) => `<button type="button" data-trade-fade="${value}" aria-pressed="${fade === value}">${label}</button>`).join("")}</div>`;
  return `${toolbar}<div class="trade-identity-fade" data-fade="${fade}">${fadeSwitch}<div class="trade-identity-comparison"><section class="is-before"><h4>Before the trade</h4>${spatialHeatmapMarkup(a,{compact:true})}</section><section class="is-after"><h4>After the trade</h4>${spatialHeatmapMarkup(b,{compact:true})}</section></div></div><details class="trade-inferred-minutes"${options.openMinutes ? " open" : ""}><summary>Minutes behind these maps</summary><table><thead><tr><th>Player</th><th>Before</th><th>After</th><th>Change</th></tr></thead><tbody>${[...new Map([...before,...after].map(row => [row.id,row])).values()].map(row => { const old = beforeById.get(row.id) || 0; const next = after.find(item => item.id === row.id)?.minutes || 0; return `<tr><th>${escapeHtml(row.name || row.label)}</th><td>${old}</td><td>${next}</td><td>${next-old > 0 ? "+" : ""}${next-old}</td></tr>`; }).join("")}</tbody></table></details>`;
}

async function loadTradeIdentity(force = false) {
  const context = tradeIdentityContext();
  if (!force && state.tradeIdentityPreview?.key === context.key && state.tradeIdentityPreview.status !== "cancelled") return;
  const players = [...new Map([...context.players,...context.after].map(row => [row.id,row])).values()];
  const preview = {key:context.key,status:"loading",profiles:{},loaded:0,total:players.length};
  state.tradeIdentityPreview = preview;
  const save = state.currentSave;
  try {
    for (let index=0; index<players.length; index+=2) {
      if (state.tradeIdentityPreview !== preview || save !== state.currentSave || state.modal?.kind !== "tradeRoom" || state.tradeView !== "effect") { preview.status = "cancelled"; return; }
      const results = await Promise.all(players.slice(index,index+2).map(row => action("player_card", {...savePayload(),player_id:row.id})));
      if (state.tradeIdentityPreview !== preview || save !== state.currentSave) return;
      results.forEach((result,offset) => { preview.profiles[players[index+offset].id] = result.spatial_profile; preview.loaded++; });
      const progress = els.modalRoot?.querySelector(".trade-identity-empty");
      if (progress && state.tradeIdentityPreview === preview) progress.textContent = `Loading player spatial profiles · ${preview.loaded}/${preview.total}`;
    }
    preview.status = "ready";
  } catch (error) { preview.status = "error"; preview.error = error.message || "Spatial preview could not be loaded."; }
  if (state.tradeIdentityPreview === preview && state.modal?.kind === "tradeRoom" && state.tradeView === "effect") renderTradeRoom();
}

// The picker's second row (user, 2026-12-07): what to show for each player. "Ratings" is the usual table without the
// contract; the others bring their own columns. The first one ticked makes the columns and the rest add a line under
// each player. Pos, age and value stay in all of them.
const TRADE_ASSET_VIEWS = [["ratings", "Ratings"], ["stats", "Stats"], ["contract", "Contracts"], ["outlook", "Outlook"]];

function tradeShownViews() {
  const ticked = state.tradeAssetViews || ["ratings"];
  return TRADE_ASSET_VIEWS.map(([id]) => id).filter(id => ticked.includes(id));
}

// Which view a sort key belongs to, so a list stays sorted by it whatever is ticked.
function tradeSortView(key = "") {
  if (key.startsWith("pay:")) return "contract";
  if (["gp", "min", "pts", "reb", "ast", "fg", "tp"].includes(key)) return "stats";
  return ["peak", "low", "high"].includes(key) ? "outlook" : "";
}

// Projected overalls for the Outlook view (the player page's own forecast), fetched once a day for each player.
function tradeOutlookFor(assets) {
  const key = `${state.currentSave || ""}|${state.data?.dashboard?.current_date || ""}`;
  if (state.tradeOutlook?.key !== key) state.tradeOutlook = {key, players: {}, asked: new Set()};
  const store = state.tradeOutlook;
  const missing = assets.filter(a => a.kind === "player" && !store.players[a.id] && !store.asked.has(a.id)).map(a => a.id);
  if (missing.length) {
    missing.forEach(id => store.asked.add(id));
    action("team_outlook", {...savePayload(), player_ids: missing}).then((result) => {
      missing.forEach(id => { store.players[id] = result.players?.[id] || []; });
    }).catch(() => missing.forEach(id => { store.players[id] = []; })).finally(() => {
      if (state.tradeOutlook === store && state.modal?.kind === "tradeRoom") renderTradeRoom();
    });
  }
  return store.players;
}

// What a forecast says, the one reading of it for every outlook in the game (the depth chart, a player's page, the
// trade and free-agent lists): Now, and his best season over the projection (this season and the next five, the
// server's OUTLOOK_SEASONS_AHEAD) three ways: expected (Peak, and when), if things go badly (Floor: the best season of
// the range's low side) and if things go well (Ceiling: the best of its high side). Each season's range holds its
// middle line, so Floor <= Peak <= Ceiling always, and this season is in all three: none is below Now (UI notes Dec 11:
// the depth chart read Floor and Ceiling two seasons on, under a Peak four seasons on, and differed from his page).
function tradeOutlookSummary(path) {
  if (!path?.length) return null;
  const at = (index) => path[Math.min(index, path.length - 1)];
  const value = (row, key) => Number(row[key] ?? row.overall);
  const best = (key) => path.reduce((top, row) => value(row, key) > value(top, key) ? row : top, path[0]);
  const peak = best("overall");
  return {now: path[0].overall, next: at(1).overall, two: at(2).overall, peak: peak.overall, peakAge: peak.age, peakSeason: peak.season,
    past: peak === path[0], low: value(best("low"), "low"), high: value(best("high"), "high")};
}
// The fields' hover text, the same wherever they show.
function outlookFieldTitle(field, summary) {
  // The outlook is made once a quarter for a regular role; only Now is live (app_actions.kept_outlooks, UI notes Dec 11).
  if (field === "now") return "His overall today";
  if (field === "peak") return `${summary?.past ? "Peak: this season" : `Peak: age ${summary?.peakAge ?? ""}`}, his expected best season over the next five in a regular role (24 minutes a game or more). Updated each quarter`;
  if (field === "low") return "Floor: his best season over the next five if things go badly (fewer minutes, weaker coaching, a poor year)";
  return "Ceiling: his best season over the next five if things go well";
}

// The columns of the Stats, Contracts and Outlook views: {key, label, title, read (for sorting), cell}.
function tradeViewColumns(view, assets) {
  const number = (value, digits = 1) => tradeKnownNumber(value) === null ? "—" : Number(value).toFixed(digits);
  const stat = (key, label, field, title, digits = 1) => ({key, label, title, read: a => a.gp ? tradeKnownNumber(a[field]) : null, cell: a => a.gp ? number(a[field], digits) : "—"});
  if (view === "stats") return [
    {key: "gp", label: "GP", title: "Games played this season", read: a => tradeKnownNumber(a.gp), cell: a => number(a.gp, 0)},
    stat("min", "MIN", "season_mpg", "Minutes a game this season"), stat("pts", "PTS", "ppg", "Points a game"),
    stat("reb", "REB", "rpg", "Rebounds a game"), stat("ast", "AST", "apg", "Assists a game"),
    stat("fg", "FG%", "fg_pct", "Field goal percentage"), stat("tp", "3P%", "fg3_pct", "Three-point percentage"),
  ];
  const overall = (value) => tradeKnownNumber(value) === null ? "—" : `<b class="tr-rating" style="color:${tradeRatingColor(Number(value))}">${draftMetric(Number(value))}</b>`;
  const ovr = {key: "ovr", label: "OVR", title: "Overall today", read: a => tradeKnownNumber(a.overall ?? a.ratings?.overall), cell: a => overall(a.overall ?? a.ratings?.overall)};
  if (view === "contract") {
    const from = (typeof contractSeasonNow === "function" ? contractSeasonNow() : state.home?.save?.season) || "";
    const seasons = [...new Set(assets.flatMap(a => Object.entries(a.salary_by_year || {}).filter(([season, value]) => season >= from && Number(value) > 0).map(([season]) => season)))].sort().slice(0, 4);
    return [ovr, ...seasons.map((season) => ({
      key: `pay:${season}`, label: shortSeasonLabel(season), title: `Salary in ${shortSeasonLabel(season)}`,
      read: a => tradeKnownNumber(a.salary_by_year?.[season]),
      cell: (a) => {
        const pay = Number(a.salary_by_year?.[season]);
        if (!(pay > 0)) return "—";
        const option = contractOptionFor(a, season);
        return option ? `<span class="contract-option-words is-${option.who}-option" title="${escapeAttr(contractOptionMeaning(option, pay))}">${escapeHtml(money(pay))}<small class="tr-change">${option.who === "player" ? "PO" : "TO"}</small></span>` : escapeHtml(money(pay));
      },
    }))];
  }
  const paths = tradeOutlookFor(assets);
  const of = (a) => tradeOutlookSummary(paths[a.id]);
  const ahead = (key, label, title, cell) => ({key, label, title, read: a => of(a)?.[key] ?? null, cell: a => of(a) ? cell(of(a)) : paths[a.id] ? "—" : "…"});
  const change = (value, now) => {
    const moved = Math.round((value - now) * 10) / 10;
    return `${overall(value)}<small class="tr-change${moved > 0 ? " is-up" : moved < 0 ? " is-down" : ""}">${moved > 0 ? "+" : moved < 0 ? "−" : "±"}${Math.abs(moved).toFixed(1)}</small>`;
  };
  void change;
  // The game's usual outlook fields, in its usual order (UI notes Dec 10: "Why is it Next Yr?"): Now, Peak, Floor,
  // Ceiling, as on the depth chart, the checklist and the offers' tiles (offerOutlookCell).
  return [{...ovr, label: "Now", title: "Overall this season"},
    ahead("peak", "Peak", "His expected best season over the next five, and the age it comes", s => `${overall(s.peak)}<small class="tr-change">${s.past ? "now" : `age ${s.peakAge}`}</small>`),
    ahead("low", "Floor", outlookFieldTitle("low"), s => overall(s.low)),
    ahead("high", "Ceiling", outlookFieldTitle("high"), s => overall(s.high)),
  ];
}

function tradeAssetTable(assets, options = {}) {
  const control = options.side || options.removeSide;
  const sortSide = options.sort && options.side ? options.side : "";
  const head = (key, label, cls = "", title = "") => {
    const sorted = sortSide && options.sort.key === key;
    const sortAttrs = sortSide ? ` data-trade-sort="${key}" data-trade-sort-side="${escapeAttr(sortSide)}" tabindex="0"${sorted ? ` aria-sort="${options.sort.dir === "asc" ? "ascending" : "descending"}"` : ""}` : "";
    return `<th class="${cls}${sorted ? " is-sorted" : ""}"${sortAttrs}${title ? ` title="${escapeAttr(title)}"` : ""}>${label}</th>`;
  };
  const [view, ...more] = options.views || [];
  const columns = view && view !== "ratings" ? tradeViewColumns(view, assets) : null;
  const extras = more.map(id => ({label: TRADE_ASSET_VIEWS.find(([key]) => key === id)[1], columns: tradeViewColumns(id, assets).filter(column => column.key !== "ovr")}));
  const viewHeads = columns?.map(column => head(column.key, column.label, "tr-col-view", column.title)).join("");
  const usualHeads = columns ? "" : `${head("height", "Ht", "tr-col-ht")}${head("roles", "Roles", "tr-col-roles")}${head("ovr", "OVR", "tr-col-rating")}${head("off", "OFF", "tr-col-rating")}${head("def", "DEF", "tr-col-rating")}${head("runway", "Runway", "tr-col-runway", "Growth runway: room this player has left to improve, from age, role and current level, on a 0-5 scale. Not a prediction of a future rating; 0 for most players 27 and older.")}${head("injury", "Injury risk", "tr-col-injury", "Model injury-risk index, not a probability. Most players score 1-4.")}${head("contract", "Contract", "tr-col-contract")}`;
  return `<table class="trade-ledger tr-table${options.routeFrom ? " is-routed" : ""}${view ? ` is-view-${view}` : ""}${extras.length ? " is-stacked" : ""}" data-no-sort aria-label="${escapeAttr(options.label || "Trade assets")}"${sortSide ? ` data-sorted-key="${escapeAttr(options.sort.key)}"` : ""}><thead><tr>${control ? '<th class="trade-ledger-control"><span class="sr-only">Select or remove</span></th>' : ""}${options.routeFrom ? '<th class="trade-ledger-route">Destination</th>' : ""}<th class="trade-ledger-portrait" aria-label="Portrait"></th>${head("name", "Player / asset", "tr-col-name")}${head("pos", "Pos", "tr-col-pos")}${head("age", "Age", "tr-col-age")}${viewHeads || usualHeads}${head("value", "Value", "tr-col-value", "Listed trade value: what this asset is worth on the market before the receiving team's fit and role")}</tr></thead><tbody>${assets.map(asset => tradeAssetRow(asset, {...options, columns, extras, sortKey: sortSide ? options.sort.key : ""})).join("")}</tbody></table>`;
}

function tradeAssetRow(asset, {side, removeSide, routeFrom, sortKey = "", columns = null, extras = []} = {}) {
  const id = asset.id || asset.value || "";
  const name = asset.name || asset.label || id || "Unknown";
  const selected = side ? selectedList(side).some(item => item.id === id && item.kind === asset.kind) : false;
  // PASS62: a player coming to you in a two-team deal can be sent on from his row here too, as from his tile in the deal.
  const sendOn = selected && side === "to" && asset.kind === "player" && state.tradeTab === "builder" && !(state.tradeAdditionalTeams || []).length
    ? globalThis.TradeHelp?.redirectControl?.(asset) || "" : "";
  const cell = (key, cls, content, title = "") => `<td class="${cls}${sortKey === key ? " is-sorted" : ""}"${title ? ` title="${escapeAttr(title)}"` : ""}>${content}</td>`;
  const control = side ? `<td class="trade-ledger-control"><input type="checkbox" data-asset-side="${escapeAttr(side)}" data-asset-kind="${escapeAttr(asset.kind)}" data-asset-id="${escapeAttr(id)}" aria-label="${selected ? "Remove" : "Add"} ${escapeAttr(name)} ${selected ? "from" : "to"} package" ${selected ? "checked" : ""}${selected && isTalkSubject(side, id) ? ' disabled title="These talks are about him: he stays in the deal."' : ""}></td>` : removeSide ? `<td class="trade-ledger-control"><button type="button" class="trade-row-remove tr-text-button" data-remove-side="${escapeAttr(removeSide)}" data-asset-id="${escapeAttr(id)}" aria-label="Remove ${escapeAttr(name)}" title="Remove ${escapeAttr(name)}">×</button></td>` : "";
  const route = routeFrom ? `<td class="trade-ledger-route"><select data-trade-destination="${escapeAttr(tradeRouteKey(routeFrom,asset))}" aria-label="Destination for ${escapeAttr(name)}">${tradeWorkspaceParticipants().filter(row => row.team !== routeFrom).map(row => `<option value="${escapeAttr(row.team)}" ${tradeAssetDestination(routeFrom,asset) === row.team ? "selected" : ""}>${escapeHtml(row.team)}</option>`).join("")}</select></td>` : "";
  const rowAttrs = side ? ` data-trade-row` : "";
  // The other side's wants and yours (team-wants.js): a mark on the row when this piece answers one.
  const wantMark = side && typeof tradeWantMark === "function" ? tradeWantMark(side, asset) : null;
  const wantClass = wantMark ? ` ${wantMark.cls}` : "";
  const wantDot = wantMark ? wantMark.html : "";
  if (asset.kind !== "player") {
    const pick = tradePickText(asset);
    const rule=(side || removeSide) ? (state.tradePickRules || []).find(r=>r.pick_id===id && r.enabled!==false) : null;
    const authored = rule ? rule.type==='pick_swap' ? `${rule.benefit==='worse'?'Less':'More'} favorable swap right` : `Picks ${rule.from}–${rule.through} protected` : '';
    const kind = asset.kind === "pick_swap" || rule?.type==='pick_swap' ? "Swap right" : "Draft pick";
    const meaning = tradePickMeaning(asset, (side || removeSide) === "to");
    const note = escapeHtml([kind === "Swap right" ? "Swap right" : "", authored || pick.note || ""].filter(Boolean).join(" · ") || pick.full || "");
    const blanks = columns ? `<td class="tr-col-pos"></td><td class="tr-col-age"></td><td class="tr-col-notes" colspan="${columns.length}">${meaning ? "" : note}</td>`
      : `<td class="tr-col-pos"></td><td class="tr-col-age"></td><td class="tr-col-ht"></td><td class="tr-col-roles tr-col-notes">${meaning ? "" : note}</td><td class="tr-col-rating"></td><td class="tr-col-rating"></td><td class="tr-col-rating"></td><td class="tr-col-runway"></td><td class="tr-col-injury"></td><td class="tr-col-contract"></td>`;
    return `<tr class="trade-ledger-pick${selected ? " is-selected" : ""}${meaning ? " has-meaning" : ""}${wantClass}"${rowAttrs}>${control}${route}<td class="trade-ledger-portrait">${draftAssetGlyph(asset, true, true)}</td><th scope="row" class="tr-col-name${sortKey === "name" ? " is-sorted" : ""}"${pick.full ? ` title="${escapeAttr(pick.full)}"` : ""}><strong>${escapeHtml(pick.short)}${wantDot}</strong>${meaning ? `<small class="tr-pick-meaning">${escapeHtml(meaning)}</small>` : ""}</th>${blanks}${cell("value", "trade-ledger-value tr-col-value", tradeValueBar(tradeKnownNumber(asset.trade_value)))}</tr>`;
  // Round 5: a pick's row is its name, then its notes (protection, swap) across the row, then its value; no "Pick"
  // in the position column and no empty dashes. When the meaning is spelled out under the name it runs on across the
  // empty columns, so the short notes are left out in every view (UI notes Dec 10: the two overlapped in Roles).
  }
  const ratings = asset.ratings || {};
  const offense = [ratings.shooting, ratings.creation, ratings.passing].map(tradeKnownNumber).filter(value => value !== null);
  const values = [["ovr", asset.overall ?? ratings.overall], ["off", asset.offense ?? ratings.offense ?? (offense.length ? offense.reduce((a,b) => a+b,0) / offense.length : null)], ["def", asset.defense ?? ratings.defense]];
  const injury = typeof isPlayerInjured === "function" && isPlayerInjured(asset.health);
  // OVR is the coloured number; OFF and DEF are plain, smaller and lighter, so the eye lands on OVR (taste deck round 3).
  const ratingCell = ([key, value]) => { const n = tradeKnownNumber(value); return cell(key, "trade-ledger-rating tr-col-rating", n === null ? "—" : key === "ovr" ? `<b class="tr-rating" style="color:${tradeRatingColor(n)}">${draftMetric(n)}</b>` : `<span class="tr-rating-plain">${draftMetric(n)}</span>`); };
  const runway = tradeKnownNumber(asset.upside_remaining);
  const evidence = [asset.potential != null ? `Potential ${draftMetric(asset.potential)}` : "", asset.mpg != null ? `${draftMetric(asset.mpg)} MPG` : "", asset.ppg != null ? `${draftMetric(asset.ppg)} PPG` : ""].filter(Boolean).join(" · ");
  // The Details list: each season still to pay (not the seasons already paid), with options and an extension's start.
  const salaries = tradeAssetSeasons(asset);
  // Roles as coloured text, not chips (style guide), offense then defense.
  const roleText = (role) => { if (!role) return ""; const [label, tone] = (typeof PLAYER_ROLE_CHIPS === "object" && PLAYER_ROLE_CHIPS[role]) || [role, "unknown"]; return `<span class="role-text role-${escapeAttr(tone)}">${escapeHtml(label)}</span>`; };
  const roles = asset.primary_off_role || asset.primary_def_role ? `<span class="tr-role-pair">${roleText(asset.primary_off_role)}${roleText(asset.primary_def_role)}</span>` : "—";
  const usual = () => `${cell("height", "tr-col-ht", escapeHtml(asset.height || "—"))}${cell("roles", "tr-col-roles", roles)}${values.map(ratingCell).join("")}${cell("runway", "trade-ledger-meter tr-col-runway", runway === null ? "—" : draftMetric(runway), runway === null ? "Runway unavailable" : `Runway ${runway.toFixed(1)}/5`)}${cell("injury", "trade-ledger-meter trade-ledger-injury tr-col-injury", injuryRiskBody(asset.health_risk, asset.injury_body))}${cell("contract", "trade-ledger-contract tr-col-contract", salaries.length ? `<details><summary>${tradeAssetContract(asset)}</summary><div>${salaries.map(({season, amount, note}) => `<span>${escapeHtml(shortSeasonLabel(season))} <b>${money(amount)}</b>${note ? ` <small>${escapeHtml(note)}</small>` : ""}</span>`).join("")}${asset.contract ? `<span>${escapeHtml(asset.contract)}</span>` : ""}</div></details>` : tradeAssetContract(asset))}`;
  return `<tr class="trade-ledger-player${selected ? " is-selected" : ""}${injury ? " is-injured" : ""}${wantClass}"${rowAttrs}>${control}${route}<td class="trade-ledger-portrait">${playerHeadshotMarkup(asset, "trade-player-headshot") || '<span class="trade-portrait-empty" aria-hidden="true">&mdash;</span>'}</td><th scope="row" class="tr-col-name${sortKey === "name" ? " is-sorted" : ""}"><button type="button" class="trade-player-link" data-dashboard-player-card="${escapeAttr(id)}" title="${escapeAttr(evidence || name)}">${playerNameWithInjuryMarkup(asset, name)}${tradeHoldMark(asset)}${wantDot}</button>${evidence ? `<span class="sr-only">${escapeHtml(evidence)}</span>` : ""}${extras.length ? `<div class="tr-view-lines">${extras.map(extra => `<div class="tr-view-line"><em>${extra.label}</em>${extra.columns.map(column => `<span title="${escapeAttr(column.title)}"><small>${column.label}</small>${column.cell(asset)}</span>`).join("")}</div>`).join("")}</div>` : ""}${sendOn}</th>${cell("pos", "tr-col-pos", escapeHtml(asset.position || "—"))}${cell("age", "tr-col-age", asset.age == null ? "—" : escapeHtml(asset.age))}${columns ? columns.map(column => cell(column.key, "tr-col-view", column.cell(asset))).join("") : usual()}${cell("value", "trade-ledger-value tr-col-value", tradeValueBar(tradeKnownNumber(asset.trade_value)))}</tr>`;
}

// A player who can't be traded today (just traded or signed): a lock beside his name in the lists and the deal, with
// the day he can be on hover (UI notes Dec 11: "put some icon on this row so the user is aware").
function tradeHoldMark(asset) {
  if (!asset?.trade_hold) return "";
  const until = asset.trade_hold.until;
  const words = until ? `Can't be traded until ${typeof shortDate === "function" ? shortDate(until) : until}` : "Can't be traded now";
  return `<span class="tr-hold-mark" title="${escapeAttr(words)}" role="img" aria-label="${escapeAttr(words)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.25 7V5.25a2.75 2.75 0 0 1 5.5 0V7"/><rect x="3.25" y="7" width="9.5" height="7" rx="1.6"/></svg></span>`;
}

function tradeLegalityBadge(candidate) {
  const status = candidate?.legality?.status || "unknown";
  const labels = {legal:"Legal", illegal:"Illegal", manual_review_required:"Review required", unknown:"Not verified"};
  return `<span class="trade-legal-badge ${status === "legal" ? "legal" : status === "illegal" ? "illegal" : "review"}">${escapeHtml(labels[status] || rowLabel(status))}</span>`;
}

function tradeLegalityIssues(candidate) {
  const issues = [...(candidate?.legality?.issues || []), ...(candidate?.legality?.manual_review || [])];
  return issues.length ? `<ul class="trade-legality-issues">${issues.map(issue => `<li>${escapeHtml(textValue(issue))}</li>`).join("")}</ul>` : "";
}

function tradeCandidateInsights(candidate, key) {
  const page = Math.max(0, Math.min(1, state.tradeOfferPages?.[key] || 0));
  const proposal = candidate.proposal || {};
  if (proposal.transfers && page === 0) return `<details class="incoming-offer-evaluation" ${state.tradeOfferPages?.[key] != null ? 'open' : ''}><summary>Trade analysis</summary>${tradeInsightPager(['Team value','Payroll impact'],page,key)}<div class="trade-team-decisions">${(candidate.evaluations || []).map(tradeEvaluationPanel).join('')}</div></details>`;
  return `<details class="incoming-offer-evaluation" ${state.tradeOfferPages?.[key] != null ? "open" : ""}><summary>Trade analysis</summary>${tradeInsightPager(["Team value", "Payroll impact"], page, key)}${page === 0 ? `<div class="trade-team-decisions">${(candidate.evaluations || []).map(tradeEvaluationPanel).join("")}</div>${tradeSegmentedValueBoard(candidate, proposal.from_assets || [], proposal.to_assets || [], teamLabel(proposal.from_team_id || proposal.from_team), teamLabel(proposal.to_team_id || proposal.to_team))}` : `<div class="trade-candidate-finances">${Object.entries(candidate.team_finances || {}).map(([team, row]) => `<section><h4>${escapeHtml(teamLabel(team))}</h4><dl><div><dt>Current payroll</dt><dd>${row.cap?.salary_total_millions == null ? "—" : money(row.cap.salary_total_millions)}</dd></div><div><dt>Outgoing salary</dt><dd>${row.outgoing_salary_millions == null ? "—" : money(row.outgoing_salary_millions)}</dd></div><div><dt>Incoming salary</dt><dd>${row.incoming_salary_millions == null ? "—" : money(row.incoming_salary_millions)}</dd></div><div><dt>After trade</dt><dd>${row.payroll_after_millions == null ? "—" : money(row.payroll_after_millions)}</dd></div></dl></section>`).join("") || '<div class="trade-package-empty">Payroll details unavailable</div>'}</div>`}</details>`;
}

// "2027 R1 best of HOU, BKN" -> "Best of HOU, BKN": a pick's shared conditions without its year and round.
function tradePickViewWords(view) {
  const words = String(view || "").replace(/^\d{4} R\d\s+/, "").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "";
}

// What a pick or swap right in the builder's lists means for the team looking at it (user, 2026-12-07): the other
// team's picks say what you would get ("You'd get the worst of HOU, BKN"), yours what you hold now. A pick and the
// swap right on it are separate assets, so the two read differently.
// "best of ATL, [worst of UTA, CLE]" in words: "the better of ATL's and the worse of UTA's and CLE's".
function tradePickChoiceWords(which, list) {
  const parts = String(list).split(/\s*,\s*(?![^\[]*\])|\s+and\s+(?![^\[]*\])/).filter(Boolean).map((x) => {
    const inner = x.match(/^\[(best|worst) of (.+)\]$/);
    return inner ? tradePickChoiceWords(inner[1], inner[2]) : /^[A-Z]{2,4}$/.test(x) ? `${x}'s` : x;
  });
  const word = parts.length === 2 ? (which === "best" ? "better" : "worse") : which;
  return `the ${word} of ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]}`;
}

function tradePickMeaning(asset, incoming) {
  const view = incoming ? asset.user_view || asset.holder_view : asset.holder_view;
  const words = tradePickViewWords(view);
  if (!words) return asset.kind === "pick_swap" ? "Swap right" : "";
  const lead = /^[A-Z]{2,}\b/.test(words) ? words : words[0].toLowerCase() + words.slice(1);
  // "best of BKN, DAL" reads as one pick that is the better of the two teams' picks (user, 2026-12-07: it was
  // unclear whether it was a new pick or a swap on one you hold).
  const choice = lead.match(/^(?:the )?(best|worst) of (.+)$/);
  let phrase = /^the\b/.test(lead) ? lead : /^[A-Z]{2,4}\b/.test(lead) ? lead.replace(/^([A-Z]{2,4})\b/, "$1's pick") : `the ${lead}`;
  if (choice && asset.kind !== "pick_swap") phrase = `one pick, ${tradePickChoiceWords(choice[1], choice[2])}`;
  const mine = incoming ? Boolean(asset.user_view) : asset.current_owner_team_abbrev === (typeof userTeam === "function" ? userTeam() : "");
  const who = mine ? "you" : asset.current_owner_team_abbrev || "the holder";
  // A swap right is no pick of its own: it changes which pick its holder ends up with.
  if (asset.kind === "pick_swap") return `Swap right · ${mine ? "your" : `${who}'s`} pick ${incoming ? "becomes" : "is"} ${phrase}`;
  return incoming && mine ? `You'd get ${phrase}` : `${mine ? "You hold" : `${who} holds`} ${phrase}`;
}

// A draft asset in a few words ("2027 R1 NOP · top-4 protected"); the full terms go in the hover text.
function tradePickText(asset) {
  const label = String(asset.label || asset.name || asset.id || "Draft pick");
  const known = asset.season && asset.round && asset.original_team_abbrev;
  const swapTeams = (asset.original_team_abbrevs || []).filter(Boolean);
  const short = asset.kind === "pick_swap" && asset.season && asset.round ? `${asset.season} R${asset.round} swap${swapTeams.length ? ` ${swapTeams.join("/")}` : ""}`
    : known ? `${asset.season} R${asset.round} ${asset.original_team_abbrev}` : label.split(/[;:]/)[0].trim();
  const protection = String(asset.protection_summary || "").trim();
  const condition = String(asset.condition_summary || "").trim();
  const plainProtection = protection && !/^unprotected[.\s]*$/i.test(protection) && !short.toLowerCase().includes(protection.toLowerCase()) ? protection : "";
  // Shared conditions in a few words for whoever holds or receives it ("Best of HOU, BKN"), never a bare
  // "Conditions" (user, 2026-12-07); the full wording stays behind Details.
  const viewWords = tradePickViewWords(asset.receiver_view || asset.holder_view);
  const fuller = [asset.pick_presentation?.label, condition, label].map(text => String(text || "").trim()).sort((a, b) => b.length - a.length)[0];
  // A shared set of conditions lists every team's result ("2028 R1:" then one "NYK: worst of ..." line each).
  // Only the holder's own line matters to whoever is looking at the pick (user, 2026-12-05).
  const pool = String(fuller || "").match(/(\d{4}) R(\d):\s*\n([\s\S]*)/);
  // An offer's picks carry only the holder's id ("team_nyk").
  const holder = String(asset.current_owner_team_abbrev || String(asset.current_owner_team_id || "").replace(/^team_/, "").toUpperCase() || asset.original_team_abbrev || "");
  const line = pool && holder ? pool[3].split("\n").map(text => text.trim()).find(text => text.startsWith(`${holder}:`)) : "";
  // A swap right goes over whole, so the holder's line is what the receiver gets too; a pick's line need not be.
  const lineWords = line && asset.kind === "pick_swap" ? tradePickViewWords(line.replace(/^[A-Z]{2,4}:\s*/, "")) : "";
  const note = plainProtection || viewWords || lineWords || (!protection && condition && !/^unprotected[.\s]*$/i.test(condition) && condition.length <= 40 ? condition : "");
  // The game words it for the team receiving it where it can; that beats anything pieced together here.
  const full = asset.receiver_view ? `${asset.receiver_team} receives ${asset.receiver_view}` : asset.holder_view ? asset.holder_view
    : line ? `${pool[1]} R${pool[2]} ${line}` : fuller && fuller.length > `${short} ${note}`.length + 12 ? fuller : "";
  return {short, note, full};
}

// Rating numbers in the red-to-blue colour of the game's rating bars (60-98 spread), so a 77 and a 94 differ at a glance.
function tradeRatingColor(value) {
  const number = Number(value);
  const fill = Number.isFinite(number) ? Math.max(3, Math.min(100, (number - 60) / 38 * 100)) : 0;
  // Text-safe colours (round 3 contrast check): the bar colours were too light for numbers on white.
  if (typeof ratingInkColor === "function") return ratingInkColor(fill);
  return fill >= 74 ? "#1e5e96" : fill >= 52 ? "#705608" : "#9e202e";
}

// One asset in a deal, as a compact tile: greyscale headshot, name, position and age, the role pair, OVR as a
// coloured number, the contract as "$X × N" and the listed value. Picks show their year, round and protection.
// Listed trade value as a bar (taste deck round 2: value is the main thing to read on a player in a deal, and a
// bare number reads like a grade). One scale for every asset. Values now run from about 60 (a role player or a first)
// to about 900 (the league's best young star), so the bar is logarithmic: 60, 150 and 500 stay clearly apart and the
// top fills the bar. The number beside it is always the server's number.
const TRADE_VALUE_TOP = 900;
// The side-total bar adds assets up, so it stays linear; its minimum top keeps a role-player deal readable.
const TRADE_VALUE_SCALE = 600;
function tradeValueFraction(value) {
  const v = Math.max(0, Number(value) || 0);
  return Math.max(0, Math.min(1, Math.log1p(v / 40) / Math.log1p(TRADE_VALUE_TOP / 40)));
}
// Colours for the assets one side gives (round 4: each asset its own colour, the side's total a segmented bar of them).
// Mid-light tints that read on both the clear and the frosted glass.
const TRADE_ASSET_COLORS = ["#5aa2f0", "#e8a04e", "#5dbf83", "#b58ae8", "#e2716f", "#4fc1c0", "#c9b458", "#8f9df0"];
function tradeValueColor(share) {
  const TRADE_VALUE_STOPS = [[0, [255, 138, 128]], [0.35, [255, 176, 102]], [0.5, [246, 211, 101]], [0.65, [158, 224, 143]], [0.8, [124, 196, 255]], [1, [169, 184, 255]]];
  const t = Math.max(0, Math.min(1, Number(share) || 0));
  const upper = TRADE_VALUE_STOPS.findIndex(([at]) => at >= t);
  if (upper <= 0) return `rgb(${TRADE_VALUE_STOPS[0][1].join(",")})`;
  const [a, from] = TRADE_VALUE_STOPS[upper - 1], [b, to] = TRADE_VALUE_STOPS[upper];
  const k = (t - a) / (b - a);
  return `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * k)).join(",")})`;
}

function tradeValueBar(value, color = "") {
  if (value === null) return `<span class="tr-tile-value is-empty" title="Listed trade value">—</span>`;
  const fraction = tradeValueFraction(value);
  const width = Math.max(2, fraction * 100);
  // Round 6: saturated colours from red (low) through yellow and green to blue (high); the old bar palette's middle
  // was grey.
  const fill = color || tradeValueColor(fraction);
  return `<span class="tr-tile-value" title="Listed trade value ${value.toFixed(1)}: what he is worth on the market before the receiving team's fit and role"><strong>${value.toFixed(1)}</strong><i><b style="width:${width.toFixed(1)}%;background:${fill}"></b></i></span>`;
}

function tradeDealTile(asset, {removeSide = "", routeFrom = "", fresh = false, color = "", sendFrom = null} = {}) {
  const id = asset.id || asset.value || "";
  const name = asset.name || asset.label || id || "Asset";
  const remove = removeSide && !isTalkSubject(removeSide, id) ? `<button type="button" class="tr-tile-remove" data-remove-side="${escapeAttr(removeSide)}" data-asset-id="${escapeAttr(id)}" aria-label="Remove ${escapeAttr(name)}" title="Remove ${escapeAttr(name)}">×</button>` : "";
  const route = routeFrom && typeof tradeWorkspaceParticipants === "function" ? `<label class="tr-tile-route">${teamLogoSrc(tradeAssetDestination(routeFrom, asset)) ? `<img class="tr-route-logo" src="${escapeAttr(teamLogoSrc(tradeAssetDestination(routeFrom, asset)))}" alt="" />` : ""}<span class="sr-only">to</span><select data-trade-destination="${escapeAttr(tradeRouteKey(routeFrom, asset))}" aria-label="Destination for ${escapeAttr(name)}">${tradeWorkspaceParticipants().filter(row => row.team !== routeFrom).map(row => `<option value="${escapeAttr(row.team)}" ${tradeAssetDestination(routeFrom, asset) === row.team ? "selected" : ""}>${escapeHtml(row.team)}</option>`).join("")}</select></label>` : "";
  const value = tradeKnownNumber(asset.trade_value);
  const valueCell = tradeValueBar(value, color);
  if (asset.kind !== "player") {
    // In the builder the partner's pick is coming to you, so word it for your team.
    const incoming = removeSide === "to" && !routeFrom && asset.user_view && !asset.receiver_view;
    const pick = tradePickText(incoming ? {...asset, receiver_view: asset.user_view, receiver_team: userTeam()} : asset);
    // Round 6: the pick's terms in its own field, with the full wording behind a Details drop-down (not a hover).
    // A nested condition ("Best of WAS, [worst of BKN, PHX], [worst of POR, MIL]") doesn't fit the field: the field
    // keeps the short kind and the wording moves into Details, spelled out (UI notes Dec 9, night).
    const long = Boolean(pick.note) && (/\[/.test(pick.note) || pick.note.length > 30);
    const terms = long ? (asset.kind === "pick_swap" ? "Swap right" : "Conditional pick")
      : [asset.kind === "pick_swap" ? "Swap right" : "", pick.note || ""].filter(Boolean).join(" · ");
    const choice = long ? pick.note.match(/^(best|worst) of (.+)$/i) : null;
    const spelled = choice ? `${asset.kind === "pick_swap" ? "With the swap, the pick becomes" : "The pick is"} ${tradePickChoiceWords(choice[1].toLowerCase(), choice[2])}.` : long ? pick.note : "";
    // The raw bracketed wording is dropped once it is spelled out.
    const detailText = [spelled, choice && String(pick.full || "").includes(pick.note) ? "" : pick.full].filter(Boolean).filter((text, index, all) => all.indexOf(text) === index);
    const details = detailText.length ? `<details class="tr-tile-details"><summary>Details</summary>${detailText.map(text => `<p>${escapeHtml(text)}</p>`).join("")}</details>` : "";
    return `<li class="tr-tile is-pick${fresh ? " is-new" : ""}"><span class="tr-tile-face">${typeof draftAssetGlyph === "function" ? draftAssetGlyph(incoming ? {...asset, receiver_view: asset.user_view, receiver_team: userTeam()} : asset, true, true) : ""}</span><span class="tr-tile-main"><strong class="tr-tile-name">${escapeHtml(pick.short)}</strong></span>${route ? `<span class="tr-tile-to">${route}</span>` : ""}<span class="tr-tile-roles tr-tile-terms">${terms ? `<span class="tr-tile-note">${escapeHtml(terms)}</span>` : ""}${removeSide && state.tradeTab !== "finder" && asset.kind === "pick" && globalThis.TradePickTerms?.eligible(asset) && typeof tradePickRuleSummary === "function" ? `<button type="button" class="tr-text-button tr-tile-conditions" data-pick-terms-open="${escapeAttr(id)}">${escapeHtml(tradePickRuleSummary(id) || "Add conditions")}</button>` : ""}</span>${valueCell}<span class="tr-tile-ovr"></span><span class="tr-tile-contract tr-tile-terms">${details}</span>${remove}</li>`;
  }
  const overall = tradeKnownNumber(asset.overall ?? asset.ratings?.overall);
  const roles = typeof playerRoleChip === "function" && (asset.primary_off_role || asset.primary_def_role) ? `<span class="tr-role-pair">${playerRoleChip(asset.primary_off_role)}${playerRoleChip(asset.primary_def_role)}</span>` : "";
  const sub = [asset.position, asset.age != null ? `${asset.age}` : ""].filter(Boolean).map(escapeHtml).join(" · ");
  const contract = Object.keys(asset.salary_by_year || {}).length || asset.contract_terms?.length || asset.contract ? tradeAssetContract(asset) : "—";
  void roles;
  const roleField = `<span class="tr-tile-roles">${[asset.primary_off_role, asset.primary_def_role].filter(Boolean).map(role => { const [label, tone] = (typeof PLAYER_ROLE_CHIPS === "object" && PLAYER_ROLE_CHIPS[role]) || [role, "unknown"]; return `<span class="role-text role-${escapeAttr(tone)}">${escapeHtml(label)}</span>`; }).join("") || "—"}</span>`;
  // PASS6-PLAN: a player coming to you in a two-team deal you are building can be sent straight on (trade-help.js);
  // PASS61-DESK: in talks too (their offer, their counter): the third team joins the deal you send back.
  const redirect = removeSide === "to" && !routeFrom && state.modal?.kind === "tradeRoom" && state.tradeTab === "builder" && state.tradeView === "deal"
    ? globalThis.TradeHelp?.redirectControl?.(asset) || ""
    : sendFrom !== null ? globalThis.TradeHelp?.finderControl?.(asset, sendFrom) || "" : "";
  return `<li class="tr-tile${fresh ? " is-new" : ""}"><span class="tr-tile-face">${playerHeadshotMarkup(asset, "trade-player-headshot") || ""}</span><span class="tr-tile-main"><span class="tr-tile-top"><button type="button" class="trade-player-link tr-tile-name" data-dashboard-player-card="${escapeAttr(id)}">${playerNameWithInjuryMarkup(asset, name)}${tradeHoldMark(asset)}</button>${sub ? `<span class="tr-tile-meta">${sub}</span>` : ""}${redirect}</span></span>${route ? `<span class="tr-tile-to">${route}</span>` : ""}${roleField}${valueCell}<span class="tr-tile-ovr" title="Overall rating">${overall === null ? "—" : `<b style="color:${tradeRatingColor(overall)}">${overall.toFixed(0)}</b>`}</span><span class="tr-tile-contract">${contract}</span>${remove}${state.modal?.kind === "tradeOffers" || (state.modal?.kind === "tradeRoom" && (state.tradeTab === "finder" ? state.tradeFinderView === "results" && !removeSide : state.tradeView === "deal")) ? offerReadout(asset) : ""}</li>`;
}

function incomingOfferAsset(asset) {
  return `<div class="trade-ledger-scroll">${tradeAssetTable([asset])}</div>`;
}

function incomingOfferSide(team, assets, { compact = false, sendFrom = null } = {}) {
  return `<section class="incoming-offer-side"><header>${teamLogoSrc(team)?`<img src="${escapeAttr(teamLogoSrc(team))}" alt="">`:""}<strong>${escapeHtml(team)} receives</strong></header><ul class="tr-tiles" aria-label="${escapeAttr(team)} incoming assets">${assets.length ? assets.map(asset => tradeDealTile(asset, {sendFrom})).join("") : '<li class="tr-tiles-empty offer-pick-empty">No assets in this package</li>'}</ul></section>`;
}

function incomingOfferPackage(receipts, {sendFrom = null} = {}) {
  return `<div class="incoming-offer-package">${receipts.map(({team,assets}) => incomingOfferSide(team,assets || [], {sendFrom: sendFrom !== null && receipts.length === 2 && team === userTeam() ? sendFrom : null})).join("")}</div>`;
}

function tradeReceipts(proposal) {
  if (!proposal.transfers) return [{team:teamLabel(proposal.to_team_id || proposal.to_team),assets:proposal.from_assets},
    {team:teamLabel(proposal.from_team_id || proposal.from_team),assets:proposal.to_assets}];
  return [...new Set(proposal.transfers.flatMap(leg => [leg.from_team_id,leg.to_team_id]))].map(id => ({
    team:teamLabel(id),assets:proposal.transfers.filter(leg => leg.to_team_id === id).flatMap(leg => leg.assets)}));
}

function offerCard(offer, index) {
  // TRADE-TALKS: an offer about one player is a short conversation (trade-talks.js).
  if (offer.talk && globalThis.TradeTalks) return globalThis.TradeTalks.cardMarkup(offer, index);
  const proposal = offer.proposal || {};
  const from = teamLabel(proposal.from_team_id || proposal.from_team);
  const to = teamLabel(proposal.to_team_id || proposal.to_team);
  const legal = offer.legality?.status || "unknown";
  const repeatCount = Math.max(1, Number(offer.repeat_count) || 1);
  const lastProposed = offer.repeat_dates?.at?.(-1) || offer.offer_context?.last_proposed_date || offer.offer_context?.created_date;
  const repeatedLabel = repeatCount > 1 ? `<small class="incoming-offer-repeat" title="This identical trade has been proposed ${repeatCount} times">Sent ${repeatCount}×${lastProposed ? ` · latest ${escapeHtml(typeof shortDate === "function" ? shortDate(lastProposed) : lastProposed)}` : ""}</small>` : "";
  return `<article class="incoming-offer${repeatCount > 1 ? " incoming-offer--repeated" : ""}">
    <header class="incoming-offer-heading"><div><span>Offer ${index + 1}</span>${repeatedLabel}<strong>${escapeHtml(proposal.transfers ? tradeReceipts(proposal).map(row=>row.team).join(' ↔ ') : `${from} ↔ ${to}`)}</strong></div>${tradeLegalityBadge(offer)}</header>
    ${incomingOfferPackage(tradeReceipts(proposal))}
    ${offer.offer_context?.final_offer ? `<p class="incoming-offer-final"><strong>Final offer:</strong> ${escapeHtml(textValue(offer.offer_context.final_offer.text))}</p>` : ""}
    ${offer.trade_reasons?.text ? `<p class="incoming-offer-reason"><strong>Why:</strong> ${escapeHtml(offer.trade_reasons.text)}</p>` : ""}
    ${typeof tradeWantsOfferSummary==='function'?tradeWantsOfferSummary(offer):''}
    ${tradeLegalityIssues(offer)}${globalThis.ContractTalks?.warningsMarkup?.([...(offer.promise_warnings || []), ...(offer.owner_warnings || [])]) || ""}
    <div class="incoming-offer-analysis-row">
      ${tradeCandidateInsights(offer, proposal.id || `offer-${index}`)}
      <div class="incoming-offer-analysis-actions"><button type="button" class="tr-text-button" data-offer-reject="${index}">Decline</button><button type="button" class="tr-button is-primary" data-offer-accept="${index}" ${legal !== "legal" ? "disabled" : ""}>Accept Trade</button></div>
    </div>
  </article>`;
}

// The Finder's "Anything else?" pieces: the assets you searched with stay out (selling, your own; buying, the target).
function finderElseGroups(proposal) {
  const buying = Boolean(state.tradeFinderTargetTeam);
  const searched = (buying ? state.selectedTo : state.selectedFrom) || [];
  return unwantedGroups(proposal, {buying, locked: searched.map(asset => asset.id || asset.value)});
}

function tradeCandidateCard(candidate, index, mode) {
  const proposal = candidate?.proposal || {};
  const fromTeam = teamLabel(proposal.from_team_id || proposal.from_team || "");
  const toTeam = teamLabel(proposal.to_team_id || proposal.to_team || "");
  const legal = candidate?.legality?.status || "unknown";
  const evaluations = candidate?.evaluations || [];
  // TRADE-ANYTHING-ELSE: ask a found trade's team for something else of the same value (ANYTHING-ELSE-EVERYWHERE:
  // also when you buy, and one team's part of a three-team deal); its "no" stays on the card.
  const canElse = mode === "finder" && finderElseGroups(proposal).length > 0;
  const noElse = mode === "finder" ? (state.tradeFinderNoElse || {})[proposal.id] : "";
  return `
    <article class="trade-candidate-card ${mode === "offer" ? "incoming" : "market"}"${mode === "finder" ? ` data-finder-card="${index}"` : ""}>
      <header class="trade-candidate-head">
        <div><span>${mode === "offer" ? "Incoming proposal" : `Option ${index + 1}${candidate?.anything_else ? " · their other offer" : ""}`}</span><strong>${escapeHtml(proposal.transfers ? tradeReceipts(proposal).map(row=>row.team).join(' ↔ ') : `${fromTeam} ↔ ${toTeam}`)}</strong></div>
        ${mode === "finder" && globalThis.TradeFresh?.cardGone?.(candidate) ? "" : tradeLegalityBadge(candidate)}
      </header>
      ${mode === "finder" ? globalThis.TradeFresh?.cardNote?.(candidate) || "" : ""}
      ${mode === "offer" ? incomingOfferPackage(tradeReceipts(proposal)) : `<div class="tr-found-body">${incomingOfferPackage(tradeReceipts(proposal), {sendFrom: mode === "finder" && !proposal.transfers && !globalThis.TradeFresh?.cardGone?.(candidate) ? index : null})}${tradeFoundPayroll(proposal)}</div>`}
      ${typeof tradeWantsOfferSummary==='function'?tradeWantsOfferSummary(candidate):''}
      ${tradeLegalityIssues(candidate)}${globalThis.ContractTalks?.warningsMarkup?.([...(candidate.promise_warnings || []), ...(candidate.owner_warnings || [])]) || ""}
      ${tradeCandidateInsights(candidate, proposal.id || `finder-${index}`)}
      ${noElse ? `<p class="tr-else-none">${escapeHtml(noElse)}</p>` : ""}
      <footer>
        ${mode === "offer"
          ? `<div><button type="button" data-offer-reject="${index}" class="tr-text-button trade-reject-button">Decline</button><button type="button" data-offer-accept="${index}" class="tr-button is-primary trade-accept-button" ${legal === "legal" ? "" : "disabled"}>Accept Trade</button></div>`
          : `${canElse ? `<button type="button" data-finder-else="${index}" class="tr-button trade-else-button" title="${escapeAttr(state.tradeFinderTargetTeam ? "Say what of yours you'd rather keep; they look for something else of about the same value" : "Say what you don't want; they look for something else of about the same value")}" ${globalThis.TradeFresh?.cardGone?.(candidate) ? "disabled" : ""}>Anything else?</button>` : ""}<button type="button" data-inspect-finder="${index}" class="tr-button is-primary trade-accept-button" ${globalThis.TradeFresh?.cardGone?.(candidate) ? "disabled" : ""}>Open in builder</button>`}
      </footer>
    </article>`;
}

// Beside each found trade (UI notes Dec 10: one trade a row, "maybe we add some other graphs"): your payroll for the
// next four seasons, now (outlined) and after this trade (filled), against the tax line, with the change over each.
function tradeFoundPayroll(proposal) {
  const payload = state.data?.tradeUser || {};
  const seasons = Object.keys(payload.cap_by_year || {}).sort().slice(0, 4);
  if (!seasons.length || typeof tradeCapImpactRows !== "function") return "";
  const mine = userTeam();
  const receives = tradeReceipts(proposal).find(row => row.team === mine)?.assets || [];
  const sends = proposal.transfers
    ? proposal.transfers.filter(leg => teamLabel(leg.from_team_id) === mine).flatMap(leg => leg.assets || [])
    : teamLabel(proposal.from_team_id || proposal.from_team) === mine ? proposal.from_assets || [] : proposal.to_assets || [];
  const after = tradeCapImpactRows(payload, receives, sends, seasons);
  const cap = (season) => payload.cap_by_year?.[season] || {};
  const top = Math.max(1, ...seasons.flatMap((season, index) => [Number(cap(season).salary_total_millions || 0), Number(after[index].payroll || 0), Number(cap(season).tax_line_millions || 0)])) * 1.08;
  const pct = (value) => `${Math.max(0, Math.min(100, (Number(value) / top) * 100)).toFixed(1)}%`;
  const years = seasons.map((season, index) => {
    const now = tradeKnownNumber(cap(season).salary_total_millions);
    const row = after[index] || {};
    const delta = tradeKnownNumber(row.delta);
    const tone = delta > 0.05 ? "is-up" : delta < -0.05 ? "is-down" : "";
    const tax = tradeKnownNumber(cap(season).tax_line_millions);
    const words = `${shortSeasonLabel(season)}: ${now === null ? "unknown" : money(now)} now, ${row.payroll == null ? "unknown" : money(row.payroll)} after${tax ? `; tax line ${money(tax)}` : ""}`;
    return `<div class="tr-fp-year" title="${escapeAttr(words)}"><em class="${tone}">${delta === null || Math.abs(delta) < 0.05 ? "—" : signedMoney(delta)}</em><div class="tr-fp-plot" role="img" aria-label="${escapeAttr(words)}">${now === null ? "" : `<i class="tr-fp-now" style="height:${pct(now)}"></i>`}${row.payroll == null ? "" : `<i class="tr-fp-after" style="height:${pct(row.payroll)}"></i>`}${tax ? `<b class="tr-fp-tax" style="bottom:${pct(tax)}"></b>` : ""}</div><span>${escapeHtml(shortSeasonLabel(season))}</span></div>`;
  }).join("");
  const logo = teamLogoSrc(mine);
  return `<figure class="tr-found-payroll"><figcaption>${logo ? `<img src="${escapeAttr(logo)}" alt="" />` : ""}${escapeHtml(mine)} payroll</figcaption><div class="tr-fp-chart">${years}</div><div class="tr-fp-key"><span><i class="tr-fp-now"></i>Now</span><span><i class="tr-fp-after"></i>After</span><span><i class="tr-fp-tax"></i>Tax</span></div></figure>`;
}

function tradeOfferSide(team, assets, evaluation) {
  return `
    <section class="trade-offer-side" ${teamBrandStyle(team)}>
      <header>${teamLogoSrc(team) ? `<img src="${escapeAttr(teamLogoSrc(team))}" alt="" />` : ""}<strong>${escapeHtml(team)}</strong><span>SENDS</span></header>
      <div>${assets.length ? assets.map((asset) => `<p><b>${escapeHtml(asset.label || asset.name || asset.value || asset.id || "Asset")}</b><small>${escapeHtml(asset.kind === "player" ? asset.position || "Player" : asset.kind === "pick_swap" ? "Pick swap right" : "Draft capital")}</small></p>`).join("") : `<p><b>Future considerations</b></p>`}</div>
      <footer><span>Incoming value</span><strong>${Number(evaluation?.incoming_value || 0).toFixed(1)}</strong></footer>
    </section>`;
}

function tradeEvaluationPanel(row) {
  // PASS6-NEGO: another team's exact willingness (its net value, its price, the gap, its roster values of each side,
  // strategy and lean points) is never drawn; only your own team's numbers are. The server takes them out of private
  // checks, talks and offers to you; a Trade Finder deal still carries them for its own tools.
  const userId = typeof state !== "undefined" ? state.home?.save?.user_team?.id : undefined;
  const own = row.perspective_team_id === userId || (typeof userTeam === "function" && teamLabel(row.perspective_team_id) === userTeam());
  // PASS61-DESK: a team another person runs (multiplayer) keeps its numbers, as before Pass 6.
  const person = typeof tradePeopleRun === "function" && tradePeopleRun(row.perspective_team_id);
  if (row.willingness_hidden || (row.perspective_team_id && !own && !person)) return tradePartnerPanel(row);
  const net = tradeKnownNumber(row.net_value);
  const decision = String(row.decision || "").toLowerCase();
  const legality = String(row.legality_status || "legal").toLowerCase();
  const accepted = Boolean(row.accepted) || decision === "accept" || decision.startsWith("accept_");
  const outcome = legality === "manual_review_required" ? "Needs review" : legality === "illegal" ? "Cannot accept" : accepted ? decision === 'accept_bounded_ai_discretion' ? 'Accepts limited value loss' : "Would accept" : "Would decline";
  const outcomeClass = accepted && legality === "legal" ? "accepted" : "rejected";
  const notes = textValue(row.notes || "");
  const noteValue = (pattern) => {
    const match = notes.match(pattern);
    return match ? tradeKnownNumber(match[1]) : null;
  };
  const threshold = row.incoming_asset_value == null
    ? noteValue(/threshold\s+([+-]?\d+(?:\.\d+)?)/i) ?? tradeKnownNumber(row.acceptance_threshold)
    : tradeKnownNumber(row.acceptance_threshold);
  const rawScore = net !== null && threshold !== null ? 50 + (net-threshold)*4.5 : tradeKnownNumber(row.acceptance_score);
  const score = rawScore === null ? null : clampNumber(rawScore, 0, 100);
  const margin = net !== null && threshold !== null ? net-threshold : null;
  const strategic = noteValue(/strategic fit\s+([+-]?\d+(?:\.\d+)?)/i);
  const personality = tradeKnownNumber(row.personality_adjustments?.total) ?? noteValue(/personality adjustment\s+([+-]?\d+(?:\.\d+)?)/i);
  const phaseKey = row.window_phase || notes.match(/\bPhase=([^;.]+)/i)?.[1]?.trim() || '';
  const phase = ({peak:'Peak window',entering:'Entering peak window',exiting:'Exiting peak window',rebuilding:'Rebuilding',contending:'Peak window',contending_with_future_upside:'Peak window',developing:'Entering peak window',retooling:'Exiting peak window'})[phaseKey] || '';
  const signed = (value) => value == null ? "—" : `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}`;
  const details = [
    ["Receives · roster value", row.incoming_asset_value == null ? '—' : Number(row.incoming_asset_value).toFixed(1)],
    ["Sends · roster value", row.outgoing_value == null ? '—' : Number(row.outgoing_value).toFixed(1)],
    ["Strategy + roster plan", signed(tradeKnownNumber(row.strategic_adjustment) ?? strategic)],
    ["Manager lean", signed(personality)],
    ["Net benefit", signed(net)],
    ["Required benefit", signed(threshold)],
    ["Team direction", phase],
  ].filter(([, value]) => value !== "—" && value !== "");
  const noteHasBreakdown = /\bPhase=/i.test(notes);
  return `
    <div class="trade-evaluation-panel ${outcomeClass}">
      <header><strong>${escapeHtml(row.team_abbrev || teamLabel(row.perspective_team_id))}</strong><span>${outcome}</span></header>
      ${!accepted && row.value_line_refusal ? `<p class="trade-evaluation-refusal">${margin !== null && margin >= 0 ? "<b>The value is there, but they say no:</b> " : ""}${escapeHtml(textValue(row.value_line_refusal))}</p>` : ""}
      ${margin === null ? "" : `<div class="trade-evaluation-score" title="Net benefit minus required benefit. A positive margin passes the value test; core, premium-return, roster and legality safeguards can still block a trade. Not an acceptance probability."><span>Value margin</span><strong>${signed(margin)} ${margin >= 0 ? 'above' : 'below'} line</strong></div><div class="trade-evaluation-meter tr-margin-meter" aria-hidden="true"><i class="${margin >= 0 ? "is-above" : "is-below"}" style="left:${Math.min(50, score).toFixed(1)}%;width:${Math.abs(score - 50).toFixed(1)}%"></i><b></b></div>`}
      ${details.length ? `<dl class="trade-evaluation-details">${details.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>` : ""}
      ${(row.decision_reasons || []).length ? `<ul class="trade-decision-reasons">${row.decision_reasons.map(reason=>`<li>${escapeHtml(reason)}</li>`).join('')}</ul>` : ''}
      <details class="trade-value-help"><summary>Why this decision?</summary><p>Receives − sends + strategy and roster plan + manager lean = net benefit. The required benefit is specific to this deal. Meeting it is necessary for ordinary approval, but does not override core commitments, premium-player returns, roster planning or trade rules.${decision === 'accept_bounded_ai_discretion' ? ' This GM accepted a limited value loss through bounded negotiation discretion.' : ''}</p>${notes ? `<p>${escapeHtml(notes)}</p>` : ''}</details>
    </div>`;
}

// Another team in a deal: its answer or your assistant's read, and its reasons in words.
function tradePartnerPanel(row) {
  const legality = String(row.legality_status || "legal").toLowerCase();
  const decision = String(row.decision || "").toLowerCase();
  const answered = row.accepted !== undefined && row.accepted !== null;
  const accepted = Boolean(row.accepted) || decision === "accept" || decision.startsWith("accept_");
  const outcome = legality === "illegal" ? "Cannot accept" : row.read?.word ? textValue(row.read.word) : answered ? (accepted ? "Would accept" : "Would decline") : "";
  const yes = row.read ? row.read.band === "yes" : accepted;
  const reasons = (row.decision_reasons || []).filter(reason => !/^net value/i.test(String(reason)));
  const phaseKey = row.window_phase || "";
  const phase = ({peak:'Peak window',entering:'Entering peak window',exiting:'Exiting peak window',rebuilding:'Rebuilding',contending:'Peak window',contending_with_future_upside:'Peak window',developing:'Entering peak window',retooling:'Exiting peak window'})[phaseKey] || '';
  return `
    <div class="trade-evaluation-panel ${yes && legality === "legal" ? "accepted" : "rejected"} is-partner">
      <header><strong>${escapeHtml(row.team_abbrev || teamLabel(row.perspective_team_id))}</strong>${outcome ? `<span>${escapeHtml(outcome)}</span>` : ""}</header>
      ${!accepted && row.value_line_refusal ? `<p class="trade-evaluation-refusal">${escapeHtml(textValue(row.value_line_refusal))}</p>` : ""}
      ${phase ? `<dl class="trade-evaluation-details"><div><dt>Team direction</dt><dd>${escapeHtml(phase)}</dd></div></dl>` : ""}
      ${reasons.length ? `<ul class="trade-decision-reasons">${reasons.map(reason => `<li>${escapeHtml(textValue(reason))}</li>`).join("")}</ul>` : ""}
    </div>`;
}

function freeAgentOfferPanel(player, exclusive = false) {
  const minimum = 1.9;
  const maximum = Math.max(minimum, Number(state.data.freeagency?.cap?.max_offer_aav_millions || minimum));
  const initial = clampNumber(Number(player.ask_millions || minimum), minimum, maximum);
  return `
    <div class="section-head"><div><h3>${escapeHtml(player.name)}</h3><p class="muted">${escapeHtml(player.position)} age ${escapeHtml(player.age)} ${escapeHtml(player.height)}</p></div><span class="pill">${money(player.ask_millions)} ask</span></div>
    <div class="grid-2">
      <div class="item"><strong>Role</strong><span>${player.mpg} MPG | ${player.ppg} PPG</span></div>
      <div class="item"><strong>Ratings</strong>${playerSummaryRatings(player)}</div>
    </div>
    <div class="form-grid">
      <label>AAV<input id="faAav" type="number" min="${minimum.toFixed(1)}" max="${maximum.toFixed(1)}" step="0.1" value="${initial.toFixed(1)}" aria-describedby="faOfferLimit" /></label>
      <label>Years<input id="faYears" type="number" min="1" max="5" step="1" value="2" /></label>
      <span id="faOfferLimit" class="free-agent-offer-limit">Maximum ${money(maximum)} AAV</span>
      <button id="submitFaOffer">${exclusive ? "Offer Re-Signing" : "Make Offer"}</button>
    </div>`;
}

function staffCandidateCard(candidate) {
  return `
    <div class="item">
      <strong>${escapeHtml(candidate.name)} <span class="pill">${Number(candidate.grade || 0).toFixed(1)}</span></strong>
      <div class="asset-meta">${escapeHtml(rowLabel(candidate.slot))} | ${escapeHtml(candidate.archetype || "")} | ask ${money(candidate.asking_salary_millions)} × ${candidate.asking_years || 2}</div>
      <div class="toolbar"><button ${staffActionAttributes(candidate.slot, "negotiate")} data-staff-id="${escapeAttr(candidate.id)}" data-staff-slot="${escapeAttr(candidate.slot)}" data-staff-ask="${escapeAttr(candidate.asking_salary_millions)}" data-staff-years="${escapeAttr(candidate.asking_years || 2)}">Offer And Hire</button></div>
    </div>`;
}

function prospectInjuryTitle(report) {
  if (!report?.available) return "No injury information on file";
  const history = report.history || [];
  const lines = [history.length
    ? `History: ${history.map((row) => `${row.body_area} (${row.severity}${row.season ? `, ${row.season}` : ""}${row.status ? `, ${row.status}` : ""})`).join("; ")}`
    : "History: none on file"];
  lines.push(report.current ? `Current: ${report.current.body_area} (${report.current.severity}), expected back ${report.current.return_date || "unknown"}` : "Current: healthy");
  lines.push(`Projected risk: ${report.risk_label || "unknown"}${report.injury_prone ? " (injury prone)" : ""}`);
  return lines.join("\n");
}

// Compact marker: current injury cross, past-injury count, projected-risk word. Empty when the engine has no medical data.
// compact: only show something notable (current injury, history, or above-low risk), for dense cards.
// Small headshot at the start of a draft-board name cell (bottom-aligned, filling the row; lazy-loaded).
function prospectFaceMarkup(row) {
  const source = String(row?.prospect?.headshot_url || row?.headshot_url || "").trim();
  if (!source) return "";
  return `<span class="player-headshot-frame prospect-board-face" aria-hidden="true"><img class="roster-player-headshot" src="${escapeAttr(source)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></span>`;
}

function prospectInjuryMarkup(report, { compact = false } = {}) {
  if (!report?.available) return "";
  const history = (report.history || []).length;
  if (compact && !history && !report.current && String(report.risk_label || "Low") === "Low") return "";
  const current = report.current ? `<span class="season-injury-status prospect-injury-current" aria-hidden="true">✚</span>` : "";
  const past = history ? `<span class="prospect-injury-history">${history} past</span>` : "";
  const risk = `<span class="prospect-injury-risk prospect-injury-risk-${escapeAttr(String(report.risk_label || "low").toLowerCase())}">${escapeHtml(report.risk_label || "Low")}</span>`;
  const title = prospectInjuryTitle(report);
  return `<span class="prospect-injury-marker" role="img" aria-label="${escapeAttr(title.replace(/\n/g, ". "))}" title="${escapeAttr(title)}">${current}${past}${risk}</span>`;
}

