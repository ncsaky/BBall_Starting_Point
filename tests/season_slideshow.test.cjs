const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '../src/nba_gm_data/gui');
const source = fs.readFileSync(path.join(gui, 'season-slideshow.js'), 'utf8');
const app = require('./app_source.cjs')();
const css = fs.readFileSync(path.join(gui, 'season-slideshow.css'), 'utf8');
const html = fs.readFileSync(path.join(gui, 'index.html'), 'utf8');

function load({reduced = false} = {}) {
  const window = {matchMedia: () => ({matches: reduced}), addEventListener() {}, dispatchEvent() {}};
  const document = {readyState: 'complete', getElementById: () => null, addEventListener() {}, body: {classList: {add() {}, remove() {}}}};
  const context = vm.createContext({window, document, requestAnimationFrame: (fn) => fn(), CustomEvent: class {}});
  vm.runInContext(source, context);
  return window.SeasonSlideshow;
}

const team = (abbrev) => ({id: `team_${abbrev.toLowerCase()}`, abbrev, name: `${abbrev} Team`});
const player = (name) => ({id: name, name, overall: 70.1, position: 'G', headshot_url: '', age: 25});

test('the preseason radar draws every part with its league rank and four rings', () => {
  const radar = load().curvedRadar;
  assert.equal(typeof radar, 'function');
  const labels = ['Shooting', 'Shot creation', 'Playmaking', 'Ball handling', 'Rim pressure', 'Athleticism', 'Off. rebounding', 'Basketball IQ'];
  const html = radar(labels.map((label, index) => ({key: label, label, side: 'offense', rank: index === 0 ? 4 : 20 + index})), 30);
  assert.equal((html.match(/class="ss-radar-label"/g) || []).length, 8);
  assert.match(html, /<tspan class="ss-radar-rank" dx="4">4th<\/tspan>/);
  assert.equal((html.match(/class="ss-radar-ring"/g) || []).length, 4);
  assert.match(html, /class="ss-radar-offense"/);
});

test('every recap and outlook slide renders its data', () => {
  const {RENDER} = load();
  const slides = {
    champion: {champion: team('OKC'), runner_up: team('TOR'), series_result: '4-2', regular_season_record: '65-17', path: [{round: 'finals', opponent: team('TOR'), result: '4-2'}],
               finals_mvp: {...player('Hero'), team_abbrev: 'OKC', finals_line: {pts: 30, reb: 5, ast: 7, gp: 6}, why: 'Highest total Game Score'}},
    standings: {conferences: {East: [{rank: 1, team: team('BOS'), wins: 60, losses: 22, result_label: 'Won the title', is_user: true}], West: []}},
    awards: {awards: [{award: 'MIP', label: 'Most Improved Player', criteria: 'The largest rise', player: player('Riser'), team_abbrev: 'DET', stat_line: {pts: 21.4, reb: 4, ast: 3, gp: 70}, previous_points: 12, detail: 'Production rose',
                      runners_up: [{player: player('Second Riser'), team_abbrev: 'UTA', stat_line: {pts: 18, gp: 66}, previous_points: 11}]}],
             all_nba: [{label: 'All-NBA First Team', players: [{...player('Star'), team_abbrev: 'DEN'}]}]},
    more_awards: {coach_label: 'Coach of the Year', coach_criteria: 'Wins above expectation',
                  coach: {name: 'Rick Carlisle', headshot_url: '', team: team('IND'), wins: 52, losses: 30, expected_wins: 42, detail: '52-30: 10 wins per 82 games above the 42 expected of his roster.'},
                  teams: [{criteria: 'Ten defenders', rows: [{label: 'All-Defensive First Team', players: [{...player('Stopper'), team_abbrev: 'ATL'}]}]},
                          {criteria: 'Ten rookies', rows: [{label: 'All-Rookie First Team', players: [{...player('Rookie Star'), team_abbrev: 'MEM'}]}]}]},
    leaders: {categories: [{label: 'Screen assists', rows: [{name: 'Screener', team_abbrev: 'MEM', per_game: 5.3}]}]},
    your_season: {team: team('GSW'), record: '35-47', result_label: 'Missed the playoffs', conference_rank: 13, conference: 'West', stats: [{label: 'Wins', value: 35, rank: 23}],
                  team_mvp: player('Leader'), team_mvp_why: 'The most on-court value times minutes'},
    trades: {trades: [{date: '2027-02-04', value_involved: 71.2, value_swing: 41.7, ranked_by: 'value swing', reasons: 'MIL targeted a young big',
                       sides: [{team: team('MIL'), phase: 'rebuilding', received: [{kind: 'player', label: 'Big Man', played_out: {games: 29, minutes: 32.8, points: 11.2, rebounds: 7.9, assists: 4.3}}]}]}]},
    coaching: {changes: [{team: team('BKN'), job: 'Head Coach', out: {name: 'Old Coach', grade: 65, reason: 'losing'}, in: {name: 'New Coach', grade: 81, style: 'Rides his stars'}, date: '2026-12-01'}]},
    free_agents: {players: [{...player('Free Agent'), team: team('CHA'), market_value_millions: 23.9, current_salary_millions: 15.1}]},
    look_ahead: {draft: {status: 'lottery', lottery_position: 8, odds_first_pick: 6.0, pick_owner: 'Utah Jazz'}, prospects: [{consensus_rank: 1, name: 'Top Prospect', your_rank: 2}], cap: {season: '2027-28', payroll_millions: 116.5}},
    power: {rows: [{rank: 1, team: team('OKC'), overall: 63, last_finish: 3, change: 2, note: 'Added Somebody', is_user: false}]},
    continuity: {note: 'A new league: these are the real 2025-26 NBA minutes', legend: {kept: 'Still on the team'},
                 rows: [{team: team('BOS'), kept_pct: 70, injured_pct: 5, gone_pct: 25, continuity_pct: 75, arrivals_pct: 12,
                         kept: [{name: 'Keeper', minutes: 2000}], injured: [{name: 'Hurt', minutes: 300}], gone: [{name: 'Leaver', minutes: 900}],
                         arrivals: [{name: 'Newcomer', minutes_last_season: 1500, rookie: false}, {name: 'Rookie', minutes_last_season: 0, rookie: true}], is_user: true}]},
    leaders_revisited: {categories: [{label: 'Points', rows: [{name: 'Scorer', team_abbrev: 'DAL', per_game: 27.5, moved: true, now: {team: team('LAL'), status: 'Expected starter, about 34 minutes'}}]}],
                        award_winners: [{label: 'Most Valuable Player', name: 'MVP Guy', then: 'DEN', now: {team: team('DEN'), status: 'Injured (foot fracture)'}}]},
    your_team: {rotation: [{...player('Starter'), minutes: 34, off_role: 'Connector', def_role: 'Rim Protector'}], overall_rank: 27},
    team_profile: {radar: [{key: 'spacing', label: 'Spacing', side: 'offense', rank: 6}, {key: 'defense', label: 'Defense', side: 'defense', rank: 30}],
                   cap: {payroll_millions: 152.1}, tax_payout: {payout_millions: 0, tax_bill_millions: 9.8, season: '2026-27', paid_on: '2027-07-15'}},
    contracts: {extensions: [{...player('Extend Me'), salary_millions: 2.5, projected_millions: 10.4}], expiring: [{...player('Big Deal'), team: team('DEN'), salary_millions: 62.8}]},
    prospects: {prospects: [{consensus_rank: 1, name: 'Prospect One', your_rank: 3, scouted_pct: 85.8}], projected_pick: 4},
    storylines: {items: [{title: 'Youth movement', text: 'Spurs have the best young group.'}]},
    injuries: {players: [{...player('Hurt Star'), team: team('HOU'), injury: 'ankle sprain', games: 35, return_date: '2028-01-11'}]},
  };
  const expected = {champion: 'Finals MVP', standings: 'Won the title', awards: 'Second Riser', more_awards: 'Rookie Star', leaders: 'Screener', your_season: '13th in the West',
                    trades: 'After the trade: 29 G', coaching: 'Rides his stars', free_agents: '$23.9M', look_ahead: 'belongs to Utah Jazz', power: '▲2',
                    continuity: 'Newcomer (1500)', leaders_revisited: 'aria-label="moved to"', your_team: 'Rim Protector', team_profile: '$9.8M', contracts: 'Extend Me',
                    prospects: 'Prospect One', storylines: 'Youth movement', injuries: 'games out'};
  for (const [key, slide] of Object.entries(slides)) {
    const markup = RENDER[key]({key, ...slide});
    assert.ok(markup.includes(expected[key]), `${key} is missing ${expected[key]}`);
  }
  const more = RENDER.more_awards({key: 'more_awards', ...slides.more_awards});
  for (const text of ['Coach of the Year', 'Rick Carlisle', 'Expected W', 'All-Defensive First Team', 'Stopper', 'All-Rookie First Team']) {
    assert.ok(more.includes(text), `more_awards is missing ${text}`);
  }
  assert.match(RENDER.more_awards({key: 'more_awards', coach_label: 'Coach of the Year', teams: []}), /No head coach qualified/);
  // Names and numbers only: no paragraphs about how an award is decided, on screen or on hover.
  const awards = RENDER.awards({key: 'awards', ...slides.awards});
  assert.match(awards, /\+9\.4/);
  assert.doesNotMatch(awards + more, /ss-criteria|The largest rise|Production rose|Wins above expectation|title=/);
  assert.match(RENDER.continuity({rows: slides.continuity.rows, legend: {}}), /ss-kept" style="width:70%"[\s\S]*ss-injured" style="width:5%"[\s\S]*ss-gone" style="width:25%"/);
  // The bar speaks for itself: no "% kept · +N new" text and no repeated source line (playtest 2026-11-22).
  assert.doesNotMatch(RENDER.continuity({rows: slides.continuity.rows, legend: {}, note: 'Source'}), /kept ·|had no NBA minutes|ss-source/);
  assert.match(RENDER.trades({trades: []}), /No trades this season/);
  assert.match(RENDER.injuries({players: []}), /more than 20 games/);
});

test('the slideshow is a large tutorial-style card with Previous, Next, Skip and keyboard control', () => {
  assert.match(source, /class="game-tutorial-titlebar ss-titlebar"/);
  assert.match(source, /data-ss-action="skip"/);
  assert.match(source, /data-ss-action="previous"/);
  assert.match(source, /data-ss-action="next"/);
  assert.match(source, /event\.key === "Escape"[\s\S]*?close\(\)/);
  assert.match(source, /event\.key === "ArrowRight"[\s\S]*?move\(1\)/);
  assert.match(source, /event\.key === "ArrowLeft"[\s\S]*?move\(-1\)/);
  assert.match(source, /event\.key === "Enter"/);
  assert.match(source, /setAttribute\("inert", ""\)/);
  assert.match(source, /reducedMotion\(\) \|\| !direction \? ""/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*animation: none/);
  assert.match(css, /\.ss-backdrop[\s\S]*position: fixed;[\s\S]*inset: 0;/);
  assert.match(css, /\.ss-table th \{\n  border-bottom: 3px solid/);  // one thick dark header line (UI style guide)
  assert.match(html, /id="seasonSlideshow"/);
  assert.match(html, /season-slideshow\.js/);
  assert.match(html, /season-slideshow\.css/);
});

test('a due slideshow opens once: it is marked seen as it opens, after the champion screen, before the tour', () => {
  assert.match(app, /openSeasonSlideshow\(pending\.kind, pending\.season, \{auto:true\}\)/);
  assert.match(app, /if \(shown && auto\) \{[\s\S]*?action\("season_slideshow_seen"/);
  assert.match(app, /if \(auto\) \{ state\.seasonSlideshowAutoKeys\?\.delete/);
  assert.match(app, /if \(state\.modal \|\| state\.tutorial \|\| state\.simulationRunning \|\| state\.hydrating \|\| state\.multiplayer\?\.session\) return;/);
  assert.match(app, /maybeCelebrateChampion\(\);\s*maybeOpenSeasonSlideshow\(\);\s*queueOnboarding\(\);/);
  assert.match(app, /if \(!state\.modal\) maybeOpenSeasonSlideshow\(\);/);
  assert.match(app, /state\.slideshowOpening \|\| state\.hydrating[\s\S]*?globalThis\.SeasonSlideshow\?\.isOpen\(\)/, 'the tour and the Welcome wait for an open slideshow');
  assert.match(app, /data-season-slideshow=/);
  assert.match(app, /label:"Year-end recap"/);
});

test('preseason outlook taste pass: projected ranks, rows that fall in, your team as tiles, contracts as bars', () => {
  const {RENDER} = load();
  // Preseason ranks say "Projected".
  assert.match(source, /`Projected \$\{ordinalRank\(slide\.overall_rank\)\} of /);
  assert.doesNotMatch(source, /in the league`/);

  // Power rankings and continuity: bordered, rows fall into place on entry (not under reduced motion).
  const power = RENDER.power({rows: [{rank: 1, team: team('OKC'), overall: 63, last_finish: 3, change: 2, note: 'Added Somebody'}]});
  assert.match(power, /class="ss-boxed ss-power-rankings ss-rows-in">/);
  assert.match(power, /aria-label="Power rankings pages"/);
  assert.match(power, /<tr class="" style="--i:0">/);
  const continuity = RENDER.continuity({legend: {}, rows: [1, 2, 3].map((n) => ({team: team(`T${n}`), kept_pct: 50, injured_pct: 0, gone_pct: 50, continuity_pct: 50, kept: [], injured: [], gone: [], arrivals: []}))});
  assert.equal((continuity.match(/<ol class="ss-continuity"/g) || []).length, 2);
  assert.match(continuity, /ss-continuity-cols ss-rows-in/);
  assert.doesNotMatch(load({reduced: true}).RENDER.power({rows: []}), /ss-rows-in/);
  assert.match(css, /@keyframes ss-row-fall/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\n  \.ss-rows-in[^}]*animation: none/);
  assert.match(source, /closest\("\.ss-rows-in"\)\?\.classList\.remove\("ss-rows-in"\)/);  // a sort does not replay it

  // Last season's leaders: each mini table has a titled header.
  const leaders = RENDER.leaders_revisited({categories: [{stat: 'points', label: 'Points', rows: [{name: 'Scorer', team_abbrev: 'DAL', per_game: 27.5, now: {team: team('DAL')}}]}]});
  assert.match(leaders, /<h4 class="ss-panel-title">Points<\/h4>/);

  // Your team (round 3): starting five tiles with roles as coloured text, then a depth chart by position (no fact boxes).
  const starter = (n, extra = {}) => ({...player(`Starter ${n}`), id: `s${n}`, minutes: 30 - n, off_role: 'Primary Ball Handler', def_role: 'Versatile Stopper', ...extra});
  const rotation = [1, 2, 3, 4, 5].map((n) => starter(n)).concat([starter(6, {minutes: 15}), starter(7, {minutes: 0, injury: {games: 30, label: 'Knee', return_penalty: 1.6}})]);
  const yours = RENDER.your_team({rotation, starters: ['s5', 's1', 's2', 's3', 's4'],
    takeaways: {teams: 30, age: {value: 25.5, rank: 8}, shape: {label: 'Top-heavy', top_rank: 2, depth_rank: 18}, payroll: {value: 216.9, rank: 5}}});
  assert.equal((yours.match(/ss-tile-starter/g) || []).length, 5);
  assert.equal((yours.match(/class="ss-depth-player"/g) || []).length, 2);
  assert.match(yours, /Depth chart/);
  assert.doesNotMatch(yours, /youngest of 30|Top-heavy/);
  assert.ok(yours.indexOf('Starter 5') < yours.indexOf('Starter 1'), 'starters follow the lineup slots');
  assert.match(yours, /class="role-text role-[a-z-]+">Primary Ball Handler<\/span>/);
  assert.match(yours, /−1\.6/);
  assert.match(yours, /✚ 30/);
  assert.match(yours, /class="ss-rating" style="color:#[0-9a-f]{6}">70\.1</);
  // An outlook stored before this change (no starters) still shows five starters: the most minutes.
  assert.equal((RENDER.your_team({rotation}).match(/ss-tile-starter/g) || []).length, 5);

  // Team profile: two titled panels; the cap numbers sit under the payroll chart.
  const profile = RENDER.team_profile({radar: [{key: 'defense', label: 'Defense', side: 'defense', rank: 3}], cap: {payroll_millions: 152.1}});
  assert.match(profile, /Strengths<[\s\S]*Payroll<[\s\S]*ss-cap-table/);

  // Contracts: never a bare salary; bar charts; players who could be on the move in one list.
  const contracts = RENDER.contracts({
    extensions: [{...player('Extend Me'), salary_millions: 7.8, years_left: 2, projected_millions: 18.5, projected_years: 4}],
    movers: [{...player('Pricey Vet'), team: team('SAC'), overall: 77.5, salary_millions: 45.5, years_left: 2, reason: 'Paid above his value'},
             {...player('Old Hand'), team: team('GSW'), overall: 75.9, salary_millions: 27.7, years_left: 1, reason: "Older than his team's timeline"}],
  });
  assert.match(contracts, /\$7\.8M × 2[\s\S]*\$18\.5M × 4/);
  assert.match(contracts, /Could be on the move/);
  assert.match(contracts, /Pricey Vet[\s\S]*\$45\.5M × 2/);
  assert.doesNotMatch(contracts, /Paid above his value|Older than his team's timeline/);
  assert.equal((contracts.match(/\$[\d.]+M(?! ×)/g) || []).length, 0, 'every contract reads salary × years');
  assert.doesNotMatch(contracts, /<table/);
  // An outlook stored before this change (no trade block) falls back to the biggest expiring deals.
  assert.match(RENDER.contracts({extensions: [], expiring: [{...player('Big Deal'), team: team('DEN'), salary_millions: 62.8}]}), /Biggest expiring deals[\s\S]*\$62\.8M/);
});

test('pop-ups opened from the live sidebar sit above a slideshow and the slide ignores their keys', () => {
  assert.match(css, /body:is\(\.season-slideshow-open, \.lottery-event-open\) #modalRoot\.modal-root \{ z-index: 20800; \}/);
  assert.match(css, /\.ask-confirm-root \{ z-index: 20900; \}/);
  assert.match(css, /#toast\.toast \{ z-index: 21500; \}/);
  assert.match(source, /function popupOpen\(\)/);
  assert.match(source, /if \(show\.suspended \|\| popupOpen\(\)\) return;/);
  assert.match(source, /show\.root\.inert = !modalRoot\.hidden/);
});

test('a preseason outlook opens on a title slide and uses the welcome\'s Back and Next buttons', () => {
  assert.match(source, /function withTitleSlide\(data\)/);
  assert.match(source, /data\.kind !== "outlook"/);
  assert.match(source, /key: "title"/);
  assert.match(source, /class="ss-back" data-ss-action="previous"/);
  assert.match(source, /class="ss-next" data-ss-action="next">\$\{last \? "Finish" : "Next"\}/);
  assert.doesNotMatch(source, /game-tutorial-arrow/, 'no arrow buttons');
  assert.match(css, /\.ss-actions \.ss-next \{/);
  const {RENDER} = load();
  assert.match(RENDER.title({heading: 'Preseason Outlook', season_label: '2026-27 season', team_name: 'Thunder'}), /Preseason Outlook[\s\S]*2026-27 season · Thunder/);
});

test('season slideshows open from Settings > Help, one button for each kind in each season', () => {
  const modals = fs.readFileSync(path.join(gui, 'app-league-modals.js'), 'utf8');
  const settings = modals.slice(modals.indexOf('function openSettingsModal()'), modals.indexOf('const SLIDESHOW_KIND_LABELS'));
  assert.doesNotMatch(settings, /seasonSlideshowMenuMarkup|Season slideshows/);
  assert.match(modals, /function openSeasonSlideshowsModal\(\)/);
  assert.match(modals, /if \(seen\.has\(key\)\) continue;/);
  const pages = fs.readFileSync(path.join(gui, 'card-pages.js'), 'utf8');
  assert.doesNotMatch(pages, /slideshowsButton|\[data-pages-slideshows\]/, 'no Slideshows button in the sidebar; Settings > Help has one');
  assert.match(modals, /data-settings-slideshows>Slideshows/);
  assert.match(app, /window\.SeasonSlideshow\.close\(\);   \/\/ opened from the sidebar over another slideshow/);
});

test('the Champion slide: logo beside the trophy, a row per series with clickable game cells, the MVP trophy and game line', () => {
  const art = {trophy: (kind) => `<svg class="tr-art tr-${kind.toLowerCase()}"></svg>`};
  const {window} = (() => {
    const w = {matchMedia: () => ({matches: false}), addEventListener() {}, dispatchEvent() {}};
    const document = {readyState: 'complete', getElementById: () => null, addEventListener() {}, body: {classList: {add() {}, remove() {}}}};
    const context = vm.createContext({window: w, document, requestAnimationFrame: (fn) => fn(), CustomEvent: class {}, TrophyArt: art, teamLogoSrc: (a) => `/logos/${a}.png`});
    vm.runInContext(source, context);
    return {window: w};
  })();
  const game = (id, won, score, opp) => ({game_id: id, won, score, opp_score: opp});
  const html = window.SeasonSlideshow.RENDER.champion({
    champion: {...team('DET'), conference: 'East'}, champion_seed: 3, runner_up: team('OKC'), series_result: '4-2', regular_season_record: '57-25',
    path: [
      {round: 'first_round', opponent: team('ATL'), opponent_seed: 6, result: '4-1', games: [game('g1', true, 113, 90), game('g2', true, 119, 108), game('g3', false, 117, 118), game('g4', true, 104, 99), game('g5', true, 110, 89)]},
      {round: 'finals', opponent: team('OKC'), opponent_seed: 1, result: '4-2', games: [1, 2, 3, 4, 5, 6].map((n) => game(`f${n}`, n !== 4, 100 + n, 98))},
    ],
    finals_mvp: {...player('Hero'), team_abbrev: 'DET', finals_line: {pts: 20, reb: 5, ast: 3, gp: 6},
      finals_games: [1, 2, 3, 4, 5, 6].map((n) => ({game_id: `f${n}`, pts: n === 2 ? 31 : 18, reb: 5, ast: 3}))},
  });
  assert.match(html, /ss-champion-head[^]*ss-logo-xl[^]*tr-title/, 'the team mark sits beside the championship trophy');
  assert.match(html, /East No\. 3 seed/);
  assert.match(html, /No\. 6 seed/);
  assert.equal((html.match(/<tbody>/g) || []).length, 2);
  assert.equal((html.match(/data-ss-box="g\d"/g) || []).length, 5, 'a first-round game each, as a button');
  assert.equal((html.match(/class="ss-game-btn (is-win|is-loss)"/g) || []).length, 11);
  assert.match(html, /data-ss-box="f1" data-ss-box-ids="f1\|f2\|f3\|f4\|f5\|f6" data-ss-box-index="0"/);
  assert.match(html, /<i>L<\/i> 117-118/);
  assert.match(html, /Game 6<\/th>/);
  assert.match(html, /ss-mvp-hero"><svg class="tr-art tr-fmvp"/, 'the Finals MVP trophy beside his headshot');
  assert.equal((html.match(/<td class="is-best">/g) || []).length, 3, 'his best Finals game is highlighted in every line');
  assert.match(css, /\.ss-champion-head/);
});

test('the Award winners list opens with the champion and centres each team mark on its line', () => {
  const {RENDER} = load();
  const html = RENDER.leaders_revisited({categories: [], champion: {team: team('DET')},
    award_winners: [{label: 'Most Valuable Player', name: 'MVP Guy', then: 'DEN', now: {team: team('DEN')}}]});
  assert.match(html, /ss-winners[^]*<li><span class="ss-win-text"><b>Champion<\/b>: DET Team<\/span> <span class="ss-team">[^]*DET[^]*Most Valuable Player/);
  assert.match(css, /\.ss-winners \.ss-list li \{[^}]*align-items: center/);
});

test('the preseason outlook skips the starting-five slide and keeps the dots in step', () => {
  const api = load();
  const data = api.withTitleSlide({kind: 'outlook', season: '2026-27', slides: ['power', 'your_team', 'team_profile'].map((key) => ({key}))});
  assert.equal(data.slides.map((slide) => slide.key).join(','), 'title,power,team_profile');
});
