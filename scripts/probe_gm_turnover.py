#!/usr/bin/env python3
"""How many general-manager jobs change a season under general_managers.FIRING_CHANCES (no game simulated).

Each team's season gap against expectation is drawn from a normal spread (default 7.5 wins per 82, about what Stage 2
seasons show), with some carry-over from the season before. Starting tenures are the real ones. Prints changes per
season, the share of firings by gap, and the tenure of departing general managers.

  PYTHONPATH=src .venv/bin/python scripts/probe_gm_turnover.py --seasons 40 --runs 50
"""
from __future__ import annotations

import argparse
import random
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from nba_gm_data.general_managers import REAL_GMS, DEFAULT_TENURE, firing_chance, retire_chance  # noqa: E402


def run(seed: int, seasons: int, spread: float, carry: float) -> tuple[list[int], list[int]]:
    rng = random.Random(seed)
    tenure = {abbrev: 2026 - (since or 2026 - DEFAULT_TENURE + 1) + 1 for abbrev, (_, since) in REAL_GMS.items()}
    history: dict[str, list[float]] = {abbrev: [] for abbrev in REAL_GMS}
    titles: dict[str, list[int]] = {abbrev: [] for abbrev in REAL_GMS}
    last_gap = {abbrev: 0.0 for abbrev in REAL_GMS}
    changes, exits = [], []
    for year in range(seasons):
        champion = rng.choice(sorted(REAL_GMS))
        count = 0
        for abbrev in sorted(REAL_GMS):
            gap = carry * last_gap[abbrev] + rng.gauss(0.0, spread)
            last_gap[abbrev] = gap
            history[abbrev].append(gap)
            if abbrev == champion:
                titles[abbrev].append(year)
            earlier = history[abbrev][-3:-1]
            blended = 0.5 * gap + 0.5 * statistics.fmean(earlier) if earlier else gap
            since_title = (year - titles[abbrev][-1]) if titles[abbrev] else None
            second = len(history[abbrev]) >= 2 and history[abbrev][-2] < -5 and gap < -3
            chance = firing_chance(blended, seasons=tenure[abbrev], titles_here=len(titles[abbrev]),
                                   since_title=since_title, second_poor=second)
            if rng.random() < chance or rng.random() < retire_chance(tenure[abbrev]):
                count += 1
                exits.append(tenure[abbrev])
                tenure[abbrev], history[abbrev], titles[abbrev] = 1, [], []
            else:
                tenure[abbrev] += 1
        changes.append(count)
    return changes, exits


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--seasons", type=int, default=40)
    p.add_argument("--runs", type=int, default=50)
    p.add_argument("--spread", type=float, default=7.5)
    p.add_argument("--carry", type=float, default=0.4)
    args = p.parse_args()
    all_changes, all_exits = [], []
    for k in range(args.runs):
        changes, exits = run(k, args.seasons, args.spread, args.carry)
        all_changes += changes[5:]          # after the starting tenures settle
        all_exits += exits
    print(f"jobs changing per season: mean {statistics.fmean(all_changes):.2f}, "
          f"10th-90th {sorted(all_changes)[len(all_changes)//10]}-{sorted(all_changes)[9*len(all_changes)//10]}")
    print(f"tenure at exit: median {statistics.median(all_exits)}, mean {statistics.fmean(all_exits):.1f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
