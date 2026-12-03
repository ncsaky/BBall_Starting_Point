# NEW-SAVE-1202

Progress: 6/6 - done, at review (changes uncommitted)

Objective: four playtest notes on the New Save team picker and the arena background: (1) payroll bar on one league-wide scale, (2) coach / GM / owner traits as small bars, (3) neutral background for "Random team", (4) championship banners on the right of the arena picture.

Boundaries: startup-team-preview.js, startup.css, startup-backdrop.js, arena-banners.js, team_previews.py, index.html cache versions, their tests.

## Report
TL;DR
- Payroll bar: full width is now the league's highest payroll ($236M), same for every team; the track is shown faintly so a smaller payroll is visibly shorter. Cap, tax and apron lines stay (faint).
- Coach, GM and owner now show small gold bars (coach: rotation management, player relations, game management, and a "More" drop-down with five more; GM: the documented traits; owner: spending). Random team shows a plain dark blue background, no arena.
- Banners now hang to the right of the scoreboard, spilling left only when there are too many.

Details
1. Bug was `flex: grow` on segments, which always filled the bar. Now the segment strip's width is payroll / league max, and a faint track marks the rest. Ticks beyond the scale are hidden.
2. Only engine-used traits: coach traits from the head-coach slot (coach_cards.TRAIT_HELP lists their effects, shown as hover text); GM savvy / urgency / patience / loyalty only where the research file documents them (others are drawn per save seed, so cannot be previewed: a team like Chicago shows no GM bars); owner spending from his tax habits (frugal / average / pays to win). Owner patience is drawn per save seed, so it is not shown. Coach name vs traits: the preview shows the real coach name (staff profile) while the traits come from the gameplay head-coach slot (a fictional name), as already the case for coach style; unchanged.
3. Random team: no arena shows (removed the randomly chosen arena); the arena is hidden and the body background paints.
4. Banner layout: right of the scoreboard first (packed tighter, never below 1.12 x size), spill to the left of the scoreboard only for what does not fit (e.g. Boston's 19).

Screenshots (output/new-save-1202/): mil-traits-expanded.jpg, uta-payroll-scale.jpg, bos-payroll-banners.jpg, random-neutral.jpg, ingame-banners-right.jpg.
Measured bar fill: UTA 83.5%, BOS 89.7%, OKC 96.9%, CHI 78.3%, MIL 76.6%.

Tests: `node --test tests/start_screen_preview.test.cjs tests/arena_banners.test.cjs` 8/8 pass (arena test updated to the right-first layout); `unittest tests.test_team_previews` 5/5 pass (one new). No full suite run.

## Resume state
Done. Cache versions bumped: startup.css, startup-team-preview.js, startup-backdrop.js (newsave-1202), arena-banners.js (hall-3).
