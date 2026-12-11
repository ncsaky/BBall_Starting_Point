// A team's playstyle (team-identity.js): the team page's header phrases and block, and the wiring into the team page,
// Home's depth chart and index.html (a gift for the user, 2026-12-11).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function load() {
  const document = {querySelectorAll: () => [], querySelector: () => null};
  const scope = vm.createContext({document, window: {addEventListener() {}}, setTimeout, requestAnimationFrame: (fn) => fn(),
    playerHeadshotMarkup: () => '<img class="ti-face">'});
  vm.runInContext(read('team-identity.js'), scope);
  return scope.TeamIdentity;
}

const IDENTITY = {
  offense: 'Heliocentric through Dončić', defense: 'Drop coverage, protect the rim', games: 20,
  built_around: [{id: 'p1', name: 'Luka Dončić', label: 'Glass-Cleaning 3-Level Offensive Engine'}, {id: 'p2', name: 'Collin <Sexton>', label: null}],
  chart: [
    {key: 'pace', label: 'Pace', rank: 25, of: 30, value: 97.3},
    {key: 'three', label: 'Threes', rank: 1, of: 30, value: .45},
    {key: 'rim', label: 'Rim attempts', rank: 11, of: 30, value: null},
    {key: 'ball', label: 'Ball movement', rank: 7, of: 30, value: .62},
    {key: 'oreb', label: 'Offensive glass', rank: 10, of: 30, value: .28},
    {key: 'pressure', label: 'Defensive pressure', rank: 6, of: 30, value: 15.1},
  ],
};

test('nothing is drawn without an identity', () => {
  const ti = load();
  assert.strictEqual(ti.pageMarkup({}), '');
  assert.strictEqual(ti.headMarkup({identity: null}), '');
});

test('the header carries both phrases, the block who it runs through and six ranked bars', () => {
  const ti = load();
  const head = ti.headMarkup({identity: IDENTITY});
  assert.match(head, /Offense<\/small><b>Heliocentric through Dončić/);
  assert.match(head, /Defense<\/small><b>Drop coverage, protect the rim/);
  const page = ti.pageMarkup({identity: IDENTITY});
  assert.match(page, /<h2><span>Playstyle<\/span><\/h2>/);
  assert.match(page, /data-dashboard-player-card="p1"/);
  assert.match(page, /Glass-Cleaning 3-Level Offensive Engine/);
  assert.match(page, /Collin &lt;Sexton&gt;/, 'names are escaped');
  assert.strictEqual((page.match(/<li title=/g) || []).length, 6);
  assert.match(page, /--fill:1"/, 'the league leader fills the bar');
  assert.match(page, /<b>1st<\/b>/);
  assert.match(page, /<b>25th<\/b>/);
  assert.match(page, /Pace: 25th of 30 · 97\.3 possessions a game so far/);
  assert.match(page, /Rim attempts: 11th of 30"/, 'no number when the season has none');
});

test('before any games the block says projected', () => {
  const ti = load();
  const page = ti.pageMarkup({identity: {...IDENTITY, games: 0}});
  assert.match(page, /Projected playstyle/);
  assert.match(page, /Pace: projected 25th of 30/);
});

test('ordinals', () => {
  const ti = load();
  assert.deepStrictEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 30].map(ti.ordinal),
    ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '30th']);
});

test('it is wired into the page, the team page and Home\'s depth chart', () => {
  const html = read('index.html');
  assert.match(html, /team-identity\.js\?v=/);
  assert.match(html, /team-identity\.css\?v=/);
  assert.ok(html.indexOf('team-identity.css') > html.indexOf('team-page.css'), 'its grid rules come after the team page\'s');
  assert.match(read('team-page.js'), /TeamIdentity\?\.headMarkup/);
  assert.match(read('team-page.js'), /TeamIdentity\?\.pageMarkup/);
  assert.match(read('home-depth.js'), /foreign \? "" : globalThis\.TeamIdentity\?\.homeStrip/);
});
