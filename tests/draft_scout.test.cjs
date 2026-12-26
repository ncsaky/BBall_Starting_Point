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

// Your pick, on the clock first, between two prospects who are fully scouted and ranked the same everywhere.
const choice = (first, second, extra = {}) => lines({rows: [
  {id: 'a', name: 'First Guy', position: 'SF', rank: 1, consensusRank: 1, scoutedPct: 100, ...first},
  {id: 'b', name: 'Second Guy', position: 'SF', rank: 2, consensusRank: 2, scoutedPct: 100, ...second}],
picks: [{overall: 1, team: 'GSW', prospectId: ''}], clock: 1, me: 'GSW', needs: {}, grade: 60, ...extra}).at(-1).text;

test('he calls it close only when the numbers on the board are close', () => {
  const star = {floor: 94, potential: 97, ceiling: 99};
  assert.equal(choice(star, {floor: 46, potential: 48, ceiling: 50}), 'My pick is First Guy.');
  assert.equal(choice(star, {floor: 93.2, potential: 96.4, ceiling: 98.5}), "My pick is First Guy. It's close with Second Guy.");
  // The same expected peak, but one can go much further than the other: not the same bet.
  assert.equal(choice({floor: 74, potential: 78, ceiling: 88}, {floor: 77, potential: 78, ceiling: 79}), 'My pick is First Guy.');
  assert.equal(choice(star, {floor: null, potential: null}), 'My pick is First Guy.', 'nothing to compare');
});

test('the other name is dropped too when he is not close', () => {
  // Every doubt already given on earlier picks: the last resort names the next man only when he is close.
  const board = Array.from({length: 8}, (_, i) => ({id: `r${i}`, name: `Man ${i}`, position: 'SF', rank: i + 1, consensusRank: i + 1,
    scoutedPct: 100, floor: 90 - 5 * i, potential: 92 - 5 * i, ceiling: 94 - 5 * i}));
  const order = Array.from({length: 6}, (_, i) => ({overall: i + 1, team: 'GSW', prospectId: i < 5 ? `r${i}` : ''}));
  for (const line of lines({rows: board, picks: order, clock: 6, me: 'GSW', needs: {}, grade: 60})) {
    assert.match(line.text, /^(My pick is|Take) Man \d\.$/);
  }
});
