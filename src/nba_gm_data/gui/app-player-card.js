/* app-player-card.js: the player page: ratings, injury body map, hotspots, layers, career and contract pieces, card windows, free-agent offers. Split out of app.js (2026-11-30); loads after it, in index.html order. */
async function loadPlayerCardDetail(playerId) {
  if (!playerId) return null;
  const cache = state.playerCardDetails || (state.playerCardDetails = {});
  if (cache[playerId]) return cache[playerId];
  const detail = await action("player_card", { ...savePayload(), player_id: playerId });
  // Home may have dropped its caches while this loaded (a sim day, a trade). The answer is still his card for the page
  // that asked; it is kept only in the set it was asked for (pass 1, Dec 13: storing it into the dropped set returned
  // nothing, and his page waited on "Loading his card" for good).
  if (detail && state.playerCardDetails === cache) cache[playerId] = detail;
  return detail || null;
}

function playerCardRatingGroups(ratings = {}, includeOverall = true, includeLocked = false) {
  const group = (label, rows) => ({label, rows: rows.filter(([, value]) => includeLocked || (value !== undefined && value !== null))});
  const hasInterior = ["post_creation", "assisted_finishing", "screening"].some(key => Object.prototype.hasOwnProperty.call(ratings, key));
  return [
    group("Offense", [
      ...(includeOverall ? [["OVR", ratings.overall, "overall"]] : []), ["Shooting", ratings.shooting, "shooting"], ["Release", ratings.release, "release"],
      ["Range", ratings.range, "range"], ["Shot versatility", ratings.versatility, "versatility"], ["Spacing", ratings.spacing, "spacing"],
      ["Creation", ratings.creation, "creation"], ["Handle", ratings.handle, "handle"], ["Passing", ratings.passing, "passing"],
      ...(!hasInterior ? [["Rim pressure", ratings.rim_pressure, "rim_pressure"]] : []),
    ]),
    ...(hasInterior ? [group("Interior & Rebounding", [
      ["Rim pressure", ratings.rim_pressure, "rim_pressure"], ["Post creation", ratings.post_creation, "post_creation"],
      ["Assisted finishing", ratings.assisted_finishing, "assisted_finishing"], ["Screening", ratings.screening, "screening"],
      ["Rebounding", ratings.rebounding, "rebounding"],
      ["Offensive rebounding", ratings.offensive_rebounding ?? ratings.oreb, ratings.offensive_rebounding != null ? "offensive_rebounding" : "oreb"],
    ])] : []),
    group("Defense", [
      ["Defense", ratings.defense, "defense"], ["Defensive effort", ratings.def_effort, "def_effort"],
      ["Screen navigation", ratings.screen_nav, "screen_nav"], ["Steal", ratings.steal, "steal"],
      ["Block", ratings.block, "block"], ["Rim deterrence", ratings.rim_deterrence, "rim_deterrence"],
      ...(hasInterior ? [["Athleticism", ratings.athleticism, "athleticism"], ["Lateral agility", ratings.lateral_agility, "lateral_agility"]] : []),
    ]),
    ...(!hasInterior ? [group("Rebounding", [
      ["Rebounding", ratings.rebounding, "rebounding"],
      ["Offensive rebounding", ratings.offensive_rebounding ?? ratings.oreb, ratings.offensive_rebounding != null ? "offensive_rebounding" : "oreb"],
    ])] : []),
    group(hasInterior ? "Mind, Body & Coach" : "Mental and Physical", [
      ...(!hasInterior ? [["Athleticism", ratings.athleticism, "athleticism"], ["Lateral agility", ratings.lateral_agility, "lateral_agility"]] : []),
      ["Stamina", ratings.stamina, "stamina"], ["Basketball IQ", ratings.iq, "iq"], ["Scheme IQ", ratings.scheme_iq, "scheme_iq"],
      ...(hasInterior ? [["Portability", ratings.portability, "portability"], ["Playoff level", ratings.playoff, "playoff"]] : []),
    ]),
    ...(!hasInterior ? [group("Coach Perspective", [
      ["Portability", ratings.portability, "portability"], ["Playoff level", ratings.playoff, "playoff"],
    ])] : []),
  ].filter(item => item.rows.length);
}

function playerCardRatingRows(ratings = {}) {
  return playerCardRatingGroups(ratings).flatMap(group => group.rows);
}

function playerCardRatingBar(label, value, key, detail = {}) {
  if (detail.is_prospect && value == null) return `<div class="prospect-rating-locked" aria-label="${escapeAttr(label)}: not unlocked yet"><span>${escapeHtml(label)}</span><i aria-hidden="true"></i><strong title="Unlock through scouting">Locked</strong></div>`;
  const score = clampNumber(Number(value || 0), 0, 99);
  const reference = Number(detail.rating_league_averages?.[key]);
  const referenceLabel = detail.rating_average_label || "League average";
  // No marker when there is no real reference value (never a made-up midpoint).
  const marker = Number.isFinite(reference)
    ? (() => { const average = clampNumber(reference, 0, 99); return `<em class="rating-average-marker" style="left:${average}%" title="${escapeAttr(referenceLabel)}: ${average.toFixed(1)}" aria-label="${escapeAttr(referenceLabel)} ${average.toFixed(1)}"></em>`; })()
    : "";
  return `<div class="${ratingQuartileTone(value, key, detail.rating_quartiles)}"><span>${escapeHtml(label)}</span><i><b style="${performanceBarStyle(score)}"></b>${marker}</i><strong>${draftMetric(value)}</strong></div>`;
}

function ratingQuartileTone(value, key, thresholds = {}) {
  const score = Number(value);
  const bands = thresholds?.[key] || {};
  if (!Number.isFinite(score) || !Number.isFinite(Number(bands.lower))) return ratingTone(value);
  if (score >= Number(bands.upper)) return "elite";
  if (score >= Number(bands.middle)) return "strong";
  if (score >= Number(bands.lower)) return "average";
  return "weak";
}

function playerEvidenceRing(label, value, maximum, color, suffix = "", fraction = null) {
  const progress = fraction ?? clampNumber(Number(value || 0) / Math.max(0.01, maximum), 0, 1);
  const circumference = 100.53;
  // Trade value runs past 100 now: three digits show whole so they fit the ring.
  const shown = fraction !== null && Number(value) >= 100 ? String(Math.round(Number(value))) : draftMetric(value);
  return `<div class="player-evidence-ring" aria-label="${escapeAttr(`${label}: ${shown}${suffix}`)}">
    <span><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"></circle><circle cx="20" cy="20" r="16" style="stroke:${escapeAttr(color)};stroke-dasharray:${circumference};stroke-dashoffset:${circumference * (1 - progress)}"></circle></svg><strong>${shown}</strong></span>
    <div><b>${escapeHtml(label)}</b><small>${escapeHtml(suffix)}</small></div>
  </div>`;
}

function prospectLockIcon() {
  return `<svg class="prospect-lock-icon" viewBox="0 0 48 56" aria-hidden="true"><path d="M12 24v-9a12 12 0 0 1 24 0v9" fill="none" stroke="currentColor" stroke-width="5"/><rect x="4" y="22" width="40" height="31" rx="5" fill="currentColor"/><circle cx="24" cy="35" r="4" fill="var(--ui-panel)"/><path d="M24 35v8" stroke="var(--ui-panel)" stroke-width="4"/></svg>`;
}

// What a role means (note 15, 2026-12-09), written from how the engine uses roles: a role is a label for the job a
// player does on one end of the floor. His ratings still decide how good he is at it (role_estimate.py: drafted
// players get theirs from the veterans their ratings resemble); the coach leans on roles when handing out a missing
// player's minutes (absence_fill.py: a like-for-like role gets a small edge), and development_trait_focus (health.py)
// reads "shooter" and "big" in the offensive role when choosing what he works on.
const PLAYER_ROLE_GENERAL = {
  off: "An offensive role is the main job a player does when his team has the ball. It describes how he is used. It does not add to or take away from his ratings, which decide how well he does the job. When a player is out, the coach leans a little toward giving his minutes to someone with the same kind of role, and the shooter and big roles tilt which skills he works on as he develops.",
  def: "A defensive role is the main job a player does when the other team has the ball. It describes how he is used. It does not add to or take away from his ratings, which decide how well he does the job. When a player is out, the coach leans a little toward giving his minutes to someone with the same kind of role.",
};
const PLAYER_ROLE_HELP = {
  "Primary Ball Handler": "Runs the offense: brings the ball up, starts most possessions, and creates shots for himself and teammates, often through the pick-and-roll.",
  "Secondary Ball Handler": "Handles and creates next to a primary handler. He takes over some possessions and runs the offense when the primary rests or a play breaks down.",
  "Movement Ball Handler": "Creates on the move: off handoffs, screens and quick attacks after the catch, rather than dribbling the offense into action from a standstill.",
  "Spot Up Shooter": "Stands where the defense leaves him room and shoots when the ball arrives. His value is the threat that keeps defenders from crowding the lane.",
  "Movement Shooter": "Earns his shots by running off screens and cutting into space. He is a shooter who is always moving, not one who waits.",
  "Connector": "Keeps the offense flowing with quick passes, cuts and screens, and takes few shots or dribbles. He fits next to ball-dominant stars.",
  "Rollman": "Sets screens and dives to the rim for lobs and finishes. His offense comes from the pick-and-roll and from the paint.",
  "Versatile Big": "A big who does several jobs: screens, rolls, pops out to shoot and passes from the top, instead of one fixed task.",
  "On-Ball Guard": "Guards the opposing ball handler at the point of attack: stays in front, fights over screens and pressures the start of the possession.",
  "Disruptor": "Defends by pressure and activity: chasing, deflecting passes and taking the ball away, accepting some risk for those gains.",
  "Versatile Stopper": "A wing or forward who can guard several positions and is trusted with the other team's toughest perimeter scorer.",
  "Mobile Forward": "A forward with the foot speed to switch and move with smaller players, while still defending bigger ones in the paint.",
  "Hidden": "Not a strong defender, so the coach hides him on the opponent least likely to hurt the team and relies on teammates to help him.",
  "Rim Protector": "Anchors the paint: guards the basket, contests shots at the rim, rebounds and is a deterrent that makes drivers think twice.",
};
function playerRoleInfoMark(side, key, label) {
  const general = PLAYER_ROLE_GENERAL[side];
  const own = PLAYER_ROLE_HELP[key];
  const plain = `${general} ${label ? `${label}: ` : ""}${own || ""}`.trim();
  const tip = `<span class="role-tip-general">${escapeHtml(general)}</span>${own ? `<span class="role-tip-own"><b>${escapeHtml(label)}.</b> ${escapeHtml(own)}</span>` : ""}`;
  return `<span class="ss-info page-info role-info"><i class="g-info" tabindex="0" aria-label="${escapeAttr(plain)}">i</i><span class="ss-info-tip" aria-hidden="true">${tip}</span></span>`;
}

// Round 8: the card header shows plain facts (team, contract, roles, size) instead of injury risk, decline watch and
// trade value (those stay on their own pages and in the trade room).
// PASS86: the one line under a named prospect's name. Nothing on everyone else.
function scoutCallLine(call) {
  if (!call) return "";
  const month = ["January", "February", "March", "April", "May", "June"][Number(String(call.made_on).slice(5, 7)) - 1] || "spring";
  return `<p class="player-draft-details prospect-scout-call" title="${escapeAttr(call.reason)}"><b>${escapeHtml(call.lead_name)}'s call · league #${escapeHtml(call.league_rank)} in ${month}</b><span>${escapeHtml(call.reason)}</span></p>`;
}

// PASS87: what your development lead is working on with him, or the button to start.
function trainingLine(training) {
  if (!training) return "";
  const button = text => `<button type="button" class="ui-command" data-training-focus="" data-training-player="${escapeAttr(training.player_id)}">${text}</button>`;
  const focus = training.focuses.find(item => item.key === training.focus)?.label;
  const line = `class="player-draft-details training-line" data-training-line="${escapeAttr(training.player_id)}"`;
  if (!focus) return `<p ${line}>${button("Start a project")}</p>`;
  return `<p ${line}><span>Working on ${escapeHtml(focus.toLowerCase())} with ${escapeHtml(training.lead_name)}</span>${training.locked_until ? "" : button("Change")}</p>`;
}

function playerHeaderFacts(detail) {
  // Round 10: contract and roles as three label / value rows set exactly like the OVR / OFF / DEF rows beside them
  // (same font, size, colours and row spacing), so the header reads as one piece.
  const coach = detail.inputs_profile?.coach || {};
  const seasons = (detail.salary_seasons || []).filter(row => row.salary_millions !== null && Number.isFinite(Number(row.salary_millions)));
  const row = (label, value, extra = "", info = "") => `<div class="player-header-fact is-${label === "Contract" ? "contract" : label === "Offensive role" ? "off" : "def"}"><small>${label}${info}</small><span class="fact-words">${value}${extra}</span></div>`;
  // Signed seasons, then any option years named in their colour (user, 2026-12-06).
  // A free agent's header says so, not the deal that ended (UI notes Dec 11).
  const contract = detail.free_agent ? row("Contract", "Free agent")
    : seasons.length
    ? row("Contract", contractSpanMarkup(playerCardContractRow(detail), seasons[0].season, {stacked: true}))
    : row("Contract", detail.is_prospect ? "Prospect" : "None");
  const role = (key, side) => {
    if (!key) return "";
    const [label, tone] = (typeof PLAYER_ROLE_CHIPS === "object" && PLAYER_ROLE_CHIPS[key]) || [rowLabel(key), "unknown"];
    return row(side, `<span class="role-text role-${escapeAttr(tone)}">${escapeHtml(label)}</span>`, "", playerRoleInfoMark(side === "Offensive role" ? "off" : "def", key, label));
  };
  return `<div class="player-header-facts">${contract}${role(coach.primary_off_role, "Offensive role")}${role(coach.primary_def_role, "Defensive role")}</div>`;
}

function playerCardEvidence(detail) {
  if (detail.is_prospect) {
    const low = detail.rank_range?.low ?? detail.board_rank;
    const high = detail.rank_range?.high ?? detail.board_rank;
    const range = low == null ? '—' : low === high ? `#${low}` : `#${low}–${high}`;
    // Even at 100% scouting this is the scouts' estimate; a prospect's true potential stays hidden until he signs.
    const upside = detail.upside_unlocked
      ? `<div title="Your scouts' estimate of this prospect's upside: the gap between their read of his potential and his current level, on a 0-5 scale. His true potential stays hidden until he signs and plays.">${playerEvidenceRing("Scouts' upside estimate", detail.upside_remaining, 5, playerUpsideColor(detail.upside_remaining), " / 5")}</div>`
      : `<div class="player-evidence-ring prospect-upside-locked" aria-label="Scouts' upside estimate: available at 100% scouting" title="Your scouts' estimate of this prospect's upside (the gap between their read of his potential and his current level, 0-5) appears once he is fully scouted. Even then it is their estimate; his true potential stays hidden until he signs."><span>${prospectLockIcon()}</span><div><b>Scouts' upside estimate</b><small>At 100% scouting</small></div></div>`;
    const boards = detail.draft_boards || {};
    const twoBoards = boards.consensus_rank != null
      ? `<div class="prospect-rank-range prospect-two-boards" aria-label="Consensus ${escapeAttr(boards.consensus_rank)}, your board ${escapeAttr(boards.scout_rank)}" title="${escapeAttr(`${boards.note || ""} Consensus: median of all 30 teams' scouting (most teams rank him ${range}; every team: #${boards.consensus_best}-${boards.consensus_worst}). Your board: your scouts' talent ranking${boards.month_label ? `, ${boards.month_label} update` : ""}.`)}"><b>Consensus #${escapeHtml(boards.consensus_rank)} · Your board #${escapeHtml(boards.scout_rank)}${draftRankMove(boards.scout_rank_change)}</b><strong>${escapeHtml(boards.development?.label || "")}</strong><small>${escapeHtml(boards.note || `Teams: ${range}`)}</small></div>`
      : `<div class="prospect-rank-range" aria-label="Projected ranking range ${escapeAttr(range)}"><b>Projected rank</b><strong>${escapeHtml(range)}</strong><small>Draft range</small></div>`;
    return `<div class="approved-player-evidence"><div class="player-evidence-rings">${playerEvidenceRing("Scouted", detail.scouting_coverage, 100, "#668ea7", "%")}${upside}${twoBoards}</div></div>`;
  }
  const upside = clampNumber(Number(detail.upside_remaining || 0), 0, 5);
  const upsideColor = playerUpsideColor(upside);
  return `<div class="approved-player-evidence"><div class="player-evidence-rings">${injuryBodyMini(detail)}${declineWatchApplies(detail) ? `<div class="player-evidence-ring player-decline-watch" title="${escapeAttr(declineWatchDetail(detail.decline_watch))}" aria-label="${escapeAttr(declineWatchDetail(detail.decline_watch))}"><span><strong>${Number(detail.decline_watch.per_year).toFixed(1)}</strong></span><div><b>Decline watch</b><small>per rating, next year</small></div></div>` : playerEvidenceRing("Growth runway", upside, 5, upsideColor, " / 5")}${playerEvidenceRing("Trade Value", detail.trade_value, 100, "#668ea7", "", tradeValueFraction(detail.trade_value))}</div></div>`;
}

// ---- Injury body map (2026-11-19): per-body-part outlook from the injury model the sim uses ----
const INJURY_BODY_SPOTS = {
  front: {
    head: [[60, 20]], shoulder: [[33, 50], [87, 50]], wrist: [[19, 148], [101, 148]], hand: [[16, 165], [104, 165]],
    thumb: [[22, 163], [98, 163]], hip: [[40, 136], [80, 136]], groin: [[60, 146]], quadriceps: [[48, 172], [72, 172]],
    knee: [[47, 203], [73, 203]], ankle: [[47, 243], [73, 243]], foot: [[46, 252], [74, 252]], toe: [[39, 255], [81, 255]],
  },
  back: {
    shoulder: [[33, 50], [87, 50]], back: [[60, 108]], hamstring: [[48, 176], [72, 176]], calf: [[47, 220], [73, 220]],
    achilles: [[47, 240], [73, 240]],
  },
};
const INJURY_RISK_STOPS = [[0.6, [79, 191, 134]], [1.0, [222, 220, 204]], [1.3, [242, 193, 78]], [1.7, [239, 138, 58]], [2.3, [216, 67, 75]]];

function injuryRiskColor(relative) {
  const value = Number.isFinite(relative) ? relative : 1;
  if (value <= INJURY_RISK_STOPS[0][0]) return `rgb(${INJURY_RISK_STOPS[0][1].join(",")})`;
  for (let index = 1; index < INJURY_RISK_STOPS.length; index += 1) {
    const [high, highColor] = INJURY_RISK_STOPS[index];
    const [low, lowColor] = INJURY_RISK_STOPS[index - 1];
    if (value <= high) {
      const t = (value - low) / (high - low);
      return `rgb(${lowColor.map((c, i) => Math.round(c + (highColor[i] - c) * t)).join(",")})`;
    }
  }
  return `rgb(${INJURY_RISK_STOPS[INJURY_RISK_STOPS.length - 1][1].join(",")})`;
}

function injuryPartTitle(part, map) {
  const typical = Number(part.typical_games || 0);
  const relative = part.relative == null ? "" : ` (${Math.round(part.relative * 100)}% of a typical rotation player's ${typical.toFixed(1)})`;
  const history = part.recent_injuries ? ` · ${part.recent_injuries} injur${part.recent_injuries === 1 ? "y" : "ies"} here in the last 3 years` : "";
  const current = part.current ? ` · CURRENT INJURY${map.current_label ? `: ${map.current_label}` : ""}` : "";
  return `${part.label}: about ${Number(part.expected_games).toFixed(1)} games a season expected to be missed${relative}${history}${current}`;
}

// Round 13: the body is a real figure (public-domain outlines, body-outlines.js, a 148 x 318 frame) and each part's
// risk glows inside its outline, so the colours follow the body's shape. These are the parts' places on that figure.
const INJURY_BODY_SPOTS_REAL = {
  front: {
    head: [[74,25]],
    shoulder: [[27,58],[121,58]],
    wrist: [[8,150],[140,150]],
    hand: [[6,171],[143,171]],
    thumb: [[16,160],[132,160]],
    hip: [[45,158],[103,158]],
    groin: [[74,164]],
    quadriceps: [[57,198],[91,198]],
    knee: [[57,235],[91,235]],
    ankle: [[53,298],[95,298]],
    foot: [[51,315],[97,315]],
    toe: [[48,323],[100,323]],
  },
  back: {
    shoulder: [[27,58],[121,58]],
    back: [[74,112]],
    hamstring: [[57,208],[91,208]],
    calf: [[55,262],[93,262]],
    achilles: [[53,296],[95,296]],
  },
};

function injuryBodyFigureReal(map, view, options = {}) {
  const outline = (globalThis.INJURY_BODY_OUTLINES || {})[view];
  if (!outline) return "";
  const parts = Object.fromEntries((map?.parts || []).map(part => [part.part, part]));
  const overall = map && map.typical_games_total ? map.expected_games_total / map.typical_games_total : 1;
  const tone = injuryRiskColor(overall);
  const clip = `injury-clip-${view}`;
  const path = (row, extra = "") => `<path d="${escapeAttr(row.d)}"${row.transform ? ` transform="${escapeAttr(row.transform)}"` : ""}${extra}/>`;
  const shapes = outline.filter(row => row.kind === "shape");
  const spots = Object.entries(INJURY_BODY_SPOTS_REAL[view]).flatMap(([key, points]) => {
    const part = parts[key];
    if (!part) return [];
    const games = Math.max(0, Number(part.expected_games || 0));
    const relative = Number(part.relative ?? 1);
    const radius = Math.max(6, Math.min(22, 6 + 5 * Math.sqrt(games)));
    const color = part.current ? "rgb(155,16,48)" : injuryRiskColor(relative);
    const strength = part.current ? 0.95 : Math.min(0.92, 0.35 + 0.55 * Math.min(1, Math.abs(relative - 1) / 0.8));
    const title = escapeHtml(injuryPartTitle(part, map));
    return points.map(([x, y]) => `<g class="injury-spot${part.current ? " is-current" : ""}" data-injury-part="${escapeAttr(key)}"><title>${title}</title>
      <g style="opacity:${strength.toFixed(2)}">${[[1, 0.25], [0.66, 0.5], [0.36, 0.95]].map(([scale, alpha]) => `<circle cx="${x}" cy="${y}" r="${(radius * scale).toFixed(1)}" fill="${color}" fill-opacity="${alpha}"/>`).join("")}</g>
      ${part.current ? `<circle class="injury-current-ring" cx="${x}" cy="${y}" r="${(radius * 0.7).toFixed(1)}"/>` : ""}</g>`);
  }).join("");
  const label = options.mini ? "" : `<text class="injury-body-view-label" x="74" y="342">${view === "front" ? "Front" : "Back"}</text>`;
  return `<svg class="injury-body-figure is-real${options.mini ? " mini" : ""}" viewBox="0 0 148 ${options.mini ? 332 : 348}" role="img" aria-label="${escapeAttr(`${view === "front" ? "Front" : "Back"} body map of injury risk`)}">
    <defs><clipPath id="${clip}">${shapes.map(row => path(row)).join("")}</clipPath></defs>
    <g class="injury-body-real" style="--injury-body-tone:${tone}">${shapes.map(row => path(row, ' class="injury-body-fill"')).join("")}</g>
    <g class="injury-spots" clip-path="url(#${clip})">${spots}</g>
    <g class="injury-body-lines">${shapes.map(row => path(row, ' class="injury-body-outline"')).join("")}${outline.filter(row => row.kind === "line").map(row => path(row, ' class="injury-body-outline"')).join("")}${outline.filter(row => row.kind === "detail").map(row => path(row, ' class="injury-body-detail"')).join("")}</g>
    ${label}</svg>`;
}

function injuryBodyFigure(map, view, options = {}) {
  if (globalThis.INJURY_BODY_OUTLINES?.[view]) return injuryBodyFigureReal(map, view, options);
  const parts = Object.fromEntries((map?.parts || []).map(part => [part.part, part]));
  const overall = map && map.typical_games_total ? map.expected_games_total / map.typical_games_total : 1;
  const tone = injuryRiskColor(overall);
  const limb = (x1, y1, x2, y2, w) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${w}"/>`;
  const silhouette = `<g class="injury-body-shape" style="--injury-body-tone:${tone}">
    <circle cx="60" cy="20" r="13"/><rect x="54" y="31" width="12" height="11" rx="3"/>
    <path d="M35 45 Q60 38 85 45 L87 92 Q83 116 81 128 L83 146 L37 146 L39 128 Q37 116 33 92 Z"/>
    <g class="injury-body-limbs">${limb(33, 51, 24, 106, 12)}${limb(87, 51, 96, 106, 12)}${limb(24, 106, 18, 152, 10)}${limb(96, 106, 102, 152, 10)}
    ${limb(48, 144, 47, 205, 18)}${limb(72, 144, 73, 205, 18)}${limb(47, 205, 47, 243, 13)}${limb(73, 205, 73, 243, 13)}</g>
    <circle cx="16" cy="163" r="6"/><circle cx="104" cy="163" r="6"/>
    <ellipse cx="44" cy="251" rx="9" ry="5"/><ellipse cx="76" cy="251" rx="9" ry="5"/>
    ${view === "back" ? `<path class="injury-body-spine" d="M60 46 L60 140"/>` : ""}
  </g>`;
  const spots = Object.entries(INJURY_BODY_SPOTS[view]).flatMap(([key, points]) => {
    const part = parts[key];
    if (!part) return [];
    const games = Math.max(0, Number(part.expected_games || 0));
    const relative = Number(part.relative ?? 1);
    const radius = Math.max(options.mini ? 6 : 4, Math.min(options.mini ? 20 : 16, 4 + 4.2 * Math.sqrt(games))) * (options.mini ? 1.2 : 1);
    const color = part.current ? "rgb(155,16,48)" : injuryRiskColor(relative);
    const strength = part.current ? 0.95 : Math.min(0.9, 0.3 + 0.55 * Math.min(1, Math.abs(relative - 1) / 0.8));
    const title = escapeHtml(injuryPartTitle(part, map));
    return points.map(([x, y]) => `<g class="injury-spot${part.current ? " is-current" : ""}" data-injury-part="${escapeAttr(key)}"><title>${title}</title>
      <g style="opacity:${strength.toFixed(2)}">${[[1, 0.28], [0.68, 0.5], [0.38, 0.95]].map(([scale, alpha]) => `<circle cx="${x}" cy="${y}" r="${(radius * scale).toFixed(1)}" fill="${color}" fill-opacity="${alpha}"/>`).join("")}</g>
      ${part.current ? `<circle class="injury-current-ring" cx="${x}" cy="${y}" r="${(radius * 0.7).toFixed(1)}"/>` : ""}</g>`);
  }).join("");
  const label = options.mini ? "" : `<text class="injury-body-view-label" x="60" y="274">${view === "front" ? "Front" : "Back"}</text>`;
  return `<svg class="injury-body-figure${options.mini ? " mini" : ""}" viewBox="0 ${options.mini ? 0 : 0} 120 ${options.mini ? 262 : 280}" role="img" aria-label="${escapeAttr(`${view === "front" ? "Front" : "Back"} body map of injury risk`)}">
    ${silhouette}<g class="injury-spots">${spots}</g>${label}</svg>`;
}

const INJURY_PART_LABELS = {ankle: "Ankle", knee: "Knee", back: "Back", hamstring: "Hamstring", hip: "Hip", foot: "Foot", calf: "Calf",
  shoulder: "Shoulder", groin: "Groin", quadriceps: "Quad", toe: "Toe", head: "Head", wrist: "Wrist", hand: "Hand", achilles: "Achilles",
  thumb: "Thumb", illness: "Illness"};

function injuryBodyFromCompact(body) {
  if (body?.parts) return body;
  if (!body?.p?.length) return null;
  const parts = body.p.map(([part, games, relative]) => ({
    part, label: INJURY_PART_LABELS[part] || part, expected_games: Number(games), relative: relative == null ? null : Number(relative),
    typical_games: relative ? Number(games) / Number(relative) : Number(games), recent_injuries: 0, current: part === body.c,
  }));
  return {parts, current_part: body.c || null, current_label: body.c ? (INJURY_PART_LABELS[body.c] || body.c) : null,
    expected_games_total: body.t, typical_games_total: body.y};
}

function injuryRiskBody(risk, body, label = "Injury risk") {
  const map = injuryBodyFromCompact(body);
  const value = risk == null || !Number.isFinite(Number(risk)) ? null : Number(risk);
  const index = value == null ? "" : ` ${draftMetric(value)} model index`;
  if (!map) return value == null ? `<span class="injury-risk-body" title="${escapeAttr(`${label} unavailable`)}">—</span>`
    : `<span class="injury-risk-body is-meter" title="${escapeAttr(`${label}${index}`)}">${injuryRiskMeter(value)}<b>${draftMetric(value)}</b></span>`;
  const hottest = map.current_part ? map.parts.find(part => part.current)
    : [...map.parts].sort((a, b) => (b.expected_games - b.typical_games) - (a.expected_games - a.typical_games))[0];
  const note = map.current_part ? `Injured: ${map.current_label}` : hottest && hottest.relative > 1.15 ? `Watch: ${hottest.label}` : "No hotspot";
  const title = `${label}${index} (the front office's injury-risk score; most players 1–4). Body map: about ${map.expected_games_total} games a season expected to be missed to injury (typical rotation player ${map.typical_games_total}). ${note}.`;
  // Round 6: a five-step meter (light yellow to dark red as it fills, like fatigue) instead of the tiny body figure;
  // the full body map stays on the player card's Health page.
  return `<span class="injury-risk-body is-meter" title="${escapeAttr(title)}" aria-label="${escapeAttr(title)}">${injuryRiskMeter(value)}${value == null ? "" : `<b>${draftMetric(value)}</b>`}</span>`;
}

function injuryRiskMeter(value) {
  const colors = ["#f2dd7a", "#f2c25e", "#ef9a45", "#e06a3e", "#c8423a"];
  const filled = value == null ? 0 : Math.max(0, Math.min(5, Math.round(Number(value))));
  return `<i class="injury-risk-meter" aria-hidden="true">${colors.map((color, index) => `<b${index < filled ? ` style="background:${color}"` : ""}></b>`).join("")}</i>`;
}

function injuryBodyMini(detail) {
  const risk = Number(detail.health_risk || 0);
  const map = detail.injury_body_map;
  if (!map?.parts?.length) return playerEvidenceRing("Health risk", risk, 10, risk >= 7 ? "#e04d55" : risk >= 4 ? "#bd5b5d" : "#8e6263", "/10");
  const top = map.current_part ? map.parts.find(part => part.current) : [...map.parts].sort((a, b) => (b.expected_games - b.typical_games) - (a.expected_games - a.typical_games))[0];
  const note = map.current_part ? `Injured: ${map.current_label || top?.label || "out"}` : top && top.relative > 1.15 ? `Watch: ${top.label}` : "No hotspot";
  const summary = `Injury risk ${draftMetric(risk)} model index (the front office's injury-risk score; most players 1–4). Body map: about ${map.expected_games_total} games a season expected to be missed to injury, against ${map.typical_games_total} for a typical rotation player. ${note}. See the Health page for the full map.`;
  // The figure carries it: no index number or "Watch" line beside it (playtest 2026-11-22); both stay in the tooltip.
  return `<div class="player-evidence-ring injury-body-evidence" title="${escapeAttr(summary)}" aria-label="${escapeAttr(summary)}"><span>${injuryBodyFigure(map, "front", { mini: true })}</span><div><b>Injury risk</b></div></div>`;
}

function injuryBodyMapPanel(detail) {
  const map = detail.injury_body_map;
  if (!map?.parts?.length) return `<section class="approved-card-panel injury-body-panel"><header>Injury Outlook</header><p class="player-page-empty">Body map unavailable for this player.</p></section>`;
  // The table lists every body part the figure draws (user, 2026-12-01: quads were on the map but not in the table);
  // anything the figure cannot draw (illness) goes in the note under it.
  const drawn = new Set([...Object.keys(INJURY_BODY_SPOTS_REAL.front), ...Object.keys(INJURY_BODY_SPOTS_REAL.back)]);
  const ranked = [...map.parts].filter(part => drawn.has(part.part)).sort((a, b) => b.expected_games - a.expected_games);
  const scale = Math.max(...ranked.map(part => Math.max(part.expected_games, part.typical_games)), 1);
  const illness = map.parts.find(part => part.part === "illness");
  const rows = ranked.map(part => `<tr class="${part.current ? "is-current" : ""}" title="${escapeAttr(injuryPartTitle(part, map))}"><th scope="row"><i style="background:${part.current ? "rgb(155,16,48)" : injuryRiskColor(Number(part.relative ?? 1))}"></i>${escapeHtml(part.label)}${part.current ? " <b>now</b>" : ""}</th>
    <td><span class="injury-bar"><span style="width:${(part.expected_games / scale * 100).toFixed(1)}%;background:${injuryRiskColor(Number(part.relative ?? 1))}"></span><em style="left:${(part.typical_games / scale * 100).toFixed(1)}%" title="Typical rotation player"></em></span></td>
    <td>${Number(part.expected_games).toFixed(1)}</td></tr>`).join("");
  const current = map.current_part ? `<p class="injury-body-current">Currently injured: <b>${escapeHtml(map.current_label || map.current_part)}</b></p>` : "";
  return `<section class="approved-card-panel injury-body-panel"><header>Injury Outlook · Body Map</header>
    <div class="injury-body-layout">
      <div class="injury-body-figures">${injuryBodyFigure(map, "front")}${injuryBodyFigure(map, "back")}</div>
      <div class="injury-body-detail">
        <p class="injury-body-summary" title="From the same per-body-part injury model the season simulation uses: age, size, workload, playing style and this player's injury history. Recent injuries to a body part raise its risk; the effect fades over about two years.">About <b>${map.expected_games_total}</b> games a season expected to be missed to injury, assuming about ${map.minutes_basis} minutes a game. A typical rotation player: ${map.typical_games_total}.</p>
        ${current}
        <table class="injury-body-table"><thead><tr><th scope="col">Body part</th><th scope="col">Games a season vs typical</th><th scope="col">Games</th></tr></thead><tbody>${rows}</tbody></table>
        ${illness ? `<p class="injury-body-note">Illness: about ${Number(illness.expected_games).toFixed(1)} games a season.</p>` : ""}
        <div class="injury-body-key" aria-label="Color key"><span><i style="background:${injuryRiskColor(0.6)}"></i>Lower than typical</span><span><i style="background:${injuryRiskColor(1)}"></i>Typical</span><span><i style="background:${injuryRiskColor(1.5)}"></i>Higher</span><span><i style="background:${injuryRiskColor(2.3)}"></i>Much higher</span><span><i style="background:rgb(155,16,48)"></i>Current injury</span><span class="injury-key-size">Bigger spot = more games at stake</span></div>
      </div>
    </div></section>`;
}

function selectSpatialCourtView(button) {
  const root = button.closest(".spatial-heatmap");
  const group = button.dataset.courtGroup;
  const view = button.dataset.courtTab;
  if (!root || !SPATIAL_COURT_VIEWS[view]) return;
  // Two players' maps stacked to fade into each other (card-versus.js) change chart together, so the fade always
  // compares the same chart (before this only the clicked player's map changed).
  const roots = root.closest(".pcv-fade")?.querySelectorAll(".spatial-heatmap") || [root];
  for (const each of roots) {
    each.querySelectorAll(`.spatial-court[data-court-group="${group}"]`).forEach(svg => svg.toggleAttribute("hidden", svg.dataset.courtView !== view));
    each.querySelectorAll(`.spatial-court-tab[data-court-group="${group}"]`).forEach(tab => tab.setAttribute("aria-pressed", String(tab.dataset.courtTab === view)));
    const legend = each.querySelectorAll(".spatial-legend > span")[group === "offense" ? 0 : 1];
    if (legend) legend.textContent = SPATIAL_COURT_VIEWS[view].legend;
    const caption = each.querySelector(`[data-court-caption="${group}"]`);
    if (caption) caption.textContent = spatialCourtCaption(view, each.dataset.courtEntity === "team");
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("click", event => {
    const button = event.target.closest?.(".spatial-court-tab");
    if (button) { event.preventDefault(); selectSpatialCourtView(button); }
  });
}

function playerUpsideColor(upside) {
  return upside >= 3.5 ? "#2fc77a" : upside >= 1.5 ? "#4e9c70" : "#687c70";
}

function gameArtwork(category, extraClass = "") {
  const subjects = {shooting: "Stephen Curry shooting", rebounding: "Dennis Rodman rebounding", "trade-builder": "Trade builder", "trade-finder": "Trade finder", defense: "Kawhi Leonard defending", mentality: "Kobe Bryant", coach: "Gregg Popovich", prospects: "Victor Wembanyama and Adam Silver on draft night", staff: "Coaching clipboard", awards: "Basketball trophy", payroll: "Cash bundles", availability: "Stopwatch and medical cross"};
  if (!subjects[category]) return "";
  return `<span class="game-artwork ${escapeAttr(extraClass)}" data-artwork="${category}" aria-hidden="true" title="${escapeAttr(subjects[category])} artwork"><img class="game-artwork-light" src="/assets/game-art/${category}-silver.webp" alt="" decoding="async" draggable="false"><img class="game-artwork-dark" src="/assets/game-art/${category}-ink.webp" alt="" decoding="async" draggable="false"></span>`;
}

function gameArtworkTitle(title, category) {
  return `<span class="illustrated-panel-title">${gameArtwork(category, "panel-heading-art")}<span>${escapeHtml(title)}</span></span>`;
}

function playerSeasonTeamLogos(season) {
  if (season.college_team) return `<span class="player-season-teams">${prospectOriginMarkup(season.college_team)}</span>`;
  return `<span class="player-season-teams">${(season.team_abbrevs || []).map(team => {
    const logo = teamLogoSrc(team);
    return logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(team)}" title="${escapeAttr(team)}" width="24" height="24">` : '';
  }).join('')}</span>`;
}

function scoutingNotesMarkup(scouting) {
  // The scouts' strengths and concerns for a real prospect (public boards / recruiting services, paraphrased).
  if (!scouting) return "";
  const rows = [["Scouts like", scouting.strengths], ["Concerns", scouting.weaknesses]].filter(([, tags]) => (tags || []).length);
  const lines = rows.map(([label, tags]) => `<li><span class="scouting-label">${label}:</span> ${escapeHtml(tags.join(" · "))}</li>`);
  if (scouting.declare_note) lines.push(`<li class="scouting-declare-note">${escapeHtml(scouting.declare_note)}</li>`);
  return lines.length ? `<ul class="scouting-notes" title="${escapeAttr(scouting.rank_hint || "")}">${lines.join("")}</ul>` : "";
}

function scoutingProfileStrip(scouting) {
  // Real high-school and international prospects: no college games, so the scouting view leads the card.
  return `<section class="approved-card-panel approved-season-line scouting-profile-line"><header><span>Scouting Report</span><span title="${escapeAttr(scouting.rank_hint || "")}">${escapeHtml(scouting.rank_label || "")}</span></header>${scoutingNotesMarkup(scouting) || `<ul class="scouting-notes"><li>No scouting notes yet.</li></ul>`}</section>`;
}

// The draft board's outlook for him, on his card (UI notes Dec 11): your scouts' overall today, expected peak, floor
// and ceiling, where the league's 30 boards have him (whiskers every board, box the middle half, white tick the
// consensus, gold dot your scouts), your scouts' rank and how much they have seen.
function prospectOutlookStrip(row) {
  if (!row) return "";
  const number = (value) => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
  const consensus = number(row.consensusRank), ours = number(row.rank);
  const best = number(row.consensusBest) ?? number(row.draftRangeLow), worst = number(row.consensusWorst) ?? number(row.draftRangeHigh);
  const low = number(row.draftRangeLow), high = number(row.draftRangeHigh);
  const top = Math.max(30, Math.ceil(Math.max(worst || 0, ours || 0, consensus || 0) / 10) * 10);
  const at = (rank) => `${((Math.min(top, Math.max(1, rank)) - 1) / (top - 1) * 100).toFixed(1)}%`;
  const boards = consensus == null ? "—" : `<span class="prospect-outlook-boards" role="img" aria-label="${escapeAttr(`League boards: picks ${best ?? consensus} to ${worst ?? consensus}, consensus ${consensus}${ours != null ? `, your scouts ${ours}` : ""}`)}">
      ${best != null && worst != null ? `<i class="is-whisker" style="left:${at(best)};right:calc(100% - ${at(worst)})"></i>` : ""}${low != null && high != null ? `<i class="is-box" style="left:${at(low)};right:calc(100% - ${at(high)})"></i>` : ""}<i class="is-tick" style="left:${at(consensus)}"></i>${ours != null ? `<i class="is-dot" style="left:${at(ours)}"></i>` : ""}</span>
      <small>No. ${escapeHtml(best ?? consensus)}–${escapeHtml(worst ?? consensus)} · consensus No. ${escapeHtml(consensus)}</small>`;
  const ahead = consensus != null && ours != null ? consensus - ours : 0;
  const yours = ours == null ? "—" : `#${escapeHtml(ours)}${ahead ? `<em class="${ahead > 0 ? "is-up" : "is-down"}">${ahead > 0 ? "▲" : "▼"}${Math.abs(ahead)}</em>` : ""}`;
  const scouted = number(row.scoutedPct);
  const outlook = (value) => (typeof seasonProspectOutlook === "function" ? seasonProspectOutlook(value) : escapeHtml(value ?? "—"));
  const cells = [
    ["Today", outlook(row.scout?.now), "Your scouts' estimate of his overall today"],
    ["Expected peak", outlook(row.scout?.potential), "The overall your scouts expect him to reach"],
    ["Floor", outlook(row.scout?.floor), "His overall if he develops poorly"],
    ["Ceiling", outlook(row.scout?.ceiling), "His overall if he develops very well"],
    ["Your scouts", yours, "Your scouts' rank: talent only. The arrow is how far above or below the league they have him"],
    ["Scouted", scouted == null ? "—" : `${scouted.toFixed(0)}%<i class="prospect-outlook-meter"><b style="width:${Math.max(0, Math.min(100, scouted)).toFixed(0)}%"></b></i>`, "How much of him your scouts have seen"],
  ];
  return `<section class="approved-card-panel prospect-outlook-line"><header><span>Outlook</span></header><div class="prospect-outlook-grid">
    ${cells.map(([label, value, tip]) => `<span title="${escapeAttr(tip)}"><small>${escapeHtml(label)}</small><strong>${value}</strong></span>`).join("")}
    <span class="prospect-outlook-range" title="Where the league's 30 boards have him"><small>League boards</small><strong>${boards}</strong></span>
  </div></section>`;
}

function collegeProfileStrip(profile, scouting = null) {
  // Real college prospects: where he ranks and what the scouts say. The rates are the season panel's Advanced tab.
  const facts = [scouting?.rank_label, profile.conference, profile.class_year, profile.role, profile.recruit_rating != null ? `Recruit ${draftMetric(profile.recruit_rating)}` : ""].filter(Boolean).join(" · ");
  return `<section class="approved-card-panel approved-season-line college-profile-line"><header><span>Scouting Report</span><span title="${escapeAttr(scouting?.rank_hint || "")}">${escapeHtml(facts)}</span></header>${scoutingNotesMarkup(scouting)}</section>`;
}

// `advanced` is a college prospect's rate stats ({stats, stats_note}); they get their own tab beside the per-game line.
function playerSeasonStrip(season, career = [], advanced = null) {
  season = career.find(row => row.season === season.season) || season;
  const fields=[['GP/All',`${season.games ?? 0}/${season.team_games ?? '—'}`,'Games played / team games played'],['MPG',season.mpg],['PTS',season.ppg],['REB',season.rpg],['AST',season.apg],...(season.screen_assists_per_game!=null?[['SAST',season.screen_assists_per_game,"Screen assists per game: screens that directly led to a teammate's basket"]]:[]),['STL',season.spg],['BLK',season.bpg],['TO',season.topg],['FGA',season.fga_per_game],['FG%',season.fg_pct,'Field-goal percentage'],['3PM',season.fg3m_per_game],['3PA',season.fg3a_per_game],['3P%',season.fg3_pct,'Three-point percentage'],['FTA',season.fta_per_game],['FT%',season.ft_pct,'Free-throw percentage']];
  const rates = advanced?.stats?.length ? advanced.stats : null;
  const shown = rates && typeof state !== "undefined" && state.playerSeasonView === "advanced" ? "advanced" : "game";
  const rows = career.length ? career : [season];
  const name = row => `${playerSeasonTeamLogos(row)}<span>${escapeHtml(row.season || 'Current season')}</span>`;
  // A prospect with one college season: its name, with nothing to open.
  const picker = rows.length < 2 && season.college_team ? `<span class="player-career-single">${name(season)}</span>`
    : `<details class="player-career-picker"><summary aria-label="Select player career season">${name(season)}<span aria-hidden="true">▾</span></summary><div class="player-career-menu" aria-label="Career seasons">${rows.map(row=>`<button type="button" data-player-career-season="${escapeAttr(row.season || '')}" aria-pressed="${row.season===season.season}">${name(row)}</button>`).join('')}</div></details>`;
  const tabs = rates ? `<div class="season-view-tabs" role="tablist">${[["game", "Per game"], ["advanced", "Advanced"]].map(([id, label]) => `<button type="button" role="tab" data-season-view="${id}" aria-selected="${id === shown}">${label}</button>`).join("")}</div>` : "";
  const cell = (label, value, hint) => `<span title="${escapeAttr(hint)}"><small>${escapeHtml(label)}</small><strong>${escapeHtml(typeof value==='string'?value:value==null?'—':draftMetric(value))}</strong></span>`;
  const table = (view, count, cells, title = "") => `<div data-season-table="${view}" style="--season-field-count:${count}"${title ? ` title="${escapeAttr(title)}"` : ""}${view === shown ? "" : " hidden"}>${cells}</div>`;
  const extra = advanced ? ` data-player-advanced="${escapeAttr(JSON.stringify(advanced))}"` : "";
  return `<section class="approved-card-panel approved-season-line" data-player-career-options="${escapeAttr(JSON.stringify(rows))}"${extra}><header><span>${season.college_team ? "College Season" : "Season"}</span>${tabs}${picker}</header>${table("game", fields.length, fields.map(([label,value,hint])=>cell(label, value, hint || `${label} per game`)).join(''))}${rates ? table("advanced", rates.length, rates.map(([label, value, hint]) => cell(label, value, hint || label)).join(""), advanced.stats_note) : ""}</section>`;
}

function playerCardGroupedRatings(ratings, detail, profiles = {}) {
  const groups = playerCardRatingGroups(ratings, false, detail.is_prospect);
  const interior = groups.find(group => group.label === "Interior & Rebounding");
  const columns = interior ? [
    [groups.find(group => group.label === "Offense")],
    [groups.find(group => group.label === "Defense")],
    [interior, groups.find(group => group.label === "Mind, Body & Coach")],
  ] : [
    [groups.find(group => group.label === "Offense")],
    [groups.find(group => group.label === "Defense")],
    [groups.find(group => group.label === "Rebounding"), groups.find(group => group.label === "Mental and Physical"), groups.find(group => group.label === "Coach Perspective")],
  ];
  const categoryArt = {Offense: "shooting", Rebounding: "rebounding", "Interior & Rebounding": "rebounding", Defense: "defense", "Mental and Physical": "mentality", "Coach Perspective": "coach"};
  const headingArt = label => label === "Mind, Body & Coach"
    ? gameArtwork("mentality", "rating-category-art") + gameArtwork("coach", "rating-category-art")
    : gameArtwork(categoryArt[label], "rating-category-art");
  return `<div class="approved-rating-groups">${columns.map(column => `<div class="approved-rating-column">${column.filter(Boolean).map(group => `<section class="${profiles[group.label] ? 'rating-group-with-radar' : ''}" style="--rating-rows:${group.rows.length}"><h4 class="illustrated-rating-heading"><span>${escapeHtml(group.label)}</span>${headingArt(group.label)}</h4>${profiles[group.label] || ''}<div class="approved-rating-rail">${group.rows.map(([label, value, key]) => playerCardRatingBar(label, value, key, detail)).join("")}</div></section>`).join("")}</div>`).join("")}</div>`;
}

// The card's seasons as a roster row (salary_by_year, option_by_year), for the shared contract helpers.
function playerCardContractRow(detail) {
  const seasons = (detail.salary_seasons || []).filter(row => row.salary_millions != null && Number.isFinite(Number(row.salary_millions)));
  return {salary_by_year: Object.fromEntries(seasons.map(row => [row.season, Number(row.salary_millions)])),
    option_by_year: Object.fromEntries(seasons.filter(row => row.option).map(row => [row.season, row.option])),
    deal_starts: detail.deal_starts || []};
}

function approvedCapShareChart(detail, options = {}) {
  const years = (detail.salary_seasons || []).slice(0, 4);
  while (years.length < 4) years.push({ season: `Year ${years.length + 1}`, salary_millions: null });
  const playerId=String(detail.player?.id||detail.player_id||'player-focus');
  const salaryByYear=Object.fromEntries(years.map(row=>[row.season,Number(row.salary_millions||0)]));
  const optionByYear=Object.fromEntries(years.filter(row=>row.option).map(row=>[row.season,row.option]));
  return salaryHorizonChart({seasons:years.map(row=>row.season),rows:[{id:playerId,salary_by_year:salaryByYear,option_by_year:optionByYear}],capByYear:detail.cap_by_year||{},highlightPlayerId:playerId,offer:Boolean(options.offer),className:'approved-cap-share'});
}

function approvedSalaryLedger(detail) {
  const rows = [...(detail.salary_seasons || [])].slice(0, 6);
  while (rows.length < 6) rows.push({ season: `Year ${rows.length + 1}`, salary_millions: null });
  // An option year's salary in its option colour, with whose choice it is on hover (user, 2026-12-06).
  const amount = (row) => {
    if (!Number(row.salary_millions || 0)) return "—";
    const option = row.option ? contractOptionFor({option_by_year: {[row.season]: row.option}}, row.season) : null;
    return option ? `<span class="asset-contract-option is-${option.who}-option" title="${escapeAttr(contractOptionMeaning(option, row.salary_millions))}">${money(row.salary_millions)}</span>` : money(row.salary_millions);
  };
  return `<div class="approved-salary-ledger">${rows.map((row) => `<div><span>${escapeHtml(shortSeasonLabel(row.season))}</span><strong>${amount(row)}</strong></div>`).join("")}</div>`;
}

function approvedRecentGames(detail) {
  const rows = [...(detail.recent_games || [])].slice(-5).reverse();
  while (rows.length < 5) rows.push(null);
  return `<div class="approved-recent-games">${rows.map(row => {
    if (!row) return `<div class="is-empty"><span>—</span><span class="approved-recent-opponent">—</span><strong>—</strong><span>—</span><span>—</span><em>—</em></div>`;
    const opponent = row.opponent_abbrev || "";
    const logo = teamLogoSrc(opponent);
    return `<div><span>${escapeHtml(String(row.date || "").slice(5))}</span><span class="approved-recent-opponent" title="${escapeAttr(opponent || 'Opponent unavailable')}">${logo ? `<img src="${escapeAttr(logo)}" alt="${escapeAttr(opponent)} logo" decoding="async">` : "—"}</span><strong>${escapeHtml(row.points ?? 0)} PTS</strong><span>${escapeHtml(row.rebounds ?? 0)} REB</span><span>${escapeHtml(row.assists ?? 0)} AST</span><em>${draftMetric(row.game_score)} GS</em></div>`;
  }).join("")}</div>`;
}

function approvedGameScoreChart(detail) {
  const rows = (detail.recent_games || []).filter(row=>Number(row.minutes || 0)>0);
  const gamesPlayed = Math.max(0, Number(detail.season?.games ?? rows.length) || 0);
  const points = (gamesPlayed ? rows.slice(-Math.min(15, gamesPlayed)) : []).map(row => ({label:String(row.date || "").slice(5), value:Number(row.game_score || 0)}));

  return `<div class="approved-game-score-chart" data-game-score-points="${escapeAttr(JSON.stringify(points))}">${playerGameScoreSvg(points, 420, 220)}</div>`;
}

function playerGameScoreSvg(points, width, height) {
  const left = 28, right = width - 7, top = 7, bottom = height - 42;
  const plotWidth = right - left, plotHeight = bottom - top;
  const min = -5, max = 60;
  const xFor = index => left + index / 14 * plotWidth;
  const yFor = value => top + (max - clampNumber(value, min, max)) / (max - min) * plotHeight;
  const plottedY = value => yFor(value);
  // One column per game; five-point score intervals keep the cells readable.
  const columns = 14;
  const gridRows = (max - min) / 2.5;
  const labelStep = 2;
  const verticalGrid = Array.from({length:columns + 1}, (_, index) => {
    const x = left + index / columns * plotWidth;
    return `<line class="grid vertical" x1="${x}" y1="${top}" x2="${x}" y2="${bottom}"></line>`;
  }).join("");
  const horizontalGrid = Array.from({length:gridRows + 1}, (_, index) => {
    const y = top + index / gridRows * plotHeight;
    const value = max - index / gridRows * (max - min);
    const labeled = index === 0 || index === gridRows || index % labelStep === 0;
    return `<line class="grid horizontal" x1="${left}" y1="${y}" x2="${right}" y2="${y}"></line>${labeled ? `<line class="axis-notch" x1="${left - 3}" y1="${y}" x2="${left}" y2="${y}"></line><text class="axis-label" x="${left - 5}" y="${y}">${value.toFixed(0)}</text>` : ""}`;
  }).join("");
  const dates = points.map((point,index) => `<line class="axis-notch" x1="${xFor(index)}" y1="${bottom}" x2="${xFor(index)}" y2="${bottom + 3}"></line><text class="axis-label x-label" transform="translate(${xFor(index)},${bottom + 8}) rotate(-60)">${escapeHtml(point.label)}</text>`).join("");
  const mean = points.length ? points.reduce((sum,point)=>sum+point.value,0)/points.length : 0;
  const tone = mean > .15 ? "positive" : mean < -.15 ? "negative" : "neutral";
  return `<svg class="player-game-score-chart season-efficiency-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Game score over the last 15 games on a shared league-wide scale from minus 5 to 60">${verticalGrid}${horizontalGrid}${dates}<line class="zero" x1="${left}" y1="${yFor(0)}" x2="${right}" y2="${yFor(0)}"></line><polyline class="net ${tone}" points="${points.map((point,index) => `${xFor(index)},${plottedY(point.value)}`).join(" ")}"><title>${escapeHtml(points.length ? `Game score from ${points[0].label} to ${points.at(-1).label}` : "No game-score history yet")}</title></polyline>${points.map((point,index) => `<circle class="chart-node ${tone}" cx="${xFor(index)}" cy="${plottedY(point.value)}" r="1.8"><title>${escapeHtml(point.label)}: ${point.value.toFixed(1)}</title></circle>`).join("")}</svg>`;
}

let playerGameScoreResizeObserver, playerGameScoreFrame = 0;
function wirePlayerGameScoreCharts() {
  playerGameScoreResizeObserver?.disconnect();
  cancelAnimationFrame(playerGameScoreFrame);
  const charts = [...document.querySelectorAll('[data-game-score-points]')];
  if (!charts.length) return;
  const redraw = () => {
    for (const chart of charts) {
      if (!chart.isConnected) continue;
      const svg = chart.querySelector('svg');
      if (!svg || svg.clientWidth < 40 || svg.clientHeight < 50) continue;
      const signature = `${svg.clientWidth},${svg.clientHeight}`;
      if (chart.dataset.chartSize === signature) continue;
      chart.dataset.chartSize = signature;
      chart.innerHTML = playerGameScoreSvg(JSON.parse(chart.dataset.gameScorePoints), svg.clientWidth, svg.clientHeight);
    }
  };
  const schedule = () => { cancelAnimationFrame(playerGameScoreFrame); playerGameScoreFrame = requestAnimationFrame(redraw); };
  playerGameScoreResizeObserver = new ResizeObserver(schedule);
  charts.forEach(chart => playerGameScoreResizeObserver.observe(chart));
  schedule();
}

// New "Ratings & Profiles" page for inputs-model universes (payload key inputs_profile).
const PC4_SEG = ["--pc4-seg1", "--pc4-seg2", "--pc4-seg3", "--pc4-seg4", "--pc4-seg5"];
const PC4_TIER = { core_rotation: "Core rotation", rotation: "Rotation player", deep_rotation: "Deep rotation", fringe: "Fringe roster spot", development_priority: "Development player" };
const pc4Pct = value => `${Math.round(value * 100)}%`;
const pc4Pretty = key => String(key).replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
const pc4Evidence = row => row.evidence === "player" ? "Based on this player's stats" : "Estimate from similar players";
const pc4FtIn = inches => `${Math.floor(inches / 12)}'${Math.round(inches % 12)}"`;

function pc4Track(fill, prior, avg, band, tall) {
  const lo = band ? clampNumber(band[0], 0, 100) : 0, hi = band ? clampNumber(band[1], 0, 100) : 0;
  const bandHtml = band ? `<i class="pc4-band" style="left:${lo}%;width:${Math.max(0.5, hi - lo)}%"></i>` : "";
  const avgHtml = avg == null ? "" : `<i class="pc4-avg" style="left:${clampNumber(avg, 0, 100)}%"></i>`;
  // Round 6: every bar carries his dot, and nothing is drawn as "estimated".
  void prior;
  const dot = `<i class="pc4-rg-dot" style="left:${clampNumber(fill, 0, 100)}%;--dot:${typeof ratingInkColor === "function" ? ratingInkColor(clampNumber(fill, 0, 100)) : "#3f7fc1"}"></i>`;
  return `<div class="pc4-track has-dot${tall ? " tall" : ""}">${bandHtml}<i class="pc4-fill" style="width:${clampNumber(fill, 0, 100)}%"></i>${avgHtml}${dot}</div>`;
}

// Round 4: every rating as a range bar, like Four Factors. Each row's axis runs from the league's lowest to its
// highest (so every row's range is the same width), the whisker is that full range, the box the middle half, the
// tick the median; the small mark is the position average and the dot is this player (round 6: always solid; once hollow when estimated from
// similar players), coloured by his league percentile. The faint strip around the dot is his likely range.
function pc4RangeTrack(row, value = row.value, avg = row.pos_avg, band = row.interval) {
  const league = row.league;
  if (!Array.isArray(league) || league.length < 5 || !Number.isFinite(Number(value))) return null;
  let lo = Math.min(Number(league[0]), Number(value)), hi = Math.max(Number(league[4]), Number(value));
  if (!(hi > lo)) hi = lo + 1;
  const pad = (hi - lo) * .04; lo -= pad; hi += pad;
  const at = (x) => clampNumber((Number(x) - lo) / (hi - lo) * 100, 0, 100).toFixed(2);
  const [min, q1, median, q3, max] = league.map(Number);
  const pct = Number.isFinite(Number(row.pct)) ? Number(row.pct) : 50;
  const color = typeof ratingInkColor === "function" ? ratingInkColor(pct) : "#3f7fc1";
  const bandHtml = Array.isArray(band) && band.length === 2 && Number.isFinite(Number(band[0]))
    ? `<i class="pc4-rg-band" style="left:${at(Math.max(lo, band[0]))}%;width:${Math.max(0.6, at(Math.min(hi, band[1])) - at(Math.max(lo, band[0]))).toFixed(2)}%;background:${color}"></i>` : "";
  const avgHtml = avg == null || !Number.isFinite(Number(avg)) ? "" : `<i class="pc4-rg-avg" style="left:${at(avg)}%"></i>`;
  // The row's id and the axis ends let the card's comparison place the other player's diamond (card-versus.js).
  return `<div class="pc4-rg" role="img" aria-label="${escapeAttr(`${row.name}: league percentile ${Math.round(pct)}`)}"${row.id ? ` data-pc4-id="${escapeAttr(row.id)}" data-lo="${lo.toFixed(4)}" data-hi="${hi.toFixed(4)}"` : ""}><i class="pc4-rg-whisker" style="left:${at(min)}%;width:${(at(max) - at(min)).toFixed(2)}%"></i><i class="pc4-rg-box" style="left:${at(q1)}%;width:${Math.max(0.6, at(q3) - at(q1)).toFixed(2)}%"></i><i class="pc4-rg-median" style="left:${at(median)}%"></i>${bandHtml}${avgHtml}<i class="pc4-rg-dot" style="left:${at(value)}%;--dot:${color}"></i></div>`;
}

function pc4Range(row) {
  if (!row.interval) return "";
  const [lo, hi] = row.interval;
  return ` | likely range ${row.kind === "propensity" ? `${pc4Pct(lo)}-${pc4Pct(hi)}` : `${Math.round(lo)}-${Math.round(hi)}`}`;
}

function pc4Tip(row, valueText) {
  const pct = row.pct != null ? ` | league percentile ${Math.round(row.pct)}` : "";
  return escapeAttr(`${row.name} · ${valueText}${pc4Range(row)}${pct}`);
}

function pc4GradeRow(row) {
  const value = Math.round(row.value);
  return `<div class="pc4-r" title="${pc4Tip(row, value)}"><span class="pc4-l">${escapeHtml(row.name)}</span>${pc4RangeTrack(row) || pc4Track(row.value, row.evidence === "prior", row.pos_avg, row.interval)}<strong${typeof ratingInkColor === "function" ? ` style="color:${ratingInkColor(Number(row.pct ?? 50))}"` : ""}>${value}</strong></div>`;
}

function pc4PassingRows(pairs) {
  const cell = row => `${pc4RangeTrack(row) || pc4Track(row.value, row.evidence === "prior", row.pos_avg, row.interval)}<strong title="${pc4Tip(row, Math.round(row.value))}"${typeof ratingInkColor === "function" ? ` style="color:${ratingInkColor(Number(row.pct ?? 50))}"` : ""}>${Math.round(row.value)}</strong>`;
  return `<div class="pc4-pass-head"><span></span><b>Read</b><span></span><b>Delivery</b><span></span></div>`
    + pairs.map(pair => `<div class="pc4-r pass" title="${escapeAttr(pair.name)}"><span class="pc4-l">${escapeHtml(pair.name)}</span>${cell(pair.read)}${cell(pair.delivery)}</div>`).join("");
}

function pc4MeasureText(row, coach) {
  const cm = row.value, inch = cm / 2.54;
  if (row.id === "P04") return `${Math.round(coach.weight_lbs || cm * 2.2046)} lb <small>${Math.round(cm)} kg</small>`;
  if (row.id === "P10") return `${Math.round(inch)} in <small>${Math.round(cm)} cm</small>`;
  return `${pc4FtIn(inch)} <small>${Math.round(cm)} cm</small>`;
}

function pc4MeasureRow(row, coach) {
  return `<div class="pc4-r measure" title="${pc4Tip(row, `${Number(row.value).toFixed(1)} ${row.unit || ""}`)}"><span class="pc4-l">${escapeHtml(row.name)}</span>${pc4RangeTrack(row) || pc4Track(row.pct, row.evidence === "prior", row.pos_avg_pct, row.interval_pct)}<strong>${pc4MeasureText(row, coach)}</strong></div>`;
}

function pc4PropensityRow(row) {
  const band = row.interval ? row.interval.map(x => x * 100) : null;
  return `<div class="pc4-r" title="${pc4Tip(row, pc4Pct(row.value))}"><span class="pc4-l">${escapeHtml(row.name)}</span>${pc4RangeTrack(row) || pc4Track(row.value * 100, row.evidence === "prior", row.pos_avg * 100, band)}<strong>${pc4Pct(row.value)}</strong></div>`;
}

function pc4DistributionRow(row) {
  const keys = (row.outcomes && row.outcomes.length ? row.outcomes : Object.keys(row.value)).filter(key => key in row.value);
  const segments = keys.map((key, index) => {
    const range = row.intervals && row.intervals[key] ? ` (range ${pc4Pct(row.intervals[key][0])}-${pc4Pct(row.intervals[key][1])})` : "";
    const avg = row.pos_avg && row.pos_avg[key] != null ? `, position average ${pc4Pct(row.pos_avg[key])}` : "";
    return `<i style="width:${row.value[key] * 100}%;background:var(${PC4_SEG[index % 5]})" title="${escapeAttr(`${pc4Pretty(key)} ${pc4Pct(row.value[key])}${range}${avg}`)}"></i>`;
  }).join("");
  const legend = keys.map((key, index) => `<span><em style="background:var(${PC4_SEG[index % 5]})"></em>${escapeHtml(pc4Pretty(key))} <b>${pc4Pct(row.value[key])}</b></span>`).join("");
  const prior = row.evidence === "prior";
  void prior;
  return `<div class="pc4-dist" title="${escapeAttr(row.name)}"${row.id ? ` data-pc4-id="${escapeAttr(row.id)}"` : ""}><div class="pc4-t">${escapeHtml(row.name)}</div><div class="pc4-stackbar">${segments}</div><div class="pc4-dleg">${legend}</div></div>`;
}

function pc4Entry(row, coach) {
  if (row.kind === "measure") return pc4MeasureRow(row, coach);
  if (row.kind === "propensity") return pc4PropensityRow(row);
  if (row.kind === "distribution") return pc4DistributionRow(row);
  return pc4GradeRow(row);
}

// CARD-SMALL-1203: each category (Shooting, Finishing, ...) is a dropdown: its header is a button that folds its
// ratings away. Every rating stays in the page, folded or not. Which are folded is remembered for the session
// (state.pc4Closed, by category name). The number beside a category name is the game's own rating of that name
// (the one tables and the AI use), shown only where the game has one under the same name; other categories show
// the name alone, never an average made up for the page.
const PC4_GROUP_RATING = { "Shooting": "shooting", "Creation & handle": "creation", "Passing": "passing", "Defense": "defense", "Rebounding": "rebounding" };
// app.js's `state` is a top-level const (a shared global name, not a property of globalThis); bare-vm tests lack it.
const pc4IsClosed = name => ((typeof state !== "undefined" ? state : globalThis.state)?.pc4Closed || []).includes(name);
function pc4GroupHead(group, ratings = {}) {
  const key = PC4_GROUP_RATING[group.name], raw = key ? Number(ratings?.[key]) : NaN;
  const value = key && Number.isFinite(raw) ? `<strong class="pc4-gv"${typeof ratingInkColor === "function" ? ` style="color:${ratingInkColor(Math.max(0, Math.min(100, raw)))}"` : ""} title="${escapeAttr(`${group.name} rating ${raw.toFixed(1)}`)}">${Math.round(raw)}</strong>` : "";
  return `<h4 class="pc4-gh" role="button" tabindex="0" data-pc4-group="${escapeAttr(group.name)}" aria-expanded="${!pc4IsClosed(group.name)}"><span class="pc4-gn">${escapeHtml(group.name)}</span>${value}<svg class="pc4-gc" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5l3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></h4>`;
}
function pc4Group(group, coach, ratings = {}) {
  // A prospect's group his scouts have not read yet arrives with nothing in it.
  const rows = group.locked ? `<p class="pc4-locked">Unlock through scouting</p>`
    : group.pairs ? pc4PassingRows(group.pairs) : group.entries.map(row => pc4Entry(row, coach)).join("");
  // Round 6: no counts or captions ("how often", "each bar adds to 100%") beside group headers.
  return `<div class="pc4-group${pc4IsClosed(group.name) ? " is-closed" : ""}">${pc4GroupHead(group, ratings)}${rows}</div>`;
}

function pc4LayerHeader(index, layer) {
  // Round 5: the layer's explanation is hover info (an "i" mark), not a line of text under the header.
  // Round 6: ratings read as definite: no numbering, no "N of M from player data" count (the engine still knows
  // which values are estimates; the card doesn't show it).
  void index;
  return `<header><h2>${escapeHtml(layer.title)}<i class="pc4-info" tabindex="0" title="${escapeAttr(layer.subtitle || "")}" aria-label="${escapeAttr(layer.subtitle || "")}">i</i></h2></header>`;
}

function pc4CoachLayer(profile) {
  const coach = profile.coach || {};
  const minutes = Number(coach.minutes_projection);
  const tags = [coach.primary_off_role || "None", coach.secondary_off_role].filter(Boolean).map(role => `<span class="pc4-tag">${escapeHtml(role)}</span>`).join("");
  const defRole = coach.primary_def_role === "Hidden" ? "Not yet revealed" : coach.primary_def_role || "None";
  const minutesRow = coach.availability_note && !(minutes > 0)
    ? `<strong>${escapeHtml(coach.availability_note)}</strong>`
    : Number.isFinite(minutes)
    ? `<div class="pc4-minbar"><div class="pc4-track tall"><i class="pc4-fill" style="width:${clampNumber(minutes / 40 * 100, 0, 100)}%"></i></div><strong>${minutes.toFixed(1)} per game</strong></div>`
    : "<strong>—</strong>";
  return `<section class="pc4-layer pc4-coach"><header><h2>Coach Usage &amp; Deployment<i class="pc4-info" tabindex="0" title="Decided by the coach, not player talent. Changes with team, lineup and game. You set rough minutes for your own team; the coach adjusts game by game (foul trouble, fatigue, hot hands, blowouts, matchups)." aria-label="Decided by the coach, not player talent. Changes with team, lineup and game.">i</i></h2></header>
    <div class="pc4-body">
      <div class="pc4-kv"><span>Position</span><strong>${escapeHtml(coach.position || "—")}</strong></div>
      <div class="pc4-kv"><span>Offensive role</span><strong>${tags}</strong></div>
      <div class="pc4-kv"><span>Defensive role</span><strong><span class="pc4-tag">${escapeHtml(defRole)}</span></strong></div>
      <div class="pc4-kv"><span>Projected minutes</span>${minutesRow}</div>
      <div class="pc4-kv"><span>Usage share</span><strong class="pc4-ph">Set by the coach during games</strong></div>
      <div class="pc4-kv"><span>Rotation spot</span><strong>${escapeHtml(PC4_TIER[coach.rotation_priority] || coach.rotation_priority || "—")}</strong></div>
    </div></section>`;
}

// The ratings page is four sub-pages, one tab each, so every bar can be long and readable (user, 2026-12-01):
// Offense, Defense, Physical (with the coach's usage) and Tendencies. All four are in the page and the chosen one
// shows; the choice is remembered (state.pc4Page) across players.
const PC4_PAGES = [["offense", "Offense"], ["defense", "Defense"], ["physical", "Physical"], ["tendencies", "Tendencies"]];
function inputsProfilePage(profile, chosen = (typeof state !== "undefined" ? state : globalThis.state)?.pc4Page, ratings = {}) {
  const coach = profile.coach || {};
  const [technique, physical, tendencies] = profile.layers;
  const page = PC4_PAGES.some(([key]) => key === chosen) ? chosen : "offense";
  const named = name => technique.groups.find(group => group.name === name);
  const some = names => names.map(named).filter(Boolean).map(group => pc4Group(group, coach, ratings)).join("");
  const known = ["Shooting", "Finishing", "Creation & handle", "Post", "Off-ball & screens", "Passing", "Defense", "Rebounding"];
  // A group the engine adds later still shows: unknown offense-side groups go with Offense, the rest with Defense.
  const extra = technique.groups.filter(group => !known.includes(group.name) && !group.pairs);
  const passing = technique.groups.filter(group => group.pairs).map(group => {
    if (group.locked) return pc4Group(group, coach, ratings);
    const per = Math.ceil(group.pairs.length / 2);
    const chunks = [0, 1].map(index => group.pairs.slice(index * per, index * per + per)).filter(chunk => chunk.length);
    return `<div class="pc4-group is-pairs${pc4IsClosed(group.name) ? " is-closed" : ""}">${pc4GroupHead(group, ratings)}<div class="pc4-pass-cols">${chunks.map(chunk => `<div>${pc4PassingRows(chunk)}</div>`).join("")}</div></div>`;
  }).join("");
  const tip = layer => escapeAttr(layer?.subtitle || "");
  const tabTip = layer => escapeAttr([layer?.title, layer?.subtitle].filter(Boolean).join(": "));
  const tabs = PC4_PAGES.map(([key, label]) => {
    const layer = key === "physical" ? physical : key === "tendencies" ? tendencies : technique;
    return `<button type="button" role="tab" data-pc4-tab="${key}" aria-selected="${key === page}" title="${tabTip(layer)}"><span class="pages-tab-text" data-text="${label}">${label}</span></button>`;
  }).join("");
  const sub = (key, inner) => `<section class="pc4-sub-page pc4-sub-${key}" data-pc4-page="${key}" role="tabpanel"${key === page ? "" : " hidden"}>${inner}</section>`;
  return `<div class="pc4" data-inputs-profile data-pc4-subpages>
    <div class="pc4-topbar">
      <div class="pc4-tabs" role="tablist" aria-label="Ratings pages">${tabs}</div>
      <div class="pc4-legend pc4-legend-range">
        <span><i class="pc4-key whisker"></i>League range</span>
        <span><i class="pc4-key box"></i>Middle half</span>
        <span><i class="pc4-key median"></i>Median</span>
        <span><i class="pc4-key avg"></i>${escapeHtml(profile.position || "Position")} average</span>
        <span><i class="pc4-key dot"></i>Him</span>
      </div>
    </div>
    <div class="pc4-pages">
      ${sub("offense", `<div class="pc4-grid"><div>${some(["Shooting", "Finishing"])}</div><div>${some(["Creation & handle", "Post", "Off-ball & screens"])}${extra.map(group => pc4Group(group, coach, ratings)).join("")}</div></div>${passing ? `<div class="pc4-pass-band">${passing}</div>` : ""}`)}
      ${sub("defense", `<div class="pc4-grid"><div>${some(["Defense"])}</div><div>${some(["Rebounding"])}</div></div>`)}
      ${sub("physical", `<div class="pc4-grid"><section class="pc4-layer"><header><h2>${escapeHtml(physical.title)}<i class="pc4-info" tabindex="0" title="${tip(physical)}" aria-label="${tip(physical)}">i</i></h2></header><div class="pc4-body">${physical.groups.map(group => pc4Group({ ...group, note: "" }, coach).replace(/<h4 class="pc4-gh".*?<\/h4>/, "")).join("")}</div></section>${profile.prospect ? "" : pc4CoachLayer(profile)}</div>`)}
      ${sub("tendencies", `<div class="pc4-grid pc4-tend">${tendencies.groups.map(group => pc4Group(group, coach, ratings)).join("")}</div>`)}
    </div></div>`;
}

// The card's own first page (talks, an option, a signing) and a prospect's college page, built exactly as below, handed to
// the new layout (player-strip.js).
function playerStripBody(detail, options, {extension, signing, talksReal, optionItem, ratings}) {
  // Those older pages come wrapped in their own page section; the strip has one already.
  const inner = markup => String(markup || "").replace(/^\s*<section[^>]*>/, "").replace(/<\/section>\s*$/, "");
  const first = extension ? { kind: "extension", title: "Contract Extension", markup: inner(extensionNegotiationPage(extension.room, extension.selectedPlayerId, extension.response, detail, extension.draft)) }
    : talksReal ? { kind: "talks", title: "Contract talks", markup: globalThis.ContractTalks.pageMarkup(detail, { real: true, signing: options.signing }) }
    : optionItem ? { kind: "talks player-card-page--option", title: globalThis.OptionPage.label(optionItem), markup: globalThis.OptionPage.pageMarkup(detail, optionItem) }
    : signing ? { kind: "extension player-card-page--signing", title: freeAgencySigningTitle(signing.player, signing.room), markup: inner(freeAgencySigningPage(signing.room, signing.player)) } : null;
  const college = !detail.is_prospect ? "" : [
    detail.scouting_profile && !detail.college_profile && !detail.scouting_profile.generated ? scoutingProfileStrip(detail.scouting_profile) : playerSeasonStrip(detail.season || {}, detail.career_seasons || [], detail.college_profile),
    detail.college_profile ? collegeProfileStrip(detail.college_profile, detail.scouting_profile) : detail.scouting_profile?.generated ? scoutingProfileStrip(detail.scouting_profile) : "",
    prospectOutlookStrip(detail.board_outlook), globalThis.ProspectComps?.playsLike?.(detail) || ""].join("");
  return globalThis.PlayerStrip.body(detail, { options, ratings, first, college });
}

function approvedPlayerCardBody(detail, options = {}) {
  // Contract talks (real mode) takes the extension tab's place as a player's first tab (contract-talks.js).
  const talksReal = Boolean(globalThis.ContractTalks?.realFor?.(detail, options));
  const extension = talksReal ? null : options.extension || null;
  const signing = options.signing || null;
  // A pending rookie-scale or team option on your own player gets a first tab built like the contract talks (option-page.js).
  const optionItem = talksReal || extension || signing ? null : globalThis.OptionPage?.itemFor?.(detail) || null;
  const pageOffset = extension || signing || talksReal || optionItem ? 1 : 0;
  const ratings = detail.ratings || options.ratings || {};
  // On a page: the bar that never moves over one free sideways strip (player-strip.js; Palate, Dec 2026).
  if (globalThis.PlayerStrip?.on?.(detail)) return playerStripBody(detail, options, {extension, signing, talksReal, optionItem, ratings});
  const season = detail.season || {};
  const offenseAxes = [["Shooting", ratings.shooting], ["Spacing", ratings.spacing], ["Creation", ratings.creation], ["Passing", ratings.passing], ["Rim pressure", ratings.rim_pressure], ["Portability", ratings.portability]].filter(([, value]) => detail.is_prospect || value != null);
  const defenseAxes = [["Defense", ratings.defense], ["Effort", ratings.def_effort], ["Navigation", ratings.screen_nav], ["Rim protect", ratings.rim_deterrence], ["Rebound", ratings.rebounding], ["Athleticism", ratings.athleticism]].filter(([, value]) => detail.is_prospect || value != null);
  const radar = (title, axes, tone) => {
    if (detail.is_prospect && axes.some(([,value]) => value == null)) return `<div class="player-rating-radar prospect-radar-placeholder" role="img" aria-label="${escapeAttr(title)} locked until its ratings are scouted">${prospectLockIcon()}<span>Profile locked</span><small>Scout all profile ratings to unlock</small></div>`;
    return axes.length >= 3 ? fantasyPlayerRadar(title, axes, `${tone} player-rating-radar`, false) : `<div class="player-page-empty">${escapeHtml(title)} profile unavailable.</div>`;
  };
  // On a page (not the small floating card) a contracted player's first tab is his career (player-career.js; user,
  // 2026-11-27) and the heat maps are a tab of their own. Prospects keep their college page.
  const careerFirst = !detail.is_prospect && Boolean(globalThis.CardPages?.enabled?.()) && Boolean(globalThis.PlayerCareer);
  // A prospect's page splits the same way: with the maps under the college tables they were drawn over each other.
  const prospectCourt = Boolean(detail.is_prospect) && Boolean(globalThis.CardPages?.enabled?.());
  const careerShift = careerFirst || prospectCourt ? 1 : 0;
  const court = `<section class="approved-card-panel approved-player-spatial player-overview-court">${spatialHeatmapMarkup(detail.spatial_profile, { compact: true })}</section>`;
  return `<div class="approved-player-card approved-player-pages${detail.is_prospect ? " approved-prospect-pages" : ""}" data-player-pages>
    <div class="player-page-bar"><span data-player-page-title>${extension ? "Contract Extension" : signing ? freeAgencySigningTitle(signing.player, signing.room) : detail.is_prospect ? "College Season & Games" : "Season, Games & Contract"}</span><div class="player-page-nav"><button type="button" class="ui-command" data-player-page-step="-1" aria-label="Previous player card page" title="Previous page">‹</button><button type="button" class="ui-command" data-player-page-step="1" aria-label="Next player card page" title="Next page">›</button><span data-player-page-count aria-live="polite" aria-atomic="true">1/${(extension || talksReal || optionItem ? 1 : 0) + 2 + (detail.is_prospect ? 0 : 1) + careerShift + (careerFirst && globalThis.RosterFit ? 1 : 0)}</span></div></div>
    <section class="approved-player-identity player-page-identity"><div class="approved-player-profile-head"><span class="profile-headshot-wrap">${playerHeadshotMarkup(detail, "approved-profile-headshot")}${detail.team?.abbrev && typeof teamLogoSrc === "function" && teamLogoSrc(detail.team.abbrev) ? `<img class="profile-team-badge"${globalThis.teamPageAttr?.(detail.team.abbrev) ?? ""} src="${escapeAttr(teamLogoSrc(detail.team.abbrev))}" alt="${escapeAttr(detail.team.name || detail.team.abbrev)}" title="${escapeAttr(detail.team.name || detail.team.abbrev)}" />` : ""}</span><div class="approved-profile-name"><h3>${escapeHtml(detail.name || options.name || "Player")}</h3>${globalThis.PlayerBanner?.headline?.(detail) || ""}<p>${escapeHtml([detail.position, detail.age != null ? `${detail.age} years` : "", detail.height].filter(Boolean).join(" · "))}${globalThis.playerTiesMarkup?.(detail.ties) || ""}${globalThis.ContractTalks?.promiseMark?.(detail.player_id ?? detail.id) || ""}</p><p class="player-draft-details">${escapeHtml(detail.is_prospect ? [detail.college_profile ? detail.source_team : (detail.scouting_profile?.where || detail.source_team), detail.college_profile?.coach ? `Coach ${detail.college_profile.coach}` : "", `${detail.draft_year} draft class`].filter(Boolean).join(" · ") : detail.draft_position ? `${detail.draft_year || 'Draft'} · Pick #${detail.draft_position}` : detail.draft_status==='undrafted' ? `Undrafted${detail.draft_year?` · ${detail.draft_year}`:''}` : detail.draft_year ? `Draft year ${detail.draft_year}` : 'Draft details unavailable')}</p>${detail.mood?.word ? `<p class="player-draft-details player-mood is-${escapeAttr(detail.mood.stage || "content")}">${escapeHtml(detail.mood.reason ? `${detail.mood.word} · ${detail.mood.reason}` : detail.mood.note ? `${detail.mood.word} · ${detail.mood.note}` : `Mood: ${detail.mood.word}`)}</p>` : ""}${scoutCallLine(detail.scout_call)}${globalThis.PlayerFriends?.headLines?.(detail) || ""}${globalThis.PlayerBanner?.injury?.(detail) || ""}${trainingLine(detail.training)}</div>${playerSummaryRatings(detail)}</div>${typeof playerHeaderFacts === "function" ? playerHeaderFacts(detail) : playerCardEvidence(detail)}</section>
    ${extension ? extensionNegotiationPage(extension.room, extension.selectedPlayerId, extension.response, detail, extension.draft) : ""}
    ${talksReal ? `<section class="player-card-page player-card-page--talks" data-player-page="0" data-page-title="Contract talks" aria-label="Contract talks">${globalThis.ContractTalks.pageMarkup(detail, {real: true, signing: options.signing})}</section>` : ""}
    ${optionItem ? `<section class="player-card-page player-card-page--talks player-card-page--option" data-player-page="0" data-page-title="${escapeAttr(globalThis.OptionPage.label(optionItem))}" aria-label="${escapeAttr(globalThis.OptionPage.label(optionItem))} decision">${globalThis.OptionPage.pageMarkup(detail, optionItem)}</section>` : ""}
    ${signing && !talksReal ? freeAgencySigningPage(signing.room, signing.player) : ""}
    ${careerFirst ? `<section class="player-card-page player-card-page--overview player-card-page--career" data-player-page="${pageOffset}" data-page-title="Career, Contract & Outlook" aria-label="Career statistics, contract and outlook"${signing ? " hidden" : ""}>
      ${globalThis.PlayerCareer.page(detail)}
    </section>
    ${/* OFFER-PROTO-1215: what he lets our team do and what we would lose (roster-fit.js), beside his career. */ ""}
    ${globalThis.RosterFit?.pageSection?.(detail) || ""}
    <section class="player-card-page player-card-page--overview player-card-page--hotspots" data-player-page="${pageOffset + 1}" data-page-title="Hotspots" aria-label="Shooting and defense by zone" hidden>
      <section class="approved-card-panel approved-player-spatial player-overview-court">${spatialHeatmapMarkup(detail.spatial_profile, { compact: true })}</section>
    </section>` : `<section class="player-card-page player-card-page--overview" data-player-page="${pageOffset}" data-page-title="${detail.is_prospect ? "College Season & Games" : "Season, Games & Contract"}" aria-label="Season statistics, recent games, game score and contract">
      ${detail.scouting_profile && !detail.college_profile && !detail.scouting_profile.generated ? scoutingProfileStrip(detail.scouting_profile) : playerSeasonStrip(season, detail.career_seasons || [], detail.college_profile)}
      ${detail.college_profile ? collegeProfileStrip(detail.college_profile, detail.scouting_profile) : detail.scouting_profile?.generated ? scoutingProfileStrip(detail.scouting_profile) : ""}
      ${detail.is_prospect ? prospectOutlookStrip(detail.board_outlook) : ""}
      ${globalThis.ProspectComps?.playsLike?.(detail) || ""}
      ${/* Round 10: the heat maps are this page's main display (recent games, the game-score chart and the payroll
          share left the page; the contract is in the header). */ ""}
      ${prospectCourt ? "" : court}
    </section>${prospectCourt ? `<section class="player-card-page player-card-page--overview player-card-page--hotspots" data-player-page="${pageOffset + 1}" data-page-title="Hotspots" aria-label="Shooting and defense by zone" hidden>
      ${court}
    </section>` : ""}`}
    <section class="player-card-page player-card-page--details${detail.inputs_profile ? " player-card-page--layers" : ""}" data-player-page="${pageOffset + 1 + careerShift}" data-page-title="Ratings & Profiles" aria-label="Complete ratings and radar profiles" hidden>
      ${detail.inputs_profile ? inputsProfilePage(detail.inputs_profile, undefined, ratings) : `<div class="approved-player-identity-ratings" aria-label="Complete ratings">${playerCardGroupedRatings(ratings, detail, {
        Offense: radar("Offensive shape", offenseAxes, "offense"),
        Defense: radar("Defense / physical", defenseAxes, "defense")
      })}</div>`}
    </section>
    ${detail.is_prospect ? "" : `<section class="player-card-page player-card-page--health" data-player-page="${pageOffset + 2 + careerShift}" data-page-title="Health & Injury Outlook" aria-label="Injury body map and outlook" hidden>${injuryBodyMapPanel(detail)}</section>`}
    ${globalThis.ContractTalks?.demoEnabled?.() && !detail.is_prospect && !extension && !signing ? `<section class="player-card-page player-card-page--talks" data-player-page="${pageOffset + 3 + careerShift}" data-page-title="Contract talks" aria-label="Contract talks" hidden>${globalThis.ContractTalks.pageMarkup(detail)}</section>` : ""}
    ${(() => {
      // The card's actions sit together at the very bottom right, in the same place on every tab (user, 2026-12-09;
      // UI notes Dec 10: "Talk to him" moved down here beside Compare).
      const talk = detail.mood?.word && detail.mood.stage && (detail.mood.stage !== "content" || detail.mood.can_talk) ? `<button type="button" class="ui-command player-talk-open" data-pt-open="${escapeAttr(detail.player_id ?? detail.id)}">Talk to him</button>` : "";
      // Compare chooses one other player and marks him on this card (card-versus.js; UI notes Dec 10).
      const compare = detail.is_prospect ? "" : `<button type="button" class="ui-command player-compare-open" data-card-versus="${escapeAttr(detail.player_id ?? detail.id)}" title="Show another player's marks on this card">Compare</button>`;
      const actions = `${talk}${compare}${options.actions || ""}`;
      return actions ? `<div class="player-page-foot">${actions}</div>` : "";
    })()}
  </div>`;
}

// Round 13: a click anywhere on a player's row in a board table opens his card (not only on his name).
if (typeof document !== "undefined" && !globalThis.__rowCardClickWired) {
  globalThis.__rowCardClickWired = true;
  document.addEventListener("click", event => {
    const row = event.target.closest?.(".card-board-body tbody tr");
    if (!row || event.target.closest("button, a, input, select, textarea, summary, details, label, [role='button']")) return;
    row.querySelector("[data-fa-player-card], [data-dashboard-player-card]")?.click();
  });
}

function wirePlayerCardPages(card, entry, initialPage = null) {
  const root = card.querySelector('[data-player-pages]');
  if (!root) return;
  const pages = [...root.querySelectorAll('[data-player-page]')];
  if (!pages.length) return;
  if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(root);
  // On a page (UI notes Dec 10 night) the card has no tabs: its pages sit side by side in one strip that scrolls
  // sideways like Home, under the header they share. The small floating card keeps one page at a time.
  const stripMode = Boolean(globalThis.CardPages?.enabled?.());
  let pageStrip = null;
  // The free strip (player-strip.js) moves itself; everything else here serves both layouts.
  let free = null;
  if (stripMode && root.matches?.('.px')) {
    free = globalThis.PlayerStrip?.wire?.(card, root, pages, entry, () => markCurrent()) || null;
  } else if (stripMode) {
    pageStrip = root.querySelector(':scope > .player-page-strip');
    if (!pageStrip) {
      pageStrip = document.createElement('div');
      pageStrip.className = 'player-page-strip';
      pages[0].before(pageStrip);
      pages.forEach(page => pageStrip.append(page));
    }
    root.classList.add('is-page-strip');
  }
  const markCurrent = () => {
    pages.forEach((page, pageIndex) => page.classList?.toggle('is-current', pageIndex === entry.page));
    root.dataset.page = String(entry.page);
    const title = root.querySelector('[data-player-page-title]'), count = root.querySelector('[data-player-page-count]');
    if (title) title.textContent = pages[entry.page].dataset.pageTitle;
    if (count) count.textContent = `${entry.page + 1}/${pages.length}`;
    globalThis.ContractTalks?.shown?.(pages[entry.page]);   // contract talks: read again, quietly, only if the save changed
  };
  const showPage = (index, {smooth = false} = {}) => {
    entry.page = ((index % pages.length) + pages.length) % pages.length;
    if (free) free.show(entry.page, smooth);
    else if (pageStrip) {
      pages.forEach(page => { page.hidden = false; });
      pageStrip.scrollTo?.({left: pages[entry.page].offsetLeft, behavior: smooth ? 'smooth' : 'auto'});
    } else {
      pages.forEach((page, pageIndex) => { page.hidden = pageIndex !== entry.page; });
    }
    markCurrent();
  };
  if (pageStrip && !pageStrip._pageWatch) {
    pageStrip._pageWatch = true;
    // The page in view is the one nearest the strip's left edge.
    const nearest = () => pages.reduce((best, page, pageIndex) => Math.abs(page.offsetLeft - pageStrip.scrollLeft) < Math.abs(pages[best].offsetLeft - pageStrip.scrollLeft) ? pageIndex : best, 0);
    pageStrip.addEventListener('scroll', () => {
      const next = nearest();
      if (next !== entry.page) { entry.page = next; markCurrent(); }
    }, {passive: true});
    // The strip is sized after it opens and whenever the window changes: keep the current page square in view.
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (pageStrip.clientWidth) pageStrip.scrollLeft = pages[entry.page]?.offsetLeft || 0; }).observe(pageStrip);
    globalThis.CardPages?.wireStrip?.(pageStrip);
  }
  card._showPlayerCardPage = showPage;
  globalThis.ContractTalks?.attach?.(root);
  globalThis.OptionPage?.attach?.(root);
  globalThis.RosterFit?.attach?.(root);
  card._playerCardPageRoot = root;
  // Round 13: the view pills, keys and captions above and below each heat map are exactly as wide as the court drawn
  // (the court keeps its shape inside a wider box), so nothing overhangs the maps.
  const fitCourts = () => root.querySelectorAll('.player-overview-court .spatial-heatmap').forEach(map => {
    const court = [...map.querySelectorAll('svg.spatial-court')].find(svg => svg.clientHeight > 0);
    const box = court?.viewBox?.baseVal;
    if (!court || !box?.height) return;
    map.style.setProperty('--court-draw-w', `${Math.round(Math.min(court.clientWidth, court.clientHeight * box.width / box.height))}px`);
    // Round 14: then line each pill, key and caption up with its own court's centre (the court columns and the pill
    // columns are separate grids, so they drifted a few pixels apart: left on offense, right on defense).
    const courts = [...map.querySelectorAll('svg.spatial-court')].filter(svg => svg.clientHeight > 0);
    const rows = ['.spatial-court-tab-group', '.spatial-legend', '.spatial-court-caption'].map(selector => [...map.querySelectorAll(selector)]);
    const scale = map.getBoundingClientRect().width / Math.max(1, map.offsetWidth) || 1;
    courts.forEach((svg, index) => {
      const target = svg.getBoundingClientRect();
      const centre = target.left + target.width / 2;
      rows.forEach(list => {
        const node = list[index];
        if (!node) return;
        node.style.transform = '';
        const own = node.getBoundingClientRect();
        const shift = (centre - (own.left + own.width / 2)) / scale;
        if (Math.abs(shift) >= 0.5) node.style.transform = `translateX(${shift.toFixed(1)}px)`;
      });
    });
  });
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => fitCourts());
    root.querySelectorAll('.player-overview-court').forEach(node => observer.observe(node));
  }
  if (typeof setTimeout === 'function') setTimeout(fitCourts, 0);
  const initialIndex = initialPage ? pages.findIndex(page => page.classList.contains(`player-card-page--${initialPage}`)) : -1;
  if (free && initialIndex < 0 && Number.isInteger(entry.page) && entry.pxLeft != null) markCurrent();   // drawn again: it stays exactly where it was
  else showPage(initialIndex >= 0 ? initialIndex : Number.isInteger(entry.page) ? entry.page : 0);
  const updateSeason = (strip, selected) => {
    const career = JSON.parse(strip.dataset.playerCareerOptions || '[]');
    const season = career.find(row=>row.season===selected);
    if (season) strip.outerHTML=playerSeasonStrip(season,career,JSON.parse(strip.dataset.playerAdvanced || 'null'));
  };
  const strip=root.querySelector('[data-player-career-options]');
  if (strip && entry.careerSeason) updateSeason(strip,entry.careerSeason);
  root.addEventListener('click',event=>{
    const choice=event.target.closest('[data-season-view]');
    if (!choice) return;
    event.preventDefault();
    state.playerSeasonView=choice.dataset.seasonView;
    const strip=choice.closest('[data-player-career-options]');
    strip.querySelectorAll('[data-season-view]').forEach(button=>button.setAttribute('aria-selected',String(button===choice)));
    strip.querySelectorAll('[data-season-table]').forEach(table=>{ table.hidden=table.dataset.seasonTable!==state.playerSeasonView; });
  });
  root.addEventListener('click',event=>{
    const tab=event.target.closest('[data-pc4-tab]');
    if (!tab) return;
    event.preventDefault();
    const ratings=tab.closest('[data-inputs-profile]');
    state.pc4Page=tab.dataset.pc4Tab;
    ratings?.querySelectorAll('[data-pc4-tab]').forEach(button=>button.setAttribute('aria-selected',String(button===tab)));
    ratings?.querySelectorAll('[data-pc4-page]').forEach(section=>{ section.hidden=section.dataset.pc4Page!==state.pc4Page; });
  });
  const foldGroup=head=>{
    const closed=new Set(state.pc4Closed||[]), name=head.dataset.pc4Group;
    const now=!closed.has(name);
    if (now) closed.add(name); else closed.delete(name);
    state.pc4Closed=[...closed];
    // The same category on other open cards follows the same choice.
    document.querySelectorAll('.pc4-gh').forEach(other=>{ if (other.dataset.pc4Group===name) { other.setAttribute('aria-expanded',String(!now)); other.closest('.pc4-group')?.classList.toggle('is-closed',now); } });
  };
  root.addEventListener('click',event=>{
    const head=event.target.closest('[data-pc4-group]');
    if (head) { event.preventDefault(); foldGroup(head); }
  });
  root.addEventListener('keydown',event=>{
    const head=event.target.closest?.('[data-pc4-group]');
    if (head && (event.key==='Enter' || event.key===' ')) { event.preventDefault(); foldGroup(head); }
  });
  root.addEventListener('click',event=>{
    const choice=event.target.closest('[data-player-career-season]');
    if (!choice) return;
    event.preventDefault();
    entry.careerSeason=choice.dataset.playerCareerSeason;
    updateSeason(choice.closest('[data-player-career-options]'),entry.careerSeason);
    root.querySelector('.player-career-picker summary')?.focus();
  });
  root.addEventListener('keydown',event=>{
    if (event.key==='Escape') {
      const picker=root.querySelector('.player-career-picker[open]');
      if (picker) { picker.open=false; picker.querySelector('summary').focus(); event.preventDefault(); }
    }
  });
  if (!card._playerCardPageClickHandler) {
    card._playerCardPageClickHandler = event => {
      const button = event.target.closest('[data-player-page-step]');
      const activeRoot = card._playerCardPageRoot;
      if (!button || !activeRoot?.contains(button)) return;
      event.preventDefault();
      card._showPlayerCardPage?.(entry.page + Number(button.dataset.playerPageStep));
      // Keep the same card DOM, size, scroll position, and selection when paging.
      wirePlayerGameScoreCharts();
    };
    card.addEventListener('click', card._playerCardPageClickHandler);
  }
  // A comparison chosen with the card's Compare button is drawn again whenever the card is (card-versus.js).
  globalThis.CardVersus?.apply?.(card);
}

document.addEventListener('click',event=>{
  document.querySelectorAll('.player-career-picker[open]').forEach(picker=>{
    if (!picker.contains(event.target)) picker.open=false;
  });
});

// A coach card is as tall as its longer column: a head coach has two more working-style rows than the others.
function coachCardHeight(card) {
  if (card?.querySelector?.(".coach-profile-card.is-strip")) return coachStripHeight(card);
  // Each panel: its trait rows past the usual three, plus the "in close calls" lines under them.
  const extra = [...(card?.querySelectorAll?.(".coach-profile-traits") || [])].map(panel =>
    Math.max(0, (panel.querySelector("div")?.children.length || 0) - 3) * 26 + panel.querySelectorAll(".coach-profile-record").length * 30);
  const calls = card?.querySelector?.(".coach-calls");
  const projects = card?.querySelector?.(".coach-projects")?.querySelectorAll('[role="row"]').length || 0;
  const rows = calls?.querySelectorAll("[data-house-row]").length || 0;
  return 282 + Math.max(0, ...extra) + (calls ? (rows ? 62 + rows * 27 : 62) : 0)
    + (card?.querySelector?.(".coach-projects") ? 40 + Math.max(1, projects) * 30 : 0);   // 30 of it is the symbol key
}

// The card with the sideways strip is as tall as its tallest panel, not all of them one under another.
function coachStripHeight(card) {
  if (card.querySelector(".coach-profile-card.is-rival")) return 190;
  const traits = [...card.querySelectorAll(".coach-profile-traits")].map(panel =>
    (panel.querySelector("div")?.children.length || 0) * 34 + panel.querySelectorAll(".coach-profile-record").length * 44);
  const calls = card.querySelector(".coach-calls")?.querySelectorAll("[data-house-row]").length || 0;
  const projects = card.querySelector(".coach-projects")?.querySelectorAll('[role="row"]').length || 0;
  return 250 + Math.max(170, ...traits, calls * 30, projects * 34);
}

function clipboardPlayerCardWindows(cardId = null, initialPage = null) {
  const saveId = String(state.currentSave || "");
  return (state.clipboardPlayerCards || []).filter(entry => entry.saveId === saveId && (!cardId || entry.id === cardId)).map(entry => {
    if (entry.kind === "signing") entry.body = signingCardBody(entry.context);
    const card = document.createElement("div");
    card.className = `clipboard-player-card${entry.kind === "fantasy" ? " clipboard-player-card--fantasy" : entry.kind === "extension" ? " clipboard-player-card--extension" : entry.kind === "signing" ? " clipboard-player-card--extension clipboard-player-card--signing" : entry.kind === "coach" ? " clipboard-player-card--coach" : ""}`;
    if(entry.kind==="extension") card.dataset.extensionEntryId=entry.id;
    card.dataset.entryId = entry.id;
    card.innerHTML = entry.body;
    wirePlayerCardPages(card, entry, initialPage);
    if (entry.context?.tradeReturn) {
      card.addEventListener("click", event => {
        if (event.target.closest('[data-player-return-trade]')) returnToPlayerTradeContext(entry.context.tradeReturn);
      });
    }
    if (entry.kind === "coach") {
      wireHouseTables(card);
      card.addEventListener("click", event => {
        const who = event.target.closest("[data-call-player], [data-call-prospect]");
        if (who?.dataset.callPlayer) dashboardPlayerCard(who.dataset.callPlayer);
        else if (who) openScoutedProspect(who.dataset.callProspect, who.dataset.callYear);
        const fire = event.target.closest("[data-coach-fire]");
        if (fire) fireDashboardStaff(fire.dataset.coachFire, fire.dataset.coachName, closeCoachCards);
      });
    }
    if (entry.kind === "extension") {
      const redraw=()=>{ entry.body=extensionNegotiationBody(entry.context.room,entry.context.selectedPlayerId,entry.context.response,entry.context.detail); card.innerHTML=entry.body; card.classList.remove("has-extension-result"); wirePlayerCardPages(card,entry); wireExtensionNegotiationModal(card,entry.context,redraw,close); if(entry.context.outcome) mountPlayerExtensionOutcome(card,entry.context,close); };
      const close=async()=>{ const applied=Boolean(entry.context?.extensionApplied); if(applied) entry.context.extensionApplied=false; card.closest('.card-board-window')?.querySelector('[data-board-close]')?.click(); state.clipboardPlayerCards=state.clipboardPlayerCards.filter(item=>item.id!==entry.id); if(applied){ showToast(`${entry.context.outcome?.message||"Player signed an extension."}`); await refreshHome(); } };
      wireExtensionNegotiationModal(card,entry.context,redraw,close);
      if(entry.context?.outcome) mountPlayerExtensionOutcome(card,entry.context,close);
    } else if (entry.kind === "signing") {
      wireFreeAgencyRoom(card);
    } else if (entry.kind === "freeAgent") {
      card.addEventListener("click", event => {
        const button = event.target.closest("[data-fa-card-negotiate]");
        if (button) openFreeAgentNegotiation(button.dataset.faCardNegotiate || "");
      });
    } else if (entry.kind === "fantasy") {
      card.addEventListener("click", async event => {
        const select = event.target.closest("[data-fantasy-card-select]");
        if (select) {
          state.selectedFantasyPlayer = select.dataset.fantasyCardSelect || "";
          rememberFantasyBoardScroll();
          renderDashboard();
          showToast("Player selected for the draft.");
          return;
        }
        const watch = event.target.closest("[data-fantasy-card-watch]");
        if (watch) {
          const playerId = watch.dataset.fantasyCardWatch || "";
          await fantasyDraftToggleWatchlist(playerId);
          await fantasyPlayerCard(playerId);
        }
      });
    }
    const isFantasyCard = entry.kind === "fantasy";
    const isExtensionCard = entry.kind === "extension" || entry.kind === "signing";
    const sizeRevision = Number(entry.sizeRevision) || 0;
    return {
      id:entry.id,
      title:entry.title,
      card,
      // Round 7 ("make it wholesale larger", no scrolling): player cards are 2100 x 1270 (round 8: larger again, ratings on one line) and shown at 65%, not 70%.
      width:isExtensionCard ? (sizeRevision >= 8 && entry.width ? entry.width : 1530) : sizeRevision >= 6 && entry.width ? entry.width : isFantasyCard ? 1120 : entry.kind === "coach" ? 1180 : 2100,
      height:entry.kind === "coach" ? coachCardHeight(card) : sizeRevision >= 6 && entry.height ? entry.height : isFantasyCard ? 700 : 1270,
      initialScale:isExtensionCard ? .626166 : isFantasyCard || entry.kind === "coach" ? 1 : .65,
      minScale:isExtensionCard ? .5 : undefined,
      sizeRevision:isExtensionCard ? 9 : entry.kind === "coach" ? 7 : 6,
      galleryVisible:false,
      iconKind:entry.kind,
    };
  });
}

async function focusOpenExtensionCard(playerId) {
  const entry = state.clipboardPlayerCards.find(item => item.saveId === String(state.currentSave || "") && item.key === `extension:${playerId}` && (window.CardBoard?.isOpen(item.id) ?? item.windowOpen));
  if (!entry) return false;
  closeAllModals();
  if (state.view !== "dashboard") {
    state.view = "dashboard";
    state.dashboardTeam = userTeam();
    state.dashboardTab = "overview";
    await ensureViewData(true);
    render();
  }
  return Boolean(window.CardBoard?.open(entry.id));
}

async function openPlayerCardOnClipboard({key, title, body, kind = "player", context = null, initialPage = null}) {
  const playerId = /^(?:dashboard|free-agent|extension):(.+)$/.exec(key)?.[1];
  if (!initialPage && playerId && await focusOpenExtensionCard(playerId)) return;
  closeAllModals();
  const saveId = String(state.currentSave || "");
  if (!saveId) return;
  let entry = state.clipboardPlayerCards.find(item => item.saveId === saveId && item.key === key);
  if (!entry && kind === "extension") entry = state.clipboardPlayerCards.find(item => item.saveId === saveId && item.key === `dashboard:${context?.selectedPlayerId}`);
  if (!entry) {
    state.clipboardPlayerCardSequence += 1;
    entry = {id:`player-card-${state.clipboardPlayerCardSequence}`, saveId, key, title, body, kind, width:kind === "coach" ? 1180 : kind === "fantasy" ? 1120 : kind === "extension" || kind === "signing" ? 1530 : 2100, height:kind === "coach" ? 282 : kind === "fantasy" ? 700 : kind === "extension" || kind === "signing" ? 900 : 1270, sizeRevision:kind === "extension" || kind === "signing" ? 9 : 6};
    state.clipboardPlayerCards.push(entry);
  } else {
    const extensionSizeUpdate = kind === "extension" && (Number(entry.sizeRevision) || 0) < 9
      ? {sizeRevision:9}
      : {};
    Object.assign(entry, {key, title, body, kind, ...extensionSizeUpdate});
  }
  entry.context=context;
  if(kind==="extension" || kind==="signing") entry.page=0;

  if (state.view !== "dashboard") {
    state.view = "dashboard";
    state.dashboardTeam = userTeam();
    state.dashboardTab = "overview";
    await ensureViewData(true);
    render();
  }
  let descriptor = clipboardPlayerCardWindows(entry.id, initialPage)[0];
  let opened = descriptor && window.CardBoard?.addCard(descriptor);
  if (!opened) {
    render();
    descriptor = clipboardPlayerCardWindows(entry.id, initialPage)[0];
    opened = descriptor && window.CardBoard?.addCard(descriptor);
  }
  if (!opened) showToast("Player cards are available on the season card workspace.", true);
  wirePlayerGameScoreCharts();
}

// Back from a player opened out of the offers or a trade: that window opens again. Out of Storylines: that one.
function backFromPlayerPage(frame) {
  const id = frame?.querySelector?.(".clipboard-player-card")?.dataset.entryId;
  const entry = (state.clipboardPlayerCards || []).find((item) => item.id === id);
  const context = entry?.context;
  if (globalThis.KeepBoth?.takeReturn(entry?.key)) setTimeout(() => globalThis.HomeDepth?.openPayroll(), 0);
  else if (context?.tradeReturn) setTimeout(() => returnToPlayerTradeContext(context.tradeReturn), 0);
  else if (context?.storyReturn) setTimeout(() => returnToStorylines(context.storyReturn), 0);
}

// The page a player opens on before his card has arrived (pass 1, 2026-12-13): his name and face at once, the rest
// marked as on its way. Before, a click on a name showed nothing for half a second to six seconds.
function playerCardShellBody(player, failed = false, note = "") {
  if (globalThis.CardPages?.enabled?.() && globalThis.PlayerStrip?.shell) return globalThis.PlayerStrip.shell(player, failed, note);
  const facts = [player?.position, player?.age != null ? `${player.age} years` : ""].filter(Boolean).join(" · ");
  return `<div class="approved-player-card approved-player-pages player-card-shell${failed ? " is-failed" : ""}"${failed ? "" : ` aria-busy="true"`}>
    <section class="approved-player-identity player-page-identity"><div class="approved-player-profile-head">${player ? `<span class="profile-headshot-wrap">${playerHeadshotMarkup(player, "approved-profile-headshot")}</span>` : ""}<div class="approved-profile-name"><h3>${escapeHtml(player?.name || "Player")}</h3>${facts ? `<p>${escapeHtml(facts)}</p>` : ""}<p class="player-card-shell-note" role="status">${escapeHtml(note || (failed ? "His card didn't load. Close this page and open him again." : "Loading his card…"))}</p></div></div></section>
  </div>`;
}

async function dashboardPlayerCard(playerId, {initialPage = null} = {}) {
  if (!initialPage && await focusOpenExtensionCard(playerId)) return;
  // The window's place is kept too: Back from a player opened out of a call found the offers at the top (pass 3).
  const windowScroll = (selector) => (typeof els === "undefined" ? 0 : els.modalRoot?.querySelector(selector)?.scrollTop || 0);
  const tradeReturn = ["tradeRoom", "tradeOffers"].includes(state.modal?.kind) ? {...state.modal, ...(globalThis.TradeDesk?.inbox?.() ? {kind:"tradeOffers"} : {}), activeTab:state.tradeTab, scroll:windowScroll(".modal-body")} : null;
  // Opened out of the Storylines window: Back opens it again where it was (its story and filter are Home's own; the
  // list's scroll is kept here). Before, Back went to Home and the window was gone (pass 3, 2026-12-14).
  const storyReturn = state.modal?.kind === "storylines" ? {scroll: windowScroll(".stories-rows")} : null;
  const context = tradeReturn ? {tradeReturn} : storyReturn ? {storyReturn} : null;
  const player = rosterRows(state.data.dashboard || {}).find((row) => String(row.id) === String(playerId)) || knownPlayerRow(playerId);
  // Not yet loaded: open his page straight away with what Home already knows, and fill it in when the card arrives. A
  // free agent you can sign goes to his talks instead, as below, so he gets no page first.
  const key = `dashboard:${playerId}`;
  const signable = () => !initialPage && !tradeReturn && state.data.freeagency && freeAgencyCandidate(playerId) && signingsOpen();
  let shellId = null;
  // His page opens at once even when his card is already here: building the whole page holds the screen for about
  // half a second, so the outline goes up first and the page is drawn on the next frame (pass 1: a click shows on the
  // next paint).
  const cached = Boolean(state.playerCardDetails?.[playerId]);
  if (!signable() && state.currentSave && !state.tutorial) {
    await openPlayerCardOnClipboard({key, title:`${player?.name || "Player"} · Player Card`, body:playerCardShellBody(player), context, initialPage});
    shellId = (state.clipboardPlayerCards || []).find((item) => item.saveId === String(state.currentSave) && item.key === key)?.id || null;
    // After the next paint (a frame, or 80 ms in a tab that draws no frames).
    if (cached && shellId) await new Promise((resolve) => { const done = () => setTimeout(resolve, 0); requestAnimationFrame(done); setTimeout(done, 80); });
  }
  // Gone Back (or on to another player), or a pop-up opened over it, while it loaded: his page is not brought back to
  // the front behind the user's back (opening it closes pop-ups).
  const saveId = state.currentSave;
  const stillWanted = () => !shellId || (Boolean(window.CardBoard?.isOpen?.(shellId)) && !state.modal);
  const failed = async () => {
    if (shellId && stillWanted()) await openPlayerCardOnClipboard({key, title:`${player?.name || "Player"} · Player Card`, body:playerCardShellBody(player, true), context, initialPage});
    else if (shellId) fillPlayerCardQuietly(shellId, {title:`${player?.name || "Player"} · Player Card`, body:playerCardShellBody(player, true), context});
  };
  // His closest players and his outlook are asked for with his card, as part of the press: asked once the card had
  // arrived, they went in behind Home's own refreshes after a sim and came 4 s later (pass 2, 2026-12-13).
  if (!state.playerCardDetails?.[playerId]) { globalThis.PlayerBanner?.prefetch?.(playerId); globalThis.PlayerCareer?.prefetch?.(playerId); }
  let detail;
  try {
    detail = await loadPlayerCardDetail(playerId);
  } catch (error) {
    if (state.currentSave === saveId) await failed();
    throw error;
  }
  if (state.currentSave !== saveId) return;
  if (!detail) return failed();
  // A free agent you can sign is negotiated with wherever you open him (one whose page already opened keeps it).
  if (!shellId && signable()) return openFreeAgentNegotiation(playerId);
  const returnLabel = tradeReturn?.kind === "tradeOffers" ? "Back to Offers" : tradeReturn?.activeTab === "finder" ? "Back to Trade Finder" : "Back to Trade Builder";
  const card = {
    key,
    title:`${detail.name || player?.name || "Player"} · Player Card`,
    body:approvedPlayerCardBody(detail, {name:player?.name, ratings:player?.display_ratings || player?.ratings,
      // A player page has its own Back at the top, which does the same: a second button only where there is none.
      actions:tradeReturn ? (globalThis.CardPages?.enabled?.() ? "" : `<button type="button" class="ui-command player-page-return" data-player-return-trade>${returnLabel}</button>`) : (globalThis.TradeTalks?.callButton?.(detail) || "")}),
    context,
    initialPage,
  };
  // The user left his page while it loaded: it is filled in where it waits (Back from the next player finds it whole),
  // but not brought to the front again.
  if (!stillWanted()) return fillPlayerCardQuietly(shellId, card);
  await openPlayerCardOnClipboard(card);
}

// PASS61-STALE: a player's open page after a move that took him to another team or off one (trade-fresh.js): his card is
// read again and drawn where it is, never brought to the front (his team, his contract and the call button go with him).
async function refreshOpenPlayerCard(playerId) {
  const saveId = String(state.currentSave || "");
  const key = `dashboard:${playerId}`;
  const entry = (state.clipboardPlayerCards || []).find((item) => item.saveId === saveId && item.key === key);
  if (!entry || typeof document === "undefined" || !document.querySelector(`.clipboard-player-card[data-entry-id="${CSS.escape(entry.id)}"]`)) return false;
  if (state.playerCardDetails) delete state.playerCardDetails[playerId];
  const detail = await loadPlayerCardDetail(playerId);
  if (!detail || String(state.currentSave || "") !== saveId) return false;
  const player = rosterRows(state.data.dashboard || {}).find((row) => String(row.id) === String(playerId)) || knownPlayerRow(playerId);
  const tradeReturn = entry.context?.tradeReturn;
  const returnLabel = tradeReturn?.kind === "tradeOffers" ? "Back to Offers" : tradeReturn?.activeTab === "finder" ? "Back to Trade Finder" : "Back to Trade Builder";
  fillPlayerCardQuietly(entry.id, {
    title:`${detail.name || player?.name || "Player"} · Player Card`,
    body:approvedPlayerCardBody(detail, {name:player?.name, ratings:player?.display_ratings || player?.ratings,
      actions:tradeReturn ? (globalThis.CardPages?.enabled?.() ? "" : `<button type="button" class="ui-command player-page-return" data-player-return-trade>${returnLabel}</button>`) : (globalThis.TradeTalks?.callButton?.(detail) || "")}),
    context: entry.context,
  });
  return true;
}

function fillPlayerCardQuietly(entryId, {title, body, context}) {
  const entry = (state.clipboardPlayerCards || []).find((item) => item.id === entryId);
  if (!entry) return;
  Object.assign(entry, {title, body, context});
  const waiting = document.querySelector(`.clipboard-player-card[data-entry-id="${CSS.escape(entryId)}"]`);
  const fresh = waiting && clipboardPlayerCardWindows(entryId)[0]?.card;
  if (fresh) waiting.replaceWith(fresh);
  if (fresh) wirePlayerGameScoreCharts();   // as an open page gets (review, round 2)
}

// A player who is not on your roster, for his loading page: the first row the screens already hold for him (a trade
// offer, the market, a box score) with his name. A bounded look, a few milliseconds at most.
function knownPlayerRow(playerId) {
  const id = String(playerId || "");
  if (!id) return null;
  const stack = [state.data], seen = new Set();
  for (let budget = 30000; stack.length && budget > 0; budget--) {
    const node = stack.pop();
    if (!node || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    if (!Array.isArray(node) && String(node.id ?? node.player_id ?? "") === id && typeof node.name === "string" && node.name) {
      return {id, name: node.name, headshot_url: node.headshot_url || "", position: node.position || "", age: node.display_age ?? node.age ?? null};
    }
    for (const value of Array.isArray(node) ? node : Object.values(node)) if (value && typeof value === "object") stack.push(value);
  }
  return null;
}

async function freeAgentPlayerCard(playerId) {
  if (await focusOpenExtensionCard(playerId)) return;
  const player = freeAgencyCandidate(playerId);
  // Round 13: offseason tables use this button for the user's own players too; they get their regular card.
  if (!player) return dashboardPlayerCard(playerId);
  if (signingsOpen()) return openFreeAgentNegotiation(playerId);
  const detail = await loadPlayerCardDetail(playerId);
  if (!detail) return;
  await openPlayerCardOnClipboard({
    key:`free-agent:${playerId}`,
    title:`${player.name || "Free Agent"} · Player Card`,
    kind:"freeAgent",
    body:approvedPlayerCardBody({ ...detail, ratings: player.ratings || detail.ratings, name: player.name }),
  });
}

// Free-agent comparison is the shared one (player-compare.js), with the market's rows added under the player's own.
function openFreeAgentComparison() {
  const ids = state.freeAgentCompareIds.slice(0, 3);
  if (ids.length < 2) {
    showToast("Select at least two free agents to compare.", true);
    return;
  }
  const candidate = id => freeAgencyCandidate(id) || {};
  globalThis.PlayerCompare.open(ids, {extra: [
    {section: "Market", label: "Asking", tip: "What he is asking for a year.", get: id => (candidate(id).ask_millions != null ? money(candidate(id).ask_millions) : "—")},
    {section: "Market", label: "Offers so far", get: id => String(candidate(id).offer_count || 0)},
  ]});
}

async function submitFreeAgentOffer(playerId = state.selectedFreeAgent) {
  const room = state.data.freeagency || {};
  const player = freeAgencyCandidate(playerId);
  if (!player) {
    showToast("Choose a player first.", true);
    return;
  }
  const preview = freeAgencyOfferPreview(player, room, freeAgencyOfferDraft(player, room));
  if (!preview.canSubmit) {
    showToast(preview.verdict.detail, true);
    return;
  }
  const { exclusive } = freeAgencyRoomState(room);
  const draft = freeAgencyOfferDraft(player, room);
  const quote = preview.quote;
  const byYear = quote?.schedule?.length ? quote.schedule.map((row) => money(row.salary_millions)).join(", ") : `${money(preview.aav)} a season`;
  const optionWords = preview.years >= 2 && (draft.option || "none") !== "none" ? `, ${CONTRACT_OPTION_LABELS[draft.option].toLowerCase()} on the last season` : "";
  const terms = `${byYear} over ${preview.years} season${preview.years === 1 ? "" : "s"} (${money(preview.total)} total, ${preview.guaranteed ? "guaranteed" : "non-guaranteed"}${optionWords})`;
  const paid = quote?.ok ? `\n\nPaid with ${quote.label}.${quote.locks ? ` ${quote.locks}` : ""}${quote.cap_note ? `\n\n${quote.cap_note.lines.join("\n")}` : ""}` : "";
  const question = preview.offerSheet
    ? `Sign ${player.name} to an offer sheet: ${terms}?${paid}\n\n${player.restricted?.team_abbrev || "His team"} can match it by the end of the next day. If it does, he stays there; if not, he joins you. This cannot be undone.`
    : preview.accepts
    ? `${exclusive ? "Re-sign" : "Sign"} ${player.name}: ${terms}?${paid}\n\nThis cannot be undone.`
    : `Offer ${player.name} ${terms}?${paid}\n\n${preview.verdict.detail}`;
  if (!await askConfirm(question)) return;
  const result = await action("submit_free_agent_offer", { ...savePayload(), player_id: player.id, team: userTeam(), years: preview.years, guaranteed: preview.guaranteed, aav_millions: preview.aav, route: draft.route || "", raise_pct: freeAgencyRaisePct(player, draft), salary_path: draft.path || "rising", option: draft.option || "none", backload: Boolean(draft.backload), auto_apply: true, seed: 7 });
  state.freeAgentQuotes = {};
  if ((result.offer_sheet && result.status === "offer_sheet_signed") || result.apply_result?.status === "applied") closeSigningCards(player.id);
  if (result.offer_sheet) {
    // FA-REAL slice 3: an offer sheet is signed when he agrees; his team then has a day to match.
    if (result.status === "offer_sheet_signed") showToast(`${player.name} signed your offer sheet: ${terms}. ${player.restricted?.team_abbrev || "His team"} has until the end of ${result.sheet?.match_deadline || "tomorrow"} to match.`);
    else showToast(result.reason || result.offer_sheet.player_reason || "He did not sign the sheet.", true);
    const nextRoom = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
    await refreshDashboardAfterPhaseMutation("freeagency", nextRoom);
    return;
  }
  const decision = result.negotiation?.decision || {};
  const signed = result.apply_result?.status === "applied";
  state.freeAgentOfferResults ||= {};
  state.freeAgentOfferResults[`${state.currentSave || ""}:${player.id}`] = {
    date: state.home?.save?.current_date, aav_millions: preview.aav, years: preview.years, guaranteed: preview.guaranteed,
    accepted: signed, decision: result.status === "blocked" ? "blocked" : decision.decision, needed_millions: decision.ask_threshold_millions,
  };
  if (result.status === "blocked") {
    showToast(result.cap_check?.message || result.reason || "Offer blocked.", true);
    refreshFreeAgencyPanels({ builder: true });
    return;
  }
  if (signed) showToast(`${player.name} ${exclusive ? "re-signed" : "signed"}: ${terms}.`);
  else if (decision.accepted) showToast(`${player.name} agreed, but the contract was not recorded: ${result.apply_result?.notes || result.apply_result?.status || "unknown reason"}.`, true);
  else showToast(`${player.name} turned it down${decision.decision === "retirement_risk" ? ": he plans to retire before it ends" : decision.ask_threshold_millions ? ": he wants more" : ""}.`, true);
  const nextRoom = await action("free_agency_room", { ...savePayload(), team: userTeam(), seed: 7 });
  await refreshFreeAgencyAfterOffer(nextRoom);
}

async function advanceReSigning(mode) {
  const result = await action("advance_re_signing", { ...savePayload(), team: userTeam(), mode, seed: 7 });
  const defaults = (result.defaults || []).join(" ");
  showToast(result.status === "open_market" ? `Free agency is open: talk to anyone.${defaults ? ` ${defaults}` : ""}`
    : result.status === "draft" ? "Draft night." : (result.reason || result.status), result.status === "blocked");
  await refreshDashboardAfterPhaseMutation("freeagency", result.room);
}

async function advanceFreeAgency(mode) {
  const watch = typeof freeAgencyWatchList === "function" ? freeAgencyWatchList() : null;
  // interactive: the game's own button. "Sim to end" stops after a market day on which an agent calls you (PASS6-CALL).
  let result = await action("advance_free_agency", { ...savePayload(), team: userTeam(), mode, seed: 7, interactive: true });
  if (result.status === "decision_needed") {
    // FA-REAL slice 3: a rival's offer sheet for one of your players: Match or Pass before the day ends.
    showToast(result.reason || "Match or pass on the offer sheet first.", true);
    await refreshDashboardAfterPhaseMutation("freeagency", result.room);
    window.CardPages?.go?.("free-agency");
    return;
  }
  if (result.status === "talk_call") {
    // PASS6-CALL: an agent called this morning with an offer good for today: the market waits for your answer.
    await refreshDashboardAfterPhaseMutation("freeagency", result.room);
    showSimTalkNotices(result.talk_stops || []);
    showToast(`Market day ${result.room?.state?.day || ""}: ${result.reason || "an agent called."}`);
    if (watch && typeof showFreeAgencySignedModal === "function") showFreeAgencySignedModal(watch, result.room);
    return;
  }
  const calls = [...(result.talk_stops || [])];
  const done = result.room?.state?.status === "completed";
  const lastDay = result.room;
  // An agent called on the market's last day: his offer is good for today only, so the market waits here (review,
  // Dec 15: going straight on to late summer closed it unanswered). "Go to late summer" goes on.
  if (done && calls.some((row) => row.stops !== false) && result.result?.status !== "late_summer") {   // PASS61-MONEY: a result that only tells doesn't hold it
    await refreshDashboardAfterPhaseMutation("freeagency", result.room);
    showSimTalkNotices(calls);
    showToast("The last market day: an agent called. Answer him before going on to late summer.");
    if (watch && typeof showFreeAgencySignedModal === "function") showFreeAgencySignedModal(watch, lastDay);
    return;
  }
  // UI notes Dec 10 night: no stop on a signing-day recap. When the market days are over the game goes straight on to
  // late summer (the same step "Go to late summer" takes from a save that stopped there before).
  if (done && result.result?.status !== "late_summer") {
    const finish = await action("advance_free_agency", { ...savePayload(), team: userTeam(), mode: "end", seed: 7, interactive: true });
    if (finish.status === "decision_needed") {
      showToast(finish.reason || "Match or pass on the offer sheet first.", true);
      await refreshDashboardAfterPhaseMutation("freeagency", finish.room);
      window.CardPages?.go?.("free-agency");
      return;
    }
    result = finish;
    calls.push(...(finish.talk_stops || []));
  }
  showToast(done ? "Free agency is over: on to late summer." : `Market day ${result.room?.state?.day || ""}: ${Number(result.result?.accepted_count || 0)} signing(s).`);
  await refreshDashboardAfterPhaseMutation("freeagency", result.room);
  showSimTalkNotices(calls);   // an agent called this morning (one market day), or on the way to camp
  // A free agent you were in on signed today (with you or elsewhere): say so in a pop-up, not only on the wire.
  if (watch && typeof showFreeAgencySignedModal === "function") showFreeAgencySignedModal(watch, lastDay);
}

async function freeAgencyAdvanceStage() {
  const result = await action("advance_save", { ...savePayload(), next_event: true, seed: 7, interactive: true });
  state.home = result.home;
  clearViewCaches();
  applyPhaseRouting();
  if (state.view === "freeagents" || state.view === "freeagency") state.view = "dashboard";
  await ensureViewData(true);
  render();
  showToast(`Advanced to ${formatDashboardShortDate(state.home?.save?.current_date) || "the next phase"}`);
  // PASS61: contract results and calls that came on the way (this advance has no live updates): one notice each.
  if (result.contract_alerts?.length && typeof showSimTalkNotices === "function") showSimTalkNotices(result.contract_alerts);
}

