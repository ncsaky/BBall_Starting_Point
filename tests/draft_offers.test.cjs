const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// The offers search on the draft screen, with each request's answer or failure given by the test.
function room() {
  const calls = [];
  const ctx = {
    calls, redraws: 0, setTimeout: fn => fn(), escapeHtml: String, escapeAttr: String,
    teamLabel: value => value, userTeam: () => 'NYK', savePayload: () => ({}), draftBoardRows: () => [], draftTeamLogo: () => '',
    state: {currentSave: 's', data: {draft: {year: 2027, current_pick_is_user_owned: true, remaining_user_picks: [9],
      current_selection: {selection: {overall_pick: 9, pick_id: 'p9'}}}}},
    action: () => new Promise((resolve, reject) => calls.push({resolve, reject})),
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(`${__dirname}/../src/nba_gm_data/gui/draft-room.js`, 'utf8'), ctx);
  vm.runInContext('redrawDraftOffers = () => { redraws += 1; draftOffersPanel(state.data.draft); };', ctx);
  ctx.panel = () => vm.runInContext('draftOffersPanel(state.data.draft)', ctx);
  ctx.settle = () => new Promise(resolve => setImmediate(resolve));
  return ctx;
}

test('a failed search says so and can be tried again', async () => {
  const ctx = room();
  assert.match(ctx.panel(), /Calling teams…/);
  ctx.calls[0].reject(new Error('offline'));
  await ctx.settle();
  assert.equal(ctx.redraws, 1, 'the screen is redrawn without waiting for a click');
  assert.match(ctx.panel(), /Couldn't reach the teams\. <button[^>]*data-draft-offers-retry>Try again<\/button>/);
  assert.doesNotMatch(ctx.panel(), /Calling teams/);
  assert.equal(ctx.calls.length, 1, 'it does not ask again by itself');
  vm.runInContext('retryDraftOffers()', ctx);
  assert.equal(ctx.calls.length, 2);
  assert.match(ctx.panel(), /Calling teams…/);
  ctx.calls[1].resolve({offers: []});
  await ctx.settle();
  assert.match(ctx.panel(), /No team will move up for it/);
});

test('a late failure from an older search changes nothing', async () => {
  const ctx = room();
  ctx.panel();
  ctx.state.draftCall.target = 14;       // a new question before the first is answered
  ctx.panel();
  assert.equal(ctx.calls.length, 2);
  ctx.calls[0].reject(new Error('late'));
  await ctx.settle();
  assert.match(ctx.panel(), /Calling teams…/);
  assert.equal(ctx.calls.length, 2, 'the search still running is not asked twice');
  ctx.calls[1].resolve({offers: []});
  await ctx.settle();
  assert.match(ctx.panel(), /No team will move up for it/);
});

test('going back to the first question, its old failure does not hide the new search or its answer', async () => {
  const ctx = room();
  ctx.panel();
  ctx.state.draftCall.target = 14;
  ctx.panel();
  ctx.state.draftCall.target = 0;
  ctx.panel();
  assert.equal(ctx.calls.length, 3);
  ctx.calls[0].reject(new Error('late'));
  await ctx.settle();
  assert.match(ctx.panel(), /Calling teams…/);
  ctx.calls[2].resolve({offers: []});
  await ctx.settle();
  ctx.calls[1].reject(new Error('later still'));
  await ctx.settle();
  assert.match(ctx.panel(), /No team will move up for it/);
});
