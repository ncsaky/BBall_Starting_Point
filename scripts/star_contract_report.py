#!/usr/bin/env python3
"""STAR-CONTRACTS: every new contract of a hands-off run's best players, and the league's salary curve (measurement only).

Reads a ``season_almanac_run.py`` output folder (its per-phase snapshots and its final save). For each summer in it:
the best players by on-court value at the start of that summer (the June snapshot), every new contract each of them
signed from that June to the next (extensions, re-signings, free-agent deals): first-season salary, its share of the
cap, his max by years of service and whether he qualified for a designated max. Then the salary curve of every new deal
that year (first-season shares of the cap by rank) and the same curve for real deals (2023-2025 summers,
data/research/contract_structure_evidence.json).

  PYTHONPATH=src .venv/bin/python scripts/star_contract_report.py --run output/star-contracts/before [--top 40]
"""
from __future__ import annotations

import argparse
import gzip
import json
import statistics
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data.app_actions import load_app_canonical  # noqa: E402
from nba_gm_data.cap_rules import cap_lines_for_season, max_salary_share  # noqa: E402
from nba_gm_data.contract_ai import years_of_service  # noqa: E402
from nba_gm_data.max_contracts import designated_share  # noqa: E402
from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults  # noqa: E402
from nba_gm_data.transactions import with_transaction_context  # noqa: E402

DEAL_TYPES = {"extension": "extension", "ai_re_signing": "re-signing (June)", "free_agency": "free agent",
              "free_agent_signing": "free agent", "ai_free_agent_signing": "free agent (late)",
              "qualifying_offer_accepted": "qualifying offer"}


def label(start: int) -> str:
    return f"{start}-{str(start + 1)[2:]}"


def load_json(path: Path) -> dict[str, Any]:
    raw = gzip.open(path, "rb").read() if path.suffix == ".gz" else path.read_bytes()
    return json.loads(raw)


def first_salary(log: dict[str, Any]) -> tuple[float, str | None, int]:
    """(first-season salary in dollars, start season, years) of a deal's log."""
    assets = log.get("assets") or {}
    contract = assets.get("contract") or {}
    start = contract.get("start_season")
    years = int(contract.get("original_contract_years") or contract.get("years") or assets.get("years") or 0)
    if assets.get("salary"):
        return float(assets["salary"]), start, years
    seasons = [r for r in contract.get("seasons") or [] if r.get("salary")]
    if start:
        seasons = [r for r in seasons if str(r.get("season")) >= str(start)] or seasons
    if seasons:
        row = sorted(seasons, key=lambda r: str(r.get("season")))[0]
        return float(row["salary"]), start or str(row.get("season")), years or len(seasons)
    if contract.get("annual_salary"):
        return float(contract["annual_salary"]), start, years
    if contract.get("aav_millions"):
        return float(contract["aav_millions"]) * 1e6, start, years
    return 0.0, start, years


def deal_type(log: dict[str, Any]) -> str | None:
    kind = str(log.get("transaction_type") or "")
    if kind.startswith("offer_sheet_"):
        return "offer sheet"
    return DEAL_TYPES.get(kind)


def real_curve() -> dict[int, list[float]]:
    """First-season shares of the cap of real extensions and free-agent deals by signing summer."""
    data = json.loads((ROOT / "data/research/contract_structure_evidence.json").read_text())
    caps = data["cap_by_start_year"]
    out: dict[int, list[float]] = {}
    for row in data["signings"]:
        cap = caps.get(str(row.get("salary_start_year")))
        if row.get("contract_kind") == "rookie_scale" or not cap:
            continue
        if row.get("annual_salaries"):
            first = row["annual_salaries"][0]
        elif row.get("total_reported") and row.get("years"):
            # Most extensions report only the total: the first season of a deal with 8% raises (how max deals run).
            first = float(row["total_reported"]) / sum(1 + 0.08 * i for i in range(int(row["years"])))
        else:
            continue
        out.setdefault(int(row["signing_year"]), []).append(first / cap)
    return out


def curve_line(shares: list[float]) -> str:
    shares = sorted(shares, reverse=True)
    pick = lambda n: f"{shares[n - 1] * 100:4.1f}%" if len(shares) >= n else "   - "
    return (f"{len(shares):4d} deals | at 25%+: {sum(s >= 0.249 for s in shares):3d}, 30%+: {sum(s >= 0.299 for s in shares):2d}, "
            f"35%: {sum(s >= 0.349 for s in shares):2d} | 1st {pick(1)} 5th {pick(5)} 10th {pick(10)} 20th {pick(20)} "
            f"40th {pick(40)} 80th {pick(80)} | median {statistics.median(shares) * 100 if shares else 0:4.1f}%")


def league_money(canonical: dict[str, Any], save: dict[str, Any], season: str) -> dict[str, Any]:
    """Payrolls of the 30 teams for a cap year: median share of the cap, teams with room, over the tax and aprons."""
    from nba_gm_data.cap_ledger import team_payroll
    active = canonical_with_save(canonical, save)
    rows = []
    for team in active["teams"]:
        pay = team_payroll(active, save, team["id"], season)
        lines = pay["lines"]
        rows.append({"team": team.get("abbrev"), "payroll_share": pay["tax_payroll"] / lines["salary_cap"],
                     "cap_room_millions": pay["cap_room"] / 1e6, "over_tax": pay["room_under_tax"] < 0,
                     "over_first_apron": pay["room_under_first_apron"] < 0,
                     "over_second_apron": pay["room_under_second_apron"] < 0})
    shares = [r["payroll_share"] for r in rows]
    return {"season": season, "median_payroll_share": round(statistics.median(shares), 3),
            "teams_with_10m_room": sum(r["cap_room_millions"] >= 10 for r in rows),
            "total_room_millions": round(sum(max(0.0, r["cap_room_millions"]) for r in rows), 1),
            "over_tax": sum(r["over_tax"] for r in rows), "over_first_apron": sum(r["over_first_apron"] for r in rows),
            "over_second_apron": sum(r["over_second_apron"] for r in rows)}


def top_values(canonical: dict[str, Any], save: dict[str, Any], n: int = 15) -> list[tuple[str, float, float, float]]:
    """(name, trade value, on-court value, salary in millions) of the n most valuable players, and LeBron James."""
    active = with_transaction_context(canonical_with_save(canonical, save))
    names = {p["id"]: p.get("name") for p in active["players"]}
    rows = sorted(((names.get(v["player_id"]), float(v.get("player_value") or 0), float(v.get("on_court_value") or 0),
                    float(v.get("current_salary") or 0) / 1e6) for v in active.get("player_asset_valuations", [])
                   if v.get("player_id") in names), key=lambda r: -r[1])
    return rows[:n] + [r for r in rows if r[0] == "LeBron James" and r not in rows[:n]]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", required=True)
    parser.add_argument("--top", type=int, default=40)
    parser.add_argument("--json")
    args = parser.parse_args()
    run = Path(args.run)
    canonical = load_app_canonical(ROOT)
    snapshots = sorted((run / "snapshots").glob("*.json.gz"))
    finals = sorted(p for p in (run / "saves").glob("*.json") if ".season-" not in p.name)
    final = load_json(finals[-1]) if finals else load_json(snapshots[-1])
    logs = final.get("transaction_logs") or []
    if finals:   # older deals live in the save's history database
        sys.path.insert(0, str(ROOT / "scripts"))
        from star_contract_measure import history_logs
        seen = {log.get("id") for log in logs}
        logs = logs + [log for log in history_logs(finals[-1]) if log.get("id") not in seen]
    out: dict[str, Any] = {"summers": {}}
    summers = sorted({int(s.name.split("_")[1][:4]) + 1 for s in snapshots if "_re_signing_" in s.name})
    for year in summers:
        june = next((s for s in snapshots if s.name.split("_")[1][:4] == str(year - 1) and "_re_signing_" in s.name), None)
        if june is None:
            continue
        save = ensure_league_save_defaults(load_json(june), canonical)
        active = with_transaction_context(canonical_with_save(canonical, save))
        players = {p["id"]: p for p in active["players"]}
        values = sorted(((float(v.get("on_court_value") or 0), float(v.get("player_value") or 0), v["player_id"])
                         for v in active.get("player_asset_valuations", []) if v.get("player_id") in players
                         and players[v["player_id"]].get("team_id")), reverse=True)
        rank = {pid: i + 1 for i, (_oc, _pv, pid) in enumerate(values)}
        top = {pid for _oc, _pv, pid in values[: args.top]}
        window = (f"{year}-06-15", f"{year + 1}-06-14")
        deals = []
        for log in logs:
            kind = deal_type(log)
            date = str(log.get("date") or "")
            if not kind or not window[0] <= date <= window[1]:
                continue
            pid = (log.get("assets") or {}).get("player_id")
            salary, start, years = first_salary(log)
            if not pid or salary <= 0:
                continue
            start = str(start or label(int(date[:4]) if date[5:7] >= "06" else int(date[:4]) - 1))
            player = players.get(pid) or {"id": pid, "name": (log.get("assets") or {}).get("name") or pid}
            cap = cap_lines_for_season(start)["salary_cap"]
            service = years_of_service(player, start)
            team_id = (log.get("teams") or [None])[0]
            bucket = next((e.get("bucket") for e in log.get("evaluations") or [] if e.get("bucket")), None)
            dkind = ("rookie_scale" if bucket == "rookie_scale" else "veteran") if kind == "extension" else "re_signing"
            designated, _rule = designated_share(save, player, team_id, start_season=start,
                                                 signing_season=label(int(date[:4]) if date[5:7] >= "07" else int(date[:4]) - 1),
                                                 kind=dkind)
            deals.append({"player_id": pid, "name": player.get("name"), "age": player.get("age"), "rank": rank.get(pid),
                          "type": kind, "date": date, "team": str(team_id or "").replace("team_", "").upper(),
                          "first_year_millions": round(salary / 1e6, 1), "share": round(salary / cap, 3),
                          "years": years, "start": start, "max_share": max_salary_share(service),
                          "designated_share": designated, "top": pid in top})
        out["summers"][str(year)] = deals
        print(f"\n=== Summer {year}: deals by the top {args.top} players by on-court value (June {year}) ===")
        print(f"{'rk':>3} {'player':24s} {'age':>4} {'type':18s} {'date':10s} {'team':4s} {'1st $M':>7} {'cap%':>5} "
              f"{'yrs':>3} {'max%':>4} {'desig':>5} start")
        for d in sorted((d for d in deals if d["top"]), key=lambda d: d["rank"] or 999):
            print(f"{d['rank']:3d} {str(d['name'])[:24]:24s} {float(d['age'] or 0):4.1f} {d['type'][:18]:18s} {d['date']} "
                  f"{d['team']:4s} {d['first_year_millions']:7.1f} {d['share'] * 100:4.1f}% {d['years']:3d} "
                  f"{d['max_share'] * 100:3.0f}% {('%d%%' % round(d['designated_share'] * 100)) if d['designated_share'] else '':>5} {d['start']}")
        shares = [d["share"] for d in deals]
        print(f"\nSalary curve, every new deal (first-season share of the cap): {curve_line(shares)}")
        biggest = sorted(deals, key=lambda d: -d["share"])[:15]
        print("15 largest:", ", ".join(f"{d['name']} {d['share'] * 100:.0f}% ({d['type'][:3]})" for d in biggest))
        money = league_money(canonical, save, label(year))
        out.setdefault("money", {})[str(year)] = money
        print(f"League money heading into the {label(year)} free agency (June {year}): {money}")
    last = load_json(snapshots[-1])
    last = ensure_league_save_defaults(last, canonical)
    season = str(last["meta"]["season"])
    money = league_money(canonical, last, season)
    out.setdefault("money", {})["end"] = money
    print(f"\nLeague money at the end of the run ({snapshots[-1].name}): {money}")
    values = top_values(canonical, last)
    out["top_values"] = values
    print("Most valuable players in trades at the end (trade value, on-court value, salary $M):")
    for name, value, on_court, salary in values:
        print(f"  {str(name)[:24]:24s} {value:6.1f} {on_court:6.1f} {salary:6.1f}")
    print("\nReal summers (extensions and free-agent deals, first-season share of the cap):")
    for year, shares in sorted(real_curve().items()):
        if year >= 2022:
            print(f"  {year}: {curve_line(shares)}")
    if args.json:
        Path(args.json).write_text(json.dumps(out, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
