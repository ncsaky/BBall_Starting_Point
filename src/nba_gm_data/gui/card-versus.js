/* card-versus.js: compare on the player card itself (UI notes Dec 10; user: "after using compare through some popup to
   choose who to compare to, once chosen all it does is show two different icons (the default for the player's card we
   are on and like a white diamond for the comparing player) on the IQR bars ... maybe some fades for the health and
   hotspots (we already do a fade in the trade analysis for the hotspots)").

   The card's Compare button (bottom right, the same place on every tab) opens a small pop-up to choose the other
   player. Once chosen, the card stays his and gains the other player's marks:
     Ratings     a white diamond for the other player on every range bar, his dot unchanged
     Header      a white diamond on the Overall, Offense and Defense bars
     Career      the other player's career line under the career table, and his projection on the chart
     Hotspots    the two players' maps fade from one to the other (or hold either one)
     Health      the two body maps fade the same way
   A chip at the bottom left names the other player and clears the comparison. Nothing above it moves.
   Every number comes from the same player_card payload the card already loads. */
(function () {
  "use strict";
  const g = () => globalThis;
  const app = () => (typeof state !== "undefined" ? state : null);
  const esc = (v) => (typeof g().escapeHtml === "function" ? g().escapeHtml(v) : String(v ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const DIAMOND = "◆";

  // Which comparison is on: {save, base, other}. One at a time; it belongs to the base player's card only.
  function current(baseId) {
    const pick = app()?.cardVersus;
    if (!pick || pick.save !== String(app()?.currentSave || "")) return null;
    return baseId == null || String(pick.base) === String(baseId) ? pick : null;
  }

  // ---------- The ratings: every row of the other player's profile, by the row's id (S01, P02, F01.recognition ...).
  function profileRows(profile) {
    const out = new Map();
    for (const layer of profile?.layers || []) {
      for (const group of layer.groups || []) {
        for (const row of group.entries || []) if (row?.id) out.set(String(row.id), row);
        for (const pair of group.pairs || []) for (const row of [pair.read, pair.delivery]) if (row?.id) out.set(String(row.id), row);
      }
    }
    return out;
  }
  // Pure: where a value sits on a range bar drawn from lo to hi, in percent.
  function at(value, lo, hi) {
    if (!(hi > lo) || num(value) == null) return null;
    return clamp((Number(value) - lo) / (hi - lo) * 100, 0, 100);
  }
  function markRatings(card, other) {
    const rows = profileRows(other.inputs_profile);
    const name = other.name || "Other player";
    for (const track of card.querySelectorAll(".pc4-rg[data-pc4-id]")) {
      const row = rows.get(track.dataset.pc4Id);
      const left = row ? at(row.value, Number(track.dataset.lo), Number(track.dataset.hi)) : null;
      if (left == null) continue;
      const shown = row.kind === "propensity" ? `${Math.round(row.value * 100)}%` : row.kind === "measure" ? `${Number(row.value).toFixed(1)} ${row.unit || ""}`.trim() : String(Math.round(row.value));
      track.insertAdjacentHTML("beforeend", `<i class="pc4-rg-vs pcv-mark" style="left:${left.toFixed(2)}%" title="${esc(`${name}: ${shown}`)}"></i>`);
    }
    // The tendency mixes: the other player's mix as a thin bar under his.
    for (const box of card.querySelectorAll(".pc4-dist[data-pc4-id]")) {
      const row = rows.get(box.dataset.pc4Id);
      const bar = box.querySelector(".pc4-stackbar");
      if (!row?.value || !bar) continue;
      const keys = (row.outcomes?.length ? row.outcomes : Object.keys(row.value)).filter((key) => key in row.value);
      const seg = typeof PC4_SEG !== "undefined" ? PC4_SEG : ["--pc4-seg1", "--pc4-seg2", "--pc4-seg3", "--pc4-seg4", "--pc4-seg5"];
      bar.insertAdjacentHTML("afterend", `<div class="pc4-stackbar pcv-mark pcv-mix" title="${esc(name)}">${keys.map((key, i) => `<i style="width:${(row.value[key] * 100).toFixed(2)}%;background:var(${seg[i % 5]})" title="${esc(`${name}: ${String(key).replace(/_/g, " ")} ${Math.round(row.value[key] * 100)}%`)}"></i>`).join("")}</div>`);
    }
    for (const legend of card.querySelectorAll(".pc4-legend-range")) {
      legend.insertAdjacentHTML("beforeend", `<span class="pcv-mark pcv-key"><i class="pc4-key vs"></i>${esc(name)}</span>`);
    }
  }

  // ---------- The header's Overall, Offense and Defense bars.
  function markHeader(card, other) {
    const page = card.querySelector(".px");
    if (page) { g().PlayerStrip?.markBar?.(page, other); return; }
    const header = other.inputs_profile?.header;
    const values = header ? {OVR: header.ovr, OFF: header.off, DEF: header.def} : {OVR: other.ratings?.overall, OFF: other.ratings?.offense, DEF: other.ratings?.defense};
    const floor = typeof PLAYER_BAR_FLOOR !== "undefined" ? PLAYER_BAR_FLOOR : 60, ceiling = typeof PLAYER_BAR_CEILING !== "undefined" ? PLAYER_BAR_CEILING : 98;
    for (const item of card.querySelectorAll(".player-page-identity .player-summary-rating")) {
      const label = item.querySelector("small")?.textContent?.trim();
      const value = num(values[label]);
      const track = item.querySelector(".player-rating-bar > i");
      if (value == null || !track) continue;
      track.insertAdjacentHTML("beforeend", `<em class="pcv-mark pcv-bar-mark" style="left:${clamp((value - floor) / (ceiling - floor) * 100, 0, 100).toFixed(1)}%" title="${esc(`${other.name}: ${value.toFixed(1)}`)}"></em>`);
    }
  }

  // ---------- Hotspots and health: the two players' panels in one place, fading from one to the other.
  const FADES = [["him", "base"], ["auto", "Fade"], ["other", "other"]];
  function fadeWrap(panel, mine, theirs) {
    if (!panel || panel._pcvOriginal != null) return;
    panel._pcvOriginal = panel.innerHTML;
    const fade = ["him", "other"].includes(app()?.cardVersusFade) ? app().cardVersusFade : "auto";
    panel.innerHTML = `<div class="pcv-fade" data-fade="${fade}"><div class="pcv-layer is-him">${mine}</div><div class="pcv-layer is-other">${theirs}</div></div>`;
  }
  function fadeUnwrap(card) {
    for (const panel of card.querySelectorAll(".pcv-faded")) {
      if (panel._pcvOriginal != null) panel.innerHTML = panel._pcvOriginal;
      panel._pcvOriginal = null;
      panel.classList.remove("pcv-faded");
    }
  }
  function markFades(card, base, other) {
    const court = card.querySelector(".player-card-page--hotspots .player-overview-court");
    if (court && other.spatial_profile && typeof g().spatialHeatmapMarkup === "function") {
      fadeWrap(court, court.innerHTML, g().spatialHeatmapMarkup(other.spatial_profile, {compact: true}));
      court.classList.add("pcv-faded");
    }
    const health = card.querySelector(".player-card-page--health");
    if (health && typeof g().injuryBodyMapPanel === "function") {
      fadeWrap(health, health.innerHTML, card.querySelector(".px") && g().PlayerStrip ? g().PlayerStrip.health(other) : g().injuryBodyMapPanel(other));
      health.classList.add("pcv-faded");
    }
  }
  function fadeSwitch(base, other) {
    const fade = ["him", "other"].includes(app()?.cardVersusFade) ? app().cardVersusFade : "auto";
    const label = (key, text) => (key === "him" ? (base.name || "This player") : key === "other" ? (other.name || "Other player") : text);
    return `<span class="pcv-fade-switch" role="group" aria-label="Which player's maps">${FADES.map(([key, text]) => `<button type="button" data-pcv-fade="${key}" aria-pressed="${fade === key}">${key === "other" ? `<i aria-hidden="true">${DIAMOND}</i>` : ""}${esc(label(key, text))}</button>`).join("")}</span>`;
  }

  // ---------- Career: his line under the table, his projection on the chart (player-career.js draws both).
  function markCareer(card, other) {
    const career = g().PlayerCareer;
    if (!career?.setVersus) return;
    for (const block of card.querySelectorAll("[data-pp-career]")) career.setVersus(block, {id: other.player_id ?? other.id, name: other.name, career: other.career_seasons || []});
    for (const section of card.querySelectorAll("[data-pp-outlook]")) career.setVersus(section, {id: other.player_id ?? other.id, name: other.name});
  }
  function clearCareer(card) {
    const career = g().PlayerCareer;
    if (!career?.setVersus) return;
    for (const node of card.querySelectorAll("[data-pp-career], [data-pp-outlook]")) if (node.dataset.ppVersus || node.dataset.ppVersusId) career.setVersus(node, null);
  }

  // ---------- The foot: the chip (and on Hotspots and Health the fade switch) at the left; the buttons stay right.
  function markFoot(card, base, other) {
    const foot = card.querySelector(".player-page-foot");
    if (!foot) return;
    foot.insertAdjacentHTML("afterbegin", `<span class="pcv-mark pcv-left"><span class="pcv-chip"><i aria-hidden="true">${DIAMOND}</i>${esc(other.name || "Other player")}<button type="button" data-pcv-clear aria-label="${esc(`Stop comparing with ${other.name || "this player"}`)}" title="Stop comparing">×</button></span>${fadeSwitch(base, other)}</span>`);
  }

  function baseIdOf(card) {
    return card?.querySelector?.("[data-card-versus]")?.dataset.cardVersus || "";
  }
  function strip(card) {
    card.querySelectorAll(".pcv-mark").forEach((node) => node.remove());
    fadeUnwrap(card);
    clearCareer(card);
  }
  // Draw (or take away) the comparison on one open card.
  function apply(card) {
    if (!card?.querySelector) return;
    const baseId = baseIdOf(card);
    strip(card);
    const pick = baseId ? current(baseId) : null;
    if (!pick) return;
    const cache = app()?.playerCardDetails || {};
    const base = cache[baseId], other = cache[pick.other];
    if (!base || !other) return;
    markRatings(card, other);
    markHeader(card, other);
    markFades(card, base, other);
    markCareer(card, other);
    markFoot(card, base, other);
    card.dispatchEvent?.(new CustomEvent("pcv:applied", {bubbles: true}));
    try { g().dispatchEvent?.(new Event("resize")); } catch { /* the courts refit on their own */ }
  }
  function applyAll() {
    if (typeof document === "undefined") return;
    document.querySelectorAll(".clipboard-player-card").forEach(apply);
  }

  async function choose(baseId, otherId) {
    const st = app();
    if (!st || !baseId || !otherId || String(baseId) === String(otherId)) return false;
    try { await g().loadPlayerCardDetail(String(otherId)); } catch { return false; }
    if (!st.playerCardDetails?.[String(otherId)]) { g().showToast?.("That player could not be loaded.", true); return false; }
    st.cardVersus = {save: String(st.currentSave || ""), base: String(baseId), other: String(otherId)};
    remember(otherId);
    closePicker();
    applyAll();
    return true;
  }
  function clear() {
    const st = app();
    if (st) st.cardVersus = null;
    applyAll();
  }

  // ---------- The pop-up that chooses the other player: a search over the league, and a few likely names.
  const recent = [];
  function remember(id) {
    id = String(id);
    const atIndex = recent.indexOf(id);
    if (atIndex >= 0) recent.splice(atIndex, 1);
    recent.unshift(id);
    recent.length = Math.min(recent.length, 5);
  }
  // Pure: likely comparisons for a player. Players at his position closest to his overall first, then the rest.
  function suggestions(base, list, limit = 6) {
    const me = String(base?.id ?? "");
    const target = num(base?.ovr) ?? 0;
    const pos = String(base?.position || "");
    const others = list.filter((row) => String(row.id) !== me && num(row.ovr) != null);
    const near = (a, b) => Math.abs(num(a.ovr) - target) - Math.abs(num(b.ovr) - target);
    const same = others.filter((row) => pos && row.position === pos).sort(near);
    const rest = others.filter((row) => !(pos && row.position === pos)).sort(near);
    return [...same, ...rest].slice(0, limit);
  }
  // Pure: your own players, best first (UI notes Dec 11: "a category here of just your team's other players").
  function teammates(base, list, team) {
    const me = String(base?.id ?? "");
    return team ? list.filter((row) => row.team === team && String(row.id) !== me).sort((a, b) => (num(b.ovr) ?? -1) - (num(a.ovr) ?? -1)) : [];
  }

  let picker = null;
  let hits = [];
  let active = 0;
  let opener = null;
  function rowButton(row, attr = "data-pcv-pick") {
    const meta = [row.position, row.team].filter(Boolean).join(" · ");
    return `<li><button type="button" ${attr}="${esc(row.id)}"><span>${esc(row.name)}</span><small>${esc(meta)}${num(row.ovr) != null ? `<b>${Number(row.ovr).toFixed(1)}</b>` : ""}</small></button></li>`;
  }
  async function paintSuggestions(baseId) {
    if (!picker) return;
    const holder = picker.querySelector(".pcv-suggest");
    const list = (await g().PlayerCompare?.finderRows?.()) || [];
    if (!picker || !holder) return;
    const byId = new Map(list.map((row) => [String(row.id), row]));
    const base = byId.get(String(baseId)) || {id: baseId};
    const detail = app()?.playerCardDetails?.[String(baseId)];
    if (detail) Object.assign(base, {position: base.position || detail.position, ovr: base.ovr ?? detail.inputs_profile?.header?.ovr});
    const seen = new Set([String(baseId)]);
    const again = recent.filter((id) => !seen.has(id) && byId.has(id)).map((id) => byId.get(id));
    again.forEach((row) => seen.add(String(row.id)));
    // Your players in two columns (the team is the heading, so each shows its position and overall only).
    const team = typeof g().userTeam === "function" ? String(g().userTeam() || "") : "";
    const ours = teammates(base, list.filter((row) => !seen.has(String(row.id))), team);
    ours.forEach((row) => seen.add(String(row.id)));
    const close = suggestions(base, list.filter((row) => !seen.has(String(row.id))));
    holder.innerHTML = `${again.length ? `<h4>Compared before</h4><ul>${again.map((row) => rowButton(row)).join("")}</ul>` : ""}`
      + `${ours.length ? `<h4>Your team</h4><ul class="pcv-team">${ours.map((row) => rowButton({...row, team: ""})).join("")}</ul>` : ""}`
      + `${close.length ? `<h4>${esc(base.position ? `Closest ${base.position}s by overall` : "Closest by overall")}</h4><ul>${close.map((row) => rowButton(row)).join("")}</ul>` : ""}`;
  }
  async function showHits(baseId) {
    const input = picker?.querySelector("[data-pcv-search]");
    if (!input) return;
    const list = (await g().PlayerCompare?.finderRows?.()) || [];
    if (!picker || picker.querySelector("[data-pcv-search]") !== input) return;
    hits = g().PlayerCompare?.search?.(input.value, list, [String(baseId)], 8) || [];
    active = 0;
    const box = picker.querySelector(".pcv-hits");
    const suggest = picker.querySelector(".pcv-suggest");
    const typed = Boolean(input.value.trim());
    if (suggest) suggest.hidden = typed;
    box.hidden = !typed;
    box.innerHTML = hits.length ? hits.map((row, i) => rowButton(row).replace("<li>", `<li class="${i === active ? "is-active" : ""}">`)).join("") : `<li class="pcv-none">No player found</li>`;
  }
  function markActive() {
    picker?.querySelectorAll(".pcv-hits > li").forEach((li, i) => li.classList.toggle("is-active", i === active));
  }
  function closePicker() {
    if (!picker) return;
    picker.remove();
    picker = null;
    document.removeEventListener("keydown", onKey, true);
    try { opener?.focus?.(); } catch { /* the opener is gone */ }
    opener = null;
  }
  function onKey(event) {
    if (event.key !== "Escape" || !picker) return;
    event.preventDefault(); event.stopPropagation();
    closePicker();
  }
  function openPicker(baseId) {
    closePicker();
    const detail = app()?.playerCardDetails?.[String(baseId)];
    opener = document.activeElement;
    picker = document.createElement("div");
    picker.className = "pcmp-root pcv-root";
    picker.innerHTML = `<div class="pcmp pcv-pick" role="dialog" aria-modal="true" aria-labelledby="pcvTitle"><header><h3 id="pcvTitle">${esc(`Compare ${detail?.name || "him"} with`)}</h3><button type="button" class="pcmp-close" data-pcv-close aria-label="Close" title="Close">×</button></header>
      <div class="pcv-pick-body"><input type="search" class="pcmp-input" data-pcv-search placeholder="Any player in the league" aria-label="Find a player to compare with" autocomplete="off"><ul class="pcv-hits" hidden></ul><div class="pcv-suggest"><p class="pcv-wait" role="status">Loading players…</p></div></div></div>`;
    document.body.append(picker);
    picker.addEventListener("click", (event) => {
      if (event.target === picker || event.target.closest("[data-pcv-close]")) { closePicker(); return; }
      const pick = event.target.closest("[data-pcv-pick]");
      if (pick) choose(baseId, pick.dataset.pcvPick);
    });
    picker.addEventListener("input", (event) => { if (event.target.closest("[data-pcv-search]")) showHits(baseId); });
    picker.addEventListener("keydown", (event) => {
      if (!event.target.closest("[data-pcv-search]")) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (!hits.length) return;
        event.preventDefault();
        active = (active + (event.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length;
        markActive();
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (hits[active]) choose(baseId, hits[active].id);
      }
    });
    document.addEventListener("keydown", onKey, true);
    picker.querySelector("[data-pcv-search]").focus();
    paintSuggestions(baseId);
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("click", (event) => {
      const open = event.target.closest?.("[data-card-versus]");
      if (open) { event.preventDefault(); openPicker(open.dataset.cardVersus); return; }
      if (event.target.closest?.("[data-pcv-clear]")) { event.preventDefault(); clear(); return; }
      const fade = event.target.closest?.("[data-pcv-fade]");
      if (fade) {
        const st = app();
        if (st) st.cardVersusFade = fade.dataset.pcvFade;
        const card = fade.closest(".clipboard-player-card") || document;
        card.querySelectorAll(".pcv-fade").forEach((box) => { box.dataset.fade = fade.dataset.pcvFade; });
        card.querySelectorAll("[data-pcv-fade]").forEach((button) => button.setAttribute("aria-pressed", String(button === fade || button.dataset.pcvFade === fade.dataset.pcvFade)));
      }
    });
  }

  g().CardVersus = Object.freeze({apply, applyAll, choose, clear, current, openPicker, closePicker, suggestions, teammates, at, profileRows});
})();
