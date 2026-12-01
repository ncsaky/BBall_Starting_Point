#!/usr/bin/env python3
"""STAR-FA-PRICES: free-agent signings of a hands-off run's summers, split by kind of deal and by displayed overall.

For each summer: first-year salaries of every signing June-September (as ``star_fa_report.py`` counts them), grouped
into re-signings with the old team, open-market deals and automatic roster fills, then the re-signings and
open-market deals by the player's displayed overall (count and median, lowest and highest salary). Answers the
TEN-SEASON-2 finding that free agents rated 60 to 70 all signed for about $15M.

  PYTHONPATH=src .venv/bin/python scripts/star_fa_bands.py output/star-fa-after-2 [--json out.json]
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from star_fa_report import SIGNING_TYPES, load, salary_of, snapshot_index  # noqa: E402

KINDS = {"ai_re_signing": "re-signing", "re_signing": "re-signing", "qualifying_offer_accepted": "re-signing",
         "offer_sheet_matched": "re-signing", "auto_depth_signing": "roster fill"}
BANDS = ((84, 200, "84+"), (80, 84, "80-84"), (76, 80, "76-80"), (72, 76, "72-76"), (0, 72, "under 72"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("run")
    parser.add_argument("--json")
    args = parser.parse_args()
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, player_display_attribute_summary
    canonical = load_app_canonical(Path(__file__).resolve().parents[1])
    snaps = snapshot_index(Path(args.run))
    out = []
    for year in sorted({int(d[:4]) for _, _, d, _ in snaps}):
        summer = [s for s in snaps if f"{year}-06-15" <= s[2] <= f"{year}-10-10"]
        if not summer:
            continue
        save = ensure_league_save_defaults(load(summer[-1][3]), canonical)
        active = canonical_with_save(canonical, save)
        rows = []
        for log in save.get("transaction_logs", []):
            kind = log.get("transaction_type") or log.get("type")
            if kind not in SIGNING_TYPES or not f"{year}-06-01" <= str(log.get("date") or "") <= f"{year}-09-30":
                continue
            salary, years, _route, pid = salary_of(log)
            pid = pid or (log.get("assets") or {}).get("player_id")
            if not pid:
                continue
            try:
                overall = float(player_display_attribute_summary(active, pid).get("overall") or 0.0)
            except Exception:  # noqa: BLE001 - a player the summary can't rate
                overall = 0.0
            rows.append({"kind": KINDS.get(kind, "open market"), "salary_m": round(salary / 1e6, 1), "overall": overall})
        summary = {"year": year, "total_m": round(sum(r["salary_m"] for r in rows), 1), "by_kind": {}, "by_overall": {}}
        for kind in ("re-signing", "open market", "roster fill"):
            group = [r["salary_m"] for r in rows if r["kind"] == kind]
            summary["by_kind"][kind] = {"deals": len(group), "total_m": round(sum(group), 1)}
        for lo, hi, label in BANDS:
            group = sorted(r["salary_m"] for r in rows if r["kind"] != "roster fill" and lo <= r["overall"] < hi)
            if group:
                summary["by_overall"][label] = {"deals": len(group), "median_m": round(statistics.median(group), 1),
                                                "low_m": group[0], "high_m": group[-1]}
        out.append(summary)
        print(json.dumps(summary))
    if args.json:
        Path(args.json).write_text(json.dumps(out, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
