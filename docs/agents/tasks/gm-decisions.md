# Two-team trade negotiations

Progress: 5/5 - complete, ready for coordinator review

Opening prices used to jump by a whole first when that was your cheapest available pick. On the October 24 Miami save, that happened in all seven calls that produced a price. A lower price could also bring up an unrelated group of players.

## What to try

From Ty Jerome’s player page in that Miami career, choose Call MEM and Hear the price. Memphis wants Klay Thompson, Tim Hardaway Jr. and Miami’s 2032 first. Washington has a bid in.

- Ask for a lower price and Memphis includes the Lakers’ 2029 second.
- Alternatively, choose Counter and ask Memphis to include Denver’s 2030 second. That loses to Washington. Memphis offers its 2031 second in place of Denver’s. This is a better pick for Miami than the Lakers’ second in that save.
- The extra return still leaves Miami paying a premium. Whether Jerome is worth a first is a separate basketball decision.

## Boundaries

- In a two-team conversation, asking for a price change keeps the players. Anything else and Counter can still change personnel. A GM can open by asking for or withholding one second when there is no other step, subject to the game’s usual bargaining limits. Large overpayments can earn one second back. This uses a bounded sample of available seconds and the league’s normal acceptance check. Some prices are firm.
- On your own offers in talks and in the builder, a near miss can get a different pick in the same round before the other GM asks for another piece. The player you called about stays in the deal. The existing rules for repeat counters, office patience and accepting a deal still apply.
- No new screen, ratings, changes to player valuation, save format or game simulation. No new random draws. Trade Finder’s search is unchanged. The work game needs a Python server restart for these changes. Leave the final game untouched.

## Checks and resume state

- Compared the original and revised price negotiations on copies of Miami, Milwaukee, Brooklyn and Washington careers. Of 20 calls with prices, 12 offered a concession and eight held firm. The player group held steady and all 33 packages passed the partner, legality and rival checks. The best price improved for Jerome and stayed the same in 19 cases. This measures negotiation terms, not the realism of underlying valuations.
- Used the game's call, offer and accept actions on independent Miami copies. Both versions of the Jerome deal applied and the resulting players and picks belonged to the right teams. A higher rival bid inserted before acceptance stopped the trade and left all five assets in place.
- 168 focused Python tests and 34 interface tests passed. The quick run during development ran 3,874 tests with 34 skips. One rival-bid regression in Anything else was fixed and passed in the subsequent focused run. The other issues were 38 socket bind permission errors and a Windows launcher test that exited early. The full suite has not been run.
- No live server restart or edits to original saves. Output logs are under output/gm-decisions. Uncommitted for the coordinator.
