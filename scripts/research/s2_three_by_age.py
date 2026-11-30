#!/usr/bin/env python3
"""S2-READINESS: who takes the shots, by age, season by season in a multi-season run (scripts/s2_multiseason.py).

For each regular season of a run folder: the league's share of shots from three, split into opening-day and generated
players, and by age band (share of the league's shots, three share, and for opening-day players the shot-weighted
opening-day habit, which shows how much of a change is only "who shoots"). The last table is the real 2025-26 league
by the same age bands (data/research/player_career_stats.json).

  PYTHONPATH=src .venv/bin/python scripts/research/s2_three_by_age.py output/s2r/base-stage2 [more run folders]
"""
from __future__ import annotations

import gzip
import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
BANDS = ((0, 22, "19-22"), (23, 25, "23-25"), (26, 28, "26-28"), (29, 31, "29-31"), (32, 99, "32+"))


def band(age: float) -> str:
    return next(label for lo, hi, label in BANDS if lo <= int(age) <= hi)


def season_of(day: str) -> int:
    year, month = int(day[:4]), int(day[5:7])
    return year if month >= 9 else year - 1


def age_on(birthdate: str, year: int) -> int:
    """Age on 1 February of the season that started in `year`."""
    by, bm, bd = int(birthdate[:4]), int(birthdate[5:7]), int(birthdate[8:10])
    return year + 1 - by - (1 if (bm, bd) > (2, 1) else 0)


def birthdates(run: Path) -> tuple[dict[str, str], set[str]]:
    universe = json.loads((ROOT / "data/canonical/universe_2026_27_offseason.json").read_text())
    born = {p["id"]: str(p["birthdate"]) for p in universe["players"] if p.get("birthdate")}
    opening = set(born)
    save_file = next((run / "saves").glob("*.json"))
    save = json.loads(save_file.read_text())
    start = int(str(save["meta"]["season"])[:4])
    for p in save.get("generated_players") or []:
        if p.get("birthdate"):
            born[p["id"]] = str(p["birthdate"])
        elif p.get("age") is not None:
            # age as stored when generated; good to within a year for the bands
            year = int(str(p.get("draft_year") or p.get("generated_season") or start)[:4])
            born[p["id"]] = f"{year - int(p['age'])}-07-01"
    return born, opening


def habits() -> dict[str, float]:
    from nba_gm_data.stage2.game_contexts import league_flat_inputs
    out = {}
    for pid, flat in league_flat_inputs(ROOT).items():
        regions = [max(0.0, float(flat.get(f"T02.{r}", .25))) for r in ("rim", "short_paint", "midrange", "three")]
        out[pid] = regions[3] / (sum(regions) or 1.0)
    return out


def analyse(run: Path) -> None:
    born, opening = birthdates(run)
    habit = habits()
    # season -> player -> [fga, fg3a, minutes]
    totals: dict[int, dict[str, list[float]]] = defaultdict(lambda: defaultdict(lambda: [0.0, 0.0, 0.0]))
    with gzip.open(run / "games.jsonl.gz", "rt") as handle:
        for row in handle:
            game = json.loads(row)
            if game["kind"] != "regular":
                continue
            season = season_of(game["date"])
            for line in game["lines"]:
                t = totals[season][line[0]]
                t[0] += line[10]
                t[1] += line[12]
                t[2] += line[3]
    print(f"\n== {run} ==")
    for season in sorted(totals):
        rows = totals[season]
        fga = sum(t[0] for t in rows.values())
        fg3 = sum(t[1] for t in rows.values())
        minutes = sum(t[2] for t in rows.values())
        op = [(pid, t) for pid, t in rows.items() if pid in opening]
        gen = [(pid, t) for pid, t in rows.items() if pid not in opening]
        def share(group):
            g_fga = sum(t[0] for _, t in group)
            return g_fga / fga, (sum(t[1] for _, t in group) / g_fga if g_fga else 0.0), sum(t[2] for _, t in group) / minutes
        o, g = share(op), share(gen)
        op_habit = sum(t[0] * habit.get(pid, 0.0) for pid, t in op if pid in habit) / max(1.0, sum(t[0] for pid, t in op if pid in habit))
        ages = [(age_on(born[pid], season), t) for pid, t in rows.items() if pid in born]
        mean_age = sum(a * t[0] for a, t in ages) / max(1.0, sum(t[0] for _, t in ages))
        print(f"\nseason {season}-{str(season + 1)[2:]}: three share {fg3 / fga:.3f}; shot-weighted age {mean_age:.2f}"
              f" (ages known for {sum(t[0] for _, t in ages) / fga:.0%} of shots)")
        print(f"  opening-day players: {o[0]:.1%} of shots, {o[2]:.1%} of minutes, three share {o[1]:.3f},"
              f" shot-weighted opening-day habit {op_habit:.3f}")
        print(f"  generated players:   {g[0]:.1%} of shots, {g[2]:.1%} of minutes, three share {g[1]:.3f}")
        print("  band    all: shots  minutes  three | opening-day: shots  three  habit")
        for _, _, label in BANDS:
            sel = [(pid, t) for pid, t in rows.items() if pid in born and band(age_on(born[pid], season)) == label]
            s_fga = sum(t[0] for _, t in sel)
            s_op = [(pid, t) for pid, t in sel if pid in opening and pid in habit]
            o_fga = sum(t[0] for _, t in s_op)
            print(f"  {label:6s}     {s_fga / fga:6.1%}  {sum(t[2] for _, t in sel) / minutes:6.1%}"
                  f"  {(sum(t[1] for _, t in sel) / s_fga if s_fga else 0):.3f} |"
                  f"       {o_fga / fga:6.1%}  {(sum(t[1] for _, t in s_op) / o_fga if o_fga else 0):.3f}"
                  f"  {(sum(t[0] * habit[pid] for pid, t in s_op) / o_fga if o_fga else 0):.3f}")


def real() -> None:
    career = json.loads((ROOT / "data/research/player_career_stats.json").read_text())["players"]
    universe = json.loads((ROOT / "data/canonical/universe_2026_27_offseason.json").read_text())
    by_espn = {str(p.get("espn_player_id")): p for p in universe["players"] if p.get("espn_player_id")}
    for season in ("2023-24", "2024-25", "2025-26"):
        rows = []
        for pid, rec in career.items():
            p = by_espn.get(str(rec.get("espn_player_id") or pid))
            line = next((s for s in rec["seasons"] if s["season"] == season), None)
            if p and p.get("birthdate") and line and line.get("fga"):
                rows.append((age_on(str(p["birthdate"]), int(season[:4])), line["fga"], line["fg3a"] or 0.0, line.get("minutes") or 0.0))
        fga, minutes = sum(r[1] for r in rows), sum(r[3] for r in rows)
        print(f"\nreal {season} (players still in the league in 2026): three share {sum(r[2] for r in rows) / fga:.3f};"
              f" shot-weighted age {sum(r[0] * r[1] for r in rows) / fga:.2f}")
        for _, _, label in BANDS:
            sel = [r for r in rows if band(r[0]) == label]
            s = sum(r[1] for r in sel)
            print(f"  {label:6s}     {s / fga:6.1%}  {sum(r[3] for r in sel) / minutes:6.1%}  {sum(r[2] for r in sel) / s:.3f}")


if __name__ == "__main__":
    for folder in sys.argv[1:]:
        analyse(Path(folder).resolve())
    real()
