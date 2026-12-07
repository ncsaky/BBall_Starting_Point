# Research: a "performing under pressure" rating

Progress: done - research only, no code or data changed. Researched 2026-12-07 for PLAYOFF-TRANSLATE step 1.

## TL;DR

1. **Individual pressure performance mostly does not repeat.** In about 30 years of NBA.com clutch data (last five
   minutes, score within five), a player's clutch shooting compared with his own shooting the rest of the time barely
   carries from one season to the next (correlation 0.03 to 0.06), or from his even seasons to his odd seasons (0.04 to
   0.14). In 13 years of playoff elimination games, a player's shooting against his own level in the same series
   repeats at 0.04 to 0.15. Regular-season clutch shooting does not predict elimination-game shooting at all.
2. **Who takes the late shots does repeat.** How much more of his team's shooting a player takes in close late
   minutes is very stable (0.80 between even and odd seasons). That is a tendency (who wants the ball, who the coach
   runs the play for), not a talent, and it explains most "clutch" reputations.
3. **Recommendation:** don't add a full pressure rating that separates many players. A defensible smaller version:
   (a) the same pressure effects for everyone (free throws drop a little late in close games, more for poor
   shooters); (b) a "late-game shot share" tendency built from the clutch data; (c) at most a tiny, heavily shrunk
   personal modifier that only very large samples can move. With current samples no player gets more than about one
   point of shooting percentage from it.

---

## 1. What evidence exists and can be fetched

| Source | What it has | Fetchable? |
|---|---|---|
| NBA.com clutch tables (`stats.nba.com/stats/leaguedashplayerclutch`), page: https://www.nba.com/stats/players/clutch-traditional | Per player and season, regular season and playoffs, 1996-97 to now: clutch minutes, shots, makes, threes, free throws, turnovers, plus-minus. Other definitions are available too (last 2 min, within 3, and so on). | Yes, but only from inside the built-in browser on nba.com. stats.nba.com refuses scripted requests from this machine (as `scripts/research/draft_combine.py` already notes). Running `fetch()` in the page works. Downloads and clipboard are blocked, and so is posting to localhost, so the analysis has to run in the page and return small results. |
| NBA.com overall player tables (`leaguedashplayerstats`) | The same totals over all minutes, used here to get each player's non-clutch level (all minutes minus clutch minutes). | Same as above. |
| ESPN game summaries (`site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event={id}`) | Full box score and play-by-play (period, clock, score, shooter, shot made or missed, free throws, turnovers) for every game. The repo already uses this source in `data/research/game_boxscores_2025_26.json`. | Yes, by script. Playoff game ids come from the ESPN scoreboard by date. Two traps: the same game can appear on two dates, and in 2020 games postponed by the player strike appear as unplayed placeholders. Keep completed games only. |
| ESPN player game logs (`site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/{id}/gamelog?season=YYYY&seasontype=3`) | A player's playoff game log. | Yes. Not needed once all games are fetched. |
| Basketball Reference playoff series pages, Stathead elimination-game finder | Series results and elimination-game splits. | Basketball Reference pages can be read. Stathead's finder is paid. The ESPN route above gives the same flags. |
| Inpredictable clutch win-probability added (https://stats.inpredictable.com/) | Each player's contribution to win probability in close late situations. | Readable. The model is not public. |
| Repo: `data/research/player_playoff_stats.json` | Season playoff and regular-season box totals, 2013-14 to 2025-26 (ESPN). | Has no game-level data, so it can't flag elimination games. |
| Repo: `data/research/game_boxscores_2025_26.json` | 2025-26 ESPN box scores, including playoff events. | One season only. |
| Repo: `data/research/nba_awards_2004_2026.json` | MVP, All-NBA and similar awards. | Has no Clutch Player of the Year (an award since 2022-23). |

**What I built for this research** (scratch only, not in the repo, so it will be cleared):
- All 1,089 playoff games from 2014 to 2026, from ESPN: box scores and play-by-play. Each game has a series state, giving 284 elimination games (46 of them Game 7s).
- NBA.com clutch and overall tables for every season from 1996-97 to 2025-26, regular season and playoffs (120 tables).

If the rating goes ahead, rebuild both as proper `scripts/research/` fetchers with saved outputs.

**Saved (2026-12-07):** the fetched playoff games, the elimination-game rows, the regular-season clutch summary and the
scratch scripts were copied to `output/pressure-research/` (git-ignored, 123 MB) so they survive the scratchpad.

## 2. Does pressure performance repeat?

### What published research says

- **Free throws late in close games drop for everyone, more for weaker shooters.**
  - Cao, Price and Stone (2011), *Performance Under Pressure in the NBA*, Journal of Sports Economics. Free throws from 2002-03 to 2009-10: about 5 to 10 points worse in the final seconds of very close games, with the drop growing for worse free-throw shooters. https://econpapers.repec.org/RePEc:sae:jospec:v:12:y:2011:i:3:p:231-252
  - Toma (2017). Over 2 million free throws: in the last 30 seconds of close games, NBA shooters are 3.1 points less likely to make one. https://econpapers.repec.org/RePEc:sae:jospec:v:18:y:2017:i:6:p:539-559
  - Goldman and Rao (MIT Sloan 2012). Under pressure, tasks that need effort (offensive rebounds) improve and tasks that need concentration (home free throws) get worse. https://www.sloansportsconference.com/research-papers/effort-vs-concentration
  - All of these are league-wide effects. None shows a stable personal "clutch gene".
- **Clutch win-probability added repeats, but mainly because good players play late minutes.**
  - The Math Checks Out (2026), 26 seasons of Inpredictable data: year-to-year R² is 0.26 over 3,244 season pairs. Regular season to the same season's playoffs is only 0.15.
  - The author does not separate clutch skill from overall quality. Box-score quality predicts much of it. https://themathchecksout.substack.com/p/is-clutch-performance-predictable
- **Win-probability clutch metrics did not predict winning.** A Berkeley student analysis of the 2025 playoffs found champions about average in clutch metrics, and players' actual clutch value within 1% of expected. https://sportsanalytics.studentorg.berkeley.edu/articles/clutch-and-leverage.html
- **Playoff risers and droppers are measured, but nobody tests whether they repeat.**
  - ESPN (2018): only Rondo improved in all six counting stats among 157 players. https://africa.espn.com/nba/story/_/id/23388835/these-nba-players-step-their-game-most-playoffs
  - James Pavlicek's analysis, built on Thinking Basketball's "playoff changes" idea: https://www.jamespavlicek.com/projects/project-1-nba-playoff-risers-and-fallers/full-analysis
  - Regression to the mean explains much of "the best players drop most" (Pudaite): https://exceptionalstatistics.substack.com/p/are-the-best-athletes-the-most-likely
- **Baseball's long clutch-hitting literature, for context.**
  - Clutch hitting is essentially uncorrelated year to year. Cramer (1977) and later work call it a mirage, with the caveat that the tests have low power. https://sabr.org/journal/article/the-statistical-mirage-of-clutch-hitting/
  - Baseball Prospectus: David Ortiz swung from +2.7 to -2.7 standard deviations. https://www.baseballprospectus.com/?p=38519

### My own checks

All numbers compare a player with **himself**, so his overall skill and his playstyle drop out. Each figure is also
measured against the league's own clutch change that season: league clutch effective shooting is 4.2 points below
other minutes, and clutch true shooting is 0.5 points below, because late fouling adds free throws.

**Regular-season clutch, NBA.com, 1996-97 to 2025-26:**

| Measure (clutch minus the player's own other minutes) | Next season (pairs) | Even vs odd seasons (players) |
|---|---|---|
| Effective shooting (40+ clutch shots a season) | 0.03 (1,141) | 0.04 (258; median 230 clutch shots per half) |
| Effective shooting (80+ clutch shots a season) | 0.12 (157) | 0.10 (98; median 351 per half) |
| True shooting (50+ shot attempts) | 0.06 (1,090) | 0.14 (250; median 291 per half) |
| Free-throw % (20+ clutch free throws) | 0.08 (1,136) | 0.13 (256) |
| Plus-minus per 48 (60+ clutch minutes) | 0.13 (3,423) | 0.26 (540) |
| **Share of team shots taken (tendency)** | **0.54 (3,423)** | **0.80 (540)** |

What the table means:
- Shooting effect: from the even/odd split, a player needs about 3,000 to 5,000 clutch shots before his clutch
  shooting is half signal and half luck. The most clutch shots anyone has is LeBron James with about 2,000 in 30
  seasons of data, so every player's number has to be shrunk at least 70% toward zero.
- Size of the real spread between players: about one point of effective shooting, at most.
- The plus-minus number repeats more, but it carries teammates and team quality.
- The shot-share tendency is the one strong, stable signal.

**Playoff elimination games, ESPN, 2014 to 2026.** I compared each player's elimination games with his other games in
the same series (same opponent, same playoff conditions). That separates "pressure" from "playoff translation".

| | Result |
|---|---|
| League average in elimination games, all players | Points per 36 minutes -0.06. Game score per 36 +0.2. Minutes +2.2. Shooting against own level: 0.0 points per 10 shot attempts. |
| Players with 34+ minutes a game | Points per 36 -0.7. Game score per 36 -0.5. Shooting -0.2 points per 10 shot attempts. |
| Repeatability of "points above own same-series efficiency", alternating elimination games | 0.15 (169 players with 3+ games a half); 0.08 (65 players, 5+); 0.04 (12 players, 8+) |
| Same, even vs odd seasons | 0.06 (113 players); -0.07 (37) |
| Elimination plus close-out games together (4,430 player-games) | 0.14 (201 players, 4+ a half); 0.05 (127, 6+); 0.06 (46, 10+) |
| Real spread between players, estimated from variance (an upper estimate) | About 0.6 to 0.7 points per elimination game. A player needs about 40 to 60 elimination games for half signal. The most anyone has here is 22. |
| **Does regular-season clutch shooting predict elimination-game shooting?** | **No: 0.04 (154 players, 4+ elimination games); -0.07 (111, 6+); -0.20 (52, 10+)** |
| Playoff clutch shooting against own playoff level, even vs odd seasons | 0.10 (16 players with 30+ clutch shots a half). Far too few players. |
| Last 24 seconds, tied or down 1 to 3, shot to tie or lead | League 33.6% on 420 shots in 13 playoffs. The most any player has is 17 (Harden). |
| Playoff clutch free throws | 78.1%, against 78.9% expected from the same shooters' other free throws (2,809 attempts): a drop of about one point, within noise. Consistent with the small league-wide effect in the papers. |

**Answer to the central question.** The earlier repo finding (playoff drop did not repeat, -0.03) holds here too:
- Pressure shooting has, at best, a very small personal component, about one point of shooting percentage, that
  samples cannot pin down for almost anyone.
- The strongest evidence against a general "big-game" trait: a player's regular-season clutch numbers do not predict
  his elimination-game numbers. If a pressure skill existed, the two should agree.
- What does repeat is who takes the shots (tendency) and overall quality (already in the ratings).

## 3. Reputations against the evidence

Three sources feed the table:
- **Regular-season clutch:** NBA.com career figures. "Eff." is effective shooting in clutch minutes minus his own
  other minutes, adjusted for the league's clutch change. "Shrunk" uses about 4,000 shots of shrinkage. "Shot share"
  is his clutch rate of shots plus turnovers per minute against his own normal rate (1.00 is no change; league
  adjusted).
- **Elimination games (2014-2026 only; earlier games missing):** "vs own" is points scored above or below what his
  same-series shooting would give on the same attempts, per game. "Shrunk" uses 40 games.
- **Late shots:** playoff shots to tie or take the lead in the last 24 seconds, made out of taken.

| Player | Reputation | Clutch eff. raw (shots) / shrunk | Clutch shot share | Elimination games: W-L, ppg (other games), vs own / shrunk | Game 7s (2014+) | Late tie/lead shots | Verdict |
|---|---|---|---|---|---|---|---|
| James Harden | elimination-game dropper | -1.8 (1,035) / -0.4 | 1.14 | 9-13, 21.9 (25.1), -1.4 / -0.5 | 4-4, 18.1 ppg | 5/17 | Direction supports it; the real part is small |
| Jalen Brunson | "Captain Clutch" | +1.1 (459) / +0.1 | 1.29 | 5-5, 21.6 (26.6), +1.5 / +0.3 | 1-2, 14.3 | 2/11 | Supported for taking the shots, not for unusual shooting |
| Kawhi Leonard | big-game riser | -6.3 (593) / -0.8 | 1.22 | 5-4, 25.2 (24.5), -3.5 / -0.6 | 3-3, 22.2 | 3/8 | Contradicted on efficiency; one famous shot |
| Jimmy Butler | "Playoff Jimmy" | -2.6 (813) / -0.4 | 1.34 | 5-7, 23.0 (23.0), +0.4 / +0.1 | 2-2, 24.8 | 5/10 | His rise is shot volume in the playoffs (a role effect), not pressure |
| Stephen Curry | Game 7 performer | -1.5 (1,086) / -0.3 | 1.28 | 10-4, 29.4 (26.6), 0.0 / 0.0 | 4-2, 30.8 | 2/13 | Output rises with volume; efficiency neutral |
| Nikola Jokic | elimination monster | -2.8 (786) / -0.5 | 1.26 | 11-7, 26.0 (27.6), +1.6 / +0.5 | 4-3, 23.7 | 2/8 | Mild support, small sample |
| Joel Embiid | dropper | -0.8 (512) / -0.1 | 1.09 | 7-8, 24.4 (24.9), -2.0 / -0.5 | 1-3, 25.2 | 2/7 | Weak support; injuries confound; playoff clutch 17/62 |
| Shai Gilgeous-Alexander | Clutch Player of the Year | +3.5 (458) / +0.4 | 1.16 | 4-4, 24.0 (26.6), +2.1 / +0.4 | 2-2, 29.5 | 2/3 | Supported, small; his team's clutch record varies by year |
| Donovan Mitchell | big scorer, poor exits | -5.0 (716) / -0.8 | 1.40 | 4-8, 27.7 (27.8), +0.2 / 0.0 | 3-1, 27.2 | 0/3 | Takes the shots; clutch efficiency below his own level; elimination neutral |
| Jayson Tatum | elimination riser (51 in a Game 7) | -1.9 (537) / -0.2 | 1.08 | 11-6, 26.5 (23.9), +0.1 / 0.0 | 5-2, 26.7 | 3/9 | More shots, same efficiency: volume, not pressure skill |
| Paul George | "Pandemic P" | -0.4 (763) / -0.1 | 1.06 | 11-9, 22.4 (23.5), -1.1 / -0.4 | 3-2, 20.2 | 1/3 | Rests on a few bad games; near average |
| Damian Lillard | "Dame Time" | -1.6 (1,090) / -0.3 | 1.24 | 4-7, 26.1 (25.5), +1.3 / +0.3 | 1-0 | 5/14 | Takes the most late shots (Fox Sports: 37 tying/go-ahead shots in the last 30 s, 2012-21); his efficiency is ordinary |
| Kevin Durant | elimination scorer | -4.3 (1,438) / -1.1 | 1.25 | 5-6, 30.7 (29.6), +3.0 / +0.6 | 2-2, 35.5 | 1/12 | The two measures disagree, which shows the noise |
| Luka Doncic | elimination scorer (39 ppg through 2022) | -1.0 (533) / -0.1 | 0.97 | 4-5, 32.8 (30.5), -1.1 / -0.2 | 1-1, 40.5 | 3/3 | Volume rises; efficiency slightly below |
| Anthony Edwards | mixed | +2.0 (461) / +0.2 | 1.16 | 4-5, 26.2 (25.8), -5.0 / -0.9 | 1-0, 16.0 | 1/3 | Elimination shooting poor in 9 games; regular-season clutch good; small samples |
| Tyrese Haliburton | 2025 buzzer-beaters | +3.5 (258) / +0.2 | 1.13 | 3-1, 16.0 (18.1), +1.1 / +0.1 | 1-1 | 6/7 | A hot streak (four late winners in one playoff run); tiny sample |
| Jamal Murray | "Bubble Murray" | +2.4 (480) / +0.3 | 1.15 | 10-5, 25.3 (23.4), +0.4 / +0.1 | 4-3, 23.0 | 2/6 | Mild support; recent games mixed |
| LeBron James | elimination great | +0.9 (1,990) / +0.3 | 1.28 | 8-9, 33.4 (27.8), -0.1 / 0.0 (2014+) | 3-0, 35.7 | 4/14 | Takes on far more load (+5.6 ppg) at the same efficiency: a load rise, not a shooting rise |
| Giannis Antetokounmpo | free-throw doubts | -1.9 (607) / -0.3 | 0.95 | 4-6, 29.0 (28.1), -0.3 / -0.1 | 1-2, 29.0 | 2/4 | Neutral |
| Devin Booker | elimination dropper | -3.0 (690) / -0.4 | 1.13 | 0-5, 23.0 (27.9), -1.8 / -0.2 | 0-1, 11.0 | 0/1 | Direction supports it; only 5 games |
| DeMar DeRozan | regular-season closer | +0.4 (1,424) / +0.1 | 1.30 | 3-7, 20.0 (22.2), +0.2 / 0.0 | 2-2, 23.8 | 0/1 | Takes the shots; neutral efficiency |
| Chris Paul | "Point God" vs choker | +0.2 (1,182) / +0.1 | 1.37 | 5-7, 22.6 (19.3), -0.4 / -0.1 | 2-4, 19.5 | 2/5 | Team results, not his own play |
| Kyrie Irving | "Mr. Clutch" | 0.0 (993) / 0.0 | 1.43 | 5-4, 25.2 (23.2), +3.1 / +0.6 | 1-0, 26.0 | 1/1 | The highest clutch shot share here; ordinary clutch efficiency |
| Jaylen Brown | 2023 Game 7 collapse | +2.1 (434) / +0.2 | 0.88 | 13-8, 20.0 (20.2), +0.8 / +0.3 | 6-3, 18.3 | 3/4 | Contradicted; one extreme game |
| Jrue Holiday | "Playoff Jrue" (defense) | +0.6 (768) / +0.1 | 1.09 | 3-4, 13.9 (15.8), -3.0 / -0.4 | 1-1, 17.0 | 1/1 | Offense contradicts; defense isn't measured here |
| Karl-Anthony Towns | boom or bust | -1.8 (517) / -0.2 | 0.82 | 5-5, 21.6 (18.2), +1.0 / +0.2 | 1-0, 23.0 | 0/2 | Defers late (low shot share) |
| Trae Young | big-shot taker | -0.4 (615) / -0.1 | 1.29 | 2-3, 22.8 (27.2), -5.5 / -0.6 | 1-0, 21.0 | 3/3 | Five games; noise |
| De'Aaron Fox | 2023 Clutch Player of the Year | +1.7 (706) / +0.3 | 1.35 | 3-2, 13.8 (19.6), -1.4 / -0.2 | 1-1, 15.5 | 0/0 | Regular-season clutch is real volume; playoffs tiny |
| Julius Randle | playoff dropper | +1.0 (498) / +0.1 | 0.92 | 1-4, 17.8 (18.5), +1.3 / +0.2 | none | 0/1 | Contradicted at elimination level; a story from a couple of series |
| Ja Morant | (no clear label) | -1.4 (353) / -0.1 | 1.37 | 1-2, 22.7 (26.6), -3.0 / -0.2 | none | 1/4 | Too little data |
| Pascal Siakam | steady | +0.4 (394) / 0.0 | 0.88 | 7-5, 18.5 (18.0), +0.1 / 0.0 | 2-2, 15.0 | 0/3 | Neutral |
| Anthony Davis | (no clear label) | +1.4 (713) / +0.2 | 0.97 | 1-3, 15.8 (25.7), -0.3 / 0.0 | none | 2/2 | 4 games; injury exits confound the scoring gap |
| Russell Westbrook | high variance | 0.0 (1,549) / 0.0 | 1.17 | 7-10, 23.2 (22.0), +0.5 / +0.1 | 3-2, 17.6 | 2/6 | Playoff clutch 31/114 (27%) is poor, but no worse than his usual inefficiency suggests |
| Mikal Bridges | mixed | +1.2 (284) / +0.1 | 0.88 | 1-4, 11.4 (13.9), -2.1 / -0.2 | 0-1, 6.0 | 0/4 | Tiny sample |
| Klay Thompson | "Game 6 Klay" | -3.9 (544) / -0.5 | 0.79 | 9-4, 20.8 (19.2), -1.0 / -0.3 | 3-2, 17.0 | 0/1 | Contradicted on efficiency; the label rests on two famous games |
| Draymond Green | big-game defender | +0.3 (279) / 0.0 | 0.94 | 10-5, 13.5 (11.5), +2.1 / +0.6 | 4-2, 16.8 | 0/1 | Mild support on offense; defense not measured |
| Zach LaVine | poor closer (2022-23) | -7.1 (641) / -1.0 | 1.18 | no elimination games | none | - | The most negative regular-season clutch efficiency here; still only about 1 point after shrinkage |
| Ben Simmons | pressure avoider (2021 passed-up dunk) | +12.1 (109) / +0.3 | 0.75 | 3-3, 13.7 (12.0), +1.4 / +0.2 | 0-2, 9.0 | 0/0 | Real, but as shot avoidance (the lowest shot share), not missed shots |
| OG Anunoby (asked about earlier) | | -2.6 (190, 2012+) | - | 4-5, 10.1 (15.8), -3.3 / -0.6 | 0-2, 4.5 | 3/3 | Poor elimination games in a small sample |

Sources for the reputations and quoted facts (gathered by a helper search; counts in articles often depend on their
date):

- **Harden**
  - CBS on elimination games: 20+ points in 12 of 25, and 1-10 in a stretch of elimination games. https://www.cbssports.com/nba/news/james-harden-reverses-trend-of-late-series-stinkers-but-the-math-doesnt-bode-well-for-game-7
  - CBS on the 2025 Game 7: https://www.cbssports.com/nba/news/james-harden-pulls-yet-another-game-7-houdini-disappearing-act-as-clippers-are-eliminated-by-nuggets
  - Last Word on Sports on his Game 7s: https://lastwordonsports.com/basketball/2026/05/17/james-harden-game-7s/
- **Brunson**
  - Fourth-quarter scoring: https://www.cbssports.com/nba/news/jalen-brunsons-clutch-knicks-heroics-put-him-ahead-of-kobe-stephen-curry-on-playoff-4th-quarter-scoring-list
- **Kawhi Leonard**
  - The 2019 Game 7 shot: https://www.nba.com/news/horry-scale-kawhi-leonard-historic-game-7-buzzer-beater
  - The 2025 Game 7: https://www.cbssports.com/nba/news/nba-star-power-index-lebron-james-double-standard-on-full-display-in-aftermath-of-kawhi-leonards-game-7-dud
- **Butler**
  - On the "Playoff Jimmy" name: https://www.si.com/nba/bucks/onsi/news/jimmy-butler-shrugs-off-playoff-jimmy-moniker-i-just-be-hooping
  - Pavlicek's playoff-change analysis: https://www.jamespavlicek.com/projects/project-1-nba-playoff-risers-and-fallers/full-analysis
- **Curry**
  - The 50-point Game 7: https://www.nba.com/news/stephen-curry-sets-game-7-record-with-50-points-vs-kings
- **Jokic**
  - https://www.eurohoops.net/en/nba-news/1820540/game-7-is-nikola-jokics-playground/amp/
- **Embiid**
  - Inquirer: https://www.inquirer.com/sports/sixers-joel-embiid-tyrese-maxey-nba-playoffs-20240502.html
  - Bleacher Report: https://bleacherreport.com/articles/10076083-joel-embiid-doesnt-play-like-an-mvp-when-it-matters-most
- **Gilgeous-Alexander**
  - https://www.si.com/nba/thunder/onsi/news/shai-gilgeous-alexander-is-the-undisputed-clutch-player-of-year-01kn7y7athmg
- **Tatum**
  - The 51-point Game 7: https://www.nba.com/news/jayson-tatum-sets-game-7-record-with-51-points-as-celtics-overpower-sixers
  - Bleacher Report on elimination games: https://bleacherreport.com/articles/10077102-elimination-game-tatum-is-real-for-jayson-and-the-celtics
- **George**
  - FiveThirtyEight: 40% shooting or worse in 56 of 106 playoff games. https://fivethirtyeight.com/features/whos-the-real-playoff-p
- **Lillard**
  - Fox Sports: https://www.foxsports.com/stories/nba/damian-lillard-trailblazers-clutch-history-weber-state-yaron-weitzman
  - The Ringer: https://www.theringer.com/2021/05/27/nba/damian-lillard-buzzer-beaters-portland-trail-blazers
- **Durant and Doncic**
  - NBA.com Game 7 facts: https://www.nba.com/news/facts-know-game-7-nba-history
  - SI on Doncic in elimination games: https://www.si.com/betting/2022/05/23/luka-doncic-history-elimination-games-game-4-western-conference-finals
- **Edwards**
  - https://www.cbssports.com/nba/news/wolves-anthony-edwards-shakes-off-disastrous-game-7-start-to-climb-yet-another-rung-on-nba-superstar-ladder
- **Haliburton**
  - https://www.cbssports.com/nba/news/tyrese-haliburton-ranks-his-four-playoff-buzzer-beaters-amid-incredible-run-for-pacers
- **Murray**
  - ESPN on the 2020 50-point games: https://africa.espn.com/nba/story/_/id/29776505/jamal-murray-scores-50-again-nuggets-force-game-7-vs-jazz
- **LeBron James**
  - Sports Reference on elimination games: https://www.sports-reference.com/blog/2017/06/lebron-james-when-facing-elimination/
  - NBA.com on his Game 7s: https://www.nba.com/news/cleveland-cavaliers-lebron-james-career-game-7s
- **Booker**
  - https://www.kold.com/2026/04/29/questions-raised-about-devin-booker-after-struggling-thunder-sweep/
- **Paul**
  - Arizona Sports on Game 7s: https://arizonasports.com/nba/phoenix-suns/phoenix-suns-pg-chris-pauls-playoff-history-in-game-7s
- **Irving**
  - The 2016 Finals shot: https://www.nba.com/news/history-finals-moments-kyrie-irving-clutch-3-2016
- **Jaylen Brown**
  - https://bleacherreport.com/articles/10077640-jaylen-brown-celtics-failed-in-game-7-loss-to-heat-we-let-the-whole-city-down
- **Fox**
  - https://www.cbssports.com/nba/news/kings-deaaron-fox-proves-why-he-should-run-away-with-nbas-new-clutch-player-of-the-year-award
- **Thompson**
  - https://www.nba.com/warriors/news-blogs/game-6-klay-20200528
- **LaVine**
  - Benched late after a 1-for-14 night: https://africa.espn.com/nba/story/_/id/35057292/late-benching-bugs-bulls-zach-lavine-play-guy-me
- **Simmons**
  - https://www.si.com/nba/2021/06/21/ben-simmons-joel-embiid-doc-rivers-76ers-game-7-loss

**Pattern.** Most "riser" reputations turn out to be players who take a much bigger share of the shots in big games:
LeBron +5.6 points a game in elimination games, Tatum +2.6, Curry +2.8, Butler's playoff usage jump. Their
efficiency stays the same. Most "dropper" reputations rest on a handful of famous games. Harden is the one big-name
case where every measure points the same way (below his own level in clutch, elimination games and Game 7s, over 22
elimination games). Even so, the reliable part is only about half a point per elimination game.

## 4. Recommendation

**A full "performing under pressure" rating is not defensible from the evidence.**
- Personal pressure effects barely repeat, and the regular-season clutch measure does not predict the elimination-game
  measure.
- Weighting elimination games and final possessions most makes it worse. Those are the smallest samples: a whole
  league produced 420 tying or go-ahead last-24-second playoff shots in 13 years. A rating built mostly on them would
  mostly be luck, and would break the ratings-first rule (it would encode outcomes, not evidence).

**A defensible smaller version, in three parts:**

1. **The same pressure rules for everyone (engine, not a rating).**
   - In the last minute or so of close games, free throws drop about 3 points, more for weak free-throw shooters
     (Cao/Price/Stone; Toma).
   - Stage 2's playoff settings already handle the wider playoff change.
   - Reputations then emerge from real skills: good free-throw shooters, shot creators and big-shot takers look
     "clutch" without anyone being rated clutch.
2. **A "late-game shot share" tendency (strong evidence, can ship).**
   - Each player's clutch shot-plus-turnover rate against his own normal rate, from NBA.com clutch tables: about 1.4
     for Irving, Mitchell, Paul and Morant; about 0.8 for Klay Thompson, Towns and Simmons.
   - It repeats at 0.80 between even and odd seasons. Shrink with about 150 clutch minutes.
   - It belongs in the tendency layer (what a player chooses to do, plus how the coach runs the late offense), not in
     talent.
   - It is the honest form of "wants the ball when it matters", and Simmons's 2021 pass-up shows as a real low
     value.
   - It is used in close late possessions only, and it is visible to the user.
3. **Optional: a personal pressure modifier, tiny and mostly empty.**
   - Default 0 (shown as 50) for everyone.
   - Inputs, all measured against the player's own level:
     - regular-season clutch shooting (shrink with about 4,000 shots);
     - playoff clutch shooting (same shrinkage);
     - elimination-game shooting against the same series (shrink with about 40 games).
   - Final possessions count only as the shots they are, with no extra weight.
   - Elimination games may count up to double per shot. They are the highest-stakes moments, but the shrinkage still
     governs.
   - Effect: shooting percentage on clutch and elimination possessions only, capped at about plus or minus 1 to 1.5
     points. That is the largest real spread the data allows.
   - With today's samples the biggest values would be about -1 point (Durant on regular-season clutch, LaVine,
     Edwards in elimination games) and about +0.5. Most players land within half a point of zero.
   - Before shipping, check that the combined score repeats between even and odd seasons. If it doesn't, leave it
     out.

**Keeping it separate from playoff translation:**
- Every pressure input is measured against the same player's own games under the same conditions: clutch minus his
  other minutes that season, and elimination games minus his other games in the same series.
- Anything playoff style does to all of his playoff games therefore cancels out and stays with the engine-measured
  playoff translation (the plan's steps 2 to 4).
- The engine should apply the pressure modifier only on clutch-time and elimination-game possessions, never across
  all playoff games.

**What the user sees:**
- If the personal modifier stays this small, showing a 0-100 "pressure" rating with a visible spread would break rule
  2.4 (the shown spread would far exceed the effect).
- Better: show the late-game shot share as a tendency.
- Optionally show a plain "big-game record" (elimination-game line and Game 7s) as history, for "people, stakes and
  memory", not as a rating.

## Method notes

- **Clutch:** NBA.com definition, last 5 minutes of the fourth quarter or overtime with the score within 5. "Other
  minutes" is the player's full-season totals minus his clutch totals.
- **League adjustment:**
  - League clutch effective shooting is 4.2 points below other minutes.
  - League clutch true shooting is only 0.5 points below, because late intentional fouls add free throws.
  - League clutch free-throw percentage is 1 to 2 points above other minutes, because good shooters get fouled on
    purpose. This selection effect hides the small choking effect the papers find within the same shooter.
- **Elimination game:** the player's team has lost three games in the series (Game 7s included). Close-out games and
  Game 7s are flagged too.
- **Elimination comparison:** "Points above own efficiency" is points minus two times his same-series true shooting
  (other games) times his shot attempts. Only players with 40+ minutes in at least 2 other games of the series count
  (2,567 player-games).
- **Late tie/lead shots:** field-goal attempts in the last 24 seconds of the fourth quarter or overtime, with the
  shooter's team tied or behind by 1 to 3.
- **Shrinkage constants** come from the split-half correlations: shots needed = shots per half × (1 - r) / r. They are
  rough; the true personal spread may be zero.
- **Data range:** elimination data covers 2014 to 2026 only. Earlier games are missing, so LeBron's, Paul's,
  Durant's and Harden's earlier elimination games (for example the 2012 Finals) are not in the table.
- **Scratch scripts** (temporary): `fetch_playoffs.py`, `build_po.py`, `an_po.py`, `an_po2.py`, `an_po3.py` and
  `cross.py` in this session's scratchpad. The NBA.com analysis ran inside the browser page on nba.com.
