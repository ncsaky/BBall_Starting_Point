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
        self.assertLess(tx.market_trade_target_value(no_pick, VALUATION), 60.0)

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
        valuation = {**VALUATION, "player_value": 77.0, "on_court_value": 64.0}
        real = tx.market_trade_target_value(player, valuation)
        self.assertLess(real, 45.0)
        in_game = tx.market_trade_target_value({**player, "draft_pick": 39}, valuation)
        self.assertGreater(in_game, real)


if __name__ == "__main__":
    unittest.main()
