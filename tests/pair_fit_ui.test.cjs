// Pair fit pieces (pair-fit.js, 2026-12-13): reason chips, the quiet pair, the observed line, the friend heart and the
// Auto / Together / Stagger control, drawn from the plain objects the team_fit action returns.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', 'pair-fit.js'), 'utf8');
const scope = vm.createContext({});
scope.globalThis = scope;
vm.runInContext(src, scope);
const Fit = scope.PairFit;

const reason = (extra = {}) => ({key: 'screens', tone: 'plus', text: 'Screens free Dončić', why: 'Kessler sets many "ball" screens.', ...extra});
const mate = (extra = {}) => ({player_id: 'k', name: 'Walker Kessler', minutes: 30, can_pair: true, mode: 'auto', offense: [], defense: [], friend: null, observed: null, with: [], ...extra});

test('a reason is a chip: short text, Off or Def tag, the sentence as its title and tap text', () => {
  const html = Fit.lineMarkup(mate({offense: [reason()], defense: [reason({text: 'Two rim protectors', tone: 'mixed', why: 'Both guard the rim.'})]}), 'luka', true);
  assert.match(html, /class="pf-chip is-plus"[^>]*title="Scouting read: Kessler sets many &quot;ball&quot; screens\."/);
  assert.match(html, /<i>Off<\/i><span>Screens free Dončić<\/span>/);
  assert.match(html, /class="pf-chip is-mixed"/);
  assert.match(html, /<i>Def<\/i><span>Two rim protectors<\/span>/);
  assert.doesNotMatch(html, /is-quiet/);
});

test('an ordinary pair shows only the quiet mode control', () => {
  const html = Fit.lineMarkup(mate(), 'luka', true);
  assert.match(html, /class="pf-line is-quiet"/);
  assert.doesNotMatch(html, /class="pf-chip |pf-observed|pf-friend/);
  assert.equal((html.match(/data-pf-mode=/g) || []).length, 3);
});

test('a chosen mode keeps the line from being quiet; played minutes alone do not', () => {
  assert.doesNotMatch(Fit.lineMarkup(mate({mode: 'stagger'}), 'luka', true), /is-quiet/);
  // Every teammate has shared minutes once games are played: an ordinary pair stays quiet and keeps them in the tooltip.
  const quiet = Fit.lineMarkup(mate({observed: {games: 4, recent_games: 4, minutes: 80, per_game: 20, plus_minus: 6}}), 'luka', true);
  assert.match(quiet, /is-quiet/);
  assert.doesNotMatch(quiet, /class="pf-observed"/);
  assert.match(quiet, /title="Shared 20 min a game\. From the last 4 games both played\. Score with both on this season: \+6 in 80 minutes\."/);
  const loud = Fit.lineMarkup(mate({mode: 'together', observed: {games: 4, minutes: 80, per_game: 20}}), 'luka', true);
  assert.match(loud, /class="pf-observed"[^>]*>Shared 20 min a game</);
});

test('the observed line only appears with games played and reads as plain words', () => {
  assert.equal(Fit.observedText(null), '');
  assert.equal(Fit.observedText({games: 0, minutes: 0, per_game: 0, plus_minus: 5}), '');
  assert.equal(Fit.observedText({games: 12, minutes: 250, per_game: 20.6, plus_minus: 34}), 'Shared 21 min a game');
  assert.equal(Fit.observedText({games: 12, minutes: 2, per_game: 0.2, plus_minus: -7}), 'Rarely on together');
  assert.match(Fit.observedTitle({games: 12, recent_games: 10, minutes: 250, plus_minus: -7}), /−7 in 250 minutes/);
  assert.match(Fit.observedLine({games: 3, per_game: 9, plus_minus: 0}), /class="pf-observed"/);
});

test('friendship is its own heart, never a chip', () => {
  const html = Fit.lineMarkup(mate({friend: {close: true, bond: 80}}), 'luka', true);
  assert.match(html, /class="pf-friend is-close"[^>]*title="Close friends off the court"/);
  assert.doesNotMatch(html, /class="pf-chip /);
  assert.match(Fit.friendMark({close: false}), /title="Friends off the court"/);
  assert.equal(Fit.friendMark(null), '');
});

test('the mode control is a radio group; the current mode is checked', () => {
  const html = Fit.modeControl(mate({mode: 'together'}), 'luka', true);
  assert.match(html, /role="radiogroup"/);
  assert.match(html, /aria-checked="true" data-pf-mode="together"/);
  assert.match(html, /aria-checked="false" data-pf-mode="stagger"/);
  assert.match(html, /data-pf-owner="luka" data-pf-partner="k"/);
  assert.doesNotMatch(html, /disabled/);
});

test('the control is disabled with its reason when the pair cannot be set', () => {
  const out = Fit.modeControl(mate({can_pair: false}), 'luka', true);
  assert.equal((out.match(/ disabled/g) || []).length, 3);
  assert.match(out, /title="Out of the rotation"/);
  const other = Fit.modeControl(mate(), 'luka', false);
  assert.equal((other.match(/ disabled/g) || []).length, 3);
  assert.match(other, /title="Only your own team&#39;s rotation can be set"|title="Only your own team's rotation can be set"/);
});

test('the bar says who the fit is with and has a Clear button', () => {
  const html = Fit.barMarkup('Luka Dončić');
  assert.match(html, /Fit with <b>Luka Dončić<\/b>/);
  assert.match(html, /<button type="button" class="pf-clear" data-pf-clear>Clear<\/button>/);
});

test('nothing is fetched while a sim runs', async () => {
  let calls = 0;
  scope.state = {simulationRunning: true};
  scope.action = async () => { calls += 1; return {}; };
  scope.savePayload = () => ({save_path: 'x'});
  assert.equal(await Fit.load('luka'), null);
  await assert.rejects(Fit.setMode('luka', 'k', 'together'));
  assert.equal(calls, 0);
  scope.state = {simulationRunning: false};
  await Fit.load('luka');
  assert.equal(calls, 1);
});

test('a choice resting while one of the pair is out says so; Auto never does', () => {
  const mate = { player_id: 'r', name: 'Austin Reaves', mode: 'together', hold: 'Dončić', offense: [], defense: [] };
  assert.match(Fit.lineMarkup(mate, 'luka', true), /class="pf-hold"[^>]*>On hold: Dončić out</);
  assert.doesNotMatch(Fit.lineMarkup({ ...mate, mode: 'auto' }, 'luka', true), /pf-hold/);
  assert.doesNotMatch(Fit.lineMarkup({ ...mate, hold: null }, 'luka', true), /pf-hold/);
});
