#!/usr/bin/env python3
"""STAR-FA-PRICES: every star-level free-agent signing in a hands-off run, and free-agent spending per summer.

Reads the phase snapshots ``season_almanac_run.py`` keeps (``<run>/snapshots/*.json.gz``). For each summer it takes
the last snapshot before the new season's training camp, lists the contracts signed that summer (open market, Bird
re-signings, the September 1 roster pass, sign-and-trades, offer sheets) and marks players whose displayed overall
is in the league's top ``--top`` at that moment as stars. For each star it also shows his asking price (the market's
ask at his signing), and the teams that could have paid him at the start of the market (cap room or exceptions).

  PYTHONPATH=src .venv/bin/python scripts/star_fa_report.py output/star-fa-before [--top 40] [--json out.json]
"""
from __future__ import annotations

import argparse
import gzip
import json
import re
import sys
from pathlib import Path
from typing import Any

SIGNING_TYPES = {
    "free_agent_signing", "ai_free_agent_signing", "ai_re_signing", "re_signing", "sign_and_trade",
    "offer_sheet_signed", "offer_sheet_matched", "qualifying_offer_accepted", "auto_depth_signing",
}


def load(path: Path) -> dict[str, Any]:
    with gzip.open(path, "rb") as handle:
        return json.loads(handle.read())


def snapshot_index(run: Path) -> list[tuple[str, str, str, Path]]:
    out = []
    for path in sorted((run / "snapshots").glob("*.json.gz")):
        match = re.match(r"(\d+)_(\d{4}-\d{2})_(.+)_(\d{4}-\d{2}-\d{2})\.json\.gz", path.name)
        if match:
            out.append((match.group(2), match.group(3), match.group(4), path))
    return out


def salary_of(log: dict[str, Any]) -> tuple[float, int | None, str | None, str | None]:
    assets = log.get("assets") or {}
    contract = assets.get("contract") or {}
    if contract:
        payment = contract.get("payment") or {}
        return (float(contract.get("annual_salary") or 0.0), contract.get("years"), payment.get("route"),
                contract.get("player_id"))
    salary = assets.get("salary") or assets.get("annual_salary") or 0.0
    return float(salary), assets.get("years"), assets.get("route"), assets.get("player_id")


def summer_rows(canonical: dict[str, Any], save: dict[str, Any], start: dict[str, Any] | None, year: int,
                top: int, market_end: dict[str, Any] | None = None) -> dict[str, Any]:
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, player_display_attribute_summary
    from nba_gm_data import cap_ledger
    save = ensure_league_save_defaults(save, canonical)
    active = canonical_with_save(canonical, save)
    overall = {}
    for player in active.get("players", []):
        try:
            overall[player["id"]] = float(player_display_attribute_summary(active, player["id"]).get("overall") or 0.0)
        except Exception:  # noqa: BLE001 - a player the summary can't rate
            continue
    ranked = sorted(overall.values(), reverse=True)
    star_line = ranked[top - 1] if len(ranked) >= top else 0.0
    names = {p["id"]: p.get("name") for p in active.get("players", [])}
    ages = {p["id"]: p.get("display_age", p.get("age")) for p in active.get("players", [])}
    lo, hi = f"{year}-06-01", f"{year}-09-30"
    ended = market_end or save
    offers = {o.get("player_id"): o for o in ended.get("free_agent_offers", []) if o.get("status") == "accepted"}
    rows = []
    spend = 0.0
    for log in save.get("transaction_logs", []):
        kind = log.get("transaction_type") or log.get("type")
        date = str(log.get("date") or "")
        if kind not in SIGNING_TYPES or not (lo <= date <= hi):
            continue
        salary, years, route, pid = salary_of(log)
        pid = pid or (log.get("assets") or {}).get("player_id")
        if not pid:
            continue
        spend += salary
        if overall.get(pid, 0.0) < star_line:
            continue
        offer = offers.get(pid) or {}
        rows.append({
            "player": names.get(pid) or pid, "player_id": pid, "age": ages.get(pid), "overall": round(overall[pid], 1),
            "kind": kind, "date": date, "team": (log.get("teams") or [None])[0], "salary_m": round(salary / 1e6, 1),
            "years": years, "route": route, "ask_m": offer.get("ask_millions"),
            "final_ask_m": ((ended.get("free_agency_state") or {}).get("player_asks_millions") or {}).get(pid),
        })
    room = []
    if start is not None:
        start = ensure_league_save_defaults(start, canonical)
        start_active = canonical_with_save(canonical, start)
        season = cap_ledger.cap_year(start)
        for team in start_active.get("teams", []):
            try:
                payroll = cap_ledger.team_payroll(start_active, start, team["id"], season)
            except Exception:  # noqa: BLE001
                continue
            exceptions = {k: round(float(v.get("balance") or 0.0) / 1e6, 1)
                          for k, v in (payroll.get("exceptions") or {}).items() if float(v.get("balance") or 0.0) > 0}
            room.append({"team": team.get("abbrev"), "cap_room_m": round(float(payroll.get("cap_room") or 0.0) / 1e6, 1),
                         "exceptions_m": exceptions})
    return {"year": year, "star_line_overall": star_line, "stars": sorted(rows, key=lambda r: -r["overall"]),
            "free_agent_spend_m": round(spend / 1e6, 1), "room_at_market_start": room}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("run")
    parser.add_argument("--top", type=int, default=40)
    parser.add_argument("--json")
    args = parser.parse_args()
    from nba_gm_data.app_actions import load_app_canonical
    run = Path(args.run)
    snaps = snapshot_index(run)
    canonical = None
    report = []
    years = sorted({int(date[:4]) for _, _, date, _ in snaps})
    for year in years:
        summer = [s for s in snaps if f"{year}-06-15" <= s[2] <= f"{year}-10-10"]
        if not summer:
            continue
        last = summer[-1]
        first_market = next((s for s in summer if s[2] >= f"{year}-06-30"), None)
        save = load(last[3])
        if canonical is None:
            canonical = load_app_canonical(Path(__file__).resolve().parents[1])
        start = load(first_market[3]) if first_market and first_market is not last else None
        camp = next((s for s in summer if s[1] == "training_camp"), None)
        report.append(summer_rows(canonical, save, start, year, args.top, load(camp[3]) if camp else None))
        print(f"\n== Summer {year} (snapshot {last[3].name}; star = top {args.top}, overall >= {report[-1]['star_line_overall']:.1f}) ==")
        print(f"free-agent spending (first-year salaries signed Jun-Sep): ${report[-1]['free_agent_spend_m']:.1f}M")
        for row in report[-1]["stars"]:
            print(f"  {row['player']:<26} {row['age']!s:>5} ovr {row['overall']:>5} {row['kind']:<22} {row['date']} "
                  f"{str(row['team']):<9} ${row['salary_m']:>5.1f}M x{row['years']} {row['route']!s:<18} ask {row['ask_m']} final ask {row['final_ask_m']}")
    if args.json:
        Path(args.json).write_text(json.dumps(report, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
