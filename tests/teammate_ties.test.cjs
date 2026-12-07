const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const context = {escapeAttr: (s) => String(s).replace(/"/g, '&quot;')};
context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(gui, 'teammate-ties.js'), 'utf8'), context);

test('a bad tie draws a bolt, a good tie a heart, with the reason as the popup', () => {
  const bad = context.playerTiesMarkup([{kind: 'bad', text: 'Feuding with Bob over minutes'}]);
  assert.match(bad, /is-bad/);
  assert.match(bad, /data-tip="Feuding with Bob over minutes"/);
  assert.match(bad, /M13 2 5 13\.5/);
  const good = context.playerTiesMarkup([{kind: 'good', text: 'Patched things up with Ann'}]);
  assert.match(good, /is-good/);
  assert.doesNotMatch(good, /M13 2 5/);
});

test('players without ties get nothing, and the name cells and player page use the mark', () => {
  assert.equal(context.playerTiesMarkup([]), '');
  assert.equal(context.playerTiesMarkup(undefined), '');
  assert.match(fs.readFileSync(path.join(gui, 'app-dashboard-blocks.js'), 'utf8'), /playerTiesMarkup\?\.\(row\.ties\)/);
  assert.match(fs.readFileSync(path.join(gui, 'app-player-card.js'), 'utf8'), /playerTiesMarkup\?\.\(detail\.ties\)/);
  assert.match(fs.readFileSync(path.join(gui, 'index.html'), 'utf8'), /teammate-ties\.css/);
});
