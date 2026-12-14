"""PASS2-1213 worker T: the named cases for "find pick years" and "redirect an incoming player", on the user's
Washington career (fixture output/pass2-1213/base/feb05, read-only; nothing is written).

    PYTHONPATH=src python scripts/research/trade_help_cases_1213.py [--fixture feb05] [--pickle path]

Washington owns no second-round picks on Feb 5 2031 (it traded all seven of its own). The pick-years case therefore
uses an in-memory variant (``seconds_variant``): Washington is handed back its own 2034-2037 seconds (owned today by
the Clippers, Indiana and Golden State) and two 2031 seconds Charlotte owns (Milwaukee's and Phoenix's). The league
is otherwise untouched.
"""
from __future__ import annotations

import argparse
import json
import os
import pickle
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
os.environ.setdefault("NBA_GM_HEADLESS", "1")
FIXTURES = Path("/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/output/pass2-1213/base")

WAS = "team_was"
VARIANT_SECONDS = ["pick_future-was-2034-2-own", "pick_future-was-2035-2-own", "pick_future-was-2036-2-own",
                   "pick_future-was-2037-2-own", "pick_mil-2031-2", "pick_phx-2031-2"]


def load_league(name: str, pickle_path: str | None = None) -> dict:
    """The fixture's league as the game's server holds it (read-only). A pickle made by this script speeds reruns."""
    from nba_gm_data import ratings_model as rm
    if pickle_path and Path(pickle_path).exists():
        with open(pickle_path, "rb") as handle:
            league = pickle.load(handle)
        rm._load_inputs_keyed(ROOT)  # the ratings tables live in a module cache, not in the league
        return league
    from nba_gm_data.app_actions import load_app_canonical, active_canonical
    base = load_app_canonical(ROOT)
    save = next((FIXTURES / name).glob("*.json"))
    league = active_canonical(base, save)
    if pickle_path:
        with open(pickle_path, "wb") as handle:
            pickle.dump(league, handle, protocol=5)
    return league


def seconds_variant(league: dict) -> dict:
    """Washington owns VARIANT_SECONDS (in memory only)."""
    from nba_gm_data import transactions as tx
    from copy import deepcopy
    out = dict(league)
    out["draft_picks"] = deepcopy(league["draft_picks"])
    for pick in out["draft_picks"]:
        if pick["id"] in VARIANT_SECONDS:
            pick["current_owner_team_id"] = WAS
    out.pop("_transaction_pick_context_signature", None)
    return tx.with_transaction_context(out)


def player(league: dict, name: str) -> str:
    return next(p["id"] for p in league["players"] if p["name"] == name)


def pick_years_case(league: dict) -> dict:
    """Washington sends two seconds to each of two teams; Milwaukee says no."""
    date = league["meta"]["current_date"]
    legs = [
        {"from_team_id": WAS, "to_team_id": "team_nop", "assets": [
            {"kind": "player", "id": player(league, "Evan Willis")},
            {"kind": "pick", "id": "pick_mil-2031-2"}, {"kind": "pick", "id": "pick_phx-2031-2"}]},
        {"from_team_id": "team_nop", "to_team_id": WAS, "assets": [{"kind": "player", "id": player(league, "Trevor Keels")}]},
        {"from_team_id": WAS, "to_team_id": "team_mil", "assets": [
            {"kind": "pick", "id": "pick_future-was-2036-2-own"}, {"kind": "pick", "id": "pick_future-was-2037-2-own"}]},
        {"from_team_id": "team_mil", "to_team_id": WAS, "assets": [{"kind": "player", "id": player(league, "Caleb Ogunleye")}]},
    ]
    return {"proposal": {"transfers": legs, "date": date}}


def divincenzo_offer(league: dict) -> dict:
    """The offer waiting in the user's inbox on Feb 3 2031 (save user_trade_offers, pending_user_review): Washington
    sends Vince Williams Jr.; Minnesota sends Donte DiVincenzo, Jaden Ivey and Joan Beringer."""
    date = league["meta"]["current_date"]
    return {"proposal": {"from_team_id": WAS, "to_team_id": "team_min", "date": date,
                         "from_assets": [{"kind": "player", "id": player(league, "Vince Williams Jr.")}],
                         "to_assets": [{"kind": "player", "id": player(league, n)}
                                       for n in ("Donte DiVincenzo", "Jaden Ivey", "Joan Beringer")]}}


def lamelo_protected(league: dict, through: int = 20, names=("Stefan Joksimovic", "Jake LaRavia", "Ryan Kalkbrenner")) -> dict:
    """Minnesota's Feb 1 offer for LaMelo Ball (save user_trade_offers, pending_user_review: Stefan Joksimovic, Jake
    LaRavia, Ryan Kalkbrenner and Washington's 2034 first), with the user's own condition added: the 2034 first
    protected 1-``through``, Washington's 2036 first going instead if it lands there."""
    date = league["meta"]["current_date"]
    return {"proposal": {"from_team_id": WAS, "to_team_id": "team_min", "date": date,
                         "from_assets": [{"kind": "player", "id": player(league, n)}
                                         for n in names]
                         + [{"kind": "pick", "id": "pick_future-was-2034-1-own"}],
                         "to_assets": [{"kind": "player", "id": player(league, "LaMelo Ball")}]},
            "ui_pick_rules": [{"type": "protected_pick", "pick_id": "pick_future-was-2034-1-own", "from": 1,
                               "through": through, "fallback_pick_ids": ["pick_future-was-2036-1-own"]}]}


def show_pick_years(league, deal, label):
    from nba_gm_data.trade_pick_years import find_pick_years
    started = time.perf_counter()
    result = find_pick_years(league, deal, WAS)
    took = time.perf_counter() - started
    print(f"\n== {label}: {result['status']} ({took:.2f} s) {result.get('text', '')}")
    print("  on the table:", json.dumps(result.get("original", {}).get("refusals"))[:400])
    for p in result.get("proposals") or []:
        print(f"  -> {p['summary']}  cost {p['cost']} ({p['cost_change']:+.2f}), {p['edits']} changes")
        print("     teams:", [(t["team"], t["accepted"], round(t["net"] - t["needs"], 2)) for t in p["teams"]])
        for e in p["exposure"]:
            print("     exposure:", e["label"].split("\n")[0], e.get("expected_pick"), e.get("range"))
    print("  search:", result["search"])
    return result


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fixture", default="feb05")
    parser.add_argument("--pickle", default=None)
    parser.add_argument("--only", choices=["years", "terms", "redirect"], default=None)
    args = parser.parse_args()
    league = load_league(args.fixture, args.pickle)
    if args.only in (None, "years"):
        variant = seconds_variant(league)
        show_pick_years(variant, pick_years_case(variant), "Washington: two seconds each to NOP and MIL")
    if args.only in (None, "terms"):
        from nba_gm_data.trade_pick_years import find_pick_terms
        for through, names in ((20, ("Stefan Joksimovic", "Jake LaRavia", "Ryan Kalkbrenner")),
                               (20, ("Stefan Joksimovic", "Jake LaRavia", "Paul Reed"))):
            started = time.perf_counter()
            result = find_pick_terms(league, lamelo_protected(league, through, names), WAS)
            print(f"\n== terms: LaMelo for {names}, 2034 first protected 1-{through}: {result['status']} "
                  f"({time.perf_counter() - started:.2f} s) {result.get('text', '')}")
            print("  on the table:", result["original"])
            for p in result.get("proposals") or []:
                print(f"  -> {p['changes']} cost {p['cost']} ({p['cost_change']:+.2f}); exposure "
                      f"{[(e.get('chance_protected'), e.get('range')) for e in p['exposure']]}; teams "
                      f"{[(t['team'], t['accepted'], round(t['net'] - t['needs'], 2)) for t in p['teams']]}")
            print("  search:", result["search"])
    if args.only in (None, "redirect"):
        from nba_gm_data.trade_redirect import find_redirects, describe
        offer = divincenzo_offer(league)
        for name in ("Donte DiVincenzo", "Joan Beringer"):
            started = time.perf_counter()
            result = find_redirects(league, offer, WAS, player(league, name))
            print(f"\n== redirect {name}: {result['status']} ({time.perf_counter() - started:.2f} s)")
            for line in describe(result):
                print("  ", line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
