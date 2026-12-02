# RATINGS-PLAYTEST-1202: the user's ratings notes from the Dec 1 playtest (Knicks, Harden, Magic, Porziņģis)

Progress: 8/8 - done, ready for the coordinator's review

Owner: Claude (side session, branch `claude/nifty-gates-6337cb`, worktree `nifty-gates-6337cb`). Coordinator reviews and
merges. Rules read first: AGENTS.md section 2, rules 1, 3, 4, 7.

## TL;DR

0. **The champion rule is gone**, as you wanted. In five test seasons without it, champions were still labelled by
   their own strength (four contenders, one building), none sold, and cores were traded no more often than before.

1. **Playoffs now play like playoffs, the same for everyone.** Stage 2 played a playoff game exactly like a
   regular-season game. Real playoffs (2025-26 playoff games against regular-season games between the same 16 teams,
   checked against 13 seasons of the same players) are slower (-2.5 possessions), shoot worse (-1.3 true-shooting
   points, free throws -1.5%), call more fouls (+2.5 per 100, mostly away from the shot) and move the ball less (-1.7
   to -2.6 assists per 100). Stage 2's playoffs now match those. Your instinct that refs let more go is half right:
   free throws per shot barely rise, but more fouls get called overall, not fewer. Regular-season games unchanged.
   **Harden:** no personal playoff penalty. You found the playoff-record sample too small (first version dropped), and
   the larger sample you suggested (every game against playoff teams all season) shows no repeatable personal effect:
   a player's own drop against good teams in odd games does not predict it in even games (correlation -0.03).
2. **Knicks and Magic: pulled toward the analysts (user, 2026-12-02: "pull both of those teams towards the
   analysts").** The value formula aims at a target that is 60% the analysts' order and 40% Basketball Index's impact
   numbers, but can only get there through skill inputs. For each of the 89 analyst-ranked players the gap is now
   added to his value (offense and defense separately), in full this season and half as much each season after, so
   his skills keep driving his rating over time. Brunson 81.8 -> 84.5 (38th -> 18th), Towns 82.3 -> 84.6 (16th),
   Anunoby 79.6 -> 82.7 (32nd); Banchero 77.8 -> 82.1 (119th -> 37th), Wagner 81.1 -> 82.1, Suggs 83.0 -> 79.5
   (29th -> 81st). The rule applies to every analyst-ranked player (one rule, not a Knicks/Magic patch); the biggest
   other moves: Avdija, Adebayo, Sengun, Trae Young, Duren up; Donovan Mitchell, Paul George, Jaren Jackson Jr.,
   Markkanen, Clingan down. Stage 2 games are unchanged by this (they play the skills); the card and the computer
   teams' player values (trades, contracts) follow it.
3. **The Knicks are still "exiting".** The computer teams judge team strength with an older hand-weighted player
   blend, not the card's value (a hidden detail: their roster views drop the ratings model). Feeding them the card's
   value made their team-strength estimate predict real 2025-26 results worse (correlation 0.79 -> 0.73), so I left
   it. By that estimate the Knicks are 14th; with an aging core (29-31) that reads as "exiting". In Stage 2 games
   they play like a top-10 team. Follow-up proposed: a team-strength estimate built on what Stage 2 actually plays.
4. **Checks:** full suite on GitHub Actions on commit 8a167151: 3,214 tests and 75 browser test files, 0 failures.
   Both scorecards identical with the analysts' pull on and off; regular-season games identical with the playoff
   settings (test).
5. **Porziņģis:** the game cannot retire anyone under 35, so he returns next season. He is out for all of 2026-27 with
   an illness (real opening-night report). His rating (85.7, 11th) is a little above his per-minute evidence (19th to
   28th) and shows ability when healthy, as designed. The bigger issue: the AI's team-strength estimate counts him as
   healthy at 37 minutes, so Golden State reads as the league's 6th-best team. Proposed follow-up, not changed here.

## 1. Knicks

### Facts from the game's data
- The 2025-26 champion in the data is New York (`data/research/nba_champions.json`), 53-29, point margin +6.4 a game
  (5th; ESPN box scores in `data/research/game_boxscores_2025_26.json`).
- 2026-27 roster in the data: the top five (Brunson, Towns, Anunoby, Bridges, Hart) are all back; Mitchell Robinson
  left (now Boston); Drummond, Bruce Brown, Eubanks, Agbaji and Bradley are new.
- A new save labels the Knicks **"exiting"** (route "retool before teardown"), 14th in the AI's team strength. The
  user's playtest save says the same.

### Ratings against the evidence (opening day 2026-27)

| Player | Game OVR (rank of 691) | Game OFF / DEF impact | BBI multi-year LEBRON (rank, 500+ min) | Analysts' rank |
|---|---|---|---|---|
| Karl-Anthony Towns | 82.3 (#34) | +2.30 / +1.31 | 4.33 (#20) | 14 |
| Jalen Brunson | 81.8 (#38) | +4.41 / -0.98 | 3.94 (#29) | 11 |
| OG Anunoby | 79.6 (#70) | +0.71 / +2.01 | 3.19 (#48) | 22 |
| Mikal Bridges | 78.3 (#105) | +1.13 / +1.13 | 2.50 (#76) | 64 |
| Josh Hart | 78.0 (#110) | +0.79 / +1.39 | 2.60 (#66) | 82 |
| Miles McBride | 75.2 (#212) | +0.80 / +0.45 | 1.94 (#111) | - |
| Andre Drummond | 75.1 (#226) | -0.19 / +1.38 | 1.55 (#150) | - |
| Landry Shamet | 72.3 (#546) | +0.18 / +0.08 | 1.51 (#153) | - |
| Bruce Brown | 70.3 (#647) | -0.83 / +0.43 | -0.44 (#330) | - |
| Jordan Clarkson | 68.8 (#675) | +0.22 / -1.13 | 0.19 (#280) | - |

Analysts = the mean of ESPN's NBA Rank, The Ringer's top 100 and the Nerd Sesh redraft (the ratings-consensus sources).

### Why they are low
- **Individual ratings:** every starter is below his impact number (0.2 to 1.0 points per 100 possessions) and further
  below the value the game's own formula aims for (60% analysts, 40% impact). Brunson's target is 14th; the formula
  reaches 38th.
- **The formula's misses follow team success.** Over all 408 players the formula is fitted on, its miss correlates
  with the player's 2025-26 team margin at -0.24: players on good teams are under-credited (New York -0.47 per player,
  the most of any team; Detroit -0.33; San Antonio, Cleveland, Boston about -0.2), players on bad teams over-credited
  (Memphis +0.68, Washington +0.67, Utah +0.41).
- **Is that extra impact a player trait?** Measured against the skills, a player's unexplained impact in 2024-25
  predicts his unexplained impact in 2025-26 with a correlation of only 0.13 (190 players; 0.41 between 2023-24 and
  2024-25, which share an older skill picture). So in this data it is mostly context or noise, not something a player
  carries. Raising the Knicks' ratings on it would be changing ratings to hit an outcome (rule 1). Not done.
- **Formula changes tested** (each general, refitted with the fit's own cross-validation): three-point volume paying
  only with accuracy, foul drawing times involvement, passing delivery times involvement, rim pressure times
  involvement, removing plain involvement. Best: out-of-fold accuracy 0.9145 to 0.9153 (no real gain); Brunson,
  Towns, Anunoby moved by 0.1 or less. The formula is at its limit with these inputs. Not changed.
- **Depth matters too:** even with Brunson, Towns and Anunoby moved all the way to the analysts' level, the Knicks'
  roster value would still rank about 15th: their bench in the data (Shamet, Bruce Brown, Clarkson, Kolek, Agbaji) is
  weak by every measure.
- **The engine plays them well:** in two hands-off Stage 2 seasons (Dec 1 runs) the Knicks went 55-27 (+4.8, 4th) and
  about 40-42 (-0.6); Brunson scored 29.1 per 36 at 63% true shooting (real 26.7). So the low number is the AI's and
  the card's estimate, not the games.

### The fix: the analysts' pull (user, 2026-12-02)
`scripts/fit_analyst_anchor.py` stores, for each analyst-ranked player (89: an analyst rank, 200+ minutes of 2025-26
impact data, not a 2025 draftee, not ranked below his impact for age or availability), the gap between the value
formula's own target (60% analysts, 40% multi-year LEBRON) and the formula's value at his 2025-26 inputs, as offense
and defense (`data/canonical/analyst_anchor.json`). `impact_value.anchor_for` adds it to his value: in full for
2026-27, half as much each later season. Every reader of the value follows (card OVR/OFF/DEF, the computer teams'
player values for trades and contracts, today's first engine's team strength); Stage 2 games do not (they play the
skills). `NBA_GM_ANALYST_ANCHOR=0` switches it off for research.

| Player | Before OVR (rank) | After OVR (rank) | Analysts |
|---|---|---|---|
| Karl-Anthony Towns | 82.3 (#34) | 84.6 (#16) | 14 |
| Jalen Brunson | 81.8 (#38) | 84.5 (#18) | 11 |
| OG Anunoby | 79.6 (#70) | 82.7 (#32) | 22 |
| Mikal Bridges | 78.3 (#105) | 79.1 (#94) | 64 |
| Josh Hart | 78.0 (#110) | 78.6 (#106) | 82 |
| Paolo Banchero | 77.8 (#119) | 82.1 (#37) | 34 |
| Franz Wagner | 81.1 (#49) | 82.1 (#38) | 41 |
| Desmond Bane | 78.9 (#93) | 80.3 (#63) | 47 |
| Jalen Suggs | 83.0 (#29) | 79.5 (#81) | 92 |

Who else moved most (89 players change; nobody else does): up: Avdija 79.1 -> 83.1, Adebayo 80.7 -> 83.9, Sengun
79.5 -> 82.5, Trae Young 76.8 -> 79.9, Duren 81.7 -> 84.2, Jaylen Brown 80.8 -> 82.9, Jalen Johnson 81.6 -> 83.6,
Cason Wallace 77.6 -> 80.6, Tobias Harris, Buzelis, Nembhard, Dillon Brooks; Wembanyama 93.5 -> 95.4 (now 1st).
Down: Donovan Mitchell 87.9 -> 84.8, Paul George 82.0 -> 79.2, Jaren Jackson Jr. 82.9 -> 80.3, Markkanen 82.5 ->
80.2, Clingan 84.1 -> 81.9, Hartenstein 83.1 -> 81.2, Fox 83.4 -> 81.4, Embiid 84.7 -> 82.8.
Top 15 after: Wembanyama 95.4, Jokić 94.2, Gilgeous-Alexander 93.4, Dončić 90.7, Antetokounmpo 89.9, Leonard 89.0,
Cunningham 88.8, Haliburton 86.7, Tatum 86.5, Holmgren 86.4, Edwards 86.0, Porziņģis 85.7, Mitchell 84.8, Mobley
84.7, Davis 84.6.
Computer teams' player values (trade/contract worth, league rank): Banchero 153rd -> 45th, Suggs 20th -> 73rd.

Scorecards (Azure, the branch's code with the pull off and on; outputs `output/rp-cards-0`, `output/rp-cards-1`):
byte-identical. Betting-odds test (`validate-season-probabilities --runs 40 --limit 300`, Stage 2): win-probability
Brier 0.1943 (market 0.2077), log loss 0.5734, spread miss 4.17, total miss 5.71 (the same as the S2-DEFAULT run, so
the playoff settings did not move it either). Real-stat report (`calibration_report.py --games 1230`): 21 of 21
league numbers in band, both ways. Stage 2 replays play the skills, and these replays' minutes do not read the value.
Roster value by minutes, team rank: Knicks 17th -> 15th, Magic 9th -> 6th (the Knicks' bench is weak by every measure).

### The AI's team strength (why "exiting")
Unchanged by the pull. The label comes from the AI's projected strength (`transactions.contention_from_features`: a weighted mix of the
rotation's average value, its top three by usage, defense and a primary creator) and an aging core (all five starters
29-31). That strength matches Stage 2's actual results at a correlation of 0.87; refitting its weights to Stage 2's
margins gave 0.873, so the weights are not the problem; the player values are. Golden State is the largest miss the
other way (6th by the AI, about 23rd in Stage 2 play), largely because Porziņģis and Butler count as healthy.

A hidden detail found here: the computer teams' roster views (`roster_forecast.ForecastSnapshot.view`) drop private
keys, including the ratings model, so their team strength uses the old hand-weighted player blend, not the card's
value. Passing the model through was tested and reverted: team strength then predicted real 2025-26 margins worse
(correlation 0.79 -> 0.73; with the analysts' pull 0.75) and Stage 2's own margins slightly worse (0.87 -> 0.86),
and the Knicks fell to 17th (12th with the pull). Whoever builds a Stage 2 team forecast should fix both at once.

## 2. The champion rule

**Removed** (the "deep-run" label rule: a team that won two or more playoff rounds stayed labelled a contender until
the next season's record spoke; `team_planning.window_assessments`).

- It never helped the real Knicks: a new save does not record the real 2025-26 playoffs, so it only ever fired for
  titles won inside the game.
- Five hands-off Stage 2 seasons without it (Azure, seed 20261202, `output/champ-guard-off`): each champion's label the
  next summer came from its own strength. Oklahoma City (2027, 2029), Dallas (2030), Atlanta (2031): "peak"
  (contender), ranked 2nd-4th; the 2028 Lakers, 13th, "entering" (building up). None "exiting" or "rebuilding".
- Champions' cores: of the five most-used players on each champion, one was traded in the year after a title (Dallas
  sent Moses Moody away on July 1, 2030), 1 in 4 titles. The ten-season run with the rule (Dec 1, older code) had 2 in 9
  (Ajay Mitchell, Amari Allen), the same rate. Real champions rarely trade a top-five player within a year.
- Kept: the title promise (a champion keeps its core through the next June 30; your choice of 2026-11-27) and the
  price floor on selling a top-three player after a playoff run (TRADE-CORE). Both protect cores without relabelling
  the team.
- No same-seed run with the rule: the attempt ran out of memory on a small machine, and the rerun was cancelled while
  queued. The comparison above is against the Dec 1 ten-season run.

## 3. Harden and the playoffs

### What the game did
- The card shows a "playoff" rating (`playoff_translation`, fitted 2026-11-19 to playoff game score and Basketball
  Index's playoff talent grades). Harden's is 68.1, 66th, in line with his overall rank (63rd): no boost.
- Stage 2 (the default engine) never read it, and played a playoff game exactly like a regular-season game: in two
  ten-season runs, 1,793 playoff games against 10,720 regular-season games between playoff teams differed by under 0.4
  on every measure (pace, scoring, fouls, assists). Only the coaches' playoff edge differed.

### First version, dropped (user, 2026-12-02: "small sample size")
Commit fef4788e gave each real player his own playoff change from his playoff record (2013-14 to 2025-26), shrunk for
luck (even and odd seasons agreed at 0.33 for shot load, 0.11 for shooting). Reverted in 0ecdea4a.

### Players against playoff-level teams all season (the user's larger sample)
2025-26 game logs, each player's points and free throws per 36 against the 16 playoff teams against the rest
(player field-goal attempts are missing from the game file, so points, free throws, turnovers, assists only). League:
16.8 points per 36 against playoff teams, 17.8 against the rest. A player's own gap does not repeat: odd games against
even games, correlation -0.03 for points and 0.00 for free throws (197 players with 250+ minutes each way in both
halves). So there is no personal "big-game drop" to give anyone from this data; Harden in fact scored more against
playoff teams in 2025-26 (24.8 per 36 against 23.9).

### The playoff game (new, `stage2/playoffs.py`)
Real differences, playoffs minus regular-season games between playoff teams (2025-26 team box scores, 73 playoff
games, 338 regular-season games; bootstrap standard error in brackets), and the same players' playoffs against their
own regular seasons over 13 seasons as a check:

| | Real 2025-26 | 13 seasons, same players | Stage 2 before | Stage 2 now |
|---|---|---|---|---|
| Possessions a game | -2.5 (0.7) | slower every season | +0.1 | -2.5 |
| Points per 100 | -2.9 (1.1) | - | +0.1 | -2.0 |
| True shooting | -1.3 pts (0.6) | -2.2 (tougher opponents included) | 0.0 | -1.2 |
| Fouls called per 100 | +2.5 (0.4) | +2.8, up in all 13 seasons | 0.0 | +2.6 |
| Free throws per shot | +.024 (.008) | +.005 | +.001 | +.012 |
| Free-throw % | -1.5 (0.9) | -1.2 | -0.1 | -1.5 |
| Assists per 100 | -1.7 (0.4) | -2.6 | -0.0 | -2.0 |
| Fast-break points per 100 | -2.2 (0.5) | - | (not in box) | fewer transition chances |
| Turnovers, steals, offensive rebounds, three-point share | no clear change | | 0 | 0 |

Knobs (same for both teams, so who is better still decides who wins): half-court possessions 0.35 s longer,
transition chances x0.85, shot-making -0.035 log-odds on every shot, free-throw chance -1.5 points, non-shooting
fouls x1.45, assisted share x0.93. Fit and check: `scripts/research/s2_playoff_fit.py` (600 Stage 2 games each way,
the same 2025-26 matchups played as regular-season and as playoff games, same seeds).

On the "refs swallow the whistle" idea: in the totals they do not. More fouls are called in the playoffs, every
season; free throws per shot rise only a little, so the extra fouls are mostly away from the shot (more physical
off-ball play, fouls before the bonus, late-game fouling in closer games). Flopping calls are not in any data here.

Scorecards: both are regular-season measures, and regular-season games are byte-identical (test), so neither moves.
Tests: `tests/test_stage2_playoffs.py`; Stage 2 test modules (102 tests) pass.

## 4. Magic

| Player | Game OVR (rank) | Game OFF / DEF | BBI multi-year LEBRON (rank) | Single-season LEBRON 2025-26 / 2024-25 rank | Analysts |
|---|---|---|---|---|---|
| Jalen Suggs | 83.0 (#29) | +1.99 / +1.84 | 2.89 (#56) | 39 / 58 | 92 |
| Franz Wagner | 81.1 (#49) | +2.42 / +0.80 | 3.52 (#36) | 31 / 14 | 41 |
| Desmond Bane | 78.9 (#93) | +2.09 / +0.39 | 2.58 (#70) | - | 47 |
| Paolo Banchero | 77.8 (#119) | +2.10 / -0.01 | 2.75 (#62) | 93 / 96 | 34 |

- Suggs is over-rated by every measure, all on offense: the formula gives him +1.99 against +1.00 measured. He grades
  well across Basketball Index's skill measures (elite on-ball and help defense, good handle, quick release, high
  involvement), but his actual offensive output is modest (18 points per 36, 34% from three). In Stage 2 games he
  produces even less (14.9 per 36): the card disagrees with what the engine plays.
- Banchero: impact numbers rate him about 60th-95th, analysts 34th, the game 119th. The formula penalises his poor
  three-point shooting at high involvement and does not credit his foul drawing much. Stage 2 plays him like the real
  one (23.4 per 36, 8.4 free throws).
- Wagner is a little low (49th vs 36th), within the formula's usual miss.
- The same general formula changes as for the Knicks were tested: Banchero +0.1, Suggs -0.1 at best. Not changed.
- What would move them: see the question below (Banchero would become 37th, Suggs 81st, Wagner 38th).

## 5. Porziņģis

- **Retirement:** `save.should_retire` never retires a player under 35. So the game does not force him out; he misses
  2026-27 (real opening-night report: "Illness, no timeline for a return", out for the season) and comes back for
  2027-28. In the Dec 1 ten-season runs he then played 54-71 games a season at 24-28 minutes in his first year back.
- **Rating:** 85.7 OVR, 11th. Per minute the evidence is strong but lower: multi-year LEBRON 19th, single seasons
  25th (2025-26) and 28th (2024-25); analysts leave him off their top-100 lists (age and availability). The formula
  over-predicts him by about 0.5 (his elite rim-deterrence rating carries a large defensive bonus). That is inside the
  formula's normal miss; the card shows ability when healthy by design, so I left it.
- **Why he shows up so much:** the season preview's injury slide lists the injured by rating, so he heads it; the AI
  values him as the 33rd most valuable asset despite a lost season and a 14.7 health risk; and the AI's team-strength
  view plays him 37 minutes as if healthy.

## Questions for the user

1. The analysts' pull fades by half each season. Keep that, or hold it for longer (or for good)?
2. Porziņģis: should a player out for a whole season with an illness and no return timeline be able to retire before
   35? Today nobody under 35 retires.

## Resume state (done)

- Commits on `claude/nifty-gates-6337cb`: fef4788e (per-player playoff change, reverted by 0ecdea4a), 0ecdea4a (league-wide
  playoff game), 725e5977 (analysts' pull), 8a167151 (champion label rule removed), plus report/board commits.
- Local only (git-ignored): `output/champ-guard-off` (1.4 GB, five Stage 2 seasons without the rule; delete after
  review), `output/rp-cards-0/1` (scorecards), `output/gh-suite/ratings-playtest.md`. The same-seed run with the rule was
  cancelled while still queued (the decision did not depend on it); the earlier attempt ran out of memory, and its
  folder was deleted by mistake while freeing disk (it had run older code, so it was not a clean comparison).
  Analysis scripts are scratch (method above).
- Not changed, proposed as follow-ups: a team-strength estimate built on what Stage 2 plays (and passing the ratings
  model into the computer teams' roster views at the same time); counting players out for the whole season as
  unavailable in that estimate (Golden State with Porziņģis).
