const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function load() {
  const box = {innerHTML: '', dataset: {}};
  const calls = [];
  const document = {getElementById: (id) => (id === 'startupTeamPreview' ? box : null)};
  const context = vm.createContext({
    document, window: {}, action: async (name) => { calls.push(name); return {teams: {GSW: {
      starters: [{name: 'Stephen Curry', position: 'PG', age: 38, overall: 84.8, headshot_url: 'https://x/c.png'}],
      payroll: {total_millions: 232, cap_millions: 165, tax_millions: 200.4, second_apron_millions: 221.7, segments: [{name: 'Stephen Curry', millions: 62.6}, {name: 'Butler', millions: 56.8}]},
      front_office: {general_manager: 'Mike Dunleavy Jr.', head_coach: 'Steve Kerr', owner: 'Joe Lacob'}}}}; },
    escapeHtml: String, escapeAttr: String, ratingInkColor: () => '#fff',
  });
  vm.runInContext(read('startup-team-preview.js'), context);
  return {preview: context.window.TeamPreview, box, calls};
}

test('the team picker shows the starting five, a segmented payroll bar and the front office', async () => {
  const {preview, box, calls} = load();
  preview.show('GSW');
  assert.match(box.innerHTML, /Loading/);
  await preview.ensure();
  assert.deepEqual(calls, ['team_previews']);
  assert.match(box.innerHTML, /Stephen Curry/);
  assert.match(box.innerHTML, />85</, 'the overall is shown rounded, as on the first career screen');
  assert.equal((box.innerHTML.match(/class="stp-seg[" ]/g) || []).length, 2, 'one payroll segment a player');
  assert.equal((box.innerHTML.match(/class="stp-tick/g) || []).length, 3, 'ticks at the cap, the tax line and the second apron');
  assert.match(box.innerHTML, /over the tax line/);
  assert.match(box.innerHTML, /Steve Kerr/);
  preview.show('random');
  assert.match(box.innerHTML, /random team/i);
  await preview.ensure();
  assert.deepEqual(calls, ['team_previews'], 'the details load once');
});

test('the start screen has one still arena picture: no film, no sliding photos', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /startup-video|startup-photo-rail|startup-photo"|startup-channel-static/);
  assert.match(html, /startup-backdrop\.js/);
  assert.match(html, /id="startupTeamPreview"/);
  const css = read('startup.css');
  assert.doesNotMatch(css, /startup-photo-track|startup-video-player|startup-photo-pan/);
  assert.match(css, /body\[data-view="startup"\] #arenaBackdrop > \.arena-layer \{ animation: none !important;/);
  assert.equal(fs.existsSync(path.join(gui, 'startup-video.js')), false);
});

test('with no team chosen the start screen shows the neutral arena, and a team shows its own', () => {
  const shown = [];
  const window = {ArenaBackdrop: {show: (team) => shown.push(team)}, addEventListener() {}};
  const document = {documentElement: {dataset: {}}, getElementById: () => ({hidden: false})};
  new Function('window', 'document', read('startup-backdrop.js'))(window, document);
  window.StartupBackdrop.sync();
  window.StartupBackdrop.selectTeam('BOS');
  window.StartupBackdrop.selectTeam('random');
  assert.deepEqual(shown, ['start', 'BOS', 'start']);
  assert.ok(fs.existsSync(path.join(gui, 'assets/arenas/start.jpg')));
});

test('panels open in one move: width and height together, contents at final width', () => {
  const css = read('startup.css');
  assert.match(css, /transition: width var\(--startup-open\) var\(--gm-ease\), height var\(--startup-open\)/);
  assert.match(css, /\.startup-new-pane \.startup-pane-content \{ width: min\(940px/);
  assert.match(read('startup-cards.js'), /pane\.style\.height = `\$\{to\}px`/);
});

test('the Welcome draws the starting five and depth chart with the outlook\'s Your team board', () => {
  const onboarding = read('app-onboarding.js');
  assert.match(onboarding, /key: "your_team"/);
  assert.match(onboarding, /starting_slot/);
  assert.match(onboarding, /kind: "welcome"/);
  assert.equal(fs.existsSync(path.join(gui, 'app-onboarding.js')), true);
  assert.doesNotMatch(read('progress.css'), /first-run/, 'the old four-screen welcome styles are gone');
});
