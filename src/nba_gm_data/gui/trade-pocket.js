/* trade-pocket.js: pocketed deals (PASS6-PLAN, Dec 15; engine trade_pocket.py).

   - "Pocket" in the Trade Builder's step bar keeps the whole deal on the table (every team, every asset and where it
     goes, pick protections and swap rights, an optional name), legal or not. Only you see it; no team is told and no
     answer is kept.
   - The Trade Room's "Pocketed" tab lists them with where each stands today, in plain words (legal now / legal from a
     date and why / an asset moved / a player retired / a condition that no longer applies), a reminder switch for a
     deal that is waiting on a date, Restore and remove.
   - Restore puts the deal back in the Builder as pocketed. What is gone (a player traded away, a pick used) is shown
     on its team's side as gone, not dropped; a condition that no longer applies is named; the legality line is worked
     out again for what is there now. The other team's answer is whatever Ask says now.

   Hooks: tradeRoomModalBody / wireTradeRoom show the tab (TradePocket.render); renderTradeBuilder calls
   TradePocket.afterBuilder(body, {view, multi, empty}); tradeDealSide adds TradePocket.goneTiles(team).

   PASS61-DESK: in a conversation open in the Builder (trade-offer.js) Pocket keeps your counter as it is in the tiles,
   and the column's "Pocket" beside their first offer keeps that one (TradePocket.ask(body, {deal, name})). Restoring
   a pocketed deal leaves the conversation open when its team is in the deal.
*/
(function () {
  const g = (name) => (typeof globalThis[name] === "function" ? globalThis[name] : null);
  const esc = (v) => (g("escapeHtml") ? g("escapeHtml")(String(v ?? "")) : String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const attr = (v) => (g("escapeAttr") ? g("escapeAttr")(String(v ?? "")) : esc(v));
  const toast = (text, bad = false) => g("showToast")?.(text, bad);
  const st = () => (typeof state !== "undefined" ? state : globalThis.state || {});
  const shortDate = (iso) => (g("formatDashboardShortDate") ? g("formatDashboardShortDate")(iso) : String(iso || ""));
  const pocket = {key: "", data: null, loading: false, error: "", sort: {key: "saved", dir: "desc"}, asking: false};

  function logo(team) {
    const src = g("teamLogoSrc") ? g("teamLogoSrc")(team) : "";
    return src ? `<img class="tp-logo" src="${attr(src)}" alt="" />` : "";
  }
  function payload(extra = {}) { return {...(g("savePayload") ? g("savePayload")() : {}), ...extra}; }
  function userAbbrev() { return g("userTeam") ? g("userTeam")() : ""; }

  // ------------------------------------------------------------------ the deal on the table, read from the Builder

  function builderDeal() {
    const s = st();
    const rows = g("tradeWorkspaceParticipants")?.() || [];
    const transfers = [];
    for (const row of rows) for (const asset of row.selected || []) {
      const to = g("tradeAssetDestination")(row.team, asset, rows);
      let leg = transfers.find((item) => item.from_team_id === row.team && item.to_team_id === to);
      if (!leg) { leg = {from_team_id: row.team, to_team_id: to, assets: []}; transfers.push(leg); }
      leg.assets.push({kind: asset.kind, value: asset.id || asset.value});
    }
    return {transfers, pick_rules: g("tradePickRulesRequest")?.() || [], partner: s.tradePartner,
      extra_teams: [...(s.tradeAdditionalTeams || [])]};
  }
  const dealKey = () => JSON.stringify(builderDeal());

  // ------------------------------------------------------------------ status words

  const MARKS = {legal: "✓", waiting: "◷", illegal: "✕", moved: "✕", retired: "✕", changed: "!"};
  const ORDER = {legal: 0, waiting: 1, changed: 2, illegal: 3, moved: 4, retired: 5};
  function statusCell(status) {
    const kind = status?.state || "illegal";
    return `<span class="tp-status is-${attr(kind)}"><i aria-hidden="true">${MARKS[kind] || "•"}</i>${esc(status?.words || "")}</span>`;
  }
  function assetsCell(items) {
    if (!items?.length) return "—";
    return items.map((item) => item.gone
      ? `<s class="tp-gone" title="${attr("No longer in this deal")}">${esc(item.label)}</s>`
      : `<b>${esc(item.label)}</b>`).join(", ");
  }
  function remindCell(deal) {
    const status = deal.status || {};
    if (deal.reminded_on) return `<span class="tp-sent">Sent ${esc(shortDate(deal.reminded_on))}</span>`;
    // A date to wait for (or the one already set): the switch and the day. Nothing dated: nothing to remind.
    const dated = status.legal_from && ["waiting", "illegal"].includes(status.state) && status.legal_from > (pocket.data?.today || "") ? status.legal_from : "";
    const day = dated || (deal.remind ? deal.remind_date : "");
    if (!day) return "—";
    return `<label class="tp-remind" title="${attr(`Remind me on ${shortDate(day)}`)}"><input type="checkbox" data-tp-remind="${attr(deal.id)}" ${deal.remind ? "checked" : ""} /><span>${esc(shortDate(day))}</span></label>`;
  }

  // ------------------------------------------------------------------ the Pocketed tab

  function sorted(deals) {
    const {key, dir} = pocket.sort;
    const value = (deal) => key === "title" ? deal.title.toLowerCase() : key === "teams" ? deal.teams.filter((t) => t !== userAbbrev()).join(" ")
      : key === "status" ? (ORDER[deal.status?.state] ?? 9) * 1e6 + Number(String(deal.status?.legal_from || "").replace(/-/g, "") || 0) / 1e3
      : String(deal.saved_on || "") + deal.id;
    const out = [...deals].sort((a, b) => (value(a) < value(b) ? -1 : value(a) > value(b) ? 1 : 0));
    return dir === "desc" ? out.reverse() : out;
  }

  function head(key, label, left = false) {
    if (!key) return `<th${left ? ' class="is-left"' : ""}>${esc(label)}</th>`;
    const on = pocket.sort.key === key;
    return `<th data-tp-sort="${attr(key)}" tabindex="0" aria-sort="${on ? (pocket.sort.dir === "asc" ? "ascending" : "descending") : "none"}">${esc(label)}${on ? `<span class="tp-arrow" aria-hidden="true">${pocket.sort.dir === "asc" ? "▲" : "▼"}</span>` : ""}</th>`;
  }

  function listMarkup(data) {
    if (!data) return `<div class="trade-results-empty"><strong>${esc(pocket.error || "Loading your pocketed deals…")}</strong></div>`;
    const deals = data.deals || [];
    if (!deals.length) return `<div class="tp-board"><p class="tp-empty">No pocketed deals yet.</p></div>`;
    const me = userAbbrev();
    const rows = sorted(deals).map((deal) => `
      <tr class="tp-row is-${attr(deal.status?.state || "")}" data-tp-row="${attr(deal.id)}">
        <td class="tp-title"><button type="button" class="tp-name" data-tp-restore="${attr(deal.id)}">${esc(deal.title)}</button></td>
        <td class="tp-teams">${deal.teams.filter((t) => t !== me).map((t) => `<span class="tp-team">${logo(t)}<b>${esc(t)}</b></span>`).join("")}</td>
        <td class="tp-assets">${assetsCell(deal.gives)}</td>
        <td class="tp-assets">${assetsCell(deal.gets)}</td>
        <td>${statusCell(deal.status)}</td>
        <td class="tp-why">${esc(deal.status?.because || "") || "—"}</td>
        <td class="tp-date">${esc(shortDate(deal.saved_on))}</td>
        <td>${remindCell(deal)}</td>
        <td class="tp-actions"><button type="button" class="tr-button is-primary" data-tp-restore="${attr(deal.id)}">Restore</button><button type="button" class="tp-remove g-plain" data-tp-remove="${attr(deal.id)}" aria-label="${attr(`Remove ${deal.title}`)}" title="Remove">×</button></td>
      </tr>`).join("");
    return `<div class="tp-board" data-trade-scroll="pocket">
      <table class="tp-table">
        <thead><tr>${head("title", "Deal")}${head("teams", "With")}${head("", "You give", true)}${head("", "You get", true)}${head("status", "Status")}${head("", "Why", true)}${head("saved", "Pocketed")}${head("", "Remind me")}${head("", "")}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="tp-foot">${deals.length} of ${Number(data.limit || 30)}</p>
    </div>`;
  }

  async function load(force = false) {
    const s = st();
    const key = `${s.currentSave || ""}|${s.home?.save?.current_date || ""}`;
    if (!force && pocket.key === key && pocket.data) return pocket.data;
    // A read already on its way is waited for (review, Dec 15: a save right after it went with no revision).
    if (pocket.loading) return pocket.pending;
    pocket.loading = true;
    pocket.error = "";
    pocket.pending = (async () => {
      try {
        const data = await g("action")("trade_pocket", payload());
        if (key === `${st().currentSave || ""}|${st().home?.save?.current_date || ""}`) { pocket.key = key; pocket.data = data; }
      } catch (error) {
        pocket.error = error.message || "Your pocketed deals could not be read.";
      } finally {
        pocket.loading = false;
      }
      if (st().modal?.kind === "tradeRoom" && st().tradePocketOpen) g("renderTradeRoom")?.();
      return pocket.data;
    })();
    return pocket.pending;
  }

  function take(data) {
    const s = st();
    pocket.key = `${s.currentSave || ""}|${s.home?.save?.current_date || ""}`;
    pocket.data = data;
    globalThis.HomeFront?.planChanged?.();
  }

  function render(root) {
    const body = root.querySelector("#tradeBody");
    if (!body) return;
    const s = st();
    const fresh = pocket.key === `${s.currentSave || ""}|${s.home?.save?.current_date || ""}`;
    body.innerHTML = listMarkup(fresh ? pocket.data : null);
    if (!fresh && !pocket.loading && !pocket.error) load().catch(() => {});
    const handle = (task) => Promise.resolve(task).catch((error) => toast(error.message || String(error), true));
    body.querySelectorAll("[data-tp-sort]").forEach((th) => {
      const go = () => {
        const key = th.dataset.tpSort;
        pocket.sort = {key, dir: pocket.sort.key === key && pocket.sort.dir === "desc" ? "asc" : pocket.sort.key === key ? "desc" : key === "title" || key === "teams" || key === "status" ? "asc" : "desc"};
        render(root);
      };
      th.addEventListener("click", go);
      th.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); go(); } });
    });
    body.querySelectorAll("[data-tp-restore]").forEach((button) => button.addEventListener("click", (event) => { event.stopPropagation(); handle(restore(button.dataset.tpRestore)); }));
    body.querySelectorAll("tr[data-tp-row]").forEach((row) => row.addEventListener("click", (event) => {
      if (event.target.closest("button, input, label, a")) return;
      handle(restore(row.dataset.tpRow));
    }));
    body.querySelectorAll("[data-tp-remove]").forEach((button) => button.addEventListener("click", (event) => { event.stopPropagation(); handle(remove(button.dataset.tpRemove)); }));
    body.querySelectorAll("[data-tp-remind]").forEach((box) => box.addEventListener("change", () => handle(setRemind(box.dataset.tpRemind, box.checked))));
  }

  async function write(name, extra) {
    const result = await g("action")(name, payload({revision: pocket.data?.revision ?? 0, ...extra}));
    take(result);
    return result;
  }

  async function remove(id) {
    const deal = (pocket.data?.deals || []).find((row) => row.id === id);
    if (g("askConfirm") && !await g("askConfirm")(`Remove ${deal?.title || "this deal"} from your pocket?`, {confirmLabel: "Remove", title: "Remove a pocketed deal"})) return;
    await write("trade_pocket_remove", {id});
    toast(`Removed ${deal?.title || "the deal"} from your pocket.`);
    if (st().tradePocketRestored?.id === id) st().tradePocketRestored = null;
    g("renderTradeRoom")?.();
  }

  async function setRemind(id, on) {
    await write("trade_pocket_update", {id, remind: Boolean(on)});
    g("renderTradeRoom")?.();
  }

  function open() {
    const s = st();
    s.tradePocketOpen = true;
    s.tradeMarketOpen = false;
    s.tradeOffersOpen = false;
    s.tradeListOpen = "";
    g("renderTradeRoom")?.();
    load(true).catch(() => {});
  }

  // ------------------------------------------------------------------ Pocket (from the Builder)

  function anyHold() {
    return (g("tradeWorkspaceParticipants")?.() || []).some((row) => (row.selected || []).some((asset) => asset.trade_hold));
  }

  function askMarkup(options = {}) {
    const s = st();
    const others = [s.tradePartner, ...(s.tradeAdditionalTeams || [])].filter(Boolean);
    const name = options.name || `Deal with ${others.join(" and ")}`;
    return `<div class="tr-terms-pop tp-pop" role="dialog" aria-label="Pocket this deal"><div class="tr-terms-card tp-card">
      <header><strong>Pocket this deal</strong><span>Only you see it. No team is told, and no answer is kept.</span></header>
      <label class="tp-field"><span>Name</span><input type="text" maxlength="60" data-tp-name placeholder="${attr(name)}" /></label>
      <label class="tp-check"><input type="checkbox" data-tp-ask-remind ${!options.deal && anyHold() ? "checked" : ""} /><span>Remind me when it is legal</span></label>
      <footer><button type="button" class="tr-text-button" data-tp-cancel>Cancel</button><button type="button" class="tr-button is-primary" data-tp-confirm>Pocket</button></footer>
    </div></div>`;
  }

  // options.deal: a deal other than the one in the tiles (PASS61-DESK: their first offer in a conversation), in the
  // form builderDeal gives; options.name: the name it is offered under.
  function ask(body, options = {}) {
    if (pocket.asking) return;
    const layout = body.querySelector(".trade-builder-layout") || body;
    layout.querySelector(".tp-pop")?.remove();
    layout.insertAdjacentHTML("beforeend", askMarkup(options));
    const pop = layout.querySelector(".tp-pop");
    const close = () => pop.remove();
    pop.addEventListener("click", (event) => { if (event.target === pop) close(); });
    pop.querySelector("[data-tp-cancel]").addEventListener("click", close);
    const name = pop.querySelector("[data-tp-name]");
    name.addEventListener("keydown", (event) => { if (event.key === "Enter") pop.querySelector("[data-tp-confirm]").click(); if (event.key === "Escape") { event.stopPropagation(); close(); } });
    pop.querySelector("[data-tp-confirm]").addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      pocket.asking = true;
      try {
        if (!pocket.data || pocket.key !== `${st().currentSave || ""}|${st().home?.save?.current_date || ""}`) await load(true);
        const result = await write("trade_pocket_save", {...(options.deal || builderDeal()), name: name.value || options.name || "", remind: pop.querySelector("[data-tp-ask-remind]").checked});
        const deal = (result.deals || []).find((row) => row.id === result.saved_id);
        close();
        options.done?.(deal);
        const where = deal?.status?.state === "waiting" ? `: ${deal.status.words.toLowerCase()}` : deal?.status?.state === "legal" ? ": legal now" : "";
        toast(`Pocketed ${deal?.title || "the deal"}${where}.`);
        // The "Pocketed" line is about the deal in the tiles; another deal pocketed (their first offer) just says so.
        if (!options.deal) st().tradePocketRestored = deal ? {id: deal.id, title: deal.title, save: st().currentSave, key: dealKey(), gone: [], rule_flags: [], status: deal.status, pocketed: true} : null;
        g("renderTradeRoom")?.();
      } catch (error) {
        toast(error.message || String(error), true);
        button.disabled = false;
      } finally {
        pocket.asking = false;
      }
    });
    requestAnimationFrame?.(() => name.focus({preventScroll: true}));
  }

  // ------------------------------------------------------------------ Restore (into the Builder)

  let restoring = 0;
  async function restore(id) {
    const s = st();
    const save = s.currentSave;
    const mine = ++restoring;   // only the latest restore lands (review, Dec 15: two at once mixed their lists)
    const view = await g("action")("trade_pocket_restore", payload({id}));
    if (mine !== restoring || save !== st().currentSave || s.modal?.kind !== "tradeRoom") return;
    const b = view.builder || {};
    const teams = new Set((s.teams || []).map((team) => team.abbrev));
    s.tradePocketOpen = false;
    s.tradeMarketOpen = false;
    s.tradeOffersOpen = false;
    s.tradeListOpen = "";
    if (s.tradeTab !== "builder") { g("rememberTradeWorkspace")?.(); g("restoreTradeWorkspace")?.("builder"); s.tradeTab = "builder"; }
    // The deal on the Builder stays one click away ("My deal", trade-help.js), never silently lost (review, Dec 15).
    const had = (s.selectedFrom || []).length || (s.selectedTo || []).length;
    const before = had ? globalThis.TradeHelp?.snapshot?.() : null;
    s.tradeHelpUndo = before ? {kind: "builder", saved: before} : null;
    s.tradeCounterChain = null;
    s.tradeCandidate = null;
    s.tradeIdentityPreview = null;
    s.tradePartner = b.partner;
    s.tradeAdditionalTeams = (b.extra_teams || []).filter((team) => teams.has(team)).slice(0, 4);
    s.tradeExtraSelections = Object.fromEntries(s.tradeAdditionalTeams.map((team) => [team, []]));
    s.tradeAssetRoutes = {};
    s.selectedFrom = [];
    s.selectedTo = [];
    s.tradePickRules = [];
    s.data.tradePartner = {};
    s.data.tradeAdditionalAssets = {};
    if (!await g("loadTradeRoomAssets")() || mine !== restoring) return;
    // What is in the team's list now; anything the list no longer has is shown as gone too, never dropped.
    const gone = [...(view.gone || [])];
    const kept = (team, list) => {
      const assets = list?.assets || [];
      return ((b.sides || {})[team] || []).map((spec) => {
        const found = assets.find((asset) => asset.kind === spec.kind && (asset.id === spec.id || asset.value === spec.id));
        if (!found) gone.push({kind: spec.kind, id: spec.id, team, label: spec.id, words: `Not in ${team}'s list now.`});
        return found;
      }).filter(Boolean);
    };
    s.selectedFrom = kept(userAbbrev(), s.data.tradeUser);
    s.selectedTo = kept(b.partner, s.data.tradePartner);
    for (const team of s.tradeAdditionalTeams) s.tradeExtraSelections[team] = kept(team, s.data.tradeAdditionalAssets?.[team]);
    if (s.tradeAdditionalTeams.length) s.tradeAssetRoutes = {...(b.routes || {})};
    s.tradePickRules = (b.pick_rules || []).map((rule) => ({...rule, key: `${g("tradePickRulePrefix") ? g("tradePickRulePrefix")(rule.pick_id) : `pick-${rule.pick_id}-`}1`, enabled: true,
      fallback_pick_ids: [...(rule.fallback_pick_ids || [])]}));
    g("pruneTradePickRules")?.();
    // A label for what the list no longer has, from the pocket's own list.
    const labels = new Map([...(view.gives || []), ...(view.gets || [])].map((item) => [`${item.kind}:${item.id}`, item.label]));
    for (const item of gone) item.label = labels.get(`${item.kind}:${item.id}`) || item.label;
    s.tradeView = "deal";
    const status = {...(view.status || {}), ...legalityStatus(view.legality)};
    if (gone.length && status.words) status.words = `${status.words} for what is left`;
    s.tradePocketRestored = {id: view.id, title: view.title, save, key: dealKey(), gone, rule_flags: view.rule_flags || [], status, legality: view.legality};
    g("renderTradeRoom")?.();
  }

  // The legality line for what is in the Builder after a restore, in the list's words.
  function legalityStatus(legality) {
    if (!legality) return {};
    const reasons = legality.reasons || [];
    if (legality.state === "legal") return {state: "legal", words: "Legal now", because: ""};
    if (legality.state === "waiting") return {state: "waiting", words: `Legal from ${shortDate(legality.legal_from)}`, because: reasons[0]?.text || ""};
    if (legality.state === "empty") return {state: "moved", words: "Nothing left to trade", because: ""};
    const other = reasons.find((row) => !["hold", "window"].includes(row.kind)) || reasons[0];
    const dated = reasons.find((row) => ["hold", "window"].includes(row.kind) && row !== other);
    return {state: "illegal", words: "Not legal", because: [other?.text, dated?.text].filter(Boolean).join(" ")};
  }

  // ------------------------------------------------------------------ Builder hooks

  function restoredNow() {
    const s = st();
    const restored = s.tradePocketRestored;
    if (!restored || restored.save !== s.currentSave || s.tradeTab !== "builder") return null;
    return restored;
  }

  function goneTiles(team) {
    const restored = restoredNow();
    if (!restored) return "";
    return (restored.gone || []).filter((item) => item.team === team).map((item) => `
      <li class="tr-tile tp-gone-tile" title="${attr(item.words)}"><span class="tp-gone-mark" aria-hidden="true">✕</span><s class="tp-gone-name">${esc(item.label)}</s><span class="tp-gone-words">${esc(item.words)}</span></li>`).join("");
  }

  function strip(restored, unchanged) {
    const status = restored.status || {};
    const flags = (restored.rule_flags || []).map((flag) => `<span class="tp-flag"><i aria-hidden="true">!</i>${esc(flag.words)}</span>`).join("");
    const word = restored.pocketed ? "Pocketed" : "Restored";
    const line = unchanged && status.words ? `${statusCell(status)}${status.because ? `<span class="tp-why">${esc(status.because)}</span>` : ""}` : "";
    return `<div class="tp-restored" role="status"><span class="tp-restored-name">${esc(word)} <b>${esc(restored.title || "")}</b></span>${line}${flags}<button type="button" class="tp-remove g-plain" data-tp-dismiss aria-label="Close">×</button></div>`;
  }

  function afterBuilder(body, {view, empty} = {}) {
    if (!body) return;
    const s = st();
    // The line goes once the deal on the table is no longer the one restored (nothing gone or flagged to keep showing).
    const was = s.tradePocketRestored;
    if (was && !(was.gone || []).length && !(was.rule_flags || []).length && (empty || was.key !== dealKey())) s.tradePocketRestored = null;
    const onward = body.querySelector(".tr-steps .tr-steps-onward");
    if (onward && !empty) {
      onward.insertAdjacentHTML("afterbegin", `<button type="button" class="tr-text-button tp-pocket" data-tp-pocket title="Keep this deal to come back to. No team is told.">Pocket</button>`);
      onward.querySelector("[data-tp-pocket]").addEventListener("click", () => ask(body));
    }
    const restored = restoredNow();
    const steps = body.querySelector(".tr-steps");
    if (restored && steps && view === "deal") {
      steps.insertAdjacentHTML("afterend", strip(restored, restored.key === dealKey()));
      body.querySelector("[data-tp-dismiss]")?.addEventListener("click", () => { s.tradePocketRestored = null; g("renderTradeRoom")?.(); });
    }
  }

  globalThis.TradePocket = {render, open, load, afterBuilder, goneTiles, listMarkup, builderDeal, restore, remove, setRemind, legalityStatus, ask,
    get data() { return pocket.data; }};
})();
