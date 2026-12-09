/* Send-offs and the Hall of Fame (HALL-OF-FAME, 2026-12-01; board "Next up" item 4).

   Two drawings of a finished career, shared by the season slideshow (the Farewells that open once when the offseason
   starts; the Hall of Fame slide in the year-end recap) and the record book's Hall of Fame view:
     SendOff.card(row)    the farewell: his picture, age and teams, career totals, his career table (the player card's)
                          and his trophy case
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


  // ------------------------------------------------------------------ trophy art
  // Original drawings (no real trophy or logo is copied), one small flat-shaded SVG per honour. They are shared:
  // the farewell's trophy case draws many of them, and the year-end recap's Champion slide draws the championship and
  // Finals MVP ones (globalThis.TrophyArt). Fills are plain colours so a drawing looks the same wherever it sits.
  const TONES = {
    gold: {base: "#e7b93e", dark: "#a97a12", light: "#fbe28f"},
    silver: {base: "#cdd5de", dark: "#8794a2", light: "#f2f5f8"},
    bronze: {base: "#d9965a", dark: "#9a5d2c", light: "#f3c79b"},
  };
  const PLINTH = "#2b3441", PLINTH_LIGHT = "#465366";
  const seam = (t, cx, cy, r) => { const k = r * 0.7; return `<path d="M${cx - r} ${cy}H${cx + r}M${cx} ${cy - r}V${cy + r}M${cx - k} ${cy - k}Q${cx} ${cy} ${cx - k} ${cy + k}M${cx + k} ${cy - k}Q${cx} ${cy} ${cx + k} ${cy + k}" fill="none" stroke="${t.dark}" stroke-width="1.1"/>`; };
  const plinth = (t, wide = 24) => `<rect x="${20 - wide / 2}" y="49" width="${wide}" height="6" rx="1" fill="${PLINTH}"/><rect x="${20 - wide / 2 + 3}" y="45" width="${wide - 6}" height="5" fill="${PLINTH_LIGHT}"/><rect x="16" y="51" width="8" height="2" rx=".5" fill="${t.light}"/>`;
  const star = (cx, cy, r, fill) => `<polygon fill="${fill}" points="${[0, 1, 2, 3, 4].map((i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / 5, b = a + Math.PI / 5; return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)} ${(cx + r * 0.42 * Math.cos(b)).toFixed(1)},${(cy + r * 0.42 * Math.sin(b)).toFixed(1)}`; }).join(" ")}"/>`;
  const cup = (t, handles = true, mark = "") => `${handles ? `<path d="M9 10Q2 10 3.5 17Q5 22 11 21M31 10Q38 10 36.5 17Q35 22 29 21" fill="none" stroke="${t.base}" stroke-width="2.4" stroke-linecap="round"/>` : ""}
    <path d="M8 6H32Q32 25 20 28Q8 25 8 6Z" fill="${t.base}"/><path d="M20 6H32Q32 25 20 28Z" fill="${t.dark}" opacity=".55"/><path d="M11 8V13" stroke="${t.light}" stroke-width="2" stroke-linecap="round"/>
    <rect x="18" y="28" width="4" height="11" fill="${t.dark}"/><ellipse cx="20" cy="33" rx="5" ry="2" fill="${t.base}"/><path d="M13 39H27L29.5 45H10.5Z" fill="${t.base}"/>${plinth(t)}${mark}`;
  const shield = (t, mark = "") => `<path d="M9 5H31V24Q31 35 20 41Q9 35 9 24Z" fill="${t.base}"/><path d="M20 5H31V24Q31 35 20 41Z" fill="${t.dark}" opacity=".55"/><path d="M12 8H28V24Q28 32.5 20 37.5Q12 32.5 12 24Z" fill="none" stroke="${t.light}" stroke-width="1.4"/>${mark}<rect x="18" y="41" width="4" height="5" fill="${t.dark}"/>${plinth(t, 22)}`;
  const DRAW = {
    // The championship trophy: a basketball held up on a tall column.
    TITLE: () => { const t = TONES.gold; return `<path d="M16 45L18 24H22L24 45Z" fill="${t.base}"/><path d="M20 24H22L24 45H20Z" fill="${t.dark}"/><path d="M10 17Q10 27 20 27Q30 27 30 17" fill="none" stroke="${t.base}" stroke-width="2.6" stroke-linecap="round"/><circle cx="20" cy="12" r="9.5" fill="${t.base}"/>${seam(t, 20, 12, 9.5)}<path d="M13 6.5Q15 4 18 3.4" fill="none" stroke="${t.light}" stroke-width="1.6" stroke-linecap="round"/>${plinth(t)}`; },
    // The Finals MVP trophy: a two-handled gold cup with a star.
    FMVP: () => { const t = TONES.gold; return cup(t, true, star(20, 15, 6.5, t.light)); },
    // MVP: a ball cradled by two laurel arms.
    MVP: () => { const t = TONES.gold; return `<path d="M5 14Q5 33 20 36Q35 33 35 14" fill="none" stroke="${t.dark}" stroke-width="2.2" stroke-linecap="round"/><rect x="18" y="35" width="4" height="10" fill="${t.dark}"/><circle cx="20" cy="17" r="10.5" fill="${t.base}"/>${seam(t, 20, 17, 10.5)}${plinth(t)}`; },
    DPOY: () => shield(TONES.gold, `<path d="M20 11L26 14V22Q26 27 20 30.5Q14 27 14 22V14Z" fill="${TONES.gold.light}" opacity=".9"/>`),
    ROY: () => cup(TONES.bronze, true, star(20, 15, 5.5, TONES.bronze.light)),
    SMOY: () => { const t = TONES.silver; return `<rect x="8" y="5" width="24" height="30" rx="3" fill="${t.base}"/><rect x="20" y="5" width="12" height="30" rx="3" fill="${t.dark}" opacity=".5"/><rect x="11" y="8" width="18" height="24" rx="2" fill="none" stroke="${t.light}" stroke-width="1.3"/><text x="20" y="28" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="21" fill="${PLINTH}">6</text><rect x="18" y="35" width="4" height="10" fill="${t.dark}"/>${plinth(t)}`; },
    MIP: () => { const t = TONES.silver; return `<path d="M20 4L33 20H25V37H15V20H7Z" fill="${t.base}"/><path d="M20 4L33 20H25V37H20Z" fill="${t.dark}" opacity=".5"/><rect x="18" y="37" width="4" height="8" fill="${t.dark}"/>${plinth(t)}`; },
    // Teams of the year: a silver star (All-NBA) and a silver shield (All-Defensive) on a small plinth.
    ALL_NBA: () => { const t = TONES.silver; return `${star(20, 20, 19, t.base)}${star(20, 20, 9.5, t.light)}<rect x="18" y="38" width="4" height="7" fill="${t.dark}"/>${plinth(t)}`; },
    ALL_DEF: () => shield(TONES.silver, `<path d="M14 15H26M14 20H26M14 25H23" stroke="${TONES.silver.dark}" stroke-width="2.2" stroke-linecap="round"/>`),
    OTHER: () => cup(TONES.silver, true),
  };
  DRAW.ROTY = DRAW.ROY;
  // The case lists honours in this order, with the label under each shelf.
  const CASE_ORDER = [["TITLE", "Titles"], ["MVP", "MVP"], ["FMVP", "Finals MVP"], ["DPOY", "Defensive Player"], ["ALL_NBA", "All-NBA"], ["ALL_DEF", "All-Defensive"], ["ROY", "Rookie of the Year"], ["SMOY", "Sixth Man"], ["MIP", "Most Improved"]];
  function trophy(kind, {label = "", cls = ""} = {}) {
    const draw = DRAW[kind] || DRAW.OTHER;
    return `<svg class="tr-art tr-${esc(String(kind).toLowerCase())} ${esc(cls)}" viewBox="0 0 40 56" xmlns="http://www.w3.org/2000/svg" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'} focusable="false">${draw()}</svg>`;
  }
  if (typeof globalThis !== "undefined") globalThis.TrophyArt = Object.freeze({trophy, kinds: Object.keys(DRAW), order: CASE_ORDER});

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
  const teamStrip = (row) => `<ul class="so-teams">${(row.teams || []).map((team) => `<li title="${esc(`${team.abbrev}: ${team.first} to ${team.last}`)}">${logo(team.abbrev)}<span><b>${esc(team.abbrev)}</b><small>${team.seasons} ${Number(team.seasons) === 1 ? "yr" : "yrs"}</small></span></li>`).join("")}</ul>`;

  const tiles = (items) => `<ul class="so-tiles">${items.map(([label, value]) => `<li><b>${value}</b><span>${esc(label)}</span></li>`).join("")}</ul>`;

  // The trophy case: one trophy for each honour he won, piled on a shelf per kind (the biggest honours first). A big
  // count is stacked as a pyramid so 21 All-NBA selections read as a heap, not a strip. Nothing to show, no case.
  function pyramid(count) {
    const rows = count <= 7 ? 1 : count <= 14 ? 2 : count <= 24 ? 3 : 4;
    let base = 1;
    while (Array.from({length: rows}, (_, i) => Math.max(0, base - i)).reduce((a, b) => a + b, 0) < count) base += 1;
    const sizes = Array.from({length: rows}, (_, i) => Math.max(0, base - i));   // bottom row first
    let extra = sizes.reduce((a, b) => a + b, 0) - count;
    for (let i = rows - 1; i >= 0 && extra > 0; i -= 1) { const cut = Math.min(extra, sizes[i]); sizes[i] -= cut; extra -= cut; }
    return sizes.filter((size) => size > 0).reverse();   // top row first
  }
  function trophyCase(row) {
    const counts = new Map();
    const titles = (row.titles || []).length;
    if (titles) counts.set("TITLE", titles);
    for (const award of row.awards || []) counts.set(award.code === "ROTY" ? "ROY" : award.code, (counts.get(award.code === "ROTY" ? "ROY" : award.code) || 0) + Number(award.count || 0));
    const known = globalThis.TrophyArt.order;
    const shelves = [...known.filter(([code]) => counts.get(code)), ...[...counts.keys()].filter((code) => !known.some(([c]) => c === code)).map((code) => [code, AWARD_SHORT[code] || code])]
      .map(([code, label]) => ({code, label, count: counts.get(code)}));
    if (!shelves.length) return "";
    const shelf = ({code, label, count}) => {
      let index = 0;
      const rows = pyramid(count).map((size) => `<div class="so-pile-row">${Array.from({length: size}, () => { const tilt = ((index * 7) % 5 - 2) * 1.6; index += 1; return `<span class="so-trophy" style="--tilt:${tilt.toFixed(1)}deg">${globalThis.TrophyArt.trophy(code)}</span>`; }).join("")}</div>`).join("");
      const size = count <= 3 ? 54 : count <= 8 ? 44 : 34;
      return `<div class="so-shelf${code === "TITLE" ? " is-title" : ""}" style="--tr-w:${size}px" role="img" aria-label="${esc(`${count} ${label}`)}"><div class="so-pile">${rows}</div><div class="so-board"></div><p class="so-shelf-label"><b>${count}</b> ${esc(label)}</p></div>`;
    };
    return `<section class="so-case" aria-label="Trophy case"><h4>Trophy case</h4><div class="so-shelves">${shelves.map(shelf).join("")}</div></section>`;
  }

  // Age when he left, beside his years.
  const ageLine = (row) => { const age = Math.round(Number(row.age)); return age > 0 ? `<span class="so-age">${row.how === "retired" ? "Retired at" : "Age"} ${age}</span>` : ""; };

  function card(row) {
    if (!row) return "";
    const totals = row.totals || {}, per = row.per_game || {};
    const table = row.career_seasons?.length && globalThis.PlayerCareer?.careerBlock ? globalThis.PlayerCareer.careerBlock(row.career_seasons) : "";
    const casing = trophyCase(row);
    return `<article class="so-card${casing ? " has-case" : ""}" data-so-player="${esc(row.player_id)}">
      <header class="so-hero">${face(row, "so-face so-face-xl")}
        <div class="so-hero-text"><p class="so-span">${esc(span(row))}<span>${esc(row.seasons)} seasons</span>${ageLine(row)}</p>${teamStrip(row)}</div>
      </header>
      <div class="so-numbers">
        <section><h4>Career</h4>${tiles([["Games", thousands(row.games)], ["Points", thousands(totals.points)], ["Rebounds", thousands(totals.rebounds)], ["Assists", thousands(totals.assists)]])}</section>
        <section><h4>Per game</h4>${tiles([["PTS", one(per.ppg)], ["REB", one(per.rpg)], ["AST", one(per.apg)]])}</section>
      </div>
      ${table ? `<div class="so-career">${table}</div>` : ""}
      ${casing}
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

  if (typeof window !== "undefined") window.SendOff = Object.freeze({card, plaque, honours, span, trophyCase, pyramid});
})();
