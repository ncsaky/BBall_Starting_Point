# PASS6-POLISH · Salary marker, comparables, scouting links, two fixes (Pass 6 worker, Sonnet)

Progress: 6/6 - done, in review


## Report (Sonnet, 2026-12-15)

**TL;DR:** all five items are done and checked in the game on a copy of the Sep 1 save. Nothing touches negotiation rules, ratings or the engine.

1. **Drag the salary marker.** On the Comparables tab, your draft's dot is now a handle once an offer draft exists (salary and years chosen, offer open). Drag it up or down, or focus it and press the arrow keys (0.1M a step, Shift 1M, Home/End for the ends). It stays inside the legal range and moves the same draft the typed box uses, so the Offer tab, the "largest legal" line, the by-year schedule and the payroll chart follow; I checked that drag, arrow keys and typed salary all land on the same number. Typing, legal limits, previous-salary marks and the full-height payroll chart are unchanged. The new uncertainty region is a dashed box at his OVR (plus or minus 4) spanning the middle half of the signed deals within 4 OVR, with the middle line; hover gives the words. It uses only the deals already plotted (the server now also sends their quartiles), never his hidden number, and shows nothing with fewer than three close deals. Not done: you cannot yet start a draft by clicking an empty plot (no draft means no handle).
2. **Explore comparables without losing the offer.** Click (or Enter on) any dot to open that player's card; Back returns to the talks window on the Comparables tab with your draft untouched (checked: 31.8M draft survived the round trip). The hover says "Click to open his card".
3. **Clickable evidence in "Things to watch".** The contract, aging, growth and health lines are now quiet dotted-underline links: aging and growth go to the projection chart, contract lines to the payroll, health slides the card to the injury body map. The target gets a short blue glow (about 1.8 s; a plain outline with reduced motion). "Can sign an extension now" and storyline lines stay plain text. This covers the one prose summary that has real sources on the card; the scouts' tags and role labels have no chart behind them, so I left them.
4. **Trade checkboxes.** Cause I could prove: when a click was refused (Trade Finder's five-asset limit, a locked talk subject) the box flipped by itself and nothing redrew it, so it showed a choice the deal did not hold. Now the box is set back to what the deal holds after every click. The other plausible cause (a redraw landing between mouse-down and mouse-up, which drops the click) is not provably fixed: I could not reproduce it; row-click and box-click do not double toggle (the row handler skips clicks on the box).
5. **Your Team scroll.** The chart's rows go back to the top when the sideways strip has carried the whole chart out of view (checked live: scrolled 150, swiped away, 0). Opening or returning from a player card, and actions in the chart, keep the place (the strip does not move, and an open player page is skipped). Not covered: leaving by a nav button to another page, which hides the page itself.

**Files:** src/nba_gm_data/gui/contract-talks.js and .css, extension_analysis.py (close_low/close_high only), gui/player-career.js and player-page.css (the Things to watch lines, outside the brief's file list but where that text and its sheet live; appended rules only), app-trade-tiles.js (wiring only), home-depth.js (scroll rule only), index.html (cache tags), tests/p6_trade_checkbox, p6_team_scroll, p6_comparables_plot, p6_evidence_links (.test.cjs), tests/player_career.test.cjs (one regex now allows the link).

**Tests:** node --test on p6_*, contract_talks, trade_*, home_depth_*, player_* , offer_*: 259 run, all pass after fixing a style-scope rule (earlier run: 1 failure, fixed). No Python suite run (only a one-field payload addition; checked live against the copied save). Quick/full suites not run.

**Screenshots:** output/p6-polish/comparables-band-entry-1280.jpg, comparables-draft-mark-1280.jpg, comparable-card-opened-1280.jpg (1280x720; 1440x900 not taken). Test copies and server removed.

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
