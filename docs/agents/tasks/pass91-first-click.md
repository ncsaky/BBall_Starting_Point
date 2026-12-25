# Pass 9.1: clicks that get lost and screens that jump

Progress: 0/4 - not started

Owner: the playoffs-on-Home session, after Pass 9. The user's biggest frustration in the last full playtest was "waiting to
find out whether a click registered". Four small, separate problems. For each one: reproduce it first, find the cause, fix
the cause, add a browser test that fails without the fix. If you cannot reproduce it in about 30 minutes, write down what
you tried and move on. Do not fix on suspicion.

1. **Lottery window comes back.** While clicking through the offseason, the lottery window reopened and "Continue the sim"
   gave a playoffs-only error. The coordinator's normal route (lottery on May 9, Skip to the result, Continue the sim) works.
   Find the route that breaks: reload with the window open, Finish playoffs, being knocked out first, or stopping a sim.
2. **First click on Propose does nothing** after a refresh, in a sign-and-trade (June 30 or later, another team's free
   agent, Other ways). Two leads, neither confirmed: (a) `freeAgencySignAndTradeChange` runs on both `input` and `change`,
   so leaving the salary box as you press the button drops the checked terms and disables it; (b) `fillWide` or a Home
   refresh redraws the panel between press and release. Check both places that wire these buttons (`app-clipboard.js`,
   `contract-talks.js`). Look for the same pattern on "Check the rules", contract offers and trade "Make offer".
3. **The roster moves when you drag a minutes slider.** At 1280x720 on Home, Discard and Set for next game appear on a
   second row and every player drops about 11 pixels under the pointer. Reserve the space so nothing moves.
4. **"Updating Home…" while games are being played.** Right after pressing a sim button in the playoffs, the main button says
   "Updating Home… Saved through <old date>" for the whole sim. Find out if that is intended. If games are still being
   played, it should say so and offer Stop, as in the regular season.

Overnight rules and boundaries: as in `pass9-playoff-home.md`, including no commit. The coaching session owns the staff and
coach files. First save Pass 9 as `output/pass9-final.patch` in your worktree (including new files), so the two can be
reviewed and committed apart.

Report in under 200 words: for each of the four, reproduced or not, the cause, the fix. Then stop.
