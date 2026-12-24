/* trade-fresh.js: trade screens that keep up with the league (PASS61-STALE; the server side is league_changes.py).

   Every answer from the game carries the league's change counter as it was when the answer was computed (app.js
   action() hands it here, and it stays on the answer as `league_seq`). The counter goes up each time a save write moves
   a player, a pick or a pick swap: your trades from any door, computer teams' trades, signings, releases, waiver claims,
   the draft. When a newer counter arrives, this asks the game what moved since ("league_changes", a cheap read) and
   puts it to each open trade screen whose pieces moved, in a few plain words:
   - the deal in the Trade Room: a piece that left its team is taken out and shown struck through with what happened
     (never silently dropped); a read of the deal from before the move is checked again (a Check is private: it sends
     nothing), and the line over the deal says why;
   - the conversation open there (trade-offer.js): read again; ended, with the reason, when the move ended it;
   - the offers list: read again; a talk the move ended stays in place, closed, with the reason;
   - the Trade Finder's results: a deal with a piece that moved is marked gone (its buttons off); one whose other team
     moved something since it was found is marked, and opening it checks it again;
   - the Pocketed list, a player's open card and a team's open page: read again.
   Screens nothing touched are left exactly as they are (drafts, scroll, what is open). A team's lists in the Trade Room
   are read again when that team moved something.

   Late answers. An answer computed before a move that touched its pieces is never drawn as current: the Builder's
   Check (current()) is checked again instead, a Finder list is marked as it arrives (markResults()), and any other
   trade answer that arrives behind the newest counter has the moves since it put to the screens again once it is
   drawn (after the page's requests settle). An answer for a screen the user left never redraws the screen now open
   (each caller checks it is still on the same deal before drawing).

   Nothing here sends anything to a team or changes the save: it only reads. */
(function () {
  const g = (name) => (typeof globalThis[name] === "function" ? globalThis[name] : null);
  const esc = (v) => (g("escapeHtml") ? g("escapeHtml")(String(v ?? "")) : String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const attr = (v) => (g("escapeAttr") ? g("escapeAttr")(String(v ?? "")) : esc(v));
  // The page's state is a top-level const in app.js (not a property of the window): read by name.
  // eslint-disable-next-line no-undef
  const st = () => (typeof state !== "undefined" ? state : globalThis.state) || {};
  const LOG_KEEP = 400;
  // The answers that draw trade screens: one of these computed before a move is put right once drawn.
  const LATE_MATTERS = new Set(["evaluate_trade", "find_trade_for_assets", "trade_finder_alternative", "trade_talk",
    "make_trade_offer", "user_trade_offers", "trade_call", "team_assets", "team_page", "player_card", "trade_pocket",
    "trade_pocket_restore", "trade_help_check", "respond_user_trade_offer", "trade_market", "trade_off_market"]);

  const SELF_CHECKED = new Set(["evaluate_trade", "find_trade_for_assets"]);

  // known: the newest counter seen for this save. fetched: the log holds every change up to it. late: the oldest
  // counter of an answer that arrived behind `known` (its screen gets the moves since it once more). asking: the page's
  // requests on their way (a late answer's screen is put right once they are all back and drawn).
  const fresh = {save: null, known: null, fetched: null, log: [], timer: 0, running: null, again: false, late: null,
    asking: 0, out: {}, waitFrom: 0, rechecks: [], recheckPending: false};

  function reset(save, seq) {
    fresh.save = save;
    fresh.known = seq;
    fresh.fetched = seq;
    fresh.log = [];
    fresh.late = null;
  }

  // ------------------------------------------------------------------ the counter on every answer (app.js action())

  // askedSave: the save open when the request was sent (app.js). An answer that lands after a switch to another save
  // is that other save's counter: it is kept on the answer but never taken as this save's (GUI review).
  function saw(seq, name, result, askedSave) {
    const n = Number(seq);
    const save = st().currentSave || null;
    if (seq === null || seq === undefined || !Number.isFinite(n) || !save) return;
    if (result && typeof result === "object" && !Array.isArray(result) && result.league_seq === undefined) {
      try { result.league_seq = n; } catch { /* a frozen answer keeps none */ }
    }
    if (askedSave !== undefined && askedSave !== save) return;
    if (fresh.save !== save || fresh.known === null) { reset(save, n); return; }
    if (name === "league_changes") return;
    if (n > fresh.known) { fresh.known = n; schedule(); return; }
    if (n < fresh.fetched && n < fresh.known && LATE_MATTERS.has(name)) {
      fresh.late = fresh.late === null ? n : Math.min(fresh.late, n);
      if (result && typeof result === "object") lateTalks(result, n, name);
      schedule(200);
    }
  }

  // A late answer from the talks, before the page draws it, set against the moves known since it was computed: a
  // talk whose deal lost a piece is drawn as ended with the reason (the server has closed it), and the offers list it
  // carries leaves out the talks the moves ended (the list as it is now comes with the catch-up).
  function lateTalks(result, n, name) {
    const changes = fresh.log.filter((change) => Number(change.seq) > n);
    if (!changes.length) return;
    const pieces = (talk, offer = null) => [...dealAssets(offer?.proposal ? offer : null), ...dealAssets(talk?.table_deal),
      ...dealAssets(talk?.original), ...dealAssets(talk?.offered), ...dealAssets(talk?.last_package)];
    const ended = (offer) => !offer?.talk?.closed && goneFrom(pieces(offer?.talk || {}, offer), changes).length > 0;
    const list = Array.isArray(result.offers) ? result : Array.isArray(result.offers?.offers) ? result.offers : null;
    if (list) {
      const kept = list.offers.filter((offer) => !ended(offer));
      if (kept.length !== list.offers.length) {
        const count = Number(list.offer_count ?? list.offers.length) - (list.offers.length - kept.length);
        if (list === result) { result.offers = kept; result.offer_count = Math.max(0, count); }
        else result.offers = {...list, offers: kept, offer_count: Math.max(0, count)};
      }
    }
    const talk = result.talk;
    if (!["make_trade_offer", "trade_talk"].includes(name) || !talk || talk.closed) return;
    if (["applied", "changed", "illegal", "unavailable", "not_found", "over"].includes(result.status)) return;
    const gone = goneFrom(pieces(talk), changes);
    if (!gone.length) return;
    const reason = `This talk has ended. ${sentence(gone[0].change.words)}.`;
    result.talk = {...talk, closed: true, stage: "over", thread: [...(talk.thread || []), {who: "memo", text: reason}]};
    result.status = name === "make_trade_offer" ? "over" : "unavailable";
    result.reason = reason;
  }

  // app.js action(): one request more (+1) or one back (-1). Only the trade screens' own requests are waited for
  // (Home's refreshes after a trade take seconds and draw no trade screen).
  function asking(delta, name = "") {
    if (name && !LATE_MATTERS.has(name)) return;
    if (name) fresh.out[name] = Math.max(0, (fresh.out[name] || 0) + delta);
    // A Check and a Finder search put themselves right when they land (current(), markResults()): not waited for.
    if (!SELF_CHECKED.has(name)) fresh.asking = Math.max(0, fresh.asking + delta);
  }

  // An answer behind what the page knows (a team's list computed before a move): not kept for later.
  function behind(result) {
    const seq = Number(result?.league_seq);
    return Number.isFinite(seq) && fresh.known !== null && seq < fresh.known;
  }

  function schedule(wait = 150) {
    clearTimeout(fresh.timer);
    if (!fresh.waitFrom) fresh.waitFrom = Date.now();
    fresh.timer = setTimeout(() => {
      // Requests made while a sim runs slow it: the screens catch up once it ends.
      if (st().simulationRunning) { fresh.waitFrom = Date.now(); schedule(1000); return; }
      // The answers on their way are drawn first (at most a few seconds' wait), so nothing redraws over the catch-up.
      if (fresh.asking > 0 && Date.now() - fresh.waitFrom < 4000) { schedule(250); return; }
      fresh.waitFrom = 0;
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
      if (fresh.again || fresh.known > fresh.fetched || fresh.late !== null) { fresh.again = false; schedule(); }
    })();
    return fresh.running;
  }

  // The changes after `seq` (the log is brought up to `known` first).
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
  const mine = () => (g("userTeam") ? g("userTeam")() : "");

  // Every asset of a deal (two teams, or every team's part), with the team sending it.
  function dealAssets(deal) {
    if (!deal) return [];
    const proposal = deal.proposal || deal;
    if (proposal.transfers) return proposal.transfers.flatMap((leg) => (leg.assets || []).map((asset) => ({asset, team: label(leg.from_team_id)})));
    return [...(proposal.from_assets || []).map((asset) => ({asset, team: label(proposal.from_team_id || proposal.from_team)})),
      ...(proposal.to_assets || []).map((asset) => ({asset, team: label(proposal.to_team_id || proposal.to_team)}))];
  }

  function dealTeams(deal) {
    const proposal = deal?.proposal || deal || {};
    if (proposal.transfers) return [...new Set(proposal.transfers.flatMap((leg) => [label(leg.from_team_id), label(leg.to_team_id)]))].filter(Boolean);
    return [label(proposal.from_team_id || proposal.from_team), label(proposal.to_team_id || proposal.to_team)].filter(Boolean);
  }

  // The pieces of a deal that a change took away from the team that has them in the deal (the latest change of each).
  // A deal put together after the move has the piece with its new team, so it is not touched.
  function goneFrom(pieces, changes) {
    const out = [];
    for (const {asset, team} of pieces) {
      const moved = [...changes].reverse().find((change) => changeKey(change) === keyOf(asset));
      if (moved && moved.to !== team && !out.some((item) => keyOf(item.asset) === keyOf(asset))) out.push({asset, team, change: moved});
    }
    return out;
  }

  // Changes that moved something to or from one of these teams.
  function teamMoves(teams, changes) {
    const set = new Set(teams.filter(Boolean));
    return changes.filter((change) => (change.teams || []).some((team) => set.has(team)));
  }

  function sentence(words) {
    const text = String(words || "").trim();
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
  }

  // "Efe Fall II was traded to TOR: he is out of this deal."
  function outWords(gone, what = "deal") {
    if (!gone.length) return "";
    const first = gone[0];
    const pronoun = kindOf(first.asset) === "player" ? "he is" : "it is";
    const more = gone.length > 1 ? ` ${gone.length - 1} more of this ${what} moved too.` : "";
    return `${sentence(first.change.words)}: ${pronoun} out of this ${what}.${more}`;
  }

  // A team's move, said from the team's side: "ATL traded Onyeka Okongwu to DEN".
  function teamSentence(change) {
    if (change.kind === "player" && change.why === "trade" && change.from && change.to) return `${change.from} traded ${change.name || "a player"} to ${change.to}`;
    return sentence(change.words);
  }

  // A struck-through tile's few words (the line over the deal has the sentence): "Traded to DEN".
  function shortWords(change) {
    const to = change.to;
    if (change.kind === "player") {
      if (change.why === "retired") return "Retired";
      if (!to) return change.why === "waived" || !change.why ? "Waived" : "A free agent now";
      return ({trade: `Traded to ${to}`, claim: `Claimed by ${to}`, signed: `Signed with ${to}`, drafted: `Drafted by ${to}`})[change.why] || `Now with ${to}`;
    }
    if (change.kind === "pick") {
      if (change.why === "drafted") return "Used in the draft";
      return to ? (change.why === "trade" ? `Traded to ${to}` : `Now ${to}'s`) : "Can't be traded";
    }
    return to ? `Went to ${to}` : "No longer in force";
  }

  // A few moves in one line, led by a player's (the latest), else the latest pick's.
  function moveWords(moves) {
    if (!moves.length) return "";
    const lead = [...moves].reverse().find((change) => change.kind === "player") || moves[moves.length - 1];
    const more = moves.length > 1 ? ` (and ${moves.length - 1} more ${moves.length === 2 ? "move" : "moves"})` : "";
    return `${teamSentence(lead)}${more}.`;
  }

  // ------------------------------------------------------------------ the Trade Room's deal (the Builder)

  function participants() {
    return g("tradeWorkspaceParticipants")?.() || [];
  }

  function dealHasPieces() {
    return participants().some((row) => (row.selected || []).length);
  }

  // The deal in the tiles, as pieces with the team giving each.
  function builderPieces() {
    const s = st();
    const out = [...(s.selectedFrom || []).map((asset) => ({asset, team: mine()})), ...(s.selectedTo || []).map((asset) => ({asset, team: s.tradePartner}))];
    for (const [team, items] of Object.entries(s.tradeExtraSelections || {})) for (const asset of items || []) out.push({asset, team});
    return out;
  }

  function builderTeams() {
    const s = st();
    return [mine(), s.tradePartner, ...(s.tradeAdditionalTeams || [])].filter(Boolean);
  }

  function goneState() {
    const s = st();
    if (!s.tradeGone || s.tradeGone.save !== s.currentSave) s.tradeGone = {save: s.currentSave, items: [], note: "", teams: ""};
    return s.tradeGone;
  }

  // The line over the deal: what moved, and then what became of the read ("again": checked again here; "check": the
  // room was not in front, so it is checked again when it shows, or by the user).
  const TAILS = {again: "This deal was checked again.", rest: "The rest of the deal was checked again.", check: "Check again for a fresh read."};
  function setNote(note, tail = "") {
    const gone = goneState();
    gone.note = note;
    gone.tail = tail;
    gone.teams = builderTeams().join("|");
  }
  const noteText = (gone) => [gone.note, TAILS[gone.tail] || ""].filter(Boolean).join(" ");

  // A piece taken out of the deal: it stays in sight, struck through, with what happened (trade-pocket.js's look).
  function markGone(team, asset, change) {
    const gone = goneState();
    const key = keyOf(asset);
    gone.teams = builderTeams().join("|");
    if (gone.items.some((item) => item.team === team && item.key === key)) return;
    gone.items.push({team, key, label: pieceName(asset), words: shortWords(change), title: `${sentence(change.words)}.`});
  }

  // A piece's name on its struck-through tile: a pick without the owner it had ("2037 R1 IND (owned by WAS)").
  function pieceName(asset) {
    return String(asset.name || asset.label || idOf(asset)).replace(/\s*\((?:owned by [^)]*|own pick)\)/g, "").split("\n")[0].trim();
  }

  function dropFrom(list, gone) {
    const keys = new Set(gone.map((item) => keyOf(item.asset)));
    return (list || []).filter((asset) => !keys.has(keyOf(asset)));
  }

  // loadTradeRoomAssets (app-trades.js): a piece of the Builder's deal no longer in its team's list. When a move this
  // page knows of took it, it is said (struck through, with what happened), not silently lost. A piece left behind by
  // changing partners is not a move: nothing is said.
  function dropped(team, asset) {
    const s = st();
    if ((s.tradeTab || "builder") !== "builder") return;
    const moved = [...fresh.log].reverse().find((change) => changeKey(change) === keyOf(asset) && change.to !== team);
    if (!moved) return;
    markGone(team, asset, moved);
    const stale = Boolean(s.tradeCandidate);
    s.tradeCandidate = null;
    setNote(outWords([{asset, team, change: moved}]), stale ? "check" : "");
  }

  // The Check run again on the deal in the tiles (it is private: nothing is sent). Only with the Builder in front, its
  // own deal (no conversation open there), and not over and over (at most twice in five seconds).
  function recheck() {
    const s = st();
    if (s.modal?.kind !== "tradeRoom" || (s.tradeTab || "builder") !== "builder" || globalThis.TradeOffer?.active?.()) return false;
    if (!dealHasPieces() || (g("tradePickRuleErrors")?.() || []).length || !g("evaluateBuiltTrade")) return false;
    if (fresh.recheckPending) return true;
    const now = Date.now();
    fresh.rechecks = fresh.rechecks.filter((at) => now - at < 5000);
    if (fresh.rechecks.length >= 2) return false;
    fresh.rechecks.push(now);
    fresh.recheckPending = true;
    setTimeout(() => {
      Promise.resolve().then(() => g("evaluateBuiltTrade")()).catch(() => {}).finally(() => { fresh.recheckPending = false; });
    }, 0);
    return true;
  }

  // The Builder after moves: pieces that left their team come out of the deal (and stay in sight, struck through); a
  // read from before a move that touched the deal is checked again; the lists of the teams that moved something are
  // read again. On the Finder's tab its search list loses a piece that moved, with a short note.
  async function builderAfter(changes) {
    const s = st();
    const save = s.currentSave;
    const tab = s.tradeTab || "builder";
    const open = s.modal?.kind === "tradeRoom";
    const gone = goneFrom(builderPieces(), changes);
    const touched = teamMoves(builderTeams(), changes);
    if (!gone.length && !touched.length) return false;
    if (gone.length) {
      s.selectedFrom = dropFrom(s.selectedFrom, gone);
      s.selectedTo = dropFrom(s.selectedTo, gone);
      for (const team of Object.keys(s.tradeExtraSelections || {})) s.tradeExtraSelections[team] = dropFrom(s.tradeExtraSelections[team], gone);
    }
    let again = false;
    if (tab === "builder") {
      const read = s.tradeCandidate;
      const readSeq = Number(read?.league_seq ?? -1);
      const newer = touched.filter((change) => Number(change.seq) > readSeq);
      // A Check on its way counts as a read: its answer is from before the move (and it no longer matches the deal).
      const asked = (fresh.out.evaluate_trade || 0) > 0 && !fresh.recheckPending;
      const stale = (Boolean(read) || asked) && (gone.length > 0 || newer.length > 0 || asked);
      if (stale) s.tradeCandidate = null;
      again = stale && open && !globalThis.TradeOffer?.active?.() && dealHasPieces();
      if (gone.length) {
        for (const item of gone) markGone(item.team, item.asset, item.change);
        setNote(outWords(gone), stale ? (again ? "rest" : "check") : "");
      } else if (stale) {
        setNote(moveWords(newer), again ? "again" : "check");
      }
    } else if (gone.length) {
      g("showToast")?.(outWords(gone, "search"));
    }
    if (!open) {
      if (touched.length) s.tradeAssetsStale = true;   // read again when the room shows again (reopened())
      return true;
    }
    if (touched.length && g("loadTradeRoomAssets") && !(await g("loadTradeRoomAssets")())) return true;
    if (st().currentSave !== save) return true;
    g("renderTradeRoom")?.();
    if (again) recheck();
    return true;
  }

  // Drafts kept on the other tab (rememberTradeWorkspace): gone pieces out of them, their read cleared.
  function draftsAfter(changes) {
    const s = st();
    for (const [tab, draft] of Object.entries(s.tradeWorkspaceDrafts || {})) {
      if (!draft || draft.save !== s.currentSave || tab === (s.tradeTab || "builder")) continue;
      const pieces = [...(draft.selectedFrom || []).map((asset) => ({asset, team: mine()})), ...(draft.selectedTo || []).map((asset) => ({asset, team: draft.partner}))];
      for (const [team, items] of Object.entries(draft.extraSelections || {})) for (const asset of items || []) pieces.push({asset, team});
      const gone = goneFrom(pieces, changes);
      if (gone.length) {
        draft.selectedFrom = dropFrom(draft.selectedFrom, gone);
        draft.selectedTo = dropFrom(draft.selectedTo, gone);
        for (const team of Object.keys(draft.extraSelections || {})) draft.extraSelections[team] = dropFrom(draft.extraSelections[team], gone);
        if (tab === "builder") {
          const stale = Boolean(draft.candidate);
          draft.candidate = null;
          const teams = [mine(), draft.partner, ...(draft.additionalTeams || [])].filter(Boolean).join("|");
          const box = goneState();
          for (const item of gone) if (!box.items.some((kept) => kept.team === item.team && kept.key === keyOf(item.asset))) box.items.push({team: item.team, key: keyOf(item.asset), label: pieceName(item.asset), words: shortWords(item.change), title: `${sentence(item.change.words)}.`});
          box.note = outWords(gone);
          box.tail = stale ? "check" : "";
          box.teams = teams;
        }
      }
      if (draft.results?.length) markList(draft.results, changes);
      if (draft.nearLegal?.length) markList(draft.nearLegal, changes);
    }
  }

  // The Trade Room shown again (Back from a player's card, or opened again): lists from before a move are read again,
  // and a read a move cleared while it was out of sight is checked again now.
  async function reopened() {
    const s = st();
    if (s.modal?.kind !== "tradeRoom") return;
    if (s.tradeAssetsStale) {
      s.tradeAssetsStale = false;
      if (!(await g("loadTradeRoomAssets")?.())) return;
      g("renderTradeRoom")?.();
    }
    const gone = shownGone();
    if (gone?.tail === "check" && !s.tradeCandidate && recheck()) {
      gone.tail = gone.items.length ? "rest" : "again";
      g("renderTradeRoom")?.();
    }
  }

  // The gone pieces and the note, while the Builder holds this deal's teams. A deal a move emptied keeps its note (on
  // the lists, afterBuilder) until it is closed or the teams change: the pieces never vanish without a word.
  function shownGone() {
    const s = st();
    const gone = s.tradeGone;
    if (!gone || gone.save !== s.currentSave || (s.tradeTab || "builder") !== "builder") return null;
    const empty = !dealHasPieces() && !s.tradeNego;
    if ((gone.teams && gone.teams !== builderTeams().join("|")) || (empty && !gone.items.length)) { s.tradeGone = null; return null; }
    return gone.items.length || gone.note ? gone : null;
  }

  // Struck-through tiles for the pieces a move took out of the deal (in the team's list on The deal).
  function goneTiles(team) {
    const gone = shownGone();
    if (!gone) return "";
    return gone.items.filter((item) => item.team === team).map((item) => `
      <li class="tr-tile tp-gone-tile tf-gone-tile" title="${attr(item.title || item.words)}"><span class="tp-gone-mark" aria-hidden="true">✕</span><s class="tp-gone-name">${esc(item.label)}</s><span class="tp-gone-words">${esc(item.words)}</span></li>`).join("");
  }

  // The line over the deal saying what moved (after the steps bar, as the Pocketed tab's restored line). With a
  // conversation open the talk says it in its own column, so there is no line.
  function afterBuilder(body, {view, empty} = {}) {
    // On the lists only when a move emptied the deal (there is no deal page to show it on, and nothing to check).
    if (!body || !(view === "deal" || (view === "pick" && empty))) return;
    const gone = shownGone();
    const steps = body.querySelector(".tr-steps");
    if (!gone?.note || !steps || globalThis.TradeOffer?.active?.()) return;
    const strip = body.querySelector(".tp-restored:not(.tf-note)");
    (strip || steps).insertAdjacentHTML("afterend", `<div class="tp-restored tf-note" role="status"><span class="tf-note-text">${esc(view === "pick" ? gone.note : noteText(gone))}</span><button type="button" class="tp-remove g-plain" data-tf-dismiss aria-label="Close" title="Close">×</button></div>`);
    body.querySelector("[data-tf-dismiss]")?.addEventListener("click", () => {
      st().tradeGone = null;
      g("renderTradeRoom")?.();
    });
  }

  // A found deal opened in the Builder (inspectFinderTrade): one a move touched since it was found is not taken as
  // agreed; it is checked again there (private), and the line over the deal says why.
  function opened(candidate) {
    if (!candidate?.fresh_changed) return candidate;
    setTimeout(() => {
      const ok = recheck();
      setNote(candidate.fresh_changed_words || "Something changed since this deal was found.", ok ? "again" : "check");
      g("renderTradeRoom")?.();
    }, 0);
    return null;
  }

  // ------------------------------------------------------------------ the conversation open in the Trade Room

  async function negoAfter(changes) {
    const s = st();
    const nego = s.tradeNego;
    if (!nego || nego.save !== s.currentSave || !globalThis.TradeOffer?.refresh || nego.talk?.closed) return false;
    const talk = nego.talk || {};
    const gone = goneFrom([...dealAssets(talk.table_deal), ...dealAssets(talk.original), ...dealAssets(talk.offered)], changes);
    if (!gone.length) return false;
    const offers = await g("action")("user_trade_offers", g("savePayload")());
    if (s.tradeNego !== nego || nego.save !== s.currentSave) return true;
    const still = (offers?.offers || []).some((offer) => String(offer.proposal?.id || offer.id || "") === String(nego.id));
    await globalThis.TradeOffer.refresh(still ? {status: "open", offers} : {status: "unavailable", reason: `This talk has ended. ${sentence(gone[0].change.words)}.`, offers});
    return true;
  }

  // ------------------------------------------------------------------ the offers list

  function inboxOffers() {
    const s = st();
    return s.modal?.kind === "tradeOffers" || globalThis.TradeDesk?.inbox?.() ? s.modal.offers || [] : s.data?.dashboardOffers?.offers || s.data?.offers?.offers || [];
  }

  async function inboxAfter(changes) {
    const s = st();
    const touched = [];
    for (const offer of inboxOffers()) {
      const talk = offer.talk || {};
      if (talk.closed) continue;
      const gone = goneFrom([...dealAssets(offer.proposal ? offer : null), ...dealAssets(talk.table_deal)], changes);
      if (gone.length) touched.push({offer, gone});
    }
    if (!touched.length) return false;
    const save = s.currentSave;
    const remaining = await g("action")("user_trade_offers", g("savePayload")());
    if (st().currentSave !== save) return true;
    const open = new Set((remaining?.offers || []).map((offer) => String(offer.proposal?.id || offer.id || "")));
    for (const {offer, gone} of touched) {
      if (open.has(String(offer.proposal?.id || offer.id || ""))) continue;
      globalThis.TradeTalks?.closeInPlace?.(offer, `This talk has ended. ${sentence(gone[0].change.words)}.`);
    }
    globalThis.TradeTalks?.showInbox?.(remaining);
    return true;
  }

  // ------------------------------------------------------------------ the Trade Finder's results

  // Marks each found deal a move touched since it was found (on the deal itself, read by cardNote): gone when a piece
  // of it moved; changed when one of its other teams moved something (your own moves you know of). Nothing is removed:
  // the list stays as it was, marked.
  function markList(list, changes) {
    let marked = false;
    const user = mine();
    for (const candidate of list || []) {
      if (!candidate || candidate.fresh_gone) continue;
      const after = Number(candidate.league_seq ?? -1);
      const newer = changes.filter((change) => Number(change.seq) > after);
      if (!newer.length) continue;
      const gone = goneFrom(dealAssets(candidate), newer);
      if (gone.length) {
        candidate.fresh_gone = outWords(gone);
        marked = true;
        continue;
      }
      const moves = teamMoves(dealTeams(candidate).filter((team) => team !== user), newer);
      if (moves.length && !candidate.fresh_changed) {
        candidate.fresh_changed = true;
        candidate.fresh_changed_words = moveWords(moves);
        marked = true;
      }
    }
    return marked;
  }

  function finderAfter(changes) {
    const s = st();
    let marked = false;
    for (const list of [s.tradeResults, s.tradeNearLegal]) if (list?.length && markList(list, changes)) marked = true;
    if (marked && s.modal?.kind === "tradeRoom" && s.tradeTab === "finder") g("renderTradeRoom")?.();
    return marked;
  }

  // A Finder list that just arrived: each deal keeps the counter it was found at, and the moves the page knows of
  // since are marked on it.
  async function markResults(list, seq) {
    if (!list?.length || seq === undefined || seq === null) return false;
    for (const candidate of list) if (candidate && candidate.league_seq === undefined) candidate.league_seq = Number(seq);
    if (fresh.known === null || Number(seq) >= fresh.known) return false;
    const changes = await since(seq);
    return changes.length ? markList(list, changes) : false;
  }

  function cardNote(candidate) {
    if (candidate?.fresh_gone) return `<p class="tf-card-note is-gone" role="status"><i aria-hidden="true">✕</i>${esc(candidate.fresh_gone)}</p>`;
    if (candidate?.fresh_changed) return `<p class="tf-card-note" role="status">${esc(candidate.fresh_changed_words)} Opening it checks it again.</p>`;
    return "";
  }

  function cardGone(candidate) {
    return Boolean(candidate?.fresh_gone);
  }

  // ------------------------------------------------------------------ Pocketed deals, players' cards, team pages

  async function pocketAfter(changes) {
    const pocket = globalThis.TradePocket;
    const s = st();
    if (!pocket?.load || s.modal?.kind !== "tradeRoom" || !s.tradePocketOpen) return false;
    const data = await pocket.load();
    const keys = new Set(changes.map(changeKey));
    const touched = (data?.deals || []).some((deal) => [...(deal.gives || []), ...(deal.gets || [])].some((item) => keys.has(keyOf(item))));
    if (!touched) return false;
    await pocket.load(true);
    if (st().modal?.kind === "tradeRoom" && st().tradePocketOpen) g("renderTradeRoom")?.();
    return true;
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
      if (await g("refreshOpenPlayerCard")?.(id)) redrawn = true;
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
    const save = st().currentSave;
    const run = async (step) => {
      if (st().currentSave !== save) return;
      try { await step(changes); } catch { /* one screen that can't be read again leaves the others to catch up */ }
    };
    // The Trade Room's own state first (it is all in the page), then the screens that read again, side by side (the
    // conversation and the offers list share one read of the talks).
    for (const step of [builderAfter, draftsAfter, finderAfter]) await run(step);
    await Promise.all([negoAfter, inboxAfter, pocketAfter, cardsAfter, teamPageAfter].map(run));
  }

  // The league went back (a restore) or the page fell further behind than the game keeps: every open trade screen
  // reads again.
  async function everything() {
    const s = st();
    if (s.modal?.kind === "tradeRoom") {
      s.tradeCandidate = null;
      if (g("loadTradeRoomAssets") && await g("loadTradeRoomAssets")()) g("renderTradeRoom")?.();
    }
    if (s.tradeNego && globalThis.TradeOffer?.refresh) await globalThis.TradeOffer.refresh();
    if (s.modal?.kind === "tradeOffers" || globalThis.TradeDesk?.inbox?.()) globalThis.TradeTalks?.showInbox?.(await g("action")("user_trade_offers", g("savePayload")()));
    if (s.modal?.kind === "tradeRoom" && s.tradePocketOpen) await globalThis.TradePocket?.load?.(true);
  }

  // ------------------------------------------------------------------ late answers

  // The Builder's Check answered: true when the answer still stands. One computed before a move that touched the deal
  // is not taken as its read: the deal is checked again, and the line over the deal says why.
  async function current(result, pieces = builderPieces(), teams = builderTeams()) {
    const seq = Number(result?.league_seq);
    if (!Number.isFinite(seq) || fresh.known === null || seq >= fresh.known) return true;
    const changes = await since(seq);
    const gone = goneFrom(pieces, changes);
    const moves = teamMoves(teams, changes);
    if (!gone.length && !moves.length) return true;
    const ok = recheck();
    setNote(gone.length ? outWords(gone) : moveWords(moves), ok ? (gone.length ? "rest" : "again") : "check");
    return false;
  }

  globalThis.TradeFresh = {saw, asking, behind, reconcile, since, current, markResults, dropped, reopened, opened,
    goneTiles, afterBuilder, cardNote, cardGone, noteText: () => { const gone = shownGone(); return gone ? noteText(gone) : ""; },
    get known() { return fresh.known; },
    _state: fresh, _apply: apply, _markList: markList, _goneFrom: goneFrom, _dealAssets: dealAssets,
    _words: {outWords, moveWords, teamSentence}};
})();
