// Pass 4 (2026-12-14): the wheel over Your job's "What moved it" list. A row's text box with overflow:hidden swallowed
// every wheel turn after the first (Chrome treats it as a scroll box), and the Details drop-down did not give its list
// the wheel. Browser-level behaviour was checked by hand; these guard the two changes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const css = fs.readFileSync('src/nba_gm_data/gui/executives.css', 'utf8');
const pages = fs.readFileSync('src/nba_gm_data/gui/card-pages.js', 'utf8');
test('text boxes inside the owner-history rows clip without becoming scroll boxes', () => {
  const rule = css.split('\n').find((line) => line.includes('.ex-events > li > span {'));
  assert.ok(rule && /overflow:\s*clip/.test(rule) && !/overflow:\s*hidden/.test(rule), rule);
});
test('a drop-down holding its own scrolling list gives that list the wheel once it has opened', () => {
  // Decided on "toggle" (after the click), not at the press: at pointerdown the drop-down is still closed (review).
  const at = pages.indexOf('holder.addEventListener("toggle"');
  assert.ok(at > 0, 'toggle listener');
  const body = pages.slice(at, pages.indexOf('holder.addEventListener("pointerdown"', at));
  assert.match(body, /if \(!box\.open\)/);
  assert.match(body, /inside\.classList\.add\("is-scroll-on"\)/);
  assert.match(body, /\}, true\);/, 'captured: toggle does not bubble');
});
