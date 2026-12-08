"""The steep top of the trade-value scale (TRADE-VALUE-SCALE, 2026-12-06).

Stars are worth far more than depth players and first-round picks; ordinary players and picks keep their prices; a
pile of firsts counts for less than its sum; and margins written in points grow with the size of the deal.
"""
import unittest

from nba_gm_data import trade_value_scale as tvs, transactions as tx


def player(age=27, minutes=34, **extra):
    return {"id": "p", "name": "p", "age": age, "minutes_projection": minutes, "_active_season": "2026-27", **extra}


def valuation(on_court, *, raw=None, upside=0.0, playoff=70.0):
    return {"player_value": on_court + 8 if raw is None else raw, "on_court_value": on_court, "playoff_value": playoff,
            "contract_surplus": 0.0, "development_upside": upside, "health_risk": 3.0}


def price(on_court, age=27, **kwargs):
    minutes = kwargs.pop("minutes", 34)
    return tx.market_trade_target_value(player(age, minutes), valuation(on_court, **kwargs))


class StarPremiumTests(unittest.TestCase):
    def test_an_ordinary_player_keeps_the_ordinary_price(self):
        for on_court in (40.0, 55.0, 60.0, tvs.PREMIUM_START):
            row, value = player(), valuation(on_court)
            self.assertEqual(tx.market_trade_target_value(row, value), round(tx.ordinary_market_value(row, value), 2))
        self.assertEqual(tvs.star_premium(60.0, 0.0, 70.0, 27.0), 0.0)

    def test_the_premium_roughly_doubles_every_four_points_and_never_stops(self):
        steps = [tvs.quality_premium(q) for q in (66.0, 70.0, 74.0, 78.0, 82.0, 86.0, 90.0)]
        for lower, higher in zip(steps, steps[1:]):
            self.assertGreater(higher, lower * 1.9)   # no ceiling: the best stay apart from the very good
        self.assertGreater(price(81.0), price(79.0) + 25)

    def test_the_top_of_the_curve_flattens_smoothly_and_keeps_the_order(self):
        knee = tvs.quality_premium(tvs.TOP_KNEE_QUALITY)
        self.assertEqual(tvs.flatten_top(knee - 50), knee - 50)          # Edwards's level and below: unchanged
        self.assertAlmostEqual(tvs.flatten_top(knee + 0.01), knee + 0.01, places=3)   # no kink at the knee
        steps = [tvs.flatten_top(knee + extra) for extra in (0, 100, 400, 1000, 2000, 5000, 20000)]
        self.assertEqual(steps, sorted(steps))
        self.assertTrue(all(b > a + 20 for a, b in zip(steps, steps[1:])))   # always rising: no ceiling
        self.assertLess(tvs.flatten_top(knee + 2000), knee + 400)             # but far more slowly
        # About 15 ordinary firsts for the best player in the league, not 42.
        self.assertLess(price(81.7, 22, playoff=78.0, upside=1.7), 16 * 61.5)
        self.assertGreater(price(81.7, 22, playoff=78.0, upside=1.7), 12 * 61.5)

    def test_a_star_out_values_what_used_to_buy_him(self):
        star, role_player = price(73.0), price(61.0)
        typical_first = 61.5
        self.assertGreater(star, 3 * role_player + 100)      # three good role players do not add up to a star
        self.assertGreater(star, 5 * typical_first)          # nor do five ordinary firsts at face value
        self.assertGreater(price(79.5), 11 * typical_first)  # an MVP is out of reach of any pile

    def test_age_takes_the_premium_away_gradually(self):
        prices = [price(74.0, age) for age in (27, 30, 33, 36, 39)]
        self.assertEqual(prices, sorted(prices, reverse=True))
        self.assertAlmostEqual(tvs.age_share(27), 1.0)
        self.assertAlmostEqual(tvs.age_share(30), 0.80)
        self.assertAlmostEqual(tvs.age_share(33.5), 0.45)
        self.assertAlmostEqual(tvs.age_share(41), 0.15)

    def test_a_young_player_is_priced_on_his_forecast(self):
        now = tvs.star_premium(65.0, 0.0, 70.0, 19.0)
        growing = tvs.star_premium(65.0, 12.0, 70.0, 19.0)
        arrived = tvs.star_premium(77.0, 0.0, 70.0, 25.0)
        self.assertGreater(growing, now * 3)
        self.assertLess(growing, arrived)        # not yet what he is forecast to become
        # The same gain arriving sooner is worth more.
        self.assertGreater(tvs.star_premium(65.0, 12.0, 70.0, 23.0), growing)

    def test_playoff_value_nudges_quality_by_a_bounded_amount(self):
        self.assertGreater(price(73.0, playoff=84.0), price(73.0, playoff=70.0))
        self.assertEqual(tvs.star_premium(73.0, 0.0, 99.0, 27.0), tvs.star_premium(73.0, 0.0, 85.0, 27.0))
        self.assertEqual(tvs.star_premium(73.0, 0.0, 10.0, 27.0), tvs.star_premium(73.0, 0.0, 55.0, 27.0))

    def test_a_small_role_shrinks_the_premium(self):
        self.assertEqual(tvs.role_share(28.0), 1.0)
        self.assertLess(tvs.star_premium(72.0, 0.0, 70.0, 27.0, minutes=14.0), tvs.star_premium(72.0, 0.0, 70.0, 27.0) * 0.5)

    def test_the_draft_slot_floor_gives_way_to_what_he_has_shown(self):
        # Zaccharie Risacher, the first pick of 2024, rated 49.9 on court in his third season, was priced 186.6 by a
        # three-season floor. The floor is whole in the draft season, half in the second, gone in the third.
        self.assertAlmostEqual(tvs.draft_slot_premium(1, 0), tvs.quality_premium(70.0))
        self.assertAlmostEqual(tvs.draft_slot_premium(1, 1), tvs.quality_premium(70.0) / 2)
        self.assertEqual(tvs.draft_slot_premium(1, 2), 0.0)
        self.assertEqual(tvs.draft_slot_premium(11, 0), 0.0)
        pick = lambda year: {**player(20, 17), "draft_year": year, "draft_round": 1, "draft_position": 1}
        low = valuation(50.0, raw=68.0)
        prices = [tx.market_trade_target_value(pick(year), low) for year in (2026, 2025, 2024)]
        self.assertGreater(prices[0], prices[1] + 80)
        self.assertGreater(prices[1], prices[2] + 80)
        self.assertEqual(prices[2], round(tx.ordinary_market_value(pick(2024), low), 2))

    def test_lebron_keeps_his_fixed_price(self):
        row = {**player(41), "name": "LeBron James"}
        self.assertEqual(tx.market_trade_target_value(row, valuation(69.0)), 112.0)


class PickTests(unittest.TestCase):
    def pick(self, **extra):
        return {"id": "pick", "round": 1, "season": "2027", "current_owner_team_id": "a", "original_team_id": "a",
                "_active_season": "2026-27", **extra}

    def test_a_forecast_pick_outside_the_top_ten_keeps_its_price(self):
        self.assertEqual(tx.pick_asset_value(self.pick(projected_pick_slot=15.0), "balanced"), 71.5)
        good = self.pick(projected_pick_slot=27.0, projected_finish_rank=28.0)
        self.assertAlmostEqual(tx.pick_asset_value(good, "balanced"), 38.25, delta=0.5)

    def test_a_forecast_lottery_pick_carries_the_slot_premium_by_its_odds(self):
        # A bad team's next first is a real chance at a top-five pick: it is priced between the table alone and a
        # known top pick, so the lottery moves its price both ways instead of only up.
        bad = self.pick(projected_pick_slot=6.5, projected_finish_rank=4.0)
        table_only = 96.0 - 0.5 * 3.0
        price = tx.pick_asset_value(bad, "balanced")
        self.assertGreater(price, table_only + 35.0)
        self.assertLess(price, tx.pick_asset_value(self.pick(overall_pick=5), "balanced"))
        self.assertGreater(price, tx.pick_asset_value(self.pick(overall_pick=7), "balanced"))
        odds = tx.pick_position_odds(bad)
        self.assertAlmostEqual(price, table_only + tvs.expected_slot_premium(odds), places=1)

    def test_the_slot_premium_tapers_for_drafts_further_out(self):
        self.assertEqual(tvs.forecast_taper(0), 1.0)
        self.assertEqual(tvs.forecast_taper(1), 1.0)
        self.assertAlmostEqual(tvs.forecast_taper(3), 0.36)
        near = self.pick(projected_pick_slot=6.5, projected_finish_rank=4.0)
        far = self.pick(season="2030", projected_pick_slot=6.5, projected_finish_rank=4.0)
        extra = lambda pick: tx.pick_asset_value(pick, "balanced") - tx.pick_asset_value({**pick, "projected_finish_rank": None, "projected_pick_slot": 11.0}, "balanced")
        self.assertGreater(extra(near), 2.5 * max(1.0, extra(far) - (94.5 - 83.9)))

    def test_a_known_top_ten_slot_is_priced_like_the_player_it_becomes(self):
        known = lambda slot: tx.pick_asset_value(self.pick(overall_pick=slot), "balanced")
        self.assertAlmostEqual(known(1), 126.0 + tvs.quality_premium(70.0), places=1)
        self.assertGreater(known(5), 150.0)
        self.assertGreater(known(5), known(6))
        self.assertLess(known(5) - known(6), 40.0)   # no cliff after the fifth pick
        self.assertGreater(known(10), 84.0)
        self.assertEqual(known(11), 83.9)         # the table, unchanged
        self.assertEqual(known(20), 56.0)
        self.assertGreater(known(1), known(2))


class PileTests(unittest.TestCase):
    def test_two_firsts_count_in_full_and_further_ones_for_less(self):
        self.assertEqual(tvs.pile_adjustment([50.0]), 0.0)
        self.assertEqual(tvs.pile_adjustment([60.0, 50.0]), 0.0)
        self.assertAlmostEqual(tvs.pile_adjustment([60.0, 50.0, 40.0]), -8.0)
        seven = [90.0, 85.0, 80.0, 75.0, 70.0, 65.0, 60.0]
        self.assertAlmostEqual(sum(seven) + tvs.pile_adjustment(seven),
                               90 + 85 + 80 * .8 + 75 * .65 + 70 * .5 + 65 * .4 + 60 * .3)

    def test_a_swap_right_that_costs_is_never_discounted(self):
        self.assertEqual(tvs.pile_adjustment([60.0, 50.0, -12.0]), 0.0)


class DealScaleTests(unittest.TestCase):
    def test_a_deal_of_ordinary_players_is_judged_exactly_as_before(self):
        self.assertEqual(tvs.premium_scale(58.0, 0.0), 1.0)
        self.assertEqual(tx.player_deal_scale({}, player(), valuation(55.0)), 1.0)
        self.assertEqual(tvs.evaluation_scale({"incoming_value": 420.0, "outgoing_value": 500.0}), 1.0)
        self.assertEqual(tx.evaluation_deal_scale({}), 1.0)

    def test_margins_grow_by_how_much_the_premium_raised_the_price(self):
        self.assertAlmostEqual(tvs.premium_scale(81.0, 23.0), 81.0 / 58.0)
        self.assertAlmostEqual(tvs.premium_scale(364.0, 284.0), 4.55)
        row, value = player(), valuation(73.0)
        expected = tx.market_trade_target_value(row, value) / tx.ordinary_market_value(row, value)
        self.assertAlmostEqual(tx.player_deal_scale({}, row, value), expected, places=3)
        self.assertGreater(expected, 4.0)
        self.assertEqual(tvs.evaluation_scale({"deal_scale": 4.5}), 4.5)

    def test_lebron_and_a_tiny_ordinary_price_do_not_blow_the_scale_up(self):
        self.assertEqual(tx.player_deal_scale({}, {**player(41), "name": "LeBron James"}, valuation(69.0)), 1.0)
        self.assertEqual(tvs.premium_scale(60.0, 50.0), 2.0)   # ordinary 10 counts as ORDINARY_PRICE_FLOOR


class FitTests(unittest.TestCase):
    STATE = {"team_id": "a", "phase": "contending", "needs": ["playoff_rotation"], "excesses": []}

    def test_fit_keeps_its_points_for_an_ordinary_player_and_its_share_for_a_star(self):
        ordinary, star = valuation(58.0), valuation(72.0)
        for value in (ordinary, star):
            value.update(portability=60.0)
        row = player()
        base = tx.team_fit_for_player(row, ordinary, self.STATE, None, include_spatial=False)
        self.assertGreater(base, 0)
        self.assertEqual(tx.scaled_team_fit({}, row, ordinary, self.STATE), base)
        star_base = tx.team_fit_for_player(row, star, self.STATE, None, include_spatial=False)
        scaled = tx.scaled_team_fit({}, row, star, self.STATE)
        self.assertAlmostEqual(scaled, star_base * tx.player_deal_scale({}, row, star))
        self.assertGreater(scaled, 3 * star_base)


class FinderListTests(unittest.TestCase):
    """The finder shows at least three offers when the user sells: the closest ones, if nothing is near (user,
    2026-12-06). It must not make a bad contract easier to shed."""

    @staticmethod
    def offer(buyer, user_net, *, accepted=True, legal=True, scale=1.0):
        return {"legality": {"status": "legal" if legal else "illegal"},
                "proposal": {"from_team_id": "user", "to_team_id": buyer, "from_assets": [], "to_assets": [{"kind": "pick", "id": f"{buyer}{user_net}"}]},
                "evaluations": [{"perspective_team_id": "user", "net_value": user_net, "deal_scale": scale},
                                {"perspective_team_id": buyer, "net_value": 5.0, "accepted": accepted}]}

    def shown(self, offers, limit=6, selling=True):
        league = {"players": [], "player_asset_valuations": [], "draft_picks": [], "team_strategic_states": [], "_human_team_ids": ["user"]}
        return tx.finder_shown_offers(league, offers, "user", limit, selling)

    def test_offers_near_the_users_price_are_shown_as_before(self):
        offers = [self.offer("a", -5.0), self.offer("b", 3.0), self.offer("c", -17.0), self.offer("d", -60.0)]
        result = self.shown(offers)
        self.assertEqual(len(result), 3)
        self.assertFalse(any(o.get("below_asking") for o in result))

    def test_the_closest_low_offers_fill_the_list_to_three(self):
        offers = [self.offer("a", -5.0), self.offer("b", -300.0), self.offer("c", -90.0), self.offer("c", -200.0), self.offer("d", -120.0)]
        result = self.shown(offers)
        self.assertEqual([o["evaluations"][0]["net_value"] for o in result], [-5.0, -90.0, -120.0])
        self.assertEqual([bool(o.get("below_asking")) for o in result], [False, True, True])
        # One buyer's second offer comes after every buyer's best.
        only_low = self.shown([self.offer("c", -90.0), self.offer("c", -95.0), self.offer("d", -400.0)])
        self.assertEqual([o["evaluations"][0]["net_value"] for o in only_low], [-90.0, -400.0, -95.0])

    def test_nothing_a_buyer_refused_or_too_good_for_the_user_is_added(self):
        offers = [self.offer("a", -90.0, accepted=False), self.offer("b", -90.0, legal=False), self.offer("c", 400.0), self.offer("d", 45.0)]
        self.assertEqual(self.shown(offers), [])

    def test_the_list_is_not_padded_past_sense_when_the_user_is_buying_or_asks_for_fewer(self):
        offers = [self.offer("a", -90.0), self.offer("b", -120.0)]
        self.assertEqual(self.shown(offers, selling=False), [])
        self.assertEqual(len(self.shown(offers, limit=1)), 1)

    def test_a_buyer_with_nothing_fair_sees_the_cheapest_prices_the_seller_takes(self):
        # FINDER-BUY (user 2026-12-07): talks priced from the finder named no price at all.
        offers = [self.offer("a", -25.0), self.offer("a", -40.0), self.offer("b", -30.0), self.offer("c", -60.0),
                  self.offer("d", -30.0, accepted=False)]
        result = self.shown(offers, selling=False)
        self.assertEqual([o["evaluations"][0]["net_value"] for o in result], [-25.0, -30.0, -40.0])
        self.assertTrue(all(o.get("above_value") and not o.get("below_asking") for o in result))
        # A bigger deal may cost more before it is past sense.
        self.assertEqual(len(self.shown([self.offer("e", -60.0, scale=2.0)], selling=False)), 1)


if __name__ == "__main__":
    unittest.main()
