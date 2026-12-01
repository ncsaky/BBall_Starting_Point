# Four small fixes (overnight, 2026-12-01)

Progress: 2/4 - lottery screen skip

Owner: Claude (overnight chat, branch `claude/four-small-fixes-65efb1`). The prompts are the four sections under
"Ready now (2026-12-01)" in `docs/agents/CODEX_QUEUE.md`; Claude does them in place of Codex, one commit each.
The coordinator reviews and merges.

Order: overtime box lines, lottery screen skip, opening roster polish, AI contract options.

Boundaries: only the files each prompt allows. Nothing under ratings or the player model; LeBron's trade exception
untouched; Stage 2 untouched.

## Resume state

- 1 of 4 committed (overtime). Next: lottery screen skip.

## 1. Overtime box-score lines (done)

**What changes for the player:** an overtime period now looks like five minutes of basketball. Players miss shots in
it, only players still in the game score, and the box score gains about 8 shots a team.

**What was wrong:** more than the made-every-shot rule. A team's ~10 overtime points were spread over the whole
roster, so most players got exactly 1 point: a made free throw. And the overtime pace count was half the real one, so
the box score then took misses back out.

**What changed (`sim.py`):** the points arrive as separate baskets and free throws, picked by tonight's scoring and
minutes; each make brings misses at the shooter's own rate tonight (pulled toward 45% on twos, 36% on threes, 78% on
free throws); a period counts 10 possessions instead of 5.

Same 300 seeded overtime games, per team per overtime period:

| | Before | After | Real, roughly |
|---|---|---|---|
| Shots | 1.4 | 8.3 | 8-9 |
| Threes tried | 0.0 | 2.8 | 3 |
| Free throws tried | 7.4 | 2.7 | 2-3 |
| Shooting / threes / free throws in overtime | 99% / 100% / 100% | 43% / 37% / 79% | 40-50 / 30-40 / 70-85% |

Whole box score of those games: shooting 49.4% before, 47.5% after (regulation games 48.5%); shots 88.8 before, 96.8
after (regulation 88.8); free throws made 24.7 before, 19.4 after (regulation 17.7).

**Same for the same seed:** the list of overtime games, every final score, every winner, all minutes. 200 non-overtime
games were identical in every number. **Different:** inside overtime games, which players scored the extra points,
attempts, shooting splits, rebounds and the possession count. Stats that follow from those player lines (season
averages and whatever reads them) can drift slightly later in a career. The task prompt expected per-player points to
stay as they were; that could not be kept (see the overnight questions file). Stage 2 does not use this code.
