// UI notes of 2026-12-11 (third batch): an Injury risk box on the depth chart, and contract talks with a free agent
// (the other offers on the table, his header, the key dates, and a salary box that reaches the legal maximum).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function functionSource(source, name, next) {
  const start = source.indexOf(`function ${name}(`);
  const end = source.indexOf(next, start + 1);
  assert.ok(start >= 0 && end > start, `${name} is in the source`);
  return source.slice(start, end);
}

const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (value) => escapeHtml(value).replace(/"/g, '&quot;');

test('the depth chart has an Injury risk box: games lost, against a typical player, and the part most at risk', () => {
  const depth = read('home-depth.js');
  assert.match(depth, /\["outlook", "Outlook"\], \["injury", "Injury risk"\], \["moves", "Roster moves"\]/);
  assert.match(depth, /line\("injury", "Risk", injuryRiskLine\(row\)\)/);
  assert.match(depth, /action\("team_injury_risk", \{\.\.\.savePayload\(\), player_ids: missing\}\)/);
  assert.match(depth, /if \(adding && view === "injury"\) fillInjuryRisk\(\);/, 'asked for when ticked');
  const ctx = {escapeAttr, esc: escapeHtml, forecastKey: () => 'k',
    injuryRisk: {key: 'k', players: {
      a: {games: 32.4, typical: 23.3, part: 'Knee', part_relative: 1.6, current: null},
      b: {games: 12.0, typical: 23.3, part: 'Ankle', part_relative: 0.5, current: 'Sprained ankle'},
      c: {games: 24.0, typical: 23.3, part: 'Back', part_relative: 1.0, current: null},
      d: null}}};
  vm.createContext(ctx);
  vm.runInContext(functionSource(depth, 'injuryRiskLine', '  function fillInjuryRisk('), ctx);
  const high = ctx.injuryRiskLine({id: 'a'});
  assert.match(high, /<small>Games lost<\/small><b style="color:rgb\(255, 170, 120\)">32<\/b>/, 'well above typical is warm');
  assert.match(high, /<small>Vs typical<\/small><b style="color:rgb\(255, 170, 120\)">\+9<\/b>/);
  assert.match(high, /title="A typical rotation player loses 23 games a season"/);
  assert.match(high, /<small>Most at risk<\/small><b>Knee<\/b>/);
  assert.doesNotMatch(high, /Out now/);
  const low = ctx.injuryRiskLine({id: 'b'});
  assert.match(low, /<b style="color:rgb\(191, 229, 140\)">12<\/b>/, 'well below typical is green');
  assert.match(low, /−11/);
  assert.match(low, /<small>Out now<\/small><b>Sprained ankle<\/b>/);
  assert.doesNotMatch(ctx.injuryRiskLine({id: 'c'}), /style="color/, 'near typical keeps the plain colour');
  assert.equal(ctx.injuryRiskLine({id: 'd'}), '<small>—</small>', 'no body map: a dash');
  assert.equal(ctx.injuryRiskLine({id: 'e'}), '<small>…</small>', 'still loading');
  const css = read('home-depth.css');
  assert.match(css, /\.depth\[data-depth-views~="injury"\] \.depth-line\[data-depth-show="injury"\],/);
  // Shipped with its own cache tag (moved on since: pass 2's rotation plans).
  assert.match(read('index.html'), /home-depth\.js\?v=(?!notes)[\w-]+/);
});

function loadTalks() {
  const sandbox = {location: {search: ''}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('contract-talks.js'), sandbox);
  return sandbox.ContractTalks;
}

// Phase 2 (pass 4): the list became the "Other offers" / "Other teams" meter at the foot of the left column: the
// strongest one, how many more, and each one in its hover. Before the market opens (your own free agent in June) it
// says when other teams may bid instead of listing the teams he would fit.
test('contract talks: the other teams\' offers are named as offers, rated without dollars, or "None yet"', () => {
  const talks = loadTalks();
  const logo = () => '';
  const market = talks.othersMeter({kind: 'free_agent', rivals: [{team: 'NYK', interest: 1}, {team: 'BOS', interest: 3}]}, logo);
  assert.match(market, /<span class="cx-mlabel">Other offers<\/span>/);
  assert.match(market, /<b>BOS<\/b><span>Strong<\/span><span>\+1<\/span>/, 'the strongest offer first');
  assert.match(market, /title="BOS: Strong, NYK: Low"/, 'an offer well short of what he would take today reads Low');
  assert.doesNotMatch(market, /Watching|\$/, 'no "Watching" for a real offer, and no dollars');
  assert.match(talks.othersMeter({kind: 'free_agent', rivals: [], brief: {suitors: [{team: 'MIA', interest: 2}]}}, logo),
    /Other offers<\/span><span class="cx-mval"><span class="cx-mnone">None yet<\/span>/, 'on the market a team that only fits him is not an offer');
  assert.match(talks.othersMeter({kind: 're_signing', calendar: [{label: 'Jun 30 market opens', at: 100, tone: 'info'}], brief: {suitors: [{team: 'MIA', interest: 1}]}}, logo),
    /Other teams<\/span><span class="cx-mval"><span>Bid from Jun 30<\/span>/);
  // An extension: the teams he would fit, rated in words.
  assert.match(talks.othersMeter({kind: 'extension', brief: {suitors: [{team: 'MIA', interest: 1}]}}, logo), /<b>MIA<\/b><span>Watching<\/span>/);
});
// Phase 2: Key dates are always the small table (the strip is gone), shown before talks start.
test('contract talks: key dates are a small table', () => {
  const talks = loadTalks();
  const two = talks.calendarTable([{label: 'Jun 30', at: 0, tone: 'today'}, {label: 'Jul 4 last market day', at: 100, tone: 'due'}]);
  assert.match(two, /<div class="ct-date-table" role="table" aria-label="Dates">/);
  assert.match(two, /<div class="ct-date-row is-today" role="row"><b role="cell">Jun 30<\/b><span role="cell">Today<\/span><\/div><div class="ct-date-row is-due" role="row"><b role="cell">Jul 4<\/b><span role="cell">Last market day<\/span><\/div>/);
  assert.doesNotMatch(read('contract-talks.js'), /class="ct-cal-dot/, 'no strip is drawn');
});
test('contract talks: the salary reaches the most you may pay, even with no asking range today', () => {
  const talks = loadTalks();
  const max = {rising: {1: 23.6, 2: 23.6}, flat: {1: 23.6, 2: 23.6}};
  // Ryan Kalkbrenner in the note: "won't choose today", no range, last deal $2.5M, $23.6M of room. It stopped at $3.2M.
  const none = talks.domain({range: {low: null, high: null}, brief: {byYears: [{years: 1, state: 'not_today', low: null}]}, player: {salary: 2.5}, maxAavByPath: max});
  assert.equal(none.hi, 23.6);
  assert.equal(none.top, 23.6);
  assert.ok(none.lo <= 2.5);
  // A range within reach of the maximum: the scale runs to it, so the band shows how far the maximum is.
  const near = talks.domain({range: {low: 10, high: 14}, brief: {byYears: []}, maxAavByPath: max});
  assert.equal(near.hi, 23.6);
  // Far below it (a minimum player with a big cap room): the scale stays on his range; the box still takes the maximum.
  const far = talks.domain({range: {low: 1.8, high: 2.4}, brief: {byYears: []}, maxAavByPath: {rising: {1: 60}}});
  assert.ok(Math.abs(far.hi - 2.4 * 1.06) < 1e-9);
  assert.equal(far.top, 60);
  assert.match(read('contract-talks.js'), /max="\$\{Math\.max\(dom\.hi, dom\.top \?\? 0\)\.toFixed\(1\)\}"/);
  // Without the server's maximum the scale is as before.
  const old = talks.domain({range: {low: 10, high: 14}, brief: {byYears: []}});
  assert.ok(Math.abs(old.hi - 14 * 1.06) < 1e-9);
});

test('a free agent\'s header says "Free agent", not the deal that ended', () => {
  const card = read('app-player-card.js');
  assert.match(card, /const contract = detail\.free_agent \? row\("Contract", "Free agent"\)/);
  for (const [file, tag] of [['contract-talks.js', /contract-talks\.js\?v=[\w-]+"/], ['contract-talks.css', /contract-talks\.css\?v=[\w-]+"/], ['app-player-card.js', /app-player-card\.js\?v=[\w-]+"/]]) {
    assert.match(read('index.html'), tag, file);
  }
});
