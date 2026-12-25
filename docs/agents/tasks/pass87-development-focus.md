# Pass 8.7: your development lead takes on a project

Progress: 0/3 - not started

Owner: the coaching session, after the Pass 8.6 fixes. The user's rule: the development lead owns training, and a good one can
unlock a broad focus such as shooting. Never individual attribute training. Today the lead only speeds growth up by an
invisible few percent, and which skills grow is drawn at random each month (`health.development_trait_focus`).

## The idea

You ask your lead to take on a young player and one broad thing: **shooting, playmaking, defense or body**. It changes what
he works on, not how much he grows. The decision is a real one: a guard who learns to shoot is a different trade chip from one
who learns to pass, and time spent on one is time not spent on the others.

- Players aged 24 or younger. One focus each. Projects at once: 1 with an ordinary lead, 2 with a good one, 3 with an excellent one.
- Set it once and it stays until you change it. At most one change a player each half season, so it is not a monthly chore.
- The lead has a view of which focus suits each player, from the real ratings and room to grow. You may ignore it.

## Step A: check, build the server part, measure, then stop

1. **Trace it first.** For each of the four, list which old-style traits it would favour (`DEVELOPMENT_TRAITS`) and which of the 94
   detailed ratings those reach through `ratings_model._routed_deltas`. If a focus does not reach the ratings a basketball person would
   expect (shooting must move three-point shooting), say so and stop there.
2. **Build it as a shift of weight.** The player's expected total growth in overall rating must stay the same with any focus and with
   none. If skills count differently toward overall, correct for that. No clipping at 100. Players without a focus, and every
   computer team, get exactly the numbers they get today with the same seed: use a separate random stream.
3. **Measure**, with at least 200 player-seasons per case using the monthly growth code directly, no season simulations: after
   one and three seasons, the change in the focused group and in the others, and in overall, for each focus against none, with an
   average and an excellent lead. A focus should be clearly visible after a season (suggested: about 2 to 3 points extra on
   the focused group for a good young player, paid for by the rest) and never turn a non-shooter into a great one in a year.

Report in under 200 words, then stop. If keeping overall growth equal makes the focus too small to notice, say so plainly.

## Step B: screen (only after the coordinator's answer)

On the development lead's card and the young player's card. Nothing else.

Files for Step A: `health.py` (only the focus function and its caller), a small new module, `save.py` for storing the choice, tests. Do
not touch `play.py`, `draft.py`, the Payroll window or contract files: the playoffs session is in them. Overnight rules as before,
no commit. Save as `output/pass87-stepA.patch` on top of 8.6.
