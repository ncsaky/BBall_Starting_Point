#!/usr/bin/env python3
"""How many general-manager jobs change a season under general_managers' review rules (no game simulated).

Each team's season gap against expectation is drawn from a normal spread (default 7.5 wins per 82, about what Stage 2
seasons show), with some carry-over from the season before. Starting tenures are the real ones. Models the summer
review (FIRING_CHANCES, retirements) and the in-season checks (December to April: the hot seat and the rare change
for other reasons). Prints changes per season, the in-season share, and the spread of tenures at exit, next to the
real figures when the research file is there (data/research/front_office_changes_2006_2026.csv).

  PYTHONPATH=src .venv/bin/python scripts/probe_gm_turnover.py --seasons 40 --runs 50
"""
from __future__ import annotations

import argparse
import csv
import random
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data import general_managers as gm  # noqa: E402

REAL_CSV = ROOT / "data/research/front_office_changes_2006_2026.csv"
# (month, share of the season played at that check)
CHECKS = (("12", 0.33), ("01", 0.5), ("02", 0.68), ("03", 0.84), ("04", 0.97))


def hot_level(gap_now: float, earlier: list[float], share: float) -> float:
    gap = share * gap_now + (1.0 - share) * (statistics.fmean(earlier[-2:]) if earlier else gap_now)
    if gap > gm.HOT_SEAT_GAP:
        return 0.0
    return max(0.3, min(1.0, (gm.HOT_SEAT_GAP - gap) / 8.0 + 0.3))


def run(seed: int, seasons: int, spread: float, carry: float, noise: float):
    rng = random.Random(seed)
    tenure = {abbrev: 2026 - (since or 2026 - gm.DEFAULT_TENURE + 1) + 1 for abbrev, (_, since) in gm.REAL_GMS.items()}
    history: dict[str, list[float]] = {abbrev: [] for abbrev in gm.REAL_GMS}
    titles: dict[str, list[int]] = {abbrev: [] for abbrev in gm.REAL_GMS}
    last_gap = {abbrev: 0.0 for abbrev in gm.REAL_GMS}
    per_season = []          # (summer changes, in-season changes)
    exits = []               # tenure in seasons started
    for year in range(seasons):
        champion = rng.choice(sorted(gm.REAL_GMS))
        summer = midseason = 0
        for abbrev in sorted(gm.REAL_GMS):
            gap = carry * last_gap[abbrev] + rng.gauss(0.0, spread)
            last_gap[abbrev] = gap
            # In season: monthly checks on the gap so far (the final gap plus noise that shrinks as games are played).
            fired_now = False
            if tenure[abbrev] >= 2:
                for month, share in CHECKS:
                    so_far = gap + rng.gauss(0.0, noise * (1.0 - share) ** 0.5)
                    level = hot_level(so_far, history[abbrev], share)
                    calm = so_far <= gm.MIDSEASON_ANY_MAX_GAP
                    chance = gm.MIDSEASON_MONTH_WEIGHT[month] * ((gm.MIDSEASON_ANY_CHANCE if calm else 0.0)
                                                                 + gm.MIDSEASON_HOT_CHANCE * level)
                    if rng.random() < chance:
                        fired_now = True
                        break
            if fired_now:
                midseason += 1
                exits.append(tenure[abbrev])
                tenure[abbrev], history[abbrev], titles[abbrev] = 1, [], []   # the interim's first season is this one
                history[abbrev].append(gap)
                tenure[abbrev] += 1
                continue
            history[abbrev].append(gap)
            if abbrev == champion:
                titles[abbrev].append(year)
            earlier = history[abbrev][-3:-1]
            blended = 0.5 * gap + 0.5 * statistics.fmean(earlier) if earlier else gap
            since_title = (year - titles[abbrev][-1]) if titles[abbrev] else None
            second = len(history[abbrev]) >= 2 and history[abbrev][-2] < -5 and gap < -3
            chance = gm.firing_chance(blended, seasons=tenure[abbrev], titles_here=len(titles[abbrev]),
                                      since_title=since_title, second_poor=second)
            if rng.random() < chance or rng.random() < gm.retire_chance(tenure[abbrev]):
                summer += 1
                exits.append(tenure[abbrev])
                tenure[abbrev], history[abbrev], titles[abbrev] = 1, [], []
            else:
                tenure[abbrev] += 1
        per_season.append((summer, midseason))
    return per_season, exits, list(tenure.values())


def buckets(values: list[int]) -> dict[str, float]:
    n = max(1, len(values))
    return {"1": sum(v <= 1 for v in values) / n, "2-3": sum(2 <= v <= 3 for v in values) / n,
            "4-6": sum(4 <= v <= 6 for v in values) / n, "7-9": sum(7 <= v <= 9 for v in values) / n,
            "10+": sum(v >= 10 for v in values) / n}


def describe(name: str, per_season: list[int], in_season: list[int], exits: list[int]) -> None:
    total = sum(per_season)
    q = statistics.quantiles(exits, n=4) if len(exits) >= 4 else [0, 0, 0]
    print(f"{name}: {statistics.fmean(per_season):.2f} changes a season (median {statistics.median(per_season):.0f}, "
          f"range {min(per_season)}-{max(per_season)}); in season {statistics.fmean(in_season):.2f} a season "
          f"({sum(in_season) / max(1, total):.0%} of changes)")
    b = buckets(exits)
    print(f"  tenure at exit: median {statistics.median(exits):.1f}, mean {statistics.fmean(exits):.1f}, "
          f"quartiles {q[0]:.0f}-{q[2]:.0f}; " + ", ".join(f"{k}: {v:.0%}" for k, v in b.items()))


def real_tenure(row: dict) -> int | None:
    """Seasons started in the job, from the dates: a hire from April on starts the next season; a departure before
    November leaves the season about to start unstarted."""
    try:
        sy, sm = (int(x) for x in (row["start_date"].split("-") + ["06"])[:2])
        ey, em = (int(x) for x in (row["end_date"].split("-") + ["06"])[:2])
    except ValueError:
        return None
    return (ey if em >= 11 else ey - 1) - (sy - 1 if sm <= 3 else sy) + 1


def real() -> None:
    if not REAL_CSV.exists():
        print("(no research file yet)")
        return
    rows = [r for r in csv.DictReader(REAL_CSV.open()) if not r["notes"].startswith("[NOT COUNTED]")]
    by_season: dict[str, list[dict]] = {}
    for row in rows:
        by_season.setdefault(row["season"], []).append(row)
    full = sorted(s for s in by_season if "2006-07" <= s <= "2024-25")
    per = [len(by_season[s]) for s in full]
    ins = [sum(r["timing"].strip().lower() in {"regular season", "regular_season", "playoffs"} for r in by_season[s]) for s in full]
    exits = [t for t in (real_tenure(row) for row in rows) if t is not None]
    describe(f"real ({full[0]} to {full[-1]})", per, ins, exits)


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--seasons", type=int, default=40)
    p.add_argument("--runs", type=int, default=50)
    p.add_argument("--spread", type=float, default=7.5)
    p.add_argument("--carry", type=float, default=0.4)
    p.add_argument("--burn", type=int, default=5, help="seasons left out of the per-season counts (0: from today's league)")
    p.add_argument("--noise", type=float, default=8.0, help="spread of the gap so far against the final gap, early on")
    args = p.parse_args()
    per, ins, exits, current = [], [], [], []
    for k in range(args.runs):
        seasons, out, now = run(k, args.seasons, args.spread, args.carry, args.noise)
        per += [a + b for a, b in seasons[args.burn:]]   # by default after the starting tenures settle
        ins += [b for _, b in seasons[args.burn:]]
        exits += out
        current += now
    describe("sim (offline model)", per, ins, exits)
    b = buckets(current)
    print(f"  tenure of those in a job at the end: median {statistics.median(current):.0f}; "
          + ", ".join(f"{k}: {v:.0%}" for k, v in b.items()))
    real()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
