// Pass 9.1: clicks that got lost and screens that jumped.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', name), 'utf8');

// The page's "Click to scroll" handlers, run against a fake player page whose panel is long enough to scroll.
function pressInLongPanel(selectorsTheButtonMatches) {
  const cards = read('card-pages.js');
  const code = cards.slice(cards.indexOf('  const DIRECT = '), cards.indexOf('  function wireStrip') > cards.indexOf('  function clickToScroll') ? cards.indexOf('  function wireStrip') : undefined);
  const from = code.indexOf('  function clickToScroll()');
  let depth = 0, end = from;
  for (let i = code.indexOf('{', from); i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}' && !--depth) { end = i + 1; break; }
  }
  const listeners = {};
  const listen = (type, fn) => (listeners[type] ||= []).push(fn);
  const holder = {};
  const panel = {scrollHeight: 900, clientHeight: 400, parentElement: holder, classList: {contains: () => false}};
  const button = {scrollHeight: 28, clientHeight: 28, parentElement: panel, classList: {contains: () => false}, closest(selector) {
    if (selector.includes('.player-page-strip')) return holder;
    return selector.split(',').some((part) => selectorsTheButtonMatches.includes(part.trim())) ? button : null;
  }};
  const context = {
    window: {addEventListener: listen, RotationHold: null},
    document: {addEventListener: () => {}, documentElement: {addEventListener: () => {}}, getElementsByClassName: () => [], querySelector: () => null, querySelectorAll: () => []},
    getComputedStyle: () => ({overflowY: 'auto'}),
    setTimeout: () => 0, clearTimeout: () => {},
  };
  context.globalThis = {RotationHold: {veilFor: ({area, direct}) => direct ? null : area}};
  vm.createContext(context);
  vm.runInContext(`var globalThisFake; ${code.slice(0, from)}\n${code.slice(from, end)}\nclickToScroll();`, Object.assign(context, {RotationHold: context.globalThis.RotationHold}));
  let taken = false;
  const event = {target: button, clientX: 10, clientY: 10, preventDefault() {}, stopImmediatePropagation() { taken = true; }};
  listeners.pointerdown.forEach((fn) => fn(event));
  listeners.click.forEach((fn) => fn(event));
  return taken;
}

test('the first press on a sign-and-trade or cap sheet button reaches the button', () => {
  assert.equal(pressInLongPanel(['[data-fa-edge] button']), false, 'Propose the deal, Check the rules, Ask');
  assert.equal(pressInLongPanel(['[data-fa-renounce]']), false, 'Renounce');
  assert.equal(pressInLongPanel(['button']), true, 'a name or heading in a long list still only takes the wheel (Dec 7)');
});

test('Discard and Set appearing in the roster header do not move the players below', () => {
  const head = '.depth-head:has(> .depth-pending:not([hidden]))';
  const rules = read('home-depth.css').split('\n').filter((line) => line.includes(head) && line.includes('{'));
  // The row gap is the header's own: widening it only while the buttons show moved every player down.
  rules.filter((line) => !line.includes('> .depth-rule {')).forEach((line) => assert.ok(!/[{;]\s*(gap|row-gap):/.test(line), line));
  // And the second row is already as tall as the two buttons before they are there.
  const rule = read('scout-upgrades.css').match(/\.depth-head:has\(\[data-depth-scout\]\) \.depth-rule \{([^}]*)\}/)[1];
  assert.match(rule, /min-height:\s*24px/);
});
