# Pass 7, round 3 (Dec 17): newcomers, one morale number, a visible locker room

Contract audit is in its own file: `pass7-contract-audit.md` (investigation only, nothing changed).

## TL;DR
- A player who arrives on your team now gets real minutes from the coach's healthy-roster logic. Before, a named injury plan could leave him at 0
  for good (Garcia, Cenac in the Dec 2034 save). Played-out check: Cenac 21 minutes over 13 games, Garcia 20.4 over 8 (both returned from injury inside the run).
- The morale a conversation shows is now the same calculated mood the roster shows. Teammate disputes no longer count as two unhappy players,
  and an answered dispute stays visible as a quiet line instead of being "resolved".
- The Trade Room's side panel can say a few plain lines about the locker room (only when there is something to say); a real reaction after a trade
  is added to the completion line and the Storylines list as before.

## 1. Newcomers (`save.seed_user_rotation_arrivals`)
- Cause: the arrival's minutes were worked out with today's injuries and the named plan active. With a "No-Hali" plan on, the plan had no line for him, so he got
  0 base and no cover; the 0 was then saved permanently.
- Fix: the coach's minutes for the arrival come from the healthy roster with no plan (the same view the trade-morale forecast uses). They are found first from the minutes
  departed players freed, then by trimming one minute at a time from the biggest numbers on your rotation, taking from players you did not lock first. Locked minutes are
  trimmed **only as a last resort**, when no unlocked player with more than 8 minutes is left; they are not protected absolutely. A 0 you set yourself stays 0.
- Tests: `NewcomerMinutesTests` (five new cases: plan for an injury, intentional 0, locked minutes trimmed last, locked minutes trimmed as the last resort).
- Forecast, Trade Room "Who plays", saved rotation and the first game day: the forecast and the seeded minutes agree (Haliburton 39 to 38 where he gave up one
  minute to Cenac). The Trade Room's "Who plays" table still shows next-game cover on purpose (its label says tonight's injuries count).

### How the Trade Room's team ratings would move if "Who plays" used the healthy view (measured, NOT applied)
Change shown for each team, today's view vs healthy view (`scripts/research/pass7_fitpanel.py`):
| Deal | Overall | Offense | Defense | Depth |
|---|---|---|---|---|
| Jakucionis to OKC (WAS) | +0.2 vs +0.2 | +0.1 vs +0.2 | +0.3 vs +0.3 | **+11.8 vs -0.5** |
| Wallace-Rhodes to CHI (WAS) | +0.8 vs +0.9 | +0.5 vs +0.6 | +1.1 vs +1.1 | +0.0 vs +0.3 |
| Haliburton to DET (WAS) | +0.9 vs +1.2 | -1.1 vs -1.0 | +2.8 vs +3.3 | **+2.8 vs -1.8** |
| Haliburton to DET (DET) | -0.2 vs -0.2 | +0.8 vs +0.9 | -1.3 vs -1.3 | **-1.9 vs +4.7** |
Overall, offense and defense move by half a point or less; depth swings by up to 12 because injury cover pads it. The AI's valuation does not read
this table, so no trade price changes either way. Decision for you: switch the fit panel to the healthy view (depth then reads as roster depth)?

## 2. Morale
- Conversation effects now report **Mood** (the calculated number on the roster) for the player, plus anyone whose mood moved through a memory, and the team's shown
  morale, chemistry and confidence. The old "Morale" line was only an underlying part (Wallace-Rhodes 60.3 stored vs 81.3 shown; Jakucionis 81.8 vs 95.2).
- `player_people.open_concerns`: personal complaints plus one per **unanswered** dispute (the wronged player). New `player_people.disputes` lists live disputes, answered or not,
  sent to the page as `locker_room_disputes`. The to-do list shows an answered dispute as one quiet line ("A and B still at odds"). The dispute itself is untouched: backing
  one side still costs the other (-6) and lifts the backed one (+2), and it escalates on the same schedule.

## 3. Discoverable locker room
- `locker_room.trade_note` builds up to three lines from the trade reading itself (face of the team, long-serving player, a signing flipped soon after, a close friend,
  glue, title core, a granted request, a player who has been trouble). No numbers, only for your own team, nothing when the deal is ordinary. Promises already have their own
  warning on the deal page, so the note does not repeat them.
- Shown in the Trade Room's right-hand panel under the answer, above the Check / Make offer buttons. Plain text under a small "Locker room" heading. It follows the talks panel when
  that redraws.
- After a trade, the reaction that already existed (inbox line and Storylines entry) now also ends the "Trade completed." line from every place a trade can be completed, once.
- Real example (Dec 7 copy): trading Dybantsa reads "the face of this team"; trading Jakucionis names Dybantsa and Haliburton as his close friends and the title team.

## Checks
- Focused Python: rotation plans, locker room, player talks, teammates, people, friends, moods, trade forecasts, fit map, display payloads.
- JS: every `tests/*.test.cjs`, plus a new test for the dispute line.
