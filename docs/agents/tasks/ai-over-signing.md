# AI-OVER-SIGNING: computer teams sign past their 15 places in summer, then cut guaranteed money at camp

Progress: 7/7 - follow-ups: fix 1 with the coordinator; fix 2 ready for review

Owner: Claude (side session, worktree `suspicious-goodall-769f0c`, branch `claude/suspicious-goodall-769f0c` from
`main` at `a0623c1e`). Not pushed, not merged; the coordinator session merges.

## Follow-ups (user approved 2026-12-11, via the coordinator)

### 1. Unsigned veterans: late-summer prices and camp invites to compete for a place (ready for review)

**TL;DR.** From mid-August, unsigned free agents' asking prices come down to the minimum, and from September 15 a
veteran rotation player takes a camp deal. Computer teams then invite the best of them to compete for a place.
In the 2027 replay, unsigned players projected for 15+ minutes on October 1 fell from 16 to 6. Paid camp cuts held
at 4 a camp, and no team kept fewer players.

**What you'll notice in the game:** veterans like the ones who sat unsigned into October (VanVleet, Caldwell-Pope,
Bruce Brown) now land somewhere before camp, the way real ones do. Each September a dozen or more join a computer
team on a camp deal, at the minimum and not guaranteed, and about half make the opening roster. The asking prices
fall for every team, yours included. From September 15 these veterans will also take a camp deal from you.
Nothing is forced on your team.

**The evidence:** 19 real veterans signed in August-September of 2022-2025. Thirteen took the minimum; only Al Horford
got clearly more, and at least eight signed non-guaranteed camp deals (Brogdon, Achiuwa, Seth Curry, Shamet twice,
Rudy Gay, Nassir Little, Marcus Morris). Players paid well the year before took 0.2-0.5 of their old salary
(Christian Wood $2.7M after $14.3M, Kelly Oubre $2.9M after $12.6M, Dennis Schroder $2.6M after $5.9M).

**What changed (computer teams only, except the prices; ratings untouched):**
- **Asking prices:** on August 15 every unsigned free agent's ask goes halfway down to his minimum, and on
  September 15 to the minimum. Before, an ask only dropped during the five July market days. Players with a live
  offer, and restricted free agents, keep their price.
- **Rotation veterans take camp deals late:** from September 15 a player projected as a rotation player no longer
  turns down a camp deal just because of his minutes. He still turns it down while another team offers him a
  standard contract.
- **Invites to compete for a place:** on September 15 and 28 each computer team may invite one veteran who would
  win a place at its cutdown. A veteran here means a player the usual camp invites never reach: over 32, or
  projected as a rotation player. He must beat, on the score the cutdown uses, the player he would push out plus
  the money that cut would waste (2.5 points per $1M). If the team has an open place, he only has to beat its
  weakest player. At the cutdown he competes with everyone for the 15 places instead of being cut first as a camp body.
- **A won place holds:** a camp deal who survives the cutdown is no longer cut two days later at the opening-night
  deadline. This older gap showed up in a replay: New Orleans waived DeAndre Jordan ($4.07M owed) to keep
  Caldwell-Pope, then waived Caldwell-Pope too.

**Two earlier versions were tried and dropped.** Invites open to any unsigned player brought 44 invites in one
summer, mostly young fringe players the usual invites already cover, and 14 made a team. Judging by rating alone
brought 24 invites, mostly players aged 33-37, and one made a team.

**One-summer replays.** Each replay starts from the end of the regular season (`output/evening-base/before/phase_saves`)
and runs to opening night, with the same draft lottery and Brooklyn hands-off. Before = current code; after = this fix.

| | 2027 before | 2027 after | 2028 before | 2028 after |
|---|---|---|---|---|
| Unsigned on Oct 1, projected for 15+ minutes (aged 30+) | 16 (7) | 6 (4) | 1 (1) | 1 (1) |
| Same, on opening night | 2 (0) | 1 (0) | 1 (1) | 2 (1) |
| Unsigned on Oct 1 rated above the median 13th man (aged 30+) | 61 (18) | 57 (10) | 42 (8) | 29 (3) |
| Invites to compete for a place / on the team Oct 1 / on opening night | - | 16 / 16 / 8 | - | 13 / 13 / 7 |
| Paid camp cuts (owed $0.5M+) | 4, $11.5M | 4, $12.1M | 4, $15.0M | 4, $15.1M |
| Players cut at the cutdown who made the team before | - | 2 (both owed nothing) | - | 1 (KJ Martin, $3.7M) |
| AI teams at 15 / 14 standard players on opening night | 19 / 8 | 19 / 8 | 19 / 10 | 21 / 8 |
| Summer free-agent signings; summer trades | 39; 26 | 39; 26 | 46; 27 | 46; 27 |
| Median AI payroll (% of the cap); dead money per team | 121.2; 0.67 | 121.2; 0.68 | 119.5; 0.56 | 119.6; 0.59 |
| Summer simulation time (seconds) | 279 | 261 | 302 | 299 |

Who made a team: in 2027 De'Anthony Melton (Washington), D'Angelo Russell (Cleveland), Bones Hyland (Lakers), John
Konchar (Atlanta), Caldwell-Pope (New Orleans), Andre Drummond and Thanasis Antetokounmpo (Knicks), Tyrese Martin
(Indiana). In 2028 Jonas Valančiūnas (Atlanta), Bobby Portis (Orlando), Drummond (Detroit), Chris Boucher and Caleb
Martin (San Antonio), Javonte Green and Steven Adams (Oklahoma City).

The three questions:
- **Veterans left unsigned on October 1:** 16 to 6 in 2027 (7 to 4 aged 30+); 1 to 1 in 2028 (Gabe Vincent both
  times). The four from the three-season run can't be checked directly, because the replays start from the
  before run. The 2027 four still out on October 1 (Bruce Brown, Gabe Vincent, Harrison Barnes, Jordan Clarkson)
  rated below every team's bar, and all had signed by opening night in both versions.
- **Younger players pushed out; paid cuts:** in 2027 two players who made a team before were cut instead (Chris
  Mañon, Lakers; Harrison Ingram, Utah), both owed nothing. In 2028, one: Minnesota cut KJ Martin ($3.7M), after a
  September 15 trade that differed between the runs (Minnesota had no invite). Paid camp cuts stayed at 4 a camp
  (before the first fix: 17 and 23). New Orleans' Jordan cut is the team's own choice under the rule above:
  Caldwell-Pope rated above Jordan plus Jordan's money.
- **Your team:** no invites in either replay (Brooklyn, hands-off: 0). The only changes it sees are the lower asks
  and the veterans' willingness to take a camp deal from September 15, the same for every team.

Not run: the full test suite (the coordinator runs it on GitHub) and the two scorecards (no game-simulation code
changed). Focused tests pass: 133 in the camp, cutdown, free-agent and roster modules, 13 of them new.
A note on measurement: a place invitee who makes the team is still on a camp deal, so a count that leaves out camp
deals shows his team one short. Counted in full, the roster sizes match (table).

### 2. Summer trades past 15: the forced camp cut now costs what it does for a signing (ready for review)

**TL;DR.** In the summer, a computer team weighing a trade that would force it to cut a paid player at camp now
counts that wasted money at 2.5 points per $1M, the price its signings already use (it was 0.42). Summer trade
counts are unchanged in both replays (26 and 27). One trade that foresaw a $3.3M cut was replaced by a similar
trade, and paid camp cuts went from 4 to 3 in 2027.

**What you'll notice in the game:** nothing in the number of trades. A computer team is a little less keen in the
summer on a deal that leaves it with a 16th guaranteed player to cut. That includes offers you make to it: it
weighs its own cut the same way whoever proposes the trade. Your own side of a trade is never judged for you.
In-season trades are unchanged.

**Why 2.5 and not 0.42:** the 0.42 is how a player's price counts his salary in a trade. It is not what thrown-away
money is worth to a team in a summer when it could spend that money on free agents. The summer free-agent market
paid about $0.37M per point of the keep-or-cut score (2.7 points per $1M). For bench players a trade point and a
keep-or-cut point are about the same size (0.7-0.85, measured on the after run's October 1, 2028 save). Measured in
trade points directly, the market's price is 4.6-8.8 per $1M, so 2.5 is the cautious end. In season the old
evidence stands (real teams do waive a player owed a few million to make a deadline trade), so 0.42 stays there.

**One-summer replays** (same starting saves; before = fix 1, after = fix 1 + fix 2):

| | 2027 before | 2027 after | 2028 before | 2028 after |
|---|---|---|---|---|
| Computer-team summer trades | 26 | 26 | 27 | 27 |
| ...the same trade in both runs | 24 of 26 | | 27 of 27 | |
| ...that foresaw a paid camp cut | 1 ($3.3M) | 1 ($2.5M) | 2 | 2 (same) |
| Paid camp cuts (owed $0.5M+) | 4, $12.1M | 3, $9.5M | 4, $15.1M | 4, $15.1M |
| Summer free-agent signings | 39 | 39 | 46 | 46 |
| Median AI payroll (% of the cap); dead money per team | 121.2; 0.68 | 121.2; 0.63 | 119.6; 0.59 | 119.6; 0.59 |
| AI teams at 15 / 14 standard players on opening night | 19 / 8 | 19 / 8 | 21 / 8 | 21 / 8 |
| Summer simulation time (seconds) | 261 | 269 | 299 | 312 |

Against the current code (before both fixes), summer trades are 26 and 27 in both years too.

**Which trades changed (2027):** Boston's Clint Capela trade to Atlanta for Miles Kelly is gone. Atlanta would
have cut a player owed $3.3M, and at the new price the deal no longer paid for itself. Boston instead sent Capela
to Sacramento for Maxime Raynaud, the player Sacramento had cut with $2.5M owed in the before run. In September
the knock-on changed one more deal: Cleveland's Jarrett Allen trade to Atlanta (four players and picks) became an
Obi Toppin for John Konchar swap between Utah and Atlanta. So of the two trades that differ, before there was one
player-for-player deal and one that gave Cleveland two extra players; after, two player-for-player deals. No kind of
trade disappeared. In 2028 every trade is identical. Sacramento's
August trade still goes through: its margin fell from 19.7 to 12.9 against a bar of 1.5.

**What is left:** Minnesota's 2028 paid cut (KJ Martin, $3.7M) comes from a September trade whose forecast
expected to cut only a free camp invite. Later roster moves left it one over, so no price on the forecast would
have caught it. In-season trade counts were not measured (no season run): the in-season price is unchanged by
design.

Not run: the full test suite and the two scorecards. Focused trade tests pass (79, one new).

## Report

**TL;DR.** Computer teams now plan their 15 places over the summer. In a three-season run, paid camp cuts fell from
17 and 23 a camp ($60.7M and $72.1M owed) to 5 and 4 (about $15M and $11M); real camps cut 0-3. Payrolls, trades and
champions are unchanged. One trade-off to watch: in 2028 four veterans projected for 15+ minutes started the season
unsigned (none before).

**What you'll notice in the game:** computer teams stop signing a 15th or 16th guaranteed player in July only to
waive someone at camp. A team that has no room leaves the place alone, signs a player it can cut for nothing (a camp
deal), or puts a second-round pick on a two-way deal. Real upgrades still happen. Free agents spread to teams with
room (in the run, Norman Powell went to Chicago instead of Memphis and Malik Monk to Sacramento instead of Chicago).
Your team is never limited.

### Three-season run, before vs after (seed 20261126, Brooklyn hands-off; before = `output/evening-base/before`
from `a0623c1e`, after = `output/ai-over-signing/after` from `a363b656`)
| | before | after |
|---|---|---|
| Paid camp cuts (owed $0.5M+), 2027 camp | 17, $60.7M (largest $11.6M) | 5, $15.5M (largest $4.1M) |
| Paid camp cuts, 2028 camp | 23, $72.1M (largest $4.4M) | 4, $11.4M (largest $3.6M)* |
| Summer free-agent signings, 2027 / 2028 / 2029 | 48 / 48 / 47 ($325M / $384M / $385M first-year pay) | 35 / 46 / 57 ($256M / $346M / $429M) |
| September top-up signings | 0 / 10 / 7 | 0 / 2 / 2 |
| Median AI payroll on October 1 (% of the cap), 2027 / 2028 / 2029 | 125.2 / 124.8 / 125.8 | 125.6 / 125.3 / 123.8 |
| Teams over the tax on October 1 | 20 / 16 / 18 | 18 / 17 / 18 |
| Dead money per team at season's end (% of the cap), 2028 / 2029 | 4.31 / 5.01 | 4.03 / 3.75 |
| AI trades in the season, 2027-28 / 2028-29 | 40 / 46 | 42 / 46 |
| In-season cuts owing money, 2027-28 / 2028-29 | 13 ($31.7M) / 10 ($28.2M) | 14 ($24.4M) / 14 ($30.0M) |
| Champions | OKC, BOS, ATL | OKC, BOS, ATL |
| Offseason simulation time (seconds), three summers | 418 / 477 / 544 | 384 / 463 / 532 |

\* The run itself had 5 ($50.2M): the Clippers kept a camp invite (Jaxson Hayes) who had earned a place and waived
Bradley Beal with $38.8M still owed. That was an older gap in the cutdown, now closed (last bullet of "What
changed"); the figure shown is the run's own October 1 save put through the cutdown with that rule. Without the rule
that check reproduces the run's five cuts exactly.

By kind, the 2028 camp's paid cuts before were 7 September top-up signings, 6 second-round rookies, 6 free-agent
deals and 4 others; after, 2 other contracts, 1 free-agent deal and 1 second-round rookie. The 2027 cuts left:
two camp deals carrying money (Taylor Hendricks; Tolu Smith, the known injured-camp-deal case), Rasheer Fleming,
Maxime Raynaud and Kevin Love.

### Trade-offs and what is left
- **Unsigned veterans.** On October 1, 2028 the after run had four players projected for 15+ minutes unsigned (Fred
  VanVleet, Kentavious Caldwell-Pope, Bruce Brown, Jay Huff, ages 30-35); before, none. In the before run VanVleet signed with
  Phoenix in July and Phoenix then cut two paid players at camp; Caldwell-Pope signed with the Lakers. In 2027 the counts were about the same
  (13 before, 15 after), and in the one-summer replays the count went down (4 to 2, 1 to 0). Worth watching in a
  longer run; their asks may need to fall faster when no team has a place.
- **Summer trades** still add 2-5 players a summer past 15; the trade check prices the waiver at 0.42 points per $1M,
  against 2.5 here. A follow-up could use the same price there.
- **The make-room trade route never fires:** it needs a buyer to give back second-round picks worth 70% of a bench
  player, and none do. Blocked targets are now remembered for it, but it still finds no buyers.
- **The cut order change reaches beyond camp:** the money owed now counts when any AI team cuts a bench player
  (in-season cuts too) and in the trade check's roster forecast. In-season paid cuts moved little (table).
- **Not run:** the full test suite (the coordinator runs it on GitHub before merging), the betting-odds and
  real-stat scorecards (no game-simulation code changed; the champions are identical). Focused tests pass: 152.

### Why computer teams went past 15 guaranteed contracts
Traced on the free-agent-contract-years run (three seasons, same code as `main` today):
1. **July free agency (the biggest cause).** When a signing meant waiving someone with money still owed, the AI
   charged itself about a tenth of what that money buys on the market: roughly 0.2 keep-or-cut points per $1M owed,
   when $1M buys about 2.5 points (median free-agent pay is $4.8M for a player scoring 55-60, $7.0M at 60-65). So
   10-16 accepted offers a summer planned a paid cut at camp, all for 17-28-minute newcomers.
2. **The September top-up filled rosters to 17**, two more than the season allows, so its signings were cut at camp
   (Memphis signed three in September 2028 and waived all three, owing $13M).
3. **The camp cutdown cut the paid player over a free one of nearly the same value** (Utah waived a guaranteed
   player and kept a camp invite one point better).
4. **Summer trades** added 2-5 extra players a summer; the trade check charges little for the waiver it causes.
   Left alone here (a trade-side follow-up).
5. **Draft:** crowded teams kept second-round picks on standard deals instead of two-ways.
The route that sells a surplus player before a planned cut never fired (0 sales): it needs a buyer to give back
second-round picks worth 70% of a bench player, and none do.

### What changed (computer teams only; the user's team is never limited; ratings untouched)
- **Summer signings price the money they throw away** (`contract_protection.roster_signing_plan`). From the end of
  the playoffs to the day before opening night, a signing that needs a paid cut (owed $0.5M or more) has to improve the rotation,
  beating the team's tenth man, by more than the money is worth at 2.5 points per $1M. A real upgrade still happens
  (Houston still signs Malik Monk and waives a $1.8M second-round rookie); an upgrade on the 15th man does not. A
  blocked team is remembered as wanting room, so the trade-to-make-room route may try first. In-season signings are
  unchanged.
- **The cut order counts money** (`roster_cut_order`): among bench players owed under the 3% ceiling, the money
  still owed counts toward keeping a player (2.5 points per $1M), so a free player goes before a slightly better paid
  one. This order also drives in-season cuts and the trade check's roster forecast.
- **The September top-up fills to 15, not 17** (`save.strategic_free_agent_signings`).
- **Crowded teams move any second-round pick to an open two-way place** in the summer two-way fill (`two_way.ai_fill`),
  not only picks 41 and later, when they have more than 15 standard players.
- **At the camp cutdown, a second-round pick still owed money goes to a two-way place instead of being cut**
  (`camp.second_round_pick_to_two_way`), releasing the team's weakest two-way player if all three places are taken.
  A two-way deal isn't guaranteed, so the release costs nothing; the pick stays on the standard roster only when he
  is worth less than that two-way player minus the money a cut would waste. Real teams kept all 48 second-rounders
  they signed to standard deals in 2023-2026 and put the other 49 on two-ways. In the replays every released
  two-way player signed a two-way with another team the next day.
- **A camp invite who earned a place keeps it only if he is worth more than the player he pushes out plus the money
  that cut wastes** (`camp.camp_deals_before_paid_cuts`); otherwise the camp invite goes, for nothing. Added after the
  cloud run, which had the Clippers waive Bradley Beal ($38.8M) to keep Jaxson Hayes.

### One-summer replays (same starting save and draft lottery for both; computer teams only)
| | 2027 before | 2027 after | 2028 before | 2028 after |
|---|---|---|---|---|
| Paid camp cuts (owed $0.5M+) | 17 | 4 | 24 | 2 |
| Money still owed to them | $60.7M | $14.6M | $73.0M | $4.9M |
| Largest | $11.6M | $5.1M | $7.2M | $3.2M |
| Summer free-agent signings | 52 ($352M) | 43 ($303M) | 51 ($402M) | 47 ($382M) |
| September top-up signings | 0 | 0 | 6 | 2 |
| Summer trades | 26 | 26 | 27 | 27 |
| Median payroll (% of the cap) | 121.2 | 121.2 | 120.1 | 119.4 |
| Teams over the tax | 12 | 12 | 10 | 11 |
| Dead money per team (% of the cap) | 1.63 | 0.73 | 1.69 | 0.55 |
| Teams with 15 / 14 / 13 standard players after the cutdown | 10/12/6 | 8/12/8 | 9/14/6 | 13/11/5 |
| Unsigned players projected for 15+ minutes | 4 | 2 | 1 | 0 |

The cuts left: two from summer trades (Atlanta's Ron Harper Jr., Milwaukee's Terrence Shannon Jr.), a camp invite
who earned a place over a paid player (Clippers' Kobe Sanders), an injured camp deal sent to the affiliate (Chicago's
Tolu Smith), a second-round pick whose team's two-way players were all better (Clippers' Joel Foxwell) and a
first-round pick in his third season (Sacramento's Alex Karaban). Real camps 2023-2026 cut 0-3 guaranteed deals.
Free agents spread differently (Egor Dëmin to Chicago instead of Atlanta, Jonathan Kuminga to Milwaukee instead of the
Clippers, Kelly Oubre Jr. to Memphis instead of Golden State): players go where there is room.

## Objective
About 15 paid camp cuts a summer remain after OVER-SIGNING-CUTS, FRINGE-GUARANTEES and TRADE-ROSTER-PLACES (real
camps 2023-2026: 0-3). Fix the AI's summer decisions so teams plan their roster count. AI teams only; ratings
untouched; keep it a judgement, not a hard block.

## Boundaries
- Not `contract_ai.free_agent_salary_fit_millions` / `model_term_guess`, option or qualifying-offer decisions
  (session `contract-term-guess`).
- One cloud run only (after), from this branch; the before run is the coordinator's `output/evening-base/before`.

## Resume state
- Diagnosis on the FA-CONTRACT-YEARS run (`cool-pike-5853d3/output/fa-years/after`, same code as a0623c1e except
  the June star-price follow-up). Scripts in the session scratchpad (`an/attrib.py`, `an/summer_counts.py`,
  `replay/summer.py`, `replay/measure_summer.py`).
- Local one-summer replays (phase save at the end of the regular season to 2027-10-20 / 2028-10-20, about 5 min each):
  base code in scratchpad `basecode`, fixed code in `fixcode`. The base replay reproduces the run's 2027 camp exactly.
- 2027 replay, base vs fix: paid camp cuts 17 ($60.7M) -> 9 ($23.2M), largest $11.62M -> $5.05M; AI free-agent
  signings 52 -> 43; median AI payroll 121.2% of the cap both; dead money per team 1.63% -> 0.90% of the cap; summer
  trades 26 both. The 9 left: 5 second-round rookies cut for a real rotation upgrade (their teams' two-way places were
  full), 2 from summer trades, 1 camp invite who won a place (LAC Sanders), 1 injured camp deal (CHI Tolu Smith).
- 21:10 the laptop's desktop session restarted under memory and disk pressure (other sessions' jobs plus mine; swap
  grew to 16 GB and the disk to 300 MB free). The base 2028 replay stopped at 2028-10-01 (`replay/base28/summer.json`
  intact; finish it from there). `fixcode` was deleted for disk space; the fix replay runs from the worktree (src
  unchanged since). One heavy job at a time.
- Replays done (2027 and 2028, before and after, with the camp two-way move); numbers in the table above; raw
  output in the session scratchpad `replay_results.txt`. Replay saves deleted. Focused tests pass (147).
- Next: commit; one cloud run `output/ai-over-signing/after` (three seasons, seed 20261126, Brooklyn hands-off, same
  command as the coordinator's `output/evening-base/before`); compare with `fringe-camp-kinds.py`,
  `fringe-side-metrics.py` (shared notes, session d5e0d712) and `an/attrib.py`.
- Cloud run done (canada, about an hour; CA$72.57 of the month's CA$75 after it). Measured with the same scripts on
  both runs; outputs in the shared notes folder (`ai-over-signing-measurements.txt`). The camp-invite rule
  (`camp_deals_before_paid_cuts`) was added after the run and checked by putting the run's October 1 saves through
  the cutdown (`cutdown_check.py` in the session scratchpad). Done; at review.
