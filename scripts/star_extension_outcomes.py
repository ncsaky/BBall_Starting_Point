#!/usr/bin/env python3
"""STAR-FA-PRICES: what extension-eligible stars did in one league year of a hands-off run.

Eligible players come from the extension candidates at the start of the league year (``--start`` snapshot); stars
are the top ``--top`` by displayed overall then. The outcome comes from the later snapshot's log: extended (AI), or
not (with the price the current rule quotes him and whether he waits for free agency).

  PYTHONPATH=src .venv/bin/python scripts/star_extension_outcomes.py START.json.gz END.json.gz [--top 40]
"""
from __future__ import annotations

import argparse
import gzip
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("start")
    parser.add_argument("end")
    parser.add_argument("--top", type=int, default=40)
    args = parser.parse_args()
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.contract_ai import extension_candidates_report, with_extension_context
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, player_display_attribute_summary
    canonical = load_app_canonical(ROOT)
    start = ensure_league_save_defaults(json.loads(gzip.open(args.start).read()), canonical)
    end = json.loads(gzip.open(args.end).read())
    active = with_extension_context(canonical_with_save(canonical, start))
    overall = {p["id"]: float(player_display_attribute_summary(active, p["id"]).get("overall") or 0) for p in active["players"]}
    line = sorted(overall.values(), reverse=True)[args.top - 1]
    lo = str(start["state"]["current_date"])
    extended = {}
    for log in end.get("transaction_logs", []):
        if log.get("transaction_type") == "extension" and str(log.get("date")) >= lo:
            c = (log.get("assets") or {}).get("contract") or {}
            extended[(log.get("assets") or {}).get("player_id")] = (log.get("date"), round(float(c.get("annual_salary") or 0) / 1e6, 1))
    rows = []
    for c in extension_candidates_report(active).get("candidates", []):
        pid = c.get("player_id")
        if c.get("eligible") and overall.get(pid, 0) >= line:
            rows.append((overall[pid], c.get("name") or pid, c.get("extension_kind"), extended.get(pid)))
    n = sum(1 for r in rows if r[3])
    print(f"stars (top {args.top}, overall >= {line:.1f}) eligible: {len(rows)}; extended: {n}; did not: {len(rows) - n}")
    for r in sorted(rows, reverse=True):
        print(f"  {r[1]:<26} ovr {r[0]:>5.1f} {r[2]:<13} {'extended ' + str(r[3]) if r[3] else 'no extension'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
