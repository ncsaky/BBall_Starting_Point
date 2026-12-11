// The player card's banner additions (UI notes 10, 11, 13; 2026-12-11) and the career tab's closest players (note 12).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function load(extra = {}) {
  const context = {window: {}, state: {currentSave: 'a.json', home: {save: {current_date: '2027-12-03'}}}, ...extra};
  vm.createContext(context);
  vm.runInContext(read('player-banner.js'), context);
  return context.window.PlayerBanner;
}

const jokic = {
  player_id: 'player_den-nikola-jokic',
  archetype: {label: 'Glass-Cleaning 3-Level Point Center', words: [
    {word: 'Glass-Cleaning', meaning: 'owns the defensive glass'},
    {word: '3-Level', meaning: 'scores at the rim, from midrange and from three'},
    {word: 'Point Center', meaning: 'a big who runs the offense'}]},
  trophies: [
    {code: 'TITLE', label: 'NBA champion', season: '2022-23'},
    {code: 'MVP', label: 'Most Valuable Player', season: '2020-21'},
    {code: 'MVP', label: 'Most Valuable Player', season: '2021-22'},
    {code: 'ALL_NBA_2', label: 'All-NBA Second Team', season: '2018-19'},
  ],
  injury_now: {label: 'Knee sprain', return_date: '2027-12-11', games_left: 3, severity: 'minor'},
};

test('the label heads the banner, and hovering it says what each word means', () => {
  const banner = load();
  const html = banner.headline(jokic);
  assert.match(html, /^<p class="pb-headline"><span class="pb-archetype"[^>]*>Glass-Cleaning 3-Level Point Center<\/span>/);
  assert.match(html, /title="Glass-Cleaning: owns the defensive glass&#10;|title="Glass-Cleaning: owns the defensive glass\n/);
  assert.equal(banner.headline({}), '', 'no label and no trophies: no line at all');
});

test('one ribbon per award and a cup per title, each naming the award and season on hover', () => {
  const html = load().trophies(jokic);
  assert.equal((html.match(/class="pb-trophy /g) || []).length, 4);
  assert.equal((html.match(/is-title/g) || []).length, 1);
  assert.match(html, /title="NBA champion · 22-23"/);
  assert.match(html, /title="Most Valuable Player · 21-22"/);
  assert.match(html, /aria-label="Trophy case: 1 × NBA champion, 2 × Most Valuable Player, 1 × All-NBA Second Team"/);
  assert.equal(load().trophies({trophies: []}), '');
});

test('the injury line names the injury, the expected return and about how many games', () => {
  const html = load({formatDashboardShortDate: (date) => (date === '2027-12-11' ? 'Dec 11' : date)}).injury(jokic);
  assert.match(html, /class="pb-injury"/);
  assert.match(html, /class="season-injury-status"/, 'the same red cross as the game\'s other injury marks');
  assert.match(html, /Out: Knee sprain · back Dec 11 \(about 3 games\)/);
  assert.equal(load().injury({injury_now: null}), '', 'healthy: no line');
});

test('closest players: a placeholder until the answer comes, then three buttons that open each card', () => {
  const banner = load();
  assert.match(banner.closest(jokic), /data-pb-closest="player_den-nikola-jokic"/);
  assert.match(banner.closest(jokic), /Finding them/);
  assert.equal(banner.closest({player_id: 'x', is_prospect: true}), '', 'prospects have no closest players');
  const rows = banner.closestRows([
    {player_id: 'player_hou-alperen-sengun', name: 'Alperen Sengun', label: 'Post-Scoring Point Center', likeness: 80},
    {player_id: 'player_min-karl-anthony-towns', name: 'Karl-Anthony Towns', label: 'Stretch Post Scorer', likeness: 80},
    {player_id: 'player_phi-joel-embiid', name: 'Joel Embiid', label: 'Mid-Post Bully', likeness: 75},
  ]);
  assert.equal((rows.match(/data-closest-player=/g) || []).length, 3);
  assert.match(rows, /<b>Alperen Sengun<\/b><small>Post-Scoring Point Center<\/small>/);
  assert.match(banner.closestRows([]), /No close matches/);
});

test('the card and career page include the additions, and the page loads the files', () => {
  assert.match(read('app-player-card.js'), /PlayerBanner\?\.headline\?\.\(detail\)/);
  assert.match(read('app-player-card.js'), /PlayerBanner\?\.injury\?\.\(detail\)/);
  assert.match(read('player-career.js'), /PlayerBanner\?\.closest\?\.\(detail\)/);
  const index = read('index.html');
  assert.match(index, /<link rel="stylesheet" href="\/player-banner\.css\?v=[^"]+"/);
  assert.ok(index.indexOf('/player-banner.js') < index.indexOf('/player-career.js'), 'banner script loads before the career page');
});
