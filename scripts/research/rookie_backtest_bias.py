#!/usr/bin/env python3
"""ROOKIE-EVIDENCE-1203: does the rookie method have a consistent bias for some kind of player?

For drafted college players 2009-2025, the leave-one-draft-out projection (what the method would have said before
that draft, "ability if he plays") against the rookie impact he actually showed (LEBRON per 100, and box plus-minus),
rookies with 300+ minutes. Mean miss (actual - projected) by age, class, usage, height, pick, and production
bands. A bias would show as a band whose mean miss is far from 0 relative to its standard error.

    python3 scripts/research/rookie_backtest_bias.py [--field lebron|bpm|o|d]
"""
from __future__ import annotations

import argparse
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "research"))
sys.path.insert(0, str(ROOT / "src"))

import rookie_fit as rf  # noqa: E402
import rookie_fit2 as r2  # noqa: E402


def band_report(label, rows, key, edges):
    print(f"\n{label}")
    for lo, hi in zip(edges, edges[1:]):
        b = [r for r in rows if lo <= key(r) < hi]
        if len(b) < 6:
            continue
        miss = [r["miss"] for r in b]
        se = statistics.pstdev(miss) / len(b) ** 0.5
        print(f"  {lo:>6}-{hi:<6} n={len(b):3d}  mean miss {statistics.fmean(miss):+.2f}  (+-{se:.2f})  "
              f"{'<<' if abs(statistics.fmean(miss)) > 2 * se else ''}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--field", default="lebron")
    args = parser.parse_args()
    examples, _, _, _ = rf.assemble()
    r2.attach_boards(examples, r2.load_board_history())
    pred = r2.loyo_pred(examples, args.field, r2.MODELS["college_slot"], 30)
    rows = []
    for e in examples:
        if e.get(args.field) is None or e["minutes"] < r2.PLAYED_MIN:
            continue
        x = e["x"]
        rows.append({"miss": e[args.field] - pred[id(e)][1], "e": e, "x": x, "min": e["minutes"]})
    print(f"{args.field}: {len(rows)} rookies with 300+ minutes; mean miss {statistics.fmean(r['miss'] for r in rows):+.3f}; "
          f"rmse {(statistics.fmean(r['miss'] ** 2 for r in rows)) ** 0.5:.2f}")
    print("x keys:", sorted(rows[0]["x"].keys()))
    band_report("by age on draft day", rows, lambda r: r["x"]["age"], [18, 19.5, 20.5, 21.5, 22.5, 23.5, 30])
    for name in ("usg", "usage", "height", "obpm", "dbpm", "ast_rate", "ast"):
        if name in rows[0]["x"]:
            vals = sorted(r["x"][name] for r in rows)
            q = [vals[int(len(vals) * f / 5)] for f in range(5)] + [vals[-1] + 1]
            band_report(f"by {name} (fifths)", rows, lambda r, n=name: r["x"][n], q)
    band_report("by pick", rows, lambda r: r["e"]["pick"], [1, 4, 11, 21, 31, 46, 61])
    band_report("by minutes played", rows, lambda r: r["min"], [300, 600, 1000, 1500, 2000, 4000])
    # Older (23+) first-round college seniors specifically
    for lo, hi, label in ((22.5, 30, "age 22.5+"), (23.5, 30, "age 23.5+")):
        b = [r for r in rows if lo <= r["x"]["age"] < hi and r["e"]["pick"] <= 30]
        if b:
            m = [r["miss"] for r in b]
            print(f"\nfirst-round {label}: n={len(b)} mean miss {statistics.fmean(m):+.2f} (+-{statistics.pstdev(m) / len(b) ** 0.5:.2f})")


if __name__ == "__main__":
    main()
