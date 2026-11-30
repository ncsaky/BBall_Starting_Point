#!/usr/bin/env python3
"""S2-READINESS follow-up: a team's Stage 2 defensive numbers, minute-weighted, for two rotations of the same team (the
real 2025-26 minutes and a save season's minutes from a multi-season run), against all 30 teams' real 2025-26 rotations.

  PYTHONPATH=src .venv/bin/python scripts/research/s2_team_defense_cards.py OKC output/s2r/fix2-stage2 2026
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
FIELDS = ("press_d", "lanes_d", "stl_w", "blk_w", "rim_d", "contain_d", "closeout_d", "onball_d", "rot_d", "post_d",
          "perim_d", "d_foul", "create", "space")
ESPN_ABBREV = {"GS": "GSW", "NO": "NOP", "NY": "NYK", "SA": "SAS", "UTAH": "UTA", "WSH": "WAS"}


def main() -> None:
    team, run, year = sys.argv[1], Path(sys.argv[2]), int(sys.argv[3])
    from nba_gm_data.stage2 import cards
    from nba_gm_data.stage2.game_contexts import GENERIC, league_flat_inputs
    flats = league_flat_inputs(ROOT)
    means = cards.league_means({k: v for k, v in flats.items() if k != GENERIC})
    universe = json.loads((ROOT / "data/canonical/universe_2026_27_offseason.json").read_text())
    by_espn = {str(p.get("espn_player_id")): p for p in universe["players"] if p.get("espn_player_id")}
    group = lambda p: "big" if (p.get("position") or "").upper() in ("C", "PF") else "guard" if (p.get("position") or "").upper() in ("PG", "SG") else "wing"
    info = {p["id"]: p for p in universe["players"]}

    def card(pid):
        if pid not in flats or pid not in info:
            return None
        return cards.card_for(pid, info[pid].get("name", ""), flats[pid], means, group(info[pid]), 0.0)

    # real 2025-26 minutes by team
    real = defaultdict(lambda: defaultdict(float))
    for g in json.loads((ROOT / "data/research/game_boxscores_2025_26.json").read_text())["games"]:
        if g.get("phase") not in (None, "regular", "regular_season"):
            continue
        for line in g["players"]:
            p = by_espn.get(str(line.get("espn_player_id")))
            minutes = float(line.get("minutes") or 0)
            if p and minutes > 0:
                real[ESPN_ABBREV.get(line["team_abbrev"], line["team_abbrev"])][p["id"]] += minutes
    save = defaultdict(float)
    for row in gzip.open(run / "games.jsonl.gz", "rt"):
        g = json.loads(row)
        if g["kind"] != "regular" or int(g["date"][:4]) - (0 if int(g["date"][5:7]) >= 9 else 1) != year:
            continue
        for l in g["lines"]:
            if l[2] == team:
                save[l[0]] += l[3]

    def weighted(minutes):
        tot = defaultdict(float)
        covered = 0.0
        for pid, m in minutes.items():
            c = card(pid)
            if c is None:
                continue
            covered += m
            for f in FIELDS:
                tot[f] += m * float(getattr(c, f))
        return {f: tot[f] / covered for f in FIELDS}, covered / max(1.0, sum(minutes.values()))

    league = {abbr: weighted(m)[0] for abbr, m in real.items()}
    real_team, real_cov = weighted(real[team])
    save_team, save_cov = weighted(save)
    print(f"{team}: minutes with cards, real 2025-26 {real_cov:.0%}, save {year}-{str(year + 1)[2:]} {save_cov:.0%}")
    print("number        league mean  spread | real rotation (in spreads, rank) | save rotation (in spreads)")
    for f in FIELDS:
        vals = [league[t][f] for t in league]
        mu, sd = statistics.mean(vals), statistics.pstdev(vals)
        rank = 1 + sorted(vals, reverse=True).index(league[team][f])
        print(f"  {f:11s} {mu:8.3f} {sd:8.3f} | {real_team[f]:8.3f} ({(real_team[f] - mu) / sd:+5.2f}, {rank:2d}) |"
              f" {save_team[f]:8.3f} ({(save_team[f] - mu) / sd:+5.2f})")
    print("\nplayers: minutes share real -> save, then pressure, lanes, steal weight, block weight, rim, contain, closeout, rotation")
    ids = sorted(set(real[team]) | set(save), key=lambda pid: -(save.get(pid, 0) + real[team].get(pid, 0)))
    rt, st = sum(real[team].values()), sum(save.values())
    for pid in ids[:22]:
        c = card(pid)
        name = info.get(pid, {}).get("name", pid)
        nums = "no card" if c is None else " ".join(f"{float(getattr(c, f)):6.2f}" for f in ("press_d", "lanes_d", "stl_w", "blk_w", "rim_d", "contain_d", "closeout_d", "rot_d"))
        print(f"  {name:26s} {100 * real[team].get(pid, 0) / rt:5.1f}% -> {100 * save.get(pid, 0) / st:5.1f}%   {nums}")


if __name__ == "__main__":
    main()
