# Four small fixes (overnight, 2026-12-01)

Progress: 4/4 - all four done, ready for review

Owner: Claude (overnight chat, branch `claude/four-small-fixes-65efb1`). The prompts are the four sections under
"Ready now (2026-12-01)" in `docs/agents/CODEX_QUEUE.md`; Claude does them in place of Codex, one commit each.
The coordinator reviews and merges.

Order: overtime box lines, lottery screen skip, opening roster polish, AI contract options.

Boundaries: only the files each prompt allows. Nothing under ratings or the player model; LeBron's trade exception
untouched; Stage 2 untouched.

## Resume state

- All four fixes are committed and marked `review` on the board. Nothing left but the coordinator's review and merge.
- Final quick run with browser tests (04:20, all four fixes in): 2,828 Python tests, 0 failures, 80 skipped; browser
  tests all passed. **The full suite has not been run** (190 slow tests left out).
- Merging: one expected conflict in `gui/index.html` (cache-version lines). Take our `app-clipboard.js` version, the
  newer `app-player-card.js` one, and a fresh version for `progress.js` (both sides changed that file).

## 1. Overtime box-score lines (done)

**What changes for the player:** an overtime period now looks like five minutes of basketball. Players miss shots in
it, only players still in the game score, and the box score gains about 8 shots a team.

**What was wrong:** more than the made-every-shot rule. A team's ~10 overtime points were spread over the whole
roster, so most players got exactly 1 point: a made free throw. And the overtime pace count was half the real one, so
the box score then took misses back out.

**What changed (`sim.py`):** the points arrive as separate baskets and free throws, picked by tonight's scoring and
minutes; each make brings misses at the shooter's own rate tonight (pulled toward 45% on twos, 36% on threes, 78% on
free throws); a period counts 10 possessions instead of 5.

Same 300 seeded overtime games, per team per overtime period:

| | Before | After | Real, roughly |
|---|---|---|---|
| Shots | 1.4 | 8.3 | 8-9 |
| Threes tried | 0.0 | 2.8 | 3 |
| Free throws tried | 7.4 | 2.7 | 2-3 |
| Shooting / threes / free throws in overtime | 99% / 100% / 100% | 43% / 37% / 79% | 40-50 / 30-40 / 70-85% |

Whole box score of those games: shooting 49.4% before, 47.5% after (regulation games 48.5%); shots 88.8 before, 96.8
after (regulation 88.8); free throws made 24.7 before, 19.4 after (regulation 17.7).

**Same for the same seed:** the list of overtime games, every final score, every winner, all minutes. 200 non-overtime
games were identical in every number. **Different:** inside overtime games, which players scored the extra points,
attempts, shooting splits, rebounds and the possession count. Stats that follow from those player lines (season
averages and whatever reads them) can drift slightly later in a career. The task prompt expected per-player points to
stay as they were; that could not be kept (see the overnight questions file). Stage 2 does not use this code.

**Real-stat scorecard** (1,230 replayed games, before and after, run on Azure): 21 of 21 league targets and 6 of 6
box-score texture targets in range both times. League true shooting 58.4% to 58.3%, offensive rating 113.16 to 113.06,
shots per 100 possessions 87.35 to 87.41. The betting-odds scorecard was not run (team scores are unchanged).

One older check needed narrowing (`tests/test_box_star_stats.py`): it held every player's points within 2 when the
free-throw rates are doubled. In an overtime game, who scores the extra points now follows tonight's lines, so that
per-player bound applies to games decided in regulation; team scores and minutes are still checked for every game.

## 2. Draft lottery screen skip (done)

**What changes for the player:** when draft night starts you now see the lottery first (the odds card, then "Reveal
the lottery", which you can skip, then "Go to draft night"). Once your team has opened it, it is not forced again.

**The exact cause:** the lottery is drawn in May and the order saved. The draft room read "an order is saved" as "the
user has watched it": before draft night it opened at the reveal with no odds card, and on draft night it opened
straight at the board. A second fault: last year's finished draft stayed on the save, so from the second season on,
opening the draft room during the playoffs or re-signing built the new year's live draft early.

**What changed:** the save records which team has opened each year's lottery (`draft_lottery_seen`). Until then the
room shows the odds in the playoffs, re-signing and draft night (before the first pick). Last year's draft no longer
counts. A browser that remembers a finished reveal under the same save name and year starts from the envelopes again.
The to-do row says "Draft lottery" instead of "Draft results" while it is up.

**Checked:** on a copy of a Miami save moved to June 20, 2027 with the lottery drawn. Before: "Go to draft night" went
straight to the prospect board. After: odds card, reveal, skip, board with pick 1 still to make. Screenshots in
`output/four-small-fixes/lottery-*.jpg`. The draw itself and simulation results are unchanged.

**Not done:** there is still no button to watch the lottery before draft night (the sidebar has no draft page during
re-signing; adding one needs the page layout). In shared (multiplayer) leagues the old behaviour remains, because
members are not allowed to record the viewing. Reloading the page in the middle of a reveal goes to the board.

## 3. Opening Roster polish (done)

**What changes for the player:** the "Two-way places" heading sits in the true middle, with Details beside it (same
gap and padding as before). Going straight to the page shows "Loading roster…" for a moment instead of "Available
during Cutdown". Nothing else changes; simulation results are untouched.

**Causes:** the heading cell also counted as the "player name" column, whose left-align rule won; Details also pushed
the title off-centre. The page had no loading line, only the "not available yet" one.

**Also:** deleted the two dead duplicate functions (`dashboardPlayerCard` in `app-phase-pages.js`,
`freeAgentPlayerCard` in `app-clipboard.js`); the duplicate search now prints nothing.

**Checked in the game** (copied saves): heading measured centred in the pages look, with clear glass off, and in the
board layout; Details opens; the loading line appears and is replaced by the roster; a player card opens from the Team
page and from the free-agent checklist. Screenshots `output/four-small-fixes/roster-before-pages.jpg` and
`roster-after-pages.jpg`. Browser tests: all pass. Full Python suite not run (screen-only change).

## 4. AI contract options (done: nothing to fix)

**What changes for the player:** nothing. The "AI never decides player and team options" problem on the board is out
of date: the game already decides them. No game code changed and simulation results are the same.

**How it was checked:** `scripts/probe_option_decisions.py`, a hands-off new career (Golden State, seed 17) from the
2026 offseason to June 17, 2028, counting every option the day the offseason opens and after the autumn rookie
deadline. Run on the laptop (the Azure queue was too long). Log, counts and save copies: `output/option-probe/`.

| | Summer 2027 | Summer 2028 |
|---|---|---|
| Player and veteran team options waiting just before June 17 | 63 | 39 |
| Decided on June 17 | 62 (the other: LeBron James retired that day) | 38, plus 1 of yours waiting for you |
| Of them, on contracts the game itself wrote | 0 | 20 |
| AI options still undecided afterwards | 0 | 0 |
| Player options declined (he becomes a free agent) | 12 of 34 | 8 of 24 |
| AI team options declined | 16 of 28 | 8 of 14 |
| Rookie-scale options the autumn before, declined (yours included) | 4 of 48 | 3 of 53 (1 yours, lapsed unanswered) |

Also zero both years: older option years left undecided, and decisions that did not reach the contract (kept = marked
exercised; declined = the contract ends before that year), which is what payroll and the screens read.

The rules already behave as the prompt describes (for example Jokic and Brunson opt out to sign longer deals; Ingram
and Anunoby keep options far above their market price), so no number was changed.

**Tests added:** `tests/test_ai_contract_options.py` (second-summer options on game-written contracts: opt out or stay
by market price and minutes, AI team keeps a regular and drops a deep-bench player, your option waits, decisions show
on the contract, nothing decided twice).

**Not fixed, not seen:** the June pass leaves rookie-scale options to the autumn deadline. A player who somehow held
an undecided one after that deadline would not be revisited. It did not happen in two summers.

**Caveat:** the probe ran on this branch's starting point, before the new free-agent prices merged into main that
night. The decision rules are unchanged by them, but the share of players opting out can move.
