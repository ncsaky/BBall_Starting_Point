# TRADE-FINAL-OFFER: a team's first answer is not its final offer

Progress: 7/7 - done, at review (branch `claude/eloquent-cohen-7fc361`, not pushed or merged)

User's playtest note (2026-12-10, Washington save, 2027 offseason): "Still every time in negotiations on the first
round I am getting that it's the final offer." Sacramento's first answer for Tari Eason was "Our best for Tari Eason:
Domantas Sabonis. That's as far as we go." with a Final offer badge; Denver's was final with "answer by Jul 2".

## What changed, in plain words

- **A team's first answer is now a normal offer.** You can ask for more or make a counter. It becomes "final, take it
  or leave it" only after you have asked for more and the team's patience runs out, or on trade deadline day (no
  tomorrow to talk), or when you press "Skip to their best offer" yourself.
- **Impatient general managers stay impatient, in a fairer way.** Nine of the 29 computer teams (Toronto, Denver,
  Memphis, New York, the Clippers, Boston, Golden State, New Orleans, Dallas in the user's save) used to make *every*
  offer final the moment it arrived. Now they allow fewer asks for more (one for the most impatient, two for the rest),
  and when they do make their final offer they want an answer within a day or two.
- **One-player offers have room to talk.** When a team's offer is a single player (Sabonis for Tari Eason), there was
  nothing smaller to open with, so its only price was its best and final at once. Now a buying team opens by also
  asking for one of your cheapest second-round picks, then drops it when you ask for more. If even that is not
  possible, asking for more hears "That's already our best", at no cost to your standing with that GM.
- **Every final offer says why**, for example: "Our best for Tari Eason: Domantas Sabonis. We can't add any more and
  still make it work for us.", "...We don't drag talks out: answer by Jul 3.", "...The deadline is close: answer by
  Feb 4.", "...It's deadline day: answer today."
- Deadline week: one ask for more, then a final offer with an answer-by day (it used to be final at once all week).
- Poor standing with a GM (from pressing too hard) still means fewer asks, a tougher price and fewer calls, but never
  zero asks on a first answer.

The computer teams' valuations and their accept-or-refuse check are unchanged: every offer shown is one their own
check accepts, and the most they will give is the same as before. Only the order you see offers in and the words
changed. No game dice: the same talk gives the same answers every time.

## Why it happened (three causes)

1. `trade_market.user_offer_terms` stamped every offer from an office with patience under 45 (and every offer in
   deadline week) as final on arrival, so `trade_talks.asks_allowed` gave zero asks: its first answer was its best,
   with a date. That was the original design (TRADE-MARKET, 2026-11-21); the user's note says it is wrong.
2. A talk's asks were capped at "packages on its ladder minus one". A one-player offer has a ladder of one, so zero
   asks, final at once. The 2026-12-07 fix ("teams open trade talks above their price", `opening_room`) could only
   trim the buyer's own pieces, which does nothing when it offers one player. That is why the note says "still".
3. Poor standing could cut an impatient office's asks to zero.

## How it works now (for the next agent)

- `trade_market.user_offer_terms`: final on arrival only on trade deadline day. `trade_market.final_terms`: the
  answer-by day once a final offer is made (deadline day: today; deadline week: two days at most; patience under 45:
  one or two days), with a `cause`.
- `trade_talks.round_asks`: the asks in a new round (first price, a new price after a call back, or its price after
  your own offer): patience count, less for standing, one in deadline week, never below one except at a hard end
  (deadline day, an offer that arrived final, a premium for a player you took off the market).
- `trade_talks._make_final` sets `final`, `final_why` ('value', 'patience', 'asked', 'deadline', 'premium') and, for
  impatient offices and deadline week, `offer_context.final_offer` (`made_in_talks`; cleared when the talk goes back to
  its question). `_final_words` turns that into the sentence.
- `opening_room`: a buyer that cannot trim its own side asks for one of your cheapest picks on top (at most one).
  `_offer_sentence` now names your extra pieces in a buyer's offer ("For Tari Eason and a 2034 second-round pick:").
- The Final offer badge in the pop-up (`gui/trade-talks.js` `chip`) needed no change: it follows `talk.final`.

## Checked

- Replayed on a copy of the user's July 2 save (never the user's file):
  - Sacramento, before: first answer "For Tari Eason: Nique Clifford", then one ask to "Our best: Domantas Sabonis.
    That's as far as we go." (in the user's own session the first answer was already Sabonis and final).
    After: "For Tari Eason and a 2034 second-round pick: Nique Clifford." → "For Tari Eason: Nique Clifford." →
    "Our best for Tari Eason: Domantas Sabonis. We can't add any more and still make it work for us."
  - Denver (patience 26): the offer no longer arrives final. "For Kyshawn George and a 2034 second-round pick: Spencer
    Jones." → one ask → "We like where we are. That's our best offer. We don't drag talks out: answer by Jul 3."
- New regression tests `tests/test_trade_final_offer.py` (8): 7 fail on the code before the fix, all pass after.
- Old tests updated for the new rule and words: `test_trade_market` (impatient offices no longer final on arrival),
  `test_trade_talks` (an offer that arrived final, i.e. deadline day, still sends its best), `test_trade_talks_2`
  (hold and three-team wording).
- Browser tests: all 751 pass (`node --test tests/*.test.cjs`), including the 27 trade pop-up and market tests.
- Python: every test module that mentions trades (`run_tests_parallel.py --match trade --quick`): 1,580 tests,
  0 failures, 28 skipped as usual. Quick tier: 149 long simulations left out; **the full suite has not been run.**
- In the game (test server on port 8796, copied July 2 save, never the user's servers): Sacramento's card shows no
  Final offer badge on its first answer ("Ask for more" and "Counter"); the badge appears after two asks with the
  reason in the words. Denver's first answer shows "Near its best" (it allows one ask); after one ask, "Final offer ·
  by Jul 3" and "We like where we are. That's our best offer. We don't drag talks out: answer by Jul 3."

## Worth knowing
- An office that holds on your last ask ("We like where we are") can end at its opening, which may include one of
  your cheapest picks. That is the existing hold rule (savvier offices hold more often); "Counter" still reaches its
  price, since its own check accepts it.
- Offers already waiting in a save were stamped under the old rule; old final stamps lapse on their own within two
  days. New offers follow the new rule.
- Results change on purpose (what the user sees in talks): no game dice are involved, and AI-to-AI trading is
  untouched.
- Docs that describe the old rule: `docs/agents/tasks/trade-talks.md` (lines 13, 22, 62-63) and
  `docs/agents/tasks/trade-market.md` (line 99 onward). Not edited here.
