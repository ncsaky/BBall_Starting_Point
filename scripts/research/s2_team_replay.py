#!/usr/bin/env python3
"""S2-READINESS follow-up: every team's real 2025-26 season replayed by each engine (real minutes), next to what really
happened. Shows which teams an engine rates too high or too low, and on which part of the game.

  PYTHONPATH=src .venv/bin/python scripts/research/s2_team_replay.py --runs 4 --out output/s2r/team_replay.json
  PYTHONPATH=src .venv/bin/python scripts/research/s2_team_replay.py --show output/s2r/team_replay.json [--team OKC]
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
KEYS = ("points", "fga", "fgm", "fg3a", "fg3m", "fta", "turnovers", "oreb", "dreb", "steals", "blocks")


def add(total, line, opp):
    total["games"] += 1
    for k in KEYS:
        total[k] += line[k]
        total["opp_" + k] += opp[k]


ESPN_ABBREV = {"GS": "GSW", "NO": "NOP", "NY": "NYK", "SA": "SAS", "UTAH": "UTA", "WSH": "WAS"}


def real_lines(game):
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


def sim_lines(result):
    out = {}
    for tl in result["team_lines"]:
        out[tl["team_abbrev"]] = {
            "points": tl["points"], "fga": tl["fga"], "fgm": tl["fgm"], "fg3a": tl["fg3a"], "fg3m": tl["fg3m"],
            "fta": tl["fta"], "turnovers": tl["turnovers"], "oreb": tl.get("offensive_rebounds") or 0,
            "dreb": tl.get("defensive_rebounds") or 0, "steals": tl.get("steals") or 0, "blocks": tl.get("blocks") or 0}
    return out


def measures(t):
    poss = t["fga"] + .44 * t["fta"] - t["oreb"] + t["turnovers"]
    oposs = t["opp_fga"] + .44 * t["opp_fta"] - t["opp_oreb"] + t["opp_turnovers"]
    return {
        "net": 100 * t["points"] / poss - 100 * t["opp_points"] / oposs,
        "off": 100 * t["points"] / poss, "def": 100 * t["opp_points"] / oposs,
        "efg": 100 * (t["fgm"] + .5 * t["fg3m"]) / t["fga"], "opp_efg": 100 * (t["opp_fgm"] + .5 * t["opp_fg3m"]) / t["opp_fga"],
        "tov": 100 * t["turnovers"] / poss, "opp_tov": 100 * t["opp_turnovers"] / oposs,
        "oreb": 100 * t["oreb"] / (t["oreb"] + t["opp_dreb"]), "opp_oreb": 100 * t["opp_oreb"] / (t["opp_oreb"] + t["dreb"]),
        "ftr": 100 * t["fta"] / t["fga"], "opp_ftr": 100 * t["opp_fta"] / t["opp_fga"],
        "opp_3p": 100 * t["opp_fg3m"] / t["opp_fg3a"], "opp_2p": 100 * (t["opp_fgm"] - t["opp_fg3m"]) / (t["opp_fga"] - t["opp_fg3a"]),
        "steals": 100 * t["steals"] / oposs, "blocks": 100 * t["blocks"] / oposs,
    }


def run(args):
    from nba_gm_data.schema import to_plain
    from nba_gm_data.sim import load_sim_context, sim_game_with_context, validation_game_ids
    context = load_sim_context(ROOT)
    by_id = {str(g["game_id"]): g for g in json.loads((ROOT / "data/research/game_boxscores_2025_26.json").read_text())["games"]}
    ids = [gid for gid in validation_game_ids(context, through_date=None, playoffs=False) if str(gid) in by_id]
    totals = {name: defaultdict(lambda: defaultdict(float)) for name in ("real", "current", "stage2")}
    for n, gid in enumerate(ids):
        lines = real_lines(by_id[str(gid)])
        a, b = list(lines)
        add(totals["real"][a], lines[a], lines[b]); add(totals["real"][b], lines[b], lines[a])
        for engine in ("current", "stage2"):
            for seed in range(args.seed, args.seed + args.runs):
                sl = sim_lines(to_plain(sim_game_with_context(context, gid, mode=args.mode, seed=seed, engine=engine)))
                if set(sl) != {a, b}:
                    continue
                add(totals[engine][a], sl[a], sl[b]); add(totals[engine][b], sl[b], sl[a])
        if n % 200 == 0:
            print(f"{n}/{len(ids)} games", flush=True)
    out = {name: {team: measures(t) for team, t in teams.items()} for name, teams in totals.items()}
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(out, indent=1))
    show(out, args.team)


def corr(xs, ys):
    mx, my = statistics.mean(xs), statistics.mean(ys)
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / (len(xs) * statistics.pstdev(xs) * statistics.pstdev(ys))


def show(out, team):
    real = out["real"]
    teams = sorted(real)
    centre = lambda src, key: {t: src[t][key] - statistics.mean(src[x][key] for x in teams) for t in teams}
    print("\nEach number is the team against the league average of the same source.")
    print("measure     real spread | today's: spread, corr, slope | Stage 2: spread, corr, slope")
    for key in next(iter(real.values())):
        r = centre(real, key)
        cells = []
        for engine in ("current", "stage2"):
            e = centre(out[engine], key)
            xs, ys = [r[t] for t in teams], [e[t] for t in teams]
            c = corr(xs, ys)
            cells.append(f"{statistics.pstdev(ys):5.2f} {c:5.2f} {c * statistics.pstdev(ys) / statistics.pstdev(xs):5.2f}")
        print(f"  {key:9s}  {statistics.pstdev(list(r.values())):5.2f}     |   {cells[0]}        |   {cells[1]}")
    print("\nNet rating against the league, real / today's / Stage 2 (sorted by real):")
    rn, cn, sn = centre(real, "net"), centre(out["current"], "net"), centre(out["stage2"], "net")
    for t in sorted(teams, key=lambda t: -rn[t]):
        print(f"  {t:4s} {rn[t]:+6.1f} {cn[t]:+6.1f} {sn[t]:+6.1f}   Stage 2 minus real {sn[t] - rn[t]:+5.1f}")
    if team:
        print(f"\n{team}, each measure against the league: real / today's / Stage 2")
        for key in next(iter(real.values())):
            print(f"  {key:9s} {centre(real, key)[team]:+6.2f} {centre(out['current'], key)[team]:+6.2f} {centre(out['stage2'], key)[team]:+6.2f}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=4)
    ap.add_argument("--seed", type=int, default=1001)
    ap.add_argument("--out", default="output/s2r/team_replay.json")
    ap.add_argument("--mode", default="replay-real-minutes", choices=("replay-real-minutes", "sandbox-sim"),
                    help="replay-real-minutes: the real 2025-26 minutes; sandbox-sim: the game's own rotations on its "
                         "opening rosters (the 2026 offseason league) over the same schedule")
    ap.add_argument("--show")
    ap.add_argument("--team", default="OKC")
    args = ap.parse_args()
    if args.show:
        show(json.loads(Path(args.show).read_text()), args.team)
    else:
        run(args)
