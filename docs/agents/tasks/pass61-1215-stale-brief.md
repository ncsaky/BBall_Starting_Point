# PASS61-STALE brief (coordinator draft; the worker copies it into pass61-1215-stale.md)

## The user's words
"Solve stale trade screens comprehensively. After a transaction, invalidate or reconcile every affected open
conversation, underlying screen, pocketed proposal and pending response. Unaffected conversations should survive.
Reproduce this through multiple nested negotiations, player cards and completed trades. Check delayed server responses
too."

## Starting point
- Worker DESK (branch `claude/p61-desk`) turned the trade talks into one negotiation workspace inside the Trade Room.
  Its report (top of `docs/agents/tasks/pass61-1215-desk.md` on that branch) names its seams: the one state object for
  the open negotiation and the one function that opens, refreshes and redraws it. Build on DESK's result: the
  coordinator merges DESK into `claude/pass61-1215` first; your worktree starts from there (or merge it in when it lands).
- What exists: `Smooth.tick` / `Smooth.leagueChanged()` (gui/smooth.js) count league changes so the Trade Room's asset
  look-up knows something changed; trade_talks closes talks whose pieces moved ("changed" outcome; PASS1-1213 offers left
  standing after a trade or release); the Pocketed tab revalidates on load (trade_pocket.py: "Asset moved"); the trade
  action still trusts the page's "accepted" flags (Pass 6 report, older limit).

## What to do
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

## Proof
Before/after evidence for each reproduced case (screenshots or driver logs), unit tests for the journal and the server
re-check, browser tests for reconciliation and late answers, and a final run of the trade browser tests.
