// OFFER-PROTO-1215 (overnight brief): a card that opens on contract talks keeps one header height on every page, so a
// swipe never moves the page under your finger, and a taller screen never gives the offer less room than a shorter one.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const css = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/contract-talks.css'), 'utf8');

test('the one-line header covers every page of a talks card up to 1080 px tall, never only the current page', () => {
  const at = css.indexOf('@media (max-height: 1080px) {');
  assert.ok(at > 0, 'the one-line header reaches 1080 px tall screens');
  const block = css.slice(at, css.indexOf('\n}\n', at));
  const rules = block.split('\n').filter((line) => line.includes('.player-page-identity'));
  assert.ok(rules.length >= 10, 'the whole one-line header is in the block');
  for (const rule of rules) {
    assert.match(rule, /\.approved-player-pages:has\(\.ct3\):has\(> \.player-page-strip > \.player-card-page:is\(\.player-card-page--talks, \.player-card-page--signing\)\)/);
    assert.doesNotMatch(rule, /is-current/, 'the header does not change with the page you swipe to');
  }
  assert.doesNotMatch(css, /@media \(max-height: 900px\) \{\n\s+html\[data-layout="pages"\][^\n]*:has\(\.ct3\)[^\n]*\.player-page-identity/, 'no second, shorter threshold for the header');
});
