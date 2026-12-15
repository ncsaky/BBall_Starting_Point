/* app-format.js: number, grade, percentage and date helpers. Split out of app.js (2026-11-30); loads after it, in index.html order. */
function html(value) {
  return { __html: String(value || "") };
}

function gradeNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "";
  return html(`<span class="grade-cell grade-${gradeClass(num)}"><span class="grade-dot"></span>${num.toFixed(1)}</span>`);
}

function plainNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const cls = n >= 70 ? "grade-good" : n < 50 ? "grade-bad" : "grade-neutral";
  return `<span class="summary-rating ${cls}">${n.toFixed(1)}</span>`;
}

function tieredRating(value, key, thresholds = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const boundary = thresholds?.[key] || {};
  const lower = Number(boundary.lower);
  const suppliedMiddle = Number(boundary.middle);
  const upper = Number(boundary.upper);
  // Older in-memory server responses only carried lower/upper tertiles. Keep
  // all four semantic colors available until the refreshed quartile payload
  // arrives; this fallback never changes an engine rating.
  const middle = Number.isFinite(suppliedMiddle)
    ? suppliedMiddle
    : Number.isFinite(lower) && Number.isFinite(upper)
      ? lower + ((upper - lower) / 2)
      : Number.NaN;
  const tier = Number.isFinite(upper) && number >= upper
    ? "legendary"
    : Number.isFinite(middle) && number >= middle
      ? "high"
      : Number.isFinite(lower) && number >= lower
        ? "mid"
        : "low";
  return `<span class="summary-rating rating-tier-${tier}">${number.toFixed(1)}</span>`;
}

function gradeClass(value, high = 70, low = 50) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "neutral";
  if (num >= high) return "good";
  if (num <= low) return "bad";
  return "neutral";
}

function contractSeasons(rows) {
  // The contract season counted today (Pass 4): from June 17 the next one, while the season label waits for October.
  const active = String(state.home?.save?.contract_season || state.home?.save?.season || "");
  const start = Number(active.split("-")[0]);
  if (Number.isFinite(start) && start > 1900) {
    return Array.from({ length: 4 }, (_, offset) => `${start + offset}-${String(start + offset + 1).slice(-2)}`);
  }
  const seasons = new Set();
  for (const row of rows || []) {
    for (const season of Object.keys(row.salary_by_year || {})) seasons.add(season);
  }
  return [...seasons].sort().slice(-4);
}

function pct(numerator, denominator) {
  const den = Number(denominator || 0);
  if (!den) return ".000";
  return (Number(numerator || 0) / den).toFixed(3).replace(/^0/, "");
}

function winPct(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "";
  return num.toFixed(3).replace(/^0/, "");
}

function signedNumber(value, digits = 1) {
  const num = Number(value || 0);
  return `${num >= 0 ? "+" : ""}${num.toFixed(digits)}`;
}

// PLAYERS-AS-PEOPLE slice 6: how players see a team as a place to play (team_place.summary): the word, and on hover
// the three parts that make it and the latest thing that moved it.
function teamPlaceTitle(place) {
  if (!place) return "";
  const parts = `Winning ${signedNumber(place.winning)} · Young players' growth ${signedNumber(place.development)} · How it treats players ${signedNumber(place.conduct)}`;
  const latest = (place.recent || [])[0];
  return `How players see the team as a place to play (${place.value} of 100; free agents, agents and its own players read it). ${parts}.${latest ? ` Latest: ${latest.why} (${signedNumber(latest.delta)}).` : ""}`;
}

function teamPlaceTone(place) {
  const word = place?.word || "";
  return word === "Players' choice" || word === "Good" ? "good" : word === "Wary" || word === "Avoided" ? "over" : "";
}

// A small five-step meter for the place-to-play word (UI notes Dec 10: "an icon for the place to play"): one lit step
// for "Avoided" up to five for "Players' choice", in the word's colour.
const TEAM_PLACE_STEPS = ["Avoided", "Wary", "Neutral", "Good", "Players' choice"];
function teamPlaceMeter(place) {
  const lit = TEAM_PLACE_STEPS.indexOf(place?.word || "") + 1;
  if (!lit) return "";
  return `<span class="place-meter is-${teamPlaceTone(place) || "even"}" aria-hidden="true">${TEAM_PLACE_STEPS.map((_, index) => `<b${index < lit ? ' class="is-on"' : ""}></b>`).join("")}</span>`;
}

function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function compactPos(value) {
  return String(value || "").toUpperCase().replace("POSITION_", "").split(/[\/,\-\s]/)[0] || "";
}

function isPlayerInjured(health) {
  if (!health) return false;
  const status = String(health.status || "").toLowerCase();
  const label = String(health.label || "").toLowerCase();
  return Boolean(status && !["ok", "healthy", "active"].includes(status)) || Boolean(label && !["ok", "healthy"].includes(label));
}

function resultForTeam(game, team) {
  const home = game.home || game.home_team;
  const away = game.away || game.away_team;
  const homeScore = Number(game.home_score ?? game.home_points);
  const awayScore = Number(game.away_score ?? game.away_points);
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return "";
  const teamScore = home === team ? homeScore : away === team ? awayScore : null;
  const oppScore = home === team ? awayScore : away === team ? homeScore : null;
  if (teamScore === null || oppScore === null) return "";
  return teamScore > oppScore ? "W" : "L";
}

function monthEndDate(firstDate) {
  const [year, month] = String(firstDate || "").slice(0, 7).split("-").map(Number);
  if (!year || !month) return firstDate;
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function addMonths(month, delta) {
  const [year, mon] = String(month || "").split("-").map(Number);
  if (!year || !mon) return month;
  const date = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

function monthCalendarCells(month) {
  const [year, mon] = String(month || "").split("-").map(Number);
  if (!year || !mon) return [];
  const first = new Date(Date.UTC(year, mon - 1, 1));
  const startOffset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push({ date: "" });
  for (let day = 1; day <= days; day++) cells.push({ date: `${year}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}` });
  while (cells.length % 7) cells.push({ date: "" });
  return cells;
}

