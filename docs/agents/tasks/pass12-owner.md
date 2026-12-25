# Pass 12: an owner who reacts to your season

Progress: 0/3 - not started

Owner: whichever build session frees up first (the coordinator says which). Release plan, step 3: owner expectations and job
security should feel responsive. Stage 2 saves only, as today. Read the top of `owner.py` and
`docs/agents/tasks/owner-job-reputation-design.md` first.

## What is wrong today (the coordinator read the code)

- Your goal is chosen in October and never changes, even if your star is lost for the year or you start 20-5.
- Trading an owner's favourite costs 10 of 100 points of job security. He can have two; the plan names only the first, on League >
  Executives. The trade room never warns you, so the second one is a hidden penalty.
- Patience and spending are shown for other teams' job offers, but not for your own owner.

## Step A: the mid-season talk (server only), then stop

One talk a season at most, between January 5 and January 25, and only if the season has really changed:
- **behind:** the pace is at least 8 wins under the plan's, or a top-two player is out for the season; or
- **ahead:** the pace is at least 8 wins over it.

Behind, the GM may **hold the plan** or **ask for a lower one**, one step down the plans this owner accepts. Ahead, **hold** or
**promise more**, one step up. The owner's answer follows from things the player can see: patience, the job-security stage, and
whether injuries explain it. No dice. If he says no, he says why in one line, and asking costs nothing.

Fair price: a lower plan already pays less when met and costs more when missed (`season_end`). Check that asking down is not always
right. If it is, a met plan that was lowered in January should pay less. An ultimatum's condition cannot be talked down.

Not answering means hold. Computer general managers are not touched.

**Measure** with `scripts/probe_owner_meter.py` or a copy of it (seconds, no season simulations): firing rate and average
tenure for a poor, an ordinary and a good GM, with no talk, with always asking, and with a sensible use. A poor GM who
always asks should not keep the job more than about half a season longer. Report in under 200 words, then stop.

## Step B: what you see (after the coordinator's answer)

1. **Home, Your job:** the owner in one line: patience and spending in the words `executives.js` already uses, and his favourites
   by name. The talk appears here as a decision with two buttons, and in To do.
2. **Trade Room:** when the deal sends out a favourite, one line: "The owner's favourite. Trading him costs job security unless the
   return is clearly strong." Use the same judgement `note_trade` will make, so the line goes when the return is strong enough or
   he asked to leave. A warning, never a block.
3. "Keep X" in the plan lists every favourite whose trade costs something.

No new page, no kicker lines, no portrait. Follow `docs/UI_STYLE_GUIDE.md`.

## Boundaries

Files: `owner.py`, the two owner actions in `app_actions.py`, `executives.js`, Home's Your job block, one line in the Trade
Room, tests. Old saves need no conversion; a missing talk means no talk. No commit, no season simulations, one test process at a
time. Save as `output/pass12-stepA.patch`.
