# PASS6-PLAN · Pocketed deals, sim to a date, Redirect while building (Pass 6 worker, Opus)

Progress: 3/7 - pocket store, status and actions done; building the Trade Room pocket list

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
