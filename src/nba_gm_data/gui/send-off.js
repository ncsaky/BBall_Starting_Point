/* Send-offs and the Hall of Fame (HALL-OF-FAME, 2026-12-01; board "Next up" item 4).

   Two drawings of a finished career, shared by the season slideshow (the Farewells that open once when the offseason
   starts; the Hall of Fame slide in the year-end recap) and the record book's Hall of Fame view:
     SendOff.card(row)    the farewell: his picture and teams, career totals, what he won, his season-by-season arc
                          and his best season
     SendOff.plaque(row)  a Hall of Fame plaque: picture, name, years, teams and his biggest honours
   A row is one stored career from hall_of_fame.py (`_card`): nothing here computes a game value. The arc's bars are
   that stored career's own season values (what each season's line was worth), drawn without numbers. */
(() => {
  "use strict";
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const logoSrc = (abbrev) => { try { return typeof globalThis.teamLogoSrc === "function" ? globalThis.teamLogoSrc(abbrev) || "" : ""; } catch { return ""; } };
  const logo = (abbrev, cls = "so-logo") => { const src = logoSrc(abbrev); return src ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" decoding="async">` : ""; };
  const thousands = (value) => Number(value || 0).toLocaleString("en-US");
  const one = (value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(1) : "—");
  const year = (season, end = false) => { const m = /^(\d{4})-(\d{2})$/.exec(String(season || "")); return m ? (end ? String(Number(m[1]) + 1) : m[1]) : ""; };
  const span = (row) => (row.first ? `${year(row.first)}–${year(row.last, true)}` : "");
  const AWARD_SHORT = {MVP: "MVP", FMVP: "Finals MVP", DPOY: "Defensive Player", ALL_NBA: "All-NBA", ALL_DEF: "All-Defensive", ROY: "Rookie of the Year", SMOY: "Sixth Man", MIP: "Most Improved"};
  const SEASON_AWARD = {MVP: "MVP", FMVP: "Finals MVP", DPOY: "Defensive Player", ALL_NBA_1: "All-NBA First", ALL_NBA_2: "All-NBA Second", ALL_NBA_3: "All-NBA Third", ALL_DEF_1: "All-Defensive First", ALL_DEF_2: "All-Defensive Second", ROY: "Rookie of the Year", ROTY: "Rookie of the Year", SMOY: "Sixth Man", MIP: "Most Improved"};

  function face(row, cls = "so-face") {
    const src = row.headshot_url || globalThis.RecordBookFaces?.[row.player_id];
    return src ? `<span class="${cls}"><img src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`
      : `<span class="${cls} is-logo">${logo(row.teams?.[0]?.abbrev, "so-face-logo")}</span>`;
  }

  // What he won, biggest first: titles, then his awards (All-NBA counts all three teams).
  function honours(row, limit = 8) {
    const items = [];
    const titles = (row.titles || []).length;
    if (titles) items.push({count: titles, label: titles === 1 ? "Title" : "Titles", code: "TITLE"});
    for (const award of row.awards || []) items.push({count: award.count, label: AWARD_SHORT[award.code] || award.label, code: award.code});
    return items.slice(0, limit);
  }
  const honourTiles = (row, limit) => {
    const items = honours(row, limit);
    return items.length ? `<ul class="so-honours">${items.map((item) => `<li class="${item.code === "TITLE" ? "is-title" : ""}"><b${item.code === "TITLE" ? ' style="color:var(--gm-warn)"' : ""}>${item.count}</b><span>${esc(item.label)}</span></li>`).join("")}</ul>` : "";
  };

  // Teams in the order he joined them, each with his seasons there.
  const teamStrip = (row) => `<ul class="so-teams">${(row.teams || []).map((team) => `<li title="${esc(`${team.abbrev}: ${team.first} to ${team.last}`)}">${logo(team.abbrev)}<span><b>${esc(team.abbrev)}</b><small>${team.seasons}</small></span></li>`).join("")}</ul>`;

  // His career, one bar a season: taller is a better season (box-score value). Title seasons carry a gold cap and
  // his best season is the bright bar.
  function arc(row) {
    const seasons = row.season_values || [];
    if (!seasons.length) return "";
    const titles = new Set(row.titles || []);
    const best = row.best?.season;
    const width = 640, height = 132, top = 10, base = height;
    const max = Math.max(1, ...seasons.map(([, value]) => Number(value) || 0));
    const step = width / seasons.length;
    const bar = Math.max(4, Math.min(26, step * 0.68));
    const bars = seasons.map(([season, value], index) => {
      const h = Math.max(2, (Math.max(0, Number(value) || 0) / max) * (base - top));
      const x = index * step + (step - bar) / 2;
      const cls = season === best ? "is-best" : "";
      const cap = titles.has(season) ? `<rect class="so-arc-title" x="${x.toFixed(1)}" y="${(base - h - 6).toFixed(1)}" width="${bar.toFixed(1)}" height="3.5" rx="1.5"></rect>` : "";
      return `<g><title>${esc(season)}${titles.has(season) ? " · champion" : ""}</title><rect class="so-arc-bar ${cls}" x="${x.toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bar.toFixed(1)}" height="${h.toFixed(1)}" rx="2"></rect>${cap}</g>`;
    }).join("");
    // The first and last seasons sit under the chart as text (an SVG stretched to the card would stretch them).
    const years = `<div class="so-arc-years"><span>${esc(seasons[0][0])}</span>${seasons.length > 1 ? `<span>${esc(seasons[seasons.length - 1][0])}</span>` : ""}</div>`;
    return `<div class="so-arc-box"><svg class="so-arc" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${esc(row.name)}, season by season">
      <line class="so-arc-base" x1="0" x2="${width}" y1="${base}" y2="${base}" vector-effect="non-scaling-stroke"></line>${bars}</svg>${years}</div>`;
  }

  function bestSeason(row) {
    const best = row.best;
    if (!best) return "";
    const awards = (best.awards || []).map((code) => SEASON_AWARD[code]).filter(Boolean);
    return `<table class="so-best"><thead><tr><th class="is-name">Best season</th><th>Team</th><th>G</th><th>PTS</th><th>REB</th><th>AST</th><th class="is-name">Honours</th></tr></thead>
      <tbody><tr><td class="is-name">${esc(best.season)}</td><td><span class="so-team">${logo(best.team)}${esc(best.team)}</span></td><td>${esc(best.games)}</td><td>${one(best.ppg)}</td><td>${one(best.rpg)}</td><td>${one(best.apg)}</td><td class="is-name">${esc(awards.join(" · ") || "—")}</td></tr></tbody></table>`;
  }

  const tiles = (items) => `<ul class="so-tiles">${items.map(([label, value]) => `<li><b>${value}</b><span>${esc(label)}</span></li>`).join("")}</ul>`;

  function card(row) {
    if (!row) return "";
    const totals = row.totals || {}, per = row.per_game || {};
    return `<article class="so-card" data-so-player="${esc(row.player_id)}">
      <header class="so-hero">${face(row, "so-face so-face-xl")}
        <div class="so-hero-text"><p class="so-span">${esc(span(row))}<span>${esc(row.seasons)} seasons</span></p>${teamStrip(row)}</div>
      </header>
      <div class="so-numbers">
        <section><h4>Career</h4>${tiles([["Games", thousands(row.games)], ["Points", thousands(totals.points)], ["Rebounds", thousands(totals.rebounds)], ["Assists", thousands(totals.assists)]])}</section>
        <section><h4>Per game</h4>${tiles([["PTS", one(per.ppg)], ["REB", one(per.rpg)], ["AST", one(per.apg)]])}</section>
      </div>
      ${honours(row).length ? `<section class="so-won"><h4>Won</h4>${honourTiles(row)}</section>` : ""}
      <section class="so-arc-wrap"><h4>Season by season</h4>${arc(row)}</section>
      ${bestSeason(row)}
    </article>`;
  }

  // ``tall`` (the recap's class slide): a bigger picture, all his honours and his career line, filling the slide.
  function plaque(row, {button = true, tall = false} = {}) {
    if (!row) return "";
    const per = row.per_game || {};
    const line = tall ? tiles([["Seasons", esc(row.seasons)], ["PTS", one(per.ppg)], ["REB", one(per.rpg)], ["AST", one(per.apg)]]) : "";
    const inner = `${face(row, `so-face ${tall ? "so-face-xl" : "so-face-lg"}`)}<span class="so-plaque-name">${esc(row.name)}</span>
      <span class="so-plaque-years">${esc(span(row))}</span>
      <span class="so-plaque-teams">${(row.teams || []).slice(0, 5).map((team) => logo(team.abbrev)).join("")}</span>
      ${honourTiles(row, tall ? 4 : 3)}${line}`;
    return button ? `<button type="button" class="so-plaque${tall ? " is-tall" : ""}" data-so-open="${esc(row.player_id)}">${inner}</button>` : `<div class="so-plaque${tall ? " is-tall" : ""}">${inner}</div>`;
  }

  if (typeof window !== "undefined") window.SendOff = Object.freeze({card, plaque, honours, arc, span});
})();
