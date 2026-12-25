/* app-dashboard-blocks.js: dashboard building blocks: team identity, starting five, rotation minutes, player and contract tables, standings, calendar, development charts, dashboard wiring, playoff bracket. Split out of app.js (2026-11-30); loads after it, in index.html order. */
function rankedBarList(rows) {
  const clean = rows.filter((row) => row && row[1] !== undefined && row[1] !== null && row[1] !== "");
  if (!clean.length) return `<div class="empty">No identity metrics yet.</div>`;
  return `<div class="ranked-bars">${clean.map(([label, value, rank, count]) => {
    const leagueCount = Number(count || 30);
    const rankValue = Number(rank || leagueCount);
    const pctValue = clampNumber(((leagueCount - rankValue + 1) / leagueCount) * 100, 4, 100);
    const rankText = rank ? `#${rank}/${leagueCount}` : "";
    const rankClass = rankValue <= 10 ? "good" : rankValue <= 20 ? "neutral" : "bad";
    return `
      <div class="rank-row rank-${rankClass}">
        <div class="rank-label"><span>${escapeHtml(label)}</span><strong>${escapeHtml(rankText)}</strong><em>${TeamRating.format(value)}</em></div>
        <div class="meter"><span style="width:${pctValue}%"></span></div>
      </div>`;
  }).join("")}</div>`;
}

function dashboardTeamOptions(selected) {
  return state.teams.map((team) => {
    const value = team.abbrev;
    return `<option value="${escapeAttr(value)}" ${value === selected ? "selected" : ""}>${escapeHtml(value)}</option>`;
  }).join("");
}

function teamIdentityRankBlock(dash) {
  const identity = dash.team_identity || {};
  const metrics = identity.metrics || {};
  const ranks = identity.ranks || {};
  const count = identity.league_team_count || 30;
  const selected = teamLabel(dash.team || state.dashboardTeam || userTeam());
  const logo = teamLogoSrc(selected);
  const record = dashboardTeamRecord(selected);
  return `<div class="section-head identity-head">
      <div class="identity-club-mark">
        ${logo ? `<img src="${escapeAttr(logo)}" alt="" aria-hidden="true" />` : ""}
        <div>
          <h3><select id="dashboardTeamSelect" aria-label="Dashboard team">${dashboardTeamOptions(selected)}</select> Identity</h3>
          ${record || dash.team_place ? `<small>${escapeHtml(record)}${record && dash.team_place ? " · " : ""}${dash.team_place ? `<span class="identity-place is-${escapeAttr(teamPlaceTone(dash.team_place) || "even")}" title="${escapeAttr(teamPlaceTitle(dash.team_place))}">Place to play: ${escapeHtml(dash.team_place.word)}</span>` : ""}</small>` : ""}
        </div>
      </div>
      ${selected !== userTeam() ? `<button type="button" class="identity-reset-button" data-dashboard-team-reset title="Return to ${escapeAttr(userTeam())}" aria-label="Return to ${escapeAttr(userTeam())}">Reset</button>` : ""}
    </div>
    <div class="identity-primary-bars">${rankedBarList([
      ["Overall", metrics.overall, ranks.overall, count],
      ["Offense", metrics.offense, ranks.offense, count],
      ["Defense", metrics.defense, ranks.defense, count],
      ["Depth", metrics.depth, ranks.depth, count],
    ])}</div>
    ${teamIdentityRadarChart(metrics, ranks, count)}`;
}

function dashboardTeamRecord(team) {
  const rows = standingsRows(state.data.dashboardStandings);
  const row = rows.find((candidate) => teamLabel(candidate.team) === team);
  if (!row) return "";
  const conference = row.team?.conference || "League";
  const rank = rows.filter((candidate) => candidate.team?.conference === conference).findIndex((candidate) => teamLabel(candidate.team) === team) + 1;
  return `${Number(row.wins || 0)}-${Number(row.losses || 0)} · ${conference}${rank > 0 ? ` #${rank}` : ""}`;
}

function teamIdentityRadarChart(metrics, ranks, leagueCount, options = {}) {
  const compact = Boolean(options.compact);
  const axes = [
    { key: "spacing", label: compact ? "SPACE" : "Spacing" },
    { key: "creation", label: compact ? "CREATE" : "Creation" },
    { key: "rim_pressure", label: compact ? "RIM PRESS" : "Rim pressure" },
    { key: "rebounding", label: compact ? "REBOUND" : "Rebounding" },
    { key: "rim_protection", label: compact ? "RIM PROTECT" : "Rim protect" },
    { key: "defensive_disruption", label: compact ? "DISRUPT" : "Disruption" },
  ];
  const width = compact ? 286 : 252;
  const height = compact ? 150 : 158;
  const centerX = width / 2;
  const centerY = compact ? 72 : 76;
  const radius = compact ? 43 : 52;
  const angleFor = (index) => (-Math.PI / 2) + (index * Math.PI * 2) / axes.length;
  const pointFor = (index, proportion = 1, extra = 0) => {
    const angle = angleFor(index);
    return {
      x: centerX + Math.cos(angle) * (radius * proportion + extra),
      y: centerY + Math.sin(angle) * (radius * proportion + extra),
    };
  };
  const polygon = (proportion) => axes.map((_, index) => {
    const point = pointFor(index, proportion);
    return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }).join(" ");
  const profilePoints = axes.map((axis, index) => {
    const rank = Number(ranks[axis.key]);
    const value = Number.isFinite(rank) && rank > 0
      ? clampNumber((Number(leagueCount) - rank + 1) / Math.max(1, Number(leagueCount)), 0.08, 1)
      : clampNumber(Number(metrics[axis.key] || 0), 8, 99) / 99;
    const point = pointFor(index, value);
    return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }).join(" ");
  return `
    <div class="identity-radar-panel">
      <div class="identity-radar-caption"><span>Team profile</span><small>rotation-weighted</small></div>
      <svg class="identity-radar" viewBox="0 0 ${width} ${height}" role="img" aria-label="Team profile radar chart">
        ${[0.25, 0.5, 0.75, 1].map((level) => `<polygon class="identity-radar-grid" points="${polygon(level)}" />`).join("")}
        ${axes.map((axis, index) => {
          const edge = pointFor(index);
          return `<line class="identity-radar-axis" x1="${centerX}" y1="${centerY}" x2="${edge.x.toFixed(1)}" y2="${edge.y.toFixed(1)}" />`;
        }).join("")}
        <polygon class="identity-radar-shape" points="${profilePoints}">
          <title>${escapeHtml(axes.map((axis) => `${axis.label}: ${Number(metrics[axis.key] || 0).toFixed(1)} (#${ranks[axis.key] || leagueCount}/${leagueCount})`).join(" | "))}</title>
        </polygon>
        ${axes.map((axis, index) => {
          const label = pointFor(index, 1, compact ? 14 : 18);
          const anchor = Math.abs(label.x - centerX) < 5 ? "middle" : label.x < centerX ? "end" : "start";
          const baseline = label.y < centerY - 12 ? "auto" : label.y > centerY + 12 ? "hanging" : "middle";
          const rank = Number(ranks[axis.key]);
          const rankLabel = Number.isFinite(rank) && rank > 0 ? ` #${rank}/${leagueCount}` : "";
          return `<text class="identity-radar-label" text-anchor="${anchor}" dominant-baseline="${baseline}" x="${label.x.toFixed(1)}" y="${label.y.toFixed(1)}">${escapeHtml(`${axis.label}${rankLabel}`)}</text>`;
        }).join("")}
      </svg>
    </div>`;
}

function startingFiveBlock(rows, editable) {
  ensureStartingDraft(rows);

  const draft = state.startingDraft || {};
  const allFilled = [1, 2, 3, 4, 5].every((slot) => draft[slot]);
  const hasEmpty = !allFilled;
  const changed = startingDraftChanged(rows);

  const rowClass = !allFilled
    ? "needs-fill"
    : changed
      ? "pending"
      : "set";

  return `
    <div class="section-head">
      <h3>Starting 5</h3>
      <div class="starting-actions">
        ${editable ? `<button id="autoStartingFive">Auto</button>` : `<span class="pill">Read-only</span>`}
        ${editable ? `<button id="setStartingFive" class="primary-action" ${allFilled ? "" : "disabled"}>Set</button>` : ""}
      </div>
    </div>

    <div class="staff-role-list starting-five-list ${rowClass}">
      ${[1, 2, 3, 4, 5]
        .map((slot) => startingFiveButton(slot, rows, draft[slot], editable, hasEmpty, changed))
        .join("")}
    </div>

    ${editable && state.startingPickerSlot ? startingFivePicker(rows, Number(state.startingPickerSlot)) : ""}`;
}

function ensureStartingDraft(rows) {
  const saved = savedStartingFiveMap(rows);
  const savedSignature = startingMapSignature(saved);
  const currentSignature = state.startingDraft ? startingMapSignature(state.startingDraft) : "";
  const draftStillMatchesSaved = !state.startingDraft || !state.startingSavedSignature || currentSignature === state.startingSavedSignature;

  if (!state.startingDraft || (draftStillMatchesSaved && savedSignature !== state.startingSavedSignature)) {
    state.startingDraft = { ...saved };
  }
  state.startingSavedSignature = savedSignature;
}

function startingFiveButton(slot, rows, playerId, editable, hasEmpty, changed) {
  const row = rows.find((player) => String(player.id) === String(playerId));
  const empty = !row;

  const statusClass = empty
    ? "empty"
    : changed || hasEmpty
      ? "pending"
      : "set";

  return `<button
    class="staff-role-button starting-five-button ${statusClass}"
    data-starting-slot-button="${slot}"
    ${editable ? "" : "disabled"}
    title="${empty ? "Choose starter" : "Click to clear this starter"}"
  >
    <span class="staff-role">${slot}.${row ? ` ${escapeHtml(compactPos(row.position))}` : ""}</span>
    <span class="starting-player-line">
      <strong>${row ? escapeHtml(row.name) : "Open"}</strong>
      <span class="staff-meta">${row ? `${escapeHtml(heightFromRow(row) || "—")} · ${Number(mpgFromRow(row) || 0).toFixed(0)} MPG` : "Choose starter"}</span>
    </span>
  </button>`;
}

function startingFivePicker(rows, slot) {
  const draft = state.startingDraft || {};
  const selectedIds = new Set(
    Object.entries(draft)
      .filter(([draftSlot, playerId]) => Number(draftSlot) !== slot && playerId)
      .map(([, playerId]) => String(playerId))
  );

  const available = rows.filter((row) => !selectedIds.has(String(row.id)));

  return `<div class="starting-picker">
    <div class="starting-picker-head">
      <strong>Choose Slot ${slot}</strong>
      <button data-close-starting-picker>×</button>
    </div>

    <div class="starting-picker-list">
      ${available.map((row) => `<button data-starting-pick="${escapeAttr(row.id)}">
        <strong>${escapeHtml(row.name)}</strong>
        <span>${escapeHtml(compactPos(row.position))} · ${Number(mpgFromRow(row) || 0).toFixed(0)} MPG</span>
      </button>`).join("")}
    </div>
  </div>`;
}

function savedStartingFiveMap(rows, dash = state.data.dashboard || state.data.statusDashboard || {}) {
  const saved = {};
  for (const slot of [1, 2, 3, 4, 5]) {
    const starter = rows.find((row) => Number(row.starting_slot) === slot);
    saved[slot] = starter?.id || "";
  }
  if (!startingMapComplete(saved) && Array.isArray(dash?.starting_five)) {
    for (const item of dash.starting_five) {
      const slot = Number(item.slot);
      if (slot >= 1 && slot <= 5 && item.player_id) saved[slot] = item.player_id;
    }
  }
  return saved;
}

function startingDraftChanged(rows) {
  const saved = savedStartingFiveMap(rows);
  const draft = state.startingDraft || saved;

  return [1, 2, 3, 4, 5].some(
    (slot) => String(draft[slot] || "") !== String(saved[slot] || "")
  );
}

function startingMapComplete(map) {
  return [1, 2, 3, 4, 5].every((slot) => map && map[slot]);
}

function startingMapSignature(map) {
  return [1, 2, 3, 4, 5].map((slot) => String(map?.[slot] || "")).join("|");
}

function ensureRotationDraft(rows) {
  const currentDate = state.data?.dashboard?.current_date;
  if (currentDate && state.rotationDraftDate !== currentDate) {
    state.rotationDraft = {};
    state.rotationLockedPlayerIds.clear();
    state.depthMinutesPending = false;
    state.rotationDraftDate = currentDate;
  }
  const rosterIds = new Set(rows.map(row => row.id));
  for (const id of Object.keys(state.rotationDraft)) {
    if (!rosterIds.has(id)) delete state.rotationDraft[id];
  }
  for (const id of state.rotationLockedPlayerIds) {
    if (!rosterIds.has(id)) state.rotationLockedPlayerIds.delete(id);
  }
  if (!Object.keys(state.rotationDraft).length) {
    rows.filter((row) => row.rotation_user_set).forEach((row) => state.rotationLockedPlayerIds.add(row.id));
    state.rotationDraft = Object.fromEntries(rows.map((row) => [row.id, Math.round(rotationPlanMinutes(row))]));
  } else {
    for (const row of rows) {
      if (state.rotationDraft[row.id] === undefined) state.rotationDraft[row.id] = Math.round(rotationPlanMinutes(row));
    }
  }
  rebalanceInjuredRotationDraft(rows);
}

// The sliders hold the plan: each player's minutes with everyone available, 240 in all. A player who is out keeps his
// minutes; on game nights the coach spreads them over the others (UI notes Dec 11: an injury rewrote the minutes you
// had set, and a player back from one came back to 0).
function rotationPlanMinutes(row) {
  return Number(row?.plan_minutes ?? row?.rotation_target_minutes ?? row?.coach_minutes_projection ?? row?.minutes_projection ?? 0);
}

// Out for good (a contract and a roster place only): never in the plan.
function rotationOffPlan(row) {
  return row?.out_reason === "contract_only";
}

// Shut down for the season by the coach (team out of the race). He is healthy, so his zZ menu can bring him back.
function playerShutDown(row) {
  return Boolean(row?.health?.shutdown) && !isPlayerInjured(row?.health);
}

// Players out for good give their minutes to the others. Anyone else who is out keeps his (see rotationPlanMinutes).
function rebalanceInjuredRotationDraft(rows) {
  const roster = rows.filter((row) => row?.id && !row.__summaryEmpty);
  const injured = roster.filter(rotationOffPlan);
  if (!injured.length) return;
  for (const row of injured) {
    state.rotationDraft[row.id] = 0;
    state.rotationLockedPlayerIds.delete(row.id);
  }
  const healthy = roster.filter((row) => !rotationOffPlan(row));
  for (const row of healthy) {
    state.rotationDraft[row.id] = clampNumber(Math.round(Number(state.rotationDraft[row.id] || 0)), 0, 48);
  }
  let remaining = Math.max(0, 240 - healthy.reduce((sum, row) => sum + Number(state.rotationDraft[row.id] || 0), 0));
  const weights = new Map(healthy.map((row) => [
    row.id,
    Math.max(
      0.25,
      Number(state.rotationDraft[row.id] || 0),
      rotationPlanMinutes(row),
      Number(rating(row, "overall") || 0) / 12,
    ),
  ]));
  while (remaining > 0 && healthy.some((row) => Number(state.rotationDraft[row.id] || 0) < 48)) {
    const candidate = healthy
      .filter((row) => Number(state.rotationDraft[row.id] || 0) < 48)
      .sort((left, right) => {
        const leftScore = Number(weights.get(left.id) || 0) / (Number(state.rotationDraft[left.id] || 0) + 1);
        const rightScore = Number(weights.get(right.id) || 0) / (Number(state.rotationDraft[right.id] || 0) + 1);
        return rightScore - leftScore || String(left.name || "").localeCompare(String(right.name || ""));
      })[0];
    if (!candidate) break;
    state.rotationDraft[candidate.id] = Number(state.rotationDraft[candidate.id] || 0) + 1;
    remaining -= 1;
  }
}

// Players whose slider you moved yourself since the minutes were last set. Kept with the draft itself, so every place
// that starts a fresh draft starts a fresh list too.
function rotationEditedIds() {
  if (state.rotationEdited?.draft !== state.rotationDraft) state.rotationEdited = {draft: state.rotationDraft, ids: new Set()};
  return state.rotationEdited.ids;
}

// A slider pushed past what is left takes the extra from your other players, in proportion to their minutes, instead
// of stopping short (UI notes Dec 11: a player at 0 could not be given any minutes once the others held all 240). The
// coach's own fill-ins give theirs first (adjustRotationMinutes). The others are measured from where they were when the
// drag began, so dragging back down gives back what was taken.
function makeRoomForMinutes(playerId, value, start, rows) {
  const id = String(playerId);
  const available = new Set(rows.filter((row) => row?.id && !row.__summaryEmpty && !rotationOffPlan(row)).map((row) => String(row.id)));
  const others = [...start.locked].map(String).filter((other) => other !== id && available.has(other));
  for (const other of others) {
    state.rotationDraft[other] = Math.round(Number(start.draft[other] || 0));
    state.rotationLockedPlayerIds.add(other);
  }
  const total = others.reduce((sum, other) => sum + state.rotationDraft[other], 0);
  const over = Math.round(total + Number(value) - 240);
  if (over <= 0 || total <= 0) return;
  const shares = others.map((other) => {
    const now = state.rotationDraft[other], exact = (over * now) / total;
    return {other, now, cut: Math.min(now, Math.floor(exact)), rest: exact - Math.floor(exact)};
  });
  let left = over - shares.reduce((sum, share) => sum + share.cut, 0);
  for (const share of [...shares].sort((a, b) => b.rest - a.rest || b.now - a.now)) {
    if (left <= 0) break;
    if (share.cut < share.now) { share.cut += 1; left -= 1; }
  }
  for (const share of shares) state.rotationDraft[share.other] = share.now - share.cut;
}

function autofillRotationDraft(rows) {
  const roster = rows.filter((row) => row?.id && !row.__summaryEmpty);
  const rosterIds = new Set(roster.map((row) => row.id));
  for (const playerId of [...state.rotationLockedPlayerIds]) {
    if (!rosterIds.has(playerId)) state.rotationLockedPlayerIds.delete(playerId);
  }
  for (const row of roster) {
    if (rotationOffPlan(row)) {
      state.rotationDraft[row.id] = 0;
      state.rotationLockedPlayerIds.delete(row.id);
    }
  }

  // Players who are out are in the plan too, with the coach's minutes for them at full strength.
  const available = roster.filter((row) => !rotationOffPlan(row));
  const locked = available.filter((row) => state.rotationLockedPlayerIds.has(row.id));
  const unlocked = available.filter((row) => !state.rotationLockedPlayerIds.has(row.id));
  const lockedTotal = locked.reduce((sum, row) => sum + Number(state.rotationDraft[row.id] || 0), 0);
  let remaining = Math.max(0, 240 - lockedTotal);

  const automaticMinutes = new Map(unlocked.map((row) => [
    row.id,
    Math.max(0, Number(row.coach_plan_minutes ?? row.automatic_minutes_projection ?? row.rotation_target_minutes ?? row.coach_minutes_projection ?? row.minutes_projection ?? 0)),
  ]));
  const automaticTotal = [...automaticMinutes.values()].reduce((sum, value) => sum + value, 0);
  if (locked.length === 0 && Math.round(automaticTotal) === 240) {
    for (const row of available) {
      state.rotationDraft[row.id] = Math.round(automaticMinutes.get(row.id) || 0);
    }
    return;
  }

  for (const row of unlocked) state.rotationDraft[row.id] = 0;

  const weights = new Map(unlocked.map((row) => [
    row.id,
    Math.max(0.25, Number(automaticMinutes.get(row.id) || 0)),
  ]));
  while (remaining > 0 && unlocked.some((row) => Number(state.rotationDraft[row.id] || 0) < 48)) {
    const candidate = unlocked
      .filter((row) => Number(state.rotationDraft[row.id] || 0) < 48)
      .sort((a, b) => {
        const aScore = Number(weights.get(a.id) || 0) / (Number(state.rotationDraft[a.id] || 0) + 1);
        const bScore = Number(weights.get(b.id) || 0) / (Number(state.rotationDraft[b.id] || 0) + 1);
        return bScore - aScore || String(a.name || "").localeCompare(String(b.name || ""));
      })[0];
    if (!candidate) break;
    state.rotationDraft[candidate.id] = Number(state.rotationDraft[candidate.id] || 0) + 1;
    remaining -= 1;
  }
}

// A manual substitution starts from the rotation on screen. Re-running the coach's
// whole allocation here used to replace even a saved youth rotation on the first nudge.
function rotationPositions(row) {
  const slots = {PG: [1], SG: [2], SF: [3], PF: [4], C: [5], G: [1, 2], F: [3, 4], GF: [2, 3], FC: [4, 5]};
  return String(row.position || "").toUpperCase().split(/[^A-Z]+/).flatMap(p => slots[p] || []);
}

function rotationDragStart(playerId) {
  const edited = rotationEditedIds();
  const last = state.rotationEdited.last;
  // Re-grabbing the same slider (or stepping with the keyboard) is one reversible edit.
  if (last?.playerId === playerId) return last;
  return {playerId, draft: {...state.rotationDraft}, locked: new Set(state.rotationLockedPlayerIds), edited: new Set(edited)};
}

function adjustRotationMinutes(playerId, value, start, rows) {
  const roster = rows.filter(row => row.id && !row.__summaryEmpty && !rotationOffPlan(row));
  const target = roster.find(row => row.id === playerId);
  if (!target) return;
  const draft = state.rotationDraft;
  const edited = rotationEditedIds();
  state.rotationEdited.last = start;
  const locks = state.rotationLockedPlayerIds;
  locks.clear();
  for (const id of start.locked) locks.add(id);
  for (const row of roster) draft[row.id] = Number(start.draft[row.id] || 0);
  const previous = draft[playerId];
  const minimum = roster.length <= 5 ? 48 : 0;
  draft[playerId] = clampNumber(Math.round(value), minimum, 48);
  let gap = 240 - roster.reduce((sum, row) => sum + draft[row.id], 0);
  if (draft[playerId] === previous) {
    if (!start.edited?.has(playerId)) edited.delete(playerId);
    return;
  }
  locks.add(playerId);
  edited.add(playerId);
  if (!gap) return;

  const direction = Math.sign(gap);
  const slots = rotationPositions(target);
  const pool = [];
  for (const row of roster) {
    if (row === target) continue;
    const id = row.id, now = draft[id], starter = Boolean(row.is_starting_five);
    const distance = Math.min(3, ...rotationPositions(row).flatMap(p => slots.map(q => Math.abs(p - q))));
    // Protect explicit assignments first. Keep a player who is out in the full-strength
    // plan. On a short roster use him only after the other coach assignments.
    const absent = isPlayerInjured(row.health) || row.health?.user_rest || row.health?.shutdown;
    const priority = (locks.has(id) ? 100 : 0) + (absent ? 40 : 0);
    const coach = Number(row.coach_plan_minutes ?? row.automatic_minutes_projection ?? now);
    const role = distance * 3 + (starter ? 2 : 0);
    const add = (rank, room) => {
      if (room > 0) pool.push({id, rank: priority + rank, room, coach, now});
    };
    if (direction < 0) {
      if (locks.has(id)) continue; // proportional fallback below if everyone else is exhausted
      // A reserve at the same position gives way first. Prefer another reserve
      // to taking a starter all the way out of the rotation.
      const floor = starter ? Math.min(now, 26) : 0;
      add(role, now - floor);
      add(12 + distance, floor);
    } else {
      // Cover a reduction with players already in the rotation before calling on
      // the deep bench. Don't run someone to 48 while there are normal options.
      const normal = Math.min(38, Math.max(starter ? 36 : 28, Math.round(coach)));
      add(role + (now ? 0 : coach ? 4 : 7), normal - now);
      add(20 + distance, 48 - Math.max(now, normal));
    }
  }
  pool.sort((a, b) => a.rank - b.rank || (direction > 0 ? b.coach - a.coach : a.coach - b.coach)
    || b.now - a.now || String(a.id).localeCompare(String(b.id)));
  for (const option of pool) {
    if (!gap) break;
    const move = direction * Math.min(Math.abs(gap), option.room);
    draft[option.id] += move;
    gap -= move;
  }
  if (gap < 0) makeRoomForMinutes(playerId, draft[playerId], start, rows);
}

function syncRotationInputs(root = els.content) {
  root.querySelectorAll("[data-minute-player]").forEach((input) => {
    const playerId = input.dataset.minutePlayer;
    const value = clampNumber(Number(state.rotationDraft[playerId] || 0), 0, 48);
    input.value = String(value);
    input.classList.toggle("user-locked", state.rotationLockedPlayerIds.has(playerId));
    input.closest(".season-minute-slider")?.classList.toggle("user-locked", state.rotationLockedPlayerIds.has(playerId));
    const reset = input.closest(".season-minute-control")?.querySelector("[data-minute-reset-player]");
    // Written only when it changes: writing the same value still counted as a change and restyled the page.
    if (reset && reset.hidden !== !state.rotationLockedPlayerIds.has(playerId)) reset.hidden = !state.rotationLockedPlayerIds.has(playerId);
    const fill = input.closest(".season-minute-slider")?.querySelector(".season-minute-fill");
    if (fill) fill.style.width = `${(value / 48 * 100).toFixed(2)}%`;
    if (input.dataset.minuteSaved !== undefined) globalThis.HomeDepth?.markMinutes?.(input, value);
    const output = input.closest(".season-minute-control")?.querySelector("[data-minute-output]")
      || Array.from(root.querySelectorAll("[data-minute-output]")).find((node) => node.dataset.minuteOutput === playerId)
      || input.closest(".rotation-row")?.querySelector("output");
    // The Home depth chart shows its number through an attribute (data-v, drawn by its stylesheet): changing text in the
    // page made the browser restyle the whole page, about 80 ms a step while dragging (UI notes Dec 7, 9th batch).
    if (output?.hasAttribute("data-v")) { if (output.dataset.v !== String(value)) output.dataset.v = String(value); }
    else if (output && output.textContent !== String(value)) output.textContent = String(value);
  });
  // Only a table on screen is re-sorted (UI notes Dec 7, 9th batch): re-sorting the hidden full table on every step of
  // a Home slider cost about 65 ms a step. A hidden one is put in order when the slider is let go.
  const shown = (table) => !table.closest("[hidden]");   // no layout read: that forced a whole-page layout too
  if (root.matches?.(".season-minutes-table") && shown(root)) reorderMinutesTable(root);
  root.querySelectorAll(".season-minutes-table").forEach((table) => { if (shown(table)) reorderMinutesTable(table); });
}

function summaryLeaderRotator(limit = 5, expanded = false, options = {}) {
  const fields = state.data.dashboardSummaryLeaders?.fields || [];
  const slides = fields.map((field, fieldIndex) => {
    const leaders = (field.leaders || []).slice(0, limit);
    const label = field.label || field.key || "Field";
    return `
      <div class="summary-leader-slide ${expanded ? "journey-expanded-list" : ""} ${fieldIndex === 0 ? "active" : ""}" data-field-label="${escapeAttr(label)}">
        <ol class="summary-leader-list">
          ${leaders.map((leader, index) => `
            <li>
              <span class="summary-rank">${index + 1}</span>
              <span class="summary-player">
                <strong>${escapeHtml(leader.player_name || "Unknown")}</strong>
                <small>${escapeHtml([leader.team_abbrev, leader.position, leader.age ? `age ${leader.age}` : "", leader.height].filter(Boolean).join(", "))}</small>
              </span>
              <em>${Number(leader.value || 0).toFixed(1)}</em>
            </li>
          `).join("") || `<li class="empty">No league leaders available.</li>`}
        </ol>
      </div>`;
  }).join("");

  return `
    ${options.header === false ? "" : `<div class="section-head summary-leader-head">
      <h3>League Leader:</h3>
      <select id="summaryLeaderSelect" aria-label="League leader category">
        ${fields.map((field, index) => `<option value="${index}">${escapeHtml(field.label || field.key || "Field")}</option>`).join("")}
      </select>
    </div>`}
    <div class="summary-leader-rotator" data-summary-leader-rotator>
      <div class="summary-leader-track">
        ${slides || `<div class="empty">No league leaders available.</div>`}
      </div>
    </div>
    <div class="rotator-progress"><span></span></div>`;
}

function dashboardPlayerSummaryTable(rows) {
  ensureRotationDraft(rows);
  const seasons = contractSeasons(rows).slice(0, 4);
  const dash = state.data.dashboard || {};
  const editable = !state.hydrating && teamLabel(dash.team || state.dashboardTeam) === userTeam();
  const contractChartView = state.dashboardContractView === "chart";
  return `
    <div class="section-head summary-head">
      <div class="roster-command-title">
        <div>
          <h3>Ratings <span>/</span> Season Box Score <span>/</span> Contracts</h3>
        </div>
        <span class="roster-context">${escapeHtml(state.home?.save?.current_date || "")}</span>
      </div>
      <div class="summary-stat-head" aria-hidden="true"></div>
      <div class="summary-contract-head">
        <button type="button" class="summary-contract-toggle" data-summary-contract-toggle aria-label="Switch contract display" title="Switch to ${contractChartView ? "table" : "chart"} view">${contractChartView ? "Chart" : "Table"}</button>
      </div>
    </div>
    <div class="dashboard-mini-table${contractChartView ? " summary-contract-chart-mode" : ""}">
      ${contractChartView
        ? `<div class="summary-core-table">${dashboardPlayerSummaryTableInner(rows, seasons, editable)}</div>
          <div class="summary-contract-chart">${summaryContractChart(rows, seasons, dash)}</div>`
        : dashboardPlayerSummaryTableInner(rows, seasons, editable)}
    </div>`;
}

function dashboardPlayerSummaryTableInner(summaryRows, seasons, editable, options = {}) {
  const includeContracts = options.includeContracts !== false;
  const extensionWindowOpen = Boolean(state.data.dashboard?.extension_window_open);
  const headers = ["Player", "Pos", "Height", "Age", "OVR", "OFF", "DEF", "Shot", "Create", "Space", "Pass", "Reb", "Rim", "Ath", "GP", "Set", "MPG", "PTS", "REB", "AST", "STL", "BLK", "TO", ...(includeContracts ? seasons : [])];
  return table(headers, summaryRows, (row) => [
        summaryPlayerNameCell(row, true),
        compactPos(row.position),
        heightFromRow(row) || "—",
        row.age ?? "—",
        html(compactRatingBar(rating(row, "overall"))),
        html(compactRatingBar(row.offense ?? row.ratings?.offense ?? averageNumber([row.ratings?.shooting,row.ratings?.creation,row.ratings?.passing].filter(value=>value!=null),0))),
        html(compactRatingBar(rating(row, "defense"))),
        tieredRating(rating(row, "shooting"), "shooting", state.data.dashboard?.rating_tertiles),
        tieredRating(rating(row, "creation"), "creation", state.data.dashboard?.rating_tertiles),
        tieredRating(rating(row, "spacing") || rating(row, "range"), "range", state.data.dashboard?.rating_tertiles),
        tieredRating(rating(row, "passing"), "passing", state.data.dashboard?.rating_tertiles),
        tieredRating(rating(row, "rebounding"), "rebounding", state.data.dashboard?.rating_tertiles),
        tieredRating(rating(row, "rim_deterrence"), "rim_deterrence", state.data.dashboard?.rating_tertiles),
        tieredRating(rating(row, "athleticism"), "athleticism", state.data.dashboard?.rating_tertiles),
        row.gp_display || `${Number(row.games || 0)}/${Number(row.team_games || 0)}`,
        rotationSliderCell(row, editable),
        Number(mpgFromRow(row) || 0).toFixed(1),
        statNumber(row, "points"),
        statNumber(row, "rebounds"),
        statNumber(row, "assists"),
        statNumber(row, "steals"),
        statNumber(row, "blocks"),
        statNumber(row, "turnovers"),
        ...(includeContracts ? seasons.map((season) => summaryContractSalaryCell(row, season, editable, extensionWindowOpen)) : []),
      ], "dashboard-player-summary");
}

function summaryContractChart(rows, seasons, dash) {
  if (!rows.length || !seasons.length) return `<div class="empty">No contract data loaded.</div>`;
  const source = dash.cap_by_year || {};
  const known = Object.values(source);
  const tax = known.find(cap => Number(cap.tax_line_millions) > 0)?.tax_line_millions || 190;
  const hard = known.find(cap => Number(cap.hard_cap_millions) > 0)?.hard_cap_millions || 230;
  const capByYear = Object.fromEntries(seasons.map(season => {
    const cap = source[season] || {};
    return [season, {
      ...cap,
      tax_line_millions: Number(cap.tax_line_millions) > 0 ? cap.tax_line_millions : tax,
      hard_cap_millions: Number(cap.hard_cap_millions) > 0 ? cap.hard_cap_millions : hard,
    }];
  }));
  return salaryHorizonChart({seasons, rows, capByYear, room: true});
}

// room: outline the space left under the tax line and under the hard cap above each year's payroll (UI notes Dec 10), for
// the team payroll charts; the trade and player charts leave it off.
function salaryHorizonChart({seasons=[],rows=[],capByYear={},highlightPlayerId='',payrollByYear={},offer=false,className='',scaleMaximum=null,colorPlayerIds=[],markIds={},room=false,fitRoom=false}={}) {
  const horizon=[...seasons].slice(0,4);
  while(horizon.length<4) horizon.push(`Year ${horizon.length+1}`);
  const colorIds = [...new Set([...colorPlayerIds,...rows.map((row,index)=>String(row.id||row.player_id||index))])].sort();
  // Stack order: biggest contract (over the whole horizon) at the bottom, the same order every year.
  const stackTotal=new Map(rows.map((row,index)=>[String(row.id||row.player_id||index),horizon.reduce((sum,season)=>sum+Number(row.salary_by_year?.[season]||0),0)]));
  const values=horizon.map(season=>{
    const cap=capByYear?.[season]||{};
    const salaries=rows.map((row,index)=>{const id=String(row.id||row.player_id||index);return {id,name:row.name||row.player_name||row.full_name||'',salary:Number(row.salary_by_year?.[season]||0),index:colorIds.indexOf(id),option:contractOptionFor(row,season)};}).filter(item=>item.salary>0).sort((a,b)=>(stackTotal.get(b.id)||0)-(stackTotal.get(a.id)||0)||a.id.localeCompare(b.id));
    // Each player keeps one colour and one place in the stack every year, so a contract carrying over reads as the
    // same block moving right (taste deck 2026-11-23).
    const known=salaries.reduce((sum,item)=>sum+item.salary,0);
    const payroll=Number(payrollByYear?.[season] ?? cap.salary_total_millions ?? known);
    return {season,cap,salaries,payroll:Math.max(payroll,known),remainder:Math.max(0,payroll-known)};
  });
  // Option years are striped, and the legend names only the kinds this chart shows.
  const optionKeys=['team','player'].filter(who=>values.some(({salaries})=>salaries.some(item=>item.option?.who===who&&(!highlightPlayerId||item.id===String(highlightPlayerId)))));
  const maximum=Number(scaleMaximum)>0 ? Number(scaleMaximum) : Math.max(1,...values.flatMap(({cap,payroll})=>[payroll,Number(cap.tax_line_millions||0),Number(cap.hard_cap_millions||0)]))*1.06;
  const pct=value=>clampNumber(Number(value||0)/maximum*100,0,100);
  return `<div class="salary-horizon-chart${className?` ${escapeAttr(className)}`:''}${highlightPlayerId?' is-player-focus':''}${offer?' is-offer':''}">${values.map(({season,cap,salaries,payroll,remainder})=>{
    let segments=salaries;
    if(highlightPlayerId){
      const focus=salaries.filter(item=>item.id===String(highlightPlayerId));
      const other=salaries.filter(item=>item.id!==String(highlightPlayerId)).reduce((sum,item)=>sum+item.salary,0)+remainder;
      segments=[...(other>0?[{id:'other',salary:other,index:-1}]:[]),...focus];
    } else if(remainder>0) {
      const waived = Math.min(remainder, Number(cap.waived_salary_millions || 0));
      segments=[...(remainder>waived?[{id:'other',salary:remainder-waived,index:-1}]:[]),
        ...waivedSegments(cap,waived),...segments];
    }
    const tax=Number(cap.tax_line_millions||0),hard=Number(cap.hard_cap_millions||0);
    const focusedSalary=salaries.find(item=>item.id===String(highlightPlayerId))?.salary||0;
    const displaySalary=highlightPlayerId?focusedSalary:payroll;
    // Two outlined blocks over the stack: the room up to the tax line inside the room up to the hard cap. The amount sits
    // in each when the block is tall enough to hold it; the full sentence is on hover.
    const roomBox=(kind,top,words,labelRoom)=>{
      // fitRoom (the talks and signing charts): the label sits in the space clear of the next cap line, and CSS
      // leaves it out when that space is shorter than the text.
      const space=top-payroll, height=pct(top)-pct(payroll);
      if(!room||highlightPlayerId||!(top>0)||!(space>0.05)||!(height>0)) return '';
      return `<i class="salary-room is-${kind}" style="bottom:${pct(payroll)}%;height:${height}%" title="${escapeAttr(`${money(space)} under ${words} (${money(top)})`)}">${fitRoom?`<div class="salary-room-clear" style="height:${clampNumber(labelRoom/height*100,0,100)}%"><span>${escapeHtml(money(space))}</span></div>`:labelRoom>=5?`<span>${escapeHtml(money(space))}</span>`:''}</i>`;
    };
    const roomBoxes=roomBox('hard',hard,'the hard cap',pct(hard)-pct(Math.max(payroll,tax)))+roomBox('tax',tax,'the tax line',pct(tax)-pct(payroll));
    return `<div class="salary-horizon-year"><span>${escapeHtml(shortSeasonLabel(season))}</span><div class="salary-horizon-column" role="img" aria-label="${escapeAttr(`${season} payroll ${money(payroll)}, tax ${money(tax)}, hard cap ${money(hard)}`)}">${roomBoxes}<div class="salary-horizon-stack" style="height:${pct(payroll)}%">${segments.map(item=>`<i class="salary-segment salary-segment-${item.index<0?'other':item.index%15}${item.id===String(highlightPlayerId)?' is-highlighted':''}${item.option?` is-option is-${item.option.who}-option`:''}${markIds[item.id]?` ${markIds[item.id]}`:''}" data-player-id="${escapeAttr(item.id)}" style="height:${payroll?clampNumber(item.salary/payroll*100,0,100):0}%" title="${escapeAttr(item.id==='other'?`Other payroll: ${money(item.salary)}`:`${money(item.salary)} · ${item.name || 'Unknown player'}${item.option?`\n${contractOptionMeaning(item.option,item.salary)}`:''}`)}"></i>`).join('')}</div>${tax?`<b class="salary-tax-line" style="bottom:${pct(tax)}%"></b>`:''}${hard?`<b class="salary-hard-line" style="bottom:${pct(hard)}%"></b>`:''}</div><strong>${displaySalary?money(displaySalary):'—'}</strong></div>`;
  }).join('')}<div class="salary-horizon-legend"><span>Tax</span><span>Hard cap</span>${room&&!highlightPlayerId?'<em class="salary-legend-room">Room under each</em>':''}${optionKeys.map(who=>`<em class="salary-legend-option is-${who}-option">${who==='team'?'Team option':'Player option'}</em>`).join('')}</div></div>`;
}

// Waived, bought-out and stretched money, one block per contract with whose it is, what kind and how long it runs.
function waivedSegments(cap,waived) {
  if(!(waived>0)) return [];
  let left=waived;
  const parts=(cap.waived_items||[]).filter(item=>Number(item.amount_millions)>0).map(item=>{
    const salary=Math.min(left,Number(item.amount_millions));
    left-=salary;
    return {id:`waived:${item.player_id||item.name}`,name:`${item.name||'Unknown player'}: ${String(item.kind||'Waived').toLowerCase()} salary, through ${shortSeasonLabel(item.last_season||'')}`,salary,index:-1};
  }).filter(item=>item.salary>0);
  if(left>0.005) parts.push({id:'waived',name:`Other waived salary${Number(cap.unverified_waived_reserve_millions)>0?' (includes unverified reserves)':''}`,salary:left,index:-1});
  return parts;
}

// Dialog title-bar icon: the dialog's own coloured icon when it has one (window-icons.js "modal:<kind>"),
// otherwise the plain window mark. Trade dialogs keep the plain mark.
function modalWindowMark(kind) {
  const key = `modal:${kind}`;
  if (window.WindowIcons?.typeFor(key)) return `<span class="card-board-window-mark has-window-icon" aria-hidden="true">${window.WindowIcons.svg(key)}</span>`;
  return `<span class="card-board-window-mark" aria-hidden="true"></span>`;
}

// Offensive and defensive roles (the player's primary roles), as colour-coded chips so a team's deployment reads at
// a glance: handlers blue, shooters and connectors green, bigs warm; on the other end guards purple, wings teal, the
// rim protector red-brown and "hidden" assignments grey (playtest 2026-11-22).
const PLAYER_ROLE_CHIPS = {
  "Primary Ball Handler": ["Primary handler", "off-handler-1"], "Secondary Ball Handler": ["Secondary handler", "off-handler-2"],
  "Movement Ball Handler": ["Movement handler", "off-handler-3"], "Spot Up Shooter": ["Spot-up shooter", "off-wing-1"],
  "Movement Shooter": ["Movement shooter", "off-wing-2"], "Connector": ["Connector", "off-wing-3"],
  "Rollman": ["Roll man", "off-big-1"], "Versatile Big": ["Versatile big", "off-big-2"],
  "On-Ball Guard": ["On-ball guard", "def-guard-1"], "Disruptor": ["Disruptor", "def-guard-2"],
  "Versatile Stopper": ["Versatile stopper", "def-wing-1"], "Mobile Forward": ["Mobile forward", "def-wing-2"],
  "Hidden": ["Hidden", "def-hidden"], "Rim Protector": ["Rim protector", "def-big-1"],
};
function playerRoleChip(role) {
  if (!role) return "—";
  const [label, tone] = PLAYER_ROLE_CHIPS[role] || [String(role), "unknown"];
  return `<span class="role-chip role-${tone}" title="${escapeAttr(role)}">${escapeHtml(label)}</span>`;
}

// Salary marks on the offer slider (playtest 2026-11-23): his price, the market ask and the minimum sit on the track
// where they fall, and a click sets the salary there. They replace a row of quick-set buttons under the slider.
function salaryMarksMarkup(marks) {
  return `<div class="salary-marks">${marks.map(({ label, value, attr, attrValue, title }) => `<button type="button" class="salary-mark" ${attr}="${escapeAttr(attrValue ?? value)}" data-salary-mark-value="${escapeAttr(value)}" title="${escapeAttr(title || `${label}: ${money(value)}`)}" aria-label="${escapeAttr(`Set salary to ${label.toLowerCase()}, ${money(value)}`)}"><i aria-hidden="true"></i><span>${escapeHtml(label)}</span></button>`).join("")}</div>`;
}

function positionSalaryMarks(scope) {
  scope.querySelectorAll(".salary-track").forEach((track) => {
    const range = track.querySelector('input[type="range"]');
    if (!range) return;
    const min = Number(range.min), max = Number(range.max);
    const marks = [...track.querySelectorAll(".salary-mark")]
      .map((mark) => ({ mark, value: Number(mark.dataset.salaryMarkValue) }))
      .sort((a, b) => a.value - b.value);
    const rows = [-1, -1, -1];  // where the last label of each of the three rows sits
    marks.forEach(({ mark, value }) => {
      mark.hidden = !Number.isFinite(value);
      if (mark.hidden) return;
      const span = max - min;
      // Out of reach (above the most you can pay, or below the floor): pinned to that end, muted, with an arrow.
      const above = value > max + 1e-9, below = value < min - 1e-9;
      const share = above ? 1 : below ? 0 : span > 0 ? (value - min) / span : 0;
      mark.classList.toggle("is-off", above || below);
      mark.dataset.side = above ? "above" : below ? "below" : "";
      mark.style.left = `calc(8px + (100% - 16px) * ${share.toFixed(4)})`;
      // Labels at either end of the track lean inward so they stay inside it.
      mark.classList.toggle("is-start", share < 0.12);
      mark.classList.toggle("is-end", share > 0.88);
      // A mark close to the one before it drops its label a row (or two), so labels never overlap. A label is about
      // 70px wide, and one at the left end leans right, so on a narrow track the gap has to be bigger.
      const room = (last) => (track.clientWidth ? Math.max(0.18, (last < 0.12 ? 100 : 72) / track.clientWidth) : 0.18);
      let row = rows.findIndex((last) => last < 0 || share - last >= room(last));
      if (row < 0) row = rows.length - 1;
      mark.classList.toggle("is-low", row === 1);
      mark.classList.toggle("is-lower", row === 2);
      rows[row] = share;
    });
  });
}

// A contract is always one field: salary per season × years (playtest 2026-11-22).
function contractLabel(salaryMillions, years) {
  const salary = Number(salaryMillions);
  if (!Number.isFinite(salary) || salary <= 0) return "—";
  return `${money(salary)}${Number(years) > 0 ? ` × ${Number(years)}` : ""}`;
}

// Option years. The server's option_by_year (season -> kind) marks salary that is still someone's choice, not money
// already signed: a team option is the team's call, a player option or early termination the player's (user,
// 2026-12-06: Edgecombe's rookie option years read as a signed three-year deal). Exercised options are plain years.
const CONTRACT_OPTION_KINDS = {
  team_option: {name: "Team option", who: "team"},
  rookie_option: {name: "Team option", who: "team"},
  player_option: {name: "Player option", who: "player"},
  early_termination: {name: "Early termination option", who: "player"},
};

function contractOptionFor(row, season) {
  const kind = row?.option_by_year?.[season];
  return kind ? {kind, season, ...(CONTRACT_OPTION_KINDS[kind] || {name: "Option", who: "team"})} : null;
}

// One sentence on whose choice it is and what it decides (titles and tooltips).
function contractOptionMeaning(option, salary) {
  if (!option) return "";
  const year = shortSeasonLabel(option.season);
  const pay = Number(salary) > 0 ? ` at ${money(salary)}` : "";
  if (option.kind === "early_termination") return `${year}: early termination option. He may end his contract before this season; not guaranteed yet.`;
  return option.who === "player"
    ? `${year}: player option. He chooses to play this season${pay} or become a free agent; not guaranteed yet.`
    : `${year}: team option${option.kind === "rookie_option" ? " (rookie scale)" : ""}. The team chooses to keep him${pay} or let him go; not guaranteed yet.`;
}

// The contract season the game counts in today (offseason_calendar.contract_season): it moves to the next season the
// day the offseason opens (June 17), while the save's own season label waits for the October rollover. Contract text
// counts from it, so a finished season is never part of a deal still to pay (Pass 4). The server sends it when known.
function contractSeasonNow() {
  if (typeof state === "undefined") return "";
  const save = state?.home?.save || {};
  return String(save.contract_season || state?.data?.dashboard?.contract_season || save.season || "");
}

// Seasons where a later deal begins inside one contract (an extension signed while the old deal ran): the server's
// deal_starts (save.contract_deal_starts), or the starts of the trade lists' contract_terms, split at the same seasons.
function contractDealStarts(row) {
  if (Array.isArray(row?.deal_starts)) return row.deal_starts.map(String);
  return (row?.contract_terms || []).map((term) => String(term?.start_season || "")).filter(Boolean);
}

// A deal's length counts signed years only, then names the option years after them: "$11.7M × 2" + "team option".
// Signed years split where a later deal begins, never at a raise: "$43.7M × 1, $56.4M × 2" (the trade lists' format,
// user-requested). Returns {signed, options, deals, text, title}; `from` is the first season to count (this season).
function contractSpan(row, from = contractSeasonNow()) {
  const paid = Object.entries(row?.salary_by_year || {})
    .filter(([season, value]) => (!from || season >= from) && Number(value) > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  const starts = new Set(contractDealStarts(row));
  const signed = paid.filter(([season]) => !contractOptionFor(row, season));
  const options = paid.map(([season, value]) => ({...contractOptionFor(row, season), salary: Number(value)})).filter((option) => option.kind);
  const deals = [];
  for (const [season, value] of signed) {
    if (!deals.length || starts.has(season)) deals.push({start: season, salary: Number(value), years: 1});
    else deals[deals.length - 1].years += 1;
  }
  const base = !paid.length ? "—" : deals.length ? deals.map((deal) => contractLabel(deal.salary, deal.years)).join(", ") : money(paid[0][1]);
  const kinds = [...new Set(options.map((option) => option.name))];
  const words = kinds.map((name) => {
    const count = options.filter((option) => option.name === name).length;
    return count > 1 ? `${count} ${name.toLowerCase()}s` : name.toLowerCase();
  }).join(" + ");
  // Every season with its salary (the raises), where an extension begins, and the option years.
  const schedule = paid.map(([season, value], index) => {
    const option = contractOptionFor(row, season);
    const note = option ? option.name.toLowerCase() : index > 0 && starts.has(season) ? "extension begins" : "";
    return `${shortSeasonLabel(season)} ${money(value)}${note ? ` (${note})` : ""}`;
  }).join(" · ");
  return {signed: signed.length, options, deals, base, words, text: words ? `${base} + ${words}` : base, title: schedule};
}

// The same as markup: the signed part, then the option part in its own colour (team options blue, player options pink).
// `stacked` puts the option part on its own line (narrow columns). "$X × N" never breaks inside itself.
function contractSpanMarkup(row, from = contractSeasonNow(), {stacked = false} = {}) {
  const span = contractSpan(row, from);
  const base = escapeHtml(span.base).replaceAll(" × ", "\u00a0×\u00a0");
  if (!span.options.length) return `<span title="${escapeAttr(span.title)}">${base}</span>`;
  const who = span.options.every((option) => option.who === "player") ? "player" : span.options.every((option) => option.who === "team") ? "team" : "mixed";
  const tip = [span.title, ...span.options.map((option) => contractOptionMeaning(option, option.salary))].join("\n");
  const tag = stacked ? "small" : "span";
  return `<span class="contract-span${stacked ? " is-stacked" : ""}" title="${escapeAttr(tip)}">${base}<${tag} class="contract-option-words is-${who}-option"> + ${escapeHtml(span.words)}</${tag}></span>`;
}

function playerHeadshotMarkup(row, className = "player-headshot") {
  // Prospects show their real photo, a generated face or a stock photo (faces.py) when the server sends one; blank portrait otherwise.
  if (row.is_prospect && !String(row.headshot_url || "").trim()) return `<span class="player-headshot-frame prospect-profile-placeholder" aria-label="Blank profile portrait"><svg class="${escapeAttr(className)}" viewBox="0 0 220 160" role="img" aria-label="Blank profile portrait"><rect width="220" height="160" fill="#e4e8eb"/><circle cx="110" cy="57" r="32" fill="#a9b3bc"/><path d="M43 160v-10c0-39 30-61 67-61s67 22 67 61v10" fill="#a9b3bc"/></svg></span>`;
  const source = String(row.headshot_url || "").trim();
  if (!source) return "";
  return `<span class="player-headshot-frame" aria-hidden="true"><img class="${escapeAttr(className)}" src="${escapeAttr(source)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></span>`;
}

function summaryPlayerNameCell(row, interactive = false, includePortrait = false) {
  const name = row.name || "";
  if (!interactive) {
    return isPlayerInjured(row.health) || playerHasRust(row.health) ? html(playerNameWithInjuryMarkup(row, name)) : name;
  }
  const portrait = includePortrait ? playerHeadshotMarkup(row, "roster-player-headshot") : "";
  return html(`<button class="summary-player-card-button${includePortrait ? " roster-player-card-button" : ""}" data-dashboard-player-card="${escapeAttr(row.id)}" aria-label="Open player card for ${escapeAttr(name)}">${portrait}${playerNameWithInjuryMarkup(row, name)}</button>`);
}

function playerInjuryStatusMarkup(row) {
  if (!isPlayerInjured(row.health)) return "";
  const games = injuryGamesRemaining(row);
  const back = games === null && typeof injuryReturnWords === "function" ? injuryReturnWords(row) : "";
  const description = games === null ? `Injured${back ? `, ${back}` : ""}` : `Injured, ${games} game${games === 1 ? "" : "s"} remaining`;
  return `<span class="season-injury-status" role="img" aria-label="${escapeAttr(description)}" title="${escapeAttr(description)}"><span aria-hidden="true">✚</span>${games === null ? "" : `<span>${games}</span>`}</span>`;
}

// PLAYERS-AS-PEOPLE: a mark after the name of one of your players who has said something (Restless, Unhappy, Wants
// out), with his reason on hover. Content players carry no mark.
function playerMoodMarkup(mood) {
  if (!mood || !mood.stage || mood.stage === "content") return "";
  const text = [mood.word, mood.reason].filter(Boolean).join(": ");
  return `<span class="player-mood-mark is-${escapeAttr(mood.stage)}" role="img" aria-label="${escapeAttr(text)}" title="${escapeAttr(text)}"></span>`;
}

function playerNameWithInjuryMarkup(row, name = row.name || row.player_name || "Unknown") {
  return `<span class="summary-player-name-label player-name-with-injury"><span class="player-name-text">${escapeHtml(name)}</span>${globalThis.ContractTalks?.promiseMark?.(row.id ?? row.player_id) || ""}${playerMoodMarkup(row.mood)}${globalThis.playerTiesMarkup?.(row.ties) || ""}${playerInjuryStatusMarkup(row)}${playerRustMarkup(row)}${playerRestMarkup(row)}</span>`;
}

// Back from injury but rusty: the engine lowers this player's in-game ratings by `rust_penalty` points for his first
// games back (`rust_games`), and the coach eases his minutes back (`minutes_limit_pct` of normal for
// `minutes_limit_games` more games). Shown as a small red down arrow with the exact penalty.
function playerHasRust(health) {
  return Boolean(health) && !isPlayerInjured(health) && Number(health.rust_penalty) >= 0.1;
}

function playerRustMarkup(row) {
  if (!playerHasRust(row?.health)) return "";
  const penalty = Number(row.health.rust_penalty);
  const games = Number(row.health.rust_games ?? row.health.rust_days);
  const limitPct = Number(row.health.minutes_limit_pct);
  const limitGames = Number(row.health.minutes_limit_games);
  const fades = Number.isFinite(games) ? `, fades over his next ${games} game${games === 1 ? "" : "s"}` : "";
  const limit = Number.isFinite(limitPct) && limitPct < 100 && Number.isFinite(limitGames)
    ? `. Minutes limit: about ${limitPct}% of his usual minutes next game, back to full over ${limitGames} game${limitGames === 1 ? "" : "s"}` : "";
  const description = `Rusty after injury: in-game ratings −${penalty.toFixed(1)}${fades}${limit}`;
  return `<span class="season-injury-status player-rust-status" role="img" aria-label="${escapeAttr(description)}" title="${escapeAttr(description)}"><span aria-hidden="true">↓</span><span>${penalty.toFixed(1)}</span></span>`;
}

// Rest on the user's own team: the GM's rest (sits his team's next N games, then back to his minutes), or the coach's
// suggestion for the next game (the same rule AI coaches follow; applied only with "Coach rests players" on).
function playerRestMarkup(row) {
  if (isPlayerInjured(row?.health)) return "";
  const rest = row?.health?.user_rest;
  if (rest) {
    const left = Number(rest.games_left || 0);
    const target = row.resting_minutes_target ? `his ${Number(row.resting_minutes_target)} minutes` : "his usual minutes";
    const description = `Resting: sits his team's next ${restGamesLabel(left)}, then back to ${target}. Use the zZ button next to his minutes to change or cancel.`;
    return `<span class="season-injury-status player-rest-status player-resting" role="img" aria-label="${escapeAttr(description)}" title="${escapeAttr(description)}"><span aria-hidden="true">zZ</span><span>${left}</span></span>`;
  }
  if (playerShutDown(row)) {
    const description = "Shut down by the coach for the rest of the season (team out of the race). He keeps his minutes; use the zZ button next to them to bring him back.";
    return `<span class="season-injury-status player-rest-status player-resting" role="img" aria-label="${escapeAttr(description)}" title="${escapeAttr(description)}"><span aria-hidden="true">zZ</span></span>`;
  }
  const suggestion = row?.health?.rest_suggestion;
  if (!suggestion) return "";
  const when = suggestion.date ? ` on ${suggestion.date}` : "";
  const what = suggestion.kind === "shutdown" ? "shutting him down for the rest of the season" : `resting him${when}`;
  const plan = suggestion.kind === "shutdown" ? "to shut him down for the rest of the season" : `to rest him${when}`;
  const kept = Boolean(suggestion.overridden) && coachRestsPlayers();
  const description = kept
    ? `You are keeping him in${when}: the coach wanted ${plan}, but he plays. Use the zZ button next to his minutes to let the coach decide again.`
    : coachRestsPlayers()
      ? `Coach plans ${plan}: ${suggestion.reason}. Use the zZ button next to his minutes to keep him playing instead.`
      : `Coach suggests ${what}: ${suggestion.reason}. Use the zZ button next to his minutes to rest him.`;
  // The day is shown: his minutes still stand for every other game.
  const day = /^\d{4}-\d\d-\d\d$/.test(suggestion.date || "") && suggestion.kind !== "shutdown"
    ? new Date(`${suggestion.date}T12:00:00`).toLocaleDateString("en-US", {month: "short", day: "numeric"}) : "";
  return `<span class="season-injury-status player-rest-status${kept ? " player-rest-kept" : ""}" role="img" aria-label="${escapeAttr(description)}" title="${escapeAttr(description)}"><span aria-hidden="true">${kept ? "zZ off" : "zZ"}${day && !kept ? ` ${day}` : ""}</span></span>`;
}

// "Coach rests my players automatically" (game setting). Off by default: the GM sets the minutes and the coach only
// suggests rest (the blue zZ next to a name).
function coachRestsPlayers() {
  return Boolean(state.home?.game_settings?.coach_rests_players);
}

function coachRestToggleMarkup(className, text = "Coach rests players") {
  const on = coachRestsPlayers();
  const help = on
    ? "On: your coach rests players by the same rules as the AI coaches (back-to-backs, heavy fatigue, age, the stretch run, at most one regular a game, never once a player has missed 14 games)."
    : "Off: nobody is rested automatically. The blue zZ shows when your coach would rest a player; use the zZ button next to his minutes to rest him yourself.";
  return `<label class="${escapeAttr(className)}" title="${escapeAttr(help)}"><input type="checkbox" data-coach-rest-toggle ${on ? "checked" : ""} aria-label="Coach rests my players automatically" /><span>${escapeHtml(text)}</span></label>`;
}

function playerIsResting(row) {
  return Boolean(row?.health?.user_rest) && !isPlayerInjured(row?.health);
}

function restGamesLabel(games) {
  return `${games} game${games === 1 ? "" : "s"}`;
}

function playerRestButtonMarkup(row, editable) {
  const rest = row.health?.user_rest;
  const injured = isPlayerInjured(row.health);
  const name = row.name || "player";
  const label = rest
    ? `${name} is resting: back in ${restGamesLabel(Number(rest.games_left || 0))}. Change or cancel the rest.`
    : playerShutDown(row) ? `${name} is shut down by the coach for the season. Bring him back.`
    : `Rest ${name} for his team's next 1 to 5 games`;
  // Injured players can't be rested, so they get no zZ at all (taste deck 2026-11-23).
  if (injured) return "";
  return `<button type="button" class="season-minute-rest${rest || playerShutDown(row) ? " active" : ""}" data-minute-rest-player="${escapeAttr(row.id)}" aria-haspopup="menu" aria-label="${escapeAttr(label)}" title="${escapeAttr(label)}" ${editable ? "" : "disabled"}>zZ</button>`;
}

function injuryGamesRemaining(row) {
  if (!isPlayerInjured(row.health)) return null;
  // Pass 4: no count when the schedule can't give one (the summer: no team plays until opening night). Cason
  // Wallace's ACL tear read "Back next game" in June; injuryReturnWords says when he is expected back instead.
  if (row.health?.schedule === "unknown") return null;
  const labelMatch = String(row.health?.label || "").match(/~\s*(\d+)\s*g/i);
  if (labelMatch) return Number(labelMatch[1]);
  const remaining = row.health?.days_left;
  if (remaining == null || remaining === "") return null;
  const daysLeft = Number(remaining);
  return Number.isFinite(daysLeft) ? Math.max(1, Math.round(daysLeft / 2.4)) : null;
}

// When an injured player is expected back, for a screen that can't count games: "back around Feb 2", with the year
// when it is not within the next ten months ("back around Oct 21, 2034"). "" without a return date.
function injuryReturnWords(row) {
  const back = String(row?.health?.return_date || "").slice(0, 10);
  const [year, month, day] = back.split("-").map(Number);
  if (!year || !month || !day) return "";
  const app = typeof state === "undefined" ? null : state;
  const today = String(app?.home?.save?.current_date || app?.data?.dashboard?.current_date || "").slice(0, 10);
  const [ty, tm, td] = today.split("-").map(Number);
  const far = !ty || (Date.UTC(year, month - 1, day) - Date.UTC(ty, (tm || 1) - 1, td || 1)) > 300 * 86400000;
  const words = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short", day: "numeric", ...(far ? {year: "numeric"} : {}), timeZone: "UTC"});
  return `back around ${words}`;
}

function gamesMissedFromRow(row) {
  const value = Number(row.health?.games_missed ?? row.games_missed ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function summaryContractSalaryCell(row, season, editable = false, extensionWindowOpen = false) {
  const salary = money(row.salary_by_year?.[season]) || "—";
  if (!extensionWindowOpen || !row.extension_eligible) return salary;
  const hasContractValue = row.salary_by_year?.[season] !== undefined && row.salary_by_year?.[season] !== null;
  if (!editable || !hasContractValue) return html(`<span class="extension-eligible-contract" title="Contract extension eligible">${escapeHtml(salary)}</span>`);
  return html(`<button type="button" class="extension-eligible-contract extension-contract-button" data-extension-player="${escapeAttr(row.id)}" title="Negotiate an extension with ${escapeAttr(row.name || "this player")}">${escapeHtml(salary)}</button>`);
}

function rotationSliderCell(row, editable) {
  const injured = rotationOffPlan(row);
  const value = injured ? 0 : clampNumber(Number(state.rotationDraft[row.id] ?? rotationPlanMinutes(row)), 0, 48);
  return html(`
    <div class="summary-minute-control">
      <input type="range" min="0" max="48" step="1" value="${value}" data-minute-player="${escapeAttr(row.id)}" ${editable && !injured ? "" : "disabled"} />
      <output data-minute-output="${escapeAttr(row.id)}">${value}</output>
    </div>`);
}

function statNumber(row, stat) {
  const value =
    statFromRow(row, stat) ??
    row[`${stat}_per_game`] ??
    row[`${stat}_pg`] ??
    row[stat] ??
    "";

  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(1) : value;
}

function userConferenceStandings() {
  const standings = standingsRows(state.data.dashboardStandings);
  const user = userTeam();
  const viewed = teamLabel(state.data.dashboard?.team || state.dashboardTeam || user);
  const viewedRow = standings.find((row) => teamLabel(row.team) === viewed);
  const defaultConference = viewedRow?.team?.conference || "East";
  const conference = ["East", "West"].includes(state.dashboardStandingsConference) ? state.dashboardStandingsConference : defaultConference;
  const conferenceRows = standings
    .filter((row) => row.team?.conference === conference)
    .map((row, index) => ({ ...row, dashboard_conference_rank: index + 1 }));
  const viewedConferenceRow = conferenceRows.find((row) => teamLabel(row.team) === viewed);
  let rows = conferenceRows.slice(0, 10);
  if (viewedConferenceRow && !rows.some((row) => teamLabel(row.team) === viewed)) {
    rows = [...rows.slice(0, 9), viewedConferenceRow];
  }

  return `<div class="section-head standings-head">
      <h3><button class="standings-conference-toggle" data-standings-conference-toggle data-standings-conference="${escapeAttr(conference)}">${escapeHtml(conference)}</button> Standings</h3>
      <button class="standings-view-all" data-standings-view-all>View All</button>
    </div>
    ${dashboardStandingsTable(rows, viewed, { showTrendDisclosure: true })}
    ${standingsTrendPopover(viewed)}`;
}

function dashboardStandingsTable(rows, user, options = {}) {
  if (!rows.length) return `<div class="empty">No standings yet.</div>`;
  const showTrendDisclosure = Boolean(options.showTrendDisclosure);
  return `
    <div class="table-wrap">
      <table class="data-table dashboard-standings">
        <colgroup>
          <col class="standings-rank-col" />
          <col class="standings-team-col" />
          <col class="standings-record-col" />
          <col class="standings-pct-col" />
          ${showTrendDisclosure ? '<col class="standings-disclosure-col" />' : ""}
        </colgroup>
        <thead>
          <tr>
            <th>#</th>
            <th>Team</th>
            <th>W-L</th>
            <th>Win%</th>
            ${showTrendDisclosure ? '<th class="standings-disclosure-head"><span class="sr-only">Trend</span></th>' : ""}
          </tr>
        </thead>
        <tbody>
          ${rows.map((row, index) => {
            const team = teamLabel(row.team);
            const rank = Number(row.dashboard_conference_rank || index + 1);
            const disclosure = showTrendDisclosure && team === user
              ? `<button type="button" class="standings-trend-disclosure" data-standings-trend-toggle title="Show ${escapeAttr(team)} standings trend" aria-label="Show ${escapeAttr(team)} standings trend" aria-expanded="false">▶</button>`
              : "";
            return `<tr class="${[rank === 7 ? "play-in-cutoff-row" : "", options.logos && team === user ? "is-user-team" : ""].filter(Boolean).join(" ")}">
              <td class="standings-rank">${rank}.</td>
              <td class="standings-team"><button data-dashboard-team-jump="${escapeAttr(team)}" class="${team === user ? "user-highlight" : ""}">${options.logos && teamLogoSrc(team) ? `<img class="standings-team-logo" src="${escapeAttr(teamLogoSrc(team))}" alt=""${globalThis.teamPageAttr?.(team) ?? ""} />` : ""}${escapeHtml(team)}</button></td>
              <td class="standings-record">${escapeHtml(`${row.wins || 0}-${row.losses || 0}`)}</td>
              <td>${escapeHtml(winPct(row.win_pct))}</td>
              ${showTrendDisclosure ? `<td class="standings-disclosure">${disclosure}</td>` : ""}
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>`;
}

// The whole league's standings as a pop-up. Opened from Home's table it grows out of it, and shrinks back on close.
function openStandingsModal() {
  const viewed = teamLabel(state.data.dashboard?.team || state.dashboardTeam || userTeam());
  state.modal = {
    kind: "standings",
    title: ["Full Standings", formatWrittenDate(state.home?.save?.current_date)].filter(Boolean).join(" · "),
    subtitle: "",
    body: seasonStandingsCard(viewed, true),
  };
  renderModal();
  standingsFlight(els.modalRoot?.querySelector(".modal-standings"), false);
}

// Storylines open as a pop-up grown out of Home's Storylines heading (user, 2026-12-07); they no longer have a page.
function openStorylinesModal() {
  const stories = globalThis.HomeFront?.storiesPage?.();
  if (!stories) return;
  state.modal = {kind: "storylines", title: "Storylines", subtitle: "", body: `<div class="modal-stories">${stories}</div>`, flyFrom: ".season-front-panel .front-stories"};
  renderModal();
  standingsFlight(els.modalRoot?.querySelector(".modal-shell"), false, state.modal.flyFrom);
}
// Back from a player opened out of Storylines (app-player-card.js): the window again with the same story, filter and
// place in the list, without flying out of Today a second time (pass 3, 2026-12-14).
function returnToStorylines(place) {
  if (state.modal) return;
  const stories = globalThis.HomeFront?.storiesPage?.();
  if (!stories) return;
  state.modal = {kind: "storylines", title: "Storylines", subtitle: "", body: `<div class="modal-stories">${stories}</div>`, flyFrom: ".season-front-panel .front-stories"};
  renderModal();
  const list = els.modalRoot?.querySelector(".stories-rows");
  if (list && place?.scroll) list.scrollTop = place.scroll;
}

// The team's draft picks, grown out of the button on the prospect board (user, 2026-12-07): a row per draft, a column
// per round, with the same pick icons, marks and hover text as everywhere else.
async function openDraftPicksModal(viewed) {
  const team = typeof viewed === "string" && viewed ? viewed : userTeam(), save = state.currentSave;
  state.modal = {kind: "draftPicks", title: team === userTeam() ? "Your draft picks" : `${team} draft picks`, subtitle: "", body: `<p class="draft-picks-wait">Loading…</p>`, flyFrom: ".pages-draft-picks, [data-hpros-picks]"};
  renderModal();
  standingsFlight(els.modalRoot?.querySelector(".modal-shell"), false, state.modal.flyFrom);
  const modal = state.modal;
  try {
    const payload = await action("team_assets", {...savePayload(), team});
    if (state.modal !== modal || state.currentSave !== save) return;
    modal.body = draftPicksTable(payload.draft_assets || [...(payload.picks || []), ...(payload.pick_swaps || [])]);
  } catch (error) {
    if (state.modal !== modal) return;
    modal.body = `<p class="draft-picks-wait">${escapeHtml(error.message || "Draft picks could not be loaded.")}</p>`;
  }
  renderModal();
  const shell = els.modalRoot?.querySelector(".modal-shell");
  if (shell) shell.style.animation = "none";   // it has already arrived
}

function draftPicksTable(picks) {
  const seasonStart = Number(String(state.home?.save?.season || "").match(/^(\d{4})/)?.[1]);
  const known = picks.map((pick) => Number(pick.season)).filter((year) => year > 1900);
  // After the June draft the seventh year out already exists: the window ends on the last pick there is.
  const first = seasonStart > 1900 ? Math.max(seasonStart + 1, ...known.map((year) => year - 6)) : Math.min(...known);
  const years = Array.from({length: 7}, (_, index) => first + index);
  const cell = (year, round) => `<td><div>${picks.filter((pick) => Number(pick.season) === year && Number(pick.round) === round).map((pick) => draftAssetGlyph(pick)).join("") || "<span>—</span>"}</div></td>`;
  return `<table class="draft-picks-table"><thead><tr><th scope="col">Draft</th><th scope="col">Round 1</th><th scope="col">Round 2</th></tr></thead>
      <tbody>${years.map((year) => `<tr><th scope="row">${year}</th>${cell(year, 1)}${cell(year, 2)}</tr>`).join("")}</tbody></table>
    <p class="draft-picks-key"><span><b>✱</b> Protected</span><span><b>⇄</b> Swap or shared terms</span><span><i></i> Small logo: who owns it</span></p>`;
}

function wireStandingsPopup(root) {
  wireHouseTables(root);
  // A team row leaves the pop-up before it opens that team.
  // Another team opens its page over the pop-up, which waits underneath; only your own team leaves it.
  root.querySelectorAll("[data-dashboard-team-jump]").forEach((row) => row.addEventListener("click", () => {
    if (lookingAtAnotherTeam(row.dataset.dashboardTeamJump)) return;
    state.modal.leaving = true; closeModal();
  }));
  wireDashboardTeamJumps(root);
}

// Grow the pop-up out of Home's standings table, or shrink it back there. Returns null when there is nothing to fly to.
function standingsFlight(shell, back, origin) {
  const from = document.querySelector(origin || ".front-table");
  if (!from || !shell?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  shell.style.animation = "none";
  const a = from.getBoundingClientRect(), b = shell.getBoundingClientRect();
  if (!a.width || !b.width) return null;
  const small = {transformOrigin: "top left", transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`, opacity: .3};
  const full = {transformOrigin: "top left", transform: "none", opacity: 1};
  return shell.animate(back ? [full, small] : [small, full], {duration: 280, easing: "cubic-bezier(.2, .8, .2, 1)", fill: back ? "forwards" : "none"});
}

function dashboardMonthCalendar() {
  const dash = state.data.dashboard || {};
  const team = teamLabel(dash.team || userTeam());
  const current = state.home?.save?.current_date || "";
  const month = state.calendarMonth || current.slice(0, 7);
  const games = (state.data.dashboardCalendar?.games || []).filter((game) => [game.home, game.home_team, game.away, game.away_team].includes(team));
  const cells = monthCalendarCells(month);
  const weekRows = Math.max(1, Math.ceil(cells.length / 7));

  return `<div class="section-head calendar-head">
      <h3>${escapeHtml(calendarHeaderDate(current, month))}</h3>
      <div class="calendar-head-controls">
        <div class="toolbar compact">
          <button data-calendar-step="-1">‹</button>
          <button data-calendar-step="1">›</button>
        </div>
      </div>
    </div>
    ${tradeDeadlineCalendarNotice(month)}
    <div class="calendar-grid" style="grid-template-rows: 12px repeat(${weekRows}, minmax(0, 1fr))">
      ${["M", "T", "W", "T", "F", "S", "S"].map((day) => `<div class="calendar-label">${day}</div>`).join("")}
      ${cells.map((cell) => calendarCell(cell, games, current, team)).join("")}
    </div>
    <div class="calendar-footer">${simControls()}</div>`;
}

function dashboardFreeAgentMarketCard(editable = true, limit = 5, expanded = false) {
  const mode = state.dashboardFreeAgentMode === "current" ? "current" : "upcoming";
  const payload = state.data.dashboardFreeAgents || {};
  const candidates = mode === "current"
    ? (payload.current_candidates || [])
    : marketCandidates(payload);
  const positions = ["PG", "SG", "SF", "PF", "C"];
  const pages = positions
    .map((position) => ({
      key: position,
      label: position,
      rows: candidates
        .filter((player) => String(player.position || "").toUpperCase().includes(position))
        .sort((a, b) => freeAgentSortValue(b) - freeAgentSortValue(a))
        .slice(0, limit),
    }))
    .filter((page) => page.rows.length);
  pages.push({
    key: "all",
    label: "All Positions",
    rows: [...candidates].sort((a, b) => freeAgentSortValue(b) - freeAgentSortValue(a)).slice(0, limit),
  });
  const modeLabel = mode === "current" ? "Current" : "Upcoming";
  const alternateLabel = mode === "current" ? "Upcoming" : "Current";
  const headingHtml = `<button
    type="button"
    class="free-agent-mode-toggle"
    data-free-agent-mode-toggle
    data-limit="${limit}"
    data-expanded="${expanded ? "true" : "false"}"
    title="Show ${alternateLabel.toLowerCase()} free agents"
    aria-label="Show ${alternateLabel.toLowerCase()} free agents"
    ${editable ? "" : "disabled"}
  >${modeLabel}</button> Free Agents`;
  return marketRotatorCard(
    `${modeLabel} Free Agents`,
    pages,
    freeAgentMarketLine,
    "free-agents",
    !editable,
    expanded,
    { headingHtml }
  );
}

function dashboardActionsCard(editable = true, floating = false) {
  const offerCount = Number(state.data.dashboardOffers?.offers?.length || 0);
  const disabled = editable ? "" : "disabled";
  const legalActions = new Set(state.data.dashboard?.legal_actions || []);
  const tradesOpen = legalActions.has("trades") || legalActions.has("draft_trades");
  const actionCount = tradesOpen ? 6 : 3;
  const actions = `
    ${tradesOpen ? `<button class="dashboard-action-button" data-dashboard-trade="builder" ${disabled}>
      <strong>Trade Builder</strong>
    </button>
    <button class="dashboard-action-button" data-dashboard-trade="finder" ${disabled}>
      <strong>Trade Finder</strong>
    </button>` : ""}
    <button class="dashboard-action-button" data-dashboard-player-finder ${disabled}>
      <strong>Player Finder</strong>
    </button>
    <button class="dashboard-action-button" data-dashboard-view="draft" ${disabled}>
      <strong>Prospects</strong>
    </button>
    ${tradesOpen ? `<button class="dashboard-action-button offer-action ${offerCount ? "has-offers" : ""}" data-dashboard-offers ${disabled}>
      <strong>Trade Offers</strong>${offerCount ? `<span>${offerCount}</span>` : ""}
    </button>` : ""}
    <button class="dashboard-action-button" data-dashboard-settings ${disabled}>
      <strong>Settings</strong>
    </button>`;
  if (floating) {
    return `
      <div class="front-office-floating-hub ${state.frontOfficeOpen ? "open" : ""}" data-front-office-launcher>
        <div class="front-office-radial-menu actions-${actionCount}" aria-hidden="${state.frontOfficeOpen ? "false" : "true"}">
          ${actions}
        </div>
        <button type="button" class="front-office-orb" data-front-office-toggle aria-expanded="${state.frontOfficeOpen ? "true" : "false"}" aria-label="${state.frontOfficeOpen ? "Close" : "Open"} Front Office" ${disabled}>
          <span>Front</span><strong>Office</strong><i aria-hidden="true">+</i>
          ${offerCount ? `<em>${offerCount}</em>` : ""}
        </button>
      </div>`;
  }
  return `
    <div class="front-office-launcher ${state.frontOfficeOpen ? "open" : ""}" data-front-office-launcher>
    <div class="dashboard-action-list front-office-expansion" ${state.frontOfficeOpen ? "" : "hidden"}>
      ${actions}
    </div>
    <button type="button" class="front-office-toggle" data-front-office-toggle aria-expanded="${state.frontOfficeOpen ? "true" : "false"}" ${disabled}>
      <span>Front Office</span><strong>${offerCount ? `${offerCount} offer${offerCount === 1 ? "" : "s"}` : "Open"}</strong><i aria-hidden="true">+</i>
    </button>
    </div>`;
}

function marketRotatorCard(title, pages, rowRenderer, id, disabled = false, expanded = false, options = {}) {
  const usable = pages.filter((page) => page.rows?.length);
  return `
    <div class="section-head market-card-head">
      <h3>${options.headingHtml || escapeHtml(title)}</h3>
      <select data-market-select="${escapeAttr(id)}" aria-label="${escapeAttr(`${title} category`)}" ${disabled ? "disabled" : ""}>
        ${usable.map((page, index) => `<option value="${index}">${escapeHtml(page.label)}</option>`).join("")}
      </select>
    </div>
    <div class="market-rotator" data-market-rotator data-market-id="${escapeAttr(id)}">
      ${usable.map((page, index) => `
        <div class="market-slide ${expanded ? "journey-expanded-list" : ""} ${index === 0 ? "active" : ""}">
          <div class="market-list">
            ${page.rows.map(rowRenderer).join("")}
          </div>
        </div>`).join("") || `<div class="empty">No market data available.</div>`}
    </div>
    <div class="rotator-progress"><span></span></div>`;
}

function freeAgentMarketLine(player, index) {
  return `
    <div class="market-row">
      <span class="market-rank">${index + 1}</span>
      <span class="market-main">
        <strong>${escapeHtml(player.name || "Unknown")}</strong>
        <small>${escapeHtml([player.position, player.age ? `age ${player.age}` : ""].filter(Boolean).join(" "))}</small>
      </span>
      <span class="market-score">${plainNumber(freeAgentOverall(player))}</span>
      <span class="market-ask">${money(freeAgentAsk(player))}</span>
    </div>`;
}

function standingsTrendPopover(team) {
  const data = state.data.dashboardTrends?.standings || {};
  const points = data.points || [];
  return `<aside class="standings-trend-popover" data-standings-trend-popover hidden>
    <div class="standings-trend-popover-head">
      <div>
        <strong>${escapeHtml(team)} Standings Position</strong>
        <small>Week by week conference rank</small>
      </div>
      <button type="button" class="icon-button" data-standings-trend-close title="Close standings trend" aria-label="Close standings trend">×</button>
    </div>
    <div class="standings-trend-popover-chart">
      ${singleLineChart(points, { invert: true, fixedSlots: 26, minValue: 1, maxValue: 30, endLabel: "Season End", empty: "No weekly standings history yet." })}
    </div>
  </aside>`;
}

function developmentTrendCard(rows = []) {
  const candidates = developmentPlayerCandidates(rows);
  ensureDevelopmentSelection(candidates);
  const selectedIds = state.developmentPlayerIds.filter((id) => candidates.some((candidate) => candidate.player_id === id)).slice(0, DEVELOPMENT_LINE_LIMIT);
  const selectedLines = selectedIds.map((id) => candidates.find((candidate) => candidate.player_id === id)).filter(Boolean);
  const isNew = state.developmentNewSignature && state.developmentNewSignature === developmentTrendSignature();
  return `
    ${sectionHead("Player Development", "Overall change this season (Oct-Jun)", isNew ? `<span class="development-new-badge">NEW</span>` : "")}
    <div class="development-trend-body">
      <div class="development-chart-panel">
        ${developmentLineChart(selectedLines, { empty: "No development players selected." })}
      </div>
      <div class="development-legend-panel">
        ${developmentLegend(selectedLines, candidates)}
      </div>
    </div>`;
}

function developmentPlayerCandidates(rows = []) {
  const trendLines = state.data.dashboardTrends?.development?.lines || [];
  const byId = new Map();
  for (const line of trendLines) {
    if (!line.player_id) continue;
    byId.set(String(line.player_id), {
      player_id: String(line.player_id),
      name: line.name || "Unknown",
      position: line.position || "",
      current: Number(line.points?.[line.points.length - 1]?.value || 0),
      points: line.points || [],
    });
  }
  for (const row of rows) {
    if (!row.id || row.__summaryEmpty) continue;
    const id = String(row.id);
    const current = Number(rating(row, "overall") || row.overall || 0);
    const existing = byId.get(id);
    byId.set(id, {
      player_id: id,
      name: row.name || existing?.name || "Unknown",
      headshot_url: row.headshot_url || existing?.headshot_url || "",
      position: compactPos(row.position || existing?.position || ""),
      age: row.age ?? existing?.age ?? null,
      current: Number.isFinite(current) && current > 0 ? current : Number(existing?.current || 0),
      upside_remaining: Number(row.upside_remaining ?? existing?.upside_remaining ?? 0),
      decline_watch: row.decline_watch ?? existing?.decline_watch ?? null,
      points: existing?.points?.length ? existing.points : [],
      minutes: Number(mpgFromRow(row) || 0),
    });
  }
  return [...byId.values()].sort((a, b) => {
    const movementDiff = developmentMovementScore(b) - developmentMovementScore(a);
    if (movementDiff) return movementDiff;
    const minuteDiff = Number(b.minutes || 0) - Number(a.minutes || 0);
    if (minuteDiff) return minuteDiff;
    return Number(b.current || 0) - Number(a.current || 0);
  });
}

function ensureDevelopmentSelection(candidates) {
  const candidateIds = new Set(candidates.map((candidate) => candidate.player_id));
  state.developmentPlayerIds = state.developmentPlayerIds.filter((id) => candidateIds.has(id)).slice(0, DEVELOPMENT_LINE_LIMIT);
  if (state.developmentSelectionTouched) return;
  const preferred = [...candidates].sort((a, b) => {
    const movementDiff = developmentMovementScore(b) - developmentMovementScore(a);
    if (movementDiff) return movementDiff;
    const minuteDiff = Number(b.minutes || 0) - Number(a.minutes || 0);
    if (minuteDiff) return minuteDiff;
    return Number(b.current || 0) - Number(a.current || 0);
  });
  for (const candidate of preferred) {
    if (state.developmentPlayerIds.length >= DEVELOPMENT_LINE_LIMIT) break;
    if (!state.developmentPlayerIds.includes(candidate.player_id)) {
      state.developmentPlayerIds.push(candidate.player_id);
    }
  }
}

function developmentMovementScore(candidate) {
  const points = candidate?.points || [];
  const values = points.map((point) => Number(point.value)).filter(Number.isFinite);
  if (values.length < 2) return 0;
  return Math.abs(values[values.length - 1] - values[0]);
}

function developmentTrendSignature() {
  const development = state.data.dashboardTrends?.development || {};
  return development.latest_month || (development.applied_months || []).slice(-1)[0] || "";
}

function syncDevelopmentAdvanceState(previousSignature) {
  const nextSignature = developmentTrendSignature();
  if (nextSignature && nextSignature !== previousSignature) {
    state.developmentSelectionTouched = false;
    state.developmentPlayerIds = [];
    state.developmentSeenSignature = nextSignature;
    state.developmentNewSignature = nextSignature;
    return;
  }
  state.developmentNewSignature = "";
}

function clearDevelopmentNewBadge() {
  state.developmentNewSignature = "";
}

function developmentLegend(lines, candidates) {
  const selected = new Set(lines.map((line) => line.player_id));
  const addable = candidates.filter((candidate) => !selected.has(candidate.player_id));
  const colors = developmentLineColors();
  return `
    <div class="development-legend-list">
      ${lines.map((line, index) => `
        <div class="development-legend-row">
          <span class="development-swatch" style="background:${colors[index % colors.length]}"></span>
          <select data-development-swap="${index}" aria-label="Development player ${index + 1}" title="${escapeAttr(line.name || "Player")}">
            ${developmentPlayerOptions(candidates, selected, line.player_id)}
          </select>
          <button data-development-remove="${escapeAttr(line.player_id)}" title="Remove ${escapeAttr(line.name || "player")}">×</button>
        </div>
      `).join("")}
      ${lines.length < DEVELOPMENT_LINE_LIMIT && addable.length ? `
        <div class="development-add-row">
          <button data-development-add title="Add player">+</button>
          <select data-development-add-select aria-label="Add development player">
            ${addable.map((candidate) => `<option value="${escapeAttr(candidate.player_id)}">${escapeHtml(candidate.name || "Player")}</option>`).join("")}
          </select>
        </div>
      ` : ""}
    </div>`;
}

function developmentPlayerOptions(candidates, selected, currentId) {
  return candidates
    .filter((candidate) => candidate.player_id === currentId || !selected.has(candidate.player_id))
    .map((candidate) => `<option value="${escapeAttr(candidate.player_id)}" ${candidate.player_id === currentId ? "selected" : ""}>${escapeHtml(shortName(candidate.name || "Player"))}</option>`)
    .join("");
}

function developmentLineColors() {
  return [
    "#4f7fe8", "#dc4a59", "#5fb5d6", "#e7a657", "#9b72d5", "#4ca57a",
    "#d46f9e", "#8cac54", "#d77d4c", "#7298c9", "#b76565", "#5eb0a6",
    "#bc8a4c", "#7e78c7", "#c35e82", "#829cbb", "#8aa276",
  ];
}

function draftPicksCard() {
  const years = nextDraftYears();
  const picks = state.data.dashboardAssets?.picks || [];
  const grouped = new Map();
  for (const pick of picks) {
    const year = String(pick.season || "").slice(0, 4);
    const round = Number(pick.round || 0);
    if (!years.includes(year) || ![1, 2].includes(round)) continue;
    const key = `${year}:R${round}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(pick);
  }
  for (const list of grouped.values()) {
    list.sort((a, b) => pickTeamAbbrev(a).localeCompare(pickTeamAbbrev(b)));
  }

  return `
    ${sectionHead("Draft Picks")}
    <div class="draft-pick-mini-table">
      <div class="draft-pick-head year">Draft</div>
      <div class="draft-pick-head">R1</div>
      <div class="draft-pick-head">R2</div>
      ${years.map((year) => `
        <div class="draft-pick-year">${escapeHtml(year)}</div>
        <div class="draft-pick-cell">${draftPickMarks(grouped.get(`${year}:R1`) || [])}</div>
        <div class="draft-pick-cell">${draftPickMarks(grouped.get(`${year}:R2`) || [])}</div>
      `).join("")}
    </div>`;
}

function draftPickMarks(picks) {
  if (!picks.length) return `<span class="draft-pick-empty">—</span>`;
  return picks.map((pick) => {
    const team = pickTeamAbbrev(pick);
    const logo = teamLogoSrc(team);
    const label = pick.label || `${team} pick`;
    if (!logo) return `<span class="team-logo-dot logo-missing" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}"></span>`;
    return `<span class="team-logo-dot" title="${escapeAttr(label)}"><img src="${escapeAttr(logo)}" alt="${escapeAttr(team)}" loading="lazy" /></span>`;
  }).join("");
}

function pickTeamAbbrev(pick) {
  const label = String(pick.label || "");
  const match = label.match(/^\d{4}\s+R[12]\s+([A-Z]{2,3})\b/);
  return match?.[1] || teamLabel(pick.original_team || pick.team || pick.team_abbrev || pick.owner_team || "");
}

function teamLogoSrc(team) {
  const abbrev = String(team || "").toUpperCase();
  const known = new Set([
    "ATL", "BOS", "BKN", "CHA", "CHI", "CLE", "DAL", "DEN", "DET", "GSW",
    "HOU", "IND", "LAC", "LAL", "MEM", "MIA", "MIL", "MIN", "NOP", "NYK",
    "OKC", "ORL", "PHI", "PHX", "POR", "SAC", "SAS", "TOR", "UTA", "WAS",
  ]);
  return known.has(abbrev) ? `assets/team_logos/${abbrev}.png` : "";
}

function nextDraftYears() {
  const seasonStart = Number(String(state.home?.save?.season || "").slice(0, 4));
  if (Number.isFinite(seasonStart) && seasonStart > 2000) {
    const firstDraftYear = seasonStart + 1;
    return Array.from({ length: 4 }, (_unused, index) => String(firstDraftYear + index));
  }
  const current = String(state.home?.save?.current_date || "");
  const currentYear = Number(current.slice(0, 4)) || 2025;
  const firstDraftYear = currentYear + 1;
  return Array.from({ length: 4 }, (_unused, index) => String(firstDraftYear + index));
}

function marketCandidates(payload) {
  if (!payload) return [];
  for (const key of ["candidates", "players", "rows", "market", "free_agents", "staff"]) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  return Array.isArray(payload) ? payload : [];
}

function freeAgentAsk(player) {
  return (
    player.ask_millions ??
    player.projected_aav_millions ??
    player.asking_aav_millions ??
    player.market_aav_millions ??
    player.aav_millions ??
    player.projected_aav ??
    0
  );
}

function freeAgentOverall(player) {
  return (
    player.ratings?.overall ??
    player.attributes?.overall ??
    player.overall ??
    player.rating ??
    player.value ??
    0
  );
}

function freeAgentSortValue(player) {
  return Number(freeAgentOverall(player) || 0) * 2 + Number(freeAgentAsk(player) || 0) + Number(player.team_fit_score || 0) * 0.1;
}

function singleLineChart(points, options = {}) {
  const rows = points.length === 1 && !options.fixedSlots ? [{ ...points[0], label: "Start" }, points[0]] : points;
  if (!rows.length) return `<div class="empty">${escapeHtml(options.empty || "No chart data.")}</div>`;
  const values = rows.map((point) => Number(point.value)).filter(Number.isFinite);
  const min = Number.isFinite(Number(options.minValue)) ? Number(options.minValue) : Math.min(...values);
  const max = Number.isFinite(Number(options.maxValue)) ? Number(options.maxValue) : Math.max(...values);
  const span = Math.max(1, max - min);
  const width = 320;
  const height = 150;
  const padX = 24;
  const padY = 8;
  const fixedSlots = Number(options.fixedSlots || 0);
  const xDenominator = fixedSlots > 1 ? fixedSlots - 1 : Math.max(1, rows.length - 1);
  const coords = rows.map((point, index) => {
    const value = Number(point.value || 0);
    const x = padX + (index / xDenominator) * (width - padX * 2);
    const y = options.invert
      ? padY + ((value - min) / span) * (height - padY * 2)
      : height - padY - ((value - min) / span) * (height - padY * 2);
    return { x, y, point };
  });
  return `
    <svg class="trend-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="${options.preserveAspect ? 'xMidYMid meet' : 'none'}" role="img" aria-label="Trend line">
      <path class="trend-grid" d="M${padX} ${padY}H${width - padX}M${padX} ${height / 2}H${width - padX}M${padX} ${height - padY}H${width - padX}" />
      <polyline class="trend-line primary" points="${coords.map((coord) => `${coord.x.toFixed(1)},${coord.y.toFixed(1)}`).join(" ")}" />
      ${coords.map((coord) => `<circle class="trend-dot" cx="${coord.x.toFixed(1)}" cy="${coord.y.toFixed(1)}" r="3"><title>${escapeAttr(coord.point.label || "")}: ${escapeAttr(coord.point.value)} ${escapeAttr(coord.point.record || "")}</title></circle>`).join("")}
      <text class="trend-axis left" x="${padX}" y="${height - 4}">${escapeHtml(rows[0]?.label || "")}</text>
      <text class="trend-axis right" x="${width - padX}" y="${height - 4}">${escapeHtml(options.endLabel || rows[rows.length - 1]?.label || "")}</text>
    </svg>`;
}

function developmentLineChart(lines, options = {}) {
  if (!lines.length) return `<div class="empty">${escapeHtml(options.empty || "No chart data.")}</div>`;
  const months = developmentSeasonMonths();
  const series = lines.map((line) => normalizeDevelopmentSeries(line, months));
  // Real OVR changes are small (tenths per month), so the axis fits the data instead of a fixed +/-5.
  const limit = developmentAxisLimit(series.flatMap((line) => line.values));
  const paddedMin = -limit;
  const paddedMax = limit;
  const span = paddedMax - paddedMin;
  const width = 560;
  const height = 220;
  const padX = 24;
  const padY = 10;
  const colors = developmentLineColors();
  const paths = series.map((line, lineIndex) => {
    const coords = line.values.map((value, index) => {
      if (!Number.isFinite(value)) return null;
      const x = padX + (index / Math.max(1, months.length - 1)) * (width - padX * 2);
      const y = height - padY - ((clampNumber(Number(value || 0), paddedMin, paddedMax) - paddedMin) / span) * (height - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).filter(Boolean);
    const color = colors[lineIndex % colors.length];
    if (coords.length <= 1) {
      const [point] = coords;
      if (!point) return "";
      const [x, y] = point.split(",");
      return `<circle class="trend-dot" style="fill:${color}" cx="${x}" cy="${y}" r="2.4"><title>${escapeHtml(line.name || "Player")}</title></circle>`;
    }
    return `<polyline class="trend-line" style="stroke:${color}" points="${coords.join(" ")}"><title>${escapeHtml(line.name || "Player")}</title></polyline>`;
  }).join("");
  return `
    <svg class="trend-svg development-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Player development trend">
      <path class="trend-grid" d="M${padX} ${padY}H${width - padX}M${padX} ${height - padY}H${width - padX}" />
      <line class="season-horizon-guide" x1="${padX}" y1="${height / 2}" x2="${width - padX}" y2="${height / 2}"></line>
      <text class="trend-axis left" x="${padX}" y="${padY - 4}">+${limit}</text>
      <text class="trend-axis left" x="${padX}" y="${height / 2 - 4}">0</text>
      <text class="trend-axis left" x="${padX}" y="${height - padY - 4}">-${limit}</text>
      ${paths}
      ${months.map((month, index) => {
        const x = padX + (index / Math.max(1, months.length - 1)) * (width - padX * 2);
        return `<text class="trend-axis development-axis" x="${x.toFixed(1)}" y="${height - 3}">${escapeHtml(month.label)}</text>`;
      }).join("")}
    </svg>`;
}

// Smallest "nice" symmetric axis limit (OVR points) that holds every value; never below 1.
function developmentAxisLimit(values) {
  const peak = Math.max(0, ...values.filter(Number.isFinite).map((value) => Math.abs(value)));
  return [1, 2, 3, 5, 10, 20].find((step) => peak <= step) ?? Math.ceil(peak);
}

function normalizeDevelopmentSeries(line, months) {
  const byLabel = new Map();
  const currentMonthIndex = developmentCurrentMonthIndex(months);
  let startValue = null;
  for (const point of line.points || []) {
    const label = String(point.label || "");
    const value = Number(point.value);
    if (label.toLowerCase() === "start") {
      if (Number.isFinite(value)) startValue = value;
      continue;
    }
    const month = label.length >= 7 ? label.slice(5, 7) : label.padStart(2, "0");
    if (Number.isFinite(value)) byLabel.set(month, value);
  }
  let current = Number.isFinite(startValue) ? startValue : Number(line.current || 0);
  const rawValues = months.map((month, index) => {
    if (index > currentMonthIndex) return null;
    if (byLabel.has(month.key)) current = byLabel.get(month.key);
    return current;
  });
  const baseline = Number.isFinite(startValue) ? startValue : rawValues.find(Number.isFinite) ?? current;
  const values = rawValues.map((value) => (Number.isFinite(value) ? value - baseline : null));
  return { name: line.name, values };
}

function developmentCurrentMonthIndex(months) {
  const date = state.home?.save?.current_date || "";
  const monthNumber = Number(date.slice(5, 7));
  const index = months.findIndex((month) => Number(month.key) === monthNumber);
  if (index >= 0) return index;
  if (monthNumber >= 7 && monthNumber <= 9) return months.length - 1;
  return 0;
}

function developmentSeasonMonths() {
  return [
    { key: "10", label: "Oct" },
    { key: "11", label: "Nov" },
    { key: "12", label: "Dec" },
    { key: "01", label: "Jan" },
    { key: "02", label: "Feb" },
    { key: "03", label: "Mar" },
    { key: "04", label: "Apr" },
    { key: "05", label: "May" },
    { key: "06", label: "Jun" },
  ];
}

function contractPayrollColumn(season, rows, cap) {
  const salaries = rows
    .map((row, index) => ({ row, index, salary: Number(row.salary_by_year?.[season] || 0) }))
    .filter((item) => item.salary > 0)
    .sort((a, b) => b.salary - a.salary);
  const tax = Number(cap?.tax_line_millions || 190);
  const hard = Number(cap?.hard_cap_millions || 230);
  const payroll = Number(cap?.salary_total_millions || salaries.reduce((sum, item) => sum + item.salary, 0));
  const scale = Math.max(hard, tax, payroll, 1) * 1.08;
  return `
    <div class="contract-payroll-column">
      <strong>${escapeHtml(season)}</strong>
      <div class="contract-payroll-stack-shell">
        <span class="contract-cap-line tax" style="bottom:${clampNumber((tax / scale) * 100, 0, 100)}%"><em>Tax</em></span>
        <span class="contract-cap-line hard" style="bottom:${clampNumber((hard / scale) * 100, 0, 100)}%"><em>Hard</em></span>
        <span class="contract-payroll-stack" style="height:${clampNumber((payroll / scale) * 100, 0, 100)}%">
          ${salaries.map((item) => `<span
            class="contract-salary-segment staff-salary-${item.index % 8}"
            style="height:${clampNumber((item.salary / Math.max(1, payroll)) * 100, 3, 100)}%"
            title="${escapeAttr(item.row.name)} ${money(item.salary)}"
          ></span>`).join("")}
        </span>
      </div>
      <span>${money(payroll)}</span>
    </div>`;
}

function simControls() {
  const save = state.home?.save || {};
  const currentDate = String(save.current_date || "");
  const isOffseasonRollover = ["offseason", "training_camp"].includes(String(save.phase || "")) && currentDate.slice(5) >= "09-01";
  if (isOffseasonRollover) {
    return `
      <div class="actions calendar-actions">
        <button data-advance="next-season">Advance To Next Season</button>
      </div>`;
  }
  return `
    <div class="actions calendar-actions">
      <button data-advance="next-event">Next Event</button>
      <button data-advance="week">Sim Week</button>
      <button data-advance="month">Sim Month</button>
      <button data-advance="deadline">Trade Deadline</button>
      <button data-advance="season-end">End Season</button>
    </div>`;
}

function calendarCell(cell, games, current, team) {
  if (!cell.date) return `<div class="calendar-cell blank"></div>`;
  const seenGameIds = new Set();
  const dayGames = games.filter((game) => {
    if (String(game.date || "").slice(0, 10) !== cell.date) return false;
    const gameId = String(game.game_id || game.id || `${game.away_team || game.away}-${game.home_team || game.home}`);
    if (seenGameIds.has(gameId)) return false;
    seenGameIds.add(gameId);
    return true;
  }).sort((a, b) => Number(Boolean(scoreLine(b))) - Number(Boolean(scoreLine(a)))).slice(0, 1);
  const past = cell.date < String(current).slice(0, 10);
  return `<div class="calendar-cell ${past ? "past" : ""}${cell.date === tradeDeadlineDate() ? " trade-deadline-day" : ""}">
    <strong>${Number(cell.date.slice(-2))}</strong>
    ${cell.date === tradeDeadlineDate() ? '<strong class="trade-deadline-day-label">Trade deadline</strong>' : ""}
    <div class="calendar-game-stack">
      ${dayGames.map((game) => calendarGamePill(game, team, past)).join("")}
    </div>
  </div>`;
}

function calendarHeaderDate(current, month) {
  const dateText = formatWrittenDate(current);
  if (dateText) return dateText;
  const [year, mon] = String(month || "").split("-").map(Number);
  if (!year || !mon) return "Calendar";
  return new Date(Date.UTC(year, mon - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatWrittenDate(value) {
  const [year, month, day] = String(value || "").slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return "";
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

// A move from last summer says its year: "Jul 3" in June reads as a date that has not come yet.
function wireTickerDate(value, today) {
  const label = formatDashboardShortDate(value) || String(value || "");
  const old = (Date.parse(String(today || "").slice(0, 10)) - Date.parse(String(value || "").slice(0, 10))) / 86400000 > 270;
  return old ? `${label}, ${String(value).slice(0, 4)}` : label;
}

function formatDashboardShortDate(value) {
  const [year, month, day] = String(value || "").slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return "";
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function calendarGamePill(game, team, past) {
  const home = game.home || game.home_team;
  const away = game.away || game.away_team;
  const opponent = home === team ? away : home;
  const score = scoreLine(game);
  const result = game.result || resultForTeam(game, team);
  const cls = result === "W" ? "win" : result === "L" ? "loss" : "";
  const gameId = game.game_id || game.id;
  return `<button class="game-pill ${cls}" ${past && gameId ? `data-box-score="${escapeAttr(gameId)}"` : "disabled"}>${escapeHtml([opponent, score].filter(Boolean).join(" "))}</button>`;
}

function contractsBlock(rows, dash) {
  const seasons = contractSeasons(rows).slice(0, 4);
  const expanded = state.expandedContractSeason;
  return `
    ${expanded ? `<button id="closeContractYear">Back To Contracts</button>` : ""}
    <div class="contract-chart ${expanded ? "expanded" : ""}">
      ${seasons.map((season) => contractYearColumn(season, rows, dash.cap_by_year?.[season], expanded === season)).join("")}
    </div>
    ${table(["Player", "Age", ...seasons], rows, (row) => [row.name, row.age, ...seasons.map((season) => money(row.salary_by_year?.[season]))], "dashboard-contracts")}`;
}

function contractYearColumn(season, rows, cap, expanded) {
  const salaries = rows.map((row) => ({ row, salary: Number(row.salary_by_year?.[season] || 0) })).filter((item) => item.salary > 0).sort((a, b) => b.salary - a.salary);
  const hard = Number(cap?.hard_cap_millions || 230);
  const tax = Number(cap?.tax_line_millions || 190);
  const payroll = Number(cap?.salary_total_millions || salaries.reduce((sum, item) => sum + item.salary, 0));
  const scale = Math.max(hard, payroll, 1);
  return `<button class="contract-year ${expanded ? "active" : ""}" data-contract-season="${escapeAttr(season)}">
    <span class="contract-season">${escapeHtml(season)}</span>
    <span class="cap-line tax" style="bottom:${clampNumber((tax / scale) * 100, 0, 100)}%"><em>Tax</em></span>
    <span class="cap-line hard" style="bottom:${clampNumber((hard / scale) * 100, 0, 100)}%"><em>Hard</em></span>
    <span class="salary-stack" style="height:${clampNumber((payroll / scale) * 100, 0, 100)}%">
      ${salaries.map((item) => `<span class="salary-segment" style="height:${clampNumber((item.salary / Math.max(1, payroll)) * 100, 2, 100)}%" title="${escapeAttr(item.row.name)} ${money(item.salary)}">${escapeHtml(item.salary >= 12 || expanded ? item.row.name : "")}</span>`).join("")}
    </span>
    <span class="contract-total">${money(payroll)}</span>
  </button>`;
}

function refreshDashboardTable(button, tableId) {
  if (state.view !== "dashboard" || tableId !== "dashboard-player-summary") return false;
  return refreshDashboardPlayerSummary(button.closest(".player-summary-card"));
}

function refreshDashboardPlayerSummary(card = els.content.querySelector(".player-summary-card")) {
  if (!card) return false;
  const rows = rosterRows(state.data.dashboard || {});
  if (!rows.length) return false;
  const editable = !state.hydrating && teamLabel(state.data.dashboard?.team || state.dashboardTeam) === userTeam();
  card.innerHTML = dashboardPlayerSummaryTable(rows);
  wireDashboardPlayerCards(card);
  wireSummaryContractToggle(card);
  if (editable) {
    wireRotationMinuteInputs(card);
  }
  return true;
}

function wireSummaryContractToggle(root = els.content) {
  root.querySelectorAll("[data-summary-contract-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      state.dashboardContractView = state.dashboardContractView === "chart" ? "table" : "chart";
      refreshDashboardPlayerSummary(button.closest(".player-summary-card"));
    });
  });
}

function refreshDashboardStandings(root) {
  const card = root.closest(".standings-card");
  if (!card) return false;
  card.innerHTML = userConferenceStandings();
  wireDashboardStandingsControls(card);
  wireDashboardTeamJumps(card);
  return true;
}

function wireDashboardTeamJumps(root = els.content) {
  root.querySelectorAll("[data-dashboard-team-jump]").forEach((button) => {
    button.addEventListener("click", async () => {
      await switchDashboardTeam(button.dataset.dashboardTeamJump || userTeam());
    });
  });
}

function wireDashboardPlayerCards(root = els.content) {
  root.querySelectorAll("[data-dashboard-player-card]").forEach((button) => {
    if (button.dataset.playerCardWired) return;
    button.dataset.playerCardWired = "true";
    button.addEventListener("click", () => {
      dashboardPlayerCard(button.dataset.dashboardPlayerCard || "");
    });
  });
}

function wireDashboardProspectCards(root = els.content) {
  root.querySelectorAll("[data-draft-prospect-card]").forEach((button) => {
    if (button.dataset.prospectCardWired) return;
    button.dataset.prospectCardWired = "true";
    button.addEventListener("click", () => draftProspectCard(button.dataset.draftProspectCard));
  });
}

function wireDashboardStaffCards(root = els.content) {
  root.querySelectorAll("[data-dashboard-staff-card]").forEach((button) => {
    button.addEventListener("click", () => dashboardCoachCard(button.dataset.dashboardStaffCard || ""));
  });
}

function wireDashboardStandingsControls(root = els.content) {
  root.querySelectorAll("[data-standings-conference-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const current = button.dataset.standingsConference || "East";
      state.dashboardStandingsConference = current === "East" ? "West" : "East";
      if (!refreshDashboardStandings(button)) renderDashboard();
    });
  });
  root.querySelectorAll("[data-standings-view-all]").forEach((button) => {
    button.addEventListener("click", openStandingsModal);
  });
  root.querySelectorAll("[data-standings-trend-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const card = button.closest(".standings-card");
      const popover = card?.querySelector("[data-standings-trend-popover]");
      if (!card || !popover) return;
      const opening = popover.hidden;
      card.querySelectorAll("[data-standings-trend-toggle]").forEach((toggle) => {
        toggle.classList.toggle("is-open", opening && toggle === button);
        toggle.setAttribute("aria-expanded", opening && toggle === button ? "true" : "false");
      });
      popover.hidden = !opening;
      if (opening) positionStandingsTrendPopover(card, button, popover);
    });
  });
  root.querySelectorAll("[data-standings-trend-close]").forEach((button) => {
    button.addEventListener("click", () => {
      const card = button.closest(".standings-card");
      const popover = card?.querySelector("[data-standings-trend-popover]");
      if (popover) popover.hidden = true;
      card?.querySelectorAll("[data-standings-trend-toggle]").forEach((toggle) => {
        toggle.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
  });
}

function positionStandingsTrendPopover(card, button, popover) {
  requestAnimationFrame(() => {
    const cardRect = card.getBoundingClientRect();
    const rowRect = button.closest("tr")?.getBoundingClientRect() || button.getBoundingClientRect();
    const popoverRect = popover.getBoundingClientRect();
    const preferredTop = rowRect.top - cardRect.top + (rowRect.height - popoverRect.height) / 2;
    const maxTop = Math.max(6, cardRect.height - popoverRect.height - 6);
    popover.style.top = `${Math.max(6, Math.min(maxTop, preferredTop))}px`;
  });
}

function wireLeaguePanelControls(root = els.content) {
  root.querySelectorAll("[data-league-panel-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      state.dashboardLeaguePanel = state.dashboardLeaguePanel === "leaders" ? "wire" : "leaders";
      const card = button.closest(".events-card");
      if (!card) return;
      card.innerHTML = leagueEventRotator(Boolean(card.closest(".franchise-journey")));
      wireLeaguePanelControls(card);
      if (state.dashboardLeaguePanel === "leaders") startSummaryLeaderRotator();
      resetDashboardRotatorProgress();
    });
  });
  root.querySelectorAll("[data-league-panel-view-all]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (state.dashboardLeaguePanel === "leaders") await openLeagueLeadersModal();
      else openLeagueActivityCard();
    });
  });
}

// Home's chart is changed in place (morph.js), so a slider or button can be kept across redraws, and even turn into
// another control (a minutes slider into a next-game share slider). Each element is wired once (an expando, gone when
// the element is rebuilt), and every listener first checks the element is still what it was wired as.
function wireRotationMinuteInputs(root = els.content) {
  root.querySelectorAll("[data-minute-player]").forEach((input) => {
    if (input.dataset.minuteSaved !== undefined) globalThis.HomeDepth?.markMinutes?.(input, Number(input.value));
    if (input._minuteWired) return;
    input._minuteWired = true;
    const live = () => input.dataset.minutePlayer !== undefined;   // not a share slider (home-depth.js) by now
    // Rows hold still while a slider is dragged and re-sort when it is let go.
    const table = input.closest(".season-minutes-table");
    const endDrag = () => {
      if (!table?.dataset.houseDragging) return;
      delete table.dataset.houseDragging;
      reorderMinutesTable(table);
    };
    input.addEventListener("pointerdown", () => {
      if (!live()) return;
      input._minuteStart = null;
      if (table && !input.disabled) table.dataset.houseDragging = "true";
    });
    input.addEventListener("pointerup", () => { if (live()) { endDrag(); globalThis.HomeDepth?.endExchange?.(); } });
    input.addEventListener("pointercancel", () => { if (live()) { endDrag(); globalThis.HomeDepth?.endExchange?.(true); } });
    input.addEventListener("input", () => {
      if (!live()) return;
      const playerId = input.dataset.minutePlayer;
      const rows = rosterRows(state.data.dashboard || {});
      const start = rotationDragStart(playerId);
      if (input._minuteStart !== start) {
        input._minuteStart = start;
        globalThis.HomeDepth?.endExchange?.(true);
      }
      adjustRotationMinutes(playerId, Number(input.value), start, rows);
      // Home's depth chart moves only its own sliders while you drag: also rewriting the hidden full table restyled the
      // whole page at every step, about 45 ms (UI notes Dec 7). The others catch up when the slider is let go.
      const panel = input.closest(".season-depth-panel, [data-depth-mini]");
      syncRotationInputs(panel || root);
      if (panel) globalThis.HomeDepth?.showExchange?.(input, start, rows);
    });
    input.addEventListener("change", async () => {
      if (!live()) return;
      input._minuteStart = null;
      endDrag();
      globalThis.HomeDepth?.endExchange?.();
      // Home's depth chart waits for "Set minutes" (home-depth.js).
      if (input.closest(".season-depth-panel, [data-depth-mini]") && globalThis.HomeDepth?.touched) { globalThis.HomeDepth.touched(); return; }
      try {
        await saveRotationMinutes({ quiet: true });
        normalizeMinutesDomOrder(input.closest(".season-minutes-table"));
        document.querySelectorAll(".season-minutes-table").forEach((table) => { if (!table.getClientRects().length) normalizeMinutesDomOrder(table); });
      } catch (error) {
        state.rotationDraft = {};
        state.rotationLockedPlayerIds.clear();
        if (state.view === "dashboard") renderDashboard();
        showToast(`Minutes were not saved. ${error.message || String(error)}`, true);
      }
    });
  });
  root.querySelectorAll("[data-minute-reset-player]").forEach((button) => {
    if (button._minuteResetWired) return;
    button._minuteResetWired = true;
    button.addEventListener("click", () => {
      if (button.dataset.minuteResetPlayer === undefined) return;
      if (button.closest(".season-depth-panel, [data-depth-mini]") && globalThis.HomeDepth?.release) globalThis.HomeDepth.release(button.dataset.minuteResetPlayer);
      else resetRotationMinutes(button.dataset.minuteResetPlayer);
    });
  });
  root.querySelectorAll("[data-minute-rest-player]").forEach((button) => {
    if (button._minuteRestWired) return;
    button._minuteRestWired = true;
    button.addEventListener("click", (event) => {
      if (button.dataset.minuteRestPlayer === undefined) return;
      event.stopPropagation();
      if (!button.disabled) openRestMenu(button);
    });
  });
  wireCoachRestToggles(root);
}

function wireRotationResetAllControl(root = document) {
  const button = root.querySelector('[data-board-window="minutes"] [data-minute-reset-all]');
  if (!button || button.dataset.rotationResetWired) return;
  button.dataset.rotationResetWired = "true";
  button.disabled = state.hydrating || teamLabel(state.data.dashboard?.team || state.dashboardTeam || userTeam()) !== userTeam();
  button.addEventListener("click", () => resetRotationMinutes());
}

async function resetRotationMinutes(playerId = "") {
  if (state.simulationRunning || state.hydrating || state.busy) return;
  const rows = rosterRows(state.data.dashboard || {});
  if (!rows.length) return;
  ensureRotationDraft(rows);
  if (playerId) {
    const row = rows.find((item) => String(item.id) === String(playerId));
    if (!row || rotationOffPlan(row) || !state.rotationLockedPlayerIds.has(String(playerId))) return;
    state.rotationLockedPlayerIds.delete(String(playerId));
  } else {
    state.rotationLockedPlayerIds.clear();
  }
  autofillRotationDraft(rows);
  const table = document.querySelector('[data-board-window="minutes"] .season-minutes-table');
  syncRotationInputs(table || els.content);
  try {
    await saveRotationMinutes({quiet:true});
  } catch (error) {
    state.rotationDraft = {};
    state.rotationLockedPlayerIds.clear();
    if (state.view === "dashboard") renderDashboard();
    showToast(`Minutes were not reset. ${error.message || String(error)}`, true);
  }
}

function wireDashboardStaffControls(editable) {
  if (!editable) return;
  const toggle = els.content.querySelector("[data-staff-market-toggle]");
  const popover = els.content.querySelector("[data-staff-market-popover]");
  const setOpen = (open) => {
    if (!toggle || !popover) return;
    popover.hidden = !open;
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.classList.toggle("open", open);
  };
  toggle?.addEventListener("click", () => setOpen(popover?.hidden !== false));
  els.content.querySelector("[data-staff-market-close]")?.addEventListener("click", () => setOpen(false));
  els.content.querySelector("[data-staff-market-filter]")?.addEventListener("change", (event) => {
    const role = event.target.value || "all";
    els.content.querySelectorAll("[data-staff-candidate-slot]").forEach((row) => {
      row.hidden = role !== "all" && row.dataset.staffCandidateSlot !== role;
    });
  });
  els.content.querySelectorAll("[data-staff-candidate]").forEach((button) => {
    button.addEventListener("click", () => openDashboardStaffNegotiation(button.dataset.staffCandidate));
  });
  els.content.querySelectorAll(".staff-role-button[data-staff-role]").forEach((button) => {
    button.addEventListener("click", () => fireDashboardStaff(button.dataset.staffRole, button.dataset.staffName || "this staff member"));
  });
}

function wireDashboardOverview(editable) {
  wireSeasonEfficiencyChart();
  wirePlayerGameScoreCharts();
  els.content.querySelectorAll("[data-season-prospect-sort]").forEach((button) => button.addEventListener("click", () => {
    state.dashboardProspectSort = nextSeasonProspectSort(button.dataset.seasonProspectSort);
    renderDashboard();
  }));
  els.content.querySelectorAll("[data-unified-workspace]").forEach((button) => {
    button.addEventListener("click", () => {
      const workspace = button.dataset.unifiedWorkspace || "roster";
      if (workspace === state.dashboardWorkspace) return;
      state.dashboardWorkspace = workspace;
      renderDashboard();
    });
  });
  els.content.querySelectorAll("[data-unified-intel-panel]").forEach((button) => {
    button.addEventListener("click", () => {
      const panel = button.dataset.unifiedIntelPanel || "profile";
      if (panel === state.dashboardIntelPanel) return;
      state.dashboardIntelPanel = panel;
      renderDashboard();
    });
  });
  const teamSelect = document.getElementById("dashboardTeamSelect");
  if (teamSelect) {
    teamSelect.addEventListener("change", async (event) => {
      const chosen = event.target.value || userTeam();
      await switchDashboardTeam(chosen);
      if (lookingAtAnotherTeam(chosen)) event.target.value = userTeam();   // a look, not a switch: the picker stays on you
    });
  }
  els.content.querySelectorAll("[data-dashboard-team-reset]").forEach((button) => {
    button.addEventListener("click", async () => {
      await switchDashboardTeam(userTeam());
    });
  });
  els.content.querySelectorAll("[data-team-front-office]").forEach((button) => {
    button.addEventListener("click", () => openTeamFrontOfficeRead());
  });
  wireDashboardTeamJumps();
  els.content.querySelectorAll("[data-front-office-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      state.frontOfficeOpen = !state.frontOfficeOpen;
      const launcher = button.closest("[data-front-office-launcher]");
      const expansion = launcher?.querySelector(".front-office-expansion");
      const radialMenu = launcher?.querySelector(".front-office-radial-menu");
      launcher?.classList.toggle("open", state.frontOfficeOpen);
      if (expansion) expansion.hidden = !state.frontOfficeOpen;
      if (radialMenu) radialMenu.setAttribute("aria-hidden", state.frontOfficeOpen ? "false" : "true");
      button.setAttribute("aria-expanded", state.frontOfficeOpen ? "true" : "false");
      button.setAttribute("aria-label", `${state.frontOfficeOpen ? "Close" : "Open"} Front Office`);
    });
  });
  els.content.querySelectorAll(".front-office-radial-menu .dashboard-action-button").forEach((button) => {
    button.addEventListener("click", () => {
      state.frontOfficeOpen = false;
      const launcher = button.closest("[data-front-office-launcher]");
      launcher?.classList.remove("open");
      launcher?.querySelector(".front-office-radial-menu")?.setAttribute("aria-hidden", "true");
      const toggle = launcher?.querySelector("[data-front-office-toggle]");
      toggle?.setAttribute("aria-expanded", "false");
      toggle?.setAttribute("aria-label", "Open Front Office");
    });
  });
  els.content.querySelectorAll("[data-dashboard-trade]").forEach((button) => {
    button.addEventListener("click", async () => {
      await openTradeRoomModal(button.dataset.dashboardTrade || "builder");
    });
  });
  els.content.querySelectorAll("[data-dashboard-offers]").forEach((button) => {
    button.addEventListener("click", openTradeOffersModal);
  });
  els.content.querySelectorAll("[data-dashboard-player-finder]").forEach((button) => {
    button.addEventListener("click", openPlayerFinderModal);
  });
  els.content.querySelectorAll("[data-award-view-all]").forEach((button) => {
    button.addEventListener("click", openLeagueLeadersModal);
  });
  els.content.querySelectorAll("[data-extension-player]").forEach((button) => {
    button.addEventListener("click", () => openExtensionNegotiation(button.dataset.extensionPlayer || ""));
  });
  els.content.querySelectorAll("[data-dashboard-settings]").forEach((button) => {
    button.addEventListener("click", openSettingsModal);
  });
  wireDashboardStandingsControls();
  wireDashboardPlayerCards();
  wireDashboardProspectCards();
  wireDashboardStaffCards();
  wireSummaryContractToggle();
  wireLeaguePanelControls();
  wireFreeAgentModeToggles();
  wireDevelopmentLegend();
  wireDashboardStaffControls(editable);
  els.content.querySelectorAll("[data-dashboard-view]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (["staff", "calendar", "draft", "playoffs", "freeagents", "freeagency"].includes(button.dataset.dashboardView)) return openClipboardWindow(button.dataset.dashboardView);
      state.view = button.dataset.dashboardView || "dashboard";
      syncNavActive();
      await ensureViewData(true);
      render();
      window.scrollTo({ top: 0, left: 0 });
    });
  });
  els.content.querySelectorAll("[data-calendar-step]").forEach((button) => {
    button.addEventListener("click", async () => {
      state.calendarMonth = addMonths(state.calendarMonth || String(state.home?.save?.current_date || "").slice(0, 7), Number(button.dataset.calendarStep || 0));
      await loadDashboardCalendar(state.dashboardTeam || userTeam());
      renderDashboard();
    });
  });
  els.content.querySelectorAll("[data-box-score]").forEach((button) => {
    button.addEventListener("click", () => openBoxScore(button.dataset.boxScore));
  });
  if (!editable) return;
  els.content.querySelectorAll("[data-starting-slot-button]").forEach((button) => {
  button.addEventListener("click", () => {
    const slot = Number(button.dataset.startingSlotButton);
    if (!state.startingDraft) return;

    if (state.startingDraft[slot]) {
      state.startingDraft[slot] = "";
      state.startingPickerSlot = null;
    } else {
      state.startingPickerSlot = slot;
    }

    renderDashboard();
  });
  });

  els.content.querySelectorAll("[data-starting-pick]").forEach((button) => {
    button.addEventListener("click", () => {
      const slot = Number(state.startingPickerSlot);
      if (!slot || !state.startingDraft) return;

      state.startingDraft[slot] = button.dataset.startingPick;
      state.startingPickerSlot = null;
      renderDashboard();
    });
  });

  const closeStartingPicker = els.content.querySelector("[data-close-starting-picker]");
  if (closeStartingPicker) {
    closeStartingPicker.addEventListener("click", () => {
      state.startingPickerSlot = null;
      renderDashboard();
    });
  }

  const setStartingFive = document.getElementById("setStartingFive");
  if (setStartingFive) {
    setStartingFive.addEventListener("click", saveStartingFiveFromDraft);
  }
  const auto = document.getElementById("autoStartingFive");
  if (auto) auto.addEventListener("click", () => saveStartingFive({}, { auto: true }));
  wireRotationMinuteInputs();
}

function wireFranchiseJourney() {
  const scroller = els.content.querySelector("[data-journey-scroll]");
  const chapters = [...els.content.querySelectorAll("[data-journey-chapter]")];
  const navButtons = [...els.content.querySelectorAll("[data-journey-jump]")];
  const progress = els.content.querySelector(".journey-progress span");
  if (!scroller || !chapters.length) return;

  const activateChapter = (key) => {
    state.journeyChapter = key;
    navButtons.forEach((button) => button.classList.toggle("active", button.dataset.journeyJump === key));
    chapters.forEach((chapter) => chapter.classList.toggle("is-active", chapter.dataset.journeyChapter === key));
  };

  navButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.journeyJump;
      const chapter = chapters.find((candidate) => candidate.dataset.journeyChapter === key);
      if (!chapter) return;
      activateChapter(key);
      chapter.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  state.journeyObserver?.disconnect();
  state.journeyObserver = new IntersectionObserver((entries) => {
    const visible = entries
      .filter((entry) => entry.isIntersecting)
      .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (visible?.target?.dataset?.journeyChapter) activateChapter(visible.target.dataset.journeyChapter);
  }, { root: scroller, threshold: [0.45, 0.62, 0.8] });
  chapters.forEach((chapter) => state.journeyObserver.observe(chapter));

  const updateProgress = () => {
    if (!progress) return;
    const distance = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
    progress.style.transform = `scaleX(${clampNumber(scroller.scrollTop / distance, 0, 1)})`;
  };
  scroller.addEventListener("scroll", updateProgress, { passive: true });
  updateProgress();

  const logoStage = els.content.querySelector("[data-journey-logo-stage]");
  const hero = els.content.querySelector(".journey-today");
  if (logoStage && hero && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    hero.addEventListener("pointermove", (event) => {
      const bounds = hero.getBoundingClientRect();
      const x = ((event.clientX - bounds.left) / Math.max(1, bounds.width) - 0.5) * 2;
      const y = ((event.clientY - bounds.top) / Math.max(1, bounds.height) - 0.5) * 2;
      logoStage.style.setProperty("--journey-pointer-x", x.toFixed(3));
      logoStage.style.setProperty("--journey-pointer-y", y.toFixed(3));
    });
    hero.addEventListener("pointerleave", () => {
      logoStage.style.setProperty("--journey-pointer-x", "0");
      logoStage.style.setProperty("--journey-pointer-y", "0");
    });
  }

  const initialKey = chapters.some((chapter) => chapter.dataset.journeyChapter === state.journeyChapter)
    ? state.journeyChapter
    : chapters[0].dataset.journeyChapter;
  activateChapter(initialKey);
  if (initialKey !== chapters[0].dataset.journeyChapter) {
    requestAnimationFrame(() => chapters.find((chapter) => chapter.dataset.journeyChapter === initialKey)?.scrollIntoView({ block: "start" }));
  }
}

// Looking at another team is read-only (user, 2026-12-15): Home and the management screens stay on your team, and
// another team opens as its own page over them (team-page.js). Only your own team switches the dashboard (a reset);
// a real change of job comes from the job market, which reloads the save.
function lookingAtAnotherTeam(team) {
  const target = team ? teamLabel(team) : "";
  return Boolean(target) && target !== userTeam();
}

async function switchDashboardTeam(team) {
  if (lookingAtAnotherTeam(team)) {
    state.dashboardTeam = userTeam();
    globalThis.TeamPage?.open?.(teamLabel(team));
    return;
  }
  state.dashboardTeam = userTeam();
  state.dashboardStandingsConference = "";
  state.rotationDraft = {};
  state.rotationLockedPlayerIds.clear();
  state.startingDraft = null;
  state.startingSavedSignature = "";
  state.startingPickerSlot = null;
  state.developmentPlayerIds = [];
  state.developmentSelectionTouched = false;
  state.hydrating = true;
  setBusy(true);
  try {
    await ensureViewData(true);
  } finally {
    state.hydrating = false;
    setBusy(state.busyDepth > 0);
    renderDashboard();
  }
}

function wireDevelopmentLegend() {
  els.content.querySelectorAll("[data-development-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      const playerId = button.dataset.developmentRemove;
      state.developmentSelectionTouched = true;
      clearDevelopmentNewBadge();
      state.developmentPlayerIds = state.developmentPlayerIds.filter((id) => id !== playerId);
      renderDashboard();
    });
  });
  els.content.querySelectorAll("[data-development-swap]").forEach((select) => {
    select.addEventListener("change", () => {
      const index = Number(select.dataset.developmentSwap || 0);
      const nextId = select.value;
      if (!nextId) return;
      state.developmentSelectionTouched = true;
      clearDevelopmentNewBadge();
      const draft = [...state.developmentPlayerIds];
      if (!draft.includes(nextId) || draft[index] === nextId) {
        draft[index] = nextId;
        state.developmentPlayerIds = [...new Set(draft)].slice(0, DEVELOPMENT_LINE_LIMIT);
        renderDashboard();
      }
    });
  });
  const add = els.content.querySelector("[data-development-add]");
  const addSelect = els.content.querySelector("[data-development-add-select]");
  if (add && addSelect) {
    add.addEventListener("click", () => {
      if (state.developmentPlayerIds.length >= DEVELOPMENT_LINE_LIMIT || !addSelect.value) return;
      state.developmentSelectionTouched = true;
      clearDevelopmentNewBadge();
      if (!state.developmentPlayerIds.includes(addSelect.value)) {
        state.developmentPlayerIds = [...state.developmentPlayerIds, addSelect.value].slice(0, DEVELOPMENT_LINE_LIMIT);
        renderDashboard();
      }
    });
  }
}

function wireContractsBlock() {
  const close = document.getElementById("closeContractYear");
  if (close) close.addEventListener("click", () => {
    state.expandedContractSeason = "";
    renderDashboard();
  });
  els.content.querySelectorAll("[data-contract-season]").forEach((button) => {
    button.addEventListener("click", () => {
      state.expandedContractSeason = button.dataset.contractSeason;
      renderDashboard();
    });
  });
}

async function saveStartingFiveFromDraft() {
  const draft = state.startingDraft || {};
  const allFilled = [1, 2, 3, 4, 5].every((slot) => draft[slot]);

  if (!allFilled) {
    showToast("Fill all five starting spots before setting the lineup.", true);
    return;
  }

  await saveStartingFive({
    1: draft[1],
    2: draft[2],
    3: draft[3],
    4: draft[4],
    5: draft[5],
  });
}

async function saveStartingFive(slots, options = {}) {
  const payload = { ...savePayload(), team: userTeam() };
  if (options.auto) payload.auto = true;
  else payload.slots = slots;
  const result = await action("set_starting_five", payload);
  if (result.status === "blocked") return showToast(result.reason || "Starting 5 update blocked.", true);

  state.data.dashboard = result.dashboard;
  state.data.statusDashboard = result.dashboard;
  state.rotationDraft = {};
  state.rotationLockedPlayerIds.clear();
  state.startingDraft = null;
  state.startingSavedSignature = "";
  state.startingPickerSlot = null;

  renderDashboard();
  showToast("Starting 5 updated");
}

async function saveRotationMinutes(options = {}) {
  const minutes = { ...state.rotationDraft };
  const lockedPlayerIds = [...state.rotationLockedPlayerIds];
  const previousSignals = state.view === "dashboard" ? captureTeamSignalBars() : null;
  // PASS2-1213: Home's chart asks for a light answer (only its own fields, save.rotation_slice) and saves in order
  // (HomeDepth.inOrder: a late answer never overwrites a newer change). Only the players you moved can change the five.
  const moved = typeof rotationEditedIds === "function" ? [...rotationEditedIds()] : null;
  const light = options.light === true && Boolean(globalThis.HomeDepth?.mergeSlice);
  const send = () => action("set_rotation_minutes", {
    ...savePayload(),
    team: userTeam(),
    minutes,
    locked_player_ids: lockedPlayerIds,
    update_starters: options.starters === true,
    ...(moved ? { moved_player_ids: moved } : {}),
    ...(light ? { light: true } : {}),
  });
  const result = await (globalThis.HomeDepth?.inOrder ? globalThis.HomeDepth.inOrder(send) : send());
  if (result.status === "blocked") {
    if (options.quiet) throw new Error(result.reason || "Rotation update blocked.");
    return showToast(result.reason || "Rotation update blocked.", true);
  }
  if (result.rotation) globalThis.HomeDepth.mergeSlice(result.rotation);
  else {
    state.data.dashboard = result.dashboard;
    state.data.statusDashboard = result.dashboard;
  }
  if (JSON.stringify(state.rotationDraft) === JSON.stringify(minutes)) {
    state.rotationDraft = {};
    state.rotationLockedPlayerIds.clear();
    state.depthMinutesPending = false;
  }
  if (options.quiet) {
    // Minutes set on Home's depth chart (UI notes Dec 7, 9th batch): only the chart is drawn again, not the whole
    // dashboard (about 2.5 s). The other minute sliders already moved with the drag.
    const panel = options.light && state.view === "dashboard" ? document.querySelector(".season-depth-panel") : null;
    if (panel && globalThis.HomeDepth?.refresh) {
      ensureRotationDraft(rosterRows(state.data.dashboard || {}));
      globalThis.HomeDepth.refresh();
      return;
    }
    if (state.view === "dashboard") {
      renderDashboard();
      animateTeamSignalsFrom(previousSignals);
    }
    return;
  }
  renderDashboard();
  animateTeamSignalsFrom(previousSignals);
  showToast("Rotation saved");
}

// Your series carries its mark in the markup: a redraw that only marked it afterwards showed it blinking off.
function seriesCard(series) {
  const teams = series.teams || [];
  const scores = series.score || [];
  const winner = teamLabel(series.winner);
  const winnerId = series.winner_team_id || series.winner?.id;
  const completed = series.status === "completed";
  const status = rowLabel(series.status || "");
  const gameCount = (series.game_ids || []).length;
  const tag = gameCount ? "button" : "div";
  const interaction = gameCount
    ? `type="button" data-playoff-series="${escapeAttr(series.id || "")}" aria-label="Open latest box score for ${escapeAttr(`${teamLabel(teams[0])} versus ${teamLabel(teams[1])}`)}"`
    : "";
  const title = (gameCount
    ? `Open latest box score · ${gameCount} game${gameCount === 1 ? "" : "s"} played`
    : `${rowLabel(series.round || "Series")} · ${status}`) + (series.rematch ? ` · ${series.rematch}` : "");
  const teamRow = (team, score) => {
    const label = teamLabel(team);
    const id = team?.id || team?.team_id || (typeof team === "string" && team.startsWith("team_") ? team : "");
    const isWinner = winnerId ? id === winnerId : Boolean(winner && winner === label);
    const isLoser = completed && winnerId && id && id !== winnerId;
    const outcome = isWinner ? "series-team-winner" : isLoser ? "series-team-loser" : "";
    return `<div class="series-team ${outcome}"${id ? ` data-team-id="${escapeAttr(id)}"` : ""}>${teamLogoSrc(label) ? `<img src="${escapeAttr(teamLogoSrc(label))}" alt=""${globalThis.teamPageAttr?.(label) ?? ""} />` : ""}<strong${globalThis.teamPageAttr?.(label) ?? ""}>${escapeHtml(label || "TBD")}</strong><span>${score ?? 0}</span></div>`;
  };
  const firstTeam = teams[0];
  const secondTeam = teams[1] || (series.pending_seed ? `Play-in #${series.pending_seed}` : "");
  return `
    <${tag} class="series-card ${gameCount ? "series-card-button" : "series-card-empty"}"${yourSeriesAttr(teams)} ${interaction} title="${escapeAttr(title)}">
      ${teamRow(firstTeam, scores[0])}
      ${teamRow(secondTeam, scores[1])}
    </${tag}>${series.rematch ? `<small class="series-rematch" title="${escapeAttr(series.rematch)}">${escapeHtml(series.rematch.replace(/^Rematch of /, "Rematch: "))}</small>` : ""}`;
}

function yourSeriesAttr(teams) {
  const mine = typeof state !== "undefined" ? state.home?.save?.user_team : null;
  const names = [mine?.id, mine?.team_id, mine?.abbrev].filter(Boolean).map(String);   // unplayed play-in rows hold abbreviations
  return (teams || []).some((team) => names.includes(String(team?.id ?? team?.team_id ?? team))) ? ` data-yours="true"` : "";
}

function playoffBracket(series, champion, playIn = {}) {
  const west = bracketConferenceRounds("West", series);
  const east = bracketConferenceRounds("East", series);
  const final = bracketSeriesFromFeeders(series.find(item => item.round === "finals"), [west[2][0], east[2][0]], "finals-preview", "finals");
  return `
    <div class="tournament-bracket has-stories">
      ${bracketConference("West", series, playIn.West, west)}
      <div class="bracket-finals">
        <div class="bracket-conference-title">Finals</div>
      <div class="bracket-node final-node" data-bracket-series="finals">${seriesCard(final)}</div>
        ${champion ? `<div class="bracket-champion">Champion: ${escapeHtml(teamLabel(champion))}</div>` : ""}
      </div>
      ${bracketConference("East", series, playIn.East, east)}
      ${bracketStories(series)}
    </div>`;
}

// PASS15: the surprise lines (at most one a series), in room kept under the bracket so nothing moves when one arrives.
// Yours first, then the latest round; four fit.
function bracketStories(series) {
  const rounds = ["first_round", "conference_semifinals", "conference_finals", "finals"];
  const mine = (row) => (yourSeriesAttr(row.teams || []) ? 1 : 0);
  const rows = series.filter((row) => row.surprise?.text)
    .sort((a, b) => mine(b) - mine(a) || rounds.indexOf(b.round) - rounds.indexOf(a.round)).slice(0, 4);
  return `<div class="bracket-stories">${rows.map((row) => {
    const logo = teamLogoSrc(row.surprise.abbrev);
    return `<p data-story="${escapeAttr(row.id || "")}">${logo ? `<img src="${escapeAttr(logo)}" alt="" />` : ""}<span>${escapeHtml(row.surprise.text)}</span></p>`;
  }).join("")}</div>`;
}

function bracketSeriesFromFeeders(actual, feeders, id, round) {
  const sourceIds = feeders.map(s => s.id);
  const winners = feeders.map(s => s.winner || s.teams?.find(t => t?.id === s.winner_team_id));
  if (!actual) return {id, round, teams:winners, score:[0, 0], source_series_ids:sourceIds};
  const indices = winners.map(winner => winner ? (actual.teams || []).findIndex(team => team?.id === winner.id) : -1);
  if (indices.every(i => i >= 0) && new Set(indices).size === 2) {
    return {...actual, source_series_ids:sourceIds, teams:indices.map(i => actual.teams[i]), score:indices.map(i => actual.score?.[i] ?? 0)};
  }
  return {...actual, source_series_ids:sourceIds};
}

function bracketConferenceRounds(conference, series) {
  let first = series.filter(s => s.conference === conference && s.round === "first_round");
  const originalOrder = new Map(first.map((s, i) => [s.id, s.bracket_slot ?? i]));
  first.sort((a, b) => originalOrder.get(a.id) - originalOrder.get(b.id));
  const actualSemis = series.filter(s => s.conference === conference && s.round === "conference_semifinals");
  const feeders = parent => {
    const explicit = parent.source_series_ids || [];
    return first.filter(child => explicit.length ? explicit.includes(child.id) :
      (parent.team_ids || (parent.teams || []).map(t => t?.id)).some(id => id &&
        (id === child.winner_team_id || id === child.winner?.id || (child.team_ids || (child.teams || []).map(t => t?.id)).includes(id))));
  };
  // Old careers may contain alphabetically paired semifinals. Display their
  // actual branches together without altering matchups or played results.
  actualSemis.sort((a, b) => Math.min(...feeders(a).map(s => originalOrder.get(s.id))) - Math.min(...feeders(b).map(s => originalOrder.get(s.id))));
  const grouped = actualSemis.flatMap(feeders);
  first = [...new Map([...grouped, ...first].map(s => [s.id, s])).values()];
  const semis = [0, 1].map(i => {
    const children = first.slice(i * 2, i * 2 + 2);
    return bracketSeriesFromFeeders(actualSemis[i], children, `${conference}:semi:${i}`, "conference_semifinals");
  });
  const final = bracketSeriesFromFeeders(series.find(s => s.conference === conference && s.round === "conference_finals"), semis, `${conference}:final`, "conference_finals");
  return [first, semis, [final]];
}

function bracketConference(conference, series, playIn, rounds = bracketConferenceRounds(conference, series)) {
  const roundOrder = ["first_round", "conference_semifinals", "conference_finals"];
  return `
    <div class="bracket-conference ${conference.toLowerCase()}">
      <div class="bracket-conference-title">${escapeHtml(conference)}</div>
      <div class="bracket-rounds">
        ${playIn ? bracketPlayIn(conference, playIn, rounds[0]) : `<div class="bracket-round"><div class="bracket-round-title">Play-In</div><div class="bracket-placeholder">Not recorded</div></div>`}
        ${roundOrder.map((round, i) => bracketRound(round, rounds[i], rounds[i + 1], conference)).join("")}
      </div>
    </div>`;
}

function playoffGameOutcome(game) {
  if (!game || game.home_score == null || game.away_score == null) return null;
  const homeScore = Number(game.home_score), awayScore = Number(game.away_score);
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore) || homeScore === awayScore) return null;
  const homeId = game.home_team_id || game.home_team?.id;
  const awayId = game.away_team_id || game.away_team?.id;
  const homeTeam = game.home_team || homeId;
  const awayTeam = game.away_team || awayId;
  return homeScore > awayScore
    ? {winnerId:homeId,loserId:awayId,winner:homeTeam,loser:awayTeam}
    : {winnerId:awayId,loserId:homeId,winner:awayTeam,loser:homeTeam};
}

function bracketPlayIn(conference, playIn, firstRound = []) {
  const teams = playIn.teams || {};
  const games = playIn.games || [];
  const toward = conference === "West" ? "→" : "←";
  const teamRow = (team, score, outcome = "") => {
    const label = teamLabel(team);
    const logo = teamLogoSrc(label);
    const id = team?.id || team?.team_id || (typeof team === "string" && team.startsWith("team_") ? team : "");
    return `<div class="series-team ${outcome}"${id ? ` data-team-id="${escapeAttr(id)}"` : ""}>${logo ? `<img src="${escapeAttr(logo)}" alt=""${globalThis.teamPageAttr?.(label) ?? ""} />` : ""}<strong${globalThis.teamPageAttr?.(label) ?? ""}>${escapeHtml(label || "TBD")}</strong><span>${score}</span></div>`;
  };
  const match = (index, label, away, home) => {
    const game = games[index];
    if (!game) return `<div class="bracket-node" data-play-in-stage="${index}" style="grid-row:${index === 2 ? '1 / 3' : index === 1 ? '4 / 6' : '7 / 9'}"><div class="bracket-round-title">${label}</div><div class="series-card series-card-empty"${yourSeriesAttr([away, home])}>${teamRow(away, "—")}${teamRow(home, "—")}</div></div>`;
    const outcome = playoffGameOutcome(game);
    const rowOutcome = team => {
      const id = team?.id || team?.team_id;
      if (!outcome || !id) return "";
      if (id === outcome.winnerId) return "series-team-winner";
      return index === 0 ? "series-team-advancing" : "series-team-loser";
    };
    return `<div class="bracket-node" data-play-in-stage="${index}" style="grid-row:${index === 2 ? '1 / 3' : index === 1 ? '4 / 6' : '7 / 9'}"><div class="bracket-round-title">${label}</div><button type="button" class="series-card series-card-button"${yourSeriesAttr([game.away_team, game.home_team])} data-game-box="${escapeAttr(game.game_id)}">${teamRow(game.away_team, game.away_score ?? 0, rowOutcome(game.away_team))}${teamRow(game.home_team, game.home_score ?? 0, rowOutcome(game.home_team))}</button></div>`;
  };
  const finalNineTen = playoffGameOutcome(games[1])?.winner || "9/10 winner";
  const finalSevenEight = playoffGameOutcome(games[0])?.loser || "7/8 loser";
  const qualifiers = [[8, playIn.seed_8_team_id || teams["8"]?.id, 50], [7, playIn.seed_7_team_id || teams["7"]?.id, 350]];
  const conferenceKey = conference.toLowerCase();
  const flowMarker = `bracket-play-in-flow-${conferenceKey}`;
  const qualifierMarker = `bracket-play-in-qualifier-${conferenceKey}`;
  const paths = qualifiers.map(([seed, teamId, y]) => {
    const slot = firstRound.findIndex(s => String(s.pending_seed) === String(seed) || teamId && (s.team_ids || (s.teams || []).map(t => t?.id)).includes(teamId));
    return slot < 0 ? "" : `<path data-qualifier-seed="${seed}" data-to-series="${escapeAttr(firstRound[slot].id)}" marker-end="url(#${qualifierMarker})" d="M0 ${y} H9 V${50 + slot * 100} H18"/>`;
  }).join("");
  return `<div class="bracket-round bracket-play-in">
    <div class="bracket-round-title"${playIn.status === "not_recorded" ? ' title="This career has no recorded play-in results."' : ""}>Play-In${playIn.status === "not_recorded" ? " · Unrecorded" : ""}</div>
    <div class="bracket-node-stack">
      ${match(2, `Final · Winner ${toward} #8`, finalNineTen, finalSevenEight)}
      ${match(1, "9 vs 10 · Winner ↑", teams["10"], teams["9"])}
      ${match(0, `7 vs 8 · Winner ${toward} #7`, teams["8"], teams["7"])}
      <svg class="play-in-feeder-links" viewBox="0 0 30 400" preserveAspectRatio="none" aria-hidden="true"><defs>${bracketArrowMarker(flowMarker)}</defs><path data-playin-flow="9-10-winner" marker-end="url(#${flowMarker})" d="M30 200 H18 V34 H30"/><path data-playin-flow="7-8-loser" marker-end="url(#${flowMarker})" d="M30 350 H6 V62 H30"/></svg>
      <span class="play-in-feeder-label winner">Winner</span>
      <span class="play-in-feeder-label loser">Loser</span>
      <svg class="bracket-round-links" viewBox="0 0 18 400" preserveAspectRatio="none" aria-hidden="true"><defs>${bracketArrowMarker(qualifierMarker)}</defs>${paths}</svg>
    </div>
  </div>`;
}

function bracketArrowMarker(id) {
  return `<marker id="${escapeAttr(id)}" viewBox="0 0 5 5" markerWidth="5" markerHeight="5" refX="4.5" refY="2.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L5 2.5 L0 5 Z" fill="var(--season-line)" stroke="none"/></marker>`;
}

function bracketRound(round, roundSeries, nextSeries, conference = "") {
  const label = {
    first_round: "First Round",
    conference_semifinals: "Semifinals",
    conference_finals: "Conference Final",
  }[round] || rowLabel(round);
  const markerId = `bracket-link-${conference.toLowerCase()}-${round}`;
  return `
    <div class="bracket-round bracket-${escapeAttr(round)}">
      <div class="bracket-round-title">${escapeHtml(label)}</div>
      <div class="bracket-node-stack">
        ${roundSeries.length
          ? roundSeries.map((item, i) => `<div class="bracket-node" data-bracket-series="${escapeAttr(item.id || '')}" style="grid-row:${round === 'first_round' ? `${1 + i * 2} / ${3 + i * 2}` : round === 'conference_semifinals' ? `${2 + i * 4} / ${4 + i * 4}` : '4 / 6'}">${seriesCard(item)}</div>`).join("")
          : `<div class="bracket-node bracket-placeholder">TBD</div>`}
        ${nextSeries ? `<svg class="bracket-round-links" viewBox="0 0 18 400" preserveAspectRatio="none" aria-hidden="true"><defs>${bracketArrowMarker(markerId)}</defs>${roundSeries.map((item, i) => {
          const target = nextSeries.findIndex(s => s.source_series_ids?.includes(item.id));
          if (target < 0) return "";
          const startY = round === 'first_round' ? 50 + i * 100 : 100 + i * 200;
          const endY = round === 'first_round' ? 100 + target * 200 : 200;
          return `<path data-from-series="${escapeAttr(item.id)}" data-to-series="${escapeAttr(nextSeries[target].id)}" marker-end="url(#${markerId})" d="M0 ${startY} H9 V${endY} H18"/>`;
        }).join('')}</svg>` : round === "conference_finals" ? `<svg class="bracket-round-links" viewBox="0 0 18 400" preserveAspectRatio="none" aria-hidden="true"><defs>${bracketArrowMarker(markerId)}</defs><path data-from-series="${escapeAttr(roundSeries[0]?.id || "")}" data-to-series="finals" marker-end="url(#${markerId})" d="M0 200 H18"/></svg>` : ""}
      </div>
    </div>`;
}

