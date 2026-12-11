/* Draft prospects' playstyle labels and "Plays like" comparisons (prospect_comps.py; 2026-12-11).

   Prospect card
     banner      detail.archetype (his game now, shown by PlayerBanner.headline) and detail.archetype_peak (his
                 likely label at his peak, from the game's development forecast), added here after an arrow
     Plays like  detail.plays_like: the three prime-age players closest to his projected peak in size, skill and
                 playstyle, drawn with the closest-players strip's markup (a click opens that player's card)
   Prospect lists
     Style       row.style {now, peak, peak_age}: the peak label in one column (or a line of Home's prospect
                 cells), today's on hover
   Draft night
     the pick announcement's detail line gets the same label */
(() => {
  "use strict";
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const SOURCE = "From your scouts' read and the game's development forecast.";

  // The hover text for a prospect's two labels.
  function tip(now, peak, age) {
    const lines = [now ? `Today: ${now}` : "", peak ? `At ${age || "his peak"}: ${peak}` : ""].filter(Boolean);
    return lines.length ? `${lines.join("\n")}\n\n${SOURCE}` : "";
  }

  // ---------- Prospect card banner: "→ [peak label] at 26" after today's label (only when it differs).
  function peak(detail) {
    const top = detail?.archetype_peak;
    if (!detail?.is_prospect || !top?.label || top.label === detail.archetype?.label) return "";
    const words = (top.words || []).map((item) => `${item.word}: ${item.meaning}`).join("\n");
    const text = `His likely playstyle at ${top.age}${words ? `:\n${words}` : ""}\n\n${SOURCE}`;
    return `<span class="pc-peak" tabindex="0" title="${esc(text)}" aria-label="${esc(`At ${top.age}: ${top.label}`)}"><i aria-hidden="true">→</i><span class="pc-peak-label">${esc(top.label)}</span><small>at ${esc(top.age)}</small></span>`;
  }

  // ---------- Prospect card: "Plays like", the closest-players strip for his projected peak.
  function playsLike(detail) {
    const rows = Array.isArray(detail?.plays_like) ? detail.plays_like : [];
    if (!detail?.is_prospect || !rows.length) return "";
    const age = detail.archetype_peak?.age;
    const head = `The players in their prime closest to his projected game${age ? ` at ${age}` : ""}: size, skill and playstyle. ${SOURCE}`;
    const body = globalThis.PlayerBanner?.closestRows?.(rows) || "";
    return `<section class="pb-closest pc-plays-like"><h4 title="${esc(head)}">Plays like</h4><div class="pb-closest-body">${body}</div></section>`;
  }

  // ---------- Prospect lists: the label in one column (his peak; today's on hover).
  const label = (row) => row?.style?.peak || row?.style?.now || "";
  function styleCell(row) {
    const text = label(row);
    if (!text) return "—";
    return `<span class="pc-style" title="${esc(tip(row.style.now, row.style.peak, row.style.peak_age))}">${esc(text)}</span>`;
  }

  // Home's prospect cells: the same label as a line under his position, age and school.
  function cellLine(row) {
    const text = label(row);
    return text ? `<small class="pc-cell-style" title="${esc(tip(row.style.now, row.style.peak, row.style.peak_age))}">${esc(text)}</small>` : "";
  }

  // ---------- Draft night: the label for the announced pick, found on the board by prospect id.
  function pickLabel(prospect, rows) {
    const id = String(prospect?.id ?? prospect?.prospect_id ?? "");
    const row = id ? (rows || []).find((item) => String(item.id) === id) : null;
    return label(row);
  }

  const api = Object.freeze({peak, playsLike, styleCell, cellLine, label, tip, pickLabel});
  if (typeof window !== "undefined") window.ProspectComps = api;
  if (typeof module !== "undefined") module.exports = api;
})();
