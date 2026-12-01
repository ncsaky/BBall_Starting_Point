# APPJS-SPLIT: Codex's UI edits, then split gui/app.js into page files

Progress: 8/8 - done, in review (not merged)

## Objective
1. Review Codex's uncommitted UI playtest edits (`~/.codex/worktrees/1532`, branch `codex/ui-playtest-annotations`) with before/after screenshots; keep the good ones on this branch as one commit. Codex's folder is left untouched.
2. Split `src/nba_gm_data/gui/app.js` into one file per page or feature area plus a small shared core, loaded in order from `index.html`. A pure move: no behaviour or look changes. Browser tests updated to read the right files; every sidebar page clicked through with no console errors.

## Boundaries
Branch `claude/appjs-split` (worktree `.claude/worktrees/appjs-split`), from `origin/main` 9444b978. Files: `src/nba_gm_data/gui/*`, `tests/*.cjs`, Python tests that read `app.js`, this file, the board row. Not merged; the coordinator merges.
Test server: `appjs-preview` (port 8772) in the main checkout's `.claude/launch.json` (local, uncommitted), saves copied into `output/appjs/saves/` of the worktree (copies of the UI-polish stage saves `st_camp`, `st_preseason2`; never the user's live save).

## Step 1: Codex's edits (done)
How: Codex's working tree = the Nov 27 Claude preview baseline (already on main, so ignored) + Codex's own edits. Only Codex's own edits were reviewed. Screenshots taken with headless Chrome on the copied `st_camp` save (Boston, Oct 1 2027, preseason), the same steps before and after.
Screenshots: `output/appjs-split/codex-shots/` in the main checkout: `before-*.png`, `after-*.png`, side-by-side in `compare/`.

All kept (each was one of the user's Nov 27 playtest notes and looks right):
| Change | Verdict | Screenshot |
|---|---|---|
| Sidebar: phase heading and "Opening night is Thursday" line removed; to-do list moves up | keep | `compare/sidebar.jpg` |
| Power rankings: heading centred, table moved toward the middle | keep | `compare/outlook-power.jpg` |
| Preseason outlook: headings and content centred, continuity legend centred | keep | `compare/outlook-*.jpg` |
| Last season's leaders: an "i" bubble on each heading with the rule (30 games; 3 three-point tries or 2 free throws a game for the percentages; matches `season_slides.py`) | keep | `compare/outlook-leaders.jpg` |
| Depth chart: no rule under the last row | keep | `compare/outlook-your-team.jpg` |
| Player page: portrait 40% larger inside its frame | keep (rule moved to `player-page.css`, see below) | `compare/portrait-zoom.png` |
| Hotspots: two caption lines reserved so the courts don't jump between tabs | keep | `compare/player-hotspots.jpg` |
| Health table: header rule no longer steps past the table edges | keep | `compare/player-health.jpg` |
| Board tables (Set The Roster etc.): header rule ends at the table edge | keep (rule moved to `card-pages.css`) | `compare/set-roster.jpg`, `compare/*-head.png` |
| Next-step button: its two lines centred together, no gap | keep | `compare/dock-button.jpg` |
| Opening roster: more room on the two-way places heading row | keep; the "centre the heading" half has no visible effect (heading still left-aligned) | `compare/roster-moves-zoom.png` |
| League ticker text at normal row size (was tiny) | keep | `compare/home.jpg`, `compare/ticker.jpg` |
| Sidebar to-do: divider keeps its colour on hover | keep (not visible in still shots) | none |
| Extension analysis: "If He Leaves" tab removed; empty years left blank in the succession timeline | keep | `compare/extension-succession.jpg` |
| Succession names open the player's card | keep, **fixed**: did nothing inside Contract talks (which now hosts this panel); one line in `wireExtensionAnalysis` wires them | `compare/succession-click.jpg` (Derrick White's card opened) |
| Old extension builder: "Longest deal" replaced by "Preferred length" | keep (that page now shows only where Contract talks doesn't apply) | none |
| Extension analysis: title and tabs on separate rows | keep, harmless: scoped to the old extension page, so it does nothing inside Contract talks | none |

Dropped: nothing. Not taken: Codex's two "design review" notes (negotiation ranges, now done by CONTRACT-TALKS; teaching the rating scale) and the open payroll-animation note. They are notes, not code.
Fixes on top: three rules moved to the stylesheets the browser tests require (`full-pages.css` holds only full-page rules; `extension-window.css` only extension-page rules); cache versions bumped. Browser tests 511 pass, 0 fail.
Seen in passing, not Codex's: going straight to Opening Roster can show "Available during Cutdown" until its roster loads (a timing gap); the test server's market check dims the sidebar while it runs.

## Step 2: the split
How: `app.js` is cut at function boundaries into consecutive pieces, kept in their original order, each loaded by
`index.html` right after `app.js` (and before `assets-desktop.js`, as before). Joined in load order (minus one header
comment line per new file) the files are byte-for-byte the old `app.js`; the cutting script checks this at every
step. Keeping the order matters: a few functions are defined twice (`dashboardPlayerCard`, `freeAgentPlayerCard`:
the later copy wins, as before) and a few listeners are attached while the file loads. Files sit flat in `gui/` so
the package's `gui/*` rule still ships them.
Tests: `tests/app_source.cjs` joins `app.js` + `app-*.js` in `index.html` order; the 56 browser tests that read
`app.js` and five Python tests (`test_extension_builder_payload`, `test_free_agency_room_payload`,
`test_gui_concept71`, `test_gui_concept74`, `test_keep_stars`) read that joined source, so moving a function between
files never breaks a test.
Steps (one commit each): A = the tail (extensions .. helpers); B = trades .. league pop-ups; C = phase pages ..
phase actions; D = tutorial .. season cards. Live check after each: every page open in that phase and the main
pop-ups, on copied saves (preseason, draft, free agency, playoffs), no console errors.

Merging other branches afterwards: a one-line hook another session adds to `app.js` will conflict when the function
it sits in has moved. Find the function (`grep -n "function NAME(" src/nba_gm_data/gui/app*.js`) and put the line
there. Known one: RECORD-BOOK (`claude/priceless-wright-5d7886`) adds a `season-record-panel` line inside
`seasonCommandDashboardMarkup`, which is now in `app-season-cards.js`.


## The new layout (load order; all in `src/nba_gm_data/gui/`)
| File | Lines | What it holds |
|---|---|---|
| `app.js` | 1,134 | the shared core: game state, page elements, saved settings, startup wiring, server calls, saves, multiplayer, refreshing the home data |
| `app-tutorial.js` | 357 | game tutorial, first-run welcome |
| `app-sim.js` | 1,321 | loading each view's data, simulating and its progress display, slideshow triggers, deadline and postseason prompts |
| `app-shell.js` | 512 | drawing the app: start screen, multiplayer lobby, phase routing, dashboard and tabs, team colours |
| `app-season-cards.js` | 2,096 | season dashboard cards: identity, heat maps, standings, games, opponent, sortable tables, efficiency, prospects, awards, staff, minutes, development, league wire |
| `app-phase-pages.js` | 977 | franchise journey, fantasy draft, quick player cards, playoff stats and injuries |
| `app-draft-offseason.js` | 837 | draft and lottery, offseason stops and checklist, Set The Roster |
| `app-free-agency.js` | 916 | free-agent market, offer builder, signing page, cap sheet, sign-and-trade |
| `app-cutdown.js` | 350 | opening roster and two-way places |
| `app-phase-actions.js` | 471 | staff retention, phase wiring, fantasy draft actions, rotators |
| `app-trades.js` | 1,528 | trade room, market, builder, finder, payroll effects, offers |
| `app-clipboard.js` | 930 | phase windows, draft-night playback, free-agency room panels, waivers, signing cards |
| `app-player-card.js` | 1,067 | player page: ratings, injury map, hotspots, layers, career, card windows |
| `app-staff.js` | 548 | staff room |
| `app-league-modals.js` | 726 | league and calendar views, settings, player finder, box scores, photo credits, issue reports |
| `app-extensions.js` | 621 | contract extension window and analysis tabs |
| `app-modal.js` | 290 | the shared pop-up renderer |
| `app-dashboard-blocks.js` | 2,330 | dashboard building blocks: starting five, rotation, player and contract tables, standings, calendar, development charts, playoff bracket, dashboard wiring |
| `app-format.js` | 134 | number, grade and date helpers |
| `app-trade-tiles.js` | 661 | trade asset picking, deal tiles, offer and evaluation cards |
| `app-helpers.js` | 612 | shared helpers: tables, league events, labels, money, busy state, confirm, toast, escaping |

Proof of a pure move: `app.js` + each `app-*.js` minus its first (header) line, in `index.html` order, is
byte-identical to `app.js` before the split (commit c6d04aa0); every file also parses on its own.

## Follow-ups noticed (not done here)
- Two functions are defined twice (`dashboardPlayerCard`, `freeAgentPlayerCard`); the earlier copies are dead code.
- Going straight to Opening Roster can show "Available during Cutdown" until its roster loads.
- Opening roster: Codex's "centre the two-way heading" has no visible effect.
- `scripts/verify_contract_security_ui.cjs` and `scripts/verify_waiver_ui.cjs` (old one-off checks) load only
  `app.js` into a fixture page; they'd need the page files too if anyone runs them again.
- The extension-page price fix (board Next up 1: Haliburton extending at about half his salary) was parked behind
  Codex's work; it is unblocked now.

## Results (final)
- Browser tests: 511 pass, 0 fail, 1 skipped (the usual one). Python tests that read the app source: 42 pass.
- Live check on the `appjs-preview` server with copied saves: every page open in that phase plus player page tabs,
  contract talks analysis, settings, player finder, league leaders and trade finder, on preseason (`st_camp`),
  draft (`st_draft`), free-agency (`st_fa_open`) and playoffs (`st_playoffs`) saves. No script errors. Shots:
  `output/appjs-split/pages-final/` in the main checkout. The only server refusal was the year-end recap asked for
  mid-playoffs ("not available yet"), which the test forced.
- A laptop crash interrupted the last commit; after restart the uncommitted step D was rechecked (byte-identical,
  every file parses) and committed.
