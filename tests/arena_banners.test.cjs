// HALL-OF-FAME (2026-12-01): championship banners in the arena (the rafters look the user picked).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const config = JSON.parse(fs.readFileSync(path.join(gui, 'assets/arenas/banners.json'), 'utf8'));

function load() {
  const context = {};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(gui, 'arena-banners.js'), 'utf8'), context);
  context.ArenaBanners.setConfig(config);
  return context.ArenaBanners;
}

test('the settings cover every arena picture and the real titles add up', () => {
  const files = fs.readdirSync(path.join(gui, 'assets/arenas')).filter((name) => name.endsWith('.jpg')).sort();
  assert.deepEqual(Object.keys(config.pictures).sort(), files);
  for (const [file, spot] of Object.entries(config.pictures)) {
    if (spot) assert.ok(spot.clear[0] > 0.2 && spot.clear[0] < spot.clear[1] && spot.clear[1] < 0.8, file);
  }
  assert.equal(config.real.BOS.years.length, 18);
  assert.equal(config.real.LAL.years.length, 17);
  assert.equal(config.real.IND.label, 'ABA CHAMPIONS');
  assert.equal(config.real.CHA, undefined, 'no titles, no banners');
  const nba = Object.values(config.real).filter((row) => row.label === 'WORLD CHAMPIONS').flatMap((row) => row.years);
  assert.equal(nba.length, 79, 'every NBA title since 1947 but the defunct Baltimore Bullets\' 1948');
  assert.equal(new Set(nba).size, 79, 'one champion a year');
});

test('your banners are the real titles plus those won in the save, oldest first, once each', () => {
  const banners = load();
  assert.deepEqual([...banners.yearsFor('WAS', ['2030', '1978']).years], ['1978', '2030']);
  assert.deepEqual([...banners.yearsFor('MEM', ['2029']).years], ['2029']);
  assert.deepEqual([...banners.yearsFor('MEM').years], []);
});

test('a picture with no roof in view or real banners already keeps the plain file', () => {
  const banners = load();
  assert.equal(banners.keyFor('DET', 'DET.jpg', '/a/DET.jpg', []), '/a/DET.jpg');
  assert.equal(banners.keyFor('MEM', 'MEM.jpg', '/a/MEM.jpg', []), '/a/MEM.jpg', 'no titles: nothing painted');
  assert.equal(banners.keyFor('MEM', 'MEM.jpg', '/a/MEM.jpg', ['2029']), '/a/MEM.jpg|2029');
  assert.equal(banners.keyFor('BOS', 'BOS.jpg', '/a/BOS.jpg', ['2031']).split('|')[1].split(',').length, 19, 'a new title changes the picture');
});

test('banners hang beside the scoreboard, never over it, in two rows, every title hung', () => {
  const banners = load();
  for (const count of [1, 2, 7, 19]) {
    const clear = [0.4, 0.62], w = 1600;
    const spots = banners.layout(count, w, clear);
    const all = [...spots.front, ...spots.back];
    const rows = banners.rows(Array.from({length: count}, (_, i) => String(1950 + i)), spots.back.length);
    assert.equal(rows.front.length + rows.back.length, count);
    assert.ok(rows.front.length <= spots.front.length && rows.back.length <= spots.back.length, `room for ${count}`);
    for (const spot of all) assert.ok(spot.x < clear[0] * w || spot.x > clear[1] * w, `${count}: ${spot.x}`);
  }
  // A few titles hang together on the right of the scoreboard (the left is behind the sidebar), not spread across the roof.
  const two = banners.layout(2, 1600, [0.4, 0.62]).front;
  assert.ok(Math.abs(two[0].x - 0.62 * 1600) < 160);
  assert.ok(two.every((spot) => spot.x > 0.62 * 1600));
  // Nothing spills to the left while the right has room (up to five front banners here).
  const eleven = banners.layout(9, 1600, [0.4, 0.62]);
  assert.ok([...eleven.front, ...eleven.back].every((spot) => spot.x > 0.62 * 1600), 'nine titles still hang on the right');
});
