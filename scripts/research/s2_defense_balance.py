#!/usr/bin/env python3
"""S2-DEFENSE-BALANCE: how much of each real team defensive number is skill, and how Stage 2 compares.

  real   Real 2025-26 teams: each number's spread across teams, and the part that repeats between random halves of a
         team's season (the skill part; the rest is luck). That repeatable spread is what an engine's own steady
         spread should match.
  eval   Replay every real game RUNS times with Stage 2 (real minutes) under settings given with --set, and print per
         number: league level, steady spread (what repeats between odd and even runs), correlation with real, next to
         the real total and repeatable spreads. Also elite stealers per 36 and the team net rating fit.

  PYTHONPATH=src .venv/bin/python scripts/research/s2_defense_balance.py real
  PYTHONPATH=src .venv/bin/python scripts/research/s2_defense_balance.py eval --runs 4 --set k_steal_level=.25 three_d=.5
"""
from __future__ import annotations

import argparse
import json
import random
import statistics
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
ESPN_ABBREV = {"GS": "GSW", "NO": "NOP", "NY": "NYK", "SA": "SAS", "UTAH": "UTA", "WSH": "WAS"}
KEYS = ("points", "fga", "fgm", "fg3a", "fg3m", "fta", "turnovers", "oreb", "dreb", "steals", "blocks")
MEASURES = ("opp_3p", "opp_2p", "opp_efg", "opp_tov", "steals", "steal_share", "blocks", "def", "off", "net")


def real_game_lines(game) -> dict[str, dict[str, float]]:
    out = {}
    for team in game["teams"]:
        s = team["stats"]
        pair = lambda key: [float(x) for x in str(s[key]).split("-")]
        fgm, fga = pair("fieldGoalsMade-fieldGoalsAttempted")
        fg3m, fg3a = pair("threePointFieldGoalsMade-threePointFieldGoalsAttempted")
        ftm, fta = pair("freeThrowsMade-freeThrowsAttempted")
        out[ESPN_ABBREV.get(team["team_abbrev"], team["team_abbrev"])] = {
            "points": 2 * fgm + fg3m + ftm, "fga": fga, "fgm": fgm, "fg3a": fg3a, "fg3m": fg3m, "fta": fta,
            "turnovers": float(s.get("totalTurnovers") or s.get("turnovers") or 0), "oreb": float(s["offensiveRebounds"]),
            "dreb": float(s["defensiveRebounds"]), "steals": float(s["steals"]), "blocks": float(s["blocks"])}
    return out


def sim_game_lines(result) -> dict[str, dict[str, float]]:
    return {tl["team_abbrev"]: {
        "points": tl["points"], "fga": tl["fga"], "fgm": tl["fgm"], "fg3a": tl["fg3a"], "fg3m": tl["fg3m"],
        "fta": tl["fta"], "turnovers": tl["turnovers"], "oreb": tl.get("offensive_rebounds") or 0,
        "dreb": tl.get("defensive_rebounds") or 0, "steals": tl.get("steals") or 0, "blocks": tl.get("blocks") or 0}
        for tl in result["team_lines"]}


def pair_rows(lines) -> list[tuple[str, list[float]]]:
    """(team, [own KEYS..., opponent KEYS...]) for both teams of one game."""
    a, b = list(lines)
    return [(a, [lines[a][k] for k in KEYS] + [lines[b][k] for k in KEYS]),
            (b, [lines[b][k] for k in KEYS] + [lines[a][k] for k in KEYS])]


def measures(rows: list[list[float]]) -> dict[str, float]:
    t = [sum(col) for col in zip(*rows)]
    own = dict(zip(KEYS, t[:len(KEYS)]))
    opp = dict(zip(KEYS, t[len(KEYS):]))
    poss = own["fga"] + .44 * own["fta"] - own["oreb"] + own["turnovers"]
    oposs = opp["fga"] + .44 * opp["fta"] - opp["oreb"] + opp["turnovers"]
    off, de = 100 * own["points"] / poss, 100 * opp["points"] / oposs
    return {"opp_3p": 100 * opp["fg3m"] / opp["fg3a"], "opp_2p": 100 * (opp["fgm"] - opp["fg3m"]) / (opp["fga"] - opp["fg3a"]),
            "opp_efg": 100 * (opp["fgm"] + .5 * opp["fg3m"]) / opp["fga"], "opp_tov": 100 * opp["turnovers"] / oposs,
            "steals": 100 * own["steals"] / oposs, "steal_share": 100 * own["steals"] / opp["turnovers"],
            "blocks": 100 * own["blocks"] / oposs, "def": de, "off": off, "net": off - de}


def cov(xs, ys) -> float:
    mx, my = statistics.mean(xs), statistics.mean(ys)
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / len(xs)


def corr(xs, ys) -> float:
    sx, sy = statistics.pstdev(xs), statistics.pstdev(ys)
    return cov(xs, ys) / (sx * sy) if sx and sy else 0.0


def real_rows() -> tuple[dict[str, list[list[float]]], dict[str, dict]]:
    games = json.loads((ROOT / "data/research/game_boxscores_2025_26.json").read_text())["games"]
    by_team: dict[str, list[list[float]]] = defaultdict(list)
    by_id = {}
    for g in games:
        by_id[str(g["game_id"])] = g
    return by_team, by_id


def real_targets(by_team: dict[str, list[list[float]]], splits: int = 300) -> dict[str, dict[str, float]]:
    teams = sorted(by_team)
    full = {t: measures(by_team[t]) for t in teams}
    rng = random.Random(7)
    covs = defaultdict(list)
    for _ in range(splits):
        a, b = {}, {}
        for t in teams:
            rows = by_team[t][:]
            rng.shuffle(rows)
            half = len(rows) // 2
            a[t], b[t] = measures(rows[:half]), measures(rows[half:])
        for m in MEASURES:
            covs[m].append(cov([a[t][m] for t in teams], [b[t][m] for t in teams]))
    out = {}
    for m in MEASURES:
        c = statistics.mean(covs[m])
        out[m] = {"level": statistics.mean(full[t][m] for t in teams),
                  "total": statistics.pstdev([full[t][m] for t in teams]),
                  "repeatable": max(0.0, c) ** .5}
    return out, full


def load_real(context):
    from nba_gm_data.sim import validation_game_ids
    _, by_id = real_rows()
    ids = [gid for gid in validation_game_ids(context, through_date=None, playoffs=False) if str(gid) in by_id]
    by_team: dict[str, list[list[float]]] = defaultdict(list)
    for gid in ids:
        for team, row in pair_rows(real_game_lines(by_id[str(gid)])):
            by_team[team].append(row)
    return ids, by_id, by_team


def real_player_steals(by_id, ids, min_minutes: float = 500.0) -> dict[str, tuple[float, float]]:
    tot = defaultdict(lambda: [0.0, 0.0])
    for gid in ids:
        for line in by_id[str(gid)]["players"]:
            minutes = float(line.get("minutes") or 0)
            if minutes > 0:
                tot[line["player_name"]][0] += float(line.get("steals") or 0)
                tot[line["player_name"]][1] += minutes
    return {name: (36 * s / m, m) for name, (s, m) in tot.items() if m >= min_minutes}


def cmd_real(args) -> None:
    from nba_gm_data.sim import load_sim_context
    context = load_sim_context(ROOT)
    ids, by_id, by_team = load_real(context)
    targets, _ = real_targets(by_team)
    print(f"real 2025-26, {len(ids)} games, 30 teams (300 random half-season splits)")
    print("number        level   spread across teams   repeatable part   share that is skill")
    for m in MEASURES:
        t = targets[m]
        print(f"  {m:12s} {t['level']:6.2f}   {t['total']:6.2f}               {t['repeatable']:6.2f}            "
              f"{(t['repeatable'] / t['total']) ** 2 if t['total'] else 0:5.0%}")


def parse_set(items) -> dict[str, float]:
    out = {}
    for item in items or []:
        key, value = item.split("=")
        out[key] = float(value)
    return out


def cmd_eval(args) -> None:
    from nba_gm_data.schema import to_plain
    from nba_gm_data.sim import load_sim_context, sim_game_with_context
    from nba_gm_data.stage2 import game as G
    settings = parse_set(args.set)
    unknown = [k for k in settings if k not in G.LOOP]
    if unknown:
        raise SystemExit(f"unknown LOOP settings: {unknown}")
    G.LOOP.update(settings)
    context = load_sim_context(ROOT)
    ids, by_id, by_team = load_real(context)
    targets, real_full = real_targets(by_team)
    halves = [defaultdict(list), defaultdict(list)]
    both = defaultdict(list)
    players = defaultdict(lambda: [0.0, 0.0])
    for gid in ids:
        for seed in range(args.seed, args.seed + args.runs):
            result = to_plain(sim_game_with_context(context, gid, mode="replay-real-minutes", seed=seed, engine="stage2"))
            for team, row in pair_rows(sim_game_lines(result)):
                halves[seed % 2][team].append(row)
                both[team].append(row)
            for line in result["player_lines"]:
                p = players[line.get("player_name")]
                p[0] += float(line.get("steals") or 0)
                p[1] += float(line.get("minutes") or 0)
    teams = sorted(real_full)
    sim_full = {t: measures(both[t]) for t in teams}
    a = {t: measures(halves[0][t]) for t in teams}
    b = {t: measures(halves[1][t]) for t in teams}
    print(f"settings {settings or '(defaults)'}; {args.runs} runs of {len(ids)} games")
    print("number        real: level  total  repeatable | Stage 2: level  steady spread  corr with real")
    out = {"settings": settings, "runs": args.runs, "numbers": {}}
    for m in MEASURES:
        steady = max(0.0, cov([a[t][m] for t in teams], [b[t][m] for t in teams])) ** .5
        level = statistics.mean(sim_full[t][m] for t in teams)
        c = corr([real_full[t][m] for t in teams], [sim_full[t][m] for t in teams])
        t = targets[m]
        out["numbers"][m] = {"level": level, "steady": steady, "corr": c, "real_level": t["level"],
                             "real_total": t["total"], "real_repeatable": t["repeatable"]}
        print(f"  {m:12s} {t['level']:6.2f} {t['total']:6.2f} {t['repeatable']:6.2f}      | {level:6.2f}   {steady:6.2f}"
              f"        {c:5.2f}")
    rn = [real_full[t]["net"] for t in teams]
    sn = [sim_full[t]["net"] for t in teams]
    slope = cov(rn, sn) / statistics.pvariance(rn)
    miss = statistics.mean(abs((x - statistics.mean(rn)) - (y - statistics.mean(sn))) for x, y in zip(rn, sn))
    okc = sim_full["OKC"]["net"] - statistics.mean(sn)
    print(f"  net rating: slope on real {slope:.2f}, average miss {miss:.2f}; OKC {okc:+.1f} (real {real_full['OKC']['net'] - statistics.mean(rn):+.1f})")
    real_steals = real_player_steals(by_id, ids)
    rows = [(name, real_steals[name][0], 36 * players[name][0] / players[name][1]) for name in real_steals
            if players.get(name) and players[name][1] > 0]
    top = sorted(rows, key=lambda r: -r[1])[:20]
    pmiss = statistics.mean(abs(r[1] - r[2]) for r in rows)
    print(f"  steals per 36, {len(rows)} players with 500+ real minutes: average miss {pmiss:.3f}, corr "
          f"{corr([r[1] for r in rows], [r[2] for r in rows]):.3f}; real top 20 stealers {statistics.mean(r[1] for r in top):.2f}"
          f" real, {statistics.mean(r[2] for r in top):.2f} Stage 2")
    out.update({"net_slope": slope, "net_miss": miss, "okc_net": okc, "steal_miss": pmiss,
                "top20_real": statistics.mean(r[1] for r in top), "top20_sim": statistics.mean(r[2] for r in top)})
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("real")
    p = sub.add_parser("eval")
    p.add_argument("--runs", type=int, default=4)
    p.add_argument("--seed", type=int, default=7001)
    p.add_argument("--set", nargs="*", default=[])
    p.add_argument("--out")
    args = ap.parse_args()
    {"real": cmd_real, "eval": cmd_eval}[args.cmd](args)
