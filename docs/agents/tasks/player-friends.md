# Player friendships drive where stars go (PLAYER-FRIENDS)

Progress: 9/9 - done, ready for review

User request 2026-12-13 ("Yes, build it"), after my pitch: the modern NBA runs on player relationships (Davis and
LeBron, Kawhi bringing George, Harden rejoining Durant) and the game had none. `teammates.py` keeps feuds but says "the
game holds no list of friendships"; `trade_morale.py` says "a traded close friend changes nothing"; trade requests never
name a team; free agents never weigh friends.

## Boundaries

- Ratings untouched (rule 1). LeBron rule untouched. Stage 2 only matters; the module works on any save.
- No shared-agent links: the game's agencies are assigned by a hash (`contract_talks.agency_for`), not real, so a link
  through them would invent friendships. Only seasons played together count (real careers 2003-04 to 2025-26 from
  `data/research/player_career_stats.json`, plus the save's own seasons in `franchise_ledger`). Hand-set real
  friendships (Kawhi and George never shared a team) would need a sourced research pass: a possible follow-up.
- Changes AI free agency and trade requests league-wide: check with season replays (stars moving, requests naming
  teams) before calling it done. Full suite on GitHub before merging.
- No game dice: friendship "chemistry" is a fixed hash of the pair; results shift only through decisions.

## Design

- **Friendship** (`player_friends.py`): seasons on the same team (a season counts in full when he played there all
  year, half when he moved mid-season, 10+ games), fading 15% a season since; history = seasons / 4 (at most 1). Bond
  = history x (0.35 + 0.65 x pair chemistry) + 0.35 for a title won together (faded the same way), at most 1. A
  difficult player's chemistry counts 70%. Friends from 0.5, close friends from 0.75, at most 3 each (strongest first,
  both sides). Rebuilt once a season (and when missing).
- **Free agency** (`play.free_agency_offer_context_score`): friends on a team's roster add context points: bond x 10 x
  the friend's standing (star 1, rotation 0.7, bench 0.4); the strongest friend counts in full, the next half, the
  next a quarter; at most 12 (about 10% of his ask; a title chase is 10-30, loyalty 8-34). Superteams come from this on their own: once one friend signs, the other's pull to that team rises.
- **Trade requests name teams**: when a player asks out, up to two teams where friends play (by bond x standing);
  a star with no friend to name and a "direction" complaint names contenders. Public requests: a buyer not on his list
  pays 12% less again on top of the asked-out discount (he may sulk and leave); listed teams pay the usual price.
  Traded to a listed team his confidence in the team rises; to another team it falls.
- **Moods** (`trade_morale.compute_trade_morale`, so the trade room's forecast shows it): a friend traded away lowers
  confidence (6 x bond) and morale (1.5 x bond); a friend arriving lifts them (3 x bond, 1 x bond).
- **Shown**: player page "Close with" (team and seasons, a title together); free agency "Friends here"; trade
  requests "wants a trade to PHX (Booker)"; news for requests with a list and signings to join a friend.

## Season replays (2026-12-13, laptop)

Two hands-off Stage 2 runs from the same new save (seed 20261213, two seasons each, Brooklyn hands-off), friendships
off (the game as before) and on: `scripts/probe_player_friends.py`, output in `output/friends/{off,on}` (summaries
kept, phase saves deleted). Friendships for "landing with a friend" come from the "on" run for both.

| Per year (two years: Oct 2026 to Oct 2028) | Off | On |
|---|---|---|
| Players changing teams | 102 | 106 |
| Stars changing teams (76 star-level players) | 9.0 | 11.5 |
| Moves landing with a friend on the new team | 2% | 2% |
| Public trade requests (stars) | 2.5 (0.5) | 2.0 (1.0) |
| Public requests naming teams (stars) | 0 of 5 | 1 of 4 (0 of 2) |

- Real reference (players-as-people design): 3 to 6 public requests a year, 0 to 2 by stars; most recent star
  requests went public with a preferred team (Davis, George, Harden, Durant, Lillard, Butler). Top-75 players changing
  teams in a real year: roughly 10 to 15 (judgment from recent seasons).
- Read: star movement 9 to 11.5 is within one seed's noise and inside the real range. Requests are too few to judge
  the naming rate; both star requests were Paul Reed (Detroit, a role complaint, no friends: nothing to name). Keegan
  Murray named San Antonio. Reunions in the "on" run: Al Horford and Marcus Smart both to Sacramento; Ayo Dosunmu to
  Sacramento with Zach LaVine.
- Both runs logged the same staff-slot audit warning in 2027-28 ("team_bkn staff slots ..."): not from this change.

## Resume state

- Built: `player_friends.py` (web, free-agent points, wish lists, morale effects, screen views); hooks in play.py
  (score term + daily refresh), player_people.monthly_moods (row["wish"], news/inbox sentence, event "wish"),
  league_moods (news), save.py (canonical/active "people_wish"), transactions (off-list discount), trade_talks (first
  call, "named_you", thread line), trade_morale (effect 5), teammates.ties_for_team (hearts), franchise_ties ledger
  minutes; GUI player-friends.js, player page line, free agency view + heart.
- Tuning done on the Miami save: no random chemistry (it erased LeBron-Davis, Jokic-Murray); minutes-weighted seasons;
  fade 0.93 floor 0.4; five friends; diminishing free-agent sum (1, 1/2, 1/4), cap 12.
- Tests: tests/test_player_friends.py (14); 127 related tests pass; 124 browser test files pass.
- Replays done (above).
- Done: quick suite 3,923 tests pass (full suite not run); board row at review; the user's game restarted; test
  server entry and test saves removed.
- Follow-ups worth considering: hand-set real friendships between players who never shared a team (Kawhi Leonard and
  Paul George, the 2003 draft class), from a sourced research pass; a role-complaint star with no friends names no
  team (real stars usually do): could name teams where he would start.
