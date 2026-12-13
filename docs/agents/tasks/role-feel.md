# Minutes are people decisions (ROLE-FEEL)

Progress: 5/5 - done, ready for review (Claude Code's own idea, user request "Now impress me with your own idea", 2026-12-13)

Make the existing player-mood system felt where the user acts on it: the minutes sliders. No change to the mood rules, the coach, game results or saves.

## What it does

On your own team's minutes sliders (Home's depth chart and Today's mini chart):
- A small notch on each slider marks the minutes he expects: what his level earns on an average team (the mood model's own monthly expectation, `player_people.expected_minutes`).
- The notch turns gold when the minutes you set would make him say something before the season ends, red when he already has a complaint about his minutes, green when your minutes would settle that complaint.
- While you drag, the substitution preview (Codex's ROTATION-FEEL card) adds one line under each player it names: "Agent calls in Dec", "Goes public in Jan", "Asks out in Mar" or "Settles in Dec". Nothing when nothing changes.
- Hovering a slider: "Expects about 29 minutes, what his level earns on an average team. At 20: agent calls in Dec".
- Other teams' sliders show nothing (their moods stay private).

## How the forecast works

`player_people.role_forecast` runs the complaint ladder's own rules forward one monthly check at a time: his role mood moves 6% of the way to the target your minutes set each game (the team's remaining regular-season game dates), and at each month's first day it is under his line or not; the months under it count toward his voice's wait (patient 3, ordinary 2, outspoken 1); a further step needs a gap of 4; how far he can go depends on his standing, ego and the icon/LeBron cap. The page has a copy (`home-depth.js roleForecast`); both are held to the same cases in `tests/fixtures/role_feel_cases.json`.

What it leaves out, on purpose (said in the docstring): a contract or team-direction complaint can still come on its own, a difficult player can jump ahead after a sharp drop, the user's team hears at most two new words a month, and nightly minutes vary around the slider (the coach, foul trouble, injuries).

## Files

- `player_people.py`: `role_rules`, `role_outlook`, `_checks_after`, `role_forecast` (end of file).
- `save.py`: `morale_report` adds `role_*` fields for the user's team; `morale_role_outlook`.
- `gui/home-depth.js`: notch, tone, title, preview line; `gui/home-depth.css`: notch and line styles; `index.html` cache tags.
- Tests: `tests/test_role_feel.py`, `tests/role_feel.test.cjs`, `tests/fixtures/role_feel_cases.json`; `tests/rotation_feel.test.cjs` mock now answers for the new line.

## Checks

- Copied Miami save (Nov 2, 2026): Aaron Gordon (expects 29) dragged from 28 to 19-20 shows a gold notch and "Agent calls in Dec"; at his own minutes nothing shows. Bobby Portis (patient, expects 18) benched outright: "Agent calls in Mar".
- The new data costs nothing measurable per dashboard refresh (the schedule is already in the save).
- 876 browser tests pass; focused Python tests (see board row). Full Python suite not run.

## Resume state

Done. Awaiting review and the user's approval to commit.
