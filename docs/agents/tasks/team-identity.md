# Team playstyle identity (a gift for the morning)

Progress: 7/7 - done, waiting for review

**Summary (plain language).** Every team now has a playstyle, said the way an analyst would: one phrase for its
offense and one for its defense ("Heliocentric through Dončić" / "Drop coverage, protect the rim"; "Pace-and-space" /
"Close out hard"; "Paint-first, attack the rim" / "Wall off the paint"). It also names the one or two players the style
runs through, with their own playstyle labels, and shows six small bars ranking the team in the league: pace, threes,
rim attempts, ball movement, offensive glass and defensive pressure (hover a bar for its number).

- **Team page:** the two phrases sit in the header beside the record; a compact "Playstyle" block (built around + the
  bars) sits in the middle column between the standings and the staff. The page still fits 1667×926 with no scrolling.
  To make room, the standings rows are 1px shorter (20px) and the staff rows 7px shorter (27px, smaller faces).
- **Home:** a strip under your depth chart on the Roster screen ("Your team"). I chose the Roster screen over Today
  because Today is the essentials and already full, the Roster screen had a large empty area under the chart, and the
  playstyle is about the roster. When the chart needs the room (a tall view such as Contracts), the strip steps aside;
  the full version is always on your own team page.
- **Standings / game preview line:** skipped. A phrase beside every standings row would be clutter at Today's density.

The words tell the league apart: 26 different offense phrases and 23 different defense phrases across the 30 teams of
the test save (Washington, Dec 3, 2027). They read right for the known styles there: Oklahoma City is heliocentric through
Gilgeous-Alexander with the league's top ball pressure and pace; the Lakers run through Dončić at a slow pace with drop
coverage; New Orleans runs through Zion and is first in rim attempts; Houston crashes the offensive glass; Miami switches; Detroit, the
Clippers and Utah blitz and hedge ball screens (the engine's coverage call for their rosters under their coaches).

## Where the words come from (AGENTS.md rule 4)

`src/nba_gm_data/team_identity.py`. Every measure comes from what the engine plays or writes:

- **The season so far** (box scores): possessions per game; share of shots from three and at the rim (and the twos in
  between); assists per made shot; how much of the team's shots, free throws, turnovers and half its assists one or two
  players carry; offensive rebound share; turnovers forced per 100 possessions; blocks per opposing rim attempt;
  opposing rim and three-point attempt shares; free throws allowed per shot.
- **The engine's own inputs for the roster the coach plays now** (the Stage 2 player cards the possession loop reads,
  weighted by the coach's planned minutes): pace habit and transition preference, shot menu (rim, short and midrange,
  three; off a pass or self-created), usage, offensive-rebound pull and crash habit, ball pressure and steals, rim
  protection and blocks, closeouts, defensive fouling.
- **Ball-screen coverage**: the engine's own pick-and-roll call (`stage2.screens.coverage_probabilities`) run over the
  team's screen pairs under its head coach's scheme (`stage2.schemes`: drop less and trap more, or switch more). That is
  where "Drop coverage", "Switch-heavy" / "Switch-everything", "Blitz and hedge ball screens" and "Show and recover" come
  from. Box scores do not record coverages, so these come from the engine's call only.

Each measure is placed against the league (a z-score among the 30 teams). The season's and the inputs' are blended by
games played (the season counts half after 8 games, about 70% at 20 games), so a team has an identity before its first
game ("Projected playstyle") and reads from what it has done by midseason. The phrases are picked from the most
distinctive measures: the strongest leads, a second one that speaks for something else follows, never more than one
comma. A star-dominated team always leads with its hub ("Heliocentric through X" for the most extreme, "Runs through X"
otherwise; a big with a post label is a "Post-hub", another big a "Big-man hub"). Milder versions ("Spread the floor",
"Active hands", "Protect the rim") keep a team from being described by a style it only leans toward. Deterministic:
the same save gives the same words.

The bars rank the same blended measure; the hover shows the season's number so far. Early in a season a team's rank
can sit a spot or two away from where its raw number alone would put it, because the roster's habits still count.

## All 30 teams (test save, Dec 3, 2027, about 20 games in)

| Team | Offense | Defense | Built around | Pace, threes, rim, ball movement, offensive glass, pressure (rank) |
|---|---|---|---|---|
| ATL | Live in the midrange | Protect the rim | Ty Jerome (Shot-Creating Sharpshooter); CJ McCollum (3PT Shot Creator) | 13, 15, 25, 21, 23, 10 |
| BKN | Let it fly from three, grind-it-out half court | Active hands, foul-prone | Nolan Traore (Slasher); Paul George (Ball-Hawking 3PT Mid-Range Menace) | 28, 2, 27, 13, 20, 8 |
| BOS | Runs through Randle, crash the offensive glass | Stay home, no frills | Julius Randle (Glass-Cleaning Bulldozing Post Bully); RJ Barrett (Playmaking Slasher) | 24, 14, 9, 26, 1, 18 |
| CHA | Let it fly from three, share-the-ball motion | Foul-prone, physical | Brandon Miller (3-Level Off-Screen Shooter); Coby White (Slashing Sharpshooter) | 12, 1, 29, 1, 22, 27 |
| CHI | Paint-first, attack the rim | Stay home, no frills | Norman Powell (Slashing Off-Screen Shooter); Matas Buzelis (3PT Slasher) | 17, 19, 2, 9, 8, 17 |
| CLE | Pace-and-space | Close out hard, foul-prone | Donovan Mitchell (3-Level Offensive Engine); Jarrett Allen (Glass-Cleaning Lob Threat) | 6, 9, 20, 19, 25, 16 |
| DAL | Inside-out, few threes | Shot-blocking backline, pack the paint | Cooper Flagg (Glass-Cleaning Mid-Range Slasher) | 5, 29, 10, 28, 3, 22 |
| DEN | Paint-first, attack the rim | Close out hard | Cam Whitmore (High-Flying Post Bully); Aaron Gordon (2-Way Pick & Popper) | 20, 21, 6, 20, 7, 23 |
| DET | Five-out, drive-and-kick | Blitz and hedge ball screens, ball-pressure | Cade Cunningham (2-Way Slashing Playmaker) | 11, 11, 4, 14, 11, 4 |
| GSW | Five-out, drive-and-kick | Ball-pressure, force turnovers | Brandon Williams (Playmaking Slasher); Brandin Podziemski (Shot-Creating Board Enforcer) | 23, 5, 14, 8, 15, 3 |
| HOU | Crash the offensive glass, grind-it-out half court | Blitz and hedge ball screens, shot-blocking backline | Alperen Sengun (Post-Scoring Point Center); Kevin Durant (Shot-Erasing Slashing 3-Level Scorer) | 26, 25, 17, 17, 2, 15 |
| IND | Heliocentric through Siakam, grind-it-out half court | Run shooters off the line | Pascal Siakam (2-Way Power-Finishing Stretch Four) | 27, 10, 21, 27, 18, 7 |
| LAC | Midrange shot-makers, up-tempo | Blitz and hedge ball screens, pack the paint | Keaton Wagler (Board-Hunting Shot-Creating Playmaker); Brandon Ingram (Slashing 3-Level Scorer) | 7, 27, 15, 12, 26, 14 |
| LAL | Heliocentric through Dončić, grind-it-out half court | Drop coverage, protect the rim | Luka Dončić (Glass-Cleaning 3-Level Offensive Engine); Collin Sexton (Slashing 3-Level Scorer) | 25, 8, 11, 7, 10, 6 |
| MEM | Let it fly from three, crash the offensive glass | Pack the paint, concede threes | Fred VanVleet (2-Way 3PT Shot Creator); GG Jackson (2-Way 3PT Slasher) | 15, 4, 19, 23, 5, 29 |
| MIA | Push in transition, paint-first | Switch-everything, no free throws | Bam Adebayo (2-Way Power Finisher); Giannis Antetokounmpo (2-Way Bulldozer) | 2, 23, 3, 5, 30, 9 |
| MIL | Push in transition, midrange shot-makers | Pack the paint, concede threes | Trae Young (Shot-Creating Playmaker); Brayden Burries (Shot Creator) | 3, 18, 24, 11, 27, 12 |
| MIN | Five-out, drive-and-kick | Drop coverage, protect the rim | LaMelo Ball (Glass-Cleaning Slashing Offensive Engine) | 18, 12, 8, 16, 17, 11 |
| NOP | Runs through Williamson, paint-first | Wall off the paint | Zion Williamson (Post-Scoring Bulldozer); Jeremiah Fears (Shot-Creating Slasher) | 22, 30, 1, 30, 9, 19 |
| NYK | Spread the floor, take care of the ball | Drop coverage | Jalen Brunson (3-Level Offensive Engine) | 29, 7, 23, 18, 24, 20 |
| OKC | Heliocentric through Gilgeous-Alexander, inside-out | Ball-pressure, force turnovers | Shai Gilgeous-Alexander (Ball-Hawking 3-Level Offensive Engine) | 1, 28, 7, 25, 19, 1 |
| ORL | Paint-first, attack the rim | Switch-everything, run shooters off the line | Paolo Banchero (Glass-Cleaning Bulldozing Post Bully); Franz Wagner (2-Way Slashing Post Bully) | 16, 24, 5, 22, 6, 13 |
| PHI | Runs through Brown, midrange shot-makers | Drop coverage, protect the rim | Jaylen Brown (2-Way Post-Scoring Mid-Range Menace) | 10, 22, 22, 29, 12, 25 |
| PHX | Share-the-ball motion, grind-it-out half court | Run shooters off the line, drop coverage | Devin Booker (Playmaking Mid-Range Menace); Jalen Green (Slasher) | 30, 6, 28, 6, 16, 30 |
| POR | Move the ball | Drop coverage, protect the rim | Ja Morant (Playmaking Slasher) | 8, 16, 12, 3, 13, 24 |
| SAC | Let it fly from three, move the ball | Drop coverage, pack the paint | Darius Acuff Jr. (Slashing Table Setter); James Harden (Playmaking Bulldozer) | 14, 3, 18, 4, 28, 28 |
| SAS | Push in transition | Run shooters off the line, shot-blocking backline | De'Aaron Fox (2-Way Playmaking Slasher); Anthony Davis (2-Way Power Finisher) | 4, 20, 16, 15, 21, 5 |
| TOR | Share-the-ball motion, midrange shot-makers | Ball-pressure, force turnovers | Scottie Barnes (Shot-Erasing Slashing Point Forward); Kawhi Leonard (Ball-Hawking Post-Scoring 3-Level Scorer) | 19, 13, 30, 2, 29, 2 |
| UTA | Midrange shot-makers, take care of the ball | Blitz and hedge ball screens | Keyonte George (Playmaking 3-Level Scorer); Jaren Jackson Jr. (2-Way Stretch Four) | 21, 17, 26, 10, 14, 26 |
| WAS | Midrange shot-makers, crash the offensive glass | Show and recover | AJ Dybantsa (Slasher); Alex Sarr (Rim Runner) | 9, 26, 13, 24, 4, 21 |

26 different offense phrases and 23 different defense phrases across 30 teams.

## Files

- New: `team_identity.py`; `gui/team-identity.js`, `gui/team-identity.css`; `tests/test_team_identity.py`,
  `tests/team_identity.test.cjs`.
- Small hooks: `app_actions.py` (the `team_identity` action; `team_page_payload` adds `identity`; the league table is
  built once per save revision, about a second, outside the shared read lock); `gui/team-page.js` (two calls: header
  phrases and the block); `gui/home-depth.js` (one line: the strip under your chart, never on another team's chart);
  `gui/index.html` (tags).
- `player_archetype.py` is only read (its labels for "Built around").

## Tests

- `tests/test_team_identity.py` (9): made-up z-scores and made-up box scores map to the expected phrases; the box-score
  measures are computed right; the blend moves from inputs to the season with games; a new save gives all 30 teams
  identities from inputs alone, the same every run, with at least 10 different offense and 8 defense phrases; the team
  page and the `team_identity` action carry it. `tests.test_team_page` still passes.
- `tests/team_identity.test.cjs`: the drawing (escaping, ranks, fill, "projected", no number when there is none) and
  the wiring. All browser tests pass. The full Python suite was not run (the coordinator runs it on GitHub).

## Screenshots

In the session notes folder (`side-session-notes/.../team-identity-shots/`): `1-team-page-okc.png`,
`2-team-page-was-your-team.png`, `3-home-roster-screen.png`, `4-home-strip-closeup.png` (1667×926).

## Not done / for the coordinator

- In the headless shots at 1667×926 the left sidebar draws over the left edge of the team page pop-up (the team's name
  and the first depth column are hidden). It was already like that before this change; the team-page-everywhere session
  is working on the page's stacking.
- The blend's 8-game half-point and the coverage pairing (bigs defend the screener, guards and wings the ball, a
  league-average handler) are stand-ins, documented in the module.
- Speed: on Home the identity is asked for once per sim day, after the sim ends (never during one): about a second of
  server time, not on the sim's path.
