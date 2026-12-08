// Pages layout (branch sidebar-pages): every board card has a page, the pages stylesheet loads last, and the layout
// choice is a remembered preference.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const read = (name) => fs.readFileSync(path.join(gui, name), 'utf8');

function load(stored = {}) {
  const storage = new Map(Object.entries(stored));
  const html = {dataset: {}};
  const context = {
    window: {}, structuredClone, document: {documentElement: html},
    localStorage: {getItem: (key) => storage.has(key) ? storage.get(key) : null, setItem: (key, value) => storage.set(key, String(value))},
  };
  vm.createContext(context);
  vm.runInContext(read('card-pages.js'), context);
  return {pages: context.window.CardPages, html, storage};
}

test('every card the board can float has a page', () => {
  const source = read('card-board.js');
  const block = (name) => source.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n  \\];`))[1];
  const ids = [...`${block('CARDS')}${block('ASSET_CARDS')}`.matchAll(/\["([a-z-]+)", "/g)].map((match) => match[1]);
  assert.ok(ids.length >= 26, 'the board card lists were found');
  const {pages} = load();
  // The four profile cards (radars, factors, weekly efficiency) are drawn inside the Profile page (team-profile.js);
  // the standings are a pop-up opened from Home; the week calendar gave way to the month on Today (2026-12-07).
  // The staff room is the Hire and fire pop-up on Home (2026-12-07).
  const folded = new Set(['offense', 'defense', 'factors', 'efficiency', 'standings', 'week', 'staff']);
  for (const id of ids) assert.ok(folded.has(id) || pages.PAGE_CARD_IDS.has(id), `${id} is on a page`);
  for (const id of ['phase-cutdown-decision', 'phase-set_roster-checklist', 'phase-playoffs-bracket', 'phase-draft-board', 'phase-free_agency-market', 'phase-fantasy_draft-board']) {
    assert.ok(pages.PAGE_CARD_IDS.has(id), `${id} is on a page`);
  }
});

test('pages have unique ids, a sidebar group and a label', () => {
  const {pages} = load();
  const ids = pages.PAGES.map((page) => page.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const page of pages.PAGES) {
    assert.ok(['now', 'home', 'team', 'office', 'league'].includes(page.group), page.id);
    assert.ok(page.label, page.id);
    assert.ok(page.layout || page.slideshow, page.id);
  }
  for (const id of ['home', 'players', 'payroll', 'trades', 'outlook']) assert.ok(ids.includes(id), id);
});

test('pages are the default layout and the choice is remembered', () => {
  let {pages, html} = load();
  assert.equal(pages.enabled(), true);
  assert.equal(html.dataset.layout, 'pages');
  pages.setMode('board');
  assert.equal(html.dataset.layout, 'board');
  assert.equal(pages.enabled(), false);
  ({pages, html} = load({nbaGmLayoutMode: 'board'}));
  assert.equal(pages.enabled(), false);
  assert.equal(html.dataset.layout, 'board');
});

test('the pages stylesheet loads last and the module right after the board', () => {
  const html = read('index.html');
  const sheets = [...html.matchAll(/href="\/([^"?]+\.css)/g)].map((match) => match[1]);
  assert.equal(sheets.at(-1), 'card-pages.css');
  const scripts = [...html.matchAll(/src="\/([^"?]+\.js)/g)].map((match) => match[1]);
  assert.equal(scripts.indexOf('card-pages.js'), scripts.indexOf('card-board.js') + 1);
});

test('the board keeps its pop-ups inside the page area and hands page cards to the pages', () => {
  const board = read('card-board.js');
  assert.match(board, /const canvasScale = \(\) => \(window\.CardPages\?\.enabled\?\.\(\) \? 1 : CANVAS_SCALE\);/);
  assert.match(board, /if \(pages\?\.owns\(id\)\) return pages\.paint\(id\);/);
  assert.match(board, /if \(pages\?\.owns\(id\)\) \{ pages\.show\(id\); return; \}/);
  assert.match(board, /nbaGmCardBoard:v1:\$\{pagesMode \? "pages:" : ""\}/);
});

test('step screens stay out of the sidebar and the footer sits outside the page', () => {
  const {pages} = load();
  const steps = pages.PAGES.filter((page) => page.step).map((page) => page.id);
  assert.equal(steps.slice(-2).join(), 'roster-moves,set-roster', 'the preseason ends on Set The Roster');
  // The draft, the checklist and free agency are Home tabs while they are on (user, 2026-11-26), not step screens.
  for (const id of ['draft-room', 'free-agency', 'free-agency-checklist']) {
    const page = pages.PAGES.find((item) => item.id === id);
    assert.ok(!steps.includes(id), id);
    assert.equal(page.group, 'home', id);
    assert.equal(page.phaseHome, true, id);
  }
  const source = read('card-pages.js');
  assert.doesNotMatch(source, /\["now", ""\]/);
  assert.match(source, /<\/div>\n\s*<footer class="pages-foot">/);
});

test('a player is a page of the app, not a pop-up window', () => {
  const board = read('card-board.js'), source = read('card-pages.js');
  assert.match(board, /const isPlayerPage = \(id\) => Boolean\(pages\) && String\(id\)\.startsWith\("player-card-"\)/);
  assert.match(board, /pages\.showDetail\(id\);/);
  assert.match(board, /clipboard-player-card--coach/, 'coach cards stay pop-ups');
  assert.match(source, /data-pages-detail-back/);
  assert.match(source, /event\.key === "Escape" && currentPage === DETAIL/);
  // A player's page is headed like any other: his name is the title and his card's own pages are the tabs.
  assert.doesNotMatch(read('card-pages.css'), /\.pages-shell\.is-detail \.pages-title \{ display: none; \}/);
  assert.match(source, /function renderDetailHead\(frame\) \{/);
  assert.match(source, /\(frame\?\.querySelector\("\.approved-profile-name h3"\) \|\| frame\?\.querySelector\("\.approved-profile-name"\)\)\?\.textContent\.trim\(\)/, 'only the name, not his bio lines');
  assert.match(source, /data-pages-card-page="\$\{index\}" aria-selected="\$\{!page\.hidden\}"/);
  assert.match(source, /const short = \(title\) => String\(title \|\| ""\)\.split\(\/\[,&\]\/\)\[0\]\.trim\(\);/, '"Season, Games & Contract" reads "Season"');
  assert.match(source, /holder\?\._showPlayerCardPage\(Number\(cardTab\.dataset\.pagesCardPage\)\);/, 'a tab shows that page of his card');
  assert.match(source, /detailWatch\.observe\(frame, \{childList: true, subtree: true, attributes: true, attributeFilter: \["hidden"\]\}\);/, 'the header follows the card as it fills in');
});

// ---- UI polish pass, Stage B: Home is the progress screen, one button moves time, a four-screen welcome, sounds.
function loadProgress(save, extra = {}) {
  const context = {
    document: {addEventListener() {}},
    state: {home: {save}, data: extra.data || {}, hydrating: false, draftPresentationStage: extra.stage || ''},
    dashboardPhaseKind: () => extra.kind || '', requiredClipboardDecision: () => extra.required || '',
    offseasonCalendar: () => extra.dates || {}, tradeDeadlineDate: () => '2027-02-05',
    teamLabel: (team) => String(team?.abbrev || team || ''), userTeam: () => 'PHI', rosterRows: () => [],
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read('progress.js'), context);
  return context.window.GameProgress;
}
const baseSave = (patch) => ({phase: 'regular_season', current_date: '2026-12-25', pending_counts: {}, legal_actions: ['trades', 'extensions', 'advance'], user_team_record: {wins: 16, losses: 12}, ...patch});

test('every phase of the save has a step on the year strip', () => {
  const progress = loadProgress(baseSave());
  assert.equal(progress.YEAR.length, 7);
  for (const phase of ['fantasy_draft', 'preseason', 'regular_season', 'play_in', 'playoffs', 'draft_lottery', 'draft', 're_signing', 'free_agency', 'offseason', 'training_camp']) {
    const rule = progress.PHASES[phase];
    assert.ok(rule && rule.title && rule.step >= 0 && rule.step < 7, phase);
  }
});

test('in season the one button sims to the next game, with a week and a month beside it', () => {
  const progress = loadProgress(baseSave(), {data: {dashboard: {next_games: [{date: '2026-12-28', is_home: false, opponent_team: 'OKC'}], extension_window_open: true}}});
  const dock = progress.dock(progress.context());
  assert.equal(dock.main.label, 'Sim to next game');
  assert.equal(dock.main.sub, 'to Dec 28 · at OKC');
  assert.match(dock.main.attrs, /data-advance="next-game" data-advance-date="2026-12-28"/);
  assert.equal(dock.more.map((button) => button.label).join(), 'Week,Month');
  assert.equal(dock.main.blocked, false);
  const markup = progress.dockMarkup();
  assert.ok(markup.indexOf('progress-more') < markup.indexOf('progress-go'), 'the main button comes last (far right)');
  assert.equal(progress.heading(progress.context()).sub, '16 – 12');
});

test('a job that blocks the clock is first in the list and named by the button', () => {
  const save = baseSave({phase: 'preseason', current_date: '2027-10-20', pending_counts: {roster_minimum: 1}});
  const progress = loadProgress(save, {required: 'cutdown', kind: 'cutdown', data: {cutdown: {short: {count: 13, minimum: 14}}}});
  const context = progress.context();
  const jobs = progress.jobs(context);
  assert.equal(jobs[0].kind, 'must');
  assert.equal(jobs[0].label, 'Sign 1 more player');
  assert.equal(jobs[0].detail, '13 of 14');
  const dock = progress.dock(context);
  assert.equal(dock.main.label, 'Sign 1 more player');
  assert.equal(dock.main.blocked, true);
  assert.match(dock.main.attrs, /data-pages-go="roster-moves"/);
  assert.doesNotMatch(dock.main.attrs, /data-advance|data-phase-command/, 'a blocked button never moves time');
  assert.match(progress.dockMarkup(), /class="ui-command progress-go is-blocked"/);
  // Two short: the game's pending figure is still 1.
  const two = loadProgress(save, {required: 'cutdown', kind: 'cutdown', data: {cutdown: {short: {count: 12, minimum: 14}}}});
  assert.equal(two.jobs(two.context())[0].label, 'Sign 2 more players');
  assert.equal(progress.blockingKey(), 'Sign 1 more player');
});

test('preseason groups rookie jobs by kind and uses the earliest open deadline', () => {
  const save = baseSave({phase: 'preseason', current_date: '2026-10-20'});
  const items = [
    {kind: 'rookie_extension', name: 'Anthony Black', status: 'open', deadline: '2026-10-20'},
    {kind: 'rookie_extension', name: 'Another player', status: 'open', deadline: '2026-10-21'},
    {kind: 'rookie_option', name: 'Tristan da Silva', status: 'pending', deadline: '2026-11-02'},
    {kind: 'rookie_option', name: 'Jase Richardson', status: 'pending', deadline: '2026-11-03'},
    {kind: 'rookie_option', name: 'Already decided', status: 'done', deadline: '2026-10-19'},
  ];
  const progress = loadProgress(save, {data: {setRoster: {items}}});
  const context = progress.context();
  const jobs = progress.jobs(context).filter(job => job.go?.page === 'set-roster').sort((a, b) => b.label.localeCompare(a.label));
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].label, 'Rookie options: 2');
  assert.equal(jobs[0].kind, 'open', 'options are due Nov 2: they do not hold the season');
  assert.equal(jobs[0].detail, 'next due Nov 2');
  assert.equal(jobs[1].label, 'Rookie extensions: 2');
  assert.equal(jobs[1].kind, 'open');
  assert.equal(jobs[1].detail, 'due today');
  assert.equal(progress.dock(context).main.blocked, false, 'only the opening roster can hold the start of the season');
  assert.equal(progress.blockingKey(), '');
  assert.doesNotMatch(progress.listMarkup(), /Tristan|Richardson|Anthony Black/);
});

test('rookie options stay on the list through opening week and warn on their deadline day', () => {
  const items = [{kind: 'rookie_option', name: 'A', status: 'pending', deadline: '2026-11-02'},
                 {kind: 'roster', status: 'done', count: 15, target: 15}];
  const early = loadProgress(baseSave({phase: 'regular_season', current_date: '2026-10-28'}), {data: {setRoster: {items}}});
  const list = early.jobs(early.context()).filter(job => job.label === 'Rookie option: 1');
  assert.equal(list.length, 1);
  assert.equal(list[0].kind, 'open');
  assert.equal(list[0].detail, 'by Nov 2');
  assert.equal(early.blockingKey(), '');
  const due = loadProgress(baseSave({phase: 'regular_season', current_date: '2026-11-02'}), {data: {setRoster: {items}}});
  const job = due.jobs(due.context()).find(row => row.label === 'Rookie option: 1');
  assert.equal(job.kind, 'warn');
  assert.equal(job.detail, 'due today');
});

test('deadline day: the list warns and the button says what it closes', () => {
  const progress = loadProgress(baseSave({current_date: '2027-02-05'}));
  const context = progress.context();
  assert.equal(progress.heading(context).title, 'Trade deadline');
  assert.equal(progress.jobs(context)[0].kind, 'warn');
  assert.equal(progress.dock(context).main.label, 'Sim past the deadline');
  assert.match(require('./app_source.cjs')(), /if \(firstRunLayout\(\)\) return landHomeForStop\("The sim stopped: today is the trade deadline\."\);/);
});

test('closed actions show as closed rows, from the save\'s own legal actions', () => {
  const progress = loadProgress(baseSave({phase: 'playoffs', current_date: '2027-04-30', legal_actions: ['extensions', 'advance']}), {kind: 'playoffs'});
  const jobs = progress.jobs(progress.context());
  const trades = jobs.find((job) => job.label === 'Trades');
  assert.equal(trades.kind, 'shut');
  assert.equal(trades.go, null);
  assert.equal(jobs.at(-1).kind, 'shut', 'closed rows come last');
  assert.equal(progress.dock(progress.context()).main.label, 'Sim one game per series');
});

test('the sidebar carries the phase and the to-do list; Home lands first, and step screens lead back to it', () => {
  const {pages} = load();
  // Only a few pages in the sidebar (user, 2026-11-26); everything else is a tab of one of them.
  assert.deepEqual(Array.from(pages.GROUPS, ([id]) => id), ['home', 'team', 'office', 'league']);
  const tabs = (group) => Array.from(pages.PAGES).filter((page) => page.group === group).map((page) => page.id);
  // Home: the phase's own tabs first (listed only in their phase), then Today, the Players table's views and Schedule.
  assert.deepEqual(tabs('home'), ['draft-room', 'fantasy-draft', 'free-agency-checklist', 'free-agency', 'home-playoffs', 'home', 'players']);  // Schedule and the One page preview are gone: Home itself scrolls sideways (2026-12-07)
  assert.match(read('card-pages.js'), /const homeId = \(\) => visiblePages\(\)\.find\(page => page\.phaseHome/, 'Home lands on the phase tab while one is on');
  assert.deepEqual(tabs('team'), ['development', 'identity', 'profile']);
  assert.deepEqual(tabs('office'), ['payroll', 'trades', 'scouting']);
  for (const id of ['news', 'awards', 'playoffs', 'playoff-stats']) assert.ok(tabs('league').includes(id), id);
  const source = read('card-pages.js');
  assert.match(source, /progressEl\.className = "pages-progress";/);
  assert.match(source, /progressEl\.querySelector\("\.progress-rail"\)\.innerHTML = progress\(\)\.listMarkup\(/, 'the to-do list is in the sidebar, on every page');
  assert.match(source, /class="pages-tabs" role="tablist"/);
  assert.match(source, /if \(!stays \|\| newlyBlocked \|\| called\) return homeId\(\);/);
  assert.match(source, /class="pages-control pages-step-home" data-pages-go="\$\{back\}"/);
  assert.match(source, /previous === "set-roster" \? "set-roster" : "home"/);
  assert.doesNotMatch(source, /pages-step-back|Continue: |nbaGmPage:v1|is-progress|progress-area/, 'no step-to-step buttons, no remembered page across loads, no list on the page');
  assert.match(read('assets-desktop.js'), /phaseCommands:\(window\.CardPages\?\.enabled\?\.\(\) && window\.GameProgress\?\.dockMarkup\(\)\) \|\| clipboardPhaseCommands\(\)/);
});

test('the Welcome is a slideshow opened by itself on a new save, the outlook follows it, then the Quick tour', () => {
  const app = require('./app_source.cjs')();
  const onboarding = read('app-onboarding.js');
  assert.match(onboarding, /const TOUR_STEPS = \[/);
  assert.equal((onboarding.slice(onboarding.indexOf('const TOUR_STEPS'), onboarding.indexOf('];', onboarding.indexOf('const TOUR_STEPS'))).match(/\{title:/g) || []).length, 7);
  assert.match(app, /const tutorialSteps = \(\) => \(firstRunLayout\(\) \? TOUR_STEPS : GAME_TUTORIAL_STEPS\);/);
  assert.match(app, /if \(welcomeDue\(\)\) return;/, 'the outlook waits for the Welcome');
  assert.match(app, /guideMarkNewSave\(state\.currentSave\)/, 'a new save asks for its Welcome');
  assert.match(onboarding, /if \(welcomeDue\(\)\) \{ openWelcomeLocked\(\); return; \}/);
  assert.match(onboarding, /openWelcome\(\{auto: true\}\)\.then\(release, release\)/);
  assert.doesNotMatch(app, /FIRST_RUN_STEPS|renderFirstRun|TUTORIAL_COMPLETED_KEY|queueFirstRunTutorial|PAGES_TUTORIAL_STEPS/);
  for (const id of ['minutes', 'signals', 'development', 'staff', 'week', 'efficiency']) assert.match(app.slice(app.indexOf('const PAGE_SECTION_TIPS'), app.indexOf('function firstRunLayout')), new RegExp(`\\b${id}: "`), `the ${id} tip is kept behind its i mark`);
  assert.match(read('card-pages.js'), /PAGE_SECTION_TIPS\[item\.id\]/);
});

test('sound is made in the browser, on and quiet by default, clicks off, with switches in Settings', () => {
  const listeners = {};
  const context = {document: {hidden: false, addEventListener: (type, fn) => { listeners[type] = fn; }}, localStorage: {getItem: () => null, setItem() {}}, Date, Math, JSON};
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read('sound.js'), context);
  const sound = context.window.GameSound;
  assert.deepEqual({...sound.settings()}, {on: true, volume: 40, clicks: false});
  for (const name of ['continue', 'win', 'loss', 'must', 'deal', 'pick', 'reveal', 'blocked', 'news', 'champion', 'click']) assert.ok(sound.names().includes(name), name);
  assert.equal(sound.play('win'), false, 'nothing plays before the player has clicked or pressed a key');
  assert.equal(sound.set({volume: 250}).volume, 100);
  assert.equal(sound.set({on: false}).on, false);
  assert.doesNotMatch(read('sound.js'), /new Audio\(|\.mp3|\.wav|\.ogg|fetch\(/, 'no sound files');
  const app = require('./app_source.cjs')();
  for (const hook of ['data-sound-choice', 'data-sound-volume', 'data-sound-clicks']) assert.ok(app.includes(hook), hook);
  assert.match(app, /globalThis\.GameSound\?\.result\(recordBefore, state\.home\?\.save\?\.user_team_record\);/);
});

test('shared style values: one sheet, loaded first, and no italic or stray weights left in the game\'s stylesheets', () => {
  const tokens = read('tokens.css');
  for (const name of ['--gm-size-page', '--gm-size-row', '--gm-size-small', '--gm-weight-regular', '--gm-weight-semibold', '--gm-weight-bold', '--gm-ink', '--gm-must', '--gm-line-strong', '--gm-radius-card', '--gm-space-5', '--gm-glass-page', '--gm-motion-open', '--gm-ease']) assert.ok(tokens.includes(`${name}:`), name);
  assert.match(tokens, /--gm-size-small: 11px;/, 'the floor is 11px');
  assert.match(tokens, /prefers-reduced-motion: reduce/);
  const html = read('index.html');
  const sheets = [...html.matchAll(/href="\/([^"?]+\.css)/g)].map((match) => match[1]);
  assert.equal(sheets[0], 'tokens.css');
  for (const sheet of sheets.filter((name) => name !== 'tokens.css')) {
    const css = read(sheet);
    assert.doesNotMatch(css, /font-style\s*:\s*(italic|oblique)|\bfont\s*:\s*italic/, `${sheet}: no italic`);
    assert.doesNotMatch(css, /font-weight\s*:\s*(\d{3}|bold|bolder|lighter)\b/, `${sheet}: weights come from the shared values`);
  }
  for (const sheet of ['progress.css', 'full-pages.css']) assert.doesNotMatch(read(sheet).replace(/rgba?\([^)]*\)|#ffb0b0/g, ''), /font-size\s*:\s*\d|font:\s*[^;]*\b\d+px/, `${sheet}: sizes come from the shared values`);
});

// ---- Stage C: pages rebuilt at full size.
const walk = (node, out = []) => { if (!node) return out; out.push(node); for (const item of node.items || []) walk(typeof item === 'string' ? {type: 'card', id: item} : item, out); return out; };
const cardsOf = (layout) => walk(layout).filter((node) => node.type === 'card');

test('Home in season: Today is the front page; your players are one table', () => {
  const {pages} = load();
  const layout = pages.PAGES.find((page) => page.id === 'home').layout({available: () => true});
  assert.ok(layout.full, 'laid out at real sizes, not scaled as one picture');
  // Home scrolls sideways: the front page, your team's depth chart, your staff, the trade block with what teams want,
  // and the upcoming prospects (user, 2026-12-07). The block and the prospects only when they are on offer.
  assert.ok(layout.full.strip, 'Home is a sideways strip');
  assert.deepEqual(cardsOf(layout).map((card) => card.id), ['front', 'depth', 'home-staff', 'team-block', 'team-wants', 'prospects']);
  const bare = pages.PAGES.find((page) => page.id === 'home').layout({available: () => false});
  assert.deepEqual(cardsOf(bare).map((card) => card.id), ['front', 'depth', 'home-staff']);
  const players = pages.PAGES.find((page) => page.id === 'players');
  assert.equal(players.group, 'home');
  assert.deepEqual(Array.from(players.layout({available: () => true}).items, (column) => cardsOf(column).map((card) => card.id)), [['minutes']]);
  assert.match(read('card-board.js'), /\["front", "\.season-front-panel", "Today"\]/);
  assert.match(require('./app_source.cjs')(), /season-front-panel">\$\{globalThis\.CardPages\?\.enabled\?\.\(\) \? globalThis\.HomeFront\?\.markup/);
});

test('roster, stats, contracts and two-way places are views of that table; payroll keeps its chart in proportion; Trades is a full-size tab', () => {
  const {pages} = load();
  for (const id of ['minutes', 'roster', 'stats', 'contracts']) assert.equal(pages.PAGES.find((page) => page.id === id), undefined, `${id} is not a page of its own`);
  const source = read('card-pages.js');
  assert.match(source, /const playersViewFor = \(id\) => \["minutes", "roster", "stats", "contracts"\]\.includes\(id\) \? id\n      : id === "roster-moves" && inSeason\(\) \? "twoway" : null;/, 'old page names open the view');
  const switchHandler = source.slice(source.indexOf('const playersView = event.target.closest("[data-players-view-go]")'), source.indexOf('const cardTab ='));
  assert.doesNotMatch(switchHandler, /showPage|renderDashboard/, 'switching views redraws nothing');
  const css = read('players-table.css');
  for (const view of ['minutes', 'roster', 'stats', 'contracts', 'twoway']) assert.ok(css.includes(`#app#app .season-minutes-panel[data-players-view="${view}"] [data-view]:not([data-view="${view}"])`), view);
  for (const view of ['roster', 'stats', 'contracts', 'twoway']) assert.match(css, new RegExp(`data-players-view="${view}"\\][^{]*\\{\\s*grid-template-columns: 238px 44px 48px 56px 102px 38px `), `${view}: the shared columns keep their widths`);
  const payroll = pages.PAGES.find((page) => page.id === 'payroll').layout({available: () => true});
  assert.ok(payroll.full);
  assert.deepEqual(cardsOf(payroll).map((card) => card.id), ['payroll']);
  assert.equal(cardsOf(payroll)[0].natural, 'fit', 'the payroll chart is enlarged as one piece, never stretched');
  assert.ok(cardsOf(pages.PAGES.find((page) => page.id === 'scouting').layout({available: () => true})).some((card) => card.id === 'picks'), 'the Draft tab keeps the draft assets');
  assert.ok(pages.PAGES.find((page) => page.id === 'trades').layout({available: () => true}).full);
  assert.deepEqual(cardsOf(pages.PAGES.find((page) => page.id === 'trades').layout({available: () => true})).map((card) => card.id), ['league-block', 'team-block', 'team-wants']);
  assert.match(read('assets-desktop.js'), /function leagueBlockGroupSize\(\) \{ return globalThis\.CardPages\?\.enabled\?\.\(\) \? 16 : 6; \}/, 'a page shows sixteen targets a group');
});

test('a full-size page is sized from its area, re-laid when its contents arrive, and its sheet reads the shared values', () => {
  const source = read('card-pages.js');
  assert.match(source, /if \(stage\.pagesFull\) return layoutFull\(el, stage, slots\);/);
  assert.match(source, /small < 1 \? small : large > 1 \? large : 1/, 'scale 1 between the size it fits in and the roomy size');
  assert.match(source, /new MutationObserver\(/);
  assert.match(source, /frame\.style\.zoom = String\(/, 'a picture keeps its proportions');
  const css = read('full-pages.css');
  assert.match(css, /\.pages-stage\.is-full/);
  for (const rule of css.split('\n').filter((line) => /\{/.test(line) && !/^\s*(\/\*|@|--|[a-z-]+:)/.test(line) && !line.startsWith(' '))) {
    assert.match(rule, /\.is-full|\.pages-tabs/, `only full-size pages and the tabs are touched: ${rule.slice(0, 90)}`);
  }
  assert.doesNotMatch(css, /font-style\s*:\s*italic|font-weight\s*:\s*\d/);
});

test('the year strip runs across the top of the page: segments as long as their part of the year, filled as far as today', () => {
  const context = {window: {}, document: {addEventListener() {}}, state: {home: {save: {phase: 'regular_season', current_date: '2026-12-25'}}, data: {}}};
  vm.createContext(context);
  vm.runInContext(`${read('progress.js')}`, context);
  const progress = context.window.GameProgress;
  const spans = Array.from(progress.yearSpans('2026-12-25'), (span) => ({...span}));
  assert.equal(spans.reduce((sum, span) => sum + span.days, 0), 365);
  assert.equal(Math.max(...spans.map((span) => span.days)), spans[1].days, 'the regular season is the longest segment');
  assert.ok(spans[1].through > .3 && spans[1].through < .45, 'Dec 25 is a bit over a third of the way through the season');
  const source = read('card-pages.js');
  assert.match(source, /<div class="pages-year"><\/div>\n\s*<header class="pages-head">/, 'above the title, in the page, not in the sidebar');
  assert.match(source, /shell\.querySelector\("\.pages-year"\)\.innerHTML = progress\(\)\.yearMarkup\(\);/);
  assert.match(read('progress.js'), /style="flex-grow:\$\{spans\[index\]\.days\}"/);
  assert.match(read('progress.js'), /index < step \? 1 : index > step \? 0 : Math\.max\(\.04, Math\.min\(1, spans\[index\]\.through\)\)/);
});

test('Development is a full-size tab holding its one card', () => {
  const {pages} = load();
  for (const [id, card] of [['development', 'development']]) {
    const layout = pages.PAGES.find((page) => page.id === id).layout({available: () => true});
    assert.ok(layout.full, `${id} is laid out at real sizes`);
    assert.deepEqual(Array.from(cardsOf(layout), (node) => node.id), [card]);
    assert.equal(cardsOf(layout)[0].natural, undefined, `${id} is not scaled as a picture`);
  }
});

test('Identity and Profile are full-size tabs; the heat maps and charts keep their proportions', () => {
  const {pages} = load();
  for (const [id, cards] of [['identity', ['identity', 'signals', 'morale']], ['profile', ['team-profile']]]) {
    const layout = pages.PAGES.find((page) => page.id === id).layout({available: () => true});
    assert.ok(layout.full, `${id} is laid out at real sizes`);
    assert.deepEqual(Array.from(cardsOf(layout), (node) => node.id), cards);
  }
  const picture = (id, card) => cardsOf(pages.PAGES.find((page) => page.id === id).layout({available: () => true})).find((node) => node.id === card);
  assert.equal(picture('identity', 'identity').natural, 'fit');
  // The profile is one page of its own drawing (team-profile.js), not a set of picture cards.
  assert.equal(picture('profile', 'team-profile').natural, undefined);
});

test('Draft, News and Awards are full-size tabs; the pictures keep their proportions', () => {
  const {pages} = load();
  const layoutOf = (id) => pages.PAGES.find((page) => page.id === id).layout({available: () => true});
  for (const [id, cards] of [['scouting', ['prospects', 'picks']], ['news', ['league-wire']], ['awards', ['award-mvp', 'award-dpoy', 'award-roty']]]) {
    const layout = layoutOf(id);
    assert.ok(layout.full, `${id} is laid out at real sizes`);
    assert.deepEqual(Array.from(cardsOf(layout), (node) => node.id), cards);
  }
  const draft = cardsOf(layoutOf('scouting'));
  assert.equal(draft[0].natural, undefined, 'the prospect board is laid out at real sizes');
  assert.equal(draft[1].natural, 'fit', 'the draft-assets grid keeps its proportions');
  for (const node of cardsOf(layoutOf('awards'))) assert.equal(node.natural, 'fit', node.id);
  // News is laid out at real sizes: a feed with a headline list beside it (news-page.js), not one enlarged post.
  for (const node of cardsOf(layoutOf('news'))) assert.equal(node.natural, undefined, node.id);
});

test('Playoff Stats, Playoffs and Two-Way Places are full-size tabs; the bracket keeps its proportions', () => {
  const {pages} = load();
  const layoutOf = (id) => pages.PAGES.find((page) => page.id === id).layout({available: () => true});
  for (const [id, cards] of [['playoff-stats', ['phase-playoffs-leaders', 'phase-playoffs-injuries']], ['playoffs', ['phase-playoffs-bracket']], ['roster-moves', ['phase-cutdown-decision']]]) {
    const layout = layoutOf(id);
    assert.ok(layout.full, `${id} is laid out at real sizes`);
    assert.deepEqual(Array.from(cardsOf(layout), (node) => node.id), cards);
  }
  assert.equal(cardsOf(layoutOf('playoffs'))[0].natural, 'fit', 'the bracket is enlarged as one picture');
  assert.equal(cardsOf(layoutOf('roster-moves'))[0].natural, undefined, 'the roster table is laid out at real sizes');
});

test('Set The Roster and the Offseason Checklist are full-size step screens', () => {
  const {pages} = load();
  const layoutOf = (id) => pages.PAGES.find((page) => page.id === id).layout({available: () => true});
  for (const [id, cards] of [['set-roster', ['phase-set_roster-checklist']], ['free-agency-checklist', ['phase-free_agency-checklist']]]) {
    const layout = layoutOf(id);
    assert.ok(layout.full, `${id} is laid out at real sizes`);
    assert.deepEqual(Array.from(cardsOf(layout), (node) => node.id), cards);
  }
});

test('The draft room (three states) and Free Agency are full-size step screens', () => {
  const {pages} = load();
  const draft = pages.PAGES.find((page) => page.id === 'draft-room');
  const only = (id) => draft.layout({available: (card) => card === id});
  const lottery = only('phase-draft-lottery'), results = only('phase-draft-summary'), night = only('phase-draft-board');
  for (const [layout, cards] of [[lottery, ['phase-draft-lottery']], [results, ['phase-draft-summary', 'phase-draft-trades']], [night, ['phase-draft-board', 'phase-draft-order']]]) {
    assert.ok(layout.full, 'each draft state is laid out at real sizes');
    assert.deepEqual(Array.from(cardsOf(layout), (node) => node.id), cards);
  }
  assert.equal(cardsOf(lottery)[0].natural, 'fit', 'the lottery is a picture, enlarged as one piece');
  const agency = pages.PAGES.find((page) => page.id === 'free-agency').layout({available: () => true});
  assert.ok(agency.full);
  assert.deepEqual(Array.from(cardsOf(agency), (node) => node.id), ['phase-free_agency-market', 'phase-free_agency-wire']);
});

test('year strip places available deadlines in their calendar segments', () => {
  const progress = loadProgress(baseSave(), {dates: {
    roster_deadline: '2026-10-20', rookie_extension_deadline: '2026-10-20',
    rookie_option_deadline: '2026-11-02', decisions_deadline: '2027-06-29',
    qualifying_offer_withdrawal: '2027-07-13', qualifying_offers_expire: '2027-10-01',
  }});
  const markup = progress.yearMarkup();
  const segments = [...markup.matchAll(/<li\b[\s\S]*?<\/li>/g)].map((m) => m[0]);
  assert.match(segments[0], /Opening roster deadline · Rookie extension deadline · Oct 20/);
  assert.match(segments[1], /Rookie option deadline · Nov 2/);
  assert.match(segments[1], /Trade deadline · Feb 5/);
  assert.match(segments[3], /Options and qualifying offers deadline · Jun 29/);
  assert.match(segments[4], /Qualifying offer withdrawal deadline · Jul 13/);
  assert.doesNotMatch(markup, /Qualifying offers expire/, 'next year is outside the strip');
});
