#!/usr/bin/env python3
"""How steep is the trade-value scale? (TRADE-VALUE-SCALE, 2026-12-06)

Trades are judged by adding prices up, so the shape of the scale decides whether three ordinary first-round picks
out-value a star. This prints, for one save (or a fresh league):

1. the price of a player by league rank, and about twenty well-known players;
2. first-round pick prices by draft year, known draft slots, second-round picks and swap rights;
3. what six real blockbuster trades would score here, with today's players and picks standing in for the real ones;
4. two plain checks: the largest pile of picks any team could send against the tenth-best player, and three good
   role players against a star. Piles are counted the way the engine counts them in one package.

Every price comes from the engine's own functions (``transactions._search_market_value``, ``pick_asset_value``,
``pick_swap_asset_value``), so running it before and after a change shows exactly what the change did.

    PYTHONPATH=src .venv/bin/python scripts/trade_value_scale_probe.py [--save PATH] [--json-out PATH]

A stand-in is found by description, not by name: "one of the 5th to 12th best players on court, aged 27 to 31". The
three players closest to the middle of that band are taken and the middle price of the three is used; their names are
printed so the reader can judge the match. A "good team's first" is the middle price of the unprotected firsts, that
many drafts ahead, of the ten teams forecast to finish best.
"""
from __future__ import annotations

import argparse
import json
import statistics
from pathlib import Path
from typing import Any

from nba_gm_data import app_actions
from nba_gm_data import transactions as tx

try:   # the engine's rule for a pile of firsts in one package; absent before TRADE-VALUE-SCALE
    from nba_gm_data.trade_value_scale import pile_adjustment
except ImportError:
    def pile_adjustment(values: list[float]) -> float:
        return 0.0

ROOT = Path(__file__).resolve().parents[1]

WATCH = [
    "Victor Wembanyama", "Shai Gilgeous-Alexander", "Nikola Jokić", "Luka Dončić", "Giannis Antetokounmpo",
    "Anthony Edwards", "Cade Cunningham", "Jayson Tatum", "Tyrese Haliburton", "Cooper Flagg", "AJ Dybantsa",
    "Chet Holmgren", "Paolo Banchero", "Evan Mobley", "Jalen Brunson", "Donovan Mitchell", "Stephen Curry",
    "Kevin Durant", "Amen Thompson", "Donovan Clingan", "Mikal Bridges", "Desmond Bane", "Rudy Gobert",
    "Santi Aldama", "Miles McBride",
]
RANKS = (1, 3, 5, 8, 10, 15, 20, 30, 40, 60, 90, 120, 150, 200, 300)

# The six reference trades. Players: ("player", label, rank band on court, age band[, "young" for a rookie-deal
# prospect]). Picks: ("first", drafts ahead) is a good team's unprotected first; ("slot", n) a known pick at n;
# ("swap", drafts ahead); ("second",). Ranks and ages are the real player's standing when he was traded.
REFERENCE_TRADES = [
    {"name": "Paul George to the Clippers, 2019",
     "star": ("player", "Paul George (29, third in the MVP vote)", (5, 12), (27, 31)),
     "package": [("first", 2), ("first", 3), ("first", 4), ("first", 5), ("first", 7), ("swap", 4), ("swap", 6),
                 ("player", "Gilgeous-Alexander (21, promising after one season)", (70, 130), (20, 22), "young"),
                 ("player", "Gallinari (31, good starter, expiring)", (60, 100), (30, 33))]},
    {"name": "Rudy Gobert to Minnesota, 2022",
     "star": ("player", "Rudy Gobert (30, top defender)", (12, 22), (29, 32)),
     "package": [("first", 1), ("first", 3), ("first", 5), ("first", 7), ("swap", 4), ("slot", 22),
                 ("player", "Beverley (34, role player)", (150, 220), (31, 35)),
                 ("player", "Beasley (25, role player)", (150, 220), (24, 27)),
                 ("player", "Vanderbilt (23, role player)", (150, 220), (22, 25))]},
    {"name": "Mikal Bridges to New York, 2024",
     "star": ("player", "Mikal Bridges (28, good starter, cheap deal)", (35, 60), (26, 29)),
     "package": [("first", 1), ("first", 1), ("first", 3), ("first", 5), ("first", 7), ("swap", 4), ("second",),
                 ("player", "Bogdanović (35, role player)", (120, 180), (33, 37))]},
    {"name": "Desmond Bane to Orlando, 2025",
     "star": ("player", "Desmond Bane (27, good starter)", (35, 55), (25, 28)),
     "package": [("slot", 16), ("first", 1), ("first", 3), ("first", 5), ("swap", 4),
                 ("player", "Caldwell-Pope (32, role player)", (150, 220), (30, 34)),
                 ("player", "Cole Anthony (25, reserve)", (180, 250), (23, 27))]},
    {"name": "Donovan Mitchell to Cleveland, 2022",
     "star": ("player", "Donovan Mitchell (26, All-Star guard)", (12, 22), (24, 27)),
     "package": [("first", 3), ("first", 5), ("first", 7), ("swap", 4), ("swap", 6), ("slot", 14),
                 ("player", "Markkanen (25, starter then)", (80, 130), (23, 26)),
                 ("player", "Sexton (23, guard off an injury)", (110, 170), (22, 25))]},
    {"name": "Kevin Durant to Phoenix, 2023",
     "star": ("player", "Kevin Durant (34, still top ten)", (3, 9), (32, 37)),
     "package": [("first", 1), ("first", 2), ("first", 4), ("first", 6), ("swap", 5),
                 ("player", "Mikal Bridges then (26, starter, cheap long deal)", (50, 80), (24, 27)),
                 ("player", "Cam Johnson (26, starter)", (90, 130), (24, 27)),
                 ("player", "Crowder (32, reserve)", (200, 280), (30, 34))]},
]


def load(save: str | None) -> dict[str, Any]:
    canonical = app_actions.load_app_canonical(ROOT)
    if save:
        return app_actions.active_canonical(canonical, Path(save))
    return tx.with_transaction_context(canonical)


def player_rows(league: dict[str, Any]) -> list[dict[str, Any]]:
    values = tx.player_asset_values_by_id(league)
    rows = []
    for player in league["players"]:
        if not player.get("team_id") or player.get("_inactive_player") or tx.is_contract_only(player):
            continue
        value = values.get(player["id"]) or {}
        rows.append({
            "id": player["id"], "name": player["name"], "team": str(player["team_id"])[5:].upper(),
            "age": float(player.get("display_age", player.get("age")) or 27),
            "price": float(tx._search_market_value(league, player, value)),
            "on_court": float(value.get("on_court_value") or 0.0),
            "upside": float(value.get("development_upside") or 0.0),
            "surplus": float(value.get("contract_surplus") or 0.0),
            "draft_year": player.get("draft_year"), "draft_position": player.get("draft_position"),
            "draft_round": player.get("draft_round"), "goat": tx.goat_exception_player(player),
        })
    for rank, row in enumerate(sorted(rows, key=lambda r: (-r["on_court"], r["id"])), 1):
        row["court_rank"] = rank
    rows.sort(key=lambda r: (-r["price"], r["id"]))
    for rank, row in enumerate(rows, 1):
        row["price_rank"] = rank
    return rows


def active_year(league: dict[str, Any]) -> int:
    meta = league.get("meta") or {}
    return tx.season_start_from_label(str(meta.get("active_season") or meta.get("season") or tx.CANONICAL_SEASON))


def first_round_picks(league: dict[str, Any]) -> list[dict[str, Any]]:
    rows = []
    for pick in league.get("draft_picks", []):
        if int(pick.get("round") or 2) != 1:
            continue
        price = tx.pick_asset_value(pick, "balanced")
        if price <= 0:
            continue
        rows.append({"id": pick["id"], "year": tx.pick_season_start(pick), "price": price,
                     "team": pick.get("original_team_id"), "slot": pick.get("overall_pick") or pick.get("projected_pick_slot"),
                     "plain": not (pick.get("protections") or pick.get("protection_summary")
                                   or pick.get("_ranked_entitlement") or pick.get("_nested_entitlement")
                                   or float(pick.get("_protection_value_factor") or 1.0) != 1.0)})
    return rows


class Prices:
    """Stand-in prices for the reference trades, from the league's own players and picks."""

    def __init__(self, league: dict[str, Any]):
        self.league = league
        self.players = player_rows(league)
        self.year = active_year(league)
        self.firsts = first_round_picks(league)
        nearest = [p for p in self.firsts if p["year"] == min(f["year"] for f in self.firsts) and p["slot"]]
        by_team: dict[str, float] = {}
        for pick in nearest:
            by_team.setdefault(pick["team"], float(pick["slot"]))
        self.good_teams = {team for team, _ in sorted(by_team.items(), key=lambda item: -item[1])[:10]}
        swaps = [tx.pick_swap_asset_value(league, swap, "balanced")
                 for team in league["teams"] for swap in tx.tradeable_pick_swaps_for_team(league, team["id"])
                 if int(swap.get("round") or 2) == 1]
        self.swaps = sorted(value for value in swaps if value > 0)
        seconds = [tx.pick_asset_value(pick, "balanced") for pick in league.get("draft_picks", [])
                   if int(pick.get("round") or 2) == 2]
        self.seconds = sorted(value for value in seconds if value > 0)

    def player(self, ranks: tuple[int, int], ages: tuple[int, int], young: bool = False) -> tuple[float, str]:
        middle = (ranks[0] + ranks[1]) / 2
        pool = [row for row in self.players if ranks[0] <= row["court_rank"] <= ranks[1]
                and ages[0] <= row["age"] <= ages[1] and not row["goat"] and (not young or row["upside"] >= 3)]
        if len(pool) < 3:   # a thin band: widen the ranks by half, keep the ages
            reach = (ranks[1] - ranks[0]) / 2
            pool = [row for row in self.players if ranks[0] - reach <= row["court_rank"] <= ranks[1] + reach
                    and ages[0] <= row["age"] <= ages[1] and not row["goat"]]
        pool.sort(key=lambda row: (abs(row["court_rank"] - middle), row["id"]))
        chosen = pool[:3]
        if not chosen:
            return 0.0, "no stand-in found"
        return statistics.median(row["price"] for row in chosen), ", ".join(row["name"] for row in chosen)

    def good_first(self, ahead: int) -> float:
        years = sorted({p["year"] for p in self.firsts})
        year = min(max(self.year + ahead, years[0]), years[-1])
        prices = [p["price"] for p in self.firsts if p["year"] == year and p["team"] in self.good_teams and p["plain"]]
        if not prices:
            prices = [p["price"] for p in self.firsts if p["year"] == year and p["team"] in self.good_teams]
        return statistics.median(prices) if prices else 0.0

    def slot(self, number: int) -> float:
        return tx.pick_asset_value({"id": f"probe-{number}", "round": 1, "overall_pick": number, "season": str(self.year + 1),
                                    "current_owner_team_id": "probe", "original_team_id": "probe",
                                    "_active_season": f"{self.year}-{str(self.year + 1)[2:]}"},
                                   "balanced")

    def swap(self, ahead: int) -> float:
        del ahead   # the save's own first-round swap rights; too few to split by year
        return statistics.median(self.swaps) if self.swaps else 0.0

    def second(self) -> float:
        return statistics.median(self.seconds) if self.seconds else 0.0

    def asset(self, spec: tuple) -> tuple[str, float]:
        kind = spec[0]
        if kind == "player":
            price, names = self.player(spec[2], spec[3], young=len(spec) > 4)
            return f"{spec[1]} -> {names}", price
        if kind == "first":
            return f"a good team's first, {spec[1]} draft{'s' if spec[1] != 1 else ''} ahead", self.good_first(spec[1])
        if kind == "slot":
            return f"a known No. {spec[1]} pick", self.slot(spec[1])
        if kind == "swap":
            return "a first-round swap right", self.swap(spec[1])
        return "a second-round pick", self.second()


def build(save: str | None) -> dict[str, Any]:
    league = load(save)
    prices = Prices(league)
    players = prices.players
    by_rank = {rank: round(players[rank - 1]["price"], 1) for rank in RANKS if rank <= len(players)}
    watch = [row for name in WATCH for row in players if row["name"] == name]
    firsts = prices.firsts
    by_year = {}
    for year in sorted({p["year"] for p in firsts}):
        values = sorted(p["price"] for p in firsts if p["year"] == year)
        good = [p["price"] for p in firsts if p["year"] == year and p["team"] in prices.good_teams and p["plain"]]
        by_year[year] = {"count": len(values), "low": values[0], "middle": round(statistics.median(values), 1),
                         "high": values[-1], "good_team": round(statistics.median(good), 1) if good else None}
    all_firsts = sorted(p["price"] for p in firsts)
    trades = []
    for trade in REFERENCE_TRADES:
        star_label, star_price = prices.asset(trade["star"])
        parts = [prices.asset(spec) for spec in trade["package"]]
        pile = pile_adjustment([price for spec, (_, price) in zip(trade["package"], parts) if spec[0] in ("first", "slot", "swap")])
        total = sum(price for _, price in parts) + pile
        trades.append({"name": trade["name"], "star": star_label, "star_price": round(star_price, 1),
                       "package": [(label, round(price, 1)) for label, price in parts] + ([("pile discount", round(pile, 1))] if pile else []),
                       "package_total": round(total, 1),
                       "ratio": round(total / star_price, 2) if star_price else None})
    # The largest pile of first-round picks any one team could send (its seven best tradeable firsts), against the
    # tenth-best player on court who is not LeBron James.
    piles = []
    for team in league["teams"]:
        own = sorted((tx.pick_asset_value(pick, "balanced") for pick in tx.tradeable_picks_for_team(league, team["id"])
                      if int(pick.get("round") or 2) == 1), reverse=True)[:7]
        piles.append((round(sum(own) + pile_adjustment(own), 1), len(own), team["abbrev"]))
    piles.sort(reverse=True)
    on_court = sorted((row for row in players if not row["goat"]), key=lambda row: row["court_rank"])
    tenth = on_court[9]
    # What a good team could really send: five unprotected firsts and two swap rights (the Paul George price).
    good_five = [prices.good_first(ahead) for ahead in (1, 3, 4, 5, 7)] + 2 * [prices.swap(0)]
    good_five = sum(good_five) + pile_adjustment(good_five)
    role = [row for row in on_court if 90 <= row["court_rank"] <= 110 and 24 <= row["age"] <= 30][:3]
    return {
        "save": save, "date": (league.get("meta") or {}).get("current_date"), "players": len(players),
        "price_by_rank": by_rank,
        "watch": [{k: row[k] for k in ("name", "team", "age", "on_court", "court_rank", "price", "price_rank")} for row in watch],
        "top_by_price": [{k: row[k] for k in ("name", "age", "on_court", "court_rank", "price")} for row in players[:30]],
        "firsts": {"count": len(all_firsts), "low": all_firsts[0], "quarter": all_firsts[len(all_firsts) // 4],
                   "middle": round(statistics.median(all_firsts), 1), "three_quarters": all_firsts[3 * len(all_firsts) // 4],
                   "high": all_firsts[-1], "by_year": by_year,
                   "known_slots": {slot: round(prices.slot(slot), 1) for slot in (1, 2, 3, 5, 8, 10, 14, 20, 25, 30)}},
        "second_middle": round(prices.second(), 1),
        "swap_middle": round(prices.swap(0), 1), "swap_high": prices.swaps[-1] if prices.swaps else None,
        "reference_trades": trades,
        "pick_pile": {"largest": piles[0], "tenth_best_player": (tenth["name"], round(tenth["price"], 1)),
                      "good_team_five_and_two_swaps": round(good_five, 1)},
        "role_players": {"three": [(row["name"], round(row["price"], 1)) for row in role],
                         "sum": round(sum(row["price"] for row in role), 1),
                         "star": (tenth["name"], round(tenth["price"], 1))},
    }


def show(report: dict[str, Any]) -> None:
    print(f"Save: {report['save'] or 'fresh league'}; date {report['date']}; {report['players']} rostered players\n")
    print("1. Player price by league rank (ranked by price)")
    print("   " + "  ".join(f"#{rank}: {price}" for rank, price in report["price_by_rank"].items()))
    print(f"\n   {'player':26s} {'team':4s} {'age':>3s} {'on court':>8s} {'rank':>5s} {'price':>7s} {'rank':>5s}")
    for row in report["watch"]:
        print(f"   {row['name'][:26]:26s} {row['team']:4s} {row['age']:3.0f} {row['on_court']:8.1f} "
              f"{row['court_rank']:5d} {row['price']:7.1f} {row['price_rank']:5d}")
    print("\n   Thirty highest prices:")
    for index, row in enumerate(report["top_by_price"], 1):
        print(f"   {index:3d} {row['name'][:26]:26s} {row['age']:3.0f}  on court {row['on_court']:5.1f} "
              f"(#{row['court_rank']})  price {row['price']:7.1f}")
    firsts = report["firsts"]
    print(f"\n2. First-round picks ({firsts['count']}): lowest {firsts['low']}, quarter {firsts['quarter']}, "
          f"middle {firsts['middle']}, three quarters {firsts['three_quarters']}, highest {firsts['high']}")
    for year, row in firsts["by_year"].items():
        print(f"   {year}: {row['count']} picks, lowest {row['low']}, middle {row['middle']}, highest {row['high']}, "
              f"a good team's {row['good_team']}")
    print("   A known draft slot: " + "  ".join(f"No. {slot}: {price}" for slot, price in firsts["known_slots"].items()))
    print(f"   Second-round pick, middle price: {report['second_middle']}; first-round swap right, middle "
          f"{report['swap_middle']}, highest {report['swap_high']}")
    print("\n3. Real trades with today's stand-ins (package total / star price; 1.0 is even)")
    for trade in report["reference_trades"]:
        print(f"\n   {trade['name']}: package {trade['package_total']} for a star priced {trade['star_price']}"
              f" -> {trade['ratio']}")
        print(f"     star: {trade['star']}")
        for label, price in trade["package"]:
            print(f"     {price:7.1f}  {label}")
    pile, star = report["pick_pile"]["largest"], report["pick_pile"]["tenth_best_player"]
    print(f"\n4. Largest pile of firsts one team could send: {pile[2]}, {pile[1]} picks worth {pile[0]}; "
          f"a good team's five firsts and two swaps are worth {report['pick_pile']['good_team_five_and_two_swaps']}; "
          f"the tenth-best player on court ({star[0]}) is priced {star[1]}")
    role = report["role_players"]
    print("   Three good role players: " + ", ".join(f"{name} {price}" for name, price in role["three"])
          + f" = {role['sum']} against {role['star'][0]} at {role['star'][1]}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--save", help="a save file; without it, the league as a new career starts")
    parser.add_argument("--json-out")
    args = parser.parse_args()
    report = build(args.save)
    show(report)
    if args.json_out:
        Path(args.json_out).write_text(json.dumps(report, indent=1, default=str))


if __name__ == "__main__":
    main()
