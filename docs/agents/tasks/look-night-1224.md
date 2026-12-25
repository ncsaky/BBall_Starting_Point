# Moving screens to the new look (night of Dec 24)

Progress: 7/7 - all pieces in one copy on port 8856; full engine suite passed (4,789 run, 0 failed, 92 skipped); bracket spacing fixed after it, styling only, browser tests rerun

The user, Dec 24, 1:40 am: "Wire in more of the design buddy's work like in the finder. I like using it as the standard going forward for how we do UI/UX work in the future. Need to do our home page, the staff and prospects and their cards, the other teams pages, the side bar and bottom bar styling, starting slideshows, and I haven't even considered the free agency or draft or playoffs yet. The trade block and wants."

Look: `docs/UI_LOOK_STANDARD.md`. Base for both workers: `5d7b9bba` + `worktrees/day-trade/output/day-all-4.patch`. Nothing is committed, merged or uploaded without the user's yes.

| Worker | Screens, in order | Files |
|---|---|---|
| Design-Buddy | 1 Trade Finder onto the base · 2 extension talks (approved picture, never built) and the same layout for free-agent talks · 3 trade block and trade wants | `trade-desk*`, `contract-talks*`, `extension-window.css`, `player-strip.*`, `app-trades.js`, `team-wants.js` |
| Look worker | 4 sidebar and bottom bar · 5 other teams' pages · 6 prospect cards and staff cards · 7 Home, look only | sidebar and bar styles, `team-page.*`, `team-floor.*`, `home-*`, `app-staff.js`, `coach-desk.*`, prospect screens |

Waiting for the user to choose a layout first, not built tonight: the season slideshow, free agency, the draft, the playoffs, any new order on Home.

## Accepted patches (apply in number order on day-all-4)
- 1 Trade Finder: `worktrees/palate-player-card/output/look-1-finder.patch`, sha1 298e308e. 1,260 browser tests and 18 trade test files pass; full suite not run.
- 2 Contract talks (extensions and free agents): `worktrees/palate-player-card/output/look-2-talks.patch`, sha1 99ab9583, goes on after 1. 1,265 browser tests and 14 talks test files pass; full suite not run. The older signing page (players the talks don't cover) and the cap sheet keep their old look.
- 3 Trade block and wants, as two tabs of the Trade Room: `worktrees/palate-player-card/output/look-3-trade-lists.patch`, sha1 11f9fc19, after 2; then 3b, the prospect card's College page: `look-3b-prospect.patch`, sha1 6119ecc4. 1,275 browser tests and 6 trade list test files pass; full suite not run. No approved picture existed: the user should look at the tabs, the tick box in place of Add / On block, and the form on the right.
- 4 Sidebar and bottom bar: `worktrees/small-ui-1211-11ed5e/output/look-4-frame.patch`, first version sha1 a21bc17b; a new version is coming (a sidebar note wrapped to three lines).
- 5 Other teams' pages: `worktrees/small-ui-1211-11ed5e/output/look-5-teams.patch`, first version sha1 06bef7f2; 1,253 browser tests pass. Asked: one-line status notes; whether stand-in starters showed 0 minutes before too.
- 6 Prospect and staff lists, coach card, Hire and fire: `look-6-cards.patch` (same folder as 4), sha1 c2af57c8.
- 7 Home, look only: `look-7-home.patch`, sha1 4b29a30a. 1,253 browser tests pass on 4 to 7.
- All together: `look-all-1.patch` in the same folder, sha1 52f204b9, against `5d7b9bba`. 1,274 browser tests pass. Play it on port 8856 ("look-all"), saves in that worktree's `output/look-play`.

Older faults found on the way (not from tonight): a stand-in starter is listed at 0 minutes (plan minutes are read before the stand-in gets any); clicking a rival's coach says "That coach is no longer available".

For the user to decide: one line per story in Storylines would need a wider column. rival pages now scroll down (the old pop-up fit one screen). Fine, or one screen moving sideways?

Combining: the two workers' patches clash only in `index.html` (the list of loaded files).

Plan for the morning: all accepted patches together in one copy on its own port; 8846 stays the plain update.
