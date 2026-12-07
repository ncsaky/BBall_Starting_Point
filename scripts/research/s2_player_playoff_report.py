#!/usr/bin/env python3
"""Report each player's playoff change in Stage 2 (PLAYOFF-TRANSLATE) from s2_player_playoff_change.py's combined file.

For each player with enough minutes both ways: Game Score per 36 (Hollinger), true shooting, points, free throws and
assists per 36, and his team's on-court margin per 48, regular against playoff rules. The league-wide part of the change
(every player slows down and shoots worse) is removed by regressing the change on the regular-season level, as for real
playoffs (knicks-harden-values.md); what is left is his translatability. Stability: the same residual from the odd and
the even seeds, correlated across players.

    PYTHONPATH=src .venv/bin/python scripts/research/s2_player_playoff_report.py output/playoff-translate/players.json \\
        [--names "James Harden" "Jalen Brunson"] [--min-minutes 2000] [--json output/playoff-translate/report.json]
"""
from __future__ import annotations

import argparse
import json
import statistics
from pathlib import Path


def game_score(r):
    return (r["points"] + 0.4 * r["fgm"] - 0.7 * r["fga"] - 0.4 * (r["fta"] - r["ftm"]) + 0.7 * r["offensive_rebounds"]
            + 0.3 * r["defensive_rebounds"] + r["steals"] + 0.7 * r["assists"] + 0.7 * r["blocks"]
            - 0.4 * r["personal_fouls"] - r["turnovers"])


def measures(r):
    m = r["minutes"] or 1.0
    att = r["fga"] + 0.44 * r["fta"]
    return {"gs36": game_score(r) / m * 36, "ts": r["points"] / (2 * att) if att else 0.0,
            "pts36": r["points"] / m * 36, "fta36": r["fta"] / m * 36, "ast36": r["assists"] / m * 36,
            "net48": (r["on_court_points_for"] - r["on_court_points_against"]) / m * 48}


def add(rows):
    out = {}
    for r in rows:
        for k, v in r.items():
            out[k] = out.get(k, 0.0) + v
    return out


def fit_line(xs, ys, ws):
    mx = sum(w * x for w, x in zip(ws, xs)) / sum(ws)
    my = sum(w * y for w, y in zip(ws, ys)) / sum(ws)
    b = sum(w * (x - mx) * (y - my) for w, x, y in zip(ws, xs, ys)) / sum(w * (x - mx) ** 2 for w, x in zip(ws, xs))
    return my - b * mx, b


def corr(a, b):
    ma, mb = statistics.mean(a), statistics.mean(b)
    num = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    den = (sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b)) ** 0.5
    return num / den if den else 0.0


def residuals(players, seeds, min_minutes):
    """{pid: (regular gs36, change, residual, minutes)} from the given seeds."""
    base = {}
    for pid, by_seed in players.items():
        reg = add(by_seed[s]["regular"] for s in seeds if s in by_seed and "regular" in by_seed[s])
        po = add(by_seed[s]["playoffs"] for s in seeds if s in by_seed and "playoffs" in by_seed[s])
        if not reg or not po or min(reg["minutes"], po["minutes"]) < min_minutes:
            continue
        r, p = measures(reg), measures(po)
        base[pid] = (r["gs36"], p["gs36"] - r["gs36"], min(reg["minutes"], po["minutes"]), r, p)
    if len(base) < 3:
        return {}, (0.0, 0.0)
    a, b = fit_line([v[0] for v in base.values()], [v[1] for v in base.values()], [v[2] for v in base.values()])
    return {pid: (v[0], v[1], v[1] - (a + b * v[0]), v[2], v[3], v[4]) for pid, v in base.items()}, (a, b)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("combined")
    ap.add_argument("--names", nargs="*", default=[])
    ap.add_argument("--min-minutes", type=float, default=2000.0)
    ap.add_argument("--json")
    args = ap.parse_args()
    data = json.loads(Path(args.combined).read_text())
    names, players = data["names"], data["totals"]
    seeds = sorted({s for by_seed in players.values() for s in by_seed}, key=int)
    full, (a, b) = residuals(players, seeds, args.min_minutes)
    odd, _ = residuals(players, [s for s in seeds if int(s) % 2], args.min_minutes / 2)
    even, _ = residuals(players, [s for s in seeds if not int(s) % 2], args.min_minutes / 2)
    both = [pid for pid in full if pid in odd and pid in even]
    split = corr([odd[p][2] for p in both], [even[p][2] for p in both]) if len(both) >= 3 else 0.0
    reliability = 2 * split / (1 + split) if split > -1 else 0.0
    changes = [v[1] for v in full.values()]
    res = sorted(v[2] for v in full.values())
    print(f"{len(full)} players with {args.min_minutes:.0f}+ minutes each way over {len(seeds)} seeds")
    print(f"Game Score per 36, playoff minus regular: median {statistics.median(changes):+.2f}; expected change "
          f"= {a:+.2f} {b:+.3f} x regular level")
    print(f"translatability (change beyond expected): 10th pct {res[len(res) // 10]:+.2f}, 90th pct "
          f"{res[len(res) * 9 // 10]:+.2f}")
    print(f"stability: odd vs even seeds r = {split:.2f} over {len(both)} players (full-sample reliability ~{reliability:.2f})")
    ranked = sorted(full, key=lambda p: full[p][2])
    print("\nlargest drops beyond expected:")
    for pid in ranked[:12]:
        v = full[pid]
        print(f"  {names[pid][0]:24s} {names[pid][1]}  reg {v[0]:5.1f}  change {v[1]:+5.2f}  beyond {v[2]:+5.2f}  "
              f"TS {v[4]['ts']*100:4.1f}->{v[5]['ts']*100:4.1f}  FTA/36 {v[4]['fta36']:4.1f}->{v[5]['fta36']:4.1f}")
    print("\nbest hold-up:")
    for pid in ranked[-12:]:
        v = full[pid]
        print(f"  {names[pid][0]:24s} {names[pid][1]}  reg {v[0]:5.1f}  change {v[1]:+5.2f}  beyond {v[2]:+5.2f}  "
              f"TS {v[4]['ts']*100:4.1f}->{v[5]['ts']*100:4.1f}  FTA/36 {v[4]['fta36']:4.1f}->{v[5]['fta36']:4.1f}")
    if args.names:
        print("\nasked for:")
        for name in args.names:
            pid = next((p for p in full if names[p][0].startswith(name)), None)
            if not pid:
                print(f"  {name}: not enough minutes")
                continue
            v = full[pid]
            print(f"  {names[pid][0]:24s} reg {v[0]:5.1f}  change {v[1]:+5.2f}  beyond {v[2]:+5.2f} "
                  f"(rank {ranked.index(pid) + 1} of {len(ranked)}, worst first)  odd {odd.get(pid, (0, 0, 0))[2]:+.2f} "
                  f"even {even.get(pid, (0, 0, 0))[2]:+.2f}")
    if args.json:
        Path(args.json).write_text(json.dumps({pid: {"name": names[pid][0], "team": names[pid][1], "regular_gs36": v[0],
                                                     "change": v[1], "beyond_expected": v[2], "minutes": v[3]}
                                               for pid, v in full.items()}, indent=1))


if __name__ == "__main__":
    main()
