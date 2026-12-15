// Pass 4 review: the Trade block tool draws a change before the server answers. Two quick adds sent two requests; the
// first answer (without the second player) was drawn before the second arrived, so the second player blinked off the
// list. Only the newest answer is drawn now; a failure of an older request does not roll back a newer change.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', 'assets-desktop.js'), 'utf8');
const start = source.indexOf('async function updateTeamBlock(');
const body = source.slice(start, source.indexOf('\nfunction refreshAssetsSurface', start));

function scope() {
  const answers = [];
  const drawn = [];
  const toasts = [];
  const payload = {team_block_player_ids: [], team_block_pick_ids: []};
  const ctx = {
    state: {data: {assetsDesktop: {payload}}, modal: {homeTool: 'block'}, dashboardTeam: 'WAS'},
    globalThis: null,
    HomeDesk: null,
    savePayload: () => ({}),
    userTeam: () => 'WAS',
    showToast: (text, bad) => toasts.push([text, bad]),
    refreshAssetsSurface: () => drawn.push(['full', [...payload.team_block_player_ids]]),
    action: (name, sent) => new Promise((resolve, reject) => answers.push({sent, resolve, reject})),
  };
  ctx.globalThis = ctx;
  ctx.HomeDesk = {refreshAssets: () => drawn.push([...payload.team_block_player_ids])};
  vm.createContext(ctx);
  vm.runInContext(body, ctx);
  return {ctx, answers, drawn, toasts, payload};
}
// The page's arrays come from another realm (vm): compare by value.
const same = (actual, expected) => assert.equal(JSON.stringify(actual), JSON.stringify(expected));
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('two quick adds: the first answer does not take the second player off the list', async () => {
  const {ctx, answers, drawn, payload} = scope();
  const one = ctx.updateTeamBlock('a');
  const two = ctx.updateTeamBlock('b');
  same(answers.map((x) => x.sent.player_ids), [['a'], ['a', 'b']]);
  same(drawn.at(-1), ['a', 'b']);
  answers[0].resolve({status: 'updated', team_block_player_ids: ['a'], team_block_pick_ids: []});
  await one; await tick();
  same(payload.team_block_player_ids, ['a', 'b']);
  assert.ok(drawn.every((list) => !(list.length === 1 && list[0] === 'a') || drawn.indexOf(list) === 0), JSON.stringify(drawn));
  answers[1].resolve({status: 'updated', team_block_player_ids: ['a', 'b'], team_block_pick_ids: []});
  await two; await tick();
  same(payload.team_block_player_ids, ['a', 'b']);
  same(drawn.at(-1), ['a', 'b']);
});

test('a refusal of the only change puts the list back and says why', async () => {
  const {ctx, answers, drawn, toasts, payload} = scope();
  const one = ctx.updateTeamBlock('a');
  answers[0].resolve({status: 'blocked', reason: 'Not on this roster.'});
  await one; await tick();
  same(payload.team_block_player_ids, []);
  same(drawn.at(-1), []);
  same(toasts, [['Not on this roster.', true]]);
});

test('an older request failing does not roll back a newer change', async () => {
  const {ctx, answers, toasts, payload} = scope();
  const one = ctx.updateTeamBlock('a');
  const two = ctx.updateTeamBlock('b');
  answers[0].reject(new Error('Busy.'));
  await one; await tick();
  same(payload.team_block_player_ids, ['a', 'b']);
  assert.equal(toasts.length, 1);
  answers[1].resolve({status: 'updated', team_block_player_ids: ['a', 'b'], team_block_pick_ids: []});
  await two; await tick();
  same(payload.team_block_player_ids, ['a', 'b']);
});
