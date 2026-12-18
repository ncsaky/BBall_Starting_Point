"""PASS 7.1: compare two summer replays (scripts/research/pass71_summer_replay.py): contracts signed, salary spread,
contract lengths, unsigned talent and payroll pressure. Reads the replays' saves only.

  PYTHONPATH=src .venv/bin/python scripts/research/pass71_summer_report.py output/pass71/summer2027
"""
from __future__ import annotations

import gzip
import json
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))


def read(path: Path) -> dict:
    raw = path.read_bytes()
    return json.loads(gzip.decompress(raw) if path.suffix == ".gz" else raw)


def rows(save: dict) -> dict:
    out = {}
    for pid, c in (save.get("contract_overrides") or {}).items():
        seasons = [s for s in (c.get("seasons") or []) if s.get("salary") is not None]
        if seasons:
            out[pid] = {"signed": str(c.get("signed_date") or ""), "first": float(seasons[0]["salary"]) / 1e6,
                        "years": len(seasons), "total": sum(float(s["salary"]) for s in seasons) / 1e6}
    return out


def summarize(label: str, folder: Path, start_rows: dict, canonical) -> dict:
    from nba_gm_data import cap_ledger
    from nba_gm_data.save import canonical_with_save
    from nba_gm_data.transactions import with_transaction_context
    market = read(folder / "market_open.json.gz")
    camp = read(folder / "camp.json.gz")
    active = canonical_with_save(canonical, camp)
    priced = with_transaction_context(active)
    vals = {v["player_id"]: v for v in priced["player_asset_valuations"]}
    rank = {pid: i + 1 for i, (pid, _v) in enumerate(sorted(vals.items(), key=lambda kv: -float(kv[1]["on_court_value"])))}
    names = {p["id"]: p for p in active["players"]}
    camp_rows = rows(camp)
    new = {}
    for pid, r in camp_rows.items():
        old = start_rows.get(pid)
        if old and abs(old["first"] - r["first"]) < 1e-6 and old["years"] == r["years"]:
            continue
        if r["signed"] >= "2027-06-17":
            new[pid] = r
    asks = {k: float(v) for k, v in (market.get("free_agency_state", {}).get("player_asks_millions") or {}).items()}
    pool_open = set(market.get("free_agent_player_ids") or [])
    pool_camp = set(camp.get("free_agent_player_ids") or [])
    season = "2027-28"
    over_tax = 0
    pays = []
    for team in active["teams"]:
        try:
            p = cap_ledger.team_payroll(active, camp, team["id"], season)
            pays.append(p["cap_payroll"] / 1e6)
            tax = p["lines"].get("luxury_tax") or p["lines"].get("tax_line")
            if tax and p["cap_payroll"] > tax:
                over_tax += 1
        except Exception:
            pass
    first = sorted(r["first"] for r in new.values())
    top = [pid for pid in new if (rank.get(pid) or 999) <= 100]
    left = [pid for pid in pool_camp if (rank.get(pid) or 999) <= 150]
    print(f"== {label}")
    print(f"   signed this summer: {len(new)} (from the market pool {sum(1 for p in new if p in pool_open)}) | first-year total ${sum(first):.0f}M "
          f"mean {statistics.mean(first):.1f} median {statistics.median(first):.1f} p90 {first[int(len(first) * .9)]:.1f} max {first[-1]:.1f}")
    print("   years:", {y: sum(1 for r in new.values() if r['years'] == y) for y in range(1, 6)})
    print(f"   top-100 players signed: {len(top)}, first-year ${sum(new[p]['first'] for p in top):.0f}M, 20M+ deals: {sum(1 for r in new.values() if r['first'] >= 20)}")
    print(f"   unsigned top-150 players at camp: {len(left)} {[(names.get(p, {}).get('name'), rank.get(p)) for p in left[:6]]}")
    print(f"   pool at market open {len(pool_open)}, at camp {len(pool_camp)} | asks: mean {statistics.mean(asks.values()):.1f}, total ${sum(asks.values()):.0f}M")
    if pays:
        print(f"   payroll {season}: league total ${sum(pays):.0f}M, mean ${statistics.mean(pays):.1f}M, max ${max(pays):.1f}M, over the tax line {over_tax}")
    return {"new": new, "asks": asks, "rank": rank, "names": names}


def main() -> None:
    base = Path(sys.argv[1])
    from nba_gm_data.app_actions import load_app_canonical
    canonical = load_app_canonical(ROOT)
    start_rows = rows(read(base / "start.json.gz"))
    b = summarize("BEFORE (research rows read in every summer)", base / "before", start_rows, canonical)
    a = summarize("AFTER (research only in 2026)", base / "after", start_rows, canonical)
    print("\n== opening asks that differ (market open), after - before")
    diffs = [(a["asks"][k] - b["asks"][k], k) for k in b["asks"] if k in a["asks"] and abs(a["asks"][k] - b["asks"][k]) > 0.05]
    diffs.sort(key=lambda t: -abs(t[0]))
    print("   players with a different opening ask:", len(diffs), "of", len(b["asks"]))
    for d, k in diffs[:15]:
        n = a["names"].get(k, {})
        print(f"   {n.get('name', k):<24} age {n.get('age')} rank {a['rank'].get(k)} before {b['asks'][k]:.1f}M after {a['asks'][k]:.1f}M")
    print("\n== contracts that differ (same player signed in both)")
    both = [(pid, b["new"][pid], a["new"][pid]) for pid in b["new"] if pid in a["new"]
            and (abs(b["new"][pid]["first"] - a["new"][pid]["first"]) > 0.05 or b["new"][pid]["years"] != a["new"][pid]["years"])]
    both.sort(key=lambda t: -abs(t[2]["first"] - t[1]["first"]))
    print("   players signed in both with different terms:", len(both), "| signed only before:", len(set(b["new"]) - set(a["new"])), "| only after:", len(set(a["new"]) - set(b["new"])))
    for pid, o, n in both[:15]:
        p = a["names"].get(pid, {})
        print(f"   {p.get('name', pid):<24} age {p.get('age')} rank {a['rank'].get(pid)} before ${o['first']:.1f}M x{o['years']} -> after ${n['first']:.1f}M x{n['years']}")


if __name__ == "__main__":
    main()
