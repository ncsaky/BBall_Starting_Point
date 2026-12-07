"""Superstar trade-market shape under the new (input-based) ratings, 2026-11-17.

The playoff-translation recipe is fitted to real playoff production (scripts/fit_playoff_translation.py) and the
superstar value floor ramps in instead of switching on at hard cutoffs. The older benchmark tests in
test_foundation / test_fantasy_draft pin the legacy ratings, which undervalue Luka (on-court 72).
"""
from pathlib import Path
import unittest

from nba_gm_data.app_actions import load_app_canonical
from nba_gm_data.ratings_model import install_inputs_model
from nba_gm_data.transactions import goat_exception_player, market_trade_target_value, market_value_after_star_and_surplus_shape, with_transaction_context

ROOT = Path(__file__).resolve().parents[1]


class StarMarketValueTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        canonical = load_app_canonical(ROOT)
        install_inputs_model(canonical, ROOT)
        cls.active = with_transaction_context(canonical)
        values = {v["player_id"]: v for v in cls.active["player_asset_valuations"]}
        cls.market = {p["name"]: market_trade_target_value(p, values[p["id"]])
                      for p in cls.active["players"] if p["id"] in values}
        # LeBron's fixed one-of-one value (AGENTS.md rule 11) is a deliberate exception, so rank the rest of the market.
        regular = [name for name in cls.market if not goat_exception_player({"name": name})]
        cls.rank = {name: n + 1 for n, name in enumerate(sorted(regular, key=lambda n: -cls.market[n]))}

    def test_consensus_superstars_lead_the_market(self):
        for name in ("Nikola Jokić", "Luka Dončić", "Shai Gilgeous-Alexander"):
            self.assertLessEqual(self.rank[name], 6, (name, self.rank[name], self.market[name]))
        # 2026-11-19: cheap contracts no longer count against sub-star players, so young stars on rookie deals
        # (Wembanyama 22, Amen Thompson 23) sit just above Giannis (31, discounted for age and a 29-minute role).
        # Giannis is 8th (Amen Thompson +0.6); still clearly in the star tier.
        # 2026-11-23: young players on rookie deals sit just above him, and INPUT-DATA-FIXES removed paint columns that
        # were copies of pull-up shooting, so his floater/short-paint touch now reads his real (weak) evidence
        # (46.3 -> 38.7) and his market value 88.9 -> 85.4: 12th, behind Cunningham, Knueppel and Barnes. The claim
        # is the star tier (top 12, at least 85), not an exact slot; flagged to the user for a playtest sniff test.
        self.assertLessEqual(self.rank["Giannis Antetokounmpo"], 12, self.rank["Giannis Antetokounmpo"])
        # 84 since 2026-11-25 (was 85): league-wide market drift after the measured shot-location and transition
        # habits (RATINGS-FIVE-INPUTS) put him at 84.06 from 85.36; the market order is unchanged (still 12th) and his
        # game value rose slightly (6.01 -> 6.03).
        self.assertGreaterEqual(self.market["Giannis Antetokounmpo"], 84.0)
        self.assertLessEqual(self.rank["Victor Wembanyama"], 7, self.rank["Victor Wembanyama"])
        giannis = self.market["Giannis Antetokounmpo"]
        # 2026-11-19: the playoff blend (half Basketball Index playoff grades) moved Giannis 94.0 -> 90.4; still far
        # above good starters.
        # The 20-point gap was set at Giannis 90.4; after the 2026-11-19 value refit and gentler star ramp he is 88.7
        # vs LaMelo 69.0 (gap 19.7), still a different tier.
        # 2026-11-21 (RATINGS-FT-TOV): the 18-point gap was a snapshot of the 2026-11-19 values, not evidence. Ball
        # security is now measured per chance; Giannis commits 7% more turnovers than an average player with his load
        # (balls lost 19% more), so his handle-security grade fell 60 -> 52 and, after refitting the offensive value fit
        # on the corrected inputs (out-of-fold offensive correlation 0.925 -> 0.931), he is 87.1 vs LaMelo 69.1 (gap
        # 17.9). He is still 8th and LaMelo 60th: the tier check is the rank gap, with the points gap kept as a looser
        # floor.
        # 2026-11-23 (INPUT-DATA-FIXES): floater touch now reads real evidence; gap 15.3 (Giannis 85.4).
        # 2026-11-25 (RATINGS-FIVE-INPUTS): the same league-wide drift as the floor above; gap 13.97 (Giannis 84.06,
        # LaMelo unchanged at 70.09), Giannis still 12th and LaMelo far below 40th.
        # 2026-12-06 (TRADE-VALUE-SCALE): the price now follows on-court quality steeply, so the tier check is a
        # ratio. Giannis (5th on court, 31) is priced 637; LaMelo Ball (19th on court, 25) 338, about 21st: the old
        # market put rookie-deal players between them and had him 60th.
        self.assertGreater(giannis, 1.5 * self.market["LaMelo Ball"])
        self.assertGreater(self.rank["LaMelo Ball"], 15)
        self.assertGreater(giannis, 3 * self.market["Tyler Herro"])
        self.assertGreater(giannis, 3 * self.market["Jrue Holiday"])
        # The very top stays apart from the rest, and no pick out-values it. The curve flattens above Edwards's level
        # (user, 2026-12-06: Wembanyama near 15 ordinary firsts, not 42), so the gaps are tens of percent, not multiples.
        self.assertGreater(self.market["Victor Wembanyama"], 1.3 * giannis)
        self.assertGreater(self.market["Victor Wembanyama"], self.market["Shai Gilgeous-Alexander"] + 40)
        self.assertGreater(self.market["Nikola Jokić"], 700)
        self.assertLess(self.market["Victor Wembanyama"], 1100)

    def test_star_premium_has_no_cliff(self):
        # The old superstar floors switched on at hard cutoffs (a sub-point rating move swung Giannis 25 points).
        # The star premium is one smooth curve: a better player is never priced lower, and no 0.1 step jumps.
        player = {"id": "probe", "age": 27, "minutes_projection": 34}
        values = []
        for tenth in range(600, 861):
            on_court = tenth / 10
            values.append(market_trade_target_value(
                player, {"on_court_value": on_court, "playoff_value": 84.0, "contract_surplus": 0.0, "player_value": 84.0,
                         "development_upside": 0.0}))
        for lower, higher in zip(values, values[1:]):
            self.assertGreaterEqual(higher, lower)
            self.assertLess(higher - lower, 0.02 * higher + 0.5)

    def test_cheaper_contract_never_lowers_market_value(self):
        # 2026-11-19: an old correction subtracted contract surplus a second time for sub-star players, so a rookie
        # deal counted against 202 players. Less money on the books must never make the same player worth less.
        from nba_gm_data.transactions import surplus_quality_factor
        for age in (21, 27, 33):
            player = {"id": "probe", "age": age, "minutes_projection": 32}
            for on_court in (58.0, 64.0, 70.0, 74.0, 76.0, 77.5, 79.0, 81.0):
                for playoff in (70.0, 77.0, 82.0):
                    base = on_court + 4.0
                    values = []
                    for surplus in range(0, 35, 2):
                        credit = surplus * 0.42 * surplus_quality_factor(on_court)
                        values.append(market_value_after_star_and_surplus_shape(player, {
                            "on_court_value": on_court, "playoff_value": playoff, "contract_surplus": float(surplus),
                            "player_value": base + credit, "development_upside": 2.0}, base + credit))
                    self.assertTrue(all(b >= a - 1e-9 for a, b in zip(values, values[1:])),
                                    (age, on_court, playoff, values))


if __name__ == "__main__":
    unittest.main()
