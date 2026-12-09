// The news and awards style sheet (UI polish pass, 2026-11-26). The News page itself is gone (user, 2026-12-08).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

test('the News and Awards sheet touches only full-size pages and reads the shared values', () => {
  const css = read('news-awards.css');
  for (const rule of css.split('\n').filter((line) => /\{/.test(line) && !/^\s*(\/\*|@|--|[a-z-]+:)/.test(line) && !line.startsWith(' '))) {
    assert.match(rule, /\.is-full/, rule.slice(0, 90));
  }
  assert.doesNotMatch(css.replace(/rgba?\([^)]*\)/g, ''), /font-size\s*:\s*\d|font:\s*[^;]*\b\d+px|font-style\s*:\s*italic|font-weight\s*:\s*\d/);
});

test('an award race lists the leader and the next three in the voting', () => {
  assert.match(require('./app_source.cjs')(), /leaders\.slice\(0, 4\)/);
  // The chasers have column headings on a page (user: "it should have field headers"), and the leader's band is rounded.
  assert.match(require('./app_source.cjs')(), /globalThis\.CardPages\?\.enabled\?\.\(\) \? seasonAwardColumns\(stats\) : ""/);
  assert.match(require('./app_source.cjs')(), /<span>#<\/span><span><\/span><span class="is-name">Player<\/span><span>Team<\/span>/);
  assert.match(read('news-awards.css'), /\.season-award-card \.season-award-leader \{ border-radius: var\(--gm-radius-card\) !important;/);
});
