#!/usr/bin/env python3
"""STAR-CONTRACTS: price the league's best players in a save without simulating (measurement only).

For the top players by trade value: his market tier, the open-market price the game would ask for him next summer,
his extension price (and whether he would wait for free agency), the most he may be paid (his max by years in the
league; for a rookie-scale extension his max), and his current contract.

  PYTHONPATH=src .venv/bin/python scripts/star_contract_probe.py --save <save.json> [--top 50]
  PYTHONPATH=src .venv/bin/python scripts/star_contract_probe.py --new --top 50      # a fresh 2026 save
"""
from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical  # noqa: E402
from nba_gm_data.cap_rules import cap_lines_for_season, max_salary, max_salary_share  # noqa: E402
from nba_gm_data.contract_ai import (  # noqa: E402
    contract_role_tier, extension_contract_window, extension_price, market_price_tier, market_pricing_player,
    open_market_price_millions, valuation_for_player, with_extension_context, years_of_service,
)
from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, load_save  # noqa: E402
from nba_gm_data.sim import player_feature_vector  # noqa: E402
from nba_gm_data.transactions import contract_for_player  # noqa: E402


def season_label(start: int) -> str:
    return f"{start}-{str(start + 1)[2:]}"


def salary_of(contract: dict[str, Any] | None, season: str) -> float:
    for row in (contract or {}).get("seasons", []) or []:
        if str(row.get("season")) == season and row.get("salary") is not None:
            return float(row["salary"]) / 1e6
    return 0.0


def last_season(contract: dict[str, Any] | None) -> str:
    rows = [str(r.get("season")) for r in (contract or {}).get("seasons", []) or [] if r.get("salary") is not None]
    return max(rows) if rows else "-"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--save")
    parser.add_argument("--new", action="store_true")
    parser.add_argument("--top", type=int, default=50)
    parser.add_argument("--json")
    parser.add_argument("--sort", choices=("value", "on_court"), default="value")
    args = parser.parse_args()
    canonical = load_app_canonical(ROOT)
    if args.new:
        tmp = Path(tempfile.mkdtemp(prefix="star_probe_"))
        result = dispatch_app_action("create_save", {"team": "BKN", "seed": 7, "save_name": "probe"}, root=ROOT,
                                     save_dir=tmp, canonical=canonical)
        save_path = result["save_path"]
    else:
        save_path = args.save
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = with_extension_context(canonical_with_save(canonical, save))
    current = str(save["meta"]["season"])
    next_season = season_label(int(current[:4]) + 1)
    cap = cap_lines_for_season(next_season)["salary_cap"] / 1e6
    vals = {v["player_id"]: v for v in active.get("player_asset_valuations", [])}
    rows = []
    for player in active["players"]:
        if not player.get("team_id"):
            continue
        val = vals.get(player["id"])
        if not val:
            continue
        key = "on_court_value" if args.sort == "on_court" else "player_value"
        rows.append((float(val.get(key) or 0), player, val))
    rows.sort(key=lambda r: -r[0])
    out = []
    print(f"save season {current}; prices for {next_season}; cap {cap:.1f}M")
    print(f"{'#':>2} {'player':24s} {'age':>4} {'yrs':>3} {'val':>5} {'oc':>5} {'min':>4} {'tier':18s} {'mkt tier':18s} "
          f"{'now':>6} {'starts':>7} {'max':>5} {'mkt':>5} {'%cap':>5} {'ext':>5} {'1st':>5} {'%cap':>5} {'kind':10s} wait")
    for i, (_key, player, val) in enumerate(rows[: args.top], 1):
        value = float(val.get("player_value") or 0)
        contract = contract_for_player(active, player["id"]) or {}
        # His next deal starts the season after his contract ends (at the earliest next season).
        ends = last_season(contract)
        start_year = max(int(next_season[:4]), int(ends[:4]) + 1 if ends != "-" else 0)
        start = season_label(start_year)
        service = years_of_service(player, start)
        mx = max_salary(start, service) / 1e6
        cap = cap_lines_for_season(start)["salary_cap"] / 1e6
        try:
            market = open_market_price_millions(active, player, start, save)
        except TypeError:
            market = open_market_price_millions(active, player, start)
        priced_player = market_pricing_player(player, val)
        features = player_feature_vector(active, priced_player, include_spatial=False).features
        tier = contract_role_tier(priced_player, val, features)
        mtier = market_price_tier(priced_player, val, tier)
        window = extension_contract_window(contract, player)
        kind = window.get("extension_kind") or "veteran"
        try:
            ext = extension_price(active, player, contract, start, kind, save=save, team_id=player.get("team_id"),
                                  signing_season=season_label(start_year - 1))
        except TypeError:   # before STAR-CONTRACTS
            ext = extension_price(active, player, contract, start, kind)
        ref = ext.get("reference", "flat")
        # The first season an AI team writes for a four-season rising deal (flat-priced deals start lower).
        first = ext["price_millions"] if ref == "rising" else ext["price_millions"] * 4 / 4.48
        if ext["limit_millions"]:
            first = min(first, ext["limit_millions"])
        row = {
            "rank": i, "start": start, "name": player.get("name"), "age": player.get("age"), "service": service,
            "player_value": round(value, 1), "on_court": round(float(val.get("on_court_value") or 0), 1),
            "minutes": round(float(priced_player.get("minutes_projection") or 0), 1), "tier": tier, "market_tier": mtier,
            "salary_now": round(salary_of(contract, current), 1), "ends": last_season(contract),
            "max": round(mx, 1), "max_share": max_salary_share(service), "market": market,
            "market_share": round(market / cap, 3), "ext_price": ext["price_millions"], "ext_limit": ext["limit_millions"],
            "kind": kind, "eligible": window.get("eligible"), "waits": ext["waits_for_free_agency"],
            "reference": ref, "max_deal": ext.get("max_deal"), "max_rule": ext.get("max_rule"),
            "ext_first_year": round(first, 1), "ext_first_share": round(first / cap, 3),
        }
        out.append(row)
        print(f"{i:2d} {str(player.get('name'))[:24]:24s} {float(player.get('age') or 0):4.1f} {service:3d} {value:5.1f} "
              f"{row['on_court']:5.1f} {row['minutes']:4.1f} {tier:18s} {mtier:18s} {row['salary_now']:6.1f} "
              f"{start:>7} {mx:5.1f} {market:5.1f} {market / cap * 100:4.0f}% {ext['price_millions']:5.1f} "
              f"{first:5.1f} {first / cap * 100:4.0f}% "
              f"{kind[:10]:10s} {'W' if ext['waits_for_free_agency'] else ''}{' elig' if window.get('eligible') else ''}"
              f"{' MAX' if ext.get('max_deal') else ''}{' ' + ext['max_rule'] if ext.get('max_rule') else ''}")
    if args.json:
        Path(args.json).write_text(json.dumps(out, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
