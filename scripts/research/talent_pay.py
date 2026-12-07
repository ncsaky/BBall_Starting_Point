#!/usr/bin/env python3
"""TALENT-FLOW-1202: how many points of game margin each point of rated talent buys, season by season.

For each April snapshot cached by talent_flow.py: team talent two ways (the best ten by value on a typical rotation,
and as deployed: each player's value weighted by his coach's minutes), regressed against the team's least-squares
margin from that season's games. A falling slope with steady talent spread means the games compress talent
differences; a falling correlation means results follow value less.

Second table (pooled seasons two on): a team's as-deployed value split into the value its real players had on the
save's first day, the value new players (drafted or made up) had when they entered, and the change since for players 25
and under and over 25; each part's points of margin per point of value (least squares, centred per season).

  PYTHONPATH=src .venv/bin/python scripts/research/talent_pay.py RUN_DIR [RUN_DIR ...] [--cache output/talent-flow/cache]
"""
from __future__ import annotations

import argparse
import gzip
import json
import statistics
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "research"))
from talent_flow import TEMPLATE, season_srs, slope  # noqa: E402


def season_minutes(run: Path) -> dict[int, dict[str, dict[str, float]]]:
    """Regular-season minutes by season, team (abbreviation) and player, from the run's box scores."""
    out: dict[int, dict[str, dict[str, float]]] = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))
    for line in gzip.open(run / "games.jsonl.gz", "rt"):
        g = json.loads(line)
        if g.get("kind") != "regular":
            continue
        y, m = int(g["date"][:4]), int(g["date"][5:7])
        for row in g["lines"]:
            out[y if m >= 8 else y - 1][str(row[2])][row[0]] += float(row[3] or 0)
    return out


def team_values(snap: dict, skip: str, minutes: dict[str, dict[str, float]]) -> tuple[dict[str, float], dict[str, float]]:
    """Best ten on a typical rotation (April roster), and as deployed: every player who played for the team that
    season, his value weighted by his share of its minutes (five on the floor)."""
    ros = defaultdict(list)
    for p in snap["players"].values():
        if p["status"] == "roster" and p["team"] and p["team"] != skip and p["impact"] is not None:
            ros[p["team"]].append(p)
    best, deployed = {}, {}
    for team, ps in ros.items():
        best[team] = sum(m * v for m, v in zip(TEMPLATE, sorted((p["impact"] for p in ps), reverse=True))) / 48
        played = {pid: mins for pid, mins in (minutes.get(team) or {}).items()
                  if (snap["players"].get(pid) or {}).get("impact") is not None}
        total = sum(played.values())
        if total:
            deployed[team] = sum(mins * 5 / total * snap["players"][pid]["impact"] for pid, mins in played.items())
    return best, deployed


def solve(rows: list[list[float]], y: list[float]) -> list[float]:
    """Least squares by the normal equations (a handful of columns)."""
    n = len(rows[0])
    a = [[sum(r[i] * r[j] for r in rows) for j in range(n)] for i in range(n)]
    b = [sum(r[i] * v for r, v in zip(rows, y)) for i in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            f = a[j][i] / a[i][i]
            a[j] = [x - f * z for x, z in zip(a[j], a[i])]
            b[j] -= f * b[i]
    x = [0.0] * n
    for i in reversed(range(n)):
        x[i] = (b[i] - sum(a[i][k] * x[k] for k in range(i + 1, n))) / a[i][i]
    return x


def value_parts(runs: list[Path], cache: Path, skip: str) -> list[str]:
    parts = ("real players' first-day value", "new players' entry value", "change since, 25 and under",
             "change since, over 25")
    xs, ys, share = [], [], []
    for run in runs:
        snaps = sorted((json.loads(gzip.open(f, "rt").read()) for f in (cache / run.name).glob("*.flow.json.gz")),
                       key=lambda s: s["date"])
        if not snaps:
            continue
        first_day = snaps[0]["date"]
        first: dict[str, tuple[float, str]] = {}
        for snap in snaps:
            for pid, p in snap["players"].items():
                if p["impact"] is not None and pid not in first:
                    first[pid] = (p["impact"], snap["date"])
        srs, minutes = season_srs(run, skip), season_minutes(run)
        for snap in snaps:
            year = int(snap["date"][:4]) - 1
            if snap["phase"] == "preseason" or year <= int(first_day[:4]):
                continue
            games = srs.get(year) or {}
            block = []
            for team, played in (minutes.get(year) or {}).items():
                if team == skip or team not in games:
                    continue
                rows = [(pid, snap["players"][pid], m) for pid, m in played.items()
                        if (snap["players"].get(pid) or {}).get("impact") is not None and pid in first]
                total = sum(m for *_, m in rows)
                if not total:
                    continue
                w = {pid: m * 5 / total for pid, _, m in rows}
                orig = sum(w[pid] * first[pid][0] for pid, _, _ in rows if first[pid][1] == first_day)
                new = sum(w[pid] * first[pid][0] for pid, _, _ in rows if first[pid][1] != first_day)
                young = sum(w[pid] * (p["impact"] - first[pid][0]) for pid, p, _ in rows if p["age"] <= 25)
                older = sum(w[pid] * (p["impact"] - first[pid][0]) for pid, p, _ in rows if p["age"] > 25)
                share.append(sum(w[pid] for pid, _, _ in rows if first[pid][1] != first_day) / 5)
                block.append(([orig, new, young, older], games[team]))
            if block:
                means = [statistics.fmean(b[0][i] for b in block) for i in range(4)]
                my = statistics.fmean(b[1] for b in block)
                xs += [[v - m for v, m in zip(b[0], means)] for b in block]
                ys += [b[1] - my for b in block]
    if len(ys) < 10:
        return []
    coef = solve(xs, ys)
    out = ["", f"Pooled seasons two on ({len(ys)} team-seasons; new players' share of minutes {statistics.fmean(share):.0%}):",
           "", "| Part of a team's value | Points of margin per point | Spread across teams |", "|---|---:|---:|"]
    for i, name in enumerate(parts):
        out.append(f"| {name} | {coef[i]:.2f} | {statistics.pstdev(r[i] for r in xs):.2f} |")
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("runs", nargs="+")
    parser.add_argument("--cache", default=str(ROOT / "output" / "talent-flow" / "cache"))
    parser.add_argument("--skip", default="BKN")
    args = parser.parse_args()
    print("| Run | Season | Margin spread | Best-ten spread | Slope | Corr | As-deployed spread | Slope | Corr |")
    print("|---|---|---:|---:|---:|---:|---:|---:|---:|")
    for run in map(Path, args.runs):
        srs = season_srs(run, args.skip)
        minutes = season_minutes(run)
        for f in sorted((Path(args.cache) / run.name).glob("season_*_regular_end.flow.json.gz")):
            snap = json.loads(gzip.open(f, "rt").read())
            year = int(snap["date"][:4]) - 1
            games = srs.get(year) or {}
            best, deployed = team_values(snap, args.skip, minutes.get(year) or {})
            teams = [t for t in best if t in games and t in deployed]
            y = [games[t] for t in teams]
            row = [statistics.pstdev(y)]
            for values in (best, deployed):
                x = [values[t] for t in teams]
                row += [statistics.pstdev(x), slope(x, y), statistics.correlation(x, y)]
            print(f"| {run.name} | {year}-{(year + 1) % 100:02d} | " + " | ".join(f"{v:.2f}" for v in row) + " |")
    print("\n".join(value_parts(list(map(Path, args.runs)), Path(args.cache), args.skip)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
