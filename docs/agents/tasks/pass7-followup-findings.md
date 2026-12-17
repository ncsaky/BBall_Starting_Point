# Pass 7 follow-up: minutes forecast, talk limits, and wider findings (Dec 17)

## What was wrong (the Kessler forecast)
The trade room's morale forecast read each player's minutes from the coach's projection for the *next game day*. For a team
with a named "without him" plan and injured players, that projection hands the injured players' minutes to whoever the coach
picks, and a healthy bench player who is on the GM's saved minutes (Kessler, 24 saved) can be given 30 minutes by the cover
before the trade and 0 after it, simply because the cover goes to the newcomer instead. A star who arrives is on nobody's
saved minutes yet, so he also read as 0.

## What changed (`trade_morale.py`)
Roles are now judged on the rotation the coach intends with everyone healthy (`healthy_view`): the GM's saved minutes, no
injury cover, no named plan; a newcomer is seeded the way the game seeds him (the freed minutes first, then a minute at a
time from the biggest numbers). A projection that cannot be read (not 240 minutes, no roster) judges no role at all.
Nothing is clamped and no one is special-cased: a player who really loses minutes is still judged on it.

## Washington forecasts, before and after the fix (same base save, Dec 7)
| Trade | Before the fix | After the fix |
|---|---|---|
| Wallace-Rhodes out, Garcia in | Kessler 30 to 0 (role 61 to 38, mood overall 82 to 74); Markovic 22 to 28 | Haliburton 37 to 33 (role 60 to 58); nobody else |
| Jakucionis out, Cenac in | Kessler 30 to 0; Markovic 22 to 39; Dybantsa, VanDijk, Fall up | Haliburton 37 to 29 (role 60 to 56): the legitimate displaced starter |
Mean change in the stayers' moods on trade day: granted request -0.30 to +0.64 (Kessler -13.3 to +0.3); friends -3.5 to -2.7;
icon -7.2 to -7.0; ordinary -0.3 to -0.3 (unchanged within noise).

## Not fixed, found on the way (decisions for you)
1. **A newcomer can sit at 0 minutes.** In the real game after both trades above, Garcia and Cenac were saved at 0 minutes
   and never played in 12 days. The game-day seeding (`seed_user_rotation_arrivals`) reads the day's injuries and the
   named plan, which cover the newcomer at 0, and then keeps that 0 in the GM's minutes. This is real, affects the user's
   team, and is a rotation (not morale) problem. Not touched here.
2. The forecast says Haliburton drops 37 to 29 in the Cenac trade; the real game kept him at 37 because of finding 1. His
   role number will correct itself from actual minutes (role satisfaction is also driven by real minutes), but until finding 1
   is fixed the trade-day nudge can be a little ahead of what is played.
3. **The trade room's own minutes table (the fit panel, `app_actions` around line 3524) still reads today's injury cover,**
   so it can show the same "30 to 0" for a healthy player. It also weights the team-rating and four-factor forecasts. Not changed
   because it moves other forecasts; the same healthy view would fix it.
4. AI trade valuation, Trade Finder, roster-fit and pair-fit read each player's current `minutes_projection` and never
   re-project a hypothetical roster, so they do not have this defect.
5. The existing no-trade-promise rule is the largest part of the reaction when a recently signed star with a promise is
   traded (Murray-Boyles: mean -10.8, Tatum -21.8). The new reading alone costs a teammate 2 to 5 mood points; the rest is
   that older rule (team confidence, agency contract satisfaction). Unchanged.

## Talk limits (exploit review)
- Asking "what else is going on" lifts mood 1.5 once per stage (cannot be repeated until the stage changes). Kept.
- Each earlier talk about the complaint in the last 75 days halves the lift, the patience window and the trust a new talk can
  give (bad answers are never softened). A third talk buys no patience.
- A "revisit" that sours keeps its date but no longer pauses the complaint ladder ("Later. It's always later.").
- A pause (patience window) used to reset the months-under-the-line clock to zero, so talking every few weeks could delay
  escalation forever. It now only pauses the clock; the months already served stay.
- Fixed a wrong line: a "look" promise answered "None a night" (it fell back to the minutes lines).

## Checks
- Losing teams, 45 more days of losing (CHA 13-39 to 21-50, POR, IND, MIL): shown team morale 36 to 49, mean player mood 41
  to 55, one to four players on the complaint ladder per team, no floor collapse, no trade-request flood.
- A missed look happens in normal play: Hugo Gonzalez (25.2 a night, healthy roster, Feb 5) was given a look through the
  real talk action, his minutes did not rise, and on Mar 12 it settled as missed (small trust and mood memory, no
  teammate hit). On the injury-hit December roster the same promise to Wallace and Markovic was kept, because the injuries kept
  raising their minutes.
- Recently signed rotation player: Murray-Boyles (re-signed Sep 2, traded Dec 16). See finding 5.
