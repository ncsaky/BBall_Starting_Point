#!/usr/bin/env python3
"""STAR-FA-PRICES: the game's open-market price (contract_ai.open_market_price_millions, which extensions are priced
from) against the real first-year salary of every real veteran deal signed in the 2025 and 2026 summers.

Real deals: data/canonical/contract_history_2026_27.json (when each real contract was signed) and the league's real
contracts (first-season salary). Rookie-scale deals and deals under $5M are left out. Both sides are compared as a
share of that season's salary cap, so cap growth doesn't count as a gap. Prices come from a fresh 2026 save (seed 7):
today's ratings, which are closest to the 2025 and 2026 summers.

  PYTHONPATH=src .venv/bin/python scripts/market_price_vs_real.py [--json out.json]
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
    parser.add_argument("--json")
    args = parser.parse_args()
    from nba_gm_data import app_actions as aa
    from nba_gm_data.cap_rules import cap_lines_for_season
    from nba_gm_data.contract_ai import (contract_role_tier, market_price_tier, open_market_price_millions,
                                         valuation_for_player)
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, load_save, player_display_attribute_summary
    from nba_gm_data.sim import player_feature_vector
    from nba_gm_data.transactions import contract_for_player, with_transaction_context
    canonical = aa.load_app_canonical(ROOT)
    tmp = Path(tempfile.mkdtemp())
    save_path = aa.dispatch_app_action("create_save", {"team": "BKN", "name": "prices", "seed": 7}, root=ROOT,
                                       save_dir=tmp, canonical=canonical)["save_path"]
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = with_transaction_context(canonical_with_save(canonical, save))
    history = json.loads((ROOT / "data/canonical/contract_history_2026_27.json").read_text())["contracts"]
    players = {p["id"]: p for p in active.get("players", [])}
    rows = []
    for pid, h in history.items():
        if h.get("kind") == "rookie_scale" or h.get("signed_season") not in {"2025-26", "2026-27"}:
            continue
        p = players.get(pid)
        if not p:
            continue
        first = str(h.get("first_season") or h.get("signed_season"))
        seasons = (contract_for_player(active, pid) or {}).get("seasons") or []
        real = next((float(r.get("salary") or 0) / 1e6 for r in seasons if r.get("season") == first), None)
        if not real or real < 5.0:
            continue
        cap = cap_lines_for_season(first)["salary_cap"] / 1e6
        model = open_market_price_millions(active, p, first)
        valuation = valuation_for_player(active, p)
        label = contract_role_tier(p, valuation, player_feature_vector(active, p).features)
        rows.append({"name": p.get("name"), "age": p.get("display_age", p.get("age")), "signed": h.get("signed_season"),
                     "first_season": first, "years": h.get("original_contract_years"), "kind": h.get("kind"),
                     "real_m": round(real, 1), "model_m": round(model, 1), "real_cap_share": round(real / cap, 3),
                     "model_cap_share": round(model / cap, 3), "ratio_real_over_model": round(real / model, 2),
                     "tier": market_price_tier(p, valuation, label),
                     "overall": float(player_display_attribute_summary(active, pid).get("overall") or 0)})
    rows.sort(key=lambda r: -r["real_m"])

    def summary(group: list[dict]) -> dict:
        ratios = [r["ratio_real_over_model"] for r in group]
        return {"deals": len(group), "median_real_over_model": round(statistics.median(ratios), 2) if ratios else None,
                "quartiles": [round(q, 2) for q in statistics.quantiles(ratios, n=4)] if len(ratios) >= 4 else None,
                "model_within_20pct": sum(0.8 <= x <= 1.25 for x in ratios)}
    bands = {"all": rows, "real >= $30M": [r for r in rows if r["real_m"] >= 30],
             "$15-30M": [r for r in rows if 15 <= r["real_m"] < 30], "$5-15M": [r for r in rows if r["real_m"] < 15]}
    out = {k: summary(v) for k, v in bands.items()}
    for k, v in out.items():
        print(k, v)
    print()
    for r in rows:
        print(f"  {r['name']:<26} {r['age']!s:>4} ovr {r['overall']:>5.1f} signed {r['signed']} x{r['years']} {r['tier']:<17} "
              f"real ${r['real_m']:>5.1f}M model ${r['model_m']:>5.1f}M  real/model {r['ratio_real_over_model']}")
    if args.json:
        Path(args.json).write_text(json.dumps({"summary": out, "rows": rows}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
