#!/usr/bin/env python3
"""STAR-FA-PRICES: how the no-pay-cut bar compares with the contract model's ask, for every extension-eligible player.

For each eligible player in the league: current pay (largest paid season of his deal, as contract talks reads it),
the model ask (``projected_aav``, the price extensions start from), their ratio, his bar (95% under 31, 80% from 31),
whether the bar sets the price (bar above the ask) and whether he waits for free agency (bar above 1.45x the ask).
Also each star's free-agent ask (``contract_ai.star_market_ask_millions``) against his current pay and his maximum.

  PYTHONPATH=src .venv/bin/python scripts/extension_bar_report.py [--save path/to/save.json] [--json out.json]
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--save")
    parser.add_argument("--json")
    args = parser.parse_args()
    from nba_gm_data import app_actions as aa
    from nba_gm_data.cap_rules import max_salary
    from nba_gm_data.contract_ai import (extension_candidates_report, star_market_ask_millions, with_extension_context,
                                         years_of_service)
    from nba_gm_data.contract_ai import extension_price
    from nba_gm_data.app_actions import effective_extension_start_season

    def pay_cut_bar(facts: dict) -> float:
        """The retired rule, for the before/after table: 95% of current pay under 31, 80% from 31."""
        return float(facts["current_pay"]) * (0.95 if float(facts["age"]) < 31 else 0.80)
    from nba_gm_data.save import (canonical_with_save, ensure_league_save_defaults, load_save,
                                  player_display_attribute_summary)
    from nba_gm_data.transactions import contract_for_player, with_transaction_context
    canonical = aa.load_app_canonical(ROOT)
    if args.save:
        save_path = Path(args.save)
    else:
        tmp = Path(tempfile.mkdtemp())
        save_path = Path(aa.dispatch_app_action("create_save", {"team": "BKN", "name": "bar", "seed": 7}, root=ROOT,
                                                save_dir=tmp, canonical=canonical)["save_path"])
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    ext = with_extension_context(active)
    players = {p["id"]: p for p in active.get("players", [])}
    rows = []
    for c in extension_candidates_report(ext).get("candidates", []):
        if not c.get("eligible"):
            continue
        p = players.get(c.get("player_id"))
        if not p:
            continue
        seasons = (contract_for_player(active, p["id"]) or {}).get("seasons") or []
        pay = max([float(r.get("salary") or 0) for r in seasons] or [0.0]) / 1e6
        ask = float(c.get("projected_aav") or 0) / 1e6 or float(c.get("projected_aav_millions") or 0)
        age = float(p.get("display_age", p.get("age")) or 27)
        bar = pay_cut_bar({"age": age, "current_pay": pay})
        contract = contract_for_player(active, p["id"]) or {}
        start = effective_extension_start_season(active, p, str(save["state"]["current_date"]))
        new = extension_price(ext, p, contract, start, str(c.get("extension_kind") or "veteran"))
        old_price = max(ask, bar)
        rows.append({"market_m": new["market_millions"], "new_price_m": new["price_millions"],
                     "limit_m": new["limit_millions"], "new_waits": new["waits_for_free_agency"],
                     "old_price_m": round(old_price, 1), "name": p.get("name"), "team": p.get("team_abbrev") or p.get("team_id"), "age": age,
                     "pay_m": round(pay, 1), "ask_m": round(ask, 1), "ratio": round(pay / ask, 2) if ask else None,
                     "bar_m": round(bar, 1), "bar_sets_price": bar > ask, "waits": bool(ask) and bar > 1.45 * ask,
                     "kind": c.get("extension_kind"),
                     "overall": float(player_display_attribute_summary(active, p["id"]).get("overall") or 0)})
    stars = []
    priced = with_transaction_context(active)
    season = "2027-28"
    ranked = sorted(players.values(), key=lambda p: -float(player_display_attribute_summary(active, p["id"]).get("overall") or 0))
    for p in ranked[:40]:
        if not p.get("team_id"):
            continue
        try:
            fa_ask = star_market_ask_millions(priced, p, season)
        except Exception:  # noqa: BLE001
            fa_ask = None
        seasons = (contract_for_player(active, p["id"]) or {}).get("seasons") or []
        now = next((float(r.get("salary") or 0) / 1e6 for r in seasons if r.get("season") == "2026-27"), None)
        stars.append({"name": p.get("name"), "age": p.get("display_age", p.get("age")), "pay_2026_m": now,
                      "fa_ask_m": fa_ask, "max_m": round(max_salary(season, years_of_service(p, season)) / 1e6, 1)})
    def group(lo: float, hi: float) -> dict:
        g = [r for r in rows if lo <= r["age"] < hi and r["ask_m"]]
        return {"ages": f"{lo:.0f}-{hi - 1:.0f}", "players": len(g),
                "median_pay_over_ask": round(statistics.median([r["ratio"] for r in g]), 2) if g else None,
                "bar_sets_price": sum(r["bar_sets_price"] for r in g), "waits": sum(r["waits"] for r in g),
                "new_waits": sum(r["new_waits"] for r in g),
                "median_new_price_over_old": round(statistics.median([r["new_price_m"] / r["old_price_m"] for r in g if r["old_price_m"]]), 2) if g else None,
                "median_new_price_over_pay": round(statistics.median([r["new_price_m"] / r["pay_m"] for r in g if r["pay_m"]]), 2) if g else None}
    groups = [group(18, 25), group(25, 31), group(31, 45)]
    print("Extension-eligible players:", len(rows))
    for g in groups:
        print(" ", g)
    print("\nAll eligible (by pay/ask):")
    for r in sorted(rows, key=lambda r: -(r["ratio"] or 0)):
        print(f"  {r['name']:<24} {r['team']!s:<9} age {r['age']:>4.0f} ovr {r['overall']:>5.1f} pay ${r['pay_m']:>5.1f}M ask ${r['ask_m']:>5.1f}M "
              f"ratio {r['ratio']} bar ${r['bar_m']:>5.1f}M{'  BAR SETS PRICE' if r['bar_sets_price'] else ''}{'  WAITS' if r['waits'] else ''}  ({r['kind']})"
              f" | old ${r['old_price_m']}M -> market ${r['market_m']}M price ${r['new_price_m']}M limit {r['limit_m']}{'  NOW WAITS' if r['new_waits'] else ''}")
    print("\nTop-40 players under contract: 2026-27 pay vs free-agent ask (2027-28) vs maximum:")
    for s in stars:
        print(f"  {s['name']:<24} age {s['age']!s:>4} pay {s['pay_2026_m']} FA ask {s['fa_ask_m']} max {s['max_m']}")
    if args.json:
        Path(args.json).write_text(json.dumps({"groups": groups, "rows": rows, "stars": stars}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
