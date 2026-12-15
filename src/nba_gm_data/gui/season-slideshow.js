/* Season slideshows: the year-end recap (opens once when the Finals end, before the lottery) and the preseason
   outlook (opens once at the start of a season). A large tutorial-style card over a dimmed full-screen backdrop,
   with Previous / Next, Skip, arrow keys, Enter and Escape. Data comes from the `season_slideshow` action
   (src/nba_gm_data/season_slides.py); nothing here computes a game value. */
(function () {
  "use strict";

  const KIND_LABEL = {welcome: "WELCOME", recap: "YEAR-END RECAP", outlook: "PRESEASON OUTLOOK", farewell: "FAREWELLS"};
  const SKIP_LABEL = {welcome: "Skip", recap: "Skip recap", outlook: "Skip outlook", farewell: "Close"};
  const KIND_TITLE = {welcome: "Welcome", recap: "Year-End Recap", outlook: "Preseason Outlook", farewell: "Farewells"};
  let powerRowsObserver;
  let resetPowerPage;
  const show = {open: false, data: null, index: 0, returnFocus: null, root: null};

  const esc = (value) => (typeof escapeHtml === "function" ? escapeHtml(value) : String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])));
  const attr = (value) => (typeof escapeAttr === "function" ? escapeAttr(value) : esc(value));
  const num = (value, digits = 1) => (value === null || value === undefined || value === "" || Number.isNaN(Number(value)) ? "—" : Number(value).toFixed(digits));
  // A team's overall on the shared 25-99 scale (team-rating.js); the rank column still comes from the engine's own rating.
  const teamOverall = (value) => globalThis.TeamRating ? globalThis.TeamRating.format(value) : num(value);
  const reducedMotion = () => Boolean(window.GameSimulation?.reducedMotion?.() || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const logo = (abbrev, size = "") => {
    const src = typeof teamLogoSrc === "function" ? teamLogoSrc(abbrev) : "";
    return src ? `<img class="ss-logo ${size}" src="${attr(src)}" alt="" aria-hidden="true" loading="lazy" decoding="async" />` : "";
  };
  const headshot = (player) => player?.headshot_url
    ? `<span class="ss-headshot"><img src="${attr(player.headshot_url)}" alt="" aria-hidden="true" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></span>`
    : `<span class="ss-headshot ss-headshot-empty" aria-hidden="true"></span>`;
  const statLine = (line) => line ? [["pts", "PTS"], ["reb", "REB"], ["ast", "AST"]].map(([key, label]) => `${num(line[key])} ${label}`).join(" · ") + (line.gp ? ` · ${line.gp} G` : "") : "";
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const shortDate = (iso) => { const parts = /^\d{4}-(\d{2})-(\d{2})/.exec(String(iso || "")); return parts ? `${MONTHS[Number(parts[1]) - 1]} ${Number(parts[2])}` : String(iso || ""); };
  const roundWord = {first_round: "First round", conference_semifinals: "Second round", conference_finals: "Conference finals", finals: "NBA Finals"};
  const ordinal = (n) => { const v = Number(n); if (!Number.isFinite(v)) return String(n ?? "—"); const s = ["th", "st", "nd", "rd"], m = v % 100; return v + (s[(m - 20) % 10] || s[m] || s[0]); };
  const capitalize = (text) => String(text || "").replace(/^./, (c) => c.toUpperCase());
  const money = (value) => (value === null || value === undefined ? "—" : `$${Number(value).toFixed(1)}M`);

  // Every column is centred, header over its values; only the first field (player or team name) and prose sit left
  // (UI style guide). `--i` is the row's place, used by the rows-falling-in entry animation.
  function table(columns, rows, {sorted = null, caption = "", rowClass = () => ""} = {}) {
    const head = columns.map((col, index) => `<th scope="col" class="${col.cls || ""}${index === sorted ? " ss-sorted" : ""}" data-ss-sort tabindex="0" title="Sort by ${attr(col.label)}"${index === sorted ? ` aria-sort="${SORT_ASCENDING_FIRST.test(col.label) ? "ascending" : "descending"}"` : ""}><span class="sort-label">${esc(col.label)}</span></th>`).join("");
    const body = rows.map((row, r) => `<tr class="${rowClass(row, r)}" style="--i:${r}">${columns.map((col, index) => `<td class="${col.cls || ""}${index === sorted ? " ss-sorted" : ""}">${col.render(row, r)}</td>`).join("")}</tr>`).join("");
    // Columns with a set width make a fixed layout: tables shown side by side then line up exactly (same column
    // widths, row heights and alignment), whatever their contents (playtest 2026-11-22).
    const fixed = columns.some((col) => col.width);
    const cols = fixed ? `<colgroup>${columns.map((col) => `<col${col.width ? ` style="width:${col.width}"` : ""}>`).join("")}</colgroup>` : "";
    const total = fixed && columns.every((col) => col.width) ? columns.reduce((sum, col) => sum + parseFloat(col.width), 0) : 0;
    return `<table class="ss-table${fixed ? " ss-fixed" : ""}"${total ? ` style="width:${total}px"` : ""}>${caption ? `<caption>${esc(caption)}</caption>` : ""}${cols}<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }
  // Click (or Enter / Space on) any header to sort by it; click again to flip the order. Ranks, seeds and names
  // start smallest-first; every other column starts biggest-first. Blank cells ("—") always sort last.
  const SORT_ASCENDING_FIRST = /^(#|rank|seed|cons\.?|pick|team|player|your player|prospect|pos|from|note|name|team stat|expected role|your scouts|finish|last finish|league rank|gb|l)$/i;
  function sortValue(cell) {
    const text = (cell?.textContent || "").trim();
    if (!text || text === "—" || text === "-") return null;
    if (text === "=") return 0;
    const arrow = text.match(/^([▲▼↑↓+−-])\s*([\d.]+)/);
    if (arrow) return (/[▼↓−-]/.test(arrow[1]) ? -1 : 1) * Number(arrow[2]);
    const ordinal = text.match(/^#?(\d+(?:\.\d+)?)(?:st|nd|rd|th)?\b(?!-)/);
    const plain = text.replace(/[$,%M]/g, "").replace("−", "-");
    if (/^-?[\d.]+$/.test(plain)) return Number(plain);
    const record = text.match(/^(\d+)-(\d+)$/);
    if (record) return Number(record[1]) / Math.max(1, Number(record[1]) + Number(record[2]));
    if (ordinal) return Number(ordinal[1]);
    return text.toLowerCase();
  }
  function sortTable(th) {
    const table = th.closest("table");
    // Rows moved by a sort must not replay the entry animation.
    th.closest(".ss-rows-in")?.classList.remove("ss-rows-in");
    const row = th.parentElement;
    const index = [...row.children].indexOf(th);
    const current = th.getAttribute("aria-sort");
    const ascending = current ? current !== "ascending" : SORT_ASCENDING_FIRST.test(th.textContent.trim());
    row.querySelectorAll("th").forEach((cell) => { cell.removeAttribute("aria-sort"); cell.classList.remove("ss-sorted"); });
    th.setAttribute("aria-sort", ascending ? "ascending" : "descending");
    th.classList.add("ss-sorted");
    const body = table.tBodies[0];
    const rows = [...body.rows];
    rows.forEach((tr) => [...tr.cells].forEach((cell, i) => cell.classList.toggle("ss-sorted", i === index)));
    rows.sort((a, b) => {
      const av = sortValue(a.cells[index]);
      const bv = sortValue(b.cells[index]);
      if (av === null || bv === null) return av === bv ? 0 : (av === null ? 1 : -1);
      const order = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv), undefined, {numeric: true});
      return ascending ? order : -order;
    });
    body.append(...rows);
    if (table.closest(".ss-power-rankings")) resetPowerPage?.();
  }

  const ordinalRank = (n) => { const v = Number(n); if (!Number.isFinite(v) || !v) return "—"; const s = ["th", "st", "nd", "rd"], m = v % 100; return v + (s[(m - 20) % 10] || s[m] || s[0]); };
  // Team slides lead with the logo and the team's overall instead of spelling out the name (playtest 2026-11-22).
  // Preseason ranks are projections, and say so ("Projected 1st of 30"; UI style guide).
  const titleTeam = (slide) => `${logo(slide.logo, "ss-title-logo")}<span class="ss-title-stat"><b>${slide.key === "team_profile" ? "Team profile" : slide.overall_rank ? `Projected ${ordinalRank(slide.overall_rank)} of ${esc(slide.league_teams || 30)}` : ""}</b></span>`;
  const roleChip = (role) => (typeof playerRoleChip === "function" ? playerRoleChip(role) : esc(role || "—"));
  // Ratings are a coloured number: red (low) to blue (high) across the player display range 60-98, the same range
  // and hues as the game's rating bars (app.js playerRatingBarStyle / performanceBarColor), a shade darker so the
  // middle (yellow) stays readable as text.
  const RATING_FLOOR = 60, RATING_CEILING = 98;
  // Same text-safe stops as app.js ratingInkColor (round 3 contrast check: at least 5:1 on the light cards).
  const RATING_STOPS_LIGHT = [[0, [158, 32, 46]], [0.34, [152, 66, 20]], [0.52, [112, 86, 8]], [0.74, [30, 94, 150]], [1, [20, 64, 158]]];
  // Clear (dark) glass: the same scale in light tints (app.js ratingInkColor).
  const RATING_STOPS_CLEAR = [[0, [255, 128, 128]], [0.34, [255, 180, 118]], [0.52, [244, 216, 118]], [0.74, [150, 208, 255]], [1, [182, 198, 255]]];
  function ratingColor(value) {
    const RATING_STOPS = globalThis.document?.documentElement?.dataset?.glass === "clear" ? RATING_STOPS_CLEAR : RATING_STOPS_LIGHT;
    const share = Math.min(1, Math.max(0, (Number(value) - RATING_FLOOR) / (RATING_CEILING - RATING_FLOOR)));
    const upper = Math.max(1, RATING_STOPS.findIndex(([stop]) => share <= stop));
    const [lowStop, low] = RATING_STOPS[upper - 1];
    const [highStop, high] = RATING_STOPS[upper];
    const t = highStop === lowStop ? 0 : (share - lowStop) / (highStop - lowStop);
    return `#${low.map((c, i) => Math.round(c + (high[i] - c) * t).toString(16).padStart(2, "0")).join("")}`;
  }
  const ratingNumber = (v, cls = "") => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? "—"
    : `<b class="ss-rating${cls ? ` ${cls}` : ""}" style="color:${ratingColor(v)}">${num(v)}</b>`);
  // A contract is always one field: salary × years (playtest 2026-11-22).
  const contract = (salary, years) => (typeof contractLabel === "function" ? contractLabel(salary, years)
    : Number(salary) > 0 ? `${money(salary)}${Number(years) > 0 ? ` × ${Number(years)}` : ""}` : "—");
  // Panel title: small capitals with a rule under it, distinct from row text (taste deck 2026-11-23).
  const panelTitle = (text, extra = "") => `<header class="ss-panel-head"><h4 class="ss-panel-title">${esc(text)}</h4>${extra}</header>`;
  // Wraps a slide's rows so they fall into place on entry (skipped under reduced motion; a sort switches it off).
  const rowsIn = () => (reducedMotion() ? "" : " ss-rows-in");

  // One radar, offense on one half and defense on the other, with smooth (Catmull-Rom) curves. Values are league
  // percentiles from Team Signals ranks.
  function curvedRadar(axes, teams = 30) {
    const size = 230, c = size / 2, r = 72;
    const n = axes.length || 1;
    const angle = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const pct = (rank) => Math.max(6, ((teams - Math.min(teams, Math.max(1, Number(rank) || teams)) + 0.5) / teams) * 100);
    const at = (i, value) => [c + Math.cos(angle(i)) * r * value / 100, c + Math.sin(angle(i)) * r * value / 100];
    const smooth = (pts) => {
      let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
      for (let i = 0; i < pts.length - 1; i += 1) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
        const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
        const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
        d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
      }
      return d + " Z";
    };
    const sides = new Set(axes.map((a) => a.side));
    // Closed smooth curve through every point (wrapping round), for a radar that covers one side's axes only.
    const smoothClosed = (pts) => {
      const m = pts.length;
      let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
      for (let i = 0; i < m; i += 1) {
        const p0 = pts[(i - 1 + m) % m], p1 = pts[i], p2 = pts[(i + 1) % m], p3 = pts[(i + 2) % m];
        const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
        const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
        d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
      }
      return d + " Z";
    };
    const layer = (side) => {
      const idx = axes.map((a, i) => (a.side === side ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) return "";
      if (sides.size === 1 && idx.length >= 3) return `<path class="ss-radar-${side}" d="${smoothClosed(idx.map((i) => at(i, pct(axes[i].rank))))}"></path>`;
      return `<path class="ss-radar-${side}" d="${smooth([[c, c], ...idx.map((i) => at(i, pct(axes[i].rank))), [c, c]])}"></path>`;
    };
    const rings = [25, 50, 75, 100].map((v) => `<circle class="ss-radar-ring" cx="${c}" cy="${c}" r="${(r * v / 100).toFixed(1)}"></circle>`).join("");
    const spokes = axes.map((_, i) => { const [x, y] = at(i, 100); return `<line class="ss-radar-spoke" x1="${c}" y1="${c}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"></line>`; }).join("");
    const labels = axes.map((a, i) => {
      const [x, y] = at(i, 128);
      const anchor = Math.abs(x - c) < 6 ? "middle" : x < c ? "end" : "start";
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" class="ss-radar-label"><tspan>${esc(a.label)}</tspan><tspan class="ss-radar-rank" dx="4">${ordinalRank(a.rank)}</tspan></text>`;
    }).join("");
    const only = sides.size === 1 ? [...sides][0] : "";
    const caption = only ? `<span class="ss-key ss-key-${only}">${only === "offense" ? "Offense" : "Defense"}</span>` : `<span class="ss-key ss-key-offense">Offense</span><span class="ss-key ss-key-defense">Defense</span>`;
    return `<figure class="ss-radar${only ? ` ss-radar-single ss-radar-only-${only}` : ""}"><svg viewBox="-112 -16 ${size + 224} ${size + 32}" role="img" aria-label="Team Signals: ${only || "offense and defense"} league ranks">${rings}${spokes}${layer("offense")}${layer("defense")}${labels}</svg>
      <figcaption>${caption}</figcaption></figure>`;
  }

  // The leader, storyline and injury slides get more rows than a small screen holds: show what the height takes.
  const bySize = (short, medium, tall) => { const h = window.innerHeight || 900; return h >= 1100 ? tall : h >= 950 ? medium : short; };

  // A name opens that player's card (players who left the league have no card).
  const name = (r) => (r.player_id && !String(r.player_id).startsWith("real:") && r.now?.status !== "No longer in the league"
    ? `<button type="button" class="ss-player-link" data-ss-player="${attr(r.player_id)}">${esc(r.name)}</button>` : `<b>${esc(r.name)}</b>`);
  const teamCell = (team) => team?.abbrev ? `<span class="ss-team">${logo(team.abbrev)}<b>${esc(team.abbrev)}</b></span>` : "—";
  const playerCell = (player, extra = "", label = `<b>${esc(player?.name || "—")}</b>`) => `<span class="ss-player">${headshot(player)}<span>${label}${extra ? `<small>${extra}</small>` : ""}</span></span>`;
  const note = (text) => text ? `<p class="ss-note">${esc(text)}</p>` : "";
  // A photo by player id, filled in after the slide is drawn (slides store ids, the photos come from the league).
  const face = (id, cls = "") => `<span class="ss-headshot${cls ? ` ${cls}` : ""}" data-ss-face="${attr(id || "")}" aria-hidden="true"></span>`;
  // An award's teams of five (All-NBA, All-Defensive, All-Rookie): one row per team, players in vote order.
  const awardTeams = (teams) => `<section class="ss-allnba">${(teams || []).map((team) => `<div class="ss-allnba-row"><h5>${esc(team.label)}</h5><ul>${(team.players || []).map((p) => `<li>${headshot(p)}<span><b>${esc(p.name)}</b><small>${logo(p.team_abbrev)}${esc(p.team_abbrev)}</small></span></li>`).join("")}</ul></div>`).join("")}</section>`;
  // An award laid out like League > Awards: the trophy and winner centred with a labelled stat line, then the next
  // four in the vote as a small table.
  const AWARD_TROPHIES = {MVP: "/assets/trophies/mvp.png", DPOY: "/assets/trophies/dpoy.png", ROTY: "/assets/trophies/roty.png"};
  const whole = (value) => (value == null || !Number.isFinite(Number(value)) ? "—" : String(Math.round(Number(value))));
  const gain = (now, before) => (before == null ? "—" : `${Number(now) >= Number(before) ? "+" : "−"}${Math.abs(Number(now) - Number(before)).toFixed(1)}`);
  // [heading, value]: the winner shows every column, the chasers the first two.
  const awardStats = (code, row) => {
    const line = row.stat_line || {};
    const columns = code === "DPOY" ? [["BLK", "blk"], ["STL", "stl"], ["REB", "reb"]] : [["PTS", "pts"], ["REB", "reb"], ["AST", "ast"]];
    if (code === "MIP") return [["PTS", num(line.pts)], ["Gain", gain(line.pts, row.previous_points)], ["REB", num(line.reb)], ["AST", num(line.ast)], ["G", whole(line.gp)]];
    return [...columns.map(([label, key]) => [label, num(line[key])]), ["G", whole(line.gp)]];
  };
  const awardWinner = (player, team, stats, trophy = "") => `<div class="ss-race-winner">
      <span class="ss-race-hero">${trophy ? `<img class="ss-race-trophy" src="${attr(trophy)}" alt="">` : ""}${headshot(player)}</span>
      <b class="ss-race-name">${esc(player?.name || "—")}</b>
      <span class="ss-team">${logo(team)}<b>${esc(team || "—")}</b></span>
      <dl>${stats.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl></div>`;
  // UI notes 2026-12-11: the races sit in two rows of wide cards (the slide scrolls), so every chaser shows the
  // winner's columns in full, and the chasers' rows share the card's height down to its bottom edge.
  const awardRace = (award, span = 2) => {
    const style = ` style="grid-column: span ${span}"`;
    if (!award.player) return `<section class="ss-race"${style}><h4>${esc(award.label)}</h4><p class="ss-muted">No player qualified.</p></section>`;
    const chasers = award.runners_up || [];
    const heads = awardStats(award.award, award).map(([label]) => label);
    return `<section class="ss-race"${style}><h4>${esc(award.label)}</h4>
      ${awardWinner(award.player, award.team_abbrev, awardStats(award.award, award), AWARD_TROPHIES[award.award])}
      ${chasers.length ? `<table class="ss-table ss-race-table" style="--ss-race-stats:${heads.length}"><thead><tr><th>#</th><th>Player</th><th>Team</th>${heads.map((label) => `<th>${esc(label)}</th>`).join("")}</tr></thead><tbody>${chasers.map((row, index) => `<tr><td>${index + 2}</td><td>${playerCell(row.player || {name: row.player_name})}</td><td>${logo(row.team_abbrev)}</td>${awardStats(award.award, row).map(([, value]) => `<td>${esc(value)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : ""}
    </section>`;
  };
  // Cards in two rows across a 6-column grid: five races are three over two, each row filling the width.
  const twoRowSpans = (count, columns = 6) => {
    if (count <= 3) return Array(count).fill(columns / Math.max(1, count));
    const first = Math.ceil(count / 2);
    return Array.from({length: count}, (_, i) => (i < first ? columns / first : columns / (count - first)));
  };

  // ------------------------------------------------------------------ recap slides
  const RENDER = {
    // The Champion slide: the champion's mark beside the championship trophy, one row a series (first round to the
    // Finals) with a clickable logo and final score for every game, then the Finals MVP with his game-by-game line.
    champion(slide) {
      const c = slide.champion || {};
      const mvp = slide.finals_mvp;
      const trophy = (kind, label) => globalThis.TrophyArt?.trophy(kind, {label, cls: "ss-trophy"}) || "";
      const path = slide.path || [];
      const widest = Math.max(4, ...path.map((step) => (step.games || []).length));
      const seed = (n) => (n ? `No. ${n} seed` : "");
      const gameCell = (step, game, index) => {
        const ids = (step.games || []).map((g) => g.game_id).join("|");
        return `<td class="ss-game"><button type="button" class="ss-game-btn${game.won ? " is-win" : " is-loss"}" data-ss-box="${attr(game.game_id)}" data-ss-box-ids="${attr(ids)}" data-ss-box-index="${index}" title="${attr(`Game ${index + 1}: box score`)}" aria-label="${attr(`Game ${index + 1}, ${game.won ? "won" : "lost"} ${game.score}-${game.opp_score}. Open the box score`)}">${logo(step.opponent?.abbrev)}<span class="ss-game-score"><i>${game.won ? "W" : "L"}</i> ${esc(game.score)}-${esc(game.opp_score)}</span></button></td>`;
      };
      const rows = path.map((step) => `<tr><th scope="row" class="ss-left">${esc(roundWord[step.round] || step.round)}</th>
        <td class="ss-left"><span class="ss-opp">${logo(step.opponent?.abbrev)}<span><b>${esc(step.opponent?.abbrev || "")}</b>${step.opponent_seed ? `<small>${esc(seed(step.opponent_seed))}</small>` : ""}</span></span></td>
        <td class="ss-left ss-series-result"><b>${esc(step.result)}</b></td>
        ${Array.from({length: widest}, (_, i) => ((step.games || [])[i] ? gameCell(step, step.games[i], i) : `<td class="ss-game"></td>`)).join("")}</tr>`).join("");
      const table = path.length ? `<table class="ss-table ss-series-table"><thead><tr><th scope="col" class="ss-left">Round</th><th scope="col" class="ss-left">Opponent</th><th scope="col" class="ss-left">Series</th>${Array.from({length: widest}, (_, i) => `<th scope="col" class="ss-left">Game ${i + 1}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>` : "";
      const finalsGames = mvp?.finals_games || [];
      const bestPts = Math.max(0, ...finalsGames.map((g) => g.pts));
      const finals = path.find((step) => step.round === "finals");
      const mvpGames = finalsGames.length ? `<table class="ss-table ss-mvp-games"><thead><tr><th scope="col" class="ss-left">Finals game</th>${finalsGames.map((g, i) => `<th scope="col"${g.pts === bestPts ? ' class="is-best"' : ""}>G${i + 1}</th>`).join("")}</tr></thead><tbody>
        ${[["PTS", "pts"], ["REB", "reb"], ["AST", "ast"]].map(([label, key]) => `<tr><th scope="row" class="ss-left">${label}</th>${finalsGames.map((g) => `<td${g.pts === bestPts ? ' class="is-best"' : ""}><button type="button" class="ss-game-btn ss-line-btn${key === "pts" ? " is-pts" : ""}" data-ss-box="${attr(g.game_id)}" data-ss-box-ids="${attr((finals?.games || []).map((x) => x.game_id).join("|"))}" data-ss-box-index="${(finals?.games || []).findIndex((x) => x.game_id === g.game_id)}" title="Open the box score">${esc(g[key])}</button></td>`).join("")}</tr>`).join("")}</tbody></table>` : "";
      return `<div class="ss-champion">
        <header class="ss-champion-head">${logo(c.abbrev, "ss-logo-xl")}${trophy("TITLE", "NBA championship trophy")}
          <div class="ss-champion-name"><h3>${esc(c.name)}</h3>
            <p class="ss-muted">${esc(slide.regular_season_record)}${slide.champion_seed ? ` · ${esc(c.conference || "")} No. ${esc(slide.champion_seed)} seed` : ""}${slide.user_won ? " · your team" : ""}</p></div></header>
        ${table}
        ${mvp ? `<section class="ss-mvp"><div class="ss-mvp-who"><span class="ss-mvp-hero">${trophy("FMVP", "Finals MVP trophy")}${headshot(mvp)}</span>
            <div><h4>Finals MVP</h4><b class="ss-mvp-name">${name({player_id: mvp.id, name: mvp.name})}</b><small>${esc(mvp.team_abbrev || "")} · ${esc(statLine(mvp.finals_line))}</small></div></div>${mvpGames}</section>` : ""}
      </div>`;
    },
    standings(slide) {
      const conf = (name) => table([
        {label: "#", render: (r) => r.rank, cls: "ss-num", width: "42px"},
        {label: "Team", render: (r) => teamCell(r.team), cls: "ss-left", width: "78px"},
        {label: "W", render: (r) => r.wins, cls: "ss-num", width: "36px"},
        {label: "L", render: (r) => r.losses, cls: "ss-num", width: "36px"},
        {label: "GB", render: (r) => (r.games_behind ? num(r.games_behind) : "—"), cls: "ss-num", width: "42px"},
        {label: "Seed", render: (r) => r.playoff_seed || "—", cls: "ss-num", width: "42px"},
        {label: "Finish", render: (r) => esc(r.result_label)},
      ], slide.conferences?.[name] || [], {sorted: 0, caption: `${name}ern Conference`, rowClass: (r) => (r.is_user ? "ss-user" : "")});
      return `<div class="ss-two">${conf("East")}${conf("West")}</div>`;
    },
    // Expectations vs. reality: each team's preseason forecast (hollow dot) and its wins (filled), on one scale.
    expectations(slide) {
      const over = slide.over || [], under = slide.under || [], mine = slide.mine;
      const all = [...over, ...under, ...(mine ? [mine] : [])];
      if (!all.length) return `<p class="ss-empty">Nothing to show.</p>`;
      const values = all.flatMap((r) => [r.forecast, r.wins, ...(r.judged == null ? [] : [r.judged])]);
      const lo = Math.max(0, Math.floor((Math.min(...values) - 3) / 10) * 10), hi = Math.ceil((Math.max(...values) + 3) / 10) * 10;
      const at = (v) => `${(((v - lo) / (hi - lo)) * 100).toFixed(2)}%`;
      const ticks = Array.from({length: (hi - lo) / 10 + 1}, (_, i) => lo + i * 10);
      const axis = `<div class="ss-xr-row ss-xr-axis" aria-hidden="true"><span></span><span class="ss-xr-track">${ticks.map((v) => `<small style="left:${at(v)}">${v}</small>`).join("")}</span><span></span><span></span></div>`;
      const row = (r) => `<li class="ss-xr-row${r.diff > 0 ? " is-up" : r.diff < 0 ? " is-down" : ""}${r.is_user ? " is-user" : ""}">
        ${teamCell(r.team)}
        <span class="ss-xr-track" role="img" aria-label="${attr(`${r.team?.name || r.team?.abbrev}: forecast ${r.forecast} wins, won ${r.wins}${r.judged == null ? "" : `, judged against ${r.judged} after injuries`}`)}">
          <i class="ss-xr-line" style="left:${at(Math.min(r.forecast, r.wins))};width:${(Math.abs(r.wins - r.forecast) / (hi - lo) * 100).toFixed(2)}%"></i>
          ${r.judged == null ? "" : `<i class="ss-xr-judged" style="left:${at(r.judged)}"></i>`}
          <i class="ss-xr-dot is-forecast" style="left:${at(r.forecast)}"></i><i class="ss-xr-dot is-actual" style="left:${at(r.wins)}"></i></span>
        <span class="ss-xr-nums">${esc(r.forecast)} → <b>${esc(r.wins)}</b></span>
        <b class="ss-xr-diff g-accent">${r.diff > 0 ? "+" : r.diff < 0 ? "−" : "±"}${Math.abs(r.diff)}</b></li>`;
      const panel = (title, rows) => `<section class="ss-xr-panel">${panelTitle(title)}${rows.length ? `${axis}<ol>${rows.map(row).join("")}</ol>` : `<p class="ss-muted">Nobody.</p>`}</section>`;
      return `<div class="ss-xr">
        <p class="ss-xr-key"><span><i class="ss-xr-dot is-forecast"></i>Preseason forecast</span><span><i class="ss-xr-dot is-actual"></i>Actual wins</span>${mine?.judged == null ? "" : `<span><i class="ss-xr-judged"></i>Your bar after injuries: ${esc(mine.judged)}</span>`}</p>
        <div class="ss-two">${panel("Beat the forecast", over)}${panel("Fell short", under)}</div>
        ${mine ? `<section class="ss-xr-panel ss-xr-mine">${panelTitle("Your team")}${axis}<ol>${row(mine)}</ol></section>` : ""}
      </div>`;
    },
    awards(slide) {
      const awards = slide.awards || [];
      const spans = twoRowSpans(awards.length);
      return `<div class="ss-races ss-races-rows">${awards.map((award, i) => awardRace(award, spans[i])).join("")}</div>${awardTeams(slide.all_nba)}`;
    },
    // Coach of the Year, then the All-Defensive and All-Rookie teams in the All-NBA rows' layout (MISSING-AWARDS).
    more_awards(slide) {
      const c = slide.coach;
      const coach = c ? awardWinner(c, c.team?.abbrev, [["W", c.wins ?? "—"], ["L", c.losses ?? "—"], ["Expected W", c.expected_wins == null ? "—" : Math.round(c.expected_wins)]])
        : `<p class="ss-muted">No head coach qualified.</p>`;
      return `<div class="ss-races ss-races-coach"><section class="ss-race"><h4>${esc(slide.coach_label)}</h4>${coach}</section></div>`
        + (slide.teams || []).map((group) => awardTeams(group.rows)).join("");
    },
    // HALL-OF-FAME: the summer's class (recap) and one retiring great (the Farewells), drawn by send-off.js.
    hall_of_fame(slide) {
      return `<div class="ss-hall" style="--ss-hall-count:${Math.max(1, (slide.members || []).length)}">${(slide.members || []).map((row) => window.SendOff?.plaque(row, {button: false, tall: true}) || "").join("")}</div>`;
    },
    send_off(slide) {
      return window.SendOff?.card(slide) || "";
    },
    // UI notes 2026-12-11 ("this looks like shit"): a card per category in two rows that fill the slide; the leader
    // large with his photo and number, the next four below with their full names (no clipped names).
    leaders(slide) {
      const cats = slide.categories || [];
      const spans = twoRowSpans(cats.length, 12);
      const card = (cat, span) => {
        const [top, ...rest] = cat.rows || [];
        if (!top) return "";
        return `<section class="ss-leader-card" style="grid-column: span ${span}"><h4 class="ss-panel-title">${esc(cat.label)}</h4>
          <div class="ss-leader-top">${face(top.player_id, "ss-leader-face")}<span class="ss-leader-who"><b class="ss-leader-name">${name(top)}</b>${teamCell({abbrev: top.team_abbrev})}</span>
            <span class="ss-leader-value"><b>${num(top.per_game)}</b><small>per game</small></span></div>
          <ol class="ss-leader-rest">${rest.map((r, i) => `<li><span class="ss-leader-rank">${i + 2}</span>${face(r.player_id)}<span class="ss-leader-rest-name">${name(r)}</span>${logo(r.team_abbrev)}<b>${num(r.per_game)}</b></li>`).join("")}</ol></section>`;
      };
      return `<div class="ss-leader-cards">${cats.map((cat, i) => card(cat, spans[i])).join("")}</div>`;
    },
    // UI notes 2026-12-11: the record leads; scoring numbers are one small line (they do not matter enough for a
    // table); wins are shown where they belong, in the conference standings with your team marked; the team MVP is a
    // feature card with his photo and season line.
    your_season(slide) {
      const mvp = slide.team_mvp;
      const short = {"Points per game": "Scored", "Points allowed per game": "Allowed", "Point difference per game": "Margin"};
      const facts = (slide.stats || []).filter((r) => short[r.label]).map((r) => `<li><small>${esc(short[r.label])}</small><b>${esc(r.label === "Point difference per game" && Number(r.value) > 0 ? `+${r.value}` : String(r.value).replace("-", "−"))}</b><span>(${esc(ordinal(r.rank))})</span></li>`).join("");
      const standings = (show.data?.slides || []).find((s) => s.key === "standings")?.conferences?.[slide.conference] || [];
      const table_ = standings.length ? table([
        {label: "#", render: (r) => r.rank, cls: "ss-num", width: "40px"},
        {label: "Team", render: (r) => teamCell(r.team), cls: "ss-left", width: "86px"},
        {label: "W", render: (r) => r.wins, cls: "ss-num", width: "44px"},
        {label: "L", render: (r) => r.losses, cls: "ss-num", width: "44px"},
        {label: "GB", render: (r) => (r.games_behind ? num(r.games_behind) : "—"), cls: "ss-num", width: "50px"},
        {label: "Finish", render: (r) => esc(r.result_label)},
      ], standings, {sorted: 0, rowClass: (r) => (r.is_user ? "ss-user" : "")}) : "";
      const line = mvp?.line;
      const mvpStats = line ? [["PTS", num(line.pts)], ["REB", num(line.reb)], ["AST", num(line.ast)], ["MIN", num(line.min)], ["G", whole(mvp.games)]] : [];
      return `<div class="ss-season"><section class="ss-season-main"><div class="ss-big">${logo(slide.team?.abbrev, "ss-logo-lg")}<div><h3>${esc(slide.record)}</h3>
          <p>${esc(slide.result_label)} · ${esc(ordinal(slide.conference_rank))} in the ${esc(slide.conference)}</p></div>
          ${facts ? `<ul class="ss-season-facts" aria-label="Points a game and league rank">${facts}</ul>` : ""}</div>
        ${table_ ? `<div class="ss-season-standings">${panelTitle(`${slide.conference}ern Conference`)}${table_}</div>` : ""}</section>
        ${mvp ? `<section class="ss-feature ss-season-mvp"><h4 class="ss-panel-title">Team MVP</h4>
          <div class="ss-season-mvp-body"><div class="ss-season-mvp-hero">${headshot(mvp)}</div>
          <b class="ss-season-mvp-name">${name({player_id: mvp.id, name: mvp.name})}</b>
          <span class="ss-season-mvp-sub">${esc(mvp.position || "")} · ${ratingNumber(mvp.overall)} rating</span>
          ${mvpStats.length ? `<dl class="ss-season-mvp-line">${mvpStats.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>
            <p class="ss-season-mvp-why">Most on-court value times minutes on your team</p>` : `<p>${esc(slide.team_mvp_why)}</p>`}</div></section>` : ""}</div>`;
    },
    trades(slide) {
      if (!(slide.trades || []).length) return `<p class="ss-empty">No trades this season.</p>`;
      return `<div class="ss-stack">${slide.trades.map((trade) => `<section class="ss-trade"><header><span>${esc(trade.date)}</span><span class="ss-muted">Value exchanged ${num(trade.value_involved)} · value swing ${num(trade.value_swing)} · ranked by ${esc(trade.ranked_by)}</span></header>
        <div class="ss-trade-sides">${trade.sides.map((side) => `<div><div class="ss-side-head">${teamCell(side.team)}<small class="ss-muted">${side.phase ? `(${esc(side.phase)}) ` : ""}received:</small></div>
          <ul>${side.received.map((asset) => `<li>${esc(asset.label)}${asset.played_out ? `<small>After the trade: ${asset.played_out.games} G, ${num(asset.played_out.minutes)} min, ${num(asset.played_out.points)} pts, ${num(asset.played_out.rebounds)} reb, ${num(asset.played_out.assists)} ast</small>` : asset.kind === "player" ? `<small>Did not play for them after the trade.</small>` : ""}</li>`).join("") || "<li>—</li>"}</ul></div>`).join("")}</div>
        ${trade.reasons ? `<p class="ss-reason">${esc(trade.reasons)}</p>` : ""}</section>`).join("")}</div>`;
    },
    coaching(slide) {
      if (!(slide.changes || []).length) return `<p class="ss-empty">No coaching changes this season.</p>`;
      return `<div class="ss-stack">${slide.changes.map((change) => `<section class="ss-coach">${logo(change.team?.abbrev, "ss-logo-lg")}<div><h4>${esc(change.team?.name)} · ${esc(change.job)}</h4>
        <p>${change.out ? `Out: <b>${esc(change.out.name)}</b> (grade ${num(change.out.grade)})${change.out.reason ? ` — ${esc(change.out.reason)}` : ""}` : "Vacancy filled"}</p>
        <p>${change.in ? `In: <b>${esc(change.in.name)}</b> (grade ${num(change.in.grade)})` : "Not yet replaced"}</p>
        ${change.in?.style ? `<p class="ss-muted">${esc(change.in.style)}</p>` : ""}<small class="ss-muted">${esc(change.date)}</small></div></section>`).join("")}</div>`;
    },
    free_agents(slide) {
      return table([
        {label: "Player", render: (p) => playerCell(p, esc(`${p.position || ""} · age ${num(p.age, 0)}`)), cls: "ss-player-col"},
        {label: "Team", render: (p) => teamCell(p.team)},
        {label: "Rating", render: (p) => ratingNumber(p.overall), cls: "ss-num"},
        {label: "Contract", render: (p) => contract(p.current_salary_millions, 1), cls: "ss-num"},
        {label: "Market value / yr", render: (p) => money(p.market_value_millions), cls: "ss-num"},
      ], slide.players || [], {sorted: 4}) + note("Each one's team can re-sign him in the exclusive window before free agency opens.");
    },
    // UI notes 2026-12-11 ("a lazy way to show this"): your pick as a big number, next summer's payroll as a bar
    // against the tax line and the hard cap, and the top of the class as photo cards.
    look_ahead(slide) {
      const d = slide.draft || {};
      const cap = slide.cap || {};
      const team = (show.data?.slides || []).find((s) => s.key === "your_season")?.team?.abbrev;
      const pick = d.status === "drawn" ? {big: d.pick ?? "—", label: "Your first pick"}
        : d.status === "lottery" ? {big: d.lottery_position ?? "—", of: d.lottery_teams ?? 14, label: `Lottery spot · ${num(d.odds_first_pick)}% at No. 1`}
        : {big: d.projected_pick ?? "—", label: "Projected pick"};
      const owner = d.pick_owner ? `<small class="ss-ahead-owner">Your own first belongs to ${esc(d.pick_owner)}${d.protection ? ` (${esc(d.protection)})` : ""}</small>` : "";
      const pickCard = `<section class="ss-feature ss-ahead-pick">${logo(team, "ss-ahead-logo")}<div><span class="ss-ahead-label">${esc(pick.label)}</span><b class="ss-ahead-number">No. ${esc(pick.big)}${pick.of ? `<small> of ${esc(pick.of)}</small>` : ""}</b>${owner}</div></section>`;
      const payroll = Number(cap.payroll_millions) || 0, tax = Number(cap.tax_line_millions) || 0, hard = Number(cap.hard_cap_millions) || 0;
      const scale = Math.max(payroll, tax, hard) * 1.06 || 1;
      const at = (value) => `${Math.min(100, Math.max(0, (value / scale) * 100)).toFixed(2)}%`;
      const over = (space) => Number(space) < 0;
      const capCard = `<section class="ss-feature ss-ahead-cap">${panelTitle(`${cap.season || "Next season"} payroll`)}
        <div class="ss-ahead-bar" role="img" aria-label="${attr(`Committed payroll ${money(payroll)}, tax line ${money(tax)}, hard cap ${money(hard)}`)}">
          <span class="ss-ahead-fill${payroll > tax ? " is-over" : ""}" style="width:${at(payroll)}"></span>
          ${tax ? `<span class="ss-ahead-mark" style="left:${at(tax)}"><i>Tax ${money(tax)}</i></span>` : ""}
          ${hard ? `<span class="ss-ahead-mark is-hard" style="left:${at(hard)}"><i>Hard cap ${money(hard)}</i></span>` : ""}
        </div>
        <dl class="ss-ahead-figures"><div><dt>Committed</dt><dd>${money(payroll)}</dd></div>
          <div><dt>${over(cap.tax_space_millions) ? "Over the tax" : "Under the tax"}</dt><dd>${money(Math.abs(Number(cap.tax_space_millions) || 0))}</dd></div>
          <div><dt>${over(cap.hard_cap_space_millions) ? "Over the hard cap" : "Under the hard cap"}</dt><dd>${money(Math.abs(Number(cap.hard_cap_space_millions) || 0))}</dd></div></dl></section>`;
      const school = (p) => `<span class="ss-school">${typeof prospectOriginMarkup === "function" ? prospectOriginMarkup(p.school) : ""}<span>${esc(p.school || "—")}</span></span>`;
      // Where the league's boards have him, as on the draft board: whiskers every board, box the middle half, white
      // tick the consensus, gold dot your scouts (picks 1-30).
      const boards = (p) => {
        const top = 30, x = (pick) => `${((Math.min(top, Math.max(1, Number(pick))) - 1) / (top - 1) * 100).toFixed(1)}%`;
        const [a, b] = p.consensus_middle || [p.consensus_rank, p.consensus_rank];
        if (!p.consensus_best || !p.consensus_worst) return "";
        return `<span class="ss-ahead-boards" role="img" aria-label="${attr(`League boards: picks ${p.consensus_best} to ${p.consensus_worst}, consensus ${p.consensus_rank}${p.your_rank ? `, your scouts ${p.your_rank}` : ""}`)}">
          <i class="is-whisker" style="left:${x(p.consensus_best)};right:calc(100% - ${x(p.consensus_worst)})"></i><i class="is-box" style="left:${x(a)};right:calc(100% - ${x(b)})"></i>
          <i class="is-tick" style="left:${x(p.consensus_rank)}"></i>${p.your_rank ? `<i class="is-dot" style="left:${x(p.your_rank)}"></i>` : ""}</span>
          <small class="ss-ahead-boards-label">League boards: No. ${esc(p.consensus_best)}–${esc(p.consensus_worst)}</small>`;
      };
      const prospects = (slide.prospects || []).map((p) => `<li class="ss-ahead-prospect"><span class="ss-ahead-rank">#${esc(p.consensus_rank)}</span>
          ${headshot(p)}<b>${esc(p.name)}</b><small>${esc([p.position, p.age ? `${num(p.age, 0)} yrs` : ""].filter(Boolean).join(" · "))}</small>${school(p)}
          <span class="ss-ahead-range">${boards(p)}</span>
          <span class="ss-ahead-scouts">Your scouts <b>${p.your_rank ? `#${esc(p.your_rank)}` : "—"}</b></span></li>`).join("");
      return `<div class="ss-ahead"><div class="ss-ahead-top">${pickCard}${capCard}</div>
        ${prospects ? `<section class="ss-ahead-class">${panelTitle("Top of the draft class")}<ol class="ss-ahead-prospects">${prospects}</ol></section>` : ""}</div>`;
    },

    // A plain line (the Welcome of a fantasy league, where the roster is still to be drafted).
    text(slide) {
      return `<p class="ss-plain-text">${esc(slide.text)}</p>`;
    },

    // The title slide that opens a preseason outlook: the season, your team, how many slides follow.
    title(slide) {
      return `<div class="ss-title-slide">${slide.logo ? logo(slide.logo, "ss-title-slide-logo") : ""}
        <h2 id="ssTitle">${esc(slide.heading)}</h2>
        <p>${esc(slide.season_label)}${slide.team_name ? ` · ${esc(slide.team_name)}` : ""}</p></div>`;
    },

    // The league's rating spread (rating-spread.js draws it once the slide has a size).
    ratings_spread(slide) { return globalThis.RatingSpread ? globalThis.RatingSpread.html() : ""; },

    // ---------------------------------------------------------------- outlook slides
    power(slide) {
      const change = (r) => r.change === null || r.change === undefined ? "—" : r.change > 0 ? `<span class="ss-up">▲${r.change}</span>` : r.change < 0 ? `<span class="ss-down">▼${-r.change}</span>` : "=";
      const columns = [
        {label: "#", render: (r) => r.rank, cls: "ss-num", width: "6%"},
        {label: "Team", render: (r) => teamCell(r.team), cls: "ss-left", width: "12%"},
        {label: "Overall", render: (r) => teamOverall(r.overall), cls: "ss-num", width: "11%"},
        {label: "Last finish", render: (r) => r.last_finish ?? "—", cls: "ss-num", width: "13%"},
        {label: "Change", render: change, cls: "ss-num", width: "11%"},
        {label: "Note", render: (r) => `<small class="ss-ranking-note" title="${attr(r.note || "")}">${esc(r.note || "")}</small>`, cls: "ss-left"},
      ];
      const options = {sorted: 2, rowClass: (r) => (r.is_user ? "ss-user" : "")};
      return `<div class="ss-boxed ss-power-rankings${rowsIn()}">${table(columns, slide.rows || [], options)}</div>
        <nav class="ss-power-pager" aria-label="Power rankings pages">
          <button type="button" class="game-tutorial-skip" data-ss-power-page="-1">Previous teams</button>
          <span aria-live="polite"></span>
          <button type="button" class="game-tutorial-skip" data-ss-power-page="1">Next teams</button>
        </nav>`;
    },
    continuity(slide) {
      const names = (list, unit = "minutes") => list.map((item) => `${item.name} (${item[unit] ?? 0})`).join(", ");
      const item = (row, i) => {
        const arrivals = row.arrivals || [];
        const tip = [`Kept: ${names(row.kept)}`, row.injured.length ? `Kept, out long: ${names(row.injured)}` : "", `Gone: ${names(row.gone)}`, arrivals.length ? `New: ${names(arrivals, "minutes_last_season")}` : ""].filter(Boolean).join("\n");
        return `<li class="${row.is_user ? "ss-user" : ""}" style="--i:${i}" title="${attr(tip)}" tabindex="0" aria-label="${attr(`${row.team.name}: ${row.continuity_pct}% of last season's minutes kept. ${tip}`)}">
          <span class="ss-team">${logo(row.team.abbrev)}<b>${esc(row.team.abbrev)}</b></span>
          <span class="ss-bar"><i class="ss-kept" style="width:${row.kept_pct}%"></i><i class="ss-injured" style="width:${row.injured_pct}%"></i><i class="ss-gone" style="width:${row.gone_pct}%"></i></span></li>`;
      };
      // Two bordered columns, like the power rankings beside it.
      const rows = slide.rows || [];
      const half = Math.ceil(rows.length / 2);
      const legend = slide.legend || {};
      return `<div class="ss-legend"><span><i class="ss-kept"></i>${esc(legend.kept)}</span><span><i class="ss-injured"></i>${esc(legend.injured)}</span><span><i class="ss-gone"></i>${esc(legend.gone)}</span></div>
        <div class="ss-two ss-continuity-cols${rowsIn()}"><ol class="ss-continuity">${rows.slice(0, half).map(item).join("")}</ol>${rows.length > half ? `<ol class="ss-continuity" start="${half + 1}">${rows.slice(half).map(item).join("")}</ol>` : ""}</div>`;
    },
    leaders_revisited(slide) {
      // Player, his number, and his team: a player who changed teams shows old logo → new logo (playtest 2026-11-22).
      const where = (then, now) => {
        if (!now?.team) return `<span class="ss-muted">${esc(now?.status || "")}</span>`;
        if (!then || then === now.team.abbrev) return teamCell(now.team);
        return `<span class="ss-team ss-move">${logo(then)}<svg class="ss-arrow" role="img" aria-label="moved to" viewBox="0 0 14 10" width="14" height="10"><path d="M1 5h11M8 1.5 12 5 8 8.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>${logo(now.team.abbrev)}<span class="sr-only">${esc(now.team.abbrev)}</span></span>`;
      };
      const value = (v) => (v === null || v === undefined ? "—" : num(v));
      // Matches the current eligibility rules in season_slides.py.
      const eligibility = (stat) => "At least 58 games played (70% of the team's games)" + (stat === "fg3_pct" ? "; at least 82 threes made" : stat === "ft_pct" ? "; at least 125 free throws made" : "") + ".";
      const cats = (slide.categories || []).map((cat) => `<section class="ss-leader-cat"><header class="ss-panel-head"><div class="ss-leader-heading"><h4 class="ss-panel-title">${esc(cat.label)}</h4><span class="ss-info"><i class="g-info" tabindex="0" aria-label="${attr(eligibility(cat.stat))}">i</i><span class="ss-info-tip" aria-hidden="true">${esc(eligibility(cat.stat))}</span></span></div></header>${table([
        {label: "Player", render: name, cls: "ss-left"},
        {label: "Team", render: (r) => where(r.team_abbrev, r.now), width: "84px"},
        {label: /_pct$/.test(cat.stat) ? "Pct" : "Per game", render: (r) => value(r.per_game), cls: "ss-num", width: "84px"},
      ], cat.rows.slice(0, bySize(4, 5, 6)), {sorted: 2})}</section>`).join("");
      const champion = slide.champion?.team ? `<li><span class="ss-win-text"><b>Champion</b>: ${esc(slide.champion.team.name)}</span> ${teamCell(slide.champion.team)}</li>` : "";
      const winners = champion + (slide.award_winners || []).map((w) => `<li><span class="ss-win-text"><b>${esc(w.label)}</b>: ${esc(w.name)}</span> ${where(w.then, w.now)}</li>`).join("");
      return `<div class="ss-grid ss-grid-3 ss-leader-grid">${cats}</div>${winners ? `<section class="ss-feature ss-winners">${panelTitle("Award winners")}<ul class="ss-list">${winners}</ul></section>` : ""}`;
    },
    // Your team: a picture of the team, not a roster table (taste deck 2026-11-23). The projected starting five as
    // large tiles (headshot, name, coloured overall, offense and defense roles as a pair), the bench as small tiles,
    // and three league-relative numbers.
    your_team(slide) {
      const rotation = slide.rotation || [];
      const byId = new Map(rotation.map((p) => [p.id, p]));
      const byMinutes = [...rotation].sort((a, b) => (Number(b.minutes) || 0) - (Number(a.minutes) || 0) || (Number(b.overall) || 0) - (Number(a.overall) || 0));
      const starterIds = (slide.starters || []).filter((id) => byId.has(id));
      const starters = starterIds.length ? starterIds.map((id) => byId.get(id)) : byMinutes.filter((p) => !p.injury).slice(0, 5);
      const bench = byMinutes.filter((p) => !starters.includes(p));
      const injury = (p) => (p.injury ? `<span class="ss-injury" title="${attr(`${p.injury.label || "Injured"}${p.injury.whole_season ? ", expected to miss the season" : Number(p.injury.games) > 0 ? `, about ${p.injury.games} games` : ""}${p.injury.return_date ? `, back around ${p.injury.return_date}` : ""}`)}">✚${p.injury.whole_season ? " season" : Number(p.injury.games) > 0 ? ` ${esc(p.injury.games)}` : ""}</span>` : "");
      const link = (p) => name({...p, player_id: p.id});
      const opens = (p) => (p.id && !String(p.id).startsWith("real:") ? ` data-ss-tile-player="${attr(p.id)}"` : "");
      const drop = (p) => (p.injury && Number(p.injury.return_penalty) >= 0.1 ? `<small class="rating-drop is-on-return" title="${attr(`Out injured: ${Number(p.injury.return_penalty).toFixed(1)} lower for his first games back`)}">−${Number(p.injury.return_penalty).toFixed(1)}</small>` : "");
      const roleText = (role) => {
        if (!role) return "";
        const [label, tone] = (typeof PLAYER_ROLE_CHIPS === "object" && PLAYER_ROLE_CHIPS[role]) || [role, "unknown"];
        return `<span class="role-text role-${attr(tone)}">${esc(label)}</span>`;
      };
      const SLOTS = ["PG", "SG", "SF", "PF", "C"];
      const starterTile = (p, i) => `<li class="ss-tile ss-tile-starter" style="--i:${i}"${opens(p)}>
          <span class="ss-tile-pos">${SLOTS[i] || esc(p.position || "")}</span>
          <span class="ss-tile-photo">${headshot(p)}</span>
          <span class="ss-tile-name">${link(p)}${injury(p)}</span>
          <span class="ss-tile-ovr" title="Overall">${ratingNumber(p.overall)}${drop(p)}</span>
          <span class="ss-role-pair">${roleText(p.off_role)}${roleText(p.def_role)}</span></li>`;
      // Depth chart (round 3): a column per position group (guards, wings, bigs), a row per player in the order the
      // coach uses them (most minutes first). A player's group comes from his first listed position.
      const GROUPS = [["Guards", ["PG", "SG", "G"]], ["Wings", ["SF", "GF", "F"]], ["Bigs", ["PF", "C", "FC"]]];
      const groupOf = (p) => {
        const tokens = String(p.position || "").toUpperCase().split(/[^A-Z]+/).filter(Boolean);
        const first = tokens[0] || "F";
        return Math.max(0, GROUPS.findIndex(([, list]) => list.includes(first)));
      };
      const columns = GROUPS.map((_, index) => bench.filter((p) => groupOf(p) === index));
      // Round 4: every fact its own column (no small text under a name), names left-aligned so the entries line up in
      // both directions, the headshot centred on the name. Each group: Player | OVR | Min | Pos.
      const depthCells = (p, index) => p
        ? `<td class="ss-depth-name${index ? " is-group-start" : ""}"${opens(p)}><span class="ss-depth-player">${headshot(p)}<span class="ss-tile-name">${link(p)}${injury(p)}</span></span></td><td class="ss-depth-num">${ratingNumber(p.overall)}${drop(p)}</td><td class="ss-depth-num">${p.minutes ? esc(p.minutes) : "—"}</td><td class="ss-depth-num">${esc(p.position || "—")}</td>`
        : `<td class="ss-depth-name is-empty${index ? " is-group-start" : ""}"></td><td></td><td></td><td></td>`;
      const depthRows = Array.from({length: Math.max(1, ...columns.map((col) => col.length))}, (_, row) =>
        `<tr>${columns.map((col, index) => depthCells(col[row], index)).join("")}</tr>`).join("");
      const depthCols = GROUPS.map(() => `<col class="ss-depth-col-name"><col class="ss-depth-col-ovr"><col class="ss-depth-col-num"><col class="ss-depth-col-num">`).join("");
      const depthTable = `<table class="ss-depth-table is-by-group is-fields"><colgroup>${depthCols}</colgroup><thead>
          <tr class="ss-depth-groups">${GROUPS.map(([label], index) => `<th colspan="4" scope="colgroup"${index ? ` class="is-group-start"` : ""}>${label}</th>`).join("")}</tr>
          <tr class="ss-depth-fields">${GROUPS.map((_, index) => `<th scope="col" class="ss-depth-name${index ? " is-group-start" : ""}">Player</th><th scope="col">OVR</th><th scope="col">Min</th><th scope="col">Pos</th>`).join("")}</tr>
        </thead><tbody>${depthRows}</tbody></table>`;
      return `<div class="ss-team-board${rowsIn()}">
          <section class="ss-starters"><ol class="ss-starter-row">${starters.map(starterTile).join("")}</ol></section>
          ${bench.length ? `<section class="ss-depth">${panelTitle("Depth chart")}${depthTable}</section>` : ""}
        </div>`;
    },
    // Team profile: two titled panels, the strengths radar and the payroll chart with its numbers underneath.
    team_profile(slide) {
      const cap = slide.cap || {};
      const payout = slide.tax_payout;
      const horizon = slide.salary_horizon || {};
      const chart = typeof salaryHorizonChart === "function" && (horizon.seasons || []).length
        ? salaryHorizonChart({seasons: horizon.seasons, rows: horizon.rows || [], capByYear: horizon.cap_by_year || {}, className: "ss-payroll-chart"}) : "";
      const taxBill = payout && payout.tax_bill_millions > 0 ? [`Luxury tax paid (${esc(payout.season)})`, money(payout.tax_bill_millions)] : null;
      // Room below a line reads as "over" it when negative, never "$-16.5M".
      const room = (value, under, over) => (Number(value) < 0 ? [over, money(-Number(value))] : [under, money(value)]);
      const figures = [["Payroll", money(cap.payroll_millions)], ["Tax line", money(cap.tax_line_millions)],
                       room(cap.tax_space_millions, "Room under the tax", "Over the tax by"),
                       room(cap.hard_cap_space_millions, "Hard cap room", "Over the hard cap by"), ...(taxBill ? [taxBill] : [])];
      const lineHelp = {
        tax: "After the season you pay tax on every dollar over this line. The rate climbs the further over you are, and is higher if you paid it in three of the last four seasons. Teams under the line share part of the money.\n\nOver it, a trade must take back a similar salary. If your owner set a spending limit, ending past it costs you job security.",
        cap: "While you are over this line you cannot make a trade that adds salary, or sign anyone with the mid-level or bi-annual exceptions.\n\nYou can still re-sign your own players with Bird rights and sign minimum contracts.",
      };
      const about = (label) => {
        const help = /tax by|under the tax/.test(label) ? lineHelp.tax : /hard cap/i.test(label) ? lineHelp.cap : "";
        return help ? ` <span class="ss-info ss-payout-info ss-line-info"><i class="g-info" tabindex="0" aria-label="${attr(help)}">i</i><span class="ss-info-tip" aria-hidden="true">${esc(help)}</span></span>` : "";
      };
      const radarAxes = slide.radar || [];
      const bySide = ["offense", "defense"].map((side) => radarAxes.filter((a) => a.side === side));
      const radars = !radarAxes.length ? `<p class="ss-empty">—</p>`
        : bySide.every((axes) => axes.length >= 3)
          ? `<div class="ss-radar-pair">${bySide.map((axes) => curvedRadar(axes, slide.league_teams || 30)).join("")}</div>`
          : curvedRadar(radarAxes, slide.league_teams || 30);
      return `<div class="ss-profile">
          <section class="ss-panel ss-panel-radar is-centred-title">${panelTitle("Strengths")}${radars}</section>
          <section class="ss-panel ss-panel-payroll is-centred-title">${panelTitle("Payroll")}<div class="ss-payroll-block"><div class="ss-payroll">${chart}</div>
            <table class="ss-cap-table"><tbody>${figures.map(([label, value]) => `<tr><td class="ss-cap-label">${label}${about(label)}</td><td class="ss-cap-value">${value}</td></tr>`).join("")}</tbody></table></div></section>
        </div>`;
    },
    // Contracts to watch: bar charts, not salary tables. Every contract reads "$X × N" (UI style guide).
    contracts(slide) {
      const who = (p) => `<span class="ss-player ss-bar-player">${headshot(p)}<span class="ss-player-name">${name({...p, player_id: p.id})}</span></span>`;
      const extensions = slide.extensions || [];
      const extMax = Math.max(1, ...extensions.flatMap((p) => [Number(p.salary_millions) || 0, Number(p.projected_millions) || 0]));
      const share = (v, max) => Math.max(0.02, Math.min(1, (Number(v) || 0) / max)).toFixed(3);
      const extRows = extensions.map((p, i) => `<li class="ss-bar-row ss-ext-row" style="--i:${i}">${who(p)}${ratingNumber(p.overall)}
          <span class="ss-pair-bars"><span class="ss-hbar"><i class="ss-hbar-now" style="--share:${share(p.salary_millions, extMax)}"></i><em>${contract(p.salary_millions, p.years_left)}</em></span>
          <span class="ss-hbar"><i class="ss-hbar-next" style="--share:${share(p.projected_millions, extMax)}"></i><em>${p.projected_millions ? contract(p.projected_millions, p.projected_years) : "—"}</em></span></span></li>`).join("");
      const projectionHelp = "Estimated yearly salary uses the player’s role, age, health, current deal and, when available, similar contracts. The model estimates years from age, health and role. Actual offers may differ.";
      const projectionInfo = `<span class="ss-info"><span class="g-info" tabindex="0" aria-label="${attr(projectionHelp)}">i</span><span class="ss-info-tip" aria-hidden="true">${esc(projectionHelp)}</span></span>`;
      const left = `<section class="ss-panel ss-panel-ext">${panelTitle("Your extension candidates")}
          ${extensions.length ? `<ol class="ss-bar-list">${extRows}</ol><footer class="ss-bar-key"><span><i class="ss-hbar-now"></i>Now</span><span><i class="ss-hbar-next"></i>Projected extension${projectionInfo}</span></footer>` : `<p class="ss-panel-empty">No one on your team is eligible for an extension.</p>`}</section>`;
      // Players who could be on the move (the front offices' trade block); each bar is
      // his salary, coloured by his rating, so a long red bar is an expensive, lower-rated player.
      const movers = slide.movers || [];
      const list = movers.length ? movers : (slide.expiring || []);
      const max = Math.max(1, ...list.map((p) => Number(p.salary_millions) || 0));
      const moverRow = (p, i, scale = max) => `<li class="ss-bar-row ss-move-row" style="--i:${i}">${who(p)}${teamCell(p.team)}${ratingNumber(p.overall)}
          <span class="ss-hbar"><i style="--share:${share(p.salary_millions, scale)};background-color:${Number.isFinite(Number(p.overall)) ? ratingColor(p.overall) : "#8a97a3"}"></i><em>${contract(p.salary_millions, p.years_left)}</em></span></li>`;
      const body = list.length ? `<ol class="ss-bar-list">${list.map((p, i) => moverRow(p, i)).join("")}</ol>` : `<p class="ss-panel-empty">—</p>`;
      const right = `<section class="ss-panel ss-panel-movers">${panelTitle(movers.length ? "Could be on the move" : "Biggest expiring deals")}${body}</section>`;
      // With the trade block on the right, next summer's biggest expiring deals sit under your extensions.
      const expiring = movers.length ? (slide.expiring || []).slice(0, 5) : [];
      const expMax = Math.max(1, ...expiring.map((p) => Number(p.salary_millions) || 0));
      const expiringPanel = expiring.length ? `<section class="ss-panel ss-panel-expiring">${panelTitle("Biggest expiring deals")}<ol class="ss-bar-list">${expiring.map((p, i) => moverRow(p, i + extensions.length, expMax)).join("")}</ol></section>` : "";
      return `<div class="ss-contracts${rowsIn()}"><div class="ss-contracts-left">${left}${expiringPanel}</div>${right}</div>`;
    },
    prospects(slide) {
      // Round 13: photos, school logos, the spread of the league's 30 boards (box: middle half, whiskers: every team,
      // tick: consensus, gold dot: your scouts) and how far your scouts differ from the league.
      const rows = slide.prospects || [];
      const ranks = rows.flatMap((p) => [p.consensus_worst, p.consensus_rank, p.your_rank]).map(Number).filter(Number.isFinite);
      const maxRank = Math.max(10, Math.ceil(Math.max(1, ...ranks) / 5) * 5);
      const range = (p) => typeof seasonProspectRankRange === "function" ? seasonProspectRankRange({consensusRank: p.consensus_rank, rank: p.your_rank,
        draftRangeLow: (p.consensus_middle || [])[0], draftRangeHigh: (p.consensus_middle || [])[1], consensusBest: p.consensus_best, consensusWorst: p.consensus_worst}, maxRank, "rank") : esc(p.consensus_rank);
      const yours = (p) => {
        if (!p.your_rank) return "—";
        const diff = Number(p.consensus_rank) - Number(p.your_rank);
        const tag = Number.isFinite(diff) && diff ? `<small class="ss-rank-diff ${diff > 0 ? "is-up" : "is-down"}" title="${attr(diff > 0 ? `Your scouts rank him ${diff} higher than the league` : `Your scouts rank him ${-diff} lower than the league`)}">${diff > 0 ? "▲" : "▼"}${Math.abs(diff)}</small>` : "";
        return `<span class="ss-your-rank"><b>#${esc(p.your_rank)}</b>${tag}</span>`;
      };
      const school = (p) => `<span class="ss-school">${typeof prospectOriginMarkup === "function" ? prospectOriginMarkup(p.school) : ""}<span>${esc(p.school || "—")}</span></span>`;
      const scouted = (p) => {
        if (p.scouted_pct === null || p.scouted_pct === undefined) return "—";
        const pct = Math.max(0, Math.min(100, Number(p.scouted_pct)));
        return `<span class="ss-scouted"><i><b style="width:${pct.toFixed(0)}%"></b></i><strong>${num(pct, 0)}%</strong></span>`;
      };
      const prospectCell = (p) => {
        const details = esc([p.position, p.age ? num(p.age, 0) : ""].filter(Boolean).join(" · "));
        const button = p.id ? `<button type="button" class="ss-player-link" data-ss-prospect="${attr(p.id)}">${esc(p.name)}</button>` : undefined;
        return playerCell(p, details, button);
      };
      return `<div class="ss-prospects"><div class="ss-boxed">${table([
        {label: "#", render: (p) => p.consensus_rank, cls: "ss-num", width: "40px"},
        {label: "Prospect", render: prospectCell, cls: "ss-left ss-prospect-name", width: "156px"},
        {label: "Height", render: (p) => esc(p.height || "—"), cls: "ss-num", width: "55px"},
        {label: "From", render: school, cls: "ss-left ss-prospect-school", width: "100px"},
        {label: "Anticipated overall today", render: (p) => ratingNumber(p.scout_now), cls: "ss-num", width: "88px"},
        {label: "Expected peak overall", render: (p) => ratingNumber(p.scout_peak), cls: "ss-num", width: "70px"},
        {label: "Floor", render: (p) => ratingNumber(p.scout_floor), cls: "ss-num", width: "53px"},
        {label: "Ceiling", render: (p) => ratingNumber(p.scout_ceiling), cls: "ss-num", width: "57px"},
        {label: "League boards", render: range, cls: "ss-left ss-range-col", width: "125px"},
        {label: "Your scouts", render: yours, cls: "ss-num", width: "66px"},
        {label: "Scouted", render: scouted, cls: "ss-left", width: "80px"},
      ], rows, {sorted: 0})}</div><div class="season-prospect-legend ss-range-legend"><span><i class="is-box"></i>Middle half of teams</span><span><i class="is-whisker"></i>Every team</span><span><i class="is-median"></i>League consensus</span><span><i class="season-prospect-ours-key"></i>Your scouts</span></div></div>`;
    },
    storylines(slide) {
      // Round 13: each story with its team's logo, the players in it and one headline number.
      const story = (item) => {
        const faces = (item.players || []).filter((p) => p && p.name).map((p) => `<span class="ss-story-face" title="${attr(p.name)}">${headshot(p)}</span>`).join("");
        const stat = item.stat && item.stat.value !== null && item.stat.value !== undefined ? `<div class="ss-story-stat${item.stat.tone === "bad" ? " is-bad" : ""}"><b>${esc(item.stat.value)}</b><small>${esc(item.stat.label || "")}</small></div>` : "";
        return `<section class="ss-story ss-story-rich">${item.team?.abbrev ? logo(item.team.abbrev, "ss-story-logo") : ""}<div class="ss-story-body"><h4>${esc(item.title)}</h4><p>${esc(item.text)}</p>${faces ? `<div class="ss-story-faces">${faces}</div>` : ""}</div>${stat}</section>`;
      };
      const stories = (slide.items || []).slice(0, 9).map(story).join("");
      return stories ? `<div class="ss-stories ss-stories-rich ss-outlook-card-grid">${stories}</div>` : `<p class="ss-empty">A quiet summer.</p>`;
    },
    injuries(slide) {
      if (!(slide.players || []).length) return `<p class="ss-empty">No rated player starts the season with an absence of more than 20 games.</p>`;
      // Round 13: a team logo, the injury in the team-coloured accent and the games missed as the headline number; text
      // wraps inside its card.
      const nameButton = (p) => p.id ? `<button type="button" class="ss-player-link" data-ss-health-player="${attr(p.id)}">${esc(p.name)}</button>` : undefined;
      // "No timeline for a return" is the game's player who will not play again: no date, no second "(illness)".
      const gone = (p) => /no timeline/i.test(p.injury || "");
      return `<div class="ss-stories ss-stories-rich ss-outlook-card-grid ss-injuries">${slide.players.slice(0, 9).map((p) => `<section class="ss-story ss-story-rich ss-injury-card">${p.team?.abbrev ? logo(p.team.abbrev, "ss-story-logo") : ""}<div class="ss-story-body">${playerCell(p, esc(`${p.team?.abbrev || ""} · ${num(p.overall)} rating`), nameButton(p))}
        <p><b class="ss-injury-name">${esc(capitalize(p.injury || "injury"))}</b>${p.part && !gone(p) ? ` (${esc(p.part)})` : ""}</p><p>${gone(p) ? "Expected to retire." : p.return_date ? `Back around ${esc(shortDate(p.return_date))}.` : ""}</p></div><div class="ss-story-stat is-bad"><b>${p.whole_season ? "Season" : esc(p.games)}</b><small>${p.whole_season ? "out" : "games out"}</small></div></section>`).join("")}</div>`;
    },
  };

  // Pages layout (branch sidebar-pages): the slideshow fills the page area and the sidebar stays usable, so only the
  // page sheet goes inert; the board keeps the whole app inert as before.
  function setAppInert(on) {
    const pages = document.documentElement.dataset.layout === "pages" && document.querySelector(".is-pages .pages-sheet");
    const target = pages || document.getElementById("app");
    if (on) target?.setAttribute("inert", ""); else { target?.removeAttribute("inert"); document.getElementById("app")?.removeAttribute("inert"); }
  }

  function slideBody(slide) {
    if (slide.unavailable) return `<p class="ss-empty">${esc(slide.unavailable)}</p>`;
    const render = RENDER[slide.key];
    return render ? render(slide) : `<p class="ss-empty">Nothing to show.</p>`;
  }

  function paginatePowerRows(box) {
    const table = box.querySelector("table");
    const body = box.parentElement;
    const pager = body.querySelector(".ss-power-pager");
    const [previous, next] = pager.querySelectorAll("button");
    const range = pager.querySelector("span");
    let start = 0;
    let pageSize = 1;

    const showPage = () => {
      const rows = [...table.tBodies[0].rows];
      const end = Math.min(start + pageSize, rows.length);
      rows.forEach((row, index) => {
        row.hidden = index < start || index >= end;
        if (!row.hidden) row.style.setProperty("--i", index - start);
      });
      previous.disabled = start === 0;
      next.disabled = end === rows.length;
      range.textContent = rows.length ? `Teams ${start + 1}–${end} of ${rows.length}` : "No teams";
    };

    const fit = () => {
      const rows = [...table.tBodies[0].rows];
      box.style.removeProperty("--ss-power-row-height");
      rows.forEach((row) => { row.hidden = false; });
      const rowHeight = Math.ceil(Math.max(32, ...rows.map((row) => row.getBoundingClientRect().height)));
      box.style.setProperty("--ss-power-row-height", `${rowHeight}px`);
      const chrome = box.offsetHeight - table.offsetHeight + table.tHead.offsetHeight + pager.offsetHeight;
      const gap = parseFloat(getComputedStyle(body).rowGap);
      const capacity = Math.max(1, Math.floor((body.clientHeight - chrome - gap) / rowHeight));
      // Balance the pages so the final one does not hold just a few teams.
      pageSize = rows.length ? Math.ceil(rows.length / Math.ceil(rows.length / capacity)) : 1;
      start = Math.floor(start / pageSize) * pageSize;
      showPage();
      // The page's rows then share what height is left, so the table reaches the bottom.
      const tall = Math.floor((body.clientHeight - chrome - gap) / pageSize);
      if (tall > rowHeight) box.style.setProperty("--ss-power-row-height", `${Math.min(tall, 64)}px`);
    };

    for (const button of [previous, next]) {
      button.addEventListener("click", () => {
        start += Number(button.dataset.ssPowerPage) * pageSize;
        showPage();
      });
    }
    resetPowerPage = () => { start = 0; showPage(); };
    fit();
    powerRowsObserver = new ResizeObserver(fit);
    powerRowsObserver.observe(body);
    document.fonts?.ready.then(() => { if (box.isConnected) fit(); });
  }

  // The rating spread has steps of its own, taken with Next and Back before the slide changes: the league, then your
  // starting five on it, then the seasons ahead: the whole league, your team alone, and your team's ranges.
  const stepsOf = (slide) => (slide?.key === "ratings_spread" && globalThis.RatingSpread
    ? ["league", ...(slide.mine?.length ? ["mine"] : []), ...(slide.loadOutlook && globalThis.RatingOutlook ? globalThis.RatingOutlook.STAGES : [])]
    : []);
  const OUTLOOK_NOTE = [
    "Each line is a player’s likely overall, this season and the next three.",
    "The shaded range around your players shows how far better or worse playing time, coaching and seasons could take them. It is not a promise.",
    "Point at a name to pick him out.",
  ].join("\n\n");

  const isAhead = (step) => Boolean(globalThis.RatingOutlook?.STAGES.includes(step));

  // A new title for the same slide: the old words lift away and the new ones rise into their place.
  function swapTitle(heading, title) {
    if (heading.dataset.next === title || (!heading.dataset.next && heading.textContent === title)) return;
    heading.getAnimations?.().forEach((animation) => animation.cancel());
    if (reducedMotion() || !heading.animate) { delete heading.dataset.next; heading.textContent = title; return; }
    heading.dataset.next = title;
    const out = heading.animate([{opacity: 1, transform: "none"}, {opacity: 0, transform: "translateY(-16px)"}], {duration: 220, easing: "ease-in", fill: "forwards"});
    out.finished.then(() => {
      heading.textContent = title;
      delete heading.dataset.next;
      out.cancel();
      heading.animate([{opacity: 0, transform: "translateY(18px) scale(.94)"}, {opacity: 1, transform: "none"}], {duration: 480, easing: "cubic-bezier(.2, .8, .2, 1)"});
    }, () => {});
  }

  function setHeading(title, note) {
    const row = show.root.querySelector(".ss-title-row");
    if (!row) return;
    swapTitle(row.querySelector("h2"), title);
    row.querySelector(".g-info")?.setAttribute("aria-label", note || "");
    const tip = row.querySelector(".ss-info-tip");
    if (tip) tip.textContent = note || "";
  }

  // The projection takes a few seconds, so it is asked for as soon as the slide is up.
  function loadOutlook(slide) {
    slide.outlook ||= Promise.resolve(slide.loadOutlook()).catch(() => null);
    return slide.outlook;
  }

  function showOutlook(slide, animate) {
    const chart = show.chart;
    chart?.waiting();
    show.waiting = true;
    loadOutlook(slide).then((data) => {
      // He may have pressed back or left the slide while it was being worked out.
      const step = stepsOf(slide)[show.step];
      if (show.chart !== chart || !isAhead(step)) return;
      show.waiting = false;
      if (!data?.seasons?.length || !Object.keys(data.team || {}).length) {
        slide.outlook = null;
        chart?.outlook(null, null);
        return;
      }
      setHeading("Projected overall", OUTLOOK_NOTE);
      chart?.outlook(data, step, {animate: animate && !reducedMotion()});
    });
  }

  // Every player's photo by id, asked for once per slideshow.
  function playerFaces() {
    if (typeof action !== "function" || typeof savePayload !== "function") return null;
    show.data.faces ||= Promise.resolve(action("player_finder", savePayload()))
      .then((response) => Object.fromEntries((response.rows || []).map((row) => [row.id, row.headshot_url])))
      .catch(() => ({}));
    return show.data.faces;
  }

  function render(direction = 0) {
    powerRowsObserver?.disconnect();
    show.chart?.destroy();
    show.chart = null;
    show.payroll?.destroy();
    show.payroll = null;
    resetPowerPage = null;
    const root = show.root;
    const data = show.data;
    const slides = data.slides || [];
    const index = show.index;
    const slide = slides[index] || {};
    const last = index === slides.length - 1;
    // Coming back from the next slide, the chart is at its last step.
    const steps = stepsOf(slide);
    show.step = direction < 0 ? Math.max(0, steps.length - 1) : 0;
    show.waiting = false;
    const counter = `${String(index + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`;
    const dots = `<div class="ss-dots" aria-hidden="true">${slides.map((_, i) => `<i class="${i === index ? "on" : ""}"></i>`).join("")}</div>`;
    root.hidden = false;
    root.innerHTML = `<div class="ss-backdrop" aria-hidden="true"></div>
      <article class="ss-card${reducedMotion() || !direction ? "" : direction > 0 ? " ss-enter-next" : " ss-enter-prev"}" role="dialog" aria-modal="true" aria-labelledby="ssTitle" tabindex="-1" data-slide="${attr(slide.key)}" data-kind="${attr(data.kind)}">
        <header class="game-tutorial-titlebar ss-titlebar"><span>${esc(data.label?.toUpperCase() || KIND_LABEL[data.kind] || "SEASON")} · ${esc(data.period || data.season)}</span><span${data.kind === "welcome" ? ' class="sr-only"' : ""} aria-label="Slide ${index + 1} of ${slides.length}">${counter}</span></header>
        <div class="ss-content" aria-live="polite">
          ${slide.key === "title" ? "" : `<div class="ss-title-row"><h2 id="ssTitle"${slide.logo && slide.key !== "your_team" ? ` class="ss-title-team" aria-label="${attr(slide.title || "")}"` : ""}>${slide.key === "your_team" ? "Starting five" : slide.logo ? titleTeam(slide) : esc(slide.title || "")}</h2>
            ${slide.note ? `<span class="ss-info"><i class="g-info" tabindex="0" aria-label="${attr(slide.note)}">i</i><span class="ss-info-tip" aria-hidden="true">${esc(slide.note)}</span></span>` : ""}</div>`}
          <div class="ss-body">${slideBody(slide)}</div>
          <div class="ss-welcome-footer">${dots}</div>
        </div>
        <footer class="game-tutorial-actions ss-actions">
          <button type="button" class="game-tutorial-skip ss-skip" data-ss-action="skip">${esc(data.skip_label || SKIP_LABEL[data.kind] || "Skip")}</button>
          <button type="button" class="ss-back" data-ss-action="previous" ${index === 0 ? "disabled" : ""}>Back</button>
          <button type="button" class="ss-next" data-ss-action="next">${last ? "Finish" : "Next"}</button>
        </footer>
      </article>`;
    const powerTable = root.querySelector(".ss-power-rankings");
    if (powerTable) paginatePowerRows(powerTable);
    const spread = root.querySelector(".ss-spread");
    if (spread) {
      show.chart = globalThis.RatingSpread.mount(spread, slide, {color: ratingColor, revealed: show.step > 0 && steps.includes("mine")});
      if (steps.some(isAhead)) {
        loadOutlook(slide);
        if (isAhead(steps[show.step])) showOutlook(slide, false);
      }
    }
    const faces = [...root.querySelectorAll("[data-ss-face]")];
    if (faces.length) playerFaces()?.then((urls) => faces.forEach((span) => {
      const url = urls?.[span.dataset.ssFace];
      if (url && span.isConnected) span.innerHTML = `<img src="${attr(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`;
      else span.classList.add("ss-headshot-empty");
    }));
    const payroll = slide.key === "team_profile" && root.querySelector(".ss-payroll");
    if (payroll && globalThis.PayrollReveal) show.payroll = globalThis.PayrollReveal.mount(payroll, slide.salary_horizon || {}, {animate: !reducedMotion(), faces: playerFaces()});
    requestAnimationFrame(() => root.querySelector('[data-ss-action="next"]')?.focus({preventScroll: true}));
  }

  function move(step) {
    if (!show.open) return;
    const slide = show.data.slides?.[show.index];
    const steps = stepsOf(slide);
    const within = show.step + step;
    if (within >= 0 && within < steps.length) {
      // The seasons ahead are still being worked out: hold here until they arrive.
      if (step > 0 && show.waiting) return;
      const was = steps[show.step];
      show.step = within;
      if (isAhead(steps[within])) return showOutlook(slide, true);
      if (isAhead(was)) {
        // Back to this season's columns, as they were left.
        show.waiting = false;
        show.chart?.outlook(null, null);
        setHeading(slide.title, slide.note);
      }
      show.chart?.reveal(steps[within] === "mine");
      return;
    }
    const next = show.index + step;
    if (next < 0) return;
    if (next >= (show.data.slides || []).length) return close({completed: true});
    show.index = next;
    render(step);
  }

  // Keep the rendered slide (including its sort order) while a card is open.
  function suspendForCard(returnFocus = null) {
    show.cardReturnFocus = returnFocus;
    show.suspended = true;
    show.root.hidden = true;
    setAppInert(false);
    document.body.classList.remove("season-slideshow-open");
    let back = document.getElementById("ssReturn");
    if (!back) {
      back = document.createElement("button");
      back.type = "button"; back.id = "ssReturn"; back.className = "ss-return";
      back.addEventListener("click", resume);
      document.body.appendChild(back);
    }
    back.textContent = `← Back to ${show.data?.back_label || KIND_TITLE[show.data?.kind] || "slideshow"}`;
  }

  async function openPlayer(playerId, {initialPage = null, returnFocus = null} = {}) {
    if (!playerId || typeof dashboardPlayerCard !== "function") return;
    suspendForCard(returnFocus);
    try {
      await dashboardPlayerCard(playerId, {initialPage});
    } catch (error) {
      resume();
      showToast(error.message || "Could not open the player card.", true);
    }
  }

  // A game's logo or score opens that game's box score (the one the schedule and playoffs pages use), with the series'
  // other games a step away. It sits above the slideshow; closing it returns here.
  function openBox(button) {
    if (typeof openBoxScore !== "function") return;
    const gameIds = String(button.dataset.ssBoxIds || "").split("|").filter(Boolean);
    const gameIndex = Number(button.dataset.ssBoxIndex);
    return openBoxScore(button.dataset.ssBox, gameIds.length ? {gameIds, gameIndex: Number.isInteger(gameIndex) && gameIndex >= 0 ? gameIndex : 0} : {});
  }

  async function openProspect(button) {
    const prospectId = button.dataset.ssProspect;
    const prospect = show.data.slides[show.index]?.prospects?.find((p) => p.id === prospectId);
    if (!prospect || typeof draftProspectCard !== "function") return;
    const seasonStart = Number.parseInt(show.data.season, 10);
    const draftYear = Number.isFinite(seasonStart) ? String(seasonStart + 1) : undefined;
    suspendForCard(button);
    try {
      await draftProspectCard(prospectId, {
        name: prospect.name,
        consensusRank: prospect.consensus_rank,
        prospect: {draft_year: draftYear},
      });
    } catch (error) {
      resume();
      showToast(error.message || "Could not open the prospect card.", true);
    }
  }

  function resume() {
    document.getElementById("ssReturn")?.remove();
    if (!show.open || !show.suspended) return;
    show.suspended = false;
    show.root.hidden = false;
    setAppInert(true);
    document.body.classList.add("season-slideshow-open");
    const focus = show.cardReturnFocus || show.root.querySelector(".ss-card");
    show.cardReturnFocus = null;
    focus?.focus({preventScroll: true});
  }

  function close({completed = false} = {}) {
    if (!show.open) return;
    show.open = false;
    setLock(false);
    show.chart?.destroy();
    show.chart = null;
    show.payroll?.destroy();
    show.payroll = null;
    powerRowsObserver?.disconnect();
    resetPowerPage = null;
    show.cardReturnFocus = null;
    show.suspended = false;
    document.getElementById("ssReturn")?.remove();
    show.root.hidden = true;
    show.root.innerHTML = "";
    setAppInert(false);
    document.body.classList.remove("season-slideshow-open");
    const focus = show.returnFocus;
    show.returnFocus = null;
    if (focus?.isConnected && !focus.disabled) focus.focus({preventScroll: true});
    const {kind, season} = show.data;
    window.dispatchEvent(new CustomEvent("season-slideshow-closed", {detail: {kind, season, completed}}));
  }

  // A pop-up (Settings, Find a player, a confirm, the command palette) opened from the live sidebar sits above the slide
  // (season-slideshow.css), so the slide must not take its keys or its focus while one is open.
  function popupOpen() {
    const modal = document.getElementById("modalRoot");
    return Boolean((modal && !modal.hidden) || document.querySelector(".ask-confirm-root, .command-overlay"));
  }

  function keydown(event) {
    if (!show.open) return;
    // A new save's Welcome holds the sidebar until it is finished or skipped, its keyboard shortcuts included.
    const handled = ["Escape", "ArrowRight", "ArrowLeft", "Enter", "Tab"].includes(event.key);
    if (show.locked && !popupOpen() && !handled) event.stopImmediatePropagation();
    if (show.suspended || popupOpen()) return;
    const root = show.root;
    if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); return close(); }
    if (event.key === "ArrowRight") { event.preventDefault(); event.stopImmediatePropagation(); return move(1); }
    if (event.key === "ArrowLeft") { event.preventDefault(); event.stopImmediatePropagation(); return move(-1); }
    const header = event.target?.closest?.(".ss-table th[data-ss-sort]");
    if (header && root.contains(header) && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault(); event.stopImmediatePropagation(); return sortTable(header);
    }
    if (event.key === "Enter") {
      const button = event.target?.closest?.("[data-ss-action], [data-ss-power-page], [data-ss-prospect], [data-ss-health-player]");
      if (button && root.contains(button)) return; // the focused button handles Enter itself
      event.preventDefault(); event.stopImmediatePropagation(); return move(1);
    }
    if (event.key === "Tab") {
      const focusable = [...root.querySelectorAll("button:not(:disabled), [tabindex='0']")];
      const first = focusable[0];
      const lastEl = focusable.at(-1);
      if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) { event.preventDefault(); lastEl?.focus(); }
      else if (!event.shiftKey && (document.activeElement === lastEl || !root.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
      event.stopImmediatePropagation();
      return;
    }
    if (!root.contains(event.target)) { event.preventDefault(); event.stopImmediatePropagation(); }
  }

  // A preseason outlook opens on a title slide (the season, your team's mark and name); the game's own slides follow.
  function withTitleSlide(data) {
    if (data.kind !== "outlook") return data;
    // The starting five and depth chart live on Home now, so the outlook skips that slide (user, 2026-12-10).
    if (data.slides?.some((slide) => slide.key === "your_team")) data = {...data, slides: data.slides.filter((slide) => slide.key !== "your_team")};
    if (data.slides?.[0]?.key === "title") return data;
    const team = typeof userTeam === "function" ? userTeam() : "";
    const name = team && typeof dashboardTeamName === "function" ? dashboardTeamName(team) : "";
    const heading = KIND_TITLE.outlook;
    return {...data, slides: [{key: "title", title: heading, heading, season_label: `${data.period || data.season} season`, logo: team || "", team_name: name && name !== team ? name : ""}, ...data.slides]};
  }

  function setLock(on) {
    show.locked = on;
    document.body.classList.toggle("welcome-locked", on);
  }

  function present(data, {startAt = 0, lock = false} = {}) {
    show.root ||= document.getElementById("seasonSlideshow");
    if (!show.root || !data || !(data.slides || []).length) return false;
    show.data = withTitleSlide(data);
    data = show.data;
    show.index = Math.max(0, Math.min(startAt, data.slides.length - 1));
    show.returnFocus = document.activeElement;
    show.root.inert = false;
    show.open = true;
    setLock(lock);
    setAppInert(true);
    document.body.classList.add("season-slideshow-open");
    render(0);
    return true;
  }

  function wire() {
    show.root = document.getElementById("seasonSlideshow");
    if (!show.root) return;
    show.root.addEventListener("click", (event) => {
      const header = event.target.closest(".ss-table th[data-ss-sort]");
      if (header) return sortTable(header);
      const prospectButton = event.target.closest(".ss-prospects tbody tr")?.querySelector("[data-ss-prospect]");
      if (prospectButton) return openProspect(prospectButton);
      const healthButton = event.target.closest(".ss-injury-card")?.querySelector("[data-ss-health-player]");
      if (healthButton) return openPlayer(healthButton.dataset.ssHealthPlayer, {initialPage: "health", returnFocus: healthButton});
      const playerLink = event.target.closest("[data-ss-player]") || event.target.closest("[data-ss-tile-player]");
      if (playerLink) return openPlayer(playerLink.dataset.ssPlayer || playerLink.dataset.ssTilePlayer);
      const boxButton = event.target.closest("[data-ss-box]");
      if (boxButton) return openBox(boxButton);
      const button = event.target.closest("[data-ss-action]");
      if (!button) return;
      const name = button.dataset.ssAction;
      if (name === "previous") move(-1);
      if (name === "next") move(1);
      if (name === "skip") close();
    });
    document.addEventListener("keydown", keydown, true);
    const modalRoot = document.getElementById("modalRoot");
    if (modalRoot) new MutationObserver(() => { show.root.inert = !modalRoot.hidden; }).observe(modalRoot, {attributes: true, attributeFilter: ["hidden"]});
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
  window.SeasonSlideshow = Object.freeze({present, close, move, isOpen: () => show.open, redrawIfOn: (key) => { if (show.open && show.data?.slides?.[show.index]?.key === key) render(0); }, current: () => (show.open ? {kind: show.data?.kind, season: show.data?.season, index: show.index} : null), RENDER, curvedRadar, withTitleSlide});
})();
