#!/usr/bin/env python3
"""Each player's playoff change in Stage 2 (PLAYOFF-TRANSLATE, user 2026-12-07): how his production moves when the
same game is played under the playoff rules (stage2.playoffs.SHIFTS: slower, fewer fast breaks, worse shot-making,
more non-shooting fouls, fewer assisted baskets) instead of the regular-season rules.

Every 2025-26 schedule game is played as a regular-season game and as a playoff game with the same seed, for each seed,
in sandbox mode (today's rosters). Per player, the box totals of each version are summed by seed, so a later step can
split the seeds in half to check that a player's change repeats.

    PYTHONPATH=src .venv/bin/python scripts/research/s2_player_playoff_change.py --seeds 1-4 --shard 0/4 \\
        --out output/playoff-translate/shard0.json [--games 40] [--workers 2]
    PYTHONPATH=src .venv/bin/python scripts/research/s2_player_playoff_change.py --combine output/playoff-translate/shard*.json \\
        --out output/playoff-translate/players.json
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATS = ("minutes", "points", "fga", "fgm", "fg3a", "fg3m", "fta", "ftm", "assists", "offensive_rebounds",
         "defensive_rebounds", "steals", "blocks", "turnovers", "personal_fouls", "on_court_points_for",
         "on_court_points_against", "rim_attempts")

_CTX = None


def _init_worker(shifts_json):
    """Each worker process starts fresh (forkserver/spawn), so the trial playoff settings are set again here."""
    if shifts_json:
        sys.path.insert(0, str(ROOT / "src"))
        from nba_gm_data.stage2 import playoffs
        playoffs.SHIFTS = {**playoffs.SHIFTS, **{k: tuple(v) for k, v in json.loads(shifts_json).items()}}


def _context():
    global _CTX
    if _CTX is None:
        sys.path.insert(0, str(ROOT / "src"))
        from nba_gm_data import sim
        ctx = sim.load_sim_context(ROOT)
        ctx["indices"] = sim.build_sim_indices(ctx)
        _CTX = ctx
    return _CTX


def play(task):
    """(game id, seed) -> {phase: [player line subsets]} for the game played both ways."""
    game_id, seed = task
    from nba_gm_data import sim
    from nba_gm_data.schema import to_plain
    ctx = _context()
    game = next(g for g in ctx["schedule"] if str(g["externalGameId"]) == game_id)
    original = game.get("phase")
    out = {}
    try:
        for phase in ("regular", "playoffs"):
            game["phase"] = phase
            result = to_plain(sim.sim_game_with_context(ctx, game_id, mode="sandbox-sim", seed=seed, engine="stage2"))
            out[phase] = [{"player_id": line["player_id"], "name": line.get("player_name"),
                           "team": line.get("team_abbrev"), **{k: float(line.get(k) or 0.0) for k in STATS}}
                          for line in result["player_lines"] if float(line.get("minutes") or 0.0) > 0.0]
    finally:
        game["phase"] = original
    return seed, out


def run(args) -> None:
    if args.shifts:
        _init_worker(args.shifts)
        from nba_gm_data.stage2 import playoffs
        print("playoff shifts:", playoffs.SHIFTS, flush=True)
    lo, hi = (int(x) for x in args.seeds.split("-"))
    shard, shards = (int(x) for x in args.shard.split("/"))
    ctx = _context()
    games = [str(g["externalGameId"]) for g in ctx["schedule"] if str(g.get("phase") or "regular") == "regular"]
    if args.games:
        games = games[::max(1, len(games) // args.games)][:args.games]
    games = games[shard::shards]
    tasks = [(g, s) for g in games for s in range(lo, hi + 1)]
    totals: dict = {}
    names: dict = {}
    started = time.monotonic()
    with ProcessPoolExecutor(max_workers=args.workers, initializer=_init_worker, initargs=(args.shifts,)) as pool:
        for done, (seed, out) in enumerate(pool.map(play, tasks, chunksize=4), 1):
            for phase, lines in out.items():
                for line in lines:
                    pid = line["player_id"]
                    names[pid] = (line["name"], line["team"])
                    row = totals.setdefault(pid, {}).setdefault(str(seed), {}).setdefault(phase, {k: 0.0 for k in STATS})
                    for k in STATS:
                        row[k] += line[k]
            if done % 50 == 0:
                print(f"  {done}/{len(tasks)} games played both ways, {time.monotonic() - started:.0f}s", flush=True)
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps({"seeds": [lo, hi], "shard": args.shard, "games": len(games),
                                          "names": names, "totals": totals}))
    print(f"wrote {args.out}: {len(tasks)} games both ways in {time.monotonic() - started:.0f}s")


def combine(paths, out) -> None:
    names, totals = {}, {}
    for path in paths:
        data = json.loads(Path(path).read_text())
        names.update(data["names"])
        for pid, by_seed in data["totals"].items():
            for seed, by_phase in by_seed.items():
                for phase, row in by_phase.items():
                    target = totals.setdefault(pid, {}).setdefault(seed, {}).setdefault(phase, {k: 0.0 for k in STATS})
                    for k in STATS:
                        target[k] += row.get(k, 0.0)
    Path(out).write_text(json.dumps({"names": names, "totals": totals}))
    print(f"combined {len(paths)} shards: {len(totals)} players -> {out}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seeds", default="1-4")
    ap.add_argument("--shard", default="0/1")
    ap.add_argument("--games", type=int, default=0, help="limit the number of schedule games (0 = all)")
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--shifts", default=None, help='JSON merged into stage2.playoffs.SHIFTS, e.g. {"po_key": ["add", 0.5]}')
    ap.add_argument("--out", required=True)
    ap.add_argument("--combine", nargs="*", help="combine shard files into --out instead of playing")
    args = ap.parse_args()
    if args.combine:
        combine(args.combine, args.out)
    else:
        run(args)


if __name__ == "__main__":
    main()
