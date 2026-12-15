// UI notes, 2026-12-10 (late batch), contract talks after a calendar jump: Key dates labels never sit on top of one
// another, a past "Answer by" date never shows, the messages scroll on their own under a fade, a room read on
// another day is read again before it is drawn, and the payroll chart under the offer is 300px tall.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const source = fs.readFileSync(path.join(gui, 'contract-talks.js'), 'utf8');
const css = fs.readFileSync(path.join(gui, 'contract-talks.css'), 'utf8');

function load() {
  const sandbox = {location: {search: ''}};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return sandbox.ContractTalks;
}
const talks = load();

// The strips from the notes: September 1 with an answer due on the 4th, and October 1 after the jump.
const SEP1 = [{at: 0, label: 'Sep 1', tone: 'today'}, {at: 4.3, label: 'Sep 4 answer', tone: 'due'},
  {at: 70, label: 'Oct 20 window closes', tone: 'due'}, {at: 100, label: 'Jun 30 restricted free agent', tone: 'info'}];
const OCT1 = [{at: 42.9, label: 'Oct 1', tone: 'today'}, {at: 70, label: 'Oct 20 window closes', tone: 'due'},
  {at: 100, label: 'Jun 30 restricted free agent', tone: 'info'}];
const PILE = [{at: 0, label: 'Sep 16', tone: 'today'}, {at: 2, label: 'Sep 4 answer', tone: 'due'},
  {at: 6, label: 'Oct 1', tone: 'info'}, {at: 70, label: 'Oct 20 window closes', tone: 'due'}];

function assertNoOverlap(placed, width) {
  for (const p of placed) assert.ok(p.row >= 0 && p.row <= 2, `row ${p.row}`);
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    const a = placed[i], b = placed[j];
    if (a.row !== b.row) continue;
    assert.ok(a.right + 10 <= b.left || b.right + 10 <= a.left, `labels ${i} and ${j} share row ${a.row} and touch (${JSON.stringify([a, b])}) at width ${width}`);
  }
}

test('Key dates: labels on one row never touch, at any strip width the page can have', () => {
  for (const items of [SEP1, OCT1, PILE]) for (const width of [300, 400, 498, 640]) assertNoOverlap(talks.calendarLayout(items, width), width);
});

test('Key dates: the window closing and the free-agency date drop to separate rows when they would meet', () => {
  const placed = talks.calendarLayout(SEP1, 498);
  assert.notEqual(placed[2].row, placed[3].row, 'Oct 20 and Jun 30 are on different rows');
  assert.equal(placed[0].align, 'start');
  assert.equal(placed[3].align, 'end');
  // Phase 2 (pass 4): the strip is no longer drawn; Key dates is a small table, one date a row, so none can meet.
  const table = talks.calendarTable(SEP1);
  assert.equal((table.match(/class="ct-date-row/g) || []).length, 4);
  assert.match(table, /<b role="cell">Oct 20<\/b><span role="cell">Window closes<\/span>/);
});

test('Key dates: once drawn, the rows come from the labels\' real widths and the strip\'s width', () => {
  const classes = (list) => ({set: new Set(list), add(...c) { c.forEach((x) => this.set.add(x)); }, remove(...c) { c.forEach((x) => this.set.delete(x)); }});
  const dots = SEP1.map((c, i) => ({style: {left: `${c.at}%`}, classList: classes(['ct-cal-dot', 'is-row2']), querySelector: () => ({offsetWidth: [32, 75, 122, 147][i]})}));
  const cal = {clientWidth: 498, classList: classes(['ct-cal', 'has-row2']), querySelectorAll: () => dots};
  talks.fitCalendar({querySelector: () => cal});
  const rows = dots.map((d) => [...d.classList.set].find((c) => /^is-row/.test(c)) || 'row0');
  assert.deepEqual(rows, ['row0', 'is-row1', 'row0', 'is-row1']);
  assert.ok(cal.classList.set.has('has-row1') && !cal.classList.set.has('has-row2'));
  // A page drawn while hidden measures nothing and keeps what the markup set.
  const hidden = {clientWidth: 0, classList: classes(['ct-cal', 'has-row2']), querySelectorAll: () => dots};
  talks.fitCalendar({querySelector: () => hidden});
  assert.ok(hidden.classList.set.has('has-row2'));
});

test('a past "Answer by" date never shows', () => {
  assert.equal(talks.answerLine({date: '2027-10-01', waiting: {until: 'Sep 4', untilDate: '2027-09-04'}}), 'His answer comes today');
  assert.equal(talks.answerLine({date: '2027-09-04', waiting: {until: 'Sep 4', untilDate: '2027-09-04'}}), 'His answer comes today');
  assert.equal(talks.answerLine({date: '2026-10-20', waiting: {until: 'Oct 22', untilDate: '2026-10-22'}}), 'Answer by Oct 22');
  assert.match(source, /<span>\$\{esc\(answerLine\(t\)\)\}<\/span>/, 'the thread\'s foot uses it');
});

test('the messages scroll on their own under a fade, the answer date stays pinned, and a stale day is not drawn', () => {
  assert.match(source, /function scrollThread\(root\)/);
  assert.match(source, /body\.classList\.toggle\("is-cut", body\.scrollTop > 2\)/);
  assert.match(css, /\.ct-thread > \.ct-thread-body \{ flex: 0 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto;/);
  assert.match(css, /\.ct-thread > \.ct-thread-body\.is-cut \{ -webkit-mask-image: linear-gradient\(to bottom, transparent 0, #000 32px\)/);
  assert.match(css, /\.ct-thread > \.ct-wait \{ flex: none; \}/);
  assert.match(source, /cached\.talks\.date === dayNow/, 'a room read on another day is read again first');
});

// UI note Dec 11 ("still looks vertically scrunched"): 380px under the offer, the buttons above it, and with no
// form the chart fills what is left of the column (at least 300px).
test('the payroll chart under the offer is 380px tall, under the buttons', () => {
  const last = [...css.matchAll(/\.ct-move:not\(\.is-formless\) \.ct-live \.ct-payroll \{[^}]*height: (\d+)px/g)].pop();
  assert.equal(last[1], '380', 'the later rule wins');
  assert.match(css, /\.ct-move\.is-formless \.ct-live:not\(\.is-signed\) \.ct-payroll \{ min-height: 300px; max-height: none; \}/);
  // Phase 2 (pass 4): the chart is the game's four-year payroll chart in the form's Payroll row, and the buttons are
  // pinned under the scrolling form, so the chart can never push them out of view.
  assert.match(source, /\$\{payrollRow\(t, ui\)\}<\/div>`;\s*bar = barMarkup\(t, ui\);/);
  assert.match(source, /<div class="cx-offer-body" data-ct-scroll>\$\{body\}<\/div>\$\{wide\}\$\{blocked\}\$\{bar\}/, 'the bar comes after the scrolling form');
});
