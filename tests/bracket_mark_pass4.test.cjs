// Pass 4 (2026-12-14): a playoff update redraws the bracket, and your series keeps its mark (data-yours) at once.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const source = fs.readFileSync('src/nba_gm_data/gui/app-sim.js', 'utf8');
const start = source.indexOf('function markYourSeries');
const end = source.indexOf('globalThis.markYourSeries');
assert.ok(start > 0 && end > start);
const fn = new Function('state', source.slice(start, end) + '\nreturn markYourSeries;');
const card = (ids) => {
  const rows = ids.map((id) => ({dataset: {teamId: id}}));
  return {dataset: {}, querySelectorAll: () => rows};
};
test('marks only the series with your team and clears stale marks', () => {
  const mark = fn({home: {save: {user_team: {id: 'WAS'}}}});
  const mine = card(['WAS', 'BOS']), other = card(['LAL', 'DEN']);
  other.dataset.yours = 'true';
  mark({querySelectorAll: () => [mine, other]});
  assert.equal(mine.dataset.yours, 'true');
  assert.equal(other.dataset.yours, undefined);
});
test('a redrawn bracket with no user team marks nothing', () => {
  const mark = fn({home: {save: {}}});
  const c = card(['WAS']);
  mark({querySelectorAll: () => [c]});
  assert.equal(c.dataset.yours, undefined);
});
test('the preseason outlook shows its first slide before the scouting look-up returns', () => {
  const sim = fs.readFileSync('src/nba_gm_data/gui/app-sim.js', 'utf8');
  const at = sim.indexOf('async function openSeasonSlideshow');
  const body = sim.slice(at, sim.indexOf('function openLatestSeasonSlideshow'));
  assert.ok(body.indexOf('SeasonSlideshow.present(') < body.indexOf('addProspectWatchScouting('), 'present comes before the scouting look-up');
  assert.doesNotMatch(body, /await addProspectWatchScouting/);
  assert.match(fs.readFileSync('src/nba_gm_data/gui/season-slideshow.js', 'utf8'), /redrawIfOn/);
});
