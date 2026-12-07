"""A real draft pick keeps his pick's price floor (TRADE-USER-FREEDOM, 2026-12-06).

Real draftees carry ``draft_position``; only the in-game draft writes ``draft_pick``. The floor read the second field
alone, so the real 2023-26 classes had none: AJ Dybantsa, the first pick of 2026, was priced 43.5 while he was out.
"""
import unittest

from nba_gm_data import transactions as tx


def rookie(pick, *, year=2026, round_no=1, minutes=0.0, ability=57.0, potential=87.0, **extra):
    return {"id": f"p{pick}", "name": f"p{pick}", "age": 19, "draft_year": year, "draft_round": round_no,
            "draft_position": pick, "_active_season": "2026-27", "minutes_projection": minutes,
            "current_ability": ability, "potential": potential, **extra}


VALUATION = {"player_value": 44.0, "on_court_value": 50.0, "playoff_value": 47.0, "contract_surplus": 16.0,
             "development_upside": 25.0, "health_risk": 3.0}


class RealDrafteeFloorTests(unittest.TestCase):
    def test_a_real_first_pick_out_of_the_rotation_keeps_his_picks_price(self):
        top = rookie(1)
        self.assertGreaterEqual(tx.drafted_rookie_value_floor(top), 80.0)
        self.assertGreaterEqual(tx.market_trade_target_value(top, VALUATION), 80.0)
        no_pick = {**top, "draft_position": None}
        self.assertEqual(tx.drafted_rookie_value_floor(no_pick), 0.0)
        # The floor is part of the ordinary price (the star premium for his forecast comes on top: TRADE-VALUE-SCALE).
        self.assertLess(tx.ordinary_market_value(no_pick, VALUATION), 60.0)
        self.assertLess(tx.market_trade_target_value(no_pick, VALUATION), tx.market_trade_target_value(top, VALUATION))

    def test_the_floor_falls_with_the_pick_and_the_years_since(self):
        floor = tx.drafted_rookie_value_floor
        self.assertGreater(floor(rookie(1)), floor(rookie(8)))
        self.assertGreater(floor(rookie(8)), floor(rookie(25)))
        self.assertGreater(floor(rookie(8)), floor(rookie(8, year=2024)))
        self.assertEqual(floor(rookie(8, year=2022)), 0.0)   # four seasons on, the pick number says nothing

    def test_a_second_round_position_within_the_round_counts_from_31(self):
        floor = tx.drafted_rookie_value_floor
        self.assertEqual(floor(rookie(9, round_no=2)), floor(rookie(39, round_no=2)))
        self.assertLess(floor(rookie(9, round_no=2)), floor(rookie(30)))

    def test_a_real_draftee_gets_the_floor_and_no_more(self):
        # A No. 39 pick three seasons on, rated like a starter but out of the rotation: the small-role discount
        # still applies (an in-game draftee skips it; that older behaviour is unchanged).
        player = rookie(9, round_no=2, year=2023, ability=62.0, potential=66.0, age=23)
        valuation = {**VALUATION, "player_value": 77.0, "on_court_value": 64.0, "development_upside": 1.0}
        real = tx.ordinary_market_value(player, valuation)
        self.assertLess(real, 45.0)
        in_game = tx.ordinary_market_value({**player, "draft_pick": 39}, valuation)
        self.assertGreater(in_game, real)
        self.assertGreater(tx.market_trade_target_value({**player, "draft_pick": 39}, valuation),
                           tx.market_trade_target_value(player, valuation))

    def test_a_top_five_pick_is_priced_as_at_least_a_borderline_star_for_three_seasons(self):
        # TRADE-VALUE-SCALE: AJ Dybantsa, the first pick of 2026, starts rated 50 on court.
        price = lambda pick, year=2026: tx.market_trade_target_value(rookie(pick, year=year), VALUATION)
        self.assertGreater(price(1), 250.0)
        self.assertGreater(price(1), price(3))
        self.assertGreater(price(3), price(5))
        self.assertGreater(price(5), price(6))
        self.assertGreater(price(10), price(11))
        self.assertGreater(price(1), price(1, year=2025))
        self.assertGreater(price(1, year=2024), price(1, year=2023))   # the fourth season: no slot floor left


if __name__ == "__main__":
    unittest.main()
