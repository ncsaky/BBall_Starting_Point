// ANYTHING-ELSE-EVERYWHERE (docs/agents/tasks/anything-else-everywhere.md): "Anything else?" when you buy (you rule
// out pieces of yours) and on three-team deals (one team's part at a time), in the Trade Finder and in trade talks.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = require('./app_source.cjs')();
const talksSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', 'trade-talks.js'), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));  // arrays made inside the page context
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

const player = (id, name) => ({kind: 'player', id, name});
const twoTeam = (id, yours, theirs) => ({
  proposal: {id, from_team_id: 'team_was', to_team_id: 'team_nop', from_assets: yours, to_assets: theirs},
  legality: {status: 'legal', issues: []}, evaluations: [],
});
const threeTeam = (id) => ({
  proposal: {id, transfers: [
    {from_team_id: 'team_was', to_team_id: 'team_nop', assets: [player('p1', 'Bilal Coulibaly')]},
    {from_team_id: 'team_nop', to_team_id: 'team_was', assets: [player('h1', 'Herbert Jones'), {kind: 'pick', id: 'k1', label: '2028 R2 NOP', season: '2028', round: 2}]},
    {from_team_id: 'team_atl', to_team_id: 'team_was', assets: [player('a1', 'Kobe Bufkin')]},
    {from_team_id: 'team_was', to_team_id: 'team_atl', assets: [player('w2', 'Tre Mann')]},
    {from_team_id: 'team_nop', to_team_id: 'team_atl', assets: [player('n9', 'Jordan Hawkins')]},
  ]},
  legality: {status: 'legal', issues: []}, evaluations: [],
});

test('buying, the Finder asks for another package of yours, never about the player you want', () => {
  const s = fixture({tradeFinderTargetTeam: 'NOP', selectedTo: [{kind: 'player', id: 'h1'}]});
  const markup = s.tradeResultCards([twoTeam('o1', [player('p1', 'Bilal Coulibaly'), player('p2', 'Tre Mann')], [player('h1', 'Herbert Jones')])]);
  assert.match(markup, /data-finder-else="0"[^>]*title="Say what of yours you&#39;d rather keep|data-finder-else="0"[^>]*title="Say what of yours you'd rather keep/);
  const groups = s.finderElseGroups(twoTeam('o1', [player('p1', 'Bilal Coulibaly')], [player('h1', 'Herbert Jones')]).proposal);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].label, 'Rather keep');
  assert.deepEqual(plain(groups[0].assets.map(a => a.id)), ['p1']);
  // Selling, it is the team's side, as before.
  const selling = fixture({selectedFrom: [{kind: 'player', id: 'p1'}]});
  const theirs = selling.finderElseGroups(twoTeam('o1', [player('p1', 'Bilal Coulibaly')], [player('h1', 'Herbert Jones')]).proposal);
  assert.equal(theirs[0].label, 'Not interested in');
  assert.deepEqual(plain(theirs[0].assets.map(a => a.id)), ['h1']);
});

test('a three-team deal offers each other team\'s part that touches you, the searched player left out', () => {
  const s = fixture({selectedFrom: [{kind: 'player', id: 'p1'}]});
  assert.match(s.tradeResultCards([threeTeam('m1')]), /data-finder-else="0"/);
  const groups = s.finderElseGroups(threeTeam('m1').proposal);
  assert.deepEqual(plain(groups.map(g => [g.label, g.team, g.part, g.assets.map(a => a.id).join(',')])), [
    ['Not interested in', 'from NOP', 'team_nop>team_was', 'h1,k1'],
    ['Not interested in', 'from ATL', 'team_atl>team_was', 'a1'],
    ['Rather keep', 'going to ATL', 'team_was>team_atl', 'w2'],
  ]);  // Coulibaly (searched) and NOP's player going to ATL are not yours to ask about
  const markup = s.unwantedPickerMarkup(groups);
  assert.match(markup, /Not interested in <span class="tr-unwanted-team">· from NOP<\/span>/);
  assert.match(markup, /Rather keep <span class="tr-unwanted-team">· going to ATL<\/span>/);
  assert.match(markup, /data-unwanted-id="a1" data-unwanted-part="team_atl&gt;team_was"/);
  assert.match(markup, /data-unwanted-ask disabled>Ask for something else/);
  // A plain list still makes one group, as the first version did.
  assert.match(s.unwantedPickerMarkup([player('h1', 'Herbert Jones')]), /<p class="tr-unwanted-label">Not interested in<\/p>/);
});

function fakePicker(parts) {
  const chips = parts.map(([id, part]) => {
    const classes = new Set();
    const chip = {dataset: {unwantedId: id, unwantedPart: part}, attrs: {}, handlers: {},
      classList: {toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), has: name => classes.has(name)},
      setAttribute(name, value) { this.attrs[name] = value; },
      addEventListener(name, fn) { this.handlers[name] = fn; }};
    return chip;
  });
  const ask = {disabled: true, handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; }};
  const cancel = {handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; }};
  return {chips, ask, root: {querySelector: sel => (sel === '[data-unwanted-ask]' ? ask : sel === '[data-unwanted-cancel]' ? cancel : null),
                             querySelectorAll: () => chips}};
}

test('the picker keeps to one team\'s part: a piece of another part starts over', () => {
  const s = fixture();
  const {chips, ask, root} = fakePicker([['h1', 'nop>was'], ['k1', 'nop>was'], ['a1', 'atl>was']]);
  let asked = null;
  s.wireUnwantedPicker(root, ids => { asked = ids; }, () => {});
  chips[0].handlers.click();
  chips[1].handlers.click();
  assert.equal(ask.disabled, false);
  chips[2].handlers.click();  // another team's part
  assert.deepEqual(chips.map(c => String(c.attrs['aria-pressed'])), ['false', 'false', 'true']);
  ask.handlers.click();
  assert.deepEqual(plain(asked), ['a1']);
  chips[2].handlers.click();
  assert.equal(ask.disabled, true);
});

function loadTalks() {
  const app = fixture();
  const context = {
    console, state: {currentSave: 's1', data: {}}, els: {}, document: {querySelectorAll: () => []},
    escapeHtml: escape, teamLogoSrc: () => '', tradeReceipts: () => [], incomingOfferPackage: () => '',
    tradeCandidateInsights: () => '', userTeam: () => 'WAS', teamLabel: app.teamLabel,
    unwantedGroups: app.unwantedGroups, unwantedPickerMarkup: app.unwantedPickerMarkup, tradePickText: app.tradePickText,
    playerHeadshotMarkup: () => '', escapeAttr: escape,
    wireUnwantedPicker: (picker, onAsk) => { context.wired = onAsk; },
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(talksSource, context);
  return context;
}

function fakeCard() {
  const main = {attrs: {}, setAttribute(name, value) { this.attrs[name] = value; }, removeAttribute() {}};
  const card = {dataset: {talkIndex: '0'}, inserted: '', picker: null,
    querySelector(sel) { return sel === '.tt-main' ? main : sel === '.tr-unwanted' ? this.picker : null; },
    insertAdjacentHTML(where, html) { this.inserted += html; this.picker = {querySelectorAll: () => []}; }};
  const button = {handlers: {}, closest: () => card, addEventListener(name, fn) { this.handlers[name] = fn; }};
  return {card, main, button};
}

const sellTalk = {proposal: {id: 'o1'}, talk: {
  kind: 'sell', stage: 'offer', partner_abbrev: 'NOP', partner_id: 'team_nop', subject_id: 'h1', chosen: 'h1',
  thread: [{who: 'them', text: "For Herbert Jones we'd want Bilal Coulibaly and Tre Mann."}],
  moves: ['accept', 'ask_more', 'anything_else', 'not_available', 'walk_away', 'make_offer'],
  current: {proposal: {id: 'x', from_team_id: 'team_was', to_team_id: 'team_nop',
                       from_assets: [player('p1', 'Bilal Coulibaly'), player('p2', 'Tre Mann')], to_assets: [player('h1', 'Herbert Jones')]},
            legality: {status: 'legal'}}}};

test('buying in talks: the ask names your pieces, and the picker lists only yours', () => {
  const ctx = loadTalks();
  const html = ctx.TradeTalks.cardMarkup(sellTalk, 0);
  assert.match(html, /data-talk-else title="Say what of yours you&#39;d rather keep|data-talk-else title="Say what of yours you'd rather keep/);
  const {card, main, button} = fakeCard();
  ctx.TradeTalks.wire({querySelectorAll: sel => (sel.includes('data-talk-else') ? [button] : [])}, [sellTalk]);
  button.handlers.click();
  assert.equal(main.attrs.hidden, '');
  assert.match(card.inserted, /Rather keep/);
  assert.match(card.inserted, /data-unwanted-id="p1"/);
  assert.match(card.inserted, /data-unwanted-id="p2"/);
  assert.doesNotMatch(card.inserted, /data-unwanted-id="h1"/);
});

test('three-team talks: grouped by team, the player the deal is about left out', () => {
  const ctx = loadTalks();
  const multi = {proposal: {id: 'm1'}, talk: {
    kind: 'multi', stage: 'offer', partner_abbrev: 'NOP', partner_id: 'team_nop', subject_id: 'h1', chosen: 'h1',
    thread: [{who: 'them', text: "You'd get Herbert Jones and Kobe Bufkin and send Tre Mann."}],
    moves: ['accept', 'ask_more', 'anything_else', 'walk_away'], current: threeTeam('m1')}};
  const html = ctx.TradeTalks.cardMarkup(multi, 0);
  assert.match(html, /data-talk-else title="Pick pieces of one team&#39;s part|data-talk-else title="Pick pieces of one team's part/);
  const {card, button} = fakeCard();
  ctx.TradeTalks.wire({querySelectorAll: sel => (sel.includes('data-talk-else') ? [button] : [])}, [multi]);
  button.handlers.click();
  assert.match(card.inserted, /· from NOP/);
  assert.match(card.inserted, /· from ATL/);
  assert.match(card.inserted, /· going to ATL/);
  assert.doesNotMatch(card.inserted, /data-unwanted-id="h1"/);
  assert.match(card.inserted, /data-unwanted-id="k1"/);
});
