# PASS6-PLAN · Pocketed deals, sim to a date, Redirect while building (Pass 6 worker, Opus)

Progress: 7/7 - done; report below, waiting for review

## Report (Dec 15)

**In plain words.** You can now keep a trade for later. "Pocket" in the Trade Builder saves the whole deal (every
team, every player and pick and where each goes, pick protections and swap rights, a name if you want one), legal or
not. Only you see it: no team is told, and no answer is kept. The Trade Room has a new "Pocketed" tab listing them, each
with where it stands today in plain words: "Legal now", "Legal from Dec 30" (and why: "Julian Reese signed recently: he
can be traded from Dec 30."), "Not legal" (what must change, then the date), "Asset moved" ("Christoph Tilly is now with
CHI."), "Player retired" or "Condition changed". Restore puts it back in the Builder as it was; anything gone since is
shown struck through on its team's side with where it went, never silently dropped; a pick condition that no longer
applies is named; the legal line is worked out again for what is left. Home's month calendar now pages ahead (‹ ›,
Today to come back) and marks the trade deadline, the season's last day, the lottery, the draft, free agency and your
pocketed deals' reminder days ("Deal"). A day past a stop the sim must make (the deadline, rookie options, the end of
the regular season, the lottery) is dimmed and its question says where the sim stops and offers that day instead. An
incoming player in an ordinary two-team deal has "Redirect" beside his name: it opens the existing "send him elsewhere"
search over the deal, and "Use this" turns the deal into the three-team version.

**How it works**
- Store: `save["trade_pocket"][team_id] = {version, revision, deals}` (at most 30 a team). A deal keeps its legs
  (`from_team_id`, `to_team_id`, assets with the label they had), the pick conditions, partner and extra teams, name,
  an automatic title ("Deal with BKN and PHI"), `saved_on`, `remind`, `remind_date`, `reminded_on`.
- Actions (`app_actions.dispatch`, new branch only): reads `trade_pocket`, `trade_pocket_restore`,
  `trade_pocket_calendar`; writes `trade_pocket_save`, `trade_pocket_update` (name, reminder), `trade_pocket_remove`.
  Writes carry the list's `revision` and are refused in words when it changed ("Your pocketed deals changed. Refresh
  before changing them again."). A write loads the save from disk, changes only `trade_pocket`, and writes it with
  `write_talk_save` (no restore point; the league is kept for the next read, as after a talk move). They hold the save
  lock but are not in `MUTATING_ACTIONS` (the league does not read the pocket).
- Status: `trade_pocket.deal_status` = what is gone (owner changed, free agent, retired, pick used or moved), then pick
  conditions compiled again (`compile_pick_rules`; one that raises is "no longer applies"), then
  `transactions.trade_legality` on what is left, with holds turned into dates (`signing_trade_hold_until`,
  `recent_trade_hold_until`) and closed trading windows into the next open day (`legal_actions_for_date`, e.g. a hold
  ending after Feb 5 gives "Legal from Jun 17").
- Restore never asks any team: it only fills the Builder (Ask is the fresh read, through the normal evaluate path).
- Reminders, for wiring into the sim stops: `trade_pocket.reminders_due(save, day, active=None) -> list[dict]` is pure
  (nothing written). It returns one notice per deal with the reminder on, not yet sent, and a reminder date on or before
  `day`, unless the deal is still waiting for a later date: `{team_id, deal_id, name, date, state, text}`, `text` e.g.
  "Your pocketed deal “Reese for Markovic” is legal now." (with `active`, the league for that day; without it, a
  date-only wording "could be made from today"). `trade_pocket.post_reminders(save, notices, day)` then marks each
  deal `reminded_on` and adds one private news item (kind `pocket_reminder`, the user's team only; no league event, no
  social post). Call both after a sim day ends, with the save that is about to be written.
- Calendar plan: `trade_pocket.calendar_plan(canonical, save, day, active)` gives the stops in date order (same rules
  `advance_action` applies, called read-only) and the marks; Home asks for it once a save and day, never during a sim.
- GUI: `gui/trade-pocket.js`/`.css` (new): the Pocket question, the Pocketed tab, Restore, the restored line, gone
  tiles. Small hooks: `app-trades.js` (the tab button, the render branch, `TradePocket.afterBuilder`,
  `TradePocket.goneTiles` in `tradeDealSide`), `app-trade-tiles.js` (Redirect beside an incoming player's name),
  `trade-help.js` (`redirectControl`, `redirectBlocked`, the pop-up search), `home-front.js`/`.css` (paging, marks,
  stop-aware question), `index.html` (tags).

**Tests**
- `tests/test_trade_pocket.py` (11): two-team and three-team round trips with a protection and a swap; moved player;
  retired player; a condition that no longer applies; illegal until a date with its reminder (sent once, no league
  event); a hold past the deadline gives Jun 17 and a closed window on Mar 1; revision guard on save, update, remove;
  bad deals refused in words; the page action writes only `trade_pocket`; calendar stops and pocket marks.
- `tests/trade_pocket.test.cjs` (9): the list (marks and words, gone assets, reminder switch, sort headings), restored
  legality words, gone tiles, the Builder deal as pocketed, Redirect control and reasons, wiring, calendar paging
  (‹ › Today, the last month, marks), dimmed days past the stop, no paging during a sim.
- Ran: those plus `test_trade_help_engine_1213`, `test_trade_redirect`, `test_trade_pick_terms`, `test_api_security`
  (68 tests OK, 5 skipped), and every browser test file that reads the changed GUI files (53 files, all pass). The full
  suite has not been run.
- In the game (copies of the Sep 1 and Dec 16 saves, port 8804): pocketed Haliburton for Bishop with a 1-4 protection
  on Sep 1 (Not legal: salaries, and Haliburton tradable from Dec 15); restored it with the protection; Redirect said
  why no reroute works. On Dec 16 pocketed Reese for Markovic ("Legal from Dec 30", "Deal" on Dec 30 in the calendar),
  simmed through Dec 30 from the calendar, it read "Legal now", restored it, Redirect found PHI, HOU, GSW, "Use this"
  made the three-team deal (all accept), pocketed that too. Moved and retired cases checked with deals added to the
  copy. Screenshots: `output/p6-plan/shots-1440x900/` and `output/p6-plan/shots-1280x720/` (calendar in February, the
  question past the deadline, the Pocketed list, a restored deal with a gone player, the Pocket question, Redirect).

**Open questions / for the coordinator**
1. Reminders are not wired: call `reminders_due` + `post_reminders` at a sim day's end (CALL's stops). Until then the
   list shows the reminder switch and day but nothing is posted.
2. `smooth.js` `SAVE_CHANGING` (not mine) does not list the three pocket writes. They change only the pocket, so the
   screens need no refresh, but add them if that list must name every save write. Multiplayer: pocket writes are not
   in `MULTIPLAYER_MUTATIONS` (they are per team, private).
3. A pocket write takes about as long as a talk move (it reads the save from disk: 3-5 s on the big saves).
4. "Use this" in Redirect asks the teams at once (the existing trade-help path, `evaluateBuiltTrade`), as the offer
   card's "Send elsewhere" does. Restore does not ask.
5. Shared scratch folder: the FIT worker used the same session scratchpad (`.../scratchpad/shots/`) and had copied my
   screenshot helper with the same port. At about 16:37 one of my edits replaced the first step of
   `scratchpad/shots/steps.json` (theirs by then), and one screenshot run of mine attached to their headless Chrome
   (port 9347) and ran my Home step (finish the tour, jump to Today, page the month) in their page on port 8803. No
   save was written. They may want to rerun those shots. I moved to `scratchpad/p6plan-only/` after that.


## Objective (the user's words, condensed)
Let the user pocket complete trade proposals, legal or illegal, including multi-team routing, protections and swaps.
Persist them per career. Restore them accurately and revalidate against current circumstances. Handle moved assets
gracefully. Saving a proposal never reserves AI acceptance. Optional reminders when a deal becomes legally available.
Browse future calendar months and simulate to a chosen valid date, respecting every existing required stop and season
boundary. Make Redirect directly available for incoming players while building ordinary trades, wherever the routing
rules allow it.

## What exists (map, Dec 15; Pass 5 worktree line numbers)
- Builder state lives in the GUI (`gui/app-trades.js`: `state.tradePartner`, selected assets per side, multi-team
  `transfers`, pick rules from `gui/trade-pick-terms.js` compiled server-side by `trade_pick_terms.compile_pick_rules`).
  Evaluate = action `evaluate_trade` (two-team or `transfers`), multi-team via `multi_team_trades`.
- Legality: `transactions.trade_legality` (~6068): holds (recently traded/signed), ownership, roster counts, salary
  (`trade_salary_legality`), Stepien, swapped-back picks. `trade_near_legal.py` judges "would they accept if legal".
- Redirect today: `gui/trade-help.js` (~296, "Send X elsewhere") -> `trade_help_action` -> `trade_redirect.redirect_view`;
  stale check `trade_help_check`; "Use this" re-enters the Builder via `evaluateBuiltTrade`.
- Saved per career in the save: `team_trade_blocks`, `team_trade_wants` (with revision), `rotation_pairs`, ... There is
  no saved-trade store.
- Calendar: Home's mini month (`gui/home-front.js` `miniCalendar` ~720, current month only; clicking a future day opens
  "Sim through <date>?" `askSimThrough` ~874 -> `advance({to_date})`). The dashboard and clipboard calendars can step
  months but can't sim. Required stops live in `app_actions.advance_action` (trade deadline, rookie options, postseason
  boundary, lottery) and `save.guard_required_phase_actions` (roster minimum, trade requests, draft, market days...).

## Direction
1. Pocket: a "Pocket" control in the Builder saves the whole proposal (teams, every asset per side or every transfer of a
   multi-team deal, pick protections and swaps, an optional name), stored in the save per career (new key, written
   through an action, with a revision guard like wants). A pocketed list in the Trade Room shows each deal with its
   current status in plain words (legal now / legal from <date> because <reason> / asset moved / player retired).
2. Restore: puts the deal back in the Builder exactly as pocketed, then revalidates: assets no longer owned are shown as
   gone (not silently dropped), pick protections that no longer apply are flagged, legality recomputed. The read of the
   other GM is whatever a fresh check says now (NEGO owns that read; call the same evaluate path). Pocketing never
   tells any AI anything.
3. Reminders (optional per deal): the earliest date the deal could become legal from date-based reasons (signing/trade
   holds, the season's trade dates); a pure function in your module, e.g. `trade_pocket.reminders_due(save, day)`, that
   returns notices and posts a news line. Do NOT edit `save.py`, `sim_watch.py` or `advance_action`: the coordinator
   wires your function into the sim stops the CALL worker is building. Show "Remind me when legal" on the pocketed row.
4. Calendar: month arrows on Home's mini calendar to browse future months (and back to today); clicking a valid future
   day offers "Sim through <date>" as today. Invalid days (past a required stop the sim would stop at, past the season's
   end or a phase boundary) say why, briefly; the existing stops still apply as they do now. Pocketed reminder dates and
   key dates (trade deadline etc.) are marked on the calendar.
5. Redirect while building: an incoming player in an ordinary two-team Builder deal gets a direct "Redirect"/"Send
   elsewhere" action (on his row) that opens the existing redirect read for him and, on "Use this", turns the deal into
   the routed multi-team deal, where the routing rules allow it (say why not otherwise).

## Boundaries
- Worktree `.claude/worktrees/p6-plan` (branch `claude/p6-plan`, from the Pass 5 merge). Commit WIP checkpoints on your
  branch after each meaningful step; the coordinator merges.
- Files you own: a new `trade_pocket.py`, `app_actions.py` (new pocket actions in the dispatch chain only),
  `trade_redirect.py`/`trade_help_actions.py` (only for redirect-from-Builder needs), `gui/trade-help.js`, a new
  `gui/trade-pocket.js` (+ css), `gui/home-front.js`/`.css` (mini calendar only), `gui/app-trades.js` (a Pocket button and
  a pocketed list slot, and the incoming-row Redirect hook: keep edits small and local), `gui/app-trade-tiles.js` (the
  incoming row's Redirect control only), `gui/index.html` (cache tags), new tests.
- Other workers at the same time: NEGO (Builder readout, submit, talks; `tradeReadout`/`tradeEvaluationPanel`), FIT (the
  Trade Room fit section ~2000-2140, `fit-map.js`), CALL (sim stops: `save.py`, `sim_watch.py`, `advance_action`). Don't
  edit their areas.
- No basketball engine or rating changes. Don't modify any live career or the user's playtest saves. Test saves: copy
  with `nba_gm_data.save_copy` into `output/p6-plan/` (check `history_store.path` names the copy's own file).
- Style: `docs/UI_STYLE_GUIDE.md`, `docs/UI_INTERACTION_GUIDE.md` (tables, buttons, contrast, less text).
- Laptop: 16 GB RAM, other workers beside you. Focused tests only (`--workers 1`). At most one game server (port 8804),
  stopped when idle; your own browser tab on your own port.

## Acceptance
- Unit tests: pocket/restore round trip for two-team and multi-team deals with protections and swaps; a moved asset; a
  retired player; an illegal deal with a date-based reason and its reminder date; revision guard; pocketing writes only
  its own key.
- Browser test(s) for the pocketed list and the calendar month arrows.
- In the game on a copy: build an illegal deal (e.g. a recently signed player), pocket it, see its legal-from date,
  restore it after moving the date on, redirect an incoming player. Screenshots in `output/p6-plan/`.
- Report at the top of this file: plain-language summary first, then details, open questions. Then stop.
