#!/usr/bin/env python3
"""S2-MEMORY-FORECAST: how well the season win forecast matches what Stage 2 teams win, and the fit behind Stage 2's own.

Two kinds of input, any mix:

* ``--save``: a finished hands-off run's final save. It keeps every season's opening-night forecast
  (``staff_preseason_expectations``, the share of games expected) and every season's records (``season_history``).
  The roster strength behind each forecast is read back from the share (the first engine's mapping is linear apart
  from its 16- and 64-win limits; limited rows are left out of the fit).
* ``--features``: ``forecast_features.jsonl`` from ``memory_census.py`` (opening-night strength, Four Factors net
  rating, minutes-weighted rating) with the season's final records.

Prints, per input set and for every model: the average miss in wins and the share of teams within 5 wins, fitted on
one seed and scored on the other (so the score is not the fit's own data). The user's hands-off team is left out.

  python3 scripts/research/s2_win_forecast_fit.py --save output/s2-ten-1201a/saves/s2ms_stage2.json \
      --save output/s2-ten-1201b/saves/s2ms_stage2.json
"""
from __future__ import annotations

import argparse
import json
import statistics as st
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))

FIRST_ENGINE_WINS_PER_POINT = 2.8   # staff_lifecycle.WINS_PER_STRENGTH_POINT before this task


def previous_label(season: str) -> str:
    year = int(season[:4]) - 1
    return f"{year}-{str(year + 1)[2:]}"


def real_previous() -> dict[str, float]:
    from nba_gm_data.season_slides import real_season_summary
    out = {}
    for abbrev, record in (real_season_summary().get("teams") or {}).items():
        games = int(record["wins"]) + int(record["losses"])
        out[f"team_{abbrev.lower()}"] = 82.0 * int(record["wins"]) / games
    return out


def per82(record: dict) -> float | None:
    games = int(record.get("wins") or 0) + int(record.get("losses") or 0)
    return 82.0 * int(record["wins"]) / games if games else None


def rows_from_save(path: Path, tag: str, skip: set[str]) -> list[dict]:
    save = json.loads(path.read_text())
    expected = save.get("staff_preseason_expectations") or {}
    records = {h["season"]: h["team_records"] for h in save.get("season_history") or []}
    real = real_previous()
    rows = []
    for season, teams in records.items():
        for team_id, record in teams.items():
            if team_id in skip or team_id not in (expected.get(season) or {}):
                continue
            share = float(expected[season][team_id])
            prev = (records.get(previous_label(season)) or {}).get(team_id)
            previous = per82(prev) if prev else (real.get(team_id) if season == "2026-27" else None)
            rows.append({"seed": tag, "season": season, "team": team_id, "actual": per82(record),
                         "forecast": 82 * share, "limited": share in (0.2, 0.78),
                         # league-relative strength in points, read back from the first engine's mapping
                         "strength": (share - 0.5) * 82 / FIRST_ENGINE_WINS_PER_POINT,
                         "previous": previous})
    return rows


def rows_from_features(path: Path, tag: str, skip: set[str]) -> list[dict]:
    features, records = {}, {}
    for line in path.read_text().splitlines():
        row = json.loads(line)
        if "records" in row:
            records[row["season"]] = row["records"]
        elif "teams" in row:
            features[row["season"]] = row["teams"]
    real = real_previous()
    rows = []
    for season, teams in features.items():
        if season not in records:
            continue
        ceilings = [t["ceiling"] for t in teams.values()]
        mean_ceiling = sum(ceilings) / len(ceilings)
        nets = [t["net"] for t in teams.values() if t.get("net") is not None]
        mean_net = sum(nets) / len(nets) if nets else 0.0
        overall = [t["minutes_overall"] for t in teams.values()]
        mean_overall = sum(overall) / len(overall)
        for team_id, team in teams.items():
            if team_id in skip or team_id not in records[season]:
                continue
            prev = (records.get(previous_label(season)) or {}).get(team_id)
            previous = per82(prev) if prev else (real.get(team_id) if season == "2026-27" else None)
            share = team.get("expected_pct")
            rows.append({"seed": tag, "season": season, "team": team_id, "actual": per82(records[season][team_id]),
                         "forecast": 82 * float(share) if share is not None else None, "limited": False,
                         "strength": team["ceiling"] - mean_ceiling,
                         "net": (team["net"] - mean_net) if team.get("net") is not None else None,
                         "overall": team["minutes_overall"] - mean_overall, "previous": previous})
    return rows


def solve(xs: list[list[float]], ys: list[float]) -> list[float]:
    """Least squares through the origin (every input is already centred on the league)."""
    n = len(xs[0])
    a = [[sum(x[i] * x[j] for x in xs) for j in range(n)] + [sum(x[i] * y for x, y in zip(xs, ys))] for i in range(n)]
    for i in range(n):
        pivot = a[i][i]
        a[i] = [v / pivot for v in a[i]]
        for k in range(n):
            if k != i:
                factor = a[k][i]
                a[k] = [vk - factor * vi for vk, vi in zip(a[k], a[i])]
    return [a[i][n] for i in range(n)]


def score(predicted: list[float], actual: list[float]) -> str:
    misses = [abs(p - a) for p, a in zip(predicted, actual)]
    return (f"miss {st.mean(misses):.2f} wins, within 5: {100 * sum(m <= 5 for m in misses) / len(misses):.0f}%, "
            f"spread {st.pstdev(predicted):.1f} (actual {st.pstdev(actual):.1f})")


def model_inputs(row: dict, names: tuple[str, ...]) -> list[float] | None:
    out = []
    for name in names:
        value = row.get(name)
        if value is None:
            return None
        out.append(value - 41.0 if name == "previous" else value)
    return out


def report(rows: list[dict], models: list[tuple[str, ...]], title: str) -> None:
    print(f"\n== {title}: {len(rows)} team-seasons, seeds {sorted({r['seed'] for r in rows})}")
    usable = [r for r in rows if r.get("forecast") is not None]
    print("  today's forecast:", score([r["forecast"] for r in usable], [r["actual"] for r in usable]))
    seeds = sorted({r["seed"] for r in rows})
    for names in models:
        fit_rows = [r for r in rows if not r["limited"] and model_inputs(r, names) is not None]
        if not fit_rows:
            continue
        weights = solve([model_inputs(r, names) for r in fit_rows], [r["actual"] - 41 for r in fit_rows])
        print(f"  {' + '.join(names):32s} all-seed fit {[round(w, 3) for w in weights]}")
        for test in seeds:
            train = [r for r in fit_rows if r["seed"] != test]
            held = [r for r in rows if r["seed"] == test and model_inputs(r, names) is not None]
            if not train or not held:
                continue
            w = solve([model_inputs(r, names) for r in train], [r["actual"] - 41 for r in train])
            predicted = [41 + sum(wi * xi for wi, xi in zip(w, model_inputs(r, names))) for r in held]
            print(f"      fit without seed {test}, scored on it: {score(predicted, [r['actual'] for r in held])}"
                  f"  (today's forecast on it: "
                  f"{score([r['forecast'] for r in held if r.get('forecast') is not None], [r['actual'] for r in held if r.get('forecast') is not None])})")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--save", action="append", default=[])
    parser.add_argument("--features", action="append", default=[])
    parser.add_argument("--skip-team", action="append", default=["team_bkn"])
    args = parser.parse_args()
    skip = set(args.skip_team)
    if args.save:
        rows = [row for i, path in enumerate(args.save) for row in rows_from_save(Path(path), "ab"[i % 2] + str(i), skip)]
        report(rows, [("strength",), ("strength", "previous")], "final saves")
    if args.features:
        rows = [row for i, path in enumerate(args.features) for row in rows_from_features(Path(path), f"f{i}", skip)]
        report(rows, [("strength",), ("strength", "previous"), ("net",), ("strength", "net"),
                      ("strength", "net", "previous"), ("overall",), ("strength", "overall", "previous")],
               "opening-night inputs")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
