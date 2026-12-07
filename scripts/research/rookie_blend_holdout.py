#!/usr/bin/env python3
"""ROOKIE-EVIDENCE-1203: how much should a rookie's real games count against his pre-NBA projection?

A first attempt compared a rookie's box plus-minus with his impact in the SAME season, so the luck in those games sat
on both sides and the games looked more telling than they are. Here the games are judged by what came after: rookie
season box plus-minus (converted to LEBRON units) and the leave-one-draft-out projection against the player's impact
in his NEXT season.

    (next season - projection) = growth + w(n) * (seen - projection),   w(n) = n / (n + k)

    PYTHONPATH=src python3 scripts/research/rookie_blend_holdout.py
"""
from __future__ import annotations

import csv
import json
import random
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "research"))
sys.path.insert(0, str(ROOT / "src"))

import rookie_fit as rf  # noqa: E402
import rookie_fit2 as r2  # noqa: E402

GRID = list(range(0, 1000, 50)) + list(range(1000, 4000, 100)) + list(range(4000, 12001, 500))


def fit_k(rows):
    """rows: (minutes, seen - prior, next - prior, weight). Best k with a free growth intercept."""
    best = None
    tw = sum(r[3] for r in rows)
    for k in GRID:
        e = [(y - m / (m + k) * x, w) for m, x, y, w, *_ in rows]
        g = sum(v * w for v, w in e) / tw
        sse = sum(w * (v - g) ** 2 for v, w in e) / tw
        if best is None or sse < best[0]:
            best = (sse, k, g)
    return best


def slope(rows):
    tw = sum(r[3] for r in rows)
    mx, my = sum(r[1] * r[3] for r in rows) / tw, sum(r[2] * r[3] for r in rows) / tw
    return sum(r[3] * (r[1] - mx) * (r[2] - my) for r in rows) / sum(r[3] * (r[1] - mx) ** 2 for r in rows)


def main() -> None:
    nxt = {}
    with rf.LEBRON_CSV.open(newline="", encoding="utf-8") as handle:
        for r in csv.DictReader(handle):
            nxt[(int(r["Season"]), rf.key(r["Player"]))] = (float(r["LEBRON"]), float(r["O-LEBRON"]), float(r["D-LEBRON"]),
                                                            float(r["MPG"]))
    bref, _, _ = rf.load_nba()
    examples, _, _, _ = rf.assemble()
    r2.attach_boards(examples, r2.load_board_history())
    cols = r2.MODELS["college_slot"]
    prior = {f: r2.loyo_pred(examples, f, cols, 30) for f in ("lebron", "o", "d")}
    classes = json.loads((ROOT / "data/research/rookie_real_lines.json").read_text())["classes"]
    sides = {(int(s), rf.key(r["name"])): (r.get("obpm"), r.get("dbpm")) for s, rs in classes.items() for r in rs}
    conv = r2.load_early()["conversion"]
    big = [e for e in examples if e.get("bpm") is not None and e.get("lebron") is not None and e["minutes"] >= 1000]
    s = statistics.pstdev(e["lebron"] for e in big) / statistics.pstdev(e["bpm"] for e in big)
    a = statistics.fmean(e["lebron"] for e in big) - s * statistics.fmean(e["bpm"] for e in big)

    data = {"total": [], "o": [], "d": []}
    for e in examples:
        k, y = rf.key(e["name"]), e["first_season"]
        after = nxt.get((y + 1, k))
        mins = (bref.get(k, {}).get(y + 1) or {}).get("minutes", 0)
        if e.get("bpm") is None or e["minutes"] < 100 or not after or mins < 300:
            continue
        w = mins / (mins + 750)
        bpm = max(-10, min(10, e["bpm"]))
        p = prior["lebron"][id(e)][1]
        data["total"].append((e["minutes"], a + s * bpm - p, after[0] - p, w, e["draft"]))
        got = sides.get((y, k))
        if got and got[0] is not None:
            for i, f in enumerate("od"):
                p = prior[f][id(e)][1]
                seen = conv[f][0] + conv[f][1] * max(-10, min(10, got[i]))
                data[f].append((e["minutes"], seen - p, after[1 + i] - p, w, e["draft"]))
    rng = random.Random(7)
    for name, rows in data.items():
        sse, k, g = fit_k(rows)
        drafts = sorted({r[4] for r in rows})
        by = {d: [r for r in rows if r[4] == d] for d in drafts}
        boots = sorted(fit_k([r for d in rng.choices(drafts, k=len(drafts)) for r in by[d]])[1] for _ in range(200))
        print(f"\n{name}: {len(rows)} rookies with a next season; best k {k} minutes (80% range {boots[20]}-{boots[179]}), "
              f"growth {g:+.2f}")
        for lo, hi in ((100, 500), (500, 1000), (1000, 1600), (1600, 4000)):
            b = [r for r in rows if lo <= r[0] < hi]
            if len(b) > 15:
                m = statistics.fmean(r[0] for r in b)
                print(f"  {lo}-{hi} min n={len(b)} mean {m:.0f}: weight seen {slope(b):.2f}; "
                      + ", ".join(f"k={q}: {m / (m + q):.2f}" for q in (550, 1500, k)))
        tw = sum(r[3] for r in rows)
        for q in (0, 550, 1000, 1500, 2000, 3000, 10 ** 9):
            e = [(y - m / (m + q) * x, w) for m, x, y, w, _ in rows]
            mu = sum(v * w for v, w in e) / tw
            print(f"    k={q:<10} next-season miss {(sum(w * (v - mu) ** 2 for v, w in e) / tw) ** 0.5:.4f}")


if __name__ == "__main__":
    main()
