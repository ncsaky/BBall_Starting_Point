#!/usr/bin/env python3
"""TEAM-STRENGTH-1202: today's team strength (old blend) against the Stage 2 one, on league copies from Stage 2 runs.

For every snapshot a team_strength_census.py run kept (opening night, Dec 20, Feb 10 of each season), builds the
computer teams' strategic states twice (NBA_GM_OLD_TEAM_STRENGTH=1, then 0) and compares each team's strength with
what it then did in Stage 2: its point margin per game over the rest of that regular season (games.jsonl.gz). Prints
correlation and the average miss (in points of margin and in wins over 82, after the straight line that best maps each
estimate onto the margin), the window labels that change at opening night, and named teams. The run's own user team is
left out (it plays a fixed minutes plan).

  PYTHONPATH=src .venv/bin/python scripts/research/team_strength_check.py output/tsc-a output/tsc-b --out output/ts/check.json
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import statistics as st
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
WINS_PER_POINT = 2.7   # wins over 82 per point of margin


def corr(xs, ys):
    mx, my = st.mean(xs), st.mean(ys)
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / ((sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys)) ** .5)


def fitted_miss(xs, ys):
    c = corr(xs, ys)
    mx, my = st.mean(xs), st.mean(ys)
    slope = c * st.pstdev(ys) / st.pstdev(xs)
    return st.mean(abs(my + slope * (x - mx) - y) for x, y in zip(xs, ys))


def rest_of_season(run: Path) -> dict[str, list[tuple[str, str, float, int]]]:
    """season start year -> [(date, team, margin, win)] for regular-season games."""
    out = defaultdict(list)
    with gzip.open(run / "games.jsonl.gz", "rt") as handle:
        for line in handle:
            g = json.loads(line)
            if g.get("kind") != "regular":
                continue
            year = int(g["date"][:4]) - (0 if int(g["date"][5:7]) >= 9 else 1)
            d = float(g["home_score"]) - float(g["away_score"])
            out[year].append((g["date"], g["home"], d, int(d > 0)))
            out[year].append((g["date"], g["away"], -d, int(d < 0)))
    return out


def states(canonical_base, save, mode: str):
    from nba_gm_data import transactions as tx
    from nba_gm_data.save import canonical_with_save
    os.environ["NBA_GM_OLD_TEAM_STRENGTH"] = "1" if mode == "old" else "0"
    active = canonical_with_save(canonical_base, save)
    context = tx.with_transaction_context(active)
    return {s["team_id"]: {"strength": float(s["contention_ceiling"]), "label": s.get("window_phase"),
                           "rank": s.get("league_rank")} for s in context["team_strategic_states"]}, active


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("runs", nargs="+")
    ap.add_argument("--out")
    args = ap.parse_args()
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.save import ensure_league_save_defaults
    base = load_app_canonical(ROOT)
    rows = []
    for run_name in args.runs:
        run = Path(run_name)
        games = rest_of_season(run)
        meta = json.loads((run / "run_meta.json").read_text())
        for path in sorted((run / "snapshots").glob("*.json.gz")):
            save = ensure_league_save_defaults(json.load(gzip.open(path, "rt")), base)
            user = (save.get("meta") or {}).get("user_team_id")
            today = str(save["state"]["current_date"])
            year = int(str(save["meta"]["season"])[:4])
            old, active = states(base, save, "old")
            new, _ = states(base, save, "new")
            abbrev = {t["id"]: t["abbrev"] for t in active["teams"]}
            rest = defaultdict(lambda: [0.0, 0, 0])
            for day, team, margin, win in games.get(year, []):
                if day >= today:
                    r = rest[team]
                    r[0] += margin
                    r[1] += 1
                    r[2] += win
            for team_id in old:
                if team_id == user or not rest[team_id][1]:
                    continue
                r = rest[team_id]
                rows.append({"run": run.name, "seed": meta.get("seed"), "snapshot": path.name.split(".")[0],
                             "kind": path.name.split("_")[1].split(".")[0], "season": year, "team": abbrev[team_id],
                             "old": old[team_id]["strength"], "new": new[team_id]["strength"],
                             "old_label": old[team_id]["label"], "new_label": new[team_id]["label"],
                             "old_rank": old[team_id]["rank"], "new_rank": new[team_id]["rank"],
                             "margin": r[0] / r[1], "win_pct": r[2] / r[1], "games": r[1]})
            print(f"{run.name} {path.name}: {len(old)} teams", flush=True)
    if args.out:
        Path(args.out).write_text(json.dumps(rows, indent=0))
    report(rows)
    return 0


def report(rows):
    print("\nAgainst the rest of the season's Stage 2 margin (pooled; miss after the best straight line):")
    print("snapshots        n    old r  new r   old miss  new miss (points; wins over 82)")
    for kind in ("opening", "dec", "feb", "all"):
        sel = [r for r in rows if kind == "all" or r["kind"] == kind]
        if len(sel) < 5:
            continue
        y = [r["margin"] for r in sel]
        o, n = [r["old"] for r in sel], [r["new"] for r in sel]
        mo, mn = fitted_miss(o, y), fitted_miss(n, y)
        print(f"{kind:12s} {len(sel):5d}   {corr(o, y):.3f}  {corr(n, y):.3f}   {mo:.2f} ({mo * WINS_PER_POINT:.1f})"
              f"  {mn:.2f} ({mn * WINS_PER_POINT:.1f})")
    opening = [r for r in rows if r["kind"] == "opening"]
    if opening:
        changed = sum(r["old_label"] != r["new_label"] for r in opening)
        print(f"\nOpening-night labels changed: {changed} of {len(opening)} team-seasons")
        moves = defaultdict(int)
        for r in opening:
            if r["old_label"] != r["new_label"]:
                moves[(r["old_label"], r["new_label"])] += 1
        for (a, b), k in sorted(moves.items(), key=lambda kv: -kv[1]):
            print(f"   {a} -> {b}: {k}")


if __name__ == "__main__":
    raise SystemExit(main())
