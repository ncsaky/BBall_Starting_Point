"""STAR-CONTRACTS: stars get the max (with raises), the 30% rookie max and the 35% supermax, and free-agent bids stay
within the max (docs/agents/tasks/star-contracts.md)."""
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai as ca
from nba_gm_data import max_contracts as mc
from nba_gm_data.cap_rules import cap_lines_for_season


def cap(season):
    return cap_lines_for_season(season)["salary_cap"] / 1e6


class AwardTestTests(unittest.TestCase):
    def test_all_nba_last_season_or_two_of_three(self):
        self.assertTrue(mc.passes_award_test({"ALL_NBA_3": {2026}}, 2026))
        self.assertTrue(mc.passes_award_test({"ALL_NBA_1": {2024}, "ALL_NBA_2": {2025}}, 2026))
        self.assertFalse(mc.passes_award_test({"ALL_NBA_1": {2024}}, 2026))          # one of three, not the last
        self.assertFalse(mc.passes_award_test({"ALL_NBA_1": {2022, 2023}}, 2026))    # too long ago

    def test_dpoy_and_mvp(self):
        self.assertTrue(mc.passes_award_test({"DPOY": {2026}}, 2026))
        self.assertFalse(mc.passes_award_test({"DPOY": {2025}}, 2026))
        self.assertTrue(mc.passes_award_test({"MVP": {2024}}, 2026))                 # MVP in any of the three
        self.assertFalse(mc.passes_award_test({"ALL_DEF_1": {2026}}, 2026))          # All-Defensive does not count

    def test_last_finished_season_follows_the_finals(self):
        self.assertEqual(mc.last_finished_season({"state": {"current_date": "2027-07-06"}}, 2028), 2026)
        self.assertEqual(mc.last_finished_season({"state": {"current_date": "2027-03-01"}}, 2028), 2025)
        self.assertEqual(mc.last_finished_season({"state": {"current_date": "2027-06-20"}}, 2028), 2026)
        self.assertEqual(mc.last_finished_season(None, 2028), 2027)

    def test_the_saves_own_awards_count(self):
        save = {"league_awards": [{"player_id": "p", "season": "2026-27", "award": "ALL_NBA_2"}],
                "state": {"current_date": "2027-07-06"}}
        with patch("nba_gm_data.hall_of_fame.real_awards", return_value={}):
            self.assertTrue(mc.recent_award_star(save, {"id": "p", "name": "Someone"}, 2028))
            self.assertFalse(mc.recent_award_star(save, {"id": "q", "name": "Someone else"}, 2028))


class StarPriceTests(unittest.TestCase):
    def test_pull_toward_the_max(self):
        maximum = 50.0
        self.assertEqual(mc.star_price(35.0, maximum, award=False), (35.0, False))          # 70%: his value
        price, at_max = mc.star_price(42.5, maximum, award=False)                          # 85%: halfway
        self.assertFalse(at_max)
        self.assertAlmostEqual(price, 42.5 + 0.5 * 7.5)
        self.assertEqual(mc.star_price(45.0, maximum, award=False), (50.0, True))          # 90%: the max
        self.assertEqual(mc.star_price(70.0, maximum, award=False), (50.0, True))          # never above it

    def test_prices_rise_with_value_and_never_pass_the_max(self):
        previous = 0.0
        for tenth in range(300, 800, 5):
            price, _ = mc.star_price(tenth / 10, 50.0, award=False, discount=0.05)
            self.assertGreaterEqual(price + 1e-9, previous)
            self.assertLessEqual(price, 50.0 + 1e-9)
            previous = price

    def test_an_award_winner_gets_the_max(self):
        self.assertEqual(mc.star_price(30.0, 50.0, award=True), (50.0, True))

    def test_designated_max_and_the_105_percent_rule(self):
        self.assertEqual(mc.star_price(48.0, 50.0, award=False, designated_max=58.0), (58.0, True))
        price, at_max = mc.star_price(70.0, 50.0, award=False, discount=0.05, true_max=62.0)
        self.assertTrue(at_max)
        self.assertAlmostEqual(price, 62.0)          # his value is higher still: 105% of his salary
        self.assertEqual(mc.star_price(40.0, 50.0, award=False, designated_max=58.0), (40.0, False))

    def test_old_or_injury_prone_stars_are_not_max_players(self):
        self.assertEqual(mc.max_star_standing("franchise_anchor", {"age": 29}, {"health_risk": 2}, award_star=False), "tier")
        self.assertIsNone(mc.max_star_standing("franchise_anchor", {"age": 35}, {"health_risk": 2}, award_star=True))
        self.assertIsNone(mc.max_star_standing("all_star_core", {"age": 27}, {"health_risk": 22}, award_star=False))
        # an ordinary injury history (Doncic at 12.4 after one season) does not take a star off the max
        self.assertEqual(mc.max_star_standing("all_star_core", {"age": 27}, {"health_risk": 12}, award_star=False), "tier")
        self.assertEqual(mc.max_star_standing("high_end_starter", {"age": 27}, {}, award_star=True), "award")
        self.assertIsNone(mc.max_star_standing("high_end_starter", {"age": 27}, {}, award_star=False))

    def test_the_twenty_best_players_command_the_max(self):
        standing = lambda tier, rank, age=27: mc.max_star_standing(tier, {"age": age}, {}, award_star=False, rank=rank)
        self.assertEqual(standing("high_end_starter", 19), "rank")
        self.assertEqual(standing("all_star_core", 20), "rank")       # a top-20 star gets the full pull, not the tier's
        self.assertEqual(standing("all_star_core", 21), "tier")
        self.assertIsNone(standing("high_end_starter", 21))
        # OLDER-AWARD-RULES: past 33 only the 20 best keep the max rules (real older stars of that standing got the max)
        self.assertEqual(standing("high_end_starter", 5, age=34), "rank")
        self.assertIsNone(standing("all_star_core", 21, age=34))

    def test_the_next_tiers_floor_falls_from_90_to_50_percent_of_the_max(self):
        self.assertIsNone(mc.standing_floor_share(20))
        self.assertAlmostEqual(mc.standing_floor_share(21), 0.90)
        self.assertAlmostEqual(mc.standing_floor_share(60), 0.50)
        self.assertIsNone(mc.standing_floor_share(61))
        middle = [mc.standing_floor_share(rank) for rank in range(21, 41)]
        self.assertAlmostEqual(sum(middle) / len(middle), 0.80, places=2)   # the real median of ranks 21-40: 82%


class DesignatedShareTests(unittest.TestCase):
    player = {"id": "p", "name": "Young Star", "draft_year": 2020, "team_id": "team_min"}

    def share(self, kind, start, signing, awards=True, tenure=True):
        with patch.object(mc, "recent_award_star", return_value=awards), \
             patch.object(mc, "with_team_since_rookie_deal", return_value=tenure):
            return mc.designated_share({}, self.player, "team_min", start_season=start, signing_season=signing, kind=kind)

    def test_rookie_max_is_30_percent_with_the_award(self):
        self.assertEqual(self.share("rookie_scale", "2024-25", "2023-24")[0], 0.30)
        self.assertIsNone(self.share("rookie_scale", "2024-25", "2023-24", awards=False)[0])

    def test_supermax_needs_seven_or_eight_years_the_award_and_the_team(self):
        self.assertEqual(self.share("veteran", "2029-30", "2027-28")[0], 0.35)       # seven years when he signs
        self.assertEqual(self.share("veteran", "2029-30", "2028-29")[0], 0.35)       # eight
        self.assertIsNone(self.share("veteran", "2027-28", "2026-27")[0])            # six
        self.assertIsNone(self.share("veteran", "2029-30", "2027-28", tenure=False)[0])
        self.assertIsNone(self.share("veteran", "2029-30", "2027-28", awards=False)[0])
        self.assertIsNone(self.share("veteran", "2030-31", "2029-30")[0])            # ten years: 35% anyway

    def test_free_agent_supermax_with_eight_or_nine_years(self):
        self.assertEqual(self.share("re_signing", "2028-29", "2028-29")[0], 0.35)
        self.assertIsNone(self.share("re_signing", "2027-28", "2027-28")[0])


class ExtensionPriceTests(unittest.TestCase):
    """A star's extension is his max with raises; an ordinary player's price is unchanged."""

    star = {"id": "s", "name": "Max Star", "age": 25, "draft_year": 2020, "minutes_projection": 36, "team_id": "team_min"}
    contract = {"seasons": [{"season": "2027-28", "salary": 45_000_000}]}

    def price(self, tier, uncapped, **kw):
        quote = {"tier": tier, "uncapped": uncapped, "maximum": cap("2028-29") * 0.30, "valuation": {},
                 "player": self.star}
        with patch.object(ca, "contract_model_quote", return_value=quote), \
             patch.object(ca, "open_market_price_millions", return_value=min(uncapped, quote["maximum"])), \
             patch("nba_gm_data.max_contracts.recent_award_star", return_value=False):
            return ca.extension_price({}, self.star, self.contract, "2028-29", "veteran", **kw)

    def test_a_max_star_gets_his_max_as_the_first_season_of_a_rising_deal(self):
        maximum = cap("2028-29") * 0.30
        priced = self.price("franchise_anchor", maximum * 1.2)
        self.assertTrue(priced["max_deal"])
        self.assertEqual(priced["reference"], "rising")
        self.assertAlmostEqual(priced["price_millions"], round(maximum, 2), places=1)   # was 95% of it, as a flat deal

    def test_an_ordinary_player_keeps_the_flat_discounted_price(self):
        priced = self.price("high_end_starter", 30.0)
        self.assertFalse(priced["max_deal"])
        self.assertEqual(priced["reference"], "flat")
        self.assertAlmostEqual(priced["price_millions"], 28.5)

    def test_a_cheap_veteran_still_waits_when_the_140_percent_rule_binds(self):
        cheap = {"seasons": [{"season": "2027-28", "salary": 12_000_000}]}
        maximum = cap("2028-29") * 0.30
        quote = {"tier": "franchise_anchor", "uncapped": maximum * 1.2, "maximum": maximum, "valuation": {},
                 "player": self.star}
        with patch.object(ca, "contract_model_quote", return_value=quote), \
             patch.object(ca, "open_market_price_millions", return_value=maximum), \
             patch("nba_gm_data.max_contracts.recent_award_star", return_value=False):
            priced = ca.extension_price({}, self.star, cheap, "2028-29", "veteran")
        self.assertTrue(priced["waits_for_free_agency"])
        self.assertFalse(priced["max_deal"])

    def test_the_next_tier_is_paid_at_least_what_real_players_of_his_standing_got(self):
        maximum = cap("2028-29") * 0.30
        quote = {"tier": "high_end_starter", "uncapped": 30.0, "maximum": maximum, "valuation": {},
                 "player": self.star, "rank": 30}
        with patch.object(ca, "contract_model_quote", return_value=quote), \
             patch.object(ca, "open_market_price_millions", return_value=30.0), \
             patch("nba_gm_data.max_contracts.recent_award_star", return_value=False):
            priced = ca.extension_price({}, self.star, self.contract, "2028-29", "veteran")
        floor = mc.standing_floor_share(30) * maximum
        self.assertEqual(priced["reference"], "rising")
        self.assertFalse(priced["max_deal"])
        self.assertAlmostEqual(priced["price_millions"], round(floor, 2), places=1)
        quote["rank"] = 75   # outside the top 60: the ordinary price, as before
        with patch.object(ca, "contract_model_quote", return_value=quote), \
             patch.object(ca, "open_market_price_millions", return_value=30.0), \
             patch("nba_gm_data.max_contracts.recent_award_star", return_value=False):
            self.assertAlmostEqual(ca.extension_price({}, self.star, self.contract, "2028-29", "veteran")["price_millions"], 28.5)

    def test_the_supermax_has_no_140_percent_limit(self):
        last = {"seasons": [{"season": "2027-28", "salary": 32_000_000}]}
        star = {**self.star, "draft_year": 2020}
        ordinary = ca.extension_first_year_limit(last, star, "2028-29", "veteran")
        supermax = ca.extension_first_year_limit(last, star, "2028-29", "veteran", 0.35)
        self.assertAlmostEqual(ordinary, 32_000_000 * ca.EXTENSION_FIRST_YEAR_SHARE)
        self.assertAlmostEqual(supermax, cap_lines_for_season("2028-29")["salary_cap"] * 0.35)


class FreeAgentAskTests(unittest.TestCase):
    def test_a_max_star_asks_his_max_and_his_bids_are_bounded(self):
        player = {"id": "s", "name": "Max Star", "age": 26, "draft_year": 2019, "minutes_projection": 35}
        quote = {"tier": "all_star_core", "uncapped": 60.0, "maximum": 52.0, "valuation": {}, "player": player}
        with patch.object(ca, "contract_model_quote", return_value=quote), \
             patch("nba_gm_data.max_contracts.recent_award_star", return_value=False):
            self.assertEqual(ca.star_market_ask_millions({}, player, "2027-28"), 52.0)
            near = dict(quote, uncapped=44.2)                 # 85% of his max: halfway to it
            with patch.object(ca, "contract_model_quote", return_value=near):
                self.assertAlmostEqual(ca.star_market_ask_millions({}, player, "2027-28"), 48.1, places=1)


if __name__ == "__main__":
    unittest.main()


class StepDownTests(unittest.TestCase):
    """A team that can't fit a player's full price under its payroll plan offers the most it can, down to his ordinary
    price, and he stays (with the full prices alone, Brunson and Zubac left and signed for $4.2M)."""

    def test_the_june_re_signing_steps_down_to_what_the_plan_allows(self):
        from nba_gm_data import save as sv
        player = {"id": "p", "_star_ask_millions": 60.0, "_ordinary_ask_millions": 40.0}
        tried = []

        def allowed(canonical, save, p, team_id, season, **kwargs):
            tried.append(p["_star_ask_millions"])
            return p["_star_ask_millions"] <= 50.0
        with patch.object(sv, "ai_re_signing_allowed", side_effect=allowed):
            self.assertTrue(sv.ai_re_signing_allowed_at_fitting_price({}, {}, player, "t", "2028-29"))
        self.assertEqual(tried, [60.0, 55.0, 50.0])
        self.assertEqual(player["_star_ask_millions"], 50.0)   # the deal is signed at the fitted price

    def test_no_deal_below_his_ordinary_price_and_the_ask_is_restored(self):
        from nba_gm_data import save as sv
        player = {"id": "p", "_star_ask_millions": 60.0, "_ordinary_ask_millions": 40.0}
        with patch.object(sv, "ai_re_signing_allowed", return_value=False) as allowed:
            self.assertFalse(sv.ai_re_signing_allowed_at_fitting_price({}, {}, player, "t", "2028-29"))
        self.assertEqual([c.args[2]["_star_ask_millions"] for c in allowed.call_args_list][-1], 60.0)
        self.assertEqual(allowed.call_count, 5)                # the ask, then four steps down to $40M
        self.assertEqual(player["_star_ask_millions"], 60.0)

    def test_a_restricted_free_agent_keeps_his_own_rules(self):
        from nba_gm_data import save as sv
        player = {"id": "p", "_star_ask_millions": 60.0, "_ordinary_ask_millions": 40.0, "_restricted": True}
        with patch.object(sv, "ai_re_signing_allowed", return_value=False) as allowed:
            self.assertFalse(sv.ai_re_signing_allowed_at_fitting_price({}, {}, player, "t", "2028-29"))
        self.assertEqual(allowed.call_count, 1)

    def test_his_own_team_bids_the_most_its_plan_allows_in_free_agency(self):
        from nba_gm_data import play
        bids = []

        def payment(active, save, team, player, price, years, lower, bird, **floor):
            bids.append(price)
            return {"aav": price, "years": years, "quote": {"payment": {}}}
        with patch.object(ca, "ordinary_price_millions", return_value=40.0), \
                patch.object(play, "ai_bid_payment", side_effect=payment), \
                patch.object(play, "ai_shape_bid", side_effect=lambda a, s, t, p, paid, b, season: paid):
            bid = play.own_team_step_down_bid({}, {}, {"id": "t"}, {"id": "p"}, 60.0, 4, 2.0, {"level": "full"}, {},
                                              "2028-29", lambda amount: {"ok": amount <= 46.0})
        self.assertEqual(bids, [55.0, 50.0, 45.0])
        self.assertEqual(bid["aav"], 45.0)


class PlayerOptionTests(unittest.TestCase):
    def test_a_star_weighs_his_option_against_his_ordinary_price_not_his_max(self):
        """The opt-out rule was fitted on the ordinary prices; on his max, Towns left a $61M option his team could
        then fit only at $27M."""
        from nba_gm_data import offseason_decisions as od
        with patch.object(ca, "ordinary_price_millions", return_value=27.1):
            self.assertEqual(od.option_market({}, {"id": "p"}, "2027-28", 59_800_000.0), 27_100_000.0)
        with patch.object(ca, "ordinary_price_millions", return_value=None):   # not a star or starter: unchanged
            self.assertEqual(od.option_market({}, {"id": "p"}, "2027-28", 12_000_000.0), 12_000_000.0)
        with patch.object(ca, "ordinary_price_millions", return_value=70.0):   # never above his ask
            self.assertEqual(od.option_market({}, {"id": "p"}, "2027-28", 59_800_000.0), 59_800_000.0)
