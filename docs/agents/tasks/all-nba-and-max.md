# ALL-NBA-AND-MAX: the All-NBA vote weighs how good a player is; an older All-NBA non-star is not an automatic max

Progress: 8/8 - older-star rules done, checked on the baseline and in a one-summer replay; at review

Claude side session, branch `claude/vigilant-snyder-6b86f8` (started by the coordinator, 2026-12-11). Asked by the user
("Fix both") after Julius Randle, 33 and 66th in the league, made the 2027-28 All-NBA First Team in their save and
re-signed with Boston for the max (3 years, $65.7M rising to $76.2M).

## Follow-up report: older stars and the floor past 33 (OLDER-AWARD-RULES, 2026-12-11)

The user answered the two questions this task left open (via the coordinator): "only the summer after" for the 68%
floor past 33, and yes to fixing older stars priced under the max.

**TL;DR**
- **Older stars among the league's 20 best now get the max again.** Before, every player past 33 was priced by the
  ordinary formula. Kawhi Leonard (37, 15th) asked $45.0M, 68% of his max. Real stars that old got 91-108% of theirs.
  In the baseline Leonard's June price rises from $37.6-45.5M to his max each summer.
- **Past 33, the 68% floor for an older All-NBA player holds only in the year right after his award season.** Kevin
  Durant at 40 and 98th, two seasons after his last All-NBA team, goes back from $44.7M to his own $27.4M. Anthony
  Davis at 36, right after a Third Team, keeps $47.7M. From 31 to 33 nothing changes.
- **In a one-summer replay of 2028** Leonard keeps his $58.9M player option, as before, and Toronto extends him in
  November for one more season at his max ($70.1M instead of $47.7M). Nothing else in the league changes.
- **Unchanged:** the extreme-injury rule (it still takes a star off the max), LeBron's trade rule, ratings, and
  everyone 33 or younger. The user's team is never blocked; it sees the same prices AI teams pay.

**1. Older stars: what the real deals say.** Every real deal 2019-2026 by a player past 33 (the game's age when he
signed) who was still among the league's 20 best (by the season before's Game Score, or by the game's own rating in
2026 for recent deals):

| Deal | Age | Standing | Share of his max |
|---|---|---|---|
| LeBron James, 2020 extension | 35 | 6th by Game Score, All-NBA | 105% |
| LeBron James, 2022 extension | 37 | 4th, All-NBA | 98% |
| LeBron James, 2024 | 39 | 6th, All-NBA | 99% |
| Stephen Curry, 2024 extension | 36 | 18th in the game, All-NBA | 108% |
| Stephen Curry, 2026 extension | 38 | 18th in the game | 91% |
| Kawhi Leonard, 2026 extension | 35 | 6th in the game, All-NBA | 92% |
| Kevin Durant, 2025 extension | 37 | 9th by Game Score, 25th in the game | 76% |

- Median 98%; six of seven at 91% or more. Durant, the one under, ranks 25th by the game's own measure, outside the
  top 20.
- **Not counted:** Damian Lillard's 2025 deal right after an Achilles tear (24%: the injury rule's case) and LeBron's
  2026 minimum at 41 (his own choice).
- **So:** past 33, the league's 20 best by on-court value keep the max rules, exactly as younger top-20 players do.
  Real younger top-20 players: 10 of 10 at the max. Everyone else past 33 keeps the ordinary formula.
- **Ranked 21st or lower past 33: left alone.** The real deals there are mixed: Paul George and Jimmy Butler at the max,
  Harden 53-72%, Jrue Holiday 61%, DeMar DeRozan 48%.

**2. The floor past 33.** The floor is 68% of the max for a player past 31 who meets the award test (All-NBA, Defensive
Player of the Year or MVP). Past 33 it now needs one of those awards in the season just finished. Chris Paul and James
Harden, both 36, signed the summer after their All-NBA teams. "The year right after" runs from the end of his award
season to the next season's awards, so an extension he signs during that next season counts too.

**3. On the coordinator's baseline.** Static prices on its June snapshots and Leonard's November 2028 extension.
Both sides use the merged code and the merged All-NBA vote's teams; the only difference is this change. Of the 39 to
48 older or award-winning players priced each June, only these changed:

| Player | When | Age, rank | Before | After |
|---|---|---|---|---|
| Kawhi Leonard | June 2027 | 36, 10th | $42.0M | $61.6M (his max) |
| Kawhi Leonard | June 2028 | 37, 11th | $45.5M | $65.7M (his max) |
| Kawhi Leonard | November 2028 extension | 37 | $47.7M (the run signed $43.6M) | $70.1M, a max deal |
| Kawhi Leonard | June 2029 | 38, 15th | $37.6M | $70.1M (his max) |
| Anthony Davis | June 2027 | 34, 20th | $41.9M | $61.6M (his max) |
| Kevin Durant | June 2028 | 40, 98th | $44.7M | **$27.4M** (no award the season before) |

- **Unchanged, as intended:**
  - Durant in June 2027 (39, $41.9M): All-NBA the season just finished.
  - Davis in June 2029 (36, $47.7M): the same.
  - Bam Adebayo (32, $47.7M): 31 to 33 is unchanged.
  - Nikola Jokić at 34: already at his max by value.

**4. One-summer replay of 2028.** Both replays ran from the baseline's end-of-regular-season save (April 13, 2028) to
December 1, 2028, with the computer running every team. The first used the merged code before this change, the second
this branch.
- **Leonard does not opt out, in either replay.** At 37, after 1,870 minutes, he keeps his $58.9M player option for
  2028-29. The game weighs an option against his ordinary price ($45.7M), not his max ask, and this change leaves that
  price alone. The option rule was fitted that way on purpose: judged on max asks, Towns once walked away from $61M and
  had to re-sign for $27M because his team couldn't fit the max.
- **On November 1 Toronto extends him for one more season, 2029-30:** $47.7M before, **$70.1M (his max)** after.
- **Nothing else changes:** it is the only contract in the league that differs. All 945 transactions since April match,
  and so do the draft, every other contract and the standings.
- **Against real older stars:** big player options held by players 32 or older, 2019-2026:
  - 15 options: 10 opted out, and 8 of those re-signed with their own team, usually on a longer deal at a lower first
    salary. Chris Paul at 36 left $44.2M and re-signed for 4 years from $26.8M; Harden at 36 left $42.3M for 3 years
    from $30.6M; LeBron at 39 left $51.4M for 2 years at $48.7M.
  - Five stayed in: Marc Gasol (34), Russell Westbrook (33), Harden (33), LeBron at 40, and an injured Khris
    Middleton (33).
  - Leonard at 37 staying in fits the second group. A one-year extension at his max matches Curry's one-year
    extension at 36 (108% of his max) and Leonard's own real 2026 extension at 35 (92%).
- **No big story, then:** he doesn't walk away from $58.9M. What changes is the price of his next season: Toronto's
  2029-30 payroll is $22.4M higher.
- **Time:** 6.1 minutes before, 6.3 after (the same within the laptop's noise). The replay copies were deleted.

**5. Checks.** New and updated tests:
- `tests/test_all_nba_and_max.py`: 14 tests, among them older stars at the max, the health rule, the floor only
  right after the award, the save's own awards and an older star's extension.
- `tests/test_star_contracts.py`: the age test now expects a top-5 player at 34 to keep the max.

Focused runs pass: those two files (39 tests) and the June, opening-ask, star free-agent and star-return price tests
(69). The full suite has not been run. Speed: the rank was already in each price quote, and the award lookup runs only
for players past 33 who meet the award test, so there is no measurable cost.

**6. Choices for the coordinator.**
- **The full max, not a share:** older top-20 players get the full max, the same rule as younger ones. The real median
  is 98%; Leonard's and Curry's latest were 91-92%.
- **Defensive Player of the Year and MVP count as "the award"** for the floor past 33, as they do in the award test.

## Report

**TL;DR**
- The All-NBA vote now counts how good a player is (his overall rating), not only his box score, team record and
  games. In the user's save Randle falls from First Team to Second in 2027-28 and off the 2026-27 teams.
- A player past 31 who meets the award test but isn't one of the league's 20 best is no longer priced at the max: he
  gets at least 68% of his max, what real older All-NBA players got. Randle's June 2028 price: $65.7M to $44.7M.
- True stars keep the max (Giannis, Brunson, Mitchell, Booker), younger All-NBA players keep it, the user's own team is
  never limited, the LeBron rule is untouched, and the MVP vote is unchanged.
- On the coordinator's three-season baseline the vote swaps one player a season (the worst-ranked pick improves from
  56th-107th to 35th-61st), and two max extensions there would not be maxes now (Jamal Murray's; Bam Adebayo's next
  price). The baseline's "award audit" errors were a stale check, now fixed.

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

### 3. The coordinator's three-season baseline

The evening baseline (`output/evening-base/before`: three seasons, default engine, seed 20261126, Brooklyn as the
user's team), made with the code before this change. Each season's vote was redone on its end-of-regular-season save,
with the old code and the new. The old code reproduces all three recorded seasons exactly. Names show (league rank by
on-court value, age).

**All-NBA.** A smaller effect than in the user's save: one player swapped each season, plus some moves between teams.

| Season | Off the teams | On the teams | Worst-ranked pick |
|---|---|---|---|
| 2026-27 | Jamal Murray (56, 29), was Second Team | Anthony Davis (18, 33), Third Team | 56th → 35th |
| 2027-28 | Trey Murphy III (64, 27), was Third Team | Dylan Harper (13, 21), Third Team | 64th → 40th |
| 2028-29 | Trey Murphy III (107, 28), was Third Team | Jeremiah Fears (34, 21), Third Team | 107th → 61st |

- **Moves between teams:**
  - 2026-27: Kawhi Leonard (8), Amen Thompson (13) and Bam Adebayo (16) move up to Second Team; Stephon Castle (28) and
    Kevin Durant (22) move down to Third.
  - 2027-28: Tyrese Haliburton (5) moves up to First and Scottie Barnes (36) down to Second.
  - 2028-29: Barnes moves up to Second and Jalen Williams (50) down to Third.
- **Every top-15 player left off failed the 65-game rule:** Wembanyama (1st) in all three seasons (61, 60 and 44
  games), Gilgeous-Alexander in 2027-28 (51 games), Dončić twice, Giannis (65 games but only 63 that count). No eligible
  top player was passed over.
- **Big box scores still count most:** LaMelo Ball (61st) keeps the 15th spot in 2028-29.

**Prices.** June asks and the extensions the baseline actually signed, old code with the recorded teams against new code
with the recomputed ones:

| Player | When | Age, rank | Before | After | Why |
|---|---|---|---|---|---|
| Jamal Murray | July 2027 extension | 30, 64th | $70.1M max (signed in the baseline) | **$52.5M** | not All-NBA in the new vote |
| Jamal Murray | June 2028 | 31, 105th | $65.7M max | **$32.4M** | same |
| Trey Murphy III | June 2028 and 2029 | 28-29, 64th-109th | $56.3M / $60.1M max | his own price | not All-NBA in the new vote |
| Bam Adebayo | June 2029 | 32, 69th | $70.1M max | **$47.7M** | the older-award rule |
| Bam Adebayo | October 2028 extension | 31 | $70.1M max (signed) | $70.1M max | exactly 31: the rule starts past 31 |
| Kevin Durant | June 2027 | 39, 25th | $32.7M (re-signed for $31.9M) | $41.9M | the floor past 33 |
| Kevin Durant | June 2028 | 40, 98th | $27.4M | $44.7M | the floor past 33 (he retired that summer) |
| Anthony Davis | June 2027 | 34, 20th | $40.1M | $41.9M | All-NBA in the new vote, the floor past 33 |
| Anthony Davis | June 2029 | 36, 46th | $31.8M | $47.7M | the floor past 33 (under contract to 2030) |
| Kawhi Leonard | November 2028 extension | 37, 15th | $45.1M (signed $43.6M) | $47.7M | the floor past 33 |

New young All-NBA picks (Harper, Fears) get their max, as any young All-NBA player did before.

**The "award audit found 1-3 issues" errors were a stale check, not an award problem.** The baseline's audit
(`scripts/ten_season_soak.py`) expected each finished season to have exactly three awards: MVP, Defensive Player and
Rookie of the Year. The game gives fourteen (Sixth Man, Most Improved, Finals MVP, Coach of the Year, and the All-NBA,
All-Defensive and All-Rookie teams), so every finished season was flagged once: 1, 2, 3 issues as seasons piled up.
Its Rookie of the Year checks all passed. My change neither caused nor cleared it, since award names didn't change.
Fixed: the audit now expects every award the game gives (`save.AWARD_LABELS`) and flags only missing ones. On the
baseline's final save it finds no issues.

### 4. Choices for the coordinator

- **The floor also applies past 33.** Past 33, players were priced by the ordinary formula with no award effect (the
  STAR-CONTRACTS age rule). The real cases behind the floor were 33 and 36, so I applied it at every age past 31. Without
  that, a 33-year-old All-NBA non-star would get $44.7M and the same player at 34 about $25M.
  - **Side effect:** older winners of an award get raised. Gobert (36, Defensive Player of the Year) goes from
    $28.1M to $44.7M; Siakam's extension under the old All-NBA teams went from $30.9M to $40.5M (he is not All-NBA
    under the new vote).
  - **Easy to undo:** limiting the floor to 33 and under is a one-line change in `max_contracts.older_award_floor_share`.
  - **The baseline sharpens it:** Kevin Durant at 40, 98th in the league, would ask $44.7M (was $27.4M) on All-NBA
    teams one and two seasons back. No real deal looks like that. Anthony Davis at 36 after a Third Team ($31.8M →
    $47.7M) matches Chris Paul's 68% at 36.
  - **A narrower option:** past 33, apply the floor only when the award came in the season just finished. Paul, Harden
    and Gobert all signed right after theirs. That keeps Davis and drops Durant's 2028 case. Not done: the user is
    deciding on this floor.
- **Defensive Player of the Year counts:** it is part of the existing award test, and Gobert's real 65% was after one.

### 5. Checks

- **Tests:** 12 new tests (`tests/test_all_nba_and_max.py`, and one vote test in `tests/test_missing_awards.py`). The
  focused award and contract tests pass: 108 tests across 7 files. The local quick suite was stopped by the laptop's
  restart at 21:12 and then skipped at the coordinator's request (memory pressure). The full suite has not been run.
- **No cloud run:** the Azure pool was at CA$71.80 of its CA$75 cap with two other sessions' jobs running. Static checks
  covered the questions.
- **The coordinator's three-season baseline:** done (section 3). Static recomputes on its saves, one at a time; the old
  code reproduces all three seasons' teams.
- **After merging the coordinator's code** (509d5648, which brought in only this branch): the vote, contract and soak
  tests pass (`tests.test_all_nba_and_max`, `tests.test_soak_runner`, 16 tests). The soak test file gained one test.
- **Speed:** the vote reads a rating its candidate rows already carry, so neither the vote nor Home's award watch got
  slower.

### 6. Follow-ups noticed, not changed

- **The same baseline audit flags Brooklyn's staff in 2027-28** (only head coach, performance and scouting leads):
  not award-related and not looked at.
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
- OLDER-AWARD-RULES: `max_contracts.py` (`MAX_STAR_AGE` evidence, `priced_by_standing` takes the rank,
  `award_in_last_season`, `older_award_floor_share`'s `award_last_season`, `older_award_share_in_save`),
  `contract_ai.py` (`older_award_floor_millions`, `quote_star_standing`), `tests/test_all_nba_and_max.py`,
  `tests/test_star_contracts.py` (one assertion).
- `scripts/ten_season_soak.py`: `EXPECTED_AWARDS` is every award the game gives; the award check is
  `award_audit_errors` and flags only missing awards. One test in `tests/test_soak_runner.py`.

## Method notes (resume state)

- Real-season study: ESPN career stats (`data/research/player_career_stats.json`), real awards, real team records
  (`real_team_srs_2013_2026.csv`); the rating is each player's overall in a new 2026 save. Before 2023-24 the
  eligibility rule was approximated as 60% of team games and 25 minutes a game.
- Save recompute: `generate_league_awards` on a copy of the backup with the season's box scores and team records from
  the save history (the 2026-27 box scores are in the save's season archive). Recomputing with the old code reproduced
  both recorded seasons exactly. Copies were in `output/ui-workbench/all-nba-and-max/` (deleted when done).
- OLDER-AWARD-RULES evidence: scratchpad `older_star_deals.py` (real deals 2019-2026 at 33 and older, ranked in the
  baseline's October 2026 snapshot and by the prior season's Game Score). Baseline prices: `base_prices.py` and
  `ext_base.py` run from `before2_src` (a `git archive` of 632e4d4c) and `after2_src` (this branch), both on the same
  data links, with the merged vote's teams.
- OLDER-AWARD-RULES replay: the over-signing session's one-summer replay script (shared notes
  `ai-over-signing-replay-summer.py`, with a continue-in-place option), from a copy of
  `phase_saves/season_02_regular_end.json` in `output/ui-workbench/older-award-rules/` (deleted), to 2028-12-01;
  compared with scratchpad `measure_older.py`.
- Baseline recompute: read-only, in memory, on `output/evening-base/before`: each season's
  `phase_saves/season_0N_regular_end.json` for the vote (seeded from its playoff state), the `re_signing` snapshots
  for June prices, and the snapshots nearest each signing date for extensions; recorded teams from
  `final/s2ms_default.json.gz`. Old code was a `git archive` of a0623c1e; new code this branch.
