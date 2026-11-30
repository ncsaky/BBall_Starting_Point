#!/usr/bin/env python3
"""Betting test for Stage 2 under given loop settings (research): winners (Brier, log loss), spreads, totals.

  PYTHONPATH=src .venv/bin/python scripts/research/s2_betting_pair.py --seeds 1001 2001 --runs 20 --set three_d=.42
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", nargs="+", type=int, default=[1001, 2001])
    ap.add_argument("--runs", type=int, default=20)
    ap.add_argument("--set", nargs="*", default=[])
    ap.add_argument("--engine", default="stage2")
    ap.add_argument("--out")
    args = ap.parse_args()
    from nba_gm_data.sim import validate_season_probabilities
    from nba_gm_data.stage2 import game as G
    settings = {k: float(v) for k, v in (item.split("=") for item in args.set)}
    G.LOOP.update(settings)
    rows = {}
    for seed in args.seeds:
        summary = validate_season_probabilities(ROOT, runs=args.runs, seed=seed, engine=args.engine)["summary"]
        keep = {k: v for k, v in summary.items() if isinstance(v, (int, float))}
        rows[seed] = keep
        print(seed, json.dumps(keep), flush=True)
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps({"settings": settings, "runs": args.runs, "seeds": rows}, indent=1))
