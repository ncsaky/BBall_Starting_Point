# PASS6-FIT · The fit constellation in every trade decision (Pass 6 worker, Opus)

Progress: 8/8 - done, report below (status: review)

## Report (Dec 15, PASS6-FIT, for review)

**TL;DR.** The fit map now compares two fives on one map (the five now and the five after a move, or your five and a
bench preview), and it opens from every trade decision: the Trade Builder, "What it does › The team", incoming offers
and talks, another team's player card and a free agent. Every player shows the coach's projected role ("Starts, about
36 min", "Bench, about 12 min", "Out of the rotation"); a newcomer never shows zero minutes.

**What changed for the player**
- *Two fives on one map.* Where the two fives differ, that place holds both players inside one faint oval (yours first,
  the other beside or below); the four who stay keep their places, so nobody jumps. A newcomer takes the place of the
  starter he replaces. A long-pill picker at the top reads "Your five | Both | Preview" (in trades "Now | Both | After
  the deal"; on a player card "Now | Both | With Harper"). Shown only while two fives differ, so a plain map is unchanged.
  - *Preview / After the deal* (default): that five's links; links it gains get a small "+" flag, links it loses stay
    faint and dashed beside the player who leaves. The panel names the five, says what changes against yours, then the
    links gained, lost and changed.
  - *Your five / Now*: your five on its own, with the minutes as they are now.
  - *Both*: each alternative read in his own five ("Wallace or Harper · With Haliburton, Dybantsa, Murray-Boyles and
    Kessler. Each five read on its own."), his role, his links, then links between the four that exist in one five only.
    No five-wide notes and no verdict in this view. The two alternatives are never linked.
  - Clicking one alternative reads his five; clicking him again shows both. Bench swaps, Undo and Reset work as before.
- *Numbers only inside a named five.* Ball-screen and shot-share numbers ("about 4 in 10 of Haliburton's ball screens")
  appear only for the five on show, which the panel names. A pair read in "its most likely five" uses words ("would be
  one of Tatum's main ball screeners", "both want the ball"), since those fives differ pair by pair and their numbers
  contradicted each other. A handler's own trap rate stays a number (it is his, in any five).
- *Several reasons per pair* are drawn as separate badges along the line (already partly true; now spread and
  flagged per reason in comparisons).
- *Trade Room › What it does › The team* replaces "On the floor after the deal" with "Five on the floor": five tiles,
  place by place; a changed place shows "Wallace → Harper" highlighted; each tile has the projected role, and a starter
  whose minutes the move changes shows "was 32". Below: any bench player whose rotation status changes (Now / After
  the deal), the five's change lines ("Harper for Wallace: more creation."), "Links gained / Links lost" icons (each
  with its sentence on hover), and a Fit map button.
- *Builder:* a "Fit map ↗" button in the steps bar for the deal as it stands (read a moment after the deal stops
  changing; a slow answer for an older deal is kept, never shown for the new one).
- *Offers and talks:* a "Fit map" button beside the package of any offer or talk proposal on the desk.
- *Player card (another team) and free agents:* a "Fit map" button under "With your players". He opens in the place of
  the starter he would push hardest (same position, fewest minutes), against your five, as a labelled preview: the game
  itself keeps your five when nobody leaves, so he would start on the bench.

**Projected roles.** Read from the game's own rules, nothing saved: after a move, the plan the game sets on the next
game day (your plan for the players who stay; each newcomer gets the coach's own minutes for him on the new roster,
taken first from the minutes of the players who leave, then a minute at a time from the biggest plans); the five is
your five less anyone who left, the open place filled the way the game fills it. Labelled "Projected after the move,
everyone available" with the explanation on hover. Your Team keeps "your minutes as set".

**Prototype choice (step 1).** Built in Your Team first (bench swap → split place, three-way picker). Considered and
rejected: six nodes on one court (reads as six on the floor), and two maps side by side (positions jump, double clutter).
Chose: one map, one shared place per difference, one picker. At the foot of the court the pair stands one above the
other with names outside, so a line from the other foot never runs through the first player.

**Tests.** Python `tests.test_fit_map` 16/16 (new: newcomer gets the coach's minutes; arriving starter "Starts, about N
min", never 0; each five read on its own with its own links, the leaving player never in a pair, swap or bench;
several links per pair, each its own kind; numbers only in the named five; an asked five read against an asked base
keeps minutes). `test_lineup_fit`, `test_pair_fit`, `test_roster_fit`, `test_team_fit`: 51/51. Browser: new
`tests/fit_map_compare.test.cjs` 7/7 (positions, gained/lost marks, no link between alternatives, Both view has no
five-wide notes, roles, offer/talk requests and button placement, the card's one-arrival preview);
`pair_fit_moves_ui.test.cjs` 8/8 (two outdated PASS 5 checks rewritten for the new summary); pair_fit_ui, trade_fit,
free_agency_room, offer_views, trade_talks (+1214), trade_builder_steps, trade_workspace, trade_room_redo,
player_card_layers, card_1202, trade_counter_offer, trade_projection, talks_phase2_pass4, trade_talk_targets_pass4 all
pass. The full suite has not been run.

**Speed** (Washington, Dec 16 2034 copy; server warm with the save loaded): a new deal in the Builder 0.45-0.55 s
(read in the background after a 0.45 s pause), the same deal again 0.008 s; a preview five inside the map 0.42 s; the
first fit read of a session about 4.9 s (builds the league spreads once, as before). Loading this large save in a fresh
process takes 22 s, unchanged and not part of the fit.

**Open items / decisions for the coordinator**
1. *Two minute projections on one page.* The Trade Room's "Who plays" table (trade_team_impact_payload, not mine) shows
   different minutes from the fit's projection (e.g. Murray-Boyles 34→29 there, "about 24" in the five tiles; the
   table also ignores injured players differently). Suggest making the table use `_fit_projection` so the page agrees.
2. Hooks outside the fit section: `app-trades.js` offer list line (`tradeFitOfferCard(offerCard(...))`, one line) and
   the steps-bar slot from `tradeFitAfterRender`; `roster-fit.js` and `app-free-agency.js` one button each. No edit to
   trade-talks.js or app-trade-tiles.js.
3. No incoming offers existed in the test save, so the offer/talk button was checked only by browser tests.
4. At 1280x720 the map is small and the side panel scrolls in Both view; unchanged layout from Pass 5.

**Files:** `src/nba_gm_data/fit_map.py`, `app_actions.py` (`_fit_projection`, `_fit_minutes`, `lineup_fit_action`,
`PROJECTION_WORDS`), `gui/fit-map.js`, `gui/fit-map.css`, new `gui/trade-fit.js`, `gui/app-trades.js` (fit section +
one line), `gui/roster-fit.js`, `gui/app-free-agency.js`, `gui/index.html` (cache tags + trade-fit.js),
`tests/test_fit_map.py`, `tests/pair_fit_moves_ui.test.cjs`, new `tests/fit_map_compare.test.cjs`.
**Screenshots** (worktree `output/p6-fit/shots-1440x900/` and `shots-1280x720/`): 1 your-team preview, 2 your-team
both, 3 builder steps bar, 4 trade "The team", 5 trade map after, 6 trade map both, 7 player card, 8 player card map.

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
