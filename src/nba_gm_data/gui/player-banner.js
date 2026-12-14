/* The player card's banner additions and the career tab's closest players (UI notes 10-13, 2026-12-11).

   Banner (section.player-page-identity):
     playstyle label   detail.archetype      his archetype in 2K's build-name words (player_archetype.py), a subheading
                                             above his position line; hover reads what each word means
     trophy case       detail.trophies       one small ribbon per award, a cup per title, beside the label; hover
                                             names the award and season (hall_of_fame.trophy_case)
     injury            detail.injury_now     the injury he is out with now and when he is expected back, marked
                                             with the game's red cross (app_actions.current_injury)
   Career tab:
     closest players   the player_closest action (player_similarity.py): the three players most like him in size,
                                             skill and playstyle, headshots and names; a click opens that card. */
(() => {
  "use strict";
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const call = (name, ...args) => { try { return typeof globalThis[name] === "function" ? globalThis[name](...args) : undefined; } catch { return undefined; } };
  const app = () => (typeof state !== "undefined" ? state : null);
  const shortSeason = (season) => String(season || "").replace(/^(\d{2})(\d{2})-(\d{2})$/, "$2-$3");

  // ---------- Playstyle label.
  function archetype(detail) {
    const value = detail?.archetype;
    if (!value?.label) return "";
    const meaning = (value.words || []).map((item) => `${item.word}: ${item.meaning}`).join("\n");
    const tip = `${meaning}\n\nRead from his skills and what he chooses to do, compared with players of his size.`;
    return `<span class="pb-archetype" tabindex="0" title="${esc(tip)}" aria-label="${esc(`Playstyle: ${value.label}. ${meaning.replace(/\n/g, ". ")}`)}">${esc(value.label)}</span>`;
  }

  // ---------- Trophy case: a gold cup for a title, a ribbon for each award, coloured by the award.
  const TONE = {
    TITLE: "gold", MVP: "gold", FMVP: "gold", ALL_NBA_1: "gold", ALL_NBA_2: "silver", ALL_NBA_3: "bronze",
    DPOY: "blue", ALL_DEF_1: "blue", ALL_DEF_2: "blue-2", ROY: "green", SMOY: "green", MIP: "green",
    POTM: "gold", POTW: "silver", ROTM: "green",
  };
  const RIBBON = `<svg viewBox="0 0 12 16" aria-hidden="true"><path class="pb-tail" d="M3.2 8.5 L1.6 15.4 L4.4 13.8 L6 15.8 L6 9.6 Z M8.8 8.5 L10.4 15.4 L7.6 13.8 L6 15.8 L6 9.6 Z"/><circle class="pb-rosette" cx="6" cy="5.6" r="5"/><circle class="pb-core" cx="6" cy="5.6" r="2.4"/></svg>`;
  const CUP = `<svg viewBox="0 0 12 16" aria-hidden="true"><path class="pb-rosette" d="M2.2 1.2 H9.8 V5.4 C9.8 8 8.2 9.6 6.9 9.9 V12 H8.8 V14.6 H3.2 V12 H5.1 V9.9 C3.8 9.6 2.2 8 2.2 5.4 Z"/><path class="pb-handle" d="M2.2 2.4 H0.8 V4.6 C0.8 5.8 1.6 6.6 2.6 6.9 M9.8 2.4 H11.2 V4.6 C11.2 5.8 10.4 6.6 9.4 6.9"/></svg>`;
  // In-season honors are many, so each kind is one medal with its count (hall_of_fame._period_trophies).
  const MEDAL = `<svg viewBox="0 0 12 16" aria-hidden="true"><path class="pb-tail" d="M2.6 0.6 H5.2 L6.8 6 H4.4 Z M9.4 0.6 H6.8 L5.2 6 H7.6 Z"/><circle class="pb-rosette" cx="6" cy="10.4" r="5"/><path class="pb-core" d="M6 7.4 L6.9 9.3 L9 9.6 L7.5 11 L7.9 13.1 L6 12.1 L4.1 13.1 L4.5 11 L3 9.6 L5.1 9.3 Z"/></svg>`;
  function honorMedal(row) {
    const all = row.when || [];
    const when = all.length > 6 ? `latest ${all.slice(-6).join(", ")}` : all.join(", ");
    const name = row.count > 1 ? `${row.label} ×${row.count}` : row.label;
    const text = `${name} · ${when}`;
    return `<span class="pb-trophy pb-honor is-${TONE[row.code]}" role="listitem" tabindex="0" title="${esc(text)}" aria-label="${esc(text)}">${MEDAL}<b aria-hidden="true">×${Number(row.count)}</b></span>`;
  }
  function trophies(detail) {
    const rows = Array.isArray(detail?.trophies) ? detail.trophies : [];
    if (!rows.length) return "";
    const counts = rows.reduce((all, row) => ({...all, [row.code]: (all[row.code] || 0) + (row.count || 1)}), {});
    const summary = Object.entries(counts).map(([code, count]) => `${count} × ${rows.find((row) => row.code === code).label}`).join(", ");
    return `<span class="pb-trophies" role="list" aria-label="${esc(`Trophy case: ${summary}`)}">${rows.map((row) => {
      if (row.count) return honorMedal(row);
      const text = `${row.label} · ${shortSeason(row.season)}`;
      return `<span class="pb-trophy is-${TONE[row.code] || "silver"}${row.code === "TITLE" ? " is-title" : ""}" role="listitem" tabindex="0" title="${esc(text)}" aria-label="${esc(text)}">${row.code === "TITLE" ? CUP : RIBBON}</span>`;
    }).join("")}</span>`;
  }

  // ---------- Injury: out now, and when he is expected back.
  function injury(detail) {
    const now = detail?.injury_now;
    if (!now?.label) return "";
    const back = now.return_date ? (call("formatDashboardShortDate", now.return_date) || now.return_date) : "";
    const games = Number(now.games_left);
    const count = Number.isFinite(games) && games > 0 ? `about ${games} game${games === 1 ? "" : "s"}` : "";
    const when = back ? `back ${back}${count ? ` (${count})` : ""}` : count;
    const text = `Out: ${now.label}${when ? ` · ${when}` : ""}`;
    return `<p class="pb-injury" title="${esc(text)}"><span class="season-injury-status" aria-hidden="true"><span>✚</span></span><span>${esc(text)}</span></p>`;
  }

  // The first line of the banner's name block: the label with the trophy case beside it.
  function headline(detail) {
    const parts = archetype(detail) + (globalThis.ProspectComps?.peak?.(detail) || "") + trophies(detail);
    return parts ? `<p class="pb-headline">${parts}</p>` : "";
  }

  // ---------- Closest players (career tab).
  const found = new Map();   // per save, day and player: the action's rows
  const keyOf = (id) => `${app()?.currentSave || ""}|${app()?.home?.save?.current_date || ""}|${id}`;
  function closestRows(rows) {
    if (!rows?.length) return `<p class="pp-none">No close matches.</p>`;
    return `<ol class="pb-closest-list">${rows.map((row) => {
      const face = call("playerHeadshotMarkup", {name: row.name, headshot_url: row.headshot_url}, "pb-closest-face") || "";
      const logo = row.team_abbrev ? call("teamLogoSrc", row.team_abbrev) : "";
      const tip = `${row.name}: ${row.likeness} out of 100 alike in size, skill and playstyle${row.label ? `\n${row.label}` : ""}`;
      return `<li><button type="button" class="pb-closest-player" data-closest-player="${esc(row.player_id)}" title="${esc(tip)}"><span class="pb-closest-shot">${face}${logo ? `<img class="pb-closest-team" src="${esc(logo)}" alt="" loading="lazy" decoding="async">` : ""}</span><span class="pb-closest-text"><b>${esc(row.name)}</b>${row.label ? `<small>${esc(row.label)}</small>` : ""}</span></button></li>`;
    }).join("")}</ol>`;
  }
  function closest(detail) {
    if (!detail?.player_id || detail.is_prospect) return "";
    const known = found.get(keyOf(detail.player_id));
    return `<section class="pb-closest" data-pb-closest="${esc(detail.player_id)}"${known ? " data-loaded" : ""}><h4>Closest players</h4><div class="pb-closest-body">${known ? closestRows(known) : `<p class="pp-none" role="status">Finding them…</p>`}</div></section>`;
  }
  const asked = new Map();
  function fetchClosest(id) {
    const key = keyOf(id);
    if (found.has(key)) return Promise.resolve(found.get(key));
    if (!asked.has(key)) {
      asked.set(key, Promise.resolve(call("action", "player_closest", {...(call("savePayload") || {}), player_id: id}))
        .then((result) => { found.set(key, result?.closest || []); return found.get(key); })
        .finally(() => asked.delete(key)));
    }
    return asked.get(key);
  }
  function loadClosest() {
    if (typeof document === "undefined") return;
    for (const node of document.querySelectorAll("[data-pb-closest]:not([data-loaded]):not([data-loading])")) {
      const id = node.dataset.pbClosest;
      node.dataset.loading = "1";
      fetchClosest(id).then((rows) => {
        for (const target of document.querySelectorAll(`[data-pb-closest="${CSS.escape(id)}"]`)) {
          target.dataset.loaded = "1"; delete target.dataset.loading;
          target.querySelector(".pb-closest-body").innerHTML = closestRows(rows);
        }
      }).catch(() => { delete node.dataset.loading; node.dataset.loaded = "1"; node.querySelector(".pb-closest-body").innerHTML = `<p class="pp-none">Could not find them.</p>`; });
    }
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      const button = event.target.closest?.("[data-closest-player]");
      if (!button) return;
      event.preventDefault();
      call("dashboardPlayerCard", button.dataset.closestPlayer);
    });
    let frame = 0;
    const watch = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(loadClosest); });
    const start = () => watch.observe(document.body, {childList: true, subtree: true});
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }

  if (typeof window !== "undefined") window.PlayerBanner = Object.freeze({archetype, trophies, injury, headline, closest, closestRows,
    // Asked with his card when his page opens (app-player-card.js), so it is part of the press (pass 2, 2026-12-13).
    prefetch: (id) => fetchClosest(id).catch(() => {})});
})();
