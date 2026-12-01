#!/usr/bin/env python3
"""STAR-FA-PRICES: good free agents still unsigned when a hands-off run's market closes, and what each then signed for.

For each summer of a ``season_almanac_run.py`` run: the free agents rated ``--min-overall`` or more (displayed overall)
still in the pool at the September 1 (training camp) snapshot, with their last ask; then, from the October 1
(preseason) snapshot, the team, kind of deal and first-year salary each signed for, or "unsigned".

With ``--all``: every free agent of the summer instead (his team's re-signing rights in June, or the pool when the
market opens), with his old team, new team, way of paying, first-year salary, years and opening ask.

  PYTHONPATH=src .venv/bin/python scripts/unsigned_free_agents.py output/star-fa-after-2 [--min-overall 74] [--all] [--json out.json]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from star_fa_report import SIGNING_TYPES, load, salary_of, snapshot_index  # noqa: E402


def summer_outcomes(canonical: dict, snaps: list, year: int, min_overall: float) -> dict:
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, player_display_attribute_summary
    summer = [s for s in snaps if f"{year}-06-15" <= s[2] <= f"{year}-10-10"]
    first_rights = next((s for s in summer if s[1] == "re_signing"), None)
    market = next((s for s in summer if s[1] == "free_agency"), None)
    later = next((s for s in summer if s[1] == "preseason"), None)
    if not (market and later):
        return {"year": year, "players": []}
    start = ensure_league_save_defaults(load(market[3]), canonical)
    active = canonical_with_save(canonical, start)
    names = {p["id"]: p.get("name") for p in active.get("players", [])}
    old_team: dict[str, str | None] = {}
    if first_rights:
        for r in load(first_rights[3]).get("re_signing_rights", []):
            old_team[r.get("player_id")] = r.get("team_id")
    for r in start.get("re_signing_rights", []):
        old_team.setdefault(r.get("player_id"), r.get("team_id"))
    for pid in start.get("free_agent_player_ids", []):
        old_team.setdefault(pid, None)
    asks = (start.get("free_agency_state") or {}).get("player_asks_millions") or {}
    after = load(later[3])
    # The contract each signed this summer: from the transaction log, and for sign-and-trades and camp deals (logged
    # as a trade and a camp signing) from his contract record.
    signings: dict[str, dict] = {}
    for log in after.get("transaction_logs", []):
        kind = log.get("transaction_type") or log.get("type")
        if kind not in SIGNING_TYPES or str(log.get("date") or "") < f"{year}-06-01":
            continue
        salary, years, route, pid = salary_of(log)
        pid = pid or (log.get("assets") or {}).get("player_id")
        if pid and pid not in signings:
            signings[pid] = {"team": (log.get("teams") or [None])[0], "kind": kind, "salary_m": round(salary / 1e6, 1),
                             "years": years, "route": route}
    for pid, c in (after.get("contract_overrides") or {}).items():
        if (pid in signings or str(c.get("signed_date") or "") < f"{year}-06-01"
                or c.get("status") not in {"sign_and_trade", "exhibit_10"}):
            continue
        seasons = c.get("seasons") or []
        status = c.get("status")
        kind = {"sign_and_trade": "sign-and-trade", "exhibit_10": "camp deal (minimum, not guaranteed)"}.get(status, status)
        signings[pid] = {"team": c.get("team_id"), "kind": kind, "route": c.get("payment_route"),
                         "salary_m": round(float((seasons[0] if seasons else {}).get("salary") or 0.0) / 1e6, 1),
                         "years": len(seasons)}
    retired = set(after.get("retired_player_ids") or [])
    rows = []
    for pid, origin in old_team.items():
        try:
            overall = float(player_display_attribute_summary(active, pid).get("overall") or 0.0)
        except Exception:  # noqa: BLE001
            continue
        if overall < min_overall:
            continue
        signed = signings.get(pid) or {"team": "retired" if pid in retired else "unsigned"}
        rows.append({"player": names.get(pid) or pid, "overall": round(overall, 1), "old_team": origin,
                     "opening_ask_m": asks.get(pid), **signed})
    rows.sort(key=lambda r: -r["overall"])
    short = lambda t: str(t or "-").replace("team_", "").upper()
    print(f"\nsummer {year}: {len(rows)} free agents rated {min_overall:g}+; unsigned at the start of the season: "
          f"{sum(r['team'] == 'unsigned' for r in rows)}; on a camp deal: {sum(r.get('route') == 'minimum' and 'camp' in str(r.get('kind')) for r in rows)}")
    print(f"   {'player':<26} {'ovr':>5} {'old':>4} {'new':>8} {'route':<17} {'salary':>7} {'yrs':>3} {'ask':>6}  kind")
    for r in rows:
        print(f"   {r['player']:<26} {r['overall']:>5} {short(r['old_team']):>4} {short(r['team']):>8} {str(r.get('route') or '-'):<17} "
              f"{r.get('salary_m', '-')!s:>7} {r.get('years', '-')!s:>3} {r['opening_ask_m']!s:>6}  {r.get('kind', '')}")
    return {"year": year, "players": rows}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("run")
    parser.add_argument("--min-overall", type=float, default=74.0)
    parser.add_argument("--all", action="store_true", help="every free agent of the summer, signed or not")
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
        if args.all:
            out.append(summer_outcomes(canonical, snaps, year, args.min_overall))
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
