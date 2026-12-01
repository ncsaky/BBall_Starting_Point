#!/usr/bin/env python3
"""CAP-ROOM-PLAN: compare one summer replayed without and with the summer plans (``cap_room_plan_replay.py``).

For each side: the teams with cap room when the market opens, the summer's plans (after side), where each planned
target signed and for how much, free-agent spending (first-year salaries signed June to September), and how many
players signed with a new team above the full mid-level.

  PYTHONPATH=src .venv/bin/python scripts/cap_room_plan_report.py output/cap-room-plan/before-2028 \
      output/cap-room-plan/after-2028 [--json out.json]
"""
from __future__ import annotations

import argparse
import gzip
import json
import statistics
import sys
from pathlib import Path
from typing import Any

SIGNING_TYPES = {
    "free_agent_signing", "ai_free_agent_signing", "ai_re_signing", "re_signing", "sign_and_trade",
    "offer_sheet_signed", "offer_sheet_matched", "qualifying_offer_accepted", "auto_depth_signing",
}
RE_SIGNING_TYPES = {"ai_re_signing", "re_signing", "offer_sheet_matched", "qualifying_offer_accepted"}


def load(path: Path) -> dict[str, Any]:
    return json.loads(gzip.open(path).read())


def salary_of(log: dict[str, Any]) -> tuple[float, str | None]:
    assets = log.get("assets") or {}
    contract = assets.get("contract") or {}
    if contract:
        return float(contract.get("annual_salary") or 0.0), contract.get("player_id")
    if log.get("sign_and_trade"):
        frm = (assets.get("from_assets") or [{}])[0]
        return 0.0, frm.get("id")
    return float(assets.get("salary") or assets.get("annual_salary") or 0.0), assets.get("player_id")


def signings(save: dict[str, Any], year: int) -> list[dict[str, Any]]:
    lo, hi = f"{year}-06-01", f"{year}-09-30"
    rows = []
    for log in save.get("transaction_logs", []):
        kind = log.get("transaction_type") or log.get("type")
        if log.get("sign_and_trade"):
            kind = "sign_and_trade"
        if kind not in SIGNING_TYPES or not (lo <= str(log.get("date") or "") <= hi):
            continue
        salary, pid = salary_of(log)
        team = (log.get("teams") or [None])[-1 if kind == "sign_and_trade" else 0]
        rows.append({"kind": kind, "player_id": pid, "team_id": team, "salary": salary, "date": log.get("date")})
    for record in save.get("sign_and_trades") or []:
        for row in rows:
            if row["kind"] == "sign_and_trade" and row["player_id"] == record.get("player_id"):
                row["salary"] = float(record.get("salary") or 0.0)
                row["team_id"] = record.get("receiver")
    return rows


def side(folder: Path, canonical: dict[str, Any]) -> dict[str, Any]:
    from nba_gm_data import cap_ledger
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults
    market = ensure_league_save_defaults(load(folder / "market_open.json.gz"), canonical)
    camp = ensure_league_save_defaults(load(folder / "camp.json.gz"), canonical)
    year = int(str(market["meta"]["season"])[:4]) + 1
    active = canonical_with_save(canonical, market)
    season = cap_ledger.cap_year(market)
    abbrev = {t["id"]: t.get("abbrev") for t in active["teams"]}
    room = []
    for team in active["teams"]:
        payroll = cap_ledger.team_payroll(active, market, team["id"], season)
        if payroll["cap_room"] > 1_000_000:
            room.append((team.get("abbrev"), round(payroll["cap_room"] / 1e6, 1)))
    room.sort(key=lambda r: -r[1])
    camp_active = canonical_with_save(canonical, camp)
    names = {p["id"]: p.get("name") for p in camp_active["players"]}
    # Who had each free agent's rights: a signing by any other team is a move to a new team.
    rights = {r.get("player_id"): r.get("team_id") for r in market.get("re_signing_rights", []) or []}
    rows = signings(camp, year)
    mle = float(cap_ledger.exception_amount("non_taxpayer_mle", season))
    new_team = [r for r in rows if r["kind"] not in RE_SIGNING_TYPES and r["team_id"] != rights.get(r["player_id"])]
    above = sorted((r for r in new_team if r["salary"] > mle + 1), key=lambda r: -r["salary"])
    trades = [log for log in camp.get("transaction_logs", [])
              if log.get("transaction_type") == "trade" and f"{year}-06-01" <= str(log.get("date") or "") <= f"{year}-09-30"]
    return {
        "year": year, "room_at_market_open": room,
        "spend_m": round(sum(r["salary"] for r in rows) / 1e6, 1),
        "re_signing_spend_m": round(sum(r["salary"] for r in rows if r["kind"] in RE_SIGNING_TYPES) / 1e6, 1),
        "deals": len(rows), "new_team_deals": len(new_team),
        "new_team_above_mle": [(names.get(r["player_id"], r["player_id"]), abbrev.get(r["team_id"]),
                                round(r["salary"] / 1e6, 1)) for r in above],
        "new_team_median_m": round(statistics.median([r["salary"] for r in new_team if r["salary"] > 0]) / 1e6, 1)
        if new_team else 0.0,
        "sign_and_trades": [(names.get(r["player_id"], r["player_id"]), abbrev.get(r["team_id"]), round(r["salary"] / 1e6, 1))
                            for r in rows if r["kind"] == "sign_and_trade"],
        "summer_trades": len(trades),
        "plans": ((camp.get("summer_plans") or {}).get(str(year)) or {}).get("plans") or [],
        "_rows": rows, "_names": names, "_abbrev": abbrev,
    }


def where(rows: list[dict[str, Any]], abbrev: dict[str, str], pid: str) -> str:
    hit = next((r for r in rows if r["player_id"] == pid), None)
    if not hit:
        return "unsigned at camp"
    return f"{abbrev.get(hit['team_id'], hit['team_id'])} ${hit['salary'] / 1e6:.1f}M ({hit['kind']}, {hit['date']})"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("before")
    parser.add_argument("after")
    parser.add_argument("--json")
    args = parser.parse_args()
    from nba_gm_data.app_actions import load_app_canonical
    canonical = load_app_canonical(Path.cwd())
    before, after = side(Path(args.before), canonical), side(Path(args.after), canonical)
    year = after["year"]
    print(f"== Summer {year} ==")
    for label, s in (("before", before), ("after", after)):
        print(f"[{label}] teams with cap room at market open ({len(s['room_at_market_open'])}): "
              + ", ".join(f"{t} ${m}M" for t, m in s["room_at_market_open"]))
        print(f"[{label}] free-agent spending ${s['spend_m']}M over {s['deals']} deals (re-signings ${s['re_signing_spend_m']}M); "
              f"{s['new_team_deals']} new-team deals, median ${s['new_team_median_m']}M; June-September trades {s['summer_trades']}")
        print(f"[{label}] new-team deals above the mid-level: "
              + (", ".join(f"{n} {t} ${m}M" for n, t, m in s["new_team_above_mle"]) or "none"))
        print(f"[{label}] sign-and-trades: " + (", ".join(f"{n} {t} ${m}M" for n, t, m in s["sign_and_trades"]) or "none"))
    print("[after] plans:")
    for plan in after["plans"]:
        trades = "; ".join(f"sent {t['player_name']} (${t['salary_millions']}M) to {t['to_abbrev']}"
                           + (f" with {len(t['picks'])} pick(s)" if t.get("picks") else "") for t in plan.get("trades") or [])
        print(f"  {plan['abbrev']} -> {plan['target_name']} (asks ${plan['ask_millions']}M), {plan['kind']}, "
              f"room ${plan.get('room_before_millions')}M -> ${plan.get('room_after_millions')}M"
              f"{'; renounced ' + str(len(plan.get('renounced') or [])) if plan.get('renounced') else ''}"
              f"{'; ' + trades if trades else ''}")
        print(f"      before: {where(before['_rows'], before['_abbrev'], plan['target_id'])}")
        print(f"      after:  {where(after['_rows'], after['_abbrev'], plan['target_id'])}")
    if args.json:
        Path(args.json).write_text(json.dumps({k: {kk: vv for kk, vv in v.items() if not kk.startswith("_")}
                                               for k, v in (("before", before), ("after", after))}, indent=1, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
