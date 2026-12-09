const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const source = fs.readFileSync(path.join(gui, 'app-onboarding.js'), 'utf8');

// Runs app-onboarding.js in a bare context with a fake page, storage and state.
function load({save = '/saves/a.json', tipsOff = false, modal = null} = {}) {
  const store = new Map(tipsOff ? [['nbaGmTipsOff', '1']] : []);
  const listeners = {};
  const body = [];
  const toasts = [];
  const fakeDocument = {
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    getElementById: (id) => body.find((el) => el.id === id) || null,
    createElement: () => ({
      id: '', className: '', innerHTML: '', attrs: {},
      setAttribute(name, value) { this.attrs[name] = value; },
      remove() { const i = body.indexOf(this); if (i >= 0) body.splice(i, 1); },
    }),
    body: {append: (el) => body.push(el)},
    querySelector: () => null,
  };
  const context = {
    state: {currentSave: save, view: 'dashboard', modal, home: {save: {phase: 'preseason', season: '2026-27'}}, data: {}},
    localStorage: {getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k)},
    document: fakeDocument, window: {setTimeout: (fn) => { fn(); return 1; }}, setTimeout, clearTimeout, JSON,
    escapeHtml: (value) => String(value), showToast: (text) => toasts.push(text), globalThis: {}, userTeam: () => 'MIL',
  };
  vm.createContext(context);
  vm.runInContext(`${source}\nglobalThis.__api = {guideRead, guideWrite, guideMarkNewSave, welcomeDue, welcomeTeamSlide, welcomeSlideshowData, addProspectWatchScouting, outlookSlidesFor, maybeShowPageTip, hidePageTip, tipsOn, setTipsOn, resetPageTips, PAGE_TIPS, TOUR_STEPS};`, context);
  return {api: context.globalThis.__api || vm.runInContext('globalThis.__api', context), context, body, store, listeners, toasts};
}

test('the Welcome is due once on a new save and never on an older one', () => {
  const {api, context} = load();
  assert.equal(api.welcomeDue(), false, 'a save that was not just created has no Welcome waiting');
  api.guideMarkNewSave('/saves/new.json');
  context.state.currentSave = '/saves/new.json';
  assert.equal(api.welcomeDue(), true);
  api.guideWrite({welcome: true, due: false});
  assert.equal(api.welcomeDue(), false, 'seen once, it does not come back');
  context.state.currentSave = '/saves/second-new.json';
  assert.equal(api.welcomeDue(), false, 'seen state is per save: another save is its own');
  api.guideMarkNewSave('/saves/second-new.json');
  assert.equal(api.welcomeDue(), true, 'every new save gets its own Welcome');
});

test('the outlook retains its full slides when replayed', () => {
  const {api, context} = load();
  const slides = ['power', 'your_team', 'team_profile', 'contracts', 'storylines'].map((key) => ({key}));
  assert.equal(api.outlookSlidesFor(slides).length, 5, 'an older save keeps its outlook as it was');
  api.guideWrite({welcomeTeam: true});
  assert.equal(api.outlookSlidesFor(slides).length, 5);
  context.state.currentSave = '/saves/other.json';
  assert.equal(api.outlookSlidesFor(slides).length, 5);
});

test('the Welcome includes the outlook without repeating the team slides', async () => {
  const {api, context} = load();
  context.dashboardTeamName = () => 'Milwaukee Bucks';
  context.rosterRows = () => [];
  context.playerOverallToday = () => ({});
  context.savePayload = () => ({});
  context.action = async () => ({slideshow: {slides: ['power', 'your_team', 'team_profile', 'contracts', 'storylines'].map(key => ({key}))}});
  const data = await api.welcomeSlideshowData();
  assert.equal(data.slides.map(slide => slide.key).join(','), 'title,your_team,team_profile,contracts,power,storylines');
  assert.equal(data.outlook_included, true);
});

test('the Welcome team slide includes players outside the projected rotation', () => {
  const {api, context} = load();
  const players = Array.from({length: 15}, (_, i) => ({id: `p${i}`, starting_slot: i < 5 ? i + 1 : 0, minutes_projection: i < 10 ? 20 : 0}));
  context.rosterRows = () => players;
  context.playerOverallToday = () => ({healthy: 75});
  context.dashboardTeamName = () => 'Milwaukee Bucks';
  const slide = api.welcomeTeamSlide();
  assert.equal(slide.rotation.length, 15);
  assert.equal(slide.starters.length, 5);
  assert.equal(slide.rotation.find(p => p.id === 'p14').minutes, 0);
});

test('prospect watch uses the current scouts and does not mix them into an older outlook', async () => {
  const {api, context} = load();
  context.savePayload = () => ({});
  context.heightFromRow = (row) => row.height;
  context.action = async () => ({entries: [{prospect: {id: 'p1', height: `6'8"`, current_ability: 99}, scout_display: {now: 71, ceiling: 85, floor: 62, potential: 79}}]});
  const slides = [{key: 'prospects', prospects: [{id: 'p1'}, {id: 'p2'}]}];
  const enriched = await api.addProspectWatchScouting(slides, '2026-27');
  assert.equal(enriched[0].prospects[0].scout_now, 71);
  assert.equal(enriched[0].prospects[0].height, `6'8"`);
  assert.equal(enriched[0].prospects[0].scout_peak, 79);
  assert.equal(enriched[0].prospects[1].scout_now, undefined);
  assert.equal(await api.addProspectWatchScouting(slides, '2025-26'), slides);
});

test('a page tip shows once per save, can be dismissed for good, and can be reset', () => {
  const {api, body, context} = load();
  api.maybeShowPageTip('trades');
  assert.equal(body.length, 1);
  assert.match(body[0].innerHTML, /Trade Finder suggests deals/);
  assert.match(body[0].innerHTML, /data-page-tip="ok"/);
  assert.match(body[0].innerHTML, /data-page-tip="off"/);
  api.maybeShowPageTip('home');
  assert.equal(body.length, 0, 'leaving the page removes the note; Home has none');
  api.maybeShowPageTip('trades');
  assert.equal(body.length, 0, 'already shown in this save');
  context.state.currentSave = '/saves/other.json';
  api.maybeShowPageTip('trades');
  assert.equal(body.length, 1, 'another save shows it again');
  api.setTipsOn(false);
  assert.equal(body.length, 0, 'turning tips off removes the open note');
  api.maybeShowPageTip('minutes');
  assert.equal(body.length, 0, 'no tips while off');
  api.resetPageTips();
  assert.equal(api.tipsOn(), true, 'reset turns tips back on');
  api.maybeShowPageTip('minutes');
  assert.equal(body.length, 1);
  api.guideWrite({tips: {}});
  api.maybeShowPageTip('trades');
  assert.equal(body.length, 1);
});

test('a tip waits for the Welcome and for open windows', () => {
  const blocked = load({modal: {kind: 'dashboardSettings'}});
  blocked.api.maybeShowPageTip('trades');
  assert.equal(blocked.body.length, 0);
  const fresh = load();
  fresh.api.guideMarkNewSave('/saves/a.json');
  fresh.api.maybeShowPageTip('trades');
  assert.equal(fresh.body.length, 0, 'the Welcome comes first');
  assert.equal(fresh.api.guideRead().tips, undefined, 'a tip that did not show is not marked seen');
});

test('tips cover Trades, Minutes, Free agency, Contracts and Draft; the tour has seven short steps that stay on Home', () => {
  const {api} = load();
  for (const id of ['trades', 'minutes', 'free-agency', 'contracts', 'draft-room']) assert.ok(api.PAGE_TIPS[id], id);
  assert.equal(api.TOUR_STEPS.length, 7);
  assert.deepEqual(Array.from(api.TOUR_STEPS.slice(0, 2), (step) => [step.title, step.target[0]]), [['Home', '.pages-full-holder.is-strip'], ['Tools', '.pages-tools']], 'Home\'s one sideways page and the tools, not pages');
  for (const step of api.TOUR_STEPS) { assert.equal(step.page, undefined, `${step.title} opens no page`); assert.ok(!step.target.includes('.pages-nav'), `${step.title} points at something on screen`); }
  for (const step of api.TOUR_STEPS) assert.ok(step.body.length < 130, `${step.title} stays short`);
  for (const tip of Object.values(api.PAGE_TIPS)) assert.ok(tip.length < 130);
});

test('the Welcome, tour and tips can be reached again, and tips have a switch', () => {
  const league = fs.readFileSync(path.join(gui, 'app-league-modals.js'), 'utf8');
  assert.match(league, /data-welcome-open>Welcome/);
  assert.match(league, /data-replay-tutorial>Quick tour/);
  assert.match(league, /data-tips-choice/);
  assert.match(league, /data-tips-reset>Show page tips again/);
  assert.match(league, /data-season-slideshow="welcome"/, 'the Welcome is always the first entry in Slideshows');
  const app = fs.readFileSync(path.join(gui, 'app.js'), 'utf8');
  assert.match(app, /label:"Welcome slideshow"/);
  assert.match(app, /label:"Quick tour"/);
  const pages = fs.readFileSync(path.join(gui, 'card-pages.js'), 'utf8');
  assert.match(league, /data-settings-slideshows>Slideshows/, 'Slideshows are replayed from Settings > Help');
  assert.doesNotMatch(pages, /slideshowsButton/, 'the sidebar no longer has a Slideshows button');
  const slideshow = fs.readFileSync(path.join(gui, 'season-slideshow.js'), 'utf8');
  assert.match(slideshow, /welcome: "WELCOME"/);
});
