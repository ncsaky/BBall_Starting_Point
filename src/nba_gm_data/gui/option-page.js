/* option-page.js: the player card's first tab for a pending rookie-scale or team option (user, 2026-12-01: the option
   page should look and work like the contract negotiation page). Same three columns as Contract talks (contract-talks.js):
   The read, The decision, Your move; the moves are the same big buttons with their consequences beside them. The decision
   itself is the game's own (decideOffseasonOption in app-draft-offseason.js); this file only draws the page. */
(function () {
  "use strict";
  const KINDS = ["rookie_option", "team_option"];
  const esc = (v) => (typeof escapeHtml === "function" ? escapeHtml(v) : String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const money = (v) => `$${Number(v).toFixed(1)}M`;
  const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  // The page's moves are drawn again in the bottom-right action area (talk-dock.js), in place of the sim buttons.
  const dock = (kind, items) => `data-dock="${kind}" data-dock-hint="${esc(items.map((x) => x[1]).join(". "))}" data-dock-sub="${esc(items[0]?.[1] || "")}"`;
  const fx = (items) => items.map(([tone, text]) => `<span class="ct-fx"><i class="is-${tone}" aria-hidden="true"></i>${esc(text)}</span>`).join("");

  // Every option decision on the user's team: set-the-roster items (preseason) and the offseason checklist (June).
  function items() {
    const app = typeof state !== "undefined" ? state : null;
    return [...(app?.data?.freeagency?.offseason_checklist?.items || []), ...(app?.data?.setRoster?.items || [])]
      .filter((item) => KINDS.includes(item.kind));
  }
  // The option waiting on this player, or one he has just been decided on (so the page can say what happened).
  function itemFor(detail) {
    const id = detail?.player_id ?? detail?.id;
    if (!id || detail?.is_prospect) return null;
    const mine = items().filter((item) => String(item.player_id) === String(id));
    return mine.find((item) => item.status === "pending") || null;
  }
  const isRookie = (item) => item.kind === "rookie_option";
  const label = (item) => (isRookie(item) ? "Rookie option" : "Team option");

  function days(item) {
    const app = typeof state !== "undefined" ? state : null;
    const today = String(app?.home?.save?.current_date || "").slice(0, 10);
    if (!today || !item.deadline) return null;
    const diff = Math.round((Date.parse(`${item.deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
    return Number.isFinite(diff) ? diff : null;
  }
  // "2027-28" -> "26-27": the season before the option year, the last one he is under contract for if you decline.
  const priorSeason = (s) => { const m = /^(\d{4})-(\d{2})$/.exec(String(s || "")); return m ? seasonWords(`${Number(m[1]) - 1}-${String((Number(m[2]) + 99) % 100).padStart(2, "0")}`) : "this season"; };
  const dateWords = (iso) => (typeof shortDate === "function" ? shortDate(iso) : String(iso || ""));
  const seasonWords = (s) => (typeof shortSeasonLabel === "function" ? shortSeasonLabel(s) : String(s || ""));

  function readMarkup(detail, item) {
    const coach = detail.inputs_profile?.coach || {};
    const header = detail.inputs_profile?.header;
    const ovr = num(header ? header.ovr : detail.ratings?.overall);
    const off = num(header ? header.off : detail.ratings?.offense);
    const def = num(header ? header.def : detail.ratings?.defense);
    const bar = (name, v) => `<div class="ct-prio"><span class="ct-prio-name">${name}</span><span class="ct-prio-bar"><i style="width:${v == null ? 0 : Math.max(0, Math.min(99, v))}%"></i></span><span class="ct-prio-q is-on">${v == null ? "—" : v.toFixed(1)}</span></div>`;
    const current = (detail.salary_seasons || []).find((row) => num(row.salary_millions) > 0);
    const raise = current ? Number(item.salary_millions) - Number(current.salary_millions) : null;
    const row = (name, value, tip = "") => `<div class="ct-relrow"${tip ? ` title="${esc(tip)}"` : ""}><span>${name}</span><b class="ct-status">${esc(value)}</b></div>`;
    const minutes = num(coach.minutes_projection);
    return `<section class="ct-col ct-read" aria-label="The read">
      <h4 class="ct-h">The read</h4>
      ${row("Option", label(item), globalThis.ExceptionHelp?.title(item.kind))}
      ${row("Age", detail.age != null ? `${detail.age}` : "—")}
      ${minutes != null ? row("Coach's minutes", `${minutes.toFixed(1)} a game`) : ""}
      ${raise != null ? row("Raise next season", `${raise >= 0 ? "+" : "−"}${money(Math.abs(raise))}`) : ""}
      <h4 class="ct-h">What you would keep</h4>
      <div class="ct-prios">${bar("Overall", ovr)}${bar("Offense", off)}${bar("Defense", def)}</div>
    </section>`;
  }

  function decisionMarkup(detail, item) {
    const left = days(item);
    const due = left == null ? "" : left <= 0 ? "Due today" : `${left} day${left === 1 ? "" : "s"} left`;
    const seasons = (detail.salary_seasons || []).filter((row) => num(row.salary_millions) > 0);
    const lastPaid = seasons.length ? seasonWords(seasons[0].season) : "";
    const chart = typeof approvedCapShareChart === "function" ? approvedCapShareChart(detail, {}) : "";
    return `<section class="ct-col ct-talks" aria-label="The decision">
      <div class="ct-title"><h4 class="ct-h">The decision</h4><span class="ct-moodnow"><b>${esc(due)}</b></span></div>
      <div class="ct-relrow"><span>Deadline</span><b class="ct-status">${esc(dateWords(item.deadline))}</b></div>
      <div class="ct-relrow"><span>${esc(seasonWords(item.season))} salary</span><b class="ct-status">${esc(money(item.salary_millions))}</b></div>
      ${lastPaid ? `<div class="ct-relrow"><span>${esc(lastPaid)} salary</span><b class="ct-status">${esc(money(seasons[0].salary_millions))}</b></div>` : ""}
      <h4 class="ct-h ct-sub-gap">Four-year payroll</h4>
      <div class="ct-option-chart">${chart}</div>
    </section>`;
  }

  function moveMarkup(detail, item) {
    const rookie = isRookie(item);
    const season = seasonWords(item.season);
    const keepFx = [["good", `He plays ${season}`], ["warn", `${money(item.salary_millions)} on your cap`]];
    const declineFx = rookie
      ? [["bad", `His deal ends after ${priorSeason(item.season)}`], ["warn", "He becomes a free agent"]]
      : [["bad", "He leaves now"], ["good", "You keep his Bird rights"]];
    return `<section class="ct-col ct-move is-formless">
      <div class="ct-head"><h4 class="ct-h">Your move</h4></div>
      <div class="ct-pane"><div class="ct-open">
        <div class="ct-open-row"><button type="button" class="ct-main" data-op-act="keep" ${dock("main", keepFx)}>Keep him</button><span class="ct-fxs">${fx(keepFx)}</span></div>
        <div class="ct-open-row"><button type="button" class="ct-pill" data-op-act="decline" ${dock("more", declineFx)}>Decline</button><span class="ct-fxs">${fx(declineFx)}</span></div>
        <div class="ct-open-row"><button type="button" class="ct-pill" data-compare-open="${esc(item.player_id)}" ${dock("more", [["accent", "Side by side with your players"]])}>Compare</button><span class="ct-fxs">${fx([["accent", "Side by side with your players"]])}</span></div>
      </div></div>
      <p class="ct-gm"><b aria-hidden="true">GM</b><span>${esc(item.text || "Keep him for the option year, or let his deal end.")}</span></p>
    </section>`;
  }

  // After a decision the page says what you chose. The card keeps its first drawing when the app redraws, so the page is
  // filled from the live state each time it is attached (like the contract talks tab), not baked into the card's markup.
  const chosen = new Map();
  function decidedMarkup(id, name) {
    const kept = chosen.get(String(id));
    const words = kept == null ? "Decided" : kept ? "Kept" : "Declined";
    return `<section class="ct-col ct-read"><h4 class="ct-h">Option</h4>
      <div class="ct-relrow"><span>${esc(name || "Decision")}</span><b class="ct-status is-${kept === false ? "bad" : "good"}"><i aria-hidden="true"></i>${esc(words)}</b></div></section>`;
  }

  function pageMarkup(detail, item = itemFor(detail)) {
    if (!item) return "";
    return `<div class="ct ct-option" data-op-host data-op-player="${esc(item.player_id)}"></div>`;
  }

  function render(host) {
    const id = host.dataset.opPlayer;
    const app = typeof state !== "undefined" ? state : null;
    const detail = app?.playerCardDetails?.[id];
    const item = items().find((row) => String(row.player_id) === String(id) && row.status === "pending");
    host.innerHTML = item && detail ? `${readMarkup(detail, item)}${decisionMarkup(detail, item)}${moveMarkup(detail, item)}` : decidedMarkup(id, detail?.name);
  }

  async function decide(host, exercise) {
    const id = host.dataset.opPlayer;
    if (typeof decideOffseasonOption !== "function") return;
    host.setAttribute("aria-busy", "true");
    const before = items().some((item) => String(item.player_id) === String(id) && item.status === "pending");
    try { await decideOffseasonOption(id, exercise); } catch (error) { if (typeof showToast === "function") showToast(error?.message || "That decision could not be made.", true); }
    const still = items().some((item) => String(item.player_id) === String(id) && item.status === "pending");
    if (before && !still) chosen.set(String(id), exercise);
    const live = document.querySelector(`[data-op-host][data-op-player="${CSS.escape(String(id))}"]`) || host;
    live.removeAttribute("aria-busy");
    render(live);
  }

  function attach(root) {
    root?.querySelectorAll?.("[data-op-host]").forEach((host) => {
      if (host._wired) return;
      host._wired = true;
      render(host);
      host.addEventListener("click", (event) => {
        const button = event.target.closest("[data-op-act]");
        if (!button) return;
        event.preventDefault();
        decide(host, button.dataset.opAct === "keep");
      });
    });
  }

  globalThis.OptionPage = Object.freeze({itemFor, pageMarkup, attach, label, items});
})();
