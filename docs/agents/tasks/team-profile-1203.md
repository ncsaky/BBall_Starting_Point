# TEAM-PROFILE-1203: redo Team > Profile page

Progress: 6/6 - done, ready for review

Objective: one coherent Team > Profile page; radars drawn exactly like the preseason cards; no repeated cards; only real computed data.
Boundaries kept: not touched: contract talks, tutorial, to-do sidebar, player card ratings.

## Resume state
Done and checked in the game at 1440x900 and 1280x720 (scratch save copy, port 8793, stopped afterwards).
Screenshots: output/tp/shots/ (before-profile-1440x900.jpg, after-profile-1440x900.jpg, after-profile-1280x720.jpg, preseason-card.jpg).
Node browser tests: `node --test tests/*.cjs` = 609 pass, 0 fail (includes new tests/team_profile.test.cjs, 9 tests).

## Before
Four loose cards: Offense and Defense radars (6 hand-picked axes, several sharing one league rank, so the chart showed the same rank for different skills), Four Factors, Weekly Efficiency. No header, no team rating, no players, no coach.

## After (top to bottom)
1. Header: logo, team name, record, standing ("3rd in the East"; "Season not started" before games), head coach (button, opens Staff), four tiles Overall / Offense / Defense / Depth on the game's team scale with league rank and a rank meter.
2. Offense radar and Defense radar side by side: the preseason card's own drawing (SeasonSlideshow.curvedRadar, now exported), 8 real parts each with its real league rank, dashed league-middle ring.
3. Bottom row, four aligned sections: Four Factors (league range charts), Best and worst (3 highest, 3 lowest league ranks as meters), Core players (best six by overall, OVR/OFF/DEF/MPG, sortable table, name opens the card), Weekly efficiency chart with OFF/DEF/NET.

## Merged or dropped
Offense/Defense/Four Factors/Weekly Efficiency cards are now sections of one page (old cards remain for the board). Dropped the old 6-axis radars (shared fake ranks). Radar key labels hidden (repeated the headings). Added: header, best/worst, core players, coach.

## Files
New: src/nba_gm_data/gui/team-profile.js, team-profile.css, tests/team_profile.test.cjs.
Edited: season-slideshow.js (export curvedRadar), app-season-cards.js (profile panel), card-board.js (team-profile card), card-pages.js (Profile layout), window-icons.js (radar icon), index.html (script/css, cache versions), tests/sidebar_pages.test.cjs.
