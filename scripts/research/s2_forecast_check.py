#!/usr/bin/env python3
"""S2-READINESS: how well does the Four Factors forecast (four_factor_projection, built on today's engine's maths)
track what Stage 2 then plays?

For each season-start save of a multi-season run (phase_saves/season_NN_rollover.json), project every team's Four
Factors and compare with the regular season that followed in the run's game log: level, spread, correlation, and the
straight line that maps the forecast onto the season (slope and intercept per factor).

  PYTHONPATH=src .venv/bin/python scripts/research/s2_forecast_check.py output/s2r/base-stage2
"""
from __future__ import annotations

import gzip
import json
import statistics
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
KEYS = ("efg", "tov", "oreb", "ftr")


def season_factors(run: Path) -> dict[int, dict[str, dict[str, float]]]:
    """season start year -> team id -> offensive Four Factors from the game log (regular season)."""
    totals: dict[int, dict[str, dict[str, float]]] = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))
    with gzip.open(run / "games.jsonl.gz", "rt") as handle:
        for row in handle:
            game = json.loads(row)
            if game["kind"] != "regular":
                continue
            year = int(game["date"][:4]) - (0 if int(game["date"][5:7]) >= 9 else 1)
            ids = list(game["teams"])
            for team_id, other in ((ids[0], ids[1]), (ids[1], ids[0])):
                line, opp = game["teams"][team_id], game["teams"][other]
                t = totals[year][team_id]
                for key in ("fga", "fgm", "fg3m", "fta", "turnovers", "offensive_rebounds", "points", "possessions",
                            "defensive_rebounds"):
                    t[key] += float(line.get(key) or 0.0)
                    t["opp_" + key] += float(opp.get(key) or 0.0)
                t["opp_dreb"] += float(opp.get("defensive_rebounds") or 0.0)
    out: dict[int, dict[str, dict[str, float]]] = {}
    for year, teams in totals.items():
        out[year] = {team_id: {
            "efg": (t["fgm"] + .5 * t["fg3m"]) / t["fga"],
            "tov": t["turnovers"] / (t["fga"] + .44 * t["fta"] + t["turnovers"]),
            "oreb": t["offensive_rebounds"] / (t["offensive_rebounds"] + t["opp_dreb"]),
            "ftr": t["fta"] / t["fga"],
            "d_efg": (t["opp_fgm"] + .5 * t["opp_fg3m"]) / t["opp_fga"],
            "d_tov": t["opp_turnovers"] / (t["opp_fga"] + .44 * t["opp_fta"] + t["opp_turnovers"]),
            "d_oreb": t["opp_offensive_rebounds"] / (t["opp_offensive_rebounds"] + t["defensive_rebounds"]),
            "d_ftr": t["opp_fta"] / t["opp_fga"],
            "offensive_rating": 100 * t["points"] / t["possessions"],
            "defensive_rating": 100 * t["opp_points"] / t["opp_possessions"]} for team_id, t in teams.items()}
    return out


def main() -> None:
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.four_factor_projection import project_league_four_factors
    from nba_gm_data.save import canonical_with_save, load_save
    run = Path(sys.argv[1]).resolve()
    actual = season_factors(run)
    canonical = load_app_canonical(ROOT)
    pairs: dict[str, list[tuple[float, float]]] = defaultdict(list)
    for path in sorted((run / "phase_saves").glob("season_*_rollover.json")):
        save = load_save(path)
        year = int(str(save["state"]["current_date"])[:4])
        if year not in actual:
            continue
        projected = project_league_four_factors(canonical_with_save(canonical, save), save)
        for team_id, payload in projected.items():
            if team_id in actual[year]:
                for key in KEYS:
                    pairs[key].append((payload["fractions"]["offense"][key], actual[year][team_id][key]))
                    pairs["d_" + key].append((payload["fractions"]["defense"][key], actual[year][team_id]["d_" + key]))
                for key in ("offensive_rating", "defensive_rating"):
                    pairs[key].append((payload[key], actual[year][team_id][key]))
        print(f"{path.name}: season {year}, {len(projected)} teams projected")
    print("\nfactor  n   forecast mean / sd   Stage 2 mean / sd   corr   slope  intercept  miss before -> after mapping")
    for key in pairs:
        xs, ys = [p[0] for p in pairs[key]], [p[1] for p in pairs[key]]
        mx, my = statistics.mean(xs), statistics.mean(ys)
        sx, sy = statistics.pstdev(xs), statistics.pstdev(ys)
        corr = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / (len(xs) * sx * sy)
        slope = corr * sy / sx
        intercept = my - slope * mx
        before = statistics.mean(abs(x - y) for x, y in zip(xs, ys))
        after = statistics.mean(abs(intercept + slope * x - y) for x, y in zip(xs, ys))
        print(f"{key:17s} {len(xs):3d}   {mx:.4f} / {sx:.4f}     {my:.4f} / {sy:.4f}    {corr:.2f}   {slope:.3f}  {intercept:+.4f}"
              f"   {before:.4f} -> {after:.4f}")


if __name__ == "__main__":
    main()
