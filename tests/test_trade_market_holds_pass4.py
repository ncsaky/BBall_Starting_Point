"""Pass 4 (A4, K's review; docs/agents/tasks/pass4-1214-T.md): a team does not start shopping a player the trade rules
hold (just signed, traded or claimed off waivers). On Dec 3 2033 Denver began shopping Luka Dončić and Golden State
Dylan Harper while their signings held them to Dec 30 (Boston: Jaylin Williams, to Dec 15), so every bid for them
could only be refused by the rules. Shopping now starts on the first market day he can be traded; an older save's
entry for a held player with no bids leaves the market."""
import unittest
from unittest.mock import patch

from nba_gm_data import trade_market as tm

from tests import test_trade_market as market_tests

league = market_tests.league

def signed_league(date: str) -> dict:
    """b1 signed with b, his contract tradeable from Dec 30 (the FA-REAL contract date)."""
    canonical = league(date=date)
    canonical["contracts"] = [{"player_id": "b1", "team_id": "b", "trade_eligible_date": "2026-12-30"}]
    return canonical


class HeldPlayersAreNotShoppedTests(unittest.TestCase):
    pairing = market_tests.ShoppingTests.pairing

    def shopped_on(self, date: str) -> list:
        market = tm.SearchMarket(signed_league(date), date, 1)
        market.filter_pairings([self.pairing("a"), self.pairing("c")], {})
        return [row["player_id"] for row in market.updates()["shopping"]]

    def test_not_shopped_while_his_signing_holds_him(self):
        self.assertEqual(self.shopped_on("2026-12-03"), [])
        self.assertEqual(self.shopped_on("2026-12-29"), [])

    def test_shopped_from_the_day_he_can_be_traded(self):
        self.assertEqual(self.shopped_on("2026-12-30"), ["b1"])

    def test_a_player_just_traded_for_is_not_shopped_either(self):
        canonical = league(date="2027-01-20")
        canonical["transaction_logs"] = [{"transaction_type": "trade", "status": "applied", "date": "2027-01-10",
                                          "assets": {"from_team_id": "x", "to_team_id": "b", "from_assets": [{"kind": "player", "id": "b1"}],
                                                     "to_assets": []}}]
        market = tm.SearchMarket(canonical, "2027-01-20", 1)
        market.filter_pairings([self.pairing("a"), self.pairing("c")], {})
        with patch("nba_gm_data.transactions.recently_traded_player_ids", return_value={"b1"}):
            self.assertEqual(market.updates()["shopping"], [])


class OlderEntriesTests(unittest.TestCase):
    def entry(self, **extra):
        return {"player_id": "b1", "player_name": "B1", "seller_id": "b", "started": "2026-12-03", "decide_by": "2026-12-08",
                "status": "shopping", "interested": ["a", "c"], "bids": [], "rounds": 0, **extra}

    def test_an_entry_for_a_held_player_leaves_the_market(self):
        save = {"trade_market": {"shopping": {"b1": self.entry()}, "negotiations": {}}}
        tm.refresh_ledger(save, signed_league("2026-12-05"), "2026-12-05")
        entry = save["trade_market"]["shopping"]["b1"]
        self.assertEqual((entry["status"], entry["lapse_reason"]), ("lapsed", "held by the trade rules"))

    def test_free_players_and_live_bidding_stay(self):
        save = {"trade_market": {"shopping": {"b1": self.entry(decide_by="2027-01-02")}, "negotiations": {}}}
        tm.refresh_ledger(save, signed_league("2026-12-30"), "2026-12-30")   # his date: free to trade
        self.assertEqual(save["trade_market"]["shopping"]["b1"]["status"], "shopping")
        save = {"trade_market": {"shopping": {"b1": self.entry(status="bidding", bids=[{"date": "2026-12-04"}])},
                                 "negotiations": {}}}
        tm.refresh_ledger(save, signed_league("2026-12-05"), "2026-12-05")
        self.assertEqual(save["trade_market"]["shopping"]["b1"]["status"], "bidding")


if __name__ == "__main__":
    unittest.main()
