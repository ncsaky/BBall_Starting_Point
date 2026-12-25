# Pass 8: coaching staff and hiring (investigation, 2026-12-22)

Progress: 6/6 - report ready. No code changed. Investigation only.

## Short version

- **On your own team, the head coach does not change the default rotation at all.** All 30 current head coaches, dropped one at a time onto Oklahoma City, Washington and Orlando, gave the identical coach plan. Computer-run teams do differ by coach.
- **The head coach is also the weakest of the three coaching jobs for winning.** Each coordinator can matter as much or more.
- **Smallest fix that would make you care:** your coach plan should follow your head coach's habits, the candidate card should show that plan before you hire him, and he needs one or two habits that are bigger than today's.

## 1. What each rating does today (new-engine saves)

Ratings are on a 20-99 scale; 60 is "no effect". "Points" are points per 100 possessions. One point of team margin is about 2.6 wins.

### Head coach

| Rating or habit | What it really does | Noticeable? |
|---|---|---|
| Rotation management | Nudges minutes for the opponent (at most 1.8), eases players back from injury, small part of pace | No |
| Player relations (with communication) | Small boost at both ends; also scales player growth (current coaches: -2% to +13%) | Growth yes, slowly. Game boost no |
| Game management (with adaptability) | Small boost at both ends, larger in playoffs | Barely |
| Star workload (measured from real games) | Computer teams: minutes for the two best players. Your team: only who covers an injury (about 1-2 minutes) | Computer teams only |
| Rotation depth (measured) | Computer teams: minutes move to or from the end of the bench. Everyone: how often deep reserves play on a night | Barely |
| Real coach's ball-screen habits | A table by name: how aggressive and how switchy. Made-up coaches have none | Hard to see |

The head coach's direct effect across the 30 current coaches runs from -0.1 to +0.7 points at each end, about 4 wins from worst to best. Swapping Washington's coach for any market candidate moves the team -0.6 to +0.6 points in total.

The in-game coach (foul trouble, hot and cold hands, blowouts, fatigue) reads **no coach rating**. Every head coach manages a game the same way.

### Coordinators

| Rating | Effect | Note |
|---|---|---|
| Shot quality | Offense | Works |
| Spacing design | Offense | Screen says it grows with shooters on the floor. **False in the new engine**: it is flat |
| Creator usage | Offense; slightly affects matchups and pace | Same false "needs a primary creator" claim |
| Coverage design | Defense; slows pace a little | Works |
| Matchup scheming | Defense, playoffs, opponent minutes, who guards their star | Works |
| Discipline | Defense rating | Its second effect (fewer fouls) exists in the old engine; not traced in the new one |

A market coordinator moves Washington -1.2 to +0.7 points, as much or more than a head coach. Starting coordinators are all neutral (your Nov 21 decision).

### Support leads

| Role | Effect | Size across the market |
|---|---|---|
| Development lead | Player growth | 0.86x to 1.07x. In a Washington test, a lead rated 80 instead of 45 added 0.7 to 2.1 overall a year to each player 22 and under. **Real, and invisible to you.** "Young-player growth" actually applies to everyone who develops |
| Scouting lead | Less fog on prospects, small sight of hidden upside, a lasting taste by type | Error about 7.3 to 9.2 points. Modest |
| Performance lead | Injury odds, fatigue, recovery time | Injury odds 0.97x to 1.06x (the formula's floor is 0.88x). Season-long only |

### Unused, duplicated or odd

- **Unused:** staff morale; the combined "rotation trust", "development", "offensive structure", "defensive structure" and "playoff preparation" scores (only the old fallback path reads some).
- **Almost never fires:** the "player buy-in" role complaint needs 2.5 stars or less; current coaches run 2.8 to 4.1.
- **Duplicated:** player relations and player buy-in are nearly the same inputs; game management and matchup scheming both drive the playoff edge.
- **Odd:** ambition changes team pace, and so does the **scouting** lead's risk rating.
- **Firing is free:** no money owed to a fired coach.
- **No random coordinator departures for your team already.** Yours leave only by retirement, contract end or your decision.
- **Market quality:** current head coaches have a median grade of 81; the opening market tops out at 80 with a median of 54, and all ask about $8.5-11M. Hiring is usually a downgrade. (The first offseason refresh adds a stronger candidate.)

## 2. How differently two head coaches rotate the same roster

30 head coaches, fresh 2026 save, seed 880.

| Roster | Your team: minutes that change | Computer team: typical pair / most different pair (of 240) | Biggest single-player swings (computer team) |
|---|---|---|---|
| Oklahoma City (contender) | 0 | 4 / 14 | Gilgeous-Alexander 33-38, Hartenstein 23-29 |
| Washington (rebuilding/reloading) | 0 | 5 / 15 | Young 32-39, Carrington 23-30, Coulibaly 21-26 |
| Orlando (middle) | 0 | 5 / 15 | Banchero 33-39, Bane 30-36 |

With the best player injured, your team's plans differ by 0-2 minutes. Which players get minutes barely changes between coaches.

**Also found:** your team and computer teams are planned by two different methods. For the same Washington roster, your coach plan has Ayton 22 and Dybantsa 16; the computer planner has Ayton 0 and Dybantsa about 28. That gap is far larger than any coach-to-coach gap.

## 3. Can philosophy drive deployment with what exists?

| Area | Existing piece to reuse | What is missing |
|---|---|---|
| Star minutes, depth | Both measured habits, already in the planner | Not applied to your team |
| Veterans or prospects | Planner already has a youth priority; the win-now/youth minutes slider already ranks a roster that way | Priority depends only on team phase (first-rounders, years 1-3), never the coach |
| Role (sixth man) | Computer coaches already hold a scorer back | Decided by team and season, not by the coach |
| Injuries | The fill-in logic already has a "stars absorb it or the next man does" weight | Only star workload feeds it |
| In-game | In-game coach exists | No coach input at all. Leave for later |

Real-coach youth trust has **not been measured**. It should be fitted from real minutes before we assign it to named coaches; made-up candidates can draw from the measured spread.

## 4. Interview flow

One screen per candidate. Planning a roster under a coach takes about 0.4 s, so it is cheap.

1. **Required: "How would you play this roster?"** His five and minutes in the existing minutes chart, with arrows against your current plan.
2. **Optional, pick up to two:**
   - "Who gets the minutes, the veteran or the kid?" (his answer names your two real players)
   - "Your best player is out a month. Who steps in?" (second minutes view)
   - "Who comes off the bench?" (sixth man)

**Uncertainty, without misleading you:** what he shows is what the engine would do today. You learn only the parts you ask about; the plan moves with health, growth and trades; made-up candidates have no track record line, real ones do. No fake answers and no random bad advice.

**Lower grade, better fit** must be possible: with today's numbers, a fit difference of a few minutes will not outweigh 20 grade points. The candidate pool needs closer grades and wider habits.

## 5. One coaching-staff hire

Each candidate brings an offensive and a defensive coordinator as one package with one total price.

- Show all three prices and strengths; the package draws from the same staff budget, so an expensive staff still squeezes the development, scouting and performance leads.
- Allow one swap: keep your current coordinator instead of his (price drops).
- Reuses today's slots, budget test and contracts. New work: building the package, one combined negotiation, and counting it as the season's change for all three jobs.
- No departures beyond today's retirement and contract end.

## 6. Development and scouting leads

- **Development focus:** shooting, playmaking, defense or body, per young player, unlocked by a good lead. It should only shift which skills grow, not how much in total. The growth code already weights a random focus each month. Still to check: that each broad group reaches the right detailed ratings.
- **Overlooked prospects: the easy version does not work.** Flagging players your scouts rank 8+ spots above the league picked prospects with *less* real upside than average (56 vs 59; 13% landed in the top fifth, chance is 20%), even with a strong lead (12 saves). It needs a designed call: one or two "our scouts are sure" players a class, with a hit rate set by the lead's talent rating.

## 7. Recommended order

1. **Your coach plan follows your head coach.** Apply his differences from an average coach on top of today's default plan, so an average coach changes nothing. Never touches minutes, locks, zeroes or injury plans you set. If you set your own minutes, show his plan beside yours (Codex's Coach's plan toggle in the Pass 80 prototype does that).
2. **Add youth trust and sixth man as coach habits.** Without them step 1 is only about 5 minutes a game.
3. **Candidate card with the roster preview and the interview.**
4. **Staff package hire.**
5. **Development focus, then scouting calls.**

Small fixes along the way: correct the two false coordinator descriptions; drop the pace effect from the scouting lead.

Step 1-3 is the smallest version that should make you care. None of it changes the possession engine; it changes the minutes going into it.

## Decisions for you

1. Should the head coach's habits change your default coach plan? (Recommended: yes, only where you have not set minutes.)
2. Keep today's default for your team and add coach differences, or switch your team to the computer planner? (Recommended: keep and add; switching changes Washington a lot on day one.)
3. Measure youth trust for real coaches from real games? (Recommended: yes.)
4. Staff package with one optional coordinator swap? (Recommended: yes.)
5. May a scouting call use a prospect's hidden upside, at a stated hit rate? (Today's scouts already see up to a quarter of it.)

## Evidence and limits

- Probes used fresh 2026 saves in temporary folders, not your career and not the Pass 80 copy. No season simulations, no tests run (nothing changed).
- Effect sizes come from the engine's formulas, not from win totals over simulated seasons.
- Not traced: whether the foul-discipline effect reaches the new engine; whether development focus reaches every detailed rating.
