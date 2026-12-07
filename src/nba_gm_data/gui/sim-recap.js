/* The recap shown when a sim step of a week or longer ends: your games, the best performances, new highs, streaks and
   milestones. It is asked for once, when the step ends (`sim_recap` action, src/nba_gm_data/sim_recap.py), and drawn in
   the season slideshow's card (season-slideshow.js); nothing here computes a game value. */
(function () {
  "use strict";

  // A day or "sim to next game" never opens it; the server also needs a few games in the stretch.
  const MIN_DAYS = 4;
  let pending = null;   // {save, from, through, recap?}
  let asking = false;

  const esc = (value) => escapeHtml(String(value ?? ""));
  const attr = (value) => escapeAttr(String(value ?? ""));
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const shortDate = (iso) => { const parts = /^\d{4}-(\d{2})-(\d{2})/.exec(String(iso || "")); return parts ? `${MONTHS[Number(parts[1]) - 1]} ${Number(parts[2])}` : ""; };
  const ordinal = (value) => { const n = Number(value), s = ["th", "st", "nd", "rd"], m = n % 100; return n ? `${n}${s[(m - 20) % 10] || s[m] || s[0]}` : "—"; };
  const number = (value) => Number(value || 0).toLocaleString("en-US");
  const one = (value) => (value === null || value === undefined ? "—" : Number(value).toFixed(1));
  const percent = (value, max) => Math.max(0, Math.min(100, (Number(value) / Math.max(1, Number(max))) * 100)).toFixed(1);

  const logo = (team, cls = "") => {
    const src = typeof teamLogoSrc === "function" ? teamLogoSrc(team?.abbrev) : "";
    return src ? `<img class="ss-logo ${cls}" src="${attr(src)}" alt="" aria-hidden="true" decoding="async" />` : "";
  };
  const team = (value) => `<span class="ss-team">${logo(value)}<b>${esc(value?.abbrev || "—")}</b></span>`;
  const face = (player) => player?.headshot_url
    ? `<span class="ss-headshot"><img src="${attr(player.headshot_url)}" alt="" aria-hidden="true" decoding="async" referrerpolicy="no-referrer" /></span>`
    : `<span class="ss-headshot ss-headshot-empty" aria-hidden="true"></span>`;
  const name = (player) => `<button type="button" class="ss-player-link" data-ss-player="${attr(player.id)}">${esc(player.name)}</button>`;
  // Who: photo, name and team, with your own players marked.
  const who = (player) => `<header class="sr-who">${face(player)}<span>${name(player)}${team(player.team)}</span></header>`;
  const result = (game) => (game?.result ? `<span class="sr-result"><b class="${game.result === "W" ? "sr-win" : "sr-loss"}">${esc(game.result)}</b> ${Number(game.points)}-${Number(game.opponent_points)}</span>` : "");
  const gameFoot = (game) => `<footer class="sr-foot">${result(game)}<span class="sr-opponent">${game?.home ? "vs" : "@"} ${logo(game?.opponent)}<b>${esc(game?.opponent?.abbrev || "")}</b></span><time>${shortDate(game?.date)}</time></footer>`;
  const figure = (value, label) => `<span class="sr-figure"><b>${esc(value)}</b><small>${esc(label)}</small></span>`;
  const card = (player, body, cls = "") => `<article class="sr-card${player.user ? " is-user" : ""}${cls ? ` ${cls}` : ""}">${who(player)}${body}</article>`;
  // Cards share the slide: up to three across, and the rows share its height.
  const grid = (cards) => `<div class="sr-grid" style="--sr-columns:${cards.length <= 3 ? Math.max(1, cards.length) : cards.length === 4 ? 2 : 3}">${cards.join("")}</div>`;

  function teamSlide(slide) {
    const games = slide.games || [];
    const biggest = Math.max(10, ...games.map((game) => Math.abs(game.points - game.opponent_points)));
    const margins = games.map((game) => {
      const margin = game.points - game.opponent_points;
      const bar = `<i class="sr-margin-bar" style="height:${percent(Math.abs(margin), biggest)}%"></i>`;
      const label = `${game.result} ${game.points}-${game.opponent_points} ${game.home ? "vs" : "at"} ${game.opponent.abbrev}, ${shortDate(game.date)}`;
      return `<li class="${margin > 0 ? "is-win" : "is-loss"}" title="${attr(label)}" aria-label="${attr(label)}">
        <span class="sr-up">${margin > 0 ? `<em>+${margin}</em>${bar}` : ""}</span><span class="sr-down">${margin > 0 ? "" : `${bar}<em>${margin}</em>`}</span>
        <span class="sr-margin-foot">${logo(game.opponent)}${games.length > 8 ? "" : `<small>${game.points}-${game.opponent_points}</small>`}</span></li>`;
    }).join("");
    const moved = slide.place_before && slide.place && slide.place_before !== slide.place;
    const better = moved && slide.place < slide.place_before;
    const place = slide.place ? `<div class="sr-place"><small>${esc(slide.conference || "Conference")}</small><span>${moved ? `<s>${ordinal(slide.place_before)}</s><i class="${better ? "sr-win" : "sr-loss"}" aria-label="${better ? "up to" : "down to"}">${better ? "▲" : "▼"}</i>` : ""}<b>${ordinal(slide.place)}</b></span></div>` : "";
    const players = slide.players || [];
    const top = Math.max(1, ...players.map((row) => Math.max(row.points, row.points_before || 0)));
    const rows = players.map((row) => {
      const change = row.points_before === null || row.points_before === undefined ? null : row.points - row.points_before;
      return `<tr><td class="ss-left ss-player-col"><span class="ss-player">${face(row)}<span>${name(row)}</span></span></td><td>${row.games}</td><td>${one(row.minutes)}</td>
        <td class="sr-scoring"><span class="sr-compare"><span class="sr-track"><i class="sr-fill" style="width:${percent(row.points, top)}%"></i>${change === null ? "" : `<i class="sr-marker" style="left:${percent(row.points_before, top)}%" title="${one(row.points_before)} before"></i>`}</span><b>${one(row.points)}</b><em class="${change === null || Math.abs(change) < 0.05 ? "" : change > 0 ? "sr-win" : "sr-loss"}">${change === null ? "" : `${change > 0 ? "+" : ""}${change.toFixed(1)}`}</em></span></td>
        <td>${one(row.rebounds)}</td><td>${one(row.assists)}</td></tr>`;
    }).join("");
    const head = [["Player", "ss-left"], ["G", ""], ["MIN", ""], ["PTS", "sr-scoring"], ["REB", ""], ["AST", ""]]
      .map(([label, cls]) => `<th scope="col" class="${cls}" data-ss-sort tabindex="0" title="Sort by ${attr(label)}"${label === "PTS" ? ' aria-sort="descending"' : ""}><span class="sort-label">${label}</span></th>`).join("");
    const compared = players.some((row) => row.points_before !== null && row.points_before !== undefined);
    return `<div class="sr-team">
      <div class="sr-team-head">${logo(slide.team, "ss-logo-xl")}<div class="sr-record"><b>${slide.wins}-${slide.losses}</b><small>${slide.season_wins}-${slide.season_losses} on the season</small></div>${place}</div>
      <ol class="sr-margins${games.length > 12 ? " is-dense" : ""}" aria-label="Winning and losing margins">${margins}</ol>
      <table class="ss-table sr-players" aria-label="Your players over these games"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>
      ${compared ? `<p class="sr-legend"><i class="sr-marker-key"></i>Before these games</p>` : ""}
    </div>`;
  }

  function starsSlide(slide) {
    const rows = slide.rows || [];
    const top = Math.max(1, ...rows.map((row) => row.game_score));
    // Steals or blocks joins the line when there were several: one of the two, so the line stays one line.
    const extra = (row) => (Math.max(row.steals, row.blocks) < 3 ? "" : row.steals >= row.blocks ? figure(row.steals, "STL") : figure(row.blocks, "BLK"));
    return grid(rows.map((row) => card(row, `<div class="sr-line">${figure(row.points, "PTS")}${figure(row.rebounds, "REB")}${figure(row.assists, "AST")}${extra(row)}</div>
      <span class="sr-score"><small>Game score</small><span class="sr-track"><i class="sr-fill" style="width:${percent(row.game_score, top)}%"></i></span><b>${one(row.game_score)}</b></span>${gameFoot(row.game)}`, "sr-star")));
  }

  // The player's recent games in this number, the new best last, with a line at the old one.
  function history(row) {
    const values = row.history || [];
    const top = Math.max(1, row.value);
    const bars = values.map((value, index) => `<i class="sr-column-bar${index === values.length - 1 ? " is-new" : ""}" style="height:${percent(value, top)}%" title="${Number(value)}"></i>`).join("");
    return `<div class="sr-columns" role="img" aria-label="Recent games, ${esc(row.label)}: ${attr(values.join(", "))}">${bars}<i class="sr-marker-line" style="bottom:${percent(row.previous, top)}%"><span>${Number(row.previous)}</span></i></div>`;
  }

  function highsSlide(slide) {
    return grid((slide.rows || []).map((row) => card(row, `<div class="sr-headline"><b>${Number(row.value)}</b><span><strong>${esc(row.label)}</strong><em class="sr-kind is-${attr(row.kind)}">${row.kind === "career" ? "Career high" : "Season high"}</em></span></div>
      ${history(row)}${gameFoot(row.game)}`)));
  }

  function streaksSlide(slide) {
    const teams = (slide.teams || []).map((row) => {
      const games = (row.games || []).slice(-12);
      const squares = games.map((game) => `<i class="sr-dot ${game.result === "W" ? "is-win" : "is-loss"}" title="${attr(`${game.result} ${game.points}-${game.opponent_points} against ${game.opponent.abbrev}`)}">${logo(game.opponent)}</i>`).join("");
      return `<li class="sr-run${row.user ? " is-user" : ""}">${team(row.team)}${figure(row.length, row.result === "W" ? "wins" : "losses")}<span class="sr-dots">${squares}</span></li>`;
    }).join("");
    const players = (slide.players || []).map((row) => {
      const values = (row.values || []).slice(-12);
      const top = Math.max(row.threshold, ...values);
      return `<li class="sr-run sr-scorer${row.user ? " is-user" : ""}">${face(row)}<span class="sr-runner">${name(row)}${team(row.team)}</span>${figure(row.length, `straight ${row.threshold}+`)}
        <span class="sr-columns">${values.map((value) => `<i class="sr-column-bar is-new" style="height:${percent(value, top)}%" title="${Number(value)} points"><span>${Number(value)}</span></i>`).join("")}</span></li>`;
    }).join("");
    const column = (title, body, rows) => (body ? `<section class="sr-column" style="--sr-rows:${rows}"><h4 class="ss-panel-title">${title}</h4><ol>${body}</ol></section>` : "");
    // Both columns keep one row height, set by the longer list.
    const rows = Math.max((slide.teams || []).length, (slide.players || []).length, 4);
    return `<div class="sr-streaks${teams && players ? "" : " is-single"}">${column("Teams", teams, rows)}${column("Scorers", players, rows)}</div>`;
  }

  const STEPS = {points: [1000, 2500, 5000, 10000, 15000, 20000, 25000, 30000, 35000, 40000, 45000, 50000, 55000],
    rebounds: [1000, 2500, 5000, 10000, 15000, 20000, 25000], assists: [1000, 2500, 5000, 10000, 15000, 20000],
    threes: [500, 1000, 2000, 3000, 4000, 5000, 6000], steals: [1500, 2000, 2500, 3000, 3500], blocks: [1500, 2000, 2500, 3000, 3500, 4000]};

  // A triple-double as columns against the line at ten.
  function tripleColumns(row) {
    const parts = [["PTS", row.points], ["REB", row.rebounds], ["AST", row.assists], ["STL", row.steals], ["BLK", row.blocks]];
    const top = Math.max(12, ...parts.map(([, value]) => value));
    return `<div class="sr-triple" role="img" aria-label="${attr(parts.map(([label, value]) => `${value} ${label}`).join(", "))}"><div class="sr-triple-columns">${parts.map(([, value]) => `<span><i class="sr-column-bar${value >= 10 ? " is-new" : ""}" style="height:${percent(value, top)}%"></i></span>`).join("")}<i class="sr-marker-line" style="bottom:${percent(10, top)}%"><span>10</span></i></div>
      <div class="sr-triple-labels">${parts.map(([label, value]) => `<small><b>${Number(value)}</b> ${label}</small>`).join("")}</div></div>`;
  }

  function milestonesSlide(slide) {
    const milestones = (slide.milestones || []).map((row) => {
      const next = (STEPS[row.label] || []).find((step) => step > row.total) || row.total;
      return card(row, `<div class="sr-headline"><b>${number(row.step)}</b><span><strong>career ${esc(row.label)}</strong></span></div>
        <span class="sr-progress" title="${attr(`${number(row.total)} now, next ${number(next)}`)}"><span class="sr-track"><i class="sr-fill" style="width:${percent(row.total, next)}%"></i></span><small><b>${number(row.total)}</b><em>${number(next)}</em></small></span>${gameFoot(row.game)}`);
    });
    const triples = (slide.triple_doubles || []).map((row) => card(row, `${tripleColumns(row)}
      <p class="sr-count">${row.count > 1 ? `${row.count} in these games, ${row.season_count} this season` : `${ordinal(row.season_count)} this season`}</p>${gameFoot(row.game)}`));
    if (!milestones.length) return grid(triples);
    if (!triples.length) return grid(milestones);
    // Both: milestones on top, the triple-doubles under their own heading, sharing six places.
    const shownMilestones = milestones.slice(0, Math.max(3, 6 - triples.length));
    return `<div class="sr-both">${grid(shownMilestones.slice(0, 3))}<h4 class="ss-panel-title">Triple-doubles</h4>${grid(triples.slice(0, 3))}</div>`;
  }

  const RENDER = {stretch_team: teamSlide, stretch_stars: starsSlide, stretch_highs: highsSlide, stretch_streaks: streaksSlide, stretch_milestones: milestonesSlide};

  // ---------- The recap as one small window (user, 2026-12-07): your team only, in a few pages you can flip through:
  // the games, your players over the stretch, their best games and new highs, and your injuries. The record and the
  // table place stay at the top. It opens and closes with a short animation.
  const pop = {el: null, closing: false, page: 0};
  const slideOf = (recap, key) => (recap.slides || []).find((slide) => slide.key === key) || null;
  const link = (row) => (row?.id ? `<button type="button" class="sr-pop-name" data-sr-player="${attr(row.id)}">${esc(row.name)}</button>` : `<b>${esc(row?.name || "")}</b>`);
  const line = (row, text, extra = "") => `<li class="sr-pop-line">${face(row || {})}<span>${link(row)}<em>${text}</em></span>${extra}</li>`;
  const versus = (game) => (game?.opponent ? `${game.home ? "vs" : "at"} ${esc(game.opponent.abbrev)}` : "");
  const mine = (rows) => (rows || []).filter((row) => row.user);

  function gamesPage(team) {
    const rows = (team.games || []).map((game) => {
      const won = game.result === "W" || game.points > game.opponent_points;
      return `<li><button type="button" class="sr-pop-game ${won ? "is-win" : "is-loss"}" data-sr-box="${attr(game.game_id)}" title="Open the box score">
        <time>${esc(shortDate(game.date))}</time><span>${game.home ? "vs" : "@"}</span>${logo(game.opponent)}<b>${esc(game.opponent?.abbrev || "")}</b>
        <strong>${won ? "W" : "L"} ${Number(game.points)}–${Number(game.opponent_points)}</strong></button></li>`;
    }).join("");
    return rows ? `<ol class="sr-pop-gamelist">${rows}</ol>` : "";
  }
  function playersPage(team) {
    const rows = (team.players || []).map((row) => {
      const change = row.points_before == null ? null : Number(row.points) - Number(row.points_before);
      const trend = change == null || Math.abs(change) < 0.5 ? "" : `<i class="${change > 0 ? "sr-win" : "sr-loss"}" title="Points a game before these games: ${number(row.points_before)}">${change > 0 ? "▲" : "▼"} ${Math.abs(change).toFixed(1)}</i>`;
      return line(row, `${number(row.points)} PTS · ${number(row.rebounds)} REB · ${number(row.assists)} AST · ${number(row.minutes)} MIN`, trend ? `<span class="sr-pop-trend">${trend}</span>` : "");
    });
    return rows.length ? `<ul class="sr-pop-lines">${rows.join("")}</ul>` : "";
  }
  function standoutsPage(recap, team) {
    const lines = [];
    for (const row of (team.best_games || []).slice(0, 3)) lines.push(line(row, `${row.points} PTS · ${row.rebounds} REB · ${row.assists} AST ${versus(row.game)}`));
    for (const row of mine(slideOf(recap, "stretch_highs")?.rows).slice(0, 2)) lines.push(line(row, `${row.kind === "career" ? "Career" : "Season"} high: ${Number(row.value)} ${esc(row.label)} ${versus(row.game)}`));
    for (const row of mine(slideOf(recap, "stretch_streaks")?.players).slice(0, 1)) lines.push(line(row, `${row.length} straight games of ${row.threshold}+ points`));
    const milestones = slideOf(recap, "stretch_milestones");
    for (const row of mine(milestones?.milestones).slice(0, 1)) lines.push(line(row, `Passed ${number(row.step)} career ${esc(row.label)}`));
    for (const row of mine(milestones?.triple_doubles).slice(0, 1)) lines.push(line(row, `Triple-double ${versus(row.game)}`));
    return lines.length ? `<ul class="sr-pop-lines">${lines.slice(0, 6).join("")}</ul>` : "";
  }
  function injuriesPage(recap) {
    const rows = (slideOf(recap, "stretch_injuries")?.rows || []).map((row) => {
      const games = Number(row.expected_games_missed);
      const text = row.status === "back" ? `Back from ${esc(row.diagnosis)}`
        : `${row.status === "new" ? "Hurt" : "Still out"}: ${esc(row.diagnosis)}${row.return_date ? ` · back around ${esc(shortDate(row.return_date))}` : ""}${row.status === "new" && games ? ` · about ${games} ${games === 1 ? "game" : "games"}` : ""}`;
      return line(row, text, `<span class="sr-pop-injury is-${attr(row.status)}">${row.status === "back" ? "Back" : row.status === "new" ? "New" : "Out"}</span>`);
    });
    return rows.length ? `<ul class="sr-pop-lines">${rows.join("")}</ul>` : "";
  }

  function popMarkup(recap, period) {
    const team = slideOf(recap, "stretch_team") || {};
    const moved = team.place_before && team.place && team.place_before !== team.place;
    const better = moved && team.place < team.place_before;
    const place = team.place ? `<span class="sr-pop-place">${moved ? `${ordinal(team.place_before)} <i class="${better ? "sr-win" : "sr-loss"}">${better ? "▲" : "▼"}</i> ` : ""}<b>${ordinal(team.place)}</b> ${esc(team.conference || "")}</span>` : "";
    const runs = mine(slideOf(recap, "stretch_streaks")?.teams).slice(0, 1)
      .map((row) => `<span class="sr-pop-run ${row.result === "W" ? "sr-win" : "sr-loss"}">${row.length} straight ${row.result === "W" ? "wins" : "losses"}</span>`).join("");
    const pages = [["Games", gamesPage(team)], ["Players", playersPage(team)], ["Best games", standoutsPage(recap, team)], ["Injuries", injuriesPage(recap)]]
      .filter(([, body]) => body);
    pop.page = 0;
    return `<div class="sr-pop-card" role="dialog" aria-modal="false" aria-label="Recap ${attr(period)}">
      <header class="sr-pop-head">${logo(team.team, "sr-pop-logo")}<div class="sr-pop-record"><b>${Number(team.wins || 0)}-${Number(team.losses || 0)}</b>
        <small>${esc(period)} · ${Number(team.season_wins || 0)}-${Number(team.season_losses || 0)} on the season</small></div>${place}
        <button type="button" class="sr-pop-close" data-sr-close aria-label="Close the recap">×</button></header>
      ${runs}
      <div class="sr-pop-pages">${pages.map(([label, body], index) => `<section class="sr-pop-page${index ? "" : " is-shown"}" data-sr-page="${index}" aria-label="${attr(label)}"${index ? " hidden" : ""}>${body}</section>`).join("")}</div>
      ${pages.length > 1 ? `<nav class="sr-pop-nav" aria-label="Recap pages">
        <button type="button" class="sr-pop-step" data-sr-step="-1" aria-label="Previous page" disabled>‹</button>
        <span class="sr-pop-tabs">${pages.map(([label], index) => `<button type="button" data-sr-go="${index}" aria-pressed="${index === 0}">${esc(label)}</button>`).join("")}</span>
        <button type="button" class="sr-pop-step" data-sr-step="1" aria-label="Next page">›</button></nav>` : ""}
    </div>`;
  }

  // Flip to a page: the new one slides in from the side it lies on.
  function goPage(index) {
    const el = pop.el;
    const pages = el ? [...el.querySelectorAll(".sr-pop-page")] : [];
    if (!pages.length || index < 0 || index >= pages.length || index === pop.page) return;
    const side = index > pop.page ? 1 : -1;
    pages.forEach((page, i) => { page.hidden = i !== index; page.classList.toggle("is-shown", i === index); });
    pages[index].animate?.([{opacity: 0, transform: `translateX(${side * 24}px)`}, {opacity: 1, transform: "none"}], {duration: 240, easing: "cubic-bezier(.2, .8, .2, 1)"});
    pop.page = index;
    el.querySelectorAll("[data-sr-go]").forEach((button) => button.setAttribute("aria-pressed", String(Number(button.dataset.srGo) === index)));
    const [back, next] = el.querySelectorAll("[data-sr-step]");
    if (back) back.disabled = index === 0;
    if (next) next.disabled = index === pages.length - 1;
  }

  function closePop() {
    const el = pop.el;
    if (!el || pop.closing) return;
    pop.closing = true;
    el.classList.remove("is-open");
    const done = () => {
      el.remove();
      if (pop.el === el) { pop.el = null; pop.closing = false; }
      if (typeof maybeOpenSeasonSlideshow === "function") maybeOpenSeasonSlideshow();
    };
    const motion = matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (motion) done(); else { el.addEventListener("transitionend", done, {once: true}); setTimeout(done, 400); }
  }

  function present(recap) {
    if (!recap?.slides?.length || typeof document === "undefined") return false;
    const first = recap.first_game_date || recap.from_date, last = recap.last_game_date || recap.through_date;
    const period = first === last ? shortDate(first) : `${shortDate(first)} to ${shortDate(last)}`;
    pop.el?.remove();
    const el = document.createElement("div");
    el.className = "sr-pop";
    el.innerHTML = popMarkup(recap, period);
    document.body.append(el);
    pop.el = el; pop.closing = false;
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-open")));
    el.querySelector("[data-sr-close]")?.focus({preventScroll: true});
    return true;
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      if (!pop.el) return;
      const player = event.target.closest?.(".sr-pop [data-sr-player]");
      if (player) { closePop(); if (typeof dashboardPlayerCard === "function") dashboardPlayerCard(player.dataset.srPlayer); return; }
      const game = event.target.closest?.(".sr-pop [data-sr-box]");
      if (game) { closePop(); if (typeof openBoxScore === "function") openBoxScore(game.dataset.srBox); return; }
      const go = event.target.closest?.(".sr-pop [data-sr-go]");
      if (go) { goPage(Number(go.dataset.srGo)); return; }
      const step = event.target.closest?.(".sr-pop [data-sr-step]");
      if (step) { goPage(pop.page + Number(step.dataset.srStep)); return; }
      if (event.target.closest?.(".sr-pop [data-sr-close]") || !event.target.closest?.(".sr-pop-card")) closePop();
    });
    document.addEventListener("keydown", (event) => {
      if (!pop.el) return;
      if (event.key === "Escape") closePop();
      else if (event.key === "ArrowRight") goPage(pop.page + 1);
      else if (event.key === "ArrowLeft") goPage(pop.page - 1);
    });
  }

  const enabled = () => state.home?.game_settings?.sim_recap !== false;
  const days = (from, through) => Math.round((Date.parse(`${through}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

  // Called with the finished step's result and the request that made it. A sim stopped on the way (the Stop button, a
  // hurt player) shows no recap: you stopped to do something.
  function afterStep(response, payload = {}) {
    pending = null;
    const step = response?.result || {};
    const from = step.from_date, through = step.through_date;
    if (response?.status === "stopped" || response?.status === "draft_lottery" || response?.injury_stops?.length) return false;
    if (!enabled() || state.multiplayer?.session || payload.next_event || payload.postseason_sim || !from || !through) return false;
    if (!(days(from, through) >= MIN_DAYS) || !(Number(step.games_simulated) > 0)) return false;
    pending = {save: state.currentSave, from, through};
    return true;
  }

  const cancel = () => { pending = null; };
  const clear = () => !state.modal && !state.tutorial && !state.simulationRunning && !window.SeasonSlideshow?.isOpen() && !pop.el
    && !globalThis.LotteryEvent?.isOpen();

  // Opens the waiting recap once nothing else holds the screen (it is tried again when a window closes).
  async function maybeOpen() {
    if (!pending || asking || state.slideshowOpening || !clear()) return false;
    const wanted = pending;
    if (wanted.save !== state.currentSave) { pending = null; return false; }
    asking = true;
    state.slideshowOpening = true;
    try {
      if (wanted.recap === undefined) wanted.recap = (await action("sim_recap", {...savePayload(), from_date: wanted.from, through_date: wanted.through}))?.recap || null;
      if (pending !== wanted || wanted.save !== state.currentSave) return false;
      if (!wanted.recap) { pending = null; return false; }
      if (!clear()) return false;
      pending = null;
      return present(wanted.recap);
    } catch (error) {
      pending = null;
      showToast(`The recap could not be opened. ${error.message || String(error)}`, true);
      return false;
    } finally {
      asking = false;
      state.slideshowOpening = false;
      if (!pending && typeof maybeOpenSeasonSlideshow === "function") maybeOpenSeasonSlideshow();
    }
  }

  function wire() {
    if (window.SeasonSlideshow) Object.assign(window.SeasonSlideshow.RENDER, RENDER);
  }

  if (typeof document !== "undefined" && document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
  window.SimRecap = Object.freeze({afterStep, maybeOpen, cancel, present, close: closePop, isOpen: () => Boolean(pop.el), waiting: () => Boolean(pending), RENDER});
})();
