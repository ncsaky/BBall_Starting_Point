/* The player card as the user chose it with Palate (Dec 2026, 26 rounds; .palate/DESIGN-BRIEF.md in the project folder).

   A bar that never moves (photo, name, playstyle, friends, Overall, contract, Offense, Defense, roles), and under it one
   sideways strip you move freely: Career, Offense, Defense, Physical, Tendencies, Hotspots, Health, with the contract
   talks first when there are any. The names on top only glide along the strip. Every rating is a range chart
   (pc4RangeTrack, app-player-card.js), never a plain bar.

   Page layout only; the small floating card keeps its own pages. Everything shown comes from the same player_card payload
   and the same helpers as before:
     body(detail, parts)     the markup, called by approvedPlayerCardBody
     wire(card, root, ...)   movement, the line under the names, sorting; called by wirePlayerCardPages
     outlookChart, fitBody, health   drawn here for the modules that fill or fade those parts (player-career.js,
                             roster-fit.js, card-versus.js) */
(() => {
  "use strict";
  const g = globalThis;
  const app = () => (typeof state !== "undefined" ? state : null);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const call = (name, ...args) => (typeof g[name] === "function" ? g[name](...args) : undefined);
  const num = (value) => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
  const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
  const one = (value) => (num(value) == null ? "—" : Number(value).toFixed(1));
  const shortSeason = (season) => String(season || "").replace(/^(\d{2})(\d{2})-(\d{2})$/, "$2-$3");
  const surname = (name) => { const parts = String(name || "").split(/\s+/).filter(Boolean); return parts.length > 1 ? parts.slice(1).join(" ") : parts[0] || ""; };
  const ink = (percent) => call("ratingInkColor", clamp(Number(percent) || 0, 0, 100)) || "#fff";
  const overallInk = (value) => ink((Number(value) - 60) / 38 * 100);   // the game's overall colours, 60 to 98
  const quiet = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const on = (detail) => Boolean(g.CardPages?.enabled?.()) && Boolean(g.PlayerCareer) && Boolean(detail?.inputs_profile?.layers?.length);

  // ---------- The bar.
  // The club's own colour. One too light for white text gives way to its second colour (as applyTeamGlass does), and a
  // near-black navy is lifted within its own hue, so every club's bar reads as its colour.
  function teamColor(abbrev) {
    for (const hex of (typeof TEAM_BRAND_COLORS === "object" && TEAM_BRAND_COLORS[abbrev]) || []) {
      const value = String(hex || "").replace("#", "");
      if (value.length !== 6) continue;
      const [r, green, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
      if (0.2126 * r + 0.7152 * green + 0.0722 * b > 0.55) continue;
      const high = Math.max(r, green, b), low = Math.min(r, green, b), spread = high - low, light = (high + low) / 2;
      const hue = !spread ? 0 : 60 * (high === r ? ((green - b) / spread + 6) % 6 : high === green ? (b - r) / spread + 2 : (r - green) / spread + 4);
      const strength = spread ? spread / (1 - Math.abs(2 * light - 1)) : 0;
      return `hsl(${hue.toFixed(0)} ${(Math.min(strength, 0.72) * 100).toFixed(0)}% ${(clamp(light, 0.34, 0.46) * 100).toFixed(0)}%)`;
    }
    return "#3a4450";
  }
  const face = (row) => (call("playerHeadshotMarkup", row, "px-im") || "").replace(' loading="lazy"', "");
  function contract(detail) {
    if (detail.free_agent) return "Free agent";
    const seasons = (detail.salary_seasons || []).filter((row) => num(row.salary_millions) != null);
    if (!seasons.length) return detail.is_prospect ? "Prospect" : "None";
    const span = call("contractSpan", call("playerCardContractRow", detail), seasons[0].season);
    if (!span) return "—";
    const tip = [span.title, ...span.options.map((option) => call("contractOptionMeaning", option, option.salary))].filter(Boolean).join("\n");
    const marks = [["player", "PO"], ["team", "TO"]].map(([who, word]) => {
      const count = span.options.filter((option) => (option.who === "player") === (who === "player")).length;
      return count ? `<sup class="px-opt is-${who}" aria-label="plus ${count > 1 ? `${count} ` : ""}${who} option${count > 1 ? "s" : ""}">+${count > 1 ? count : ""}${word}</sup>` : "";
    }).join("");
    return `<span title="${esc(tip)}">${esc(span.base).replaceAll(" × ", "\u00a0×\u00a0")}${marks}</span>`;
  }
  function draftLine(detail) {
    if (detail.is_prospect) {
      return [detail.college_profile ? detail.source_team : (detail.scouting_profile?.where || detail.source_team),
        detail.college_profile?.coach ? `Coach ${detail.college_profile.coach}` : "", detail.draft_year ? `${detail.draft_year} draft` : ""].filter(Boolean);
    }
    if (detail.draft_position) return [`${detail.draft_year || "Draft"} Pick #${detail.draft_position}`];
    if (detail.draft_status === "undrafted") return [`Undrafted${detail.draft_year ? ` ${detail.draft_year}` : ""}`];
    return [detail.draft_year ? `${detail.draft_year} draft` : "Draft unknown"];
  }
  function friends(detail) {
    const list = (Array.isArray(detail.friends) ? detail.friends : []).slice(0, 3);
    if (!list.length) return "";
    return `<p class="px-fr"><small>Friends</small>${list.map((friend) => {
      const logo = friend.team_abbrev ? call("teamLogoSrc", friend.team_abbrev) : "";
      const tip = `${friend.name}${friend.team_abbrev ? `, ${friend.team_abbrev}` : ", free agent"}\n${friend.close ? "Close friend" : "Friend"}: ${friend.history || ""}`;
      return `<button type="button" data-dashboard-player-card="${esc(friend.id)}" title="${esc(tip)}">${logo ? `<img src="${esc(logo)}" alt="${esc(friend.team_abbrev)}">` : ""}<span class="px-lk">${esc(surname(friend.name))}</span>${logo ? "" : `<small>${esc(friend.team_abbrev || "FA")}</small>`}</button>`;
    }).join("")}</p>`;
  }
  // What is going on with him today, on one line: hurt, unhappy, wants a trade, what he is working on, your scouting
  // lead's call. Nothing when there is nothing to say.
  function news(detail) {
    // The games left are the number by his name; the full line stays on hover.
    const injury = (g.PlayerBanner?.injury?.(detail) || "").replace(/ \(about \d+ games?\)(<\/span><\/p>)/, "$1");
    const mood = detail.mood?.word ? `<span class="px-mood is-${esc(detail.mood.stage || "content")}">${esc(detail.mood.word)}${detail.mood.reason || detail.mood.note ? ` · ${esc(detail.mood.reason || detail.mood.note)}` : ""}</span>` : "";
    const wish = detail.wish?.text ? `<span class="px-wish">Wants a trade to ${esc(detail.wish.text)}</span>` : "";
    const work = `${call("trainingLine", detail.training) || ""}${call("scoutCallLine", detail.scout_call) || ""}`;
    return injury || mood || wish || work ? `<div class="px-news">${injury}${mood}${wish}${work}</div>` : "";
  }
  function role(detail, side) {
    const key = detail.inputs_profile?.coach?.[side === "off" ? "primary_off_role" : "primary_def_role"];
    if (!key) return "";
    const chips = typeof PLAYER_ROLE_CHIPS === "object" ? PLAYER_ROLE_CHIPS : {}, help = typeof PLAYER_ROLE_HELP === "object" ? PLAYER_ROLE_HELP : {}, general = typeof PLAYER_ROLE_GENERAL === "object" ? PLAYER_ROLE_GENERAL : {};
    const label = chips[key]?.[0] || call("rowLabel", key) || key;
    return `<small>${side === "off" ? "Offensive" : "Defensive"} role</small><em title="${esc([help[key] ? `${label}: ${help[key]}` : "", general[side]].filter(Boolean).join("\n\n"))}">${esc(label)}</em>`;
  }
  function headline(detail) {
    const header = detail.inputs_profile?.header, ratings = detail.ratings || {};
    return header ? {ovr: header.ovr, off: header.off, def: header.def}
      : {ovr: detail.overall ?? ratings.overall, off: detail.offense ?? ratings.offense, def: detail.defense ?? ratings.defense};
  }
  function bar(detail, options = {}) {
    const team = detail.team?.abbrev || "", logo = team ? call("teamLogoSrc", team) : "";
    const value = headline(detail), name = detail.name || options.name || "Player";
    const facts = [detail.position, detail.age != null ? String(detail.age) : "", detail.height, ...draftLine(detail)].filter(Boolean);
    const hurt = detail.injury_now?.label, games = num(detail.injury_now?.games_left);
    const figure = (key, label) => `<div class="px-rt"><small>${label}</small><b data-px-value="${key}">${one(value[key])}</b>${role(detail, key)}</div>`;
    return `<section class="px-bar player-page-identity" style="--t:${esc(teamColor(team))}">
      <div class="px-ph">${logo ? `<img class="px-lg" src="${esc(logo)}" alt="${esc(detail.team.name || team)}" title="${esc(detail.team.name || team)}"${call("teamPageAttr", team) || ""}>` : ""}${face(detail)}</div>
      <div class="px-id approved-profile-name"><div class="px-name${hurt ? " is-hurt" : ""}"><h3>${esc(name)}</h3>${hurt ? `<i class="px-cross" title="${esc(`Out: ${hurt}`)}">✚${games > 0 ? `<b>${games}</b>` : ""}</i>` : ""}</div>
        ${g.PlayerBanner?.headline?.(detail) || ""}
        <p class="px-facts">${facts.map((fact) => `<span>${esc(fact)}</span>`).join("")}${g.playerTiesMarkup?.(detail.ties) || ""}${g.ContractTalks?.promiseMark?.(detail.player_id ?? detail.id) || ""}</p>
        ${news(detail)}${friends(detail)}</div>
      <div class="px-ov"><small>OVR</small><b data-px-value="ovr" style="--c:${overallInk(value.ovr)}">${one(value.ovr)}</b><small>Contract</small><span class="px-con">${contract(detail)}</span></div>
      ${figure("off", "OFF")}${figure("def", "DEF")}
    </section>`;
  }

  // While his card loads: the same bar, with what is already known about him.
  function shell(player, failed = false, note = "") {
    const facts = [player?.position, player?.age != null ? String(player.age) : ""].filter(Boolean), team = player?.team?.abbrev || player?.team_abbrev || "";
    return `<div class="px approved-player-pages player-card-shell${failed ? " is-failed" : ""}"${failed ? "" : ` aria-busy="true"`}><div class="px-hd px-own"></div><div class="px-own px-barwrap"><section class="px-bar player-page-identity" style="--t:${esc(teamColor(team))}">
      <div class="px-ph">${player ? face(player) : ""}</div>
      <div class="px-id approved-profile-name"><div class="px-name"><h3>${esc(player?.name || "Player")}</h3></div><p class="px-facts">${facts.map((fact) => `<span>${esc(fact)}</span>`).join("")}</p><p class="player-card-shell-note" role="status">${esc(note || (failed ? "His card didn't load. Close this page and open him again." : "Loading his card…"))}</p></div>
    </section></div></div>`;
  }

  // ---------- Ratings.
  const nice = (name) => { const text = String(name || "").replace(/ (execution|technique|craft)$/, "").replace(/ (execution|technique) /, " ").replace("three-point", "three"); return text.charAt(0).toUpperCase() + text.slice(1); };
  const percent = (value) => `${Math.round(value * 100)}%`;
  const place = (track, name) => num(new RegExp(`pc4-rg-${name}"[^>]*style="left:([\\d.]+)%`).exec(track)?.[1]);
  function track(row) {
    const markup = call("pc4RangeTrack", row);
    if (!markup) return `<span class="px-norange"></span>`;
    // How far the dot stands from the median: it slides out from there once, when the chart comes into view.
    return `<span class="px-rg" style="--m:${((place(markup, "median") ?? 50) - (place(markup, "dot") ?? 50)).toFixed(2)}">${markup}</span>`;
  }
  function amount(row, coach = {}) {
    if (row.kind === "propensity") return percent(row.value);
    if (row.kind !== "measure") return String(Math.round(row.value));
    const inches = row.value / 2.54;
    if (row.id === "P04") return `${Math.round(coach.weight_lbs || row.value * 2.2046)} lb`;
    if (row.id === "P10") return `${Math.round(inches)} in`;
    return `${Math.floor(inches / 12)}'${Math.round(inches % 12)}"`;
  }
  // The exact numbers, for the little box on hover: value, likely range, league percentile, position average, league median.
  function exact(row, position, shown) {
    const say = row.kind === "propensity" ? percent : row.kind === "measure" ? (value) => `${Number(value).toFixed(1)}${row.unit ? ` ${row.unit}` : ""}` : (value) => String(Math.round(value));
    return [`${row.name}: ${shown}${row.kind === "measure" ? ` (${say(row.value)})` : ""}`,
      Array.isArray(row.interval) ? `Likely ${say(row.interval[0])} to ${say(row.interval[1])}` : "",
      num(row.pct) != null ? `League percentile ${Math.round(row.pct)}` : "",
      num(row.pos_avg) != null ? `${position || "Position"} average ${say(row.pos_avg)}` : "",
      Array.isArray(row.league) && row.league.length > 4 ? `League ${say(row.league[0])} to ${say(row.league[4])}, median ${say(row.league[2])}` : ""].filter(Boolean).join("|");
  }
  const line = (row, profile) => { const shown = amount(row, profile.coach); return `<div class="px-q${row.kind === "measure" ? " is-measure" : ""}" data-v="${row.kind === "measure" ? num(row.pct) ?? 0 : row.value}" data-t="${esc(exact(row, profile.position, shown))}"><span>${esc(nice(row.name))}</span>${track(row)}<b>${esc(shown)}</b></div>`; };
  const pairLine = (pair, profile) => `<div class="px-q is-pair" data-v="${Number(pair.read.value) + Number(pair.delivery.value)}"><span>${esc(nice(pair.name))}</span>${[["Read", pair.read], ["Delivery", pair.delivery]].map(([side, row]) => `<u data-t="${esc(exact({...row, name: `${pair.name}, ${side.toLowerCase()}`}, profile.position, amount(row)))}">${track(row)}<b>${amount(row)}</b></u>`).join("")}</div>`;
  // The number beside a group is the game's own rating of that name; a group without one shows its name alone.
  const GROUP_RATING = {"Shooting": "shooting", "Creation & handle": "creation", "Passing": "passing", "Defense": "defense", "Rebounding": "rebounding"};
  function groupHead(name, ratings, sorts = true) {
    const value = GROUP_RATING[name] ? num(ratings?.[GROUP_RATING[name]]) : null;
    const figure = value == null ? "" : `<em style="--c:${ink(value)}" title="${esc(`${name} rating ${value.toFixed(1)}`)}">${Math.round(value)}</em>`;
    return sorts ? `<button type="button" class="px-gh" data-px-sort title="Sort ${esc(name)}"><b>${esc(name)}</b>${figure}</button>` : `<div class="px-gh"><b>${esc(name)}</b>${figure}</div>`;
  }
  function group(item, profile, ratings) {
    if (!item) return "";
    if (item.locked) return `<section class="px-gr">${groupHead(item.name, ratings, false)}<p class="px-none">Unlock through scouting</p></section>`;
    if (item.pairs) return `<section class="px-gr is-pairs">${groupHead(item.name, ratings)}<div class="px-q is-pair is-head"><span></span><em>Read</em><em>Delivery</em></div>${item.pairs.map((pair) => pairLine(pair, profile)).join("")}</section>`;
    const mixes = item.entries.filter((row) => row.kind === "distribution"), rows = item.entries.filter((row) => row.kind !== "distribution");
    return (rows.length ? `<section class="px-gr">${groupHead(item.name, ratings)}${rows.map((row) => line(row, profile)).join("")}</section>` : "")
      + (mixes.length ? `<section class="px-gr px-mixes">${groupHead(rows.length ? "Mixes" : item.name, ratings, false)}${mixes.map(mix).join("")}</section>` : "");
  }
  const MIX_NAMES = {"Shoot / drive / pass / post / reset choices": "With the ball", "Shot-location preferences": "Shot location", "Shooting-mode preferences": "Shot type",
    "Screen / roll / pop / slip preferences": "As a screener", "Defensive pursuit versus box-out emphasis": "On the glass", "Contest commitment / stay-down preference": "Contesting shots", "Effort allocation": "Effort"};
  function mix(row) {
    const keys = (row.outcomes?.length ? row.outcomes : Object.keys(row.value || {})).filter((key) => key in row.value);
    const pretty = (key) => String(key).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
    const tip = (key) => esc([`${pretty(key)}: ${percent(row.value[key])}`, row.intervals?.[key] ? `Likely ${percent(row.intervals[key][0])} to ${percent(row.intervals[key][1])}` : "", num(row.pos_avg?.[key]) != null ? `Position average ${percent(row.pos_avg[key])}` : ""].filter(Boolean).join("|"));
    const color = (index) => `var(--pc4-seg${index % 5 + 1})`;
    return `<div class="px-mix pc4-dist"${row.id ? ` data-pc4-id="${esc(row.id)}"` : ""}><span title="${esc(row.name)}">${esc(MIX_NAMES[row.name] || nice(row.name))}</span><div class="pc4-stackbar">${keys.map((key, i) => `<i style="width:${(row.value[key] * 100).toFixed(2)}%;background:${color(i)}" data-t="${tip(key)}"></i>`).join("")}</div><div class="px-mixkey">${keys.map((key, i) => `<small data-t="${tip(key)}"><i style="--c:${color(i)}"></i>${esc(pretty(key))} <b>${percent(row.value[key])}</b></small>`).join("")}</div></div>`;
  }
  const key = (profile) => `<div class="px-key pc4-legend-range" aria-label="What the rating charts show"><span><i class="w"></i>League range</span><span><i class="bx"></i>Middle half</span><span><i class="md"></i>Median</span><span><i class="av"></i>${esc(profile.position || "Position")} average</span><span><i class="dt"></i>Him</span></div>`;
  const TIER = {core_rotation: "Core rotation", rotation: "Rotation player", deep_rotation: "Deep rotation", fringe: "Fringe roster spot", development_priority: "Development player"};
  function coachUse(profile) {
    if (profile.prospect) return "";
    const coach = profile.coach || {}, minutes = num(coach.minutes_projection);
    const rows = [coach.secondary_off_role ? ["Second role", coach.secondary_off_role] : null,
      ["Projected minutes", coach.availability_note && !(minutes > 0) ? coach.availability_note : minutes == null ? "—" : `${minutes.toFixed(1)} per game`],
      ["Usage share", "Set in games"], ["Rotation spot", TIER[coach.rotation_priority] || coach.rotation_priority || "—"]].filter(Boolean);
    return `<section class="px-gr"><div class="px-gh" title="Decided by the coach. Changes with team, lineup and game."><b>Coach's use</b></div>${rows.map(([label, value]) => `<div class="px-li"><span>${esc(label)}</span><b>${esc(value)}</b></div>`).join("")}</section>`;
  }
  // The four ratings sections. A group the engine adds later still shows: with Offense, as before.
  function ratingSections(detail, ratings) {
    const profile = detail.inputs_profile, [technique, physical, tendencies] = profile.layers;
    const known = ["Shooting", "Finishing", "Creation & handle", "Post", "Off-ball & screens", "Defense", "Rebounding"];
    const some = (...names) => names.map((name) => group(technique.groups.find((item) => item.name === name), profile, ratings)).join("");
    const passing = technique.groups.filter((item) => item.pairs || item.name === "Passing").map((item) => group(item, profile, ratings)).join("");
    const extra = technique.groups.filter((item) => !known.includes(item.name) && !item.pairs && item.name !== "Passing").map((item) => group(item, profile, ratings)).join("");
    const id = detail.player_id ?? detail.id;
    const fit = g.RosterFit && id && !detail.is_prospect ? `<div class="px-fit" data-rf-page="${esc(id)}"><p class="px-none" role="status">Reading the rotation…</p></div>` : "";
    const choices = tendencies.groups.map((item) => group(item, profile, ratings));
    return [
      ["offense", "Offense", `<div class="px-pn is-rate">${some("Shooting", "Finishing")}</div><div class="px-pn is-rate">${some("Creation & handle", "Post", "Off-ball & screens")}${extra}</div>${passing ? `<div class="px-pn is-pass">${passing}${key(profile)}</div>` : ""}`],
      ["defense", "Defense", `<div class="px-pn is-rate">${some("Defense")}</div><div class="px-pn is-rate">${some("Rebounding")}${fit}</div>`],
      ["physical", "Physical", `<div class="px-pn is-rate">${physical.groups.map((item) => group({...item, name: physical.groups.length > 1 ? item.name : "Physical"}, profile, {})).join("")}${coachUse(profile)}</div>`],
      ["tendencies", "Tendencies", choices.map((markup, i) => `<div class="px-pn ${/px-mixes/.test(markup) ? "is-mix" : "is-tend"}">${markup}</div>`).join("")],
    ];
  }

  // ---------- Career.
  // "Things to watch" in as few words as the user chose; anything not known here is shown as it comes, and the full line stays on hover.
  const brief = (text) => text
    .replace(/^(Player|Team) option for (\S+) \((\$[^)]+)\): .*$/, "$1 option $2, $3").replace(/^(Early termination option) for (\S+) \((\$[^)]+)\): .*$/, "$1 $2, $3")
    .replace(/^Room to grow: (.*)$/, "$1").replace(/^Ratings expected to slip about (.*)$/, "Slipping about $1").replace(/^In the last season of his contract$/, "Last season of his deal")
    .replace(/^About (\S+) games a season lost to injury \(a typical player: (\S+)\)$/, "$1 games lost a season, $2 typical");
  function payroll(detail) {
    const seasons = (detail.salary_seasons || []).slice(0, 4).filter((row) => Number(row.salary_millions) > 0);
    if (!seasons.length) return "";
    return `<section class="px-gr pp-payroll"><div class="px-gh"><b>Share of payroll</b></div>${seasons.map((row) => {
      const pay = Number(row.salary_millions), total = num(detail.cap_by_year?.[row.season]?.salary_total_millions ?? detail.cap_by_year?.[row.season]?.active_salary_millions);
      const option = row.option ? call("contractOptionFor", {option_by_year: {[row.season]: row.option}}, row.season) : null;
      return `<div class="px-li"${total > 0 ? ` title="${esc(`${detail.team?.abbrev || "Team"} payroll ${shortSeason(row.season)}: $${total.toFixed(1)}M`)}"` : ""}><span>${esc(shortSeason(row.season))}</span><b${option ? ` title="${esc(call("contractOptionMeaning", option, pay) || "")}"` : ""}>$${pay.toFixed(1)}M${option ? `<sup class="px-opt is-${option.who === "player" ? "player" : "team"}">+${option.who === "player" ? "PO" : "TO"}</sup>` : ""}</b><span>${total > 0 ? `${Math.round(pay / total * 100)}%` : "—"}</span></div>`;
    }).join("")}</section>`;
  }
  function career(detail) {
    const seasons = detail.career_seasons || [], many = seasons.filter((row) => Number(row.games) > 0).length > 6;
    const watch = (g.PlayerCareer.watch(detail) || "").replace(/(<(?:button|span)[^>]*>)([^<]*)(<\/(?:button|span)>)/g, (all, open, text, close) => { const short = brief(text); return short === text ? all : `${open.replace(/ title="[^"]*"/, "").replace(/>$/, ` title="${text}">`)}${short}${close}`; });
    return `<div class="px-pn px-main${many ? " is-long" : ""}">${g.PlayerCareer.careerBlock(seasons)}
      <section class="pp-outlook px-outlook" data-pp-outlook="${esc(detail.player_id)}"><h4>Projected overall</h4><div class="pp-outlook-body"><p class="px-none" role="status">Working it out…</p></div></section></div>
      <div class="px-pn px-side">${watch}${payroll(detail)}${g.PlayerBanner?.closest?.(detail) || ""}</div>`;
  }
  // The projection as one wide chart that fills the space under the table: his likely overall at each age, the range of
  // how it could go, and the four figures every outlook in the game shows.
  const charts = new WeakMap();
  function outlookChart(rows, versus = null, body = null) {
    if (body) charts.set(body, [rows, versus]);
    const points = (rows || []).filter((row) => num(row.overall) != null);
    if (points.length < 2) return `<p class="px-none">No projection for this player.</p>`;
    const theirs = (versus?.rows || []).filter((row) => num(row.overall) != null).slice(0, points.length);
    const width = 860, height = clamp(Math.round(body?.clientHeight || 290), 130, 420), left = 38, right = 32, top = 22, bottom = 26;
    const lows = points.map((row) => Number(row.low ?? row.overall)), highs = points.map((row) => Number(row.high ?? row.overall)), mids = points.map((row) => Number(row.overall)), others = theirs.map((row) => Number(row.overall));
    const floor = Math.floor(Math.min(...lows, ...others) / 5) * 5, ceiling = Math.max(floor + 5, Math.ceil(Math.max(...highs, ...others) / 5) * 5);
    const x = (i) => left + i * (width - left - right) / (points.length - 1), y = (value) => height - bottom - (value - floor) / (ceiling - floor) * (height - top - bottom);
    const path = (values) => values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(value).toFixed(1)}`).join("");
    const ticks = []; for (let value = floor; value <= ceiling; value += 5) ticks.push(value);
    const summary = call("tradeOutlookSummary", points), other = theirs.length > 1 ? call("tradeOutlookSummary", theirs) : null;
    const figures = summary ? `<p class="px-figs">${[["now", "Now"], ["peak", "Peak"], ["low", "Floor"], ["high", "Ceiling"]].map(([field, label]) => `<span title="${esc(call("outlookFieldTitle", field, summary) || "")}">${label} <b style="--c:${overallInk(summary[field])}">${one(summary[field])}</b>${other ? `<b class="px-vs" style="--c:${overallInk(other[field])}" title="${esc(versus.name)}"><i>◆</i>${one(other[field])}</b>` : ""}</span>`).join("")}</p>` : "";
    return `${figures}<svg class="pp-outlook-chart px-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(`Projected overall from ${one(mids[0])} at age ${points[0].age} to ${one(mids.at(-1))} at age ${points.at(-1).age}`)}">
      ${ticks.map((value) => `<line class="grid" x1="${left - 4}" x2="${width - 24}" y1="${y(value).toFixed(1)}" y2="${y(value).toFixed(1)}"></line><text x="${left - 12}" y="${(y(value) + 4.5).toFixed(1)}" text-anchor="end">${value}</text>`).join("")}
      <path class="band" d="${path(highs)}${lows.map((value, i) => `L${x(i).toFixed(1)} ${y(value).toFixed(1)}`).reverse().join("")}Z"></path><path class="line" d="${path(mids)}"></path>
      ${theirs.length > 1 ? `<path class="vs" d="${path(others)}"></path>${theirs.map((row, i) => `<path class="vs-dot" d="M${x(i).toFixed(1)} ${(y(others[i]) - 5).toFixed(1)} l5 5 l-5 5 l-5 -5 Z"><title>${esc(`${versus.name}: ${one(row.overall)} at age ${row.age}`)}</title></path>`).join("")}` : ""}
      ${points.map((row, i) => `<g><title>${esc(`Age ${row.age}: ${one(mids[i])}, range ${one(lows[i])} to ${one(highs[i])}`)}</title><circle cx="${x(i).toFixed(1)}" cy="${y(mids[i]).toFixed(1)}" r="4"></circle><text class="value" x="${(x(i) - (i ? 0 : 5)).toFixed(1)}" y="${(y(mids[i]) - 11).toFixed(1)}" text-anchor="${i ? "middle" : "start"}" style="--c:${overallInk(mids[i])}">${one(mids[i])}</text><text x="${x(i).toFixed(1)}" y="${height - 6}" text-anchor="middle">${esc(row.age)}</text></g>`).join("")}
    </svg>`;
  }

  // ---------- How he fits, under Defense (roster-fit.js reads it): what stands out, and his links with teammates.
  function fitBody(data, fit) {
    if (!data) return `<p class="px-none">Fit is not available right now.</p>`;
    const level = (text) => { const found = /top \d+%/.exec(text || "")?.[0]; return found ? found.charAt(0).toUpperCase() + found.slice(1) : text; };
    const stands = (data.standouts || []).map((item) => `<div class="px-li" title="${esc([item.text, item.next ? `Next best: ${item.next.name} (${item.next.level})` : "", item.beside, item.why].filter(Boolean).join("\n"))}"><span>${esc(item.label)}</span><b class="px-top">${esc(level(item.level))}</b></div>`);
    if (data.shooting?.length) stands.push(`<div class="px-li" title="${esc("Seasons of 20 games or more with at least one three a game, newest first")}"><span>Threes</span><b>${data.shooting.map((row) => `<span>${row.pct.toFixed(1)}% on ${row.attempts.toFixed(1)} <small>${esc(shortSeason(row.season))}</small></span>`).join("")}</b></div>`);
    if (data.seen?.pairs?.length) stands.push(`<div class="px-li" title="${esc(`Minutes a game on the floor together over the ${data.seen.games} games he played that season`)}"><span>Played most with</span><b>${data.seen.pairs.map((pair) => `${esc(pair.name)} ${pair.minutes.toFixed(1)}`).join(", ")} <small>${esc(shortSeason(data.seen.season))}</small></b></div>`);
    const id = String(data.player_id || ""), ours = data.mode === "ours";
    let links = `<p class="px-none" role="status">Reading the floor…</p>`;
    if (fit !== undefined) links = (fit && g.FitMap ? g.FitMap.moveList(fit, [id], {roles: false, limit: 8, none: "No links"}) : "").replace(/(<button[^>]*data-fx-title="([^"]*)"[^>]*>)(.*?)<\/button>/gs, "$1$3<span>$2</span></button>") || `<p class="px-none">No links</p>`;
    const map = !ours && fit && g.TradeFit ? g.TradeFit.button({adding: [id]}) : "";
    return `<section class="px-gr"><div class="px-gh"><b>Stands out</b></div>${stands.join("") || `<div class="px-li"><span>No skill in the league's top fifth</span></div>`}</section>
      <section class="px-gr"><div class="px-gh"><b>${ours ? "With his teammates" : "With your players"}</b>${map}</div>${links}</section>`;
  }

  // ---------- Health: the two figures, and the games each body part costs him against a typical player.
  function health(detail) {
    const map = detail.injury_body_map;
    if (!map?.parts?.length) return `<div class="px-pn is-body"><p class="px-none">Body map unavailable for this player.</p></div>`;
    const drawn = typeof INJURY_BODY_SPOTS_REAL === "object" ? new Set([...Object.keys(INJURY_BODY_SPOTS_REAL.front), ...Object.keys(INJURY_BODY_SPOTS_REAL.back)]) : null;
    const parts = map.parts.filter((part) => part.part !== "illness" && (!drawn || drawn.has(part.part))).sort((a, b) => b.expected_games - a.expected_games);
    const scale = Math.max(1, ...parts.map((part) => Math.max(part.expected_games, part.typical_games)));
    const color = (value) => call("injuryRiskColor", Number(value ?? 1)) || "#ddd", at = (value) => `${(value / scale * 100).toFixed(1)}%`;
    const rest = map.parts.filter((part) => !parts.includes(part));
    const head = (index, label, sorted) => `<th scope="col"${sorted ? ' aria-sort="descending"' : ""}><button type="button" data-px-health="${index}">${label}</button></th>`;
    return `<div class="px-pn is-body">${["front", "back"].map((view) => `<figure>${call("injuryBodyFigure", map, view) || ""}</figure>`).join("")}</div>
      <div class="px-pn is-lost"><div class="px-h"><h4>Games lost a season</h4>${map.current_part ? `<span class="px-now">Out now: ${esc(map.current_label || map.current_part)}</span>` : ""}<span class="px-r injury-body-summary"><b class="px-big">${esc(map.expected_games_total)}</b><span>Typical <b>${esc(map.typical_games_total)}</b></span><span title="The minutes a game this assumes">Minutes <b>${esc(map.minutes_basis)}</b></span></span></div>
      <table class="px-lost injury-body-table" data-no-sort><thead><tr>${head(0, "Body part")}${head(1, "Against typical")}${head(2, "Games", true)}</tr></thead><tbody>${parts.map((part) => `<tr data-v="${esc(`${part.label}|${Number(part.relative ?? 1)}|${part.expected_games}`)}" title="${esc(call("injuryPartTitle", part, map) || "")}"${part.current ? ' class="is-now"' : ""}><td>${esc(part.label)}${part.current ? " ✚" : ""}</td><td><span class="px-ij" style="--w:${at(part.expected_games)};--x:${at(part.typical_games)};--c:${part.current ? "rgb(205,46,72)" : color(part.relative)}"><i></i><u></u></span></td><td><b>${Number(part.expected_games).toFixed(1)}</b></td></tr>`).join("")}</tbody><tfoot class="injury-body-note">${rest.map((part) => `<tr><td>${esc(part.label || "Illness")}</td><td></td><td>${Number(part.expected_games).toFixed(1)}</td></tr>`).join("")}</tfoot></table>
      <div class="px-zk">${[["Lower", 0.6], ["Typical", 1], ["Higher", 1.5], ["Much higher", 2.3]].map(([label, value]) => `<span><i style="--c:${color(value)}"></i>${label}</span>`).join("")}<span><i class="e"></i>Typical player</span></div></div>`;
  }

  // ---------- The whole card.
  // parts: {options, ratings, first: {title, markup, kind}|null, college}: `first` is the contract talks, an option decision
  // or a signing, exactly as the game builds them; `college` is a prospect's season page.
  function body(detail, {options = {}, ratings = {}, first = null, college = ""} = {}) {
    const profile = detail.inputs_profile, id = detail.player_id ?? detail.id, list = [];
    const page = (kind, title, markup, extra = "", own = true) => list.push({title, markup: `<section class="player-card-page player-card-page--${kind} px-sec${own ? " px-own" : ""}${extra}" data-player-page="${list.length}" data-page-title="${esc(title)}" aria-label="${esc(title)}">${markup}</section>`});
    if (first) page(first.kind, first.title, first.markup, " px-first", false);
    if (college) page("overview", "College", `<div class="px-legacy">${college}</div>`, " px-college", false);
    else page("career", "Career", career(detail));
    for (const [kind, title, markup] of ratingSections(detail, ratings)) page(`details px-${kind}`, title, markup);
    page("hotspots", "Hotspots", `<section class="player-overview-court">${call("spatialHeatmapMarkup", detail.spatial_profile, {compact: true}) || ""}</section>`, "", false);
    if (!detail.is_prospect) page("health", "Health", health(detail));
    const talk = detail.mood?.word && detail.mood.stage && (detail.mood.stage !== "content" || detail.mood.can_talk) ? `<button type="button" class="player-talk-open" data-pt-open="${esc(id)}">Talk to him</button>` : "";
    const compare = detail.is_prospect ? "" : `<button type="button" class="player-compare-open" data-card-versus="${esc(id)}" title="Show another player's marks on this card">Compare</button>`;
    return `<div class="px approved-player-pages is-page-strip" data-player-pages>
      <div class="px-hd px-own"><nav class="px-tabs" aria-label="Parts of the card">${list.map((item, i) => `<button type="button" data-px-go="${i}">${esc(item.title)}</button>`).join("")}<i class="px-mk"></i></nav>
        <div class="px-acts player-page-foot">${key(profile)}${talk}${compare}${options.actions || ""}</div></div>
      <div class="px-own px-barwrap">${bar(detail, options)}</div>
      <div class="player-page-strip px-strip" tabindex="0" aria-label="${esc(`${detail.name || "Player"}, scroll sideways`)}">${list.map((item) => item.markup).join("")}</div>
    </div>`;
  }

  // ---------- Movement.
  const TAKES_PRESS = "button, a, input, select, textarea, label, summary, th, [role='button'], [role='slider'], [role='link'], [tabindex]:not(.px-strip), .px-first *, .injury-spot";
  function wire(card, root, pages, entry, changed) {
    const strip = root.querySelector(".px-strip"), names = [...root.querySelectorAll("[data-px-go]")], mark = root.querySelector(".px-mk"), legend = root.querySelector(".px-acts > .px-key");
    if (!strip || !pages.length) return null;
    const most = () => Math.max(0, strip.scrollWidth - strip.clientWidth);
    const start = (i) => Math.min(pages[i].offsetLeft - pages[0].offsetLeft, most());
    let frame = 0, speed = 0, placed = false;
    const still = () => { cancelAnimationFrame(frame); frame = 0; speed = 0; };

    // The line under the names follows the strip and always rests on one name. The last few sections can all be on
    // screen at the strip's end, so each still gets its own stretch before it.
    const track = () => {
      const x = strip.scrollLeft, end = most(), count = pages.length;
      const edges = pages.map((page, i) => Math.min(page.offsetLeft - pages[0].offsetLeft, end - (count - 1 - i) * 60));
      let current = 0;
      for (let i = 1; i < count; i++) if (x >= edges[i] - (edges[i] - edges[i - 1]) * 0.5) current = i;
      const name = names[current];
      if (name && mark) { mark.style.setProperty("--x", `${name.offsetLeft}px`); mark.style.setProperty("--w", `${name.offsetWidth}px`); }
      names.forEach((button, i) => { button.classList.toggle("on", i === current); if (i === current) button.setAttribute("aria-current", "true"); else button.removeAttribute("aria-current"); });
      legend?.classList.toggle("sh", /px-(offense|defense|physical|tendencies)/.test(pages[current].className));
      entry.pxLeft = x;
      if (entry.page !== current) { entry.page = current; changed(); }
    };
    const reveal = () => {
      const view = strip.getBoundingClientRect();
      for (const panel of root.querySelectorAll(".px-pn:not(.in)")) { const box = panel.getBoundingClientRect(); if (box.width && box.left < view.right - 90 && box.right > view.left) panel.classList.add("in"); }
    };
    const glide = (to, time = null) => {
      still();
      const from = strip.scrollLeft, far = to - from, began = performance.now(), length = quiet() ? 1 : time ?? Math.min(900, 420 + Math.abs(far) * 0.11);
      const step = (now) => { const part = clamp((now - began) / length, 0, 1); strip.scrollLeft = from + far * (1 - (1 - part) ** 4); frame = part < 1 ? requestAnimationFrame(step) : 0; };
      frame = requestAnimationFrame(step);
    };
    strip.addEventListener("scroll", () => { hideTip(); if (!placed) return; track(); reveal(); }, {passive: true});

    // A trackpad moves the strip by itself. A mouse wheel moves it sideways, unless the strip has more below. A list
    // inside the talks keeps the game's "click to scroll" (card-pages.js wireStrip, wired after this).
    const listUnder = (target) => {
      for (let node = target; node && node !== strip; node = node.parentElement) if (node.scrollHeight > node.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
      return null;
    };
    strip.addEventListener("wheel", (event) => {
      if (frame) still();
      const sideways = Math.abs(event.deltaX) >= Math.abs(event.deltaY) || event.ctrlKey;
      if (!sideways && (strip.querySelector(".is-scroll-on") || listUnder(event.target))) return;
      event.stopImmediatePropagation();
      if (sideways) return;
      const way = strip.scrollHeight > strip.clientHeight + 3 && !event.shiftKey ? "scrollTop" : "scrollLeft", before = strip[way];
      strip[way] += event.deltaMode ? event.deltaY * 32 : event.deltaY;
      if (strip[way] !== before) event.preventDefault();
    }, {passive: false});
    g.CardPages?.wireStrip?.(strip);

    // Take hold of any empty spot and throw it.
    strip.addEventListener("pointerdown", (event) => {
      still();
      if (event.pointerType !== "mouse" || event.button || event.target.closest(TAKES_PRESS)) return;
      const grip = {x: event.clientX, y: event.clientY, left: strip.scrollLeft, top: strip.scrollTop, moved: false, last: event.clientX, time: event.timeStamp};
      const move = (e) => {
        const dx = e.clientX - grip.x;
        if (!grip.moved && Math.abs(dx) < 4) return;
        if (!grip.moved) { grip.moved = true; strip.classList.add("is-held"); hideTip(); }
        strip.scrollLeft = grip.left - dx; strip.scrollTop = grip.top - (e.clientY - grip.y);
        const dt = e.timeStamp - grip.time;
        if (dt > 0) { speed = 0.75 * ((grip.last - e.clientX) / dt) + 0.25 * speed; grip.last = e.clientX; grip.time = e.timeStamp; }
      };
      const drop = (e) => {
        removeEventListener("pointermove", move); removeEventListener("pointerup", drop); removeEventListener("pointercancel", drop);
        strip.classList.remove("is-held");
        if (!grip.moved || e.type === "pointercancel" || e.timeStamp - grip.time > 80 || quiet()) { speed = 0; return; }
        let pace = clamp(speed, -3.4, 3.4), last = performance.now();
        const roll = (now) => { const dt = Math.min(40, now - last); last = now; strip.scrollLeft += pace * dt; pace *= 0.9965 ** dt; frame = Math.abs(pace) > 0.02 ? requestAnimationFrame(roll) : 0; };
        frame = requestAnimationFrame(roll);
      };
      addEventListener("pointermove", move); addEventListener("pointerup", drop); addEventListener("pointercancel", drop);
    });
    root.addEventListener("keydown", (event) => {
      if (!/^Arrow(Left|Right)$/.test(event.key) || event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented || event.target.closest("input, select, textarea, [role='slider'], [contenteditable], .px-first")) return;
      event.preventDefault();
      glide(clamp(strip.scrollLeft + (event.key === "ArrowRight" ? 1 : -1) * strip.clientWidth * 0.7, 0, most()));
    });
    root.addEventListener("click", (event) => {
      const go = event.target.closest("[data-px-go]");
      if (go) { event.preventDefault(); glide(start(Number(go.dataset.pxGo))); return; }
      const sort = event.target.closest("[data-px-sort]");
      if (sort) { event.preventDefault(); sortGroup(sort); return; }
      const lost = event.target.closest("[data-px-health]");
      if (lost) { event.preventDefault(); sortHealth(lost); }
    });
    root.addEventListener("pointerover", (event) => { if (!strip.classList.contains("is-held")) showTip(event.target.closest?.("[data-t]")); });
    root.addEventListener("pointerleave", hideTip);

    // Sized once it is on screen, and again with the window: it stays where it was.
    const fit = () => {
      const width = strip.clientWidth;
      if (!width) return;
      root.style.setProperty("--px-w", `${width}px`);
      root.style.setProperty("--px-h", `${strip.clientHeight - 6}px`);
      const back = root.closest(".pages-shell")?.querySelector(".pages-controls");
      if (back?.offsetWidth) root.style.setProperty("--px-back", `${back.offsetWidth + 20}px`);
      if (!placed) { placed = true; strip.scrollLeft = num(entry.pxLeft) ?? start(clamp(entry.page || 0, 0, pages.length - 1)); }
      for (const chart of root.querySelectorAll(".px-outlook .pp-outlook-body")) { const known = charts.get(chart); if (known && Math.abs((chart.pxHeight || 0) - chart.clientHeight) > 4) { chart.pxHeight = chart.clientHeight; chart.innerHTML = outlookChart(known[0], known[1], chart); } }
      track(); reveal();
    };
    if (typeof ResizeObserver === "function") new ResizeObserver(fit).observe(strip);
    document.fonts?.ready?.then(() => { if (placed) track(); });
    return {
      show(index, smooth) {
        entry.page = clamp(index, 0, pages.length - 1);
        entry.pxLeft = null;
        if (!placed) return;
        if (smooth) glide(start(entry.page)); else { still(); strip.scrollLeft = start(entry.page); track(); reveal(); }
      },
    };
  }

  // A group's header sorts its rows: highest first, lowest first, then the game's own order again.
  function sortGroup(head) {
    const box = head.closest(".px-gr"), rows = [...box.querySelectorAll(":scope > .px-q:not(.is-head)")];
    rows.forEach((row, i) => { row.dataset.i ??= String(i); });
    const next = head.classList.contains("is-down") ? "is-up" : head.classList.contains("is-up") ? "" : "is-down";
    head.classList.remove("is-down", "is-up");
    if (next) head.classList.add(next);
    const by = next ? (row) => Number(row.dataset.v) * (next === "is-down" ? -1 : 1) : (row) => Number(row.dataset.i);
    rows.sort((a, b) => by(a) - by(b)).forEach((row) => box.append(row));
  }
  function sortHealth(button) {
    const cell = button.closest("th"), table = button.closest("table"), index = Number(button.dataset.pxHealth);
    const now = cell.getAttribute("aria-sort"), way = now ? (now === "descending" ? "ascending" : "descending") : index ? "descending" : "ascending";
    table.querySelectorAll("th").forEach((other) => other.removeAttribute("aria-sort"));
    cell.setAttribute("aria-sort", way);
    const value = (row) => row.dataset.v.split("|")[index], sign = way === "ascending" ? 1 : -1, list = table.tBodies[0];
    [...list.rows].sort((a, b) => sign * (index ? Number(value(a)) - Number(value(b)) : value(a).localeCompare(value(b)))).forEach((row) => list.append(row));
  }

  // ---------- The exact numbers on hover, in one small box over the page.
  let tip = null, tipFor = null;
  function hideTip() { if (tip) tip.hidden = true; tipFor = null; }
  function showTip(node) {
    if (!node) return hideTip();
    if (node === tipFor) return;
    if (!tip?.isConnected) { tip = document.createElement("div"); tip.className = "px-tip"; tip.setAttribute("role", "tooltip"); document.body.append(tip); }
    tipFor = node;
    tip.innerHTML = node.dataset.t.split("|").map((text, i) => (i ? `<div>${esc(text)}</div>` : `<b>${esc(text)}</b>`)).join("");
    tip.hidden = false;
    const box = (node.querySelector(".px-rg") || node).getBoundingClientRect();
    tip.style.setProperty("--x", `${clamp(box.left, 8, innerWidth - tip.offsetWidth - 8)}px`);
    tip.style.setProperty("--y", `${box.bottom + tip.offsetHeight + 10 > innerHeight ? box.top - tip.offsetHeight - 6 : box.bottom + 6}px`);
  }

  // Compare on the bar: the other player's three numbers beside his (card-versus.js marks everything else, and takes away
  // whatever carries its pcv-mark class).
  function markBar(root, other) {
    const theirs = headline(other);
    for (const node of root.querySelectorAll("[data-px-value]")) {
      const value = num(theirs[node.dataset.pxValue]);
      if (value != null) node.insertAdjacentHTML("beforeend", `<span class="pcv-mark px-vsnum" title="${esc(`${other.name}: ${one(value)}`)}"><i>◆</i>${one(value)}</span>`);
    }
  }

  g.PlayerStrip = {on, body, shell, wire, bar, health, fitBody, outlookChart, markBar, brief, teamColor};
})();
