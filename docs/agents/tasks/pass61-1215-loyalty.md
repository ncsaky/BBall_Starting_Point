# PASS61-LOYALTY · Franchise loyalty and morale investigation (Pass 6.1 worker, Dec 15)

Progress: 7/7 - report written; ready for review

Owner: LOYALTY (Claude Code worker, Opus). Worktree `.claude/worktrees/p61-loyalty`, branch `claude/p61-loyalty`.
Server port 8815 (only if needed), headless-Chrome DevTools port 9415, scratch `output/p61-loyalty/`.

## Report (Dec 15)

**TL;DR**
1. Trades barely register because the numbers they would move are pinned. Team morale, chemistry and confidence are a running tally of results that never fades or resets (8 to 12 teams sit at 95 or above on every date sampled), and on winning teams players' shown moods sit at 100 with 30 to 50 points to spare. Even trading a franchise icon, or breaking a no-trade promise, left Washington at 100/100/100 a month later.
2. What exists: a traded friend dents a player's belief in the team, and that is the only trade effect that measurably leads to later complaints (under 2 a season league-wide). There is also a small reputation mark for trading someone soon after a new deal, plus two penalties only the user can trigger. What's missing: any reading of *why* a player was traded, and any memory among the players of how their front office treats people.
3. Recommended, in order: remove the pinning; add a small, capped "what the locker room reads into this trade" that fades over weeks; add a slow "trust in the front office" that later complaints, contract talks and re-signing read. Separately, the game lacks the real six-month trade ban after a big extension, so Kessler's Feb 5 trade would have been illegal.

### 1. What exists today and what's missing

The game's simulation never reads morale. Morale is shown, and it feeds complaints, contract talks and free agency. This is how a trade can touch the players who stay, as the code works now:

| Situation | What happens today | What's missing |
|---|---|---|
| Any trade | Chemistry drops 8 × the share of rotation minutes that change hands (usually 0.2 to 1.5 points). Roles shift with projected minutes. If one of the team's two best players (by rating, 24+ minutes) leaves, every teammate loses 2 points of belief in the team; if one arrives, they gain 2. | The team's three numbers feed only the screens and the traded player's own mood (below). A third to a half of the league sits within 5 points of 0 or 100, so most trades show nothing. Chemistry climbs back within a few wins. |
| A friend is traded away | Each friend left behind loses 6 × bond points of belief (about −6 for a close friend) and 1.5 × bond of mood. | It fires in full even when the player asked out and went where he wanted. Players keep at most 5 friends (the strongest bonds), so a second-year player like Kessler counted no friends in the room. |
| Traded soon after a new deal | A league-reputation mark (the team's name as a place to play): −3 for a star, −1.5 for a rotation player, if he is traded within 200 days of the deal, booked at the next month's update. It reaches free agents (up to ±6.5 points at the extremes), contract-talk patience, AI re-signing chances (±6%) and agencies. | Nothing for the teammates, including those who just signed or are about to negotiate. The mark fires even when the player asked to be traded. There is no trade ban after a big extension, though the real rules have one. |
| Long-serving player or franchise icon | AI teams almost never trade their icons. On the user's team (Stage 2 saves), trading one of the owner's two favourites without a request or a 115% return costs 10 job-meter points. Long service adds free-agency loyalty to his own team. | Nothing for teammates beyond friendships. |
| A title core | Winning a title together adds 0.3 to friendship bonds. | No "they broke up what we built". |
| Breaking an explicit no-trade promise (user only) | The harshest reaction in the game: team morale −8, every teammate −4 belief, the agency's other clients −6 contract happiness, the agency cuts off talks until the end of next season, a news story, and −4 reputation (−6 for a star). | AI teams make no promises. |
| He had asked out | He gains 10 belief if sent where he asked and loses 8 if not. | Teammates don't "understand": the friend rule and the reputation mark fire as usual. |
| What the trade was for | Only a star's arrival counts (+2 each). | No reading of "they're going for it" or "they're cheap". |
| An AI team selling off | Starters 25 or older lose 2 belief a month after two or more starter-level players leave within 150 days. | — |
| The traded player himself | His belief moves halfway to the new team's morale number. | Because that number is pinned, the swing is large and arbitrary: Kessler 83 → 41, Hines 62 → 31, Efe Fall II 73 → 45, AJ Dybantsa 73 → 86. |
| Memory | Only the league reputation (its conduct part is capped at ±30 and fades a quarter each summer). | No memory among the team's own players. |

**What later decisions read these numbers:** belief in the team drives the monthly complaint ladder about the team's direction (private frustration, then a public complaint, then a trade request). An unhappy player gives his own team half its usual free-agency loyalty, and none after asking out. The league reputation reaches free agents, agencies, contract-talk patience and AI re-signing. The owner's meter applies on the user's team. Team morale, chemistry, confidence and the shown mood decide nothing.

### 2. The February 5 2035 trade (Kessler and Hines, three firsts and two seconds, for Mokoena)

I replayed the trade with the game's own trade-morale step on the morning-of backup. I also forced it on a copy and simmed 28 days beside an untouched copy with the same seed.
- **Before:** Washington was 38-12 at 100/100/100, with 12 of 15 players showing mood 100 ("Happy").
- **Trade day:** chemistry went 100 → 99.03 because 12% of rotation minutes changed hands. Nothing else moved for the team, and no teammate's belief changed. Every trade rule missed Kessler:
  - he had no friends in the room (his five friendships, the cap, are all elsewhere; he was in his second season);
  - he wasn't one of the two best players by rating, nor a long-server;
  - he wasn't one of the owner's favourites (Dybantsa and Joksimovic are);
  - he had no promise.

  The only real changes were roles that followed minutes (Marković 17 → 30 minutes, González 35 → 29).
- **The 50-day-old extension** registered once, as a −1.5 reputation note on Mar 1 ("traded Walker Kessler soon after a new deal"). Washington's standing as a place to play went 82 → 80, still "Players' choice".
- **After 28 days:** back to 100/100/100, with chemistry recovered through wins. Teammates' belief was 0 to 1.8 lower than on the untouched copy, all from results (7-5 against 11-1 over the stretch; one seed, so mostly noise). Moods were still 100.
- **The traded players:** Kessler fell from 83 to 41 belief (halfway to Denver's 0), and Hines from 62 to 31; Hines was privately frustrated with Denver's direction by Mar 1. In the real career Kessler did the same on Apr 1. This comes from Denver's pinned 0, not from anything about the trade.
- **Real rules:** Kessler's extension (signed Dec 17: two years, $33.0M then $30.36M) raised his salary 35% from $24.4M. Under the 2023 labor deal, an extension whose first year exceeds 120% of the previous salary (or of the estimated average salary, for players who earned less) makes the player untradable for six months, here until about June 17, 2035. The game's extensions carry no trade hold at all; only new signings do.

### 3. League-wide

- **Team numbers on six dates (Dec 19 to Apr 26):**
  - exactly 100: 3 to 7 teams; 95 or above: 8 to 12; 5 or below: 3 to 5; exactly 0: 1 to 2;
  - all three at 100: 1 to 5 teams;
  - chemistry runs on its own course (Brooklyn 100/44/100, Boston 38/0/58);
  - Washington was at 100 in every category on 5 of 6 dates.
- **Players (about 447):** shown mood is exactly 100 for 93 to 112 (21–25%), 95 or above for 117 to 132, and 0 for 7 to 10. The stored "overall" part is 95 or above for 86 to 92. Belief in the team never pins (the middle 80% runs 44 to 71, median 55).
- **Distance to the "direction" complaint line** (belief minus his line): the median is about 17 points. On winning teams (60%+) it is 22 to 27, with at most about 4% of players within 6 points. On losing teams (40% or less) it is 9 to 12, with 17–21% within 6 points and 7–16% already under. A trade's dent can matter on mediocre and losing teams and almost never on winners.
- **The 35 trades from Dec 19 to the Feb 5 deadline, replayed:**

  | Who left | Team, circumstance | Teammates hit |
  |---|---|---|
  | Cason Wallace | Washington: two titles, three seasons | his close friend González −5.9 |
  | Christian Anderson | Charlotte: eight seasons | two close friends −5.7 and −5.3 |
  | Derik Queen | Indiana: five seasons | four friends −3.5 to −4.7 |
  | King Gibson | New York: six seasons | three friends −3.7 to −4.6 |
  | Zaire Castillo | San Antonio | three friends −3.0 to −3.8 |
  | Bilal Coulibaly | Clippers: extended 96 days earlier | nobody |

  Chemistry fell 0.2 to 1.4 per trade, and only star arrivals moved anyone else. One trade pushed a player under a complaint line (Brandon Miller, who had been asking out since 2032). None of the friends hit stepped up the ladder at the next two monthly checks.
- **Whole career (489 trades, 940 departures, 2026-27 to 2034-35):**
  - Departures: long-serving 80, popular 71, champions 22, recent deal 14 (per season: 2–13, 1–15, 0–5 and 0–3).
  - Teammates who stepped up the direction complaint within 120 days: 0.3% after a champion left, 1.6% after a long-server, 1.5% after a popular player, 4.8% after a recent deal (11 of 227: small, and mixed with results), and 2.2% after any other departure.
  - The friends left behind: 4.8% after a long-server left and 4.6% after a popular player left, against about 1% for other teammates. So the friend rule is the one trade effect that reaches a later decision: about 15 complaint steps in 8½ seasons, under 2 a season league-wide.
  - Reputation notes for quick trades: 45 in the career (about 5 a season). Owner "favourite traded" events: none. Agencies cut off: none. Icons traded: 6, none by the user.

### 4. Controlled experiments

Each experiment starts from a copy of the Feb 5 morning and makes one forced trade (accepted for both sides; the salary rules still applied), then sims 28 days with the same seed as an untouched copy.

| Trade | Team numbers | Teammates who stayed | What followed in 28 days |
|---|---|---|---|
| The real Kessler trade | chemistry 99.0, back to 100 | no change in belief; moods 100 | reputation 82 → 80; Hines (now in Denver) privately frustrated on Mar 1 |
| AJ Dybantsa (icon, 8 seasons, two titles, four close friends, the owner's favourite) to Atlanta for an equal salary | chemistry 98.7, back to 100 | four close friends −6; nobody else (the star leaving and the star arriving cancel); moods 100 | owner meter −6.3, then +3 in March from wins; no complaints; reputation unchanged |
| Kasparas Jakučionis (extended Dec 21 with a no-trade promise; close friend of five) to Atlanta | morale 92, chemistry 96, confidence 95, all back to 100 within 28 days | five friends −9.5 to −10; everyone else −4; moods still 100 except three fringe players | his agency cut off talks until mid-2036; reputation 82 → 76; one news story; no complaints |
| Efe Fall II (drafted, four seasons, close friend of five, $18.5M) to Chicago for a $4.1M player: a salary dump | chemistry 99.4, back to 100 | five friends −5 to −6; nobody else; moods 100 | nothing |
| Detroit (AI, 24-26): Cade Cunningham (longest-serving star; new deal within 200 days) to New York | Detroit's 68.8/76.6/79.5 ended 1 to 2 below the untouched copy (results) | Jalen Duren (friend) −6, mood 83.5 → 66.5 (11 below the untouched copy); nobody else | reputation 52 → 49; no complaints yet |

On a winning team the whole system is invisible: the team numbers are pinned, moods carry 30 to 50 points of slack, and results wash out even the −8 broken-promise hit within a month. On a mid-table team, a trade shows only through friends. No experiment changed a later decision within the month, except the agency cut-off after the broken promise.

### 5. Recommended design

**5.1 First, remove the pinning.** Without this, nothing below can show.
- **Team numbers.** Preferred: derive them from the players.
  - Team morale = the minutes-weighted average of the shown moods.
  - Confidence = the minutes-weighted average of belief in the team.
  - Chemistry = how long the rotation has played together (the share of rotation minutes from players with a season or more together), plus friendships, minus feuds.

  A trade then shows through the people it touches, the trade room's forecast shows it, and what the user sees is what the engine uses. Fallback: keep separate numbers, but let them fade 3.5% a game toward 55 and halfway each summer. From the game's own win and loss steps, a 60-win team would then settle near 80, a .500 team near 59 and a 20-win team near 38. Today even a .500 team drifts up about 12 points a season, because a win counts more than a loss of the same margin.
- **Players' mood.** Let the stored "overall" part fade 2% a game toward neutral and halfway each summer (belief in the team already resets halfway each summer). A 60-win team's players would then sit near 67 instead of 100. Then rescale the shown mood so the top 5% sit around 90 to 99, instead of a quarter of the league at exactly 100 (no clipping: a soft curve near the ends).
- **Targets:** under 5% of team-days at 99+ or 1 or below; under 3% of players shown at 99+.

**5.2 What the players who stay read into a trade.** Compute it in the same step as today's trade morale, so the trade room can forecast it ("the locker room will read this as...") and AI teams get it too. Each teammate who stays loses belief in the team as follows:

| Circumstance (all things the game already knows) | What they read | Proposed size (judgement) | Anchors |
|---|---|---|---|
| Traded within 60 days of a new deal with this team (fading to nothing at 180 days), not at his request | "Promises mean little here" | −2 (−3 if a star left); ×1.5 for teammates who just signed here or whose deals end this season | kept below the explicit broken promise (−4); the real six-month window; Blake Griffin, traded six months after re-signing (2018) |
| Long service: 0.4 a season past three, at most 2.5; a franchise icon 2.5 (×1.5 if a star) | "Loyalty isn't rewarded" | −1 to −3.75 | on top of today's −2 when a top-two player leaves; DeMar DeRozan (2018; Kyle Lowry was reported to be upset), Marcus Smart (2023) |
| Won a title here together in the last three seasons | "They broke up what we built" | −1, to those who won it with him | Jrue Holiday (2023) |
| Popular: counted a friend by several teammates | "We lost the glue guy" (for the teammates who weren't his friends; friends keep today's −6) | −0.4 per teammate who counted him a friend, at most −1.5 | about a quarter of a close friend's reaction |
| He had asked out and went where he wanted (or elsewhere) | "They did right by him" | everything above ×0.25 (×0.5); no reputation mark | Kevin Durant (2023), James Harden (2022), Damian Lillard (2023) |
| A .550+ team clearly got better (by the game's own trade valuation, 15%+ more coming in than going out) | "They're going for it" | the hurt ×0.6, plus +1 (+1.5 for players who rank winning first), unless a star arrives (today's +2 covers that) | Toronto 2018-19, Boston 2023-24 |
| A .500-or-better team shed 8% of the cap or more for less talent | "They're cheap" | −1.5 (×1.5 for winning-first players) | judgement |

- **Personal scaling:** players who value loyalty (loyalty priority 70+) ×1.25 (40 or less: ×0.8); outspoken ×1.1, patient ×0.9; bench players ×0.6.
- **Caps:** one trade's read costs a player at most −5; together with the friend rule, at most −9. That stays just under the 10-point monthly drop that lets a difficult player skip a ladder step. An explicit broken promise keeps its own size on top.
- **Fading:** store the read as a separate "trade shock" with a six-week half-life, so it fades without erasing results. A second similar trade within weeks lands at about half strength.

**5.3 A memory: trust in the front office.** Kept per player, toward his current team, ranging from −15 to +10. It fades about 8% a month (half-life about 8 months), and a player who changes teams starts fresh (outsiders see the league reputation instead).
- **What moves it:**
  - traded a teammate soon after a new deal, not at his request: −2 (−3 for a star; ×1.5 for players in the same boat);
  - traded an icon, not at his request: −3; a long-serving starter (6+ seasons): −1.5;
  - broke an explicit promise: −4, on top of today's penalties;
  - salary dump while winning: −1.5;
  - honoured a trade request: +1; kept a promise: +1; re-signed a happy teammate: +0.5;
  - won a title: halves any negative.
- **What reads it:**
  - the "direction" complaint line: +0.2 per point of distrust, so at −10 a player speaks up 2 points sooner;
  - contract talks: starting patience −0.15 per point (the same rate as the reputation); at −8 or worse he asks for a no-trade promise;
  - the player's side of re-signing and extensions: the own-team loyalty part of his offer score (82 today, against 42 for other teams) moves 1.5 per point, and his free-agency loyalty points scale by (1 + trust/30);
  - AI general managers: a value penalty, not a ban, on trading a player they extended in the last 180 days unless he asked out.
- **Shown:** the team's morale screen gets "Trust in the front office" with the last few reasons.

**5.4 The traded player's own reading.** Replace "halfway to the new team's morale" with 40% of the way to the new team's prospects: 55, plus half of how far its winning percentage sits above or below 50% (Denver at 33% gives 46). Add −4 for himself if he was traded soon after re-signing and didn't ask. Keep today's +10/−8 for players who asked out. Kessler would go from 83 to about 64 instead of 41; Hines to about 56 instead of 31.

**5.5 Two fixes to today's reputation mark.** Skip players who asked out. Date the deal from the signing day: Kessler's was counted from Jan 1 (the monthly update), not Dec 17.

**5.6 Rules gap (a separate decision).** Add the six-month trade ban for extensions above the extend-and-trade limits: a first year above 120% of the previous salary (or of the estimated average salary, if he earned less), more than four seasons in total, or raises above 5%. Add the reverse too: a player acquired by trade can't sign such an extension for six months. This changes which trades are legal for both the user and the AI.

**5.7 What the dry run says about the sizes.** I applied the proposal (sections 5.2, without fading or trust) to the 35 replayed trades and the four other experiment trades, on the same snapshots and next to today's effects (`scripts/research/loyalty_1215.py design`). The upgrade test there is a stand-in: a .550+ team getting a player 3+ rating points better.
- It moved 254 teammates: 195 down (average −1.7) and 59 up (average +1.05). Across the real trades, 10 of 35 caused any negative read (average −1.4).
- Worst cases: −5 (the cap) for most of Washington after the Dybantsa trade and for most of Detroit after the Cunningham trade; −3 to −4.2 for Charlotte after Christian Anderson (eight seasons); −2 to −4 for Washington after Kessler, with Jakučionis (extended 46 days earlier) the most. If the game's own valuation counts the Kessler trade as "going for it" (Washington valued what it got 21% above what it gave), that softens to −0.8 to −1.4.
- Pushed under a complaint line on the day: 4 players instead of today's 3. The one new player was VJ Edgecombe, already unhappy about his role. One more player (34 instead of 33) is left within 3 points of his line.

So the sizes are deliberately cautious. A single trade dents belief visibly (once the pinning is gone), but complaints come only when the dent overlaps with losing, or when the trust memory builds up over repeated acts. Real teammates rarely ask out over one trade; they grumble, and the grumbling turns into decisions when the team keeps doing it or keeps losing. Detroit's case shows the intended shape: at 24-26, three teammates would be left 3 to 5 points from their line, a likely private complaint at the next monthly check if the losing continues.

**5.8 Numbers to tune, and what they rest on.** Every size above is judgement, chosen against the game's own scales:
- the complaint lines (46 for a star, 43 rotation, 38 bench, ±4 for voice, +3 if winning comes first);
- the league's median belief (55) and its distance to the line (about 17, or 9–12 on losing teams);
- today's −6 for a close friend and −4 for an explicit broken promise;
- the 10-point monthly drop that lets difficult players skip a step;
- the real six-month window and today's 200-day reputation window.

The named NBA cases only show which circumstances teammates notice; they don't give numbers. The fading rates (six weeks for the shock, about 8 months for trust), the caps (−5 and −9) and the personal multipliers are judgement to be tuned on hands-off seasons.

**5.9 How to verify.**
1. **Unit tests**, one per circumstance:
   - asked out ×0.25 or ×0.5 and no reputation mark;
   - the fresh-deal fade (30/90/150/200 days → 1, 0.75, 0.25, 0);
   - icon, title, popular, dump, and the single upgrade lift per trade;
   - the −5 and −9 caps, the six-week fade and the half-strength repeat;
   - trust moves, its fade and the title halving;
   - the AI penalty for recently extended players.
2. **Fixtures from this investigation:** the Feb 5 morning with the real trade and the four other experiment trades. Teammates' reads should fall inside the dry-run ranges, nobody on Washington should cross a line on the day, Kessler's own belief should land around 64–70 (not 41), and Hines should not be frustrated within a month just because of Denver's number.
3. **Two hands-off seasons on three seeds, before and after:**
   - the players-as-people targets hold: 0–2 star public trade requests a season, 3–6 public requests overall, 8–15 public role complaints, 1–3 feuds, 0–1 refusals;
   - under 5% of team-days at 99+ or 1 or below, and under 3% of players shown at 99+;
   - after "betrayal" trades (a fresh deal or an icon, not at his request), 6–12% of teammates step up the direction complaint within 120 days (2% today), with at most about one extra public trade request a season league-wide. These targets are judgement.
4. **Scorecards:** morale never touches games, so box scores for a fixed seed should match exactly until an AI general manager's new reluctance changes a trade. After that, both scorecards (betting odds and real stats) should stay within their usual noise.
5. **Speed:** the work happens once per trade and once a month, so expect well under a tenth of a second per simulated month.

### 6. Decisions for the user
1. Fix the pinning first. Should team morale, chemistry and confidence be derived from the players (recommended), or kept as their own numbers with fading?
2. Apply the locker-room read and trust in the front office to all 30 teams (recommended), not only the user's?
3. Add the real six-month trade ban after a big extension? It would have blocked the Feb 5 Kessler trade until mid-June, and it applies to AI teams too.
4. Should AI general managers shy away from trading players they just extended (a value penalty, not a ban)?
5. Keep morale out of the games themselves for now (recommended: it keeps both scorecards safe)?
6. Start with the sizes above and tune them on hands-off seasons?

### 7. Files and checks
- `scripts/research/loyalty_1215.py`: snapshots, the Feb 5 replay, trade replays, the career history, the design dry run (`design`, `design-summary`).
- `scripts/research/loyalty_experiments_1215.py`: the controlled experiments and their comparison with the untouched copy (`--summarize`).
- Outputs (git-ignored) in `output/p61-loyalty/`: `snapshots.json`/`.log`, `feb05_trade.json`, `trades_window.json`/`.log`, `trades_history.json`/`.log`, `experiments/*.json`, `experiments_summary.log`, `design_dryrun.json`/`.log`, `design_summary.log`.
- Only the user's dated backups were read: `save.json` was extracted into my own folder, and its checksum matched each backup's manifest. Experiments ran on copies of the pristine Feb 5 base. No game code changed. The full test suite was not run, and no tests were needed because nothing under `src/` changed.

---

## Task notes

### Boundaries
- INVESTIGATION ONLY: no balancing or game changes. No edits under `src/`. Scripts under `scripts/research/` are fine.
- Saves: read the user's dated backups only by extracting a `.nbagm.zip` into a new folder of my own; experiments run
  on `save_copy` copies of the pristine bases `p61_was_dec19` / `p61_was_feb05` in `output/p61-loyalty/saves/`.
- Load: one heavy job at a time, `nice -n 10`. No Azure, no `run_tests_parallel.py`.

### The user's brief (verbatim)
"Investigate how the game responds to trading longstanding franchise players, recent extensions, popular teammates and
established champions. Examine morale saturation, confidence, chemistry, friendship, tenure and whether existing
consequences influence subsequent decisions. Codex reconstructed the February 5, 2035 Washington trade of Kessler and
Hines for Mokoena. Washington's morale and confidence stayed at 100, while chemistry moved from 100 to 99.03. Kessler had
signed an extension about seven weeks earlier. Washington was at 100 in every category on five of six sampled dates.
Investigate league-wide behavior, distinguish existing effects from missing ones, and recommend a carefully calibrated
design. Consider how surviving players might interpret the circumstances of a transaction. Investigation only, no
balancing changes yet."

### What to find (from the coordinator's brief)
1. Mechanics as they are: team morale / confidence / chemistry computation and updates; per-player mood inputs;
   what a trade does to survivors (friends, popular teammates, long-tenured franchise players, a just-extended player,
   a champion core); caps and saturation; decay; which later decisions read these numbers.
2. The Feb 5 2035 case (Kessler and Hines for Mokoena): before/after per player and team; why team numbers barely moved.
3. League-wide on the sampled dates: how often categories sit at the cap; how real trades in these saves moved them;
   whether any consequence fed a later decision.
4. A modest controlled experiment set on copies: long-tenured star, just-extended player, popular teammate, champion;
   2-4 week sim each, nice -n 10, one at a time.
5. Existing vs missing effects; a calibrated design recommendation (what survivors read into a trade, how strong, how
   long, what later decisions it touches, how it avoids saturation), sizes grounded in evidence where possible.

### Plan (M = 7)
1. Read rules, notes, and the code (mechanics map).
2. Extract the six dated backups; sample team and player values.
3. Reconstruct the Feb 5 2035 case.
4. League-wide: saturation counts and real trades in the transaction history.
5. Controlled experiments on copies.
6. Existing vs missing effects; design recommendation.
7. Write the report at the top of this file; commit WIP.

### Resume state
- Dec 15: done; the report is at the top. Steps: code read; the five dated backups extracted (save.json only, checksums
  match the manifests); Feb 5 replay; league-wide snapshots; the 35 trades from Dec 19 to the deadline replayed; the
  career history (489 trades); five forced-trade experiments and an untouched copy (28 days, seed 4242, trade deadline
  confirmed so the sim runs); the design dry run on the replayed and experiment trades.
- Scratch: the experiment saves (about 2.4 GB) are deleted; the extracted backups (197 MB) and the copy of the current
  save (401 MB) stay in `output/p61-loyalty/` so the scripts can be re-run; delete them after the review.
- Nothing pending; waiting for review.
