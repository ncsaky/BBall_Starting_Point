// TRADE-ANYTHING-ELSE (docs/agents/tasks/trade-anything-else.md): found trades get "Anything else?", a team's plain
// "no" stays on its card, and offers that break a rule sit apart under the team's words with each rule named and only
// "Open in builder" (never an accept).
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const source = require('./app_source.cjs')();
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

function fixture(state = {}) {
  const scope = {
    state: {tradeSearchCompleted: true, tradeTab: 'finder', data: {}, ...state},
    escapeHtml: escape, escapeAttr: escape, teamLabel: value => String(value).replace('team_', '').toUpperCase(),
    userTeam: () => 'WAS', teamLogoSrc: () => '', money: value => `$${value}M`, shortSeasonLabel: s => s,
    playerHeadshotMarkup: () => '', playerNameWithInjuryMarkup: (asset, name) => escape(name), rowLabel: v => v,
    textValue: v => v, draftAssetGlyph: () => '', tradeSegmentedValueBoard: () => '', tradeEvaluationPanel: () => '',
  };
  vm.createContext(scope);
  vm.runInContext(source.slice(source.indexOf('function tradeResultCards('), source.indexOf('function tradeOfferSide(')), scope);
  return scope;
}

const deal = (id, theirs) => ({
  proposal: {id, from_team_id: 'team_was', to_team_id: 'team_nop', from_assets: [{kind: 'player', id: 'p1', name: 'Bilal Coulibaly'}],
             to_assets: theirs},
  legality: {status: 'legal', issues: []}, evaluations: [],
});

test('a found two-team trade offers "Anything else?" and keeps the team\'s plain no on its card', () => {
  const s = fixture({tradeFinderNoElse: {o1: "NOP doesn't have anything else that works for them at that value."}});
  const markup = s.tradeResultCards([deal('o1', [{kind: 'player', id: 'h1', name: 'Herbert Jones'}])]);
  assert.match(markup, /data-finder-else="0"[^>]*>Anything else\?/);
  assert.match(markup, /data-inspect-finder="0"/);
  assert.match(markup, /NOP doesn&#39;t have anything else|NOP doesn't have anything else/);
});

test('an answer is marked as their other offer; three-team deals and wanted players get no ask', () => {
  const s = fixture();
  const other = {...deal('o2', [{kind: 'player', id: 's1', name: 'Saddiq Bey'}]), anything_else: {rule: {ids: ['h1']}}};
  assert.match(s.tradeResultCards([other]), /Option 1 · their other offer/);
  const multi = deal('o3', []);
  multi.proposal.transfers = [{from_team_id: 'team_was', to_team_id: 'team_nop', assets: []}];
  assert.doesNotMatch(s.tradeResultCards([multi]), /data-finder-else/);
  const buying = fixture({tradeFinderTargetTeam: 'NOP'});
  assert.doesNotMatch(buying.tradeResultCards([deal('o4', [])]), /data-finder-else/);
});

test('near-legal offers are apart, name each rule, and only open in the builder', () => {
  const nearLegal = {...deal('n1', [{kind: 'player', id: 'g1', name: 'Paul George'}]),
    legality: {status: 'illegal', issues: ['WAS incoming salary exceeds practical matching tolerance.']},
    near_legal: {team: 'BKN', rules: [{kind: 'salary', text: "Salaries don't match: you would take in too much salary."}]}};
  const s = fixture({tradeNearLegal: [nearLegal]});
  const markup = s.tradeResultCards([deal('o1', [])]);
  const apart = markup.slice(markup.indexOf('tr-near-legal'));
  assert.ok(markup.indexOf('data-inspect-finder="0"') < markup.indexOf('tr-near-legal'), 'legal offers come first');
  assert.match(apart, /We'd do these if you can make them legal/);
  assert.match(apart, /Salaries don(&#39;|')t match: you would take in too much salary\./);
  assert.match(apart, /data-inspect-near="0"[^>]*>Open in builder/);
  assert.doesNotMatch(apart, /data-offer-accept|data-finder-else|data-inspect-finder/);
  // With no legal offer the empty note shows, and the near-legal ones still do.
  assert.match(s.tradeResultCards([]), /No matching offers[\s\S]*tr-near-legal/);
  // Before a search nothing near-legal shows.
  assert.doesNotMatch(fixture({tradeSearchCompleted: false, tradeNearLegal: [nearLegal]}).tradeResultCards([]), /tr-near-legal/);
});

test('the picker lists the pieces coming to you as toggles, with the ask off until one is picked', () => {
  const s = fixture();
  const markup = s.unwantedPickerMarkup([{kind: 'player', id: 'h1', name: 'Herbert Jones', position: 'SF', age: 29},
                                         {kind: 'pick', id: 'k1', label: '2028 R2 NOP', season: '2028', round: 2, original_team_abbrev: 'NOP'}]);
  assert.match(markup, /data-unwanted-id="h1"[^>]*aria-pressed="false"/);
  assert.match(markup, /data-unwanted-id="k1"/);
  assert.match(markup, /2028 R2 NOP/);
  assert.match(markup, /data-unwanted-ask disabled>Ask for something else/);
});
