# RATINGS-PLAYTEST-1202: the user's ratings notes from the Dec 1 playtest (Knicks, Harden, Magic, Porziņģis)

Progress: 6/8 - waiting for the champion-rule runs on Azure

Owner: Claude (side session, branch `claude/nifty-gates-6337cb`, worktree `nifty-gates-6337cb`). Coordinator reviews and
merges. Rules read first: AGENTS.md section 2, rules 1, 3, 4, 7.

## TL;DR

CHAMPION_TLDR

1. **Harden in the playoffs: fixed, as a rule for everyone.** The default engine (Stage 2) played every player exactly
   the same in the playoffs as in the regular season. It now uses each real player's own playoff record (2013-14 to
   2025-26): Harden takes about 4% fewer shots and shoots slightly worse in the playoffs; Kawhi Leonard shoots better.
   Only the part that is really his (not luck) is kept. Regular-season games are unchanged to the last digit.
2. **Knicks: you are right that the game rates them low, but no single rating is wrong by the evidence I can use.**
   Each of their five starters sits 15 to 45 places lower in the game than in Basketball Index's impact numbers, and far
   below where analysts rank Brunson (11th) and Towns (14th). The cause is how the game turns skills into an overall
   value: it systematically under-credits players on winning teams (the Knicks most of all) and over-credits players on
   losing teams. I tested whether the extra impact the Knicks' players show is a lasting player trait: in the data it
   mostly does not carry from one season to the next, so raising their ratings would break the ratings-first rule.
   In actual Stage 2 games the Knicks play well (55-27 and about 40-42 in two test seasons). Decision for you below.
3. **Magic: the evidence backs you.** Suggs is 29th in the game, 56th by impact numbers, about 90th with analysts.
   Banchero is 119th in the game, 62nd by impact, 34th with analysts. Four general formula changes I tested moved them
   by 0.1 at most, so the gap is between Basketball Index's skill grades and the outcome evidence. Same decision as
   the Knicks.
4. **Porziņģis:** the game cannot retire anyone under 35, so he returns next season. He is out for all of 2026-27 with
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

### The AI's team strength (why "exiting")
The label comes from the AI's projected strength (`transactions.contention_from_features`: a weighted mix of the
rotation's average value, its top three by usage, defense and a primary creator) and an aging core (all five starters
29-31). That strength matches Stage 2's actual results at a correlation of 0.87; refitting its weights to Stage 2's
margins gave 0.873, so the weights are not the problem; the player values are. Golden State is the largest miss the
other way (6th by the AI, about 23rd in Stage 2 play), largely because Porziņģis and Butler count as healthy.

## 2. The champion rule

CHAMPION_SECTION

## 3. Harden and the playoffs

### What the game did
- The card shows a "playoff" rating (`playoff_translation`, fitted 2026-11-19 to playoff game score and Basketball
  Index's playoff talent grades). Harden's is 68.1, 66th in the league, in line with his overall rank (63rd): no boost.
- Stage 2 (the default engine) never read it: a playoff game used the same player cards as a regular-season game,
  apart from the coaches' playoff edge. So a documented decline could not show. (Today's first engine reads the
  playoff rating in its team features; it is no longer used for new saves.)

### Evidence (all players, 2013-14 to 2025-26 playoffs vs the same seasons' regular season)
- League: true shooting falls 1.7 points in the playoffs, shot load (shots + free throws + turnovers per 36) 2.6%.
- Harden over 5,410 playoff minutes: shot load 25.7 to 23.8 per 36 (-7%, league -2.6%), true shooting .609 to .581
  (-2.8 points, league -1.7), points per 36 26.3 to 23.2.
- How much of a player's own change is real: splitting each career into even and odd years, the two halves agree at
  0.33 for shot load and 0.11 for shooting. From that, a player keeps tau^2 / (tau^2 + noise / volume) of his own
  change: about 0.43 of his shot-load change at 1,000 playoff minutes, 0.80 at Harden's 5,400; for shooting 0.18 at
  500 attempts, 0.57 for Harden.

### What changed
- `scripts/fit_playoff_change.py` builds `data/canonical/playoff_change.json` (393 players). `stage2/playoff_change.py`
  reads it; in play-in and playoff games each card takes the player's shot-load multiplier on how often he ends
  possessions and his shooting change on every make chance. Made-up players and players with no playoff record:
  no change. The league-wide drop is not added: tougher opponents already bring it.
- Results (shrunk): Harden x0.960 shot load and -0.6 true-shooting points; Klay Thompson x0.928; Joel Embiid x0.934 and
  -0.8; Kawhi Leonard x1.005 and +1.6; Jalen Brunson x1.098 (he takes on more) and -0.5; LeBron x1.017 and +0.6;
  Jimmy Butler x1.063; Nikola Jokić x1.024 and -1.2.
- In-engine check: 120 playoff-phase Cleveland games, Harden's shot load fell 2.8% (target 4%, within the noise);
  a deliberate +5 true-shooting test moved high-volume guards +5.4 to +5.9 points and centres +2.2 to +2.4 (free
  throws are not shifted), so the conversion is about right for guards and a little light for bigs.
- **Honest size:** the evidence says Harden's personal playoff drop is real but modest; most of the "playoff dropper"
  reputation is the drop everyone has. The rule gives him exactly what his record supports.
- Scorecards: both are regular-season measures and regular-season games are byte-identical (test), so both are
  unchanged by construction; not re-run.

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

QUESTIONS

## Resume state

- [x] Worktree set up (.venv link; Basketball Index store and analyst lists linked from the main checkout, git-ignored;
      injury history file copied, git-ignored).
- [x] Facts from the game's data; probes of every player's rating against the evidence (scratch scripts in the session
      scratchpad, not committed).
- [x] Playoff change: evidence script, Stage 2 hook, tests (commit fef4788e).
- [ ] Champion label rule: guard on / off runs on Azure (`output/champ-guard-on`, `output/champ-guard-off`, 5 seasons,
      seed 20261202, Stage 2; started 2026-12-02 ~00:00, queued behind other chats' jobs).
- [ ] Report, board row, full suite on GitHub Actions.
