"""CONTRACT-GAPS: extension prices for every player outside the league's top 60 come from what real extensions of his
rank, minutes and age paid (whatever his contract tier), and computer teams send a qualifying offer about the size of a
minimum salary after 800 minutes, the bar real teams used."""
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai as ca, offseason_decisions as od
from nba_gm_data.cap_ledger import minimum_salary
from nba_gm_data.cap_rules import cap_lines_for_season

START = "2029-30"


def league(rank: int, player_id: str = "p", size: int = 400) -> dict:
    """A whole league's valuations with ``player_id`` at ``rank`` (1 = best)."""
    rows = []
    for index in range(size):
        pid = player_id if index == rank - 1 else f"other{index}"
        rows.append({"player_id": pid, "on_court_value": 80.0 - index * 0.1, "player_value": 47.0})
    return {"player_asset_valuations": rows}


def summer(minutes_a_game: float, player_id: str = "p") -> dict:
    return {"meta": {"season": "2027-28"}, "state": {"phase": "re_signing", "current_date": "2028-06-17"},
            "player_season_stats": {player_id: {"games": 60, "minutes": 60 * minutes_a_game}}}


def contract(salary: float) -> dict:
    return {"player_id": "p", "seasons": [{"season": "2027-28", "salary": salary},
                                          {"season": "2028-29", "salary": salary}]}


class ExtensionPriceTests(unittest.TestCase):
    # 26 projected minutes: a "starter" to the contract model, not a rotation or depth player.
    starter = {"id": "p", "age": 26, "draft_year": 2022, "minutes_projection": 26.0}

    def setUp(self):
        features = self.enterContext(patch("nba_gm_data.sim.player_feature_vector"))
        features.return_value.features = {}
        ca._RANK_CACHE["key"] = None   # these leagues differ only in the middle rows

    def real_extension(self, rank, minutes):
        share = ca.standing_role_share(rank, minutes, 26.0)
        return round(share * cap_lines_for_season(START)["salary_cap"] / 1e6 * ca.extension_standing_ratio(share), 1)

    def test_a_starter_outside_the_top_60_extends_at_real_extension_prices(self):
        # Beckham Black, ranked 376th and projected as a starter, was quoted $30.7M from the starter model; real
        # extensions of players like him paid about 1.9 times the real free-agent price (about $6M).
        canonical, save = league(376), summer(22.0)
        self.assertIsNone(ca.standing_market_price_millions(canonical, self.starter, START, save))   # not rotation/depth
        priced = ca.extension_price(canonical, self.starter, contract(3e6), START, "veteran", save=save)
        self.assertAlmostEqual(priced["price_millions"], self.real_extension(376, 22.0), delta=0.06)
        self.assertEqual(priced["reference"], "flat")
        self.assertFalse(priced["max_deal"])
        self.assertIsNone(priced["star_standing"])

    def test_the_top_60_and_all_nba_level_players_keep_the_star_rules(self):
        top, outside = league(60), league(100)   # both kept alive: the rank cache tells lists apart by id
        self.assertIsNone(ca.extension_standing_price_millions(top, self.starter, START, summer(22.0)))
        with patch("nba_gm_data.max_contracts.recent_award_star", return_value=True):
            self.assertIsNone(ca.extension_standing_price_millions(outside, self.starter, START, summer(22.0)))
        self.assertIsNotNone(ca.extension_standing_price_millions(outside, self.starter, START, summer(22.0)))

    def test_the_extra_shrinks_as_the_price_grows(self):
        # Real extensions: about twice the free-agent price for a bench player's price, 1.68 at the median (7% of
        # the cap), about 1.3-1.4 for a busy starter's; no extrapolation past the real deals' range.
        self.assertAlmostEqual(ca.extension_standing_ratio(0.07), 1.68)
        self.assertGreater(ca.extension_standing_ratio(0.03), 1.9)
        self.assertLess(ca.extension_standing_ratio(0.20), 1.4)
        self.assertEqual(ca.extension_standing_ratio(0.005), ca.extension_standing_ratio(0.02))
        self.assertEqual(ca.extension_standing_ratio(0.40), ca.extension_standing_ratio(0.22))
        busy, bench = self.real_extension(70, 34.0), self.real_extension(376, 22.0)
        self.assertGreater(busy, bench)

    def test_he_waits_only_when_his_team_cannot_come_near_his_free_agent_price(self):
        # Ranked 70th, 34 minutes a game: real free agents like him got about 22% of the cap. His first-year limit
        # (140% of his salary) is under his extension value but above 90% of his free-agent opening ask: he extends
        # at the limit instead of waiting for free agency.
        canonical, save = league(70), summer(34.0)
        cap = cap_lines_for_season(START)["salary_cap"] / 1e6
        ask = ca.standing_role_share(70, 34.0, 26.0) * ca.OPENING_ASK_MARGIN * cap
        salary = (ask * 0.95 / 1.4) * 1e6          # limit = 1.4 x salary = 95% of his ask
        priced = ca.extension_price(canonical, self.starter, contract(salary), START, "veteran", save=save)
        self.assertLess(priced["limit_millions"], self.real_extension(70, 34.0))
        self.assertFalse(priced["waits_for_free_agency"])
        self.assertAlmostEqual(priced["price_millions"], priced["limit_millions"], delta=0.01)
        low = (ask * 0.80 / 1.4) * 1e6             # limit = 80% of his ask: he waits
        self.assertTrue(ca.extension_price(canonical, self.starter, contract(low), START, "veteran",
                                           save=save)["waits_for_free_agency"])


class QualifyingOfferTests(unittest.TestCase):
    player = {"id": "q", "age": 24, "draft_year": 2025, "minutes_projection": 14.0}

    def terms(self, amount, service=3, season="2028-29"):
        return {"amount": amount, "season": season, "years_of_service": service}

    def test_a_minimum_level_offer_goes_out_after_800_minutes(self):
        # Real 2023-26: second-round and undrafted players with 800-1,000 minutes got 5 of 6 offers (Jaylen Clark, Max
        # Christie); first-round picks there 0 of 6 (Ochai Agbaji, Nickeil Alexander-Walker).
        cheap = self.terms(minimum_salary("2028-29", 3) + od.QO_MINIMUM_PLUS)
        self.assertTrue(od.minimum_level_offer(cheap))
        self.assertTrue(od.ai_tender_choice(self.player, cheap, None, prior_minutes=850)[0])
        self.assertFalse(od.ai_tender_choice(self.player, cheap, None, prior_minutes=700)[0])
        rookie_scale = self.terms(8_500_000, service=4)
        self.assertFalse(od.minimum_level_offer(rookie_scale))
        self.assertFalse(od.ai_tender_choice(self.player, rookie_scale, None, prior_minutes=850)[0])
        self.assertTrue(od.ai_tender_choice(self.player, rookie_scale, None, prior_minutes=1000)[0])

    def test_135_percent_of_a_small_salary_is_still_a_minimum_level_offer(self):
        minimum = minimum_salary("2028-29", 2)
        self.assertTrue(od.minimum_level_offer(self.terms(minimum * 1.45, service=2)))
        self.assertFalse(od.minimum_level_offer(self.terms(minimum * 1.6, service=2)))

    def test_terms_without_a_season_keep_the_1000_minute_bar(self):
        self.assertFalse(od.minimum_level_offer({"amount": 2_000_000}))
        self.assertFalse(od.ai_tender_choice(self.player, {"amount": 2_000_000}, None, prior_minutes=900)[0])


if __name__ == "__main__":
    unittest.main()
