"""MARKET-VALUE: a rotation or depth player outside the league's top 60 is worth what real players of his standing, last
season's minutes a game and age signed for (contract_ai.standing_role_share) plus the opening margin, not the 84-deal
salary fit; that value feeds option decisions, extension prices and the cap on the June price."""
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai as ca, offseason_decisions as od
from nba_gm_data.cap_rules import cap_lines_for_season

SEASON = "2028-29"


def league(rank: int, player_id: str = "bench", size: int = 200) -> dict:
    """A whole league's valuations with ``player_id`` at ``rank`` (1 = best)."""
    rows = []
    for index in range(size):
        pid = player_id if index == rank - 1 else f"other{index}"
        rows.append({"player_id": pid, "on_court_value": 80.0 - index * 0.1, "player_value": 47.0})
    return {"player_asset_valuations": rows}


def summer(minutes_a_game: float | None = 20.0, player_id: str = "bench") -> dict:
    stats = {} if minutes_a_game is None else {player_id: {"games": 60, "minutes": 60 * minutes_a_game}}
    return {"meta": {"season": "2027-28"}, "state": {"phase": "re_signing", "current_date": "2028-06-17"},
            "player_season_stats": stats}


class MarketValueTestCase(unittest.TestCase):
    player = {"id": "bench", "age": 26, "draft_year": 2022, "minutes_projection": 12.0}

    def setUp(self):
        features = self.enterContext(patch("nba_gm_data.sim.player_feature_vector"))
        features.return_value.features = {}
        # The rank cache knows a valuation list by its id and end rows; these leagues differ only in the middle, and a
        # freed list's id can come back.
        ca._RANK_CACHE["key"] = None

    def real_price(self, rank, minutes, age=26.0, margin=1.0):
        cap = cap_lines_for_season(SEASON)["salary_cap"]
        lower, upper = ca.free_agent_salary_bounds_millions(SEASON, ca.years_of_service(self.player, SEASON))
        return round(ca.clamp(ca.standing_role_share(rank, minutes, age) * margin * cap / 1e6, lower, upper), 1)


class StandingMarketPriceTests(MarketValueTestCase):
    def test_a_rotation_player_is_worth_the_real_price_plus_the_opening_margin(self):
        price = ca.fitted_free_agent_ask_millions(league(150), self.player, SEASON, summer(20.0))
        self.assertEqual(price, self.real_price(150, 20.0, margin=ca.OPENING_ASK_MARGIN))
        self.assertEqual(price, ca.standing_market_price_millions(league(150), self.player, SEASON, summer(20.0)))
        self.assertEqual(price, ca.open_market_price_millions(league(150), self.player, SEASON, summer(20.0)))

    def test_minutes_and_standing_move_the_price(self):
        # Before, everyone ranked 200-450 was worth $8-10M whatever his minutes (Justin Champagnie, no minutes, $9.8M;
        # Bruce Branch III, 22.3 minutes a game, $8.5M).
        price = lambda rank, minutes: ca.fitted_free_agent_ask_millions(league(rank), self.player, SEASON, summer(minutes))
        self.assertGreater(price(180, 24.0), price(180, 8.0) + 3.0)
        self.assertGreater(price(70, 18.0), price(190, 18.0))

    def test_outside_the_summer_his_projected_minutes_stand_in(self):
        regular = {**summer(30.0), "state": {"phase": "regular_season", "current_date": "2027-11-20"}}
        price = ca.fitted_free_agent_ask_millions(league(150), self.player, SEASON, regular)
        self.assertEqual(price, self.real_price(150, 12.0, margin=ca.OPENING_ASK_MARGIN))
        self.assertEqual(ca.fitted_free_agent_ask_millions(league(150), self.player, SEASON), price)

    def test_the_top_60_and_a_partial_league_keep_the_salary_fit(self):
        fit = ca.free_agent_salary_fit_millions(ca._free_agent_salary_fit(), 80.0 - 39 * 0.1, 26.0,
                                                ca.years_of_service(self.player, SEASON), "rotation", SEASON)
        self.assertEqual(ca.fitted_free_agent_ask_millions(league(40), self.player, SEASON, summer()), fit)
        self.assertIsNone(ca.standing_market_price_millions(league(40), self.player, SEASON, summer()))
        partial = {"player_asset_valuations": league(150)["player_asset_valuations"][100:]}
        self.assertIsNone(ca.standing_market_price_millions(partial, self.player, SEASON, summer()))
        self.assertIsNotNone(ca.fitted_free_agent_ask_millions(partial, self.player, SEASON, summer()))

    def test_stars_and_starters_are_not_priced_this_way(self):
        starter = {**self.player, "minutes_projection": 26.0}
        self.assertIsNone(ca.standing_market_price_millions(league(150), starter, SEASON, summer()))
        self.assertIsNone(ca.fitted_free_agent_ask_millions(league(150), starter, SEASON, summer()))

    def test_within_his_minimum_and_maximum(self):
        lower, _upper = ca.free_agent_salary_bounds_millions(SEASON, ca.years_of_service(self.player, SEASON))
        self.assertEqual(ca.standing_market_price_millions(league(199), self.player, SEASON, summer(0.5)), lower)


class JunePriceTests(MarketValueTestCase):
    def test_the_june_price_is_no_longer_pulled_under_the_real_price(self):
        # Mouhamed Gueye (ranked 131st, 25.9 minutes) re-signed for $9.7M against $12.4M for real players like him: the
        # salary fit capped his price. His market value is now the real price plus the opening margin, above it.
        canonical, save = league(131), summer(25.9)
        june = ca.summer_role_price_millions(canonical, save, self.player, SEASON)
        self.assertEqual(june, self.real_price(131, 25.9))
        ask = ca.summer_role_price_millions(canonical, save, self.player, SEASON, margin=ca.OPENING_ASK_MARGIN)
        self.assertEqual(ask, ca.open_market_price_millions(canonical, self.player, SEASON, save))


class OptionMarketTests(MarketValueTestCase):
    def market_values(self, canonical, save, players, research=None):
        canonical = {**canonical, "players": players, "free_agent_candidates": research or []}
        with patch("nba_gm_data.transactions.with_transaction_context", side_effect=lambda active: active):
            return od.market_values(canonical, save, canonical, players)

    def test_options_weigh_the_real_price_not_a_stale_research_figure(self):
        research = [{"player_id": "bench", "projected_aav": 9_500_000}]
        values = self.market_values(league(150), summer(20.0), [self.player], research)
        self.assertEqual(values["bench"], self.real_price(150, 20.0, margin=ca.OPENING_ASK_MARGIN) * 1e6)

    def test_a_starter_outside_the_top_60_is_worth_the_rooms_opening_ask(self):
        # 18 or more projected minutes make a player a "starter" to the contract model, which priced players ranked
        # 200-450 at about twice real (Beckham Black, 376th: $30.7M). The room asks the real price plus the margin
        # whatever his tier (play.with_standing_ask), and an option is weighed against that same figure.
        starter = {**self.player, "minutes_projection": 26.0}
        research = [{"player_id": "bench", "projected_aav": 9_500_000}]
        canonical, save = {**league(150), "players": [starter]}, summer(20.0)
        ask = ca.summer_role_price_millions(canonical, save, starter, SEASON, margin=ca.OPENING_ASK_MARGIN)
        self.assertEqual(self.market_values(league(150), save, [starter], research)["bench"], ask * 1e6)

    def test_the_top_60_keep_their_star_and_starter_prices(self):
        starter = {**self.player, "minutes_projection": 26.0}
        research = [{"player_id": "bench", "projected_aav": 9_500_000}]
        # PASS 7.1: the 2026 research figure is kept only in the 2026 summer (the first season's market).
        first_summer = {**summer(20.0), "meta": {"season": "2026-27"},
                        "state": {"phase": "free_agency", "current_date": "2026-07-28"}}
        self.assertEqual(self.market_values(league(40), first_summer, [starter], research)["bench"], 9_500_000)
        # In every later summer he is priced from the contract model, never the stale figure.
        later = self.market_values(league(40), summer(20.0), [starter], research)["bench"]
        self.assertNotEqual(later, 9_500_000)

    def test_an_injured_player_is_valued_at_his_healthy_role(self):
        # In the autumn the minutes are the coach's projection, zero while he is out: Kyshawn George and Matas Buzelis,
        # injured at the October deadline, read as $2.5M players and lost their fourth-year options.
        autumn = {"meta": {"season": "2027-28"}, "state": {"phase": "regular_season", "current_date": "2027-11-02"}}
        healthy = {**self.player, "minutes_projection": 24.0}
        injured = {**self.player, "minutes_projection": 0.0, "_trade_value_unavailable": True,
                   "_trade_value_minutes_projection": 24.0}
        value = lambda player: self.market_values(league(150), autumn, [player])["bench"]
        self.assertEqual(value(injured), value(healthy))
        self.assertGreater(value(injured), value({**self.player, "minutes_projection": 0.0}))

    def test_a_fourth_year_bench_player_worth_less_than_his_option_is_declined(self):
        # Fourth-year rookie options were declined 3% of the time against 24% in the real league: almost no young player
        # was "worth less than his option" at $7-10M.
        young = {**self.player, "age": 22, "draft_year": 2025, "minutes_projection": 9.0}
        autumn = {"meta": {"season": "2027-28"}, "state": {"phase": "regular_season", "current_date": "2027-11-02"},
                  "season_history": [{"player_season_stats": {"bench": {"minutes": 500}}}]}
        row = {"season": "2028-29", "salary": 4_500_000}
        market = ca.standing_market_price_millions(league(300, size=400), young, "2027-28", autumn) * 1e6
        self.assertLess(market, row["salary"])
        status, _reason = od.decide_team_option_ai({}, autumn, young, row, "rookie_option", market)
        self.assertEqual(status, "declined")
        # The bar is 1,000 minutes last season (real teams declined 24 of 44 options under it, 4 of 72 over it).
        autumn["season_history"][0]["player_season_stats"]["bench"]["minutes"] = 900
        self.assertEqual(od.decide_team_option_ai({}, autumn, young, row, "rookie_option", market)[0], "declined")
        autumn["season_history"][0]["player_season_stats"]["bench"]["minutes"] = 1100
        self.assertEqual(od.decide_team_option_ai({}, autumn, young, row, "rookie_option", market)[0], "exercised")
        better = ca.standing_market_price_millions(league(90), {**young, "minutes_projection": 17.0}, "2027-28", autumn)
        self.assertGreater(better * 1e6, row["salary"])
        self.assertEqual(od.decide_team_option_ai({}, autumn, young, row, "rookie_option", better * 1e6)[0], "exercised")


class ExtensionPriceTests(MarketValueTestCase):
    def test_a_rotation_players_extension_pays_what_real_extensions_paid(self):
        # Real extensions of players ranked 61-450 paid a median 1.68 times the real free-agent price for the same rank,
        # minutes and age (average salary; their first seasons 1.58), more for a small price (CONTRACT-GAPS).
        contract = {"player_id": "bench", "seasons": [{"season": "2027-28", "salary": 3_000_000},
                                                      {"season": "2028-29", "salary": 3_200_000}]}
        priced = ca.extension_price(league(150), self.player, contract, "2029-30", "veteran", save=summer(20.0))
        cap = cap_lines_for_season("2029-30")["salary_cap"]
        share = ca.standing_role_share(150, 20.0, 26.0)
        self.assertAlmostEqual(priced["price_millions"], round(share * cap / 1e6 * ca.extension_standing_ratio(share), 1),
                               delta=0.06)
        self.assertEqual(priced["reference"], "flat")
        self.assertAlmostEqual(priced["market_millions"] * (1 - ca.EXTENSION_EARLY_DISCOUNT), priced["price_millions"],
                               delta=0.06)
        self.assertFalse(priced["waits_for_free_agency"])


class RankCacheTests(unittest.TestCase):
    def test_a_new_league_at_a_freed_leagues_address_is_ranked_afresh(self):
        # Two leagues with the same first and last players and length; the second given the first's id, as Python
        # does when the first has been freed (this failed on GitHub's runners, order-dependent).
        with patch.object(ca, "id", create=True, side_effect=lambda value: 1):
            self.assertEqual(ca.on_court_rank(league(150), "bench"), 150)
            self.assertEqual(ca.on_court_rank(league(40), "bench"), 40)


if __name__ == "__main__":
    unittest.main()
