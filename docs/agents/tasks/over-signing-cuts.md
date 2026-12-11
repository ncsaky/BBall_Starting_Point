# OVER-SIGNING-CUTS: AI teams sign past 15 guaranteed contracts, then cut well-paid players

Progress: 7/7 - done: report written, fix committed on its branch for review

Owner: Claude (side session, worktree `sweet-murdock-f34715`, branch `claude/over-signing-cuts` from
`codex/immersive-franchise-journey` at `8fb026fc`, which has the cap-growth and star-contract fixes). Not pushed, not
merged; the coordinator reviews and merges with the user's go-ahead.

## TL;DR
- **Cause:** before bidding, an AI team checked whether a signing was worth cutting someone, but it weighed a small
  upgrade against tens of millions as if they were the same size. Then the camp cutdown cut whoever rated lowest,
  often a well-paid veteran: in one run Memphis cut Jerami Grant at camp with $36.4M still owed.
- **Fix (AI teams only):** no AI cut over the roster limit may cost more than 3% of the cap (real camps 2023-2026: five
  guaranteed contracts cut, the largest 2.9%). Cheap end-of-bench players go first. First-round picks in their first
  two seasons are kept. The same rule now covers summer signings, the camp cutdown, the roster-limit pass and
  in-season signings.
- **Result over three simulated seasons:** money still owed to cut players fell from about $210M a season to $75M and
  $119M, and the largest single cut fell from $48.8M to $5.4M. Dead money at the season opening fell from 3-4% of the
  cap per team to 1.5-1.8%. Median payroll, trades and buyouts didn't change. Teams still cut 16-23 small guaranteed
  deals at camp (real teams: 0-3), mostly because the game makes fringe and second-round deals fully guaranteed
  (follow-up).

## What was wrong
Two pieces worked against each other.

1. **The signing check let big cuts through.** Before an AI team bids for a free agent it checks what its roster would
   look like with him. If that pushes it past 15 standard contracts, it names the player it would cut and asks whether
   the upgrade is worth the money it would still owe him. The upgrade is measured in the game's keep-or-cut score and
   the money in millions, and the exchange rate (0.16 to 0.28 score points per million) made almost any cut affordable:
   a $37M cut needed an upgrade of only about 8 points. In the payroll-drift run's saves, AI teams signed 19 free agents
   in 2027 and 16 in 2028 with a cut already planned, owing $151M and $225M. Examples: Memphis signed Taylor Hendricks
   for the minimum planning to waive Daniel Gafford ($37.1M still owed); Sacramento gave Nolan Traore a one-year $6.2M
   deal planning to waive Tristen Newton ($42.8M); the Clippers signed Jonathan Kuminga planning to waive Bradley Beal
   ($38.8M).
2. **The camp cutdown cut someone else.** Two days before the roster deadline, a team over 15 waived its lowest
   keep-or-cut scores. Guaranteed money barely counts in that score (it adds at most 8 points), so the cut was often a
   bigger contract than the one planned: Milwaukee planned to cut Ethan Taylor ($3.8M) and cut Gary Trent Jr. ($48.8M);
   Memphis cut Jerami Grant ($36.4M).

The result in the before run: 14 and 26 guaranteed contracts cut at the 2027 and 2028 camps, owing $171M and $192M, and
dead money (pay for players no longer on the team) at 3-4% of the cap per team by the second season.

## What real teams do
From the league's own camp records for 2023-2026 (`data/research/roster_edge_2023_2026.json`):

- 695 players were cut at the four camps. 578 were on camp deals (Exhibit 10), 12 on non-guaranteed deals, about 99 of
  unknown type, and **5 on fully guaranteed deals**: Brooklyn's Kobe Bufkin ($4.50M), Cam Whitehead ($3.26M) and
  Charlotte's Spencer Dinwiddie ($3.63M) in 2025; Memphis's Walter Clayton Jr. ($4.19M) and Cormac Peavy ($2.15M) in
  2026. None in 2023 or 2024. Each was owed 1.3% to 2.9% of that season's cap.
- About half of teams open the season with 14 standard players, not 15, which leaves room for a later signing.
- First-round picks in their first two seasons (their always-guaranteed rookie years) were kept: 238 of 240 opened the
  season with their team, and the two cut (Dillon Jones in 2025, Clayton Jr. in 2026) were in their second season.
- Teams with too many guaranteed contracts trade one, often attaching second-round picks, or waive a big contract and
  stretch the pay over more years (JaVale McGee 2023, Nassir Little 2024, Damian Lillard and Bradley Beal 2025;
  `data/research/release_market_2023_2025.json`). Waiving a $30-50M player just to open a roster place doesn't happen.

## The fix
All three changes apply to AI teams only. The user's team can still sign anyone and cut anyone (every place changed
skips teams the user controls).

- **One cut order for every AI roster cut** (`contract_protection.roster_cut_order`, used by the camp cutdown, the
  league's roster pass on October 1 and after uneven trades, and the signing check): players outside the team's ten best
  who are owed no more than 3% of the cap go first, weakest first; then everyone else by score. First-round picks in
  their first two seasons count with the ten best.
- **No signing that needs a well-paid player cut** (`roster_signing_plan`): if the planned cut would cost more than 3% of
  the cap, the bid is dropped (reason "guaranteed cut too large") and the team remembers the player, so the existing
  summer route can try to sell a surplus player for second-round picks or stretch old pay to make room.
- **The same rule in season** (`save.released_free_agent_destination`): a team with a full roster that wants a
  released player cuts its weakest bench player owed no more than 3% of the cap who isn't a young first-round pick; if
  it has no such player, it doesn't sign him. Before, Charlotte waived Kentavious Caldwell-Pope ($20.7M still owed) in
  January to sign a released player. Players a team wants to move are bought out instead (the existing buyout route).

3% of the cap is $4.95M in 2026-27, $5.28M in 2027-28 and $5.63M in 2028-29, just above the largest real camp cut of
a guaranteed deal (2.9%). "Owed" means money still to be paid: all of it at camp, and in mid-season only the rest of
the season's pay plus later years.

Files: `contract_protection.py`, `camp.py` (cutdown order), `save.py` (league roster pass order and in-season signings),
`roster_space.py` (accepts the new reason), and tests in `test_contract_protection.py`, `test_camp_rotation_cutdown.py`,
`test_roster_space.py`, `test_released_fa_opportunity.py`. Commits on `claude/over-signing-cuts`: `e883acde` (summer
signings, camp cutdown, roster pass), `c22cb538` (young first-round picks kept), `d907ddfc` (in-season signings).

**Also fixed (found along the way):** the dead-money lists on the payroll screens labelled every waiver "Waived and
stretched", because the label looked for the word "stretch" in the status every plain waiver gets ("no claim, buyout,
set-off or stretch applied"). It now checks the two stretch statuses by name (`contract_protection.waived_items`;
commit after the report). In a save from the final run's last season, 224 plain waivers now read "Waived", the 5
buyouts "Bought out", and the one real stretch "Waived and stretched"; before, all but the buyouts read stretched.
Test: `tests/test_waived_items.py`.

This changes AI roster decisions on purpose, so seeded runs give different results from the first offseason on. No
random-number streams changed. Player ratings are untouched.

## Results
Three simulated seasons before (`8fb026fc`) and after (final code), same seed, all 29 AI teams (Brooklyn hands-off),
on the Azure pool. Money is what was still owed when a player was cut; payroll and dead money are shares of the cap.

| | Before | After |
|---|---|---|
| Guaranteed contracts cut at the 2027 camp | 14, $171M owed; largest Gary Trent Jr. $48.8M, Jerami Grant $36.4M | 16, $57M; largest $5.0M |
| Guaranteed contracts cut at the 2028 camp | 26, $192M; largest Tristen Newton $42.8M, Bradley Beal $38.8M | 23, $78M; largest $5.2M |
| Cuts with money owed during the season (2026-27 / 2027-28 / 2028-29) | 14 for $43M / 7 for $39M / 11 for $19M; largest Patrick Williams $25.3M | 9 for $14M / 9 for $18M / 16 for $42M; largest $5.4M |
| Cuts above 3% of the cap, all three seasons | 20 | 0 |
| Dead money at the 2027-28 / 2028-29 opening (all AI teams) | $162M (3.2% of the cap per team) / $216M (4.0%) | $77M (1.5%) / $97M (1.8%) |
| Dead money at the end of 2027-28 / 2028-29 | $232M (4.6%) / $308M (5.7%) | $150M (2.9%) / $214M (3.9%) |
| Median AI payroll: start of 2027-28 / start of 2028-29 / end of 2028-29 | 122.0% / 121.8% / 121.2% | 123.4% / 121.2% / 121.3% |
| Teams over the tax (same dates) | 16 / 15 / 14 | 18 / 11 / 14 |
| Teams over the first apron / second apron (same dates) | 5, 8, 9 / 3, 3, 3 | 8, 8, 8 / 3, 4, 5 |
| Teams over 15 standard contracts on October 1 (2027 / 2028 / 2029) | 6 / 11 / 9 | 5 / 12 / 10 |
| AI trades (2026-27 / 2027-28 / 2028-29) | 28 / 47 / 57 | 30 / 56 / 59 |
| Buyouts | 10 / 4 / 6 | 9 / 6 / 4 |
| AI stretches of a waived contract | 0 | 0 |
| First-round picks cut at camp in their first two seasons | 2 (JJ Andrews, 12th pick; Milan Momcilovic, 21st) | 0 |
| AI free agents signed by camp (2027 / 2028 / 2029) | 48 / 57 / 55 | 42 / 55 / 37 |
| Rotation-level players unsigned: 2027-28 opening / 2028-29 opening / 2029 camp | 4 / 6 / 8 | 5 / 6 / 10 |

What the numbers say:
- **The defect is gone.** No AI team cut anyone owed more than 3% of the cap, at camp or in season. Money owed to cut
  players fell by about two thirds at camp. Dead money at the openings roughly halved.
- **Payrolls and trades didn't move** beyond run-to-run variation. The median payroll is within 1.4 points at every
  date. The mean is 1.3-2.4 points higher, partly because different players reached free agency in this run (Ivica
  Zubac, $39.4M a year, and Deni Avdija, $37.1M, signed in 2028). Teams over the tax went 16/15/14 before and 18/11/14
  after, so no steady direction. AI teams still trade (slightly more), and buyouts are unchanged.
- **Teams still sign past 15 in summer** (5-12 teams each camp, as before), but they now cut a cheap end-of-bench player
  at camp: mostly one-year veterans owed $3-5M and second-round rookies.
- **Fewer summer signings in the last offseason** (37 against 55). Teams with no cheap bench player no longer bid when the
  only way to make room is waiving a well-paid player, as real teams don't. Rotation-level players left unsigned were
  about the same at both openings measured, and 10 against 8 at the last camp. Worth watching.
- **In-season cuts in 2028-29 were higher in count (16 against 11)**, all small (largest $5.4M). Most came from the
  roster-limit pass after three-for-one trades, which are run-to-run variation (see follow-ups).

Checks:
- Quick test suite on the final code: 3,558 tests, 0 failures, 81 skipped (190 slow tests left out). **The full suite
  has not been run.** Focused tests for the changed code pass (114, including the roster-keeping and player lifecycle
  tests). New tests: signings that would need a well-paid cut, the camp cut order (well-paid and young first-round
  players kept), the in-season signing rule, and both kinds of draft record (real and game-drafted players).
- Speed: offseasons took 405 / 502 / 481 seconds against 402 / 475 / 496 before, and the median regular-season month
  50.9 seconds against 50.8. That's within machine variation (the draft, which this doesn't touch, varied as much). A
  signing plan costs about 2 milliseconds before and after.
- Neither scorecard (the betting-odds test and the real-stat targets) runs front offices, so neither was rerun.
- Intermediate runs: a first version with only the cut ceiling (`output/over-signing/fix`) refused too many signings
  (11 rotation-level players unsigned at the 2027-28 opening) because plans still named the lowest-rated player as the
  cut. Using the cutdown's own order fixed that (`fix2`). `fix2` cut a first-year 22nd pick, so young first-round
  picks were protected (`fix3`). `fix3` showed the in-season route cutting Caldwell-Pope, so that rule followed
  (`fix4`, the final code). The first two seasons of `fix3` and `fix4` are identical.

## Not fixed (follow-ups)
- **Too many small guaranteed cuts.** The game still cuts 16-23 guaranteed contracts at each camp, each owed $5.2M or
  less; real camps cut 0-3 a year. Most are one-year veterans and second-round rookies. The gap is mostly contract
  structure: the game gives fringe players and second-round picks fully guaranteed deals (Phoenix signed six rookie
  contracts one summer), where real teams use non-guaranteed, partly guaranteed or two-way deals. Teams also still
  sign past 15 in summer and sort it out at camp.
- **Trades that leave a team over 15.** A three-for-one trade pushes a team over the limit and the roster pass then
  cuts someone. With this fix that's a cheap bench player when there is one, but trades still don't count roster
  places: 12 such cuts in the final run's last season, each owed $5.4M or less.
- **No AI stretches in any run** (before or after): the AI only stretches old debt to fund a summer bid. Real teams
  stretch a big contract a time or two a year.

## Resume state
- Runs (three seasons each, seed 20261126, Brooklyn hands-off): `output/over-signing/base` (`8fb026fc`),
  `output/over-signing/fix` (first version: cut ceiling only), `output/over-signing/fix2` (shared cut order),
  `output/over-signing/fix3` (young first-round picks kept), `output/over-signing/fix4` (final code: in-season rule too).
- Cut-by-route counts use the waiver records' "remaining cost" (money still owed when cut); the scratchpad's
  `routes.py` (copy in the shared notes folder as `over-signing-routes.py`).
- Measuring script (not committed): the session scratchpad's `measure.py <code root> <run dir>`; copy kept in the shared
  notes folder as `over-signing-measure.py`.
