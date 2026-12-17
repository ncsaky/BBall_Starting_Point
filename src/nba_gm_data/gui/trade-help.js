/* trade-help.js: help finish a trade already on the table (PASS2-1213; engines trade_pick_years.py and
   trade_redirect.py, actions in trade_help_actions.py).

   - "Find pick years": in the Trade Builder, when a three-team (or larger) deal shows a team saying no and you send
     picks, the search re-deals which of your picks go to which team (same rounds and counts) for the cheapest set
     every team accepts.
   - "Send <player> elsewhere": on a player coming to you in an offer or a counter, routes him straight to a third
     team in one deal: first with no player back (salary relief), then with a player back.

   Both open in place (the card's or the answer's own controls step aside; Back puts them back). "Use this" puts the
   proposal in the Trade Builder and asks every team the normal way; nothing is offered or traded until you accept
   there. A proposal used from the builder can be undone ("My deal") back to the deal you had.

   - "Redirect" on a player coming to you in an ordinary two-team deal you are building (PASS6-PLAN): the same search
     for him, straight from his row; "Use this" turns the deal into the routed three-team deal. Where the rules don't
     allow it (he can't be traded yet), it says why instead.

   Hooks: renderTradeBuilder calls TradeHelp.afterBuilder(body, {view, multi, candidate}); wireOfferButtons calls
   TradeHelp.wireOffers(root, offers); tradeDealTile asks TradeHelp.redirectControl(asset) for an incoming player.

   PASS61-DESK: all of it works inside a conversation open in the Builder (trade-offer.js). Redirect shows on the
   players coming to you in their offer or counter; "Use this" puts the three-team deal in the tiles with the talk's
   team still the main partner, and Send counter offers it for real to every team in it. "Send X elsewhere" on an
   inbox card opens that conversation in the Trade Room first. Find pick years reads the private Check's answers.
*/
(function () {
  const g = (name) => (typeof globalThis[name] === "function" ? globalThis[name] : null);
  const esc = (v) => (g("escapeHtml") ? g("escapeHtml")(String(v ?? "")) : String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const attr = (v) => (g("escapeAttr") ? g("escapeAttr")(String(v ?? "")) : esc(v));
  const toast = (text, bad = false) => g("showToast")?.(text, bad);
  let busy = false;

  function logo(team) {
    const src = g("teamLogoSrc") ? g("teamLogoSrc")(team) : "";
    return src ? `<img class="th-logo" src="${attr(src)}" alt="" />` : "";
  }

  function teamCell(team) {
    return `<span class="th-team">${logo(team)}<b>${esc(team)}</b></span>`;
  }

  function lastName(name) {
    const parts = String(name || "").trim().split(/\s+/);
    const tail = parts.at(-1) || "him";
    return /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(tail) && parts.length > 1 ? parts.at(-2) : tail;
  }

  function userId() { return state.home?.save?.user_team?.id || ""; }
  function userAbbrev() { return g("userTeam") ? g("userTeam")() : ""; }
  function label(team) { return g("teamLabel") ? g("teamLabel")(team) : String(team || ""); }
  function isUser(team) { return team && (team === userId() || label(team) === userAbbrev()); }

  // ------------------------------------------------------------------ the deal on the table, read from the page

  function builderRequest() {
    const rows = g("tradeWorkspaceParticipants")?.() || [];
    const transfers = [];
    for (const row of rows) for (const asset of row.selected) {
      const to = g("tradeAssetDestination")(row.team, asset);
      let leg = transfers.find((item) => item.from_team_id === row.team && item.to_team_id === to);
      if (!leg) { leg = {from_team_id: row.team, to_team_id: to, assets: []}; transfers.push(leg); }
      leg.assets.push({kind: asset.kind, value: asset.id || asset.value});   // ids: the builder's own value can be a name
    }
    return {transfers, pick_rules: g("tradePickRulesRequest")?.() || []};
  }

  function incomingPlayers(deal) {
    const proposal = deal?.proposal || {};
    let assets = [];
    if (proposal.transfers) assets = proposal.transfers.filter((leg) => isUser(leg.to_team_id)).flatMap((leg) => leg.assets || []);
    else if (isUser(proposal.from_team_id)) assets = proposal.to_assets || [];
    else if (isUser(proposal.to_team_id)) assets = proposal.from_assets || [];
    return assets.filter((asset) => asset.kind === "player").map((asset) => ({id: String(asset.id || asset.value), name: asset.name || asset.label || ""}));
  }

  // ------------------------------------------------------------------ markup

  function pickText(row) {
    return `${esc(row.label)} <span class="th-range">${esc(row.range_text)}</span>`;
  }

  function assetsText(items, picks) {
    if (!items.length) return "—";
    return items.map((item) => {
      const pick = (picks || []).find((row) => row.label === item.label);
      return pick ? pickText(pick) : esc(item.label);
    }).join(", ");
  }

  function kindWord(kind) {
    return {offers_value: "Offers value", takes_cheaply: "Takes him", requires_compensation: "Wants a pick"}[kind] || "";
  }

  function working(text) {
    return `<div class="th-working" role="status"><i aria-hidden="true"></i>${esc(text)}</div>`;
  }

  function panelShell(title, body) {
    return `<section class="th-panel" aria-label="${attr(title)}"><header class="th-head"><strong>${esc(title)}</strong><button type="button" class="tr-text-button th-back" data-th-back>Back</button></header><div class="th-body">${body}</div></section>`;
  }

  function limitedLine(search) {
    return search?.limited ? `<p class="th-note">${esc((search.notes || [])[0] || "The search stopped early.")}</p>` : "";
  }

  function money(value, text) {
    const tone = value < 0 ? " is-down" : value > 0 ? " is-up" : "";
    return `<span class="th-money g-accent${tone}">${esc(text || "")}</span>`;
  }

  function redirectMarkup(view) {
    if (view.status !== "found") {
      const why = (view.no_suitor || []).map((row) => `<li><span>${esc(row.reason)}:</span> ${row.teams.map(esc).join(", ")}</li>`).join("");
      return `<p class="th-none">${esc(view.text || "No team will take him in this deal.")}</p>${why ? `<ul class="th-no">${why}</ul>` : ""}`;
    }
    const group = (key, title) => {
      const rows = view.routes.map((route, index) => ({route, index})).filter(({route}) => route.group === key);
      if (!rows.length) return "";
      return `<tr class="th-group"><th colspan="8">${esc(title)}</th></tr>${rows.map(({route, index}) => `
        <tr class="is-${attr(route.kind)}">
          <td>${teamCell(route.team)}</td>
          <td class="th-kind"><i aria-hidden="true"></i>${esc(kindWord(route.kind))}</td>
          <td class="th-text">${assetsText(route.returns, route.return_picks)}</td>
          <td class="th-text">${assetsText(route.cost, route.cost_picks)}</td>
          <td>${money(route.net_salary, route.salary_text)}</td>
          <td>${money(route.net_salary_next, route.salary_next_text)}</td>
          <td>${esc(route.roster_after)}</td>
          <td><button type="button" class="tr-button is-primary" data-th-use="${index}">Use this</button></td>
        </tr>`).join("")}`;
    };
    const offered = view.original || {};
    const asOffered = `<tr class="th-offered"><td>As offered</td><td colspan="3"></td><td>${money(offered.net_salary, offered.salary_text)}</td>
        <td>${money(offered.net_salary_next, offered.salary_next_text)}</td><td>${esc(offered.roster_after ?? "")}</td><td></td></tr>`;
    const no = (view.no_suitor || []).map((row) => `<li><span>${esc(row.reason)}:</span> ${row.teams.map(esc).join(", ")}</li>`).join("");
    return `<table class="th-table">
        <thead><tr><th>Team</th><th>Answer</th><th>You get</th><th>You pay</th><th>Payroll</th><th>Next year</th><th>Roster</th><th></th></tr></thead>
        <tbody>${asOffered}${group("salary_relief", "No player back")}${group("player_back", "A player back")}</tbody>
      </table>
      ${no ? `<details class="th-details"><summary>Teams that said no</summary><ul class="th-no">${no}</ul></details>` : ""}
      ${limitedLine(view.search)}`;
  }

  function yearsMarkup(view) {
    const refusals = (view.original?.refusals || []).filter((row) => row.team);
    if (view.status !== "found") {
      const why = refusals.map((row) => `<li><span>${esc(row.team)}:</span> ${esc((row.reasons || [])[0] || "")}</li>`).join("");
      return `<p class="th-none">${esc(view.text || "No set of your picks gets every team to yes.")}</p>${why ? `<ul class="th-no">${why}</ul>` : ""}${limitedLine(view.search)}`;
    }
    return `${view.proposals.map((proposal, index) => `
      <article class="th-option">
        <ul class="th-changes">${proposal.changes.filter((row) => row.in).map((row) => {
          const pick = (proposal.picks || []).find((p) => p.label === row.in);
          return `<li>${teamCell(row.team)}<span class="th-in">${pick ? pickText(pick) : esc(row.in)}</span><span class="th-out">for ${esc(row.out)}</span></li>`;
        }).join("")}</ul>
        <footer>
          <span class="th-answers">${proposal.teams.map((row) => `<span class="${row.accepted ? "is-yes" : "is-no"}"><b>${esc(row.team)}</b> ${row.accepted ? "Yes" : "No"}</span>`).join("")}</span>
          <span class="th-cost g-accent${proposal.cost_change < 0 ? " is-down" : proposal.cost_change > 0 ? " is-up" : ""}" title="League value of the picks you send">Costs ${esc(Math.abs(proposal.cost_change).toFixed(1))} ${proposal.cost_change <= 0 ? "less" : "more"}</span>
          <button type="button" class="tr-button is-primary" data-th-use="${index}">Use this</button>
        </footer>
      </article>`).join("")}${limitedLine(view.search)}`;
  }

  // ------------------------------------------------------------------ opening a preview in place

  function openPanel(host, hide, title) {
    host.querySelector(".th-panel")?.remove();
    hide.forEach((node) => node?.setAttribute("hidden", ""));
    host.insertAdjacentHTML("beforeend", panelShell(title, working("Asking around…")));
    const panel = host.querySelector(".th-panel");
    const close = () => { panel.remove(); hide.forEach((node) => node?.removeAttribute("hidden")); };
    panel.querySelector("[data-th-back]").addEventListener("click", close);
    return {panel, close};
  }

  async function runPreview(host, hide, title, actionName, payload, draw, use) {
    if (busy) return;
    busy = true;
    const save = state.currentSave;
    const {panel, close} = openPanel(host, hide, title);
    try {
      const view = await g("action")(actionName, {...g("savePayload")(), ...payload});
      if (save !== state.currentSave || !panel.isConnected) return;
      panel.querySelector(".th-body").innerHTML = draw(view);
      panel.querySelectorAll("[data-th-use]").forEach((button) => button.addEventListener("click", async () => {
        const item = (view.routes || view.proposals || [])[Number(button.dataset.thUse)];
        button.disabled = true;
        try {
          // A proposal that has gone stale (a player or pick moved since the search) says what moved and loads nothing.
          const check = await g("action")("trade_help_check", {...g("savePayload")(), legs: item.legs});
          if (!check.fresh) {
            panel.querySelector(".th-body").innerHTML = `<p class="th-none">${esc(check.text)} Search again for new options.</p>`;
            return;
          }
          await use(item, view);
        } catch (error) {
          toast(error.message || String(error), true);
        } finally {
          button.disabled = false;
        }
      }));
    } catch (error) {
      close();
      toast(error.message || "The search could not run.", true);
    } finally {
      busy = false;
    }
  }

  // ------------------------------------------------------------------ putting a proposal in the builder

  function snapshot() {
    const copy = (value) => JSON.parse(JSON.stringify(value ?? null));
    return {save: state.currentSave, partner: state.tradePartner, from: copy(state.selectedFrom), to: copy(state.selectedTo),
      extra: copy(state.tradeAdditionalTeams || []), extraSel: copy(state.tradeExtraSelections || {}),
      routes: copy(state.tradeAssetRoutes || {}), rules: copy(state.tradePickRules || []), candidate: state.tradeCandidate};
  }

  async function restore(saved) {
    if (!saved || saved.save !== state.currentSave) return;
    state.tradeHelpUndo = null;
    state.tradePartner = saved.partner;
    state.tradeAdditionalTeams = saved.extra;
    if (!await g("loadTradeRoomAssets")()) return;
    state.selectedFrom = saved.from;
    state.selectedTo = saved.to;
    state.tradeExtraSelections = saved.extraSel;
    state.tradeAssetRoutes = saved.routes;
    state.tradePickRules = saved.rules;
    state.tradeCandidate = saved.candidate;
    state.tradeView = "deal";
    g("renderTradeRoom")();
  }

  async function loadLegs(legs, rules, undo) {
    // PASS61-DESK: in a conversation the talks' team stays the main partner (its column stays open).
    await g("inspectFinderMultiTeam")(null, legs, globalThis.TradeOffer?.active?.()?.partner || "");
    state.tradePickRules = (rules || []).map((rule, i) => ({...rule, key: rule.key || `condition-${i + 1}`, enabled: true,
      fallback_pick_ids: [...(rule.fallback_pick_ids || [])]}));
    state.tradeHelpUndo = undo;
    state.tradeView = "deal";
    g("renderTradeRoom")();
    await g("evaluateBuiltTrade")();   // asked the normal way: the builder's own checks decide
  }

  async function useInBuilder(item) {
    await loadLegs(item.legs, item.pick_rules, {kind: "builder", saved: snapshot()});
  }

  async function useFromOffers(item, view, offer) {
    // PASS61-DESK: a conversation opens in the Trade Room first; the three-team deal goes in its tiles, to check and
    // send as your counter (its column has the way back to their offer and to the inbox).
    if (offer?.talk && globalThis.TradeOffer?.open && await globalThis.TradeOffer.open(offer)) {
      await loadLegs(item.legs, item.pick_rules, null);
      return;
    }
    if (!g("openTradeRoomModal")) return;
    await g("openTradeRoomModal")("builder");
    if (state.modal?.kind !== "tradeRoom") return;
    await loadLegs(item.legs, item.pick_rules, {kind: "offers"});
  }

  // ------------------------------------------------------------------ Redirect while building (PASS6-PLAN)

  function redirectControl(asset) {
    const id = String(asset?.id || asset?.value || "");
    if (!id || asset?.kind !== "player") return "";
    return `<button type="button" class="tr-text-button th-redirect" data-th-redirect="${attr(id)}" title="Send him straight to a third team in this deal">Send elsewhere</button>`;
  }

  // PASS62: on a found trade, the same button. It opens that trade in the Builder and runs the same search there.
  function finderControl(asset, index) {
    const id = String(asset?.id || asset?.value || "");
    if (!id || asset?.kind !== "player") return "";
    return `<button type="button" class="tr-text-button th-redirect" data-th-finder-send="${attr(index)}" data-th-player="${attr(id)}" title="Open this trade and send him straight to a third team">Send elsewhere</button>`;
  }

  function wireFinder(body) {
    body?.querySelectorAll?.("[data-th-finder-send]").forEach((button) => button.addEventListener("click", async (event) => {
      event.stopPropagation();
      const id = button.dataset.thPlayer;
      try {
        await g("inspectFinderTrade")(Number(button.dataset.thFinderSend));
        if (state.modal?.kind !== "tradeRoom" || state.tradeTab !== "builder") return;
        state.tradeView = "deal";
        g("renderTradeRoom")();
        [...(els.modalRoot?.querySelectorAll?.("[data-th-redirect]") || [])].find((node) => node.dataset.thRedirect === id)?.click();
      } catch (error) { toast(error.message || String(error), true); }
    }));
  }

  // The two-team deal on the Builder's table, as an offer's proposal.
  function builderTwoTeam() {
    const spec = (asset) => ({kind: asset.kind, value: asset.id || asset.value});
    return {proposal: {from_team_id: userAbbrev(), to_team_id: state.tradePartner,
      from_assets: (state.selectedFrom || []).map(spec), to_assets: (state.selectedTo || []).map(spec)},
      ui_pick_rules: g("tradePickRulesRequest")?.() || []};
  }

  // Why he can't be sent on from here, or "" when the search can run.
  function redirectBlocked(asset) {
    const name = asset?.name || asset?.label || "He";
    if (!asset) return "He is no longer in this deal.";
    if ((state.tradeAdditionalTeams || []).length) return "In a deal with more teams, choose where each player goes in his row.";
    if (asset.trade_hold) {
      const until = asset.trade_hold.until;
      const when = until ? (g("shortDate") ? g("shortDate")(until) : until) : "";
      return `${name} can't be traded${when ? ` until ${when}` : " yet"}, so he can't be sent on to another team either.`;
    }
    return "";
  }

  // The search's table is wide (team, answer, what you get and pay, payroll now and next year, roster): it opens over
  // the deal, on the conditions pop-up's glass card, and Back (or a click outside) closes it.
  function wireRedirect(body) {
    body.querySelectorAll("[data-th-redirect]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      const id = button.dataset.thRedirect;
      const asset = (state.selectedTo || []).find((row) => String(row.id || row.value) === id);
      const title = `Send ${lastName(asset?.name || asset?.label)} elsewhere`;
      const layout = body.querySelector(".trade-builder-layout") || body;
      layout.querySelector(".th-redirect-pop")?.remove();
      layout.insertAdjacentHTML("beforeend", `<div class="tr-terms-pop th-redirect-pop" role="dialog" aria-label="${attr(title)}"><div class="tr-terms-card th-redirect-card"></div></div>`);
      const pop = layout.querySelector(".th-redirect-pop");
      const card = pop.querySelector(".th-redirect-card");
      pop.addEventListener("click", (click) => { if (click.target === pop || click.target.closest("[data-th-back]")) pop.remove(); });
      const why = redirectBlocked(asset);
      if (why) {
        const {panel} = openPanel(card, [], title);
        panel.querySelector(".th-body").innerHTML = `<p class="th-none">${esc(why)}</p>`;
        return;
      }
      runPreview(card, [], title, "trade_redirect", {candidate: builderTwoTeam(), player_id: id}, redirectMarkup, useInBuilder)
        .finally(() => { if (!card.querySelector(".th-panel")) pop.remove(); });
    }));
  }

  // ------------------------------------------------------------------ hooks

  function afterBuilder(body, {view, multi, candidate} = {}) {
    if (!body || (view !== "deal" && view !== "pick")) return;
    if (!multi) wireRedirect(body);
    if (view !== "deal") return;
    const aside = body.querySelector(".tr-verdict");
    if (!aside) return;
    const undo = state.tradeHelpUndo;
    if (undo) {
      const back = document.createElement("button");
      back.type = "button";
      back.className = "tr-text-button th-undo";
      back.textContent = undo.kind === "offers" ? "Back to offers" : "My deal";
      back.addEventListener("click", () => {
        if (undo.kind === "offers") { state.tradeHelpUndo = null; g("openTradeOffersModal")?.(); }
        else restore(undo.saved).catch((error) => toast(error.message || String(error), true));
      });
      aside.querySelector(".tr-verdict-actions")?.prepend(back);
    }
    const userSide = (g("tradeWorkspaceParticipants")?.() || []).find((row) => row.team === userAbbrev());
    const sendsPicks = (userSide?.selected || []).some((asset) => asset.kind === "pick");
    // A private Check carries each team's read, not its yes (PASS61-DESK: "Would likely accept" is the only yes).
    const answers = (candidate?.evaluations || []).filter((row) => !isUser(row.perspective_team_id));
    const short = answers.some((row) => (row.read ? row.read.band !== "yes" : !row.accepted));
    if (multi && candidate?.proposal?.transfers && sendsPicks && short) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tr-button th-open";
      button.textContent = "Find pick years";
      button.addEventListener("click", () => runPreview(aside, [...aside.children], "Pick years", "trade_pick_years",
        builderRequest(), yearsMarkup, useInBuilder));
      aside.querySelector(".tr-verdict-actions")?.prepend(button);
    }
    // A counter-offer's incoming players (two-team counters drawn in the answer).
    const counter = candidate?.counter_offer;
    const box = aside.querySelector(".trade-counter-offer");
    if (counter?.proposal && box && !counter.proposal.transfers) {
      const row = sendButtons(incomingPlayers(counter));
      if (row) {
        box.insertAdjacentHTML("beforeend", row);
        wireSend(box, counter, () => [...aside.children].filter((node) => !node.classList.contains("th-panel")), aside, useInBuilder);
      }
    }
  }

  function sendButtons(players) {
    if (!players.length) return "";
    return `<div class="th-send">${players.map((p) => `<button type="button" class="tr-button" data-th-send="${attr(p.id)}">Send ${esc(lastName(p.name))} elsewhere</button>`).join("")}</div>`;
  }

  function wireSend(scope, deal, hidden, host, use) {
    scope.querySelectorAll("[data-th-send]").forEach((button) => button.addEventListener("click", () => {
      const player = incomingPlayers(deal).find((p) => p.id === button.dataset.thSend);
      runPreview(host, hidden(), `Send ${lastName(player?.name)} elsewhere`, "trade_redirect",
        {candidate: {proposal: deal.proposal, ui_pick_rules: deal.ui_pick_rules || []}, player_id: button.dataset.thSend},
        redirectMarkup, use);
    }));
  }

  function wireOffers(root, offers) {
    root.querySelectorAll(".incoming-offer").forEach((card, position) => {
      if (card.querySelector(".th-send")) return;
      const index = Number(card.dataset.talkIndex ?? card.querySelector("[data-offer-accept]")?.dataset.offerAccept ?? position);
      const offer = offers?.[index];
      const deal = offer?.talk ? (offer.talk.stage === "offer" ? offer.talk.current : null) : offer;
      if (!deal?.proposal) return;
      const row = sendButtons(incomingPlayers(deal));
      if (!row) return;
      card.insertAdjacentHTML("beforeend", row);
      wireSend(card, deal, () => [...card.children].filter((node) => !node.matches("header, .th-panel")), card, (item, view) => useFromOffers(item, view, offer));
    });
  }

  globalThis.TradeHelp = {afterBuilder, wireOffers, redirectMarkup, yearsMarkup, incomingPlayers, finderControl, wireFinder, redirectControl, redirectBlocked, builderTwoTeam, snapshot};
})();
