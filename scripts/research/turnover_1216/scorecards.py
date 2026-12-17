"""Passing-turnover 1216: the two scorecards and the speed check, run against whichever `nba_gm_data` is on PYTHONPATH.

Run the same command twice, once with PYTHONPATH pointing at the unchanged production checkout's src/ and once at this
branch's src/, with the same seeds; the games are then paired (same schedule, same seeds, same real minutes).

    PYTHONPATH=<src> .venv/bin/python scripts/research/turnover_1216/scorecards.py league --label base --seed 1
    PYTHONPATH=<src> .venv/bin/python scripts/research/turnover_1216/scorecards.py odds   --label base --seed 1 --runs 20
    PYTHONPATH=<src> .venv/bin/python scripts/research/turnover_1216/scorecards.py speed  --label base

league: replayed 2025-26 games at their real minutes; the real-stat calibration report plus per-player turnovers,
        assists and points per 36 against the real season. odds: validate_season_probabilities (betting-odds test).
speed: processor seconds for 200 coached games.
Writes output/turnover-1216/score_<what>_<label>_seed<N>.json.
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "output/turnover-1216"


def context(root):
    from nba_gm_data.sim import build_sim_indices, load_sim_context
    c = load_sim_context(root)
    c["indices"] = build_sim_indices(c)
    return c


def regular_games(c, games):
    sched = sorted((g for g in c["schedule"] if str(g.get("phase", "regular")) in ("regular", "None", "")),
                   key=lambda g: str(g.get("externalGameId")))
    return [str(g["externalGameId"]) for g in sched[::max(1, len(sched) // games)][:games]]


def league(label, games, seed):
    from nba_gm_data.calibration_targets import aggregate_from_results, compare, format_report, load_targets
    from nba_gm_data.schema import to_plain
    from nba_gm_data.sim import sim_game_with_context
    targets = load_targets(str(ROOT / "data/calibration/nba_2025_26_targets.json"))
    c = context(ROOT)
    ids = regular_games(c, games)
    t0 = time.time()
    results = [to_plain(sim_game_with_context(c, gid, mode="replay-real-minutes", seed=seed, engine="stage2")) for gid in ids]
    agg = aggregate_from_results(results)
    report = compare(agg["league_totals"], agg["player_lines"], targets, min_sim_games=3, sim_texture=agg["texture"])
    tot = {k: 0.0 for k in ("pts", "fga", "fgm", "fg3a", "fg3m", "fta", "ftm", "tov", "ast", "reb", "stl")}
    players: dict = {}
    for r in results:
        for ln in r["player_lines"]:
            for k, src in (("pts", "points"), ("fga", "fga"), ("fgm", "fgm"), ("fg3a", "fg3a"), ("fg3m", "fg3m"),
                           ("fta", "fta"), ("ftm", "ftm"), ("tov", "turnovers"), ("ast", "assists"),
                           ("reb", "rebounds"), ("stl", "steals")):
                tot[k] += float(ln.get(src) or 0)
            p = players.setdefault(ln["player_id"], {"name": ln["player_name"], "min": 0.0, "pts": 0.0, "tov": 0.0,
                                                    "ast": 0.0, "fga": 0.0})
            p["min"] += float(ln["minutes"])
            p["pts"] += float(ln["points"])
            p["tov"] += float(ln["turnovers"])
            p["ast"] += float(ln.get("assists") or 0)
            p["fga"] += float(ln["fga"])
    import nba_gm_data
    out = {"label": label, "seed": seed, "src": str(Path(nba_gm_data.__file__).parent), "games": len(results), "seconds": round(time.time() - t0, 1),
           "totals": tot, "report": format_report(report), "players": players}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"score_league_{label}_seed{seed}.json").write_text(json.dumps(out, indent=1))
    print(f"{label} seed {seed}: {len(results)} games in {out['seconds']}s; points/team-game "
          f"{tot['pts'] / (2 * len(results)):.2f}, turnovers {tot['tov'] / (2 * len(results)):.2f}, "
          f"assists {tot['ast'] / (2 * len(results)):.2f}")


def odds(label, runs, seed):
    from nba_gm_data.sim import validate_season_probabilities
    t0 = time.time()
    summary = validate_season_probabilities(ROOT, runs=runs, seed=seed, engine="stage2")["summary"]
    summary.pop("probability_buckets", None)
    summary["seconds"] = round(time.time() - t0, 1)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"score_odds_{label}_seed{seed}.json").write_text(json.dumps({"label": label, "runs": runs, "seed": seed,
                                                                          "summary": summary}, indent=1))
    print(label, seed, json.dumps(summary))


def speed(label):
    from nba_gm_data.sim import sim_game_with_context
    c = context(ROOT)
    ids = regular_games(c, 1230)[::6][:200]
    for gid in ids:   # warm the card and context caches
        sim_game_with_context(c, gid, mode="replay-real-minutes", seed=1, engine="stage2")
    t0 = time.process_time()
    for gid in ids:
        sim_game_with_context(c, gid, mode="replay-real-minutes", seed=1, engine="stage2")
    cpu = time.process_time() - t0
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"score_speed_{label}.json"
    runs = json.loads(path.read_text()) if path.exists() else []
    runs.append(cpu)
    path.write_text(json.dumps(runs))
    print(label, round(cpu, 3), "median so far", round(statistics.median(runs), 3))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["league", "odds", "speed"])
    ap.add_argument("--label", required=True)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--games", type=int, default=1230)
    ap.add_argument("--runs", type=int, default=20)
    a = ap.parse_args()
    if a.what == "league":
        league(a.label, a.games, a.seed)
    elif a.what == "odds":
        odds(a.label, a.runs, a.seed)
    else:
        speed(a.label)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
