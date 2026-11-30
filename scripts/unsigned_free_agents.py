#!/usr/bin/env python3
"""STAR-FA-PRICES: good free agents still unsigned when a hands-off run's market closes, and what each then signed for.

For each summer of a ``season_almanac_run.py`` run: the free agents rated ``--min-overall`` or more (displayed overall)
still in the pool at the September 1 (training camp) snapshot, with their last ask; then, from the October 1
(preseason) snapshot, the team, kind of deal and first-year salary each signed for, or "unsigned".

  PYTHONPATH=src .venv/bin/python scripts/unsigned_free_agents.py output/star-fa-after-2 [--min-overall 74] [--json out.json]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from star_fa_report import SIGNING_TYPES, load, salary_of, snapshot_index  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("run")
    parser.add_argument("--min-overall", type=float, default=74.0)
    parser.add_argument("--json")
    args = parser.parse_args()
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, player_display_attribute_summary
    canonical = load_app_canonical(Path(__file__).resolve().parents[1])
    snaps = snapshot_index(Path(args.run))
    out = []
    for year in sorted({int(d[:4]) for _, _, d, _ in snaps}):
        camp = next((s for s in snaps if s[1] == "training_camp" and s[2].startswith(str(year))), None)
        later = next((s for s in snaps if s[1] == "preseason" and s[2].startswith(str(year))), None)
        if not camp:
            continue
        save = ensure_league_save_defaults(load(camp[3]), canonical)
        active = canonical_with_save(canonical, save)
        names = {p["id"]: p.get("name") for p in active.get("players", [])}
        asks = (save.get("free_agency_state") or {}).get("player_asks_millions") or {}
        retired = set(save.get("retired_player_ids") or [])
        pool = []
        for pid in save.get("free_agent_player_ids", []):
            if pid in retired:
                continue
            try:
                overall = float(player_display_attribute_summary(active, pid).get("overall") or 0.0)
            except Exception:  # noqa: BLE001
                continue
            if overall >= args.min_overall:
                pool.append({"player": names.get(pid) or pid, "player_id": pid, "overall": round(overall, 1),
                             "last_ask_m": asks.get(pid), "old_team": None, "signed": "unsigned"})
        if later:
            after = load(later[3])
            for row in pool:
                for log in after.get("transaction_logs", []):
                    kind = log.get("transaction_type") or log.get("type")
                    salary, years, route, pid = salary_of(log)
                    pid = pid or (log.get("assets") or {}).get("player_id")
                    if kind in SIGNING_TYPES and pid == row["player_id"] and str(log.get("date") or "") >= f"{year}-06-01":
                        row["signed"] = {"team": (log.get("teams") or [None])[0], "kind": kind, "salary_m": round(salary / 1e6, 1),
                                         "years": years, "route": route, "date": log.get("date")}
        for row in pool:
            rights = [r.get("team_id") for r in save.get("re_signing_rights", []) if r.get("player_id") == row["player_id"]]
            row["old_team"] = rights[-1] if rights else None
        out.append({"year": year, "unsigned_at_camp": len(pool), "players": sorted(pool, key=lambda r: -r["overall"])})
        print(f"summer {year}: {len(pool)} free agents rated {args.min_overall:g}+ unsigned at {camp[2]}")
        for row in out[-1]["players"]:
            print(f"   {row['player']:<26} ovr {row['overall']:>5} old {row['old_team']} last ask {row['last_ask_m']} -> {row['signed']}")
    if args.json:
        Path(args.json).write_text(json.dumps(out, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
