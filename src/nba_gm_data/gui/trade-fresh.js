/* trade-fresh.js: trade screens that keep up with the league (PASS61-STALE; the server side is league_changes.py).

   Every answer from the game carries the league's change counter as it was when the answer was computed (app.js
   action() hands it here, and it stays on the answer as `league_seq`). The counter goes up each time a save write moves
   a player, a pick or a pick swap: your trades from any door, computer teams' trades, signings, releases, waiver claims,
   the draft. When a newer counter arrives, this asks the game what moved since ("league_changes") and tells each open
   trade screen whose pieces or teams moved, in a few plain words:
   - the deal in the Trade Room: a piece that left its team is taken out and shown struck through with what happened
     (never silently dropped), and a read of the deal from before the move is cleared ("Check again");
   - the conversation open there (trade-offer.js): read again; ended with the reason when its deal can no longer happen;
   - the offers list: read again, a talk the move ended stays in place, closed, with the reason;
   - the Trade Finder's results: a deal with a piece that moved is marked gone (its buttons off), one whose team moved
     something is marked out of date;
   - the Pocketed list, a player's open card and a team's open page: read again.
   Screens nothing touched are left exactly as they are (drafts, scroll, what is open).

   Late answers. An answer computed before a move that touched its pieces is never drawn as current: the Builder's
   Check (current()), the Finder's results (markResults()), and any other trade answer that arrives behind the newest
   counter has the moves since it re-applied to the screens once it is drawn. An answer for a screen the user left
   never redraws the screen now open (each caller checks it is still on the same deal before drawing).

   Nothing here sends anything to a team or changes the save: it only reads. */
(function () {
  const g = (name) => (typeof globalThis[name] === "function" ? globalThis[name] : null);
  const esc = (v) => (g("escapeHtml") ? g("escapeHtml")(String(v ?? "")) : String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const attr = (v) => (g("escapeAttr") ? g("escapeAttr")(String(v ?? "")) : esc(v));
  const st = () => globalThis.state || {};
  const LOG_KEEP = 400;
  // The answers that draw trade screens: one of these computed before a move is put right once drawn.
  const LATE_MATTERS = new Set(["evaluate_trade", "find_trade_for_assets", "trade_finder_alternative", "trade_talk", "make_trade_offer",
    "user_trade_offers", "trade_call", "team_assets", "team_page", "player_card", "trade_pocket", "trade_pocket_restore",
    "trade_help_check", "trade_redirect", "trade_pick_years", "respond_user_trade_offer"]);

  // known: the newest counter seen for this save. fetched: the log holds every change up to it. late: the oldest
  // counter of an answer that arrived behind `known` (its screen gets the moves since it once more).
  const fresh = {save: null, known: null, fetched: null, log: [], timer: 0, running: null, again: false, late: null};

  function reset(save, seq) {
    fresh.save = save;
    fresh.known = seq;
    fresh.fetched = seq;
    fresh.log = [];
    fresh.late = null;
  }

  // ------------------------------------------------------------------ the counter on every answer (app.js action())

  function saw(seq, name, result) {
    const n = Number(seq);
    const save = st().currentSave || null;
    if (seq === null || seq === undefined || !Number.isFinite(n) || !save) return;
    if (result && typeof result === "object" && !Array.isArray(result) && result.league_seq === undefined) {
      try { result.league_seq = n; } catch { /* a frozen answer keeps none */ }
    }
    if (fresh.save !== save || fresh.known === null) { reset(save, n); return; }
    if (name === "league_changes") return;
    if (n > fresh.known) { fresh.known = n; schedule(); return; }
    if (n < fresh.fetched && n < fresh.known && LATE_MATTERS.has(name)) {
      // An answer computed before moves this page already knows about: once it is drawn, the moves since it are put
      // to the screens again (a talk's answer drawn late is read again, a Finder list marked).
      fresh.late = fresh.late === null ? n : Math.min(fresh.late, n);
      schedule(600);
    }
  }

  function schedule(wait = 150) {
    clearTimeout(fresh.timer);
    fresh.timer = setTimeout(() => {
      // Requests made while a sim runs slow it: the screens catch up once it ends.
      if (st().simulationRunning) { schedule(1000); return; }
      reconcile().catch(() => {});
    }, wait);
  }

  // Ask what moved since the log's end, keep it, and tell the screens.
  async function reconcile() {
    if (fresh.running) { fresh.again = true; return fresh.running; }
    const save = st().currentSave;
    if (!save || fresh.save !== save || fresh.known === null) return;
    fresh.running = (async () => {
      try {
        const since = fresh.fetched;
        const late = fresh.late;
        fresh.late = null;
        let changes = [];
        if (fresh.known > since) {
          const out = await g("action")("league_changes", {...(g("savePayload") ? g("savePayload")() : {}), since});
          if (st().currentSave !== save || fresh.save !== save) return;
          if (out?.reset) {
            reset(save, Number(out.seq) || 0);
            await everything();
            return;
          }
          const fetched = (out?.changes || []).filter((change) => Number(change.seq) > since);
          fresh.log = [...fresh.log, ...fetched].slice(-LOG_KEEP);
          fresh.fetched = Math.max(Number(out?.seq) || since, since);
          if (fresh.fetched > fresh.known) fresh.known = fresh.fetched;
          changes = fetched;
        }
        if (late !== null) changes = fresh.log.filter((change) => Number(change.seq) > late);
        if (changes.length) await apply(changes);
      } finally {
        fresh.running = null;
      }
      if (fresh.again || (fresh.known > fresh.fetched)) { fresh.again = false; schedule(); }
    })();
    return fresh.running;
  }

  // The changes after `seq` (the log must reach `fresh.known` first).
  async function since(seq) {
    if (fresh.known !== null && fresh.fetched !== null && fresh.known > fresh.fetched) await reconcile();
    return fresh.log.filter((change) => Number(change.seq) > Number(seq));
  }

  // ------------------------------------------------------------------ pieces and words

  const kindOf = (asset) => (asset?.kind === "pick_swap" ? "swap" : asset?.kind || "player");
  const idOf = (asset) => String(asset?.id ?? asset?.value ?? "");
  const keyOf = (asset) => `${kindOf(asset)}:${idOf(asset)}`;
  const changeKey = (change) => `${change.kind}:${change.id}`;
  const label = (team) => (g("teamLabel") ? g("teamLabel")(team) : String(team || ""));

  // Every asset of a deal (two teams, or every team's part), with the team sending it.
  function dealAssets(deal) {
    if (!deal) return [];
    const proposal = deal.proposal || deal;
    if (proposal.transfers) return proposal.transfers.flatMap((leg) => (leg.assets || []).map((asset) => ({asset, team: label(leg.from_team_id)})));
    return [...(proposal.from_assets || []).map((asset) => ({asset, team: label(proposal.from_team_id)})),
      ...(proposal.to_assets || []).map((asset) => ({asset, team: label(proposal.to_team_id)}))];
  }

  function dealTeams(deal) {
    const proposal = deal?.proposal || deal || {};
    if (proposal.transfers) return [...new Set(proposal.transfers.flatMap((leg) => [label(leg.from_team_id), label(leg.to_team_id)]))].filter(Boolean);
    return [label(proposal.from_team_id), label(proposal.to_team_id)].filter(Boolean);
  }

  // The latest change that took one of these assets away from the team that has it in the deal.
  function goneFrom(pieces, changes) {
    const out = [];
    for (const {asset, team} of pieces) {
      const moved = [...changes].reverse().find((change) => changeKey(change) === keyOf(asset));
      if (moved && moved.to !== team) out.push({asset, team, change: moved});
    }
    return out;
  }

  // Changes that moved something to or from one of these teams.
  function teamMoves(teams, changes) {
    const set = new Set(teams);
    return changes.filter((change) => (change.teams || []).some((team) => set.has(team)));
  }

  function sentence(words) {
    const text = String(words || "").trim();
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
  }

  // "Efe Fall II was traded to TOR: he is out of this deal." / "...: it is out of this deal."
  function outWords(gone) {
    if (!gone.length) return "";
    const first = gone[0];
    const pronoun = kindOf(first.asset) === "player" ? "he is" : "it is";
    const more = gone.length > 1 ? ` ${gone.length - 1} more of this deal moved too.` : "";
    return `${sentence(first.change.words)}: ${pronoun} out of this deal.${more}`;
  }

  function moveWords(moves) {
    if (!moves.length) return "";
    const more = moves.length > 1 ? ` (and ${moves.length - 1} more ${moves.length === 2 ? "move" : "moves"})` : "";
    return `${sentence(moves[moves.length - 1].words)}${more}.`;
  }

  // ------------------------------------------------------------------ the Trade Room's deal (the Builder)

  function participants() {
    return g("tradeWorkspaceParticipants")?.() || [];
  }

  // The deal in the Builder's tiles, as pieces with the team giving each.
  function builderPieces() {
    const s = st();
    const user = g("userTeam") ? g("userTeam")() : "";
    const out = [...(s.selectedFrom || []).map((asset) => ({asset, team: user})), ...(s.selectedTo || []).map((asset) => ({asset, team: s.tradePartner}))];
    for (const [team, items] of Object.entries(s.tradeExtraSelections || {})) for (const asset of items || []) out.push({asset, team});
    return out;
  }

  function builderTeams() {
    const s = st();
    const user = g("userTeam") ? g("userTeam")() : "";
    return [user, s.tradePartner, ...(s.tradeAdditionalTeams || [])].filter(Boolean);
  }

  // A piece taken out of the deal: it stays in sight, struck through, with what happened (trade-pocket.js's look).
  function markGone(team, asset, words) {
    const s = st();
    if (!s.tradeGone || s.tradeGone.save !== s.currentSave) s.tradeGone = {save: s.currentSave, items: [], note: ""};
    const key = keyOf(asset);
    if (s.tradeGone.items.some((item) => item.team === team && item.key === key)) return;
    s.tradeGone.items.push({team, key, kind: asset.kind || "player", id: idOf(asset),
      label: asset.name || asset.label || idOf(asset), words: words || `No longer on ${team}'s list.`});
  }

  function dropFrom(list, gone) {
    const keys = new Set(gone.map((item) => keyOf(item.asset)));
    return (list || []).filter((asset) => !keys.has(keyOf(asset)));
  }

  // loadTradeRoomAssets (app-trades.js): a selected piece no longer in its team's list. When a move this page knows of
  // took it (a trade, a release), it is said, never silently lost; a piece left behind by changing partners is not.
  function dropped(team, asset) {
    const key = keyOf(asset);
    const moved = [...fresh.log].reverse().find((change) => changeKey(change) === key && change.to !== team);
    if (!moved) return;
    markGone(team, asset, `${sentence(moved.words)}.`);
    const s = st();
    s.tradeGone.note = `${outWords([{asset, team, change: moved}])}${s.tradeCandidate ? " Check again for a fresh read." : ""}`;
    s.tradeGone.teams = builderTeams().join("|");
    s.tradeCandidate = null;
  }

  // The Builder after moves: gone pieces out (and in sight), a read from before them cleared with a line saying why,
  // and the lists of the teams that moved something read again. Its drafts on other tabs lose gone pieces too.
  async function builderAfter(changes) {
    const s = st();
    const gone = goneFrom(builderPieces(), changes);
    const teams = builderTeams();
    const moves = teamMoves(teams, changes);
    if (!gone.length && !moves.length) return false;
    if (gone.length) {
      for (const item of gone) markGone(item.team, item.asset, `${sentence(item.change.words)}.`);
      s.selectedFrom = dropFrom(s.selectedFrom, gone);
      s.selectedTo = dropFrom(s.selectedTo, gone);
      for (const team of Object.keys(s.tradeExtraSelections || {})) s.tradeExtraSelections[team] = dropFrom(s.tradeExtraSelections[team], gone);
      s.tradeGone.note = outWords(gone);
    }
    const read = s.tradeCandidate;
    if (read && (gone.length || Number(read.league_seq ?? -1) < Math.max(...moves.map((change) => Number(change.seq))))) {
      s.tradeCandidate = null;
      if (!gone.length) {
        if (!s.tradeGone || s.tradeGone.save !== s.currentSave) s.tradeGone = {save: s.currentSave, items: [], note: ""};
        s.tradeGone.note = `${moveWords(moves)} Your last read of this deal is out of date: Check again.`;
      } else {
        s.tradeGone.note = `${s.tradeGone.note} Check again for a fresh read.`;
      }
    }
    if (s.tradeGone && s.tradeGone.save === s.currentSave) s.tradeGone.teams = builderTeams().join("|");
    if (s.modal?.kind === "tradeRoom") {
      if (moves.length && g("loadTradeRoomAssets")) await g("loadTradeRoomAssets")();
      g("renderTradeRoom")?.();
    } else if (moves.length) {
      s.tradeAssetsStale = true;   // read again when the room shows again (reopened())
    }
    return true;
  }

  // Drafts kept on the other tab (rememberTradeWorkspace): gone pieces out of them too.
  function draftsAfter(changes) {
    const s = st();
    for (const [tab, draft] of Object.entries(s.tradeWorkspaceDrafts || {})) {
      if (!draft || draft.save !== s.currentSave || tab === s.tradeTab) continue;
      const user = g("userTeam") ? g("userTeam")() : "";
      const pieces = [...(draft.selectedFrom || []).map((asset) => ({asset, team: user})), ...(draft.selectedTo || []).map((asset) => ({asset, team: draft.partner}))];
      for (const [team, items] of Object.entries(draft.extraSelections || {})) for (const asset of items || []) pieces.push({asset, team});
      const gone = goneFrom(pieces, changes);
      if (gone.length) {
        draft.selectedFrom = dropFrom(draft.selectedFrom, gone);
        draft.selectedTo = dropFrom(draft.selectedTo, gone);
        for (const team of Object.keys(draft.extraSelections || {})) draft.extraSelections[team] = dropFrom(draft.extraSelections[team], gone);
        draft.candidate = null;
        if (tab === "builder") for (const item of gone) markGone(item.team, item.asset, `${sentence(item.change.words)}.`);
      }
      if (draft.results?.length) markList(draft.results, changes);
    }
  }

  // The Trade Room shown again (Back from a player's card): lists from before a move are read again.
  function reopened() {
    const s = st();
    if (!s.tradeAssetsStale || s.modal?.kind !== "tradeRoom") return;
    s.tradeAssetsStale = false;
    Promise.resolve(g("loadTradeRoomAssets")?.()).then((ok) => { if (ok) g("renderTradeRoom")?.(); }).catch(() => {});
  }

  // Struck-through tiles for the pieces a move took out of the deal (in the team's list on The deal).
  function goneTiles(team) {
    const gone = current_gone();
    if (!gone) return "";
    return gone.items.filter((item) => item.team === team).map((item) => `
      <li class="tr-tile tp-gone-tile tf-gone-tile" title="${attr(item.words)}"><span class="tp-gone-mark" aria-hidden="true">✕</span><s class="tp-gone-name">${esc(item.label)}</s><span class="tp-gone-words">${esc(item.words)}</span></li>`).join("");
  }

  // The gone pieces and the note, while the Builder still holds this deal's teams and something of it.
  function current_gone() {
    const s = st();
    const gone = s.tradeGone;
    if (!gone || gone.save !== s.currentSave || s.tradeTab !== "builder") return null;
    const empty = !participants().some((row) => (row.selected || []).length);
    if (empty && !globalThis.TradeOffer?.active?.()) { s.tradeGone = null; return null; }
    if (gone.teams && gone.teams !== builderTeams().join("|")) { s.tradeGone = null; return null; }
    return gone.items.length || gone.note ? gone : null;
  }

  // The line above the deal saying what moved (app-trades.js renderTradeBuilder, after the steps bar).
  function noteMarkup() {
    const gone = current_gone();
    if (!gone?.note) return "";
    return `<div class="tp-restored tf-note" role="status"><span class="tf-note-text">${esc(gone.note)}</span><button type="button" class="tp-remove g-plain" data-tf-dismiss aria-label="Close" title="Close">×</button></div>`;
  }

  function afterBuilder(body, {view} = {}) {
    if (!body || view === "effect") return;
    const markup = noteMarkup();
    const steps = body.querySelector(".tr-steps");
    if (!markup || !steps) return;
    const strip = body.querySelector(".tp-restored:not(.tf-note)");
    (strip || steps).insertAdjacentHTML("afterend", markup);
    body.querySelector("[data-tf-dismiss]")?.addEventListener("click", () => {
      const s = st();
      if (s.tradeGone) { s.tradeGone.note = ""; s.tradeGone.items = []; }
      g("renderTradeRoom")?.();
    });
  }

  // ------------------------------------------------------------------ the conversation open in the Trade Room

  async function negoAfter(changes) {
    const s = st();
    const nego = s.tradeNego;
    if (!nego || nego.save !== s.currentSave || !globalThis.TradeOffer?.refresh) return false;
    const talk = nego.talk || {};
    const pieces = [...dealAssets(talk.table_deal), ...dealAssets(talk.original), ...dealAssets(talk.offered)];
    const gone = goneFrom(pieces, changes);
    const moves = teamMoves([nego.partner], changes);
    if (!gone.length && !moves.length) return false;
    const offers = await g("action")("user_trade_offers", g("savePayload")());
    if (s.tradeNego !== nego || nego.save !== s.currentSave) return true;
    const still = (offers?.offers || []).some((offer) => String(offer.proposal?.id || offer.id || "") === String(nego.id));
    const why = gone.length ? `${sentence(gone[0].change.words)}.` : moveWords(moves);
    await globalThis.TradeOffer.refresh(still ? {status: "open", offers} : {status: "unavailable", reason: `This talk has ended. ${why}`, offers});
    return true;
  }

  // ------------------------------------------------------------------ the offers list

  function inboxOffers() {
    const s = st();
    return s.modal?.kind === "tradeOffers" ? s.modal.offers || [] : s.data?.dashboardOffers?.offers || s.data?.offers?.offers || [];
  }

  async function inboxAfter(changes) {
    const s = st();
    const offers = inboxOffers();
    if (!offers.length) return false;
    const touched = [];
    for (const offer of offers) {
      const talk = offer.talk || {};
      if (talk.closed) continue;
      const pieces = [...dealAssets(offer.proposal ? offer : null), ...dealAssets(talk.table_deal)];
      const gone = goneFrom(pieces, changes);
      const moves = gone.length ? [] : teamMoves(dealTeams(offer), changes);
      if (gone.length || moves.length) touched.push({offer, gone, moves});
    }
    if (!touched.length) return false;
    const save = s.currentSave;
    const remaining = await g("action")("user_trade_offers", g("savePayload")());
    if (s.currentSave !== save) return true;
    const open = new Set((remaining?.offers || []).map((offer) => String(offer.proposal?.id || offer.id || "")));
    for (const {offer, gone, moves} of touched) {
      const id = String(offer.proposal?.id || offer.id || "");
      if (open.has(id)) continue;
      const why = gone.length ? `${sentence(gone[0].change.words)}.` : moveWords(moves);
      globalThis.TradeTalks?.closeInPlace?.(offer, `This talk has ended. ${why}`);
    }
    globalThis.TradeTalks?.showInbox?.(remaining);
    return true;
  }

  // ------------------------------------------------------------------ the Trade Finder's results

  // Marks each found deal a move touched (on the deal itself, read by cardNote): gone when a piece of it moved, out of
  // date when one of its teams moved something else. Nothing is removed: the list stays as it was, said.
  function markList(list, changes) {
    let marked = false;
    for (const candidate of list || []) {
      if (!candidate || candidate.fresh_gone) continue;
      const gone = goneFrom(dealAssets(candidate), changes);
      if (gone.length) {
        candidate.fresh_gone = outWords(gone).replace("out of this deal", "out of this offer");
        marked = true;
        continue;
      }
      const moves = teamMoves(dealTeams(candidate), changes);
      if (moves.length && !candidate.fresh_changed) {
        candidate.fresh_changed = `${moveWords(moves)} This offer may have changed: Open it in the builder to see where it stands.`;
        marked = true;
      }
    }
    return marked;
  }

  function finderAfter(changes) {
    const s = st();
    const lists = [s.tradeResults, s.tradeNearLegal];
    let marked = false;
    for (const list of lists) if (list?.length && markList(list, changes)) marked = true;
    if (marked && s.modal?.kind === "tradeRoom" && s.tradeTab === "finder") g("renderTradeRoom")?.();
    return marked;
  }

  // A Finder list that just arrived: the moves the page knows of since it was computed are marked on it.
  async function markResults(list, seq) {
    if (!list?.length || seq === undefined || seq === null) return false;
    const changes = await since(seq);
    return changes.length ? markList(list, changes) : false;
  }

  function cardNote(candidate) {
    if (candidate?.fresh_gone) return `<p class="tf-card-note is-gone" role="status"><i aria-hidden="true">✕</i>${esc(candidate.fresh_gone)}</p>`;
    if (candidate?.fresh_changed) return `<p class="tf-card-note" role="status">${esc(candidate.fresh_changed)}</p>`;
    return "";
  }

  function cardGone(candidate) {
    return Boolean(candidate?.fresh_gone);
  }

  // ------------------------------------------------------------------ Pocketed deals, players' cards, team pages

  async function pocketAfter(changes) {
    const pocket = globalThis.TradePocket;
    if (!pocket?.load) return false;
    const s = st();
    const data = s.modal?.kind === "tradeRoom" && s.tradePocketOpen ? await pocket.load() : null;
    if (!data) return false;
    const keys = new Set(changes.map(changeKey));
    const deals = data.deals || [];
    const touched = deals.some((deal) => [...(deal.gives || []), ...(deal.gets || [])].some((item) => keys.has(keyOf(item))));
    if (touched) await pocket.load(true);
    return touched;
  }

  async function cardsAfter(changes) {
    const s = st();
    const players = new Set(changes.filter((change) => change.kind === "player").map((change) => String(change.id)));
    if (!players.size) return false;
    for (const id of players) if (s.playerCardDetails) delete s.playerCardDetails[id];
    const open = (s.clipboardPlayerCards || []).filter((entry) => entry.saveId === String(s.currentSave || "") && players.has(String(entry.key || "").replace(/^dashboard:/, "")));
    let redrawn = false;
    for (const entry of open) {
      const id = String(entry.key).replace(/^dashboard:/, "");
      if (await g("refreshOpenPlayerCard")?.(id)) {
        redrawn = true;
        const change = [...changes].reverse().find((item) => item.kind === "player" && String(item.id) === id);
        if (change) g("showToast")?.(`${sentence(change.words)}: his card is up to date.`);
      }
    }
    return redrawn;
  }

  async function teamPageAfter(changes) {
    const page = globalThis.TeamPage;
    const team = page?.team?.();
    if (!team) return false;
    const moves = teamMoves([team], changes);
    if (!moves.length) return false;
    return Boolean(await page.refresh?.(moveWords(moves)));
  }

  // ------------------------------------------------------------------ putting changes to the screens

  async function apply(changes) {
    const s = st();
    const save = s.currentSave;
    const steps = [
      () => builderAfter(changes),
      () => draftsAfter(changes),
      () => finderAfter(changes),
      () => negoAfter(changes),
      () => inboxAfter(changes),
      () => pocketAfter(changes),
      () => cardsAfter(changes),
      () => teamPageAfter(changes),
    ];
    for (const step of steps) {
      if (st().currentSave !== save) return;
      try { await step(); } catch (error) { /* one screen that can't be read again leaves the others to catch up */ }
    }
  }

  // The league went back (a restore) or the page fell further behind than the game keeps: every open trade screen
  // reads again.
  async function everything() {
    const s = st();
    if (s.modal?.kind === "tradeRoom") {
      if (g("loadTradeRoomAssets") && await g("loadTradeRoomAssets")()) g("renderTradeRoom")?.();
    }
    if (s.tradeNego && globalThis.TradeOffer?.refresh) await globalThis.TradeOffer.refresh();
    if (s.modal?.kind === "tradeOffers") globalThis.TradeTalks?.showInbox?.(await g("action")("user_trade_offers", g("savePayload")()));
    if (s.modal?.kind === "tradeRoom" && s.tradePocketOpen) await globalThis.TradePocket?.load?.(true);
  }

  // ------------------------------------------------------------------ late answers

  // The Builder's Check answered: true when the answer still stands. An answer computed before a move that touched the
  // deal is not taken as the read: the line above the deal says what moved and asks to Check again.
  async function current(result, pieces = builderPieces(), teams = builderTeams()) {
    const seq = Number(result?.league_seq);
    if (!Number.isFinite(seq) || fresh.known === null || seq >= fresh.known) return true;
    const changes = await since(seq);
    const gone = goneFrom(pieces, changes);
    const moves = teamMoves(teams, changes);
    if (!gone.length && !moves.length) return true;
    const s = st();
    if (!s.tradeGone || s.tradeGone.save !== s.currentSave) s.tradeGone = {save: s.currentSave, items: [], note: ""};
    s.tradeGone.note = `${gone.length ? outWords(gone) : moveWords(moves)} That read was from before the move: Check again.`;
    s.tradeGone.teams = builderTeams().join("|");
    return false;
  }

  globalThis.TradeFresh = {saw, reconcile, since, current, markResults, dropped, reopened, goneTiles, afterBuilder,
    cardNote, cardGone, words: {outWords, moveWords}, get known() { return fresh.known; },
    _state: fresh, _apply: apply, _markList: markList, _goneFrom: goneFrom, _dealAssets: dealAssets};
})();
