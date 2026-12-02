#!/usr/bin/env python3
"""S2-SQUEEZED-LEAGUE: how far apart Stage 2 keeps unequal teams, game by game and over a season.

Plays every 2025-26 regular-season game N times on one engine and stores each run's final margin, next to the market
spread and the real result. Two modes:
- replay-real-minutes: real availability and minutes (the betting test's mode; the in-game coach keeps to them);
- sandbox-sim: the game's own coach and rotations on its opening rosters (the 2026 offseason league), the save's path.

    PYTHONPATH=src .venv/bin/python scripts/research/s2_margin_shape.py collect --mode sandbox-sim --runs 4 --tag base
    PYTHONPATH=src .venv/bin/python scripts/research/s2_margin_shape.py collect ... loop.k_lead=0 coach.blowout_margin=99
    PYTHONPATH=src .venv/bin/python scripts/research/s2_margin_shape.py report output/s2-squeezed/*.json
    PYTHONPATH=src .venv/bin/python scripts/research/s2_margin_shape.py seasons output/<run>/games.jsonl.gz [--skip team_bkn]

`report` prints, per file: the spread of team strengths (a least-squares team rating from every run, and from single
runs, which carry a season's luck), the game-to-game swing around each game's own average, the share of games won by
20+, the average final margin, team wins (spread, teams at 25 or fewer, best and worst), and (replays) how the
engine's expected margins follow the market's spreads. The real 2025-26 season is printed alongside.
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
OUT = ROOT / "output" / "s2-squeezed"


def apply_overrides(items: list[str]) -> dict:
    from nba_gm_data.stage2 import coach as C
    from nba_gm_data.stage2 import game as G
    applied = {}
    for a in items:
        key, value = a.split("=", 1)
        table, name = key.split(".", 1)
        target = {"loop": G.LOOP, "coach": C.COACH}.get(table)
        if target is None or name not in target:
            raise SystemExit(f"unknown override {a}")
        target[name] = type(target[name])(float(value)) if not isinstance(target[name], tuple) else target[name]
        applied[key] = target[name]
    return applied


def collect(mode: str, runs: int, seed: int, limit: int | None, tag: str, engine: str, overrides: dict) -> Path:
    from nba_gm_data.sim import load_sim_context, sim_game_with_context, validation_game_ids
    ctx = load_sim_context(ROOT)
    ids = validation_game_ids(ctx, None, False)
    if limit:
        ids = ids[:: max(1, len(ids) // limit)][:limit]
    box = {str(g.get("game_id")): g for g in ctx["boxscores"]}
    rows = []
    t0 = time.process_time()
    for n, gid in enumerate(ids):
        margins, home, away = [], None, None
        for r in range(runs):
            res = sim_game_with_context(ctx, gid, mode=mode, seed=seed + r, engine=engine)
            margins.append(res.home_score - res.away_score)
            home, away = res.home_team_id, res.away_team_id
        odds = ctx["odds"].get(str(gid)) or {}
        spread = (odds.get("spread") or {}).get("home_line")
        g = box.get(str(gid)) or {}
        rows.append({"game_id": str(gid), "home": home, "away": away, "margins": margins,
                     "market_spread": -float(spread) if spread is not None else None,
                     "real_margin": (g["home_score"] - g["away_score"]) if g.get("home_score") is not None else None})
        if (n + 1) % 200 == 0:
            print(f"  {n + 1}/{len(ids)} games, {time.process_time() - t0:.0f} cpu s", flush=True)
    el = time.process_time() - t0
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"margins_{mode}_{tag or 'base'}.json"
    path.write_text(json.dumps({"mode": mode, "engine": engine, "runs": runs, "seed": seed, "overrides": overrides,
                                "cpu_s": round(el, 1), "ms_per_game": round(1000 * el / max(1, runs * len(ids)), 1),
                                "games": rows}))
    print(f"{mode} {tag}: {len(ids)} games x {runs} runs, {el:.0f} cpu s -> {path}")
    return path


def team_ratings(games: list[tuple[str, str, float]]) -> tuple[dict, float]:
    """Least-squares margin = home edge + rating(home) - rating(away), ratings summing to zero (Gauss-Seidel)."""
    teams = sorted({h for h, _, _ in games} | {a for _, a, _ in games})
    rating = {t: 0.0 for t in teams}
    hca = 0.0
    by_team = defaultdict(list)
    for h, a, m in games:
        by_team[h].append((a, m, 1))
        by_team[a].append((h, m, -1))
    for _ in range(60):
        hca = statistics.fmean(m - rating[h] + rating[a] for h, a, m in games)
        for t in teams:
            rating[t] = statistics.fmean(s * (m - hca) + rating[o] for o, m, s in by_team[t])
        mean = statistics.fmean(rating.values())
        rating = {t: v - mean for t, v in rating.items()}
    return rating, hca


def shape(games: list[tuple[str, str, float]]) -> dict:
    rating, hca = team_ratings(games)
    resid = [m - (hca + rating[h] - rating[a]) for h, a, m in games]
    wins = defaultdict(float)
    played = defaultdict(int)
    for h, a, m in games:
        played[h] += 1
        played[a] += 1
        wins[h if m > 0 else a] += 1
    w82 = [82 * wins[t] / played[t] for t in played]
    margins = [m for _, _, m in games]
    return {"strength_sd": statistics.pstdev(rating.values()), "home": hca,
            "resid_sd": math.sqrt(statistics.fmean(r * r for r in resid) * len(games) / (len(games) - 31)),
            "margin_sd": statistics.pstdev(margins), "blowout20": statistics.fmean(abs(m) >= 20 for m in margins),
            "avg_abs": statistics.fmean(abs(m) for m in margins), "wins_sd": statistics.pstdev(w82),
            "le25": sum(w <= 25 for w in w82), "best": max(w82), "worst": min(w82)}


def analyse(path: Path) -> dict:
    data = json.loads(path.read_text())
    rows = data["games"]
    runs = data["runs"]
    out = {"file": path.name, "mode": data["mode"], "runs": runs, "overrides": data.get("overrides"),
           "ms_per_game": data.get("ms_per_game")}
    singles = [shape([(r["home"], r["away"], r["margins"][k]) for r in rows]) for k in range(runs)]
    for key in singles[0]:
        out[key] = statistics.fmean(s[key] for s in singles)
    # Team strength without the luck of one season: ratings from every run together.
    pooled = [(r["home"], r["away"], m) for r in rows for m in r["margins"]]
    out["strength_sd_all_runs"] = statistics.pstdev(team_ratings(pooled)[0].values())
    # Game-to-game swing around each game's own average over the runs.
    if runs > 1:
        out["within_game_sd"] = math.sqrt(statistics.fmean(statistics.pvariance(r["margins"]) for r in rows) * runs / (runs - 1))
    mk = [r for r in rows if r.get("market_spread") is not None]
    if mk and data["mode"] == "replay-real-minutes":
        sim = [statistics.fmean(r["margins"]) for r in mk]
        mkt = [r["market_spread"] for r in mk]
        ms, mm = statistics.fmean(sim), statistics.fmean(mkt)
        cov = sum((a - ms) * (b - mm) for a, b in zip(sim, mkt))
        out["slope_on_market"] = cov / sum((b - mm) ** 2 for b in mkt)
        out["sd_expected_margin"] = statistics.pstdev(sim)
        out["sd_market"] = statistics.pstdev(mkt)
        out["spread_miss"] = statistics.fmean(abs(a - b) for a, b in zip(sim, mkt))
        # Swing of single runs around the market line (the real season's own swing around it is the yardstick).
        out["sd_around_market"] = math.sqrt(statistics.fmean((m - r["market_spread"]) ** 2 for r in mk for m in r["margins"]))
    return out


def real_row(rows: list[dict]) -> dict:
    games = [(r["home"], r["away"], r["real_margin"]) for r in rows if r.get("real_margin") is not None]
    out = {"file": "REAL 2025-26", "mode": "real", **shape(games)}
    mk = [r for r in rows if r.get("market_spread") is not None and r.get("real_margin") is not None]
    out["sd_market"] = statistics.pstdev(r["market_spread"] for r in mk)
    out["sd_around_market"] = math.sqrt(statistics.fmean((r["real_margin"] - r["market_spread"]) ** 2 for r in mk))
    return out


def report(files: list[Path]) -> None:
    res = [analyse(p) for p in files]
    res.insert(0, real_row(json.loads(files[0].read_text())["games"]))
    keys = ["strength_sd", "strength_sd_all_runs", "resid_sd", "within_game_sd", "margin_sd", "blowout20", "avg_abs",
            "wins_sd", "le25", "best", "worst", "home", "slope_on_market", "sd_expected_margin", "sd_market",
            "spread_miss", "sd_around_market", "ms_per_game"]
    w = 15
    print(f"{'':22}" + "".join(f"{r['file'].replace('margins_', '').replace('.json', '')[:w - 1]:>{w}}" for r in res))
    for k in keys:
        cells = []
        for r in res:
            v = r.get(k)
            cells.append(f"{'' if v is None else (f'{v:.3f}' if isinstance(v, float) and abs(v) < 1 else f'{v:.2f}' if isinstance(v, float) else v):>{w}}")
        print(f"{k:22}" + "".join(cells))
    for r in res[1:]:
        print(r["file"], r.get("overrides"))


def seasons(path: Path, skip: str) -> None:
    """A save run's box scores (season_almanac_run.py games.jsonl.gz), season by season; the empty user chair is left
    out of the team numbers (its games still count for its opponents)."""
    import gzip
    by = defaultdict(list)
    for line in gzip.open(path, "rt"):
        g = json.loads(line)
        if g.get("kind") != "regular":
            continue
        y, m = int(g["date"][:4]), int(g["date"][5:7])
        by[y if m >= 8 else y - 1].append((g["home"], g["away"], g["home_score"] - g["away_score"]))
    print("season  strength_sd  game_swing  won_by_20+  avg_margin  wins_sd  at_25_or_fewer  best  worst")
    for season in sorted(by):
        games = by[season]
        rating, hca = team_ratings(games)
        resid = [m - (hca + rating[h] - rating[a]) for h, a, m in games]
        wins, played = defaultdict(int), defaultdict(int)
        for h, a, m in games:
            played[h] += 1
            played[a] += 1
            wins[h if m > 0 else a] += 1
        w82 = [82 * wins[t] / played[t] for t in played if t != skip]
        print(f"{season}    {statistics.pstdev(v for t, v in rating.items() if t != skip):9.2f}"
              f"  {math.sqrt(statistics.fmean(r * r for r in resid) * len(games) / (len(games) - 31)):10.2f}"
              f"  {100 * statistics.fmean(abs(m) >= 20 for *_, m in games):9.1f}%"
              f"  {statistics.fmean(abs(m) for *_, m in games):10.2f}  {statistics.pstdev(w82):7.1f}"
              f"  {sum(x <= 25.5 for x in w82):14d}  {max(w82):4.0f}  {min(w82):5.0f}")


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("collect")
    c.add_argument("--mode", default="sandbox-sim", choices=("replay-real-minutes", "sandbox-sim"))
    c.add_argument("--engine", default="stage2")
    c.add_argument("--runs", type=int, default=4)
    c.add_argument("--seed", type=int, default=1001)
    c.add_argument("--limit", type=int, default=None)
    c.add_argument("--tag", default="")
    r = sub.add_parser("report")
    r.add_argument("files", nargs="+")
    sp = sub.add_parser("seasons")
    sp.add_argument("games")
    sp.add_argument("--skip", default="team_bkn")
    args, rest = ap.parse_known_args()
    if args.cmd == "collect":
        collect(args.mode, args.runs, args.seed, args.limit, args.tag, args.engine, apply_overrides(rest))
    elif args.cmd == "seasons":
        seasons(Path(args.games), args.skip)
    else:
        report([Path(f) for f in args.files])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
