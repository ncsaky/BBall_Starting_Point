# Players as people, part 5: teammates

Progress: 2/7 - built and unit-tested; screens and the season run next

Owner: Claude (side session, branch `claude/elastic-poincare-ed2ff3`), started by the coordinator 2026-12-01 on the
user's approval of part 5. Design: `players-as-people-design.md` section 3a; parts 1-4: `players-as-people-build.md`.

## Boundaries

New `teammates.py`, `tests/test_teammates.py`; small hooks in `player_people.py` (mood line, waiting list, count,
the calm rule for "asked out over a teammate"), `player_talks.py` (room routing, the request line, talk-down promise),
`save.py` (three calls: per game, per playoff game, monthly); `gui/player-talk.js` and `.css`, `gui/index.html`
versions. Not `trade_talks.py` (another chat).

## Resume state

- 2026-12-01: module, hooks and 20 focused tests written and passing. Next: existing people tests, a real save month
  (speed), the GUI check, the multi-season frequency run on Azure.
