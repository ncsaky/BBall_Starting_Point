# AI-OVER-SIGNING: computer teams sign past their 15 places in summer, then cut guaranteed money at camp

Progress: 5/7 - commit, then the one cloud run (three seasons) from this branch

Owner: Claude (side session, worktree `suspicious-goodall-769f0c`, branch `claude/suspicious-goodall-769f0c` from
`main` at `a0623c1e`). Not pushed, not merged; the coordinator session merges.

## Report (draft; numbers to come)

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
