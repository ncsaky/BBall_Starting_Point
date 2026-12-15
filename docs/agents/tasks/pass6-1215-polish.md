# PASS6-POLISH · Salary marker, comparables, scouting links, two fixes (Pass 6 worker, Sonnet)

Progress: 2/6 - checkbox and scroll done; contract plot next

## Objective (the user's words, condensed; secondary to the trade work, only if it can be done well)
1. Prototype dragging the player's salary marker up and down on the contract comparables plot, with an uncertainty
   region drawn from public market/comparable evidence only (never his hidden number). Keep typed salary input, legal
   limits, previous-salary information and the full-height payroll chart. Keep the uncertainty that makes negotiation fun.
2. Let the user explore comparable players (open one, look around) without losing the draft offer.
3. Investigate clickable evidence in the player scouting summaries: a phrase links to the rating, chart or tab it comes
   from, with a subtle temporary highlight there.
4. Fix intermittent trade offer checkboxes (find which checkboxes misfire and why: clicks lost to a redraw, row click
   and input click both toggling, a stale render). 
5. Your Team: reset the vertical scroll when the user deliberately leaves that section; keep the position when opening
   and returning from a player card or doing an action inside the section.
Precise information is a strength of this game: hide nothing.

## What exists
- Contract talks: `gui/contract-talks.js` (the `.ct3` layout from Pass 5; comparables plot `compsMarkup`, `fillCompare`,
  `loadComps`, guide line, legal ceiling, your draft and his ask marked), server `extension_analysis.comparable_contracts`
  and `app_actions.contract_comparables`; market estimates `extension_analysis.market_estimate`.
- Player card scouting summary: `gui/app-player-card.js`, `gui/card-pages.js`, `gui/card-board.js` (find where the
  summary text is built and which tab/rating each sentence comes from).
- Trade checkboxes: Builder asset checkboxes `gui/app-trade-tiles.js` (~777, wired in `wireTradeAssetControls` ~1-30:
  row click triggers the checkbox; `toggleAsset` ~148; `renderTradeRoom` redraws the whole modal); inbound offers' view
  checkboxes (`offerViewsBar` ~480).
- Your Team scroll: `gui/home-depth.js` (~1331-1335, ~2009-2053, ~2114-2115).

## Boundaries
- Worktree `.claude/worktrees/p6-polish` (branch `claude/p6-polish`, from the Pass 6 integration branch when you start).
  Commit WIP checkpoints; the coordinator merges.
- Files: `gui/contract-talks.js/.css`, `extension_analysis.py`/`app_actions.py` (comparables payload only), the scouting
  summary code in `gui/app-player-card.js`/`gui/card-pages.js`/`gui/card-board.js`, the checkbox wiring in
  `gui/app-trade-tiles.js` (wiring only), `gui/home-depth.js` (scroll handling only, not the fit parts), `gui/index.html`
  (cache tags), new tests. Nothing else.
- No engine, negotiation-rule or rating changes; the uncertainty region uses only what the page already shows publicly
  (comparable deals, market estimate), never the hidden number.
- Test saves: copy with `nba_gm_data.save_copy` into `output/p6-polish/`; never the user's saves or ports.
- Laptop: focused tests only; one game server (port 8806), stopped when idle; your own browser tab.

## Acceptance
- Each item: done and checked in the game, or a short note why not. Browser tests for the drag (keyboard and typed input
  still agree), the comparables round trip keeping the draft, the checkbox fix and the scroll rule.
- Screenshots in `output/p6-polish/`. Report at the top of this file: plain-language summary first. Then stop.
