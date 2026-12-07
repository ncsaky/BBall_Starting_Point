# Questions for the user (overnight, Dec 1)

Answer any you like in the morning; nothing is blocked on them tonight. Each says what I did in the meantime.

1. **Stage 2 fix order.** The ten-season run suggested: later-season star lines with the habit drift, then the squeezed
   league and blowouts, the injury count, the MVP vote, later-season minutes, memory. In the meantime: I started on
   the first one (tracing the cause, then a fix on its own branch).
2. ~~Owner, job and reputation: go-ahead to build?~~ **Answered 02:50: "Go ahead and build."** The owner chat moves
   from the proof script into the build.
3. **Players as people slice 4** (your answers when a player asks for a trade). In the meantime: built on its branch,
   not merged.
4. **The three parked fixes** (camp invites and two-way deals; two speed fixes). You said "Not now" on Nov 30, so they
   are untouched.
5. ~~Basketball Index renewal~~ **Answered: not renewing.** A chat is capturing every remaining tool and this season
   so far, before Dec 16. **New question:** the captures (143 MB, more coming) exist only on this laptop, plus a second
   copy in another folder on it. Pushing paid data to GitHub was refused by Claude's safety check, as on Nov 21. Where
   should an off-laptop backup go? You could push it yourself, or add a permission rule that allows it.
6. **Players as people slice 4: four numbers I picked** (each easy to change). In the meantime: built with these, on
   branch `claude/practical-bouman-1acf7e`, not merged.
   - A difficult player you turn down sits out **5 games**, then 5 more each month while it lasts. OK?
   - **Suspend him** = 7 games out (Miami's first Butler suspension), no effect on his pay. Should it also cost him
     pay (and save you salary)?
   - AI teams pay **8% less** for your player who asked out in public, **18% less** while he refuses to play. OK?
   - If you **never answer** a difficult player's trade request and his date passes, he starts refusing to play too
     (ignoring him is a choice with a cost). Or should only an explicit "no" do that?
   - **Answered 02:50:** the most difficult players can sit out as long as they like; a 7-game suspension steadies the
     room but he may react unpredictably; realistic cap effects (pay docked for games missed); the discounts are fine
     but maybe generous to the seller, so the build notes will show worked examples; ignoring is not an option: a
     trade request must be answered. Sent to the players-as-people chat.
7. **Overtime box scores: who scores the extra points.** The old code handed most players exactly 1 overtime point
   (a made free throw), so realistic misses alone could not fix the lines. In the meantime: on branch
   `claude/four-small-fixes-65efb1` the extra points now go as normal baskets to players still in the game. Team scores
   and winners are unchanged; who scored them in overtime games is not. OK?
8. **Trade talks as a conversation: four choices I made** (each easy to change). In the meantime: built with these,
   on branch `claude/trade-talks-3e65be`, not merged.
   - **"Not available" lasts 60 days** and only for the team you told. Other teams can still ask about him. Should it
     be longer (say, until the trade deadline or the summer), or tell the whole league?
   - **How many times you can ask for more** comes from that front office's patience: the same count it uses for
     counter-offers in the trade window (1 to 4). Impatient offices and every office in deadline week send their best
     straight away and call it final. OK?
   - **"Ask for more" steps are small sometimes** (a 2031 second-round pick becomes a 2028 one). The steps are the
     packages the AI's own trade check already accepts, best last, so the AI never pays more than it would today.
     Bigger, fewer steps, or is this fine?
   - **Three-team deals and "take salary for picks" offers** still arrive as a full offer card, not a conversation
     (slice 1 covers offers about one player). Fine for now?
7. **Players as people slice 4, after your answers** (reworked overnight; still not merged). I picked:
   - "The most difficult" (holds out until traded) = a difficult player who is also outspoken and whose mood has
     sunk to 40 of 100 or lower; other difficult players sit out 5 games a month. OK?
   - After a suspension, an outspoken player digs in and a quieter one comes back. OK?
   - Docked pay lowers your luxury-tax bill but not your salary-cap figure. OK?
   - Trade discounts raised to 12% (asked out publicly) and 25% (refusing to play) after worked examples
     (Mitchell: worth about 107 to a buyer, about 94 after asking out, about 80 while refusing to play; a typical
     first-round pick is worth about 61). OK?
8. **Draft lottery: also offer it before draft night?** In the meantime: on branch `claude/four-small-fixes-65efb1`
   the lottery shows first when draft night starts (that was the skip). Do you also want a "Watch the lottery" button
   during re-signing, right after the season ends?
9. **Owner, job and reputation: choices I made** (each easy to change). In the meantime: built with these, on branch
   `claude/owner-proof-script-175a53`, not merged. Stage 2 saves only.
   - **When the owner offers the plan:** opening week, when the season's expected wins are set (they don't exist in
     the summer). If you don't pick within three weeks, the middle plan stands. OK?
   - **The meter is the Owner bar you already have.** A new save starts where that bar starts today (about 56); a new
     job starts at 60. Press conferences still nudge it a little, as they always have. OK?
   - **Money lines:** an owner who minds every tax dollar says "stay under the luxury tax"; a normal one "stay within
     $10M of the tax"; one who pays to win sets none. Judged once, on the season's final payroll. OK?
   - **Three real general managers have no start year in the research** (Koby Altman, Lawrence Frank, Tim Connelly):
     treated as five seasons in. Should I look the years up?
   - **AI general managers are only fired in the summer** for now (the design allows the odd mid-season firing).
     About four jobs change a season, median stay four to five years. OK, or add rare mid-season firings?
   - **Between jobs, your old team's controls are refused** ("you are between jobs"), since you have no team. The
     league, news and sims all work. OK?
   - **The new-save screen shows "Your name" and "Owner and job security"** even though only Stage 2 saves use them.
     Hide them until Stage 2 is the default?
10. **Basketball Index: one more pass needs you (before Dec 16).** The overnight capture got every tool that still
    works (350 MB, including Player Profiles for all 14 seasons with 836 metrics and their definitions, shot maps, player
    trends and on/off). The site was rebuilt: this season's full query tool needs a new account on www.bball-index.com
    with the same email, which only you can create. If you sign up and sign in in the browser pane, one short pass gets
    this season's every metric. Otherwise nothing else is missing: every metric the player model uses has 2025-26 and
    all past seasons saved.

## Your answers (2026-12-01, afternoon)

Numbered as the page showed them (the second 7 shows as 9, the second 8 as 10, the owner list as 11).

- **Overtime box scores (7):** OK as built.
- **Trade talks (8):**
  - 8a "Not available": give the user a choice, **not available to this team** or **not available to anyone**. League-wide
    means almost no offers, unless a team REALLY wants him and is VERY willing to pay a premium.
  - 8b Asking for more tied to patience is right, but spamming the button must not win every trade. Opposing GMs should
    not simply give more; spamming may hurt relations with other GMs.
  - 8c Small steps are fine (prudent). Repeated pressing must cost something: the user's reputation among GMs, which
    affects future trades.
  - 8d Not fine: three-team deals and "take salary for picks" offers become full conversations too. And **AI teams
    hold a conversation when they shop an asset.**
- **Players as people part 4 (9a-9d):** all OK; 9d (discounts 12% and 25%) OK for now, the user will playtest.
- **Draft lottery (10):** a **mandatory event at the real calendar point** (mid-May, during the playoffs). The user
  chooses to watch the reveal or skip to the result, then the game goes back to whatever comes next.
- **Owner, job and reputation (11):**
  - 11a plan timing OK. 11c money lines OK. 11f "between jobs" OK.
  - 11b **Remove the press conference feature for now.** The meter is fine but relabel it to something clearer; the user
    is unsure about the starting values (about 56 on a new save, 60 in a new job).
  - 11d Look up the start years of Koby Altman, Lawrence Frank and Tim Connelly.
  - 11e **Add rare in-season firings**, at a realistic rate, with realistic GM tenures (the average and the spread).
  - 11g **Stage 2 is the default.** Show "Your name" and "Owner and job security" on the new-save screen.
