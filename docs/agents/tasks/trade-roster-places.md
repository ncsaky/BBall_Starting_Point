# TRADE-ROSTER-PLACES: AI trades that leave a team over 15, and the cuts that follow

Progress: 7/7 - report written; commit on the branch

Owner: Claude (side session, worktree `interesting-archimedes-eee2d5`, branch `claude/trade-roster-places` from
`codex/immersive-franchise-journey` at `50e28ec4`, which has the OVER-SIGNING-CUTS fix merged). Not pushed, not merged.

## TL;DR
- **AI teams already counted roster places before a trade, but priced the wrong cut.** The trade check guessed whom the
  team would waive by its keep-or-cut score; the league's roster pass then waived someone else (since OVER-SIGNING-CUTS,
  the cheapest end-of-bench player). Over three seasons the check expected cuts owing $17.8M, $38.1M and $80.7M; the
  cuts made owed $8.5M, $24.2M and $31.6M.
- **Now an AI front office foresees the real cut and weighs it like a real GM.** It charges itself what the waived
  player was worth to it plus the money it still owes him. It accepts if the trade is still worth it and refuses if
  not. It also refuses outright if the only cut would be a player still owed more than real teams have ever waived
  after a trade (5% of the cap in season, 3% in summer).
- **Results (three seasons, same seed):** the check's expected cuts now match those made, within about 10%
  ($12.2M/$23.0M/$27.2M expected against $11.4M/$25.9M/$28.6M waived). In-season trades are 84, against 86 before.
  Cuts after trades are still the end of the bench, at most about $5M owed. Close trades that would cost a useful
  player are now turned down. No speed change worth noting. Quick suite passes; the full suite has not been run.

## Why trades push teams past 15
- The only hard roster rule on AI trades is an emergency maximum of 24 players. The real check is the "final roster"
  step (`trade_roster.trade_roster_outlook`). It projects the roster after the trade, treats the players beyond 15 as
  cuts and charges the team for them. That charge was the player's trade value plus 0.16-0.28 value points per million
  still owed.
- The projection picked the cut by keep-or-cut score alone. The league's roster pass (`save.refresh_roster_cutdowns`)
  uses the OVER-SIGNING-CUTS order instead (`contract_protection.roster_cut_order`): players outside the ten best who
  are owed no more than 3% of the cap go first, weakest first. The two disagree whenever the lowest score belongs to a
  well-paid veteran. An example from the earlier over-signing run (2028-29): the Clippers took three players for Deni
  Avdija. They expected to waive players owed $35.1M and actually waived Mark Sears and Fred VanVleet, owed $7.8M.
- AI rosters run full in season: at every season's play-in date, 28-29 of the 29 AI teams have 15 standard contracts.
  So nearly every trade that adds a player ends in a cut.

## What real teams do
Local data has no count of the waivers that followed trades, so a web check filled the gap (Hoops Rumors deadline
recaps and team pages):
- **2026 deadline (Feb 5):** 28 trades, then 15 players waived. **2025 deadline (Feb 6):** about 21 trades, then 9
  players waived on deadline day plus Mo Bamba a few days earlier.
- **Most waived players had just been acquired** as salary filler or buyout candidates: at least 7 in 2025 (Hood-
  Schifino, Josh Richardson, Bamba, Wiseman, Springer, Theis, Reggie Jackson) and at least 3 in 2026 (Lonzo Ball and
  Chris Boucher in Utah, Mike Conley in Charlotte).
- **Teams also waive their own players to make room**, sometimes on real money. Atlanta waived David Roddy ($2.8M) to
  fit a two-for-one in 2025. In 2026 Charlotte waived Pat Connaughton to fit Tyus Jones, and Malaki Branham days later.
- **The biggest of these, measured the way the game measures a cut** (money still to be paid: the rest of the
  season's salary plus later guaranteed years), against the 2025-26 cap of $154.6M:

| Player (team, date) | Salary | Still owed when waived | Share of the cap |
|---|---|---|---|
| Pat Connaughton (Charlotte, Feb 4 2026) | $10.7M, plus $3.8M guaranteed for 2026-27 | about $7.95M | 5.1% |
| Mike Conley (Charlotte, Feb 5 2026) | $10.8M | about $4.1M | 2.6% |
| Lonzo Ball (Utah, Feb 2026) | $10.0M | about $3.8M | 2.5% |
| Malaki Branham (Charlotte, Feb 9 2026) | $5.0M | about $1.8M | 1.1% |

  Conley's $10.8M is about 7% of the cap as a full salary. By the deadline more than half of it had been paid, so he
  was owed about 2.6%. Connaughton, with a second guaranteed year, is the largest real case, at 5.1%. Sources disagree
  on that year: Basketball Reference lists it as guaranteed, HoopsHype as a team option. Without it he was owed about
  $4.1M (2.7%), and 3% would fit the evidence as well as 5%. In these runs the choice made no difference: no trade
  needed a cut owed more than 3%.

## The fix
The change is in `trade_roster.py`, plus a share parameter on the ceiling in `contract_protection.py` and the note
line in `transactions.py`. It applies to AI teams only. The user's team never goes through this check: its
trades go through and the roster cut-down pop-up follows, as before. LeBron James's trade rule is untouched.

1. **The projected cut is the real one** (`roster_projection`). Over 15, the players cut are the ones
   `contract_protection.roster_cut_order` names: the same order the league's roster pass and summer signing plans use.
   A just-acquired player can be the cut when he is the cheapest end-of-bench player, as real teams do.
2. **The cut is weighed, not banned** (`trade_roster_outlook`). The trade's value to the team loses:
   - **what the waived player was worth to the team**: his trade value to it, as before; and
   - **the money still owed to him, at 0.42 value points per $1M.** That is the rate the game already uses to take
     salary off a player's value (the contract-surplus weight in `transactions.default_transaction_model_config`). A
     player's trade value is his worth minus what he costs. Waive him and the team loses that value but still pays the
     cost, so the money is charged at the same rate. Before, it was 0.16 per $1M for a contender and 0.28 for others:
     roughly half the game's own price of money.
   - A player who arrives in the trade and is waived is **not charged twice**: his salary already counts as the trade's
     cost through the salary-absorbing and luxury-tax terms. Waiving him doesn't lower payroll either, because his
     money stays on the cap as dead money.
3. **A ceiling from real cases.** If even the cut the roster pass would make is owed more than 5% of the cap during
   the season (Connaughton's 5.1% is the largest real one), the trade is refused: "Making room would mean waiving a
   player still owed more than 5% of the cap." In summer the cut happens at camp, so the camp rule (3%, the
   OVER-SIGNING-CUTS rule) applies. Summer signings and camp keep 3%. The ceilings in dollars:

| Season | Cap | 5% (trades in season) | 3% (summer, camp, signings) |
|---|---|---|---|
| 2026-27 | $165.0M | $8.25M | $4.95M |
| 2027-28 | $176.0M | $8.80M | $5.28M |
| 2028-29 | $187.8M | $9.39M | $5.63M |

4. **The trade note says it.** When a trade forces a cut, the evaluation note now names the player and both charges,
   for example: "Final roster: strength +0.00; incremental waiver cost $2.00M (waives Nine: value lost 3.0, money still
   owed 0.8)."

AI trade decisions change on purpose, so seeded runs differ from the first affected trade on. No random-number
streams changed. No ratings touched.

### How this compares with the trade's value
An AI team accepts a trade when what it gets, minus what it gives, plus the other terms (fit, money, personality, the
final roster), clears a small margin, usually 1.5 points. For scale: a rotation starter is worth about 100-350 points
to his team, a bench player 2-20 and a future second-round pick about 18-22. A forced cut costs:
- **value lost**: the waived player's value to his team. An end-of-bench player is usually worth 0-4 points; a real
  rotation player much more, so a trade that would force one of those out is rarely worth it.
- **money still owed**: 0.42 points per $1M. A typical end-of-bench cut owed $1-3M costs 0.4-1.3 points. Connaughton's
  $7.95M would cost 3.3.

So the cut decides close trades and leaves clearly good ones alone. A trade worth 20 points to a team goes through
with a cut. One that clears the margin by a point or two doesn't, if the cut takes a useful player or real money with
it.

**Why 0.42 per $1M, and not the 3.0 the trade check charges for salary that buys no minutes.** The 3.0 rate is for
*new* money a team takes on in a trade, the same price as luxury tax. A waived player's money was already owed and
waiving him adds no payroll, so 3.0 would charge a cost the team already had. What the team does lose is the player.
His trade value already has his salary taken off at 0.42 per $1M. That salary is still paid after he's gone, so the
team loses his whole worth: his value plus 0.42 per $1M of what he's still owed. The old 0.16-0.28 rate charged only
about half of that.

## Results
Three seasons each, seed 20261126, Brooklyn hands-off, on the Azure pool. The first after-run had the cut prediction
with a flat 3% refusal and the old money rate. The final run has the design above. Once any AI decision changes, the
seasons go different ways, so single-season differences are partly chance. Figures are per season, 2026-27 / 2027-28
/ 2028-29.

| | Before | First after-run | Final |
|---|---|---|---|
| Trades (three seasons) | 150 | 131 | 140 |
| Trades during the season (three seasons) | 86 | 73 | 84 |
| Trades during the season, per season | 20 / 34 / 32 | 21 / 24 / 28 | 21 / 31 / 32 |
| Cuts made right after a trade | 5 / 8 / 11 | 7 / 6 / 7 | 7 / 10 / 10 |
| ... money still owed to them | $8.5M / $24.2M / $31.6M | $11.4M / $14.5M / $12.9M | $11.4M / $25.9M / $28.6M |
| ... what the trade check expected | $17.8M / $38.1M / $80.7M | $12.2M / $12.5M / $13.2M | $12.2M / $23.0M / $27.2M |
| ... of the player just acquired | 1 / 0 / 1 | 1 / 3 / 3 | 1 / 3 / 1 |
| Largest AI cut during the season | $2.9M / $5.3M / $5.6M | $2.9M / $4.3M / $4.8M | $2.9M / $5.1M / $5.0M |
| AI cuts during the season owed more than 3% of the cap | 0 | 0 | 0 |
| Buyouts | 9 / 7 / 7 | 10 / 5 / 11 | 10 / 3 / 10 |

What it shows:
- **The trade check now knows what a trade will cost in cuts.** It used to expect two to two and a half times the
  money actually waived. It is now within about 10%. The leftover gap comes from days when the roster pass picks a
  different end-of-bench player from the one the check named. For example, on 2028-02-02 the Lakers expected to waive
  Dalton Knecht and T.J. McConnell, and waived Knecht and Jalen Pickett, who had just arrived.
- **Trade volume holds.** The final design keeps in-season trades at 84 against 86 before. The flat 3% refusal in the
  first after-run lost more (73).
- **The cuts themselves look like before**: the end of the bench, at most about $5M still owed, roughly 7-10 a season
  after 21-32 in-season trades. The real 2026 deadline had 15 waivers after 28 trades. No AI cut in any run was owed
  more than 3% of the cap: the roster pass always found a cheap end-of-bench player first. So the ceiling (5% in
  season) is a backstop for rare cases, and the weighing does the everyday work.

## Worked examples
All from the final run. "Net" is what the team gets minus what it gives, plus every other term. It must reach the
margin (1.5) to accept.

**Accepted with two cuts, one charged and one not (a real trade in the run, deadline day 2029).** The Clippers send
Darius Garland to Dallas for Jalen Smith, Cole Anthony, Cherif Millogo and a protected 2031 first. That is three
players for one with a full roster, so two must go. The check names the same two the roster pass then waives:
- Cherif Millogo, who had just arrived, owed $2.65M. His pay already counts as the trade's own salary cost, so the
  money isn't charged again.
- Chris Livingston, the Clippers' own player, owed $4.95M (2.6% of the cap, under the 5% ceiling). He costs 2.1
  points of money (0.42 × 4.95).

Together the two players were worth 3.9 points to the Clippers. Charging 3.9 + 2.1 = 6.0 points takes the deal from
about 11.9 to 5.9. That still clears 1.5, so the Clippers accept. They do it the way Charlotte did in 2026 when it
waived Connaughton to fit Tyus Jones.

**Accepted, money charged (deadline day 2028, probe of the run's league that day).** Utah takes Alex Caruso, Blake
Wesley and Naz Reid for Jaren Jackson Jr. To make room it would waive Clint Capela ($2.82M still owed) and DeAndre
Jordan ($1.56M). Those two cost 3.4 points of value and 1.8 of money (0.42 × $4.38M): 5.2 in all, against a deal worth
about 18. Net 13.0, accepted. The old rate would have charged 0.7-1.2 points for the same money. Same day, the
Clippers take Marcus Smart, Justin Champagnie and two seconds for Brandon Ingram. The cut would be Champagnie
himself, the cheapest player on the bench, so no extra charge: the acquire-and-waive real teams do.

**Refused: the cut costs more than the trade is worth (end of the 2027-28 regular season, market set to deadline
day).** By April nearly all of the season's pay has been paid, so the money term is near zero in these two. The
value lost is what decides them:
- The Lakers are offered Chaz Lanier, Landry Shamet and a 2030 first for Quinten Post. Taking three for one means
  waiving Oscar Tshiebwe, worth 3.1 points to them. Without the cut the deal is worth 4.4. With it, 1.3, just short of
  1.5: refused. A close deal is lost to the cut.
- Utah is offered Bobi Klintman, Johann Grunloh and Mark Williams for Mitchell Robinson. Making room means waiving
  Tobias Harris and Clint Capela, worth 20.0 points to Utah. The deal is worth about 11.9 before that and -8.1 after:
  refused. The players Utah would have to drop matter more than what it gets.

**Refused by the ceiling.** No trade in these runs reached it, because the roster pass always found a cheap
end-of-bench player first. The tests cover it. In season, a trade whose only possible cut is owed $9M (over 5%) is
refused; one owed $6M is weighed. In summer, $6M is already over the camp rule's 3% and is refused.

## Checks
- **Quick suite** (on the Azure pool, final code): 3,646 tests, 0 failures, 0 errors, 71 skipped. The 190 long
  simulations were left out; **the full suite has not been run.**
- **Focused tests:** 158 tests across the trade-roster, trade-wants, pick-investment, trade-search, injury-review,
  contract-protection, camp cut-down and speed modules pass. New tests in `tests/test_trade_roster.py`:
  - the projected cut is the one the roster pass makes;
  - an own waived player costs his value plus 0.42 per $1M still owed, and a just-acquired one isn't charged twice;
  - the ceiling is 5% in season and 3% in summer;
  - the note names the cut and both charges.

  The new tests fail on the old code.
- **Three-season runs:** no crashes. The season-end check found 1, 2 and 1 errors a season in all three runs, the
  same as before the change, so they come from elsewhere.
- **Speed:**
  - The changed step, timed directly: 2.5 ms before and 2.7 ms after during the season, 2.7 ms and 2.4 ms in summer.
    That is within noise.
  - A deadline-day trade market: 3.5-3.9 s before, 3.7-4.2 s after (overlapping).
  - Whole runs on the same machine type: 3,523 s before, 3,576 s final (+1.5%). The median month went from 53.4 s to
    54.1 s, the offseason from 1,438 s to 1,473 s. The two runs make different trades, so part of that is the trades
    themselves.

## Not fixed (follow-ups)
- **Real teams mostly waive the player they just got; the game mostly waives its own.** Real deadlines: at least 7 of
  about 10 waivers in 2025 and at least 3 of 15 in 2026 were just acquired. In the game, 1-3 of 7-10 a season. The roster pass
  only takes a newcomer when he is the cheapest end-of-bench player. Real teams take salary filler they plan to waive
  or buy out. That is a trade-construction question (salary filler as a deliberate part of the deal), not a
  roster-place one.
- **AI teams fill to 15 during the season.** About half of real teams open with 14, which leaves room for a two-for-one
  without a cut.
- **A just-acquired player on real money is waived, not bought out.** Real teams usually agree a buyout. The game has
  a buyout system, but the trade's roster pass waives.

## Resume state
- Runs (Azure pool, seed 20261126, three seasons, Brooklyn hands-off, `scripts/season_almanac_run.py --engine
  default`):
  - Before: job `trp-base` (sweden), code `50e28ec4`. Snapshots in `output/trp-base/`.
  - First after-run: job `trp-fix2` (westus2). It has the cut prediction with a flat 3% refusal and the old money rate.
    Snapshots in `output/trp-fix2/`.
  - Final design: job `trp-fix3` (sweden). Snapshots, the worked-example probe output and the phase-save listing are
    in `output/trp-fix3/`.
- Only snapshots were copied back, through small follow-up jobs (`trp-get-fix2`, `trp-get-fix3`). Full saves are 760 MB
  a run and the disk was full on 2026-12-11.
- Counting scripts are in the coordinator session's shared notes folder:
  - `trade-roster-cut-summary.py`: per season, in-season trades, trades adding players, the cuts that day, money owed
    against what the trade check expected, and cuts of the player just acquired.
  - `trade-roster-cut-detail.py`: each trade.
  - `trade-roster-run-overview.py`: all trades, in-season cuts and the largest, buyouts, timings.
  - `trade-roster-cut-examples.py`: the funnel probe with each forced-cut evaluation printed.
  - `trade-roster-deadline-state.py`: copy a phase save and sim it to a date, here the deadline, for that probe. Its
    output is in `output/trp-dl3/`; the end-of-season probe is in `output/trp-ex3/`.
  - `trade-roster-waive-notes.py`: executed trades whose note names a forced cut.
- The runs' folders on the Azure workers were deleted after the copies; `output/trade-roster` is writable again.
