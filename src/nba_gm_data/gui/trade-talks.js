/* trade-talks.js: an AI team's offer as a short conversation (TRADE-TALKS; engine in trade_talks.py).

   The offers inbox draws a talk card for every offer that carries `talk` (from user_trade_offers):
     talk = {kind: "buy"|"sell", stage: "opener"|"offer"|"over", partner_abbrev, want, options: [player tiles],
             thread: [{who: "them"|"you", text, date}], current: offer candidate | undefined, final, asks_left,
             respond_by, moves: ["ask_about", "not_available", "not_now", "best_offer", "accept", "ask_more", "walk_away"]}
   Every button sends one move to the `trade_talk` action; the answer carries the whole inbox again.

   Part 2 (TRADE-TALKS-2): kind "multi" (three-team and salary-for-picks deals), origin "shopping" (a team shopping a
   player calls you) and "premium" (an offer for a player you took off the market). Saying no: declineList. After its last offer, asking for more is pressing ("Press for more"): it can end the talks
   and costs standing among GMs. The inbox's off-the-market list sits above the cards with "Put back" buttons.

   Part 3 (TALKS-YOU-CALL): you call an AI team about one of its players ("Call DEN" on a player card, "Call" on its
   team page; `trade_call`), and in any two-team talk you can put your own package on the table ("Make an offer" /
   "Change offer"): small tiles for your players and picks and theirs, the player the talk is about locked in. The
   AI answers with its own unchanged check (a deal, a counter, or no).

   Part 4 (TALKS-CALLBACK): talks carry across days. Chips: "Called back · Jan 28" (its call since your last move;
   the card also moves to the top of the inbox) and "Thinking it over" (it said "let us think about it").

   Part 5 (TRADE-ANYTHING-ELSE): on an offer to buy your player, "Anything else?" shows the pieces coming to you as
   toggle tiles (unwantedPickerMarkup in app-trade-tiles.js); the ones you switch off go out as move "anything_else"
   with `unwanted` ids. The team answers with another package of about the same value, or says it has nothing else.
*/
(function () {
  const g = (name) => (typeof globalThis[name] === "function" ? globalThis[name] : null);
  const esc = (v) => (g("escapeHtml") ? g("escapeHtml")(String(v ?? "")) : String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const attr = (v) => (g("escapeAttr") ? g("escapeAttr")(String(v ?? "")) : esc(v));
  const VISIBLE_LINES = 4;
  let busy = false;

  function logo(team) {
    const src = g("teamLogoSrc") ? g("teamLogoSrc")(team) : "";
    return src ? `<img class="tt-logo" src="${attr(src)}" alt="" />` : "";
  }

  function lastName(tile) {
    const name = String(tile?.name || tile?.label || "him");
    const parts = name.split(" ");
    return parts.length > 1 ? parts.slice(1).join(" ") : name;
  }

  function threadMarkup(talk, team) {
    const lines = talk.thread || [];
    const shown = lines.slice(-VISIBLE_LINES);
    const hidden = lines.length - shown.length;
    const earlier = hidden ? `<details class="tt-earlier"><summary>Earlier (${hidden})</summary>${lines.slice(0, hidden).map((line) => lineMarkup(line, team)).join("")}</details>` : "";
    return `<div class="tt-thread">${earlier}${shown.map((line) => lineMarkup(line, team)).join("")}</div>`;
  }

  function lineMarkup(line, team) {
    const you = line.who === "you";
    return `<div class="tt-line ${you ? "is-you" : "is-them"}">${you ? "" : `<span class="tt-who">${logo(team) || esc(team)}</span>`}<p class="tt-bubble">${esc(line.text)}</p></div>`;
  }

  function optionsMarkup(talk) {
    const tiles = talk.options || [];
    if (!tiles.length || !g("tradeDealTile")) return "";
    return `<ul class="tr-tiles tt-options" aria-label="Players they asked about">${tiles.map((tile) => g("tradeDealTile")(tile)).join("")}</ul>`;
  }

  function button(label, move, {primary = false, text = false, risky = false, player = "", all = false, disabled = false, scope = "", title = ""} = {}) {
    const cls = text ? "tr-text-button" : `tr-button${primary ? " is-primary" : ""}${risky ? " is-risky" : ""}`;
    return `<button type="button" class="${cls}" data-talk-move="${attr(move)}"${player ? ` data-talk-player="${attr(player)}"` : ""}${all ? " data-talk-all" : ""}${scope ? ` data-talk-scope="${attr(scope)}"` : ""}${title ? ` title="${attr(title)}"` : ""}${disabled ? " disabled" : ""}>${esc(label)}</button>`;
  }

  // Three ways to say no to a team that wants your player, and two to a team selling one; the game remembers each
  // (trade_talks.py). A three-team deal reads as a plain no.
  const UNTOUCHABLE = {scope: "league", title: "No team asks about him until the summer, unless it offers a clear premium."};
  function declineList(talk, moves) {
    const tiles = talk.options || [];
    const opener = talk.stage === "opener";
    const out = [];
    if (talk.kind === "multi") return [button("Not interested", "not_available", {title: "Turn this deal down."})];
    if (talk.kind === "buy") {
      if (talk.origin === "premium") return [button("Not interested", "not_now", {title: "This team stops asking about him for two months."})];
      if (moves.has("not_available")) out.push(button(opener && tiles.length > 1 ? "All untouchable" : "Untouchable", "not_available", {...UNTOUCHABLE, all: opener}));
      if (moves.has("not_now")) out.push(button("Not right now", "not_now", {title: "This team asks again in about two months."}));
      if (moves.has("walk_away")) out.push(button("Offer too low", "walk_away", {title: "You'd trade him, but not for this. This team only comes back with a clearly better offer."}));
      return out;
    }
    if (moves.has("not_available")) out.push(button("Not interested", "not_available", {title: "This team stops offering him to you for two months."}));
    if (moves.has("walk_away")) out.push(talk.origin === "call" ? button("Walk away", "walk_away", {title: "End these talks."})
      : button("Price too high", "walk_away", {title: "You'd take him, but not at this price. This team only comes back with a clearly better one."}));
    return out;
  }
  const declineButtons = (talk, moves) => `<span class="tt-decline">${declineList(talk, moves).join("")}</span>`;

  function movesMarkup(talk) {
    const moves = new Set(talk.moves || []);
    const buy = talk.kind === "buy";
    const multi = talk.kind === "multi";
    const out = [];
    if (talk.stage === "opener") {
      const tiles = talk.options || [];
      if (buy && talk.origin !== "premium") tiles.forEach((tile) => out.push(button(tiles.length > 1 ? `Ask about ${lastName(tile)}` : "Hear their offer", "ask_about", {primary: tiles.length === 1, player: tile.id})));
      else out.push(button(multi ? "Hear the terms" : buy ? "Hear the offer" : "Hear the price", "ask_about", {primary: true, player: talk.subject_id || tiles[0]?.id || ""}));
      if (moves.has("best_offer") && talk.origin !== "premium") out.push(button("Skip to their best offer", "best_offer", {title: "They name their final offer straight away, with no haggling up to it."}));
      out.unshift(declineButtons(talk, moves));
    } else if (talk.stage === "build") {
      if (moves.has("walk_away")) out.push(button("Hang up", "walk_away", {text: true}));
      if (moves.has("ask_about")) out.push(button("Hear the price", "ask_about", {player: talk.subject_id || ""}));
      if (moves.has("make_offer")) out.push(builderButton("Make an offer", true));
    } else if (talk.stage === "offer") {
      const legal = (talk.current?.legality?.status || "legal") === "legal";
      out.unshift(declineButtons(talk, moves));
      if (moves.has("ask_more")) {
        if (talk.final) out.push(button("Press for more", "ask_more", {risky: true, title: "They've called this their best. Pressing can end the talks and costs your standing with GMs."}));
        else out.push(button(buy || multi ? "Ask for more" : "Ask for a lower price", "ask_more"));
      }
      // TRADE-ANYTHING-ELSE: name the pieces you don't want; they look for something else of the same value.
      if (moves.has("anything_else")) out.push(`<button type="button" class="tr-button${talk.final ? " is-risky" : ""}" data-talk-else title="${attr(talk.final ? "They've called this their best. Asking again can end the talks and costs your standing with GMs." : "Say what you don't want; they look for something else of about the same value.")}">Anything else?</button>`);
      if (moves.has("make_offer")) out.push(builderButton(talk.table === "agreed" ? "Change offer" : "Counter"));
      if (moves.has("accept")) out.push(button("Accept trade", "accept", {primary: true, disabled: !legal}));
    }
    return out.length ? `<div class="tt-moves tt-main">${out.join("")}</div>` : "";
  }

  function packageMarkup(talk) {
    const current = talk.current;
    if (talk.stage !== "offer" || !current?.proposal) return "";
    const receipts = g("tradeReceipts") ? g("tradeReceipts")(current.proposal) : [];
    const pkg = g("incomingOfferPackage") ? g("incomingOfferPackage")(receipts) : "";
    const warnings = globalThis.ContractTalks?.warningsMarkup?.(current.promise_warnings) || "";
    const insights = g("tradeCandidateInsights") ? g("tradeCandidateInsights")(current, current.proposal.id || "talk") : "";
    return `${pkg}${warnings}${insights ? `<div class="tt-insights">${insights}</div>` : ""}`;
  }

  function chip(talk) {
    if (talk.stage === "offer" && talk.table === "agreed") return `<span class="tt-chip is-agreed">Deal agreed</span>`;
    // TALKS-CALLBACK: its call back since your last move, and a talk it is thinking over.
    if (talk.called_back) return `<span class="tt-chip is-callback">Called back${talk.called_back && g("shortDate") ? ` · ${esc(g("shortDate")(talk.called_back))}` : ""}</span>`;
    if (talk.thinking) return `<span class="tt-chip">Thinking it over</span>`;
    if (talk.stage === "offer" && talk.final) {
      const when = talk.respond_by && g("shortDate") ? ` · by ${g("shortDate")(talk.respond_by)}` : "";
      return `<span class="tt-chip is-final">Final offer${esc(when)}</span>`;
    }
    if (talk.origin === "premium") return `<span class="tt-chip is-premium">Premium offer</span>`;
    if (talk.origin === "call") return `<span class="tt-chip is-call">Your call</span>`;
    if (talk.origin === "shopping") {
      const when = talk.decide_by && g("shortDate") ? ` · decides ${g("shortDate")(talk.decide_by)}` : "";
      return `<span class="tt-chip">Taking offers${esc(when)}</span>`;
    }
    // Rival numbers stay vague: no count of the asks left, only a hint when the next answer is its best.
    if (talk.stage === "offer" && Number(talk.asks_left) === 1) return `<span class="tt-chip">Near its best</span>`;
    return "";
  }

  function builderButton(label, primary = false) {
    return `<button type="button" class="tr-button${primary ? " is-primary" : ""}" data-talk-build>${esc(label)}</button>`;
  }

  function cardMarkup(offer, index) {
    const talk = offer.talk || {};
    const team = talk.partner_abbrev || "";
    return `<article class="incoming-offer trade-talk is-${attr(talk.stage)}${talk.origin === "call" ? " is-call" : ""}" data-talk-index="${index}" data-talk-id="${attr(offer.proposal?.id || offer.id || "")}">
      <header class="incoming-offer-heading"><div>${logo(team)}<strong>${esc(team)}</strong></div>${chip(talk)}</header>
      ${threadMarkup(talk, team)}
      ${talk.stage === "opener" && talk.kind !== "multi" ? optionsMarkup(talk) : ""}
      ${packageMarkup(talk)}
      ${movesMarkup(talk)}
    </article>`;
  }

  function wire(root, offers) {
    root.querySelectorAll(".trade-talk [data-talk-move]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest("[data-talk-index]");
        const offer = offers[Number(card?.dataset.talkIndex)];
        send(offer, btn.dataset.talkMove, {player_id: btn.dataset.talkPlayer || undefined, all: btn.hasAttribute("data-talk-all") || undefined, scope: btn.dataset.talkScope || undefined})
          .catch((error) => g("showToast")?.(error.message || "Could not reach that team.", true));
      });
    });
    root.querySelectorAll(".trade-talk [data-talk-else]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest("[data-talk-index]");
        openElse(card, offers[Number(card?.dataset.talkIndex)]);
      });
    });
    root.querySelectorAll(".trade-talk [data-talk-build]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest("[data-talk-index]");
        openBuilder(card, offers[Number(card?.dataset.talkIndex)]).catch((error) => g("showToast")?.(error.message || "Could not load the rosters.", true));
      });
    });
    root.querySelectorAll("[data-off-market-back]").forEach((btn) => {
      btn.addEventListener("click", () => putBack(btn.dataset.offMarketBack).catch((error) => g("showToast")?.(error.message || "Could not update.", true)));
    });
  }

  // "Close, but do you have anything else?" (TRADE-ANYTHING-ELSE): the pieces coming to you as toggle tiles in place
  // of the moves; the ones you switch on are what you don't want.
  function openElse(card, offer) {
    const talk = offer?.talk || {};
    const proposal = talk.current?.proposal;
    if (!card || !proposal || card.querySelector(".tr-unwanted") || !g("unwantedPickerMarkup")) return;
    const incoming = proposal.from_team_id === talk.partner_id ? proposal.from_assets || [] : proposal.to_assets || [];
    const main = card.querySelector(".tt-main");
    main?.setAttribute("hidden", "");
    card.insertAdjacentHTML("beforeend", g("unwantedPickerMarkup")(incoming));
    const picker = card.querySelector(".tr-unwanted");
    const close = () => { picker?.remove(); main?.removeAttribute("hidden"); };
    g("wireUnwantedPicker")(picker, (unwanted) => {
      picker.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      send(offer, "anything_else", {unwanted})
        .catch((error) => { g("showToast")?.(error.message || "Could not reach that team.", true); close(); });
    }, close);
  }

  // Your players off the market league-wide, above the offer cards; each can be put back.
  function offMarketMarkup(list) {
    const rows = list || state.data?.dashboardOffers?.off_market || state.data?.offers?.off_market || [];
    if (!rows.length) return "";
    return `<div class="tt-off-market"><span class="tt-off-label">Off the market</span>${rows.map((row) => `<span class="tt-off-player">${esc(row.name)}<button type="button" class="tr-text-button" data-off-market-back="${attr(row.player_id)}">Put back</button></span>`).join("")}</div>`;
  }

  async function putBack(playerId) {
    if (busy || !playerId) return;
    busy = true;
    let result;
    try {
      result = await action("trade_off_market", {...savePayload(), player_id: playerId});
    } finally {
      busy = false;
    }
    g("showToast")?.("Back on the market");
    showInbox(result.offers || {offer_count: 0, offers: []});
  }

  async function send(offer, move, extra = {}) {
    if (!offer || busy) return;
    const talk = offer.talk || {};
    if (move === "accept" && talk.current?.promise_warnings?.length && g("askConfirm")) {
      const ok = await g("askConfirm")(globalThis.ContractTalks?.breakLine?.(talk.current.promise_warnings) || "This breaks a promise you made.", {confirmLabel: "Make the trade"});
      if (!ok) return;
    }
    busy = true;
    document.querySelectorAll(".trade-talk [data-talk-move]").forEach((b) => { b.disabled = true; });
    const currentSave = state.currentSave;
    let result;
    try {
      result = await action("trade_talk", {...savePayload(), proposal_id: offer.proposal?.id || offer.id, move, ...extra});
    } finally {
      busy = false;
    }
    if (state.currentSave !== currentSave) return;
    if (move === "accept") {
      if (result.status === "applied") {
        g("showToast")?.("Trade completed");
        g("tradeResponseEffect")?.("accepted");
        globalThis.ContractTalks?.afterTrade?.(result);
        if (g("refreshHome")) await g("refreshHome")();
      } else if (result.status === "changed") {
        g("showToast")?.("That deal is off the table.", true);
      } else {
        g("showToast")?.(result.result?.notes || "Trade not completed.", true);
      }
    } else if (result.status === "over") {
      const last = [...(result.talk?.thread || [])].reverse().find((line) => line.who === "them");
      g("showToast")?.(last ? `${talk.partner_abbrev || "They"}: ${last.text}` : "Talks ended", result.talk?.outcome === "they_walked");
    }
    showInbox(result.offers || {offer_count: 0, offers: []});
  }

  function showInbox(remaining) {
    const offers = remaining.offers || [];
    const count = Number(remaining.offer_count ?? offers.length);
    state.data.offers = remaining;
    state.data.dashboardOffers = remaining;
    for (const counts of [state.home?.save?.pending_counts, state.home?.pending?.pending_counts]) {
      if (counts) counts.user_trade_offers = count;
    }
    globalThis.CardBoard?.updateOfferCount(count);
    if (state.modal?.kind === "tradeOffers") {
      const shell = els.modalRoot?.querySelector(".modal-shell");
      const scrollTop = shell?.scrollTop || 0;
      state.modal.offers = offers;
      state.modal.body = g("tradeOffersModalBody") ? g("tradeOffersModalBody")(offers) : "";
      (g("redrawTradeOffers") || g("renderModal"))?.();
      const after = els.modalRoot?.querySelector(".modal-shell");
      if (after) after.scrollTop = scrollTop;
    } else if (state.view === "offers") {
      g("renderOffers")?.();
    }
  }

  // ---------------------------------------------------------------- your own package (TALKS-YOU-CALL)
  const MAX_SIDE = 5;
  const assetCache = new Map();

  async function teamAssets(team) {
    const key = `${state.currentSave}|${state.home?.save?.current_date || ""}|${team}`;
    if (!assetCache.has(key)) assetCache.set(key, action("team_assets", {...savePayload(), team}).catch((error) => { assetCache.delete(key); throw error; }));
    return assetCache.get(key);
  }

  function chipMarkup(asset, {on = false, locked = false} = {}) {
    const id = asset.id || asset.value || "";
    const kind = asset.kind || "player";
    if (kind === "player") {
      const face = g("playerHeadshotMarkup") ? g("playerHeadshotMarkup")(asset, "tt-chip-face") : "";
      const salary = String(asset.contract || "").split(",")[0].split(" ×")[0];
      const sub = [asset.position, asset.age != null ? asset.age : "", salary].filter((v) => v !== "" && v != null).join(" · ");
      return `<button type="button" class="tt-pick${on ? " is-on" : ""}${locked ? " is-locked" : ""}" data-pick-kind="player" data-pick-id="${attr(id)}" aria-pressed="${on}"${locked ? ' aria-disabled="true" tabindex="-1" title="The player these talks are about"' : ""}><span class="tt-pick-face">${face}</span><span class="tt-pick-text"><strong>${esc(asset.name || asset.label || id)}</strong><small>${esc(sub)}</small></span></button>`;
    }
    const text = g("tradePickText") ? g("tradePickText")(asset) : {short: asset.label || id, note: ""};
    return `<button type="button" class="tt-pick is-draft${on ? " is-on" : ""}" data-pick-kind="${attr(kind)}" data-pick-id="${attr(id)}" aria-pressed="${on}"><span class="tt-pick-text"><strong>${esc(text.short)}</strong>${text.note ? `<small>${esc(text.note)}</small>` : ""}</span></button>`;
  }

  function sideMarkup(title, team, assets, chosen, lockedId, open) {
    const players = (assets.players || []).filter((a) => !a._inactive);
    const picks = assets.picks || [];
    const locked = players.find((a) => String(a.id) === String(lockedId));
    const rest = players.filter((a) => a !== locked);
    const chips = [...rest.map((a) => chipMarkup(a, {on: chosen.has(String(a.id))})), ...picks.map((a) => chipMarkup(a, {on: chosen.has(String(a.id))}))].join("");
    const lockedChip = locked ? chipMarkup(locked, {on: true, locked: true}) : "";
    const count = [...chosen].length;
    const list = `<div class="tt-picks">${chips}</div>`;
    return `<section class="tt-side" data-side-team="${attr(team)}"><header>${logo(team)}<strong>${esc(title)}</strong></header>
      ${lockedChip ? `<div class="tt-picks tt-locked">${lockedChip}</div>` : ""}
      ${open ? list : `<details class="tt-more"${count ? " open" : ""}><summary>Add more</summary>${list}</details>`}</section>`;
  }

  function splitPackage(talk, proposal, userId) {
    const send = new Set(), receive = new Set();
    if (!proposal) return {send, receive};
    const sides = [[proposal.from_team_id, proposal.from_assets], [proposal.to_team_id, proposal.to_assets]];
    for (const [team, assets] of sides) for (const asset of assets || []) {
      const id = String(asset.id || asset.value || "");
      if (!id || id === String(talk.chosen || talk.subject_id)) continue;
      (team === userId ? send : receive).add(id);
    }
    return {send, receive};
  }

  async function openBuilder(card, offer) {
    if (!card || !offer) return;
    const talk = offer.talk || {};
    const proposal = offer.proposal || {};
    const userId = proposal.from_team_id === talk.partner_id ? proposal.to_team_id : proposal.from_team_id;
    const you = g("userTeam") ? g("userTeam")() : "";
    const them = talk.partner_abbrev || "";
    card.classList.add("is-building");
    const [mine, theirs] = await Promise.all([teamAssets(you), teamAssets(them)]);
    const draft = splitPackage(talk, talk.current?.proposal, userId);
    const subject = String(talk.chosen || talk.subject_id || "");
    const buy = talk.kind === "buy";
    // The side that pays is open; the side of the player the talk is about shows him locked, with "Add more".
    const markup = `<div class="tt-builder">
      ${sideMarkup("You send", you, mine, draft.send, buy ? subject : "", !buy)}
      ${sideMarkup(`${them} sends`, them, theirs, draft.receive, buy ? "" : subject, buy)}
      <div class="tt-moves"><button type="button" class="tr-text-button" data-build-cancel>Cancel</button><button type="button" class="tr-button is-primary" data-build-send>Send offer</button></div></div>`;
    card.querySelector(".tt-builder")?.remove();
    card.querySelector(".tt-main")?.setAttribute("hidden", "");
    card.insertAdjacentHTML("beforeend", markup);
    const builder = card.querySelector(".tt-builder");
    builder.querySelectorAll(".tt-pick:not(.is-locked)").forEach((chip) => {
      chip.addEventListener("click", () => {
        const set = chip.closest(".tt-side")?.dataset.sideTeam === you ? draft.send : draft.receive;
        const id = chip.dataset.pickId;
        if (set.has(id)) set.delete(id);
        else if (set.size + (chip.closest(".tt-side")?.querySelector(".is-locked") ? 1 : 0) >= MAX_SIDE) return g("showToast")?.(`At most ${MAX_SIDE} pieces a side.`, true);
        else set.add(id);
        chip.classList.toggle("is-on", set.has(id));
        chip.setAttribute("aria-pressed", String(set.has(id)));
      });
    });
    builder.querySelector("[data-build-cancel]")?.addEventListener("click", () => {
      builder.remove();
      card.classList.remove("is-building");
      card.querySelector(".tt-main")?.removeAttribute("hidden");
    });
    builder.querySelector("[data-build-send]")?.addEventListener("click", () => {
      const pick = (set) => [...set].map((id) => ({kind: builder.querySelector(`.tt-pick[data-pick-id="${CSS.escape(id)}"]`)?.dataset.pickKind || "player", id}));
      send(offer, "make_offer", {send: pick(draft.send), receive: pick(draft.receive)}).catch((error) => g("showToast")?.(error.message || "Could not reach that team.", true));
    });
  }

  // ---------------------------------------------------------------- calls (TALKS-YOU-CALL)
  function callButton(detail) {
    const team = detail?.team?.abbrev;
    const id = detail?.player_id ?? detail?.id;
    if (!team || !id || detail.is_prospect || !g("userTeam") || team === g("userTeam")()) return "";
    return `<button type="button" class="ui-command tt-call-open" data-trade-call="${attr(id)}" data-trade-call-team="${attr(team)}" title="Call ${attr(team)} about ${attr(detail.name || "him")}">Call ${esc(team)}</button>`;
  }

  function teamCallButton(team) {
    if (!team || !g("userTeam") || team === g("userTeam")()) return "";
    return `<button type="button" class="team-front-office-button tt-call-team" data-trade-call-menu="${attr(team)}" title="Call ${attr(team)} about a player">Call</button>`;
  }

  async function placeCall(playerId, team) {
    if (busy || !playerId) return;
    busy = true;
    let result;
    try {
      result = await action("trade_call", {...savePayload(), player_id: playerId, team});
    } finally {
      busy = false;
    }
    const remaining = result.offers || {offer_count: 0, offers: []};
    state.data.offers = remaining;
    state.data.dashboardOffers = remaining;
    globalThis.CardBoard?.updateOfferCount(Number(remaining.offer_count ?? (remaining.offers || []).length));
    if (result.status === "over") {
      const last = [...(result.talk?.thread || [])].reverse().find((line) => line.who === "them");
      g("showToast")?.(`${team || result.talk?.partner_abbrev || "They"}: ${last?.text || "Not available."}`, true);
      document.querySelectorAll(`.tt-call-menu [data-trade-call="${CSS.escape(playerId)}"]`).forEach((chip) => { chip.disabled = true; });
      return result;
    }
    closeCallMenu();
    if (state.modal?.kind === "tradeOffers") showInbox(remaining);
    else await g("openTradeOffersModal")?.();
    const card = document.querySelector(`.trade-talk[data-talk-id="${CSS.escape(result.proposal_id || "")}"]`);
    card?.scrollIntoView?.({block: "nearest"});
    card?.classList.add("is-fresh");
    return result;
  }

  function closeCallMenu() {
    document.querySelectorAll(".tt-call-menu").forEach((menu) => menu.remove());
  }

  async function openCallMenu(btn) {
    const team = btn.dataset.tradeCallMenu;
    if (document.querySelector(`.tt-call-menu[data-team="${CSS.escape(team)}"]`)) return closeCallMenu();
    closeCallMenu();
    const assets = await teamAssets(team);
    const players = (assets.players || []).slice(0, 18);
    const box = btn.getBoundingClientRect();
    const menu = document.createElement("div");
    menu.className = "tt-call-menu";
    menu.dataset.team = team;
    menu.setAttribute("role", "menu");
    menu.innerHTML = `<header>${logo(team)}<strong>Call ${esc(team)} about</strong></header><div class="tt-picks">${players.map((p) => chipMarkup(p).replace('class="tt-pick', `data-trade-call="${attr(p.id)}" data-trade-call-team="${attr(team)}" class="tt-pick`)).join("")}</div>`;
    menu.style.top = `${Math.round(box.bottom + 6)}px`;
    menu.style.left = `${Math.round(Math.max(8, Math.min(box.left, window.innerWidth - 440)))}px`;
    document.body.appendChild(menu);
  }

  document.addEventListener?.("click", (event) => {
    const call = event.target.closest?.("[data-trade-call]");
    if (call) {
      event.preventDefault();
      placeCall(call.dataset.tradeCall, call.dataset.tradeCallTeam).catch((error) => g("showToast")?.(error.message || "Could not reach that team.", true));
      return;
    }
    const menuButton = event.target.closest?.("[data-trade-call-menu]");
    if (menuButton) {
      event.preventDefault();
      openCallMenu(menuButton).catch((error) => g("showToast")?.(error.message || "Could not load the roster.", true));
      return;
    }
    if (!event.target.closest?.(".tt-call-menu")) closeCallMenu();
  });
  document.addEventListener?.("keydown", (event) => { if (event.key === "Escape") closeCallMenu(); });

  globalThis.TradeTalks = {cardMarkup, wire, send, offMarketMarkup, callButton, teamCallButton, placeCall};
})();
