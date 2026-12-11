# TRADE-ANYTHING-ELSE: "Close, but do you have anything else?" and near-legal offers in the Trade Finder

Progress: 7/7 - done, ready for review

Owner: Claude (side session), branch `claude/trade-anything-else` (worktree `.claude/worktrees/trade-anything-else`).
Committed on the branch; not pushed or merged (the coordinator merges).

**TL;DR**
- In trade talks and on trades the Finder found, you can mark the players or picks you don't want and ask "Anything
  else?". The team comes back with a different, legal package it values about the same, or says plainly it has
  nothing else. A pick moved to another year, or one second-round pick swapped for another, never counts.
- The Trade Finder now also lists, apart from the legal offers, offers a team would take on value that break one rule
  you can fix ("We'd do these if you can make them legal"), each with the rule in plain words and "Open in builder".
- In talks each ask uses up the team's patience like "Ask for more"; after its final offer, asking is pressing (it can
  end the talks and costs standing). The Finder search takes about the same time as before.

## What changed, in plain words

**"Anything else?"** You look at an offer for your player, mark what you don't want coming back (one piece or
several) and ask. The team searches again without those pieces and answers with the package closest in value to
the one on the table, as the team sees it: never much better for you (so you can't fish for free value), and never
much worse. The answer has to be legal and pass the team's own normal check.

- "Something else" means: none of the pieces you marked, at least one new piece, and no pick of the same round as a
  pick you marked (a 2028 second can't come back as a 2029 second or as another team's second). A pick you didn't
  mark can stay.
- If nothing fits: "We don't have anything else that works for us at that value. Our offer stands." (talks) or
  "NOP doesn't have anything else that works for them at that value." (Finder).
- In talks: "Close, but we're not interested in Herbert Jones. Do you have anything else?" / "Without Herbert Jones,
  we could do Saddiq Bey for Bilal Coulibaly." Each ask uses one of the office's asks for more, whether or not it
  finds something; the last one makes the offer final; after that asking is pressing (standing cost, the team may
  walk away). The pieces you ruled out stay out for the rest of the talk, also when you then "Ask for more".
- In the Finder (shopping your own players, two-team trades): "Anything else?" beside "Open in builder". The card
  is replaced by the answer ("Option 5 · their other offer") or keeps the team's "no". Asking again on an answer
  adds to what you ruled out and still measures against the first package's value, so repeated asks can't drift.

**Near-legal offers in the Trade Finder.** Below the legal offers, under "We'd do these if you can make them legal":
at most four, one per team, each with the rule it breaks:
- "Salaries don't match: you would take in too much salary."
- "It would put CLE over the apron." / "You are hard-capped this season ($195.9M): this goes over it."
- "You would have too many players." / "too few players"
- "GSW would have no first-round pick in back-to-back years."
- "Vince Williams Jr. signed recently: he can be traded from Dec 15." (shopping a player who can't be traded yet now
  shows what teams would offer once he can, under the "Can't be traded yet" note)

Each is checked in full by the other team as if it were legal (with its roster plan), must be inside the Finder's
usual fair range for you, and must have different players from every legal offer shown from that team (so it is
never a legal offer with its picks moved or a pick added). They can only be opened in the builder, where the builder
shows the problem (for the salary one: "Takes back $29.1M too much"); they can never be accepted as they stand.
Left out on purpose: a swap right sent without its pick (the search adds those as filler, and the only "fix" is
reshuffling picks, the pick padding the user didn't want), and rules the user can't fix (a player not on the roster,
LeBron James).

## Checks

- In game on a copy of the user's Washington save (Dec 3, 2027), port 8806. Screenshots in
  `output/ui-workbench/anything-else/shots/` (git-ignored):
  1 the Finder's "Anything else?" button; 2 New Orleans swaps Herbert Jones for Saddiq Bey; 3 asking again gets the
  plain no; 4 near-legal Brooklyn offer (salaries don't match); 5 it opened in the builder; 6 near-legal offers for
  Vince Williams Jr. (can be traded from Dec 15); 7-10 the same in trade talks: the button, marking Herbert Jones,
  Saddiq Bey offered instead, then "nothing else" and the final-offer mark.
- How often there is something else (Finder, Coulibaly's 12 found trades on that save): 3 had an alternative; the
  rest got an honest no (the Clippers' offers hinge on sending out Bradley Beal; without him they value the deal far
  less). On the new-save league, Middleton and Anthony Davis offers found alternatives from Boston, Phoenix and Utah.
- Speed: near-legal offers add about 0.1 s to a Finder search (Middleton 1.32 s to 1.37-1.41 s; Sarr and Davis no
  measurable change; Coulibaly on the save 1.6 s to 1.7-2.0 s). One "Anything else?" costs the engine 0.1-1 s; in the
  app a talk move takes as long as "Ask for more".
- Tests: new `tests/test_trade_anything_else.py` (19 tests, 3 s: value band both ways, pick-year swaps refused, the
  user's side unchanged, a new piece needed, repeated Finder asks keep the first value, talks patience and pressing,
  every rule's plain words, unfixable rules hidden, near-legal never acceptable, and end to end on the new-save
  league) and `tests/trade_anything_else.test.cjs` (the Finder cards and the picker). `tests/test_trade_talks.py`
  now expects the new move in its list of moves. Also run: test_trade_talks, test_trade_talks_2,
  test_trade_final_offer, test_trade_payloads, test_trade_pick_terms, test_trade_market, test_trade_package_search,
  test_one_difficulty, test_salary_search_stage_b, test_trade_targets, test_trade_user_offers, and the Finder tests in
  test_foundation: all pass. All browser tests pass. **The full suite has not been run.**

## Files

- `src/nba_gm_data/trade_alternatives.py` (new): what counts as something else, the value band, the Finder answer.
- `src/nba_gm_data/trade_near_legal.py` (new): which rules count, their plain words, picking the offers.
- `src/nba_gm_data/transactions.py`: `find_trade_for_assets` takes `excluded` (pieces to leave out), `near_legal`
  and `_raw`; `buyer_offer_packages_for_value` takes `excluded_pick_ids`.
- `src/nba_gm_data/trade_talks.py`: move `anything_else`, `can_ask_else`; packages carry their deal scale; the
  ladder respects what was ruled out.
- `src/nba_gm_data/app_actions.py`: action `trade_finder_alternative`; the Finder action passes `near_legal`;
  near-legal offers are prepared for the screen but never marked as Finder offers, and the accept path refuses them.
- GUI: `app-trade-tiles.js` (near-legal section, picker, card button), `app-trades.js` (wiring, saved with the
  Finder's state), `trade-talks.js` (talk button), `trade-talks.css`; cache tags bumped in `index.html`.

## Follow-ups (not done)

- The new end-to-end tests take about 2 s; if the slow-test list is refreshed (`--all --save-slow-list`) they may
  be listed.
- "Anything else?" is offered on offers to buy your player and on Finder trades where you shop your own players. It
  is not on offers where a team sells you a player, or on three-team deals.
