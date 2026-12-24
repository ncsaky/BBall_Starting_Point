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
   ANYTHING-ELSE-EVERYWHERE: also on its price for its player (your pieces it asked for) and on three-team deals (one
   team's part at a time, grouped by team: unwantedGroups).

   PASS3-1214: a talk the team has no price for waits for your offer ("build": Make an offer, the other players it named
   when it wants one of yours, and its ways out) instead of ending. A talk the other side ends (it walked out, the deal
   changed) stays in the inbox, closed, with its last words, until you close it or the window. A move that changed
   your standing with that GM says so under its answer (`note` on the line); a trade made says how it left him.

   PASS61-DESK: one negotiation in one place. "Open in Trade Room" on a card (and its Counter / Change offer / Make an
   offer / Edit, and a call you place) opens the conversation in the Trade Room's Builder through TradeOffer.open
   (trade-offer.js): the thread, the first offer and every move beside the deal, which is changed in the tiles and
   sent from there. The inbox keeps its moves; `parts` lends the column the card's own pieces.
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

  const orList = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`);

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
    // PASS6-NEGO: what the GM remembers of your earlier offers, said once at the top of a new offer talk.
    if (line.who === "memo") return `<p class="tt-memo">${esc(line.text)}</p>`;
    const you = line.who === "you";
    // PASS3-1214: what the move did to your standing with that GM, under the answer that came with it.
    const note = line.note ? `<p class="tt-note${you ? " is-you" : ""}">${esc(line.note)}</p>` : "";
    return `<div class="tt-line ${you ? "is-you" : "is-them"}">${you ? "" : `<span class="tt-who">${logo(team) || esc(team)}</span>`}<p class="tt-bubble">${esc(line.text)}</p></div>${note}`;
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
    const priced = talk.stage === "offer";  // PASS3-1214: no price on the table yet (build): a plain way out
    const out = [];
    if (talk.kind === "multi") return [button("Not interested", "not_available", {title: "Turn this deal down."})];
    if (talk.kind === "buy") {
      if (talk.origin === "premium") return [button("Not interested", "not_now", {title: "This team stops asking about him for two months."})];
      // Pass 4: a no about the player on the table leaves the others it named in the talk; "End talks" ends all of it.
      const others = opener ? [] : (talk.others || []);
      const rest = others.length ? ` They'll ask about ${orList(others)} instead.` : "";
      if (moves.has("not_available")) out.push(button(opener && tiles.length > 1 ? "All untouchable" : "Untouchable", "not_available", {...UNTOUCHABLE, all: opener, title: UNTOUCHABLE.title + rest}));
      if (moves.has("not_now")) out.push(button("Not right now", "not_now", {title: `This team asks again in about two months.${rest}`}));
      if (moves.has("walk_away") && priced) out.push(button("Offer too low", "walk_away", {title: `You'd trade him, but not for this. This team only comes back with a clearly better offer.${rest}`}));
      if (moves.has("walk_away") && (!priced || others.length)) out.push(button("End talks", "walk_away", {all: priced, title: priced ? "End these talks, about all of them." : "End these talks. Nothing is remembered."}));
      return out;
    }
    if (moves.has("not_available")) out.push(button("Not interested", "not_available", {title: "This team stops offering him to you for two months."}));
    if (moves.has("walk_away")) out.push(talk.origin === "call" ? button("Walk away", "walk_away", {title: "End these talks."})
      : priced ? button("Price too high", "walk_away", {title: "You'd take him, but not at this price. This team only comes back with a clearly better one."})
        : button("End talks", "walk_away", {title: "End these talks. Nothing is remembered."}));
    return out;
  }
  const declineButtons = (talk, moves) => `<span class="tt-decline">${declineList(talk, moves).join("")}</span>`;

  const ELSE_TITLE = {
    buy: "Say what you don't want; they look for something else of about the same value.",
    sell: "Say what of yours you'd rather keep; they look for something else of about the same value.",
    multi: "Pick pieces of one team's part you don't want; that team looks for something else of about the same value.",
  };

  function movesMarkup(talk) {
    const out = movesList(talk);
    return out.length ? `<div class="tt-moves tt-main">${out.join("")}</div>` : "";
  }

  // The buttons for the moves open now (the card's row, and the Trade Room's column: PASS61-DESK).
  function movesList(talk) {
    const moves = new Set(talk.moves || []);
    const buy = talk.kind === "buy";
    const multi = talk.kind === "multi";
    const out = [];
    if (talk.kind === "offer") {
      // PASS6-NEGO: an offer you made from the Trade Builder: take his yes or his counter, change it, or withdraw.
      const agreed = talk.table === "agreed";
      if (moves.has("walk_away")) out.push(button(talk.stage === "offer" && agreed ? "Withdraw" : "End talks", "walk_away", {text: true, title: "He remembers an offer you withdraw."}));
      if (moves.has("make_offer")) out.push(builderButton(talk.stage === "offer" ? (agreed ? "Change offer" : "Edit") : "Change offer", talk.stage !== "offer"));
      if (moves.has("accept")) out.push(button(agreed ? "Accept trade" : "Accept counter", "accept", {primary: true, disabled: (talk.current?.legality?.status || "legal") !== "legal"}));
      return out;
    }
    if (talk.stage === "opener") {
      const tiles = talk.options || [];
      if (buy && talk.origin !== "premium") tiles.forEach((tile) => out.push(button(tiles.length > 1 ? `Ask about ${lastName(tile)}` : "Hear their offer", "ask_about", {primary: tiles.length === 1, player: tile.id})));
      else out.push(button(multi ? "Hear the terms" : buy ? "Hear the offer" : "Hear the price", "ask_about", {primary: true, player: talk.subject_id || tiles[0]?.id || ""}));
      if (moves.has("best_offer") && talk.origin !== "premium") out.push(button("Skip to their best offer", "best_offer", {title: "They name their final offer straight away, with no haggling up to it."}));
      out.unshift(declineButtons(talk, moves));
    } else if (talk.stage === "build" && talk.origin === "call") {
      if (moves.has("walk_away")) out.push(button("Hang up", "walk_away", {text: true}));
      if (moves.has("ask_about")) out.push(button("Hear the price", "ask_about", {player: talk.subject_id || ""}));
      if (moves.has("make_offer")) out.push(builderButton("Make an offer", true));
    } else if (talk.stage === "build") {
      // PASS3-1214: it has no price of its own for him: your offer, the other players it named, or a way out.
      out.push(declineButtons(talk, moves));
      if (moves.has("ask_about") && buy) (talk.options || []).forEach((tile) => out.push(button(`Ask about ${lastName(tile)}`, "ask_about", {player: tile.id})));
      if (moves.has("make_offer")) out.push(builderButton("Make an offer", true));
    } else if (talk.stage === "over" && talk.closed) {
      out.push(`<button type="button" class="tr-text-button" data-talk-dismiss>Close</button>`);
    } else if (talk.stage === "offer") {
      const legal = (talk.current?.legality?.status || "legal") === "legal";
      out.unshift(declineButtons(talk, moves));
      if (moves.has("ask_more")) {
        if (talk.final) out.push(button("Press for more", "ask_more", {risky: true, title: "They've called this their best. Pressing can end the talks and costs your standing with GMs."}));
        else out.push(button(buy || multi ? "Ask for more" : "Ask for a lower price", "ask_more"));
      }
      // TRADE-ANYTHING-ELSE: name the pieces you don't want; they look for something else of the same value.
      if (moves.has("anything_else")) out.push(`<button type="button" class="tr-button${talk.final ? " is-risky" : ""}" data-talk-else title="${attr(talk.final ? "They've called this their best. Asking again can end the talks and costs your standing with GMs." : ELSE_TITLE[talk.kind] || ELSE_TITLE.buy)}">Anything else?</button>`);
      if (moves.has("make_offer")) out.push(builderButton(talk.table === "agreed" ? "Change offer" : "Counter"));
      if (moves.has("accept")) out.push(button("Accept trade", "accept", {primary: true, disabled: !legal}));
    }
    return out;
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
    // PASS1-1213: a talk that opened already closed (the player is not available) says so; it has no moves.
    if (talk.stage === "over") return `<span class="tt-chip">${talk.outcome === "unavailable" ? "Not available" : "Talks over"}</span>`;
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
    if (talk.kind === "offer") return `<span class="tt-chip is-call">Your offer</span>`;
    if (talk.origin === "shopping") {
      const when = talk.decide_by && g("shortDate") ? ` · decides ${g("shortDate")(talk.decide_by)}` : "";
      return `<span class="tt-chip">Taking offers${esc(when)}</span>`;
    }
    // Rival numbers stay vague: no count of the asks left, only a hint when the next answer is its best.
    if (talk.stage === "offer" && Number(talk.asks_left) === 1) return `<span class="tt-chip">Near its best</span>`;
    return "";
  }

  // TRADE-RESULTS: how this GM feels about dealing with you, shown only when it is more than plain "Good".
  function feelMarkup(standing) {
    if (!standing?.words) return "";
    const tone = String(standing.words).toLowerCase().replace(/[^a-z]+/g, "-");
    const why = (standing.why || []).join("\n");
    return `<span class="tt-feel is-${attr(tone)}"${why ? ` title="${attr(why)}"` : ""}><i aria-hidden="true"></i>${esc(standing.words)}</span>`;
  }

  function builderButton(label, primary = false) {
    return `<button type="button" class="tr-button${primary ? " is-primary" : ""}" data-talk-build>${esc(label)}</button>`;
  }

  function cardMarkup(offer, index) {
    const talk = offer.talk || {};
    const team = talk.partner_abbrev || "";
    // PASS3-1214: a closed card is "is-ended", not "is-over" (glass-clear.css turns any .is-over in a pop-up red).
    return `<article class="incoming-offer trade-talk is-${attr(talk.stage === "over" ? "ended" : talk.stage)}${talk.origin === "call" ? " is-call" : ""}" data-talk-index="${index}" data-talk-id="${attr(offer.proposal?.id || offer.id || "")}">
      <header class="incoming-offer-heading"><div>${logo(team)}<strong>${esc(team)}</strong>${feelMarkup(talk.standing)}</div><span class="tt-head-end">${chip(talk)}${talk.stage === "over" ? "" : `<button type="button" class="tr-text-button tt-open" data-talk-open title="The conversation beside the deal, to change and answer there">Open in Trade Room</button>`}</span></header>
      ${threadMarkup(talk, team)}
      ${(talk.stage === "opener" && talk.kind !== "multi") || (talk.stage === "build" && talk.origin !== "call") ? optionsMarkup(talk) : ""}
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
    // PASS61-DESK: Counter, Change offer, Make an offer and "Open in Trade Room" all open the conversation in the
    // Trade Room, beside the deal (trade-offer.js).
    root.querySelectorAll(".trade-talk [data-talk-build], .trade-talk [data-talk-open]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest("[data-talk-index]");
        openInBuilder(offers[Number(card?.dataset.talkIndex)]).catch((error) => g("showToast")?.(error.message || "Could not load the rosters.", true));
      });
    });
    root.querySelectorAll(".trade-talk [data-talk-dismiss]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closedCards.delete(String(btn.closest("[data-talk-id]")?.dataset.talkId || ""));
        showInbox(state.data.dashboardOffers || state.data.offers || {offer_count: 0, offers: []});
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
    // Buying its player you rule out pieces of yours; in a three-team deal, pieces of one team's part. The player the
    // talk is about stays out (ANYTHING-ELSE-EVERYWHERE).
    const groups = g("unwantedGroups") ? g("unwantedGroups")(proposal, {buying: talk.kind === "sell", locked: [talk.chosen || talk.subject_id]}) : [];
    if (!groups.length) return;
    const main = card.querySelector(".tt-main");
    main?.setAttribute("hidden", "");
    card.insertAdjacentHTML("beforeend", g("unwantedPickerMarkup")(groups));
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

  // Close an ended talk that stayed in the list to be read.
  function dismiss(id) {
    closedCards.delete(String(id));
    if (state.modal?.offers) state.modal.offers = state.modal.offers.filter((item) => String(item.proposal?.id || item.id || "") !== String(id));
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
    // PASS1-1213: the offer no longer applies (the player was traded away, a piece moved, the team took him off the
    // table): the game says why, and the inbox it sends back no longer holds a closed offer. Never "Trade completed".
    if (result.status === "unavailable" || result.status === "not_found") {
      g("showToast")?.(result.reason || "That offer is no longer open.", true);
      showInbox(result.offers || {offer_count: 0, offers: []});
      return result;
    }
    if (move === "accept") {
      if (result.status === "applied") {
        globalThis.Smooth?.leagueChanged?.();
        // PASS61-STALE: and the talks it closed (a piece of their deal just moved), said instead of vanishing.
        g("showToast")?.(["Trade completed.", result.standing_note, ...(result.closed_offers || [])].filter(Boolean).join(" "));
        g("tradeResponseEffect")?.("accepted");
        globalThis.ContractTalks?.afterTrade?.(result);
        // PASS61-STALE: the list as it is now goes up at once (it waited for Home's refresh, about ten seconds on a big
        // save, showing the old cards with live buttons), each talk this trade closed kept in place, closed, with why.
        keepOvertaken(offer, result);
        showInbox(result.offers || {offer_count: 0, offers: []});
        if (g("refreshHome")) await g("refreshHome")();
      } else if (result.status === "changed") {
        if (!keepClosed(offer, result.talk)) g("showToast")?.("That deal is off the table.", true);
      } else {
        g("showToast")?.(result.result?.notes || "Trade not completed.", true);
      }
    } else if (result.status === "over" && !keepClosed(offer, result.talk)) {
      const last = [...(result.talk?.thread || [])].reverse().find((line) => line.who === "them");
      const note = (result.talk?.thread || []).at(-1)?.note;
      g("showToast")?.(last ? `${talk.partner_abbrev || "They"}: ${last.text}${note ? ` ${note}` : ""}` : "Talks ended", result.talk?.outcome === "they_walked");
    }
    showInbox(result.offers || {offer_count: 0, offers: []});
    return result;
  }

  // PASS3-1214: a talk the other side ended (it walked out over pressing, the deal on the table changed) stays where it
  // was in the open inbox, closed, so its last words and what it cost you are read in the conversation, not in a toast
  // that replaces the card. It goes when you close it or the window (a new window is a new modal: the list resets).
  // Talks you end yourself leave at once, as before.
  const THEIR_ENDINGS = new Set(["they_walked", "changed", "they_moved_on", "no_deal"]);
  const closedCards = new Map();
  let closedFor = null;

  // The list is on screen: the offers window, or the Trade Room's Offers tab (trade-desk.js).
  const listOpen = () => state.modal?.kind === "tradeOffers" || Boolean(globalThis.TradeDesk?.inbox?.());

  function keepClosed(offer, ended) {
    const id = String(offer?.proposal?.id || offer?.id || "");
    if (!id || !ended || !THEIR_ENDINGS.has(ended.outcome) || !listOpen()) return false;
    if (closedFor !== state.modal) closedCards.clear();
    closedFor = state.modal;
    const index = (state.modal.offers || []).findIndex((item) => String(item.proposal?.id || item.id || "") === id);
    const view = {...(offer.talk || {}), thread: ended.thread || offer.talk?.thread || [], stage: "over", outcome: ended.outcome,
      moves: [], options: [], current: undefined, closed: true};
    closedCards.set(id, {index: index < 0 ? 0 : index, offer: {id, proposal: {id}, talk: view}});
    return true;
  }

  // PASS61-STALE: a talk a move elsewhere ended (a piece of its deal was traded, released or used) stays where it was in
  // the open list, closed, with the reason as its last line (trade-fresh.js), like a talk the other side ended.
  function closeInPlace(offer, reason) {
    const id = String(offer?.proposal?.id || offer?.id || "");
    if (!id || !listOpen() || !offer.talk) return false;
    const thread = [...(offer.talk.thread || [])];
    if (reason) thread.push({who: "memo", text: reason});
    return keepClosed(offer, {outcome: "changed", thread});
  }

  // The other talks in the open list that a trade you just made closed (their deal used a piece it moved): each stays
  // where it was, closed, its last line the game's reason ("ATL talks closed: their deal used 2037 R1 IND.").
  function keepOvertaken(accepted, result) {
    globalThis.TradeDesk?.accepted?.(accepted);
    if (!listOpen()) return;
    const done = String(accepted?.proposal?.id || accepted?.id || "");
    const open = new Set(((result.offers || {}).offers || []).map((item) => String(item.proposal?.id || item.id || "")));
    const lines = (result.closed_offers || []).filter(Boolean);
    // Places are counted without the talk just accepted (it leaves the list).
    state.modal.offers = (state.modal.offers || []).filter((item) => String(item.proposal?.id || item.id || "") !== done);
    for (const other of state.modal.offers) {
      const id = String(other.proposal?.id || other.id || "");
      if (!id || id === done || open.has(id) || other.talk?.closed || !other.talk) continue;
      const team = other.talk.partner_abbrev || "";
      closeInPlace(other, lines.find((line) => team && line.startsWith(`${team} `)) || "This talk has ended: a piece of its deal just moved.");
    }
  }

  function withClosed(offers) {
    if (closedFor !== state.modal || !closedCards.size) {
      if (closedFor !== state.modal) { closedCards.clear(); closedFor = null; }
      return offers;
    }
    const out = offers.filter((item) => !closedCards.has(String(item.proposal?.id || item.id || "")));
    [...closedCards.values()].sort((a, b) => a.index - b.index).forEach(({index, offer}) => out.splice(Math.min(index, out.length), 0, offer));
    return out;
  }

  // The offers window brought back by Back: the same window, with today's offers in it.
  function freshenInbox(modal) {
    const source = state.data.dashboardOffers || state.data.offers;
    if (!source || !g("tradeOffersModalBody")) return;
    modal.offers = withClosed(source.offers || []);
    modal.body = g("tradeOffersModalBody")(modal.offers);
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
    if (globalThis.TradeDesk?.inbox?.()) {
      state.modal.offers = withClosed(offers);
      g("renderTradeRoom")?.();
    } else if (state.modal?.kind === "tradeOffers") {
      const shell = els.modalRoot?.querySelector(".modal-shell");
      const scrollTop = shell?.scrollTop || 0;
      const shown = withClosed(offers);
      state.modal.offers = shown;
      state.modal.body = g("tradeOffersModalBody") ? g("tradeOffersModalBody")(shown) : "";
      (g("redrawTradeOffers") || g("renderModal"))?.();
      const after = els.modalRoot?.querySelector(".modal-shell");
      if (after) after.scrollTop = scrollTop;
    } else if (state.view === "offers") {
      g("renderOffers")?.();
    }
  }

  // ---------------------------------------------------------------- the Trade Room (PASS61-DESK)
  // Counter, Change offer, Make an offer and "Open in Trade Room" open the conversation in the Trade Room's Builder:
  // the deal on the table in the tiles, both teams' full lists and no cap on pieces a side (UI notes Dec 11), the thread
  // and the moves beside it. Pass 6's round trip (a counter mode in the Builder, then back to this inbox for the answer)
  // is gone: the answer comes back in the same place.
  async function openInBuilder(offer) {
    if (!offer) return false;
    const opened = await globalThis.TradeOffer?.open?.(offer);
    if (!opened && state.modal?.kind !== "tradeRoom") g("showToast")?.("That conversation could not be opened.", true);
    return opened;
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
      g("showToast")?.(`${team || result.talk?.partner_abbrev || "They"}: ${last?.text || "Not available."}${last?.note ? ` ${last.note}` : ""}`, true);
      document.querySelectorAll(`.tt-call-menu [data-trade-call="${CSS.escape(playerId)}"]`).forEach((chip) => { chip.disabled = true; });
      return result;
    }
    closeCallMenu();
    // PASS61-DESK: the call opens in the Trade Room, its answer beside the deal; the inbox when that can't be.
    if (result.proposal_id && await globalThis.TradeOffer?.open?.(String(result.proposal_id))) return result;
    if (listOpen()) showInbox(remaining);
    else await g("openTradeOffersModal")?.();
    const card = document.querySelector(`.trade-talk[data-talk-id="${CSS.escape(result.proposal_id || "")}"]`);
    card?.scrollIntoView?.({block: "nearest"});
    card?.classList.add("is-fresh");
    return result;
  }

  function closeCallMenu() {
    document.querySelectorAll(".tt-call-menu").forEach((menu) => menu.remove());
  }

  // A player in the team page's Call menu (the chip the old in-card builder drew). PASS61 review: the menu still called
  // that builder's helpers after a clean-up removed them, so it never opened.
  function callChip(player, team) {
    const face = g("playerHeadshotMarkup") ? g("playerHeadshotMarkup")(player, "tt-chip-face") : "";
    const salary = String(player.contract || "").split(",")[0].split(" ×")[0];
    const sub = [player.position, player.age != null ? player.age : "", salary].filter((v) => v !== "" && v != null).join(" · ");
    return `<button type="button" class="tt-pick" role="menuitem" data-trade-call="${attr(player.id)}" data-trade-call-team="${attr(team)}"><span class="tt-pick-face">${face}</span><span class="tt-pick-text"><strong>${esc(player.name || player.id)}</strong><small>${esc(sub)}</small></span></button>`;
  }

  async function openCallMenu(btn) {
    const team = btn.dataset.tradeCallMenu;
    if (document.querySelector(`.tt-call-menu[data-team="${CSS.escape(team)}"]`)) return closeCallMenu();
    closeCallMenu();
    // The Trade Room's own read of a team's list (kept while nothing in the league changes).
    const load = g("tradeAssetsFor") || ((name) => g("action")("team_assets", {...(g("savePayload")?.() || {}), team: name}));
    const assets = await load(team);
    const players = (assets?.players || []).filter((p) => !p._inactive).slice(0, 18);
    const box = btn.getBoundingClientRect();
    const menu = document.createElement("div");
    menu.className = "tt-call-menu";
    menu.dataset.team = team;
    menu.setAttribute("role", "menu");
    menu.innerHTML = `<header>${logo(team)}<strong>Call ${esc(team)} about</strong></header><div class="tt-picks">${players.map((p) => callChip(p, team)).join("")}</div>`;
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

  // The card's own pieces, for the conversation in the Trade Room (trade-offer.js panel).
  const parts = {logo, chip, feelMarkup, lineMarkup, movesList, declineList};

  globalThis.TradeTalks = {cardMarkup, wire, send, showInbox, freshenInbox, offMarketMarkup, callButton, teamCallButton, placeCall, openInBuilder, parts, closeInPlace, putBack, dismiss};
})();
