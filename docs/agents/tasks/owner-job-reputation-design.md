# Owner, your job and reputation: design

Progress: 4/4 - design done: choices answered, changing teams inside a save looks feasible; the build waits for the user's go-ahead

Owner: Claude (coordinator). Started 2026-11-29 from the user's "Yes, design it". Nothing here is built.

## In three lines

- Your owner gives you a plan each summer and a visible job-security meter follows how you do against it. Run it to empty and you are fired, always with a warning first.
- Being fired is a new chapter: the league plays on, jobs open when other general managers are fired, and your reputation decides how soon and how good your offers are.
- All 30 general managers become named people whose habits move with them from team to team. The whole owner-and-job part has an off switch.

## What the user asked for (2026-11-29)

- Fired, then hired by another team in the same league. The wait depends on a reputation for being a good general manager.
- No hiring by a team whose general manager is long established.
- Use real hirings and firings as reference, but keep it a game.
- AI teams' owners need not drive much. General managers are people with their own characteristics; one on the hot seat may get desperate, or better.
- An option to switch it off. Owners can have favourite players.

Standing rules that shape it: choices with consequences, never hard blocks; no new control the user must manage every week; unusual moves need a stated reason; no dice where the user is judged.

## What the game already has to build on

- **Expected wins for every team**, adjusted for injuries and departures, already used to judge coaches (`coach_review.py`: `set_season_expectations`, `team_review`). The owner judges you with the same numbers, so a battered roster is not held against you.
- **Front-office personalities** for all 30 teams (`front_office.py`): savvy, urgency, patience, loyalty, habits such as "spends draft picks freely", and opinions on particular players. Real ones come from sourced public reputations. Today they belong to the team, not to a person.
- **The real decision-maker of every team and the year he started** (`data/research/front_office_reputations_2026_11.json`), for example Sam Presti since 2007, and eight regimes marked too new to have a reputation.
- **Owner spending habits**, already attributed to the owner in words ("its owner minds every tax dollar"), as two front-office preferences.
- **Franchise icons and loyal players** (`franchise_ties.py`), the natural source of an owner's favourites.
- **A staff system with people**: names, faces, ages, contracts, a candidate pool, firing, hiring and retirement (`staff.py`, `staff_lifecycle.py`). General managers can reuse it.
- **A read on other front offices that sharpens with dealings** (`office_hints`), ready to become a general manager's page.
- **An owner meter** per team (`owner_confidence`) that only press conferences move today. It becomes the job-security meter.
- **Agency relationships** from contract talks, stored per team today.

Not there: a way for the user to change teams inside a save, any "between jobs" state, owner names.

## How real general managers come and go (the reference)

- The median tenure is about five seasons, against about three for coaches, and a general manager's exit follows the recent win-loss record much less closely than a coach's does (Stanford study of 30 years of NBA and NFL turnover). So owners here are slower to act than with coaches.
- Thirty jobs at about five or six years each means four to six changes a year. 2025 alone had Atlanta, Denver, New Orleans, Phoenix, Sacramento, Toronto and Dallas.
- Firing triggers: missing the playoffs when they were expected (Atlanta, 2025); one failed big bet with a fan revolt, even in mid-season (Dallas fired Nico Harrison nine months after the Dončić trade); a new plan from ownership.
- A few are close to unfireable: Pat Riley since 1995, Sam Presti since 2007.
- New hires are mostly assistants promoted from well-run front offices (Trent Redden, Onsi Saleh, Mike Gansey). Fired general managers usually spend a few years in a lesser front-office job before a second chance, if they get one (Dennis Lindsey, Rob Hennigan, Wes Wilcox).

Sources: [Stanford GSB](https://www.gsb.stanford.edu/insights/what-happens-when-pro-coaches-get-cut-team), [Hoops Rumors longest-tenured list](https://www.hoopsrumors.com/2024/08/longest-tenured-nba-gms-presidents-3.html), [Hoops Rumors 2019 shake-up tracker](https://www.hoopsrumors.com/2019/04/2019-nba-front-office-shakeup-tracker.html), [NBA.com on Harrison](https://www.nba.com/news/mavs-nico-harrison-out-as-gm), [Bleacher Report on Atlanta](https://bleacherreport.com/articles/25188833-landry-fields-fired-hawks-gm-after-missing-nba-playoff-bracket-onsi-saleh-replaces), [SI on the Gansey promotion](https://www.si.com/nba/2022/02/23/cavaliers-general-manager-mike-gansey-promotion-assistant).

## The design

### 1. Your owner

The owner has no name: he is "the owner" (user 2026-11-29: the name "really doesn't matter"). No research pass. Each team's owner has three things:

- **Patience**: how long he gives a plan before he loses faith.
- **Spending**: minds every tax dollar, normal, or pays to win. This already exists and moves from the front office to the owner.
- **Favourites**: up to two players, taken from the team's icons and long-serving stars. No random picks.

**The summer meeting** (one screen a year, at the point where expectations are set). The owner offers two or three plans he would accept, and you pick one:

- a results target from the expected wins and the team's direction, such as "win a playoff round", "make the playoffs", or "develop the young players, the record does not matter this year";
- a money line, such as "stay under the tax";
- sometimes a personal ask: "keep Player X".

A patient owner of a bad team offers a multi-year rebuild. An impatient owner of a good team may offer only "contend now". You choose your own bar, once a year, and then the game holds you to it.

**Nothing is blocked.** A favourite carries a mark, like the no-trade promise mark, and the trade room warns you. Trade him anyway and the meter drops, unless the return is clearly strong. Blow past the money line and the meter drops when the tax bill lands.

### 2. The job-security meter

It replaces today's Owner bar and is always visible. What moves it:

| Moves it | How |
|---|---|
| Wins against the plan, injuries allowed for | a little each month, the main step at season's end |
| Playoff result against the plan | at elimination or the title |
| The money line | when the season's tax bill is known |
| Trading a favourite | at the trade |
| A title | a large rise and lasting standing, as legends have among coaches |
| Reputation | a proven general manager's meter falls more slowly |

Four stages, each announced:

1. **Secure.**
2. **Under review.** The news says you are on the hot seat.
3. **Ultimatum.** The owner states one condition and a date: "make the playoffs or we make a change."
4. **Fired.**

Rules that keep it fair:

- No dice. The meter and its thresholds decide, and you can see both.
- You are never fired without first passing through the ultimatum.
- Firing happens at the end of your season. In mid-season it takes a collapse far below the plan after an ultimatum, and never during the playoffs or on deadline day.
- Your first season in any job is protected.

### 3. Fired, and what comes next

- **The send-off**: your record with the team, your best and worst moves, the owner's stated reason.
- **Between jobs**: your old team gets a new general manager and plays on. You have no team, and two ways to pass the time (user decision 2026-11-29, "allow both"):
  - **Watch the league**: the normal sim buttons work with no team to run. You follow standings, news and trades as a spectator.
  - **Skip ahead**: the league is simulated in the background until a team calls.
  - Either way the sim stops when a job offer arrives. You see openings as they appear and who else is in the running.
- **Openings** come only from other general managers being fired or retiring, mostly from April to June, with the odd one in mid-season. A long-serving, successful general manager is safe, so those jobs do not open.
- **Offers**: each team with an opening has a bar. Good jobs (contenders, patient owners, big payrolls) need a high reputation; the worst-run teams take a chance on anyone.
  - high reputation: several offers the same summer;
  - middling: one offer from a poor team, or a wait until the next round of firings;
  - low: a full season out, then a last-chance job.
- **A floor**: an offer always arrives within about a year, so a save can never dead-end.
- **Each offer shows** the roster, the cap position, the owner's type and the plan he wants, so choosing the job is a real decision.
- **What follows you**: your name, reputation, record, and your standing with agents and with other general managers.
- **What stays behind**: the roster, staff, and any promises you made to players. Your successor is not bound by them.

Later addition: teams with an opening may approach you while you still have a job, and you may resign.

### 4. Reputation

One number for every general manager in the league, you included, built the same way for all:

- wins against expectations across the career (the main part);
- playoff runs and titles;
- trades: how they were judged at the time, and later how they aged (this joins up with the reporter grades and the record book);
- how you left your last job: after a collapse, or with the team better than you found it.

Real general managers start from the sourced reputations the game already has. You start as "unproven", near the middle.

What it does in the first version: sets how soon and how good your next job is, and slows your meter's fall. What it shows: a league table of all 30 and, each season, Executive of the Year. Hooks for later: whether other general managers call you first, and how free agents see your team.

### 5. General managers as people

- The 30 real decision-makers become named people. Each team's existing personality becomes his, and moves with him.
- A pool of candidates sits behind them: rising assistants from well-run teams, and fired general managers waiting for a second chance.
- **Reviews** use the same expected wins as the coaches' reviews, with a gentler curve: about four to six changes a year across the league, long tenures for winners, and near-immunity for a long-serving champion.
- **A change of general manager changes how the team trades.** If a pick-hoarder is replaced by a star-chaser, the team behaves differently. The news says who came in and what he is known for.
- **The hot seat changes behaviour through one new trait, composure.**
  - Low composure: under pressure he gets desperate. He pays more for help now, spends picks, and his usual misjudgments grow.
  - High composure: he gets decisive. He acts sooner and concedes less, with the same judgement.
  - Either way the trade explanation says so ("under pressure to win now"), and the effect stays inside the existing personality limits.
- **AI owners stay light**: patience, which feeds the review, and spending, which exists already. No summer plans for AI teams.
- **A general manager's page**: name, years in the job, record, reputation rank, job status, and the read on his habits that already sharpens as you deal with him.

### 6. The off switch

Settings > Game, and on the new-save screen: **Owner and job security, On or Off.** Off means no plan, no meter and no firing for you. The other 29 general managers still come and go, because that is part of the league.

## Can a save change hands? (code read 2026-11-29; nothing was run)

Feasible. The engine side is medium work; most of the cost is screens.

- **One function decides which teams are human** (`save.human_controlled_team_ids`), and the league view asks it afresh every time it is rebuilt. About 60 places in the trade, free-agency, extension, staff, waiver and roster code read that answer. Take a team out of the set and it is treated as an AI team everywhere, with no per-system work.
- **Every team already has what an AI team needs**: front-office traits, staff and plans exist for all 30, the user's team included.
- **Multiplayer already swaps the user team** between actions (`multiplayer._dispatch_with_actor_compatibility`), so pointing the save at another team is proven for the screens multiplayer uses.
- **A hands-off user team is not an AI team.** In the research runs it makes no trades, signings or extensions. So a fired user's old team must be truly handed over, not left idle.

What the handover must clean up, or the old team stays half-human:

- its typed minutes, starting five and locked players (while these exist the coach will not re-plan it);
- its trade wants (the AI would inherit yours instead of making its own);
- the single-user queues: offers in your inbox, the roster-minimum and cutdown reminders, staff retention windows, pending option decisions, press events.

The no-team period:

- Least invasive route: keep the save pointing at your old team but add an "out of work" status that empties the human set and hides team controls. A true "no team" value would break about fifteen screen payloads.
- One trap to remove first: a helper that falls back to **Golden State** when the save has no user team (`app_actions.user_team_abbrev`, about 43 callers).

Three risks:

1. Hidden one-user assumptions (the Golden State fallback, the save summary that fails with no team).
2. Leftover human settings on the old team.
3. Being fired or hired in the middle of an offseason decision (options, offer sheets, retention windows, the draft). Firing only at the end of your season, and hiring only at set points, keeps this small.

Not verified: how promises and tutorial or slideshow flags are stored; whether pending player options lapse by themselves; the full list of "my team" screens.

## Build order

1. **A proof script** for the riskiest part, no screens: take a mid-season save, hand the user's team to the AI, sim a month, the deadline and a full offseason, and check that the old team trades, signs, extends, cuts and sets its own minutes with nothing left in the user's queues. Then point the save at a different team in mid-summer and check its options, staff window and draft board.
2. **General managers as people** on AI teams: names, traits that travel, reviews, firing and hiring, news, the page. Useful on its own and touches nothing of the user's.
3. **Reputation** for all 30 and for you, with the league table and Executive of the Year.
4. **Your owner**: the summer meeting, the meter and its stages, favourites, the off switch.
5. **Fired and rehired**: send-off, between jobs, offers, the move.
6. **Hot-seat behaviour** (composure), then approaches from other teams.

The owner judges you on expected wins. Build and tune this for Stage 2 only (user 2026-11-29: "Going forward, I really only care about the Stage 2 engine"). Stage 2's win totals spread wider than today's engine (Oklahoma City 76-6 in its first season), and it has no forecast of its own yet (open item on S2-READINESS), so the plan targets and meter steps depend on that forecast.

Steps 2 and 5 change what AI teams do or how saves work, so they need the full test suite and a multi-season hands-off run. Step 6 changes AI trades and needs the trade checks.

## Choices (answered 2026-11-29)

The user answered two and changed the engine target. The other five drew no objection, so the recommendation stands unless they say otherwise.

1. **Is your firing ever a surprise?** No: always a warning and an ultimatum first. (no objection)
2. **Between jobs:** both. Watch the league with no team, or skip ahead; either stops on a job offer. (user)
3. **Is an offer guaranteed in the end?** Yes, within about a year. (no objection)
4. **Owners' names:** none; he is "the owner". (user: it doesn't matter)
5. **You as a person:** a name typed at the start of a save, so you appear in the table of general managers. (no objection)
6. **Default for new saves:** On, with the first season protected. (no objection)
7. **Composure** as the way a hot seat makes one general manager desperate and another decisive. (no objection)
8. **Engine:** Stage 2 only. (user)

## Resume state

- 2026-12-01: **the user said "Go ahead and build"**. Built on branch `claude/owner-proof-script-175a53` (not merged),
  task file `docs/agents/tasks/owner-proof.md`. The proof (step 1) ran on Stage 2: a save changes hands cleanly. The
  old team behaves like any AI team (trades, signings, extension, cuts, options, its own minutes and trade wants);
  the new team's screens answer for the new team; nothing is left waiting except press conferences, now fixed. A
  save with no team at all breaks, which confirms the out-of-work route below. Steps 2-6 are built and unit-tested;
  the career run (fired and rehired end to end) and the full suite are next.
- 2026-11-29: survey of existing code done, real-life reference gathered, design written. The user answered the choices (both ways to pass time between jobs; owners unnamed; Stage 2 only). Code read says changing teams inside a save is feasible. Next: the user's go-ahead, then the proof script in step 1.
