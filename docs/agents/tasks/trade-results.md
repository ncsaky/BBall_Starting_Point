# How trades turned out moves a GM's standing with you (TRADE-RESULTS)

Progress: 7/7 - done, ready for review; quick suite 3,909 passed (user request 2026-12-13: "Build the add-on")

Rival GMs already kept a standing with you from how you negotiate (`trade_standing.py`, TRADE-TALKS-2): pressing
after a final offer, walking away after making him work, lowballs. Three gaps, now filled:

1. **Who won the trade counts.** Before, any completed trade mended standing a little, even a fleecing.
2. **Goodwill does something.** Before, standing only ever made a GM tougher.
3. **A shark's name.** Lopsided wins now become a league-wide reputation.

## Rules (all in `trade_standing.py`)

- **On the day** (`record_trade_results`, from `trade_done`): his side's reporters' grade
  (`trade_report_cards.grade_at_trade`). B- or worse: sore (a D is about -12). A-range: pleased (an A is about +2).
  Tax you took off his books: +0.2 a $1M ("owes you one").
- **Looking back** (`after_regrades`, at the season rollover right after the yearly re-grade): his side's latest
  re-grade replaces the day's grade, 2 points per win of edge beyond the re-grade's "fair" band (sore, at most -18) or
  1.2 a win (pleased, at most +10). Wins on the court can't judge a pick until it has played, so a deal with picks waits
  until none is pending and it has been re-graded 3 times. A salary dump (he saved $3M+ in tax) stays judged on the
  day: it did what he wanted.
- Results sit on the GM's own record, one per trade (they follow him to a new job; a new GM starts fresh) and fade by
  half every two years from when they were last set. The talks part keeps its own 120-day fade.
- **Goodwill**: "Friendly" from +8 (one more ask for more; his calls about a player he shops come first, past the
  day's call limit), "Owes you" from +15 (two more asks). Every deal he agrees to is still one his own unchanged check
  accepts; no price ever drops below his own.
- **Shark's name**: a quarter of what the other GMs lost to you (capped) is a league-wide dent, felt fully by GMs with
  savvy 75+, a quarter by the least savvy. "Hard bargainer" from -6 (about two bad trades for the other side),
  "Shark" from -10. A GM's own loss isn't counted twice.
- **News** at the rollover: the GM newly most sore ("Around the league: Brad Stevens (BOS) is said to still be sore
  about the Jaylen Brown trade, graded D for his side now."), and when the league starts to see you as a hard
  bargainer or a shark.
- AI-vs-AI trading never reads any of it. No game dice: nothing draws a random number. Saves without general managers
  (today's engine) keep the talks part only.

## Where you see it

- General managers page: "With you" adds Friendly and Owes you; hovering gives the reasons; a GM's details list them
  ("Still sore about the Jaylen Brown trade (D for his side)", "You took about $17M in tax off his books in the Aaron
  Gordon trade", "Your name around the league: hard bargainer"). Your own row shows "Hard bargainer" or "Shark".
- Team page: "With you" has the same reasons on hover.
- Trade talks: a small mark beside the team's name when the GM is anything but plain "Good", reasons on hover.

## Files

`trade_standing.py`, `save.py` (rollover hook), `trade_talks.py` (`open_shopping_talks`: friends first),
`app_actions.py` (talk view and GM page payload), `gui/executives.js/.css`, `gui/team-page.js`,
`gui/trade-talks.js/.css`, `gui/index.html`; tests `tests/test_trade_results.py`.

## Checks

- 12 new tests; trade talks, standing, GM and report-card tests (185) pass; 880 browser tests pass.
- Copied Miami career: the real Gordon trade puts Denver's Ben Tenzer at +5 ("You took about $17M in tax off his
  books"). With two made-up D-grade trades (Boston, Phoenix) and one A (Chicago): Boston "Poor", Phoenix "Strained",
  Chicago "Owes you", the eight savviest GMs "Cool", you "Hard bargainer". A call to Boston shows "Poor" on the talk.
- Quick suite: see the board row. Full suite not run (needs a commit; GitHub run before merging).

## Resume state

Done. Awaiting review and the user's approval to commit.
