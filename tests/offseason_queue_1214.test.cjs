// PASS4-1214 (Q): June decisions go to the server one at a time, each click once, and Home is drawn again once.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gui = path.join(__dirname, '..', 'src', 'nba_gm_data', 'gui');
const source = fs.readFileSync(path.join(gui, 'app-draft-offseason.js'), 'utf8');
const block = source.slice(source.indexOf('/* offseason-queue:start'), source.indexOf('/* offseason-queue:end */'));
const context = {};
vm.createContext(context);
vm.runInContext(`${block}; globalThis.createOffseasonQueue = createOffseasonQueue;`, context);
const {createOffseasonQueue} = context;

const gate = () => { let open; const promise = new Promise((resolve) => { open = resolve; }); return {promise, open}; };
const spec = (id, choice = 'tender', name = `P${id}`) => ({kind: 'twqo', playerId: String(id), choice, name});

function rig(sendFor = () => ({status: 'tendered'})) {
  const log = {sent: [], marks: [], fails: [], oks: [], refreshes: []};
  const queue = createOffseasonQueue({
    send: async (s) => { log.sent.push(`${s.playerId}:${s.choice}`); return sendFor(s, log); },
    mark: (entry) => log.marks.push(`${entry.spec.playerId}:${entry.state}`),
    ok: (s) => log.oks.push(s.playerId),
    fail: (s, reason) => log.fails.push(`${s.name}: ${reason}`),
    refresh: async (batch) => { log.refreshes.push(batch.map((entry) => entry.spec.playerId)); },
  });
  return {queue, log};
}

test('two different decisions: two writes in click order, one redraw at the end', async () => {
  const first = gate();
  const {queue, log} = rig((s) => (s.playerId === '1' ? first.promise.then(() => ({status: 'tendered'})) : {status: 'tendered'}));
  const a = queue.enqueue(spec(1));
  const b = queue.enqueue(spec(2));
  await Promise.resolve();
  assert.deepEqual(JSON.parse(JSON.stringify(log.sent)), ['1:tender'], 'the second waits for the first answer');
  assert.deepEqual(JSON.parse(JSON.stringify(log.marks.slice(0, 2))), ['1:sending', '2:sending'], 'both rows say Sending at once');
  first.open();
  await Promise.all([a, b]);
  assert.deepEqual(JSON.parse(JSON.stringify(log.sent)), ['1:tender', '2:tender']);
  assert.deepEqual(JSON.parse(JSON.stringify(log.refreshes)), [['1', '2']], 'one redraw for both');
  assert.equal(queue.busy(), false);
});

test('the same decision clicked again while pending is one write', async () => {
  const hold = gate();
  const {queue, log} = rig(() => hold.promise.then(() => ({status: 'tendered'})));
  const a = queue.enqueue(spec(1));
  const b = queue.enqueue(spec(1));
  const c = queue.enqueue(spec(1));
  hold.open();
  await Promise.all([a, b, c]);
  assert.deepEqual(JSON.parse(JSON.stringify(log.sent)), ['1:tender']);
  assert.equal(b, a);
});

test('the opposite choice for the same player is its own click, sent after the first', async () => {
  const {queue, log} = rig();
  await Promise.all([queue.enqueue(spec(1, 'tender')), queue.enqueue(spec(1, 'none'))]);
  assert.deepEqual(JSON.parse(JSON.stringify(log.sent)), ['1:tender', '1:none']);
});

test('one failure names its player and leaves the other result alone', async () => {
  const {queue, log} = rig((s) => { if (s.playerId === '1') throw new Error('Roster is full.'); return {status: 'tendered'}; });
  await Promise.all([queue.enqueue(spec(1, 'tender', 'Ada Short')), queue.enqueue(spec(2, 'tender', 'Bo Long'))]);
  assert.deepEqual(JSON.parse(JSON.stringify(log.fails)), ['Ada Short: Roster is full.']);
  assert.deepEqual(JSON.parse(JSON.stringify(log.oks)), ['2']);
  assert.deepEqual(JSON.parse(JSON.stringify(log.refreshes)), [['2']], 'only what was written is redrawn');
  assert.ok(log.marks.includes('1:failed'), 'his buttons are released');
});

test('a refusal from the server counts as a failure for that player only', async () => {
  const {queue, log} = rig((s) => (s.playerId === '2' ? {status: 'blocked', reason: 'The deadline passed.'} : {status: 'tendered'}));
  await Promise.all([queue.enqueue(spec(1)), queue.enqueue(spec(2, 'none', 'Cy Wide'))]);
  assert.deepEqual(JSON.parse(JSON.stringify(log.fails)), ['Cy Wide: The deadline passed.']);
  assert.deepEqual(JSON.parse(JSON.stringify(log.refreshes)), [['1']]);
});

test('nothing written means no redraw', async () => {
  const {queue, log} = rig(() => ({status: 'blocked', reason: 'no'}));
  await queue.enqueue(spec(1));
  assert.deepEqual(JSON.parse(JSON.stringify(log.refreshes)), []);
});

test('a click while the redraw runs waits for it, writes, and gets its own redraw', async () => {
  const slow = gate();
  const log = {sent: [], refreshes: []};
  const queue = createOffseasonQueue({
    send: async (s) => { log.sent.push(s.playerId); return {status: 'tendered'}; },
    refresh: async (batch) => { log.refreshes.push(batch.map((e) => e.spec.playerId)); if (log.refreshes.length === 1) await slow.promise; },
  });
  const a = queue.enqueue(spec(1));
  await new Promise((resolve) => setTimeout(resolve, 5));
  const b = queue.enqueue(spec(2));
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(JSON.parse(JSON.stringify(log.sent)), ['1'], 'the second write does not start under the redraw');
  slow.open();
  await Promise.all([a, b]);
  assert.deepEqual(JSON.parse(JSON.stringify(log.sent)), ['1', '2']);
  assert.deepEqual(JSON.parse(JSON.stringify(log.refreshes)), [['1'], ['2']]);
});

test('a failed redraw does not stop the line', async () => {
  const log = {sent: [], broken: 0};
  const queue = createOffseasonQueue({
    send: async (s) => { log.sent.push(s.playerId); return {status: 'tendered'}; },
    refresh: async () => { throw new Error('offline'); },
    refreshFailed: () => { log.broken += 1; },
  });
  await queue.enqueue(spec(1));
  await queue.enqueue(spec(2));
  assert.deepEqual(JSON.parse(JSON.stringify(log.sent)), ['1', '2']);
  assert.equal(log.broken, 2);
});

test('the decision buttons all go through the queue, and the to-do row activates the chart', () => {
  assert.match(source, /function decideTwoWayQualifyingOffer[\s\S]*queueOffseasonDecision\("twqo"/);
  assert.match(source, /async function decideQualifyingOffer[\s\S]*queueOffseasonDecision\("qo"/);
  assert.match(source, /async function decideOffseasonOption[\s\S]*queueOffseasonDecision\("option"/);
  const progress = fs.readFileSync(path.join(gui, 'progress.js'), 'utf8');
  assert.match(progress, /find: ids\}\);\n\s*\};\n\s*group\(\["team_option"/, 'the qualifying-offer row points at its players');
  assert.match(progress, /setTimeout\(activateChart, 0\)/);
});
