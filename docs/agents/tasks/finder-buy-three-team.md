# FINDER-BUY and THREE-TEAM-USER (2026-12-07)

Progress: 7/7 - merged; full suite passed (3,636 Python tests, 91 browser files)

User, 2026-12-07: "a team's offer to you is their best offer immediately, there is basically no point in trying to
negotiate"; then "build it, and look at the empty search too", "trade finder on up to 4 or 5 assets", "more 3 team
deals ... teams coming to the user to act as a facilitator or just general 3 team player swaps ... or more trade
finder 3 way deals".

Branch `claude/trade-finder-3team` (worktree `.claude/worktrees/trade-finder-3team`). The talks part (open above its
price, step down) is the UI-notes session's `opening_room` in `trade_talks.py` (uncommitted in the main checkout when
this was written); this branch does not touch `trade_talks.py`.

## What changed

1. **Buying in the finder (and calls about shopped players).** The buy-side search was one pass with no retries.
   Now: packages aimed at the seller's own price (the AI market's seller-view search) are added; a near miss gets the
   user's picks added, cheapest first; an accepted overpay is trimmed. When nothing fair exists, the cheapest
   packages the seller accepts are shown, marked `above_value` (mirror of the Dec 6 `below_asking` for selling), but
   never one costing the user more than 45 x deal scale past even. Calls about shopped players price from this, so
   "Nothing on your roster jumps out" now only appears when no package is accepted at all.
   Brooklyn save, Jan 10 2027: Allen, Payton II, Garland, Wiggins went from no price to a price (Payton II for two
   seconds); Oubre, McConnell, Turner still none. With the talks change: three-step negotiations (Payton II opens at
   four seconds, ends at two).
2. **Finder up to five assets** (was two): GUI cap only; the engine already took any number. Selling 3-5 assets
   returns offers in about 12 s, as for two.
3. **Three-team deals.**
   - Finder (`three_team=True` from the finder screen only; talks stay two-team): near misses with the user that are
     fair to the user get a third team: the piece the short team wants (paid by the other side) or a team taking a
     contract. 3 of 13 searches on the Brooklyn save return one (e.g. Dëmin to UTA, OKC sends Sorber to UTA for a
     BKN second). "Open in builder" now loads all teams and each asset's destination (`inspectFinderMultiTeam`).
   - Offers to the user: the daily search keeps narrowly refused deals and its closest quick-screen misses (full
     check, 3 a day) for the same repair, one slot a day. New "you supply the piece" offers: in an AI-AI near miss,
     the user is asked for the player the short team wants, paid by both AI teams within what each can spare, at least
     80% of his league value (`user_piece_offers`). Salary-absorb offers get a slot even when two-team offers fill the
     day. Measured: still rare (0 in 3 days for five different user teams): short teams gain far less from a player
     than his league value once salary counts, so there is no surplus to pay the user. Loosening that would mean AI
     teams accepting worse deals (user's rule: no loosening the textbook rules).

AI acceptance is unchanged throughout: two-team offers still pass the AI's own check; three-team offers use the
existing bounded rule every AI three-team deal uses (joining team strictly).

## Checks
- Focused: trade modules 160 Python tests, foundation finder/three-team 7, browser 44 - all pass.
- In the game on a copied save (port 8791): five-asset cap and message, three-team finder result card, open in
  builder (all accept).
- Speed: finder unchanged (0.1-1 s buying, ~12 s selling); daily offer search 6.6 -> 7.1 s over six days.
