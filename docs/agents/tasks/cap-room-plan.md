# CAP-ROOM-PLAN: AI front offices plan a summer around a named free agent

Progress: 7/7 - done, ready for the coordinator's review

Owner: Claude (side session, worktree `cap-room-planning-1d840e`, branch `claude/cap-room-planning-1d840e`). Not
pushed to main. Coordinator reviews and merges.

## Objective
In hands-off runs almost no team has cap room when free agency opens (none in summer 2027, two in 2028), so a good
player who changes teams signs near the mid-level exception (~$15.6M) whatever he is worth. Wire the pieces the game
already has (renouncing holds, salary dumps, sign-and-trades, the owner's tax plan, team windows) into a summer plan:
before the market, a few motivated teams name a target, work out the room they need, clear it, or fall back to a
sign-and-trade.

## Boundaries
- Do not edit in `play.py`: `process_ai_free_agency_offers_for_day_state`, `resolve_free_agency_day_state`,
  `apply_free_agency_offer_state`, `free_agency_last_call_state`, `ai_bid_payment`, `adjust_free_agent_asks_state`,
  `advance_free_agency_day` (STAR-FA-PRICES is changing them). No `contract_ai.py` pricing edits. No GUI.
- No rating changes. Deterministic.

## Design note
**When:** once a summer, when the team leaves the after-draft checklist for the market (`play.open_free_agency_from_re_signing`,
the one gate every save passes, the day after the draft). Options, qualifying offers and AI re-signings are done, so
next summer's free agents are known.

**1. Targets.** Free agents a team can't get with the mid-level: unrestricted, 24+ projected minutes, 33 or younger,
asking at least 1.25 times the full mid-level. The price is the market's own ask rule (`play.with_star_market_ask`
and `free_agency_initial_ask`), the same number the market seeds the next day, so the plan and the market agree.

**2. Who wants him.** Computer teams only. Contending and rising teams for anyone; rebuilding and retooling teams
only for players 26 or younger. Not a team with a hard cap already triggered. His old team is not a planner (it has
Bird rights). Fit is the market's own `contract_ai.signing_fit_score`; the pair's score is fit plus how much better
he is than the team's best player at his position group (on-court value). The owner's tax plan
(`payroll_plan.payroll_check`) must accept his price.

**3. Room.** Room on July 1 = cap minus (salaries + kept holds + empty-spot charges below 12 players), the same
numbers as `cap_ledger.team_payroll`. Needed = his price. The path, cheapest first:
- **has room:** no move needed; the team keeps it for him.
- **clear:** renounce holds it isn't keeping (bench free agents, and its own free agents clearly worse than the
  target), then up to two salary dumps: bench contracts (not core, under 22 minutes, $3M+) sent with up to two
  second-round picks (a first only when a contender chases a star) to a computer team that ends under the tax line
  and whose trade logic accepts. The planning team's consent comes from the plan (its own trade logic does not know
  about the free agent), the receiving team's from its trade logic.
- **sign-and-trade:** room out of reach, but his old team holds his Bird rights: the planner goes first among the
  receivers in `sign_and_trade.ai_pass` and skips the daily chance draw (the move is planned, not opportunistic).
  **Merge note:** STAR-FA-PRICES also edits `ai_pass` (the hard-cap check above `payroll_check`, adding the
  receiver's live bids); this branch edits the suitor order, the chance draw and the receiver's reason text. Keep both.
A clearing plan is only started when the projected room after every step reaches his price.

**4. Rare and motivated.** Each team chases one target and each target has one planner. At most 6 plans a summer,
at most 3 of them clearing salary. A team's chance to plan at all is a seeded draw (40%, more for an urgent office or
one known to chase stars, less for a patient one), so it is not every team every summer.

**5. During the market.** The planner bids on its target first (`play.ai_free_agency_suitors`), does not spend its
room on another free agent asking over $4M while the target is unsigned in the first three market days, and is not
picked as the recipient of another team's salary dump in that time (`free_agency_cap_dump_candidate_for_team`).
After that, or once the target signs, it is a normal team again.

**Records:** `save["summer_plans"][<year>]` (targets, path, renounced, trades, outcome); a news line when a team
clears room; the dump trade's stated reason names the target.

## Report (2026-11-30)

**TL;DR:** before the market opens, a few computer teams now name a free agent they can't otherwise afford and clear
room for him (salary dumps with second-round picks, renouncing bench holds), or line up a sign-and-trade. In the 2028
replay, the Clippers sent Gary Trent Jr. and two second-round picks to Milwaukee and went from -$2.0M to $31.8M of room;
they lost their target but signed Ja Morant with the room. In 2027 nobody planned: that free-agent class had almost
no one worth clearing room for. It stays rare: 3 plans in 2028, 0 in 2027.

### What changed
- New `summer_plans.py` (design note above). Runs once a summer at the step from the after-draft checklist to the
  market (`play.open_free_agency_from_re_signing`). Stored in `save["summer_plans"][year]`. News line: "LAC cleared cap
  room (about $31.8M) ahead of free agency, with Ajay Mitchell its reported target." The dump trade states its reason
  ("LAC cleared $16.4M of salary and two second-round picks to open cap room for Ajay Mitchell in free agency; MIL
  had room under the tax to take it").
- `play.ai_free_agency_suitors`: the planner bids on its target first. While its target is unsigned, in market days
  1-3, a planner holding room stays out of other teams' free agents (its own, with Bird rights, are fine).
- `play.free_agency_cap_dump_candidate_for_team`: a planner holding room isn't picked to absorb another team's dump.
- `sign_and_trade.ai_pass`: a planned sign-and-trade puts the planner first and skips the daily chance draw.
  **Merge note:** STAR-FA-PRICES edits other lines of `ai_pass` (the hard-cap check above `payroll_check`); keep both.
- `trade_roster.live_roster_issues`: the final re-check before a trade no longer vetoes the clearing team's own side of
  a planned dump (its roster outlook can't see the free agent; without this, every dump with picks was refused as
  "draft spending exceeds the benefits"). The receiving team is still re-checked.
- The owner's tax plan judges the payroll the path leaves (after the dumped salary), so a team that clears room isn't
  refused for a tax bill it won't pay.
- Outcomes change from the first summer gate on (trades, renounces, who bids on whom). No rating changes. Seeded:
  one hash draw per team per summer, no shared random stream. `summer_plans.ENABLED = False` turns every hook off.

### Before/after (Stage 2, seed 20261126; each summer replayed from the same league, plans off and on)
Base league: the STAR-FA-PRICES round 2 run (2027 from its end-of-regular-season save, 2028 from its June 17 save).
The replays run main's pricing code, so 2027's league drifts a little from that run (Jaylin Williams re-signed with
Oklahoma City before the market here; in the original run he was a free agent and Chicago planned for him).
`scripts/cap_room_plan_replay.py`, `scripts/cap_room_plan_report.py`; outputs in `output/cap-room-plan/`.

| Summer 2028 | Plans off | Plans on |
|---|---|---|
| Teams with cap room when the market opens | 2: Dallas $23.7M, Brooklyn $16.2M (the hands-off user team) | 3: **Clippers $31.8M**, Dallas $23.7M, Brooklyn $16.2M |
| Free-agent spending, June-September | $1,023.5M, 68 deals (re-signings $568.4M) | $1,017.2M, 68 deals (re-signings $568.4M) |
| New-team deals above the mid-level | Mitchell MEM $22.2M, Filipowski WAS $21.9M, Green DAL $19.0M | **Morant LAC $27.3M**, Mitchell MEM $24.0M, Filipowski WAS $21.9M |
| Trades June-September | 27 | 26 |

The plans in 2028:
| Team | Target (ask) | Path | What happened (plans off -> on) |
|---|---|---|---|
| Clippers (rebuilding) | Ajay Mitchell, 26 ($24.7M) | cleared: Gary Trent Jr. ($16.4M) and two second-round picks to Milwaukee, three bench holds renounced; room -$2.0M -> $31.8M | Mitchell: Memphis sign-and-trade $22.2M -> Memphis sign-and-trade $24.0M (the Clippers offered $26.9M; he chose Memphis). The room then signed Ja Morant, $27.3M, July 2 |
| Washington | Kyle Filipowski ($24.3M) | sign-and-trade | the same sign-and-trade with Phoenix, $21.9M, July 1, both ways |
| Dallas | Ja Morant ($28.8M) | sign-and-trade (Dallas's $23.7M room is below his ask) | Morant re-signed with Milwaukee for $30.3M -> signed with the Clippers for $27.3M; Dallas bid $23.7M of room both times and lost him |

Side effect: Jalen Green went to Dallas by sign-and-trade ($19.0M) with plans off. With plans on, Dallas kept its room
for Morant and Green signed with Washington for $16.1M.

**Summer 2027:** no plan formed, so both sides are identical: no team with room at market open, $829.4M over 69 deals.
Only four free agents qualified as targets (Egor Dëmin, Santi Aldama, Cameron Johnson, Josh Hart). The teams whose
seeded chance came up either couldn't reach the room or weren't a strong enough fit (Chicago and Aldama scored 54,
under the 70 a clearing plan needs).

**Speed:** the step to the market took 11.8 s with plans on against 10.8 s off in 2028, and 11.7 s against 15.9 s in
2027 (noise). Once a summer; normal months untouched.

### Open questions and follow-ups
- **It's rare by design, maybe too rare.** 3 plans in a deep class, none in a thin one. The levers are `PLAN_CHANCE` (40%),
  `MIN_SCORE` (70) and `ASK_OVER_MLE` (1.25). With STAR-FA-PRICES round 2 merged, starters ask their contract-model
  price, so more players clear the 1.25 times mid-level bar and plans should become more common.
- **A planned target can still go elsewhere.** The player picks by interest score: Mitchell took Memphis's $24.0M
  over the Clippers' $26.9M. A planner doesn't raise its bid after clearing room. Real teams usually close the deal
  they cleared room for.
- **Restricted free agents are never targets.** Clearing room for an offer sheet is a natural next step.
- **Looking further ahead.** Plans start in June. Dumping salary at the trade deadline for next summer's room would be
  the next stage of "think further ahead".
- **The general AI trade market can still send salary to a planner** during days 1-3. Only the free-agency cap-dump
  search is blocked from doing so.
- **Noticed in passing:** the hands-off Brooklyn save keeps seven re-signing rights from 2026-27 a year later. They
  were harmless here; whether anything else reads them is not checked.

### Tests
`tests/test_summer_plans.py` (13): room arithmetic, dump choice, chance bounds, who plans for whom by the cheapest
path, old team excluded, rebuilding teams only for young players, the owner judging the payroll after the path,
the score bar, failed dumps renounce nothing and fall back to a sign-and-trade, once a summer and the off switch, the
market hooks (planner first, guard, guard ends, sign-and-trade planner). Existing modules around the touched code: 196
tests, 11 skipped, all pass (`test_free_agency_bids`, `test_pick_investment`, `test_roster_space`, `test_roster_edge`,
`test_settlement_materialization`, `test_trade_roster`, `test_trade_salary_application`, `test_ai_trades_sense`,
`test_trade_counters`, `test_trade_wants`, `test_trade_step4`, `test_injury_review`, `test_trade_volume_2`, run with
`PYTHONPATH=src:tests`). The full suite was not run; it is for the merge.

## Resume state
- Base league for the before/after: the STAR-FA-PRICES round 2 run's June 17 snapshots (Stage 2, seed 20261126),
  copied to `output/cap-room-plan/base/`. Each summer is replayed from June 17 to training camp with and without the
  plan (`scripts/cap_room_plan_replay.py`), so both sides start from the same league.
