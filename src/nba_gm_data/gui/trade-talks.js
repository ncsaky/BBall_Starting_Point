/* trade-talks.js: an AI team's offer as a short conversation (TRADE-TALKS; engine in trade_talks.py).

   The offers inbox draws a talk card for every offer that carries `talk` (from user_trade_offers):
     talk = {kind: "buy"|"sell", stage: "opener"|"offer"|"over", partner_abbrev, want, options: [player tiles],
             thread: [{who: "them"|"you", text, date}], current: offer candidate | undefined, final, asks_left,
             respond_by, moves: ["ask_about", "not_available", "best_offer", "accept", "ask_more", "walk_away"]}
   Every button sends one move to the `trade_talk` action; the answer carries the whole inbox again.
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

  function button(label, move, {primary = false, text = false, player = "", all = false, disabled = false} = {}) {
    const cls = text ? "tr-text-button" : `tr-button${primary ? " is-primary" : ""}`;
    return `<button type="button" class="${cls}" data-talk-move="${attr(move)}"${player ? ` data-talk-player="${attr(player)}"` : ""}${all ? " data-talk-all" : ""}${disabled ? " disabled" : ""}>${esc(label)}</button>`;
  }

  function movesMarkup(talk) {
    const moves = new Set(talk.moves || []);
    const buy = talk.kind === "buy";
    const out = [];
    if (talk.stage === "opener") {
      const tiles = talk.options || [];
      if (buy) tiles.forEach((tile) => out.push(button(`Ask about ${lastName(tile)}`, "ask_about", {primary: tiles.length === 1, player: tile.id})));
      else out.push(button("Hear the price", "ask_about", {primary: true, player: tiles[0]?.id || ""}));
      if (moves.has("best_offer")) out.push(button("Send your best offer", "best_offer"));
      if (moves.has("not_available")) out.push(button(buy ? (tiles.length > 1 ? "None are available" : "Not available") : "Not interested", "not_available", {text: true, all: true}));
    } else if (talk.stage === "offer") {
      const legal = (talk.current?.legality?.status || "legal") === "legal";
      if (moves.has("not_available")) out.push(button(buy ? "Not available" : "Not interested", "not_available", {text: true}));
      if (moves.has("walk_away")) out.push(button("Walk away", "walk_away", {text: true}));
      if (moves.has("ask_more")) out.push(button(buy ? "Ask for more" : "Ask for a lower price", "ask_more"));
      if (moves.has("accept")) out.push(button("Accept trade", "accept", {primary: true, disabled: !legal}));
    }
    return out.length ? `<div class="tt-moves">${out.join("")}</div>` : "";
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
    if (talk.stage === "offer" && talk.final) {
      const when = talk.respond_by && g("shortDate") ? ` · by ${g("shortDate")(talk.respond_by)}` : "";
      return `<span class="tt-chip is-final">Final offer${esc(when)}</span>`;
    }
    // Rival numbers stay vague: no count of the asks left, only a hint when the next answer is its best.
    if (talk.stage === "offer" && Number(talk.asks_left) === 1) return `<span class="tt-chip">Near its best</span>`;
    return "";
  }

  function cardMarkup(offer, index) {
    const talk = offer.talk || {};
    const team = talk.partner_abbrev || "";
    return `<article class="incoming-offer trade-talk is-${attr(talk.stage)}" data-talk-index="${index}">
      <header class="incoming-offer-heading"><div>${logo(team)}<strong>${esc(team)}</strong></div>${chip(talk)}</header>
      ${threadMarkup(talk, team)}
      ${talk.stage === "opener" ? optionsMarkup(talk) : ""}
      ${packageMarkup(talk)}
      ${movesMarkup(talk)}
    </article>`;
  }

  function wire(root, offers) {
    root.querySelectorAll(".trade-talk [data-talk-move]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest("[data-talk-index]");
        const offer = offers[Number(card?.dataset.talkIndex)];
        send(offer, btn.dataset.talkMove, {player_id: btn.dataset.talkPlayer || undefined, all: btn.hasAttribute("data-talk-all") || undefined})
          .catch((error) => g("showToast")?.(error.message || "Could not reach that team.", true));
      });
    });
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
      g("showToast")?.(last ? `${talk.partner_abbrev || "They"}: ${last.text}` : "Talks ended");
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
      state.modal.subtitle = `${count} active incoming offer${count === 1 ? "" : "s"}`;
      state.modal.body = g("tradeOffersModalBody") ? g("tradeOffersModalBody")(offers) : "";
      g("renderModal")?.();
      const after = els.modalRoot?.querySelector(".modal-shell");
      if (after) after.scrollTop = scrollTop;
    } else if (state.view === "offers") {
      g("renderOffers")?.();
    }
  }

  globalThis.TradeTalks = {cardMarkup, wire, send};
})();
