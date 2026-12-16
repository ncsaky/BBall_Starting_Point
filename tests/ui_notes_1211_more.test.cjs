// UI notes, Dec 11 (batch 20261211-151441), the follow-up checks: the day a held player can be traded, the pick row
// in the builder's lists, the minutes bar while changes wait, the prospect's scouted figure, the career outlook's
// headings, a list's scroll kept across a player's page, and the talk's player kept in a counter.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');
const app = require('./app_source.cjs')();

function extract(name) {
  const start = app.search(new RegExp(`^function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `${name} not found`);
  const next = app.indexOf('\nfunction ', start + 1);
  return app.slice(start, next);
}

function blockedBox(state) {
  const ctx = {
    state: {tradeSearchCompleted: true, tradeNearLegal: [], ...state},
    escapeHtml: String, nearLegalSection: () => '', tradeDeadlineDate: () => '2027-02-05',
    shortDate: (iso) => ({'2027-02-12': 'Feb 12', '2027-02-05': 'Feb 5', '2027-01-20': 'Jan 20'}[iso] || iso),
  };
  vm.createContext(ctx);
  vm.runInContext(extract('tradeResultCards'), ctx);
  return ctx.tradeResultCards([]);
}

test('note 22: a held player says the day he can be moved, and a day past the deadline says so', () => {
  const html = blockedBox({home: {save: {current_date: '2027-02-02'}}, tradeFinderBlocked: ['Kevin Porter Jr.'],
    tradeFinderBlockedFrom: [{name: 'Kevin Porter Jr.', date: '2027-02-12'}]});
  assert.match(html, /Can't be traded yet/);
  assert.match(html, /Kevin Porter Jr\. can be moved again from Feb 12, after the Feb 5 trade deadline: not before the offseason\./);
  const before = blockedBox({home: {save: {current_date: '2027-01-10'}}, tradeFinderBlocked: ['Ann Guard'],
    tradeFinderBlockedFrom: [{name: 'Ann Guard', date: '2027-01-20'}]});
  assert.match(before, /Ann Guard can be moved again from Jan 20\.</);
  // No date known: the old plain words.
  const plain = blockedBox({home: {save: {current_date: '2027-02-02'}}, tradeFinderBlocked: ['Ann Guard'], tradeFinderBlockedFrom: []});
  assert.match(plain, /Ann Guard was traded or signed too recently to be moved again\./);
  // The search keeps the server's dates (the screen sends {kind, value}; the server reads both).
  assert.match(app, /state\.tradeFinderBlockedFrom = data\.unavailable_from \|\| \[\];/);
});

test('note 19: the blocked heading is centred over its words', () => {
  assert.match(read('popups.css'), /\.trade-results-empty\.is-blocked > strong \{ display: inline-flex !important; align-items: center; justify-content: center; justify-self: center;/);
});

test('note 21: a pick row is centred, and its value sits on its name line above the meaning', () => {
  const css = read('popups.css');
  assert.match(css, /tr\.trade-ledger-pick > th,\n[^\n]*tr\.trade-ledger-pick > td \{ vertical-align: middle !important; \}/);
  assert.match(css, /tr\.trade-ledger-pick\.has-meaning > td\.tr-col-value > \* \{ position: relative; top: calc\(\(var\(--gm-size-small\) \* 1\.2 \+ 2px\) \/ -2\); \}/);
});

test('minutes: Discard and Set minutes keep one line, and the bar fits while changes wait', () => {
  const css = read('home-depth.css');
  assert.match(css, /\.depth \.depth-pending \{ flex: none; \}/);
  assert.match(css, /\.depth \.depth-pending > button \{ white-space: nowrap; \}/);
  assert.match(css, /\.depth-pending:not\(\[hidden\]\) \+ \.depth-rule:not\(\.is-on\) \.depth-rule-scale \{ display: none; \}/);
  assert.match(css, /\.depth-head:has\(> \.depth-pending:not\(\[hidden\]\)\) > \.depth-rule \{ gap: var\(--gm-space-2\); \}/);
});

test('note 2: the scouted figure ends the rank line, so the four numbers keep theirs', () => {
  const js = read('app-season-cards.js');
  assert.match(js, /\$\{range\}\$\{scoutedPair\}<\/span>\n\s*<span class="hpros-stats">\$\{stats\}<\/span>/);
  const css = read('home-pass.css');
  assert.match(css, /\.hpros \.hstaff-grade \{ grid-template-columns: 48px minmax\(0, 1fr\) auto; \}/);
  assert.match(css, /\.hpros \.hstaff-grade > \.hpros-scouted \{[^}]*white-space: nowrap;/);
});

test('note 10: the outlook is Now, Peak, Floor, Ceiling with each heading centred over its number', () => {
  assert.match(read('player-career.js'), /const FIELDS = \[\["now", "Now"\], \["peak", "Peak"\], \["low", "Floor"\], \["high", "Ceiling"\]\];/);
  const css = read('player-page.css');
  assert.match(css, /\.pp-outlook-table thead th:nth-child\(n\) \{ text-align: center !important; \}/);
  assert.match(css, /\.pp-outlook-table:not\(\.has-versus\) thead th:first-child \{ padding-left: var\(--gm-space-2\) !important; \}/);
});

test('note 29: a list scrolled down is where you left it when a player page closes', () => {
  const pages = read('card-pages.js');
  assert.match(pages, /returnPage = currentPage; if \(!reopen \|\| !keptScrolls\.has\(saveKey\)\) rememberScrolls\(pageEls\.get\(currentPage\), currentPage\);/);
  assert.match(pages, /function restoreScrolls\(\) \{/);
  assert.match(pages, /saved\.forEach\(putBack\)/);   // pass 4: the behaviour is checked in back_scroll_pass4
  assert.ok(pages.split('restoreScrolls();').length - 1 >= 1, 'closing the player page puts the scroll back');
});

test('trade talks: the player the talks are about stays in a counter', () => {
  const toasts = [];
  // PASS61-DESK: the conversation open in the Builder says who he is (TradeOffer.subject, trade-offer.js).
  let lock = {side: 'to', id: 'p9'};
  const ctx = {
    state: {selectedFrom: [], selectedTo: [{id: 'p9', name: 'Ann Guard'}]},
    TradeOffer: {subject: () => lock},
    showToast: (text) => toasts.push(text),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(['selectedList', 'isTalkSubject', 'talkSubjectLocked'].map(extract).join('\n'), ctx);
  assert.equal(ctx.isTalkSubject('to', 'p9'), true);
  assert.equal(ctx.isTalkSubject('from', 'p9'), false);
  assert.equal(ctx.talkSubjectLocked('to', 'p9'), true);
  assert.deepEqual(toasts, ["These talks are about Ann Guard: he stays in the deal."]);
  assert.equal(ctx.talkSubjectLocked('to', 'p1'), false);
  lock = null;
  assert.equal(ctx.isTalkSubject('to', 'p9'), false);
});

test('note 20: a morale change keeps its colour under the clear-glass skin', () => {
  const css = read('player-talk.css');
  assert.match(css, /html\[data-glass="clear"\] body\.unified-terminal-ui #modalRoot \.pt-effect-who li em\.is-up \{ color: var\(--gm-good\) !important; \}/);
  assert.match(css, /html\[data-glass="clear"\] body\.unified-terminal-ui #modalRoot \.pt-effect-who li em\.is-down \{ color: var\(--gm-bad\) !important; \}/);
});
