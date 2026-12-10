# Faster save loading (LOAD-SPEED, Dec 9)

Progress: 7/7 - done, committed on `claude/angry-bell-2f26e5`; waiting for review

**Ask (coordinator session, 2026-12-09):** opening a save in the browser game is slow. About 16 look-ups go out at
once; a warm server answered in 6–7 s and a freshly started one in about 26 s. Two look-ups (the draft room and the
team's wants) went out twice. Make it faster without changing any game result: stop the double asks, fix the slowest
look-ups on the server, and ask for what Today shows first.

## What changed

**Page side**
- The draft prospects card and the team-wants card no longer ask the server while the save is still opening (their
  first ask used an empty team and was thrown away a moment later). Each look-up now goes out once.
- Once the save's main snapshot arrives, the page sends Today's own look-ups (calendar, trade market, last box score,
  ratings) at once, before it spends half a second drawing Home. Rooms that are off screen (draft room, team wants,
  roster cut-down, other GMs, owner's job) wait until Today's look-ups have answered, or 4 seconds at most.

**Server side** (same answers, less repeated work)
- Requests that arrive together for the same save now build the league once and share it, instead of each building
  its own copy (this was most of the 26 s on a fresh server). The same goes for reading the save file itself.
- The draft room's lottery-odds note rebuilt the whole league from the save each time (3–6 s); it now reuses the one
  already built. Same text, checked on 5 saves.
- The storylines and the trade market read the shared league instead of building their own. Same output, 7 saves.
- The last game's box score no longer copies the whole league to read two names.
- The player rank tables rebuilt one trait table about 17,600 times per build; now once (2.3 s to 0.1 s, identical).
- The saves list remembers each save's summary until the file changes, instead of re-reading every save on each
  page load (0.6–0.9 s with five saves).
- When the game server starts, it quietly prepares the most recent save in the background, so the first load after
  starting the game is shorter. Skipped for fantasy drafts in progress and for multiplayer-only servers; set
  `NBA_GM_SKIP_WARMUP=1` to turn it off.

## Measurements (copied Wizards save, Feb 2027, same machine)

| | Before | After |
|---|---|---|
| Warm server, Today ready | 4.8–6.0 s | 2.9–3.1 s |
| Warm server, everything loaded | 6.0–7.1 s | 4.2–4.7 s |
| Fresh server, Today ready (page opened at once) | 26.4 s | 10.7–13.0 s (15.7–16.2 s with the warm-up off) |
| Look-ups asked twice | 2 | 0 |

The machine was busy during the fresh-server runs, so those numbers are noisy.

## Checks
- Browser tests: 721 of 721 pass (one source check updated for the storylines line).
- Quick Python suite: 3,509 passed, 0 failed (190 slow tests left out). Full suite not run.
- Equality checks on copied saves for the lottery note, storylines, trade market and rank tables.
- The load's main look-ups (snapshot, trade market, draft room, team wants, storylines) asked ten at once on one copy
  give exactly the answers of asking them one at a time on another copy, with nothing hanging (17 s serial, 4 s
  together on a cold process). The draft room is built under the same per-league lock as the trade values, because
  its lottery note adds pick values to the shared league in place.

## Files
`app_actions.py`, `app_server.py`, `desktop_runtime.py`, `save.py`, `impact_value.py`, `gui/app.js`,
`gui/app-clipboard.js`, `gui/team-wants.js`, `gui/home-front.js`, `gui/index.html`, `tests/home_front.test.cjs`.

## Left for later
- A fresh server still spends about 11 s on first-time work: trade valuations (development upside, playoff value,
  pick wording tables), the save's draft class and prospect estimates. Worth its own pass.
- The player finder (about 0.3 s) recomputes on every call.
- Drawing Home in the page takes about 0.6 s.

## Resume state
Done. Measuring tools stay in the session scratchpad; the base save for timing is `output/ui-workbench/perf_base/`.
