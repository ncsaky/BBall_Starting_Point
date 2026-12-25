# Which player inputs reach the court?

**74 of the 94 inputs changed at least one box score with minutes held fixed.** Two others govern stints and rest.
**The prototype showed much less of that detail.** Just 24 inputs changed which pair labels appeared in the twelve fives tested.
**Start with the lineup story.** Washington's best catch-and-shoot option can change how the five plays even when no spacing line appears.

Progress: 4/4 - complete, ready for coordinator review

## What Washington taught us

I checked the Oct 1, 2034 Washington playtest copy in memory. It records Stage 2, as do new careers by default. The nine spacing ranks matched the December 15 prototype. Its offensive summary always appends a sentence about shooting. It looks up spacing, which multiplies the share of shots taken from three by a blend of catch, movement and pull-up technique. That describes a different question from how well a player shoots. It also compares to a fixed 2025–26 reference group, so avoid saying these are league ranks in 2034.

| Player | Catch-and-shoot technique | Pull-up technique | Share of shots from three | Spacing |
|---|---:|---:|---:|---:|
| AJ Dybantsa | 65 | 72 | 42 | 56 |
| Tyrese Haliburton | 70 | 43 | 82 | 74 |
| Hugo González | 76 | 72 | 65 | 75 |
| Kasparas Jakučionis | 98 | 72 | 90 | 95 |

Each column is a rounded percentile in the reference group, not a shooting percentage. Across the prototype's 121 legal-to-preview combinations of nine players, 56 got the same "nobody" sentence and the other 65 named Jakučionis. Only **one** spacing link appeared across all 121 fives. The prior pair logic requires a high-use beneficiary who himself ranks low in spacing. The game gives every shooter the lineup spacing adjustment. The text overstates a weakness and the diagram usually misses a real strength.

**Use this substitution as a review case.** In the prototype's first five, replace Stefan Joksimovic with Jakučionis alongside Dybantsa, Haliburton, González and Kessler. The new guard takes a smaller share of the offense. Dybantsa's share goes from 30.8% to 33.5% and Haliburton's from 24.4% to 26.6%. Jakučionis offers more spacing, while Joksimovic contributes more creation. The two effects nearly cancel in the common shot modifier (+0.0124 and −0.0167 in log odds). This says nothing conclusive about which five wins. It does explain why the decision is interesting.

An example of useful wording would be “Jakučionis gives Haliburton a catch-and-shoot option. With Joksimovic out, more of the offense runs through Haliburton and Dybantsa.” A pair line should describe a specific interaction. A five-wide change belongs in the lineup read. High usage by two stars means they split opportunities. It does not establish a penalty for playing together. Reserve stronger colors for demonstrated friction.

## What the audit measured

| Path | Inputs | Evidence |
|---|---:|---|
| In-game changes with lineups fixed | 74 | 72 in the first run, plus first step and movement midrange in a larger follow-up. Nine of these 74 passing grades act through the same mean. |
| Coaching and rest | 2 | P11 raises the mean stint by 9.3% across the tested range. P12 reduces the rest target by 4.9%. These are parameters before foul, lineup and game conditions. |
| Computed but switched off | 1 | P06 straight-line speed reaches the card. Its transition weight is zero in the active settings. Earlier tuning notes document trade-offs with season scoring. |
| No independent fixed-lineup effect found | 17 | The nine passing reads, aerial finishes, receiving, post seals, post moves, cutting routes, relocation routes, defensive communication and relocation frequency. All feed derived ratings. Some also feed player valuation. |

**Two very different limitations matter here.**

- Aerial finishing is separate from dunking and layups on the player page. Today the roll can matter while the aerial finishing grade has no independent effect on the shot. Post touch does change the hook. Post moves and sealing do not independently change it. Cutting frequency affects the menu while cutting technique does not. Avoid promising a lob specialist, post counter or superior route runner will unlock a special game effect.
- Swapping lob delivery and drive-and-kick delivery left the entire effective court card unchanged for **all 219 players who had different grades**. The nine execution grades enter as one average, affecting creation, assist credit and turnovers. The turnover coefficient is positive, so promising fewer giveaways from better delivery alone would be particularly misleading. The nine reads still inform broader evaluations. A future engine experiment should start with matched passers of equal average delivery. Hold totals steady and test whether the intended receivers benefit. Leave the production model alone until both scorecards are checked.

**Weak effects need context.** First step changed 4 of 288 matched boxes and movement midrange 2 of 288. The first changes the chance of beating the defender, which then affects shot and foul chances. The second changed the most affected reference shot by only 0.56–1.19 percentage points across the twelve players. Rotation recognition and off-ball coverage each changed 1 of 48 paired boxes. These are indications of small or infrequent effects in this test. They are not season value estimates.

**The display loses additional information.** Of 94 inputs, 35 changed a fit percentile's underlying value, 26 changed a pair reason or its weight, and 24 changed the set of reason/provider/recipient links. These measures overlap. They are not nested because height, strength and balance can affect a matchup or screen separately. Creation reaches the engine and the pair calculation, yet the initial prototype's pair selector never emits a creation reason. Rebounding, foul control and passing-lane pressure changed many games without changing a link. Use those for an occasional five-wide insight where the lineup has a real distinction. Avoid adding a badge for each rating. The prototype's interactions are approved, its broader visual styling is not.

## Verification and limits

- Main checkout at af08c378. The game loop, entry point, card builder and pair calculations matched the prototype checkout byte for byte at review. The original uncommitted roster_fit.py digest is in output/input-impact-1215/settings.json. Results describe that snapshot, before integration.
- 279 players with at least 1,000 minutes in the 2025–26 reference data. Used the corrected opening inputs from ratings_model.load_league_inputs. Each intervention exchanged just one whole input record with an observed 10th or 90th percentile donor. For distributions the widest component by percentile spread picked the donors. All components moved together and the game rebuilt the derived values. This isolates each family, not each subcomponent. No physical or positional realism is claimed for synthetic swaps.
- Four guards, four wings and four bigs in twelve distinct fives, each facing a fixed five. Each side plays with no bench, coaching off, four shared seeds per pair. 4,512 matched comparisons plus 480 follow-ups on fresh seeds for the two unresolved active fields. A repeat with no change was identical. The 19 inputs without a card change were each rechecked across all 279 player cards. The inactive speed coefficient was checked separately. No edits to game code, saves, player ratings or engine settings. No full suite or season scorecards run for this research.
- A changed box means at least one recorded statistic for either team differed. A small event can alter later random draws. A high count does not establish a benefit, a large effect or a win advantage. The fixed fives exclude player selection, development, health, contract decisions, coaching, rest and career feedback. A blank link count is evidence for this sample only. No extrapolation to every lineup or future generated class.
- Source trail in src/nba_gm_data/ includes sim.py (save_game_engine), ratings_model.py, box_rates.py (flatten_inputs), stage2/engine.py (_team_state), stage2/cards.py (build_card and make_table), stage2/game.py (_refresh, _pressure and _shot), stage2/coach.py, trait_adapter.py and impact_value.py. For the display see pair_fit.py (_traits and pair_terms), the initial offer prototype's roster_fit.py (pair_options), and output/fit-study-1215/preview/index.html (groupFacts).

## Resume state

Ready for review. No gameplay changes or commits. Rerun with the original offer prototype present, or supply --fit with the path to an equivalent roster_fit.py on both runs. The second command requires the first command's results. The copied-career case is separately recorded in output/input-impact-1215/wash.py and wash.log using only the existing prototype copy. The audit itself does not load a career.

```sh
PYTHONPATH=src .venv/bin/python -B scripts/research/input_impact_1215.py
PYTHONPATH=src .venv/bin/python -B scripts/research/input_impact_1215.py --confirm
```

## All 94 inputs

Each row gives the affected game fields, number of paired games with any box difference in the original 48, and the number of fives with a different set of pair reasons out of 12. The CSV includes changed final scores, secondary derived ratings, percentile inputs, donor values and pair weights. The two extra-seed results are reported above.

| Input | Basketball meaning | Game fields or other path | Boxes / 48 | Fives / 12 |
|---|---|---|---:|---:|
| P01 | Height | height length reb | 48 | 5 |
| P02 | Wingspan | length | 5 | 0 |
| P03 | Standing reach | blk_w make_logit reach (putback modifier off) reb rim_d | 47 | 4 |
| P04 | Body mass | reb scr_w screen_q | 43 | 5 |
| P05 | Acceleration / first step | burst | 0 | 0 |
| P06 | Straight-line speed | speed (off) | 0 | 0 |
| P07 | Lateral mobility / change of direction | closeout_d contain_d nav | 11 | 0 |
| P08 | Functional strength | post_d reb screen_q to_logit | 10 | 0 |
| P09 | Physical balance / stability | make_logit screen_q to_logit | 27 | 0 |
| P10 | Vertical / jump capacity | blk_w make_logit reb | 7 | 0 |
| P11 | Conditioning | stint length | 0 | 0 |
| P12 | Recovery between efforts | rest target | 0 | 0 |
| S01 | Catch-and-shoot three-point execution | make_logit space usage | 26 | 5 |
| S02 | Pull-up three-point execution | make_logit pull_threat space usage | 19 | 5 |
| S03 | Movement three-point execution | make_logit space usage | 9 | 2 |
| S04 | Catch-and-shoot midrange execution | make_logit | 2 | 0 |
| S05 | Pull-up midrange execution | make_logit | 5 | 0 |
| S06 | Movement midrange execution | make_logit | 0 | 0 |
| S07 | Free-throw execution | ft | 34 | 0 |
| S08 | Release / preparation technique | make_logit | 5 | 0 |
| S09 | Distance-extension technique | make_logit | 3 | 0 |
| S10 | Layup / close-touch execution | make_logit usage | 46 | 2 |
| S11 | Floater / short-paint touch | make_logit | 6 | 0 |
| S12 | Dunk execution | make_logit | 13 | 0 |
| S13 | Aerial catch-to-finish execution | derived ratings only in this comparison | 0 | 0 |
| S14 | Receiving / catch control | derived ratings only in this comparison | 0 | 0 |
| S15 | Contact finishing technique | and1 foul_s | 28 | 0 |
| S16 | Dribble manipulation | burst create to_logit usage | 47 | 2 |
| S17 | Handle security | to_logit | 39 | 0 |
| S18 | Perimeter separation craft | create to_logit | 28 | 0 |
| S19 | Driving craft | burst usage | 30 | 1 |
| S20 | Attack recognition | create to_logit | 33 | 0 |
| S21 | Post establishment / sealing | derived ratings only in this comparison | 0 | 0 |
| S22 | Post moves / counters | derived ratings only in this comparison | 0 | 0 |
| S23 | Post-specific finish execution | make_logit | 6 | 0 |
| S24 | Foul-drawing craft | craft foul_s ns_draw | 39 | 0 |
| S25 | Cutting-route execution | derived ratings only in this comparison | 0 | 0 |
| S26 | Relocation / shooting-route execution | derived ratings only in this comparison | 0 | 0 |
| S27 | Screen execution | scr_w screen_q | 38 | 2 |
| S28 | Screen-action recognition | scr_w | 38 | 2 |
| S29 | Offensive rebound reading / pursuit technique | reb | 47 | 0 |
| S30 | Defensive rebound reading / positioning | reb | 48 | 0 |
| S31 | Box-out technique | reb | 6 | 0 |
| S32 | Rebound control | reb | 43 | 0 |
| S33 | On-ball containment technique | contain_d onball_d perim_d | 29 | 3 |
| S34 | Contact resistance / leverage technique | contain_d post_d | 26 | 2 |
| S35 | Screen-navigation technique | nav perim_d | 9 | 0 |
| S36 | Interior positioning | blk_w rim_d | 19 | 4 |
| S37 | Contest technique | blk_w d_foul onball_d perim_d rim_d | 48 | 5 |
| S38 | Rotation recognition | rot_d | 1 | 0 |
| S39 | Off-ball coverage positioning | rot_d | 1 | 0 |
| S40 | Closeout / arrival control | closeout_d perim_d | 5 | 0 |
| S41 | Defensive anticipation | contain_d lanes_d nav press_d | 29 | 1 |
| S42 | On-ball steal technique | press_d stl_w | 40 | 0 |
| S43 | Passing-lane interception technique | lanes_d press_d stl_w | 46 | 0 |
| S44 | Attention / responsibility execution | closeout_d nav | 4 | 0 |
| S45 | Foul-control technique | d_foul foul_ctrl ns_mult | 47 | 0 |
| S46 | Defensive communication | derived ratings only in this comparison | 0 | 0 |
| F01.recognition | Connector / swing / reversal — recognition | derived ratings only in this comparison | 0 | 0 |
| F01.execution | Connector / swing / reversal — execution | shared pass mean → ast_w create to_logit | 18 | 0 |
| F02.recognition | Post entry — recognition | derived ratings only in this comparison | 0 | 0 |
| F02.execution | Post entry — execution | shared pass mean → ast_w create to_logit | 19 | 0 |
| F03.recognition | Pocket / roll feed — recognition | derived ratings only in this comparison | 0 | 0 |
| F03.execution | Pocket / roll feed — execution | shared pass mean → ast_w create to_logit | 19 | 0 |
| F04.recognition | Lob — recognition | derived ratings only in this comparison | 0 | 0 |
| F04.execution | Lob — execution | shared pass mean → ast_w create to_logit | 19 | 0 |
| F05.recognition | Short-roll playmaking — recognition | derived ratings only in this comparison | 0 | 0 |
| F05.execution | Short-roll playmaking — execution | shared pass mean → ast_w create to_logit | 19 | 0 |
| F06.recognition | Drive-and-kick — recognition | derived ratings only in this comparison | 0 | 0 |
| F06.execution | Drive-and-kick — execution | shared pass mean → ast_w create to_logit | 19 | 0 |
| F07.recognition | Skip / cross-court — recognition | derived ratings only in this comparison | 0 | 0 |
| F07.execution | Skip / cross-court — execution | shared pass mean → ast_w create to_logit | 19 | 0 |
| F08.recognition | Post playmaking — recognition | derived ratings only in this comparison | 0 | 0 |
| F08.execution | Post playmaking — execution | shared pass mean → ast_w create to_logit | 20 | 0 |
| F09.recognition | Transition / outlet / advance — recognition | derived ratings only in this comparison | 0 | 0 |
| F09.execution | Transition / outlet / advance — execution | shared pass mean → ast_w create to_logit | 19 | 0 |
| T01 | Shoot / drive / pass / post / reset choices | ast_w menu to_logit usage | 47 | 3 |
| T02 | Shot-location preferences | menu reb space three trans_cum | 48 | 8 |
| T03 | Shooting-mode preferences | make_logit menu pull_threat space usage | 30 | 5 |
| T04 | Shot difficulty tolerance | usage (difficulty modifier off) | 43 | 1 |
| T05 | Pace / early-attack preference | pace | 48 | 0 |
| T06 | Dribble / possession persistence | to_logit usage | 32 | 1 |
| T07 | Passing risk appetite | ast_w to_logit | 46 | 0 |
| T08 | Offensive involvement preference | ast_w ns_draw off_foul_w to_logit usage | 48 | 11 |
| T09 | Cutting frequency | menu roll_share | 16 | 1 |
| T10 | Relocation / off-ball movement frequency | derived ratings only in this comparison | 0 | 0 |
| T11 | Screen / roll / pop / slip preferences | menu roll_share scr_w | 43 | 5 |
| T12 | Offensive crash versus retreat | reb | 48 | 0 |
| T13 | Defensive pursuit versus box-out emphasis | reb | 34 | 0 |
| T14 | Steal / disruption gamble frequency | ns_mult press_d | 42 | 0 |
| T15 | Help commitment | blk_w reb | 25 | 0 |
| T16 | Contest commitment / stay-down preference | blk_w | 40 | 0 |
| T17 | Effort allocation | trans_pref | 7 | 0 |
| T18 | Contact-seeking preference | foul_s off_foul_w | 39 | 0 |
