// The Trade Room's Block and Wants tabs (trade-desk-lists.js; Dec 24): the two older windows in the room's look. They
// draw, and leave what may be saved to the server and team-wants.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const lists = read('trade-desk-lists.js');
const user = () => ({team: 'MIN', assets: [], team_block_player_ids: ['p1'], team_block_pick_ids: ['k1'], league_block: []});

function load(state, more = {}) {
  const context = {state: {data: {}, ...state}, console, setTimeout, clearTimeout, setInterval, clearInterval, performance, structuredClone,
    requestAnimationFrame: () => 1, userTeam: () => 'MIN', teamLabel: (t) => t, savePayload: () => ({save: 's'}), showToast: (text) => context.said.push(text), said: [],
    matchMedia: () => ({matches: true}), fetch: () => Promise.reject(new Error('no server')),
    document: {querySelector: () => null, addEventListener() {}, body: {classList: {contains: () => false}}}, ...more};
  context.globalThis = context;
  vm.createContext(context);
  ['trade-desk.js', 'trade-desk-deals.js', 'trade-desk-offers.js', 'trade-desk-build.js', 'trade-desk-find.js', 'trade-desk-lists.js'].forEach((name) => vm.runInContext(read(name), context));
  return context;
}
const click = (page, name, dataset = {}) => page.act(name, {dataset});
const settle = () => new Promise((done) => setTimeout(done, 5));

test('ticking a player saves the whole list at once, picks included', async () => {
  const sent = [];
  const c = load({currentSave: 's', data: {tradeUser: user()}}, {action: async (name, body) => { sent.push([name, body]); return {status: 'updated', team_block_player_ids: body.player_ids, team_block_pick_ids: body.pick_ids}; }});
  click(c.TradeDesk.D.views.block, 'block', {kind: 'player', id: 'p2'});
  assert.deepEqual([...c.state.data.tradeUser.team_block_player_ids], ['p1', 'p2'], 'shown before the answer');
  await settle();
  assert.equal(sent[0][0], 'set_team_block');
  assert.deepEqual([...sent[0][1].player_ids], ['p1', 'p2']);
  assert.deepEqual([...sent[0][1].pick_ids], ['k1']);
});

test('a refusal puts the last saved block back and says why', async () => {
  const c = load({currentSave: 's', data: {tradeUser: user()}}, {action: async () => { throw new Error('Not now.'); }});
  click(c.TradeDesk.D.views.block, 'block', {kind: 'player', id: 'p2'});
  click(c.TradeDesk.D.views.block, 'block', {kind: 'pick', id: 'k1'});
  await settle();
  assert.deepEqual([...c.state.data.tradeUser.team_block_player_ids], ['p1']);
  assert.deepEqual([...c.state.data.tradeUser.team_block_pick_ids], ['k1']);
  assert.ok(c.said.some((text) => /Not now/.test(text)));
});

test('a seventh cannot be listed', async () => {
  const full = {...user(), team_block_player_ids: ['a', 'b', 'c', 'd', 'e']}, sent = [];
  const c = load({currentSave: 's', data: {tradeUser: full}}, {action: async (...a) => { sent.push(a); return {}; }});
  click(c.TradeDesk.D.views.block, 'block', {kind: 'player', id: 'f'});
  await settle();
  assert.equal(sent.length, 0);
});

test('a want moves, and goes, through the game’s own save', async () => {
  const saved = [], entries = [{id: 'a'}, {id: 'b'}, {id: 'c'}];
  const c = load({currentSave: 's', data: {tradeUser: user()}, wantsRead: {save: 's', team: 'MIN', payload: {entries, revision: 4}}}, {saveTeamWants: async (rows, revision) => { saved.push([rows.map((r) => r.id).join(''), revision]); }});
  click(c.TradeDesk.D.views.wants, 'wmove', {i: '2', by: '-1'});
  click(c.TradeDesk.D.views.wants, 'wdrop', {i: '0'});
  assert.deepEqual(saved, [['acb', 4], ['bc', 4]]);
});

test('when the room can’t open, the older window is used', async () => {
  const c = load({currentSave: 's', data: {tradeUser: user()}});
  assert.equal(await c.TradeDesk.openList('block'), false);
  assert.match(read('home-desk.js'), /if \(await globalThis\.TradeDesk\?\.openList\?\.\(kind\)\) return;/);
});

test('nothing on the older windows was dropped', () => {
  for (const words of ['Recommended', 'Minutes', 'Use this block', 'Top of the league', 'Team page', 'Find', 'Add a want', 'Use these wants', 'Edit', 'Remove', 'Publish', 'Cancel', 'Add a condition',
    'Player profile', 'Young upside', 'Rotation help', 'Upgrade a player', 'Draft capital', 'First-round pick swap', 'From draft', 'Through draft', 'Protection', 'Quality', 'Top-4 or less', 'Unprotected only', 'Premium']) assert.ok(lists.includes(words), words);
  for (const op of ['>=', '>', '<=', '<', '=']) assert.ok(lists.includes(`["${op}", `), op);
  assert.doesNotMatch(lists, /fetch\(|callTool/);
});

test('a team’s page opened from the room covers it, and takes the keys', () => {
  assert.match(read('trade-desk-frame.css'), /body\.team-page-over #tradeDesk \{ visibility: hidden; \}/);
  assert.match(read('trade-desk.js'), /classList\.contains\("team-page-over"\)/);
});

test('every way to another tab leaves Block and Wants', () => {
  assert.equal(read('trade-pocket.js').match(/tradeListOpen = "";/g).length, 2);
  for (const name of ['trade-offer.js', 'app-trades.js', 'trade-desk.js']) assert.match(read(name), /tradeListOpen = "";/, name);
});

test('no style name of these two pages is one the rest of the room uses', () => {
  const css = read('trade-desk.css'), at = css.indexOf('/* block and wants'), end = css.indexOf('/* pocketed */', at);
  assert.ok(at > 0 && end > at);
  const names = (text) => new Set((text.replace(/\/\*[^]*?\*\//g, ' ').replace(/\{[^}]*\}/g, ' ').match(/\.[a-z][\w-]*/gi) || []));
  const rest = names(css.slice(0, at) + css.slice(end)), shared = ['.rw', '.hr', '.ros', '.rh', '.ls', '.wide', '.val', '.nm', '.sel', '.lg', '.ln', '.el', '.pk', '.pt2', '.tp', '.bx2', '.ice', '.can'];
  assert.deepEqual([...names(css.slice(at, end))].filter((name) => rest.has(name) && !shared.includes(name)), []);
});

test('a prospect’s College page has no pill toggle and no boxes, and keeps the playstyles', () => {
  const css = read('player-strip.css');
  assert.match(css, /\.px-college \.season-view-tabs > button\[aria-selected="true"\] \{ border-bottom-color: #fff !important; \}/);
  assert.match(css, /\.px-college \.prospect-outlook-grid > span \{[^}]*background: none !important; border: 0 !important;/);
  assert.match(css, /\.px-college \.pb-closest-text small \{ display: block !important;/);
  assert.doesNotMatch(css.replace(/\/\*[^]*?\*\//g, ''), /gm-card-weight-medium/, 'a weight that does not exist');
});
