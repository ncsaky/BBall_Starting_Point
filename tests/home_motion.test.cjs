// What counts as news on Home (home-motion.js): a row never shown reading that way; and the slow drift of the lists.
const test = require('node:test');
const assert = require('node:assert/strict');
const {changed, drift} = require('../src/nba_gm_data/gui/home-motion.js');

const seen = (...rows) => new Set(rows.map(([key, mark]) => `${key}\n${mark}`));

test('only new rows and rows that moved on are announced', () => {
  const rows = [{key: 'c', mark: 'fired'}, {key: 'a', mark: 'talks'}, {key: 'b', mark: 'bidding'}];
  assert.deepEqual(changed(seen(['a', 'talks'], ['b', 'market']), rows), ['c', 'b']);
});

test('a row that only changes place, or comes back to how it read before, is not news again', () => {
  const before = seen(['a', 'talks'], ['b', 'market'], ['b', 'bidding']);
  assert.deepEqual(changed(before, [{key: 'b', mark: 'market'}, {key: 'a', mark: 'talks'}]), []);
});

test('a list drifts down, rests at the bottom, then goes back to the top', () => {
  let s = {pos: 0, until: 0, back: null};
  s = drift(s, 100, 1000, 1);
  assert.equal(s.pos, 14);
  s = drift({...s, pos: 100}, 100, 2000, 1);
  assert.ok(s.atEnd && s.until > 2000, 'it waits at the end');
  s = drift(s, 100, s.until + 1, 1);
  assert.ok(s.back, 'then starts back');
  s = drift(s, 100, s.back.start + 5000, 1);
  assert.equal(s.pos, 0);
  assert.equal(drift({pos: 40, until: 0, back: null}, 0, 0, 1).pos, 0, 'a list that fits does not move');
});
