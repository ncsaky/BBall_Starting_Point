/* trade-offer.js: "Make offer" in the Trade Builder and the answer it gets (PASS6-NEGO; engine in trade_offers.py).

   Two buttons on the deal page. "Check" is private: the assistant GM's read of the deal (Would likely accept, Close,
   They'd want more, Well short, Not interested), the trade rules and every money fact, and nothing is sent or
   remembered. "Make offer" is real: the deal goes to that GM inside the talks (action make_trade_offer), he answers
   with his own check (a deal, his counter, or no), it counts against his patience and he remembers it. His answer is
   drawn here in place of the read and is in the Offers inbox as "Your offer" talks; accepting runs through the
   talks' accept path (trade_talk, move accept).

   state.tradeOffer = {partner, key, proposalId, talk}: the answer to the offer made from this exact deal (key: the
   Builder request it was sent from). Changing the deal shows the read and Make offer again; the next offer goes into
   the same talks, replacing what was on the table.
*/
(function () {
  const g = (name) => (typeof globalThis[name] === "function" ? globalThis[name] : null);
  const esc = (v) => (g("escapeHtml") ? g("escapeHtml")(String(v ?? "")) : String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const SHOWN_LINES = 3;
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

  function current(key) {
    const offer = state.tradeOffer;
    return offer && offer.partner === state.tradePartner && offer.key === key ? offer : null;
  }

  function line(row, team) {
    if (row.who === "memo") return `<p class="tr-offer-memo">${esc(row.text)}</p>`;
    const you = row.who === "you";
    return `<div class="tt-line ${you ? "is-you" : "is-them"}">${you ? "" : `<span class="tt-who">${esc(team)}</span>`}<p class="tt-bubble">${esc(row.text)}</p></div>`;
  }

  function toneOf(talk) {
    if (talk.stage === "over") return "blocked";
    if (talk.stage === "offer") return talk.table === "agreed" ? "yes" : "counter";
    return "no";
  }

  function wordOf(talk) {
    if (talk.stage === "over") return "Talks over";
    if (talk.stage === "offer") return talk.table === "agreed" ? "Deal agreed" : "Counteroffer";
    return "Turned down";
  }

  // His answer in place of the read: the last lines of the talk and what you can do next.
  function panel(offer) {
    const talk = offer.talk || {};
    const team = talk.partner_abbrev || offer.partner || "";
    const lines = (talk.thread || []).slice(-SHOWN_LINES);
    const moves = new Set(talk.moves || []);
    const buttons = [];
    if (talk.stage === "offer" && talk.table === "agreed") {
      buttons.push(`<button type="button" class="tr-text-button" data-offer-move="walk_away">Withdraw</button>`);
      if (moves.has("accept")) buttons.push(`<button type="button" class="tr-button is-primary trade-execute-button" data-offer-move="accept">Accept trade</button>`);
    } else if (talk.stage === "offer") {
      buttons.push(`<button type="button" class="tr-text-button" data-offer-move="walk_away">End talks</button>`);
      if (talk.current?.proposal) buttons.push(`<button type="button" class="tr-text-button" data-offer-edit>Edit</button>`);
      if (moves.has("accept")) buttons.push(`<button type="button" class="tr-button is-primary trade-execute-button" data-offer-move="accept">Accept counter</button>`);
    } else if (talk.stage === "build") {
      buttons.push(`<button type="button" class="tr-text-button" data-offer-move="walk_away">End talks</button>`);
    } else {
      buttons.push(`<button type="button" class="tr-text-button" data-offer-clear>OK</button>`);
    }
    const counter = talk.stage === "offer" && talk.table !== "agreed" && talk.current?.proposal ? counterPackage(talk.current.proposal) : "";
    return `<div class="trade-evaluation-board tr-answer tr-offer is-${toneOf(talk)}" aria-live="polite">
      <strong class="tr-answer-word">${esc(wordOf(talk))}</strong>
      <div class="tt-thread tr-offer-thread">${lines.map((row) => line(row, team)).join("")}</div>
      ${counter}
      <div class="tr-offer-actions">${buttons.join("")}</div>
    </div>`;
  }

  function counterPackage(proposal) {
    const names = (assets) => (assets || []).map((asset) => esc(asset.label || asset.name || asset.id)).join(", ") || "nothing";
    const label = g("teamLabel") || ((v) => v);
    return `<details class="tr-details"><summary>Their package</summary><div class="tr-counter-package"><div>${esc(label(proposal.from_team_id))} sends: ${names(proposal.from_assets)}</div><div>${esc(label(proposal.to_team_id))} sends: ${names(proposal.to_assets)}</div></div></details>`;
  }

  // The Builder's request for the deal on screen (two teams, or every team's legs): what Check and Make offer send.
  function request() {
    return g("builtTradeRequest") ? g("builtTradeRequest")() : null;
  }

  async function make() {
    const ask = request();
    if (!ask || busy) return;
    const key = JSON.stringify(ask);
    const save = state.currentSave, partner = state.tradePartner;
    busy = true;
    document.querySelectorAll("[data-make-offer]").forEach((b) => { b.disabled = true; });
    let result;
    try {
      result = await action("make_trade_offer", {...savePayload(), ...ask, final_offer: Boolean(state.tradeFinalOffer) || undefined, seed: 7});
    } catch (error) {
      document.querySelectorAll("[data-make-offer]").forEach((b) => { b.disabled = false; });
      throw error;
    } finally {
      busy = false;
    }
    if (save !== state.currentSave || partner !== state.tradePartner) return;
    if (result.status === "illegal") {
      g("showToast")?.(result.answer || "That deal can't go through.", true);
      g("renderTradeRoom")?.();
      return;
    }
    if (result.offers) globalThis.TradeTalks?.showInbox?.(result.offers);
    state.tradeOffer = {partner, key, proposalId: result.proposal_id, talk: result.talk || {}};
    state.tradeVerdictFresh = true;
    g("renderTradeRoom")?.();
  }

  async function move(name) {
    const offer = state.tradeOffer;
    if (!offer || busy) return;
    const talk = offer.talk || {};
    if (name === "accept" && talk.current?.promise_warnings?.length && g("askConfirm")) {
      const ok = await g("askConfirm")(globalThis.ContractTalks?.breakLine?.(talk.current.promise_warnings) || "This breaks a promise you made.", {confirmLabel: "Make the trade"});
      if (!ok) return;
    }
    busy = true;
    document.querySelectorAll("[data-offer-move]").forEach((b) => { b.disabled = true; });
    const save = state.currentSave;
    let result;
    try {
      result = await action("trade_talk", {...savePayload(), proposal_id: offer.proposalId, move: name});
    } catch (error) {
      document.querySelectorAll("[data-offer-move]").forEach((b) => { b.disabled = false; });
      throw error;
    } finally {
      busy = false;
    }
    if (save !== state.currentSave) return;
    if (result.status === "unavailable" || result.status === "not_found") {
      g("showToast")?.(result.reason || "That offer is no longer open.", true);
      state.tradeOffer = null;
      if (result.offers) globalThis.TradeTalks?.showInbox?.(result.offers);
      g("renderTradeRoom")?.();
      return;
    }
    if (name === "accept" && result.status === "applied") {
      state.tradeOffer = null;
      if (result.offers) globalThis.TradeTalks?.showInbox?.(result.offers);
      await g("afterTradeDone")?.(result);
      return;
    }
    if (result.offers) globalThis.TradeTalks?.showInbox?.(result.offers);
    if (name === "walk_away") {
      state.tradeOffer = null;
      g("showToast")?.(talk.table === "agreed" ? "Offer withdrawn" : "Talks ended");
    } else if (result.talk) {
      state.tradeOffer = {...offer, talk: {...talk, ...result.talk}};
    }
    g("renderTradeRoom")?.();
  }

  function edit() {
    const proposal = state.tradeOffer?.talk?.current?.proposal;
    if (!proposal || !g("loadProposalIntoBuilder")) return;
    g("loadProposalIntoBuilder")(proposal);
  }

  function wire(body) {
    body.querySelector("[data-make-offer]")?.addEventListener("click", () => make().catch((error) => g("showToast")?.(error.message || "Could not reach that team.", true)));
    body.querySelectorAll("[data-offer-move]").forEach((btn) => btn.addEventListener("click", () => move(btn.dataset.offerMove).catch((error) => g("showToast")?.(error.message || "Could not reach that team.", true))));
    body.querySelector("[data-offer-edit]")?.addEventListener("click", edit);
    body.querySelector("[data-offer-clear]")?.addEventListener("click", () => { state.tradeOffer = null; g("renderTradeRoom")?.(); });
  }

  globalThis.TradeOffer = {BANDS, bandOf, current, panel, make, move, wire, request};
})();
