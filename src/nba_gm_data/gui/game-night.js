// Game night: the box score as one pop-up with two tabs (2026-12-10, overnight UI pass).
// Summary: the score with each team's logo, record or series, and the quarter-by-quarter line score; the lead tracker
// (the margin through the whole game, drawn from the scoring the engine records); the night's top performers; the
// four factors on the league's spread of single games this season; each team's shot diet; the team stats.
// Box score: both teams' players side by side, starters then bench, with a totals row. Every number comes from the
// game's own record (save.box_score_view); a game played before the engine kept its scoring has no line score or lead
// tracker and the summary closes up around them.
(() => {
  const esc = (value) => (typeof escapeHtml === "function" ? escapeHtml(value) : String(value ?? ""));
  const attr = (value) => (typeof escapeAttr === "function" ? escapeAttr(value) : String(value ?? "").replace(/"/g, "&quot;"));
  const num = (value) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const abbrevOf = (team) => (typeof teamLabel === "function" ? teamLabel(team) : (team?.abbrev || String(team || "")));
  const logoOf = (abbrev) => (typeof teamLogoSrc === "function" ? teamLogoSrc(abbrev) : "");
  const nameOf = (abbrev) => (typeof dashboardTeamName === "function" ? dashboardTeamName(abbrev) : abbrev);
  const logo = (abbrev, cls = "gn-logo") => { const src = logoOf(abbrev); return src ? `<img class="${cls}" src="${attr(src)}" alt="" loading="lazy" decoding="async">` : ""; };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` : ""; };
  const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");
  let uid = 0;

  // ---- Team colours: each team's own colour, lifted so navy and black still show on dark glass, and pulled apart
  // when the two teams would read as one colour (two red teams: the home team takes its second colour).
  const hexRgb = (hex) => { const h = String(hex || "#7cc0ff").replace("#", ""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
  function rgbHsl([r, g, b]) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min, s = l > .5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }
  function hslHex([h, s, l]) {
    const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return `#${[f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;
  }
  function lifted(hex) {
    const [h, s, l] = rgbHsl(hexRgb(hex));
    // Saturation held between .45 and .68 so a deep green or navy lifts to a team colour, not a neon one.
    return s < .14 ? hslHex([h, s, Math.max(.78, l)]) : hslHex([h, Math.min(.68, Math.max(.45, s)), Math.min(.7, Math.max(.56, l))]);
  }
  function teamColors(away, home) {
    const brand = (abbrev) => (typeof TEAM_BRAND_COLORS === "object" && TEAM_BRAND_COLORS[abbrev]) || ["#7cc0ff", "#a8b9c7"];
    const pick = (abbrev, index = 0) => { const list = brand(abbrev); const [, s] = rgbHsl(hexRgb(list[index])); return s < .14 && rgbHsl(hexRgb(list[1 - index] || list[index]))[1] >= .14 ? list[1 - index] : list[index]; };
    const a = lifted(pick(away));
    let h = lifted(pick(home));
    const [ha, sa] = rgbHsl(hexRgb(a)), [hh, sh] = rgbHsl(hexRgb(h));
    const apart = Math.min(Math.abs(ha - hh), 360 - Math.abs(ha - hh));
    if ((sa >= .14 && sh >= .14 && apart < 32) || (sa < .14 && sh < .14)) {
      const second = lifted(pick(home, 1));
      const [h2, s2] = rgbHsl(hexRgb(second));
      const apart2 = Math.min(Math.abs(ha - h2), 360 - Math.abs(ha - h2));
      h = (s2 >= .14 && apart2 >= 32) || (sa >= .14 && s2 < .14) ? second : (sa < .14 ? "#7cc0ff" : "#e8edf2");
    }
    return { away: a, home: h };
  }

  // ---- Reading the game.
  const teamLine = (box, abbrev) => (box.team_lines || []).find((row) => (row.team_abbrev || abbrevOf(row.team_id)) === abbrev) || {};
  const played = (row) => num(row.minutes) > 0;
  const gameScore = (r) => num(r.points) + .4 * num(r.fgm) - .7 * num(r.fga) - .4 * (num(r.fta) - num(r.ftm)) + .7 * num(r.offensive_rebounds)
    + .3 * num(r.defensive_rebounds) + num(r.steals) + .7 * num(r.assists) + .7 * num(r.blocks) - .4 * num(r.personal_fouls) - num(r.turnovers);
  const clock = (seconds) => { const s = Math.max(0, Math.round(seconds)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  function periodAt(sec) {
    if (sec <= 2880) { const q = Math.max(1, Math.ceil(sec / 720)); return { label: `Q${q}`, left: q * 720 - sec }; }
    const ot = Math.ceil((sec - 2880) / 300);
    return { label: ot === 1 ? "OT" : `${ot}OT`, left: 2880 + ot * 300 - sec };
  }
  const periodLabel = (index) => (index < 4 ? String(index + 1) : index === 4 ? "OT" : `${index - 3}OT`);

  // ---- The coach's calls (COACH-CALLS, 2026-12-13). The in-game coach (stage2/coach.py) writes down what he did and
  // when, on each player's line (coach_calls: [kind, game second, value, back]): pulled in foul trouble, fouled out,
  // hurt, sat for good in a blowout, or a cold shooting night that cut his minutes; in the playoffs also "trapped"
  // [traps tonight, game the other coach's adjustment began] (FIT-1213). The lead tracker marks the big ones
  // where they happened; the minutes in both box scores carry a dot whose tip says why his minutes moved.
  const ORDINAL = (n) => `${n}${[11, 12, 13].includes(n % 100) ? "th" : ({1: "st", 2: "nd", 3: "rd"})[n % 10] || "th"}`;
  const QUARTERS = ["1st", "2nd", "3rd", "4th"];
  function periodWord(sec) {
    const at = periodAt(Math.max(1, sec));
    return at.label[0] === "Q" ? `the ${QUARTERS[Number(at.label.slice(1)) - 1]}` : at.label === "OT" ? "overtime" : `the ${at.label}`;
  }
  const SUFFIXES = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv", "v"]);
  function shortName(name) {
    const parts = String(name || "").trim().split(/\s+/);
    while (parts.length > 1 && SUFFIXES.has(parts[parts.length - 1].toLowerCase())) parts.pop();
    return parts[parts.length - 1] || "";
  }
  const leadWord = (margin) => (margin > 0 ? `up ${margin}` : margin < 0 ? `down ${-margin}` : "tied");
  // His calls, read: seconds he sat ("sat") for foul trouble and rests, to the end of the game when he never came back.
  function callsOf(row, end = 2880) {
    return (row?.coach_calls || []).map(([kind, sec, value, back]) => ({
      row, kind, sec, value, back,
      sat: kind === "fouls" || kind === "rested" ? Math.max(0, (back ?? Math.max(end, sec)) - sec) : 0,
    }));
  }
  // A rest in the last two minutes of a decided game changes nothing worth a word.
  const worthNoting = (call) => call.kind !== "rested" || call.back != null || 2880 - call.sec >= 120;
  function callText(call) {
    const {kind, sec, value, back, sat, row} = call;
    const at = sec ? periodAt(Math.max(1, sec)) : null;
    const where = at && at.label !== "Q4" ? ` in ${periodWord(sec)}` : "";
    if (kind === "fouls") {
      const foul = `${ORDINAL(Number(value))} foul, ${periodWord(sec).replace(/^the (\d\w\w)$/, "$1 quarter")}`;
      return back != null ? `Sat ${clock(sat)} in foul trouble (${foul})` : `Sat the rest of the game in foul trouble (${foul})`;
    }
    if (kind === "fouled_out") return `Fouled out with ${clock(at.left)} left in ${periodWord(sec)}`;
    if (kind === "hurt") return `Left hurt in ${periodWord(sec)}${row?.in_game_injury && row.in_game_injury !== "injury" ? `: ${row.in_game_injury}` : ""}`;
    if (kind === "rested") {
      return back != null ? `Sat ${leadWord(Number(value))} with ${clock(at.left)} left${where}, back when it tightened`
        : `Rested for good ${leadWord(Number(value))} with ${clock(at.left)} left${where}`;
    }
    if (kind === "cold") return `Cold shooting night: about ${Math.max(2, Math.round(Number(value)))} minutes fewer`;
    // A playoff coach's series adjustment (series_adjust.py): more traps on his ball screens, which leaves his
    // screener rolling open.
    if (kind === "trapped") return `Trapped more since Game ${back}, the other coach's adjustment: ${value} trap${Number(value) === 1 ? "" : "s"} tonight, leaving his screener open on the roll`;
    return "";
  }
  // What a player's minutes dot says: every call worth a word, in order.
  const callNotes = (row, end) => callsOf(row, end).filter(worthNoting).map(callText).filter(Boolean);
  // The night's big calls for the lead tracker, in game order: fouling out, injuries, a rotation player's long foul-trouble
  // sit (four minutes or more), and each blowout rest (a team's players sat within two minutes of each other, one call).
  function bigCalls(box, away) {
    const end = box.flow?.length || 2880 + 300 * num(box.overtime_periods);
    const all = (box.player_lines || []).flatMap((row) => callsOf(row, end)).filter((c) => c.sec != null && worthNoting(c));
    const out = [];
    for (const c of all.sort((a, b) => a.sec - b.sec)) {
      const team = c.row.team_abbrev, side = team === away ? "away" : "home";
      if (c.kind === "rested") {
        if (c.back != null) continue;
        const group = out.find((g) => g.kind === "rested" && g.team === team && c.sec - g.sec <= 120);
        if (group) { group.rows.push(c.row); continue; }
        out.push({kind: "rested", team, side, sec: c.sec, value: Number(c.value), rows: [c.row]});
      } else if (c.kind === "fouled_out" || c.kind === "hurt"
                 || (c.kind === "fouls" && c.sat >= 240 && (c.row.starter || num(c.row.minutes) >= 12))) {
        out.push({...c, team, side, rows: [c.row]});
      }
    }
    return out.slice(0, 6).map((g) => ({...g, text: bigCallText(g)}));
  }
  function bigCallText(g) {
    const names = g.rows.map((row) => shortName(row.player_name));
    const who = names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2}` : names.join(" and ");
    if (g.kind === "rested") return `${g.team} rests ${who} · ${leadWord(g.value)}`;
    if (g.kind === "fouled_out") return `${who} fouls out`;
    if (g.kind === "hurt") return `${who} leaves hurt`;
    return g.back != null ? `${who} · ${ORDINAL(Number(g.value))} foul, sits ${clock(g.sat)}` : `${who} · ${ORDINAL(Number(g.value))} foul, sits the rest`;
  }
  const callTime = (sec) => { const at = periodAt(Math.max(1, sec)); return `${at.label} ${clock(at.left)}`; };
  // The minutes in a box score, with the dot when his minutes moved for a reason.
  function minutesMark(row, text, end) {
    const notes = callNotes(row, end);
    if (!notes.length) return esc(text);
    return `<span class="gn-min" title="${attr(notes.join("\n"))}" aria-label="${attr(`${text} minutes. ${notes.join(". ")}`)}">${esc(text)}<i class="gn-call-dot" aria-hidden="true"></i></span>`;
  }

  // ---- The header: two teams, the score, and between them the status, the line score and the series.
  function contextLine(box) {
    const c = box.context || {};
    const when = day(box.game_date);
    if (c.kind === "playoffs") {
      const where = [c.conference ? `${c.conference} ${c.round.toLowerCase()}` : c.round, `Game ${c.game_number}`];
      return [when, ...where].filter(Boolean).join(" · ");
    }
    if (c.kind === "play_in") {
      const label = { "for the No. 7 seed": "7 vs 8", "to stay alive": "9 vs 10", "for the No. 8 seed": "for the No. 8 seed" }[c.stake] || "";
      return [when, `${c.conference} play-in`, label].filter(Boolean).join(" · ");
    }
    return when;
  }
  function seriesLine(box, away, home) {
    const c = box.context || {};
    if (c.kind !== "playoffs" || !c.wins) return "";
    const name = (id) => (id === box.away_team?.id ? away : id === box.home_team?.id ? home : abbrevOf(id));
    const entries = Object.entries(c.wins).map(([id, wins]) => [name(id), wins]);
    const [[t1, w1], [t2, w2]] = entries.length === 2 ? entries : [[away, 0], [home, 0]];
    if (w1 === w2) return `Series tied ${w1}–${w2}`;
    const [lead, lw, lt] = w1 > w2 ? [t1, w1, w2] : [t2, w2, w1];
    return `${lead} ${lw === 4 ? "wins" : "leads"} ${lw}–${lt}`;
  }
  function headTeam(box, abbrev, side, won) {
    const c = box.context || {};
    const record = c.kind === "season" && c.records ? c.records[side === "away" ? box.away_team?.id : box.home_team?.id] : null;
    const sub = record ? `${record[0]}-${record[1]}` : "";
    const score = side === "away" ? box.away_score : box.home_score;
    return `<div class="gn-team is-${side}${won ? " is-winner" : ""}">
      ${logo(abbrev, "gn-team-logo")}
      <div class="gn-team-name"><b>${esc(nameOf(abbrev))}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>
      <strong class="gn-score">${esc(score ?? "—")}</strong>
    </div>`;
  }
  function lineScore(box, away, home) {
    const flow = box.flow;
    if (!flow) return "";
    const heads = flow.periods.map((_, i) => `<th scope="col">${periodLabel(i)}</th>`).join("");
    const row = (abbrev, side, total) => `<tr><th scope="row">${logo(abbrev, "gn-logo-sm")}${esc(abbrev)}</th>${flow.periods.map((p) => `<td>${p[side]}</td>`).join("")}<td class="gn-total">${esc(total)}</td></tr>`;
    return `<table class="gn-linescore"><thead><tr><th scope="col"></th>${heads}<th scope="col">T</th></tr></thead>
      <tbody>${row(away, 0, box.away_score)}${row(home, 1, box.home_score)}</tbody></table>`;
  }
  function header(box, away, home) {
    const awayWon = num(box.away_score) > num(box.home_score);
    const ot = num(box.overtime_periods);
    const status = ot ? `Final · ${ot === 1 ? "OT" : `${ot}OT`}` : "Final";
    const series = seriesLine(box, away, home);
    return `<header class="gn-head">
      ${headTeam(box, away, "away", awayWon)}
      <div class="gn-center">
        <p class="gn-status"><b>${esc(status)}</b>${contextLine(box) ? `<span>${esc(contextLine(box))}</span>` : ""}</p>
        ${lineScore(box, away, home)}
        ${series ? `<p class="gn-series">${esc(series)}</p>` : ""}
      </div>
      ${headTeam(box, home, "home", !awayWon)}
    </header>`;
  }

  // ---- The biggest run: the most lopsided stretch of scoring, as a broadcast means it ("a 14-2 run"): one team scores
  // at least 8 while the other scores no more than a quarter as many. The run that outscores by the most wins, and the
  // shorter stretch breaks a tie.
  function biggestRun(flow) {
    const pts = flow?.points || [];
    let best = null;
    for (let i = 0; i < pts.length; i += 1) {
      for (let j = i + 1; j < pts.length; j += 1) {
        const away = pts[j][1] - pts[i][1], home = pts[j][2] - pts[i][2];
        const [side, scored, allowed] = away >= home ? ["away", away, home] : ["home", home, away];
        if (scored < 8 || allowed * 4 > scored) continue;
        const edge = scored - allowed, length = pts[j][0] - pts[i][0];
        if (!best || edge > best.edge || (edge === best.edge && length < best.to - best.from)) {
          best = { edge, side, from: pts[i][0], to: pts[j][0], for: scored, against: allowed };
        }
      }
    }
    return best;
  }

  // ---- The lead tracker.
  const CHART = { w: 920, h: 232, left: 34, right: 12, top: 12, bottom: 24 };
  function niceMax(value) {
    const steps = [5, 10, 15, 20, 25, 30, 40, 50, 60];
    return steps.find((step) => step >= value) || Math.ceil(value / 10) * 10;
  }
  function flowChart(box, away, home, colors) {
    const flow = box.flow;
    const id = `gn${++uid}`;
    const { w, h, left, right, top, bottom } = CHART;
    const plotW = w - left - right, plotH = h - top - bottom;
    const biggest = Math.max(5, num(flow.largest_lead?.away), num(flow.largest_lead?.home));
    const span = niceMax(biggest * 1.12);
    const tick = span <= 10 ? 5 : span <= 30 ? 10 : 20;
    const x = (sec) => left + (sec / flow.length) * plotW;
    const y0 = top + plotH / 2;
    const y = (margin) => y0 - (margin / span) * (plotH / 2);
    const pts = flow.points;
    let path = `M${x(0).toFixed(1)},${y0.toFixed(1)}`;
    for (let i = 1; i < pts.length; i += 1) {
      const [sec, a, hm] = pts[i];
      path += `H${x(sec).toFixed(1)}V${y(a - hm).toFixed(1)}`;
    }
    path += `H${x(flow.length).toFixed(1)}`;
    const area = `${path}V${y0.toFixed(1)}Z`;
    const grid = [];
    for (let m = -span; m <= span; m += tick) {
      if (m === 0) continue;
      grid.push(`<line class="gn-grid" x1="${left}" x2="${w - right}" y1="${y(m).toFixed(1)}" y2="${y(m).toFixed(1)}"/><text class="gn-axis" x="${left - 6}" y="${(y(m) + 3.5).toFixed(1)}" text-anchor="end">${Math.abs(m)}</text>`);
    }
    const periods = flow.periods.map((_, i) => {
      const start = i < 4 ? i * 720 : 2880 + (i - 4) * 300, end = i < 4 ? (i + 1) * 720 : 2880 + (i - 3) * 300;
      return `${i ? `<line class="gn-period" x1="${x(start).toFixed(1)}" x2="${x(start).toFixed(1)}" y1="${top}" y2="${h - bottom}"/>` : ""}<text class="gn-axis gn-period-label" x="${x((start + end) / 2).toFixed(1)}" y="${h - 7}" text-anchor="middle">${i < 4 ? `Q${i + 1}` : periodLabel(i)}</text>`;
    }).join("");
    // Each side's largest lead, marked where it happened.
    const peak = (sign) => {
      let best = 0, at = null;
      for (const [sec, a, hm] of pts) { const m = (a - hm) * sign; if (m > best) { best = m; at = [sec, a - hm]; } }
      if (!at) return "";
      const [sec, m] = at, cx = x(sec), cy = y(m);
      const anchor = cx > w - 90 ? "end" : "start";
      const dx = anchor === "end" ? -8 : 8;
      // Beside the dot, nudged into the plot so it never runs off the chart's top or bottom.
      const ty = Math.min(h - bottom - 4, Math.max(top + 10, cy + (sign > 0 ? -2 : 10)));
      return `<circle class="gn-peak" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4" fill="${sign > 0 ? colors.away : colors.home}"/><text class="gn-peak-label" x="${(cx + dx).toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}">+${best}</text>`;
    };
    const run = biggestRun(flow);
    const runBand = run ? (() => {
      const x0 = x(run.from), x1 = Math.max(x(run.to), x0 + 3), team = run.side === "away" ? away : home;
      const anchor = (x0 + x1) / 2 > w - 80 ? "end" : (x0 + x1) / 2 < left + 60 ? "start" : "middle";
      const tx = anchor === "end" ? x1 : anchor === "start" ? x0 : (x0 + x1) / 2;
      return `<rect class="gn-run" x="${x0.toFixed(1)}" y="${top}" width="${(x1 - x0).toFixed(1)}" height="${plotH}" fill="${colors[run.side]}"/><text class="gn-run-label" x="${tx.toFixed(1)}" y="${run.side === "away" ? h - bottom - 6 : top + 12}" text-anchor="${anchor}">${esc(team)} ${run.for}–${run.against} run</text>`;
    })() : "";
    // The coach's big calls, a mark on the side of the team that made them (away above, home below).
    const calls = bigCalls(box, away);
    const marks = calls.map((c, i) => {
      const cy = c.side === "away" ? top + 6 : h - bottom - 6;
      return `<circle class="gn-call" data-gn-call="${i}" cx="${x(c.sec).toFixed(1)}" cy="${cy}" r="4.5" fill="${colors[c.side]}"/>`;
    }).join("");
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reveal = reduce ? "" : `<animate attributeName="width" from="0" to="${w}" dur="0.6s" fill="freeze" calcMode="spline" keySplines=".2 .8 .2 1" keyTimes="0;1"/>`;
    return `<div class="gn-flow-chart" data-gn-flow="${attr(JSON.stringify({ pts, length: flow.length, left, plotW, w, span, away, home, calls: calls.map((c) => [c.sec, c.text]) }))}">
      <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${attr(`Lead tracker: ${away} led by as many as ${num(flow.largest_lead?.away)}, ${home} by as many as ${num(flow.largest_lead?.home)}.`)}">
        <defs>
          <clipPath id="${id}-up"><rect x="0" y="0" width="${w}" height="${y0.toFixed(1)}"/></clipPath>
          <clipPath id="${id}-down"><rect x="0" y="${y0.toFixed(1)}" width="${w}" height="${(h - y0).toFixed(1)}"/></clipPath>
          <clipPath id="${id}-reveal"><rect x="0" y="0" width="${w}" height="${h}">${reveal}</rect></clipPath>
        </defs>
        ${runBand}${grid.join("")}${periods}
        <g clip-path="url(#${id}-reveal)">
          <path class="gn-area" d="${area}" fill="${colors.away}" clip-path="url(#${id}-up)"/>
          <path class="gn-area" d="${area}" fill="${colors.home}" clip-path="url(#${id}-down)"/>
          <path class="gn-line" d="${path}"/>
          ${peak(1)}${peak(-1)}
        </g>
        <line class="gn-zero" x1="${left}" x2="${w - right}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}"/>
        ${marks}
        <line class="gn-cross" x1="0" x2="0" y1="${top}" y2="${h - bottom}" hidden/>
        <rect class="gn-hit" x="${left}" y="${top}" width="${plotW}" height="${plotH}" fill="transparent"/>
      </svg>
      <div class="gn-tip" hidden></div>
    </div>`;
  }
  function callList(box, away, colors) {
    const calls = bigCalls(box, away);
    if (!calls.length) return "";
    return `<ol class="gn-calls" aria-label="The coach's calls">${calls.map((c, i) => `<li data-gn-call="${i}" style="--gn-team:${colors[c.side]}"><time>${esc(callTime(c.sec))}</time>${logo(c.team, "gn-logo-sm")}<span>${esc(c.text)}</span></li>`).join("")}</ol>`;
  }
  function flowCard(box, away, home, colors) {
    const flow = box.flow;
    const lead = flow.largest_lead || {};
    const facts = [["Lead changes", flow.lead_changes], ["Times tied", flow.times_tied]];
    const run = biggestRun(flow);
    const runTeam = run ? (run.side === "away" ? away : home) : "";
    const key = (abbrev, side, where) => `<span><i style="background:${colors[side]}"></i>${logo(abbrev, "gn-logo-sm")}${esc(abbrev)} ahead ${where}</span>`;
    return `<section class="gn-card gn-flow">
      <h4>Lead tracker<span class="gn-flow-key">${key(away, "away", "above")}${key(home, "home", "below")}</span></h4>
      ${flowChart(box, away, home, colors)}
      ${callList(box, away, colors)}
      <dl class="gn-facts">${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("")}
        <div><dt>Largest lead</dt><dd>${logo(away, "gn-logo-sm")}${esc(num(lead.away))}<span class="gn-sep"></span>${logo(home, "gn-logo-sm")}${esc(num(lead.home))}</dd></div>
        ${run ? `<div><dt>Biggest run</dt><dd>${logo(runTeam, "gn-logo-sm")}${esc(`${run.for}–${run.against}`)}</dd></div>` : ""}</dl>
    </section>`;
  }

  // ---- Top performers: the game's four best lines (by game score), two a team when both teams have them.
  function performers(box, away, home) {
    const lines = (box.player_lines || []).filter(played);
    const best = (abbrev) => lines.filter((r) => r.team_abbrev === abbrev).sort((a, b) => gameScore(b) - gameScore(a)).slice(0, 2);
    return [...best(away), ...best(home)].sort((a, b) => gameScore(b) - gameScore(a));
  }
  function starCard(row, colors, away) {
    const shoot = [[row.fgm, row.fga, "FG"], [row.fg3m, row.fg3a, "3PT"], [row.ftm, row.fta, "FT"]]
      .filter(([, attempts], i) => i === 0 || num(attempts) > 0).map(([m, a, label]) => `${num(m)}-${num(a)} ${label}`);
    const pm = row.plus_minus == null ? "" : signed(num(row.plus_minus));
    const face = typeof playerHeadshotMarkup === "function" ? playerHeadshotMarkup(row, "gn-face-img") : "";
    const figure = (value, label) => `<span><b>${esc(num(value))}</b><small>${label}</small></span>`;
    return `<button type="button" class="gn-star" data-dashboard-player-card="${attr(row.player_id)}" style="--gn-team:${row.team_abbrev === away ? colors.away : colors.home}" aria-label="${attr(`Open ${row.player_name}'s page`)}">
      <span class="gn-face">${face || logo(row.team_abbrev, "gn-face-logo")}</span>
      <span class="gn-star-text">
        <span class="gn-star-name">${logo(row.team_abbrev, "gn-logo-sm")}<b>${esc(row.player_name || "Player")}</b></span>
        <span class="gn-star-figures">${figure(row.points, "PTS")}${figure(row.rebounds, "REB")}${figure(row.assists, "AST")}${num(row.steals) + num(row.blocks) >= 3 ? figure(num(row.steals) + num(row.blocks), "STL+BLK") : ""}</span>
        <span class="gn-star-shooting">${esc(shoot.join(" · "))}${pm ? ` · <em class="${num(row.plus_minus) > 0 ? "is-up" : num(row.plus_minus) < 0 ? "is-down" : ""}">${esc(pm)}</em>` : ""}</span>
      </span>
    </button>`;
  }
  function starsCard(box, away, home, colors) {
    const rows = performers(box, away, home);
    if (!rows.length) return "";
    return `<section class="gn-card gn-stars"><h4>Top performers</h4><div class="gn-star-list">${rows.map((row) => starCard(row, colors, away)).join("")}</div></section>`;
  }

  // ---- Four factors: both teams' night on the league's spread of single games this season. Right is better.
  const FACTORS = [["efg", "Effective FG%", false], ["tov", "Turnover %", true], ["oreb", "Off. rebound %", false], ["ftr", "Free throw rate", false]];
  function factorsCard(box, away, home, colors) {
    const f = box.factors;
    if (!f) return "";
    const rows = FACTORS.map(([key, label, lowerBetter]) => {
      const a = num(f.away?.[key]), h = num(f.home?.[key]);
      const spread = f.league?.[key];
      const lo = spread ? spread.low : Math.min(a, h) - 5, hi = spread ? spread.high : Math.max(a, h) + 5;
      const at = (value) => { const share = Math.min(98, Math.max(2, 8 + (value - lo) / Math.max(.001, hi - lo) * 84)); return lowerBetter ? 100 - share : share; };
      const between = (p, q) => { const [l, r] = [at(p), at(q)].sort((m, n) => m - n); return `left:${l.toFixed(1)}%;right:${(100 - r).toFixed(1)}%`; };
      const box_ = spread ? `<span class="gn-whisker" style="${between(spread.low, spread.high)}"></span><span class="gn-iqr" style="${between(spread.q1, spread.q3)}"></span><span class="gn-median" style="left:${at(spread.median).toFixed(1)}%"></span>` : "";
      const close = Math.abs(at(a) - at(h)) < 3.2;
      const better = lowerBetter ? (a < h ? "away" : h < a ? "home" : "") : (a > h ? "away" : h > a ? "home" : "");
      const value = (side, v) => `<span class="gn-factor-value${better === side ? " is-better" : ""}"><i style="background:${colors[side]}"></i>${v.toFixed(1)}</span>`;
      return `<div class="gn-factor" title="${attr(`${label}: ${away} ${a.toFixed(1)}, ${home} ${h.toFixed(1)}${spread ? `. League this season: median ${spread.median}, middle half ${spread.q1}–${spread.q3}` : ""}`)}">
        <span class="gn-factor-label">${label}</span>
        <span class="gn-range">${box_}<span class="gn-dot${close ? " is-up" : ""}" style="left:${at(a).toFixed(1)}%;background:${colors.away}"></span><span class="gn-dot${close ? " is-down" : ""}" style="left:${at(h).toFixed(1)}%;background:${colors.home}"></span></span>
        ${value("away", a)}${value("home", h)}
      </div>`;
    }).join("");
    const tip = f.league ? `Each line spans 9 in 10 of this season's team games (${f.games}); the box is the middle half and the tick the median. Right is better: fewer turnovers sit right.` : "Right is better: fewer turnovers sit right.";
    return `<section class="gn-card gn-factors"><h4>Four factors${info(tip)}</h4>
      <div class="gn-factor-head"><span></span><span></span><span>${logo(away, "gn-logo-sm")}${esc(away)}</span><span>${logo(home, "gn-logo-sm")}${esc(home)}</span></div>
      ${rows}</section>`;
  }
  const info = (text) => `<span class="gn-info" tabindex="0" aria-label="${attr(text)}">i<span class="gn-info-tip" aria-hidden="true">${esc(text)}</span></span>`;

  // ---- Shots by area: where each team's shots came from (one bar each, attempts), and the makes by area under it.
  // The engine counts every shot by area (rim, short paint, mid-range, three); a game played before it did has no card.
  const AREAS = [["rim", "Rim"], ["short", "Short"], ["mid", "Mid"], ["three", "Three"]];
  function shotAreas(line) {
    if (line.rim_fga == null) return null;
    const out = { rim: [num(line.rim_fgm), num(line.rim_fga)], short: [num(line.short_fgm), num(line.short_fga)],
      mid: [num(line.mid_fgm), num(line.mid_fga)], three: [num(line.fg3m), num(line.fg3a)], ft: [num(line.ftm), num(line.fta)] };
    out.fga = AREAS.reduce((t, [key]) => t + out[key][1], 0);
    return out;
  }
  function shotsCard(box, away, home) {
    const a = shotAreas(teamLine(box, away)), h = shotAreas(teamLine(box, home));
    if (!a || !h) return "";
    const pct = ([made, tries]) => (tries ? Math.round(made / tries * 100) : null);
    const bar = (abbrev, d) => `<div class="gn-diet-row"><span class="gn-diet-team">${logo(abbrev, "gn-logo-sm")}${esc(abbrev)}</span>
      <span class="gn-diet-bar">${AREAS.map(([key, label]) => { const tries = d[key][1], share = d.fga ? tries / d.fga * 100 : 0; return share > 0 ? `<span class="is-${key}" style="flex:${share.toFixed(2)} 1 0" title="${attr(`${label}: ${tries} of ${d.fga} shots (${Math.round(share)}%)`)}">${share >= 9 ? `<b>${tries}</b>` : ""}</span>` : ""; }).join("")}</span>
      <span class="gn-diet-total">${d.fga}</span></div>`;
    const cell = (d, other, key) => {
      const [made, tries] = d[key], p = pct(d[key]), q = pct(other[key]);
      const better = p != null && q != null && p > q;
      return `<td class="${better ? "is-better" : ""}"><span>${made}-${tries}</span><b>${p == null ? "—" : `${p}%`}</b></td>`;
    };
    const rows = [...AREAS, ["ft", "Free throws"]].map(([key, label]) => `<tr><th scope="row">${key === "ft" ? "" : `<i class="is-${key}"></i>`}${label}</th>${cell(a, h, key)}${cell(h, a, key)}</tr>`).join("");
    return `<section class="gn-card gn-shots"><h4>Shots by area</h4>
      <div class="gn-diet-key">${AREAS.map(([key, label]) => `<span><i class="is-${key}"></i>${label}</span>`).join("")}</div>
      ${bar(away, a)}${bar(home, h)}
      <table class="gn-zones"><thead><tr><th scope="col"></th><th scope="col">${logo(away, "gn-logo-sm")}${esc(away)}</th><th scope="col">${logo(home, "gn-logo-sm")}${esc(home)}</th></tr></thead><tbody>${rows}</tbody></table></section>`;
  }

  // ---- Team stats: a tug-of-war bar per stat, the better side's number in white.
  function teamCard(box, away, home, colors) {
    const la = teamLine(box, away), lh = teamLine(box, home);
    const bench = (abbrev) => (box.player_lines || []).filter((r) => r.team_abbrev === abbrev && !r.starter).reduce((t, r) => t + num(r.points), 0);
    const hasStarters = (box.player_lines || []).some((r) => r.starter != null);
    const stats = [
      ["Rebounds", la.rebounds, lh.rebounds, false], ["Offensive rebounds", la.offensive_rebounds, lh.offensive_rebounds, false],
      ["Assists", la.assists, lh.assists, false], ["Steals", la.steals, lh.steals, false], ["Blocks", la.blocks, lh.blocks, false],
      ["Turnovers", la.turnovers, lh.turnovers, true], ...(hasStarters ? [["Bench points", bench(away), bench(home), false]] : []),
      ["Fouls", la.personal_fouls, lh.personal_fouls, true],
    ].filter(([, a, h]) => a != null && h != null);
    const rows = stats.map(([label, a, h, lowerBetter]) => {
      const total = num(a) + num(h);
      const share = total ? num(a) / total * 100 : 50;
      const better = num(a) === num(h) ? "" : (num(a) > num(h)) !== lowerBetter ? "away" : "home";
      return `<div class="gn-stat"><b class="${better === "away" ? "is-better" : ""}">${esc(a)}</b><span class="gn-stat-mid"><span>${label}</span><span class="gn-tug"><i style="width:${share.toFixed(1)}%;background:${colors.away}"></i><i style="background:${colors.home}"></i></span></span><b class="${better === "home" ? "is-better" : ""}">${esc(h)}</b></div>`;
    }).join("");
    const pace = box.possessions ? `<p class="gn-pace">${esc(Math.round(num(box.possessions)))} possessions${num(la.off_rating) && num(lh.off_rating) ? ` · points per 100: ${logo(away, "gn-logo-sm")}${esc(num(la.off_rating).toFixed(1))} ${logo(home, "gn-logo-sm")}${esc(num(lh.off_rating).toFixed(1))}` : ""}</p>` : "";
    return `<section class="gn-card gn-team-stats"><h4>Team stats</h4>${rows}${pace}</section>`;
  }

  // ---- The box score tab.
  const COLUMNS = [
    ["player", "Player"], ["minutes", "MIN"], ["points", "PTS"], ["rebounds", "REB"], ["assists", "AST"], ["steals", "STL"], ["blocks", "BLK"],
    ["turnovers", "TO"], ["fg", "FG"], ["fg3", "3PT"], ["ft", "FT"], ["personal_fouls", "PF"], ["plus_minus", "+/-"],
  ];
  const sortValue = (row, key) => key === "fg" ? num(row.fgm) * 1000 + num(row.fga) : key === "fg3" ? num(row.fg3m) * 1000 + num(row.fg3a)
    : key === "ft" ? num(row.ftm) * 1000 + num(row.fta) : key === "player" ? String(row.player_name || "") : num(row[key]);
  function cells(row) {
    const pm = row.plus_minus == null ? "—" : signed(num(row.plus_minus));
    const pmClass = row.plus_minus == null ? "" : num(row.plus_minus) > 0 ? " is-up" : num(row.plus_minus) < 0 ? " is-down" : "";
    return `<td>${minutesMark(row, clock(num(row.minutes) * 60))}</td><td class="gn-pts">${esc(num(row.points))}</td><td>${esc(num(row.rebounds))}</td><td>${esc(num(row.assists))}</td>
      <td>${esc(num(row.steals))}</td><td>${esc(num(row.blocks))}</td><td>${esc(num(row.turnovers))}</td>
      <td>${esc(`${num(row.fgm)}-${num(row.fga)}`)}</td><td>${esc(`${num(row.fg3m)}-${num(row.fg3a)}`)}</td><td>${esc(`${num(row.ftm)}-${num(row.fta)}`)}</td>
      <td>${esc(num(row.personal_fouls))}</td><td class="gn-pm${pmClass}">${esc(pm)}</td>`;
  }
  function playerRow(row) {
    const face = typeof playerHeadshotMarkup === "function" ? playerHeadshotMarkup(row, "gn-row-face") : "";
    const name = `<th scope="row"><button type="button" class="gn-name" data-dashboard-player-card="${attr(row.player_id)}">${face}<span><span class="gn-nm">${esc(row.player_name || "Unknown")}</span>${row.position ? `<span class="gn-pos">${esc(row.position)}</span>` : ""}</span></button></th>`;
    if (!played(row)) return `<tr class="gn-dnp">${name}<td colspan="${COLUMNS.length - 1}">Did not play</td></tr>`;
    return `<tr>${name}${cells(row)}</tr>`;
  }
  function tableBody(rows, sort) {
    const dressed = rows.filter(played), dnp = rows.filter((r) => !played(r));
    if (sort && sort.key !== "player") {
      const dir = sort.dir === "asc" ? 1 : -1;
      const ordered = [...dressed].sort((a, b) => (sortValue(a, sort.key) > sortValue(b, sort.key) ? dir : sortValue(a, sort.key) < sortValue(b, sort.key) ? -dir : 0));
      return [...ordered, ...dnp].map(playerRow).join("");
    }
    const starters = dressed.filter((r) => r.starter).sort((a, b) => num(b.minutes) - num(a.minutes));
    const bench = dressed.filter((r) => !r.starter).sort((a, b) => num(b.minutes) - num(a.minutes));
    const label = (text) => `<tr class="gn-group"><th scope="rowgroup" colspan="${COLUMNS.length}">${text}</th></tr>`;
    if (!starters.length) return [...bench, ...dnp].map(playerRow).join("");
    return label("Starters") + starters.map(playerRow).join("") + label("Bench") + [...bench, ...dnp].map(playerRow).join("");
  }
  function teamTable(box, abbrev, side, sort) {
    const rows = (box.player_lines || []).filter((r) => r.team_abbrev === abbrev);
    const t = teamLine(box, abbrev);
    const heads = COLUMNS.map(([key, label]) => {
      const active = sort && sort.key === key && key !== "player";
      return `<th scope="col"${active ? ` aria-sort="${sort.dir === "asc" ? "ascending" : "descending"}"` : ""}><button type="button" data-gn-sort="${key}" data-gn-side="${side}">${label}${active ? `<i class="gn-tri">${sort.dir === "asc" ? "▲" : "▼"}</i>` : ""}</button></th>`;
    }).join("");
    const totals = `<tr class="gn-totals"><th scope="row">Team</th><td>${esc(240 + num(box.overtime_periods) * 25)}</td><td class="gn-pts">${esc(num(t.points))}</td><td>${esc(num(t.rebounds))}</td><td>${esc(num(t.assists))}</td><td>${esc(num(t.steals))}</td><td>${esc(num(t.blocks))}</td><td>${esc(num(t.turnovers))}</td>
      <td>${esc(`${num(t.fgm)}-${num(t.fga)}`)}</td><td>${esc(`${num(t.fg3m)}-${num(t.fg3a)}`)}</td><td>${esc(`${num(t.ftm)}-${num(t.fta)}`)}</td><td>${esc(num(t.personal_fouls))}</td><td></td></tr>`;
    return `<section class="gn-sheet" data-gn-sheet="${side}">
      <h4>${logo(abbrev, "gn-logo-sm")}${esc(nameOf(abbrev))}</h4>
      <table class="gn-box"><colgroup><col class="gn-col-name">${COLUMNS.slice(1).map(([key]) => `<col class="gn-col-${key}">`).join("")}</colgroup>
        <thead><tr>${heads}</tr></thead><tbody>${tableBody(rows, sort)}</tbody><tfoot>${totals}</tfoot></table>
    </section>`;
  }

  // ---- The pop-up.
  function body(box) {
    const away = abbrevOf(box.away_team), home = abbrevOf(box.home_team);
    const colors = teamColors(away, home);
    const shots = shotsCard(box, away, home), factors = factorsCard(box, away, home, colors);
    const lower = [factors, shots, teamCard(box, away, home, colors)].filter(Boolean).length;
    const summary = `<div class="gn-summary${box.flow ? " has-flow" : ""}" data-gn-lower="${lower}">
      ${box.flow ? flowCard(box, away, home, colors) : ""}
      ${starsCard(box, away, home, colors)}
      ${factors}
      ${shots}
      ${teamCard(box, away, home, colors)}
    </div>`;
    return `<div class="gn" data-gn style="--gn-away:${colors.away};--gn-home:${colors.home}">
      ${header(box, away, home)}
      <div class="gn-tabs" role="tablist" aria-label="Box score views">
        <button type="button" role="tab" data-gn-tab="0" aria-selected="true">Summary</button>
        <button type="button" role="tab" data-gn-tab="1" aria-selected="false">Box score</button>
      </div>
      <section class="gn-page" data-gn-page="0" role="tabpanel">${summary}</section>
      <section class="gn-page" data-gn-page="1" role="tabpanel" hidden><div class="gn-sheets">${teamTable(box, away, "away", null)}${teamTable(box, home, "home", null)}</div></section>
    </div>`;
  }

  function wireFlow(root) {
    const holder = root.querySelector("[data-gn-flow]");
    if (!holder) return;
    const data = JSON.parse(holder.dataset.gnFlow);
    const svg = holder.querySelector("svg"), cross = svg.querySelector(".gn-cross"), tip = holder.querySelector(".gn-tip"), hit = svg.querySelector(".gn-hit");
    const show = (event) => {
      const box = svg.getBoundingClientRect();
      const vx = (event.clientX - box.left) / box.width * data.w;
      const sec = Math.max(0, Math.min(data.length, (vx - data.left) / data.plotW * data.length));
      let point = data.pts[0];
      for (const p of data.pts) { if (p[0] <= sec) point = p; else break; }
      const at = periodAt(Math.max(1, sec));
      const [, a, h] = point;
      const lead = a === h ? "Tied" : a > h ? `${data.away} +${a - h}` : `${data.home} +${h - a}`;
      const near = (data.calls || []).filter(([at_]) => Math.abs(at_ - sec) <= data.length / 64).map(([, text]) => `<i>${esc(text)}</i>`).join("");
      tip.innerHTML = `<b>${esc(at.label)} ${esc(clock(at.left))}</b><span>${esc(data.away)} ${a} – ${h} ${esc(data.home)}</span><em>${esc(lead)}</em>${near}`;
      const px = (data.left + sec / data.length * data.plotW);
      cross.setAttribute("x1", px.toFixed(1)); cross.setAttribute("x2", px.toFixed(1)); cross.hidden = false;
      tip.hidden = false;
      // Placed in percentages of the chart, so it stays beside the line when the pop-up is scaled to fit.
      const share = px / data.w * 100;
      if (share > 68) { tip.style.left = "auto"; tip.style.right = `calc(${(100 - share).toFixed(2)}% + 12px)`; }
      else { tip.style.right = "auto"; tip.style.left = `calc(${share.toFixed(2)}% + 12px)`; }
    };
    hit.addEventListener("mousemove", show);
    hit.addEventListener("mouseleave", () => { tip.hidden = true; cross.hidden = true; });
    // A call in the list lights its mark on the tracker.
    root.querySelectorAll(".gn-calls [data-gn-call]").forEach((item) => {
      const mark = svg.querySelector(`.gn-call[data-gn-call="${item.dataset.gnCall}"]`);
      if (!mark) return;
      item.addEventListener("mouseenter", () => mark.classList.add("is-lit"));
      item.addEventListener("mouseleave", () => mark.classList.remove("is-lit"));
    });
  }

  function wire(root, modal) {
    const gn = root.querySelector("[data-gn]");
    if (!gn) return;
    const tabs = [...gn.querySelectorAll("[data-gn-tab]")], pages = [...gn.querySelectorAll("[data-gn-page]")];
    // The two tabs share one height (the summary's, or the box score's if that is taller), so switching never resizes
    // the pop-up. The box score fills it: both teams' rows grow together (to 42px at most), and the shorter team gets
    // a blank stretch above its totals, so rows and totals line up across the two tables.
    const measure = (page) => { const hidden = page.hidden; page.hidden = false; const height = page.offsetHeight; page.hidden = hidden; return height; };
    const layoutSheets = (target) => {
      const sheets = [...gn.querySelectorAll("[data-gn-sheet]")];
      const boxPage = pages[1];
      if (!sheets.length || !boxPage) return;
      gn.querySelectorAll(".gn-fill").forEach((row) => row.remove());
      const keep = boxPage.style.minHeight;
      boxPage.style.minHeight = "";
      boxPage.style.setProperty("--gn-row-h", "30px");
      const counts = sheets.map((sheet) => sheet.querySelectorAll("tbody tr:not(.gn-group)").length);
      const most = Math.max(...counts);
      const natural = measure(boxPage);
      const extra = target ? target - natural : 0;
      // Rows grow to fill the pop-up (a short playoff rotation gets roomy rows with the position under the name); what
      // is left after the tallest rows sits above the totals, so both tables end on the pop-up's bottom line.
      const row = Math.min(48, Math.max(30, 30 + (extra > 0 && most ? extra / most : 0)));
      boxPage.style.setProperty("--gn-row-h", `${row.toFixed(2)}px`);
      boxPage.classList.toggle("gn-roomy", row >= 38);
      const hidden = boxPage.hidden;
      boxPage.hidden = false;
      // offsetHeight: the laid-out size, untouched by the opening zoom or the fit-to-window scale. The shorter table's
      // blank stretch is the measured difference (rows carry a hairline, and a sorted table has no Starters and Bench
      // labels), so the totals always sit on one line.
      const heights = sheets.map((sheet) => sheet.querySelector("tbody")?.offsetHeight || 0);
      const tallest = Math.max(...heights);
      const spare = target ? Math.max(0, target - boxPage.offsetHeight) : 0;
      sheets.forEach((sheet, i) => {
        const gap = tallest - heights[i] + spare;
        const body = sheet.querySelector("tbody");
        if (gap > 0.5 && body) body.insertAdjacentHTML("beforeend", `<tr class="gn-fill" aria-hidden="true"><td colspan="${COLUMNS.length}" style="height:${gap.toFixed(2)}px"></td></tr>`);
      });
      boxPage.hidden = hidden;
      boxPage.style.minHeight = keep;
    };
    const even = () => {
      pages.forEach((page) => { page.style.minHeight = ""; });
      layoutSheets(0);
      const summary = measure(pages[0]);
      layoutSheets(summary);
      const tallest = Math.max(...pages.map(measure));
      if (tallest > 0) pages.forEach((page) => { page.style.minHeight = `${tallest}px`; });
    };
    gn.gnLayout = () => layoutSheets(Number.parseFloat(pages[0].style.minHeight) || measure(pages[0]));
    const show = (index) => {
      modal.boxScorePage = index;
      tabs.forEach((tab, i) => tab.setAttribute("aria-selected", String(i === index)));
      pages.forEach((page, i) => { page.hidden = i !== index; });
      gn.dataset.gnTabShown = String(index);
      if (index === 1 && gn.gnLayout) gn.gnLayout();
    };
    tabs.forEach((tab) => tab.addEventListener("click", () => show(Number(tab.dataset.gnTab))));
    gn.addEventListener("keydown", (event) => {
      if (event.target.closest("input, select, textarea")) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") { show(event.key === "ArrowRight" ? 1 : 0); tabs[modal.boxScorePage]?.focus(); }
    });
    // Sorting: any heading sorts that team's table by it (high first; again for low first); Player goes back to
    // starters and bench.
    const sorts = modal.gnSorts || (modal.gnSorts = {});
    gn.addEventListener("click", (event) => {
      const button = event.target.closest("[data-gn-sort]");
      if (!button) return;
      const side = button.dataset.gnSide, key = button.dataset.gnSort;
      const current = sorts[side];
      sorts[side] = key === "player" ? null : { key, dir: current && current.key === key && current.dir === "desc" ? "asc" : "desc" };
      const sheet = gn.querySelector(`[data-gn-sheet="${side}"]`);
      const box = modal.box;
      if (!sheet || !box) return;
      const abbrev = abbrevOf(side === "away" ? box.away_team : box.home_team);
      sheet.outerHTML = teamTable(box, abbrev, side, sorts[side]);
      gn.gnLayout();
      if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(gn);
    });
    for (const side of ["away", "home"]) {
      if (sorts[side] && modal.box) {
        const sheet = gn.querySelector(`[data-gn-sheet="${side}"]`);
        if (sheet) sheet.outerHTML = teamTable(modal.box, abbrevOf(side === "away" ? modal.box.away_team : modal.box.home_team), side, sorts[side]);
      }
    }
    if (typeof wireDashboardPlayerCards === "function") wireDashboardPlayerCards(gn);
    wireFlow(gn);
    show(Number(modal.boxScorePage) === 1 ? 1 : 0);
    // A window too short for the whole pop-up: it shrinks as one piece (charts keep their shape) rather than scroll,
    // down to three quarters of its size; only below that does it scroll.
    // A narrow window lays the pop-up out at its designed width (both teams' tables side by side, every column
    // readable) and shrinks it to fit, the same as a short window does.
    const DESIGN_WIDTH = 1180;
    const fit = () => {
      if (!gn.isConnected) { globalThis.removeEventListener?.("resize", fit); return; }
      const shell = gn.closest(".modal-shell"), body = gn.closest(".modal-body");
      gn.style.zoom = "";
      body?.classList.remove("gn-tight");
      if (!shell) return;
      const wide = gn.clientWidth;
      const across = wide && wide < DESIGN_WIDTH ? wide / DESIGN_WIDTH : 1;
      if (across < 1) gn.style.zoom = across.toFixed(3);
      even();
      // Heights in layout pixels (offsetHeight ignores the zoom and the pop-up's opening animation): the title bar and
      // padding above this content, the padding below it, and the content itself.
      const room = (globalThis.innerHeight || 0) - 24;
      const own = gn.offsetHeight;
      const rest = (gn.getBoundingClientRect().top - shell.getBoundingClientRect().top) / (shell.getBoundingClientRect().height / shell.offsetHeight || 1) + 18;
      if (!room || own * across + rest <= room) return;
      const scale = Math.min(across, (room - rest) / own);
      gn.style.zoom = Math.max(.75, scale).toFixed(3);
      if (scale < .75) body?.classList.add("gn-tight");
    };
    fit();
    globalThis.addEventListener?.("resize", fit);
  }

  globalThis.GameNight = Object.freeze({ body, wire, teamColors, periodAt, gameScore, biggestRun, callNotes, bigCalls, minutesMark });
})();
