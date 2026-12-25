/* trade-offer.js: one trade negotiation in one place (PASS61-DESK; engine in trade_talks.py and trade_offers.py).

   Every trade conversation opens in the Trade Room, on the Builder's "The deal" step: the tiles hold the deal on the
   table, to change, and the right-hand column holds the talk: the whole thread, the first offer in it (theirs, or the
   one you made) with Load and Pocket, the private Check's read, and the moves. An offer a team sent (the inbox card),
   a notice from the sim, a call you placed and an offer you made with "Make offer" all open here. The Offers inbox
   stays the list of conversations, each with its own moves and a way in here.

   With the tiles as they are on the table the column shows the talk's own moves (the inbox's: accept, ask for more,
   anything else, the ways to say no, Counter). Change the tiles and it shows Check (private: the assistant GM's read;
   nothing is sent or remembered) and Send counter (real: he answers, it counts against his patience and he remembers
   it); "Undo changes" puts the table back. A player of theirs redirected to a third team makes the counter a
   three-team deal, sent to every team in it (a yes or a no). A yes puts "Accept trade" in place, never automatic; a
   counter of his puts "Accept counter".

   state.tradeNego = {id, save, partner, talk, base, tilesKey, tableKey}: the one conversation open here. id: the
   offer's id (the proposal id the trade_talk action takes); partner: its team; talk: the server's latest view
   (trade_talk_view: thread, stage, table, table_deal, original, offered, moves); base: the deal the column last put in
   the tiles, or the one you last sent (tilesKey: the tiles' key then; tableKey: the table it came from, if it did).
   The player the talk is about stays locked on his side (subject()).
   TradeOffer.open(source) is the one way in, TradeOffer.refresh(result) the one way a server answer (or a fresh read
   of the inbox) comes in; the Builder reads the conversation through TradeOffer.active() and draws panel(nego).
*/
(function () {
  const g = (name) => (typeof globalThis[name] === "function" ? globalThis[name] : null);
  const esc = (v) => (g("escapeHtml") ? g("escapeHtml")(String(v ?? "")) : String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const attr = (v) => (g("escapeAttr") ? g("escapeAttr")(String(v ?? "")) : esc(v));
  const toast = (text, bad = false) => g("showToast")?.(text, bad);
  let busy = false;

  // The needle's place on the Builder's half-dial for each read: left of the price mark when short, on it when it
  // could go either way, right of it when he should take it (no exact margin behind it).
  const BANDS = {
    yes: {score: 78, tone: "yes"},
    close: {score: 50, tone: "counter"},
    more: {score: 36, tone: "no"},
    short: {score: 17, tone: "no"},
    no: {score: 6, tone: "no"},
  };

  function bandOf(read) {
    return BANDS[read?.band] || BANDS[read?.if_legal_band] || null;
  }

  const label = (team) => (g("teamLabel") ? g("teamLabel")(team) : String(team || ""));
  const userAbbrev = () => (g("userTeam") ? g("userTeam")() : "");
  const idOf = (offer) => String(offer?.proposal?.id || offer?.id || "");
  const assetId = (asset) => String(asset?.id ?? asset?.value ?? "");

  function inbox() {
    return state.data?.dashboardOffers?.offers || state.data?.offers?.offers || [];
  }

  function find(id) {
    return inbox().find((offer) => offer.talk && idOf(offer) === String(id)) || null;
  }

  // ------------------------------------------------------------------ deals as keys (what is on the table vs the tiles)

  function ruleKey(rule) {
    return [rule.pick_id, rule.type, rule.from, rule.through, (rule.fallback_pick_ids || []).join(","), rule.other_pick_id, rule.benefit]
      .map((value) => value ?? "").join("|");
  }

  function legsOf(deal) {
    if (!deal) return [];
    if (deal.transfers) return deal.transfers.map((leg) => ({from: label(leg.from_team_id), to: label(leg.to_team_id), assets: leg.assets || []}));
    return [{from: label(deal.from_team_id), to: label(deal.to_team_id), assets: deal.from_assets || []},
      {from: label(deal.to_team_id), to: label(deal.from_team_id), assets: deal.to_assets || []}];
  }

  // A deal as one key: every asset with the team sending it and the team getting it, and its pick conditions.
  function packageKey(deal) {
    if (!deal) return "";
    const parts = legsOf(deal).flatMap((leg) => leg.assets.map((asset) => `${leg.from}>${leg.to}:${asset.kind || "player"}:${assetId(asset)}`)).sort();
    return JSON.stringify([parts, (deal.pick_rules || []).map(ruleKey).sort()]);
  }

  // The deal in the Builder's tiles, in the talks' own form (team, asset ids, pick conditions): two teams, or every
  // team's part.
  function tilesDeal() {
    const rows = g("tradeWorkspaceParticipants")?.() || [];
    const pick_rules = g("tradePickRulesRequest")?.() || [];
    const spec = (asset) => ({kind: asset.kind || "player", id: assetId(asset), label: asset.label || asset.name || ""});
    if (rows.length > 2) {
      const dest = g("tradeAssetDestination");
      const transfers = [];
      for (const row of rows) for (const asset of row.selected || []) {
        const to = dest(row.team, asset, rows);
        let leg = transfers.find((item) => item.from_team_id === row.team && item.to_team_id === to);
        if (!leg) { leg = {from_team_id: row.team, to_team_id: to, assets: []}; transfers.push(leg); }
        leg.assets.push(spec(asset));
      }
      return {transfers, pick_rules};
    }
    return {from_team_id: userAbbrev(), to_team_id: state.tradePartner, from_assets: (state.selectedFrom || []).map(spec),
      to_assets: (state.selectedTo || []).map(spec), pick_rules};
  }

  // The deal in the Builder's tiles, as the same key.
  function tilesKey() {
    const rows = g("tradeWorkspaceParticipants")?.() || [];
    const dest = g("tradeAssetDestination");
    const parts = rows.flatMap((row) => (row.selected || []).map((asset) => `${row.team}>${dest ? dest(row.team, asset, rows) : ""}:${asset.kind || "player"}:${assetId(asset)}`)).sort();
    return JSON.stringify([parts, (g("tradePickRulesRequest")?.() || []).map(ruleKey).sort()]);
  }

  // ------------------------------------------------------------------ the conversation's deals

  // The deal on the table now: his price or counter, or your offer he said yes to.
  function tableOf(talk) {
    return talk?.stage === "offer" ? talk.table_deal || null : null;
  }

  // The first offer in the conversation, beside the thread: theirs (kept by the server as it was), or yours.
  function firstOf(talk) {
    if (talk?.kind === "offer") return talk.offered ? {deal: talk.offered, mine: true} : null;
    return talk?.original ? {deal: talk.original, mine: false} : null;
  }

  // Nothing on the table yet: your offer as you made it, else the player the talk is about on his own side.
  function startDeal(talk) {
    if (talk.kind === "offer") return talk.offered || null;
    const subject = String(talk.chosen || talk.subject_id || "");
    if (!subject || !["buy", "sell"].includes(talk.kind)) return null;
    const user = userAbbrev(), partner = talk.partner_abbrev;
    const lead = [{kind: "player", id: subject}];
    return talk.kind === "buy"
      ? {from_team_id: user, to_team_id: partner, from_assets: lead, to_assets: []}
      : {from_team_id: partner, to_team_id: user, from_assets: lead, to_assets: []};
  }

  // The player the talk is about stays in the deal on his side (trade_talks.your_package keeps him there).
  function subjectOf(talk) {
    if (!["buy", "sell"].includes(talk?.kind)) return null;
    const id = String(talk.chosen || talk.subject_id || "");
    return id ? {id, side: talk.kind === "buy" ? "from" : "to"} : null;
  }

  // ------------------------------------------------------------------ the conversation open in the Builder

  // The conversation open in the Builder, or null. It ends here when its team leaves the deal, and an ended one when
  // the tiles change (a new deal is yours to check and offer: the column goes back to Check and Make offer).
  function active() {
    const nego = state.tradeNego;
    if (!nego || nego.save !== state.currentSave || state.modal?.kind !== "tradeRoom" || state.tradeTab !== "builder") return null;
    if (nego.talk?.stage === "over" && tilesKey() !== nego.tilesKey) return null;
    return [state.tradePartner, ...(state.tradeAdditionalTeams || [])].includes(nego.partner) ? nego : null;
  }

  function subject() {
    const nego = active();
    return nego ? subjectOf(nego.talk) : null;
  }

  // The tiles no longer hold the deal on the table (or, with nothing on the table, the one last put there or sent).
  function edited(nego = active()) {
    if (!nego) return false;
    const table = tableOf(nego.talk);
    const now = tilesKey();
    if (!table) return now !== nego.tilesKey;
    return fromTable(nego) ? now !== nego.tilesKey : now !== packageKey(table);
  }

  // The tiles were last filled from the deal on the table now.
  function fromTable(nego) {
    const table = tableOf(nego?.talk);
    return Boolean(table) && nego.tableKey === packageKey(table);
  }

  // His deal on the table while you change it (the fit lines compare the two); null when it is in the tiles.
  function theirTable() {
    const nego = active();
    const table = nego && nego.talk?.table !== "agreed" ? tableOf(nego.talk) : null;
    return table && edited(nego) ? table : null;
  }

  // Put a deal in the Builder's tiles: two teams in the two lists, more as every team's part with the talk's team as
  // the main partner (loadTradeLegs). Nothing is drawn here; the caller redraws.
  async function loadDeal(deal, partner) {
    const user = userAbbrev();
    const spec = (asset) => ({kind: asset.kind || "player", id: assetId(asset)});
    if (deal?.transfers) {
      const legs = deal.transfers.map((leg) => ({from_team_id: label(leg.from_team_id), to_team_id: label(leg.to_team_id), assets: (leg.assets || []).map(spec)}));
      if (!g("loadTradeLegs") || !await g("loadTradeLegs")(legs, partner)) return false;
    } else {
      state.tradeAdditionalTeams = [];
      state.tradeExtraSelections = {};
      state.tradeAssetRoutes = {};
      if (state.tradePartner !== partner || !state.data.tradePartner?.assets || !state.data.tradeUser?.assets) {
        state.tradePartner = partner;
        state.selectedFrom = [];
        state.selectedTo = [];
        if (!await g("loadTradeRoomAssets")()) return false;
      }
      const userIsFrom = deal && label(deal.from_team_id) === user;
      const mine = deal ? (userIsFrom ? deal.from_assets : deal.to_assets) : [];
      const theirs = deal ? (userIsFrom ? deal.to_assets : deal.from_assets) : [];
      state.selectedFrom = g("hydrateTradeSelection")((mine || []).map(spec), state.data.tradeUser);
      state.selectedTo = g("hydrateTradeSelection")((theirs || []).map(spec), state.data.tradePartner);
    }
    const prefix = g("tradePickRulePrefix") || ((id) => `pick-${id}-`);
    state.tradePickRules = (deal?.pick_rules || []).map((rule) => ({...rule, key: `${prefix(rule.pick_id)}1`, enabled: true,
      fallback_pick_ids: [...(rule.fallback_pick_ids || [])]}));
    state.tradeCandidate = null;
    state.tradeHelpUndo = null;
    state.tradePickTermsFor = "";
    return true;
  }

  // ------------------------------------------------------------------ the one way in

  // Open a conversation (an inbox offer or its id) in the Trade Room: Builder, The deal, the deal on the table in the
  // tiles. Returns false when it can't (the talk is gone, trading is closed in this phase).
  async function open(source) {
    const id = String(source && typeof source === "object" ? idOf(source) : source || "");
    if (!id || !state.currentSave) return false;
    let offer = (source && typeof source === "object" && source.talk ? source : null) || find(id);
    if (!offer) {
      const remaining = await g("action")("user_trade_offers", g("savePayload")());
      globalThis.TradeTalks?.showInbox?.(remaining);
      offer = find(id);
    }
    if (!offer?.talk) return false;
    const save = state.currentSave;
    const talk = offer.talk;
    const nego = {id, save, partner: talk.partner_abbrev, talk, base: null, tilesKey: "", tableKey: ""};
    const deal = tableOf(talk) || startDeal(talk);
    const fill = async () => {
      if (!await loadDeal(deal, nego.partner) || save !== state.currentSave) return false;
      keep(nego, tableOf(talk));
      state.tradeView = "deal";
      state.tradeVerdictFresh = true;
      return true;
    };
    if (state.modal?.kind === "tradeRoom") {
      if (state.tradeTab !== "builder") { g("rememberTradeWorkspace")?.(); g("restoreTradeWorkspace")?.("builder"); state.tradeTab = "builder"; }
      state.tradeMarketOpen = false;
      state.tradePocketOpen = false;
      state.tradeOffersOpen = false;
      state.tradeListOpen = "";
      state.tradeNego = nego;
      if (!await fill()) {
        if (state.tradeNego === nego) { state.tradeNego = null; g("renderTradeRoom")?.(); }
        return false;
      }
      if (state.tradeNego !== nego) return false;
      g("renderTradeRoom")?.();
      return true;
    }
    if (!g("openTradeRoomModal")) return false;
    await g("openTradeRoomModal")("builder", {nego, prepare: fill});
    const opened = state.modal?.kind === "tradeRoom" && state.tradeNego === nego;
    if (!opened && state.tradeNego === nego) state.tradeNego = null;   // its rosters could not be loaded: nothing kept
    return opened;
  }

  function close() {
    state.tradeNego = null;
    state.tradeCandidate = null;
    g("renderTradeRoom")?.();
  }

  // A talk that ended (you ended it, he walked, it no longer applies): its thread with the last words, no moves.
  function closedView(prev, raw, reason) {
    const thread = [...((raw && raw.thread) || prev?.thread || [])];
    if (reason && !thread.some((line) => line.text === reason)) thread.push({who: "memo", text: reason});
    // The talk as the server left it (raw): the offer you sent last and their first deal, to load back or pocket.
    return {...(prev || {}), thread, stage: "over", outcome: raw?.outcome || prev?.outcome || "", moves: [], options: [],
      current: undefined, table: null, table_deal: null, closed: true,
      offered: raw?.last_package || prev?.offered || null, original: raw?.original || prev?.original || null};
  }

  // What the tiles hold now becomes the deal "Undo changes" goes back to (table: the deal on the table it came from).
  function keep(nego, table = null) {
    nego.base = tilesDeal();
    nego.tilesKey = tilesKey();
    nego.tableKey = table ? packageKey(table) : "";
  }

  // After an answer: a new deal of his on the table goes in the tiles (a counter, another price, your offer he said
  // yes to) unless you were changing them; a plain no keeps what you sent, to change and send again.
  async function settle(nego, name, beforeTable, wasEdited) {
    // An ended talk stays in the column over the deal as it stood when it ended, until the tiles change.
    if (nego.talk?.stage === "over") { keep(nego); return; }
    const table = tableOf(nego.talk);
    const key = table ? packageKey(table) : "";
    if (name === "make_offer") {
      if (table && key !== beforeTable) { if (await loadDeal(table, nego.partner)) keep(nego, table); }
      else keep(nego);
      return;
    }
    if (table && !wasEdited && (name || key !== beforeTable) && await loadDeal(table, nego.partner)) keep(nego, table);
  }

  // The one way a server answer comes in (a move, a counter, Make offer), or, with no answer, a fresh read of the
  // inbox for the conversation open here (the room opened again later).
  async function refresh(result = null, name = "") {
    const nego = state.tradeNego;
    if (!result) {
      if (!nego || nego.save !== state.currentSave) return;
      result = {status: "open", offers: await g("action")("user_trade_offers", g("savePayload")())};
      if (state.tradeNego !== nego || nego.save !== state.currentSave) return;
    }
    if (result.offers) globalThis.TradeTalks?.showInbox?.(result.offers);
    if (!nego || nego.save !== state.currentSave) return;
    if (name === "accept" && result.status === "applied") {
      state.tradeNego = null;
      globalThis.Smooth?.leagueChanged?.();
      await g("afterTradeDone")?.(result);
      return;
    }
    const beforeTable = packageKey(tableOf(nego.talk));
    const wasEdited = state.modal?.kind === "tradeRoom" ? edited(nego) : true;
    const latest = find(nego.id);
    if (["unavailable", "not_found"].includes(result.status) && !latest) {
      nego.talk = closedView(nego.talk, result.talk, result.reason || "That offer is no longer open.");
    } else if (latest) {
      nego.talk = latest.talk;
    } else if (!nego.talk?.closed) {   // PASS61-STALE: an ended talk read again keeps its last words (no second ending)
      nego.talk = closedView(nego.talk, result.talk, name ? "" : "This conversation has ended.");
    }
    await settle(nego, name, beforeTable, wasEdited);
    if (state.tradeNego !== nego) return;
    state.tradeVerdictFresh = true;
    g("renderTradeRoom")?.();
  }

  // ------------------------------------------------------------------ moves and offers (real)

  function lock(on) {
    document.querySelectorAll(".tn-desk button, [data-make-offer]").forEach((button) => {
      if (on) { button.dataset.tnWas = button.disabled ? "1" : ""; button.disabled = true; }
      else if (button.dataset.tnWas !== undefined) { button.disabled = button.dataset.tnWas === "1"; delete button.dataset.tnWas; }
    });
  }

  async function post(nego, name, extra = {}) {
    busy = true;
    lock(true);
    let result;
    try {
      result = await g("action")("trade_talk", {...g("savePayload")(), proposal_id: nego.id, move: name, ...extra});
    } catch (error) {
      lock(false);
      throw error;
    } finally {
      busy = false;
    }
    if (nego.save !== state.currentSave || state.tradeNego !== nego) return result;
    if (["unavailable", "not_found"].includes(result.status)) toast(result.reason || "That offer is no longer open.", true);
    else if (name === "accept" && result.status !== "applied" && result.status !== "changed") toast(result.result?.notes || "Trade not completed.", true);
    await refresh(result, name);
    return result;
  }

  // One of the talk's own moves (the inbox's buttons), from the column.
  async function move(name, extra = {}) {
    const nego = active();
    if (!nego || busy) return null;
    const talk = nego.talk || {};
    if (name === "accept" && talk.current?.promise_warnings?.length && g("askConfirm")) {
      const ok = await g("askConfirm")(globalThis.ContractTalks?.breakLine?.(talk.current.promise_warnings) || "This breaks a promise you made.", {confirmLabel: "Make the trade"});
      if (!ok) return null;
    }
    return post(nego, name, extra);
  }

  // The tiles as your offer in these talks, by id: what you send and what you ask for, or every team's part.
  function talkPayload() {
    const deal = tilesDeal();
    const ids = (assets) => (assets || []).map((asset) => ({kind: asset.kind, id: asset.id}));
    if (deal.transfers) return {transfers: deal.transfers.map((leg) => ({...leg, assets: ids(leg.assets)})), pick_rules: deal.pick_rules};
    return {send: ids(deal.from_assets), receive: ids(deal.to_assets), pick_rules: deal.pick_rules};
  }

  // Send counter (or Send offer): the tiles go to him as your offer in these talks; he answers for real.
  async function sendCounter() {
    const nego = active();
    if (!nego || busy) return null;
    const errors = g("tradePickRuleErrors")?.() || [];
    if (errors.length) { toast(errors[0].message, true); return null; }
    const payload = talkPayload();
    if (payload.transfers ? !payload.transfers.length : !payload.send.length && !payload.receive.length) { toast("Add something to the deal first.", true); return null; }
    if (nego.talk?.kind === "offer" && state.tradeFinalOffer) payload.final_offer = true;
    const result = await post(nego, "make_offer", payload);
    state.tradeFinalOffer = false;
    return result;
  }

  // The Builder's request for the deal on screen (two teams, or every team's legs): what Check and Make offer send.
  function request() {
    return g("builtTradeRequest") ? g("builtTradeRequest")() : null;
  }

  // "Make offer" on a deal you built: it goes to that GM inside the talks (make_trade_offer), and the talk it starts
  // opens here with his answer.
  async function make() {
    const ask = request();
    if (!ask || busy) return;
    const save = state.currentSave, partner = state.tradePartner;
    busy = true;
    lock(true);
    let result;
    try {
      result = await g("action")("make_trade_offer", {...g("savePayload")(), ...ask, final_offer: Boolean(state.tradeFinalOffer) || undefined, seed: 7});
    } catch (error) {
      lock(false);
      throw error;
    } finally {
      busy = false;
    }
    if (save !== state.currentSave || partner !== state.tradePartner) return;
    if (result.status === "illegal") {
      toast(result.answer || "That deal can't go through.", true);
      g("renderTradeRoom")?.();
      return;
    }
    if (result.offers) globalThis.TradeTalks?.showInbox?.(result.offers);
    state.tradeFinalOffer = false;
    const talk = result.talk || {};
    const nego = {id: String(result.proposal_id || ""), save, partner: talk.partner_abbrev || partner, talk, base: null, tilesKey: "", tableKey: ""};
    keep(nego);
    state.tradeNego = nego;
    const latest = find(nego.id);
    if (latest) nego.talk = latest.talk;
    else if (result.status === "over") nego.talk = closedView(talk, talk, "");
    await settle(nego, "make_offer", "", false);
    state.tradeVerdictFresh = true;
    g("renderTradeRoom")?.();
  }

  // ------------------------------------------------------------------ the column

  function dealWords(deal) {
    const user = userAbbrev();
    // A pick's owner goes without saying (the side giving it owns it); its conditions are said once, at the end.
    const short = (asset) => String(asset.label || asset.name || assetId(asset)).split(";")[0].replace(/\s*\((?:owned by [^)]*|own pick)\)/g, "").trim();
    const names = (assets) => assets.map((asset) => esc(short(asset))).join(", ");
    const legs = legsOf(deal);
    const get = legs.filter((leg) => leg.to === user).flatMap((leg) => leg.assets);
    const give = legs.filter((leg) => leg.from === user).flatMap((leg) => leg.assets);
    const others = [...new Set(legs.flatMap((leg) => [leg.from, leg.to]).filter((team) => team !== user))];
    const parts = [`You get <b>${names(get) || "nothing"}</b>`, `You give <b>${names(give) || "nothing"}</b>`];
    if (others.length > 1) parts.push(`with ${esc(others.slice(1).join(", "))}`);
    if ((deal.pick_rules || []).length) parts.push("with conditions");
    return parts.join(" · ");
  }

  function plainWords(deal) {
    const ENTITIES = {"&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&amp;": "&"};
    return dealWords(deal).replace(/<[^>]+>/g, "").replace(/&(lt|gt|quot|#39|amp);/g, (entity) => ENTITIES[entity]);
  }

  function firstLine(talk, table, tiles) {
    const first = firstOf(talk);
    if (!first) return "";
    const key = packageKey(first.deal);
    const onTable = Boolean(table) && packageKey(table) === key;
    const title = first.mine ? "Your offer" : onTable || !table ? "Their offer" : "Their first offer";
    // Loading it back is the moves' "Undo changes" while it is still the deal on the table.
    const load = key !== tiles && !onTable ? `<button type="button" class="tr-text-button" data-nego-load="first" title="Put this deal back in the tiles">Load</button>` : "";
    return `<div class="tn-first"><p class="tn-first-text" title="${attr(plainWords(first.deal))}"><span class="tn-first-label">${esc(title)}</span> ${dealWords(first.deal)}</p><span class="tn-first-acts">${load}<button type="button" class="tr-text-button" data-nego-pocket="first" title="Keep this deal to come back to. No team is told.">Pocket</button></span></div>`;
  }

  function sendLabel(talk) {
    if (talk.stage === "offer") return talk.kind === "offer" && talk.table === "agreed" ? "Send new offer" : "Send counter";
    return "Send offer";
  }

  // Changed tiles: Check (private) and Send (real), the way back to the table, and a final offer of your own.
  // The deal on the table (or the one you started from) back in the tiles.
  function backButton(nego, talk, table) {
    return table
      ? `<button type="button" class="tr-text-button" data-nego-load="table" title="Put the deal on the table back in the tiles">${fromTable(nego) ? "Undo changes" : talk.table === "agreed" ? "Load the agreed deal" : "Load their offer"}</button>`
      : nego.base ? `<button type="button" class="tr-text-button" data-nego-load="base" title="Put the deal back as it was">Undo changes</button>` : "";
  }

  function editedMoves(nego, talk, table) {
    const errors = (g("tradePickRuleErrors")?.() || []).length;
    const empty = !(g("tradeWorkspaceParticipants")?.() || []).some((row) => (row.selected || []).length);
    // As Make offer: a deal your Check found against the trade rules is not sent (nothing in the tiles changed since).
    const checked = state.tradeCandidate;
    const blocked = checked?.private_read ? checked.private_read.legal === false : checked?.legality?.status === "illegal";
    const back = backButton(nego, talk, table);
    const final = talk.kind === "offer" ? `<label class="trade-final-toggle" title="A final offer gets a yes or no, never a counter-offer."><input type="checkbox" id="tradeFinalOffer" ${state.tradeFinalOffer ? "checked" : ""}> Final offer</label>` : "";
    const team = talk.partner_abbrev || nego.partner;
    return `${back}${final}<button type="button" id="evaluateTrade" class="tr-text-button" title="Your assistant's read. Nothing is sent." ${errors || empty ? "disabled" : ""}>Check</button>
      <button type="button" class="tr-button is-primary" data-nego-send title="${attr(`Send this deal to ${team} in these talks. They answer for real and remember it.`)}" ${errors || empty || blocked ? "disabled" : ""}>${esc(sendLabel(talk))}</button>`;
  }

  function panel(nego) {
    const talk = nego.talk || {};
    const parts = globalThis.TradeTalks?.parts || {};
    const team = talk.partner_abbrev || nego.partner;
    const moves = new Set(talk.moves || []);
    const table = tableOf(talk);
    const tiles = tilesKey();
    const over = talk.stage === "over";
    const changed = !over && edited(nego);
    const candidate = state.tradeCandidate;
    const read = changed && candidate && g("tradeReadout") ? g("tradeReadout")(candidate) : "";
    const counterFit = changed && table && talk.table !== "agreed" && g("tradeCounterFitHtml") ? `<div class="tr-fit-counter tn-fit" data-trade-fit-slot="counter">${g("tradeCounterFitHtml")()}</div>` : "";
    let actions;
    if (over) actions = `<button type="button" class="tr-button is-primary" data-nego-close>Close</button>`;
    else if (changed && moves.has("make_offer")) actions = editedMoves(nego, talk, table);
    else {
      // Tiles changed in a talk that takes no new offer (a final one): Accept would take the deal on the table, not
      // the tiles, so it waits until that deal is back in the tiles (GUI review).
      const wait = "Your tiles differ from the deal on the table. Put it back in the tiles to accept it.";
      const list = (parts.movesList ? parts.movesList(talk) : []).map((html) => (changed && html.includes('data-talk-move="accept"')
        ? html.replace("<button ", `<button title="${attr(wait)}" disabled `) : html));
      actions = (changed ? backButton(nego, talk, table) : "") + list.join("") + (changed ? `<button type="button" id="evaluateTrade" class="tr-text-button" title="Your assistant's read. Nothing is sent.">Check</button>` : "");
    }
    const thread = (talk.thread || []).map((line) => (parts.lineMarkup ? parts.lineMarkup(line, team) : `<p>${esc(line.text)}</p>`)).join("");
    return `<div class="trade-talk tn-desk is-${attr(over ? "ended" : talk.stage || "opener")}${changed ? " is-changed" : ""}" data-talk-id="${attr(nego.id)}">
      <header class="tn-head">${parts.logo ? parts.logo(team) : ""}<strong>${esc(team)}</strong>${parts.feelMarkup ? parts.feelMarkup(talk.standing) : ""}<span class="tn-head-end">${parts.chip ? parts.chip(talk) : ""}<button type="button" class="tr-text-button tn-all" data-nego-inbox title="Every conversation with other teams">All offers</button></span></header>
      <div class="tt-thread tn-thread" aria-live="polite">${thread}</div>
      ${firstLine(talk, table, tiles)}
      <div id="tradeRead" class="tn-read">${read}</div>
      ${counterFit}
      <div class="tt-moves tt-main tn-moves tr-verdict-actions">${actions}</div>
    </div>`;
  }

  // "Anything else?" in the column: the pieces coming to you as toggle tiles in place of the moves.
  function openElse(desk, nego) {
    const talk = nego.talk || {};
    const proposal = talk.current?.proposal;
    if (!desk || !proposal || desk.querySelector(".tr-unwanted") || !g("unwantedPickerMarkup")) return;
    const groups = g("unwantedGroups") ? g("unwantedGroups")(proposal, {buying: talk.kind === "sell", locked: [talk.chosen || talk.subject_id]}) : [];
    if (!groups.length) return;
    const main = desk.querySelector(".tn-moves");
    main?.setAttribute("hidden", "");
    main?.insertAdjacentHTML("beforebegin", g("unwantedPickerMarkup")(groups));
    const picker = desk.querySelector(".tr-unwanted");
    const done = () => { picker?.remove(); main?.removeAttribute("hidden"); };
    g("wireUnwantedPicker")(picker, (unwanted) => {
      picker.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      move("anything_else", {unwanted}).catch((error) => { toast(error.message || "Could not reach that team.", true); done(); });
    }, done);
  }

  // A deal of the conversation as the Pocketed tab keeps it (every team's part, by id).
  function pocketDeal(deal, partner) {
    const transfers = legsOf(deal).filter((leg) => leg.assets.length)
      .map((leg) => ({from_team_id: leg.from, to_team_id: leg.to, assets: leg.assets.map((asset) => ({kind: asset.kind || "player", value: assetId(asset)}))}));
    const teams = [...new Set(transfers.flatMap((leg) => [leg.from_team_id, leg.to_team_id]))];
    return {transfers, pick_rules: deal.pick_rules || [], partner, extra_teams: teams.filter((team) => team !== partner && team !== userAbbrev())};
  }

  // Load: their first offer, the deal on the table ("Undo changes", "Load their offer"), or with nothing on the table
  // the deal last put in the tiles or sent.
  async function loadBack(nego, which) {
    const talk = nego.talk || {};
    const deal = which === "first" ? firstOf(talk)?.deal : which === "table" ? tableOf(talk) : nego.base;
    if (!deal || !await loadDeal(deal, nego.partner) || state.tradeNego !== nego) return;
    if (which === "table") keep(nego, deal);
    state.tradeView = "deal";
    g("renderTradeRoom")?.();
  }

  function fail(error) {
    toast(error?.message || "Could not reach that team.", true);
  }

  function wire(body) {
    body.querySelector("[data-make-offer]")?.addEventListener("click", () => make().catch(fail));
    const desk = body.querySelector(".tn-desk");
    const nego = active();
    if (!desk || !nego) return;
    const thread = desk.querySelector(".tn-thread");
    if (thread) {
      thread.scrollTop = thread.scrollHeight;
      // The read and the fit lines come in after the column is drawn and take the thread's room: the latest line stays
      // in view, unless you have scrolled back through the talk.
      // (Only your own scrolling counts: the column shrinking the thread fires a scroll event of its own first.)
      let pinned = true, yours = false;
      ["wheel", "touchstart", "pointerdown", "keydown"].forEach((name) => thread.addEventListener(name, () => { yours = true; }, {passive: true}));
      thread.addEventListener("scroll", () => { if (yours) pinned = thread.scrollTop + thread.clientHeight >= thread.scrollHeight - 6; }, {passive: true});
      if (typeof ResizeObserver === "function") {
        const watch = new ResizeObserver(() => {
          if (!thread.isConnected) watch.disconnect();
          else if (pinned) thread.scrollTop = thread.scrollHeight;
        });
        watch.observe(thread);
      }
    }
    desk.querySelectorAll("[data-talk-move]").forEach((button) => button.addEventListener("click", () => {
      move(button.dataset.talkMove, {player_id: button.dataset.talkPlayer || undefined, all: button.hasAttribute("data-talk-all") || undefined,
        scope: button.dataset.talkScope || undefined}).catch(fail);
    }));
    desk.querySelector("[data-talk-else]")?.addEventListener("click", () => openElse(desk, nego));
    // Counter / Change offer / Make an offer: the lists, to change the deal; the column is back on The deal.
    desk.querySelectorAll("[data-talk-build]").forEach((button) => button.addEventListener("click", () => { state.tradeView = "pick"; g("renderTradeRoom")?.(); }));
    desk.querySelector("[data-nego-send]")?.addEventListener("click", () => sendCounter().catch(fail));
    desk.querySelectorAll("[data-nego-load]").forEach((button) => button.addEventListener("click", () => loadBack(nego, button.dataset.negoLoad).catch(fail)));
    desk.querySelector("[data-nego-pocket]")?.addEventListener("click", () => {
      const first = firstOf(nego.talk);
      if (!first) return;
      globalThis.TradePocket?.ask?.(body, {deal: pocketDeal(first.deal, nego.partner), name: first.mine ? `My offer to ${nego.partner}` : `${nego.partner}'s offer`});
    });
    desk.querySelector("[data-nego-inbox]")?.addEventListener("click", () => Promise.resolve(g("openTradeOffersModal")?.()).catch(fail));
    desk.querySelector("[data-nego-close]")?.addEventListener("click", close);
  }

  globalThis.TradeOffer = {BANDS, bandOf, open, refresh, close, active, subject, edited, theirTable, panel, make, move,
    sendCounter, talkPayload, wire, request, packageKey, tilesKey, dealWords, pocketDeal, firstOf, tableOf, sendLabel, loadBack};
})();
