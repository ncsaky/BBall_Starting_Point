# Pass 7: contract audit (Wallace and Haliburton, June 2035). Investigation only

Nothing in contract pricing was changed. Run on a copy of the June 28, 2035 save (`output/pass7/saves/p7_jun28.json`) with
`scripts/research/pass7_contract_audit.py`.

## TL;DR
- **Cason Wallace's $25.4M ask is a stale number.** It is the 2026 free-agent research figure ($25.38M, written for the 2026 class when he was a young
  restricted-style free agent), reused nine summers later. The game's own contract model prices him at **$64.5M** today.
- **Tyrese Haliburton's $70.4M ask is a floor rule, not his value.** The model's own read of him is about $56M; a rule for older All-NBA-level
  players (68% of the max, because real ones got that) lifts it to $70.4M. He is 35 with a high health-risk rating.
- The comparables chart in the talks (the live plot, `contract_comparables_action` -> `extension_analysis.comparable_contracts`, start season 2035-36) agrees with the
  model, not with the ask: Wallace 32 contracts, 16 closely rated, median **$63.37M**; Haliburton 11 contracts, 6 closely rated, median **$72.37M**.
- Wallace came to Washington on June 30, 2031 through a sign-and-trade at $25.4M for four years (Paul Reed and Lauri Markkanen went back, no picks). His 2035 ask is the same $25.4M.
- Rival teams would not have offered materially more or less: computer teams bid 0.9 to about 1.12 times the stored ask (plus a small rise each market
  day), so Wallace's stale ask holds the whole market down, not just your price.
- You offered $33M and $75M. Both were above the asks you saw. Neither number was set by the game.

## Wallace ($25.4M ask, signed $33M x 4 declining)
- Which route: the opening ask for a June re-signing is stored once (`play.seed_free_agency_ask` -> `opening_market`). A player outside the league's top 60
  is priced by his standing (`with_standing_ask`). Wallace is **48th** by on-court value, so he skips that, and `with_star_market_ask` then says
  "keep researched asks": any player who has a row in the 2026 research file keeps it. Wallace has one (`projected_aav` 25,376,502, "elite specialist",
  4 years). Haliburton has none, so he goes to the contract model.
- What the contract model says now (same league): tier high-end starter, value signal 56.2M before limits, rank-48 floor of 62.3% of his max
  (103.5M) = **64.5M**. His extension-style quote today is $35.1M only because the first-year limit of his contract caps it.
- Comparables, corrected (Codex review). The negotiation record's own `comparables` list is empty for a June re-signing, but that is not what the page plots. The live
  chart is `contract_comparables_action` -> `extension_analysis.comparable_contracts` (his position group, age within three years, contracts signed in the last three
  seasons, remaining salaries adjusted to the 2035-36 cap, rated within 8 points, the closest 4 marked). On the copy of the June 28 save it gives 32 contracts, 16 closely
  rated, median **$63.37M** (low $40.9M, high $93.5M). That matches the contract model's $64.5M and sits far above the $25.4M ask. (I reproduced these numbers.)
  The contract model's own eight nearest players (value, on-court, age, minutes) run from $10.7M to $105.6M, median $39.5M; that is a different, looser pool.
- Verdict: the $25.4M ask was not justified by the game's own current model, or by the comparables chart ($63.4M median). The $33M signing is therefore a bargain by
  that model, and was only possible because the ask never refreshed.

### How Wallace got here, and the sign-and-trade rule (Codex review)
- The save's sign-and-trade history shows: June 30, 2031, Wallace signed with Washington at $25.4M for four years in exchange for Paul Reed and Lauri Markkanen, no picks.
  The game required the salary to be at least his stored ask, and the stored ask is the same stale research figure, so the 2031 price and the 2035 ask are very likely the same number
  for the same reason (Codex called the match a coincidence; I did not recompute 2031's ask).
- `sign_and_trade.ai_answer`: the player only needs a salary of at least his stored ask; an AI sender (the team losing him) only needs to be "not still trying to re-sign him" and to get
  *something* back (a pick or a player); no other team's bid for him is weighed, and the value of what the sender gets is not compared with the value of what it loses.
  That deserves its own pass (see the board).

## Haliburton ($70.4M ask, signed $75M x 1)
- Route: the contract model's star tier (`star_market_ask_millions`). Model value is 56.2M. He is past the age where standing alone sets a price
  (`priced_by_standing` False), but a recent All-NBA-level season triggers `older_award_floor_millions`: 68% of the max = **70.4M**. That is exactly the stored ask.
- The live comparables chart gives 11 contracts, 6 closely rated, median **$72.37M** (low $49.8M, high $104.1M; Anthony Edwards at $93.5M is the first). So $70.4M sits at the
  median of what the chart shows. The contract model's looser eight-player pool (ages 31-34) has a median of $79.2M. By real-world age-35 logic it is high, which matches your instinct;
  the rule exists to match what real older All-NBA players got.
- Verdict: justified inside the model's rules, but a floor is deciding the price, not his valuation (56.2M).

## Open questions for you
1. Should researched 2026 asks expire (for example, drop them after the first summer so every ask comes from the contract model)? This would raise
   asks for every old research row still alive, so it needs its own pass and a check on free-agent spending.
2. Should the older-player floor look at age and health risk as well as the award?
