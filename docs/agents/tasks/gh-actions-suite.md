# Full test suite on GitHub Actions

Progress: 6/6 - done, at review

**TL;DR.** Commit, then run `.venv/bin/python scripts/gh_suite.py run`. About 10 minutes later it prints the result of the
whole suite (3,179 Python tests plus the 75 browser test files) and exits non-zero on a failure. It needs only
`git push`: no GitHub login, no GitHub tools. A run uses about 60-70 of the free runner-minutes.

## How it works

1. `gh_suite.py run` pushes your last commit to a branch `ci/<name>` (name = your branch's name unless you pass `--name`).
   If that commit has no copy of the workflow, or an older one, it adds `.github/workflows/suite.yml` and
   `scripts/ci_collect.py` on top as one extra "wrapper" commit, so any branch can be tested.
2. `.github/workflows/suite.yml` starts on every push to a `ci/**` branch: 8 Linux machines each run one share of
   `run_tests_parallel.py --all --shard i/8 --workers 2`, a 9th runs the browser tests, and a last job gathers
   every machine's result.
3. That last job pushes two small files (`results.md`, `results.json`) and the per-test-file times
   (`module_seconds.json`) to the branch `ci-results/<name>`, with the workflow's own token.
4. `gh_suite.py` checks `git fetch origin ci-results/<name>` every 30 seconds, prints `results.md` (pass or fail, counts,
   skipped tests by reason, and each failing test's name and traceback) and saves it in `output/gh-suite/<name>.md`.

Only commits are tested. Uncommitted changes are not sent (the script refuses to run with any, unless `--allow-dirty`).
A new push to the same `ci/<name>` cancels the run still going there. A branch named `ci/smoke...` runs a 30-second
wiring check instead of the whole suite (two tiny test files).

Other commands: `run --no-wait` then `wait --name <name> --sha <printed commit>`; `run --rev origin/main --name main`;
`clean` (deletes `ci/` and `ci-results/` branches older than a day; `clean --all` deletes every one).

## Numbers (2026-12-01, run on this branch = main plus the fixes below)

| Run | Shards | Wall-clock | Runner-minutes billed | Result |
|---|---|---|---|---|
| `main-full` (origin/main `2f5f046b`, first try) | 12 | 17.9 min | 73 | 3,179 ran; 2 packaging tests + 1 browser file failed (needed the git-ignored start-screen film) |
| `suite-2` (those fixed) | 12 | 16.7 min | 78 | 3,179 ran, 0 failures |
| `suite-3` (shard times from suite-2) | 8 | 11.9 min | 67 | 3,179 ran, 0 failures |
| `suite-4` (shard times from suite-3) | 8 | **9.6 min** | **61** | 3,179 ran, 0 failures; 75 browser files, 0 failed |

3,179 Python tests ran, the same count as the latest local full run (0 failures there as well). One machine on one
worker needs 1.5 to 2 hours, so a full run is about ten times faster.

**Minutes.** Linux minutes count 1 for 1; every job rounds up to a whole minute. A full run is about 61-70
runner-minutes. The free plan gives 2,000 minutes a month (about 30 full runs) and GitHub Pro 3,000 (about 45). The
smoke check costs about 13. Unused minutes do not carry over; the counter is under GitHub > Settings > Billing.
Already used this session while building this: about 290 minutes.

**Why 8 shards, not 12.** With 12 shards some machines waited for a free slot (the account seems to run about 9-10
jobs at once), so the run got longer and used more minutes. 8 machines plus the browser job all start together.

**Keeping the shares even.** The shares are cut from `tests/module_seconds.json` (also used by the Azure `--shard` runs).
I replaced it with times measured on the Actions machines (the old snapshot lacked 45 newer test files, which were
all treated as average). After a long new test file or a big change, refresh it: run `gh_suite.py run`, then copy
`output/gh-suite/<name>-module_seconds.json` over `tests/module_seconds.json`. The shards finish between 5 and 10
minutes today; the slowest machine decides the wall-clock.

## Tests that need git-ignored files

Found on the first run. Everything the suite needs besides the files below is in git (the checkout is about 640 MB;
it takes seconds).

- **Fixed (3 tests):** `tests/test_windows_packaging.py` (two tests) and `tests/startup_video.test.cjs` insisted on the
  git-ignored start-screen film (`front-office.mp4`) because a fresh clone has a `.git` folder, which they took to
  mean "the main checkout". `tests/local_fixtures.py` (`MAIN_CHECKOUT`) and the browser test now treat a
  GitHub Actions run (`GITHUB_ACTIONS=true`) as a copy: they skip that one requirement and still check the rest.
- **86 tests skip** on Actions, all through the existing "local-only file not in this checkout" guards or older
  "needs review" and "retired experimental engine" skips (the reasons with counts are printed in every `results.md`).
  The local-only ones need experiment references in `output/` (the action-choice reference, the settlement inputs, the
  pilot response calibration and the screen-navigation references), the workbench Boston save, the Basketball Index
  fan-spo CSV and shot-chart data, Barttorvik tables, and the injury evidence files. Those stay local: the `output/`
  files are large or git-ignored by design, and the Basketball Index captures must never be pushed. Run those tests
  locally when you touch what they guard (`--match` on their module).

Nothing git-ignored was pushed.

## Files

- `.github/workflows/suite.yml`: the workflow (to change the number of shards, change `SHARDS` and the `shard:` list
  together).
- `scripts/ci_collect.py`: reads each machine's logs, writes its result, and builds the final report (also reads this
  run's job times from the Actions API with the workflow's own token, for the minutes count).
- `scripts/gh_suite.py`: the local command.
- `scripts/run_tests_parallel.py`: one line added, so each machine reports its skipped tests' reasons.
- `tests/local_fixtures.py`, `tests/startup_video.test.cjs`, `tests/module_seconds.json`, `AGENTS.md`.

## Limits

- A run that never starts leaves no results; `gh_suite.py` says so after 15 minutes of waiting (then check
  Actions or billing on GitHub).
- If a machine runs out of memory the report names it as a crashed worker with the end of its log (standard runners have 7 GB;
  none crashed in four runs).
- Tests that read the real clock or machine speed (for example speed-floor tests) can differ on Actions' two-core
  machines; none failed in the last three runs.
- Python is 3.14 on the runners, the same as the local `.venv`; Node 22 for the browser tests (local Node is 25).
