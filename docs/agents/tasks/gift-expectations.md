# GIFT-EXPECTATIONS: what was expected against what happened

Progress: 6/6 - done, waiting for review

## Report

**What you get** (display only: no game result, random draw or owner decision changes):
- A new year-end recap slide, "Expectations vs. reality": the five teams that beat their preseason forecast by the most, the five that fell furthest short, and your team.
- A "Surprise" column in the record book's Champions table: each season's biggest overachiever.
- On a team's page during the season (after 10 games): "On pace for 41, +5 vs expected".

**Your save:** both finished seasons (2026-27 and 2027-28) already had their forecasts stored, so they show the slide and the column too. Reopen an old recap from the slideshow list.

**One thing to know: two "expected wins" figures.** The owner announces the preseason forecast at the season's first meeting, but judges you (and every coach and general manager) after adjusting it for injuries and departures. Your 2027-28: forecast 30, judged against 33, won 33.
- The slide and the record book compare against the preseason forecast ("what everyone expected"). Your team's row also marks the after-injuries bar.
- The team-page pace line uses the after-injuries figure, the one the owner is judging you on that day.
- The existing Coach of the Year slide shows the after-injuries figure as "Expected W", so it can differ from the new slide for the same team.
- The preseason outlook slideshow shows no win figure (it ranks by team strength), so nothing there disagrees.
- On October 1 the stored figure is still a rough one; the final forecast is set at the season's first review (your 2028-29: 36, then 34). Nothing new shows it before then.

**Screenshots** (main checkout, `output/ui-workbench/expectations/`): `recap-slide.jpg`, `record-book.jpg`, `team-page-pace.jpg`. Taken on a copy of your save (the pace line after simming the copy to late November).

**Checked:** `test_season_expectations`, `test_record_book`, `test_team_page`, `test_season_slides` (58 tests) and all 117 browser test files pass. The full Python suite has not been run.

## Notes for the code
- `season_expectations.py` holds it all. The forecast is the existing `staff_preseason_expectations[season]`; nothing new is stored.
- The slide is added when a recap is served (`season_slideshow_action`), never written into the save.
