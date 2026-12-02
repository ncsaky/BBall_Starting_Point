#!/usr/bin/env python3
"""TEAM-STRENGTH-1202: Stage 2 games for fitting and checking a team-strength estimate.

Plays every 2025-26 regular-season game with Stage 2, --runs times each, in two modes:

* ``replay-real-minutes``: the real minutes of that night (who played, and how long), the game's ratings.
* ``sandbox-sim``: the game's own rotations on its opening 2026-27 rosters, over the same schedule.

Writes one row per game and run: mode, seed, game id, home and away team, score, possessions and each player's minutes
(player id -> minutes). The fit (team_strength_fit.py) regresses the margin on the minutes-weighted player values.

  PYTHONPATH=src .venv/bin/python scripts/research/team_strength_s2_games.py --runs 6 --out output/ts-games.jsonl.gz
"""
from __future__ import annotations

import argparse
import gzip
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--runs", type=int, default=6)
    parser.add_argument("--seed", type=int, default=5001)
    parser.add_argument("--modes", default="replay-real-minutes,sandbox-sim")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    from nba_gm_data.schema import to_plain
    from nba_gm_data.sim import load_sim_context, sim_game_with_context, validation_game_ids
    context = load_sim_context(ROOT)
    ids = validation_game_ids(context, through_date=None, playoffs=False)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    with gzip.open(out, "wt", encoding="utf-8") as handle:
        for mode in args.modes.split(","):
            for seed in range(args.seed, args.seed + args.runs):
                for gid in ids:
                    r = to_plain(sim_game_with_context(context, gid, mode=mode, seed=seed, engine="stage2"))
                    minutes: dict[str, dict[str, float]] = {}
                    for line in r["player_lines"]:
                        if float(line.get("minutes") or 0) > 0:
                            minutes.setdefault(line["team_id"], {})[line["player_id"]] = round(float(line["minutes"]), 2)
                    handle.write(json.dumps({"mode": mode, "seed": seed, "game_id": str(gid),
                                             "home": r["home_team_id"], "away": r["away_team_id"],
                                             "home_score": r["home_score"], "away_score": r["away_score"],
                                             "possessions": r.get("possessions"), "minutes": minutes},
                                            separators=(",", ":")) + "\n")
                print(f"{mode} seed {seed}: {time.monotonic() - started:.0f}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
