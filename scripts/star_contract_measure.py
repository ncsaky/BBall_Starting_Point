#!/usr/bin/env python3
"""STAR-CONTRACTS step 1: how far under his max, and under what real players of his standing get, each of the best
players' new deals in a save starts (measurement only; reads a copy of a save, changes nothing).

For every extension and free-agent deal signed in the save by a top player (rank by the game's on-court value in that
save): first-season salary and share of the cap; the most the rules let that deal start at (his max by years in the
league, the 30% rookie max or 35% supermax when he meets the award test, 105% of his last salary, and for a veteran
extension the 140%-of-last-salary limit); and what real players of the same standing got: real 2023-2026 deals
(data/research/contract_structure_evidence.json) by players ranked in the same band by the same yardstick (the game's
on-court value in a fresh 2026 save), of the same kind (rookie-scale extension, veteran extension, free agency).

  PYTHONPATH=src .venv/bin/python scripts/star_contract_measure.py --save <save.json> [--top 60] [--since 2027-06-15]
      [--ranks <save for the ranking>] [--json out.json]
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
import unicodedata
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data.app_actions import load_app_canonical  # noqa: E402
from nba_gm_data.cap_rules import cap_lines_for_season, max_salary_share  # noqa: E402
from nba_gm_data.contract_ai import (  # noqa: E402
    extension_first_year_limit, signing_season_for_date, years_of_service,
)
from nba_gm_data.max_contracts import ALL_NBA, designated_share, recent_award_star  # noqa: E402
from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults  # noqa: E402
from nba_gm_data.transactions import contract_for_player  # noqa: E402

BANDS = ((1, 20), (21, 40), (41, 60))
FRESH = ROOT / "output/star-contracts/fresh_seed7.json"
KIND_LABEL = {"rookie_scale": "rookie-scale extension", "veteran": "veteran extension", "free_agent": "free agency"}


def read(path: str | Path) -> dict[str, Any]:
    import gzip
    path = Path(path)
    return json.loads(gzip.open(path, "rb").read() if path.suffix == ".gz" else path.read_bytes())


def history_logs(save_path: str | Path) -> list[dict[str, Any]]:
    """Deal records the save has moved to its history database (``<save>.history.sqlite3``), read from a copy."""
    import shutil
    import sqlite3
    import tempfile
    path = Path(save_path)
    db = path.with_name(path.name.removesuffix(".json") + ".history.sqlite3")
    if not db.exists():
        return []
    with tempfile.TemporaryDirectory() as tmp:
        copy = Path(tmp) / db.name
        for suffix in ("", "-wal", "-shm"):   # the write-ahead log holds the latest records
            if Path(str(db) + suffix).exists():
                shutil.copy(str(db) + suffix, str(copy) + suffix)
        connection = sqlite3.connect(copy)
        rows = {}
        for record_id, payload in connection.execute(
                "select record_id, payload_json from history_records where kind = 'transaction_logs' order by revision"):
            rows[record_id] = json.loads(payload)   # the latest revision of each record
        connection.close()
    return list(rows.values())


def label(start: int) -> str:
    return f"{start}-{str(start + 1)[2:]}"


def band_of(rank: int | None) -> tuple[int, int] | None:
    return next((b for b in BANDS if rank is not None and b[0] <= rank <= b[1]), None)


def norm(name: str) -> str:
    text = unicodedata.normalize("NFKD", str(name)).encode("ascii", "ignore").decode().lower()
    text = text.replace(".", "").replace("'", "").replace("’", "")
    for suffix in (" jr", " sr", " iii", " ii", " iv"):
        text = text.removesuffix(suffix)
    return " ".join(text.split())


def ranks_for(canonical: dict[str, Any], save: dict[str, Any]) -> tuple[dict[str, int], dict[str, Any]]:
    """{player id: rank by on-court value}, and the league with the save applied."""
    from nba_gm_data.transactions import with_transaction_context
    active = with_transaction_context(canonical_with_save(canonical, ensure_league_save_defaults(save, canonical)))
    rows = sorted(((float(v.get("on_court_value") or 0), v["player_id"]) for v in active.get("player_asset_valuations", [])),
                  reverse=True)
    return {pid: i + 1 for i, (_v, pid) in enumerate(rows)}, active


# ---------------------------------------------------------------------------------------------------------------- real
def real_deals(canonical: dict[str, Any]) -> list[dict[str, Any]]:
    """Real 2023-2026 extensions and free-agent deals (not rookie-scale contracts or minimums), with the player's rank by
    the game's on-court value in a fresh 2026 save, the deal kind, his max share and the award test at signing."""
    data = json.loads((ROOT / "data/research/contract_structure_evidence.json").read_text())
    awards = json.loads((ROOT / "data/research/nba_awards_2004_2026.json").read_text())["players"]
    award_by_name = {norm(v["name"]): {code: {int(s[:4]) for s in seasons} for code, seasons in v["awards"].items()}
                     for v in awards.values()}
    fresh = json.loads(FRESH.read_text())
    rank, active = ranks_for(canonical, fresh)
    players = {norm(p["name"]): p for p in active["players"]}
    caps = data["cap_by_start_year"]
    out = []
    for row in data["signings"]:
        year = int(row["signing_year"])
        cap = caps.get(str(row.get("salary_start_year")))
        if year < 2023 or not cap or row.get("contract_kind") in ("rookie_scale", "minimum"):
            continue
        if row.get("annual_salaries"):
            first = float(row["annual_salaries"][0])
        elif row.get("total_reported") and row.get("years"):
            first = float(row["total_reported"]) / sum(1 + 0.08 * i for i in range(int(row["years"])))
        else:
            continue
        player = players.get(norm(row["player"]))
        if player is None:
            continue
        start = int(row["salary_start_year"])
        draft = int(player.get("draft_year") or 0)
        if row.get("contract_kind") == "extension":
            kind = "rookie_scale" if draft and start - draft == 4 else "veteran"
        else:
            kind = "free_agent"
        service = max(0, start - draft) if draft else 10
        got = award_by_name.get(norm(row["player"]), {})
        last = year - 1
        window = {last, last - 1, last - 2}
        all_nba = set().union(*(got.get(code, set()) for code in ALL_NBA))
        award = (last in all_nba or len(all_nba & window) >= 2 or last in got.get("DPOY", set())
                 or len(got.get("DPOY", set()) & window) >= 2 or bool(got.get("MVP", set()) & window))
        out.append({"name": row["player"], "year": year, "start": start, "kind": kind, "share": first / cap,
                    "first_millions": first / 1e6, "max_share": max_salary_share(service), "max_flag": bool(row.get("max_salary")),
                    "rank": rank.get(player["id"]), "award": award})
    return out


def real_reference(real: list[dict[str, Any]], band: tuple[int, int] | None, award: bool) -> dict[str, Any] | None:
    """What real players of this standing signed for, as a share of their own max by years in the league (so a 25%
    rookie max and a 35% veteran max compare): real 2023-2026 deals of every kind by players who met the award test at
    signing (``award``), else by players the game ranks in ``band``. Median, count, how many were at the max (95%+ of
    it), and the largest examples."""
    rows = [r for r in real if r["rank"] and r["rank"] <= 60 and (r["award"] if award else not r["award"] and band and band_of(r["rank"]) == band)]
    if not rows:
        return None
    fractions = sorted(r["share"] / r["max_share"] for r in rows)
    return {"median_fraction": statistics.median(fractions), "count": len(rows),
            "at_max": sum(f >= 0.95 for f in fractions),
            "examples": ", ".join(f"{r['name']} {r['share'] * 100:.0f}%" for r in sorted(rows, key=lambda r: -r["share"])[:8])}


# ---------------------------------------------------------------------------------------------------------------- game
def deal_rows(canonical: dict[str, Any], save: dict[str, Any], rank: dict[str, int], since: str, until: str,
              top: int, standing: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """``save`` holds the deals; ``standing`` (default ``save``) is the save as of the summer they were signed in:
    ages, years of service, awards and designated maximums are read from it."""
    standing = standing or save
    players = {p["id"]: p for p in canonical_with_save(canonical, save)["players"]}
    standing_active = canonical_with_save(canonical, standing)
    players.update({p["id"]: p for p in standing_active["players"]})
    rows = []
    for log in save.get("transaction_logs") or []:
        kind_raw = str(log.get("transaction_type") or "")
        date = str(log.get("date") or "")
        if not since <= date <= until:
            continue
        if kind_raw == "extension":
            bucket = next((e.get("bucket") for e in log.get("evaluations") or [] if e.get("bucket")), "veteran")
            kind = "rookie_scale" if bucket == "rookie_scale" else "veteran"
        elif kind_raw in ("free_agent_signing", "ai_free_agent_signing", "free_agency", "ai_re_signing",
                          "qualifying_offer_accepted") or kind_raw.startswith("offer_sheet_"):
            kind = "free_agent"
        else:
            continue
        assets = log.get("assets") or {}
        contract = assets.get("contract") or {}
        pid = assets.get("player_id") or contract.get("player_id")
        if not pid or (rank.get(pid) or 999) > top:
            continue
        # A deal signed from the June 17 contract-season switch on starts the season that begins that year.
        start = str(contract.get("start_season") or (label(int(date[:4])) if date[5:10] >= "06-17"
                                                      else signing_season_for_date(date)))
        seasons = sorted((r for r in contract.get("seasons") or [] if r.get("salary")), key=lambda r: str(r["season"]))
        if not seasons and assets.get("salary"):   # a June re-signing records only his salary and length
            years_raw = int(assets.get("years") or 1)
            seasons = [{"season": label(int(start[:4]) + i), "salary": float(assets["salary"]) * (1 + 0.08 * i)}
                       for i in range(years_raw)]
        new = [r for r in seasons if str(r["season"]) >= start]
        old = [r for r in seasons if str(r["season"]) < start]
        if not new:
            continue
        if kind == "free_agent" and not old:   # his last salary: his old contract in the save as of that summer
            previous = contract_for_player(standing_active, pid) or {}
            old = sorted((r for r in previous.get("seasons") or [] if r.get("salary") and str(r["season"]) < start),
                         key=lambda r: str(r["season"]))
        first = float(new[0]["salary"])
        years = len(new)
        average = sum(float(r["salary"]) for r in new) / years
        player = players.get(pid) or {"id": pid, "name": assets.get("name") or pid}
        team_id = str(contract.get("team_id") or (log.get("teams") or [None])[0] or player.get("team_id") or "")
        cap = cap_lines_for_season(start)["salary_cap"]
        service = years_of_service(player, start)
        ordinary = max_salary_share(service) * cap
        signing = signing_season_for_date(date)
        dkind = kind if kind != "free_agent" else "re_signing"
        bird = kind == "free_agent" and (kind_raw == "ai_re_signing" or str((contract.get("payment") or {}).get("route")
                                                                             or contract.get("payment_route") or "") == "bird")
        share, rule = (designated_share(standing, player, team_id, start_season=start, signing_season=signing, kind=dkind)
                       if kind != "free_agent" or bird else (None, ""))
        last_salary = float(old[-1]["salary"]) if old else 0.0
        most = max(ordinary, 1.05 * last_salary, (share or 0.0) * cap)
        if kind == "veteran":
            most = min(most, extension_first_year_limit({"seasons": old}, player, start, "veteran", share))
        rows.append({"name": player.get("name"), "rank": rank.get(pid), "age": player.get("age"), "kind": kind,
                     "date": date, "team": team_id.replace("team_", "").upper(), "start": start, "years": years,
                     "first_millions": first / 1e6, "share": first / cap, "average_millions": average / 1e6,
                     "ordinary_max_share": max_salary_share(service), "ordinary_max_millions": ordinary / 1e6,
                     "designated_share": share, "designated_rule": rule, "most_millions": most / 1e6,
                     "most_share": most / cap, "cap_millions": cap / 1e6,
                     "award": recent_award_star(standing, player, int(start[:4]))})
    return rows


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--save", required=True)
    parser.add_argument("--ranks", help="a save to rank players from (default: --save)")
    parser.add_argument("--since", default="2000-01-01")
    parser.add_argument("--until", default="2999-12-31")
    parser.add_argument("--top", type=int, default=60)
    parser.add_argument("--json")
    args = parser.parse_args()
    canonical = load_app_canonical(ROOT)
    save = ensure_league_save_defaults(read(args.save), canonical)
    seen = {log.get("id") for log in save.get("transaction_logs") or []}
    save["transaction_logs"] = list(save.get("transaction_logs") or []) + [
        log for log in history_logs(args.save) if log.get("id") not in seen]
    standing = ensure_league_save_defaults(read(args.ranks), canonical) if args.ranks else save
    rank, _active = ranks_for(canonical, standing)
    real = real_deals(canonical)
    rows = deal_rows(canonical, save, rank, args.since, args.until, args.top, standing)
    for row in rows:
        ref = real_reference(real, band_of(row["rank"]), award=row["award"])
        row["real"] = ref
        if ref:
            # A real player of his standing: that share of his own max (All-NBA level: of everything the rules allowed
            # him, the designated max included, since real All-NBA players nearly all took it), never above that.
            base = row["most_share"] if row["award"] else row["ordinary_max_share"]
            row["real_share"] = min(row["most_share"], min(1.0, ref["median_fraction"]) * base)
    print(f"save {args.save}: {len(rows)} deals by the top {args.top} players (rank: the game's on-court value)\n")
    for kind in ("rookie_scale", "veteran", "free_agent"):
        chosen = sorted((r for r in rows if r["kind"] == kind), key=lambda r: r["rank"])
        if not chosen:
            continue
        print(f"## {KIND_LABEL[kind]} ({len(chosen)})")
        print("| rank | player | age | signed | team | starts | yrs | 1st year | share | most allowed | gap to most | "
              "real, same standing | gap to real |")
        print("|---|---|---|---|---|---|---|---|---|---|---|---|---|")
        for r in chosen:
            ref = r["real"]
            real_text = gap_real = "-"
            if ref:
                real_share = r["real_share"]
                real_text = f"${real_share * r['cap_millions']:.1f}M ({real_share * 100:.1f}%{', All-NBA level' if r['award'] else ''})"
                gap_real = f"${(real_share - r['share']) * r['cap_millions']:+.1f}M ({(real_share - r['share']) * 100:+.1f} pts)"
            most = f"${r['most_millions']:.1f}M ({r['most_share'] * 100:.1f}%{', ' + r['designated_rule'] if r['designated_rule'] else ''})"
            gap = r["most_millions"] - r["first_millions"]
            print(f"| {r['rank']} | {r['name']} | {float(r['age'] or 0):.0f} | {r['date']} | {r['team']} | {r['start']} | "
                  f"{r['years']} | ${r['first_millions']:.1f}M | {r['share'] * 100:.1f}% | {most} | "
                  f"${gap:.1f}M ({(r['most_share'] - r['share']) * 100:.1f} pts) | {real_text} | {gap_real} |")
        print()
    print("## Real reference: 2023-2026 deals, as a share of the player's own max (rank: the game's on-court value of that")
    print("## player in a fresh 2026 save; All-NBA level: met the award test when he signed)")
    for band in BANDS:
        ref = real_reference(real, band, award=False)
        if ref:
            print(f"- ranks {band[0]}-{band[1]}, not All-NBA level: median {ref['median_fraction'] * 100:.0f}% of his max, "
                  f"{ref['at_max']} of {ref['count']} at the max ({ref['examples']})")
    ref = real_reference(real, None, award=True)
    if ref:
        print(f"- All-NBA level: median {ref['median_fraction'] * 100:.0f}% of his max, {ref['at_max']} of {ref['count']} "
              f"at the max ({ref['examples']})")
    if args.json:
        Path(args.json).write_text(json.dumps({"deals": rows, "real": real}, indent=1, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
