# ALL-NBA-AND-MAX: the All-NBA vote weighs how good a player is; an older All-NBA non-star is not an automatic max

Progress: 7/7 - done, at review

Claude side session, branch `claude/vigilant-snyder-6b86f8` (started by the coordinator, 2026-12-11). Asked by the user
("Fix both") after Julius Randle, 33 and 66th in the league, made the 2027-28 All-NBA First Team in their save and
re-signed with Boston for the max (3 years, $65.7M rising to $76.2M).

## Report

**TL;DR**
- The All-NBA vote now counts how good a player is (his overall rating), not only his box score, team record and
  games. In the user's save Randle falls from First Team to Second in 2027-28 and off the 2026-27 teams.
- A player past 31 who meets the award test but isn't one of the league's 20 best is no longer priced at the max: he
  gets at least 68% of his max, what real older All-NBA players got. Randle's June 2028 price: $65.7M to $44.7M.
- True stars keep the max (Giannis, Brunson, Mitchell, Booker), younger All-NBA players keep it, the user's own team is
  never limited, the LeBron rule is untouched, and the MVP vote is unchanged.

### 1. The All-NBA vote

**What changed.** The All-NBA score was the MVP score alone: Game Score a game (points and made shots, minus misses
and turnovers, plus rebounds, assists, steals and blocks), a credit for the team's record, and games played. It now adds
0.8 points for each point of the player's overall rating above 70 (and takes 0.8 off for each point below). Overall is
the number the game shows on every player card, on a different scale; the two put players in exactly the same order.
It is fitted to multi-year impact (Basketball Index's offensive and defensive LEBRON) blended with the analysts' order
(ESPN, The Ringer, Nerd Sesh). Home's award watch uses the same score. The 65-game rule, the no-positions format and the
small seeded noise are unchanged. Existing saves keep the awards they already gave.

**Why that weight: real voting.** The repo has real box scores for every player still in the league in 2026 and the
real All-NBA teams.
- On eight real seasons (2018-19 to 2025-26) the box-score-only vote picked 103 of the 115 real All-NBA players. The
  12 it missed are mostly defenders and high-impact veterans with modest box scores: Chris Paul (three times), Rudy
  Gobert (twice), Ben Simmons, Paul George, Pascal Siakam, De'Aaron Fox, Julius Randle, Stephen Curry, Chet Holmgren.
- Every real 2025-26 All-NBA player is in the game's top 30 by rating, and the First Team ranks 1st to 7th.
- To pick the weight, I fitted the real teams' order (First, Second, Third, left out), using each player's rating in a
  new 2026 save:
  - **2025-26**, the season those ratings describe: best at 0.8 to 1.2.
  - **With 2024-25 added:** best at 0.7.
  - **Any weight from 0.1 to 2.0** picks the same 14 of 2025-26's 15 real players and puts 10 on the right team
    (8 without the rating).
- On older seasons the 2026 ratings no longer describe the player. A weight of 0.8 then loses one real pick a season:
  Sabonis in 2023-24 (injured and declined since), Harden in 2024-25 (two years older). The weight was set on 2025-26.

**The user's save, recomputed on a copy.** Ratings at vote time were taken from the save's own backups: the season start
for 2026-27 (October 2026) and late June 2028 for 2027-28. Each name shows (league rank by the game's on-court value,
age).

2026-27:

| Team | Before | After |
|---|---|---|
| First | Gilgeous-Alexander (3, 29), Cunningham (7, 26), Leonard (6, 36), Mitchell (12, 31), Mobley (13, 26) | Gilgeous-Alexander, Cunningham, Leonard, Mitchell, **Holmgren (10, 25)** |
| Second | Holmgren (10, 25), Murray (29, 30), Banchero (41, 24), Sengun (34, 25), **Randle (116, 32)** | **Mobley (13, 26)**, Murray, **Maxey (15, 26)**, Banchero, Sengun |
| Third | Maxey (15, 26), **Morant (93, 28)**, Markkanen (62, 30), Harden (71, 38), Reaves (51, 29) | Reaves (51, 29), Markkanen, **Jarrett Allen (49, 29)**, Harden, **Ausar Thompson (50, 24)** |

2027-28:

| Team | Before | After |
|---|---|---|
| First | Dončić (3, 29), Antetokounmpo (7, 33), Brunson (11, 32), Towns (29, 32), **Randle (56, 33)** | Dončić, Antetokounmpo, Brunson, **Haliburton (19, 28)**, Towns |
| Second | Haliburton (19, 28), Banchero (53, 25), Booker (14, 31), Mitchell (18, 32), Jalen Williams (36, 27) | Booker, Mitchell, **Randle**, **Amen Thompson (10, 25)**, Jalen Williams |
| Third | Barrett (64, 28), **Siakam (73, 34)**, **Reaves (72, 30)**, Amen Thompson (10, 25), Leonard (15, 37) | Leonard, Banchero, **Jaylen Brown (13, 31)**, Barrett, **Maxey (23, 27)** |

- **Randle:** Second Team in 2026-27 → off the teams. First Team in 2027-28 → Second Team. He keeps a 2027-28 spot because he
  had a big season (22.8 points, 7.7 rebounds, 6.1 assists in 81 games) on a 53-win team, and his rating had risen to
  56th by then.
- **Who left and who came in:**
  - Out: Morant (93rd), Siakam (73rd) and Reaves (72nd in 2027-28).
  - In: Jarrett Allen, Ausar Thompson, Jaylen Brown and Maxey.
  - The worst-ranked pick is now 71st in 2026-27 (was 116th) and 64th in 2027-28 (was 73rd).
- **Why some picks still rank 50th-70th:** only 69 and 78 players met the 65-game rule in those seasons, so the pool is thin.

**MVP left alone.** The save's MVPs were Gilgeous-Alexander and Dončić, both 3rd in the league by rating, so the MVP
vote doesn't show this problem.

### 2. The max for older All-NBA players

**What changed.**
- **Award no longer enough past 31:** an award (All-NBA, Defensive Player of the Year, or MVP: the existing award
  test) still makes a player a max player up to age 31. Past 31 it does so only if he is also one of the league's 20
  best by on-court value; those 20 already get the max by rank.
- **A floor instead:** any player past 31 who meets the award test is paid at least 68% of his max. The floor applies
  to June asks, the free-agent market and extensions.
- **Everything else stands:** his own value still counts when it is higher, and so do the existing floor for ranks
  21-60 and a star market tier.

**Why: real deals.** Deals 2019-2026 by players who met the award test when they signed
(`data/research/contract_structure_evidence.json` with the real awards):
- **Older players still among the best got the max:**
  - Curry three times, LeBron three times, Leonard twice, Embiid, Lillard.
  - 91-111% of their max, at ages up to 40.
  - The exception: LeBron's 2026 minimum deal at 41.
- **Older All-NBA players who were not among the best signed well under it:**
  - Rudy Gobert at 33, 2024 extension: 65%.
  - Chris Paul at 36, 2021: 68%.
  - James Harden at 36, 2025: 72%.
  - The floor is their median, 68%.
- **Younger All-NBA players mostly got the max:** median 100%, 12 of 17 at it (STAR-CONTRACTS). They keep it.

**The user's save, June 2028 copy** (prices for 2028-29, the new code with the recomputed All-NBA teams against the old
code with the old ones):

| Player | Age | Rank | His own value | Before | After |
|---|---|---|---|---|---|
| Julius Randle | 33 | 59 | $37.1M | $65.7M (max) | **$44.7M** (68% of max, 24% of the cap) |
| Karl-Anthony Towns | 32 | 29 | $41.5M | $65.7M (max) | **$53.8M** (the rank-29 floor, 82%) |
| Austin Reaves | 30 | 76 | $33.3M | $65.7M (max) | no award after the new vote: his own price |
| Giannis Antetokounmpo | 33 | 7 | $40.8M | $65.7M | $65.7M |
| Jalen Brunson / Donovan Mitchell | 32 | 11 / 18 | | $65.7M | $65.7M |
| Devin Booker / Jaylen Brown | 31 | 14 / 13 | | $65.7M | $65.7M |
| Jamal Murray | 31 | 56 | $54.2M | $65.7M | $65.7M (31 is not past 31) |
| Rudy Gobert (Defensive Player of the Year 2027-28) | 36 | 81 | $28.1M | $28.1M | **$44.7M** (the floor) |
| Kawhi Leonard | 37 | 15 | $45.0M | $45.0M | $45.0M |

- **Extensions on the current save:**
  - Randle's next extension price falls from $79.9M (the max) to $54.3M.
  - Towns's falls from $74.8M to $52.8M.
  - Giannis, Brunson and Mitchell stay at the max.
- **Randle's actual signing:** with an ask of $44.7M he would sign near that rather than $65.7M rising to $76.2M.
  The July market wasn't replayed.

### 3. Choices for the coordinator

- **The floor also applies past 33.** Past 33, players were priced by the ordinary formula with no award effect (the
  STAR-CONTRACTS age rule). The real cases behind the floor were 33 and 36, so I applied it at every age past 31. Without
  that, a 33-year-old All-NBA non-star would get $44.7M and the same player at 34 about $25M.
  - **Side effect:** older winners of an award get raised. Gobert (36, Defensive Player of the Year) goes from
    $28.1M to $44.7M; Siakam's extension under the old All-NBA teams went from $30.9M to $40.5M (he is not All-NBA
    under the new vote).
  - **Easy to undo:** limiting the floor to 33 and under is a one-line change in `max_contracts.older_award_floor_share`.
- **Defensive Player of the Year counts:** it is part of the existing award test, and Gobert's real 65% was after one.

### 4. Checks

- **Tests:** 12 new tests (`tests/test_all_nba_and_max.py`, and one vote test in `tests/test_missing_awards.py`). The
  focused award and contract tests pass: 108 tests across 7 files. The local quick suite was stopped by the laptop's
  restart at 21:12 and then skipped at the coordinator's request (memory pressure). The full suite has not been run.
- **No cloud run:** the Azure pool was at CA$71.80 of its CA$75 cap with two other sessions' jobs running. Static checks
  covered the questions.
- **The coordinator's three-season baseline:** not in place yet; to be added when the coordinator says it is.
- **Speed:** the vote reads a rating its candidate rows already carry, so neither the vote nor Home's award watch got
  slower.

### 5. Follow-ups noticed, not changed

- **Older true stars past 33 are below the max:** Kawhi Leonard at 37, 15th in the league, is priced at $45.0M
  (68% of his max) by the STAR-CONTRACTS age rule. Real older stars got 91-111% (Leonard at 37 signed for 92%).
- **Randle's rating rose between 31 and 33:** in this save it went from 60.2 (116th) at the 2026 start to 66.5 (56th)
  in June 2028 and 69.3 (48th) in October 2028. Ratings were out of scope; a check of how players in their 30s develop
  might be worth it.

## Files

- `src/nba_gm_data/dashboard_metrics.py`: `ALL_NBA_QUALITY_WEIGHT`, `ALL_NBA_QUALITY_CENTRE`,
  `all_nba_quality_credit`, `all_nba_base_score`; the award watch's All-NBA list uses it.
- `src/nba_gm_data/save.py`: `generate_league_awards`' All-NBA score; the All-NBA criteria text.
- `src/nba_gm_data/max_contracts.py`: `OLDER_AWARD_AGE`, `OLDER_AWARD_SHARE`, `past_award_age`, `award_commands_max`,
  `older_award_floor_share`; `max_star_standing` uses `award_commands_max`.
- `src/nba_gm_data/contract_ai.py`: `older_award_floor_millions`, applied in `_contract_model_ask_millions` (June and
  July asks, open-market price) and `extension_price`. Not touched: `model_term_guess`,
  `free_agent_salary_fit_millions`, option and qualifying-offer decisions, `play.py`, `contract_protection.py`.
- Tests: `tests/test_all_nba_and_max.py` (new), `tests/test_missing_awards.py` (one test).

## Method notes (resume state)

- Real-season study: ESPN career stats (`data/research/player_career_stats.json`), real awards, real team records
  (`real_team_srs_2013_2026.csv`); the rating is each player's overall in a new 2026 save. Before 2023-24 the
  eligibility rule was approximated as 60% of team games and 25 minutes a game.
- Save recompute: `generate_league_awards` on a copy of the backup with the season's box scores and team records from
  the save history (the 2026-27 box scores are in the save's season archive). Recomputing with the old code reproduced
  both recorded seasons exactly. Copies were in `output/ui-workbench/all-nba-and-max/` (deleted when done).
