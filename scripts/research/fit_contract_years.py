#!/usr/bin/env python3
"""FA-CONTRACT-YEARS: fit how many years real free agents signed for, by price (share of the cap), age and minimum deals.

The real deals: data/research/contract_structure_evidence.json, free-agent deals of the 2023-2026 summers (the 2023
agreement; own-team re-signings and new-team deals; rookie-scale deals and extensions left out). Each real player is
ranked by the game's own on-court value in a fresh 2026 save (the yardstick of the star rules and the June price fit,
scripts/star_contract_measure.py, scripts/research/fit_re_signing_price.py), with last season's minutes a game and age
from the evidence file. Length is counted 1, 2, 3 or 4+ years.

The fit: an ordered logit (proportional odds) on

    min       1 for a deal at the minimum salary
    lshare    ln(first-season share of the cap / 5%), 0 for a minimum deal
    old       (age - 30, if older) / 5
    young     (26 - age, if younger) / 5
    restricted  1 for a restricted free agent (his team sent a qualifying offer)

P(years <= k) = 1 / (1 + exp(-(cut_k - score))), score = the features times the weights. The game's constants
(contract_ai.CONTRACT_YEARS_FIT) are printed beside it, then the shares by rank band, price and age, real against the
fit's expected shares, a check fitted on 2023-2024 and tested on 2025-2026, and whether rank, minutes or own-team
re-signing add anything once price, age and restricted status are counted. Standard library only.

  PYTHONPATH=src .venv/bin/python scripts/research/fit_contract_years.py [--save output/star-contracts/fresh_seed7.json]
                                                                         [--json output/fa-years/real_years.json]

Without the save it makes one (a new league, Brooklyn, seed 7) in a temporary folder.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT / "scripts"))

from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical  # noqa: E402
import star_contract_measure as measure  # noqa: E402

FIRST_SUMMER = 2023
BANDS = ((1, 60), (61, 120), (121, 200), (201, 300), (301, 450), (451, 9999))
BASE = ("min", "lshare", "old", "young", "restricted")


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
        if not row.get("years"):
            continue
        if row.get("annual_salaries"):
            first = float(row["annual_salaries"][0])
        elif row.get("total_reported"):
            first = float(row["total_reported"]) / sum(1 + 0.08 * i for i in range(int(row["years"])))
        else:
            continue
        stats = row.get("prior_season_nba_stats") or {}
        if not stats.get("season_age"):
            continue
        player = players.get(measure.norm(row["player"]))
        rows.append({"name": row["player"], "year": int(row["signing_year"]), "rank": rank.get((player or {}).get("id")),
                     "minutes": (stats.get("minutes") or 0) / max(1, stats.get("games") or 1),
                     "age": float(stats["season_age"]), "share": first / cap, "years": int(row["years"]),
                     "minimum": row.get("contract_kind") == "minimum",
                     "restricted": row.get("free_agency_status") == "R",
                     "own_team": bool(row.get("explicit_resign"))})
    return rows


def feature(row: dict, name: str) -> float:
    if name == "min":
        return float(row["minimum"])
    if name == "lshare":
        return 0.0 if row["minimum"] else math.log(row["share"] / 0.05)
    if name == "old":
        return max(0.0, row["age"] - 30.0) / 5.0
    if name == "young":
        return max(0.0, 26.0 - row["age"]) / 5.0
    if name == "restricted":
        return float(row["restricted"])
    if name == "lrank":
        return math.log(min(row["rank"] or 600, 600) / 100.0)
    if name == "minutes":
        return (min(row["minutes"], 36.0) - 25.0) / 10.0
    if name == "own_team":
        return float(row["own_team"])
    raise KeyError(name)


def category(row: dict) -> int:
    return min(int(row["years"]), 4) - 1   # 0..3


def sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x)) if x >= 0 else math.exp(x) / (1.0 + math.exp(x))


def probabilities(score: float, cuts: list[float]) -> list[float]:
    cum = [sigmoid(c - score) for c in cuts] + [1.0]
    return [cum[0]] + [cum[i] - cum[i - 1] for i in range(1, 4)]


def log_likelihood(rows: list[dict], names: tuple[str, ...], params: list[float]) -> float:
    k = len(names)
    beta, raw = params[:k], params[k:]
    cuts = [raw[0], raw[0] + math.exp(raw[1]), raw[0] + math.exp(raw[1]) + math.exp(raw[2])]
    total = 0.0
    for r in rows:
        score = sum(b * feature(r, n) for b, n in zip(beta, names))
        total += math.log(max(1e-12, probabilities(score, cuts)[category(r)]))
    return total


def fit(rows: list[dict], names: tuple[str, ...]) -> tuple[list[float], list[float]]:
    """Maximum likelihood by Newton steps on numerical derivatives (a handful of parameters, a few hundred rows)."""
    params = [0.0] * len(names) + [-1.0, 0.0, 0.0]
    h = 1e-4
    for _ in range(60):
        n = len(params)
        base = log_likelihood(rows, names, params)
        grad, hess = [0.0] * n, [[0.0] * n for _ in range(n)]
        shifted = {}
        for i in range(n):
            for s in (1, -1):
                p = list(params); p[i] += s * h
                shifted[(i, s)] = log_likelihood(rows, names, p)
            grad[i] = (shifted[(i, 1)] - shifted[(i, -1)]) / (2 * h)
            hess[i][i] = (shifted[(i, 1)] - 2 * base + shifted[(i, -1)]) / (h * h)
        for i in range(n):
            for j in range(i + 1, n):
                p = list(params); p[i] += h; p[j] += h
                pp = log_likelihood(rows, names, p)
                hess[i][j] = hess[j][i] = (pp - shifted[(i, 1)] - shifted[(j, 1)] + base) / (h * h)
        step = solve([[-v for v in row] for row in hess], grad)
        scale = 1.0
        while scale > 1e-4:
            trial = [p + scale * s for p, s in zip(params, step)]
            if log_likelihood(rows, names, trial) >= base - 1e-9:
                break
            scale /= 2
        params = trial
        if max(abs(scale * s) for s in step) < 1e-7:
            break
    k = len(names)
    raw = params[k:]
    cuts = [raw[0], raw[0] + math.exp(raw[1]), raw[0] + math.exp(raw[1]) + math.exp(raw[2])]
    return params[:k], cuts


def solve(a: list[list[float]], b: list[float]) -> list[float]:
    k = len(b)
    m = [list(row) + [v] for row, v in zip(a, b)]
    for col in range(k):
        pivot = max(range(col, k), key=lambda r: abs(m[r][col]))
        m[col], m[pivot] = m[pivot], m[col]
        for r in range(k):
            if r != col:
                factor = m[r][col] / m[col][col]
                m[r] = [v - factor * w for v, w in zip(m[r], m[col])]
    return [m[i][k] / m[i][i] for i in range(k)]


def expected(rows: list[dict], names: tuple[str, ...], beta: list[float], cuts: list[float]) -> list[float]:
    out = [0.0] * 4
    for r in rows:
        score = sum(b * feature(r, n) for b, n in zip(beta, names))
        for i, p in enumerate(probabilities(score, cuts)):
            out[i] += p / len(rows)
    return out


def shares(rows: list[dict]) -> list[float]:
    return [sum(category(r) == i for r in rows) / len(rows) for i in range(4)]


def line(label: str, rows: list[dict], names, beta, cuts) -> str:
    if not rows:
        return f"  {label:26s} -"
    real = " ".join(f"{v * 100:3.0f}" for v in shares(rows))
    fit_ = " ".join(f"{v * 100:3.0f}" for v in expected(rows, names, beta, cuts))
    return f"  {label:26s} ({len(rows):3d})  real {real}   fit {fit_}"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--save", default=str(measure.FRESH))
    parser.add_argument("--json")
    args = parser.parse_args()
    canonical = load_app_canonical(ROOT)
    path = Path(args.save)
    if not path.exists():
        folder = tempfile.mkdtemp(prefix="contract_years_fit_")
        path = Path(dispatch_app_action("create_save", {"team": "BKN", "seed": 7, "save_name": "fit"}, root=ROOT,
                                        save_dir=Path(folder), canonical=canonical)["save_path"])
    rows = real_rows(canonical, json.loads(path.read_text()))
    if args.json:
        Path(args.json).write_text(json.dumps(rows, indent=1))
    print(f"{len(rows)} real free-agent deals, summers {FIRST_SUMMER}-{max(r['year'] for r in rows)} "
          f"({sum(r['minimum'] for r in rows)} at the minimum; {sum(r['rank'] is None for r in rows)} not in the 2026 league)")
    beta, cuts = fit(rows, BASE)
    ll = log_likelihood(rows, BASE, beta + [cuts[0], math.log(cuts[1] - cuts[0]), math.log(cuts[2] - cuts[1])])
    print("Fit (weights, then cut points 1|2, 2|3, 3|4+):")
    for name, value in zip(BASE, beta):
        print(f"  {name:8s} {value:+.3f}")
    print("  cuts    " + " ".join(f"{c:+.3f}" for c in cuts) + f"   log likelihood {ll:.1f}")
    try:
        from nba_gm_data.contract_ai import CONTRACT_YEARS_CUTS, CONTRACT_YEARS_FIT
        print("  game    " + " ".join(f"{v:+.3f}" for v in CONTRACT_YEARS_FIT) + "  cuts "
              + " ".join(f"{v:+.3f}" for v in CONTRACT_YEARS_CUTS))
    except ImportError:
        pass
    print("\nDoes anything else add to price and age? (log likelihood gain; 2 points is about one standard error)")
    for extra in ("lrank", "minutes", "own_team"):
        names = BASE + (extra,)
        sel = [r for r in rows if r["rank"] is not None] if extra == "lrank" else rows
        b0, c0 = fit(sel, BASE)
        b1, c1 = fit(sel, names)
        l0 = log_likelihood(sel, BASE, b0 + [c0[0], math.log(c0[1] - c0[0]), math.log(c0[2] - c0[1])])
        l1 = log_likelihood(sel, names, b1 + [c1[0], math.log(c1[1] - c1[0]), math.log(c1[2] - c1[1])])
        print(f"  + {extra:10s} weight {b1[-1]:+.3f}   gain {l1 - l0:+.1f}")
    train = [r for r in rows if r["year"] < 2025]
    test = [r for r in rows if r["year"] >= 2025]
    bt, ct = fit(train, BASE)
    print(f"\nFitted on 2023-2024 ({len(train)} deals), tested on 2025-2026 ({len(test)}):")
    print(line("2025-2026 all", test, BASE, bt, ct))
    print(line("2025-2026 new team", [r for r in test if not r["own_team"]], BASE, bt, ct))
    print("\nShares of 1 / 2 / 3 / 4+ years (percent), real against the fit's expected shares:")
    print(line("all", rows, BASE, beta, cuts))
    for label, sel in (("new team", [r for r in rows if not r["own_team"]]), ("own team", [r for r in rows if r["own_team"]]),
                       ("minimum", [r for r in rows if r["minimum"]]), ("not minimum", [r for r in rows if not r["minimum"]])):
        print(line(label, sel, beta=beta, cuts=cuts, names=BASE))
    print("By rank (fresh 2026 league):")
    for lo, hi in BANDS:
        sel = [r for r in rows if r["rank"] and lo <= r["rank"] <= hi]
        print(line(f"ranks {lo}-{hi}", sel, BASE, beta, cuts))
        print(line(f"  not minimum", [r for r in sel if not r["minimum"]], BASE, beta, cuts))
    print("New-team deals of the 2025 and 2026 summers, ranks 61-450 (the measuring target):")
    target = [r for r in rows if not r["own_team"] and r["year"] >= 2025 and r["rank"] and 61 <= r["rank"] <= 450]
    print(line("all", target, BASE, beta, cuts))
    print(line("not minimum", [r for r in target if not r["minimum"]], BASE, beta, cuts))
    print("By price (not minimum, share of the cap):")
    for lo, hi in ((0, .03), (.03, .05), (.05, .08), (.08, .12), (.12, .2), (.2, .3), (.3, 1)):
        print(line(f"{lo * 100:.0f}-{hi * 100:.0f}%", [r for r in rows if not r["minimum"] and lo <= r["share"] < hi],
                   BASE, beta, cuts))
    print("By age:")
    for lo, hi in ((0, 24), (24, 27), (27, 30), (30, 33), (33, 35), (35, 99)):
        sel = [r for r in rows if lo <= r["age"] < hi]
        print(line(f"age {lo}-{hi}", sel, BASE, beta, cuts))
        print(line(f"  not minimum", [r for r in sel if not r["minimum"]], BASE, beta, cuts))
    print("By last season's minutes (not minimum):")
    for lo, hi in ((0, 15), (15, 20), (20, 25), (25, 30), (30, 99)):
        print(line(f"{lo}-{hi} minutes", [r for r in rows if not r["minimum"] and lo <= r["minutes"] < hi], BASE, beta, cuts))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
