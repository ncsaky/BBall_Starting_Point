# OFFERS-TARGET-SEARCH: offers to the user's team from front-office targets

Progress: 5/6 - comparing offers and speed before and after (Brooklyn January, Oklahoma City deadline stretch)

Owner: Claude (coordinator session, branch `claude/offers-target-search`, worktree `offers-search`, cut from
`claude/merge-1202` at 80b652fa). Requested by the user 2026-12-02 ("Yes, start on 1") after the speed talk.

## Objective

The search that finds trade offers to send the user's team is the last part of the AI trade market still on the old
brute-force design: about 110 listed players, up to 12 packages for each interested team, the full acceptance check on
every package. In a measured January (season one, Brooklyn, laptop) that was 15 searches, about 32 s of a 103 s
instrumented month, 5,457 fully checked packages for 41 offers found; 99% were declined. The AI-to-AI market already
starts from each front office's targets (`trade_targets.py`): 511 full checks for 41 agreed deals.

Rebuild the offers-to-the-user search on the same target design, so that:
- an offer comes from a team that wants one of the user's players (the player fits one of its targets), or from a team
  with a player the user's team needs (the user's stated wants first, then its roster's needs);
- each offer carries its reason (the GUI already prints `trade_reasons.text` as "Why:");
- the acceptance check (`evaluate_trade_decision`, `ai_trade_candidate_accepted`) stays the judge, unchanged;
- the search does far fewer full checks.

## Boundaries

- New module `src/nba_gm_data/trade_user_offers.py`; a dispatch in `transactions.simulate_ai_trades`; the three callers
  that ask for user offers (`save.queue_ai_recommendations`, `save.late_deadline_user_offers`,
  `play.queue_summer_trade_offers`) may pass how many offers they will use.
- The old listed-player search stays in the code behind `NBA_GM_USER_OFFER_SEARCH=listed` for before/after runs.
- No change to valuations, the acceptance rules, the AI-to-AI market, ratings or the game simulation.
- This changes which offers reach the user (meant to). AI-to-AI trades can shift only through the shared random
  stream of a day (they use their own seeded streams, so they should not; checked in the comparison).

## Baseline facts (old search, measured 2026-12-02 on the speed branch)

- January warm, stopwatches on: 103 s; offers-to-the-user searches 15 x ~2.1 s = 31.8 s; AI-to-AI 8 x 3.4 s = 27.2 s.
- The old search's offers in that save (hands-off Brooklyn, 40 in the inbox by Feb 3): the same few repeated
  (Julius Randle for Jimmy Butler from Golden State seven times; Moritz Wagner asked for in 13), none with a reason.
- It also made 64 three-team attempts per search: 960 attempts, 0 deals.

## Resume state

- Measurement helper (not in the repo): scratchpad `trade_search_breakdown.py` of this session.
- Start saves for the January probe: `.claude/worktrees/quirky-gates-160c4e/output/speed1202/s1j_1227` (git-ignored).
