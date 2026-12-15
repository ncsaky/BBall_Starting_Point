// Pass 4 worker U (2026-12-14): small guards for the interaction fixes (browser behaviour was checked by hand).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const gui = (f) => fs.readFileSync(`src/nba_gm_data/gui/${f}`, 'utf8');
test('the depth chart can be activated by a deliberate press elsewhere, and the to-do list uses it', () => {
  assert.match(gui('home-depth.js'), /activate: \(\) => \(activateImpl \? activateImpl\(\) : false\)/);
  assert.match(gui('progress.js'), /globalThis\.HomeDepth\?\.activate\) return globalThis\.HomeDepth\.activate\(\)/);
});
test('Escape lets go of the chart, returns its rows to the top, and leaves an open menu its own Escape', () => {
  const src = gui('home-depth.js');
  const at = src.indexOf('if (event.key !== "Escape" || !held || state.modal) return;');
  const body = src.slice(at, at + 900);
  assert.match(body, /role='menu'/);
  assert.match(body, /scrollTo\(\{top: 0/);
});
test("Your job's offseason figures go three different places and the Roster one leaves a way back", () => {
  const front = gui('home-front.js');
  assert.match(front, /data-front-go="\$\{go\}"/);
  assert.match(front, /"capspace"/);
  assert.match(front, /jumpWithBack\?\.\("team", "Your job"\)/);
  assert.match(gui('home-desk.js'), /home-back-chip/);
});
test('the trade room pads the shorter wants strip so both tables start together', () => {
  assert.match(gui('app-trades.js'), /function alignTradeWants/);
  assert.match(gui('app-trades.js'), /alignTradeWants\(root\);\n  requestAnimationFrame/);
});
test("the contract sort and the new-deal mark use the contract season and the server's deal starts", () => {
  assert.match(gui('app-trades.js'), /contractSeasonNow\(\) : "";\n    const values = Object\.entries/);
  assert.match(gui('assets-desktop.js'), /Array\.isArray\(row\.deal_starts\)/);
  assert.match(gui('assets-desktop.js'), /contractSpan\(row,activeSeason\)/);
});
