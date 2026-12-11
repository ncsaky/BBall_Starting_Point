#!/usr/bin/env python3
"""JUNE-RESIGN-PRICES: fit what real free agents outside the best 40 signed for, by standing, minutes and age.

The real deals: data/research/contract_structure_evidence.json, free-agent deals of the 2025 and 2026 summers (own-team
re-signings and new-team deals; minimum deals at the minimum; rookie-scale deals and extensions left out). Each real
player is ranked by the game's own on-court value in a fresh 2026 save (the yardstick of the star rules,
scripts/star_contract_measure.py), with last season's minutes a game and age from the evidence file. The fit: ordinary
least squares on the log of the first season's share of the cap,

    intercept + a ln(rank/100) + b m + c (age - 31, if older)/5 + d ln(rank/100) m,    m = (minutes - 25)/10

and the game's constants (contract_ai.RE_SIGNING_PRICE_FIT) beside it, a check fitted on one summer and tested on the
other, and the misses by rank band and minutes. Standard library only.

  PYTHONPATH=src .venv/bin/python scripts/research/fit_re_signing_price.py [--save output/star-contracts/fresh_seed7.json]

Without the save it makes one (a new league, Brooklyn, seed 7: the star-contracts yardstick) in a temporary folder.
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT / "scripts"))

from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical  # noqa: E402
from nba_gm_data.contract_ai import RE_SIGNING_PRICE_FIT  # noqa: E402
import star_contract_measure as measure  # noqa: E402

FIRST_SUMMER = 2025
MIN_RANK = 41
BANDS = ((41, 60), (61, 120), (121, 200), (201, 300), (301, 450), (451, 9999))


def real_rows(canonical: dict, fresh: dict) -> list[dict]:
    data = json.loads((ROOT / "data/research/contract_structure_evidence.json").read_text())
    rank, active = measure.ranks_for(canonical, fresh)
    players = {measure.norm(p["name"]): p for p in active["players"]}
    caps = data["cap_by_start_year"]
    rows = []
    for row in data["signings"]:
        cap = caps.get(str(row.get("salary_start_year")))
        if int(row["signing_year"]) < FIRST_SUMMER or not cap or row.get("contract_kind") in ("rookie_scale", "extension"):
            continue
        if row.get("annual_salaries"):
            first = float(row["annual_salaries"][0])
        elif row.get("total_reported") and row.get("years"):
            first = float(row["total_reported"]) / sum(1 + 0.08 * i for i in range(int(row["years"])))
        else:
            continue
        player = players.get(measure.norm(row["player"]))
        stats = row.get("prior_season_nba_stats") or {}
        if player is None or not rank.get(player["id"]) or rank[player["id"]] < MIN_RANK or not stats.get("season_age"):
            continue
        rows.append({"name": row["player"], "year": int(row["signing_year"]), "rank": rank[player["id"]],
                     "minutes": (stats.get("minutes") or 0) / max(1, stats.get("games") or 1),
                     "age": float(stats["season_age"]), "share": first / cap, "own_team": bool(row.get("explicit_resign"))})
    return rows


def features(row: dict) -> list[float]:
    lr, m = math.log(row["rank"] / 100), (row["minutes"] - 25) / 10
    return [1.0, lr, m, max(0.0, row["age"] - 31) / 5, lr * m]


def least_squares(rows: list[dict]) -> list[float]:
    x = [features(r) for r in rows]
    y = [math.log(r["share"]) for r in rows]
    k = len(x[0])
    m = [[sum(a[i] * a[j] for a in x) for j in range(k)] + [sum(a[i] * b for a, b in zip(x, y))] for i in range(k)]
    for col in range(k):   # Gauss-Jordan on the normal equations
        pivot = max(range(col, k), key=lambda r: abs(m[r][col]))
        m[col], m[pivot] = m[pivot], m[col]
        for r in range(k):
            if r != col:
                factor = m[r][col] / m[col][col]
                m[r] = [v - factor * w for v, w in zip(m[r], m[col])]
    return [m[i][k] / m[i][i] for i in range(k)]


def misses(rows: list[dict], beta: list[float] | tuple[float, ...]) -> list[float]:
    return [math.log(r["share"]) - sum(b * f for b, f in zip(beta, features(r))) for r in rows]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--save", default=str(measure.FRESH))
    args = parser.parse_args()
    canonical = load_app_canonical(ROOT)
    path = Path(args.save)
    if not path.exists():
        folder = tempfile.mkdtemp(prefix="re_signing_fit_")
        path = Path(dispatch_app_action("create_save", {"team": "BKN", "seed": 7, "save_name": "fit"}, root=ROOT,
                                        save_dir=Path(folder), canonical=canonical)["save_path"])
    rows = real_rows(canonical, json.loads(path.read_text()))
    beta = least_squares(rows)
    names = ("intercept", "ln(rank/100)", "(minutes-25)/10", "(age-31)+/5", "ln(rank/100) x (minutes-25)/10")
    print(f"{len(rows)} real free-agent deals, summers {FIRST_SUMMER}-{max(r['year'] for r in rows)}, ranks {MIN_RANK}+")
    for name, fitted, game in zip(names, beta, RE_SIGNING_PRICE_FIT):
        print(f"  {name:32s} fit {fitted:+.4f}   game {game:+.4f}")
    error = misses(rows, RE_SIGNING_PRICE_FIT)
    print(f"  typical miss (root mean square, log share) {math.sqrt(sum(e * e for e in error) / len(error)):.3f}")
    own = [e for r, e in zip(rows, error) if r["own_team"]]
    print(f"  own-team re-signings: median miss {statistics.median(own):+.2f} ({len(own)} deals)")
    years = sorted({r["year"] for r in rows})
    for train in years:
        for test in years:
            if test != train:
                held = misses([r for r in rows if r["year"] == test], least_squares([r for r in rows if r["year"] == train]))
                print(f"  fitted on {train}, tested on {test}: median miss {statistics.median(held):+.3f}")
    print("Median miss by rank band and by minutes (log share; 0 = the fit's median is right):")
    for lo, hi in BANDS:
        sel = [e for r, e in zip(rows, error) if lo <= r["rank"] <= hi]
        print(f"  ranks {lo}-{hi}: {statistics.median(sel):+.2f} ({len(sel)})")
    for lo, hi in ((0, 15), (15, 20), (20, 25), (25, 30), (30, 48)):
        sel = [e for r, e in zip(rows, error) if lo <= r["minutes"] < hi]
        print(f"  {lo}-{hi} minutes: {statistics.median(sel):+.2f} ({len(sel)})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
