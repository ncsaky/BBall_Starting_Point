// SPEED-1224: style rules that make the browser re-check the whole page on any change.
// `:has([class*="..."])` is asked again for every class that changes anywhere; naming the classes costs nothing. The
// lists that replaced them must keep covering every such class the screens use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const files = ext => fs.readdirSync(gui).filter(name => name.endsWith(ext)).map(name => [name, fs.readFileSync(path.join(gui, name), 'utf8')]);

/** Every `:has(...)` argument in a style sheet, brackets balanced. */
function hasParts(css) {
  const found = [], clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (let at = clean.indexOf(':has('); at >= 0; at = clean.indexOf(':has(', at + 1)) {
    let depth = 1, end = at + 5;
    while (depth && end < clean.length) { if (clean[end] === '(') depth++; if (clean[end] === ')') depth--; end++; }
    found.push(clean.slice(at + 5, end - 1));
  }
  return found;
}

test('no :has() looks for part of a class name', () => {
  for (const [name, css] of files('.css')) {
    for (const part of hasParts(css)) assert.ok(!/\[class[*^$~|]?=/.test(part), `${name}: :has(${part.slice(0, 120)})`);
  }
});

test('the named player-name classes are all the ones the screens draw', () => {
  const css = fs.readFileSync(path.join(gui, 'glass-clear.css'), 'utf8');
  const listed = new Set(hasParts(css).filter(part => part.includes('.player-name-text')).flatMap(part => part.match(/[\w-]*player-name[\w-]*/g)));
  assert.ok(listed.size >= 5);
  const used = new Set();
  for (const [, js] of files('.js')) {
    for (const [, value] of js.matchAll(/class(?:Name)?=\\?["'`]([^"'`]*)/g)) for (const word of value.split(/[\s${}?:]+/)) if (/^[\w-]*player-name[\w-]*$/.test(word)) used.add(word);
  }
  assert.ok(used.size);
  assert.deepStrictEqual([...used].filter(word => !listed.has(word)), []);
});

test('Home is drawn once: the page answer brings the promises, and they are asked for only when it did not', () => {
  const vm = require('node:vm');
  const read = name => fs.readFileSync(path.join(gui, name), 'utf8');
  const sim = read('app-sim.js'), start = sim.indexOf('function applyDashboardSnapshot(');
  const source = sim.slice(start, sim.indexOf('\n}\n', start) + 2);
  const run = snapshot => {
    const calls = [], context = { state: { data: {} }, userTeam: () => 'NYK' };
    context.ContractTalks = { takePromises: res => { calls.push(['take', res]); return true; }, loadPromises: () => calls.push(['load']) };
    vm.createContext(context);
    try { vm.runInContext(`${source}\napplyDashboardSnapshot(snapshot, "NYK")`, Object.assign(context, { snapshot })); } catch (error) { /* the rest of the page is not here */ }
    return JSON.parse(JSON.stringify(calls));
  };
  const promises = { team: 'NYK', promises: {} };
  assert.deepStrictEqual(run({ contract_promises: promises, dashboard: {} }), [['take', promises]]);
  assert.deepStrictEqual(run({ contract_promises: promises, phase_only: true }), [['take', promises]]);
  assert.deepStrictEqual(run({ dashboard: {} }), [['load']]);
});
