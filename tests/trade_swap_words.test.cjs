// UI notes Dec 9 (night): a pick or swap right whose condition nests ("Best of WAS, [worst of BKN, PHX], [worst of POR,
// MIL]") keeps a short kind in its field and spells the condition out behind Details; and the Trade Room's swap stake
// carries what the giver gets back, its pick less the swap's worth as the engine counts it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

test('a nested condition moves into Details, spelled out once', () => {
  const tiles = read('app-trade-tiles.js');
  assert.match(tiles, /const long = Boolean\(pick\.note\) && \(\/\\\[\/\.test\(pick\.note\) \|\| pick\.note\.length > 30\)/);
  assert.match(tiles, /asset\.kind === "pick_swap" \? "Swap right" : "Conditional pick"/);
  assert.match(tiles, /With the swap, the pick becomes/);
});

test('the swap stake is the giver\'s pick less the swap\'s worth, and counts in the side total', () => {
  const trades = read('app-trades.js');
  assert.match(trades, /const value = worth === null \|\| listed === null \? null : Math\.max\(0, listed - worth\)/);
  assert.match(trades, /asset\.kind === "pick_swap" && \(asset\.team_a_pick_id \|\| asset\.primary_pick_id\) === pickId/);
  assert.match(trades, /const total = selectedTradeValue\(counted\)/);
});
