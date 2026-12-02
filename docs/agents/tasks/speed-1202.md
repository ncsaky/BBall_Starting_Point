# SPEED-1202: a month of Stage 2 simming in 10-20 seconds

Progress: 4/7 - cutting costs (identical results); waiting on the season-three saves from Azure

Owner: Claude (side session started by the coordinator, branch `claude/determined-diffie-5200a9`, worktree
`quirky-gates-160c4e`). Requested 2026-12-02 (user's most important UX item).

## Objective

A month simmed from the GUI (its own advance action, AI front offices included) should take about 10-20 s on the
laptop in season one and not much more later. Today on Stage 2: about 33 s (season one) and 60 s (season three) on the
laptop, 50 s / 95 s on Azure (`s2-memory-forecast.md`).

## Boundaries

Engine, save, caches and AI front-office hot paths as needed (speed only), Stage 2 game preparation (speed only),
tests, probe scripts, this file, one board row. Results identical wherever possible; any result change called out with
before/after scorecards. No rating changes. Never touch the user's playtest server (port 8770) or its saves.

## Steps (M = 7)

1. Read rules, board, earlier speed notes
2. Timing harness: GUI month click, cold and warm, stopwatch breakdown
3. Measure season one and three
4. Cut biggest costs (identical results first)
5. Find and fix later-season growth
6. Re-measure; scorecards if any result changes
7. Focused tests, commit, GitHub full suite, report

## Resume state

- Azure job `speed1202-seasons` makes two Stage 2 seasons (seed 20261126, BKN) for season-three start saves:
  `output/speed1202/run/phase_saves/` (worktree output, git-ignored).
- Harness `scripts/speed_month_probe.py` (prepare / time / compare). Laptop season one, Nov 1 + 31 days, BKN seed
  20261126, base 4aba5a7f: cold 42.5 s, warm 31.9 s (three clicks: rookie-option stop Nov 2, a starter-injury stop
  Nov 18). Warm parts: whole-league AI valuations 9.3 s (17 builds), trade searches 5.0, games 3.6, minutes/roles 2.4,
  dashboard 2.3, rebuilds 1.7, live cards 1.6.
- Exact changes so far: process-wide attribute-summary memo (+season, wingspan in key); analysts' table path cached;
  contract pricing uses the vector without court zones; valuation features once per build; live-card identities
  once a week. Warm 31.9 -> 29.8 s after the first (laptop got busy after that; comparisons moved to Azure).
- Azure compare: `output/speed1202/azure_compare.sh <out> s1 [s3]` (base code frozen in output/speed1202/base).
