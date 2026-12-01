# STAR-FA-PRICES: stars signing for about $16M; one market-based extension price

Progress: 5/5 - round 4 done: run on Azure in, report filled, ready for the coordinator's review

Owner: Claude (side session, worktree `sharp-jepsen-3b5c3d`, branch `claude/sharp-jepsen-3b5c3d`). Not pushed to main.

## Round 4 (2026-11-30): the April-June slowdown, and the user's offers on the last day
**TL;DR**
- The slowdown is not in the code. Timed on the same saved league, round 3's code and round 2's take the same time
  from mid-April to the June 30 market (about 103 s of processor time each). The round 3 run shared the laptop with
  other sessions' jobs.
- The last call now weighs the user's standing offers: a player takes the user's offer when it pays at least as much
  as the best AI offer, so he no longer signs with an AI team for less than the user offered.
- On the Azure pool, the two-summer run on this branch takes the same time as on main (1,816 s against 1,820 s),
  and April-June matches main step by step. The one new cost is the last call itself: about 20-25 s once per summer
  on the market's last day (Azure seconds; the laptop is faster).

### Timing (stopwatch, processor seconds; `output/star-fa-speed/phase_timer.py`)
From a run's end-of-regular-season save (April 13, 2028) to the free-agency market, driven by the same choices the
run makes, each in its own process with one other job on the laptop:

| Step | Round 3 code, round 3 league | Round 2 code, same league | Round 3 code, round 2's league |
|---|---|---|---|
| play-in and playoffs (April 13 -> June 12) | 39.2 | 39.5 | 40.1 |
| playoffs -> June 17 | 6.6 | 6.8 | 6.1 |
| re-signing, first window | 7.7 | 7.8 | 6.9 |
| draft | 35.8 | 37.5 | 38.2 |
| draft -> two days later | 2.0 | 2.0 | 2.2 |
| re-signing -> June 30 | 9.6 | 9.9 | 9.8 |
| **total** | **100.9** | **103.5** | **103.3** |

The same stretch took 1,153 s in the round 3 run log and 166 s in round 2's. The suspects named in the review were
also timed directly on the April 13 save: the AI extension pass takes 0.7 s with the star reserve on or off (the
stars' market values are computed once per pass already, about 10 of them). Other sessions' jobs ran during the round
3 run: a parallel test suite until 15:30, star-line calibration runs at 15:41-15:43, a league-profile build at 15:48.
The run's first regular-season month (November 2026, before any round 3 rule can act) was already twice round 2's
(29.7 s against 15.4 s). No speed change was made.

### The user's offers on the market's last day
Bids are stored in `free_agent_offers` with the bidding team; each market day `resolve_free_agency_day_state` lets
every player take his best acceptable offer, the user's included. The last call ran after that and asked AI teams
only, so a regular holding a user offer below his ask could sign with an AI team for less (for example $3.9M against
the user's $10M). Now `play.free_agency_last_call_state` takes the user's best active offer when it pays at least as
much as the best AI offer, or when there is none; an AI team gets him only if the user's offer can no longer be
completed (the cap). Hands-off runs have no user offers, so their results don't change. Tests:
`LastCallUserOfferTests` (3).

### Two-summer run on the Azure pool, this branch against main (2026-12-01)
Both jobs side by side on two idle pool machines (`star-fa-r4` on Sweden, `star-fa-main2` on Canada 2), same seed and
engine (Stage 2), after merging main (`e0fb0533`: star stat lines, the app.js split). Main's run script was given this
branch's `--engine` option (harness only). Seconds per step; Azure is slower than the laptop, so read the ratios:

| Step | 2027 main | 2027 branch | 2028 main | 2028 branch |
|---|---|---|---|---|
| regular season, April 12 -> 13 | 6.5 | 6.4 | 9.5 | 9.5 |
| play-in and playoffs | 46.3 | 45.6 | 71.9 | 64.3 |
| playoffs -> June 17 | 13.2 | 14.1 | 18.7 | 19.5 |
| re-signing, first window | 9.8 | 9.7 | 17.8 | 17.4 |
| draft | 47.3 | 45.0 | 61.7 | 58.2 |
| draft -> two days later | 6.8 | 6.7 | 9.3 | 9.4 |
| re-signing -> June 30 | 19.1 | 19.6 | 23.1 | 22.0 |
| free-agency days 1-4 | 133.8 | 128.7 | 147.1 | 145.5 |
| **market's last day (the last call)** | **9.7** | **34.5** | **21.0** | **42.9** |
| July 4 -> September 1 | 57.6 | 56.1 | 66.3 | 69.0 |
| **whole run (two seasons)** | | | **1,820** | **1,816** |

The last call asks every AI team about each unsigned regular and rebuilds the league view after each signing (19 in
2027, 14 in 2028); that is its cost. Results differ from the round 3 run because main changed underneath (rating
steps, star stat lines), not only by the minimum fallback: a run on main's code is a different league by summer 2027.

Outcomes, this run (`output/star-fa-after-5`):
- Free agents rated 76+ (with a market ask): 2027, 29, of whom 1 unsigned at the season's start (Adem Bona) and 6 on
  camp deals; 2028, 40, of whom 3 unsigned (Jusuf Nurkić; Javon Small and Izaiyah Nelson) and 12 on camp deals.
- Last-call signings: 19 (2027) and 14 (2028), most of them one-season deals under $4.5M.
- Spending: $410.1M (2027) and $584.7M (2028; re-signings 11 deals $183.9M).
- Extensions: 2027-28, 35 (27 veteran, 8 rookie-scale); 2028-29 through October 1, 31 (22, 9).
- Stars who could extend: 16 of 19 in 2027; 11 of 15 in 2028 through October 1.

Tests: the 13 focused modules plus `test_extension_builder_payload` (merge conflict there) on Azure after the merge:
165 tests, no failures, 6 skipped on the pool machine (before the merge, on the laptop: 157, no failures, none
skipped). The full suite is the coordinator's.

## Round 3 (2026-11-30): good free agents no longer fall through to the minimum
**TL;DR**
- Ja Morant and Kelly Oubre fell to the minimum because the teams bidding on them broke their own offers (spent the room
  or took a hard cap elsewhere first). Teams now keep their open offers, and on the market's last day every unsigned
  regular takes the best real offer anywhere: a one-season deal when it is well below his ask, the minimum only when
  no team in the league can pay more.
- Stars extend more: 16 of 19 eligible in 2027 (round 2: 12 of 18), with the 27-extension veteran limit kept but
  stars served first. The three who didn't are aging stars whose teams would not pay 90% of their market value.
- Still open: players rated 76-80 who are mostly backup centers still end up on minimum camp deals, because by mid-July
  no team has room or an exception left for them. Their displayed overall puts them in the league's top 80-130, far
  above what the market and their coaches' minutes say. That is a rating-display question (follow-up), not pricing.

The coordinator's review of round 2 found Ja Morant (79.6) and Kelly Oubre (77.8) signing with Cleveland for $3.8M and
$4.2M in summer 2028: unsigned all market, swept up by the September roster pass on the minimum.

### What happened (day-by-day trace of that market, `output/fa-trace-off/trace.json`)
Both had real offers on day 1: Morant from Milwaukee ($30.0M, his old team's rights) and Dallas ($23.7M of cap room);
Oubre from Memphis and Detroit ($16.1M mid-level each). All four died before he took one, each because the bidding team
undercut its own offer:
- **Dallas** held its room for Morant, then used its bi-annual exception on a bench guard (Tyrese Martin, $5.8M). Using
  an exception over the cap gives up cap room, so the Morant offer became illegal.
- **Memphis and Detroit** each took in a sign-and-trade, which hard-caps a team at the first apron; that put their own
  Oubre offers (and Memphis's re-signing of Jaylen Wells) over it.
- **Milwaukee**: when Morant went to accept, the owner's tax plan said no. (Morant is out injured until June 2029, and
  Milwaukee is rebuilding.)
The market lasts five days and then closes; his ask had come down only to $21.1M. The September pass then signs a short
roster's needs at the minimum, regulars included.

### The fix
1. **A team's open offers are commitments** (`play.ai_bid_payment`, `sign_and_trade.ai_pass`). This is the main fix and
   the "GMs plan ahead" part: teams already bid on their top targets first, and now nothing they do later breaks those
   offers. A team holding cap room for an offer doesn't use an exception that gives the room up; a deal that hard-caps
   the team must leave room under that cap for its other open offers; a team doesn't take a sign-and-trade whose hard
   cap would break them. Replaying the 2028 market with only this change: Morant re-signs with Milwaukee for $30.0M,
   Oubre signs with Detroit for $16.1M.
2. **Last call on the market's last day** (`play.free_agency_last_call_state`), the backstop. Every regular still
   unsigned (20+ healthy minutes or an ask of $8M+) hears from his old team and the 12 teams that rate him best; if the
   best of those is no better than twice the minimum, every other team is asked too. Each offers the most it can
   legally pay within its owner's tax plan and its roster plan, never above his ask, and he takes the best. Under 70% of
   his ask it is a one-season "prove it" deal. If no team anywhere can pay more than the minimum, he takes the best
   one-season minimum (guaranteed) instead of sitting out the year; the final run had De'Anthony Melton and Vince
   Williams Jr. (20+ minutes each) unsigned all of 2027-28 for that reason, so this was added after it
   (`play.ai_minimum_payment`).
3. **The September pass no longer signs a regular at the minimum** (`save.strategic_free_agent_signings`); a regular
   is the last call's job.

### The user's notes on round 2, also changed here
- **"The veteran limit shouldn't be why stars don't extend."** Right: in round 2 it wasn't actually the reason, and the
  report was wrong to say so. Checked star by star, the six who didn't extend had other causes: Anthony Davis's team
  ranked him low; Cleveland ranked Evan Mobley at 36 of 100 while he was injured; Morant's team was $40K short of his
  price; Embiid, Adebayo, Markkanen and Zubac's teams would pay 80-92% of their market value and the talks simply
  failed. Changed: (a) an injured regular is ranked at his healthy minutes, as his price already is
  (`save.ai_extension_priority`); (b) when the team's limit is below his price but at least the 90% he would accept
  rather than test free agency, they meet at the team's limit instead of walking away (`save.process_ai_extensions`);
  (c) the 27-a-season veteran limit is kept, but the season's eligible stars (open-market value $30M+) are served
  first: near the limit, a lesser player waits if signing him would leave no place for a star still to come
  (`save.extension_ceiling_exempt`, `STAR_RESERVE_HORIZON`).
- **"From 36 on, one season" as a global rule:** a player still good enough to start for a contender (on-court value
  68+) and not a health risk gets two seasons at 36+ (`contract_ai.preferred_contract_years`).
- **Golden State and Jimmy Butler:** the extension walk-away gave a team entering its window (labelled "developing")
  the same 18% cut for a player 31+ as a full rebuild, putting Golden State's limit for Butler at the floor (0.72).
  Now a team entering its window takes 4%, as the fit score already did (`contract_ai.team_walkaway_offer`). Butler's
  low fit with Golden State (19 of 100) came from the fit score itself: almost all of it is age against the
  "developing" label, and it never reads how he plays with Curry or Golden State's listed need for rim pressure. That
  went to its own session (TEAM-FIT, branch `claude/interesting-leakey-1cc19d`, commit `0ad44676`): it reports Butler's
  fit with Golden State at 55 after the change. Golden State's "entering its window" label is likely from four rotation
  players being injured at the time (Podziemski, Moody, Butler, Porziņģis); passed to the same session.
- **Cap room and sign-and-trades planned ahead:** a separate session wires AI teams to clear room or line up a
  sign-and-trade for a summer target (branch `claude/cap-room-planning-1d840e`, commit `6d8c908c`). Not merged here.

### Final two-summer run (Stage 2, laptop, seed 20261126, `output/star-fa-after-4`, 66 minutes)
No crash; the three audit errors are the same standing notes as before. This run has everything above except the
last call's minimum fallback (added after it); the replay of both markets with it is below.

**Free agents rated 76+ (displayed overall; about the league's top 225, a 7th or 8th man and up).** Unsigned when the
season starts, and on a non-guaranteed minimum camp deal signed in mid-July after the market closed. Players with no
market ask (restricted free agents of Brooklyn, the hands-off test team, which makes no moves) are left out.

| Run | 2027: free agents | unsigned | camp deal | 2028: free agents | unsigned | camp deal |
|---|---|---|---|---|---|---|
| Before any of this work | 37 | 7 | 11 | 37 | 3 | 12 |
| Round 2 | 32 | 6 | 9 | 40 | 6 | 12 |
| Round 3 code, first run | 32 | 1 | 6 | 39 | 4 | 10 |
| **Round 3, final run** | 27 | 4 | 9 | 42 | 4 | 17 |
| Final run's 2028 market replayed with the minimum fallback | | | | 42 | 3 | 11 |

The replay (`output/star-fa-replay5-2028`, the final run's June 30 save with today's code) stops on September 1, so
its "unsigned" are as of that day; two of its three (Yves Missi, Javon Small) are restricted, and in the final run Missi
took his qualifying offer on September 30. With the fallback the last call signed 20 players instead of 8: Keon Ellis
(Denver), Jonathan Isaac (Golden State), Mouhamed Gueye (Clippers) and Max Strus (Dallas) take guaranteed one-season
minimums because no team in the league had more to offer; the rest take one-season deals above the minimum. Summer 2027
could not be replayed: a run keeps only its final history file, and a save from a year earlier no longer matches it.

No regular now signs for the minimum while any team can pay more. The camp-deal players are mostly centers rated 77-80
who opened at $12-14M, saw their asks fall below $8M with no offers, and play under 20 minutes, so they are not
"regulars" for the last call (Jonathan Isaac 79.8, Day'Ron Sharpe 79.4, Mouhamed Gueye 78.9, Goga Bitadze 78.8, Zach Collins
78.2, Oso Ighodaro 77.9, Isaiah Jackson 77.8, Jaxson Hayes 77.1). Their coaches play them as backups and the contract
model prices them that way; only the displayed overall ranks them near the top 100. Checked for De'Anthony Melton in
2027: 23 teams had no room or exception left, 5 had one but their owner's tax plan said no, 1 had no roster place.

Every free agent rated 76+ in the final run (old team, new team, way of paying, first-year salary, years, opening ask):

Summer 2027:

| Player | Overall | Old team | New team | Way of paying | Salary | Years | Opening ask |
|---|---|---|---|---|---|---|---|
| Jaylin Williams | 80.9 | OKC | ATL | mid-level | 15.5 | 3 | 26.8 |
| Paul Reed | 80.6 | DET | PHX | mid-level | 6.7 | 2 | 9.7 |
| Damian Lillard | 80.3 | POR | POR | Bird rights | 16.0 | 1 | 23.2 |
| Cason Wallace | 80.0 | OKC | OKC | Bird rights | 15.0 | 4 | 25.4 |
| Day'Ron Sharpe | 80.0 | BKN | DET | mid-level | 6.4 | 1 | 24.4 |
| Jonathan Isaac | 79.8 | ORL | PHX | camp deal (minimum, not guaranteed) | 4.0 | 1 | 14.5 |
| Goga Bitadze | 79.6 | ORL | CLE | camp deal (minimum, not guaranteed) | 3.6 | 1 | 12.0 |
| Jalen Smith | 79.4 | CHI | CHI | Bird rights | 12.9 | 3 | 13.8 |
| Egor Dëmin | 78.4 | BKN | MIL | bi-annual | 5.6 | 1 | 31.2 |
| Josh Hart | 78.4 | NYK | NYK | Bird rights | 21.9 | 4 | 20.0 |
| Michael Porter Jr. | 78.0 | BKN | MIL | mid-level | 15.5 | 3 | 17.8 |
| Isaiah Stewart | 77.8 | MEM | UTA | camp deal (minimum, not guaranteed) | 3.4 | 1 | 12.2 |
| D'Angelo Russell | 77.2 | - | POR | taxpayer mid-level | 4.9 | 2 | 4.4 |
| Jaxson Hayes | 77.1 | UTA | DET | camp deal (minimum, not guaranteed) | 3.6 | 1 | 11.7 |
| Tristan Vukcevic | 77.0 | WAS | MIA | camp deal (minimum, not guaranteed) | 2.7 | 1 | 14.0 |
| Miles McBride | 76.9 | NYK | CHI | mid-level | 15.4 | 3 | 17.0 |
| Cam Whitmore | 76.9 | - | MEM | room mid-level | 9.6 | 3 | 14.9 |
| Brandon Boston | 76.7 | - | DAL | camp deal (minimum, not guaranteed) | 2.9 | 1 | 6.0 |
| Vince Williams Jr. | 76.7 | - | unsigned | - | - | - | 16.3 |
| Craig Porter Jr. | 76.6 | CLE | ATL | bi-annual | 5.6 | 2 | 8.1 |
| De'Anthony Melton | 76.5 | GSW | unsigned | - | - | - | 16.8 |
| Luka Garza | 76.5 | MIN | WAS | camp deal (minimum, not guaranteed) | 3.2 | 1 | 8.6 |
| Terry Rozier | 76.5 | - | MIA | mid-level | 10.1 | 3 | 11.9 |
| Marcus Smart | 76.4 | HOU | unsigned | - | - | - | 11.8 |
| Trayce Jackson-Davis | 76.4 | TOR | CHI | camp deal (minimum, not guaranteed) | 2.7 | 1 | 8.8 |
| Max Strus | 76.1 | LAC | NYK | camp deal (minimum, not guaranteed) | 4.0 | 1 | 16.0 |
| Lonzo Ball | 76.0 | - | unsigned | - | - | - | 14.6 |

Summer 2028:

| Player | Overall | Old team | New team | Way of paying | Salary | Years | Opening ask |
|---|---|---|---|---|---|---|---|
| Scotty Pippen Jr. | 82.1 | TOR | LAC | cap room | 19.0 | 4 | 25.4 |
| Derrick White | 82.0 | BOS | BOS | Bird rights | 25.9 | 4 | 28.7 |
| Isaiah Stewart | 80.2 | DEN | LAC | room mid-level | 9.9 | 3 | 14.8 |
| Jonathan Isaac | 79.8 | - | MIL | camp deal (minimum, not guaranteed) | 4.2 | 1 | 14.5 |
| Yves Missi | 79.7 | NOP | NOP | qualifying offer | 8.0 | 1 | 13.9 |
| Day'Ron Sharpe | 79.4 | DET | IND | camp deal (minimum, not guaranteed) | 3.5 | 1 | 13.7 |
| Egor Dëmin | 79.4 | MIL | NOP | mid-level | 16.1 | 4 | 33.1 |
| Ryan Dunn | 79.2 | PHX | SAC | mid-level | 14.2 | 3 | 13.7 |
| Mouhamed Gueye | 78.9 | LAC | BOS | camp deal (minimum, not guaranteed) | 3.0 | 1 | 14.2 |
| Goga Bitadze | 78.8 | CLE | HOU | camp deal (minimum, not guaranteed) | 3.8 | 1 | 12.0 |
| De'Anthony Melton | 78.5 | BKN | DAL | mid-level | 15.2 | 3 | 20.4 |
| Gui Santos | 78.4 | ORL | UTA | mid-level | 5.4 | 1 | 23.0 |
| Ajay Mitchell | 78.3 | OKC | NOP | Bird rights (sign-and-trade) | 22.3 | 4 | 24.8 |
| Zach Collins | 78.2 | UTA | POR | camp deal (minimum, not guaranteed) | 4.2 | 1 | 13.6 |
| Oso Ighodaro | 77.9 | CLE | LAC | camp deal (minimum, not guaranteed) | 2.8 | 1 | 13.2 |
| Isaiah Jackson | 77.8 | CHI | SAC | camp deal (minimum, not guaranteed) | 3.5 | 1 | 12.7 |
| Ryan Rollins | 77.8 | MIL | MIL | Bird rights | 24.8 | 5 | 23.3 |
| Jusuf Nurkić | 77.7 | HOU | unsigned | - | - | - | 13.3 |
| Kelly Oubre Jr. | 77.7 | IND | MEM | mid-level | 16.1 | 3 | 20.7 |
| Jalen Green | 77.7 | PHX | NOP | Bird rights (sign-and-trade) | 20.1 | 4 | 22.3 |
| Keon Ellis | 77.1 | BKN | unsigned | - | - | - | 22.4 |
| Jaxson Hayes | 77.1 | NYK | MIA | camp deal (minimum, not guaranteed) | 3.8 | 1 | 12.4 |
| Obi Toppin | 77.1 | SAS | NYK | camp deal (minimum, not guaranteed) | 3.8 | 1 | 13.0 |
| Vince Williams Jr. | 77.0 | BKN | HOU | mid-level | 3.9 | 1 | 16.3 |
| Nikola Topić | 77.0 | - | PHX | camp deal (minimum, not guaranteed) | 2.8 | 1 | 11.6 |
| Max Strus | 76.7 | CHA | NYK | camp deal (minimum, not guaranteed) | 4.2 | 1 | 16.0 |
| Jonathan Kuminga | 76.5 | DEN | MIA | mid-level | 6.0 | 1 | 19.4 |
| Noa Essengue | 76.4 | HOU | HOU | Bird rights | 7.7 | 3 | 11.0 |
| Trayce Jackson-Davis | 76.4 | LAL | NOP | camp deal (minimum, not guaranteed) | 3.0 | 1 | 8.8 |
| D'Angelo Russell | 76.4 | LAL | DAL | bi-annual | 4.4 | 2 | 4.4 |
| Trentyn Flowers | 76.4 | MIA | SAC | bi-annual | 5.8 | 2 | 6.0 |
| Luka Garza | 76.4 | POR | ATL | taxpayer mid-level | 6.4 | 2 | 8.6 |
| Javon Small | 76.4 | WAS | DEN | camp deal (minimum, not guaranteed) | 2.7 | 1 | 13.0 |
| Brandon Boston | 76.4 | - | CLE | camp deal (minimum, not guaranteed) | 3.3 | 1 | 6.0 |
| Kris Dunn | 76.3 | IND | unsigned | - | - | - | 14.2 |
| Nickeil Alexander-Walker | 76.2 | ATL | ATL | Bird rights | 18.5 | 5 | 19.8 |
| Baylor Scheierman | 76.2 | DET | DET | Bird rights | 8.9 | 3 | 12.2 |
| Anfernee Simons | 76.2 | MIN | BOS | mid-level | 16.1 | 3 | 19.7 |
| Izaiyah Nelson | 76.1 | ORL | unsigned | - | - | - | 11.7 |
| Moritz Wagner | 76.0 | BKN | ORL | camp deal (minimum, not guaranteed) | 4.2 | 1 | 12.1 |
| Cole Anthony | 76.0 | IND | MEM | camp deal (minimum, not guaranteed) | 3.8 | 1 | 11.5 |
| Myron Gardner | 76.0 | OKC | IND | camp deal (minimum, not guaranteed) | 3.5 | 1 | 11.6 |

**Free-agent spending** (first-year salaries signed June-September; millions):

| Summer | Before (current engine) | Round 2 | Round 3, first run | Round 3, final run |
|---|---|---|---|---|
| 2027 | 433.7 | 387.4 | 449.8 | 338.5 (re-signings 1 deal $9.0M, open market 40 deals $329.5M) |
| 2028 | 478.8 | 432.1 | 614.7 | 444.8 (re-signings 4 deals $62.3M, open market 39 deals $382.5M) |

2027 is lower mainly because more stars extended the summer before instead of reaching the market. By displayed
overall, final run (median, lowest-highest): 80-84 $15.0M (6.7-15.5), 3 deals in 2027 and $19.0M (9.9-25.9), 5 in 2028;
76-80 $9.6M (4.9-21.9), 11 and $8.4M (3.9-24.8), 16; 72-76 $4.7M (1.9-22.8), 25 and $6.2M (3.0-20.3), 19. Bird-rights
re-signings in the market are logged as open-market deals by this count.

**AI extensions per league year** (target about 36: 9 rookie-scale, 27 veteran):

| Run | 2027-28 | 2028-29 (through Oct 1) |
|---|---|---|
| Round 2 | 37 (27 veteran, 10 rookie-scale) | 28 (20, 8) |
| Round 3, first run | 36 (28, 8) | 20 (13, 7) |
| **Round 3, final run** | **37 (27, 10)**; July 11, August 17, September 1, October 6, November-December 2 | **32 (24, 8)**; July 14, August 16, September 2 |

**Stars who could extend** (top 40 by displayed overall):
- 2027: **16 of 19** (round 2: 12 of 18). Extended: Dončić $56.3M, Edwards $54.7M, Haliburton $46.6M, Derrick White
  $41.4M, Barnes $40.6M, Jalen Johnson $40.4M, Clingan $37.5M, Jarrett Allen $36.5M, Cunningham $36.3M, Castle $36.2M,
  Morant $35.9M, Mobley $34.2M, Maxey $31.7M, Markkanen $28.4M, Adebayo $28.0M, Zubac $25.4M. Not: Kevin Durant (39;
  Houston would pay $33.1M of his $37.9M value, under the 90% he takes over free agency), Joel Embiid (Philadelphia
  89% of $37.8M, just under), Anthony Davis (Washington, rebuilding, 72%).
- 2028, through October 1: 11 of 16. Kawhi Leonard, Alex Caruso, Isaiah Hartenstein and Embiid are not due until
  October-November (their teams can still extend them before the season's deadline). Dylan Harper (San Antonio) was
  blocked by an older rule: the extension check treats the second apron as a hard cap in every future season. San
  Antonio used the taxpayer mid-level in July 2028, which hard-caps 2028-29 only; real rules don't hard-cap the
  seasons an extension covers. Follow-up below, not changed here.

### Ryan Dunn at $25.9M x5 (round 2 run)
Intended. At 24 he starts (24.7 minutes) with an on-court value of 64, which the model prices as a high-end starter on
the star formula: a $27.4M ask; Phoenix re-signed him in June for $25.9M. Real young defensive starting wings sit in the
same place (Dyson Daniels $25.0M, Ausar Thompson $26.7M, Christian Braun about $25M; Toumani Camara lower at $18.1M).
In the before run he was priced by the minutes rule ($8.6M).

### Tests (round 3)
New in `tests/test_star_fa_prices.py`: `Round3ContractRuleTests` (3: two seasons at 36+, the walk-away for a team
entering its window, a star's place in the season's extension count), `LiveBidCommitmentTests` (3: room held for an
offer, a hard cap leaving room for open offers, the last call's one-season minimum), and a meet-in-the-middle case in
`AITeamLimitTests`. After the last change: 154 tests across 13 free-agency, extension and cap modules, all pass
(`output/star-fa-prices-3/tests`). The full suite is for the merge.

### Follow-ups
- **Displayed overall vs market for backup centers.** Players rated 77-80 whom coaches and the contract model treat as
  backups (Isaac, Sharpe, Bitadze, Gueye, Collins) look like top-100 players on the ratings screen and sign camp deals.
  Rule 4 (what the user sees must match what the engine uses) says to look at the overall's weighting for bigs.
- **Extensions and the hard cap.** `save.extension_offer_fits_hard_cap` checks every season of an extension against
  the second apron as if hard-capped; only a season where a hard cap was actually triggered should be. Blocked Dylan
  Harper's rookie-scale extension in 2028.
- **Camp deals during free agency.** The camp pass (`camp.ai_invites`) signs anyone under its minutes line; with the
  last call now signing regulars first this mostly takes fringe players, but it never checks whether a larger route
  is open.

## Round 2 (2026-11-30): starters, injured players, and the team's own limit
The coordinator held the extension price back: it priced from free-agency asks, and plain "starters" still asked
minutes x $0.48M, so good young starters could be locked up for a bench salary. Three changes, rebased onto current
main (the earlier pay-cut commit is gone; the star fix is still on this branch until main has its copy):

1. **Starters get the contract model's price** (`contract_ai.starter_market_ask_millions`): the same formula the star
   labels use (value, label, age, health, asking multiplier, grown with the cap, never above his maximum), for the
   "starter" label and for specialists under 24 minutes. The minutes rule stays as a floor. Free agency
   (`play.with_star_market_ask`) and extensions (`open_market_price_millions`) both use it. **This covers
   TEN-SEASON-2's "free agents rated 60 to 70 all sign for about $15M" finding.**
2. **An injured player is priced at his healthy minutes** (`contract_ai.market_pricing_player`). A player out injured has
   no minutes in that day's coach projection, so the contract model read him as a bench player: Jimmy Butler, Brandon
   Ingram and Dereck Lively in a new save, Kon Knueppel after his April knee surgery. Trade values already read such a
   player at his usual minutes (`transactions.trade_value_role_minutes`); contract prices now do the same.
3. **AI teams respect their own limit** (`save.process_ai_extensions`). Before this, an AI team extended whenever the
   talks produced any offer, even with no agreement. Now it pays at most its walk-away share of his market value
   (the share talks already compute from fit, team phase, financial discipline and star chasing: 0.72 to 1.11). In
   the opening save 37 of the 115 eligible players are on a team whose share is below his price (mostly older
   players on rebuilding or disciplined teams: Anthony Davis, Paul George, Gobert, LaVine).

No ratings changed. The random-number order is unchanged (the team's share comes from its own seeded draw); prices,
who waits and which teams pass change.

**What can still stop an AI extension:** not due yet (the team's timing); the team's "we pass" check (29+, 22+
minutes, ask $12M+, and poor production, a losing record, or 32+ with a $18M+ ask); the season ceiling (9 rookie-scale,
27 veteran); priority below the team's bar; talks that produce no offer; he waits for free agency (his limit under 90%
of market value); the new team limit; and the hard cap.

### Jimmy Butler at 37: how age enters the price and the length
His extension price is $34.3M for one season (market value $36.1M less 5%), against $56.8M this season. How it gets
there:
- **Label:** a player 36 or older who still plays 25+ healthy minutes and is still good (on-court value 62+) is a
  "veteran star" (`contract_role_tier`). Butler: 30 healthy minutes, on-court value 68 (he is injured in the new save,
  so before round 2 he read as a bench player at $12.5M).
- **Price:** the contract model's value-based amount, then three age terms: 7% off from 35 (14% from 38); a heavier pull
  toward his current salary from 34 (37% of the way to $56.8M for a veteran star, against 18% for a regular starter);
  and the health-risk deduction, which is small for him (risk 2.5, the deduction starts at 4). Then the usual 8%
  asking margin and cap growth.
- **Length:** one season from age 36 (`preferred_contract_years`); 33 to 35 get two.
- **Is that intended?** Yes for a 37-year-old who is still a top-60 player: real teams have paid that age bracket on
  one- and two-year deals at or above this level (Curry, Durant, LeBron). The weak spot is the injury itself: the
  health-risk score does not treat his current injury as a risk, so the price does not drop for it. That belongs to
  the health model, not the contract price. In practice his team will not pay it: Golden State's own limit for him
  is the lowest in the league (0.72 of market value, $26.0M), so the AI passes and he plays out his deal.

### AI teams and talks that end without agreement
Round 1 signed an AI extension whenever the talks produced any offer, even with no agreement, because the price was
no longer the talks' number. Round 2 adds the team's side back: the team pays at most its walk-away share of his
market value (the same share the talks use, from fit, team phase, financial discipline and star chasing), and passes
otherwise. A team can no longer be made to pay a market price its own valuation rejects.

### Extension candidates by displayed overall (new 2026 save, seed 7; millions)
| Overall | Players | Contract model ask (median) | Market value before round 2 | Market value now | Now / model ask |
|---|---|---|---|---|---|
| 84+ | 5 | 42.2 | 54.1 | 54.1 | 1.24 |
| 80-84 | 9 | 30.2 | 32.6 | 33.3 | 1.07 |
| 76-80 | 39 | 18.6 | 13.4 | 23.7 | 1.17 |
| 72-76 | 49 | 9.3 | 10.4 | 10.7 | 1.18 |
| under 72 | 13 | 6.0 | 6.1 | 6.1 | 1.07 |

| Player | Overall | Model ask | Before | Now | Real deal |
|---|---|---|---|---|---|
| Domantas Sabonis | 77.5 | 21.1 | 15.6 | 22.6 | paid $48.6M on his current deal (signed 2023) |
| Michael Porter Jr. | 77.5 | 21.8 | 14.7 | 22.1 | |
| Jalen Green | 76.1 | 19.3 | 12.9 | 22.5 | |
| Dejounte Murray | 77.4 | 20.3 | 13.4 | 21.3 | |
| Brandon Ingram (injured) | 77.9 | 16.0 | 12.7 | 26.4 | |
| Jimmy Butler (injured, 37) | 81.6 | 16.0 | 12.5 | 36.1 | |
| Dereck Lively (rookie scale, injured) | 78.5 | 16.0 | 12.0 | 27.9 | |
| Cason Wallace (rookie scale) | 77.6 | 18.1 | 13.4 | 26.0 | |
| Jaylin Williams | 79.6 | 18.6 | 9.6 | 26.8 | now waits for free agency (limit far below) |
| Andrew Nembhard | 75.1 | 15.4 | 14.4 | 19.0 | |
| Haliburton, Towns, Giannis, Pritchard | | | | unchanged | (star labels) |

Eight players now wait for free agency (three before): Moses Moody, Okongwu, Avdija, Isaiah Joe, Jaylin Williams,
Isaiah Jackson, Kyle Filipowski, GG Jackson. All are paid far below their market value, so the most an extension may
pay them is under 90% of it.

### Against 82 real veteran deals (2025 and 2026 summers; real first-year salary / game price, median)
| Real salary | Deals | Before round 2 | Now | Middle half now |
|---|---|---|---|---|
| All | 82 | 1.03 | 0.97 | 0.71-1.19 |
| $30M+ | 18 | 1.19 | 1.19 | 1.05-1.38 |
| $15-30M | 24 | 1.42 | **1.11** | 0.92-1.25 |
| $5-15M | 40 | 0.82 | 0.71 | 0.50-0.90 |

Not fitted to any one deal. Deals that read as outliers rather than targets:
- **Consensus overpay:** Trae Young ($49.5M real, game $21.7M as a starter).
- **2026 bargains:** Kuminga $6.1M, Simons $6.0M, Melton $5.5M, Smart $6.1M real; the game prices them $15-18M. Day'Ron
  Sharpe ($10.0M, game $25.0M), Keon Ellis ($8.8M, $20.2M), Mark Williams ($11.7M, $21.7M) too. This is why the
  cheapest band moved the wrong way: the 2026 market had little cap room, which the game's ask does not know about. In
  free agency an ask with no bidders drops 10% a day, so these come down on their own. An extension has no such
  correction, but the team's limit above applies.
- **Porziņģis** ($19.5M real, game $39.3M): injured in the new save, so the healthy-minutes rule prices him as the
  starter his ratings say he is; his injury history takes only a little off. Worth watching.
- Real teams paid veterans more than the game: Draymond Green $27.7M (game $19.0M), Dillon Brooks $22.5M ($15.6M),
  McCollum $21.0M ($15.6M).

### Two-summer run (Stage 2, laptop, seed 20261126, 2026-11-30)
Ran alone at low priority in 24 minutes, no crash, peak memory 4.9 GB. The three audit errors are standing notes also
present at the start of a new save (players in an unlisted status, an award check, a staff-slot check).

Free-agent spending, first-year salaries of every signing June-September (millions):

| Summer | Before (current engine) | Round 1 (current engine) | Round 1 (Stage 2) | Round 2 (Stage 2) |
|---|---|---|---|---|
| 2027 | 433.7 | 427.6 | 368.4 | 387.4 (re-signings 2 deals $13.0M, open market 40 deals $374.4M) |
| 2028 | 478.8 | 579.0 | (run stopped) | 432.1 (re-signings 4 deals $64.9M, open market 38 deals $367.2M) |

Signed salary by displayed overall (re-signings and open-market deals; median, lowest-highest):

| Overall | Before 2027 | Before 2028 | Round 2 2027 | Round 2 2028 |
|---|---|---|---|---|
| 80-84 | 14.1 (11.4-28.3), 4 deals | 10.9 (7.3-25.9), 4 | 15.2 (7.5-24.2), 4 | 25.4 (16.1-25.8), 3 |
| 76-80 | 10.9 (3.8-21.5), 14 | 10.7 (3.4-21.5), 16 | 13.9 (3.6-16.7), 13 | 9.6 (3.8-25.9), 16 |
| 72-76 | 6.2 (1.9-22.8), 28 | 4.8 (1.9-21.5), 30 | 4.5 (1.9-18.6), 25 | 6.9 (0.0-20.5), 23 |

**What this says about TEN-SEASON-2's "everyone rated 60 to 70 signs for about $15M":** the asking price is fixed (a
starter now asks his contract-model price), but a player who changes teams still signs near the mid-level exception,
because almost no team has cap room when the market opens: none in summer 2027 of this run, two in 2028 (Brooklyn
$16.2M, Dallas $23.7M). A team over the cap can pay a newcomer at most the mid-level (about $15.6M), whatever his
price. That is the "likely cause" TEN-SEASON-2 named, now confirmed. Pricing cannot fix it; it is the league's
payroll level (how much room teams leave themselves each summer). Proposed as its own follow-up.

AI extensions per league year (target about 36: 9 rookie-scale, 27 veteran):

| Run | 2027-28 | 2028-29 (through Oct 1) |
|---|---|---|
| Before (current engine) | 33 (27 veteran, 6 rookie-scale) | 25 (16, 9) |
| Round 1 (current engine) | 33 (27, 6) | 32 (23, 9) |
| Round 1 (Stage 2) | 37 (27, 10) | (run stopped) |
| **Round 2 (Stage 2)** | **37 (27, 10)**; July 15, August 17, September 2, October 3 | **28 (20, 8)**; July 8, August 18, September 2 |

Stars who could extend in 2027-28 (top 40 by displayed overall), Stage 2: 12 of 18 extended (round 1: 14 of 19), so
neither all sign nor all wait. Extended: Dončić $54.2M, Edwards $54.7M, Haliburton $46.6M, Barnes $45.9M, Derrick White
$41.7M, Jalen Johnson $40.4M, Clingan $37.5M, Jarrett Allen $36.5M, Cunningham $36.2M, Castle $36.2M, Maxey $31.8M,
Markkanen $29.6M. Not extended: Anthony Davis, Embiid, Mobley, Morant, Zubac, Adebayo. (This report first blamed the
27-a-season veteran limit; that was wrong. Round 3 has the real reasons and the fixes.)

Tests: no code changed after the focused runs (152 tests across 13 touched modules, the new ones included, all pass). The
coordinator's full suite on main covers the merged star fix; round 2's full suite is for the merge.

### Tests (round 2)
New in `tests/test_star_fa_prices.py`: `StarterPriceTests` (4), `InjuredPlayerPriceTests` (2), `AITeamLimitTests` (2).
No test changed or deleted this round.

## TL;DR
- Stars no longer sign for about $16M. The contract model called many two-way stars "specialists", and that label had
  no star price, so their ask fell to minutes x $0.48M. In the before run Giannis signed with New York for $16.1M; with
  the fix Miami keeps him for $45.1M a year.
- Extensions now cost what the player could get on next summer's open market, less 5% for signing early. One rule for
  AI teams, contract talks and the old extension builder. The 95%/80% pay-cut floor and the 1.45 correction are gone
  (user decision, 2026-11-29).
- AI teams sign about as many extensions as before (33 a season on the current engine, 37 on Stage 2); about three
  stars in four who can extend do, the rest wait.

## What was wrong (bug 1)
- The contract model sorts players into role labels. A very good player who is not a high-usage shot creator is
  labelled an "elite specialist". On today's ratings that catches 22 of the 60 best players (Tatum, Mobley, Adebayo,
  Holmgren, Mikal Bridges, Jalen Williams, Anunoby, Towns, LaMelo Ball and others).
- The open-market star price (`contract_ai.star_market_ask_millions`) only covered the creator labels. A "specialist"
  got no star price, so his ask fell back to the old placeholder of minutes x $0.48M (35 minutes = $16.8M).
- Few teams have cap room when the market opens (2027: only Memphis, $34M; 2028: only Sacramento, $12.7M), so any
  team could pay that $16M with its mid-level exception. The star took it on the first days.
- It was not the September 1 roster pass, the daily ask drop, or his old team losing his rights.

Reproduced on a two-season hands-off run (current engine, seed 20261126, `output/star-fa-before`), stars = top 80 by
displayed overall at the end of that summer:

| Summer | Player | Age | Overall | Before: signed | Before: ask | After: signed | After: ask |
|---|---|---|---|---|---|---|---|
| 2027 | Kevin Durant | 39 | 82.0 | HOU $28.3M x2, own rights, Jul 2 | $30.1M | stayed on his contract (no free agency) | |
| 2027 | Giannis Antetokounmpo | 32 | 87.9 | (under contract) | | MIA $45.1M x4, own rights, Jul 2 | $44.4M |
| 2028 | Giannis Antetokounmpo | 33 | 85.7 | NYK $16.1M x3, mid-level, Jul 2 | $16.8M | (signed in 2027) | |
| 2028 | Kristaps Porziņģis | 33 | 85.8 | MIA $15.1M x3, mid-level, Jul 1 | $13.4M | Golden State keeps him, $33.0M x3 (re-signed in June) | |
| 2028 | Anthony Davis | 35 | 82.2 | (under contract) | | WAS keeps him, $26.0M x1, Jun 17 | |
| 2028 | Stephon Castle | 23 | 84.0 | (extended) | | SAS $26.1M x4, own rights (restricted) | $26.1M |
| 2028 | Derrick White | 34 | 81.5 | BOS $25.9M x4, own rights | $28.7M | BOS $25.8M x4, own rights | $28.6M |

Free-agent spending (first-year salaries of every contract signed June-September, current engine):

| Summer | Before | After | Where it moved |
|---|---|---|---|
| 2027 | $433.7M | $427.6M | about the same |
| 2028 | $478.7M | $579.0M | teams re-signing their own good players in June: $24M before, $158M after (Davis, Morant, Avdija, Jalen Green, Sabonis, Monk); open-market deals fell from $434M to $404M |

So the money moved to the right players (good players stay with their teams at fair prices instead of leaving for
mid-level deals). It did not inflate everyone else.

## What changed
1. **Star price on the open market** (`contract_ai.market_price_tier`): a specialist who starts (24+ minutes) is
   priced on the same ladder as creators: all-star value (player value 78+, on-court value 70+, 26+ minutes) as an
   all-star core player, otherwise as a high-end starter. The label itself is unchanged everywhere else (player
   preferences, salary comparisons). Free-agent asks now: Giannis $52.9M, Tatum $38.2M, Embiid $36.6M, Davis
   $36.7M, Wembanyama $42.7M (his maximum); all were about $15-17M.
2. **One extension price** (`contract_ai.extension_price`, used by `save.process_ai_extensions`, `contract_talks`
   and `app_actions.extension_offer_terms`): his open-market price next summer (`open_market_price_millions`: the same
   rules free agency uses, with the star fix), less a 5% early-signing discount, never above the first-year limit
   (his maximum; for a veteran also 140% of the greater of his salary and the average salary). He waits for free
   agency only when that limit is under 90% of his market value.
   - **AI teams:** who extends is still decided by the team's priority, its "we pass" check, the season ceilings
     (27 veteran, 14 rookie-scale) and the hard cap. The negotiation now only sets the deal's length; the salary is
     his extension price (it was the negotiation's result, then the pay-cut bar, then the 1.45 rescue). The small
     salary nudge for a hot or cold season is no longer applied to the salary. Removed: `ai_extension_rescue_offer`,
     `AI_EXTENSION_MODEL_UNDERPRICE`.
   - **Contract talks:** his ask is the extension price; your team's pull (88-104% of it), leverage and length still
     move his hidden number as before. The pay-cut floor is gone (`pay_cut_bar` removed).
   - **Old extension builder:** the price is the extension price. Its own 67-99% "flexibility" discount no longer
     lowers the price (flexibility still feeds his interest). The page's "x% of his ask, from his flexibility" hover
     text is now out of date (GUI file, not touched: follow-up).
3. **The 5% discount is a judgement call.** Real cases where players took far less than the market (Brunson 2024,
   Derrick White 2024) came from the extension limit, which the rule handles separately. I found no measurement of a
   voluntary discount beyond the limit; 5% is a year of security and no injury risk, and smaller than the game's own
   premium for non-guaranteed money (8%+).
4. **Determinism:** no new random draws; the AI still runs its negotiation for the deal's length, so the random
   order is unchanged. Outcomes change by design (prices, who extends, who re-signs).

## Extension prices, before and after (same 115 players)
Fresh 2026 save (seed 7), every extension-eligible player in the league (`scripts/extension_bar_report.py`).

| Ages | Players | Waited for free agency before | Wait now | New price / old price (median) | New price / current pay (median) |
|---|---|---|---|---|---|
| 24 and under | 32 | 1 | 0 | 0.81 | 1.92 |
| 25-30 | 64 | 14 | 3 | 0.83 | 0.92 |
| 31 and over | 19 | 8 | 0 | 0.87 | 0.71 |

Of the 92 who could extend before, 63 are now cheaper and 24 dearer. The three who now wait are underpaid players
whose limit sits below their market value: Okongwu ($23.6M limit), Avdija and Isaiah Joe ($19.8M).

| Player | Age | Paid now | Old price | Market value next summer | New price | Limit |
|---|---|---|---|---|---|---|
| Tyrese Haliburton | 26 | 55.7 | 52.9 | 52.5 | 49.9 | 58.5 |
| Karl-Anthony Towns | 30 | 61.0 | waited | 36.2 | 34.4 | 64.1 |
| Giannis Antetokounmpo | 31 | 62.8 | waited | 54.8 | 52.1 | 65.9 |
| Andrew Nembhard | 26 | 21.0 | 19.9 | 14.4 | 13.7 | 29.4 |
| Payton Pritchard | 28 | 8.3 | 22.9 | 19.7 | 18.7 | 19.8 |

## How the game's market price compares with real deals
Every real veteran deal of $5M+ signed in the 2025 and 2026 summers (82 deals, `scripts/market_price_vs_real.py`,
cap shares so cap growth does not count). Real / game, median and middle half:

| Real first-year salary | Deals | Real / game (median) | Middle half | Game within 20% |
|---|---|---|---|---|
| All | 82 | 1.03 | 0.77-1.34 | 34 |
| $30M and up | 18 | 1.19 | 1.05-1.38 | 10 |
| $15-30M | 24 | 1.44 | 0.99-1.90 | 7 |
| $5-15M | 40 | 0.81 | 0.56-1.01 | 17 |

- With the label fix, stars are close: Mitchell 1.02, Wembanyama 1.02, Jalen Williams 1.01, Kawhi 1.06, Duren 1.10,
  Holmgren 1.17, SGA 1.19. Some of the gap at the top is deals analysts call overpays (Fox, Banchero, Reaves around
  1.3-1.4); I did not fit to them. So there is no 1.45x underpricing left at the top; about 15% at most.
- Real underpricing remains in the middle: regular starters the model labels plain "starter" are still priced by
  minutes x $0.48M (Keyonte George 1.99, Christian Braun 1.63, Ayo Dosunmu 1.57, Coby White 2.18). Trae Young (3.3)
  is the extreme case: the model labels him a starter and prices him at $15.0M against a real $49.5M (a deal the user
  sees as an egregious overpay, so the right number is somewhere in between).
- Cheap veterans are priced a little high (median 0.81).
- Follow-up (not done here): give the plain "starter" label a price from the contract model instead of the minutes
  rule. That touches every mid-level free agent and every such extension, so it is its own task.

## AI extensions per season
Board baseline about 36 a season (9 rookie-scale, 27 veteran). Season ceilings 27 veteran, 14 rookie-scale.

| Run | League year | Rookie-scale | Veteran | Total | July | August | September | October |
|---|---|---|---|---|---|---|---|---|
| Before, current engine | 2027-28 | 6 | 27 | 33 | 12 | 12 | 2 | 7 |
| After, current engine | 2027-28 | 6 | 27 | 33 | 15 | 15 | 1 | 2 |
| After, Stage 2 | 2027-28 | 10 | 27 | 37 | 14 | 19 | 1 | 3 |
| Before, current engine | 2028-29 (to Oct 1) | 9 | 16 | 25 | 9 | 10 | 6 | - |
| After, current engine | 2028-29 (to Oct 1) | 9 | 23 | 32 | 14 | 17 | 1 | - |

Stars who could extend in 2027-28 (top 40 by displayed overall): before 13 of 18 extended; after 13 of 18 (current
engine) and 14 of 19 (Stage 2). After the change Dončić, Haliburton, Edwards, Barnes, Cade, Embiid and Jalen Johnson
extend; Davis, Durant, Mobley and Morant do not. Neither all extend nor all refuse.

The Stage 2 run was stopped by the cloud machine (out of memory) at the 2028 play-in, so Stage 2 gives one summer and
one full extension year. Its 2027 summer had no star free agents in this seed (the stars extended). The free-agent
before/after table therefore comes from the current engine; contract pricing does not depend on the game engine.

## Tests changed (none deleted)
- `tests/test_extension_builder_payload.py`: `test_shared_rule_equals_the_original_submit_math` became
  `test_price_is_his_market_value_less_the_early_signing_discount` (the old flexibility discount is gone); my earlier
  pay-cut-bar test was replaced; new `test_the_room_prices_from_his_market_value`; the waiting test now checks the
  limit against market value; the sample player for the price tests skips a player who waits.
- `tests/test_contract_talks.py`: `PayCutTests` became `ExtensionPriceTests` (his number follows his price, not his
  current pay; a limit far below market value means he waits); `ordinary()` and `make_facts()` no longer set a
  current pay.
- `tests/test_contract_talks_free_agents.py`: `test_his_number_has_no_pay_cut_bar_and_the_top_signs_at_once` asserts
  `waits_for_free_agency` is false instead of calling the removed `pay_cut_bar`.
- New `tests/test_star_fa_prices.py` (market tier and star ask).

Test run: `scripts/run_tests_parallel.py --match "free_agen|contract|extension" --workers 2` (122 modules):
1,637 tests, 0 failures, 0 errors, 46 skipped.

## Scripts (reruns)
`scripts/star_fa_report.py` (star signings, spending, cap room), `scripts/extension_counts.py`,
`scripts/star_extension_outcomes.py`, `scripts/extension_bar_report.py`, `scripts/market_price_vs_real.py`,
`scripts/season_almanac_run.py --engine stage2`. `scripts/star_fa_replay.py` replays a summer from a snapshot but
keeps the asks already set in June; use full runs for price changes.

## Follow-ups
- GUI (`gui/app.js`): the old extension builder's hover text "x% of his ask, from his flexibility with your team".
- The plain "starter" label's minutes x $0.48M price (see above).
- Stage 2 hands-off runs run out of memory in season 2 on a 16 GB worker (`gc.disable()` in the harness).

## Earlier notes (before the user decision)

## The no-pay-cut bar in numbers (for the user's decision; the rule is not settled)

Measured on a fresh 2026 save (seed 7), every extension-eligible player in the league (115), with
`scripts/extension_bar_report.py`. "Ask" is the contract model's price an extension starts from. "Bar" is 95% of his
current pay under 31, 80% from 31. The bar sets the price when it is above the ask. He waits for free agency when the
bar is more than 1.45 times the ask (AI teams' rule).

| Ages | Players | His pay / his ask (median) | Bar sets the price | Waits for free agency |
|---|---|---|---|---|
| 24 and under | 32 | 0.42 | 4 | 1 |
| 25-30 | 64 | 1.10 | 33 | 14 |
| 31 and over | 19 | 1.77 | 14 | 8 |
| All | 115 | | 51 (44%) | 23 (20%) |

Named examples (millions; the old builder's price without the bar was 67-99% of the ask, depending on his
flexibility with your team, typically about 80-90%):

| Player | Age | Paid now | Extension ask | Bar | Without the bar | With the bar (AI rule) | His free-agent ask next summer |
|---|---|---|---|---|---|---|---|
| Tyrese Haliburton | 26 | 55.7 | 42.5 | 52.9 | about 34-42 | 52.9 | 49.0 |
| Karl-Anthony Towns | 30 | 61.0 | 34.1 | 58.0 | about 27-34 | waits for free agency | 35.0 |
| Giannis Antetokounmpo | 31 | 62.8 | 32.0 | 50.2 | about 26-32 | waits for free agency | 52.9 (after the star-price fix; about 16 before) |
| Andrew Nembhard | 26 | 21.0 | 15.4 | 19.9 | about 12-15 | 19.9 | (not a star) |
| Payton Pritchard | 28 | 8.3 | 22.9 | 7.9 | about 18-23 | about 18-23 (bar does not bind) | (not a star) |

(The design note's Haliburton figure, $25.7M, came from an older save and older ratings. Today's fresh save asks
$42.5M. The pattern is the same.)

**What this says:**
- The bar mostly covers for extension asks that are too low. Many asks sit exactly on the contract model's per-role
  caps: $6.0M (the "depth" cap: Claxton, Monk, Grant Williams), $16.0M (the "rotation" cap: Butler, Ingram) and
  $32.0M (the "specialist" cap: Giannis, Anthony Davis). The role label, not the player, sets those numbers. Players 31
  and over are paid 1.77 times their ask at the median. Young players on rookie and minimum deals are paid far
  below their ask, so for them the bar never matters.
- The same label problem is why stars signed cheaply in free agency (below): the "specialist" label gave a star no
  market price at all, so his ask fell back to minutes x $0.48M. The free-agent fix prices those stars properly;
  it does not change extension asks, so this table is the same before and after it.

**A cleaner rule (proposal only, not built):** price an extension from what he could expect on the open market next
summer (the free-agent star price, `contract_ai.star_market_ask_millions` with `market_price_tier`, or the fitted
ask below star level), with a small discount for the security of signing early. He waits for free agency when your
price is clearly below that expected market price, not when it is below his current pay. A player on a bad
contract (Towns, Butler) would then extend at his market value instead of refusing, a cheap young player would ask
his market value (as now), and the 1.45 fudge factor and the 95%/80% bar could go. It needs the extension asks to
use the same tier fix as free agency first, or the low "specialist" and "rotation" caps would carry over.
