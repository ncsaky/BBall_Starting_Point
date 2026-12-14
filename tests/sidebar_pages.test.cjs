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
  for (const id of ['phase-cutdown-decision', 'phase-playoffs-bracket', 'phase-draft-board', 'phase-free_agency-market', 'phase-fantasy_draft-board']) {
    assert.ok(pages.PAGE_CARD_IDS.has(id), `${id} is on a page`);
  }
});

test('pages have unique ids, a group and a label; Home is the only place', () => {
  const {pages} = load();
  const ids = pages.PAGES.map((page) => page.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const page of pages.PAGES) {
    assert.ok(['now', 'home'].includes(page.group), page.id);
    assert.ok(page.label, page.id);
    assert.ok(page.layout || page.slideshow, page.id);
  }
  for (const id of ['home', 'outlook']) assert.ok(ids.includes(id), id);
  // The Team and League pages are gone (user, 2026-12-08: "Remove those pages"), with the modules that drew them.
  for (const id of ['identity', 'profile', 'news', 'trade-history', 'record-book', 'playoffs']) assert.ok(!ids.includes(id), `${id} is gone`);
  // The record book came back as a pop-up from the Storylines heading (user, 2026-12-10), not as a page.
  for (const file of ['news-page.js', 'trade-history.js', 'team-profile.js']) {
    assert.ok(!fs.existsSync(path.join(gui, file)), file);
    assert.ok(!read('index.html').includes(`/${file}`), `${file} is not loaded`);
  }
  assert.equal(pages.otherPages, undefined, 'no list of other pages');
  assert.doesNotMatch(read('home-desk.js'), /data-home-more|openMore/, 'no More button on the picker');
  for (const id of ['roster-moves', 'payroll', 'trades', 'awards', 'executives']) assert.ok(!ids.includes(id), `${id} is a place on Home, not a page`);
});

test('pages are the only layout: a stored board choice is ignored', () => {
  let {pages, html} = load();
  assert.equal(pages.enabled(), true);
  assert.equal(html.dataset.layout, 'pages');
  ({pages, html} = load({nbaGmLayoutMode: 'board'}));
  assert.equal(pages.enabled(), true);
  assert.equal(html.dataset.layout, 'pages');
});

test('the pages stylesheet loads last (with Home\'s own sheet after it) and the module right after the board', () => {
  const html = read('index.html');
  const sheets = [...html.matchAll(/href="\/([^"?]+\.css)/g)].map((match) => match[1]);
  assert.deepEqual(sheets.slice(-2), ['card-pages.css', 'home-pass.css']);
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
  assert.equal(pages.PAGES.find((page) => page.id === 'set-roster'), undefined, 'Set The Roster is not a page: its decisions are on Home\'s contract lines');
  // The draft and free agency are Home tabs while they are on (user, 2026-11-26), not step screens. The checklist page
  // is gone (UI notes Dec 11): its decisions are on Home's depth chart.
  assert.equal(pages.PAGES.find((page) => page.id === 'free-agency-checklist'), undefined);
  for (const id of ['draft-room', 'free-agency']) {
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
    state: {home: {save, extension_window: extra.extension}, data: extra.data || {}, hydrating: false, draftPresentationStage: extra.stage || ''},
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

test('a cut-down has no second button in the dock: the chart\'s Apply button makes it (UI notes Dec 11)', () => {
  const save = baseSave({phase: 'preseason', current_date: '2027-10-20', pending_counts: {cutdowns: 1}});
  const progress = loadProgress(save, {required: 'cutdown', kind: 'cutdown', data: {cutdown: {current_count: 16, target_count: 15}}});
  const context = progress.context();
  assert.equal(progress.jobs(context)[0].label, 'Release 1 player', 'the to-do list still names it');
  assert.equal(progress.dock(context).none, true);
  assert.equal(progress.dockMarkup(), '<span class="progress-dock-none" hidden></span>', 'no blocked "Release 1 player · 16 of 15" button, and not empty (an empty dock brings back the old phase buttons)');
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
  const jobs = progress.jobs(context).filter(job => job.go?.page === 'contracts').sort((a, b) => b.label.localeCompare(a.label));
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
  assert.match(require('./app_source.cjs')(), /<h3>Today is the trade deadline<\/h3>/);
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
  // Home is the only place (user, 2026-12-08); a phase's room and the playoff tables are tabs of it.
  assert.deepEqual(Array.from(pages.GROUPS, ([id]) => id), ['home']);
  const tabs = (group) => Array.from(pages.PAGES).filter((page) => page.group === group).map((page) => page.id);
  // Home: the phase's own tabs first (listed only in their phase), then Today.
  assert.deepEqual(tabs('home'), ['draft-room', 'fantasy-draft', 'free-agency', 'free-agents', 'home-playoffs', 'home']);  // Schedule and the One page preview are gone: Home itself scrolls sideways (2026-12-07)
  assert.match(read('card-pages.js'), /const homeId = \(\) => visiblePages\(\)\.find\(page => page\.phaseHome/, 'Home lands on the phase tab while one is on');
  assert.deepEqual([...tabs('team'), ...tabs('league')], []);
  const source = read('card-pages.js');
  assert.match(source, /progressEl\.className = "pages-progress";/);
  assert.match(source, /progressEl\.querySelector\("\.progress-rail"\)\.innerHTML = progress\(\)\.listMarkup\(/, 'the to-do list is in the sidebar, on every page');
  assert.match(source, /class="pages-tabs" role="tablist"/);
  assert.match(source, /if \(!stays \|\| newlyBlocked \|\| called\) return homeId\(\);/);
  assert.match(source, /class="pages-control pages-step-home" data-pages-go="home"/);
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

test('Home in season: Today is the front page; your players are on the depth chart', () => {
  const {pages} = load();
  const layout = pages.PAGES.find((page) => page.id === 'home').layout({available: () => true});
  assert.ok(layout.full, 'laid out at real sizes, not scaled as one picture');
  // Home scrolls sideways, one screen at a time (2026-12-08, evening): Today and Roster (the depth chart). The storylines
  // (whose Awards tab holds every award race) took the small rotation's place on Today (2026-12-10), so there is no League
  // screen. The draft class is a column of cells beside the staff on Roster (2026-12-09), so there is no Office screen.
  // The trade block and the wants are tools in the sidebar, not a screen.
  assert.ok(layout.full.strip, 'Home is a sideways strip');
  assert.deepEqual(cardsOf(layout).map((card) => card.id), ['front', 'depth', 'home-staff', 'prospects']);
  assert.deepEqual(Array.from(layout.items, (column) => column.screen), ['today', 'team'], 'each screen is one column of the strip, named for the jump');
  assert.deepEqual(Array.from(layout.items, (column) => column.share), [1, 1.52], 'Roster is a page and a half (the chart, then the staff and the prospects as columns of cells); Home does not snap to them');
  const bare = pages.PAGES.find((page) => page.id === 'home').layout({available: () => false});
  assert.deepEqual(cardsOf(bare).map((card) => card.id), ['front', 'depth']);
  assert.deepEqual(Array.from(bare.items, (column) => column.screen), ['today', 'team']);
  for (const id of ['team-block', 'team-wants', 'league-block', 'award-mvp']) assert.ok(pages.PAGE_CARD_IDS.has(id), `${id} waits out of sight`);
  assert.match(read('card-board.js'), /\["front", "\.season-front-panel", "Today"\]/);
  assert.match(require('./app_source.cjs')(), /season-front-panel">\$\{globalThis\.CardPages\?\.enabled\?\.\(\) \? globalThis\.HomeFront\?\.markup/);
});

test('the Set Minutes, Opening Roster, Payroll and Trades pages are gone; old links land on Home', () => {
  const {pages} = load();
  for (const id of ['players', 'minutes', 'roster', 'stats', 'contracts', 'roster-moves', 'payroll', 'trades']) assert.equal(pages.PAGES.find((page) => page.id === id), undefined, `${id} is not a page`);
  const source = read('card-pages.js');
  assert.match(source, /const TEAM_VIEWS = \{minutes: "minutes", roster: "ratings", stats: "stats", contracts: "contracts", morale: "morale"\};/);
  assert.match(source, /if \(teamViewFor\(pageId\)\) return showTeam\(teamViewFor\(pageId\)\);/);
  assert.match(source, /if \(pageId === "roster-moves" \|\| pageId === "free-agency-checklist"\) return showTeam\("moves"\);/);
  assert.match(source, /if \(pageId === "trades"\) \{ const shown = showPage\("home"\); globalThis\.HomeDesk\?\.openTool\?\.\("block"\); return shown; \}/, 'the trade block is a tool now');
  assert.match(source, /HomeDepth\?\.openPayroll\?\.\(\)/);
  for (const id of ['minutes', 'payroll', 'league-block', 'phase-cutdown-decision']) assert.ok(pages.PAGE_CARD_IDS.has(id), `${id} waits out of sight instead of floating over a page`);
  // What only those pages could do is on Home's depth chart: extensions, roster moves and the payroll chart.
  const depth = read('home-depth.js');
  assert.match(depth, /data-depth-extend=/);
  assert.match(depth, /\["moves", "Roster moves"\]/);
  assert.match(depth, /id !== "moves" \|\| \(!foreign && movesOpen\(\)\)/, 'the button is only there while the roster can be changed');
  assert.match(depth, /wireCutdownControls\(panel,/);
  assert.match(depth, /data-depth-payroll/);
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

test('the cards of the pages that are gone wait out of sight; the old award cards too', () => {
  const {pages} = load();
  for (const id of ['identity', 'signals', 'morale', 'league-wire', 'award-mvp', 'award-dpoy', 'award-roty', 'executives']) assert.ok(pages.PAGE_CARD_IDS.has(id), id);
});

test('the playoffs: one Home tab, the bracket with the playoff tables under it, a page that scrolls, only while they are on', () => {
  const {pages} = load();
  const layoutOf = (id) => pages.PAGES.find((page) => page.id === id).layout({available: () => true});
  assert.equal(pages.PAGES.find((item) => item.id === 'playoff-stats'), undefined, 'no separate Playoff Stats tab');
  const page = pages.PAGES.find((item) => item.id === 'home-playoffs');
  assert.equal(page.group, 'home');
  assert.equal(typeof page.when, 'function', 'listed only in the playoffs');
  const layout = layoutOf('home-playoffs');
  assert.ok(layout.full, 'laid out at real sizes');
  assert.ok(layout.full.tall > 900, 'taller than the screen, so it scrolls');
  assert.deepEqual(Array.from(cardsOf(layout), (node) => node.id), ['phase-playoffs-bracket', 'phase-playoffs-leaders', 'phase-playoffs-injuries']);
  assert.equal(cardsOf(layout)[0].natural, 'fit', 'the bracket is enlarged as one picture');
});

test('the Offseason Checklist page is gone: old links to it open the depth chart\'s Roster moves', () => {
  const {pages} = load();
  assert.equal(pages.PAGES.find((page) => page.id === 'free-agency-checklist'), undefined);
  assert.match(read('card-pages.js'), /const MOVED = new Set\(\["roster-moves", "free-agency-checklist", "payroll", "trades"\]\);/);
  assert.doesNotMatch(read('progress.js'), /free-agency-checklist/, 'the to-do list links to Roster moves and Free Agency');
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
  assert.match(segments[0], /Opening roster deadline · Extension deadline: rookie deals and deals with 2\+ seasons left · Oct 20/);
  assert.match(segments[1], /Rookie option deadline · Nov 2/);
  assert.match(segments[1], /Trade deadline · Feb 5/);
  assert.match(segments[3], /Options and qualifying offers deadline · Jun 29/);
  assert.match(segments[4], /Qualifying offer withdrawal deadline · Jul 13/);
  assert.doesNotMatch(markup, /Qualifying offers expire/, 'next year is outside the strip');
});

test('the year strip marks the extension window all year, in blue, from the server\'s reading of the rule (UI notes Dec 11)', () => {
  const extension = {closes: ['2026-06-16', '2027-06-16', '2028-06-16'], opens: ['2026-07-06', '2027-07-06', '2028-07-06']};
  const markup = loadProgress(baseSave(), {extension}).yearMarkup();
  const segments = [...markup.matchAll(/<li\b[\s\S]*?<\/li>/g)].map((m) => m[0]);
  const marks = [...markup.matchAll(/class="progress-deadline is-window"[^>]*data-tip="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(marks, ['Extension window closes · Jun 16', 'Extension window opens · Jul 6'], 'only this year\'s two edges');
  assert.ok(segments.findIndex((s) => s.includes('Extension window closes')) < segments.findIndex((s) => s.includes('Extension window opens')));
  assert.match(read('progress.css'), /\.progress-deadline\.is-window::before \{ background: var\(--gm-accent\); \}/);
  const actions = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/app_actions.py'), 'utf8');
  assert.match(actions, /"extension_window": extension_window_marks\(/);
  assert.match(actions, /from \.contract_ai import extension_window_open_on/);
});

test('the to-do rows for trades open the Trade Builder; the rookie decisions open the Contracts view on Home', () => {
  const source = read('progress.js');
  assert.match(source, /add\("open", "Trade offers", c\.offers \? `\$\{c\.offers\} waiting` : "none", c\.offers \? \{run: "offers"\} : \{run: "builder"\}\);/, 'no offers: the row opens the builder (user, 2026-12-08, night)');
  assert.match(source, /add\("warn", "Trade deadline", "today", \{run: "builder"\}\)/);
  assert.match(source, /progressRun === "builder"\) document\.querySelector\('\[data-pages-trade="builder"\]:not\(:disabled\)'\)\?\.click\(\)/);
  // PASS1-1213: the rookie extension row also names its players, so the page can point at them (extension_todo.test.cjs).
  assert.match(source, /\$\{label\}\$\{total === 1 \? "" : "s"\}: \$\{total\}`, due,\s*\{page: "contracts"[,}]/, 'rookie options and extensions are decided on the depth chart\'s Contracts view');
});
