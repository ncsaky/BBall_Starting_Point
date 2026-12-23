# Coaching on Your Team

Progress: 4/4 - ready for playtest and coordinator review

The coach can suggest staggering two playmakers when team scoring falls while both sit. The notice is on Your Team and never stops a simulation. The Coaching checkbox compares the existing coach plan with your Healthy targets. The simulator and staff hiring are unchanged.

## Playtest

Open http://localhost:8825/ and enter Coach_WAS. This is a separate copy of a January 15, 2035 Washington playtest. On Your Team, use Coach’s plan beside the rotation tabs. Trial_WAS is the disposable copy on which approval was tested. Random Team works too, but needs enough game history before a suggestion can appear.

In the Washington example, Haliburton and Jakučionis both played in 11 of the last 15 games. The team scored 115.7 points per 48 with at least one playing and 104.8 with both resting. They shared 16.3 minutes per game and sat together for 6.8. The comparison cannot isolate the effect of those players, opponents or pace.

## Behaviour and scope

- Only when I ask, Rarely, Occasionally (default), Often. After opening a flagged suggestion, the next can be flagged after 15, 8 or 3 team games respectively. Declining suppresses the same pair for 15 games. You can still ask. Frequency is per save and team in this browser. A season change or a rewind resets the timing.
- The two eligible rotation players with the most assists per game are selected before reading the scoring splits. Use the last 15 games, at least 5 with both playing and 30 minutes on each side. Flag a gap of at least 8 team points per 48 with at least 3 minutes per game together and 3 with neither on. These are prototype thresholds. The pair log measures points and time, without possession or turnover splits.
- Approval uses the existing Fit stagger preference until changed there. It does not apply the full-strength rotation or change assigned minutes. The coach's unrestricted rotation can leave out a player in your own plan, even one discussed in the advice. This is the existing automatic projection. No new individual coaching bonuses, coach personalities, hiring changes or automatic delegation.
- The invitation is confined to Your Team. No forced popups or simulation pauses. Consider a second quiet marker near Last Game if players miss the first one.

## Checks and resume state

All 1,183 Node tests passed. All 24 focused Python tests passed across test_coach_advice, test_pair_fit and test_dashboard_metrics. Full Python suite not run. In the live preview on Trial_WAS, checked the checkbox, advice, frequency explanations, saving a stagger, quiet mode and persistence across reloads. Verified final table contrast at 668 × 809. No full season replay or wide-screen review.

Separate local clone in output/pass80-coach, branch codex/pass80-coach based on 94649fee. Changes are uncommitted including new files. Review the tracked diff and untracked files in this clone. Only the board row was added to the main checkout. Do not delete this clone before transferring changes. The server uses its own output/previews folder. No live career edits.
