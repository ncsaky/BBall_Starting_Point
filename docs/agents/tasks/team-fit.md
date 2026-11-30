# TEAM-FIT: does this player fit our team?

Progress: 7/7 - done, waiting for review

Owner: Claude (side session, branch `claude/interesting-leakey-1cc19d`). Started 2026-11-30.

## Objective

Make the AI's "does this player fit our team" score reflect basketball fit, not mainly the player's age against the
team's window label. Then check the window label itself for teams with injured regulars. Case: Jimmy Butler's fit with
Golden State was 19 out of 100 in a new seed-7 save.

Boundaries: `transactions.team_fit_for_player` (and a new helper beside it), the one line in
`contract_ai.signing_fit_score` that calls it, `tests/test_team_fit.py`, this file, the board row. Not touched: the
free-agency bidding and acceptance code in `play.py`, contract pricing in `contract_ai.py` (another session owns it),
the window labels in `team_planning.py` (a design below, waiting for approval). Ratings unchanged.

## TL;DR

- **Fixed now:** the fit reads all the skills a team says it needs (rim pressure, rim protection, rebounding, passing,
  perimeter defense), not just shooting. A team only "on the rise" no longer charges a 30+ player for his age twice.
  Butler's Golden State fit goes from 19 to 55.
- **Still mostly age:** age against the team's label is still about half of what moves the fit (55% before, 49% now).
  A design that replaces those rules with one "years of useful play against the team's window" check is below.
- **Golden State's label is wrong, but not because of injuries.** It reads "on the rise" because two 23-24-year-old
  role players (Podziemski, Moody) only just pass a "young core" line. Fixing it is a design question: the obvious
  alternative label, "past its peak", would have Golden State shop an aging core player.

## Findings (new 2026 save, seed 7, opening day 2026-10-20, user team Miami)

### 1. How the fit is built

Two layers:

- `team_fit_for_player` (used by trades as it is, and by signings x4). For Butler and Golden State it was -7.4:
  -4 for being 30+ on a team labelled "developing", another -6 for being 30+ *and* a big asset on that team, +2.6
  because Golden State needs wings, 0 for court fit.
- `signing_fit_score` = 50 + 4 x the above + its own terms: +8 wing need again, -4 for 31+ on a team "entering" its
  window (-16 on a rebuilding one; this softening was already there), -5 because Golden State pays the tax. Result 19.4.

Butler's own readings (the sim's player features, the same scale the team needs are built from): rim pressure 93,
perimeter defense events 79, passing 71, offensive rebounding 66, rim protection 42, spacing 22. Golden State's team
readings: rim pressure 49.5, offensive rebounding 48.5, rim protection 52.6 (all below the 56 "need" line), creation
83 (a surplus). So by the game's own numbers Butler supplies exactly what Golden State lacks, and the fit ignored it.

### 2. What moves the fit, league-wide

Every computer team against every player valued 40+ on another team (18,888 pairs). Share of the total size of all
signing-fit adjustments:

| Part | Before | After the fixes |
|---|---|---|
| Age against the team's label (30+ on a young team, 25-or-under on a young team, ...) | **54.6%** | **48.6%** |
| Basketball skill needs | 9.0% | 18.4% |
| Money (tax team, cap room) | 13.3% | 12.0% |
| Position depth (needs a wing, too many guards) | 13.1% | 11.9% |
| Contender label (good playoff player for a contender) | 8.3% | 7.5% |
| Court fit (shot-zone map) | 1.7% | 1.5% |

The court-fit term fires for every pair but is almost always near zero: it reads only three-point gravity and rim
defense, and only when the team is short of those.

### 3. How often teams' listed needs were read

| Need | Teams listing it | Read before | Read now |
|---|---|---|---|
| wing depth | 23 | yes | yes |
| shooting | 20 | yes | yes |
| youth and picks | 20 | yes | yes |
| rebounding | 20 | **no** | yes |
| rim protection | 19 | **no** | yes |
| rim pressure | 10 | **no** | yes |
| guard depth | 6 | yes | yes |
| playoff rotation | 4 | yes | yes |
| passing | 3 | **no** | yes |
| perimeter defense | 3 | **no** | yes |
| big depth | 3 | yes | yes |

Before: 76 of 131 listed needs were read, and only 20 of the 75 *skill* needs (shooting alone). Now all of them.

### 4. Golden State's window label

Golden State is labelled "entering" (old label "developing", shown as "on the rise"). Its numbers: 6th-strongest
roster (70.4), 5.9 behind Oklahoma City (a contender label needs 4.5 or less), trend -2.4 (falling: Curry 38,
Butler 37, Porziņģis 31 in its top five).

**Injuries are not the cause.** Team strength is read from a healthy roster (injured players included at normal
minutes), and the trend counts injured players too (Porziņģis, Butler, Podziemski and Moody are all in it). Strength
and trend are what you would expect.

**The cause** is the "young core" rule (`team_planning._classify_window`), which runs before the "past its peak"
check: a top-12 team with two players 28 or younger near the top tenth of the league, one of them 27 or younger at
63.4 or better, is "entering" its window. Podziemski (23, 63.9) and Moody (24, 63.8) pass by half a point, although
they are Golden State's 4th and 5th best players. Boston is "entering" the same way, through Neemias Queta (27, 65.7,
its 6th best).

What the label does to Golden State today: its signings charge older players for age; its trade block lists Draymond
Green, Al Horford, Gary Payton II and Georges Niang as "older than the team's timeline" (listening only) and
Porziņģis lower; its tax budget is $10M (a contender's is $30M).

A tighter rule (the young player must be one of the team's three best) changes exactly two teams, Golden State and
Boston, both to "exiting" ("past its peak"). That is not safe to ship alone: a team past its peak picks an aging core
player to shop (`retool_candidate_id`), keeps only $4M of tax room, and stops chasing older players in the trade
market. For Golden State that could mean shopping Curry. See design part A.

## What changed (in this branch)

1. **The fit reads the team's skill needs.** `transactions.need_skill_fit`: for each listed need among rim pressure,
   rim protection, perimeter defense, passing and rebounding, the player earns up to 2.5 points, scaled from his reading
   of that skill: nothing at 62 or below, full credit at 82 (about the top tenth of rotation players). At most 6 in all.
   A player who lacks the skill is not marked down. Signings count it x4 like the rest of the fit. Shooting and
   creation keep their existing terms.
2. **No double age charge for a team entering its window.** The extra -6 for a 30+ big asset now applies only to
   rebuilding teams; an entering team keeps the single -4 (and signings keep their existing -4 for 31+).
3. `signing_fit_score` passes the league to the fit so (1) works there; court fit is still added once, at its own cap.

### Effects

- Butler's signing fit: Golden State 19.4 -> 55.4, Lakers 1 -> 27, Knicks 63 -> 75, Minnesota 21 -> 47,
  Detroit 26 -> 50, Houston 85 -> 85.
- **Trades:** the fit is added straight onto a player's trade value for the team receiving him. It changed for 41% of
  team-player pairs, by +0.9 on average, at most +11.6 (on the 0-100 player value scale). Butler's trade value:
  to Golden State (his own team) 61.5 -> 72.2, Minnesota 50.5 -> 56.6, Detroit 48.9 -> 54.3, Knicks 49.8 -> 52.3,
  Lakers 32.3 -> 36.6, Houston 55.2 -> 55.2.
- **Signings:** signing fit changed for 37% of pairs (+3.2 on average; it never goes down).
- **One simulated month** (Oct 20 to Nov 20, same seed): the same 17 extensions; the two trades differ (Zubac for
  Nurkić no longer happens; Dallas sends the injured Dereck Lively II to Houston for Steven Adams and Houston's right
  to the better of two 2027 first-round picks). Results change from here on, as expected for a front-office change.
- **Speed:** about 19,000 extra skill readings a month, each a lookup in an existing memo: 31.2 s against 32.8 s
  processor time for the month (noise).
- **Scorecards:** both (the betting-odds test and the real-stat targets) simulate games on fixed rosters with no
  front-office activity, and the game engine is unchanged, so neither can move. Not rerun.

## Design for approval (not built)

### A. Window label: an aging team that is still good

The four labels have no place for "aging but still near the top, pushing now" (Golden State, Boston). Options:

- **A1. Tighten the young-core rule only** (young player must be among the team's three best). Golden State and Boston
  become "past its peak", with its retooling consequences. Simple, but likely starts shopping aging stars.
- **A2 (recommended). A1 plus a "late window" guard:** a top-8 team within 6 points of the best is labelled a
  contender ("peak") even when its core is aging, until its strength or record drops. Golden State and Boston would
  read "contending": win-now spending, no age charge on veterans, no veteran shopping. It extends the existing
  "deep playoff run keeps its window" guard to strength alone.
- **A3. A fifth label** ("late window"). The most honest, but every reader of the four labels (payroll, trade tax,
  trade wants, coach review, season slides) would need to handle it.

### B. Replace the age-against-label rules with one timeline check

Today seven separate rules compare age with the label (30+ on a young team, 28+ starter on a rebuilding team, 24 or
under on a young team, 25 or under on a young team, 31+ on a young team, contender veteran, ...), several firing
together. Proposal: one term, used by trades and signings alike, comparing the player's expected good years (from
the age curve the valuation already uses) with the team's window: a contender needs one or two, a team on the rise
three or four, a rebuilding team five or more. Shortfall costs points, applied once. Expected to bring age from
about half of the fit to about a quarter, leaving basketball (skills, position, court fit) the larger part.

### C. Redundancy

The fit never marks a player down for doing what the team already has too much of (Golden State lists
"creation surplus"). A ball-dominant creator joining a team with a surplus could lose a little. Needs care: Butler
creates at the rim and Curry off the dribble from deep, which the analysts the user follows treat as complementary,
so the check should compare how players create, not just whether they do.

### Related, not touched

- `contract_ai.team_walkaway_offer` still takes 18% off a team's top price for any 31+ player on a "developing" team,
  entering or rebuilding (contract pricing, another session's file).
- `trade_block_score` puts every 29+ player on a "developing" team on the block as "older than the team's timeline";
  design A fixes this for Golden State through the label.

## Tests

`tests/test_team_fit.py` (8 tests): Butler's readings against Golden State's needs, each skill mapped to its own
reading, no credit (and no reading) without a skill need, no penalty for lacking a skill, the cap, one age charge for
an entering team, both for a rebuilding team, and the signing fit reading the needs (55.4 where it was 19.4).
Focused run: the trade, contract, free-agency, extension, team-plan and AI modules, 553 tests, all pass (one skipped). The full suite was not run.

## Resume state

Done. Probe scripts used for the numbers (scratchpad, not in the repo): `fit_probe.py` (breakdown and league
shares), `fit_dump.py` (before/after for every pair), `window_probe.py`, `label_alt.py`, `sim_month.py`.
