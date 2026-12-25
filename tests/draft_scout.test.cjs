const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ctx = {state: {}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(`${__dirname}/../src/nba_gm_data/gui/draft-room.js`, 'utf8'), ctx);

const rows = Array.from({length: 40}, (_, i) => ({id: `p${i}`, name: `Player ${i}`, position: ['PG', 'SF', 'C'][i % 3],
  rank: i + 1, consensusRank: 40 - i, floor: 50, potential: 80, scoutedPct: 80}));
const picks = Array.from({length: 40}, (_, i) => ({overall: i + 1, team: i === 13 ? 'GSW' : `T${i % 7}`, prospectId: `p${39 - i}`}));
const input = {rows, picks, clock: 40, me: 'GSW', needs: {GSW: 'wing', T0: 'guard'}, grade: 65};
const lines = data => vm.runInContext('draftScoutLines', ctx)(data);

test('the lead speaks on your pick, not at every pick, and never the same sentence twice', () => {
  const said = lines(input);
  assert.ok(said.some(line => line.pick === 14 && line.kind === 'mine'));
  assert.ok(said.filter(line => line.pick <= 30).length <= 10);
  assert.equal(new Set(said.map(line => line.text)).size, said.length);
});

test('nothing hidden can change a line: only the board the screen shows is read', () => {
  const loud = rows.map((row, i) => ({...row, truePotential: 99 - i, current_ability: i, latent_tail: 9, fit: i}));
  const planned = picks.map(pick => pick.overall > 20 ? {...pick, plannedId: 'p0'} : pick);
  assert.deepEqual(lines({...input, rows: loud, picks: planned}), lines(input));
});

test('picks not yet made are not read', () => {
  const early = {...input, clock: 10};
  const changed = picks.map(pick => pick.overall >= 10 ? {...pick, prospectId: 'p0'} : pick);
  assert.deepEqual(lines({...early, picks: changed}), lines(early));
});

// The league's board runs the other way to the picks here, so at pick n the league's next names are the high numbers.
const board = Array.from({length: 40}, (_, i) => ({id: `q${i}`, name: `Prospect ${i}`, position: 'SF',
  rank: i + 1, consensusRank: i === 0 ? 20 : i < 20 ? i : i + 1, floor: 50, potential: 80, scoutedPct: 80}));
const order = Array.from({length: 12}, (_, i) => ({overall: i + 1, team: i === 3 ? 'GSW' : 'BKN', prospectId: i < 3 ? `q${i + 30}` : ''}));
const onClock = {rows: board, picks: order, clock: 4, me: 'GSW', needs: {BKN: 'wing'}, grade: 80};

test('he only warns that a player may be gone when the league has him going before your pick', () => {
  assert.ok(!lines({...onClock, clock: 2}).some(line => line.kind === 'ahead'));
});

test('he says to move down only when the player should last and a team will move up', () => {
  const last = data => lines(data).at(-1);
  assert.match(last({...onClock, down: [9]}).text, /^I'd take Prospect 0, but he should last to about \d+\. Let's move down\./);
  assert.ok(!/move down/.test(last(onClock).text));
  assert.ok(!/move down/.test(last({...onClock, down: [40]}).text));
});
