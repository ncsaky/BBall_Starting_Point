# OFFER-PROTO-1215 · Contract negotiation prototype (Claude Code, Dec 15)

Progress: 12/12 - handed off for review (uncommitted)

## PASS 5 (user-approved, Dec 15): checkpoint for compaction
Brief: the user's pasted Pass 5 message. No commit/merge/push without later approval. Full local suite on the integrated
code (no Azure, no GitHub run). Leave one heavy-job slot free for Codex (it measures on-court input use in the primary
checkout). No engine or rating changes. Only sign/sim on verified separate temporary copies; never 8781/8766/8765.
Steps (M = 12): 1 bring in GSTATE-1215 (done: applied minus index.html, tags bumped to p5-gstate, test copied, 4/4);
2 test-save copier that isolates history and side files + regression test; 3 read the fit-map reference in the PRIMARY
checkout output/fit-study-1215/preview/ (index.html, map.js, map.css, study.txt, build-map.cjs, verify-map.cjs; NOT
previous.html) and the current fit read; 4 deepen fit reasons from individual inputs (no shooting boilerplate, no
team-wide skill as a pair link, label inferences); 5 Fit = one checkbox in Your Team, four-colour icons (Complement,
Cover, Overlap, Competition) on named teammates; 6 constellation: all links at once, stable nodes, dual-colour links,
Overall/Offense/Defense, groups, bench-sub preview + undo without touching plans; 7 same read in free agency, trades
evaluate post-deal rosters, replaceability stays in Trade Room; 8 Home cold status lookup profile + fix; 9 FA market
estimates (comparables, sparse fallback, known asks, exact room, Fits-our-room filter); 10 money/winning priorities in
close offers (bounded, symmetric, or off with evidence); 11 integrated review + full local suite + sizes; 12 handoff.

Resume state (PASS 5, after step 7):
- Test server `offer-proto-test` (port 8797, saves `output/offer-proto/test-saves/`, launch entry in the main checkout's
  launch.json) runs this worktree; 8795 still runs the old Python (the user plays there): restart only when idle.
- New: `fit_map.py` (the read), `app_actions.lineup_fit_action` (+focus, swaps, default five = the GM's own five),
  `gui/fit-map.js|css` (icons, tip, constellation, moveList), Fit checkbox in `home-depth.js`; free agency
  (`app-free-agency.js` freeAgencyFit*), Trade Room (`app-trades.js` tradeFitMapHtml), card Team Fit page
  (`roster-fit.js` pageBody/attach) all use it. "Fit for us" grade column removed from the free-agent table.
- roster_fit: no 12-minute line (playing = planned minutes > 0, or arriving); arrivals get 0 minutes (`_fit_minutes`).
- Pick-and-roll link only when the handler draws traps >= 1.4x a typical handler (GATE roll_show).
- Tests: tests/test_fit_map.py (8), pair_fit_moves_ui.test.cjs rewritten for the new read (7), test_roster_fit (passes).
- Still to clean at the end: zz_p5_ui* in saves/ and test-saves/, scratch p5saves, 8795 localStorage nbaGmLastSave
  back to was_jul01, 8797 server + launch entry, viewport reset.

Steps 8-10 (done):
- 8 Home's cold status lookup: 24.6 s cold, of which 19.6 s is the shared league read (ratings model and input
  estimator for every player: engine code, not changed in this pass); 0.1 s warm, 1.5 s after a save write. The
  extension board itself went 2.0 s -> 0.1 s warm. Clicks stay responsive while it loads (Free agents opened in 2.6 s
  during the background reads). The ~25 s cold start is a caveat, not fixed.
- 9 Free-agent market estimates (`extension_analysis.market_deal_index` / `market_estimate`, cached per save revision in
  `app_actions._market_deals`): the median of veteran deals signed in the last three seasons by players of his position
  within 2.5 OVR and 3 years (cap-adjusted); fewer than 5 widens once to any position within 4 OVR and 4 years ("≈");
  fewer still shows a dash with the count and his minimum; never under his minimum (rounded up to the tenth, as the
  slider). Index 1.1 s per save revision, 0.1 s for ~190 estimates. Table: Market, Ask (his ask, never under his
  minimum, "min" tag), You can pay (the exact legal most; "None"; marked short). "Fits our room" = the public price
  (ask while bidding, else the estimate) within the exact legal most, with an open roster spot; no private floor; a
  full roster says so. "Fit for us" (a made-up grade) removed. Tests: test_market_estimate.py (5),
  honest_extensions.test.cjs (room + cells), free_agency_room.test.cjs fixture given legal room.
- 10 Money and winning priorities (`play.fa_priority_tilt`, on; NBA_GM_FA_PRIORITY_TILT=0 turns it off): the free
  agent's own priorities (the ones the talks page reports) scale how much the team context counts (money-first: up to
  15% less) and move up to 6% of the weight from role to winning (winning-first). Same for every team bidding on him.
  Evidence on a copy of the July 1, 2034 Washington save (scratch, not kept): synthetic close calls for the 60 top free
  agents (best-winning vs worst-winning team, the weaker team paying 0-10% more): about 10 of 360 choices flip, each in
  the direction his priority says; the rest of the real market (days 2-5, 141 offers, 82 signings) run twice, off and
  on: offer interest moved 0.07 points on average (most 1.8), no signing changed (31 of them had 2+ bidding teams),
  same time (161 s vs 162 s). The save's league drops the preference records, so the tilt builds them once per league
  (0.22 s), as the talks page does. Tests: test_fa_priority_tilt.py (4).
- 10 Honest words: rival bids show only team names and three interest levels from real active bids; "N teams are
  bidding", "A rival is very interested" and "Nobody else is calling" read real bids; standing bids say "he'll weigh it
  with the others tonight" (true: the end-of-day rule). Fixed: an offer at the bottom of the range the page shows
  (rounded down) was answered as a lowball ("That's not serious", patience -30) while the page called it "Low"; the
  lowball and final-offer lines now use the shown bottom (`contract_talks.decide`). Kept (approved in pass 4): the old
  signing page's yes/no word for minimum-salary and restricted free agents.

Step 4 again, after Codex's input audit (pasted Dec 15; `docs/agents/tasks/input-impact-1215.md` in the primary checkout):
- The old "threes in volume" note spoke for nearly every five. Now three-point threat (share of shots from three times
  three-point technique) and creation are the engine's own five-man averages (they move every teammate's shot), said
  only when the five sits in the top or bottom tenth of the fives this league's teams play (`fit_map.league_spread`:
  every five of each team's eight players with the most planned minutes, built from the save, ~0.15 s). A fixed
  2025-26 yardstick made every 2034 five "more creation than most" (league creation has risen). On the October 2034
  Washington copy, over 121 fives of its top nine: threes 21, creation 22 (was: threes everywhere / creation 66).
- New: a bench preview says first what it changes against the GM's own five ("Compared with your five"): "{in} for
  {out}: more three-point threat, less creation" with how the shot formula weighs the two (each said only past 0.012
  log-odds), his share of half-court shots from three against the man he replaces, and "More/Less of the offense runs
  through A and B: x% and y% of the shots, from ..." (the two leading players who stay, past 4 points). Chained swaps
  are still compared with the GM's five (`base`). No verdict; shared shots stay neutral; no lob/pocket-pass bonus is
  implied (the nine delivery grades act through one average). Codex's case (Jakučionis for Joksimovic beside
  Haliburton, Dybantsa, González, Kessler): "more three-point threat, less creation. In the game's shot formula the two
  nearly cancel." + "More of the offense runs through Dybantsa and Haliburton: 34% and 27% of the shots, from 31% and
  24%." Tests: test_fit_map.py (11), pair_fit_moves_ui.test.cjs (8).
- Full suite (local, 2 workers): one real error from this pass, fixed: the priority tilt crashed on a partial test
  league (teams with no abbreviation); it now stays neutral there. The rest of the errors were files this partial
  worktree doesn't check out (experiments/, Player Stats/, Pre-Season manifestos/, packaging/assets): rerun in a scratch
  full copy (base commit + this worktree's changes), all pass (604 tests; 62 skips are the retired experimental
  engine's missing snapshot and the native library; the two packaging modules skip on this laptop's Python). Suite totals: 3,921 tests, 0 failures; browser tests 1,046/1,046 after the
  last JavaScript change; the fit, team-place, tilt, lineup-fit, talks, offer-sheet and friends modules rerun after the
  last Python change.

Handoff (Dec 15): 8795 restarted on this worktree's code (user idle; their tab reloaded onto their own save; the user's
save, the playtest copy and the pristine copy have the same checksums before and after). 8797, its launch entry, the
zz_p5_ui test saves and the scratch copies are gone. Playtest save: `was_p5_jul01` (July 1, 2034, market day 2 of 5).


## Objective
A playable prototype of the negotiation redesign in `tasks/offer-open-1215.md`, on isolated Washington copies.
Stop for the user's design review before merging. No engine behaviour changes in this branch.

## Boundaries
- Worktree `.claude/worktrees/offer-proto-1215`, branch `claude/offer-proto-1215` (sparse: no `artifacts/`, most of `docs/`;
  `data/` is copy-on-write clones of the main checkout's tracked files).
- Server `offer-proto` in the main checkout's `.claude/launch.json` (uncommitted entry): port 8795, this worktree's code,
  saves in `output/offer-proto/saves/`. Never the user's 8765/8781 server or `output/saves-*`.
- Saves: `was_565705397.json` (Jul 2, 2034), `was_jul01.json` (Jul 1), `was_sep01.json` (Sep 1). Untouched clones in
  `output/offer-proto/pristine/`; `output/offer-proto/reset.sh` puts them back (stop the server first). Each signing
  writes full-size backups beside the copies (about 300 MB a time): reset often, disk is near full.
- Files: `gui/contract-talks.js`, `gui/contract-talks.css`, `gui/progress.js` (extensions count), `gui/index.html`
  (cache bumps), a read-only comparables action (`extension_analysis.py` `comparable_contracts`, `app_actions.py`
  `contract_comparables`). Mechanics audit: `tasks/offer-proto-1215-mechanics.md`.

## Done
- TALKS-STRIP-1214 (Codex's swipe and payroll fix) committed separately on main: 5057e55f; brief af08c378.
- New layout (`.ct3`, the OFFER-PROTO-1215 block in contract-talks.js from about line 980; CSS section at the end):
  left column = status line, one facts row (relationship, patience, other teams, leverage, what he cares about), both
  sides' terms, his words, then Offer / Comparables / Conversation; entry bar = Wait (secondary), Ask his price (cost
  shown on the patience meter on hover), Make the first offer. Right column = payroll at full height plus "Deals ending".
- Comparables plot: signed deals only (newest deal's seasons, cap-adjusted), guide at his OVR, legal ceiling, your draft
  and his ask or counter marked, names on hover/focus; deals above the scale sit on the top edge as triangles.
- Minimum-only free agents get a fixed-price page in the same layout (`fixedPage`), signing through the game's own
  `submitFreeAgentOffer`; it shows the signed state afterwards.
- Extensions to-do shows "N open · M eligible" once refusals are stored (otherwise "M eligible").
- Free-agent "By year" dims while the server prices new terms, and a kept draft is priced as the page opens.
- User, Dec 15: "Shrink it there." At 900 px tall or less the new talks layout uses the old one-line header (position,
  age, height, OVR/OFF/DEF, contract) and a tighter editor; "By year" now sits under Years, raises and promises below.
  At 1280x720 salary, years and by-year fit (raises and promises scroll); at 1440x900 the whole free-agent editor fits;
  at 1600x1000 the full header stays.

## Checked (on the copies)
- Jakučionis (Sep 1): entry, Ask his price ($30.1M × 2), first offer, counter ($30.5M × 3), Comparables, swipe away
  and back with draft and scroll kept, 1280×720 and 1440×900.
- Wallace (wait-only), Tatum (Jul 1: signed 1 × $15.0M at once, as in the real game), Bane (minimum page, signed).
- Raises switch for a free agent (rising $14.6M → $15.3M, declining → $13.9M). No console errors.
- Browser tests: 1,022 of 1,039 pass; the 17 failures are all in the talks test files and pin the old layout's markup.
  Python: `test_contract_talks` and `test_display_payloads` pass (31 tests; run from the main folder, the worktree lacks
  the schedule data).

## Resume state / open after review
- Header on short screens: decided (see Done). Still the user's to review: the whole prototype.
- If approved: rewrite the 17 old-layout tests, remove the unused `told3`/`waitReason`/`.o3-context`, run the full suite
  on GitHub, merge.
- Separate engine work (not in this branch): the fix list at the end of `tasks/offer-proto-1215-mechanics.md`;
  `panels.candidate` price fields; the extension page's own peer list blends old and new deal seasons (line ~186 of
  `extension_analysis.py`); a server-side count of actionable extensions.

## Overnight Dec 15-16 (user brief: fit + contract finish; checkpoint for compaction)
Brief: the user's pasted overnight brief (this session). Leave everything uncommitted and unmerged; no pushes; port 8795 only.
Steps (M = 9): 1 disk + checkpoint; 2 read fit code (pair_fit.py, pair-fit.js, FIT-1213, rotation plans); 3 shared
read-only "what he lets us do / what we'd lose" explanation on the server; 4 player card page + Minutes Fit + Trade Room
team impact (live swap/undo, no stale results, no plus/trade-off tally); 5 extensions: Home list with honest statuses,
rising/flat/declining where legal, terms agree end to end, no stale submits; 6 header jumps on swipes + taller-screen
problem (1280x720, ~900, 1600x1000); 7 FA market price ranges only if core solid; 8 review + reconcile 17 old talks
tests; 9 verify in the prototype + morning handoff.
Disk: 477 MiB free at start. A save write = new 48 MB save file + possible ~54 MB checkpoint zip + history drift; the
previous-save copies are clones. NO save writes in my testing (read-only actions, in-memory tests). The user's playtest
wrote to was_jul01 at 02:53-03:10: keep it as is (no reset). was_sep01 untouched since reset.
Resume notes (overnight, after compaction):
- Done 1-5. Fit: `roster_fit.py` + action `roster_fit` (read-only), `gui/roster-fit.js|css`, card page "Team Fit",
  Minutes fit bar line + crossing note, Trade Room fit section (tally removed). Tests: tests/test_roster_fit.py (7).
- Extensions: action `extension_board` (read-only, preview never stored) -> Home "Can be extended" shows Will talk /
  Waits for market / Asked out / On hold to <date> / Talking / Signed / Not yet, reason + window date in the hover
  (home-front.js extensionBoard; inline colour because clear glass whitens text). Test in tests/home_front.test.cjs.
- Extension pay shapes: talks offer Rising/Flat/Declining for extensions (contract-talks.js choosesPath, localSched
  with `maxRaise` from public_talks); verified on the test copy: form, server quote, payroll bar, signed contract
  (90.0/97.2/104.4) agree. "Largest legal" rounds down to the $0.1M step (was $104.3M for a $104.26M limit).
  Signed line names the shape ("$90.0M × 3, rising").
- Worktree sparse checkout now includes `NBA Schedule/` (sim failed without it: schedule file missing). Backup of the
  old pattern file: scratchpad sparse-checkout.bak.
- Test copy written by my tests: output/offer-proto/saves/zz_fittest_sep01.json (+ history, backups): delete at the end.
- Step 8 done: the old talks tests are reconciled one by one (contract_talks, talks_exact_terms, talks_phase2_pass4,
  talks_signing_flow, talk_dock): checks on behaviour that survives moved to the new markup; checks on features removed
  on purpose (his range band, Key dates, "Not interested"/preferred-length marks, over-range marks) are retired with a
  comment saying why. Real defects found and fixed on the way: a signed deal still showed a deadline; on a flat draft
  his rising ask was drawn at its raw figure (now at the flat salary worth the same to him, both in the hover);
  switching tabs while an offer travelled put an idle "Send offer" back; a lapsed hold read "On hold to <past date>"
  on Home. All 1,039 browser tests pass.
- Step 6 done: contract-talks.css one-line header now covers every page of a talks card at <= 1080 px tall (was: talks
  page only, <= 900 px). Measured: 1280x720 header 20 px on all pages; 1600x1000 talks page 706 px (was 562); 1920x1200
  full header 163 px on all pages, talks 754 px. Test: tests/talks_header_height.test.cjs.
- Step 7 (free-agent price ranges) skipped tonight: steps 8-9 first; see handoff.
- Reviewer's findings (Dec 15, acted on): rotation has no ten-player cap any more (an arrival pushed a player who is in
  no deal out as "lost"); fit and Home caches key on Smooth.changes too (a same-day trade, signing, talks move or
  minutes change asks again); roster-fit.js read `globalThis.state`, which is always undefined (app.js declares `state`
  with const), so its cache ignored save and date and its no-request-during-a-sim guard never fired: fixed; Home asks
  for statuses only when someone can be extended, and the server reads asked-out and the wait flag directly (no full
  talks facts per player); lapsed or undated holds read "Will talk"; plural verbs for two teammates; "instead", not
  "still", when only arriving players cover; "Would play beside" for a player not on the team. New tests:
  tests/test_extension_board.py (3), three more in tests/test_roster_fit.py (10 now). Also found and fixed: the
  on-hold talks panel printed the stored reason ("stepped_away") as text.
- Pre-existing, not fixed (outside tonight's files): pair-fit.js:80, app-player-card.js:703/750, card-pages.js:375,
  card-board.js:797 read `globalThis.state` too, so those checks always see nothing.
- Incident: the test copy zz_fittest_sep01.json was a plain copy of was_sep01.json, whose `history_store.path` names
  was_sep01.history.sqlite3, so the copy's five writes went into the Sep 1 save's history file. Fixed: server stopped,
  the altered file (+ -shm, empty -wal) moved to the scratchpad folder sep01-history-altered, the pristine one cloned
  back (md5 matches pristine). The test copy's nine files are deleted. was_jul01 (the user's playtest) was not touched.

### Morning handoff (Dec 15)
- Play: http://localhost:8795 (prototype server "offer-proto", this worktree's code, no auto-sim). It opens your
  playtest save was_jul01.json (now Sep 1, 2034, from your own play). was_sep01.json is the untouched Sep 1 copy.
- Try: (1) Home's "Can be extended": the status beside each name, hover for the reason and date; click a name to open
  his talks. (2) A player's card, Team Fit page; then the Trade Room: add and remove players, watch "what changes for
  the players who stay" (undo is instant). (3) Extension talks: Rising / Flat / Declining, the yearly salaries, the
  payroll bars and the "His ask" mark (hover it on a shape different from his).
- Verified: unit and browser tests (1,039 browser tests pass; talks, extension, fit Python tests pass); in the game on
  a throwaway copy: Home statuses (incl. same-day refresh after stepping away), rising extension signed end to end with
  matching numbers, header heights at 1280x720 / 1600x1000 / 1920x1200, fit lines on card and trades.
- Not verified: the full test suite (not run tonight); free-agent price ranges (step 7, not built); Minutes chart
  crossing note re-checked only by tests after the rotation-cap change.
- Limitations: Home's first list read after a server start can take ~4-30 s; the talks header switches between its
  one-line and full form at 1080 px tall (at 1081 px the page still has >= 643 px, the form needs 484).
- Worktree sparse checkout now includes `NBA Schedule/` (the sim needs it).
