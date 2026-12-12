// MANUAL (user playtest round 5, 2026-12-04): the in-game manual's words, links, search and the "?" helper.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function load() {
  const context = {globalThis: null, document: {addEventListener() {}}};
  context.globalThis = context;
  vm.createContext(context);
  for (const file of ['exception-help.js', 'manual-content.js', 'manual.js']) vm.runInContext(read(file), context, {filename: file});
  return context;
}

test('every entry is short, grouped, and links only to entries that exist', () => {
  const {ManualContent: content, ExceptionHelp: help} = load();
  const ids = content.entries.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  const groups = new Set(content.groups.map((group) => group.id));
  for (const entry of content.entries) {
    assert.ok(groups.has(entry.group), `${entry.id} has a group`);
    assert.ok(entry.text.length >= 1 && entry.text.length <= 4, `${entry.id} has one to four paragraphs`);
    for (const id of entry.related || []) assert.ok(ids.includes(id), `${entry.id} relates to missing ${id}`);
    for (const item of entry.text) {
      if (typeof item !== 'string') { assert.ok(help.get(item.reuse), `${entry.id} reuses a missing exception explanation ${item.reuse}`); continue; }
      for (const [, id] of item.matchAll(/\[\[([^\]|]+)/g)) assert.ok(ids.includes(id), `${entry.id} links to missing ${id}`);
    }
  }
  for (const group of content.groups) assert.ok(content.entries.some((entry) => entry.group === group.id), `${group.id} is not empty`);
});

test('the manual covers the terms the user asked for, and leaves out the Tax Payout Share', () => {
  const {Manual: manual, ManualContent: content} = load();
  const wanted = ['qualifying-offer', 'restricted-free-agency', 'offer-sheet', 'rookie-scale', 'rookie-option', 'extension', 'player-option', 'team-option',
    'bird-rights', 'cap-hold', 'exceptions', 'minimum-contract', 'two-way-contract', 'waiving', 'buyout', 'stretch', 'guaranteed-salary',
    'salary-cap', 'luxury-tax', 'apron', 'salary-match', 'pick-protection', 'pick-swap', 'no-trade-clause', 'trade-deadline', 'draft-lottery',
    'overall', 'team-window', 'fit', 'morale', 'leverage', 'gm-reputation'];
  for (const id of wanted) assert.ok(manual.ids().includes(id), id);
  assert.ok(!/payout share/i.test(JSON.stringify(content)), 'no Tax Payout Share entry');
});

test('search finds a term by its name, a nickname or a word in the text', () => {
  const {Manual: manual} = load();
  assert.equal(manual.search('qualifying')[0], 'qualifying-offer');
  assert.equal(manual.search('what is a qualifying offer')[0], 'qualifying-offer');
  assert.ok(manual.search('MLE').includes('taxpayer-mle') && manual.search('MLE').includes('non-taxpayer-mle'));
  assert.equal(manual.search('dead money')[0], 'waived-salary');
  assert.ok(manual.search('stretch').includes('stretch'));
  assert.deepEqual(Array.from(manual.search('zzzz')), []);
  assert.equal(manual.search('').length, manual.ids().length);
});

test('other screens get one small helper: a "?" button that opens an entry, and nothing for an unknown one', () => {
  const {Manual: manual} = load();
  assert.match(manual.hint('qualifying-offer'), /<button type="button" class="manual-hint" data-manual="qualifying-offer" aria-label="Manual: Qualifying offer"/);
  assert.equal(manual.hint('nonsense'), '');
  assert.match(manual.hintForKind('rookie_option'), /data-manual="rookie-option"/);
  assert.equal(manual.hintForKind('roster'), '');
});

test('it is wired in: the sidebar beside Slideshows and Settings, and the qualifying-offer, offer-sheet and salary-matching spots', () => {
  assert.match(read('card-pages.js'), /pages-manual[\s\S]*settings\.before\(manualButton\)/);
  assert.match(read('index.html'), /manual-content\.js[\s\S]*manual\.js/);
  assert.match(read('index.html'), /manual\.css/);
  assert.match(read('home-depth.js'), /Manual\?\.hintForKind\?\.\(item\.kind\)/, 'each decision on the depth chart has its manual mark');
  assert.match(read('app-free-agency.js'), /Manual\?\.hint\("offer-sheet"\)/);
  assert.match(read('app-trades.js'), /Manual\?\.hint\("salary-match"\)/);
});

test('no season figure is typed into the words: cap lines, exceptions and dates come from the game', () => {
  const text = read('manual-content.js');
  for (const typed of ['164.9', '200.4', '209.0', '221.6', '15.044', '6.064', '9.366', '5.477', 'June 29', 'October 1', 'February 5', 'July 13']) {
    assert.ok(!text.includes(typed), `${typed} must come from the game`);
  }
});
