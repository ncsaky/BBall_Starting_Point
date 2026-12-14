// Draft night, pass 2 (2026-12-13): slim rooms merge into the board the page holds, a second press is ignored, a later
// pick's player is never on screen before its reveal, and a single pick is on the page without waiting for Home.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const app = require('./app_source.cjs')();
const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));

function load(scope) {
  vm.createContext(scope);
  vm.runInContext(slice('function mergeDraftRoom(', '// Show the room the server just returned'), scope);
  return scope;
}

test('a slim room is laid over the board the page holds', () => {
  const board = {month_label: 'June', entries: [
    {prospect: {id: 'a'}, draft_status: 'available', fit: 7},
    {prospect: {id: 'b'}, draft_status: 'available', fit: 5},
    {prospect_id: 'c', draft_status: 'available'},
  ]};
  const scope = load({state: {data: {draft: {year: '2031', lottery: {x: 1}, draft_board: board}}}});
  const merged = scope.mergeDraftRoom({slim: true, year: '2031', state: {current_index: 2},
    drafted_prospects: [{prospect_id: 'a', selected_pick: 1, selected_team: {abbrev: 'NYK'}}, {prospect_id: 'c', selected_pick: 2, selected_team: {abbrev: 'MIL'}}]});
  assert.equal(merged.slim, undefined);
  assert.equal(merged.drafted_prospects, undefined);
  assert.deepEqual(merged.lottery, {x: 1}, 'what the slim room does not carry is kept');
  assert.equal(merged.draft_board.month_label, 'June');
  assert.deepEqual(merged.draft_board.entries.map(e => [e.draft_status, e.selected_pick || null]), [['drafted', 1], ['available', null], ['drafted', 2]]);
  assert.equal(merged.draft_board.entries[0].fit, 7, 'scouting columns survive');
  const full = {state: {}, draft_board: {entries: []}};
  assert.equal(scope.mergeDraftRoom(full), full, 'a full room is used as it is');
});

test('a second press while a pick is on its way sends nothing', async () => {
  const calls = [];
  let release;
  const scope = load({
    state: {data: {draft: {draft_board: {entries: [{prospect: {id: 'a'}}]}}}},
    savePayload: () => ({}), userTeam: () => 'WAS',
    action: (name, payload) => { calls.push([name, payload]); return new Promise(resolve => { release = () => resolve({status: 'applied', result: {applied_count: 1}, room: {state: {current_index: 1}}}); }); },
    showToast() {}, showDraftRoom: async () => {}, playDraftSimulation: async () => {},
  });
  const first = scope.draftSim('draft_sim_current');
  await scope.draftSim('draft_sim_current');
  await scope.draftSim('draft_sim_to_user');
  assert.equal(calls.length, 1, 'only the first press asked');
  assert.equal(calls[0][1].slim_room, true, 'the board is already on the page: a slim room is enough');
  release();
  await first;
  assert.equal(scope.state.draftSimPending, false);
});

test('a room with no board on the page is asked for in full', async () => {
  const calls = [];
  const scope = load({state: {data: {draft: {}}}, savePayload: () => ({}), userTeam: () => 'WAS',
    action: async (name, payload) => { calls.push(payload); return {status: 'applied', result: {applied_count: 1}, room: {state: {}}}; },
    showToast() {}, showDraftRoom: async () => {}, playDraftSimulation: async () => {}});
  await scope.draftSim('draft_sim_current');
  assert.equal(calls[0].slim_room, undefined);
});

test('a pick that is not yet revealed carries no player in any frame', () => {
  const frames = {};
  const scope = {window: {}};
  vm.createContext(scope);
  vm.runInContext(fs.readFileSync(path.join(gui, 'simulation-presentation.js'), 'utf8'), scope);
  const row = (n, team) => ({selection: {overall_pick: n}, team: {id: team}, prospect: {id: `p${n}`, name: `Player ${n}`}, explanation: `Why ${n}`});
  const room = {team: {id: 'WAS'}, state: {current_index: 3}, draft_timeline: [row(1, 'A'), row(2, 'B'), row(3, 'C'), row(4, 'D')], draft_board: {entries: []}};
  const events = [1, 2, 3].map(n => ({type: 'pick', overall_pick: n, prospect: {id: `p${n}`}, team: {id: 'x'}}));
  const frame = scope.window.GameSimulation.draftPlaybackFrame(room, events, 1);
  assert.equal(frame.draft_timeline[0].prospect.name, 'Player 1');
  for (const index of [1, 2, 3]) assert.equal(frame.draft_timeline[index].prospect, undefined, `row ${index + 1} has no player yet`);
  assert.equal(frame.current_selection.prospect, undefined);
  assert.ok(!JSON.stringify([frame.upcoming, frame.upcoming_order]).includes('Player'), 'not in the upcoming lists either');
  assert.equal(room.draft_timeline[1].prospect.name, 'Player 2', 'the final room is not changed');
});

test('the button is marked and serialised while a single pick is simmed', () => {
  const smooth = fs.readFileSync(path.join(gui, 'smooth.js'), 'utf8');
  assert.match(smooth, /"draft_sim_current"/);
});

test('the server wording: the slim room is asked for only by AI picks', () => {
  assert.doesNotMatch(slice('async function draftApplyCurrent(', 'async function draftRevealLottery('), /slim_room/);
});
