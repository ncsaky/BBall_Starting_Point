#!/usr/bin/env python3
"""STAR-FA-PRICES: AI extensions in a hands-off run, by league year (July-June), kind and month, with the top
players' outcomes. ``extension_counts.py <run dir or save.json.gz> [--top 40]``"""
from __future__ import annotations

import collections
import gzip
import json
import sys
from pathlib import Path


def latest(path: Path) -> dict:
    if path.is_dir():
        path = sorted((path / "snapshots").glob("*.json.gz"))[-1]
    with gzip.open(path, "rb") as handle:
        return json.loads(handle.read())


def main() -> int:
    save = latest(Path(sys.argv[1]))
    by_year: dict = collections.defaultdict(lambda: collections.Counter())
    months: dict = collections.defaultdict(lambda: collections.Counter())
    rows = []
    for log in save.get("transaction_logs", []):
        if log.get("transaction_type") != "extension":
            continue
        ev = next((e for e in log.get("evaluations", []) if e.get("source") == "ai_extension"), None)
        if not ev:
            continue
        date = str(log.get("date"))
        year = int(date[:4]) if date[5:7] >= "07" else int(date[:4]) - 1
        by_year[year][ev.get("bucket")] += 1
        months[year][date[:7]] += 1
        c = (log.get("assets") or {}).get("contract") or {}
        rows.append((date, (log.get("assets") or {}).get("name"), ev.get("bucket"), round(float(c.get("annual_salary") or 0) / 1e6, 1),
                     c.get("original_contract_years") or c.get("years")))
    for year in sorted(by_year):
        print(f"league year {year}-{str(year + 1)[-2:]}: {dict(by_year[year])} total {sum(by_year[year].values())}")
        print("   by month:", dict(sorted(months[year].items())))
    print("\nbiggest:")
    for r in sorted(rows, key=lambda r: -r[3])[:25]:
        print("  ", r)
    return 0


if __name__ == "__main__":
    sys.exit(main())
