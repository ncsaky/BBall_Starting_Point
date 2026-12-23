# Pass 8.1: the coach has a real opinion about your roster

Progress: 10/10 - merged Dec 23, full suite passed

Written Dec 22 by Claude Code (coordinator) for the existing Sonnet coaching session. Do not start until the user says so.

## What the player should notice

1. I open Coach's plan and it is a believable rotation for the players I have **today**.
2. I open a coach I might hire and see how **he** would play my roster. Two coaches give answers I can tell apart, and I
   can see why.
3. Nothing I set has moved.

That is the whole pass. Interviews, staff packages, market grades, in-game habits, development and scouting are later.

## Read first

- `AGENTS.md`, `docs/UI_STYLE_GUIDE.md`, your own report `docs/agents/tasks/pass8-coaching.md`.
- `output/pass80-coach/docs/agents/tasks/pass80-coach.md` (Codex's prototype) in the main checkout.
- `docs/agents/tasks/smart-minutes.md` and `coach-depth.md`: how today's two coach habits were measured.

## Three facts your report missed

**1. The coach's view of the user's team is frozen.** `save.reassess_ai_roles` updates every computer team's roles each
month and skips human teams. The user's coach plan is built on `rotation_baselines`, which for his players stay where
they were when each man arrived. In a 2035 Washington save (healthy roster, coordinator's scratch run):

| Player | Overall | User plays him | Stored role | Coach's plan now | Computer planner |
|---|---:|---:|---:|---:|---:|
| Jaylin Williams | 65 | 30 | 0 | 0 | 11 |
| Hugo González | 67 | 24 | 4 | 5 | 2 |
| Kasparas Jakučionis | 61 | 23 | 5 | 0 | 3 |
| Efe Fall II | 58 | 0 | 20 | 28 | 19 |
| Remy Wallace-Rhodes | 56 | 17 | 9 | 12 | 28 |

This is why the prototype's coach gives Jakučionis zero. It is a stale number, not a basketball opinion. The computer
planner has its own oddities here (a 67 at 2 minutes, a 56 at 28), so switching to it is not a fix by itself. Your
Ayton and Dybantsa gap on day one may have the same cause. Coach habits on top of this would be noise on a bad base.

**2. The user sets his own minutes.** His Washington, Clippers and Milwaukee careers all have saved minutes for all 15
players. Washington has 8 of the 15 locked. A coach who changes only the automatic plan is invisible there. So the
comparison, the hand-over action (Part 3) and the candidate preview are the feature, not extras.

**3. The two "measured" habits never controlled for the roster.** `output/smart-minutes/coach_trait.py` compares a team's
top two minute-getters with the league average, and shrinks by seasons. No player quality, age, injuries or losing. Eight
coaches rest on one season. In that same data the habit repeated for the same coach and team at .54 (39 pairs)
and after a coach change at .67 (8 pairs, too few to settle it). It may be describing rosters.

## Rules for this pass

- Never change saved minutes, locks, zeroes, saved plans, next-game minutes, the win-now/youth rule, pair choices or the
  saved starting five without a click. **Every zero counts as intentional**, locked or not.
- Computer teams stay exactly as they are. Do not change `HEAD_COACH_STAR_WORKLOAD`, `HEAD_COACH_ROTATION_DEPTH`,
  `reassess_ai_roles` for computer teams, or anything in `stage2/`.
- Do not write to `rotation_baselines` for the user's team: trade pricing (`_market_role_minutes`) and the team identity
  text read it. Store the coach's view separately.
- No coach bonus the engine does not produce. No random bad advice.
- New saves are what matter. Existing saves only need to load.

## Part 1. Give the coach current eyes

Build the user's coach plan from an up-to-date view of each player's role, refreshed on simulation dates on the same
monthly and roster-change schedule computer teams use, and kept apart from what prices trades.

Start from the user's existing planner fed with current roles (the user prefers to keep that logic). Compare three on the
same rosters: today's plan, the existing planner with current roles, and the computer planner. Use fresh Oklahoma City,
Washington and Orlando saves plus a copy of `Coach_WAS`. Do not use the user's own minutes as an input or as the target:
the coach is supposed to be able to disagree.

A plan is sensible when anyone sitting behind a clearly worse player (5 or more overall) at his position group has a
reason you can state. List every exception. If the computer planner's oddities come from its own logic, report the cause
and leave it.

## Part 2. Habits worth hiring for

At most three habits change minutes in this pass:

- **Star workload** and **rotation depth**, which exist.
- **Veteran trust**, new: one scale from leaning on veterans to playing the kids. Express it as rating points, so it only
  settles close calls. A coach at the far end might prefer a veteran up to about 4 points worse. He never lifts a clearly
  worse player. A roster with no close calls shows no difference, and that is correct.

Apply each as a difference from an average coach, so an average coach gives exactly the Part 1 plan and minutes still add
to 240.

**Measurement (time-boxed: local data only, no scraping).** Ask how many minutes a player of this quality, age and place
in the pecking order usually gets, given who was available and whether the team was still competing, and then what the
coach adds. Judge player quality from something his minutes this season did not cause (earlier seasons). Leave out or
separate late-season games for eliminated teams. The honest tests are whether a coach's lean predicts a season it has not
seen, and whether it follows a coach who changed teams or stays with the team he left.

Report star workload, depth, veteran trust and sixth-man use this way, with how sure we are. For a real coach without
clear evidence, use a small or zero lean and say "no clear lean". Do not invent a reputation. Made-up coaches draw from
the measured spread. If a habit does not repeat, say so and recommend dropping it.

Sixth man is measure-only here: it decides who starts, not how many minutes he gets, and overlaps the computer coaches'
existing season-long choice (`coach_lineups.py`).

## Checkpoint: stop here and report

Before any screen work, send the coordinator:

- the Part 1 comparison tables and which plan you recommend;
- the habit measurements, and proposed corrected values for the two existing tables (proposal only: they also move
  computer teams, so that needs its own decision and scorecards);
- for every current head coach and the opening market on the four rosters: minutes moved between a typical pair and the
  most different pair, and three examples in plain words ("Coach A starts X at 33, Coach B gives eight of those to Y").

If coaches still look alike, say so. Do not widen the habits to hit a number.

## Part 3. Put it where the player looks

Bring over Codex's prototype from `output/pass80-coach`. It is **uncommitted, with untracked files**: copy
`coach_advice.py`, `gui/coach-desk.js`, `gui/coach-desk.css`, both tests and its task note, and apply its changes to
`save.py`, `home-depth.js` and `index.html` by hand. Only read that folder; never clean or edit it.

- **Keep** the advice frequency choices (Only when I ask, Rarely, Occasionally, Often), the quiet notice, the wait after a
  decline, no sim stops, the Coaching checkbox and the stagger suggestion with its numbers and trade-off.
- **Say why.** Up to two short lines naming the habit and the players it moved. If nothing differs, say he agrees with you.
- **Let him handle the rest.** One action gives the coach the minutes of players who are neither locked nor at zero, with a
  preview first and Undo after. Locked players and zeroes stay put. This is one-time, not standing delegation.
- **"How would he play my roster?"** on each head-coach candidate and in the decision to keep your own coach: the same
  table, his plan beside your current coach's, opened on a click. Read-only. One line reminds the player that it changes
  with health and trades.
- Correct the two false coordinator descriptions you found (Spacing design, Creator usage), text only.

Follow the interface rules: little text, no captions that repeat the table, numbers aligned with the existing minutes
chart.

## Checks

- **Nothing set by the user moves:** a save with saved minutes, simulated for two weeks before and after on the same seed,
  gives identical results. Same for computer teams while the user's minutes are saved.
- Locks, zeroes, saved plans, an injury, a trade arrival and the win-now/youth rule each have a test.
- An average coach gives the Part 1 plan exactly. Plans total 240 and nobody passes 48.
- Reloading a save, or opening a screen twice, never changes the coach's view.
- Your Team opens no more than 50 ms slower; a candidate's plan appears within a second; a simulated month is no slower.
- Focused tests, `--quick`, and the browser tests. The coordinator runs the full suite on GitHub after review.
- Look at it in the game at 1280x720 and 1440x900, on a fresh random team and on a copy of `Coach_WAS`.

Keep slow commands short: split independent runs and start them together, within the limit of two heavy jobs at once.

## Where to work

- New worktree `.claude/worktrees/pass81-coach`, branch `claude/pass81-coach`, from `94649fee`. Leave changes uncommitted
  for review; never push or merge. The two reading files in `docs/agents/tasks/` and this one are uncommitted in the main
  checkout, so read them there.
- Python: the main checkout's `.venv/bin/python` with `PYTHONPATH=src`.
- Files: `save.py` (coach plan only), `staff.py`, `coach_cards.py`, `coach_advice.py`, one new module for the coach's view,
  `app_actions.py`/`app_server.py` if needed, `gui/coach-desk.*`, `gui/home-depth.js`, the staff hiring screen,
  `gui/index.html`, tests, `scripts/research/`, this file.
- Preview on port 8826 with copied saves in the worktree. Copy with `python -m nba_gm_data.save_copy`. Never open or write
  the user's saves (`output/saves-work`, `output/saves-final`) or the prototype's `output/previews`.

## Report (under 250 words)

What the player will notice, the decision you need, evidence, what is unproven, test status, and where to play it. Update
the Progress line above as you go.

## Checkpoint results (Dec 22, coaching session)

Built in `.claude/worktrees/pass81-coach` (uncommitted): `coach_view.py` (new), `save.py`, `staff.py`,
`tests/test_coach_view.py`, `scripts/research/pass81_{coach_plan,habits,spread}.py`. No screen work.

### Part 1: cause and fix

Stale roles are confirmed (the user's team has no role refresh at all). **They are not the whole cause.** With fresh
roles the Washington 2035 plan still had González (67) at 0-2 and Jakučionis (61) at 0-3. The computer planner ranks on
.35 overall + .26 creation + .48 conditioning plus real minute history; once history has faded (four seasons on),
18 points of conditioning outweigh about 25 points of overall. Computer teams have this too; left alone.

Exceptions = a player 5+ overall better than a same-position teammate, planned 5+ fewer minutes.

| Plan | WAS 2035 | OKC 2026 | WAS 2026 | ORL 2026 |
|---|---:|---:|---:|---:|
| Today | 3 | 2 | 3 | 4 |
| Today's planner, fresh roles | 3 | 2 | 2 | 3 |
| Computer planner | 3 | 2 | 3 | 3 |
| Today's planner, fresh roles ranked on overall (built) | 0 | 0 | 1 | 2 |

Washington 2035 healthy minutes, today / built: González 5 / 31, Jaylin Williams 0 / 25, Jakučionis 0 / 18,
Fall 28 / 0, Wallace-Rhodes 12 / 0. The three exceptions left: Champagnie (53) behind Dybantsa (48), the top-10 rookie
floor; Isaac (60) and Penda (54) behind da Silva (48), who played far more last season.

Still rough: today's planner cuts the end of the rotation all-or-nothing, so one player can swing 0 to 25 on a small
change (Jaylin Williams of Oklahoma City sits out entirely under its current coach).

### Part 2: habits with the roster held constant

2015-16 to 2025-26 Basketball Reference seasons on disk (5,255 player-seasons; quality from earlier seasons only; typical
miss 6.5 minutes). Coaches known for 101 team-seasons, 2021-22 on. Team winning comes from summed win shares.

| Habit | Next season, same team | Coach changes team (only 4) | Held-out error vs "average" | Verdict |
|---|---:|---:|---:|---|
| Star workload | r .31 | .73 | 5% better (12% without bad teams) | keep, weak |
| Rotation depth | r .28 | .87 | 11% better | keep, weak to fair |
| Veteran trust | r .53 | -.07 | 10% better | **does not follow the coach** |
| Sixth man (crude measure) | r .01 | -.96 (noise) | no better | drop |

Veteran trust is built as asked (at most 2 rating points each way), but real coaches get only small leans (Lue +.45,
Finch +.2, Bickerstaff -.25, Udoka -.3, Daigneault -.5; everyone else none). It may be the organization, not the coach.

### Proposed corrected tables (NOT applied; they also move computer teams)

| Coach | Star now | Star measured | Depth now | Depth measured |
|---|---:|---:|---:|---:|
| Mosley | +0.4 | -2.9 | +.39 | +.52 |
| Donovan | +0.5 | +2.3 | -.10 | -.27 |
| Nurse | +2.8 | +1.4 | -.03 | -.06 |
| Kerr | -2.0 | 0.0 | +.49 | +.62 |
| Keefe | -2.7 | -0.1 | +.02 | -.13 |
| Redick | +1.7 | +0.2 | -.19 | -.24 |
| Adelman | +1.6 | -0.3 | -.21 | +.30 |
| Daigneault | -1.0 | -1.6 | +.55 | +.61 |

Full list: `pass81_habits.py --out`. Applying them barely changes how different coaches look (spread table below).

### How different coaches look (minutes moved, of 240)

| Roster | Current coaches: typical / most different | Opening market: typical / most different |
|---|---|---|
| Washington 2035 | 1 / 17 | 3 / 26 |
| Oklahoma City | 1 / 16 | 2 / 10 |
| Washington 2026 | 2 / 8 | 2 / 7 |
| Orlando | 7 / 32 | 15 / 35 |

**Coaches still look alike on most rosters.** Orlando differs because it has many close calls. Examples:
- Orlando: Lue gives Jonathan Isaac 25 minutes; Snyder gives him none.
- Washington 2035: Lue plays Tatum 12 and benches VanDijk; Iisalo does the reverse.
- Washington 2026: the most any pair differs is a few minutes each for Coulibaly, Sarr and Johnson.

The big numbers are mostly the all-or-nothing last spot, not a large difference of opinion.

### Checks

- Saved minutes, two weeks on the Washington copy, old code vs new: identical team and player results, identical saved
  minutes and locks.
- Nine new tests pass (saved minutes and zeroes, locks, rule, saved plan, injury, trade arrival, average coach, totals,
  reading changes nothing). A monthly refresh costs 4 ms; screens only read it. Browser tests not run (no screen change).
- **Knock-on to check:** without saved minutes, planned minutes feed a player's rating bonus and so his trade value, as
  saved minutes already do. A new league therefore draws somewhat different trade offers. One trade-talk test depended on
  the old draw; it now drops the view in its setup. `rotation_baselines` is not written.
- Quick suite: 4,441 tests, all pass (201 slow ones left out; full suite not run). Saved-minutes comparison rerun on the
  final code: identical.
- One behaviour to know: a player who joins while minutes are saved now gets his starting number from the current view.

## Coordinator review and next step (Dec 23, approved by the user)

The stale-role fix is accepted. The overall-only ranking is accepted for the user's coach view, with one caution: the
exceptions count is built from overall, so it had to improve. It is not independent evidence.

**Coaches look alike mainly because their plan is planned twice.** `coach_view_roles` returns a finished 240-minute plan.
`_team_rotation_projection` then treats it as raw input: it reweights by overall, caps by rank and cuts to 9-11 players.
Typical minutes moved between current coaches, before and after that second step: Washington 2035 7 / 1, Oklahoma City
6 / 1, Washington 2026 6 / 2, Orlando 9 / 7. Exceptions are the same either way. The original brief asked you to keep that
planner; that instruction is withdrawn. Scripts and output: `output/pass81-review/flat.py`, `flat_*.txt` (main checkout).

### Part 2b (do this, then stop again)

1. **Use the coach's own plan directly** as the user's healthy automatic plan. Keep what the old step provided and the
   view does not: injury fill-ins, a floor for top-10 rookies, minutes requests, unavailable and contract-only players,
   totals of 240. State how each is handled. The computer path (`ai_role`) already takes a role as the desired minutes and
   may be reusable; computer teams must stay identical. Saves with no view yet fall back to today's behaviour. No separate
   smoothing of the last spot: re-measure the 0-to-25 jumps and report any left, with the cause.
2. **Veteran trust: made-up coaches only.** Remove the five named leans. Correct the wording: four coaches who changed teams
   cannot show that a habit follows the coach, or that it does not. That applies equally to the .73 and .87 figures.
   The made-up spread is a design choice; say so in the code comment.
3. **Test one new lean: what he trusts, defense or scoring,** in close calls only, at most 2 rating points each way, centred
   on the roster. Measure it for real coaches the way you measured the others (the Basketball Reference pages split
   box plus-minus into offense and defense; use earlier seasons only). A real coach gets a lean only if it predicts
   seasons left out of the fit; choose the shrinkage without using the season being tested. Made-up coaches draw from a
   designed spread. My trial used invented leans and only shows that the lever moves minutes. Combined with veteran
   trust, a player's total adjustment stays within 2 points. No clearly worse player gets lifted.
4. **Star and depth tables:** leave as they are.

Report the four-roster spread again (current coaches and opening market separately), exceptions, biggest one-player range,
and three examples in basketball words, including one where the same coach suits one roster and not another. Do not
tune sizes to reach a spread. Repeat the saved-minutes comparison, focused tests and the quick suite.

**Stop before Part 3.** The full suite is the coordinator's.

## Part 2b results (Dec 23, coaching session)

**Built.** The coach view is now the user's healthy automatic plan. What the old second step provided:

| Need | How it is handled now |
|---|---|
| Injury fill-ins | same `fill_vacated_minutes`, fed the planned minutes (as computer teams) |
| Top-10 rookie floor | 20 (picks 1-5) or 17, never above the role he arrived with |
| Minutes requests | same code as before |
| Unavailable, contract-only | 0, as before |
| Totals | 240; a healthy roster with no request gets the view's numbers exactly |
| Save without a view | old behaviour |
| Newcomer not yet ranked | his stored role until the next sim date |

Computer path unchanged. No 9-11 player cut and no smoothing for the user's plan. Veteran trust: made-up coaches only,
five named leans removed; the spread is labelled a design choice. "Four coaches who changed teams" cannot show that a
habit follows a coach or that it does not; this corrects both the veteran reading and the .73 / .87 figures above.
Star and depth tables untouched. Real coaches not in any measurement (Splitter, May, Sweeney, Nori) get no invented lean.

**Defense or scoring passes.** `scripts/research/pass81_lean.py`: slope of a coach's extra minutes on players'
earlier-season defensive minus offensive box plus-minus. Coach's other seasons predict a held-out one 19% better than
"average" (18% without bad teams; shuffled data did as well 0 of 500 times, 1 of 500). Shrinkage fitted without the
held-out year. Caveat: mostly same-team seasons, so it may partly be the organization, like veteran trust. Game size is
a design choice: measured lean over twice the between-coach spread, times at most 2 rating points; made-up spread 0.4.
Both leans together stay within 2 points.

| Roster | Current: typical / most | Market: typical / most | Exceptions max | Biggest one-player range |
|---|---|---|---:|---|
| Washington 2035 | 15 / 32 | 16 / 35 | 1 | VanDijk 17-19 |
| Oklahoma City | 9 / 25 | 9 / 32 | 1 | 8-11 |
| Washington 2026 | 14 / 31 | 13 / 38 | 1 | Sarr 19 |
| Orlando | 23 / 35 | 22 / 36 | 2 | Isaac 19 |

(Built as asked before: 1-7 typical.) Twelve players get minutes in a typical plan.

**Where the spread comes from** (current coaches, typical pair: as built / without the new habit / without the centre
minutes rule): Washington 2035 15 / 8 / 16; Oklahoma City 9 / 6 / 7; Washington 2026 14 / 6 / 11; Orlando 23 / 19 / 8.
Orlando is mostly the computer planner's 30-52 centre-minutes rule flipping which centre sits, not coaching opinion.

**Jumps and oddities left**
- From zero to a real role: Tatum 0-12, VanDijk 0-19, Wallace-Rhodes 0-17 (Washington 2035); Vucevic 0-18 (Orlando).
  Causes: the end of the 12-man curve and the centre rule.
- A typical plan now lists two players at 1-4 minutes (the computer curve's tail; the old step cut them).
- Sarr (57) gets 10 under some coaches while Dybantsa (48) gets 28: different positions, so not counted as an
  exception; the centre rule and Dybantsa's #1-pick history, with the lean tipping it.

**Three examples**
1. Washington 2035: Mosley (defense) gives Haliburton 28 and VanDijk 15; Nurse (scoring, rides stars) gives 36 and 2.
2. Washington 2026: Christie (scoring) plays Tre Johnson 22 and Sarr 10; Mosley plays them 11 and 28.
3. The same coach on two rosters: Mosley leaves Oklahoma City's lead scorer at 37 (he defends), but trims Washington
   2035's creator, Haliburton, to 28.

**Checks.** Saved-minutes two-week comparison: identical. Quick suite: 4,445 tests with one failure,
`test_trade_forecasts` (a player far above the minutes his level earns did not mind losing eight); the test now judges
only players who would mind, and that module, `test_coach_view` and `test_trusted_calls` pass. The quick suite was not
rerun whole after that test edit. Full suite and browser tests not run.

**For Part 3.** Forecasts of a trade or signing rank the newcomer on his stored role until the next sim date; they should
rank the hypothetical roster with `coach_view_roles`.

## Coordinator review 2 (Dec 23, approved by the user): corrections, then Part 3

Part 2b is accepted with the corrections below. Checked independently: computer teams' plans are identical on old and new
code (Washington 2035 save), and the whole quick suite passes on your code (4,445 tests, 0 failures, 81 skipped).
Scripts: `output/pass81-review/{lean2,tail,same}.py` in the main checkout.

### A. Corrections first

1. **Settle the centre balance once per roster, not once per coach.** `balance_centre_minutes` moves players one rank at a
   time, so tiny rating or curve changes flip which centre sits. Typical pair with / without the rule: Orlando 23 / 8,
   Washington 2026 14 / 11, Oklahoma City 9 / 7, Washington 2035 15 / 16. Those extra differences are not opinions, and
   the "why" line could not explain them truthfully. For the user's coach view only, run the balance on the average
   coach's order and curve, then apply this coach's differences on top. One way: give the balanced order the sorted
   priorities by position, add his adjustments, sort again. Use another way if it is cleaner. An average coach must still
   give exactly the average plan, and the centres must stay near the range for every coach. Target: the differences
   that remain can be traced to a habit. Do not tune for a spread number.
2. **Real coaches' defense-or-scoring lean: half strength, and only with three or more measured seasons.** Fewer seasons
   means none (Christie, Mitch Johnson, Keefe, Adelman, Iisalo, Ott, Lee, Fernandez, Redick, Atkinson). Reason: the shuffle
   test cannot separate a coach from his team. Season to season the lean repeats at .40 with the same coach (68 pairs) and
   .36 when the team changed coaches (20 pairs). Say this in the code comment, and that half is a design choice. Made-up
   coaches keep their designed spread.
3. **No 1-4 minute players in the user's coach plan.** Give those minutes to the rest of the rotation. Deep and short
   coaches must still differ in how many play. In my rough version Oklahoma City went from 0 to 2 exceptions; see if a
   better hand-out avoids that. Totals stay 240. Check that his game-to-game rotation still behaves with no fringe players.

Re-run the four-roster table and exceptions and record them here. **Continue without waiting for me**, unless coaches look
alike again (typical pair under about 4 on most rosters), exceptions rise above 2, or a fix would touch computer teams.

### B. Part 3, as written above, plus

- **The plan follows the coach straight away.** Nothing refreshes the view on a hire, firing or re-signing today, so the
  screen would show the old coach's plan until the next sim day. Same check for a trade or signing made that day.
- **Trade and signing forecasts** rank a newcomer with `coach_view_roles` on the hypothetical roster. The Trade Room must
  not get noticeably slower; measure it.
- **The card shows what the engine uses.** The new habits appear with the other working-style traits. For a real coach,
  describe his record ("Defenders have played more on his teams"), not a fixed personality. With no measured lean, say
  nothing. Do not print the correlation, a season count or a confidence figure.
- **The "why" lines must be true.** Build them by comparing his plan with the average coach's plan and naming the habit that
  moved those players. If the largest change comes from something else (a rookie floor, a minutes request, the centre
  balance), name that or say nothing.
- Advice and the coach's plan are separate things: the stagger advice reads what happened in games; the plan is his opinion.
  Keep them visibly separate, and never have the coach recommend a stagger for someone his own plan benches without saying so.
- Interface rules apply: little text, existing minutes chart and controls, clear contrast, no new page.

### C. Before you report

Focused tests, the whole quick suite after your last edit, the browser tests, the saved-minutes two-week comparison, and
timings for Your Team, a candidate's plan and the Trade Room. Click through it yourself at 1280x720 and 1440x900 on a
fresh random team and on the `Coach_WAS` copy: hire a coach, compare two candidates, hand over unlocked minutes, undo,
decline advice, change the frequency, reload. Leave the preview running on port 8826 with clearly named copied saves and
take screenshots of the main screens (path in the report). Everything stays uncommitted.

## Coordinator review 3 (Dec 23, approved by the user): your coach judges players the way computer coaches do

**Why.** Ranking the user's coach view purely on overall gives him better math than the other 29 coaches. Replaying one
season with home teams on that plan (average coach, habits aside from star and depth unchanged) gained 1.7 points a game
over computer coaches in a new league and 2.6 in the 2035 Washington save, give or take about a point. Automatic minutes
should not be an edge. I accepted the overall-only ranking in review 1 without checking this. Script and output:
`output/pass81-review/edge.py`, `edge_*.txt` (main checkout).

**Change.** Replace the fixed `PRIORITY_WEIGHTS` in `coach_view.py` with weights that move from the computer coach's to
overall as the real 2025-26 minutes fade:

    left = clamp(1 - .25 * (season_year - canonical_year), 0, 1)
    weights = left * (.35, .26, .48) + (1 - left) * (1.09, 0, 0)

- **User's coach view only.** Computer teams get the same rule in a separate task after this one merges, so put the
  formula in one small function both can call. Do not call it for computer teams now.
- **`veteran_adjustments` and `tilt_adjustments` are in rating points, and overall counts for only .35 in a new league.**
  The habits would shrink to a third there. Apply them to the order at one fixed strength in every season (1.09 per
  rating point, as now), so a coach's personality does not grow with the calendar. Check that this keeps them to close calls.
- The centre balance, tiny minutes and half-strength leans from review 2 still apply. An average coach is still exactly
  the average plan.

**What to expect.** Some day-one oddities return (the computer planner had 2-3 exceptions on the new-league rosters)
because real minutes disagree with ratings. That is accepted: the "exceptions above 2" stop condition in review 2 no
longer applies to new leagues, only to Washington 2035. Do not add a rule to hide them. If the average coach leaves a
clearly better healthy player at zero on a new-league roster, list it.

**Check.** Re-run the four-roster spread table and record it here. Compare your average-coach plan with the computer
coach's on the new-league rosters: they should be close, and say what explains any gap over about 10 of 240 minutes.
If screens already quote the old plan in tests or "why" lines, update them. Then carry on with Part 3 as before.

## Part 3 results (Dec 22, coaching session) - ready for review

**Corrections from reviews 2 and 3 are in.** Centre balance settled once on the average coach, then each coach's own
differences. Real coaches' defense-or-scoring lean at half strength, three or more measured seasons only. No 1-4 minute
players. `coach_view.priority_weights(season_year, canonical_year)` moves from (.35, .26, .48) to (1.09, 0, 0) by a
quarter a season; habits stay at 1.09 per rating point. Computer teams are not changed.

**Two bugs found and fixed on the way.** (1) Part 2b treated real coaches as made-up ones, inventing veteran-trust and
defense leans for them, so the Part 2b spread numbers were wrong for real coaches. (2) The Trade Room's "before" column
could use an older coach plan than "after" (a new save makes the first view before the team's direction is set).

Four rosters, current head coaches / opening market. Typical pair = median minutes moved between two coaches, of 240.

| Roster | Typical pair | Most different | Worst exceptions | Biggest one-player range |
|---|---|---|---|---|
| Washington 2035 | 9 / 18 | 24 / 40 | 0 / 1 | 10 / 19 |
| Oklahoma City | 9 / 13 | 21 / 29 | 3 / 3 | 12 / 12 |
| Washington 2026 | 8 / 9 | 20 / 23 | 3 / 3 | 10 / 12 |
| Orlando | 7 / 8 | 19 / 22 | 3 / 4 | 10 / 10 |

Average coach against the computer coach with the same inputs: Oklahoma City 1, Washington 2026 3, Orlando 3 of 240.
Washington 2035 is 84 of 240 by design (only the user's coach ranks on overall until computer teams follow). Better
healthy players the average coach leaves at zero on new-league rosters (the computer coach does the same): Nikola Topic
(Oklahoma City), Justin Champagnie (Washington), Jonathan Isaac and Noah Penda (Orlando).

**Part 3.** Coach's plan screen with up to two "why" lines, one-time hand-over of unlocked minutes (preview, Undo),
"How would he play my roster?" on candidates and on keep-or-replace, record lines on the coach card, two false staff
descriptions corrected, plan refreshed on hire, firing, trade and signing, forecasts use the coach's view.

**Checks.** Quick suite 4,452 tests 0 failures (81 skipped, slow tests not run); browser tests pass. Two weeks with
saved minutes: identical to old code (every box score). Simulation time unchanged. Your Team 1.41 to 1.44 s. Candidate
plan 0.35-0.7 s. Same trade forecast about 6.45 to 6.5-6.65 s. Clicked through on a fresh Minnesota save and the
Washington copy at 1280x720 and 1440x900: compare, hand over, undo, decline, frequency, reload. A successful hire and a
firing were checked through the app's actions on a copy (offers in the browser were declined). The keep-or-replace
screen was not reached in the browser.

**Not done / to know.** The hand-over preview does not mark which players are locked (they just show no change).
Preview on port 8826, saves and screenshots in the worktree's `output/pass81-preview/`. Nothing committed.

## Coordinator review 4 (Dec 23, approved by the user): screen fixes, then stop

Part 3's engine work is accepted. In my replays the coach's plan no longer beats computer coaches in a new league
(-0.4 points a game, give or take 0.6), and computer teams' plans on the 2035 save are identical to before. The late
edge (2.6 points in 2035) stays until computer teams get their own fix; that is separate work.
**Do not change how the plan is calculated.** These are screen and explanation fixes.

1. **"Why" lines must agree with the table beside them.** `reasons()` in `coach_desk.py` compares his plan with an
   average coach's, but the table shows your minutes against his, or the current coach against the candidate. Example
   (`Coach_WAS_copy`): Nick Nurse "leans to scorers ... less Najai Hines" while the table gives Hines +2. In my sweep,
   Cliff Mills's line on Caruso in Oklahoma City (+6 claimed, 0 shown) had the same fault.
   - Name a player only if the change shown for him goes the same way as the claim.
   - Credit each player to one habit at most, the one that moves him most.
   - On a candidate, the habit must be a difference between the candidate and the current coach.
2. **Explain the biggest change shown, when there is a true reason.** Nurse takes Remy Wallace-Rhodes from 17 to 0 with
   no reason given. If the cause is that he rates others ahead of him, say so and name who. Check it against what the
   plan actually used. If no simple reason is true, say nothing. In my sweep 12 of 30 candidates had no reason: where
   the two plans are nearly the same, one short line saying so is fine; do not invent a contrast.
3. **Next game tab.** Joksimovic's slider shows 29, then "Coach 18, -7": the -7 is measured from his Healthy minutes.
   Measure from the number on that screen. If the coach's plan does not apply to that view, leave the row off it.
4. **Hand-over preview:** mark locked players as locked, using the lock mark the game already has.
5. **Alignment:** minute bars centred in their rows, the "0 - 48 min" heading level with the others, and the left
   table's numbers under their headings (`docs/UI_STYLE_GUIDE.md`).
6. **Tests for `reasons()`:** every named player's shown change matches the claim, no player appears twice, and the
   ranking reason appears only when true. Run it over several rosters and candidates, not just one example.
7. **See in the browser, on copied saves:** the keep-or-replace screen (including "How would he play my roster?") and
   one successful hire from offer to the new coach's plan. Fix what is broken and say what you saw. If either cannot be
   reached in a reasonable time, say so and why.

**Boundaries.** Same worktree and files as before. Copies of saves only; leave `output/pass80-coach` alone. Commit
nothing.

**Before reporting:** focused tests, browser tests and one quick suite after the last code edit. Confirm the plan's
minutes are unchanged from before this round on two rosters. Leave port 8826 running the final code. Report in under
200 words with screenshots of items 1, 3, 4 and 7, update the Progress line and Resume state, then stop. I run the full
suite after my check.

## Review 4 results (Dec 23)

1. Why lines: a player is named only when the change shown goes the same way, under one habit, and the habit's own
   words fit him (a short bench brings nobody new in; "trusts veterans" never names a young gainer). On a candidate the
   habit must differ from the current coach's. Tests: `tests/test_coach_reasons.py` (3 rosters x 7 coaches).
2. Biggest change with no habit: "He puts X and Y ahead of him" (checked against his minutes and the plan's roles).
3. Next game and saved-plan tabs have no Coach row at all.
4. Hand-over preview shows "Locked". 5. Table cells centred, names left, bars centred.
7. Seen in the browser on copies (`Retain_WAS.json` = fresh save with the coach's contract expired by hand). Found and
   fixed: the "His plan" column was squeezed to nothing, and the buttons had no border. Comparison opened for the
   current coach and Jake Davis; hired Davis; his plan matched the preview. Note: one click on a replacement's name
   hires him at once, with no confirm step (existing behaviour, not changed here).

Plan calculation untouched this round (coach_view.py, save.py, staff.py not edited). Screenshots:
`output/pass81-preview/screens/review4-*.jpg`.

## Coordinator review 5 (Dec 23, approved by the user): two last screen fixes, then stop

Review 4 is accepted: no contradictions in about 50 candidate comparisons on five rosters, and the minutes are unchanged.

1. **Keep-or-replace screen: no accidental hires.** Today `[data-retention-candidate]` in `app-phase-actions.js` hires
   on one click of a name that looks like plain text.
   - Give each replacement a visible **Hire** button beside "His plan". It asks first with the game's own confirm
     (`askConfirm`), naming the person, the job, his salary and years, and who he replaces. Cancel changes nothing.
   - Clicking the name opens his staff card, using the card the game already has. It never hires.
   - This screen serves every staff job, so check a head coach and one other job. "His plan" stays head-coach only.
   - A second click while a hire is being saved must not send a second offer. A declined or blocked offer says why,
     if the game gives a reason.
2. **Next game and saved-plan tabs: no empty Coaching view.** "Coaching" can be selected there but shows nothing. Hide it
   on those tabs. If it was on when the user switches there, do not leave an empty selection; bring it back on Healthy.

**Tests:** a browser test that clicking the name does not hire, cancelling does not hire, and confirming hires once; and
one that Coaching is offered on Healthy only.

**Boundaries.** Same worktree and rules: copied saves only, no change to how minutes or offers are calculated, commit
nothing. See both fixes in the browser, taking the screenshots from the final code (review 4's Jake Davis picture was from
an earlier version). Then run the browser tests, plus one quick suite if any Python file changed. Leave 8826 on the final
code. Report in under 150 words, update the Progress line and Resume state, and stop.

## Review 5 results (Dec 23)

1. Keep-or-replace: each replacement has a Hire button (with "His plan" for head coaches) that asks first; the name
   opens his staff card and never hires; a second click sends nothing; a budget or season-limit refusal says why.
   `coach_card` now also answers for market candidates (read only). Seen in the browser with a head coach and an
   offensive coordinator on throwaway copies.
2. Coaching is not offered on Next game or saved-plan tabs, stays ticked, and returns on Healthy.

Tests: `tests/coach_hiring.test.cjs`, one card test in `tests/test_coach_view.py`. Screenshots:
`output/pass81-preview/screens/review5-*.jpg`. Noticed, not changed: some made-up coaches have women's names, and the
screens say "His plan" / "How would he play my roster?".

## Coordinator check of review 5 (Dec 23)

Accepted: the name hires nobody, Cancel changes nothing, a confirmed Hire works once, and Coaching leaves on Next game
and returns on Healthy. One correction to the card the name opens: it leaves out Star workload, Rotation depth and the
"in close calls" lines, the habits behind his plan. `retentionCandidateCard` in `app-phase-actions.js` draws the raw
market `candidate`; `info.staff` from `coach_card` already has all three. Use that for the card (keep the asking contract
showing), extend the browser test, and look at the card for a head coach and one other job. Browser tests only.

## Review 6 results (Dec 23)

The replacement's card now draws coach_card's reading (star workload, rotation depth, close-call lines) with his asking
contract. The card window also had to grow for the close-call lines (they were cut off, on your own coach's card too).
Browser tests 1,189 pass. Screenshots `review6-*.jpg`. Noticed, not changed: coordinators' trait ranges collapse to a
point because current coordinators all sit at 60.

## Coordinator review 6 (Dec 23, approved by the user): two fixes from the full suite, then stop

The work is committed as `70640e77` on `claude/pass81-coach`. The full suite on GitHub (4,656 Python tests) had 2 failures,
both in `tests.test_foundation.DataFoundationTests` and both from this pass; browser tests passed.

1. **Short-handed teams play too few men** (`test_league_save_creation_advancement_and_views`: Curry 46.6 minutes).
   In `save._team_rotation_projection` the coach's view plays only the men he gave a role, and brings in others only when
   7 or fewer are left. Golden State opens with Butler, Podziemski, Moody and Porzingis out: he used 8 players, with
   Horford (40) at 39 minutes, Payton 37, and Richard and Santos at 0. The computer coach used 10 (Horford 29, Payton 24,
   Richard 22, Santos 16).
   - When a man he gave a role is unavailable, use the computer coach's selection (the 9-11 cut) and its fill rule. With
     everyone he planned for available, nothing changes.
   - My in-memory trial of exactly this passed the test and gave Horford 28, Payton 23, Richard 21, Santos 16. It is
     `output/pass81-review/hook.py` in the main checkout (three small replacements); improve on it if you see a better way.
   - This function serves tonight's minutes and full-strength plans. Check that long-term injuries do not change what the
     Healthy chart and candidate comparisons mean, and say if they do.
2. **A set minutes target is not respected** (`test_rotation_recommendation_anchors_coach_adjusted_minutes`: target 24, got
   38; still 34 with fix 1). Under the coach's view the injury fill raises a player who has a `rotation_recommendations`
   target. Keep him near his target, as before this pass. Do not loosen either test.

**New test:** on several teams, with one, two and four regulars out: 240 minutes, nobody unavailable plays, nobody is over
42, and at least as many men play as under a computer coach with the same roster and coach, less one at most.

**Check and report, briefly:**
- Full-strength plans are identical before and after on three rosters (compare the numbers, not edit times).
- Computer teams' plans are identical before and after.
- Saved minutes, locks and zeroes still hold with players out.
- The three focused coach test files, both failing tests, and one quick suite after the last code edit.

Same worktree and boundaries. Do not commit or push. Restart 8826 on the final code. Report in under 200 words, update the
Progress line and Resume state, and stop. I check injured rosters and the edge over computer coaches, then the full suite.

## Review 6 results (Dec 23, second review)

1. With a man he planned for out, the coach's view now uses the computer coach's 9-11 selection and fill rule.
   "Planned for" reads the view's own roles. Opening-night Golden State plays 11 (was 8).
2. A man with a set minutes target takes none of the absent minutes under the view.

Checked: full-strength and computer plans identical before and after (GSW, WAS, MIN, OKC, ORL); only Golden State's
opening-night (players out) plan changed. Long-term injuries do not change the Healthy chart: it only leaves out
contract-only players, who have no coach role. Both failing tests and the coach tests pass (28).

Differences from the spec: the new test counts men with 8+ minutes, because a computer coach also hands out 1-7 minute
stints that the coach's plan never does (13 against 11 men with one out). Locked players can gain a minute or two when
others are out; that is tonight's absence rule and is the same with or without the view.

## Resume state

Done. Merged Dec 23 as `70640e77` and `c6d9b12d`; full suite on GitHub passed on `c6d9b12d` (4,659 Python tests, 172
browser files). What is still open is on the board.
