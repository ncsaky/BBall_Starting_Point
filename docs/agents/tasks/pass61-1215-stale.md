# PASS61-STALE · Stale trade screens and late answers (Pass 6.1 worker, Opus)

Progress: 10/10 - done: report at the top, ready for review

## Report

**TL;DR**
- After any trade, signing, release, waiver claim or draft, every open trade screen catches up within a second or two: moved pieces are struck through with what happened, the deal is checked again (privately), and talks the move ended close in place with the reason. Screens nothing touched stay exactly as they were.
- The server now checks every trade again against the league as it is right before it goes through, so a stale screen (or a page that fakes "they accepted") can never complete a trade.
- Late answers (worked out before a move) are never shown as current: a late Check is not kept, a late talk answer whose deal lost a piece is shown as ended, and a late Finder list is marked.

### What changed for the player
You can leave a negotiation open, open player cards from it, take another team's deal in the offers list, and come back: the screens you left now show what the trade did to them, in plain words ("2037 R1 IND went to DEN in a trade: it is out of this deal.", "This talk has ended. 2037 R1 IND went to DEN in a trade."). Talks the trade ended stay where they were in the list, closed, with the reason, instead of vanishing. Finder results with a traded player are marked and can't be opened. Player cards and a team page you had open redraw. The same happens after computer teams trade during a sim, and after releases and signings.

### Cases: before and after
Driver: `output/p61-stale/drive.mjs` (headless Chrome), steps in `output/p61-stale/steps/`, logs in `output/p61-stale/logs/`, screenshots in `output/p61-stale/shots/`. Copies of p61_was_feb05 (Feb 5 2035, deadline day) unless said; 1440x900 unless said. Before = Pass 6 code (cases 1-7) or the shared branch without my changes (cases 8-9).

| # | Case | Before | After |
|---|---|---|---|
| 1 | Nested: ATL talk open in the Trade Room, then Avdija's card, then Mokoena's card, then the offers list, accept DEN's deal (takes the IND 2037 1st, IND 2035 2nd, Hines, Kessler), then back down the stack | The moved IND 2037 1st still sat in the deal with no mark; Check said "Pick pick_future-ind-2037-1-own is not owned by WAS." (`rA4`, `rA5`) | Toast: "Trade completed. ATL talks closed: their deal used the 2037 first-round pick."; the ATL card stays in the list, closed, that line last, no live buttons (`aA3_inbox_at_toast`). Mokoena's card redraws without "Call DEN". Back in the Builder: ATL talk "Talks over" with "This talk has ended. 2037 R1 IND went to DEN in a trade."; both picks struck through, "Traded to DEN" (`aA6_builder_back`; 1280x720: `aA7_6_builder_back`) |
| 2 | Accepting a talk in the offers list ends another talk that used the same pick | The other talk vanished without a word; for ~5-10 s the list still showed the finished talk and the overtaken one with live buttons (`rA3`, `rB2`) | The list as it is now goes up with the toast (before Home's refresh); the overtaken talk stays in place, closed, with why (`aA3_inbox_at_toast`) |
| 3 | Late Check: Check held 15 s on the server; DEN's deal accepted meanwhile | The late answer was kept as the deal's read; reopening the Builder dropped the moved pick without a word and kept the old "Close" read of a different deal (`rB4`) | The late answer is not kept. Line over the deal: "2037 R1 IND went to DEN in a trade: it is out of this deal. The rest of the deal was checked again." with a fresh private Check of what is left ("Well short") (`aB4_builder_reopened`, `logs/aB.log`) |
| 4 | A deal ATL turns down, sent with "accepted" flags set by the page | The trade went through without asking ATL | Refused: "ATL won't do this deal now. Things have changed since it was checked." (`logs/aB.log` E1; also a unit test on a real league) |
| 5 | Late Make offer: ATL's answer held 15 s; DEN's deal accepted meanwhile | ATL's old answer was drawn as current; the moved pick was dropped from the deal without a word (`rC`) | The talk is drawn as ended: ATL's "That doesn't work for us." then "This talk has ended. 2037 R1 IND went to DEN in a trade."; the offers list that answer carried leaves out the talks the move ended; the pick is struck through in the deal (`aC2_inbox_after_late`, `aC3_builder_after`, `logs/aC.log`) |
| 6 | Finder results for Walker Kessler, then Kessler traded to DEN | The three results stayed live; accepting one was refused by the server (`rC`) | Each result: "✕ Walker Kessler was traded to DEN: he is out of this deal.", no "Legal" badge, "Open in builder" and "Anything else?" off (`aC4_finder_after`). A result where only the other team moved says "... Opening it checks it again." and opens without its old yes |
| 7 | Player cards open across a trade | Mokoena's card still offered "Call DEN" after he joined WAS: "He is not on that team." (`rC`) | Open cards redraw in place: no call button on Mokoena (now ours, `aA` A5); Kessler's card offers "Call DEN" (`aC` C5) |
| 8 | Dec 19 copy: Builder deal with POR for Kylan Boswell (also pocketed), POR's team page open, four days simmed; computer teams trade Boswell to IND | POR's page kept the Dec 19 picture: Boswell on the roster, 13-14 (it was 14-16 after the sim) (`bD2_team_page_after`). The Builder kept Boswell on POR's side with no mark (`bD3_builder_after`). Pocketed said "Legal now" | POR's page redraws with the roster and record as they are now (14-16) and "POR traded Matas Stone to ORL (and 8 more moves)." (POR made two trades); Builder: Boswell struck through "Traded to IND", line "Kylan Boswell was traded to IND: he is out of this deal."; Pocketed: "Asset moved: Kylan Boswell is now with IND." (`aD2_team_page_after`, `aD3_builder_after`, `aD4_pocketed_after`) |
| 9 | 1280x720: Builder deal with Jakucionis and Rocco VanDijk; VanDijk waived | VanDijk stayed in the deal with the old read "Well short" for a deal that no longer exists (`bE2_builder_after_waive`) | VanDijk struck through "Waived"; line "Rocco VanDijk was waived by WAS: he is out of this deal. The rest of the deal was checked again." (`aE2_builder_after_waive`) |

### The mechanism in plain words
- **The server keeps a list of what moved.** Each time a save is written, the game compares who owns what before and after (players, draft picks, pick-swap rights) and adds each move to a short list (the last 600) with a running counter. Every answer the server gives from a save carries the counter it was worked out at. A cheap "what moved since N" request returns each move with plain words: "Efe Fall II was traded to TOR", "... was claimed off waivers by DEN", "... signed with BOS", "... was waived by WAS", "... retired", "2037 R1 IND went to DEN in a trade", "... was used in the draft".
- **The server checks a trade again right before it goes through**, from every door (Builder and Finder, a talk's Accept, the offers list, three-team deals): it rebuilds the deal from the league as it is now and asks the other teams again (same seed as their answer, so an unchanged league gives the same yes). Illegal now, or no longer agreed, means it is refused with a plain reason. This check sends nothing to anyone.
- **One page module (`gui/trade-fresh.js`) puts the screens right.** It watches the counter on every answer; when it moves, it asks what moved and goes through the open trade screens: the Builder's deal, the talk open in the Trade Room, the offers list, Finder results, the Pocketed list, open player cards and an open team page. A screen none of whose pieces or teams moved is not touched (not even read again).

### Reconciled or closed with a reason
- **Builder deal:** moved pieces are struck through with a few words ("Traded to DEN"; the full sentence on hover) and one line over the deal says what happened. The rest of the deal is checked again automatically (the private Check) if the Trade Room is open, or when it shows again. A read worked out before a move by either team is dropped and checked again; a read worked out after it stands.
- **The talk open in the Trade Room:** if a piece of its deal moved, it ends with "This talk has ended. <what moved>." (the server has closed it). Talks with nothing moved are left alone.
- **Offers list:** talks a move ended stay in place, closed, with the reason as their last line; the others are untouched.
- **Finder results:** a result with a moved piece is marked and can't be opened; a result whose other team moved gets a note and opens without its old yes, to be checked again.
- **Pocketed list:** reloaded if it is open and one of its pieces moved (the pocket's own check says "Asset moved" and where it went).
- **Player cards and team page:** redraw in place (call buttons follow the player's team; the team page says the team's moves in one line).
- **Pending responses:** talks waiting on you whose deal used a piece a computer trade moved now close the same day, with the reason (server). Accepting a deal a team offered is checked again on the server against the league now and the team's current stance ("DEN changed course after a move of their own: that offer is off."). Pocketed reminders use the pocket's existing check.

### Late answers
Every answer carries the counter it was worked out at; one behind the newest counter the page has seen is late.
- **Check:** never kept as the deal's read; the deal is checked again and the line says so.
- **Talk answers (Make offer, a move in a talk):** if a piece of the deal moved since, the answer is drawn as ended with the reason, and the offers list it carries leaves out the talks the move ended. With nothing moved it is drawn as it is (it is still true).
- **Finder list:** marked with the moves since it was worked out.
- **Everything else:** the screens get the moves since that answer once the page has finished drawing it.
- **A screen the player has left** is not redrawn by its late answer: the existing checks (same save, same partner, same talk) hold, and the offers list a late answer carries is cleaned before it can be drawn.
- One small window remains: a late answer that arrives before the page has heard what moved is drawn first and put right about a second later.

### Tests
- `tests/test_league_changes_1215.py`: 17 tests (the list of moves, their words, the "since" request, the re-check and its refusal words, the counter on server answers, and a real league: a faked acceptance is refused, an agreed deal goes through and is listed, the same deal sent twice is refused). About 18 s, mostly the real-league class: a candidate for the slow list.
- `tests/trade_fresh_1215.test.cjs`: 23 browser tests (catching up, struck-through pieces and the line, untouched deals left alone, team moves and older reads, talks ended in place, the offers list, Finder marks, late Check, late talk answers, late Finder lists, waiting for a sim, a restored save, the wiring).
- All browser tests: 1163 of 1163 pass. Focused Python modules after the last merge (26 modules, 401 tests: trade talks, user offers, three-team trades, pocket, waivers, save persistence and versions, server security, ownership, payloads, final offer, desk, negotiation and more): all pass. The full Python suite has not been run (the coordinator runs it on GitHub).

### Results, randomness and speed
- One small result change: on a day computer teams trade, talks with you that used a moved piece now close that day instead of the next day's check. No random numbers are drawn by it; nothing else in the simulation changes.
- The catch-up costs one small request after a move (about half a second on a big save, off the main path); talks and the offers list are read again only when a move touched them. Accepting in the offers list now shows the list as it is right away instead of after Home's refresh.

### Seams for other workers
- Every answer worked out from a save carries the change counter (`league_seq`); `app.js action()` hands it to `TradeFresh.saw()`. A new trade screen joins by adding its request names to the module's list of trade-screen requests and one catch-up step in its `apply()`.
- Anything written through `save.write_save` is listed automatically (ownership is compared before and after). A write that skips it is not listed.
- A new way to complete a trade should call the server re-check first (`league_changes.recheck_user_trade` for two teams, `all_still_agree` for more) and return the `closed_offers` lines for talks it ends.
- `TradeFresh.behind(result)` tells a screen its answer is late; the Trade Room's list cache key includes the counter.

### Open questions
1. The same event is worded two ways: the server's "ATL talks closed: their deal used the 2037 first-round pick." (toast, offers list) and the page's "This talk has ended. 2037 R1 IND went to DEN in a trade." (Trade Room). One wording?
2. A closed talk's "Load" and "Pocket" (DESK's) still offer its last deal with the moved pieces; loading it strikes them through. Fine, or hide them?
3. Answers streamed during a sim and multiplayer answers carry no counter; the page catches up on the next ordinary answer (Home's refresh after the sim does it).
4. Seen on the way, not changed: an open team page is not redrawn after a sim unless that team made a move (its record stays as it was when opened).

### Files
- New: `league_changes.py`, `gui/trade-fresh.js`, `gui/trade-fresh.css`, `tests/test_league_changes_1215.py`, `tests/trade_fresh_1215.test.cjs`.
- Server: `save.py` (the list of moves on every write; talks close the same day after computer trades), `app_server.py` (the counter on answers; a test-only answer delay, off unless `NBA_GM_TEST_ANSWER_DELAY=header`), `app_actions.py` (the "since" request; the re-check in the apply and accept paths; closed talks said once each), `transactions.py` (one message names the pick instead of its internal id).
- Hook lines in DESK's files: `gui/app-trades.js` (struck-through tiles, list cache key, late Check, Finder marks, re-check on return), `gui/trade-talks.js` (close in place, the accept toast's lines, overtaken talks kept in place), `gui/trade-offer.js` (one line: an ended talk read again keeps its last words), `gui/app-trade-tiles.js` (Finder note, buttons off, no "Legal" badge on a dead result).
- Other hooks: `gui/app.js` (four lines in `action()`), `gui/team-page.js` (`team()`, `refresh(note)`), `gui/app-player-card.js` (`refreshOpenPlayerCard`). Cache tags in `gui/index.html`: team-page p61s2, app p61s3, app-trades p61s3, trade-talks p61s3, trade-offer p61s1, trade-fresh.js p61s9, app-player-card p61s2, app-trade-tiles p61s3, trade-fresh.css p61s3 (on top of the shared branch's tags as of 9336574b). MONEY's and STOP's files untouched.
- Scratch (git-ignored): `output/p61-stale/` (driver, steps, logs, screenshots). Test saves deleted.

## Plan (M = 10)
1. Read the rules, brief, Pass 6 report and notes, and map the code (every path that moves players or picks; every
   page surface that shows a trade).
2. Reproduce staleness on the current code with a headless-Chrome driver on copies of p61_was_dec19 / p61_was_feb05,
   including late server answers (a test-only server delay). Catalogue each stale screen or wrong answer.
3. Server: league change counter and journal of what moved (teams, players, picks), recorded where transactions are
   applied (user trades from every path, AI trades, signings, releases, waiver claims, draft-pick trades).
4. Server: the cheap "changes since" read; every trade payload carries the counter it was computed at.
5. Server: re-check before any trade goes through (legal now, still agreed under the current offer rules). Small,
   marked edits inside the trade apply functions (DESK may also touch app_actions.py).
6. Page: `gui/trade-fresh.js` registry: surfaces register what they show; reconcile after changes; late-answer guards.
   Hooks for player cards and team pages' trading block (surfaces DESK does not own).
7. Pending responses: AI answers waiting, his counter waiting, pocketed reminders: closed with a reason or revalidated.
8. After DESK lands (coordinator's message): merge claude/pass61-1215; wire the workspace, inbox, Finder, Pocketed list.
9. Tests: unit tests for the journal and the server re-check; browser tests for reconciliation and late answers; the
   trade browser tests; after-evidence with the same driver.
10. Report at the top of this file.

## Brief (copied from the coordinator, docs/agents/tasks/pass61-1215-stale-brief.md)

### The user's words
"Solve stale trade screens comprehensively. After a transaction, invalidate or reconcile every affected open
conversation, underlying screen, pocketed proposal and pending response. Unaffected conversations should survive.
Reproduce this through multiple nested negotiations, player cards and completed trades. Check delayed server responses
too."

### Starting point
- Worker DESK (branch `claude/p61-desk`) turned the trade talks into one negotiation workspace inside the Trade Room.
  Its report (top of `docs/agents/tasks/pass61-1215-desk.md` on that branch) names its seams: the one state object for
  the open negotiation and the one function that opens, refreshes and redraws it. Build on DESK's result: the
  coordinator merges DESK into `claude/pass61-1215` first; your worktree starts from there (or merge it in when it lands).
- What exists: `Smooth.tick` / `Smooth.leagueChanged()` (gui/smooth.js) count league changes so the Trade Room's asset
  look-up knows something changed; trade_talks closes talks whose pieces moved ("changed" outcome; PASS1-1213 offers left
  standing after a trade or release); the Pocketed tab revalidates on load (trade_pocket.py: "Asset moved"); the trade
  action still trusts the page's "accepted" flags (Pass 6 report, older limit).

### What to do
1. Reproduce first, on copies of p61_was_dec19 / p61_was_feb05, with a headless-Chrome driver: nested negotiations
   (a negotiation open, a player card opened from it, another team's talk opened from the card, a trade completed there,
   then back down the stack), completed trades from each door (the inbox, the workspace, the Finder, a player card's
   call), AI trades during a sim while trade screens are open or pocketed, releases and signings that move a piece, and
   delayed server answers (hold a Check, a Make offer or a talk move in flight while another action completes a trade:
   add a test-only delay to the server for this). Write down each stale screen or wrong answer you see.
2. One mechanism, not patches:
   - Server: a league change counter with a short journal of what moved (teams, players, picks) for every transaction
     that moves assets (user trades from every path, AI trades, signings, releases, waiver claims, draft-pick trades);
     every trade payload carries the counter it was computed at; a cheap read returns the changes since a counter.
   - Before any trade goes through, the server re-checks it against the league as it is now (legal, still agreed by the
     other side under the current offer rules): a stale screen can never complete a trade (closes the Pass 6 limit
     "the trade action trusts the page's accepted flags").
   - Page: open trade surfaces (the negotiation workspace and its original and current deals, inbox cards, Finder
     results, the Pocketed list, a player card's trade buttons, team pages' trading block) register what they show; after
     any change they are reconciled: affected ones re-check and say in a few words what changed ("Efe Fall II was traded
     to TOR: he is out of this deal"), unaffected ones are left exactly as they are (drafts, scroll and open state kept).
   - Late answers: an answer computed before a change that touched its pieces is not drawn as current; the page asks
     again or marks it out of date. An answer for a screen the user has left never redraws the screen now open.
3. Pending responses: offers waiting for an AI answer, a counter of theirs waiting for you, a pocketed deal's reminder:
   each is closed with a reason or revalidated when its pieces move.
4. Keep determinism and the private/real distinction (a Check stays private; revalidation never sends anything).

### Proof
Before/after evidence for each reproduced case (screenshots or driver logs), unit tests for the journal and the server
re-check, browser tests for reconciliation and late answers, and a final run of the trade browser tests.

### Sequencing with worker DESK (from the coordinator's prompt)
DESK owns gui/app-trades.js, gui/trade-talks.js, gui/trade-offer.js, gui/trade-pocket.js, gui/trade-help.js,
gui/app-trade-tiles.js, gui/trade-fit.js, trade_offers.py, trade_talks.py, trade_pocket.py and the trade actions in
app_actions.py. Until the coordinator says DESK has landed: reproduce and catalogue; build the server counter and
journal, the "changes since" read, the server-side re-check (small, well-marked edits inside the trade apply
functions), a page-side registry module of my own (gui/trade-fresh.js), and hooks for surfaces DESK doesn't own (player
cards, team pages' trading block, the generic action layer if needed). I may read DESK's WIP branch but not merge it
until told. Don't edit MONEY's files (sim_watch.py, gui/app-sim-watch.js, gui/payroll-room.js) or STOP's
(gui/app-sim.js, gui/simulation-presentation.js); tiny hook lines elsewhere are fine, listed in the report.

## Boundaries
- Worktree `.claude/worktrees/p61-stale`, branch `claude/p61-stale`. Server port 8817, DevTools port 9417, scratch
  `output/p61-stale/`. WIP commits on my branch only.

## Reproduced before the fix (Pass 6 code + TALKS merge, copies of p61_was_feb05; driver output/p61-stale/drive.mjs)
Runs rA, rB, rC (steps in output/p61-stale/steps/, logs in output/p61-stale/logs/, shots in output/p61-stale/shots/).
1. Nested (rA): Builder deal with ATL (Jakucionis + IND 2037 1st for Avdija) -> Jakucionis's card -> inbox -> accept
   DEN's agreed deal (takes the IND 2037 1st, Hines, Kessler) -> Back to Trade Builder: the deal still shows the IND
   2037 1st on our side with no mark (rA4); the fit hint still talks about Hines (traded). Check then says "Not possible:
   Pick pick_future-ind-2037-1-own is not owned by WAS." (an internal id) and "If it were legal: Close" (rA5).
2. Talk accept closes an overlapping talk silently (rB2): ATL's talk (its price used the IND 2037 1st and 2035 2nd)
   vanished with only "Trade completed"; for ~5 s after the toast the inbox still showed the finished DEN talk and the
   overtaken ATL talk with live buttons (rA3), until Home's refresh finished.
3. Late Check (rB): Check asked, answer held 15 s; DEN trade made meanwhile; the late answer (computed before the trade)
   was stored as the Builder's read. Reopening the Builder silently dropped the moved pick from the deal while keeping
   the old read "Close" (rB4): the read now describes a different deal.
4. The trade action trusts the page (rB E1): Jakucionis alone for Avdija, sent to apply_trade_candidate with the page
   setting accepted flags: the server made the trade without asking ATL.
5. Late Make offer (rC): asked first, held 15 s; DEN trade made meanwhile (it waited for the save lock); ATL's answer
   ("That doesn't work for us") was computed on the old league and arrived after; the Builder silently dropped the
   moved pick under it.
6. Finder (rC): three results for Walker Kessler stayed listed after he was traded to DEN; Accept on one is refused by
   the server ("Walker Kessler is no longer on the offering team") but the screen showed dead deals as live.
7. Player card (rC): Mokoena's card opened while he was with DEN still offers "Call DEN" after he joined WAS; pressing
   it: "He is not on that team." and a wants pop-up opened.

## Resume state
- Dec 15 ~22:00: started. Read the rules, brief, coordinator notes, Pass 6 report, NEGO and PLAN notes.
- Dec 15 ~23:10: reproduced cases 1-7 above on the pre-DESK code (server.sh starts my server with the test-only answer
  delay by header; chrome.sh, drive.mjs, fresh.sh in output/p61-stale/). Test-only delay hook added to app_server.py
  (NBA_GM_TEST_ANSWER_DELAY). Coordinator: DESK landed (47f82bf8): commit WIP, merge claude/pass61-1215, then build.
- Dec 16: built the mechanism (server list of moves, counter, "since" request, re-check; page module and hooks), merged
  claude/pass61-1215 twice (DESK, then MONEY, FIT and STOP; nothing newer at 9336574b), wrote the tests, ran the
  after-cases (aA, aA7 at 1280x720, aB, aC, aD, aE) and the before-cases for the sim and the release on the shared
  branch's code (bD, bE). Done: report above. Test saves deleted; my server and headless Chrome stopped.
