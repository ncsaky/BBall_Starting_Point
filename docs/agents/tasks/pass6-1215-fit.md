# PASS6-FIT · The fit constellation in every trade decision (Pass 6 worker, Opus)

Progress: 2/8 - map comparison (more than five) in the Your Team fit map

## Objective (the user's words, condensed)
The user loves the new constellation (Pass 5 fit map) and wants it much more. Make the complete constellation available
before starting trade talks, while building a trade, when reviewing inbound offers, and when judging the post-trade
roster. A clear current five vs after-the-deal comparison: stable positions where possible, meaningful changes
highlighted, reversible bench substitutions, projected roles made explicit. Never silently assume an arriving starter
plays zero minutes or inherits his old team's minutes. Replace the understated "On the floor after the deal" list with
something genuinely useful. Several meaningful relationships between the same two players, including several reasons on
one side of the ball where justified. Fix the confusing ball-screen shares across hypothetical lineups: a number needs an
explicit common five; use words where the lineup is hypothetical or differs between pairs. Keep the four relationship
classes (Complement, Cover, Overlap, Competition), the individual symbols, the Offense/Defense filters and the icon/map
interaction; do not adopt the standalone study's broader visual styling.

More than five players at once: the main case is two alternative players beside the same four teammates. Keep the
five-player constellation and its collective read. With more than five shown, no five-wide conclusions unless one
particular five is being evaluated. Highlight individuals and groups. A natural way to compare two alternatives against
four common teammates, each hypothetical five computed on its own. Never treat six players as on the floor together.
Keep stable node positions, the four classes, symbols and filters. Avoid extra controls and clutter. Prototype this
interaction before integrating it widely (build it in the Your Team fit map first, check it, then bring it to trades).
Precise, abundant basketball information is a strength of this game: hide nothing that the brief does not name.

## What exists (map, Dec 15; Pass 5 worktree line numbers)
- `fit_map.read` (fit_map.py ~549) via `lineup_fit_action` (app_actions ~4665): payload five/ids/minutes/without/adding
  (first 4)/focus/swaps/base; output players, five (links, notes, change), pairs (each with `read_in` "five"/"likely" and
  `with`), kinds, swaps (every one-player bench swap precomputed). Cache `_LINEUP_FIT_CACHE`.
- Links: `links()` (~212) can already emit several rows per pair; `gui/fit-map.js` `graph()`/`wire()` draw one stroke and
  one badge per category per pair (same-category reasons collapse). Node positions: 5 fixed points (`COURT`, `ORDER`),
  `swap()` keeps the slot.
- Trade Room: `tradeFitRequest`/`tradeFitSectionHtml`/`tradeFitMapHtml`/`loadTradeFitMap` (app-trades.js ~2000-2140),
  `FitMap.moveList(..., {title: "On the floor after the deal"})`, under "Fit with your team" (`RosterFit.changeRows`).
- Minutes: arrivals get 0.0 (app_actions ~4709, `_fit_minutes` ~4612); arrival pairs are read in a `likely_five`
  (fit_map ~497) of the pair plus the three highest-minute others; `pair_fit._likely_others` (~333) doesn't skip 0-minute
  players.
- Ball screens: `_screen_share` (fit_map ~178) = screener's weight over the other four of that five; "sets about N in 10
  of B's ball screens"; shown for pairs read in the shown five AND in each pair's own likely five, so numbers differ
  between pairs.
- Also shown: Your Team Fit checkbox (home-depth.js ~981-1090), free agency (app-free-agency.js ~1289-1330), player card
  Team Fit page (roster-fit.js). Study reference: `output/fit-study-1215/` in the main checkout (map.js, map.css,
  study.txt, group.txt, preview/index.html): interaction only.

## Direction
1. Projected roles: for any hypothetical roster (after a deal, with a free agent), get the coach's own projection
   (find the function the game uses to build AI/coach rotations and minutes; run it on a copy) so every player has an
   explicit projected role and minutes ("Starts, about 31 min", "Bench, about 18 min", "Out of the rotation") shown and
   labelled as the coach's projection. The user can change the five with reversible bench substitutions. The user's
   own minutes plans are not changed by previews.
2. Comparison: the current five vs the projected five after the deal, side by side or as one map with a before/after
   toggle, nodes stable (a newcomer takes the departing player's slot where he replaces him), real changes highlighted
   (links gained, lost, changed), collective notes for each five.
3. Alternatives: N > 5 nodes, chiefly 4 common teammates + 2 alternatives sharing a slot (e.g. the departing starter and
   the arriving one, or two trade targets). Each five computed on its own; links of each alternative shown with clear
   grouping; selecting one alternative evaluates that five (collective read shown only then). No link between the two
   alternatives as if on the floor together.
4. Several relationships per pair: draw them distinctly (e.g. two badges on one side, or a split stroke) without clutter;
   the side panel lists all reasons.
5. Ball-screen numbers only inside an explicit common five that the panel names; words otherwise.
6. Reach it from: the Builder (live as assets change, with a stale-response guard), inbound offers and talks (a "Fit"
   view of the post-trade roster), before talks (the player card / team page of another team's player: the full map with
   him added to our team), and the post-trade roster review. Replace "On the floor after the deal" with the comparison.
7. Keep the read fast (the Trade Room must stay responsive; measure).

## Boundaries
- Worktree `.claude/worktrees/p6-fit` (branch `claude/p6-fit`, from the Pass 5 merge). Commit WIP checkpoints on your
  branch after each meaningful step; the coordinator merges.
- Files you own: `fit_map.py`, `roster_fit.py`, `pair_fit.py` (fit read only; it must not change what the sim does),
  `app_actions.py` (`lineup_fit_action`, `roster_fit_action`, `_fit_minutes`, a projected-roles helper), `gui/fit-map.js`,
  `gui/fit-map.css`, `gui/roster-fit.js/.css`, `gui/home-depth.js` (fit parts), `gui/app-free-agency.js` (fit parts),
  `gui/app-trades.js` (the fit section ~2000-2140 and one slot hook only), a new `gui/trade-fit.js`, a one-line hook in
  `gui/trade-talks.js` / `gui/app-shell.js` for inbound offers if needed, `gui/index.html` (cache tags), new tests.
- Other workers at the same time: NEGO (Builder readout, submit, talks), PLAN (pocketed deals, calendar, Redirect for
  incoming players), CALL (contract offers, sim stops). Don't edit their areas.
- No basketball engine, minutes-model or rating changes (reading the coach's projection is fine; changing it is not).
  Don't modify any live career or the user's playtest saves. Test saves: copy with `nba_gm_data.save_copy` into
  `output/p6-fit/` (check `history_store.path` names the copy's own file).
- Style: `docs/UI_STYLE_GUIDE.md`, `docs/UI_INTERACTION_GUIDE.md`; less text, no captions that repeat the graphic, check
  contrast on the real background. Keep the horizontal navigation, fixed footer, sidebar, checkbox philosophy, rotation
  plans and morale sliders untouched.
- Laptop: 16 GB RAM, other workers beside you. Focused tests only (`--workers 1`). At most one game server (port 8803)
  for checks, stopped when idle. Use the built-in browser only in your own tab on your own port.

## Acceptance
- Step 1: the >5 interaction prototyped in the Your Team fit map; screenshots in `output/p6-fit/`; note what you chose.
- Then trades: Builder, inbound offer, talks, player card of another team's player, post-trade review; screenshots at
  1280x720 and 1440x900.
- Tests: fit_map unit tests (several reasons per pair, explicit-five numbers, no five-wide notes with >5, each
  alternative five computed separately, projected roles never 0 for an arriving starter); browser tests for the map.
- Speed: report the read's time for a Builder change (cold and warm).
- Report at the top of this file: plain-language summary first, then details, open questions. Then stop.
