// Pass 4 (the June walkthrough at 1280x720): Negotiate on a free agent's depth-chart row, sign him, Back. The signing
// refreshed Home behind his page, so the depth chart was a new list by Back and showed its top. Back now finds the new
// list and lines it up on the rows that were at its top; the player who moved (the one just signed) doesn't pull it.
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/card-pages.js'), 'utf8');
const piece = src.slice(src.indexOf('  const keptScrolls = new Map();'), src.indexOf('  function attach(ctx) {'));

const ROW = 75, VIEW = 425, TOP = 120;
// A scrolled list drawn at a 0.8 scale (the page's own scale), rows 75 px apart, in the given order.
function list(order, {scale = 0.8, scrollTop = 0} = {}) {
  const node = {
    tagName: 'DIV', classList: ['depth-body'], isConnected: true, scrollTop,
    scrollHeight: order.length * ROW, clientHeight: VIEW, offsetHeight: VIEW,
    getBoundingClientRect: () => ({top: TOP, bottom: TOP + VIEW * scale, height: VIEW * scale}),
  };
  // Depth chart rows carry data-depth-id (review, Dec 14: the first version matched data-player-id, which they lack).
  const rows = order.map((id, i) => ({dataset: {depthId: id},
    getBoundingClientRect: () => ({top: TOP + (i * ROW - node.scrollTop) * scale, bottom: TOP + ((i + 1) * ROW - node.scrollTop) * scale})}));
  node.querySelectorAll = (sel) => sel === '[data-depth-id], [data-player-id]' ? rows : [];
  node.querySelector = (sel) => rows.find((r) => sel.startsWith(`[data-depth-id="${r.dataset.depthId}"]`)) || null;
  return node;
}
function page(node) { const el = {node, isConnected: true, dataset: {pagesPage: 'home'}, querySelectorAll: (sel) => (sel === '*' || sel === 'div.depth-body') ? [el.node] : []}; return el; }
function load() {
  const ctx = {CSS: {escape: (v) => String(v)}};
  vm.createContext(ctx);
  vm.runInContext(`${piece}\nlet last = [];\nthis.remember = (el) => { last = noteScrolls(el, 'home'); }; this.putBack = putBack; this.saved = () => last; this.keep = keepScrolls; this.noteForRedraw = noteForRedraw;`, ctx);
  return ctx;
}
const before = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];

test('the same list, hidden and shown again (its scroll dropped to 0): back to the same place', () => {
  const ctx = load(), node = list(before, {scrollTop: 300}), el = page(node);
  ctx.remember(el);
  node.scrollTop = 0;
  ctx.saved().forEach(ctx.putBack);
  assert.equal(Math.round(node.scrollTop), 300);
});

test('a signing redrew the list behind his page: the new list goes to the same rows, not its top', () => {
  const ctx = load(), old = list(before, {scrollTop: 300}), el = page(old);
  ctx.remember(el);
  // G (on screen, the one negotiated with) signed: he moves up with the roster; everyone else keeps their order.
  old.isConnected = false;
  el.node = list(['G', ...before.filter((id) => id !== 'G')]);
  ctx.saved().forEach(ctx.putBack);
  // E was at the top before; E and F are one row lower now (G went above them), H on are where they were.
  assert.ok([300, 375].includes(Math.round(el.node.scrollTop)), `scrollTop ${el.node.scrollTop}`);
});

test('a list with no player rows goes back to its pixel place; one already moved is left alone', () => {
  const ctx = load(), node = list([], {scrollTop: 0}), el = page(node);
  node.scrollHeight = 2000; node.scrollTop = 260;
  ctx.remember(el);
  node.scrollTop = 0;
  ctx.saved().forEach(ctx.putBack);
  assert.equal(node.scrollTop, 260);
  ctx.remember(el);
  node.scrollTop = 40;
  ctx.saved().forEach(ctx.putBack);
  assert.equal(node.scrollTop, 40);
});

test('Home drawn again from scratch (a new page and a new list): found by its page, same rows', () => {
  const ctx = load(), old = list(before, {scrollTop: 300}), el = page(old);
  ctx.remember(el);
  old.isConnected = false; el.isConnected = false;
  const fresh = page(list(['G', ...before.filter((id) => id !== 'G')]));
  ctx.document = {querySelector: (sel) => sel === '[data-pages-page="home"]' ? fresh : null};
  ctx.saved().forEach(ctx.putBack);
  assert.ok([300, 375].includes(Math.round(fresh.node.scrollTop)), `scrollTop ${fresh.node.scrollTop}`);
});

test('a signing\'s Home refresh: the old board noted as it comes down, the new list lined up on the same rows', async () => {
  const ctx = load(), old = list(before, {scrollTop: 300}), el = page(old);
  let fresh = null;
  ctx.document = {querySelector: (sel) => sel === '[data-pages-page="home"]' ? fresh : null};
  // Outside a kept refresh, taking the board down notes nothing.
  ctx.noteForRedraw(el, 'home');
  const value = await ctx.keep(async () => {
    ctx.noteForRedraw(el, 'home');   // CardBoard.unmount -> the pages' dispose(), old markup still on screen
    old.isConnected = false; el.isConnected = false;
    fresh = page(list(['G', ...before.filter((id) => id !== 'G')]));
    return 7;
  });
  assert.equal(value, 7);
  assert.ok([300, 375].includes(Math.round(fresh.node.scrollTop)), `scrollTop ${fresh.node.scrollTop}`);
});

test('a kept refresh with no redraw leaves the list alone', async () => {
  const ctx = load(), node = list(before, {scrollTop: 300}), el = page(node);
  await ctx.keep(async () => { node.scrollTop = 120; });
  assert.equal(node.scrollTop, 120);
});

test('the signing page refresh goes through keepScrolls', () => {
  const fa = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/app-free-agency.js'), 'utf8');
  assert.match(fa, /pages\.keepScrolls\(\(\) => refreshDashboardAfterPhaseMutation\("freeagency", nextRoom\)\)/);
  assert.match(src, /showDetail\(id, \{reopen: true\}\)/);
  const depth = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/home-depth.js'), 'utf8');
  assert.match(depth, /class="depth-row\$\{fitClass\(row\)\}" data-depth-id=/, 'the rows Back lines up on carry data-depth-id');
  assert.match(src, /dispose\(\) \{\n\s+if \(currentPage && currentPage !== DETAIL\) noteForRedraw\(pageEls\.get\(currentPage\), currentPage\);/);
  const talks = fs.readFileSync(path.join(__dirname, '../src/nba_gm_data/gui/contract-talks.js'), 'utf8');
  assert.match(talks, /keep\(\(\) => globalThis\.refreshHome\?\.\(\)\)/);
});
