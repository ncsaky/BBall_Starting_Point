# Questions for the user (overnight Dec 1-2)

Nothing is blocked on these; each says what was done in the meantime. Answer any you like.

1. **"0.0%" lottery rows.** Some teams show 0.0% at the first pick because of the 3-2-1 lottery's repeat-winner limit.
   On Nov 26 you said "leave" to showing a reason, so the bug-batch chat changed nothing. Still leave it, or add a small
   marker with a hover reason ("barred from the top pick by the repeat-winner limit")?
2. **Difficulty on the start screen** (built). The engine's only difficulty rule hides trade-finder offers that are too
   lopsided in your favour: Easy allows up to 34 points of value in your favour, Normal 26, Hard 12. That rule only ever
   ran in the retired text game, so the GUI setting did nothing; it now applies to the GUI's trade finder. Side effect:
   Normal now hides the most lopsided finder offers, which it didn't before. Keep that, or make Normal exactly as before
   (then Easy and Normal behave the same in the GUI)?
3. **Owner feature leftovers** (found by the owner follow-ups chat, not changed):
   - Settings > Game has no "Owner and job security" on/off switch (the design mentions one; it's only on the new-save
     screen). Add it?
   - A season-slideshow story, "Coach on the hot seat", reads every team's owner-confidence number, which never moves for
     computer teams, so the story never appears. Remove it, or point it at coach reviews?
4. **Players "in limbo".** Every run's audit reports a few active players who are on no roster, not free agents, not
   retired and not unsigned draft picks, from the first day of a new save (old data, not from recent work). Want a chat to
   trace and fix it?
5. **Four birth dates** in the game's data look like one-digit typos against ESPN (Zach Edey, Nigel Hayes-Davis, Lindy
   Waters III, Michael Ajayi; the month differs). Fix them from ESPN?
6. **Analysts' pull on ratings** (built, your "pull both teams towards the analysts"): each analyst-ranked player's value
   gets the gap to the analysts' order added in full this season and half as much each season after, so his own skills
   take over again. Keep the halving, hold it longer, or keep it for good?
7. **Porziņģis:** nobody under 35 can retire in the game, so he returns next season (he misses all of 2026-27 with an
   illness, as in the real opening-night report). Should a player out a whole season with no return timeline be able to
   retire early?
8. **Next task? The computer teams' sense of team strength.** They judge teams with an older hand-weighted player blend,
   which counts injured players as healthy (Golden State reads 6th with Porziņģis at 37 minutes) and puts the Knicks
   14th, so they're labelled "exiting" although they play like a top-10 team in Stage 2 games. Proposed: a team-strength
   estimate built from what Stage 2 actually plays, with injuries counted. Start it?
9. **Next task? Too few truly bad teams.** Blowouts and margins now match the real league, and contenders give rookies
   real minutes, but there are still too few 25-win teams: the league's talent evens out over the seasons (the gap between
   teams shrinks from 5.5 to 4.4 points in four seasons). Proposed: measure where each team's talent comes and goes
   (draft, growth, aging, trades, free agency) against the real league's spread. Start it?
10. **Next task? Two Stage 2 drifts still open after tonight.** (a) Offensive rebounds slide after season one (25.4% to
    25.3%, real league higher): made-up big men now enter the league shaped like real big men (merged), but that isn't
    what drives the slide; next suspects are drafted players' development and who ends up playing centre. (b) Fewer
    players reach 34+ minutes in later seasons; a "conditioning follows workload" change was tried and made it worse, so
    it's in the code but switched off. Start a chat on these?
11. **Speed is over budget again (important).** The memory chat measured a simulated November on Stage 2 at about 50 s
    in season one and about 95 s by season three on an Azure machine; the laptop is roughly a third faster (about 33 s
    and 60 s), against your 10-20 s a month. Tonight's memory fix didn't change it. Start a speed chat (profile a
    Stage 2 month in seasons one and three, cut the biggest costs without changing results, report before/after)?

## Your answers (2026-12-02 morning)

1. Lottery 0.0% rows: add the small marker with a hover reason.
2. Difficulty: leave it; one difficulty for now. Don't let it change anything we just built (undo the GUI trade-finder
   filter and the start-screen choice from the beta helpers).
3. Owner: (a) the on/off switch exists only when creating a save; owners can't be turned off mid-save. (b) Point the
   "Coach on the hot seat" story at coach reviews (a number that moves).
4. Players in limbo: find out what's happening. Some real players go unsigned every year (Europe, China), so just make
   sure it isn't good players.
5. Birth dates: fix them.
6. Ratings: you wanted the **starting** ratings fixed (the base at the start of a save), not a pull that fades. How players
   evolve after that is the game's development logic.
7. Porziņģis: a special case. Treat him as retired already, just with a contract: his value is extremely low, a contract
   and a roster spot, nothing else.
8. Team-strength estimate from what Stage 2 plays, injuries counted: start it.
9. Too few bad teams: start it, but the league tightening over time can be natural. Real rule changes (harsher luxury
   tax, tanking penalties) reduce separation, so the game shouldn't assume the league keeps acting like past seasons. You
   like that the bottom tanks less and the top can't separate as much. Understand it; don't force historical spread.
10. (a) A 0.1-point slide in offensive rebounds is fine; still look at who ends up playing centre. (b) Investigate fewer
    34+ minute players in later seasons; probably worth fixing.
11. Speed: yes, the most important UX item.
