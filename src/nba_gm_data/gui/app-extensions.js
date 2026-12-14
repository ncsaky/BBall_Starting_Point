/* app-extensions.js: contract extension window: terms, cap table, analysis tabs, offer and outcome. Split out of app.js (2026-11-30); loads after it, in index.html order. */
async function openExtensionNegotiation(playerId = "") {
  if (playerId && await focusOpenExtensionCard(playerId)) return;
  // His page opens at once with what Home knows ("Opening talks…") and becomes the talks when the room and his card
  // arrive (both asked for together). Pass 1: pressing Extend used to close the menu and show nothing for 2-3 s.
  const shell = playerId ? await openExtensionShell(playerId) : null;
  // Not wanted any more: he closed the page or opened a window over it. The page then says how to reopen the talks
  // instead of waiting forever, and nothing is pulled in front of what he is doing.
  const stillWanted = () => !shell || (Boolean(window.CardBoard?.isOpen?.(shell.id)) && !state.modal);
  const leave = () => fillPlayerCardQuietly(shell.id, {title: shell.title, body: playerCardShellBody(shell.player, true, "Press Extend… on his contract to open the talks."), context: null});
  try {
    const [room, early] = await Promise.all([
      action("extension_room", {...savePayload(), team: userTeam(), player_id: playerId || undefined}),
      playerId ? loadPlayerCardDetail(playerId) : Promise.resolve(null),
    ]);
    if (shell && state.currentSave !== shell.saveId) return;
    if (shell && !stillWanted()) return leave();
    const eligible = (room.candidates || []).filter((candidate) => candidate.eligible);
    const selectedId = playerId || eligible[0]?.player_id || room.candidates?.[0]?.player_id || "";
    const detail = selectedId === playerId ? early : selectedId ? await loadPlayerCardDetail(selectedId) : null;
    state.modal = {
      kind: "contractExtension",
      title: "Contract Extension",
      subtitle: `${teamLabel(room.team)} · ${room.date || ""}`,
      room,
      selectedPlayerId: selectedId,
      detail,
      response: null,
      body: extensionNegotiationBody(room, selectedId, null, detail),
    };
    const context=state.modal;
    context.outcome=null;
    context.extensionApplied=false;
    await openPlayerCardOnClipboard({key:`extension:${selectedId}`, title:`${detail?.name || "Player"} · Contract Extension`,body:context.body,kind:"extension",context});
  } catch (error) {
    if (shell && state.currentSave === shell.saveId) {
      fillPlayerCardQuietly(shell.id, {title: shell.title, body: playerCardShellBody(shell.player, true, "The talks didn't open. Close this page and try again."), context: null});
    }
    showToast(error.message || "Extension room could not be opened.", true);
  }
}

// The page that stands in while the talks load: his player page, which the talks then take over in place (an
// extension page reuses an open player page of the same player).
async function openExtensionShell(playerId) {
  if (!state.currentSave || state.tutorial) return null;
  const player = rosterRows(state.data.dashboard || {}).find((row) => String(row.id) === String(playerId)) || knownPlayerRow(playerId);
  const key = `dashboard:${playerId}`;
  const title = `${player?.name || "Player"} · Contract Extension`;
  await openPlayerCardOnClipboard({key, title, body: playerCardShellBody(player, false, "Opening talks…")});
  const entry = (state.clipboardPlayerCards || []).find((item) => item.saveId === String(state.currentSave) && item.key === key);
  return entry ? {id: entry.id, key, title, player, saveId: state.currentSave} : null;
}

function extensionNegotiationBody(room, selectedPlayerId, response = null, detail = null, draft = null) {
  const candidate=(room.candidates||[]).find(item=>item.player_id===selectedPlayerId)||(room.candidates||[])[0];
  const player=detail||{name:candidate?.name||"Player",position:candidate?.position||"",age:candidate?.age,height:candidate?.height,ratings:candidate?.ratings||{},season:{},recent_games:[],career_seasons:[],is_prospect:false};
  return approvedPlayerCardBody(player,{extension:{room,selectedPlayerId,response,draft}});
}

// Contract extension builder: the same honest layout as the free-agency Offer Builder. Every number comes from the
// extension_room payload, which reads the rule submit_extension_offer applies (app_actions.extension_offer_terms):
// his price from you, his market ask, the longest deal before his projected retirement, the hard-cap limit for each
// term, and the multi-season cap table with the luxury-tax rule (trade_tax).
function extensionCandidate(room, selectedPlayerId) {
  const candidates = room?.candidates || [];
  return candidates.find((item) => item.player_id === selectedPlayerId) || candidates[0] || null;
}

function extensionMinimum(room = {}) {
  return Number(room.offer_rules?.minimum_aav_millions ?? 1.8);
}

// CONTRACT-TERMS: the most the first season may pay for this salary path and length (every season under the hard
// cap; the first season under the CBA's extension limit), from extension_room.
function extensionMaximum(candidate, years, path = "flat") {
  const byPath = candidate?.max_aav_by_path?.[path];
  return Number((byPath || candidate?.max_aav_by_years || {})[String(years)] || 0);
}

// What the shape (salary path, option) is worth to him against the flat, option-free extension his price was set on.
function extensionTermsFactor(candidate, draft, years) {
  const value = candidate?.terms_factors?.[draft.path || "flat"]?.[draft.option || "none"]?.[String(years)];
  return Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 1;
}

function extensionPathRate(candidate, path) {
  const pct = Number(candidate?.max_raise_pct ?? 8) / 100;
  return path === "rising" ? pct : path === "declining" ? -pct : 0;
}

// The largest offer on the builder's $0.1M steps that stays under that limit.
function extensionOfferCeiling(maximum) {
  return Math.floor(Number(maximum || 0) * 10 + 1e-6) / 10;
}

// Default offer: his market ask for his preferred term (both limited to what the rules allow).
function extensionDefaultDraft(candidate, room = {}) {
  const safe = Math.max(1, Number(candidate?.safe_years || 1));
  const years = Math.max(1, Math.min(safe, Number(candidate?.preferred_years || 1)));
  const minimum = extensionMinimum(room);
  // STAR-CONTRACTS: a star's extension is priced as a deal with full raises, so his default offer rises.
  const path = candidate?.extension_price_reference === "rising" ? "rising" : "flat";
  const maximum = Math.max(minimum, extensionOfferCeiling(extensionMaximum(candidate, years, path)));
  const ask = Number(candidate?.market_ask_millions ?? candidate?.projected_aav_millions ?? minimum);
  return { years, aav: roundOfferTenth(clampNumber(ask, minimum, maximum)), guaranteed: true, path, option: "none" };
}

// The luxury tax the game charges on a season's payroll (trade_tax.luxury_tax_bill): brackets of about 3.33% of the
// tax line, $1.50 / $1.75 / $2.50 / $3.25 per dollar (repeat taxpayers a dollar more), then 50 cents more per bracket.
function extensionLuxuryTax(payroll, rule = {}) {
  const line = Number(rule.line_millions || 0);
  const bracket = Number(rule.bracket_millions || 0);
  const rates = Array.isArray(rule.rates) && rule.rates.length ? rule.rates.map(Number) : [1.5, 1.75, 2.5, 3.25];
  const step = Number(rule.step_after ?? 0.5);
  let over = Number(payroll || 0) - line;
  if (!(line > 0) || !(bracket > 0) || !(over > 0)) return 0;
  let bill = 0;
  let index = 0;
  while (over > 0) {
    const rate = index < rates.length ? rates[index] : rates[rates.length - 1] + step * (index - rates.length + 1);
    const chunk = Math.min(over, bracket);
    bill += chunk * rate;
    over -= chunk;
    index += 1;
  }
  return bill;
}

// The decision submit_extension_offer makes for this draft, plus the cap table with the offer applied.
function extensionOfferPreview(candidate, room = {}, draft = {}) {
  const rules = room.offer_rules || {};
  const minimum = extensionMinimum(room);
  const margin = Number(rules.accept_margin_millions ?? 0.001);
  const safe = Math.max(0, Number(candidate?.safe_years || 0));
  const years = Math.max(1, Math.min(Number(rules.max_years || 5), Math.round(Number(draft.years || 1))));
  const aav = roundOfferTenth(draft.aav);
  const guaranteed = draft.guaranteed !== false;
  const key = guaranteed ? "guaranteed" : "non_guaranteed";
  const line = Number(candidate?.accept_line_millions?.[key]);
  const path = draft.path || "flat";
  const option = years >= 2 ? (draft.option || "none") : "none";
  const optionProblem = (draft.option || "none") !== "none" && years < 2 ? "An option needs a contract of at least two seasons (the option is the last one)." : "";
  // The engine's test (submit_extension_offer): first-year salary x the shape's value to him must reach his price.
  const factor = extensionTermsFactor(candidate, { path, option }, years);
  const passes = (offer) => Math.round(offer * factor * 100) / 100 + margin >= line;
  let price = Number(candidate?.accept_offer_millions?.[key]);
  if (Number.isFinite(line) && Math.abs(factor - 1) > 1e-9) {
    price = Math.ceil(((line - margin) / factor) * 10 - 1e-6) / 10;
    while (!passes(price)) price = roundOfferTenth(price + 0.1);
    while (price - 0.1 > 0 && passes(roundOfferTenth(price - 0.1))) price = roundOfferTenth(price - 0.1);
    price = Math.max(minimum, price);
  }
  const maximum = extensionMaximum(candidate, years, path);
  const accepts = Number.isFinite(line) && passes(aav) && !optionProblem;
  const rate = extensionPathRate(candidate, path);
  const start = Number.parseInt(candidate?.start_season, 10);
  const seasons = (candidate?.cap_table || []).map((row) => {
    const year = Number.parseInt(row.season, 10);
    const inDeal = Number.isFinite(start) && year >= start && year < start + years;
    const salary = inDeal ? Math.round(aav * (1 + rate * (year - start)) * 100) / 100 : 0;
    const payroll = Number(row.salary_total_millions || 0);
    const after = payroll + salary;
    const rule = row.tax_rule || {};
    const taxLine = Number(rule.line_millions || row.tax_line_millions || 0);
    const taxBill = extensionLuxuryTax(after, rule);
    return {
      season: row.season, inDeal, payroll, current: Number(row.player_salary_millions || 0), salary, after, taxLine,
      roomLine: Number(row.tax_line_millions || taxLine),
      taxRoom: Number(row.tax_space_millions || 0) - salary, hardRoom: Number(row.hard_cap_space_millions || 0) - salary,
      taxBill,
      repeater: Boolean(rule.repeater), unresolved: Number(row.unresolved_contract_count || 0),
    };
  });
  const overTax = seasons.filter((row) => row.inDeal && row.taxBill > 0);
  let verdict;
  if (!candidate) verdict = { tone: "blocked", headline: "No player selected", detail: "Choose an extension-eligible player." };
  else if (candidate.eligibility_reason || !candidate.eligible) verdict = { tone: "blocked", headline: "Can't extend him now", detail: candidate.eligibility_reason || "He is not eligible for an extension." };
  else if (optionProblem) verdict = { tone: "blocked", headline: "Option not allowed", detail: optionProblem };
  else if (years > safe) verdict = { tone: "no", headline: "He turns this down", detail: `He plans to retire after ${safe} season${safe === 1 ? "" : "s"} of a new deal. Offer ${safe} year${safe === 1 ? "" : "s"} or fewer.` };
  else if (aav < minimum - 1e-9) verdict = { tone: "blocked", headline: "Below the minimum", detail: `Extensions start at ${money(minimum)} a season.` };
  else if (aav > maximum + 0.001) verdict = { tone: "blocked", headline: "Over the limit", detail: `A ${years}-year extension must fit under the hard cap in every season it covers, and its first season under the league's extension limit (${money(candidate.first_year_limit_millions)}): at most ${money(maximum)} in the first season on this salary path.` };
  else if (!accepts) verdict = { tone: "no", headline: "He turns this down", detail: `He signs this extension with you from ${money(price)} in the first season${guaranteed ? "" : " without a guarantee"}. You are ${money(Math.max(0, price - aav))} short.${extensionShapeEffect(factor, path, option)}` };
  else verdict = {
    tone: "yes", headline: "He signs",
    detail: `${money(aav)} in the first season meets the ${money(price)} he needs from you on these terms${guaranteed ? "" : " without a guarantee"}.${extensionShapeEffect(factor, path, option)}${overTax.length ? ` Puts you over the tax in ${overTax.map((row) => shortSeasonLabel(row.season)).join(", ")} (allowed for extensions; the bill is in the cap table).` : ""}`,
  };
  const canSubmit = Boolean(candidate?.eligible) && !candidate?.eligibility_reason && !optionProblem && years <= safe && aav >= minimum - 1e-9 && aav <= maximum + 0.001;
  const total = Array.from({ length: years }, (_, k) => aav * (1 + rate * k)).reduce((sum, value) => sum + value, 0);
  return { aav, years, guaranteed, total, line, price, maximum, minimum, safe, accepts, ratio: Number.isFinite(price) && price > 0 ? aav / price : 0, seasons, verdict, canSubmit, path, option, factor };
}

function extensionShapeEffect(factor, path, option) {
  if (Math.abs(factor - 1) < 0.005) return "";
  const pieces = [];
  if (path === "rising") pieces.push("rising pay gives him more money in later years");
  if (path === "declining") pieces.push("falling pay gives him less in later years");
  if (option === "player") pieces.push("a player option lets him choose the last season");
  if (option === "team") pieces.push("a team option means he may never be paid the last season");
  return ` ${pieces.join("; ").replace(/^./, (c) => c.toUpperCase())}: he counts it as ${Math.round(Math.abs(factor - 1) * 100)}% ${factor > 1 ? "more" : "less"} than the same first-season salary, flat with no option.`;
}

// A no that is within a tenth of the salary he would sign for reads as close (amber), not as a flat no (user,
// 2026-11-27). The answer itself is unchanged: it is still a no until the offer reaches his price.
function extensionVerdictClose(preview) {
  return preview?.verdict?.tone === "no" && Number.isFinite(preview.price) && Number(preview.ratio) >= 0.9 && Number(preview.ratio) < 1;
}
function extensionVerdictClass(preview) {
  return `approved-card-panel fa-offer-verdict ext-verdict fa-verdict-${preview.verdict.tone}${extensionVerdictClose(preview) ? " is-close" : ""}`;
}

function extensionVerdictMarkup(preview) {
  const verdict = preview.verdict;
  const meter = clampNumber(preview.ratio * 100, 0, 150);
  return `<header>Will He Sign?</header>
    <div class="fa-verdict-line" title="${escapeAttr(verdict.detail)}"><strong>${escapeHtml(extensionVerdictClose(preview) ? "Close, but he says no" : verdict.headline)}</strong> <i class="ext-info" aria-hidden="true">i</i><span class="ext-hint">${escapeHtml(verdict.detail)}</span></div>
    ${Number.isFinite(preview.price) ? `<div class="fa-verdict-meter" title="Your salary against the salary he needs from you (100% signs)"><i><b style="width:${meter / 1.5}%"></b><u style="left:${100 / 1.5}%"></u></i><em>${Math.round(preview.ratio * 100)}% of his price</em></div>` : ""}`;
}

function extensionCapTableMarkup(preview, candidate) {
  const start = candidate?.start_season || "";
  const rows = preview.seasons.map((row) => {
    const tone = row.hardRoom < 0 ? "is-hard" : row.taxBill > 0 ? "is-tax" : "";
    const tax = row.taxBill > 0
      ? `<span class="is-negative" title="${escapeAttr(`Luxury tax on ${money(row.after)} against a ${money(row.taxLine)} line${row.repeater ? " (repeat taxpayer rates)" : ""}`)}">Bill ${money(row.taxBill)}</span>`
      : `<span class="fa-muted">—</span>`;
    return `<tr class="${row.salary ? "has-offer" : ""} ${tone}">
      <th scope="row"${row.unresolved ? ` title="${escapeAttr(`${row.unresolved} roster contracts are not set for this season yet`)}"` : ""}>${escapeHtml(shortSeasonLabel(row.season))}${row.unresolved ? "*" : ""}</th>
      <td>${money(row.payroll)}</td>
      <td>${row.current ? money(row.current) : `<span class="fa-muted">—</span>`}</td>
      <td>${row.salary ? `+${money(row.salary)}` : `<span class="fa-muted">—</span>`}</td>
      <td><strong>${money(row.after)}</strong></td>
      <td class="${row.taxRoom < 0 ? "is-negative" : ""}">${signedMoney(row.taxRoom)}</td>
      <td class="${row.hardRoom < 0 ? "is-negative" : ""}">${signedMoney(row.hardRoom)}</td>
      <td>${tax}</td>
    </tr>`;
  }).join("");
  // The game keeps two tax lines: the signing rules measure "tax room" to one, the luxury-tax bill uses another.
  const split = preview.seasons.find((row) => row.taxLine && row.roomLine && Math.abs(row.taxLine - row.roomLine) > 0.05);
  const splitNote = split ? ` Tax room is measured to the signing rules' line (${money(split.roomLine)} in ${shortSeasonLabel(split.season)}); the tax bill uses the luxury-tax line (${money(split.taxLine)}).` : "";
  const capNote = `The extension starts in ${shortSeasonLabel(start) || "the season after his deal ends"} and must fit under the hard cap in every season; it may go over the tax. * Later seasons count today's contracts only.${splitNote}`;
  return `<header title="${escapeAttr(capNote)}">Cap Position With This Extension <i class="ext-info" aria-hidden="true">i</i></header>
    <table class="fa-cap-table ext-cap-table" aria-label="Payroll by season with this extension">
      <colgroup><col style="width:10%"><col style="width:12%"><col style="width:12%"><col style="width:12%"><col style="width:12%"><col style="width:13%"><col style="width:13%"><col style="width:16%"></colgroup>
      <thead><tr><th scope="col">Season</th><th scope="col" title="Payroll today, including his current contract">Payroll</th><th scope="col" title="His current contract (already in payroll)">His deal</th><th scope="col" title="This extension">Extension</th><th scope="col">After</th><th scope="col" title="Room under the luxury tax after this extension">Tax room</th><th scope="col" title="Room under the hard cap (the second apron) after this extension">Hard-cap room</th><th scope="col" title="Luxury-tax bill if over the line">Tax bill</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="8" class="fa-empty">No cap seasons available.</td></tr>`}</tbody>
    </table>
    <p class="fa-muted ext-hint">${escapeHtml(capNote)}</p>`;
}

function extensionOfferFootMarkup(preview, legal = true) {
  const label = preview.accepts && preview.canSubmit ? `Sign for ${money(preview.aav)} × ${preview.years}` : "Make Offer";
  const disabled = !legal || !preview.canSubmit;
  const shape = `${CONTRACT_PATH_LABELS[preview.path || "flat"].toLowerCase()} salary${preview.option && preview.option !== "none" ? `, ${CONTRACT_OPTION_LABELS[preview.option].toLowerCase()}` : ""}`;
  return `<div title="${escapeAttr(`First-season salary × years. ${preview.guaranteed ? "Guaranteed" : "Non-guaranteed"} · ${shape} · ${preview.verdict.headline.toLowerCase()}`)}"><strong>${escapeHtml(contractLabel(preview.aav, preview.years))} · ${escapeHtml(money(preview.total))} total</strong></div>
    <button type="submit" class="ui-command fa-submit extension-submit${preview.accepts && !disabled ? " is-ready" : ""}" ${disabled ? "disabled" : ""}>${escapeHtml(label)}</button>`;
}

function extensionNegotiationPage(room, selectedPlayerId, response = null, detail = null, draft = null) {
  const candidate = extensionCandidate(room, selectedPlayerId);
  if (!candidate) return `<section class="player-card-page player-card-page--extension" data-player-page="0" data-page-title="Contract Extension" aria-label="Contract extension"><div class="extension-page-empty"><strong>No extension candidates</strong><p>No contracted player on this roster is available for extension review right now.</p></div></section>`;
  const offer = draft || extensionDefaultDraft(candidate, room);
  const preview = extensionOfferPreview(candidate, room, offer);
  const minimum = preview.minimum;
  const sliderMax = Math.max(minimum, extensionOfferCeiling(preview.maximum));
  const safe = preview.safe;
  const ask = Number(candidate.market_ask_millions ?? candidate.projected_aav_millions ?? 0);
  const share = Number(candidate.ask_share);
  const premium = Number(candidate.security_premium_pct?.non_guaranteed);
  const current = (candidate.current_contract_seasons || []).filter((row) => Number(row.salary) > 0);
  const lastSeason = current.at(-1)?.season;
  const radio = (name, value, label, checked, disabled = false, title = "") => `<button type="button" role="radio" aria-checked="${checked}" class="${checked ? "is-active" : ""}" data-extension-${name}-choice="${escapeAttr(value)}" tabindex="${checked ? 0 : -1}"${disabled ? " disabled" : ""}${title ? ` title="${escapeAttr(title)}"` : ""}>${escapeHtml(label)}</button>`;
  const status = response?.status === "rejected" || response?.status === "blocked"
    ? `<p class="extension-page-response ${response.status}" role="status">${escapeHtml(response.reason || "")}</p>` : "";
  return `<section class="player-card-page player-card-page--extension" data-player-page="0" data-page-title="Contract Extension" aria-label="Contract extension">
    <div class="extension-page-layout">
      <form class="fa-panel fa-builder ext-builder" data-extension-offer-form aria-label="Extension offer for ${escapeAttr(candidate.name || "player")}">
        <div class="fa-builder-scroll">
          <section class="approved-card-panel fa-builder-market"><header>What He Wants</header><dl>
            <div title="${escapeAttr(`The contract model's price: what the open market would pay him, ${candidate.preferred_years || preview.years} years preferred.`)}"><dt>Market ask <i class="ext-info" aria-hidden="true">i</i></dt><dd><strong>${contractLabel(ask, candidate.preferred_years || preview.years)}</strong></dd></div>
            <div title="${escapeAttr(`The salary your extension must reach for him to sign: ${money(candidate.accept_offer_millions?.guaranteed)} guaranteed, ${money(candidate.accept_offer_millions?.non_guaranteed)} without a guarantee${Number.isFinite(share) ? `; ${Math.round(share * 100)}% of his ask, from his flexibility with your team` : ""}.`)}"><dt>Signs with you from <i class="ext-info" aria-hidden="true">i</i></dt><dd><strong data-extension-price>${money(candidate.accept_offer_millions?.guaranteed)}</strong></dd></div>
            <div title="${escapeAttr("The contract model’s preferred length, limited by his expected retirement.")}"><dt>Preferred length <i class="ext-info" aria-hidden="true">i</i></dt><dd><strong>${candidate.preferred_years ? `${candidate.preferred_years} year${Number(candidate.preferred_years) === 1 ? "" : "s"}` : "—"}</strong></dd></div>
          </dl></section>
          <section class="approved-card-panel fa-builder-offer"><header>Your Offer</header>
            <div class="fa-offer-field fa-offer-salary" title="${escapeAttr(`${money(minimum)} minimum to ${money(extensionOfferCeiling(preview.maximum))} in the first season (hard-cap room for ${preview.years} year${preview.years === 1 ? "" : "s"} and the league's extension limit)`)}" data-extension-hint-host="limit">
              <label for="extensionOfferAav"><small>First-season salary <i class="ext-info" aria-hidden="true">i</i></small></label>
              <span class="money-input"><b>$</b><input id="extensionOfferAav" type="number" inputmode="decimal" min="${minimum.toFixed(1)}" max="${sliderMax.toFixed(1)}" step="0.1" value="${preview.aav.toFixed(1)}" data-extension-aav aria-describedby="extensionOfferAavHelp" required><b>M</b></span>
              <div class="salary-track"><input type="range" min="${minimum.toFixed(1)}" max="${sliderMax.toFixed(1)}" step="0.1" value="${preview.aav.toFixed(1)}" data-extension-aav-range aria-label="First-season salary, in millions" />
                ${salaryMarksMarkup([
                  { label: "His price", value: preview.price, attr: "data-extension-offer-set", attrValue: "price", title: `What he signs for from you: ${money(preview.price)}` },
                  { label: "Market ask", value: ask, attr: "data-extension-offer-set", title: `The open market's price: ${money(ask)}` },
                  { label: "Minimum", value: minimum, attr: "data-extension-offer-set", title: `The least an extension can pay: ${money(minimum)}` },
                ])}</div>
              <small id="extensionOfferAavHelp" class="ext-hint" data-extension-limit>${money(minimum)} minimum to ${money(extensionOfferCeiling(preview.maximum))} in the first season (hard-cap room for ${preview.years} year${preview.years === 1 ? "" : "s"} and the league's extension limit)</small>
            </div>
            <div class="fa-offer-pair"><div class="fa-offer-field"><small id="extensionYearsLabel">Years</small><div class="fa-segmented" role="radiogroup" aria-labelledby="extensionYearsLabel" data-extension-radiogroup="years">${[1, 2, 3, 4, 5].map((years) => radio("years", years, String(years), preview.years === years, years > Math.max(1, safe), years > safe ? `He plans to retire after ${safe} season${safe === 1 ? "" : "s"} of a new deal` : `At most ${money(extensionMaximum(candidate, years))} a season for ${years} year${years === 1 ? "" : "s"}`)).join("")}</div><input type="hidden" data-extension-years value="${preview.years}"></div>
            <div class="fa-offer-field" data-extension-hint-host="guarantee"><small id="extensionGuaranteeLabel">Guarantee <i class="ext-info" aria-hidden="true">i</i></small><div class="fa-segmented" role="radiogroup" aria-labelledby="extensionGuaranteeLabel" data-extension-radiogroup="guarantee">${radio("guarantee", "true", "Guaranteed", preview.guaranteed)}${radio("guarantee", "false", "Non-guaranteed", !preview.guaranteed)}</div>
              <p class="fa-offer-note ext-hint" data-extension-guarantee-note>${preview.guaranteed ? "Every season is owed in full, even if you release him." : `Each season becomes guaranteed on January 10; release him before then and you owe nothing. He asks ${Number.isFinite(premium) ? `${premium.toFixed(1)}%` : ""} more for this.`}</p></div></div>
            <div class="fa-offer-pair"><div class="fa-offer-field"><small id="extensionPathLabel">Salary path</small><div class="fa-segmented" role="radiogroup" aria-labelledby="extensionPathLabel" data-extension-radiogroup="path">${["rising", "flat", "declining"].map((value) => radio("path", value, CONTRACT_PATH_LABELS[value], preview.path === value, false, contractShapeTitle(value, Number(candidate.max_raise_pct ?? 8)))).join("")}</div></div>
            <div class="fa-offer-field" data-extension-hint-host="shape"><small id="extensionOptionLabel">Option on the last season <i class="ext-info" aria-hidden="true">i</i></small><div class="fa-segmented" role="radiogroup" aria-labelledby="extensionOptionLabel" data-extension-radiogroup="option">${["none", "player", "team"].map((value) => radio("option", value, CONTRACT_OPTION_LABELS[value], (offer.option || "none") === value, false, contractOptionTitle(value))).join("")}</div></div></div>
            <p class="fa-offer-note fa-offer-options ext-hint" data-extension-shape-note>${escapeHtml(extensionShapeNote(candidate, preview))}</p>
          </section>
          ${status}
        </div>
        <section class="${extensionVerdictClass(preview)}" data-extension-verdict role="status" aria-live="polite">${extensionVerdictMarkup(preview)}</section>
        <footer class="fa-builder-foot" data-extension-foot>${extensionOfferFootMarkup(preview, true)}</footer>
      </form>
      <div class="extension-page-impact">
        <section class="approved-card-panel fa-offer-cap ext-cap" data-extension-cap>${extensionCapTableMarkup(preview, candidate)}</section>
        <div data-extension-analysis-slot>${extensionAnalysisPanel(candidate, preview.years, preview.aav)}</div>
      </div>
    </div>
  </section>`;
}

function extensionShapeNote(candidate, preview) {
  const pct = Number(candidate?.max_raise_pct ?? 8);
  const path = preview.path || "flat";
  const words = preview.years < 2 ? "One season" : `${contractShapeTitle(path, pct)}${preview.option && preview.option !== "none" ? `; ${CONTRACT_OPTION_LABELS[preview.option].toLowerCase()} on the last season` : ""}`;
  return `${words}. The extension is saved year by year; the cap table shows each season.${candidate?.contract_history_text ? ` His current deal: ${candidate.contract_history_text}.` : ""}`;
}

function extensionDeparturePanel(candidate) {
  const analysis = candidate.analysis || {}, player = analysis.player || {}, replacement = analysis.replacement;
  const gap = replacement ? Number(replacement.overall) - Number(player.overall) : null;
  return `<div class="extension-departure"><div class="extension-departure-facts"><div><span>Minutes to replace</span><strong>${player.minutes != null ? `${Number(player.minutes).toFixed(1)} MPG` : "—"}</strong></div><div><span>Internal alternative</span><span>${replacement ? escapeHtml(replacement.name) : "No reserve in this position group"}</span></div><div><span>Current ability gap</span><span>${gap != null ? `${gap > 0 ? "+" : ""}${gap.toFixed(1)} OVR · ${Number(replacement.overall).toFixed(1)} vs ${Number(player.overall).toFixed(1)}` : "—"}</span></div></div><footer class="extension-analysis-footer"><span>Position group: ${escapeHtml(analysis.position_group || "—")}</span><span>Based on current roster</span></footer></div>`;
}

function extensionAbilityView(candidate, years) {
  const analysis = candidate.analysis || {};
  const finalYear = Number.parseInt(candidate.start_season, 10) + years - 1;
  const points = (analysis.projection || []).filter(point => Number.parseInt(point.season, 10) <= finalYear);
  if (!points.length) return '<div class="extension-analysis-empty">Development projection unavailable for this player.</div>';
  const left = 54, right = 928, top = 30, bottom = 230;
  const minimum = Math.max(0, Math.floor((Math.min(...points.map(p => p.low)) - 3) / 2) * 2);
  const maximum = Math.min(100, Math.max(minimum + 8, Math.ceil((Math.max(...points.map(p => p.high)) + 2) / 2) * 2));
  const x = index => left + (right - left) * index / Math.max(1, points.length - 1);
  const y = value => bottom - (value - minimum) / (maximum - minimum) * (bottom - top);
  const grids = Array.from({length:5}, (_,index) => { const value = minimum + (maximum - minimum) * index / 4; return `<line class="extension-chart-grid" x1="${left}" x2="${right}" y1="${y(value)}" y2="${y(value)}"/><text x="${left - 12}" y="${y(value)+5}" text-anchor="end">${value.toFixed(0)}</text>`; }).join("");
  const range = points.map((p,i) => `${x(i)},${y(p.high)}`).concat(points.map((p,i) => `${x(i)},${y(p.low)}`).reverse()).join(" ");
  return `<div class="extension-analysis-plot"><svg viewBox="0 0 960 280" preserveAspectRatio="none" role="img" aria-label="Projected overall ability through the contract"><title>${escapeHtml(analysis.projection_note || "Estimated development")}</title>${grids}<polygon class="extension-projection-range" points="${range}"/><polyline class="extension-projection-line" points="${points.map((p,i) => `${x(i)},${y(p.overall)}`).join(" ")}"/>${points.map((p,i) => `<circle class="extension-projection-node" cx="${x(i)}" cy="${y(p.overall)}" r="4"><title>${escapeHtml(p.season)} · age ${p.age}: OVR ${p.overall.toFixed(1)}, scenario range ${p.low.toFixed(1)}–${p.high.toFixed(1)}</title></circle><text class="extension-chart-value" x="${i === 0 ? x(i) + 6 : x(i)}" y="${y(p.high)-12}" text-anchor="${i === 0 ? "start" : "middle"}">${p.overall.toFixed(1)}</text><text x="${i === 0 ? x(i) - 4 : x(i)}" y="${bottom+23}" text-anchor="${i === 0 ? "start" : "middle"}">${escapeHtml(shortSeasonLabel(p.season))}</text><text class="extension-chart-muted" x="${i === 0 ? x(i) - 4 : x(i)}" y="${bottom+43}" text-anchor="${i === 0 ? "start" : "middle"}">Age ${p.age}</text>`).join("")}</svg></div><footer class="extension-analysis-footer"><span class="extension-chart-key" title="${escapeAttr(analysis.projection_note || "")}"><i class="extension-range-key"></i>Scenario range <i class="extension-line-key"></i>Projected OVR</span><span>Current <b>${points[0].overall.toFixed(1)}</b> → final year <b>${points.at(-1).overall.toFixed(1)}</b></span></footer>`;
}

function extensionContractsView(candidate, aav) {
  const analysis = candidate.analysis || {}, peers = analysis.peers || [], player = analysis.player || {};
  if (!peers.length) return `<div class="extension-analysis-empty">No comparable contracts meet this player's peer criteria.</div><footer class="extension-analysis-footer"><span>Current age, ability and position group</span><button type="button" class="ui-command" data-extension-peer-criteria aria-expanded="false">Peer criteria</button></footer>${extensionPeerCriteria(analysis, false)}`;
  const left=62, right=918, top=32, bottom=225;
  const overalls = peers.map(p=>p.overall).concat(player.overall || 50);
  const minX = Math.floor(Math.min(...overalls)-2), maxX=Math.ceil(Math.max(...overalls)+2);
  const maxY = Math.max(10,Math.ceil(Math.max(aav,...peers.map(p=>p.annual_salary))/10)*10);
  const x=value=>left+(value-minX)/(maxX-minX)*(right-left), y=value=>bottom-value/maxY*(bottom-top);
  const median = Number(analysis.peer_median || 0);
  const difference = median ? Math.round((aav/median-1)*100) : 0;
  const svg=`<svg viewBox="0 0 960 280" preserveAspectRatio="none" role="img" aria-label="Comparable contracts: current ability versus cap-adjusted annual salary">${Array.from({length:5},(_,i)=>{const v=maxY*i/4;return `<line class="extension-chart-grid" x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left-10}" y="${y(v)+5}" text-anchor="end">$${v.toFixed(0)}M</text>`}).join("")}<line class="extension-market-median" x1="${left}" x2="${right}" y1="${y(median)}" y2="${y(median)}"/><text x="${right}" y="${y(median)-8}" text-anchor="end">Median ${money(median)}</text>${Array.from({length:5},(_,i)=>{const v=minX+(maxX-minX)*i/4;return `<text x="${x(v)}" y="${bottom+24}" text-anchor="middle">${v.toFixed(0)}</text>`}).join("")}<text x="490" y="274" text-anchor="middle">Current OVR</text>${peers.map((p,i)=>`<circle class="extension-peer-point" tabindex="0" data-extension-peer="${i}" cx="${x(p.overall)}" cy="${y(p.annual_salary)}" r="7" aria-label="${escapeAttr(`${p.name}: ${p.overall.toFixed(1)} OVR, ${money(p.annual_salary)} annual salary`)}"><title>${escapeHtml(p.name)} · ${p.overall.toFixed(1)} OVR · ${money(p.annual_salary)}</title></circle>`).join("")}<path class="extension-offer-point" d="M ${x(player.overall)} ${y(aav)-9} l 9 9 l -9 9 l -9 -9 Z"><title>Your offer: ${money(aav)}</title></path></svg>`;
  return `<div class="extension-analysis-plot">${svg}</div><footer class="extension-analysis-footer"><span class="extension-chart-key"><i class="extension-peer-key"></i>Peers <i class="extension-offer-key"></i>Your offer</span><span data-extension-peer-detail>${peers.length} peers · offer ${Math.abs(difference)}% ${difference>0?"above":difference<0?"below":"from"} median</span><button type="button" class="ui-command" data-extension-peer-criteria aria-expanded="false">Peer criteria</button></footer>${extensionPeerCriteria(analysis, false)}`;
}

function extensionPeerCriteria(analysis, visible = true) {
  return `<div class="extension-peer-criteria" ${visible ? "" : "hidden"}><header>Comparison group<button type="button" class="ui-command" data-extension-peer-close aria-label="Close peer criteria">×</button></header><ul>${(analysis.peer_criteria || []).map(text=>`<li>${escapeHtml(text)}</li>`).join("")}</ul></div>`;
}

function extensionSuccessionView(candidate, years) {
  const analysis=candidate.analysis||{}, rows=analysis.succession||[], start=Number.parseInt(candidate.start_season,10);
  const current=Number.parseInt(extensionCapRows(candidate)[0]?.[0],10), end=Math.max(current+3,start+years-1);
  const seasons=Array.from({length:end-current+1},(_,i)=>`${current+i}-${String(current+i+1).slice(-2)}`);
  if(!rows.length) return '<div class="extension-analysis-empty">No position-group contract data available.</div>';
  const covered = rows.slice(1).filter(p=>p.seasons.some(s=>Number.parseInt(s.season,10)===end && Number(s.salary)>0)).length;
  return `<div class="extension-succession" role="table" aria-label="${escapeAttr(analysis.position_group || "Position group")} contract coverage" style="--extension-seasons:${seasons.length}"><div class="extension-succession-row extension-succession-head" role="row"><span role="columnheader">${escapeHtml(analysis.position_group || "Players")}</span>${seasons.map(s=>`<span role="columnheader">${escapeHtml(shortSeasonLabel(s))}</span>`).join("")}</div>${rows.map((p,index)=>`<div class="extension-succession-row" role="row"><span role="rowheader"><button type="button" class="extension-succession-player" data-dashboard-player-card="${escapeAttr(p.player_id || "")}" aria-label="Open ${escapeAttr(p.name)} player card">${escapeHtml(p.name)}</button><small>${p.age} years · OVR ${p.overall.toFixed(1)}</small></span>${seasons.map(s=>{const year=Number.parseInt(s,10),signed=p.seasons.some(row=>row.season===s && Number(row.salary)>0), proposed=index===0 && year>=start && year<start+years; const type=proposed?"offer":signed?(index===0?"current":"signed"):"open";return `<span role="cell" class="extension-tenure is-${type}"${type === "open" ? ' aria-label="No deal"' : ""}>${proposed?"Extension":signed?(index===0?"Current":"Signed"):""}</span>`}).join("")}</div>`).join("")}</div><footer class="extension-analysis-footer"><span>${escapeHtml(shortSeasonLabel(seasons.at(-1)))}: <b>${covered} other ${covered===1?"player":"players"} shown under contract</b></span><span>Based on current roster</span></footer>`;
}

function extensionAnalysisPanel(candidate, years, aav) {
  return `<section class="approved-card-panel extension-analysis"><header><span data-extension-analysis-title>Projected Ability Through the Contract</span><div class="extension-analysis-tabs" role="tablist" aria-label="Contract analysis">${[["ability","Ability"],["contracts","Contracts"],["succession","Succession"]].map(([key,label],i)=>`<button type="button" role="tab" data-extension-analysis-tab="${key}" aria-selected="${i===0}" tabindex="${i===0?0:-1}">${label}</button>`).join("")}</div></header><div class="extension-analysis-view" role="tabpanel" aria-label="Ability" data-extension-analysis-view="ability">${extensionAbilityView(candidate,years)}</div><div class="extension-analysis-view" role="tabpanel" aria-label="Contracts" data-extension-analysis-view="contracts" hidden>${extensionContractsView(candidate,aav)}</div><div class="extension-analysis-view" role="tabpanel" aria-label="Succession" data-extension-analysis-view="succession" hidden>${extensionSuccessionView(candidate,years)}</div></section>`;
}

function wireExtensionAnalysis(root, modal, candidate) {
  const tabs=[...root.querySelectorAll('[data-extension-analysis-tab]')];
  // Succession names open their player cards, on the extension page and in contract talks alike.
  if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(root);
  const titles={ability:"Projected Ability Through the Contract",contracts:"Comparable Contracts",succession:`${candidate.analysis?.position_group || "Position Group"} · Succession Timeline`,departure:`If ${candidate.name || "He"} Leaves`};
  const show=(key)=>{
    modal.analysisTab=key;
    tabs.forEach(tab=>{ const selected=tab.dataset.extensionAnalysisTab===key;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1; });
    root.querySelectorAll('[data-extension-analysis-view]').forEach(view=>view.hidden=view.dataset.extensionAnalysisView!==key);
    const title=root.querySelector('[data-extension-analysis-title]'); if(title) title.textContent=titles[key];
  };
  tabs.forEach((tab,index)=>{
    tab.addEventListener('click',()=>show(tab.dataset.extensionAnalysisTab));
    tab.addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();event.stopPropagation();
      const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
      tabs[next].focus();show(tabs[next].dataset.extensionAnalysisTab);
    });
  });
  const criteria=root.querySelector('.extension-peer-criteria'), criteriaButton=root.querySelector('[data-extension-peer-criteria]');
  criteriaButton?.addEventListener('click',()=>{criteria.hidden=!criteria.hidden;criteriaButton.setAttribute('aria-expanded',String(!criteria.hidden));});
  root.querySelector('[data-extension-peer-close]')?.addEventListener('click',()=>{criteria.hidden=true;criteriaButton?.setAttribute('aria-expanded','false');criteriaButton?.focus();});
  const detail=root.querySelector('[data-extension-peer-detail]'), defaultText=detail?.textContent;
  root.querySelectorAll('[data-extension-peer]').forEach(point=>{
    const peer=candidate.analysis.peers[Number(point.dataset.extensionPeer)];
    const reveal=()=>{if(detail) detail.textContent=`${peer.name} · ${money(peer.annual_salary)} · ${peer.overall.toFixed(1)} OVR`;};
    const reset=()=>{if(detail) detail.textContent=defaultText;};
    point.addEventListener('mouseenter',reveal);point.addEventListener('focus',reveal);
    point.addEventListener('mouseleave',reset);point.addEventListener('blur',reset);
  });
  show(titles[modal.analysisTab]?modal.analysisTab:'ability');
}

function extensionCapRows(candidate) {
  const dashboardCaps = state.data.dashboard?.cap_by_year || {};
  const dashboardSeason = Object.keys(dashboardCaps).sort((left, right) => left.localeCompare(right))[0] || "";
  const saveSeason = String(state.home?.save?.current_season || "");
  const currentDate = String(state.home?.save?.current_date || "");
  const currentStart = Number((dashboardSeason.match(/\d{4}/) || saveSeason.match(/\d{4}/) || currentDate.match(/^\d{4}/) || [])[0])
    || Number.parseInt(candidate.start_season, 10) - 1;
  const projection = new Map((candidate.cap_projection || []).map((row) => [String(row.season), row]));
  return Array.from({ length: 4 }, (_, offset) => {
    const start = currentStart + offset;
    const season = `${start}-${String(start + 1).slice(-2)}`;
    return [season, projection.get(season) || dashboardCaps[season] || {}];
  });
}

function extensionOfferSchedule(candidate, years, aav, capRows = extensionCapRows(candidate)) {
  const start = Number.parseInt(candidate.start_season, 10);
  return capRows.map(([season]) => {
    const offset = Number.parseInt(season, 10) - start;
    return offset >= 0 && offset < Number(years) ? Math.max(0, Number(aav) || 0) : 0;
  });
}

// Live update of the builder: verdict, cap table, footer, limits and radio states follow the draft (no rebuild, so
// focus and the analysis tab stay where they are).
function updateExtensionPreview(modal = state.modal, root = els.modalRoot) {
  if (modal?.kind !== "contractExtension") return;
  const candidate = extensionCandidate(modal.room, modal.selectedPlayerId);
  if (!candidate) return;
  const draft = modal.draft || (modal.draft = extensionDefaultDraft(candidate, modal.room));
  const preview = extensionOfferPreview(candidate, modal.room, draft);
  const minimum = preview.minimum;
  const sliderMax = Math.max(minimum, extensionOfferCeiling(preview.maximum));
  const aavInput = root.querySelector("[data-extension-aav]");
  const range = root.querySelector("[data-extension-aav-range]");
  if (aavInput) {
    aavInput.max = sliderMax.toFixed(1);
    if (document.activeElement !== aavInput) aavInput.value = preview.aav.toFixed(1);
  }
  if (range) { range.max = sliderMax.toFixed(1); range.value = String(clampNumber(preview.aav, minimum, sliderMax)); }
  const yearsInput = root.querySelector("[data-extension-years]");
  if (yearsInput) yearsInput.value = String(preview.years);
  const limit = root.querySelector("[data-extension-limit]");
  if (limit) limit.textContent = `${money(minimum)} minimum to ${money(extensionOfferCeiling(preview.maximum))} in the first season (hard-cap room for ${preview.years} year${preview.years === 1 ? "" : "s"} and the league's extension limit)`;
  root.querySelectorAll("[data-extension-years-choice]").forEach((button) => {
    const checked = Number(button.dataset.extensionYearsChoice) === preview.years;
    button.setAttribute("aria-checked", String(checked)); button.classList.toggle("is-active", checked); button.tabIndex = checked ? 0 : -1;
  });
  root.querySelectorAll("[data-extension-guarantee-choice]").forEach((button) => {
    const checked = (button.dataset.extensionGuaranteeChoice === "true") === preview.guaranteed;
    button.setAttribute("aria-checked", String(checked)); button.classList.toggle("is-active", checked); button.tabIndex = checked ? 0 : -1;
  });
  root.querySelectorAll("[data-extension-path-choice]").forEach((button) => {
    const checked = button.dataset.extensionPathChoice === (draft.path || "flat");
    button.setAttribute("aria-checked", String(checked)); button.classList.toggle("is-active", checked); button.tabIndex = checked ? 0 : -1;
  });
  root.querySelectorAll("[data-extension-option-choice]").forEach((button) => {
    const checked = button.dataset.extensionOptionChoice === (draft.option || "none");
    button.setAttribute("aria-checked", String(checked)); button.classList.toggle("is-active", checked); button.tabIndex = checked ? 0 : -1;
  });
  const shapeNote = root.querySelector("[data-extension-shape-note]");
  if (shapeNote) shapeNote.textContent = extensionShapeNote(candidate, preview);
  const note = root.querySelector("[data-extension-guarantee-note]");
  const premium = Number(candidate.security_premium_pct?.non_guaranteed);
  if (note) note.textContent = preview.guaranteed ? "Every season is owed in full, even if you release him." : `Each season becomes guaranteed on January 10; release him before then and you owe nothing. He asks ${Number.isFinite(premium) ? `${premium.toFixed(1)}%` : ""} more for this.`;
  const verdict = root.querySelector("[data-extension-verdict]");
  if (verdict) { verdict.className = extensionVerdictClass(preview); verdict.innerHTML = extensionVerdictMarkup(preview); }
  const cap = root.querySelector("[data-extension-cap]");
  if (cap) cap.innerHTML = extensionCapTableMarkup(preview, candidate);
  const foot = root.querySelector("[data-extension-foot]");
  if (foot && !modal.submitting) foot.innerHTML = extensionOfferFootMarkup(preview, true);
  const priceMark = root.querySelector('[data-extension-offer-set="price"]');
  if (priceMark && Number.isFinite(preview.price)) priceMark.dataset.salaryMarkValue = String(preview.price);
  positionSalaryMarks(root);
  // Explanations read on hover (playtest 2026-11-23): each hidden hint's text is its field's tooltip.
  [["limit", limit], ["guarantee", note], ["shape", shapeNote]].forEach(([key, hint]) => {
    const host = root.querySelector(`[data-extension-hint-host="${key}"]`);
    if (host && hint) host.title = hint.textContent.trim();
  });
  const analysisSlot = root.querySelector("[data-extension-analysis-slot]");
  const signature = `${preview.years}:${preview.aav}`;
  if (analysisSlot && analysisSlot.dataset.signature !== signature) {
    const hadFocus = analysisSlot.contains(document.activeElement);
    analysisSlot.dataset.signature = signature;
    analysisSlot.innerHTML = extensionAnalysisPanel(candidate, preview.years, preview.aav);
    wireExtensionAnalysis(analysisSlot, modal, candidate);
    if (hadFocus) analysisSlot.querySelector('[data-extension-analysis-tab][aria-selected="true"]')?.focus({ preventScroll: true });
  }
}

function mountPlayerExtensionOutcome(card, modal, close) {
  const content=card.querySelector('[data-player-pages]');
  if(!content||!modal?.outcome) return;
  card.querySelector('.staff-negotiation-result')?.remove();
  card.classList.add('has-extension-result');
  content.inert=true;
  const overlay=document.createElement('div');
  overlay.className=`staff-negotiation-result staff-outcome--${modal.outcome.kind}`;
  overlay.setAttribute('role','region');
  overlay.setAttribute('aria-label','Player extension offer result');
  overlay.tabIndex=-1;
  overlay.innerHTML=staffNegotiationOutcomeMarkup(modal.outcome);
  card.append(overlay);
  const dismiss=overlay.querySelector('[data-staff-result-dismiss]');
  dismiss?.addEventListener('click',()=>{
    if(modal.submitting) return;
    if(modal.outcome.kind==='accepted'||!modal.outcome.allowRetry){ close(); return; }
    delete modal.outcome;
    overlay.remove();
    card.classList.remove('has-extension-result');
    content.inert=false;
    card.querySelector('[data-extension-aav]')?.focus({preventScroll:true});
  });
  const windowClose=card.closest('.card-board-window')?.querySelector('[data-board-close]');
  if(windowClose&&modal.extensionApplied){
    windowClose.addEventListener('click',()=>{
      if(!modal.extensionApplied) return;
      modal.extensionApplied=false;
      const entryId=card.dataset.extensionEntryId;
      state.clipboardPlayerCards=state.clipboardPlayerCards.filter(item=>item.id!==entryId);
      showToast(modal.outcome?.message||"Player signed an extension.");
      void refreshHome();
    },{once:true});
  }
  (dismiss||overlay).focus({preventScroll:true});
}

function wireExtensionNegotiationModal(root = els.modalRoot, modal = state.modal, redraw = renderModal, close = closeModal) {
  if (!modal || modal.kind !== "contractExtension") return;
  const candidate = extensionCandidate(modal.room, modal.selectedPlayerId);
  if (!candidate) return;
  if (!modal.draft || modal.draftPlayerId !== candidate.player_id) {
    modal.draft = extensionDefaultDraft(candidate, modal.room);
    modal.draftPlayerId = candidate.player_id;
  }
  const form = root.querySelector("[data-extension-offer-form]");
  const aavInput = root.querySelector("[data-extension-aav]");
  const range = root.querySelector("[data-extension-aav-range]");
  const setAav = (value) => {
    const minimum = extensionMinimum(modal.room);
    const maximum = Math.max(minimum, extensionOfferCeiling(extensionMaximum(candidate, modal.draft.years, modal.draft.path || "flat")));
    modal.draft.aav = roundOfferTenth(clampNumber(Number(value) || 0, minimum, maximum));
  };
  aavInput?.addEventListener("input", () => {
    const value = Number(aavInput.value);
    if (!Number.isFinite(value) || aavInput.value === "") return;
    modal.draft.aav = roundOfferTenth(value);
    updateExtensionPreview(modal, root);
  });
  aavInput?.addEventListener("change", () => { setAav(aavInput.value); aavInput.value = modal.draft.aav.toFixed(1); updateExtensionPreview(modal, root); });
  range?.addEventListener("input", () => { setAav(range.value); if (aavInput) aavInput.value = modal.draft.aav.toFixed(1); updateExtensionPreview(modal, root); });
  root.querySelectorAll("[data-extension-offer-set]").forEach((button) => button.addEventListener("click", () => {
    const key = modal.draft.guaranteed !== false ? "guaranteed" : "non_guaranteed";
    setAav(button.dataset.extensionOfferSet === "price" ? extensionOfferPreview(candidate, modal.room, modal.draft).price ?? candidate.accept_offer_millions?.[key] : button.dataset.extensionOfferSet);
    if (aavInput) aavInput.value = modal.draft.aav.toFixed(1);
    updateExtensionPreview(modal, root);
  }));
  const choose = (group, value) => {
    if (group === "years") {
      modal.draft.years = Number(value);
      // A shorter or longer term can change the hard-cap limit: keep the salary inside it.
      setAav(modal.draft.aav);
      if (aavInput) aavInput.value = modal.draft.aav.toFixed(1);
    } else if (group === "path") {
      modal.draft.path = value;
      setAav(modal.draft.aav);   // a rising path can lower the first-season limit (later seasons are larger)
      if (aavInput) aavInput.value = modal.draft.aav.toFixed(1);
    } else if (group === "option") {
      modal.draft.option = value;
    } else {
      modal.draft.guaranteed = value === "true";
    }
    updateExtensionPreview(modal, root);
  };
  root.querySelectorAll("[data-extension-path-choice]").forEach((button) => button.addEventListener("click", () => choose("path", button.dataset.extensionPathChoice)));
  root.querySelectorAll("[data-extension-option-choice]").forEach((button) => button.addEventListener("click", () => choose("option", button.dataset.extensionOptionChoice)));
  root.querySelectorAll("[data-extension-years-choice]").forEach((button) => button.addEventListener("click", () => choose("years", button.dataset.extensionYearsChoice)));
  root.querySelectorAll("[data-extension-guarantee-choice]").forEach((button) => button.addEventListener("click", () => choose("guarantee", button.dataset.extensionGuaranteeChoice)));
  // Arrow keys move through a radio group (skipping disabled choices), like the free-agency builder.
  root.querySelectorAll("[data-extension-radiogroup]").forEach((group) => group.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const name = group.dataset.extensionRadiogroup;
    const buttons = [...group.querySelectorAll("button[role='radio']")].filter((button) => !button.disabled);
    if (!buttons.length) return;
    event.preventDefault(); event.stopPropagation();
    const index = Math.max(0, buttons.findIndex((button) => button.getAttribute("aria-checked") === "true"));
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : clampNumber(index + (["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1), 0, buttons.length - 1);
    const target = buttons[next];
    choose(name, name === "years" ? target.dataset.extensionYearsChoice : name === "path" ? target.dataset.extensionPathChoice
      : name === "option" ? target.dataset.extensionOptionChoice : target.dataset.extensionGuaranteeChoice);
    target.focus();
  }));
  updateExtensionPreview(modal, root);
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (modal.submitting) return;
    if (aavInput && aavInput.value !== "") setAav(aavInput.value);
    const preview = extensionOfferPreview(candidate, modal.room, modal.draft);
    if (!preview.canSubmit) { updateExtensionPreview(modal, root); return; }
    const playerId = modal.selectedPlayerId;
    modal.submitting = true;
    const submit = root.querySelector("[data-extension-foot] button[type='submit']");
    if (submit) { submit.disabled = true; submit.textContent = "Waiting for response…"; }
    try {
      const result = await action("submit_extension_offer", {
        ...savePayload(),
        player_id: playerId,
        years: preview.years,
        aav_millions: preview.aav,
        guaranteed: preview.guaranteed,
        salary_path: preview.path || "flat",
        option: preview.option || "none",
      });
      if (result.status === "applied") {
        modal.submitting = false;
        modal.extensionApplied = true;
        modal.outcome = { kind: "accepted", title: "Extension signed", message: `${result.player_name || modal.detail?.name || "Player"} signed a ${preview.years}-year extension: ${money(preview.aav)} in the first season (${CONTRACT_PATH_LABELS[preview.path || "flat"].toLowerCase()} salary${preview.option && preview.option !== "none" ? `, ${CONTRACT_OPTION_LABELS[preview.option].toLowerCase()}` : ""}), ${money(preview.total)} total.` };
        mountPlayerExtensionOutcome(root, modal, close);
        return;
      }
      modal.response = result;
      modal.room = result.room || modal.room;
      modal.submitting = false;
      if (result.status === "rejected") modal.outcome = { kind: "declined", title: "Offer declined", message: result.reason || "He declined this extension. Adjust the offer to try again.", allowRetry: true };
      modal.body = extensionNegotiationBody(modal.room, modal.selectedPlayerId, result, modal.detail, modal.draft);
      redraw();
    } catch (error) {
      modal.submitting = false;
      showToast(error.message || "Extension offer could not be submitted.", true);
      updateExtensionPreview(modal, root);
    }
  });
}

