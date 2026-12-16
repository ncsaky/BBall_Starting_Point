# PASS61-STALE · Stale trade screens and late answers (Pass 6.1 worker, Opus)

Progress: 8/10 - wiring the trade screens to the change counter (Builder, talks, offers list, Finder, Pocketed, cards)

## Report
(not yet: written at the end)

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
- Still to reproduce after the merge: AI trades during a sim (Dec 19 copy), a release/signing moving a piece, team
  page trading block, the Pocketed list open while a trade happens.
