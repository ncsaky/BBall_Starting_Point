#!/usr/bin/env python3
"""Stage 2's playoff group effects, measured the way the real ones are (PLAYOFF-TRANSLATE).

Reads s2_player_playoff_change.py's combined file. Each player's style comes from his Stage 2 regular-season totals
(all seeds); his playoff change is the playoff version minus the regular version of the same games. The same
regression as scripts/research/playoff_style_effects.py (standardized styles plus level, weighted by minutes) gives the
engine's effect per standard step of each style, printed next to the real 2013-14 to 2025-26 effects.

    PYTHONPATH=src .venv/bin/python scripts/research/s2_style_effects.py output/playoff-translate/players.json \\
        [--real output/playoff-translate/style_effects.json]
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import playoff_style_effects as pse  # noqa: E402

SHOW = ("Game Score per 36", "points per 36 (relative)", "true shooting", "free-throw rate")


def engine_rows(path, min_minutes=1500.0):
    data = json.loads(Path(path).read_text())
    rows = []
    for pid, by_seed in data["totals"].items():
        reg, po = {}, {}
        for seed in by_seed.values():
            for target, key in ((reg, "regular"), (po, "playoffs")):
                for k, v in (seed.get(key) or {}).items():
                    target[k] = target.get(k, 0.0) + v
        if min(reg.get("minutes", 0), po.get("minutes", 0)) < min_minutes:
            continue
        style = pse.box_style([reg])
        if style:
            rows.append({"player": data["names"][pid][0], "weight": min(po["minutes"], 4000.0), "style": style,
                         "out": pse.outcomes(reg, po), "season": "x"})
    return rows


def effects(rows):
    keys = list(rows[0]["style"])
    mean = {k: sum(r["style"][k] for r in rows) / len(rows) for k in keys}
    sd = {k: math.sqrt(sum((r["style"][k] - mean[k]) ** 2 for r in rows) / len(rows)) or 1.0 for k in keys}
    out = {}
    for ok in SHOW:
        data = [r for r in rows if ok in r["out"]]
        fit = pse.solve([[1.0] + [(r["style"][k] - mean[k]) / sd[k] for k in keys] for r in data],
                        [r["out"][ok] for r in data], [r["weight"] for r in data])
        out[ok] = {"league": fit[0], **{k: fit[i] for i, k in enumerate(keys, start=1)}}
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("combined")
    ap.add_argument("--real", default="output/playoff-translate/style_effects.json")
    args = ap.parse_args()
    eng = effects(engine_rows(args.combined))
    real = {}
    if Path(args.real).exists():
        rep = json.loads(Path(args.real).read_text())[0]
        for ok, o in rep["outcomes"].items():
            real[ok] = {"league": o["league_mean_change"], **{e["style"]: e["effect_per_sd"] for e in o["effects"]}}
    for ok in SHOW:
        print(f"\n{ok}:  {'engine':>9s} {'real':>9s}")
        for k, v in eng[ok].items():
            print(f"  {k:34s} {v:+9.4f} {real.get(ok, {}).get(k, float('nan')):+9.4f}")


if __name__ == "__main__":
    main()
