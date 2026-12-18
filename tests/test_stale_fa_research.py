"""PASS 7.1: the 2026 free-agent research rows (price, years, likely suitors) are read only in the summer they were written
for (contract_ai.free_agent_research_applies, play.market_research_by_id). Every later summer prices a player from his
current circumstances: Cason Wallace asked his 2026 figure ($25.4M) in June 2035 against a contract-model price of $64.5M."""
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai, offseason_decisions, play

ROW = {"player_id": "wallace", "projected_aav": 25_376_502.52, "projected_years": 2, "likely_suitors": ["team_was"]}
CANONICAL = {"free_agent_candidates": [ROW]}

FIRST_SUMMER = {"meta": {"season": "2026-27"}, "state": {"current_date": "2026-07-28", "phase": "free_agency"}}
FIRST_SEASON_LATE = {"meta": {"season": "2026-27"}, "state": {"current_date": "2027-02-02", "phase": "regular_season"}}
JUNE_2027 = {"meta": {"season": "2026-27"}, "state": {"current_date": "2027-06-30", "phase": "free_agency"}}
JUNE_2035 = {"meta": {"season": "2034-35"}, "state": {"current_date": "2035-06-28", "phase": "re_signing"}}
PRESEASON_2036 = {"meta": {"season": "2036-37"}, "state": {"current_date": "2036-10-01", "phase": "preseason"}}


class ResearchSeasonTests(unittest.TestCase):
    def test_the_rows_are_for_the_first_season_only(self):
        self.assertTrue(contract_ai.free_agent_research_applies("2026-27"))
        for season in ("2025-26", "2027-28", "2035-36", "", None):
            self.assertFalse(contract_ai.free_agent_research_applies(season), season)

    def test_the_2026_summer_and_season_keep_the_research(self):
        for save in (FIRST_SUMMER, FIRST_SEASON_LATE):
            rows = play.market_research_by_id(CANONICAL, save)
            self.assertEqual(rows["wallace"]["projected_aav_millions"], 25.38)
            self.assertEqual(rows["wallace"]["max_years"], 2)

    def test_every_later_summer_and_season_reads_nothing(self):
        for save in (JUNE_2027, JUNE_2035, PRESEASON_2036):
            self.assertEqual(play.market_research_by_id(CANONICAL, save), {}, save["state"]["current_date"])

    def test_the_raw_reader_still_returns_the_rows(self):
        # Scripts and the research tools read the file itself; the game goes through market_research_by_id.
        self.assertIn("wallace", play.canonical_free_agent_market_by_id(CANONICAL))


class ConsumerWiringTests(unittest.TestCase):
    """Each place that used to read the rows now gets them only in the first season."""
    player = {"id": "wallace", "age": 31, "minutes_projection": 30.0, "draft_year": 2021}

    def run_market_values(self, save):
        seen = {}

        def star(active, save_, player, market):
            seen["market"] = market
            return {**market, "projected_aav_millions": 64.5}

        with patch.object(play, "with_standing_ask", return_value=None), \
                patch.object(play, "with_star_market_ask", side_effect=star), \
                patch("nba_gm_data.transactions.with_transaction_context", side_effect=lambda active: {**active, "players": [self.player]}), \
                patch.object(contract_ai, "market_pricing_player", side_effect=lambda row, valuation: row), \
                patch.object(contract_ai, "valuation_for_player", return_value={}):
            offseason_decisions.market_values({"players": [self.player]}, save, CANONICAL, [self.player])
        return seen["market"]

    def test_the_opening_ask_chain_gets_the_row_in_2026_and_nothing_later(self):
        self.assertEqual(self.run_market_values(FIRST_SUMMER)["max_years"], 2)
        self.assertEqual(self.run_market_values(JUNE_2035), {})


class RestrictedMarketAskTests(unittest.TestCase):
    def test_the_research_price_no_longer_floors_a_later_restricted_free_agents_ask(self):
        # save.annotate_star_asks: a tendered regular's market ask was max(star price, research price), in every summer.
        from nba_gm_data import save as sv
        player = {"id": "wallace", "team_id": "team_was", "age": 24, "minutes_projection": 30.0}
        for next_season, expected_floor in (("2026-27", 25.38), ("2027-28", 0.0)):
            active = {"players": [dict(player)], "player_asset_valuations": [
                {"player_id": "wallace", "on_court_value": 50.0}]}
            with patch.object(sv, "restricted_regular", return_value=True), \
                    patch.object(sv, "contract_last_season", return_value="2025-26"), \
                    patch.object(sv, "display_minutes_projection", return_value=30.0), \
                    patch.object(sv, "franchise_tie", return_value={"icon": False, "loyal": False}), \
                    patch("nba_gm_data.transactions.with_transaction_context", side_effect=lambda a: a), \
                    patch("nba_gm_data.contract_ai.star_market_ask_millions", return_value=None), \
                    patch("nba_gm_data.contract_ai.ordinary_price_millions", return_value=None), \
                    patch("nba_gm_data.contract_ai.re_signing_role_price_millions", return_value=None), \
                    patch("nba_gm_data.contract_ai.bird_rights", return_value={}), \
                    patch("nba_gm_data.contract_ai.last_season_minutes", return_value=30.0), \
                    patch("nba_gm_data.contract_ai.years_of_service", return_value=4), \
                    patch("nba_gm_data.payroll_plan.team_phase", return_value="contend"), \
                    patch("nba_gm_data.offseason_decisions.standing_market_ask", return_value=None):
                sv.annotate_star_asks(active, {}, next_season, {"meta": {"season": "2026-27"}}, [ROW])
            self.assertAlmostEqual(float(active["players"][0].get("_market_ask_millions") or 0.0), expected_floor, places=1, msg=next_season)


if __name__ == "__main__":
    unittest.main()
