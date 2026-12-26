/* draft-room.js (PASS19): the draft screen's two call buttons (Trade up, Trade down) and the scouting lead's lines.
   Loads after app-draft-offseason.js. Every line is worked out from what the screen already shows: your scouts' board,
   the league's ranks, the picks made and each roster's thin spot. Never a planned pick or a hidden rating. */

// ---- What the lead says. A pure replay of the night up to the pick on the clock, so it is the same however the
// picks arrived, and nothing has to be remembered. ----
const DRAFT_GROUPS = {guard: "guard", wing: "wing", big: "big man"};
function draftNth(value) {
  const n = Math.round(value), tail = n % 100;
  return `${n}${tail >= 11 && tail <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
}
function draftPositionGroup(position) {
  const first = String(position || "").split(/[\/ -]/)[0].toUpperCase();
  return ["PG", "SG", "G"].includes(first) ? "guard" : ["SF", "F"].includes(first) ? "wing" : ["PF", "C"].includes(first) ? "big" : "";
}

// Two prospects too close to call on the numbers the board shows: expected peak within a point, floor and ceiling
// within two. A number missing on either side is no reason to call it close.
function draftCloseCall(a, b) {
  const near = (key, most) => {
    const [one, two] = [a?.[key], b?.[key]].map((value) => value === null || value === undefined || value === "" ? NaN : Number(value));
    return Math.abs(one - two) <= most;
  };
  return near("potential", 1) && near("floor", 2) && near("ceiling", 2);
}

function draftScoutLines({rows = [], picks = [], clock = 0, me = "", needs = {}, grade = 60, down = []}) {
  const sharp = grade >= 70;
  const num = (value, fallback) => (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) ? fallback : Number(value);
  const board = rows.filter((row) => num(row.rank, 0) > 0).sort((a, b) => num(a.rank) - num(b.rank));
  const byId = new Map(board.map((row) => [String(row.id), row]));
  const taken = new Set(), said = new Set(), count = {}, lines = [], doubted = new Set();
  let backed = "";
  let lastAt = -99;
  for (let i = 0; i < picks.length && picks[i].overall <= clock; i += 1) {
    const pick = picks[i], overall = pick.overall, first = overall <= 30;
    const available = board.filter((row) => !taken.has(String(row.id)));
    const mine = picks.findIndex((item, n) => n >= i && item.team === me);
    // The same estimate the offers show: the league's next names go first, so a player this far down that list is
    // likely there until this many picks have passed.
    const going = [...available].sort((a, b) => num(a.consensusRank, 999) - num(b.consensusRank, 999));
    const likelyThere = (row, at) => going.indexOf(row) >= at - overall;
    const before = picks[i - 1];
    const gone = before && byId.get(String(before.prospectId));
    let line = null;
    const say = (kind, key, words, extra = {}) => {
      if (line || said.has(key) || (kind !== "mine" && (count[kind] || 0) >= 2)) return;
      // Two ways of saying each thing, so a night never repeats a sentence.
      line = {pick: overall, kind, key, text: words[(count[kind] || 0) % words.length], ...extra};
    };
    if (pick.team === me && available.length) {
      const top = available[0], need = needs[me];
      const next = draftCloseCall(top, available[1]) ? available[1] : null;
      const league = num(top.consensusRank, num(top.rank));
      // One honest doubt, and not the one already given tonight.
      const doubts = [
        ["unseen", num(top.scoutedPct, 100) < 50 && "We haven't seen enough of him."],
        ["league", league - num(top.rank) >= 6 && `The league only has him ${draftNth(league)}, so we could be wrong.`],
        ["need", need && draftPositionGroup(top.position) !== need && `He doesn't fix our ${DRAFT_GROUPS[need]} spot.`],
        ["bust", num(top.potential, 0) - num(top.floor, num(top.potential, 0)) >= 14 && "If it goes badly, it goes a long way down."],
        ["close", next && `It's close with ${next.name}.`],
      ].filter(([, words]) => words);
      const [kind, doubt] = doubts.find(([name]) => !doubted.has(name)) || ["", next ? `${next.name} is the other one.` : ""];
      const again = backed === String(top.id);
      say("mine", `mine-${overall}`, [again ? `Still ${top.name} for me.` : `My pick is ${top.name}. ${doubt}`.trim(),
        again ? `I haven't moved: ${top.name}.` : `Take ${top.name}. ${doubt}`.trim()], {prospectId: String(top.id)});
      if (!again) doubted.add(kind);
      backed = String(top.id);
      // Better to move down than to take him here: only when the estimate keeps him a few picks and a team will move up.
      const until = overall + going.indexOf(top) - 4;
      if (line?.key === `mine-${overall}` && overall === clock && down.some((to) => to > overall && to <= until)) {
        line = {...line, text: `I'd take ${top.name}, but he should last to about ${until}. Let's move down.`,
          down: {target: until, name: top.name}};
      }
    } else if (overall - lastAt >= (first ? (sharp ? 3 : 4) : 9)) {
      const toMine = mine < 0 ? 99 : mine - i;
      if (gone && first && num(gone.consensusRank, 0) - before.overall >= (sharp ? 9 : 13)) {
        say("reach", `reach-${gone.id}`, [`${gone.name} to ${before.team}, early. Most had him ${draftNth(gone.consensusRank)}.`,
          `${gone.name} to ${before.team}: a reach. Most had him ${draftNth(gone.consensusRank)}.`], {prospectId: String(gone.id)});
      }
      if (toMine <= 12) {
        const slid = available.find((row) => num(row.rank) <= overall - (sharp ? 4 : 7));
        if (slid) say("slid", `slid-${slid.id}`, [`Your number ${slid.rank} is still on the board at ${overall}: ${slid.name}.`,
          `${slid.name} keeps sliding. We had him ${draftNth(slid.rank)}.`], {prospectId: String(slid.id), up: true});
        const need = needs[me];
        if (need && picks.slice(Math.max(0, i - 4), i).filter((item) => draftPositionGroup(byId.get(String(item.prospectId))?.position) === need).length >= 3) {
          say("run", `run-${need}`, [`Run on ${DRAFT_GROUPS[need]}s. Ours is the spot we need.`,
            `The ${DRAFT_GROUPS[need]}s are going fast.`], {up: true});
        }
      }
      const want = available[0];
      if (want && toMine >= 1 && toMine <= (sharp ? 4 : 2) && !likelyThere(want, picks[mine].overall)) {
        const rival = picks.slice(i, mine).find((item) => item.team !== me && needs[item.team] === draftPositionGroup(want.position));
        if (rival) say("ahead", `ahead-${rival.team}`, [`${rival.team} picks before us and is thin at ${DRAFT_GROUPS[needs[rival.team]]}. ${want.name} may not get to us.`,
          `Watch ${rival.team}: they need a ${DRAFT_GROUPS[needs[rival.team]]}, and ${want.name} is one.`], {prospectId: String(want.id), team: rival.team, up: true});
      }
      const called = available.find((row) => row.called && toMine <= 8 && num(row.rank) <= (picks[mine]?.overall || 0) + 6);
      if (called) say("called", `called-${called.id}`, [`I flagged ${called.name} before tonight. Still there.`,
        `${called.name}, the one I told you about, is still up.`], {prospectId: String(called.id)});
      const loved = [...available].sort((a, b) => num(a.consensusRank, 999) - num(b.consensusRank, 999))[0];
      if (loved && first && toMine <= 8 && num(loved.rank) - num(loved.consensusRank, num(loved.rank)) >= (sharp ? 6 : 9)) {
        say("differ", `differ-${loved.id}`, [`Everyone likes ${loved.name}. I don't: ${draftNth(loved.rank)} for us.`,
          `I'd pass on ${loved.name}. The league is higher on him than I am.`], {prospectId: String(loved.id)});
      }
    }
    if (line) {
      said.add(line.key);
      count[line.kind] = (count[line.kind] || 0) + 1;
      lastAt = overall;
      lines.push(line);
    }
    if (pick.prospectId) taken.add(String(pick.prospectId));
  }
  return lines;
}

function draftScoutInput(draft) {
  const room = draft?.war_room || {};
  return {
    rows: draftBoardRows(draft?.draft_board),
    picks: (draft?.draft_timeline || []).map((row) => ({overall: Number(row.selection?.overall_pick), team: teamLabel(row.team),
      prospectId: row.draft_status === "selected" ? String(row.selection?.prospect_id || row.prospect?.id || "") : ""})),
    clock: Number(draft?.current_selection?.selection?.overall_pick || 0),
    me: teamLabel(draft?.board_context_team), needs: room.needs || {}, grade: Number(room.lead?.grade || 60),
    down: state.draftDownOffers?.at === draftOffersKey(draft) ? state.draftDownOffers.moves : [],
  };
}

function draftScoutMuted() {
  try { return localStorage.getItem("draftScoutMuted") === "1"; } catch { return false; }
}

function draftScoutMarkup(draft) {
  const lead = draft?.war_room?.lead;
  if (!lead) return "";
  const muted = draftScoutMuted();
  // Lines follow the picks as they are read out (a playback frame holds only what has been revealed). A line about a
  // player who has since been taken is dropped, unless it is about the team that took him early.
  const input = muted ? null : draftScoutInput(draft);
  let line = input ? draftScoutLines(input).at(-1) : null;
  if (line?.prospectId && line.kind !== "reach" && input.picks.some((pick) => pick.prospectId === line.prospectId)) line = null;
  const text = muted ? "Muted" : line ? line.text : "Watching the board.";
  const act = line && (line.prospectId || line.team);
  return `<div class="draft-scout${muted ? " is-muted" : ""}" aria-live="polite">
    ${staffPortraitMarkup(lead, COACH_PORTRAIT_IDS[0], "draft-scout-face")}
    <span class="draft-scout-words"><small>${escapeHtml(lead.name)} · scouting lead</small>${act
      ? `<button type="button" class="draft-scout-line" data-draft-scout="${escapeAttr(line.prospectId || "")}" data-draft-scout-up="${line.up ? "1" : ""}"${line.down ? ` data-draft-scout-down="${line.down.target}" data-draft-scout-keep="${escapeAttr(line.down.name)}"` : ""}>${escapeHtml(text)}</button>`
      : `<span class="draft-scout-line">${escapeHtml(text)}</span>`}</span>
    <button type="button" class="ui-command draft-scout-mute" data-draft-scout-mute aria-pressed="${muted}">${muted ? "Unmute" : "Mute"}</button>
  </div>`;
}

// ---- Trade up and Trade down: two buttons that stay put all night. ----
function draftCallClock(draft) { return Number(draft?.current_selection?.selection?.overall_pick || 0); }

// Which side's panel is open. On the clock the offers for your pick are already laid out (pass 10) until closed.
function draftCallSide(draft) {
  const at = `${state.currentSave}:${draft?.year}:${draftCallClock(draft)}`;
  if (state.draftCall?.at !== at) state.draftCall = {at, side: draft?.current_pick_is_user_owned ? "down" : "", target: 0};
  return state.draftCall.side;
}

function draftCallReason(draft, side) {
  if (state.draftPlaybackRunning) return "Picks are being read out";
  if (!draft?.current_selection?.selection) return "The draft is over";
  if (side === "up" && draft.current_pick_is_user_owned) return "You're on the clock";
  if (side === "down" && !(draft.remaining_user_picks || []).length) return "You have no pick left";
  return "";
}

function draftCallsKey(draft) {
  const call = state.draftCall || {};
  return [draftOffersKey(draft), call.side, call.target].join("|");
}

function draftOffersKey(draft) {
  return [state.currentSave || "", draft?.year || "", draft?.current_selection?.selection?.pick_id || "", globalThis.Smooth?.changes ?? ""].join("|");
}

function draftCallPayload(draft) {
  const call = state.draftCall || {};
  return {direction: call.side, target: call.target || 0, later: !draft.current_pick_is_user_owned};
}

// The players the league has going next: who would likely be gone, or still there, at a later pick.
function draftLikely(draft, pickNumber, gone) {
  const available = draftBoardRows(draft.draft_board).filter((row) => row.status !== "drafted")
    .sort((a, b) => Number(a.consensusRank ?? 999) - Number(b.consensusRank ?? 999));
  const before = Math.max(0, pickNumber - draftCallClock(draft));
  return (gone ? available.slice(0, before) : available.slice(before)).slice(0, 3).map((row) => row.name);
}

// What you can aim for: a place in the order, or a player.
function draftCallAims(draft, side) {
  const clock = draftCallClock(draft);
  const me = teamLabel(draft.board_context_team);
  const mine = (draft.remaining_user_picks || [])[0] || 999;
  const players = draftBoardRows(draft.draft_board).filter((row) => row.status !== "drafted")
    .sort((a, b) => Number(a.consensusRank ?? 999) - Number(b.consensusRank ?? 999))
    .map((row, place) => ({row, at: clock + place}))
    .filter(({at}) => side === "up" ? at < mine : at > mine).slice(0, 12);
  const teams = side !== "up" ? [] : (draft.upcoming_order || [])
    .filter((row) => Number(row.selection?.overall_pick) < mine && teamLabel(row.team) !== me && Number(row.selection?.overall_pick) <= 60)
    .map((row) => ({value: Number(row.selection.overall_pick), label: `Ahead of ${teamLabel(row.team)} (No. ${Number(row.selection.overall_pick)})`}));
  return {
    first: side === "up" ? "Any earlier pick" : "Best return",
    teams,
    players: players.map(({row, at}) => ({value: at, label: `${side === "up" ? "Get" : "Keep"} ${row.name}`})),
  };
}

// Three short lines: the team and the move, then what you give and get. The names likely gone or left sit in the hover.
function draftOfferMarkup(draft, offer, side) {
  const list = (items) => (items || []).map((item) => item.label).join(", ");
  const likely = offer.moves_to ? draftLikely(draft, Number(offer.moves_to), side === "down") : [];
  const open = side === "down" && draft.current_pick_is_user_owned;
  const move = offer.moves_to ? `${side === "up" ? "up" : "down"} to No. ${Number(offer.moves_to)}` : "later picks";
  const terms = `Give ${list(offer.gives)} · Get ${list(offer.gets)}`;
  const names = likely.length ? `${side === "down" ? "Likely gone by then" : "Likely still there"}: ${likely.join(", ")}` : "";
  const full = [terms, ...[...(offer.gives || []), ...offer.gets].map((item) => item.title).filter(Boolean), names].filter(Boolean).join("\n");
  return `<article class="draft-offer" title="${escapeAttr(full)}">
    ${draftTeamLogo(offer.team)}
    <strong>${escapeHtml(teamLabel(offer.team))} · ${move}</strong>
    <div class="draft-offer-actions">${open ? `<button type="button" data-draft-offer-open="${escapeAttr(offer.id)}">Open</button>` : ""}<button type="button" data-draft-offer-accept="${escapeAttr(offer.id)}">${state.draftOfferArmed === offer.id ? "Confirm" : "Accept"}</button></div>
    <small class="draft-offer-terms">${escapeHtml(terms)}</small>
  </article>`;
}

function draftOffersPanel(draft) {
  const side = draftCallSide(draft);
  if (!side || draftCallReason(draft, side)) return "";
  const key = draftCallsKey(draft);
  const held = state.draftOffers?.key === key ? state.draftOffers : null;
  if (!held) queueDraftOffers(key);
  const aims = draftCallAims(draft, side);
  const keep = state.draftCall.keep;   // the player the scouting lead asked to keep in range
  if (keep && keep.target === state.draftCall.target) {
    aims.players = [{value: keep.target, label: `Keep ${keep.name}`}, ...aims.players.filter((item) => item.value !== keep.target)];
  }
  const option = (item) => `<option value="${item.value}" ${Number(state.draftCall.target) === item.value ? "selected" : ""}>${escapeHtml(item.label)}</option>`;
  const body = held?.failed ? `<p>Couldn't reach the teams. <button type="button" class="ui-command" data-draft-offers-retry>Try again</button></p>`
    : !held?.offers ? `<p class="draft-calling">Calling teams…</p>`
    : !held.offers.length ? `<p>${side === "up" ? "No team will let you in at this price." : "No team will move up for it."}</p>`
    : held.offers.map((offer) => draftOfferMarkup(draft, offer, side)).join("");
  return `<div class="draft-offers" data-draft-offers aria-live="polite">
    <select data-draft-call-aim aria-label="${side === "up" ? "How far to move up" : "What to keep"}">${option({value: 0, label: aims.first})}
      ${aims.teams.length ? `<optgroup label="A place">${aims.teams.map(option).join("")}</optgroup>` : ""}
      ${aims.players.length ? `<optgroup label="A player">${aims.players.map(option).join("")}</optgroup>` : ""}</select>
    ${body}</div>`;
}

function draftOffersMarkup(draft) {
  const side = draftCallSide(draft);
  const button = (name, label) => {
    const why = draftCallReason(draft, name);
    return `<button type="button" class="ui-command draft-call${side === name && !why ? " is-open" : ""}" data-draft-call="${name}" ${why ? `disabled title="${escapeAttr(why)}"` : `aria-expanded="${side === name}"`}>${label}${why ? `<small>${escapeHtml(why)}</small>` : ""}</button>`;
  };
  return `<div class="draft-calls">${button("up", "Trade up")}${button("down", "Trade down")}</div>${draftOffersPanel(draft)}`;
}

function redrawDraftOffers() {
  const holder = document.createElement("div");
  holder.innerHTML = draftOffersMarkup(state.data.draft);
  document.querySelectorAll(".draft-calls").forEach((bar) => {
    bar.parentElement.querySelector("[data-draft-offers]")?.remove();
    bar.replaceWith(...holder.cloneNode(true).childNodes);
  });
  keepClockPickInView();   // the offers take room from the order list
}

function keepClockPickInView() {
  document.querySelectorAll("[data-draft-ledger]").forEach((ledger) => {
    const row = ledger.querySelector("[data-current-draft-pick]");
    if (!row || !ledger.clientHeight) return;
    const above = row.getBoundingClientRect().top - ledger.getBoundingClientRect().top;
    if (above >= 0 && above + row.offsetHeight <= ledger.clientHeight) return;
    ledger.scrollTop += above - (ledger.clientHeight - row.offsetHeight) / 2;
    state.draftLedgerScrollTop = ledger.scrollTop;
  });
}

function queueDraftOffers(key) {
  if (state.draftOffersAsked === key || state.draftPlaybackRunning) return;
  state.draftOffersAsked = key;
  const run = state.draftOffersRun = (state.draftOffersRun || 0) + 1;
  setTimeout(async () => {
    try {
      const answer = await action("draft_offers", {...savePayload(), team: userTeam(), seed: 7, ...draftCallPayload(state.data.draft)});
      if (draftCallsKey(state.data.draft) !== key) return;
      state.draftOffers = {key, offers: answer.offers || []};
      redrawDraftOffers();
      if (state.draftCall.side === "down" && !state.draftCall.target) {
        state.draftDownOffers = {at: draftOffersKey(state.data.draft), moves: (answer.offers || []).map((offer) => Number(offer.moves_to) || 0)};
        document.querySelectorAll(".draft-scout").forEach((box) => { box.outerHTML = draftScoutMarkup(state.data.draft); });
      }
    } catch (error) {
      // Only the newest search may say it failed, and only while its question is still on screen and unanswered.
      if (state.draftOffersRun !== run) return;
      if (state.draftOffersAsked === key) state.draftOffersAsked = "";
      if (draftCallsKey(state.data.draft) !== key || state.draftOffers?.key === key) return;
      state.draftOffers = {key, failed: true};
      redrawDraftOffers();
    }
  }, 0);
}

function retryDraftOffers() {
  state.draftOffers = null;
  redrawDraftOffers();
}

function draftOffer(id) {
  return (state.draftOffers?.offers || []).find((offer) => offer.id === id);
}

// The offer's pieces laid out in the Trade Room, to look at or change (an offer for the pick on the clock).
async function openDraftOffer(id) {
  const offer = draftOffer(id);
  if (!offer) return;
  const specs = (ids) => ids.map((value) => ({kind: "pick", id: value}));
  await openTradeRoomModal("builder", {targetTeam: teamLabel(offer.team), prepare: async () => {
    state.selectedFrom = hydrateTradeSelection(specs(offer.give), state.data.tradeUser);
    state.selectedTo = hydrateTradeSelection(specs(offer.get), state.data.tradePartner);
    return true;
  }});
}

async function acceptDraftOffer(id) {
  if (state.draftSimPending || state.draftPlaybackRunning || !draftOffer(id)) return;
  if (state.draftOfferArmed !== id) { state.draftOfferArmed = id; redrawDraftOffers(); return; }
  state.draftSimPending = true;
  try {
    const result = await action("draft_accept_offer", {...savePayload(), team: userTeam(), seed: 7, offer_id: id, ...draftCallPayload(state.data.draft)});
    if (result.status !== "accepted") showToast(result.notes || "That offer is gone.", true);
    else showToast("Trade completed.");
    state.draftOffers = null;
    state.draftOffersAsked = "";
    state.draftCall = null;
    await showDraftRoom(result.room);
    requestAnimationFrame(keepClockPickInView);
  } finally {
    state.draftOfferArmed = "";
    state.draftSimPending = false;
  }
}

if (globalThis.document?.addEventListener) {
  globalThis.document.addEventListener("click", (event) => {
    const target = (selector) => event.target?.closest?.(selector);
    const open = target("[data-draft-offer-open]"), accept = target("[data-draft-offer-accept]");
    const call = target("[data-draft-call]"), line = target("[data-draft-scout]"), mute = target("[data-draft-scout-mute]");
    if (target("[data-draft-offers-retry]")) retryDraftOffers();
    else if (open) openDraftOffer(open.dataset.draftOfferOpen);
    else if (accept) acceptDraftOffer(accept.dataset.draftOfferAccept);
    else if (call) {
      state.draftCall.side = state.draftCall.side === call.dataset.draftCall ? "" : call.dataset.draftCall;
      state.draftCall.target = 0;
      redrawDraftOffers();
    } else if (line) {
      if (line.dataset.draftScoutDown) {
        const target = Number(line.dataset.draftScoutDown);
        state.draftCall.side = "down";
        state.draftCall.target = target;
        state.draftCall.keep = {target, name: line.dataset.draftScoutKeep};
        redrawDraftOffers();
      } else if (line.dataset.draftScout) draftProspectCard(line.dataset.draftScout);
      else if (line.dataset.draftScoutUp && !draftCallReason(state.data.draft, "up")) {
        state.draftCall.side = "up";
        redrawDraftOffers();
      }
    } else if (mute) {
      try { localStorage.setItem("draftScoutMuted", draftScoutMuted() ? "0" : "1"); } catch {}
      mute.closest(".draft-scout").outerHTML = draftScoutMarkup(state.data.draft);
    }
  });
  globalThis.document.addEventListener("change", (event) => {
    const aim = event.target?.closest?.("[data-draft-call-aim]");
    if (!aim) return;
    state.draftCall.target = Number(aim.value) || 0;
    redrawDraftOffers();
  });
}
