"""PASS 7.1 (stale free-agent research): reproduce and measure how the 2026 free-agent research rows leak into later
summers. Reads a COPY of a June save (never writes one). Run, for example:

    PYTHONPATH=src .venv/bin/python scripts/research/pass71_stale_research.py wallace --save output/pass71/saves/p7_jun28.json
    PYTHONPATH=src .venv/bin/python scripts/research/pass71_stale_research.py exposure --save output/pass71/saves/p7_jun28.json

``wallace``: Cason Wallace and Tyrese Haliburton: the stored ask, the research row, the opening-ask chain's answer, the
contract model and the live comparables chart. ``exposure``: for every player who could be priced in this summer, how
many would still take a research figure or research years (potential) and how many actually get a different ask or
contract length because of it (real).
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))


def load(path: str):
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.save import canonical_with_save
    from nba_gm_data.transactions import with_transaction_context
    canonical = load_app_canonical(ROOT)
    save = json.loads(Path(path).read_text(encoding="utf-8"))
    active = canonical_with_save(canonical, save)
    active["_allow_internal_caches"] = True
    return canonical, save, with_transaction_context(active)


def chain(canonical, save, priced, player, gated=True):
    """What the opening-ask chain answers for him today (nothing saved), and which rule set it. ``gated`` False: the
    raw 2026 research rows (the behaviour before PASS 7.1); True: through the season check (market_research_by_id)."""
    from nba_gm_data.contract_ai import market_pricing_player, valuation_for_player
    from nba_gm_data import play
    rows = play.market_research_by_id(canonical, save) if gated else play.canonical_free_agent_market_by_id(canonical)
    research = rows.get(player["id"]) or {}
    row = market_pricing_player(player, valuation_for_player(priced, player))
    market = play.opening_market(priced, save, row, research)
    return research, market, play.free_agency_initial_ask(row, market)


def wallace(args):
    canonical, save, priced = load(args.save)
    from nba_gm_data import contract_ai as C
    by = {p["name"]: p for p in priced["players"]}
    season = args.season
    state = save.get("free_agency_state") or {}
    print("save phase", (save.get("state") or {}).get("phase"), "date", (save.get("state") or {}).get("current_date"),
          "meta season", (save.get("meta") or {}).get("season"), "| fa state season", state.get("season"))
    vals = {v["player_id"]: v for v in priced["player_asset_valuations"]}
    rank = {pid: i + 1 for i, (pid, _v) in enumerate(sorted(vals.items(), key=lambda kv: -float(kv[1]["on_court_value"])))}
    for name in args.players:
        p = by[name]
        research, market, ask = chain(canonical, save, priced, p, gated=False)
        _r2, market2, ask2 = chain(canonical, save, priced, p, gated=True)
        quote = C.contract_model_quote(priced, p, season)
        print("=" * 72)
        print(name, "age", p.get("age"), "rank", rank.get(p["id"]), "of", len(rank))
        print(" stored ask (player_asks_millions):", (state.get("player_asks_millions") or {}).get(p["id"]))
        print(" research row: aav %.2fM years %s tier %s" % (float(research.get("projected_aav_millions") or 0),
                                                              research.get("max_years"), research.get("market_tier")))
        print(" opening chain BEFORE the fix (raw research rows): ask %.1fM source %s years<=%s" % (ask, market.get("ask_source", "research/none"), research.get("max_years")))
        print(" opening chain AFTER the fix (season-gated):       ask %.1fM source %s" % (ask2, market2.get("ask_source", "research/none")))
        print(" contract model: tier %s uncapped %.1f max %.1f rank %s" % (quote["tier"], quote["uncapped"], quote["maximum"], quote["rank"]))
        print(" open_market_price_millions:", C.open_market_price_millions(priced, p, season, save))
        # The talks page's comparables plot (contract_comparables_action -> extension_analysis.comparable_contracts).
        from nba_gm_data.contract_ai import with_extension_context
        from nba_gm_data.extension_analysis import comparable_contracts
        if "_ext" not in globals():
            globals()["_ext"] = with_extension_context(priced)
        comps = comparable_contracts(globals()["_ext"], p, "2034-35", season)
        print(" comparables chart: %d contracts, %s closely rated, median of the close ones %s (low %s, high %s)" % (
            len(comps.get("comparables") or []), comps.get("close_count"), comps.get("close_median"),
            comps.get("close_low"), comps.get("close_high")))


def exposure(args):
    """Potential exposure (research rows that still exist) against real impact (asks and contract lengths that would
    differ if every research row were read, as before the fix, against not at all)."""
    canonical, save, priced = load(args.save)
    if args.as_of:   # price the players as in that summer's market (the save is only read, never written)
        save["state"]["current_date"] = args.as_of
    from nba_gm_data import play
    from nba_gm_data.contract_ai import market_pricing_player, valuation_for_player
    report = play.canonical_free_agent_market_by_id(canonical)
    active_ids = {p["id"] for p in priced["players"]}
    generated = set((save.get("generated_players") or {}).keys()) if isinstance(save.get("generated_players"), dict) else {
        str(g.get("id")) for g in (save.get("generated_players") or [])}
    season = play.contract_start_season_for_signing(save)
    pool = set(save.get("free_agent_player_ids") or [])
    print("save", args.save, "| meta season", (save.get("meta") or {}).get("season"), "| date", (save.get("state") or {}).get("current_date"),
          "| signing season", season)
    print("research rows:", len(report), "| still in the league:", sum(1 for pid in report if pid in active_ids),
          "| generated players with a row:", len(generated & set(report)))
    on_team = [p for p in priced["players"] if p.get("team_id")]
    survivors = [p for p in priced["players"] if p["id"] in report]
    print("players with a row: on a team %d (of %d), in the free-agent pool %d" % (
        sum(1 for p in survivors if p.get("team_id")), len(on_team), sum(1 for p in survivors if p["id"] in pool)))
    changed_ask, rows, short_years = 0, [], []
    for p in survivors:
        research = report[p["id"]]
        try:
            row = market_pricing_player(p, valuation_for_player(priced, p))
            with_r = play.opening_market(priced, save, row, research)
            without = play.opening_market(priced, save, row, {})
            a = play.free_agency_initial_ask(row, with_r)
            b = play.free_agency_initial_ask(row, without)
            pref = play.free_agency_preferred_years(row, b, save)
            safe = play.extension_safe_year_limit(row, season, 4)
        except Exception as exc:  # pragma: no cover
            print("skip", p["name"], exc)
            continue
        if abs(a - b) > 0.05:
            changed_ask += 1
            rows.append((p["name"], p.get("age"), a, b, with_r.get("ask_source"), without.get("ask_source"), "pool" if p["id"] in pool else "team"))
        before_years = min(int(research.get("max_years") or 4), pref, safe)
        after_years = min(4, pref, safe)
        if before_years != after_years:
            short_years.append((p["name"], p.get("age"), research.get("max_years"), before_years, after_years, "pool" if p["id"] in pool else "team"))
    print("REAL IMPACT: asks that differ: %d | contract lengths that differ: %d (of %d surviving rows)" % (changed_ask, len(short_years), len(survivors)))
    rows.sort(key=lambda r: -abs(r[2] - r[3]))
    for r in rows[:args.top]:
        print("  ask  %-24s age %-4s with-research %6.1f  model %6.1f  (%s -> %s) [%s]" % r)
    for r in short_years[:args.top]:
        print("  years %-24s age %-4s research max %s: offers cap at %s, uncapped %s [%s]" % r)
    print("underpriced by the stale row: %d, overpriced: %d" % (sum(1 for r in rows if r[2] < r[3]), sum(1 for r in rows if r[2] > r[3])))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name, fn in (("wallace", wallace), ("exposure", exposure)):
        sp = sub.add_parser(name)
        sp.add_argument("--save", required=True)
        sp.add_argument("--season", default="2035-36")
        sp.add_argument("--players", nargs="*", default=["Cason Wallace", "Tyrese Haliburton"])
        sp.add_argument("--top", type=int, default=25)
        sp.add_argument("--as-of", default=None, help="exposure: pretend today is this date (a June 30) in the same save")
        sp.set_defaults(fn=fn)
    args = ap.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
