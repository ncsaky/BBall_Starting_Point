# Follow-ups from the 2026-12-02 morning answers

Progress: 7/7 - done, full suite passed, ready for review

Owner: Claude (side session, branch `claude/sharp-blackburn-590945`). Do not merge: the coordinator reviews.

## Report (plain language)

**TL;DR.** All five follow-ups are done, one commit each, except that I changed only **two of the four birth dates**.
For Zach Edey and Nigel Hayes-Davis the other sources agree with the game, and ESPN is the one that looks wrong.
Browser tests and focused tests pass; the lottery mark, hot-seat story and difficulty removal were checked in the game.

1. **Lottery 0.0% rows.** A team the repeat-winner limit keeps from the first pick now has a small (i) beside its name
   in the lottery window and the draft room's odds card. Hovering says "Barred from the top pick by the repeat-winner
   limit: picked first last year." (or "top five two years running, so No. 6 at best"). If it is your team, the line at
   the top of the lottery window carries the same mark.
2. **One difficulty.** The new-save choice, the Settings line and the trade-finder filter are gone; the game screens
   behave as before the beta helpers. The old text game's code is unchanged. Saves still store "normal"; nothing reads it.
3. **Owner switch only at save creation.** There was no switch in Settings, but the "change a setting" action would still
   accept one mid-save. It now ignores it. The office page no longer says "off (Settings > Game)".
4. **"Coach on the hot seat".** It now reads last season's coach reviews: the computer team's coach who kept his job and
   finished furthest short of what his roster was expected to do (8 or more wins per 82, injuries allowed for). Your own
   coach, replaced coaches, legends and reigning champions are left out. One coach is named, as before.
   - A new career's first preseason has no story (there is no review yet).
   - An outlook already saved keeps its old slides; the story appears from the next one built.
5. **Birth dates.** Changed Lindy Waters III (June 28 -> July 28, 1997) and Michael Ajayi (June 23 -> May 23, 2003).
   Done with a small override file applied when the league loads, so the reviewed league file and its lock tests are
   untouched. New saves get the fix.

## Question for the user: two birth dates not changed

| Player | Game | ESPN | Other sources |
|---|---|---|---|
| Zach Edey | May 14, 2002 | March 14, 2002 | NBA official roster (both copies) and Basketball-Reference say **May 14** |
| Nigel Hayes-Davis | Dec 16, 1994 | Dec 6, 1994 | Basketball-Reference says **Dec 16** (a day differs here, not a month) |
| Lindy Waters III (changed) | June 28, 1997 | July 28, 1997 | NBA official roster and Basketball-Reference say July 28 |
| Michael Ajayi (changed) | June 23, 2003 | May 23, 2003 | NBA official roster says May 23 (July copy) and June 23 (October copy) |

The earlier assets report called all four typos in the game's data; for the first two that does not hold. If you want
ESPN's dates anyway, add two entries to `data/overrides/birthdates_2026_12_02.json`.

## Checks
- New or updated tests: `tests/lottery_event.test.cjs`, `tests/test_one_difficulty.py` (replaces
  `tests/test_ai_difficulty.py`), `tests/test_owner_job.py`, `tests/test_season_slides.py` (hot seat, 3),
  `tests/test_espn_player_metadata.py` (birth dates).
- All 583 browser tests pass.
- In the game, on my own server (port 8797, copied saves, since removed): the new-save screen and Settings show no
  difficulty and no owner switch; on a copy of a ten-season league the hot-seat story read "Igor Demir (New Orleans
  Pelicans) went 38-44, 13 wins short..." (owner confidence there sits around 54-56 for every team, so the old story
  could never fire); the lottery window showed the mark and hover text on Indiana. For the lottery check I put the
  copied save on its May lottery date by hand, using last season's records as standings.
- **Full suite (GitHub Actions, commit ff39f892, run 46929890708): PASSED.** 3,396 Python tests, 0 failures, 0 errors,
  86 skipped (the usual local-only-file and needs-review skips); 77 browser test files, 0 failed. 16.2 minutes, about 73
  runner-minutes. Only this report changed after that commit.

## Notes for the coordinator
- `gui/index.html` cache labels changed (`followups-1`) on `app.js`, `app-league-modals.js`, `app-draft-offseason.js`,
  `lottery-event.js`, `executives.js`, `startup.css`, `lottery-event.css`, `beta-helpers.css`: likely small conflicts with
  Codex's `codex/ui-playtest-1202`.
- `HOT_SEAT_GAP` (-8) now lives in `coach_review.py` and Home's hot seats use it too (same number as before).
