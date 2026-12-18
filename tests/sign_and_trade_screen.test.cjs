// Pass 7.2 review: the sign-and-trade panel. Rules and money are exact, who would agree is a guess, a change to the
// offer drops the last check, and the last question names what changes hands. Both screens wire the same controls.
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const gui = (name) => fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui', name), 'utf8');
const src = gui('app-free-agency.js');
const piece = src.slice(src.indexOf('function freeAgencySignAndTradeMarkup('), src.indexOf('async function freeAgencySignAndTrade(player'));

function load(st) {
  const ctx = {state: {signAndTrade: st}, escapeHtml: String, escapeAttr: String, money: (v) => `$${Number(v).toFixed(1)}M`,
    shortSeasonLabel: (s) => s, teamLabel: (id) => id.toUpperCase()};
  vm.createContext(ctx);
  vm.runInContext(piece, ctx);
  return ctx;
}
const terms = {ok: true, problems: [], notes: [], schedule: [{season: '27-28', salary: 9e6}], salary: 9e6, years: 3, assets: ['Landry Shamet', '2032 second-round pick']};
const receiverState = (extra) => ({options: {role: 'receiver', ask_millions: 8.3, years: 4, year_choices: [3, 4], bench: [{player_id: 'p1', name: 'Bench', salary_millions: 2}], pick_id: 'pick1'}, ...extra});

test('a check shows the assistant GM guess, never a yes, and proposing needs a legal check', () => {
  const none = load(receiverState({})).freeAgencySignAndTradeMarkup({id: 'x'});
  assert.match(none, /data-fa-snt-submit disabled/);
  const checked = load(receiverState({terms, read: {band: 'yes', word: 'Would likely accept', line: 'Looks good.'}, answer: null})).freeAgencySignAndTradeMarkup({id: 'x'});
  assert.match(checked, /Your assistant GM: Would likely accept/);
  assert.doesNotMatch(checked, /everyone agrees/i);
  assert.doesNotMatch(checked, /data-fa-snt-submit disabled/);
  // A poor read does not lock the button: only proposing decides.
  const poor = load(receiverState({terms, read: {band: 'short', word: 'Well short', line: 'Holding out.'}})).freeAgencySignAndTradeMarkup({id: 'x'});
  assert.doesNotMatch(poor, /data-fa-snt-submit disabled/);
});

function control(kind, value) {
  const removed = []; const disabled = []; const listeners = {};
  const panel = {querySelector: (sel) => sel === '.fa-snt-verdict' ? {remove: () => removed.push(sel)} : {setAttribute: (name) => disabled.push(name)}};
  return {removed, disabled, listeners, value, checked: true, dataset: {faSntOut: 'p1'},
    hasAttribute: (name) => name === `data-fa-snt-${kind}`, closest: () => panel,
    addEventListener: (type, fn) => { listeners[type] = fn; }};
}

test('every change to the offer clears the verdict and the propose button', () => {
  for (const [kind, value] of [['salary', '9.5'], ['years', '3'], ['out', ''], ['pick', '']]) {
    const st = receiverState({terms, read: {band: 'yes'}, answer: {ok: false}});
    const ctx = load(st); const el = control(kind, value);
    ctx.freeAgencyWireSignAndTradeTerms({querySelectorAll: () => [el]});
    el.listeners.input();
    assert.deepEqual([st.terms, st.read, st.answer], [null, null, null], kind);
    assert.equal(el.removed.length, 1, kind);
    assert.deepEqual(el.disabled, ['disabled'], kind);
    assert.ok(st.rev >= 1, kind);
    if (kind === 'salary') assert.equal(st.salary, 9.5);
    if (kind === 'years') assert.equal(st.years, 3);
    if (kind === 'out') assert.deepEqual([...st.outgoing], ['p1']);
    if (kind === 'pick') assert.deepEqual([st.pick, st.pick_id], [true, 'pick1']);
  }
});

test('the last question names what changes hands, from either side', () => {
  const ctx = load({});
  const received = ctx.freeAgencySignAndTradeConfirm({name: 'Davion Mitchell'}, terms, 'receiver');
  assert.match(received, /You send: Landry Shamet, 2032 second-round pick\./);
  assert.match(received, /You get: Davion Mitchell, \$9\.0M to start, 3 years\./);
  const sent = ctx.freeAgencySignAndTradeConfirm({name: 'Josh Hart'}, terms, 'sender', 'det');
  assert.match(sent, /You send: Josh Hart\. DET signs him for no more than \$9\.0M/);
  assert.match(sent, /You get: Landry Shamet, 2032 second-round pick\./);
});

test('both screens use the one wiring', () => {
  assert.match(gui('app-clipboard.js'), /freeAgencyWireSignAndTradeTerms\(panel\)/);
  assert.match(gui('contract-talks.js'), /freeAgencyWireSignAndTradeTerms\?\.\(box\)/);
});
