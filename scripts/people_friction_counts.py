#!/usr/bin/env python3
"""PLAYERS-AS-PEOPLE slice 5: count teammate tension, feuds and their endings per season in finished saves.

Reads each save's ``player_people.friction_events`` (teammates.monthly_friction) and the ladder's trade requests over
a teammate, and prints a table per season (league-wide and the user's team), plus what built the friction.

  PYTHONPATH=src .venv/bin/python scripts/people_friction_counts.py output/people5/run1/*.json [--json out.json]
"""
from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path


def season_of(day: str) -> str:
    year, month = int(day[:4]), int(day[5:7])
    start = year if month >= 7 else year - 1
    return f"{start}-{str(start + 1)[2:]}"


def counts(save: dict) -> dict[str, dict[str, int]]:
    book = save.get("player_people") or {}
    out: dict[str, Counter] = defaultdict(Counter)
    for event in book.get("friction_events") or []:
        season = season_of(str(event.get("date")))
        to, why = event.get("to"), event.get("why")
        key = {"tension": "tension", "feud": "feud", "showdown": "him or me" if why != "asks_out" else "asked out (date passed)",
               "over": f"ended ({why})", "none": "tension eased"}.get(to, str(to))
        out[season][key] += 1
        if to == "feud" and why == "skipped":
            out[season]["feud (skipped tension)"] += 1
        if event.get("user_team"):
            out[season][f"your team: {key}"] += 1
        if to in ("tension", "feud") and event.get("source"):
            out[season][f"built by {event['source']} ({to})"] += 1
    for event in book.get("events") or []:
        if event.get("concern") == "teammate" and event.get("to") == "wants_out":
            out[season_of(str(event.get("date")))]["trade requests over a teammate"] += 1
    live = [row for row in (book.get("friction") or {}).values() if row.get("stage") in ("tension", "feud", "showdown")]
    if live:
        out["live at the end"]["pairs"] = len(live)
    return {season: dict(sorted(c.items())) for season, c in sorted(out.items())}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("saves", nargs="+")
    parser.add_argument("--json")
    args = parser.parse_args()
    report = {}
    for path in args.saves:
        report[path] = counts(json.loads(Path(path).read_text()))
        print(f"\n{path}")
        for season, row in report[path].items():
            print(f"  {season}: " + ", ".join(f"{k} {v}" for k, v in row.items()))
    if args.json:
        Path(args.json).write_text(json.dumps(report, indent=1) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
