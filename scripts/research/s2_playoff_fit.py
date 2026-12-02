#!/usr/bin/env python3
"""Fit Stage 2's playoff game (stage2.playoffs.SHIFTS) to the real playoff-vs-regular-season differences.

Real target: 2025-26 ESPN team box scores (data/research/game_boxscores_2025_26.json), the 73 playoff games with team
lines against the 338 regular-season games between the 16 playoff teams (same level of opponent).
Engine: the same 2025-26 regular-season games between those teams, generated (sandbox-sim) with Stage 2, each played
once as a regular-season game and once as a playoff game with the same seed; the difference is the playoff change.
Prints both side by side. ``--shifts '{"make_level": ["add", -0.04]}'`` tries other settings (merged into SHIFTS).

    PYTHONPATH=src .venv/bin/python scripts/research/s2_playoff_fit.py [--games 160] [--seeds 2]
"""
from __future__ import annotations

import argparse
import collections
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BOX = ROOT / "data/research/game_boxscores_2025_26.json"
KEYS = ("poss/g", "pts/100", "TS", "FTA/100", "FTA/FGA", "PF/100", "TOV/100", "3PA share", "2P%", "3P%", "FT%",
        "AST/100", "STL/100", "BLK/100", "OREB%")


def _metrics(lines_by_game):
    a = collections.Counter()
    n = 0
    for pair in lines_by_game:
        for c, o in (pair, pair[::-1]):
            for k in ("points", "fga", "fgm", "fg3a", "fg3m", "fta", "ftm", "turnovers", "offensive_rebounds",
                      "assists", "steals", "blocks", "personal_fouls", "possessions"):
                a[k] += float(c.get(k) or 0)
            a["opp_dreb"] += float(o.get("defensive_rebounds") or 0)
        n += 1
    p = a["possessions"] / 100
    return {"poss/g": a["possessions"] / (2 * n), "pts/100": a["points"] / p,
            "TS": a["points"] / (2 * (a["fga"] + .44 * a["fta"])), "FTA/100": a["fta"] / p, "FTA/FGA": a["fta"] / a["fga"],
            "PF/100": a["personal_fouls"] / p, "TOV/100": a["turnovers"] / p, "3PA share": a["fg3a"] / a["fga"],
            "2P%": (a["fgm"] - a["fg3m"]) / (a["fga"] - a["fg3a"]), "3P%": a["fg3m"] / a["fg3a"], "FT%": a["ftm"] / a["fta"],
            "AST/100": a["assists"] / p, "STL/100": a["steals"] / p, "BLK/100": a["blocks"] / p,
            "OREB%": a["offensive_rebounds"] / (a["offensive_rebounds"] + a["opp_dreb"])}


def real_lines():
    """{'regular': [...], 'playoffs': [...]} of (team line, team line) pairs; regular = playoff team vs playoff team."""
    data = json.loads(BOX.read_text())
    games = list(data["games"].values()) if isinstance(data["games"], dict) else data["games"]

    def parse(t):
        s = t["stats"]
        split = lambda k: [float(x) for x in s[k].split("-")]
        fgm, fga = split("fieldGoalsMade-fieldGoalsAttempted")
        tpm, tpa = split("threePointFieldGoalsMade-threePointFieldGoalsAttempted")
        ftm, fta = split("freeThrowsMade-freeThrowsAttempted")
        line = {"fgm": fgm, "fga": fga, "fg3m": tpm, "fg3a": tpa, "ftm": ftm, "fta": fta,
                "offensive_rebounds": float(s["offensiveRebounds"]), "defensive_rebounds": float(s["defensiveRebounds"]),
                "assists": float(s["assists"]), "steals": float(s["steals"]), "blocks": float(s["blocks"]),
                "personal_fouls": float(s["fouls"]), "turnovers": float(s["totalTurnovers"])}
        line["points"] = 2 * fgm + tpm + ftm
        line["possessions"] = fga - line["offensive_rebounds"] + line["turnovers"] + .44 * fta
        return line

    rows = []
    for g in games:
        try:
            pair = tuple(parse(t) for t in g.get("teams") or [])
        except (KeyError, ValueError):
            continue
        if len(pair) == 2 and all(p["fga"] > 0 for p in pair):
            rows.append((g["phase"], tuple(t["team_id"] for t in g["teams"]), pair, g))
    playoff_ids = {tid for phase, ids, _, _ in rows if phase == "playoffs" for tid in ids}
    return ({"regular": [r[2] for r in rows if r[0] == "regular" and set(r[1]) <= playoff_ids],
             "playoffs": [r[2] for r in rows if r[0] == "playoffs"]},
            playoff_ids, [r[3] for r in rows if r[0] == "regular" and set(r[1]) <= playoff_ids])


def engine_lines(games, seeds, shifts=None):
    from nba_gm_data import sim
    from nba_gm_data.schema import to_plain
    from nba_gm_data.stage2 import playoffs
    if shifts:
        playoffs.SHIFTS = {**playoffs.SHIFTS, **{k: tuple(v) for k, v in shifts.items()}}
    ctx = sim.load_sim_context(ROOT)
    ctx["indices"] = sim.build_sim_indices(ctx)
    by_id = {str(g["externalGameId"]): g for g in ctx["schedule"]}
    out = {"regular": [], "playoffs": []}
    for g in games:
        game = by_id.get(str(g["game_id"]))
        if game is None:
            continue
        original = game.get("phase")
        for phase in ("regular", "playoffs"):
            game["phase"] = phase
            for seed in seeds:
                r = to_plain(sim.sim_game_with_context(ctx, str(game["externalGameId"]), mode="sandbox-sim", seed=seed,
                                                       engine="stage2"))
                out[phase].append(tuple(r["team_lines"]))
        game["phase"] = original
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", type=int, default=160)
    ap.add_argument("--seeds", type=int, default=2)
    ap.add_argument("--shifts", default=None)
    args = ap.parse_args()
    real, _ids, games = real_lines()
    r_reg, r_po = _metrics(real["regular"]), _metrics(real["playoffs"])
    step = max(1, len(games) // args.games)
    eng = engine_lines(games[::step][:args.games], range(1, args.seeds + 1),
                       json.loads(args.shifts) if args.shifts else None)
    e_reg, e_po = _metrics(eng["regular"]), _metrics(eng["playoffs"])
    print(f"{'':12}{'real reg':>10}{'real po':>10}{'real diff':>10}   {'S2 reg':>10}{'S2 po':>10}{'S2 diff':>10}")
    for k in KEYS:
        print(f"{k:12}{r_reg[k]:10.3f}{r_po[k]:10.3f}{r_po[k] - r_reg[k]:10.3f}   {e_reg[k]:10.3f}{e_po[k]:10.3f}"
              f"{e_po[k] - e_reg[k]:10.3f}")
    print(f"real: {len(real['regular'])} regular / {len(real['playoffs'])} playoff games; engine: "
          f"{len(eng['regular'])} games each way")


if __name__ == "__main__":
    main()
