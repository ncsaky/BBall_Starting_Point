#!/usr/bin/env python3
"""One team's season in a multi-season run (scripts/s2_multiseason.py): record, ratings, Four Factors on both ends with
league ranks, steals/blocks/pace, and its players' lines. For comparing engines on the same team.

  PYTHONPATH=src .venv/bin/python scripts/research/s2_team_breakdown.py OKC 2026 output/s2r/az-current output/s2r/fix2-stage2
"""
from __future__ import annotations

import gzip
import json
import sys
from collections import defaultdict
from pathlib import Path

KEYS = ("points", "possessions", "fga", "fgm", "fg3a", "fg3m", "fta", "ftm", "turnovers", "offensive_rebounds",
        "defensive_rebounds", "assists", "steals", "blocks", "personal_fouls")


def load(run: Path, year: int):
    teams = defaultdict(lambda: defaultdict(float))
    players = defaultdict(lambda: defaultdict(float))
    names = {}
    for row in gzip.open(run / "games.jsonl.gz", "rt"):
        g = json.loads(row)
        if g["kind"] != "regular" or int(g["date"][:4]) - (0 if int(g["date"][5:7]) >= 9 else 1) != year:
            continue
        ids = list(g["teams"])
        for tid, oid in ((ids[0], ids[1]), (ids[1], ids[0])):
            t, line, opp = teams[g["teams"][tid]["team_abbrev"]], g["teams"][tid], g["teams"][oid]
            t["games"] += 1
            t["wins"] += line["points"] > opp["points"]
            for k in KEYS:
                t[k] += float(line.get(k) or 0)
                t["opp_" + k] += float(opp.get(k) or 0)
        for l in g["lines"]:
            p = players[(l[2], l[0])]
            names[l[0]] = l[1]
            p["games"] += 1
            for i, k in enumerate(("minutes", "points", "rebounds", "assists", "steals", "blocks", "turnovers", "fga", "fgm",
                                   "fg3a", "fg3m", "fta", "ftm")):
                p[k] += l[3 + i]
    return teams, players, names


def measures(t):
    poss, oposs = t["possessions"], t["opp_possessions"]
    return {
        "off rating": 100 * t["points"] / poss, "def rating": 100 * t["opp_points"] / oposs,
        "net rating": 100 * t["points"] / poss - 100 * t["opp_points"] / oposs,
        "pace": poss / t["games"],
        "eFG%": 100 * (t["fgm"] + .5 * t["fg3m"]) / t["fga"], "opp eFG%": 100 * (t["opp_fgm"] + .5 * t["opp_fg3m"]) / t["opp_fga"],
        "turnovers /100": 100 * t["turnovers"] / poss, "opp turnovers /100": 100 * t["opp_turnovers"] / oposs,
        "off reb %": 100 * t["offensive_rebounds"] / (t["offensive_rebounds"] + t["opp_defensive_rebounds"]),
        "opp off reb %": 100 * t["opp_offensive_rebounds"] / (t["opp_offensive_rebounds"] + t["defensive_rebounds"]),
        "FT tries /shot": t["fta"] / t["fga"], "opp FT tries /shot": t["opp_fta"] / t["opp_fga"],
        "3PA share": 100 * t["fg3a"] / t["fga"], "3P%": 100 * t["fg3m"] / t["fg3a"], "opp 3P%": 100 * t["opp_fg3m"] / t["opp_fg3a"],
        "2P%": 100 * (t["fgm"] - t["fg3m"]) / (t["fga"] - t["fg3a"]),
        "opp 2P%": 100 * (t["opp_fgm"] - t["opp_fg3m"]) / (t["opp_fga"] - t["opp_fg3a"]),
        "steals /100": 100 * t["steals"] / oposs, "blocks /100": 100 * t["blocks"] / oposs,
    }


LOW_IS_GOOD = {"def rating", "opp eFG%", "turnovers /100", "opp off reb %", "opp FT tries /shot", "opp 3P%", "opp 2P%"}


def main() -> None:
    team, year, runs = sys.argv[1], int(sys.argv[2]), [Path(p) for p in sys.argv[3:]]
    data = [load(run, year) for run in runs]
    print(f"{team} {year}-{str(year + 1)[2:]}: " + " | ".join(run.name for run in runs))
    rows = [{abbr: measures(t) for abbr, t in teams.items()} for teams, _, _ in data]
    print("record: " + " | ".join(f"{int(teams[team]['wins'])}-{int(teams[team]['games'] - teams[team]['wins'])}" for teams, _, _ in data))
    for key in next(iter(rows[0].values())):
        cells = []
        for league in rows:
            ordered = sorted(league.values(), key=lambda m: m[key], reverse=key not in LOW_IS_GOOD)
            rank = 1 + [m[key] for m in ordered].index(league[team][key])
            avg = sum(m[key] for m in league.values()) / len(league)
            cells.append(f"{league[team][key]:7.2f} (rank {rank:2d}, league {avg:6.2f})")
        print(f"  {key:20s} " + " | ".join(cells))
    for (teams, players, names), run in zip(data, runs):
        print(f"\n{run.name}: players (per game)")
        mine = sorted(((p, pid) for (abbr, pid), p in players.items() if abbr == team), key=lambda x: -x[0]["minutes"])[:11]
        for p, pid in mine:
            g = p["games"]
            ts = p["points"] / (2 * (p["fga"] + .44 * p["fta"])) if p["fga"] else 0
            print(f"  {names[pid]:26s} {int(g):3d} gp {p['minutes'] / g:5.1f} min {p['points'] / g:5.1f} pts {p['rebounds'] / g:4.1f} reb"
                  f" {p['assists'] / g:4.1f} ast {p['steals'] / g:3.1f} stl {p['blocks'] / g:3.1f} blk {p['turnovers'] / g:3.1f} tov  TS {ts:.3f}")


if __name__ == "__main__":
    main()
