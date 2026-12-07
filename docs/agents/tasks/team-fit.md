# TEAM-FIT: does this player fit our team?

Progress: 2/2 - all steps merged to main (2026-12-06; full suite 3,587, 0 failures)

Owner: Claude (side session, branch `claude/interesting-leakey-1cc19d`). Started 2026-11-30.

## Objective

Make the AI's "does this player fit our team" score reflect basketball fit, not mainly the player's age against the
team's window label. Then check the window label itself for teams with injured regulars. Case: Jimmy Butler's fit with
Golden State was 19 out of 100 in a new seed-7 save.

Boundaries: `transactions.team_fit_for_player` (and a new helper beside it), the one line in
`contract_ai.signing_fit_score` that calls it, `tests/test_team_fit.py`, this file, the board row. Not touched: the
free-agency bidding and acceptance code in `play.py`, contract pricing in `contract_ai.py` (another session owns it),
the window labels in `team_planning.py` (a design below, waiting for approval). Ratings unchanged.

## TL;DR

- **Fixed now:** the fit reads all the skills a team says it needs (rim pressure, rim protection, rebounding, passing,
  perimeter defense), not just shooting. A team only "on the rise" no longer charges a 30+ player for his age twice.
  Butler's Golden State fit goes from 19 to 55.
- **Still mostly age:** age against the team's label is still about half of what moves the fit (55% before, 49% now).
  A design that replaces those rules with one "years of useful play against the team's window" check is below.
- **Golden State's label is wrong, but not because of injuries.** It reads "on the rise" because two 23-24-year-old
  role players (Podziemski, Moody) only just pass a "young core" line. Fixing it is a design question: the obvious
  alternative label, "past its peak", would have Golden State shop an aging core player (Curry).
- **Design v2** (after the user's direction): projected windows instead of hard lines, a separate strategy for falling
  teams (rebuild, retool or push back into contention), franchise icons the owner won't move, and two fits: basketball
  (no age) and timeline.

## Findings (new 2026 save, seed 7, opening day 2026-10-20, user team Miami)

### 1. How the fit is built

Two layers:

- `team_fit_for_player` (used by trades as it is, and by signings x4). For Butler and Golden State it was -7.4:
  -4 for being 30+ on a team labelled "developing", another -6 for being 30+ *and* a big asset on that team, +2.6
  because Golden State needs wings, 0 for court fit.
- `signing_fit_score` = 50 + 4 x the above + its own terms: +8 wing need again, -4 for 31+ on a team "entering" its
  window (-16 on a rebuilding one; this softening was already there), -5 because Golden State pays the tax. Result 19.4.

Butler's own readings (the sim's player features, the same scale the team needs are built from): rim pressure 93,
perimeter defense events 79, passing 71, offensive rebounding 66, rim protection 42, spacing 22. Golden State's team
readings: rim pressure 49.5, offensive rebounding 48.5, rim protection 52.6 (all below the 56 "need" line), creation
83 (a surplus). So by the game's own numbers Butler supplies exactly what Golden State lacks, and the fit ignored it.

### 2. What moves the fit, league-wide

Every computer team against every player valued 40+ on another team (18,888 pairs). Share of the total size of all
signing-fit adjustments:

| Part | Before | After the fixes |
|---|---|---|
| Age against the team's label (30+ on a young team, 25-or-under on a young team, ...) | **54.6%** | **48.6%** |
| Basketball skill needs | 9.0% | 18.4% |
| Money (tax team, cap room) | 13.3% | 12.0% |
| Position depth (needs a wing, too many guards) | 13.1% | 11.9% |
| Contender label (good playoff player for a contender) | 8.3% | 7.5% |
| Court fit (shot-zone map) | 1.7% | 1.5% |

The court-fit term fires for every pair but is almost always near zero: it reads only three-point gravity and rim
defense, and only when the team is short of those.

### 3. How often teams' listed needs were read

| Need | Teams listing it | Read before | Read now |
|---|---|---|---|
| wing depth | 23 | yes | yes |
| shooting | 20 | yes | yes |
| youth and picks | 20 | yes | yes |
| rebounding | 20 | **no** | yes |
| rim protection | 19 | **no** | yes |
| rim pressure | 10 | **no** | yes |
| guard depth | 6 | yes | yes |
| playoff rotation | 4 | yes | yes |
| passing | 3 | **no** | yes |
| perimeter defense | 3 | **no** | yes |
| big depth | 3 | yes | yes |

Before: 76 of 131 listed needs were read, and only 20 of the 75 *skill* needs (shooting alone). Now all of them.

### 4. Golden State's window label

Golden State is labelled "entering" (old label "developing", shown as "on the rise"). Its numbers: 6th-strongest
roster (70.4), 5.9 behind Oklahoma City (a contender label needs 4.5 or less), trend -2.4 (falling: Curry 38,
Butler 37, Porziņģis 31 in its top five).

**Injuries are not the cause.** Team strength is read from a healthy roster (injured players included at normal
minutes), and the trend counts injured players too (Porziņģis, Butler, Podziemski and Moody are all in it). Strength
and trend are what you would expect.

**The cause** is the "young core" rule (`team_planning._classify_window`), which runs before the "past its peak"
check: a top-12 team with two players 28 or younger near the top tenth of the league, one of them 27 or younger at
63.4 or better, is "entering" its window. Podziemski (23, 63.9) and Moody (24, 63.8) pass by half a point, although
they are Golden State's 4th and 5th best players. Boston is "entering" the same way, through Neemias Queta (27, 65.7,
its 6th best).

What the label does to Golden State today: its signings charge older players for age; its trade block lists Draymond
Green, Al Horford, Gary Payton II and Georges Niang as "older than the team's timeline" (listening only) and
Porziņģis lower; its tax budget is $10M (a contender's is $30M).

A tighter rule (the young player must be one of the team's three best) changes exactly two teams, Golden State and
Boston, both to "exiting" ("past its peak"). That is not safe to ship alone: a team past its peak picks an aging core
player to shop (`retool_candidate_id`), keeps only $4M of tax room, and stops chasing older players in the trade
market. For Golden State that could mean shopping Curry. See design part A.

## What changed (in this branch)

1. **The fit reads the team's skill needs.** `transactions.need_skill_fit`: for each listed need among rim pressure,
   rim protection, perimeter defense, passing and rebounding, the player earns up to 2.5 points, scaled from his reading
   of that skill: nothing at 62 or below, full credit at 82 (about the top tenth of rotation players). At most 6 in all.
   A player who lacks the skill is not marked down. Signings count it x4 like the rest of the fit. Shooting and
   creation keep their existing terms.
2. **No double age charge for a team entering its window.** The extra -6 for a 30+ big asset now applies only to
   rebuilding teams; an entering team keeps the single -4 (and signings keep their existing -4 for 31+).
3. `signing_fit_score` passes the league to the fit so (1) works there; court fit is still added once, at its own cap.

### Effects

- Butler's signing fit: Golden State 19.4 -> 55.4, Lakers 1 -> 27, Knicks 63 -> 75, Minnesota 21 -> 47,
  Detroit 26 -> 50, Houston 85 -> 85.
- **Trades:** the fit is added straight onto a player's trade value for the team receiving him. It changed for 41% of
  team-player pairs, by +0.9 on average, at most +11.6 (on the 0-100 player value scale). Butler's trade value:
  to Golden State (his own team) 61.5 -> 72.2, Minnesota 50.5 -> 56.6, Detroit 48.9 -> 54.3, Knicks 49.8 -> 52.3,
  Lakers 32.3 -> 36.6, Houston 55.2 -> 55.2.
- **Signings:** signing fit changed for 37% of pairs (+3.2 on average; it never goes down).
- **One simulated month** (Oct 20 to Nov 20, same seed): the same 17 extensions; the two trades differ (Zubac for
  Nurkić no longer happens; Dallas sends the injured Dereck Lively II to Houston for Steven Adams and Houston's right
  to the better of two 2027 first-round picks). Results change from here on, as expected for a front-office change.
- **Speed:** about 19,000 extra skill readings a month, each a lookup in an existing memo: 31.2 s against 32.8 s
  processor time for the month (noise).
- **Scorecards:** both (the betting-odds test and the real-stat targets) simulate games on fixed rosters with no
  front-office activity, and the game engine is unchanged, so neither can move. Not rerun.

## Step 1 built: franchise icons stay (user: "Yes, icons first", 2026-11-30)

A computer team does not trade its franchise icon unless he asks out.

- **Who:** the game's existing icon (10+ seasons with the team, or 8 as its star, or a homegrown star with 7) who has
  also been a star there (an 18-points-a-game season). In the seed-7 save: Curry, Jokić, Murray, Embiid, Tatum,
  Booker, Lillard, Vučević (Bam Adebayo too, but Miami is the user's team). Not protected: Dwight Powell (an icon on
  twelve Dallas seasons as a backup) and Draymond Green (fourteen seasons, never an 18-point scorer): both can still
  be traded, at the usual price.
- **Asking out:** a trade demand this season (the game's existing demand, which states its reason in the news) lifts
  the protection for that player; his team then treats him like any other core player. The demand rule itself is
  unchanged (it lives in the AI extension code another session owns).
- **How:** icons count as "promised core" (`team_planning.core_commitment`), which trade searches, counter-offers and
  trade blocks already skip. On top of that the trade evaluation refuses any return for one, overpay included, with
  the reason "Stephen Curry is the franchise's icon; the owner will not trade him unless he asks out." The plan's
  retool pick (the aging core player a falling team marks to move) skips icons. The user's own icons are the user's
  call.
- **Checked on the seed-7 save:** Miami's offers for Curry and Jokić are refused with that reason; an offer for Draymond
  Green is judged as usual; with a trade demand on record Curry falls back to the ordinary core rule. With Golden State
  forced to "exiting" and its first-year promise expired, the retool pick was Curry before and is Butler now.
- **Cost:** the icon lookup is remembered per player, team and season (about 9 ms for the whole league the first time).
  A simulated month: 30.6 s processor time (31.2 s before). Focused tests (trade, contract, free agency, extension,
  team plan, AI, multi-team, later-season and retired-player modules): 594 pass, one skipped. Full suite not run.
  13 tests in `tests/test_team_fit.py` (5 new for icons).

## Step 2 built (read-only): projected strength by season (user: "Yes, projections next", 2026-11-30)

`src/nba_gm_data/window_projection.py`; table: `PYTHONPATH=src python scripts/window_projection_table.py SAVE [--markdown] [--team GSW]`.
Nothing in the game reads it yet. The label, the importance tiers and the strategy will, once the user has judged it.

**How a season is projected** (every number measured from the game's own ten hands-off seasons, run
`ten-season-1129`, so the projection agrees with how players grow, fade, re-sign and get drafted in this game):

- **Players:** this season's on-court value, moved each year by the average change for his age: +3.3 at 19, +1.0 at
  22, about 0 from 25 to 29, then -0.7 at 30, -1.4 at 31, -2.1 at 33, -3.5 at 35 (4,400 player-seasons). At 22-23
  development upside adds a little. Players the contract model expects to retire drop out.
- **Who is still there:** under contract counts in full. After his contract ends, a player counts at the share of such
  players his team kept in the run: stars about 70% (44% past 34), starters about 30% (60% under 25), role players
  11-29%. The rest of his minutes go to a replacement-level player (the league's typical tenth man).
- **Draft picks:** each first-round pick a team holds becomes a rookie at what that slot was worth in the run (top
  three: 62.6 as a rookie, 67.9 by year four; picks 4-10: 57.8 to 62.0; 11-20: 56.5 to 59.6). The slot comes from the
  original team's projected finish. Protections and swaps are not modelled yet.
- **Strength:** a ten-man minutes ladder plus the best player, fitted on 300 team-seasons of the run (explains 88% of
  the spread). Each team keeps its own offset, so this season equals today's strength exactly. The league average is
  held at today's each season (players who leave one team sign with another; the run's top and spread stayed steady).
- **Contender share:** the share the label already uses, per season; it adds to 100% across the league. A serious
  contender holds at least 1.3 times an average team's share (4.3%).
- **Suggested label from the curve:** contending (serious this season and next, or twice an average team's share
  now); past its peak (a contender this season only, or in the picture and fading); on the rise (a contender later,
  or rising to at least 3%); steady middle (in the picture, flat); rebuilding (out of it). "Steady middle" is a fifth
  word: which of the AI's four labels it maps to is the user's call.

**Backtest** on the ten-season run (projections from its 2026-29 openings against what happened): the projection
picks the future top six better than "every team stays as it is" (19, 19, 18 of 24 found, one, two and three seasons
ahead, against 17, 15, 14), but moves teams too far: only about a third of a projected rise or fall happened (typical
miss 0.86 / 1.42 / 1.64 against 0.80 / 1.18 / 1.55; scaled to a third it would be 0.76 / 1.12 / 1.32). Front offices in
the game make up about two-thirds of a slide with their own moves. Kept unscaled on purpose: the window should be the
team's outlook *with what it has*, since the moves that close the gap are what the window is there to prompt.

**Speed:** 9 ms for the whole league.

**New save, seed 7** (strength, rank, contender share; * = serious contender that season):

| Team | Today | Projected | 2026-27 | 2027-28 | 2028-29 | 2029-30 |
|---|---|---|---|---|---|---|
| OKC | contending | contending | 76.3 #1 23.8%* | 76.7 #1 26.1%* | 76.4 #1 23.4%* | 76.2 #1 23.6%* |
| TOR | contending | contending | 72.6 #2 8.3%* | 72.2 #3 7.3%* | 72.9 #3 8.8%* | 72.1 #3 7.2%* |
| SAS | contending | contending | 72.6 #3 8.2%* | 73.8 #2 11.5%* | 74.6 #2 14.0%* | 74.0 #2 12.6%* |
| CLE | contending | contending | 71.5 #4 6.1%* | 70.7 #4 4.8%* | 70.9 #5 5.0%* | 70.8 #5 5.0%* |
| MIN | on the rise | contending | 70.9 #5 5.1%* | 70.7 #5 4.7%* | 71.2 #4 5.4%* | 69.1 #9 3.0% |
| GSW | on the rise | past its peak | 70.4 #6 4.3%* | 67.6 #16 2.0% | 65.0 #24 0.9% | 63.6 #29 0.6% |
| DET | on the rise | on the rise | 70.0 #7 3.9% | 70.3 #6 4.2% | 70.8 #6 4.7%* | 71.9 #4 6.9%* |
| BOS | on the rise | past its peak | 69.9 #8 3.8% | 69.7 #7 3.5% | 69.0 #8 2.9% | 68.6 #11 2.6% |
| DEN | past its peak | past its peak | 69.7 #9 3.6% | 68.8 #11 2.8% | 67.5 #16 1.9% | 65.4 #24 1.1% |
| PHI | on the rise | past its peak | 69.5 #10 3.4% | 69.5 #8 3.3% | 68.8 #10 2.7% | 65.5 #23 1.1% |
| LAL | on the rise | middle | 69.2 #11 3.1% | 69.3 #9 3.2% | 69.9 #7 3.7% | 69.3 #8 3.2% |
| ORL | on the rise | middle | 69.1 #12 3.1% | 67.7 #15 2.0% | 68.8 #9 2.7% | 68.8 #10 2.9% |
| HOU | past its peak | on the rise | 68.9 #13 2.9% | 68.8 #10 2.8% | 68.8 #11 2.7% | 70.2 #6 4.3% |
| NYK | past its peak | past its peak | 68.5 #14 2.6% | 68.3 #12 2.4% | 67.7 #14 1.9% | 64.8 #26 0.9% |
| POR | past its peak | past its peak | 68.1 #15 2.3% | 68.1 #14 2.3% | 64.9 #25 0.9% | 66.5 #18 1.5% |
| ATL | rebuilding | on the rise | 68.0 #16 2.2% | 68.2 #13 2.3% | 68.2 #13 2.3% | 69.5 #7 3.5% |
| IND | past its peak | middle | 67.1 #17 1.7% | 67.0 #18 1.7% | 65.3 #22 1.0% | 64.7 #27 0.9% |
| MEM | rebuilding | rebuilding | 66.5 #18 1.4% | 67.3 #17 1.8% | 67.6 #15 1.9% | 67.0 #16 1.7% |
| CHA | rebuilding | rebuilding | 66.4 #19 1.4% | 66.7 #19 1.5% | 68.7 #12 2.6% | 67.5 #14 1.9% |
| MIA | past its peak | middle | 65.7 #20 1.1% | 65.4 #23 1.1% | 64.2 #26 0.7% | 62.8 #30 0.5% |
| PHX | rebuilding | rebuilding | 65.4 #21 1.1% | 65.5 #21 1.1% | 65.9 #20 1.2% | 66.4 #20 1.4% |
| NOP | rebuilding | rebuilding | 65.3 #22 1.0% | 66.2 #20 1.3% | 66.6 #17 1.4% | 66.3 #21 1.4% |
| LAC | rebuilding | rebuilding | 64.7 #23 0.9% | 64.5 #25 0.8% | 63.9 #29 0.7% | 67.0 #17 1.7% |
| DAL | rebuilding | rebuilding | 64.7 #24 0.9% | 65.4 #24 1.0% | 66.2 #19 1.3% | 64.5 #28 0.8% |
| UTA | on the rise | rebuilding | 64.6 #25 0.8% | 65.5 #22 1.1% | 66.4 #18 1.4% | 67.4 #15 1.9% |
| MIL | rebuilding | rebuilding | 64.6 #26 0.8% | 64.2 #27 0.7% | 64.2 #28 0.7% | 64.9 #25 0.9% |
| WAS | rebuilding | rebuilding | 63.8 #27 0.7% | 64.0 #28 0.7% | 63.5 #30 0.6% | 66.5 #19 1.4% |
| BKN | rebuilding | rebuilding | 63.2 #28 0.6% | 64.2 #26 0.8% | 64.2 #27 0.7% | 66.2 #22 1.3% |
| CHI | rebuilding | rebuilding | 63.1 #29 0.6% | 64.0 #29 0.7% | 65.6 #21 1.1% | 67.6 #13 2.0% |
| SAC | rebuilding | rebuilding | 62.1 #30 0.4% | 62.8 #30 0.5% | 65.1 #23 0.9% | 67.7 #12 2.0% |

Labels that change: Minnesota on the rise to contending (Edwards and Ball under contract, a contender every season);
Golden State on the rise to past its peak (a contender this season only, 16th next season, 29th by 2029-30); Boston and
Philadelphia on the rise to past its peak; the Lakers and Orlando on the rise to middle; Indiana and Miami past its
peak to middle; Houston and Atlanta to on the rise; Utah on the rise to rebuilding.

**User review of the first table (2026-11-30)** and what changed:

- Indiana read "rebuilding": wrong. Haliburton is healthy and projects elite through 2029-30 (74.7); the engine rates
  the roster 17th today, which with Oklahoma City far ahead is a 1.7% share, under the 2% "in the picture" line. Fix:
  a team with a star to build around (a top-30 player in the league, more likely than not still there this season and
  next) is never "rebuilding". Indiana and Miami now read "middle".
- Miami: not a contender, but trying to become one around two elite players who fit badly together; one or two years
  of retooling, and the players around them must fit unusually well. That is a strategy (layer 2), not a label.
- Utah: rebuilding, but trying to get better: rebuilds are not full tanks now that the lottery no longer rewards them.
  Strategy again (layer 2).
- "Steady middle" renamed "middle": no team wants to stay there (layer 2).
- The other labels look roughly right to the user.

Tests: `tests/test_window_projection.py` (10).

## Step 2b: the game's window labels come from the projection (user: "Yes, switch them", 2026-11-30)

- `team_planning.window_assessments` now labels each team from `window_projection` (starting from its assessed
  strength, roster blended with record) in place of the hard young-core line. "Middle" maps to "entering", the label
  mid-table teams already had. `NBA_GM_OLD_WINDOWS=1` brings back today's rule for comparison runs.
- Kept: the no-flip rule (the previous label stays if it still holds with the team's projected strength moved 1 point
  either way), the record guards after 25 games, and the deep-playoff-run guard.
- **Last push:** a team that is a contender this season only (Golden State) reads "exiting" but is marked
  `last_push`, and its plan does not pick a core player to sell. It is not shopping anyone because of its label.
  What it does instead (buy for this season) is the strategy step.
- **A new seed-7 save** starts with exactly the reviewed labels: Oklahoma City, Toronto, San Antonio, Cleveland,
  Minnesota contending; Golden State (last push), Boston, Denver, Philadelphia, New York, Portland past their peak;
  Detroit, Houston, Atlanta on the rise; Lakers, Orlando, Indiana, Miami middle (read as on the rise); the rest
  rebuilding. An older save keeps a few previous labels where the new one is borderline (the no-flip rule).
- Butler's signing fit with Golden State is now about 75 (no age charge on a team that is not "on the rise").
- **Speed:** a simulated month 33.8 s processor time against 32.7 s on the old rule (the projection is rebuilt with
  every team assessment, about 9 ms each).

## Step 3a built (read-only): importance tiers inside each team (user: "move on to the tiers work", 2026-11-30)

**How it works.** For each player, how much his team's projected strength falls without him, in each of the next
four seasons: the players behind him move up the minutes ladder and a replacement-level player fills the last spot.
So the same player counts for less behind better ones, and the measure already includes who is coming (young players
growing, draft picks). He is counted as if he stays, since the question is what keeping him is worth. The seasons are
weighted by what the team is playing for: a contender counts this season and next, a team past its peak mostly this
season, a team on the rise the next three, a rebuilding team the last two most.

**Tiers** (team strength points; 0.9 is about the league's top 12%):
- **long-term core**: costs the team 0.9+ over its horizon and still 0.9+ in the last two projected seasons, without
  fading below 60% of today's weight;
- **core for now**: 0.9+ now or over the horizon, but fading (Curry, Leonard, Durant, Harden, LeBron);
- **rising piece**: not yet, but 0.9+ by the last seasons (Podziemski and Moody on a falling Golden State);
- **useful piece**: a real part of the rotation (0.15+ over the horizon, or 0.3+ later);
- **replaceable**: the rest (about half of rostered players).

`window_projection.player_importance`, `importance_tier`; `scripts/importance_tiers_table.py SAVE [--markdown]
[--team ABBR] [--all]`. All 30 teams take 0.03 s. Nothing in the game reads the tiers yet.

**New seed-7 save** (players above "replaceable"):

| Team | Label | Tiers |
|---|---|---|
| ATL | on the rise | **long-term core**: Jalen Johnson; **core for now**: Onyeka Okongwu; **useful piece**: Mouhamed Gueye, Dyson Daniels, Nickeil Alexander-Walker, Zuby Ejiofor |
| BKN | rebuilding | **core for now**: Day'Ron Sharpe; **useful piece**: Egor Dëmin, Michael Porter Jr., Josh Minott, Keon Ellis |
| BOS | past its peak | **long-term core**: Jayson Tatum, Derrick White; **core for now**: Paul George; **rising piece**: Mitchell Robinson; **useful piece**: Payton Pritchard, Neemias Queta, Hugo González |
| CHA | rebuilding | **long-term core**: Kon Knueppel, Brandon Miller; **useful piece**: Ryan Kalkbrenner, Naz Reid, Hannes Steinbach, Liam McNeeley |
| CHI | rebuilding | **useful piece**: Caleb Wilson, Jalen Smith, Zach Collins, Josh Giddey, Tre Jones |
| CLE | contending | **long-term core**: Donovan Mitchell, Evan Mobley, Jarrett Allen; **core for now**: James Harden; **useful piece**: Craig Porter Jr., Thomas Bryant, Peyton Watson |
| DAL | rebuilding | **long-term core**: Cooper Flagg, Dereck Lively II; **core for now**: Daniel Gafford, Kyrie Irving; **useful piece**: Santi Aldama, Morez Johnson Jr., Moussa Cisse |
| DEN | past its peak | **long-term core**: Nikola Jokić, Jamal Murray; **core for now**: Aaron Gordon; **useful piece**: Cameron Johnson, Christian Braun |
| DET | on the rise | **long-term core**: Cade Cunningham, Jalen Duren, Ausar Thompson, Paul Reed; **useful piece**: Isaiah Joe, John Collins, Ronald Holland II, Ebuka Okorie |
| GSW | past its peak | **long-term core**: Kristaps Porziņģis; **core for now**: Stephen Curry, Jimmy Butler III; **rising piece**: Brandin Podziemski, Moses Moody; **useful piece**: Gary Payton II |
| HOU | on the rise | **long-term core**: Amen Thompson, Alperen Sengun; **core for now**: Kevin Durant; **useful piece**: Jabari Smith Jr., Reed Sheppard, Tari Eason |
| IND | on the rise | **long-term core**: Tyrese Haliburton; **core for now**: Pascal Siakam; **useful piece**: Ivica Zubac, Obi Toppin, T.J. McConnell, Aaron Nesmith |
| LAC | rebuilding | **long-term core**: Keaton Wagler, Darius Garland; **useful piece**: Isaiah Jackson, Brandon Ingram, Max Strus |
| LAL | on the rise | **long-term core**: Luka Dončić, Austin Reaves, Walker Kessler, Sandro Mamukelashvili; **useful piece**: Quentin Grimes, Collin Sexton |
| MEM | rebuilding | **long-term core**: Cameron Boozer, Zach Edey, Ty Jerome; **useful piece**: Cedric Coward, Cam Spencer, Quinten Post, GG Jackson |
| MIA | on the rise | **long-term core**: Giannis Antetokounmpo, Bam Adebayo; **useful piece**: Andrew Wiggins, Myron Gardner |
| MIL | rebuilding | **long-term core**: Kel'el Ware, Tyler Herro, Ryan Rollins, Kasparas Jakučionis; **useful piece**: Kevin Porter Jr., Myles Turner, Brayden Burries, Jaime Jaquez Jr. |
| MIN | contending | **long-term core**: Anthony Edwards, LaMelo Ball; **core for now**: Rudy Gobert; **rising piece**: Joan Beringer; **useful piece**: Jaden McDaniels, Donte DiVincenzo, Bones Hyland, Jonathan Kuminga, Ayo Dosunmu |
| NOP | rebuilding | **long-term core**: Zion Williamson, Trey Murphy III; **useful piece**: Jeremiah Fears, Derik Queen, Yves Missi, Karlo Matković, Dejounte Murray |
| NYK | past its peak | **long-term core**: Karl-Anthony Towns, Jalen Brunson, OG Anunoby; **core for now**: Mikal Bridges; **useful piece**: Josh Hart, Miles McBride, Jose Alvarado, Andre Drummond |
| OKC | contending | **long-term core**: Shai Gilgeous-Alexander, Chet Holmgren, Jalen Williams, Isaiah Hartenstein; **useful piece**: Jaylin Williams, Alex Caruso, Ajay Mitchell, Thomas Sorber, Cason Wallace |
| ORL | on the rise | **long-term core**: Jalen Suggs, Franz Wagner; **useful piece**: Jonathan Isaac, Goga Bitadze, Wendell Carter Jr., Desmond Bane, Paolo Banchero, Anthony Black |
| PHI | past its peak | **long-term core**: Tyrese Maxey, Joel Embiid, Jaylen Brown, VJ Edgecombe; **core for now**: LeBron James; **useful piece**: Adem Bona, Anfernee Simons, Dean Wade |
| PHX | rebuilding | **long-term core**: Devin Booker; **useful piece**: Collin Gillespie, Khaman Maluach, Mark Williams, Miles Bridges, Ryan Dunn, Jalen Green |
| POR | past its peak | **long-term core**: Donovan Clingan, Ja Morant; **core for now**: Damian Lillard; **useful piece**: Robert Williams III, Deni Avdija, Jrue Holiday, Toumani Camara |
| SAC | rebuilding | **core for now**: Keegan Murray; **useful piece**: Dylan Cardwell, Domantas Sabonis, Darius Acuff Jr. |
| SAS | contending | **long-term core**: Victor Wembanyama, De'Aaron Fox, Dylan Harper, Stephon Castle; **useful piece**: Devin Vassell, Luke Kornet, Carter Bryant |
| TOR | contending | **long-term core**: Scottie Barnes, Immanuel Quickley; **core for now**: Kawhi Leonard; **rising piece**: Collin Murray-Boyles, Allen Graves; **useful piece**: Jakob Poeltl, RJ Barrett, Trayce Jackson-Davis |
| UTA | rebuilding | **long-term core**: Jaren Jackson Jr., Lauri Markkanen; **useful piece**: Darryn Peterson, Kyle Filipowski, Ace Bailey, Jaxson Hayes, Jusuf Nurkić |
| WAS | rebuilding | **core for now**: Anthony Davis; **useful piece**: Alex Sarr, Kyshawn George, Trae Young, Bilal Coulibaly, AJ Dybantsa |

**Placements that come from the AI's player values, not from the tier rule** (ratings first: not changed here):
Porziņģis (on-court value 73.4) ranks above Curry (71.8) at Golden State; Banchero (61.1) is a useful piece behind
Suggs (69.9) and Wagner (67.0); Avdija (63.5) and Trae Young (59.5) are useful pieces; Paul Reed (66.6) and
Mamukelashvili (65.7) are long-term core at Detroit and the Lakers. Positions are not modelled yet (the ladder is
position-blind), so a player can't yet be core because nobody else does his job.

**Next, once the user has judged the table:** the tier decides who a team re-signs and extends and how hard (how
close to his asking price, how many years), and who it will move. The re-signing and extension price code belongs to
the contract-pricing session (STAR-FA-PRICES: `contract_ai.py`, AI extensions in `save.py`), so this task supplies
the tier and that code reads it; the trade side (who a team will move) is in this task's files.

## Step 4c: champion strategy rule removed (user 2026-12-07: "Take it out")

The user: "we don't blanket-wide want teams being called contenders just because they performed well last year, any
list of things could change their condition: major injuries, best players on the team getting very old or even
retiring". Removed the strategy rule that made last season's champion "go for another title" (act as a contender)
whatever its projection. Kept: a new league still records the real 2025-26 champion, so the title promise the user
chose on 2026-11-27 (a champion keeps its core through the next June 30) applies to the Knicks as to any champion. In
a new save the Knicks now choose "push back in patiently" (Towns still has years at his best).

Also fixed: a strategy follows TRADE-USER-FREEDOM's rules (user 2026-12-06) for who can be named for sale or put up
first: not a franchise icon or cornerstone unless he has asked out or this is the rare seeded season his owner would
hear a historic offer (`team_strategy.protected_player`, using `team_planning.franchise_icon_kept`, `asked_out`,
`owner_listens` and `trade_stars.is_cornerstone`). Golden State, now reading "rebuilding" on today's main with Butler
and Porziņģis injured, had said it "would trade Stephen Curry".

## Step 4b built: the strategies drive the trade AI (user: "Wire them in", 2026-12-01)

- **Trade phase.** A computer team past its peak or in the middle now acts on its strategy
  (`transactions.build_team_strategic_states`, `STRATEGY_WIRED`): pushing back in now buys like a contender; pushing
  back in patiently or pushing up acts like a team on the rise; retool and rebuild as before. Contending, rising and
  rebuilding teams are unchanged. The user's team is never changed.
- **Who is up for trade.** A team pushing back in (now or patiently) picks no veteran to sell; a middle team out of
  patience that now retools or rebuilds does; a team that said it would trade an aging or departing star (Washington
  and Anthony Davis) puts him up first, once its promise to its core has run out. Franchise icons stay.
- **Champions keep their core** (user: the Knicks won the 2026 title and kept the team). A new league remembers the
  real 2025-26 champion from `data/research/nba_champions.json` (`team_planning.real_title_outcome`): the Knicks
  start with the title on record, so the existing rules apply as for a simulated title. Their core is promised
  through June 2027, the deep-playoff-run rule reads them as contending, and if they read past its peak or middle
  their strategy is "the reigning champions keep their core and go for another title" (they act as a contender).

**New seed-7 save:** Boston, Denver and Philadelphia move from retooling to building around their star; Golden
State from retooling to contending (its last push); the Knicks read contending.

**Opening day to January 10 (Azure, new seed-7 save):** 9 trades either way, at about the same speed (220 against 226
processor seconds). Different trades: with the strategies, Boston (pushing back in patiently) moves Mitchell Robinson
for a second-round pick and joins a three-team deal with Golden State and Minnesota; Memphis-Portland, Dallas-Boston
and the Lakers-Oklahoma City trades of the old run don't happen.

Tests: quick suite (laptop, two workers), 2,935 tests, all pass (190 slow tests left out; the full suite has not
been run). Two Azure attempts failed for reasons outside the code (one machine ran out of memory; then Azure
timed out starting a machine).

**Not changed here, for the player-value work (user 2026-12-01):** the Knicks rank 14th in team strength (68.5)
because of the AI's player values (Anunoby on-court 65.6, playoff value 56.8; Bridges 62.4); Cleveland ranks 4th
(71.5) and the AI rates Harden's playoff value (68.1) above his regular value (66.1), where the analysts the user
follows don't trust him in the playoffs. The player-value audit session is archived, so this waits for a new value
task.

## Step 4a built (read-only): each front office's strategy (user: "Strategy layer next", 2026-12-01)

`team_strategy.py` chooses what a computer front office does about its window; each team plan stores the strategy,
its reason in plain words and, for a middle team, the season it entered the middle (`team_plans[team]["strategy"]`,
`"strategy_reason"`, `"middle_since"`). Nothing in the AI reads it yet. `scripts/team_strategy_table.py SAVE`.

- **Contending**: contend. **On the rise**: build toward its window.
- **Past its peak**, the front office chooses:
  - push back in now: a contender this season only (a last push), or an aging star with a few good years left and
    an urgent front office;
  - push back in patiently: its best player is a star the tiers say lasts through the projection (Jokić at 31);
  - retool: keeps a younger core (long-term core or rising), or has two or more core-for-now players and a front
    office that won't tear it down;
  - rebuild: none of that.
- **Middle**: pushes up for a while, then leaves the middle. The clock is two seasons, one more for a patient front
  office (patience 65+), one less for an impatient one (35 or less), one more for a young star (27 or under, long-term
  core or rising), one less for a star who may walk (unhappy, contract ending), whom it would rather trade than lose.
  When the clock runs out: keep building around a star in his prime, retool around a younger core, or rebuild.
- **Rebuilding**: develops its young players and tries to improve each year (the game has no rule that loses on
  purpose); a rebuilding team with an aging core-for-now player would trade him for young players and picks.
- Franchise icons stay whatever the strategy. Owners are not in the game yet; the front office's patience and
  urgency stand in for them.

Planned mapping onto the trade AI's phase once wired (`STRATEGY_PHASE`): contend and push back in now act as a
contender; build toward its window, push patiently and push up as a team on the rise; retool as retooling; rebuild as
rebuilding.

Tests: `tests/test_team_strategy.py`; quick suite on Azure, 2,934 tests, all pass (190 slow tests left out; the
full suite has not been run). The frozen plan-refresh reference copy mirrors the new plan fields.

**New seed-7 save:**

| Team | Window | Strategy | Why | Best player | Urgency/patience | Middle seasons left |
|---|---|---|---|---|---|---|
| ATL | on the rise | build toward its window | on the rise: it grows its core and adds selectively | Jalen Johnson (long_term_core) | 52/59 |  |
| BKN | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Day'Ron Sharpe (rising) | 21/75 |  |
| BOS | past its peak | push back in patiently | Jayson Tatum still has years at his best: it upgrades around him without spending the future | Jayson Tatum (long_term_core, star) | 46/49 |  |
| CHA | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Brandon Miller (long_term_core) | 64/60 |  |
| CHI | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Norman Powell (useful) | 24/43 |  |
| CLE | contending | contend | a title contender: it adds to the roster to win now | Donovan Mitchell (long_term_core, star) | 76/42 |  |
| DAL | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Cooper Flagg (long_term_core) | 47/51 |  |
| DEN | past its peak | push back in patiently | Nikola Jokić still has years at his best: it upgrades around him without spending the future | Nikola Jokić (long_term_core, star) | 62/62 |  |
| DET | on the rise | build toward its window | on the rise: it grows its core and adds selectively | Cade Cunningham (long_term_core, star) | 48/78 |  |
| GSW | past its peak | push back in now | a contender this season only: a last push with Stephen Curry | Stephen Curry (core_for_now, star) | 26/45 |  |
| HOU | on the rise | build toward its window | on the rise: it grows its core and adds selectively | Amen Thompson (long_term_core, star) | 35/54 |  |
| IND | middle | push up out of the middle | stuck in the middle: it pushes up for 4 more seasons | Tyrese Haliburton (long_term_core, star) | 27/78 | 4 of 4 |
| LAC | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Keaton Wagler (rising) | 73/83 |  |
| LAL | middle | push up out of the middle | stuck in the middle: it pushes up for 3 more seasons | Luka Dončić (long_term_core, star) | 69/52 | 3 of 3 |
| MEM | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Ty Jerome (long_term_core) | 53/30 |  |
| MIL | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Tyler Herro (useful) | 72/31 |  |
| MIN | contending | contend | a title contender: it adds to the roster to win now | Anthony Edwards (long_term_core, star) | 80/52 |  |
| NOP | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Zion Williamson (long_term_core) | 34/57 |  |
| NYK | past its peak | retool | past its peak, but the front office won't tear it down: it swaps aging pieces for younger ones | Karl-Anthony Towns (core_for_now) | 80/83 |  |
| OKC | contending | contend | a title contender: it adds to the roster to win now | Shai Gilgeous-Alexander (long_term_core, star) | 64/51 |  |
| ORL | middle | push up out of the middle | stuck in the middle: it pushes up for 2 more seasons | Jalen Suggs (long_term_core, star) | 70/22 | 2 of 2 |
| PHI | past its peak | push back in patiently | Joel Embiid still has years at his best: it upgrades around him without spending the future | Joel Embiid (long_term_core, star) | 83/25 |  |
| PHX | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Devin Booker (long_term_core) | 88/54 |  |
| POR | middle | push up out of the middle | stuck in the middle: it pushes up for 3 more seasons | Donovan Clingan (long_term_core, star) | 51/46 | 3 of 3 |
| SAC | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Keegan Murray (useful) | 18/31 |  |
| SAS | contending | contend | a title contender: it adds to the roster to win now | Victor Wembanyama (long_term_core, star) | 74/85 |  |
| TOR | contending | contend | a title contender: it adds to the roster to win now | Kawhi Leonard (core_for_now, star) | 40/55 |  |
| UTA | rebuilding | rebuild | rebuilding: it develops its young players and tries to improve each year | Jaren Jackson Jr. (long_term_core, star) | 68/85 |  |
| WAS | rebuilding | rebuild | rebuilding: it develops its young players and would trade Anthony Davis for young players and picks | Anthony Davis (core_for_now, star) | 64/43 |  |

## Step 3e built: re-signing and extensions read the tiers (user: "Yes, re-signing next", 2026-12-01)

Each team plan now stores every player's tier (`team_plans[team]["importance_tiers"]`), and June re-signing and
extensions read it (`save.py`, `team_importance_tier`; `TIER_RE_SIGNING`). The star, franchise-icon and restricted
free agent rules stay first, with their prices (the contract-pricing work's); the tier changes the rest:

- **June re-signing:** long-term core and rising pieces are kept whenever the payroll plan allows (before: a dice
  roll on minutes, points, record and age unless a star); core for now is kept, except by a rebuilding team once he
  is 31 or older; useful pieces keep the ordinary chance; replaceable players get half of it.
- **Deal length:** core for now at most two years; a long-term core player or rising piece 27 or younger at least
  three.
- **Extensions:** a bonus by tier in place of the flat core bonus (long-term core +12, rising +10, core for now +4,
  useful 0, replaceable -12, on the 0-100 priority), and at most two new years for core-for-now and replaceable
  players.

Without tiers on the plan (`NBA_GM_OLD_WINDOWS=1`) everything is as before.

**Checks (Azure).**
- *One June re-signing pass* (the ten-season run's June 10 2027 league, stepped with the hands-off defaults until
  the market opens): 127 expiring contracts. Kept in June: 6 with tiers against 9 without; the three let go are
  replaceable (Charles Bassey, Sean Pedulla, Davion Mitchell). No core or rising player changed: Podziemski
  (long-term core) and Cason Wallace (rising) became restricted free agents (qualifying offers tendered; their teams
  can match) either way. Egor Dëmin (rising) reached the open market either way: his rookie deal in that run had
  ended early (the league data runs it to 2028-29), and the June keep did not hold; not traced (most likely the
  payroll check). Speed: 107 against 110 processor seconds.
- *Extensions, a new seed-7 save from opening day to January 10:* 22 extensions with tiers against 24 (Daniss
  Jenkins and Jordan Poole, both replaceable, not extended). Six replaceable role players (Clowney, Jaquez, Jarace
  Walker, Keldon Johnson, Dort, Okoro) now sign two new years instead of four or five, at about $1M a year more.
  Speed the same (221.5 against 223.7 processor seconds on the Azure machine).

Not changed: team and player options and qualifying offers (`offseason_decisions.py`) still decide on minutes and
market value, not the tier.

**Tests (Azure):** the trade, team, contract, free-agency, extension, offseason and foundation modules plus the new
`tests/test_tier_re_signing.py`, 2,741 tests, all pass after one fix: `test_context_demand_performance` compares team
plans with a frozen reference copy of the plan refresh (`tests/fixtures/refresh_team_plans_roster_pass.py`), which now
mirrors the tier continuity rule and the stored tiers.

## Step 3d built: the AI's core list comes from the tiers (user: "Yes, wire into core list", 2026-12-01)

A team's core list (`team_plans.core_ids`, which about twenty parts of the trade AI read: the trade block, refusing
trades for promised core, trade wants, extension priority, roster cuts) is now its long-term core, core-for-now and
rising players from the importance tiers, computed where the window labels are set, with each team's final label.
Before, it was anyone within 4 of the league's 90th-percentile on-court value plus high-upside young players: one
league-wide line, not relative to the team. Each team's strategy record also keeps every player's tier
(`TeamStrategicState.importance_tiers`) for the re-signing work to read later.

Continuity: a core player stays core while he is at least a useful piece (before: while his value was 52 or more).
Franchise icons stay protected as before. `NBA_GM_OLD_WINDOWS=1` (or `team_planning.TIERED_CORE = False`) restores
the old core rule.

**New seed-7 save:** 63 core players where the old rule had 90 (31 out, 4 in).
- Out (old rule's core, not core now): the AI-value oddities (Reed, Mamukelashvili, Porziņģis); Golden State's
  Podziemski, Moody, Butler; and starters the AI values just under the build-around line (Sengun, Anunoby, Gobert,
  Avdija, Okongwu, Trey Murphy, Harden, Gafford, Irving, Poeltl, Caruso, Jaylin Williams, among others).
- In: Edgecombe (Philadelphia), Wagler (the Clippers, who had no core before), Murray-Boyles and Graves (Toronto).
  Peterson and Sharpe were core under the old rule too (as high-upside young players) and stay, now as rising pieces.
- Chicago, Milwaukee and Sacramento have no core list (none under the old rule either for Milwaukee and Sacramento;
  Chicago loses Caleb Wilson).

**One month on a new seed-7 save (opening day to November 20, each rule from save creation):** the same activity, 17
extensions and 2 trades either way, all small. Old rule: Minnesota's Joan Beringer for Milwaukee's Jericho Sims, and
Golden State's Gary Payton II for a second-round pick. Tiered core: Beringer to Washington for a 2028 first-round pick
swap, and Orlando's Goga Bitadze for Minnesota's Jaylen Clark. No core player moved under either rule. Speed: 63.4
processor seconds against 62.1 on the Azure machine (+1.3 s, about 2%).

**Tests (Azure, merged code):** the trade, team, contract, free-agency, extension and foundation modules, 2,602
tests, all pass. The draft duplicates test passes again: with the tiered core the generated 2027 draft order changed
once more, so the test no longer reaches the case noted above. (Correction, 2026-12-01: there was no gap in the draft
code; see the correction below.)

## Step 3c built (read-only): the four fixes to the tiers (user: "Yes, fix the measure", 2026-11-30)

1. **Injuries count.** Each player plays the share of the season the injury report allows: out for the season is
   zero this season, out a month is 83%; "no timeline for a return" counts half in later seasons
   (`window_projection.availability`). A player who can't play no longer holds a top minutes slot. Porziņģis: useful
   piece (was long-term core). The window label still counts injured players at full health, as today's team
   strength does.
2. **Young players grow with their potential** (the scouting estimate the user sees). Measured in the ten-season run,
   mean change in on-court value over three seasons, by age and potential:

   | Age | 80+ | 74-80 | 68-74 | under 68 |
   |---|---|---|---|---|
   | 19 | +9.4 | +8.8 | +6.9 | +5.0 |
   | 20 | +6.6 | +6.3 | +6.4 | +4.5 |
   | 21 | +4.4 | +4.6 | +4.2 | +2.5 |
   | 22 | +2.5 | +2.8 | +2.4 | +1.3 |

   Potential separates growth less than its range suggests. The better outcomes matter too: a quarter of
   19-20-year-olds beat the mean by 2 to 3.4 over three seasons, and 37% of those with potential 85+ reached 70
   (about a top-30 player). A **rising piece** is a player 24 or under who would be core in the last projected season
   on that better path (0.8 a season above the mean, for three seasons). Peterson (potential 87): rising piece. Bailey
   (potential 72): projects to about 59 by 2029-30, so a useful piece; in this game a 72 potential is not a future
   core player. The window label uses the mean path; this moved one label (Portland, past its peak to middle, which
   the game reads as on the rise; its projected strength changes by at most 0.25).
3. **Position.** When a player leaves, the next teammate at his position (guard, wing, big) takes his minutes and the
   rest move up behind; with nobody at his position behind him, everyone moves up one place.
4. **No forced core.** Core also needs a player good enough to build around: the league's 60th-best on-court value or
   better (66.3 in this save; long-term core judged on his value in the last two projected seasons, core for now on
   today's) and 20+ minutes from his coach (minutes before an injury count). Reed (5 minutes) and Mamukelashvili (his
   value falls under the line in this measure) are useful pieces. Four rebuilding teams (Chicago, the Clippers,
   Milwaukee, Sacramento) have no core yet.

League totals: 45 long-term core, 13 core for now, 5 rising pieces. All 30 teams take 0.05 s.

**Hartenstein is still long-term core,** and the position fix does not change it, because of the game's own numbers:
the next big behind him, Jaylin Williams, is valued 65.6 and flat, and Mara (potential 77) projects from 56 to about
60 by 2029-30, so nobody closes the gap on Hartenstein (70.2, about 69.5 at 30-31) within four seasons. His price
($23-27M) is the second reading, value for money, which the AI rates +21 (good value). If he should be core for now,
it would be either a development question (should a 77-potential center grow faster?) or a valuation one (the
player-value audit session), or a rule that long-term core must still be in his prime past the projection (an age
rule; not added without the user's say).

James Harden reads useful piece: his value (66.1) is 0.2 under the build-around line.

**Merged with main (2026-12-01, after a laptop crash).** With the AI player-value fixes (injured players' injury risk
at healthy minutes, young players' upside from the engine's expected growth), a fresh seed-7 save gives the same core
and rising tiers as the table below; only six teams' useful pieces differ. The two trade-finder tests in
`test_foundation.py`, which each task had moved to a different player, now shop Jalen Smith (five offers on the
combined code, from the Clippers and Oklahoma City; Zach Collins and Josh Giddey also have offers).

**One test fails after the merge: `test_draft_application_duplicates` (stale-clock subtests), and only with the
projected labels** (`NBA_GM_OLD_WINDOWS=1` passes). The labels change the generated 2027 draft order the test builds
its draft from (pick 1: Houston, holding Phoenix's pick, in place of Memphis holding the Lakers'). In that draft, one
duplicate request (an already-drafted prospect sent again on a different team's pick, "another-pick") gets past the
early duplicate check; the live draft then re-syncs pick owners, the new owner re-chooses its prospect, and the save
is written before the request is turned down ("blocked" for a user pick, "not_applied" for a sim pick, the file
changed in both). The other four duplicate forms are rejected with the file untouched. I read this as a gap in the
draft code's duplicate protection. **Correction (coordinator, 2026-12-01): it was the test fixture.** The test's save
belonged to Golden State while the test picked as Houston, so the draft's AI re-chose Houston's pick
(`ai_pick_reacts_to_board`) and the first prospect was never drafted. The test now gives the save to the first pick's
team (commit 034f9281) and passes with the new and old labels; no draft code changed.

**New seed-7 save, revised tiers** (players above "replaceable"):

| Team | Label | Tiers |
|---|---|---|
| ATL | on the rise | **long-term core**: Jalen Johnson; **useful piece**: Onyeka Okongwu, Mouhamed Gueye, Dyson Daniels, Nickeil Alexander-Walker, Zuby Ejiofor, Kingston Flemings |
| BKN | rebuilding | **rising piece**: Day'Ron Sharpe; **useful piece**: Egor Dëmin, Keon Ellis, Michael Porter Jr., Josh Minott |
| BOS | past its peak | **long-term core**: Jayson Tatum; **core for now**: Derrick White, Paul George; **useful piece**: Payton Pritchard, Mitchell Robinson, Neemias Queta, Baylor Scheierman, Sam Hauser, Luka Garza, Hugo González |
| CHA | rebuilding | **long-term core**: Kon Knueppel, Brandon Miller; **useful piece**: Ryan Kalkbrenner, Naz Reid, Hannes Steinbach, Liam McNeeley, Coby White, Moussa Diabaté |
| CHI | rebuilding | **useful piece**: Caleb Wilson, Jalen Smith, Zach Collins, Josh Giddey, Dailyn Swain, Tre Jones, Norman Powell |
| CLE | contending | **long-term core**: Donovan Mitchell, Evan Mobley, Jarrett Allen; **useful piece**: James Harden, Craig Porter Jr., Thomas Bryant, Peyton Watson |
| DAL | rebuilding | **long-term core**: Cooper Flagg; **useful piece**: Daniel Gafford, Dereck Lively II, Kyrie Irving, Santi Aldama, Naji Marshall, Morez Johnson Jr., Moussa Cisse |
| DEN | past its peak | **long-term core**: Nikola Jokić, Jamal Murray; **useful piece**: Aaron Gordon, Cameron Johnson, Christian Braun, DeMar DeRozan |
| DET | on the rise | **long-term core**: Cade Cunningham, Jalen Duren, Ausar Thompson; **useful piece**: Paul Reed, Isaiah Joe, John Collins, Ronald Holland II |
| GSW | past its peak | **core for now**: Stephen Curry; **useful piece**: Brandin Podziemski, Moses Moody, Jimmy Butler III, Gary Payton II, Kristaps Porziņģis, De'Anthony Melton, Al Horford, Yaxel Lendeborg |
| HOU | on the rise | **long-term core**: Amen Thompson; **core for now**: Kevin Durant; **useful piece**: Alperen Sengun, Jabari Smith Jr., Reed Sheppard, Tari Eason |
| IND | on the rise | **long-term core**: Tyrese Haliburton; **core for now**: Pascal Siakam; **useful piece**: Ivica Zubac, Obi Toppin, Kelly Oubre Jr., Aaron Nesmith, T.J. McConnell, Andrew Nembhard |
| LAC | rebuilding | **rising piece**: Keaton Wagler; **useful piece**: Darius Garland, Isaiah Jackson, Brandon Ingram, Derrick Jones Jr., Max Strus, Blake Wesley |
| LAL | on the rise | **long-term core**: Luka Dončić, Austin Reaves, Walker Kessler; **useful piece**: Sandro Mamukelashvili, Quentin Grimes, Collin Sexton, Jarred Vanderbilt, Jake LaRavia |
| MEM | rebuilding | **long-term core**: Cameron Boozer, Zach Edey, Ty Jerome; **useful piece**: Cedric Coward, Cam Spencer, Scotty Pippen Jr., Quinten Post, GG Jackson, Isaiah Stewart |
| MIA | on the rise | **long-term core**: Giannis Antetokounmpo; **core for now**: Bam Adebayo; **useful piece**: Myron Gardner, Andrew Wiggins |
| MIL | rebuilding | **useful piece**: Kel'el Ware, Tyler Herro, Ryan Rollins, Kevin Porter Jr., Kasparas Jakučionis, Myles Turner, Brayden Burries |
| MIN | contending | **long-term core**: Anthony Edwards, LaMelo Ball; **useful piece**: Jaden McDaniels, Jonathan Kuminga, Rudy Gobert, Bones Hyland, Joan Beringer, Donte DiVincenzo, Ayo Dosunmu |
| NOP | rebuilding | **long-term core**: Zion Williamson; **useful piece**: Trey Murphy III, Derik Queen, Yves Missi, Jeremiah Fears, Karlo Matković, Dejounte Murray |
| NYK | past its peak | **core for now**: Karl-Anthony Towns, Jalen Brunson; **useful piece**: OG Anunoby, Mikal Bridges, Josh Hart, Miles McBride, Andre Drummond, Jose Alvarado |
| OKC | contending | **long-term core**: Shai Gilgeous-Alexander, Chet Holmgren, Jalen Williams, Isaiah Hartenstein; **useful piece**: Jaylin Williams, Alex Caruso, Ajay Mitchell, Cason Wallace, Thomas Sorber, Aday Mara |
| ORL | on the rise | **long-term core**: Jalen Suggs, Franz Wagner; **useful piece**: Goga Bitadze, Jonathan Isaac, Wendell Carter Jr., Desmond Bane, Paolo Banchero, Anthony Black, Noah Penda |
| PHI | past its peak | **long-term core**: Tyrese Maxey, Joel Embiid, VJ Edgecombe; **core for now**: Jaylen Brown, LeBron James; **useful piece**: Anfernee Simons, Adem Bona, Dean Wade |
| PHX | rebuilding | **long-term core**: Devin Booker; **useful piece**: Collin Gillespie, Miles Bridges, Mark Williams, Khaman Maluach, Jalen Green, Ryan Dunn, Oso Ighodaro, Jordan Goodwin |
| POR | on the rise | **long-term core**: Donovan Clingan, Ja Morant; **core for now**: Damian Lillard; **useful piece**: Deni Avdija, Robert Williams III, Toumani Camara, Jrue Holiday, Shaedon Sharpe |
| SAC | rebuilding | **useful piece**: Keegan Murray, Dylan Cardwell, De'Andre Hunter, Domantas Sabonis, Darius Acuff Jr. |
| SAS | contending | **long-term core**: Victor Wembanyama, De'Aaron Fox, Dylan Harper, Stephon Castle; **useful piece**: Devin Vassell, Luke Kornet, Julian Champagnie |
| TOR | contending | **long-term core**: Scottie Barnes, Immanuel Quickley; **core for now**: Kawhi Leonard; **rising piece**: Collin Murray-Boyles, Allen Graves; **useful piece**: Jakob Poeltl, RJ Barrett, Trayce Jackson-Davis, Ja'Kobe Walter |
| UTA | rebuilding | **long-term core**: Jaren Jackson Jr., Lauri Markkanen; **rising piece**: Darryn Peterson; **useful piece**: Kyle Filipowski, Jaxson Hayes, Ace Bailey, Keyonte George, Jusuf Nurkić |
| WAS | rebuilding | **core for now**: Anthony Davis; **useful piece**: Alex Sarr, Trae Young, Kyshawn George, AJ Dybantsa, Tristan Vukcevic, Bilal Coulibaly |

## Step 3b: what the tiers are for, and how they fit the game (after the user's review, 2026-11-30)

User review of the first table: generally right. Problems: Porziņģis (out with an illness, no return in sight; in
real life Golden State keeps him as salary for trades) is not core; Peterson and Bailey (2nd and 5th picks, far higher
potential) should be rising or long-term core ahead of Podziemski and Moody; Hartenstein is core for now, not long
term (older, paid a lot, and Holmgren and Mara are younger centers); Reed and Mamukelashvili as long-term core is
"extremely weird": don't force a team to have a long-term core when nobody deserves it. Suggs looks overrated
(Wagner is Orlando's best player); Avdija is great, young-ish, on a great contract and fits with many players; Trae
Young as a useful piece is not wrong, but think about it.

### What the save shows (checked, not assumed)

| Player | AI on-court value (league rank) | Minutes | Contract value for money | Today's core list |
|---|---|---|---|---|
| Porziņģis | 73.4 (top 25) | 0, out for the season, illness, no timeline | +29 | yes |
| Reed | 66.6 (58th) | 5 | +32 | yes |
| Mamukelashvili | 65.7 (66th) | 26 | +23 | yes |
| Hartenstein | 70.2 (28th) | 26 | +21 | yes |
| Suggs / Wagner | 69.9 (29th) / 67.0 (49th) | 31 / 32 | | |
| Avdija | 63.5 (86th) | 35 | +21 | yes |
| Trae Young | 59.5 (141st) | 31 | -23 ($49.5M rising to $58.4M through 2029-30) | no |
| Peterson / Bailey | 56.1 (223rd) / 53.3 (291st); potential 87 / 72 | 26 / 28 | +22 / +20 | yes / no |

So the tier rule did not invent Reed or Mamukelashvili: the AI's own player values rank them 58th and 66th, ahead of
Sengun, Avdija, Banchero and Trae. The tier can only be as right as those values. Fixing the values is a separate
job (how on-court value is built from the ratings; ratings first, not tuned here).

### What a tier means

The front office's answer to one question: **how much do we need this player on the court in the seasons we are
playing for, given who else could do his job?** It is not his price. Price is a second, separate reading the game
already has (contract value for money). Decisions read both: a core player on a fair deal is kept; a useful player
paid like a star (Trae on a rebuilding team) is the first salary to move; a useful player on a great deal (Avdija)
is worth keeping and worth a lot in trades.

### Fixes to the measure

1. **Availability.** A player out for the season counts zero this season; one out with no timeline for a return
   counts as uncertain in later seasons (half, until he plays again). A general rule from the injury report, not a
   named exception: it covers Porziņģis and anyone like him later. Porziņģis then reads as salary, not core.
2. **Young players from their own potential.** The game's development model grows a player toward his potential;
   the projection used only the average for his age. Project each young player from the public scouting estimate of
   his potential (what the user can see), measured against how players with that estimate actually grew in the
   ten-season run. A rebuilding team also values the chance of a star, not only the average outcome. If the
   development model really grows Peterson faster, he rises; if the run shows it does not, that is a development
   question to raise separately, not something to hide in the tiers.
3. **Position.** When a player leaves, his minutes go first to teammates at his position (guard, wing, big), not to
   whoever is next on the list. Hartenstein's weight then shrinks as Mara grows: core for now.
4. **No forced core.** Core needs two things: the team would miss him, and he is good enough to build around in the
   league (about the top 75 projected players, two or three a team on average) and gets real minutes from the coach.
   A team with nobody like that has no long-term core yet and says so.

### How tiers fit the rest of the game (map of today's code)

Today each of these judges a player's importance its own way:
- **The team plan's core list** (`team_planning.window_assessments`): anyone within 4 points of the league's
  90th-percentile on-court value, plus high-upside young players. A league-wide line, not relative to the team. About
  twenty other parts read it: the trade block (core is nearly never shopped), refusing trades for promised core,
  trade wants (open positions), trade targets, multi-team deals, counter-offers, extension priority (+8), roster cuts
  (+3).
- **Re-signing own free agents** (`save.should_ai_retain_expiring_player`): franchise icons and stars are kept;
  everyone else is a seeded roll on minutes, points, win share and age.
- **Extensions** (`save.ai_extension_priority`): minutes, points per game, core +8, age, record.
- **Options, qualifying offers, matching offer sheets**: minutes and price; no value or core.
- **Owner's tax budget for re-signing** (`payroll_plan.importance`): minutes.
- **Trade block** (`trade_block_score`): age, value, contract, position surplus, health; core -75.
- **Cuts and waivers** (`ai_roster_retention_score`): overall, minutes, potential, guaranteed money; ignores injuries.

One existing flaw this exposes: an injured player's projected minutes drop to zero (Podziemski and Moody read 0
minutes on opening night), and re-signing, extensions and star asks all read minutes, so a hurt starter can look
unimportant to his own team.

### Proposed plan

1. **Fix the measure** (the four fixes above) and show the table again.
2. **The core list comes from the tiers** (long-term core plus core for now) in place of the league-wide line. One
   change, and everything that reads the core list follows: trade block, trade refusals, wants, extension priority.
3. **Re-signing and extensions read the tier and the price:** long-term core and rising pieces kept and paid up to
   their market price; core for now kept on shorter deals; useful pieces kept when the price is fair; replaceable
   players let go. Those functions belong to the contract-pricing session's files, so done with it, not over it.
4. **Trade block reads tier and price** (replaceable or overpaid first), and the strategy layer decides what a
   falling team does with its core-for-now players.
5. Later: basketball fit and overlap (Avdija's fit with many players), timeline fit.

## Design v2 (after the user's direction, 2026-11-30; not built)

The user's direction: no hard lines for the window. Project each team's best players forward (development, decline,
draft picks), compare every team's projected strength year by year, and see whether and when a team becomes a serious
title contender. Golden State would then read "exiting", but **exiting does not mean selling**: some teams tear down,
some retool, some try to re-enter contention, patiently or desperately. Curry stays: he isn't asking out (17 seasons,
four titles), and the owner would never move him without that. And keep two fits apart: **basketball fit** (no age)
and **timeline fit** (does he help in the years this team is playing for). An old player can be a good timeline fit
for a desperate old team; a raw young player who also fits poorly on the court (Kuminga in Golden State) is the first
to be dealt.

Four layers, each separate and visible:

### 1. Projected window (replaces the hard "young core" line)

- **Each player, the next four seasons:** expected change in on-court value by age and development upside, from a
  table measured once from the game's own development model (thousands of simulated player-seasons), so the window
  agrees with how players actually grow and fade in this game. Cheap to look up. Injured players count at full health,
  as today.
- **Each team, each season:** strength from the players still under contract that season (expiring players kept with a
  likelihood that falls for older players and stars likely to test the market), plus what its draft picks should add:
  the expected pick from its projected finish, and a typical player from that slot growing year by year. Picks owed to
  others count for the team that holds them.
- **Each season, league-wide:** compare all 30 projected strengths, as the label already does for today, and give
  each team a contender score per season.
- **The label is the shape of that curve:** contending now (peak); not now but contending within the horizon and
  rising (entering); contending now or recently but falling with no later peak (exiting); no contending season in
  sight (rebuilding). Golden State: about contender level now, falling, so exiting. The deep-playoff-run and record
  guards stay.

- **Importance tiers inside the team (user, 2026-11-30).** The same projection tells a team who matters to its
  title chances, judged against the rest of its roster, not in a vacuum: how much its projected contender score drops
  in the seasons it cares about if he leaves, given who else is there and who is coming. That gives tiers, for
  example: long-term core, core for now, useful piece, replaceable. A tier decides who the team re-signs or extends
  and how hard it pushes (how close to his asking price, how many years), and who it is willing to move. A good player
  can be replaceable on a team with a better one at his spot; an ordinary one can be core where nobody else does his
  job. Re-signing aggression feeds the contract walk-away price, which belongs to the contract-pricing work
  (STAR-FA-PRICES): this task would supply the tier, that code would read it.

### 2. Strategy: what a team does about its window (new, separate from the label)

For a team exiting or rebuilding, the front office chooses one, and the game says which on the team page and in news:

- **Re-enter contention, desperate**: a still-elite star with few years left (Golden State with Curry). Buys players
  who help this season and next, pays for it in picks and young players, accepts the tax.
- **Re-enter contention, patient**: the best players are in their prime; upgrade around them without spending the
  future.
- **Retool**: move some aging pieces for younger ones, keep the core that still has years.
- **Full rebuild**: sell veterans for picks and young players.

Inputs: the best player's level and years left, the young talent and draft assets, the front office's existing
urgency and patience traits, and franchise icons (layer 3). Entering and peak teams keep today's plans.

User additions (2026-11-30, after the first table):

- **The middle is not a place to stay.** Teams in the middle want to move up or tear down. Some get stuck there for a
  while (an owner who hates rebuilds, or hates spending, with a team not good enough to compete), but it is never the
  goal. So a middle team carries a patience clock: how many seasons it keeps pushing up before it tears down (or the
  reverse). The clock depends on the owner and front office traits, the team's timeline (its stars' ages and years
  left), and its stars' morale and willingness to stay through it: a star likely to leave shortens it, and a team may
  sell him for value before he walks. Each season spent in the middle uses up patience, and the game says what the
  team decided.
- **Rebuilding is not tanking.** With the flatter lottery (3-2-1 in this game from 2027) rebuilding teams develop
  their young players and try to improve each year; they do not lose on purpose (Utah).
- **Retooling around stars who fit badly** (Miami: Giannis and Bam): push up by adding players who fit around both;
  basketball fit, and overlap above all, matters most for these teams; one or two years before contending.

### 3. Franchise icons and owner loyalty

The game already defines icons for free agency (`franchise_ties`: 10+ seasons with one team, or 8 as its star, or a
homegrown star with 7). New: a computer team never shops an icon and turns down offers for him unless he asks out.
He asks out only with a stated motive (the existing ones: chasing a ring, a rebuild, a poor fit) strong enough to
outweigh his ties; Curry, with four titles and his whole career in Golden State, does not. The "retool candidate"
(the aging core player a falling team picks to move) skips icons. Today Golden State's retool rule would pick Curry,
its oldest core player, the moment it reads "exiting".

### 4. Two fits

- **Basketball fit (no age):** the team's listed skill needs against the player's skills (built in this branch),
  position depth, court fit, and overlap: a mark-down when a player does what the team already has too much of,
  comparing *how* players create (Butler at the rim and the line, Curry off the dribble from deep, so little overlap).
- **Timeline fit:** the player's projected value across the seasons the team's strategy cares about (desperate: this
  season and next; patient or retool: two to four; rebuild: three to six) against his value today. Age enters only
  through his projection. Replaces the seven age-against-label rules. Butler: good for Golden State. A raw young player
  whose value comes in three years: poor for Golden State, good for a rebuilding team.
- **Who gets moved:** the trade block reads both fits and states which is short ("doesn't fit how they play", "on a
  different timeline"). A player poor on both goes first. Signings and trade prices use both fits.

### Build order (each step its own commit, checked over a few hands-off seasons)

1. **Icons and owner loyalty in trades** (built, see above).
2. **Projected strength by season**: read-only table built (see above); the labels from it wait for the user's
   judgement of the table.
3. **Importance tiers and strategy choice**: tiers from the projection (who re-signs and how hard), then the strategy
   for exiting and rebuilding teams, shown in the game.
4. **Timeline fit** in place of the age rules; overlap in the basketball fit.

Speed: projections are rebuilt at the existing plan reviews (dates, roster changes, injuries), not daily; the fits
then read stored numbers. Results change from the first AI decision, as with any front-office change.

### Related, not touched

- `contract_ai.team_walkaway_offer` still takes 18% off a team's top price for any 31+ player on a "developing" team,
  entering or rebuilding (contract pricing, another session's file).
- `trade_block_score` puts every 29+ player on a "developing" team on the block as "older than the team's timeline";
  design A fixes this for Golden State through the label.

## Tests

`tests/test_team_fit.py` (8 tests): Butler's readings against Golden State's needs, each skill mapped to its own
reading, no credit (and no reading) without a skill need, no penalty for lacking a skill, the cap, one age charge for
an entering team, both for a rebuilding team, and the signing fit reading the needs (55.4 where it was 19.4).
Focused run: the trade, contract, free-agency, extension, team-plan and AI modules, 553 tests, all pass (one skipped).

Full suite (2,934 tests): all pass after one test change. Two trade-finder tests in `test_foundation.py` shopped Patrick Williams,
whose only offers were the Clippers sending back Bradley Beal. The projection reads the Clippers (26th in the league:
Ingram, Garland, Hachimura) as rebuilding. As "past its peak" they had a want for rebounding and rim pressure that
Williams matched; a rebuilding team keeps no skill wants, so the finder never asks them. They would still accept
(their side of the trade scores +39 against +35 before). An earlier version of this note wrongly named Harden and
Leonard as Clippers; neither is on the team in a new save. The tests now shop Zach Collins, who has offers from Denver and Milwaukee under
both the old and new labels (the explainability and legality checks are unchanged).

## Resume state

Done. Probe scripts used for the numbers (scratchpad, not in the repo): `fit_probe.py` (breakdown and league
shares), `fit_dump.py` (before/after for every pair), `window_probe.py`, `label_alt.py`, `sim_month.py`.
