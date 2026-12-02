"""BUG-BATCH: camp deals and sign-and-trades say why the player left his old team, as other signings do."""
from __future__ import annotations

import unittest
from unittest.mock import patch

from nba_gm_data import camp, franchise_ties, sign_and_trade as snt
from tests.test_roster_edge import SignAndTrade, player, world


class CampDealDepartureTests(unittest.TestCase):
    def test_a_camp_deal_records_why_he_left(self):
        league, save = world(count=14)
        save["free_agent_origins"] = {"fa_0": {"team_id": "u", "season": "2026-27"}}
        with patch.object(camp, "opening_night", return_value="2027-10-21"):
            camp.invite(league, save, player(league, "fa_0"), "t", when="2027-08-01")
            camp.invite(league, save, player(league, "fa_1"), "t", when="2027-08-01")   # no old team: no reason
        logs = {row["assets"]["player_id"]: row for row in save["transaction_logs"] if row["transaction_type"] == "camp_signing"}
        departed = logs["fa_0"]["assets"]["departure"]
        self.assertEqual(departed["from_team_id"], "u")
        self.assertEqual(departed["key"], "no_offer")
        self.assertIn("leaving U", logs["fa_0"]["notes"])
        self.assertIn(departed["reason"], logs["fa_0"]["notes"])
        self.assertIn("Exhibit 10 camp deal", logs["fa_0"]["notes"])
        self.assertNotIn("departure", logs["fa_1"]["assets"])
        self.assertEqual(logs["fa_1"]["notes"], "Exhibit 10 camp deal: one season at the minimum, not guaranteed.")
        # The same lookup the signing wire uses finds it.
        self.assertIn("leaving U", franchise_ties.departure_text(save, "fa_0", "u"))

    def test_signing_with_his_old_team_gives_no_reason(self):
        league, save = world(count=14)
        save["free_agent_origins"] = {"fa_0": {"team_id": "t", "season": "2026-27"}}
        with patch.object(camp, "opening_night", return_value="2027-10-21"):
            camp.invite(league, save, player(league, "fa_0"), "t", when="2027-08-01")
        log = next(row for row in save["transaction_logs"] if row["transaction_type"] == "camp_signing")
        self.assertNotIn("departure", log["assets"])


class SignAndTradeDepartureTests(SignAndTrade):
    def test_the_news_and_transaction_say_why_he_left(self):
        league, save = self.world()
        save["free_agent_origins"] = {"fa": {"team_id": "s", "season": "2026-27"}}
        terms = snt.quote(league, save, player(league, "fa"), "s", "r", 15e6, 3, outgoing_ids=["r_13"])
        self.assertTrue(terms["ok"], terms["problems"])
        record = snt.execute(league, save, terms, when="2027-07-03")
        departed = record["departure"]
        self.assertEqual((departed["from_team_id"], departed["from_abbrev"]), ("s", "S"))
        headline = save["league_events"][-1]["headline"]
        self.assertTrue(headline.startswith("Sign-and-trade: S re-signed Wing"), headline)
        self.assertIn("leaving S", headline)
        self.assertIn(departed["reason"], headline)
        log = save["transaction_logs"][-1]
        self.assertEqual(log["assets"]["from_assets"][0]["departure"]["key"], departed["key"])

    def test_without_an_origin_the_headline_is_unchanged(self):
        league, save = self.world()
        terms = snt.quote(league, save, player(league, "fa"), "s", "r", 15e6, 3, outgoing_ids=["r_13"])
        record = snt.execute(league, save, terms, when="2027-07-03")
        self.assertNotIn("departure", record)
        self.assertNotIn("leaving", save["league_events"][-1]["headline"])


if __name__ == "__main__":
    unittest.main()
