/* app-cutdown.js: the opening roster (cut-down) page and two-way places. Split out of app.js (2026-11-30); loads after it, in index.html order. */
// Mandatory roster cut-down: every player is kept unless you mark him Waive or Buy out. The counter shows the roster
// after your choices against the regular-season limit; "Release" stays disabled until enough players are marked, then
// asks for confirmation before anything is sent. Costs are the engine's own waiver and buyout quotes.
function cutdownChoicesFor(room = state.data.cutdown || {}) {
  const key = `${state.currentSave}:${room.date || ""}:${room.team?.id || ""}`;
  if (state.cutdownChoiceKey !== key) {
    state.cutdownChoiceKey = key;
    state.cutdownChoices = {};
  }
  const ids = new Set((room.players || []).filter((row) => row.can_waive !== false).map((row) => String(row.player_id)));
  for (const id of Object.keys(state.cutdownChoices || {})) if (!ids.has(id)) delete state.cutdownChoices[id];
  return state.cutdownChoices;
}

function cutdownReleaseCost(row, choice) {
  const quote = choice === "buyout" ? row.buyout : row.waiver;
  if (!quote || quote.unquantified) return null;
  const value = Number(choice === "buyout" ? quote.payout_millions : quote.remaining_cost_millions);
  return Number.isFinite(value) ? value : null;
}

function cutdownSelectionSummary(room, choices = {}) {
  const players = room?.players || [];
  const target = Number(room?.target_count || 15);
  const current = Number(room?.current_count ?? players.length);
  const releasing = players.filter((row) => ["waive", "buyout"].includes(choices[String(row.player_id)]));
  // FA-REAL slice 4: a camp deal or draft pick moved to a two-way place leaves the standard roster too.
  const moving = players.filter((row) => choices[String(row.player_id)] === "twoway");
  const required = Math.max(0, current - target);
  const costs = releasing.map((row) => cutdownReleaseCost(row, choices[String(row.player_id)]));
  const leaving = releasing.length + moving.length;
  return {
    current, target, required,
    releasing: releasing.length,
    moving: moving.length,
    names: [...releasing.map((row) => row.name || "Player"), ...moving.map((row) => `${row.name || "Player"} (to two-way)`)],
    after: current - leaving,
    remaining: Math.max(0, required - leaving),
    extra: Math.max(0, leaving - required),
    ready: leaving > 0 && leaving >= required,
    costMillions: costs.reduce((sum, value) => sum + (value ?? 0), 0),
    unknownCost: costs.some((value) => value === null),
  };
}

function cutdownContractCell(row) {
  // From this season on (Pass 4: it read from his first salary ever, a rookie deal years gone in a later season).
  const from = contractSeasonNow();
  const years = Object.entries(row.salary_by_year || {}).filter(([season, value]) => value != null && (!from || season >= from)).sort(([a], [b]) => a.localeCompare(b));
  if (!years.length) return "—";
  // Signed seasons only; option years are named after them in their colour (user, 2026-12-06).
  const span = contractSpan(row, years[0][0]);
  const left = span.signed <= 1 ? "this season" : `${span.signed} seasons left`;
  const title = [span.title, ...span.options.map((option) => contractOptionMeaning(option, option.salary))].join("\n");
  const option = span.words ? `<span class="contract-option-words is-${span.options.every((o) => o.who === "player") ? "player" : "team"}-option"> + ${escapeHtml(span.words)}</span>` : "";
  return `<span class="cutdown-contract" title="${escapeAttr(title)}"><strong>${escapeHtml(money(years[0][1]))}</strong><small>${left}${option}</small></span>`;
}

// FA-REAL slice 4: this season's guarantee in plain words (the engine's contract), and the kind of deal.
function cutdownGuaranteeCell(row) {
  const words = row.guarantee?.words || "—";
  const tag = row.contract_kind === "camp" ? `<em class="cutdown-tag is-camp" title="Exhibit 10 camp deal: one season at his minimum, not guaranteed. Waive him before opening night and he can join your G League affiliate for a bonus; or move him to a two-way place.">Camp deal</em>`
    : row.contract_kind === "rookie" ? `<em class="cutdown-tag" title="This summer's draft pick: you may sign him to a two-way instead of his rookie deal before opening night.">Draft pick</em>` : "";
  return `<span class="cutdown-guarantee is-${escapeAttr(row.guarantee?.kind || "unknown")}">${tag}<small>${escapeHtml(words)}</small></span>`;
}

// Two-way places (taste deck round 3): rows of the opening-roster table itself, under a section row, with the same
// columns and buttons as the standard players above. Filled places: contract, "Two-way" as the guarantee, the NBA games
// used of the 50 in the cost column, Make standard / Release. Open places list the best free agents eligible right
// now (the engine's eligibility and the AI teams' preference order) with a Sign button.
function cutdownTwoWayRows(room, roleCell) {
  const view = room.roster || {};
  const rows = view.two_ways || [];
  const limit = Number(view.two_way_limit || 3);
  const editable = !state.hydrating;
  const face = (row) => `<span class="cutdown-player">${playerHeadshotMarkup(row, "roster-player-headshot") || playerHeadshotMarkup({is_prospect:true}, "roster-player-headshot")}<button type="button" class="cutdown-player-name" data-dashboard-player-card="${escapeAttr(row.player_id)}">${escapeHtml(row.name || "")}</button></span>`;
  const ovr = (row) => Number.isFinite(Number(row.overall)) ? `<b class="cutdown-ovr" style="color:${ratingInkColor(clampNumber((Number(row.overall) - 60) / 38 * 100, 0, 100))}">${Number(row.overall).toFixed(0)}</b>` : "—";
  const age = (row) => Number.isFinite(Number(row.age)) ? Math.floor(Number(row.age)) : "—";
  const buttons = (list) => `<div class="cutdown-choice" role="group">${list.join("")}</div>`;
  const filled = rows.map((row) => {
    const convert = row.convert || {};
    const pct = Math.min(100, Math.round(100 * Number(row.active_games || 0) / Math.max(1, Number(row.active_limit || 50))));
    const pay = (row.seasons || [])[0];
    void pct;
    return `<tr class="cutdown-tw-row" title="${escapeAttr(`Two-way: active for ${row.active_games} of the ${row.active_limit} NBA games a two-way allows this season`)}">
      <th scope="row">${face(row)}</th><td>${age(row)}</td><td>${escapeHtml(compactPos(row.position) || "—")}</td><td>${ovr(row)}</td><td>${roleCell(row)}</td>
      <td>${pay ? `${money(pay.salary_millions)} × ${(row.seasons || []).length}` : "—"}</td>
      <td></td>
      <td><span class="cutdown-quote" title="Two-way pay sits outside the cap: releasing him leaves nothing on your books and opens the place.">${money(0)}</span></td>
      <td>${editable ? buttons([`<button type="button" data-two-way-convert="${escapeAttr(row.player_id)}" ${convert.ok ? "" : "disabled"} title="${escapeAttr(convert.ok ? `Convert to a standard minimum contract (${money(convert.salary_millions)} this season): he can play every game and in the playoffs.` : (convert.reason || ""))}">Make standard</button>`, `<button type="button" data-two-way-release="${escapeAttr(row.player_id)}">Release</button>`]) : ""}</td>
    </tr>`;
  });
  const open = Math.max(0, limit - rows.length);
  const candidates = open ? room.two_way_candidates || [] : [];
  const candidateRows = candidates.map((row) => `<tr class="cutdown-tw-row is-candidate">
      <th scope="row">${face(row)}</th><td>${age(row)}</td><td>${escapeHtml(compactPos(row.position) || "—")}</td><td>${ovr(row)}</td><td>${roleCell(row)}</td>
      <td>${money(row.pay_millions)} × 1</td><td></td><td>—</td>
      <td>${editable ? buttons([`<button type="button" class="is-sign" data-two-way-sign="${escapeAttr(row.player_id)}" title="Sign ${escapeAttr(row.name || "him")} to a one-season two-way contract: outside the cap and your 15 spots, up to 50 NBA games">Sign two-way</button>`]) : ""}</td>
    </tr>`);
  const section = `<tr class="cutdown-section-row"><th scope="rowgroup" colspan="9"><div class="cutdown-section-head"><span>Two-way places · ${escapeHtml(rows.length)} / ${escapeHtml(limit)}${open ? ` · ${open} open` : ""}</span><details class="cutdown-details"><summary>Details</summary><p>Two-way players sit outside your 15 standard spots and the salary cap. Each can be active for up to 50 NBA games a season; convert one to a standard contract before the last regular-season game to keep him for the playoffs.${open && candidates.length ? " The free agents listed can be signed into an open place now." : open ? " No free agent is eligible for a two-way right now." : ""}</p></details></div></th></tr>`;
  return section + filled.join("") + candidateRows.join("");
}

function cutdownQuoteCell(row, kind) {
  const quote = kind === "buyout" ? row.buyout : row.waiver;
  if (!quote) return "—";
  if (quote.unquantified) return `<span class="cutdown-quote" title="The contract's protection is unknown, so the cost cannot be quoted.">Unknown</span>`;
  const cost = kind === "buyout" ? quote.payout_millions : quote.remaining_cost_millions;
  const note = kind === "buyout"
    ? (Number(quote.savings_millions) > 0 ? `saves ${money(quote.savings_millions)} if he clears` : "no savings")
    : `clears ${String(quote.clearance_date || "").slice(5).replace("-", "/") || "waivers"}`;
  const title = kind === "buyout"
    ? `${quote.policy || "Buyout"}\nPayout: ${money(quote.payout_millions)}. He goes on waivers until ${quote.clearance_date || "clearance"}; a claim moves the original contract instead.`
    : `Waived salary stays on your books: ${money(quote.remaining_cost_millions)}${quote.unverified ? " (includes salary whose protection is unverified, reserved in full)" : ""}. Waivers clear ${quote.clearance_date || "after two days"}; a claim moves the contract to the claiming team.`;
  return `<span class="cutdown-quote" title="${escapeAttr(title)}"><strong>${escapeHtml(money(cost))}</strong><small>${escapeHtml(note)}${quote.unverified ? " ·" : ""}${quote.unverified ? ` <abbr title="Includes salary whose protection is unverified (reserved in full)">reserve</abbr>` : ""}</small></span>`;
}

function cutdownDecisionCell(row, choices) {
  const id = String(row.player_id);
  const value = choices[id] || "keep";
  if (row.can_waive === false) return `<span class="muted">Protected</span>`;
  const options = [["keep", "Keep"], ["waive", "Waive"], ...(row.contract_kind === "camp" ? [] : [["buyout", "Buy out"]]), ...(row.two_way_convertible ? [["twoway", "Two-way"]] : [])];
  // Round 6: one long pill; the chosen option is a filled pill inside it that slides to a new choice.
  const chosenIndex = Math.max(0, options.findIndex(([option]) => option === value));
  return `<div class="cutdown-choice is-slider" role="radiogroup" data-cutdown-slider="${escapeAttr(id)}" style="--n:${options.length};--i:${chosenIndex}" aria-label="${escapeAttr(`Keep or release ${row.name || "player"}`)}"><span class="cutdown-choice-thumb is-${escapeAttr(value)}" aria-hidden="true"></span>${options.map(([option, label]) => `<button type="button" role="radio" aria-checked="${value === option}" class="cutdown-choice-${option}${value === option ? " is-active" : ""}" data-cutdown-choice="${escapeAttr(id)}" data-cutdown-option="${option}" tabindex="${value === option ? 0 : -1}"${option === "twoway" ? ` title="Move him to an open two-way place (outside the 15 and the cap)"` : ""}>${label}</button>`).join("")}</div>`;
}

function cutdownContractText(row) {
  const from = contractSeasonNow();
  const years = Object.entries(row.salary_by_year || {}).filter(([season, value]) => value != null && Number(value) > 0 && (!from || season >= from));
  if (!years.length) return "—";
  // "$11.7M × 2 + team option": signed seasons from this one, then option years (user, 2026-12-06).
  return contractSpanMarkup(row, from, {stacked: true});
}

function cutdownGuaranteeText(row) {
  const kind = row.guarantee?.kind || "unknown";
  const word = {full: "Full", unknown: "Full", partial: "Partial", none: "None", camp: "None"}[kind] || "—";
  const tag = row.contract_kind === "camp" ? " · camp deal" : row.contract_kind === "rookie" ? " · draft pick" : "";
  return `<span class="cutdown-guarantee is-${escapeAttr(kind)}" title="${escapeAttr(`${row.guarantee?.words || ""}${tag}`)}">${word}${tag ? `<small>${tag.slice(3)}</small>` : ""}</span>`;
}

// What a release still pays him, season by season (this season: only what he has not yet earned). Buyouts subtract
// the part he gives back, as the engine does. The cost cell and the confirmation both read it.
function cutdownPayBySeason(quote, kind) {
  return (quote?.seasons || []).map((row) => {
    const charge = Number(row.salary || 0) - (kind === "buyout" ? Number(quote.concessions?.[row.season] || 0) : 0) - Number(row.earned_salary || 0);
    return {season: row.season, millions: Math.max(0, charge) / 1e6};
  }).filter((row) => row.millions >= 0.005);
}

// His cap hit each season after the release: the whole season's salary (what he has already been paid this season
// included), less any buyout give-back.
function cutdownCapBySeason(quote, kind) {
  const charges = kind === "buyout" && quote?.cap_charges ? quote.cap_charges
    : (quote?.seasons || []).map((row) => ({season: row.season, salary: row.salary}));
  return charges.filter((row) => row.salary == null || Number(row.salary) >= 5000)
    .map((row) => ({season: row.season, millions: row.salary == null ? null : Number(row.salary) / 1e6}));
}

function cutdownReleaseText(row, choice) {
  const kind = choice === "buyout" ? "buyout" : "waive";
  const quote = kind === "buyout" ? row.buyout : row.waiver;
  if (!quote) return "—";
  if (quote.unquantified) return `<span title="The contract's protection is unknown, so the cost cannot be quoted.">Unknown</span>`;
  const cost = kind === "buyout" ? quote.payout_millions : quote.remaining_cost_millions;
  const title = kind === "buyout"
    ? `Buyout payout ${money(quote.payout_millions)}${Number(quote.savings_millions) > 0 ? `; saves ${money(quote.savings_millions)} if he clears waivers` : ""}. He clears waivers ${quote.clearance_date || "after two days"}.`
    : `Waived salary that stays on your books: ${money(quote.remaining_cost_millions)}${quote.unverified ? " (includes salary whose protection is unverified, reserved in full)" : ""}. He clears waivers ${quote.clearance_date || "after two days"}.`;
  // Round 4: in the contract form, "$23.1M × 3": this season's charge and the seasons it lasts (each season's
  // charge is listed in the hover text). Buyouts subtract the surrendered amount season by season, as the engine does.
  const perSeason = cutdownPayBySeason(quote, kind);
  const shown = perSeason.length ? `${money(perSeason[0].millions)} × ${perSeason.length}` : money(cost);
  const seasonsTitle = perSeason.length > 1 ? `\n${perSeason.map((row) => `${row.season}: ${money(row.millions)}`).join("\n")}` : "";
  return `<span class="cutdown-cost${choice === "keep" ? "" : " is-chosen"}" title="${escapeAttr(title + seasonsTitle)}">${escapeHtml(shown)}</span>`;
}

function cutdownRoleText() {
  const dashRows = new Map(rosterRows(state.data.dashboard || {}).map((row) => [String(row.id), row]));
  return (row) => {
    const dashRow = row.primary_off_role || row.primary_def_role ? row : dashRows.get(String(row.player_id)) || {};
    return `<span class="season-minute-roles">${[dashRow.primary_off_role, dashRow.primary_def_role].filter(Boolean).map((role) => {
      const [label, tone] = PLAYER_ROLE_CHIPS[role] || [role, "unknown"];
      return `<span class="role-text role-${escapeAttr(tone)}">${escapeHtml(label)}</span>`;
    }).join("") || "—"}</span>`;
  };
}

// The bar under the choices: what is still to do, the roster counts, the rules and the apply button.
function cutdownFootMarkup(room) {
  const choices = cutdownChoicesFor(room);
  const summary = cutdownSelectionSummary(room, choices);
  const players = room.players || [];
  const view = room.roster || {};
  const short = room.status === "short" ? room.short || {} : null;
  const camp = !view.in_season_limits && Number(view.offseason_total || 0) > 0;
  const status = short
    ? `You have ${short.count} players; teams must carry ${short.minimum}.`
    : summary.required === 0
    ? (view.submitted ? `Opening roster submitted ${shortDate(view.submitted.date)}.` : "Your roster is within the limit.")
    : summary.remaining > 0
      ? `Mark ${summary.remaining} more player${summary.remaining === 1 ? "" : "s"} to release.`
      : summary.extra > 0
        ? `Ready. You are releasing ${summary.extra} more than required.`
        : "Ready to release.";
  // Round 10: what each released player is still owed, in contract form ("$9.0M × 4"), not one lump total.
  const owedText = (row, choice) => {
    const kind = choice === "buyout" ? "buyout" : "waive";
    const quote = kind === "buyout" ? row.buyout : row.waiver;
    if (!quote || quote.unquantified) return "unknown";
    const perSeason = (quote.seasons || []).map((season) => Math.max(0, Number(season.salary || 0) - (kind === "buyout" ? Number(quote.concessions?.[season.season] || 0) : 0) - Number(season.earned_salary || 0)) / 1e6).filter((value) => value >= 0.005);
    return perSeason.length ? `${money(perSeason[0])} × ${perSeason.length}` : money(kind === "buyout" ? quote.payout_millions : quote.remaining_cost_millions);
  };
  const releasedLines = players.filter((row) => ["waive", "buyout"].includes(choices[String(row.player_id)]))
    .map((row) => `${row.name || "Player"} ${owedText(row, choices[String(row.player_id)])}`);
  const movedLines = players.filter((row) => choices[String(row.player_id)] === "twoway").map((row) => `${row.name || "Player"} (to two-way)`);
  const costText = summary.releasing ? "owed to released players" : "No one marked yet";
  // The floor as well as the ceiling, and what each button does, Make standard and Release for the two-ways included
  // (UI notes Dec 11). The minimum and its grace come from the server (save.ROSTER_MINIMUM, USER_SHORT_ROSTER_GRACE_DAYS).
  const minimum = Number(room.roster_minimum || short?.minimum || 14), grace = Number(room.short_roster_grace_days || 14);
  const floor = `At least ${minimum} standard players: ${minimum - 1} is allowed for ${grace === 14 ? "two weeks" : `${grace} days`}; with fewer, games wait until you sign someone.`;
  const rules = short ? `You have ${short.count} players; teams must carry ${short.minimum}. The game won't sign anyone onto your roster: sign a free agent, or let your assistant fill the roster with minimum contracts.`
    : room.phase === "regular_season" ? `At most ${summary.target} standard players and ${view.two_way_limit || 3} two-ways. ${floor}`
    : `Due ${shortDate(view.roster_deadline)}, the day before opening night: at most ${summary.target} standard players plus ${view.two_way_limit || 3} two-ways (up to ${view.offseason_limit || 21} through camp). ${floor} Waive a player by ${shortDate(view.clear_by)} and he clears waivers before opening night, so non-guaranteed money is never owed.`;
  const twoWayKinds = `<span class="cutdown-rule-kinds"><b>Make standard:</b> his two-way becomes a standard minimum contract${room.phase === "regular_season" ? ", paid for the rest of this season" : ""}. He can then play every game, playoffs included, and takes one of your ${summary.target} places and counts against the cap. It needs an open place and can't be done after your last regular-season game.</span><span class="cutdown-rule-kinds"><b>Release a two-way:</b> he becomes a free agent at once. Two-way pay sits outside the cap, so it costs nothing and opens his two-way place.</span>`;
  const moves = summary.releasing + summary.moving;
  return `<footer class="cutdown-foot">
      <div class="cutdown-foot-status"><strong>${escapeHtml(status)}</strong>${summary.names.length ? `<span>${escapeHtml([...releasedLines, ...movedLines].join(", "))}${summary.releasing ? ` · ${escapeHtml(costText)}` : ""}</span>` : ""}</div>
      <div class="cutdown-foot-count${(summary.ready || summary.required === 0) && !short ? " is-ready" : ""}" role="status" aria-live="polite"><b>${escapeHtml(summary.after)}</b>/${escapeHtml(summary.target)} standard<i aria-hidden="true">·</i><b>${escapeHtml(view.two_way_count ?? 0)}</b>/${escapeHtml(view.two_way_limit || 3)} two-way</div>
      <details class="cutdown-details is-foot"><summary>Rules</summary><p>${escapeHtml(rules)}${short ? "" : `<span class="cutdown-rule-kinds"><b>Waive:</b> he spends two days on waivers. If another team claims him, his contract goes with him and you owe nothing. If nobody does, you pay what is left of his contract and it counts against your cap.</span><span class="cutdown-rule-kinds"><b>Buy out:</b> the same, but if nobody claims him he gives back 10% of the salary he has not yet earned, so you pay a little less.</span>${twoWayKinds}`}</p></details>
      ${short ? `<button type="button" class="ui-command cutdown-confirm" data-roster-fill>Fill with minimum contracts</button>` : ""}
      ${moves || summary.required ? `<button type="button" class="ui-command cutdown-confirm" data-cutdown-confirm ${summary.ready ? "" : "disabled"}>${moves ? `Apply ${moves} move${moves === 1 ? "" : "s"}` : "Release players"}</button>` : ""}
      ${!moves && !summary.required && !short ? (view.in_season_limits === false && room.phase === "preseason" && !view.submitted
        ? `<button type="button" class="ui-command cutdown-confirm" data-roster-submit title="Set your opening roster now (a legal roster is also submitted for you on the deadline)">Set roster</button>`
        : `<button type="button" class="ui-command cutdown-confirm" disabled title="Your roster is set: no changes to apply">Roster set</button>`) : ""}
    </footer>`;
}

function rosterCutdownDashboardWorkspace() {
  const room = state.data.cutdown || {};
  const choices = cutdownChoicesFor(room);
  const players = room.players || [];
  const roleText = cutdownRoleText();
  return `<div class="cutdown-workspace is-compact" data-cutdown-workspace>
    <div class="cutdown-scroll"><table class="cutdown-table" aria-label="Opening roster choices">
      <colgroup><col style="width:190px"><col style="width:34px"><col style="width:40px"><col style="width:46px"><col style="width:214px"><col style="width:96px"><col style="width:76px"><col style="width:110px"><col style="width:214px"></colgroup>
      <thead><tr><th scope="col">Player</th><th scope="col">Age</th><th scope="col">Pos</th><th scope="col">OVR</th><th scope="col">Roles</th><th scope="col" title="This season's salary × signed seasons left, then any option years (blue: the team's choice, pink: the player's); hover for every season">Contract</th><th scope="col" title="This season's guarantee: what you owe if you release him">Guaranteed</th><th scope="col" title="Waiving: salary that stays on your books. Buying out: the payout. Two-way players: nothing (their pay is outside the cap).">Cost to release</th><th scope="col">Keep or release</th></tr></thead>
      <tbody>${players.map((row) => {
        const choice = choices[String(row.player_id)] || "keep";
        const overall = Number(row.overall);
        const injured = row.health && !["ok", "healthy", "active"].includes(String(row.health.status || "ok"));
        return `<tr class="${choice === "keep" ? "" : "is-releasing"}">
          <th scope="row"><span class="cutdown-player">${playerHeadshotMarkup(row, "roster-player-headshot") || playerHeadshotMarkup({is_prospect:true}, "roster-player-headshot")}<button type="button" class="cutdown-player-name" data-dashboard-player-card="${escapeAttr(row.player_id)}">${escapeHtml(row.name || "Unknown")}</button>${injured ? `<span class="season-injury-status" title="${escapeAttr(row.health.label || "Injured")}">✚</span>` : ""}</span></th>
          <td>${escapeHtml(Number.isFinite(Number(row.age)) ? Math.floor(Number(row.age)) : "—")}</td>
          <td>${escapeHtml(compactPos(row.position) || "—")}</td>
          <td>${Number.isFinite(overall) ? `<b class="cutdown-ovr" style="color:${ratingInkColor(clampNumber((overall - 60) / 38 * 100, 0, 100))}">${overall.toFixed(0)}</b>` : "—"}</td>
          <td>${roleText(row)}</td>
          <td>${cutdownContractText(row)}</td>
          <td>${cutdownGuaranteeText(row)}</td>
          <td>${cutdownReleaseText(row, choice)}</td>
          <td>${cutdownDecisionCell(row, choices)}</td>
        </tr>`;
      }).join("") || `<tr><td colspan="9" class="empty">No roster loaded.</td></tr>`}
      ${cutdownTwoWayRows(room, roleText)}</tbody>
    </table></div>
    ${cutdownFootMarkup(room)}
  </div>`;
}

// Restored round 6: lost in the round 2 rewrite, which left "Apply moves" (and the wiring after it) broken.
async function confirmCutdownReleases() {
  const room = state.data.cutdown || {};
  const choices = cutdownChoicesFor(room);
  const summary = cutdownSelectionSummary(room, choices);
  if (!summary.ready) return;
  const releases = (room.players || []).filter((row) => ["waive", "buyout"].includes(choices[String(row.player_id)]));
  const moves = (room.players || []).filter((row) => choices[String(row.player_id)] === "twoway");
  const lines = [...moves.map((row) => `• Move ${row.name} to a two-way place (outside the 15 and the cap)`), ...releases.map((row) => {
    // UI notes Dec 7 (8th batch): the same pay figures as the "Cost to release" cell, season by season, then the cap
    // hit, which is larger this season because it counts his whole salary (what he has already been paid too).
    const choice = choices[String(row.player_id)];
    const kind = choice === "buyout" ? "buyout" : "waive";
    const quote = kind === "buyout" ? row.buyout : row.waiver;
    const verb = kind === "buyout" ? "Buy out" : "Waive";
    if (!quote || quote.unquantified) return `• ${verb} ${row.name}: cost unknown (his contract's protection is not known)`;
    const seasonWord = (season, index) => (index === 0 ? "this season" : `in ${season}`);
    const list = (items) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
    const pay = cutdownPayBySeason(quote, kind);
    const cap = cutdownCapBySeason(quote, kind);
    const total = pay.reduce((sum, item) => sum + item.millions, 0);
    const payText = pay.length ? `you still pay him ${list(pay.map((item, index) => `${money(item.millions)} ${seasonWord(item.season, index)}`))}${pay.length > 1 ? ` (${money(total)} in all)` : ""}` : "nothing left to pay him";
    const capText = cap.length ? `. Cap hit: ${list(cap.map((item, index) => `${item.millions == null ? "unknown" : money(item.millions)} ${seasonWord(item.season, index)}`))}` : "";
    return `• ${verb} ${row.name}: ${payText}${capText}.`;
  })];
  const claimNote = releases.length
    ? `\n\nReleased players spend two days on waivers${releases[0].clears_waivers ? ` (until ${releases[0].clears_waivers})` : ""}. If another team claims one, his contract goes with him and you owe nothing. This season's cap hit is his full-season salary, including what he has already been paid.`
    : "";
  if (!await askConfirm(`Apply ${lines.length} roster move${lines.length === 1 ? "" : "s"}? This cannot be undone.\n\n${lines.join("\n")}${claimNote}`)) return;
  let done = 0;
  try {
    for (const row of moves) {
      const result = await action("camp_to_two_way", { ...savePayload(), player_id: row.player_id });
      if (result.status !== "converted") throw new Error(result.reason || result.status || `Could not move ${row.name}`);
      done += 1;
    }
    const closed = [];
    for (const row of releases) {
      const choice = choices[String(row.player_id)];
      const result = await action(choice === "buyout" ? "buyout_player" : "waive_player", { ...savePayload(), player_id: row.player_id });
      if (result.status !== "waived") throw new Error(result.reason || result.status || `Could not waive ${row.name}`);
      closed.push(...(result.closed_offers || []));
      done += 1;
    }
    // A release ends any trade talk whose deal used him: say so (pass 1 review).
    showToast([`${done} player${done === 1 ? "" : "s"} released.`, ...closed].join(" "));
  } catch (error) {
    showToast(error.message || String(error), true);
  } finally {
    state.cutdownChoices = {};
    await refreshHome();
  }
}

function slideCutdownThumb(next, slide) {
  // Slide the chosen pill from where it was (the row was re-rendered with it already in place).
  const slider = slide && next.querySelector(`[data-cutdown-slider="${CSS.escape(slide.id)}"]`);
  const thumb = slider?.querySelector(".cutdown-choice-thumb");
  if (thumb && slide.from !== Number(slider.style.getPropertyValue("--i"))) {
    thumb.style.transition = "none";
    thumb.style.transform = `translateX(${slide.from * 100}%)`;
    if (slide.fromKind) thumb.classList.replace(thumb.classList[1], `is-${slide.fromKind}`);
    void thumb.offsetWidth;
    thumb.style.transition = "";
    thumb.style.transform = "";
    thumb.className = `cutdown-choice-thumb is-${slide.toKind}`;
  }
}

function wireCutdownWorkspace(root) {
  const workspace = root.querySelector("[data-cutdown-workspace]");
  if (!workspace) return;
  const rerender = (focusSelector, slide) => {
    const scroll = workspace.querySelector(".cutdown-scroll")?.scrollTop || 0;
    const template = document.createElement("template");
    template.innerHTML = rosterCutdownDashboardWorkspace().trim();
    const next = template.content.firstElementChild;
    workspace.replaceWith(next);
    const nextScroll = next.querySelector(".cutdown-scroll");
    if (nextScroll) nextScroll.scrollTop = scroll;
    wireCutdownWorkspace(next.parentElement);
    wireDashboardPlayerCards(next);
    if (focusSelector) next.querySelector(focusSelector)?.focus();
    slideCutdownThumb(next, slide);
  };
  wireCutdownControls(workspace, rerender);
}

// The Keep / Waive / Buy out choices, the two-way buttons and the bar's buttons inside `workspace`. rerender redraws
// whatever holds them after a choice (the roster screen here, the Players table in players-table.js).
function wireCutdownControls(workspace, rerender) {
  // Each control is wired once: Home's rotation chart is updated in place (morph.js keeps an element and its
  // "...wired" mark), and wiring a kept control again would answer each press twice (pass 3, 2026-12-14). The
  // handlers read the control's attributes when pressed, so a kept control that now belongs to another player works.
  const fresh = (element) => {
    if (!element || element.hasAttribute("data-cutwired")) return null;
    element.setAttribute("data-cutwired", "");
    return element;
  };
  const each = (selector) => [...workspace.querySelectorAll(selector)].filter(fresh);
  const one = (selector) => fresh(workspace.querySelector(selector));
  each("[data-cutdown-choice]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.cutdownChoice;
      const option = button.dataset.cutdownOption;
      const group = button.closest("[data-cutdown-slider]");
      const from = group ? Number(group.style.getPropertyValue("--i")) : 0;
      const fromKind = group?.querySelector(".cutdown-choice-thumb")?.classList[1]?.replace(/^is-/, "") || "";
      if (option === "keep") delete state.cutdownChoices[id];
      else state.cutdownChoices[id] = option;
      rerender(`[data-cutdown-choice="${CSS.escape(id)}"][data-cutdown-option="${option}"]`, { id, from, fromKind, toKind: option });
    });
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const options = ["keep", "waive", "buyout"];
      const index = options.indexOf(button.dataset.cutdownOption);
      const present = Array.from(workspace.querySelectorAll(`[data-cutdown-choice="${CSS.escape(button.dataset.cutdownChoice)}"]`)).map((b) => b.dataset.cutdownOption);
      const pool = options.filter((option) => present.includes(option)).concat(present.filter((option) => !options.includes(option)));
      const nextOption = pool[(pool.indexOf(button.dataset.cutdownOption) + (event.key === "ArrowRight" ? 1 : pool.length - 1)) % pool.length];
      void index;
      workspace.querySelector(`[data-cutdown-choice="${CSS.escape(button.dataset.cutdownChoice)}"][data-cutdown-option="${nextOption}"]`)?.click();
    });
  });
  one("[data-cutdown-clear]")?.addEventListener("click", () => {
    state.cutdownChoices = {};
    rerender("[data-cutdown-clear]");
  });
  one("[data-cutdown-confirm]")?.addEventListener("click", confirmCutdownReleases);
  // FA-REAL slice 4: the two-way places, the roster submission and the assistant's minimum-contract fill.
  const rosterAction = async (name, payload, okText, confirmText = "") => {
    if (confirmText && !await askConfirm(confirmText)) return;
    const result = await action(name, { ...savePayload(), ...payload });
    if (!result || result.status === "blocked") {
      showToast(result?.reason || "That move is not allowed.", true);
      return;
    }
    showToast(okText(result));
    state.cutdownChoices = {};
    await refreshHome();
  };
  each("[data-two-way-convert]").forEach((button) => button.addEventListener("click", () =>
    rosterAction("two_way_convert", { player_id: button.dataset.twoWayConvert }, () => "Converted to a standard contract",
      "Convert him to a standard minimum contract? He takes a standard roster spot and his salary counts on the cap.")));
  each("[data-two-way-release]").forEach((button) => button.addEventListener("click", () =>
    rosterAction("two_way_release", { player_id: button.dataset.twoWayRelease }, () => "Two-way player released",
      "Release him? His two-way place opens and he becomes a free agent.")));
  each("[data-two-way-sign]").forEach((button) => button.addEventListener("click", () =>
    rosterAction("two_way_sign", { player_id: button.dataset.twoWaySign, years: 1 }, () => "Signed to a two-way contract",
      "Sign him to a one-season two-way contract? He stays outside the salary cap and your 15 standard spots.")));
  one("[data-roster-submit]")?.addEventListener("click", () =>
    rosterAction("submit_roster", {}, () => "Opening roster submitted"));
  one("[data-roster-fill]")?.addEventListener("click", () =>
    rosterAction("fill_roster_minimum", {}, (result) => `Signed ${(result.signed || []).length} player${(result.signed || []).length === 1 ? "" : "s"} at the minimum`,
      "Let your assistant sign the best available free agents at their minimum until you reach the roster minimum?"));
}

