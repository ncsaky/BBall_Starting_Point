# Player banner: playstyle label, trophy case, injury, closest players, ratings fit (UI notes 6, 10–13)

Progress: 8/8 - done, committed on claude/player-banner-7a7569 (not pushed or merged)

## Summary

The player card's banner now says what kind of player he is, in 2K's build-name style ("Glass-Cleaning 3-Level Point
Center", "Playmaking Clamp Thief", "Backline Rim Runner"). Beside the label sits a row of small ribbons, one for each
award and a cup for each title, with the award and season on hover. When he is hurt, a red line under his draft
line says what the injury is, when he is due back and about how many games that is. The career tab has a new
"Closest players" strip: the three players most like him in size, skill and playstyle, with headshots, and a click
opens that player's card. The ratings page's Offense tab no longer scrolls.

- Note 13 (label): `src/nba_gm_data/player_archetype.py`, read from the engine's own inputs (the same 64 skills,
  physical tools and tendencies the sim uses). 160–170 different labels across about 700 players.
- Note 12 (closest players): `src/nba_gm_data/player_similarity.py` and the `player_closest` action.
- Note 11 (trophy case): `hall_of_fame.trophy_case`: real awards to 2025-26, the save's own awards, titles from both.
- Note 10 (injury): `app_actions.current_injury`, shown with the game's red injury cross.
- Note 6 (Offense tab): rows 2px tighter and smaller heading gaps on that tab only (`player-page.css`).
- GUI: `gui/player-banner.js` and `gui/player-banner.css`; hooks in `app-player-card.js` (two lines) and
  `player-career.js` (one line).

## The playstyle label

Grammar, the same as 2K's: **[defense word] [second-skill word] [core noun]**, at most 7 words (the longest today is
5). Every word means one thing; hovering the label lists each word's meaning.

How a player is read:
- **Size group**: guard, wing or big (a power forward counts as a big when his offensive role is roll man or
  versatile big). Habits are compared within his size group, so a center who takes a few threes is not called a
  shooter just because centers rarely shoot.
- **Skills**: his league percentile in 26 skill groups built from the engine's inputs (three-point shooting, midrange,
  touch, finishing above the rim, contact finishing, post, handle, driving, passing, cutting, screening, both
  kinds of rebounding, perimeter, interior and team defense, steals, and the physical tools).
- **Habits**: what he chooses to do, from his tendencies (how often he has the ball; how much he shoots threes,
  midrange or at the rim; drives, passes, posts up, rolls or pops, cuts, crashes the glass, gambles for steals).
- Each core noun gets a score from his skill plus how often he does it. The best one names him; the next-best
  offensive skill (if strong enough) gives the front word; a strong defensive or rebounding trait gives the first
  word. A defensive identity takes the lead only when it clearly beats his offense and he is not a primary
  ball-handler.

Core nouns (offense): Offensive Engine, 3-Level Scorer, Sharpshooter, Off-Screen Shooter, 3PT Shot Hunter, Spot-Up
Shooter, Shot Creator, Mid-Range Menace, Playmaker, Point Forward, Point Four, Point Center, Table Setter, Slasher,
Bulldozer, Rim Runner, Lob Threat, Power Finisher, Putback Pro, Cutter, Post Scorer, Post Bully, Pick & Popper,
Stretch Four, Stretch Five. Defense: Clamp Thief, Lockdown Defender, Perimeter Defender, Versatile Defender, Ball Hawk,
Lock & Board, Board Enforcer, Glass Guardian, Rim Protector, 3 & D Guard / Wing, Stretch Anchor. Front words:
Stretch, 3PT, Mid-Range, Mid-Post, 3-Level, Shot-Creating, Playmaking, Post-Scoring, Rim-Running, Bulldozing,
Power-Finishing, High-Flying, Slashing. Defense words: 2-Way, Ball-Hawking, Backline, Shot-Erasing,
Glass-Cleaning, Board-Hunting. Plain fallbacks when nothing stands out: Combo Guard, Utility Wing, Backup Big.

### Labels in the test save (Washington, Dec 3, 2027)

| Player | Label |
|---|---|
| Victor Wembanyama | Backline 3-Level Point Center |
| Shai Gilgeous-Alexander | Shot-Erasing 3-Level Offensive Engine |
| Nikola Jokić | Glass-Cleaning 3-Level Point Center |
| Luka Dončić | Glass-Cleaning 3-Level Offensive Engine |
| Tyrese Haliburton | 3-Level Offensive Engine |
| Jalen Brunson | 3-Level Offensive Engine |
| Donovan Mitchell | 3-Level Offensive Engine |
| Cade Cunningham | Shot-Erasing Slashing Playmaker |
| James Harden | 3PT Playmaker |
| Ja Morant | Playmaking Slasher |
| Stephen Curry | Playmaking Off-Screen Shooter |
| Klay Thompson | Off-Screen Shooter |
| Sam Hauser | Off-Screen Shooter |
| Duncan Robinson | Off-Screen Shooter |
| Kevin Durant | Shot-Erasing Slashing 3-Level Scorer |
| Kawhi Leonard | Ball-Hawking Post-Scoring 3-Level Scorer |
| Anthony Edwards | High-Flying 3-Level Scorer |
| Jayson Tatum | 2-Way 3PT Slasher |
| Giannis Antetokounmpo | 2-Way Bulldozer |
| Zion Williamson | Post-Scoring Bulldozer |
| Lauri Markkanen | 3PT Bulldozer |
| Joel Embiid | Mid-Post Bully |
| Karl-Anthony Towns | Glass-Cleaning Stretch Post Scorer |
| Alperen Şengün | Post-Scoring Point Center |
| Domantas Sabonis | Post Scorer |
| Draymond Green | Shot-Erasing Point Forward |
| Jalen Duren | Glass-Cleaning Power-Finishing Post Bully |
| Rudy Gobert | Backline Rim Runner |
| Walker Kessler | Backline Rim Runner |
| Steven Adams | Board-Hunting Rim Runner |
| Jarrett Allen | Glass-Cleaning Lob Threat |
| Daniel Gafford | Lob Threat |
| Mitchell Robinson | Board Enforcer |
| Clint Capela, Donovan Clingan, Zach Edey | Rim Protector |
| Brook Lopez | Stretch Anchor |
| Chet Holmgren | Stretch Versatile Defender |
| Kel'el Ware | Stretch Glass Guardian |
| Alex Caruso | Playmaking Clamp Thief |
| Dyson Daniels | Playmaking Clamp Thief |
| Herb Jones | Clamp Thief |
| Luguentz Dort | Lockdown Defender |
| Mikal Bridges | Slashing Lockdown Defender |
| OG Anunoby | Ball-Hawking 3 & D Wing |
| Jrue Holiday | 3 & D Guard |
| Jalen Suggs | Ball-Hawking 3 & D Guard |
| Josh Hart | Playmaking Lock & Board |
| Cooper Flagg (rookie) | Glass-Cleaning Mid-Range Slasher |
| Dylan Harper (rookie) | Playmaking Lock & Board |
| Cameron Boozer (rookie) | Glass-Cleaning Slashing Post Bully |
| AJ Dybantsa (rookie) | Slasher |
| Darryn Peterson (rookie) | Shot-Erasing Slasher |
| Stefan Joksimović (2027 rookie, Washington) | Playmaker |

Checks named in the task: Jokić reads as a passing center, Gobert as a rim-running rim protector, Curry as a
movement shooter who also creates, Caruso as a thief who can pass, Anunoby as a 3-and-D wing, Gafford and Allen as
lob finishers, and rookies get real labels (not a blank). Most common labels: Spot-Up Shooter (about 65 players) and
Rim Runner (about 55), both under 10% of the league.

Open questions for the user: Markkanen as "3PT Bulldozer" is arguable (his drives are physical, but he is first a
shooter). Labels follow this season's ratings, so they can change during a save (Curry reads "Slashing Offensive
Engine" on the opening-day league and "Playmaking Off-Screen Shooter" in the test save).

## Closest players: the measure

Each player is a set of league percentiles in four blocks:
- **Size and athleticism** (7): size, length, mass, strength, speed, agility, vertical.
- **Skill** (17): three-point, midrange, touch, above-the-rim finishing, contact finishing, post, handle, driving,
  passing, cutting, screening, offensive and defensive rebounding, perimeter, interior and team defense, steals.
- **Playstyle** (16): how much he has the ball and what he does with it: three, midrange and rim shares, drives,
  passes, post-ups, pull-ups, movement shooting, rolls, pops, cuts, crashing the glass, gambling, seeking contact,
  pace.
- **Production** (5): points, rebounds, assists and steals-plus-blocks per 36 minutes, and true shooting, from this
  season (8+ games and 80+ minutes) or his last real season; players with neither skip the block.

The gap between two players is the root-mean-square difference in each block, averaged with weights size 1, skill 1,
playstyle 1, production 0.35, so production nudges but never decides. Shown likeness = 100 − gap. Ties are broken by
player id, so the answer is the same every time. Building every profile takes about 0.4 s and is cached with the
save's read context.

| Player | Closest three (likeness) |
|---|---|
| Nikola Jokić | Alperen Şengün (80), Karl-Anthony Towns (80), Joel Embiid (75) |
| Rudy Gobert | Mark Williams (86), Zach Edey (84), Walker Kessler (82) |
| Stephen Curry | Darius Garland, Jamal Murray, Jalen Brunson |
| Alex Caruso | Lonzo Ball, Kris Dunn, Caleb Martin |
| Mikal Bridges | Cam Johnson, Brandon Miller, Nickeil Alexander-Walker |
| OG Anunoby | Moses Moody, Derrick Jones Jr., Trey Murphy III |
| Clint Capela | Andre Drummond, Ariel Hukporti, Kevon Looney |
| Jarrett Allen | Daniel Gafford, Jalen Duren, Mark Williams |
| Brook Lopez | Myles Turner, Jay Huff, Nikola Vučević |
| Klay Thompson | Antonio Reeves, Lindy Waters III, Gary Trent Jr. |
| Tyrese Haliburton | Immanuel Quickley, De'Aaron Fox, Scoot Henderson |
| Jayson Tatum | Cade Cunningham, Jaylen Brown, Brandon Miller |

## Trophy case and injury

- Trophy case: titles (a cup), MVP, Finals MVP, Defensive Player of the Year, Rookie of the Year, Sixth Man, Most
  Improved, All-NBA and All-Defensive teams (ribbons, coloured by award). All-Rookie teams and the coach's award are
  left out. Real ones come from `data/research/nba_awards_2004_2026.json` (so awards before 2003-04 are missing for
  older players), the save's from `league_awards` and the season history; titles from real champions and the
  save's franchise ledger. Checks: Curry 18 (4 titles, 2 MVP, Finals MVP, All-NBA), Jokić 13, Durant 18, Caruso 4,
  Joksimović 0.
- Injury: today's injury from `injury_events` with the expected return date and games left (days ÷ 2.4, the same
  reading as the game's other injury marks). Shown only while he is out.

## Offense tab (note 6)

At a 1667×926 window the Offense tab overflowed by 12–25 px (more when the banner has a mood or injury line). It now
fits with about 35 px to spare; Defense, Physical and Tendencies already fit. At a smaller 1440×860 window the
Offense tab still scrolls (about 45 px), as it did before.

## Tests

- `tests/test_player_archetype.py`: made-up profiles get the right core noun, the same answer every time, plain
  fallbacks, word meanings, no repeated words; on the real league: well-known players, labels at most 7 words, 120+
  distinct labels with none covering 10% of players, same labels twice.
- `tests/test_player_similarity.py`: zero to itself, symmetric, production counts less, missing production
  skipped, ties by id; well-known players' matches on the real league; same answer twice.
- `tests/test_player_banner_payload.py`: trophy case (real plus save honours, order, exclusions) and current injury.
- `tests/player_banner.test.cjs`: the banner and closest-players markup.

## Resume state

Done. Commit on `claude/player-banner-7a7569`. Test save copy and launch entry removed.
