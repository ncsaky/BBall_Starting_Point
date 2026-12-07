// PLAYERS-AS-PEOPLE slice 3: the conversation's markup (gui/player-talk.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui', 'player-talk.js'), 'utf8');
const load = () => {
  const context = {document: {addEventListener() {}, querySelector() { return null; }}};
  context.globalThis = context;
  vm.runInNewContext(source, context);
  return context.PlayerTalk;
};
const room = (extra = {}) => ({
  status: 'ok', player_id: 'p1', name: 'James <Harden>', stage: 'restless', concern: 'role',
  mood: {word: 'Restless', reason: 'wants a bigger role', stage: 'restless'},
  thread: [{who: 'him', text: "I'm playing 12 minutes a game. At my level I should be closer to 30."}],
  fair: {fair: true, text: 'Players at his level play about 30 minutes; he plays 12. He has a point.'},
  promises: [], answered: false,
  options: [
    {key: 'promise_minutes', label: 'Promise him minutes', kind: 'promise', minutes: {min: 10, max: 36, step: 2, value: 30, playing: 12}},
    {key: 'promise_start', label: 'Promise him a starting spot', kind: 'promise', disabled: "He won't believe that again this season."},
    {key: 'earn_it', label: 'Tell him to earn it', kind: 'stance'},
  ],
  ...extra,
});

test('his line, the fair read, a minutes slider and the answers, escaped', () => {
  const html = load().markup(room());
  assert.match(html, /<b>James &lt;Harden&gt;<\/b><span class="pt-mood is-restless">Restless · wants a bigger role<\/span>/);
  assert.match(html, /class="pt-msg is-him"><p>I&#39;m playing 12 minutes a game/);
  assert.match(html, /<p class="pt-fair">Players at his level/);
  assert.match(html, /type="range" data-pt-minutes min="10" max="36" step="2" value="30"/);
  // The slider is the number promised; the note says it does not set his minutes (user, 2026-12-07).
  assert.match(html, /<label for="pt-minutes">Minutes to promise <output data-pt-minutes-out>30<\/output><\/label>/);
  assert.match(html, /<small>He plays 12 now\. He'll judge you on what he plays; set his minutes on Home › Players\.<\/small>/);
  assert.match(html, /data-pt-answer="promise_minutes">Promise him <span data-pt-minutes-label>30<\/span> minutes<\/button>/);
  assert.match(html, /data-pt-answer="promise_start" disabled title="He won&#39;t believe that again this season."/);
  assert.match(html, /class="ui-command pt-answer is-promise" data-pt-answer="promise_minutes"/);
  assert.match(html, /class="ui-command pt-answer" data-pt-answer="earn_it">Tell him to earn it/);
  assert.doesNotMatch(html, /pt-quiet/);
});

test('after an answer: the thread, his promises and a short closing line', () => {
  const talk = load();
  const answered = room({options: [], answered: true, stage: 'content', status: 'content',
    thread: [...room().thread, {who: 'you', text: "You'll start."}], promises: ['You promised him a starting spot']});
  const html = talk.markup(answered);
  assert.match(html, /class="pt-msg is-you"><p>You&#39;ll start.<\/p>/);
  assert.match(html, /<ul class="pt-promises"><li>You promised him a starting spot<\/li><\/ul>/);
  assert.match(html, /He'll wait and see./, 'a promise is still open');
  assert.match(talk.markup(room({options: [], status: 'content', stage: 'content'})), /He's fine for now./);
  assert.match(talk.markup(room({options: [], answered: true})), /He's heard you./);
  assert.match(talk.markup({status: 'quiet'}), /He has nothing to talk about./);
});

test('a player refusing to play: the note and the one answer left', () => {
  const html = load().markup(room({stage: 'wants_out', answered: true, note: 'He is refusing to play: 5 more games.',
    options: [{key: 'suspend', label: 'Suspend him (7 games)', kind: 'stance'}]}));
  assert.match(html, /<p class="pt-fair pt-note">He is refusing to play: 5 more games.<\/p>/);
  assert.match(html, /data-pt-answer="suspend">Suspend him \(7 games\)/);
});

test('slice 5: a feud shows the teammate, the settle/back/ride answers and the trade buttons', () => {
  const html = load().markup(room({
    player_id: 'a', name: 'Ann Ames', stage: 'unhappy', concern: 'teammate', feud: 'feud', fair: null,
    mood: {word: 'Feuding', reason: 'feuding with Bob <Reid>', stage: 'unhappy'},
    thread: [{who: 'him', text: 'Bob Reid is taking my minutes. Somebody needs to sort it out.'}],
    teammate: {id: 'b', name: 'Bob <Reid>', headshot_url: '/b.png'},
    trade_targets: [{id: 'b', label: 'Trade Reid'}, {id: 'a', label: 'Trade Ames'}],
    options: [
      {key: 'feud_minutes', label: 'Settle their roles: promise him minutes', kind: 'promise', minutes: {min: 10, max: 36, step: 2, value: 30, playing: 22}},
      {key: 'feud_back_him', label: 'Back Ames', kind: 'stance'},
      {key: 'feud_ride', label: 'Let it ride', kind: 'stance'},
    ],
  }));
  assert.match(html, /class="pt-mate"><img class="pt-face is-small" src="\/b.png"/);
  assert.match(html, /<small>Bob &lt;Reid&gt;<\/small>/);
  assert.match(html, /Feuding · feuding with Bob &lt;Reid&gt;/);
  assert.match(html, /data-pt-answer="feud_minutes"/);
  assert.match(html, /data-pt-minutes/);
  assert.match(html, /<div class="pt-trades"><button type="button" class="ui-command pt-trade" data-pt-trade="b">Trade Reid<\/button>/);
});
