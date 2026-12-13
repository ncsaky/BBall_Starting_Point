# Can a GM spot a misused player? (MISUSED-1213)

Progress: 4/4 - complete, ready for coordinator review

Players can break out with unchanged skills. More court time explains most of the large scoring jumps in two archived careers.
The trade system can heavily discount a player who would get real minutes from the acquiring coach.
Use the coach's likely lineup to explain opportunity. Keep it separate from what a pair can do together.

Codex owns the independent investigation only. Baseline 21ff671b. No changes to gameplay, other workers' files or user saves. Claude can work immediately on the fit foundation, relationships, rotation preferences and playoff coaching. See [coordinator brief](overnight-fit-1213.md).

## Resume state

Investigation complete. No jobs running. No game changes or balance tuning proposed for tonight. The cleanest next experiment would be to compare the three role estimates on accepted trades in current careers and follow each player's healthy minutes over the next month.

## For Claude during implementation

**Build fit around who actually shares the court.** In a fresh healthy career, the AI trade roster forecast missed the destination coach's plan by at least ten minutes in 91 of 224 synthetic incoming-player tests. In the biggest miss, Sacramento forecast 34.7 minutes for Marcus Sasser, while the coach planned three. These are stress tests of basketball decisions, not accepted trades.

- The package price, strategic roster analysis, browser trade preview and live coach each use different estimates. For the new fit UI, separate **could complement** from **likely to play together**. Only quantify the second from actual stints or a validated coach projection. A pair can fit in theory and barely see one another.
- The package price uses a rank heuristic in `transactions.destination_role_multipliers`. The strategic analysis in `trade_roster.roster_projection` tries strong 8, 9 and 10 player groups through `transactions.strategic_rotation_view`. Neither is a prediction from the live coach. The browser's `gui/trade-projection.js` has its own allocation rule. The measured 91 discrepancies are for the strategic analysis, not a count of errors seen in the browser.
- For the real AI plan, use a disposable copy, remove the outgoing player, run `save.reassess_ai_roles` for changed teams and `save.apply_save_rotation_projection`. This accounts for carried workloads, position balance, coaching style, development priorities and smoothing. The human rotation has separate overrides. Do not overwrite user choices or run the entire analysis on every hover.
- For pairs, skill can differ from opportunity. In `stage2/game.py`, the ball handler for a rolling finisher is sampled from teammates by usage. A screen can change the contest and the coverage. A passing grade alone does not establish that a particular pair creates more lob attempts. Use evidence from the live code before naming a mechanism.

## What happened in actual simulated careers

In two earlier ten-season research runs, 632 player-seasons featured one midseason team change with at least 15 regular-season appearances on each side. Of those, 92 gained at least four points per appearance. In 85 of those 92 cases, added minutes accounted for more than half the jump. In 22, scoring per 36 minutes stayed flat or fell. The minutes contribution is the change in minutes times the average of the two scoring rates per minute. This separates two components of the box score without claiming what caused them.

For example, in the first season of the second run, Nikola Topić went from 4.5 points in 9.1 minutes for Oklahoma City to 12.9 in 28.5 for Chicago. His scoring fell from 17.9 to 16.4 per 36. The current healthy opening rosters gave him no planned rotation minutes on either team. The old example depended on that career's circumstances.

## Controlled games on the current engine

Five player swaps, two teams per player, two minute plans per team, 168 games per condition. The first three replay the player legs of archived moves on fresh rosters. The last two follow up the largest planned minutes gain and largest optimistic strategic forecast in the synthetic sample. These are selected examples. They do not estimate the frequency of breakouts.

| Player and destination | Auto minutes per team game, before → after | Auto points per team game | Points per 36 with a 24-minute target on both teams |
|---|---:|---:|---:|
| Nikola Topić, OKC → CHI | 1.35 → 0.84 | 0.62 → 0.54 | 17.98 → 16.55 |
| Anfernee Simons, PHI → SAC | 22.69 → 29.50 | 12.23 → 16.67 | 19.69 → 19.54 |
| Luka Garza, BOS → GSW | 5.40 → 7.16 | 3.06 → 3.21 | 20.67 → 16.02 |
| Jordan Poole, NOP → MIA | 11.21 → 24.14 | 6.48 → 13.21 | 20.68 → 19.71 |
| Marcus Sasser, DAL → SAC | 4.38 → 2.89 | 2.07 → 1.33 | 15.11 → 16.26 |

The two Auto columns include zeroes for missed games. Poole appeared in 120 of 168 games before the swap and all 168 afterward. Per appearance, he went from 9.07 to 13.21 points. With his minutes target held steady his scoring rate was slightly lower in Miami. His new role explains the jump.

Garza is the useful contrast. On the same target he took 15.31 shots per 36 in Boston and 11.86 in Golden State. All three 56-game cycles showed fewer shots. True shooting was similar at 58.7% and 58.1%. Who else is available to finish plays matters. This comparison changes the coach and surrounding team together, so it cannot identify a single responsible teammate. Simons averaged 3.61 versus 4.24 assists per 36 at the common target with almost identical scoring rates.

## How teams price a player

I tested 434 rostered players on computer teams in the healthy opening career, excluding contract-only entries. With player evaluation and projected role held fixed, changing a 30-game line from 8 to 18 points in 24 minutes moved **zero** base prices. A fringe line of two points in five minutes changed 222 prices compared with the eight-point line. Changing the plan from 8 to 24 minutes while holding the asset evaluation fixed moved 401 prices, with a median increase of 22.18 internal value points. These sensitivity tests use `transactions.market_trade_target_value` in isolation. A user's rotation has extra safeguards and actual offers include other terms.

Scouts already disagree. The front-office opinion system had at least one opinion on 108 of these players and opinions in both directions on 63. In this career Chicago liked Poole and San Antonio was cooler on him. Teams use a shared rating-based foundation with additional preferences. I found little reason to expect a routine scoring streak by itself to fool the base price. There is a credible way to find opportunity through minutes. Proving a net bargain would also require an acceptable return package and a team-level benefit.

## The practical mismatch

In eight independent batches I paired computer teams by seeded shuffle and swapped players at the same depth rank, fifth through twelfth by planned minutes, excluding contract-only players and LeBron. Each batch starts from the same opening state. The test ignores salary matching and consent. For the 224 incoming players, the rank estimate used to price a package was at least ten minutes high in 30 cases and low in 33. The strategic forecast was high in 47 cases and low in 44. Each serves a different purpose. Neither should be displayed as guaranteed playing time.

| Destination | Minutes implied before price multiplier caps | Strategic rotation | Coach plan | Actual minutes per team game |
|---|---:|---:|---:|---:|
| Poole to Miami for Tim Hardaway Jr. | 6.5 | 33.4 | 24 | 24.1 |
| Sasser to Sacramento for Daeqwon Plowden | 25 | 34.7 | 3 | 2.9 |

Poole's role multiplier was 0.12, the minimum, while Sasser's was 0.815. This can make a genuine opportunity look ordinary to a buyer, or make a player who will sit look important. Check for this before adding any new GM biases. The three estimates should not be mechanically averaged.

## Reproduction and checks

Run `PYTHONPATH=src .venv/bin/python scripts/probe_misused_1213.py` from the root. Use `--summary` to read the previous results. The optional archives are `output/s2-ten-1201a/games.jsonl.gz` and `output/s2-ten-1201b/games.jsonl.gz`. Results go to `output/misused-1213/results.json`.

The probe creates a disposable Brooklyn career with seed 1213, initializes front-office traits, sets everyone healthy and reassesses roles on both sides. It runs the save's normal Stage 2 games against the same 28 opponents home and away three times, with matching fixture IDs and seeds. No advancement or development between fixtures. In the common-target condition other players divide the remaining 216 minutes pro rata. Coaches still make live substitutions. No claim about team wins, one specific pairing, or a change in long-term development.

Verified all 3,360 fixture rows and recomputed all rates. Player inputs matched between teams and after games. Each package role calculation matched the live multiplier. The independent market rerun reproduced every surveyed row, and all five single-swap destination plans matched the batch checks. No gameplay code changed. The full suite and calibration were not run.
