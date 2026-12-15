// The offseason decisions. The Who-to-keep checklist page is gone (UI notes Dec 11: "this page is redundant... can be
// done from within the starting 5 and depth chart"): keep or decline a team option, send a qualifying offer (two-way or
// standard) or not, and re-sign or renounce your own free agents are made in the Roster moves line of Home's depth
// chart, with the checklist's own buttons; a rival's offer sheet (Match or Pass) is at the top of Free Agency.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const app = require('./app_source.cjs')();
const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function extract(name, kind = 'function') {
  const marker = kind === 'function' ? `function ${name}(` : `const ${name} =`;
  const start = app.indexOf(marker);
  assert.ok(start >= 0, `${name} not found`);
  const next = app.indexOf('\nfunction ', start + 1);
  const nextConst = app.indexOf('\nconst ', start + 1);
  const end = Math.min(...[next, nextConst].filter((i) => i > start));
  return app.slice(start, end);
}

function context() {
  const ctx = {
    state: {home: {save: {current_date: '2027-06-20'}}, data: {freeagency: {cap_ledger: {current: {holds: [{player_id: 'd', renounce: {loses: 'his Bird rights'}}]}}}}},
    escapeHtml: (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    escapeAttr: (value) => String(value ?? '').replace(/"/g, '&quot;'),
    money: (value) => `$${Number(value).toFixed(1)}M`,
    signedMoney: (value) => `${Number(value) < 0 ? '-' : '+'}$${Math.abs(Number(value)).toFixed(1)}M`,
    rowLabel: (value) => String(value || ''),
    signingsOpen: () => true,
  };
  vm.createContext(ctx);
  const names = ['shortDate', 'shortSeasonLabel', 'offseasonItemStatus', 'offseasonItemMoney', 'offseasonItemActions', 'offerSheetDecisionMarkup'];
  vm.runInContext(`${extract('OFFSEASON_ITEM_LABELS', 'const')}\n${names.map((n) => extract(n)).join('\n')}`, ctx);
  return ctx;
}

const items = {
  option: {kind: 'team_option', player_id: 'a', name: 'Option Guy', deadline: '2027-06-29', salary_millions: 9.5, status: 'pending', season: '2027-28'},
  qo: {kind: 'qualifying_offer', player_id: 'b', name: 'Young Wing', deadline: '2027-06-29', amount_millions: 7.2, max_qo_millions: 43.0, status: 'pending'},
  twoWay: {kind: 'two_way_qualifying_offer', player_id: 'e', name: 'Two Way', deadline: '2027-06-29', status: 'pending'},
  own: {kind: 'own_free_agent', player_id: 'd', name: 'Own Guy', deadline: '2027-06-30', status: 'free_agent', bird_level: 'full', hold_millions: 18.0},
};

test('each decision gets its buttons: keep or decline, send an offer or not, negotiate or renounce', () => {
  const ctx = context();
  assert.match(ctx.offseasonItemActions(items.option, true), /data-offseason-option="exercise" data-player-id="a">Keep him[\s\S]*data-offseason-option="decline"/);
  const qo = ctx.offseasonItemActions(items.qo, true);
  assert.match(qo, /data-offseason-qo="tender" data-player-id="b">Send offer/);
  assert.match(qo, /data-offseason-qo="maximum"/);
  assert.match(qo, /data-offseason-qo="none"/);
  assert.match(ctx.offseasonItemActions({...items.qo, status: 'tendered'}, true), /data-offseason-qo="withdraw"/);
  assert.match(ctx.offseasonItemActions(items.twoWay, true), /data-offseason-twqo="tender"[\s\S]*data-offseason-twqo="none"/);
  const own = ctx.offseasonItemActions(items.own, true);
  assert.match(own, /data-offseason-negotiate="d"/);
  assert.match(own, /data-fa-renounce="d" title="his Bird rights"/);
  assert.equal(ctx.offseasonItemActions(items.option, false), '', 'nothing to press while the game is loading');
  // The figure beside each: the option year's salary, the offer and its maximum, the cap hold.
  assert.match(ctx.offseasonItemMoney(items.option), /\$9\.5M<small>for 27-28<\/small>/);
  assert.match(ctx.offseasonItemMoney(items.qo), /\$7\.2M<small>max \$43\.0M<\/small>/);
  assert.match(ctx.offseasonItemMoney(items.own), /\$18\.0M<small>cap hold<\/small>/);
  assert.equal(ctx.offseasonItemStatus({status: 'tendered'}), 'Offer sent');
});

test('the depth chart carries the decisions: in the Roster moves line, and a group for players off the roster', () => {
  const depth = read('home-depth.js');
  assert.match(depth, /const DECISION_KINDS = \["team_option", "rookie_option", "qualifying_offer", "two_way_qualifying_offer", "own_free_agent"\];/);
  assert.match(depth, /state\.data\.freeagency\?\.offseason_checklist\?\.items/);
  assert.match(depth, /const movesOpen = \(\) => cutdownOpen\(\) \|\| openDecisions\(\)\.length > 0;/);
  assert.match(depth, /offseasonItemActions\(item, true\)/, 'the checklist\'s own buttons');
  assert.match(depth, /<details class="depth-two depth-decisions"/);
  assert.match(depth, /Your free agents<b>\$\{list\.length\}<\/b>/);
  // Roster moves is ticked once a phase while decisions wait, so they are in view.
  assert.match(depth, /if \(!current\(\)\.includes\("moves"\)\) state\.depthViews = \[\.\.\.current\(\), "moves"\];/);
  // A player with nothing to decide gets no line when only the decisions open it.
  assert.match(depth, /if \(!cutdownOpen\(\)\) return decided;/);
  // Each button runs the same decision the page ran.
  for (const call of ['decideOffseasonOption(id, d.offseasonOption === "exercise")', 'decideQualifyingOffer(id, d.offseasonQo)',
    'decideTwoWayQualifyingOffer(id, d.offseasonTwqo === "tender")', 'openFreeAgentNegotiation(id)', 'renounceCapHold(id)']) {
    assert.ok(depth.includes(call), call);
  }
  assert.match(app, /async function decideTwoWayQualifyingOffer\(playerId, tender\) \{/);
  // The to-do list points at Roster moves for the decisions and at Free Agency for an offer sheet.
  const progress = read('progress.js');
  assert.match(progress, /group\(\["team_option", "rookie_option"\], "Team options"\);/);
  assert.match(progress, /\{page: "roster-moves", find: ids\}\);\n\s*\};/);   // PASS4-1214: the row points at its players
  assert.match(progress, /add\("must", "Match or pass", plural\(sheets, "offer sheet"\), \{page: "free-agency"\}\);/);
});

// A rival's offer sheet for one of your restricted free agents: a Match or Pass countdown with the terms year by year,
// what matching does to your cap, and any hard cap it would break.
const sheet = {
  id: 'offer_sheet:2027-28:b:team_mem:2027-07-02', player_id: 'b', name: 'Young Wing', status: 'pending',
  bidder_abbrev: 'MEM', rights_abbrev: 'GSW', signed_date: '2027-07-02', match_deadline: '2027-07-03', days_left: 1,
  total_millions: 37.8, years: [{season: '2027-28', salary_millions: 12.0}, {season: '2028-29', salary_millions: 12.6},
    {season: '2029-30', salary_millions: 13.2}],
  cap_effect: [{season: '2027-28', payroll_millions: 190.0, adds_millions: 12.0, after_millions: 202.0, cap_room_after_millions: -37.3,
    tax_room_after_millions: -1.6, first_apron_room_after_millions: 7.0}],
  can_match: true, match_route: 'full Bird rights', tax_cost_millions: 2.4, hard_cap: null,
  advice: {match: true, reason: 'GSW matches: he is a regular (26 minutes).'},
  if_matched: "He stays on these salaries year by year and can't be traded for a year.", if_passed: 'He joins MEM on these terms.',
};

test('match or pass, at the top of Free Agency: countdown, terms by year, cap effect and both buttons', () => {
  const html = context().offerSheetDecisionMarkup({offer_sheets: {for_you: [sheet], yours: [], league: [sheet]}});
  assert.match(html, /Offer sheet · MEM · signed Jul 2/);
  assert.match(html, /1 day left<\/strong><small>by the end of Jul 3/);
  assert.match(html, /\$12\.0M[\s\S]*\$12\.6M/);
  assert.match(html, /\$202\.0M/, 'payroll if matched');
  assert.match(html, /Paid with <strong>full Bird rights<\/strong>\. No hard cap this season\./);
  assert.match(html, /About \$2\.4M more this season if you match/);
  assert.match(html, /data-offer-sheet-match="offer_sheet:2027-28:b:team_mem:2027-07-02"/);
  assert.match(html, /data-offer-sheet-pass=/);
  assert.match(html, /Assistant GM<\/dt><dd>GSW matches/);
  assert.equal(context().offerSheetDecisionMarkup({offer_sheets: {for_you: []}}), '');
  assert.match(read('app-free-agency.js'), /<\/header>\n\s*\$\{offerSheetDecisionMarkup\(room\)\}/);
  assert.match(app, /panel\.querySelectorAll\("\[data-offer-sheet-match\]"\)\.forEach\(\(button\) => button\.addEventListener\("click", \(\) => decideOfferSheet\(button\.dataset\.offerSheetMatch \|\| "", true\)\)\);/);
});

test('a hard cap that blocks the match disables Match and says why', () => {
  const blocked = {...sheet, can_match: false, match_route: null, days_left: 0,
    match_blocked: 'GSW is hard-capped at the first apron ($216.3M) after using the full mid-level exception.'};
  const html = context().offerSheetDecisionMarkup({offer_sheets: {for_you: [blocked], yours: [], league: []}});
  assert.match(html, /Decide today/);
  assert.match(html, /You can't match:<\/strong> GSW is hard-capped at the first apron/);
  assert.match(html, /data-offer-sheet-match="[^"]+" disabled/);
});

test('the checklist page and its window are gone; old links land on the depth chart or Free Agency', () => {
  assert.doesNotMatch(app, /function offseasonChecklistPanel\(|function wireOffseasonChecklist\(/);
  assert.doesNotMatch(app, /phase-free_agency-checklist/);
  assert.match(app, /window\.CardPages\?\.go\?\.\("roster-moves"\);/, 'a message about options opens Roster moves');
  assert.match(app, /window\.CardPages\?\.go\?\.\("free-agency"\);/, 'an offer sheet opens Free Agency');
});
