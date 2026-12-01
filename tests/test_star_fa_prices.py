"""STAR-FA-PRICES: stars the contract model labels specialists, and regular starters, get the contract model's price on
the open market; an injured regular is priced at his healthy minutes (docs/agents/tasks/star-fa-prices.md)."""
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai as ca


class MarketPriceTierTests(unittest.TestCase):
    def test_a_two_way_star_is_priced_on_the_creator_ladder(self):
        star = {"minutes_projection": 33}
        value = {"player_value": 91.8, "on_court_value": 81.4}   # Tatum/Mobley-like: very good, not a high-usage creator
        self.assertEqual(ca.market_price_tier(star, value, "elite_specialist"), "all_star_core")
        good = {"player_value": 76.0, "on_court_value": 71.1}    # Derrick White-like starter
        self.assertEqual(ca.market_price_tier(star, good, "elite_specialist"), "high_end_starter")

    def test_a_bench_specialist_and_other_tiers_are_unchanged(self):
        bench = {"minutes_projection": 17}
        value = {"player_value": 91.8, "on_court_value": 81.4}
        self.assertEqual(ca.market_price_tier(bench, value, "elite_specialist"), "elite_specialist")
        for tier in ("franchise_anchor", "starter", "rotation", "depth", "legacy_star"):
            self.assertEqual(ca.market_price_tier({"minutes_projection": 33}, value, tier), tier)

    def test_star_ask_for_a_specialist_starter_is_a_star_price_not_the_minutes_rule(self):
        player = {"id": "s", "name": "Two-way star", "age": 28, "draft_year": 2017, "minutes_projection": 33}
        valuation = {"player_value": 91.8, "on_court_value": 81.4}
        with patch.object(ca, "valuation_for_player", return_value=valuation), \
             patch("nba_gm_data.sim.player_feature_vector") as features, \
             patch.object(ca, "contract_role_tier", return_value="elite_specialist"), \
             patch.object(ca, "contract_for_player", return_value={}):
            features.return_value.features = {"usage": 79, "shot_creation": 64, "scoring_usage": 67}
            ask = ca.star_market_ask_millions({}, player, "2027-28")
        self.assertIsNotNone(ask)               # was None, so his ask fell to 33 x $0.48M = $15.8M
        self.assertGreater(ask, 40.0)
        with patch.object(ca, "valuation_for_player", return_value=valuation), \
             patch("nba_gm_data.sim.player_feature_vector") as features, \
             patch.object(ca, "contract_role_tier", return_value="elite_specialist"):
            features.return_value.features = {}
            self.assertIsNone(ca.star_market_ask_millions({}, {**player, "minutes_projection": 16}, "2027-28"))


class StarterPriceTests(unittest.TestCase):
    """Regular starters get the contract model's price on the open market, not minutes x $0.48M."""

    player = {"id": "s", "name": "Starter", "age": 25, "draft_year": 2021, "minutes_projection": 30}
    valuation = {"player_value": 77.0, "on_court_value": 63.0}

    def ask(self, tier, player=None, **kw):
        with patch.object(ca, "valuation_for_player", return_value=self.valuation), \
             patch("nba_gm_data.sim.player_feature_vector") as features, \
             patch.object(ca, "contract_role_tier", return_value=tier), \
             patch.object(ca, "contract_for_player", return_value={}):
            features.return_value.features = {}
            return ca.starter_market_ask_millions({}, player or self.player, "2027-28", **kw)

    def test_a_starter_gets_the_model_price_above_the_minutes_rule(self):
        ask = self.ask("starter")
        self.assertIsNotNone(ask)
        self.assertGreater(ask, 30 * 0.48 * 1.2)   # the minutes rule priced every 30-minute starter at $14.4M
        weaker = dict(self.valuation, player_value=55.0, on_court_value=55.0)
        with patch.object(ca, "valuation_for_player", return_value=weaker), \
             patch("nba_gm_data.sim.player_feature_vector") as features, \
             patch.object(ca, "contract_role_tier", return_value="starter"), \
             patch.object(ca, "contract_for_player", return_value={}):
            features.return_value.features = {}
            self.assertLess(ca.starter_market_ask_millions({}, self.player, "2027-28"), ask)   # priced by value

    def test_star_and_bench_tiers_are_left_to_their_own_rules(self):
        for tier in ("franchise_anchor", "high_end_starter", "rotation", "depth"):
            self.assertIsNone(self.ask(tier))
        self.assertIsNotNone(self.ask("elite_specialist", {**self.player, "minutes_projection": 16}))

    def test_the_open_market_price_uses_the_starter_price_with_the_minutes_rule_as_a_floor(self):
        with patch.object(ca, "star_market_ask_millions", return_value=None), \
             patch.object(ca, "starter_market_ask_millions", return_value=24.0):
            self.assertEqual(ca.open_market_price_millions({}, self.player, "2027-28"), 24.0)
        with patch.object(ca, "star_market_ask_millions", return_value=None), \
             patch.object(ca, "starter_market_ask_millions", return_value=9.0):
            self.assertEqual(ca.open_market_price_millions({}, self.player, "2027-28"), 14.4)

    def test_free_agency_asks_use_the_starter_price(self):
        from nba_gm_data import play
        saved = {"meta": {"season": "2027-28"}, "state": {"phase": "free_agency"}}
        with patch.object(ca, "star_market_ask_millions", return_value=None), \
             patch.object(ca, "starter_market_ask_millions", return_value=24.0), \
             patch.object(play, "display_minutes_projection", return_value=30.0):
            market = play.with_star_market_ask({}, saved, self.player, {})
        self.assertEqual(market["projected_aav_millions"], 24.0)
        self.assertEqual(market["ask_source"], "contract_market_starter")


class InjuredPlayerPriceTests(unittest.TestCase):
    """An injured regular is priced at his usual minutes, as trade values already read him."""

    def test_an_injured_starter_is_priced_at_his_healthy_minutes(self):
        hurt = {"id": "h", "minutes_projection": 0.0, "_trade_value_unavailable": True,
                "_trade_value_minutes_projection": 31.0}
        priced = ca.market_pricing_player(hurt, {"player_value": 70.0, "on_court_value": 62.0})
        self.assertEqual(priced["minutes_projection"], 31.0)
        self.assertEqual(hurt["minutes_projection"], 0.0)   # the league's own record is not changed

    def test_a_healthy_or_unknown_player_is_unchanged(self):
        healthy = {"id": "a", "minutes_projection": 22.0}
        self.assertIs(ca.market_pricing_player(healthy, {"player_value": 70.0}), healthy)
        bench = {"id": "b", "minutes_projection": 0.0, "_trade_value_unavailable": True,
                 "_trade_value_minutes_projection": 25.0}
        self.assertIs(ca.market_pricing_player(bench, {"player_value": 30.0, "on_court_value": 35.0}), bench)


class AITeamLimitTests(unittest.TestCase):
    """An AI team extends at his price only when that is within its own walk-away share of his market value."""

    def run_pass(self, team_share):
        from contextlib import ExitStack
        from nba_gm_data import save as sv
        player = {"id": "p1", "name": "Some Starter", "team_id": "team_a", "minutes_projection": 30, "age": 27}
        candidate = {"player_id": "p1", "team_id": "team_a", "eligible": True, "manual_review_required": False}
        canonical = {"players": [player], "teams": [{"id": "team_a", "abbrev": "AAA", "name": "Team A"}],
                     "extension_candidates": [candidate]}
        saved = {"meta": {"season": "2030-31", "user_team_id": "human"},
                 "ai_extension_volume": {"2030-31": {"rookie_scale": 0, "veteran": 0}}}

        def negotiate(context, player, team, *args):
            return {"accepted": False, "negotiation": {
                "team_walkaway": {"personality_multiplier": team_share},
                "offers": [{"annual_salary": 18_000_000, "years": 3, "team_id": team["id"], "start_season": "2031-32"}]},
                "decision": {}}

        with ExitStack() as stack:
            for name in ("with_extension_context", "with_contract_context"):
                stack.enter_context(patch.object(ca, name, side_effect=lambda context, *a: context))
            stack.enter_context(patch.object(ca, "extension_candidates_report", return_value={"candidates": [candidate]}))
            stack.enter_context(patch.object(ca, "negotiate_contract", side_effect=negotiate))
            stack.enter_context(patch.object(ca, "extension_price", return_value={
                "market_millions": 24.0, "price_millions": 22.8, "limit_millions": None, "waits_for_free_agency": False}))
            stack.enter_context(patch.object(ca, "merge_extension_offer_with_existing_contract", side_effect=lambda offer, _: offer))
            stack.enter_context(patch.object(ca, "extension_first_year_limit", return_value=0.0))
            for name, value in (("ai_extension_priority", 90), ("ai_extension_due_date", "2030-10-01"),
                                ("ai_extension_team_pass_outlook", None), ("extension_offer_fits_hard_cap", True)):
                stack.enter_context(patch.object(sv, name, return_value=value))
            stack.enter_context(patch.object(sv, "ai_adjust_extension_offer_for_current_season",
                                             side_effect=lambda s, c, p, offer, priority: offer))
            stack.enter_context(patch.object(sv, "add_news"))
            stack.enter_context(patch.object(sv, "add_league_event"))
            result = sv.process_ai_extensions(canonical, saved, "2030-10-02", 17, prepared_active=True)
        return result, saved

    def test_a_willing_team_extends_at_his_price(self):
        result, saved = self.run_pass(1.0)
        self.assertEqual(result["applied_count"], 1)
        self.assertGreater(saved["contract_overrides"]["p1"]["annual_salary"], 18_000_000)   # his price, not the offer

    def test_a_team_whose_limit_is_below_what_he_would_wait_over_passes(self):
        result, saved = self.run_pass(0.85)   # 0.85 x $24.0M = $20.4M, under his floor (90% = $21.6M)
        self.assertEqual(result["applied_count"], 0)
        self.assertNotIn("p1", saved.get("contract_overrides", {}))

    def test_they_meet_at_the_teams_limit_when_it_is_above_his_floor(self):
        full, full_saved = self.run_pass(1.0)
        met, met_saved = self.run_pass(0.92)  # 0.92 x $24.0M = $22.08M, between his floor and his $22.8M price
        self.assertEqual(met["applied_count"], 1)
        self.assertLess(met_saved["contract_overrides"]["p1"]["annual_salary"],
                        full_saved["contract_overrides"]["p1"]["annual_salary"])


class Round3ContractRuleTests(unittest.TestCase):
    """STAR-FA-PRICES round 3: the user's notes on contract length at 36+, a team entering its window, and the
    extension count."""

    config = ca.default_contract_market_config()

    def test_a_still_elite_healthy_veteran_gets_two_seasons_at_36_or_older(self):
        elite = {"on_court_value": 71.0, "health_risk": 2.0}
        faded = {"on_court_value": 58.0, "health_risk": 2.0}
        hurt = {"on_court_value": 71.0, "health_risk": 12.0}
        for age in (36, 39):
            self.assertEqual(ca.preferred_contract_years({"age": age}, elite, "legacy_star", self.config), (2, 2))
            self.assertEqual(ca.preferred_contract_years({"age": age}, faded, "legacy_star", self.config)[0], 1)
            self.assertEqual(ca.preferred_contract_years({"age": age}, hurt, "legacy_star", self.config)[0], 1)

    def walkaway(self, phase, window):
        player = {"id": "p", "age": 33, "team_id": "t"}
        canonical = {
            "player_contract_market_profiles": [{"player_id": "p", "role_tier": "high_end_starter",
                                                 "asking_aav": 30_000_000, "minimum_aav": 20_000_000, "max_years": 3}],
            "front_office_profiles": [{"team_id": "t", "competence": 100, "aggressiveness": 55,
                                       "financial_discipline": 55, "star_chasing": 55}],
            "team_strategic_states": [{"team_id": "t", "phase": phase, "window_phase": window, "pressure": 50}],
        }
        with patch.object(ca, "valuation_for_player", return_value={"playoff_value": 50}), \
             patch.object(ca, "signing_fit_score", return_value=55.0):
            return ca.team_walkaway_offer(canonical, player, {"id": "t", "abbrev": "T"}, "extension", 1,
                                          self.config)["personality_multiplier"]

    def test_a_team_entering_its_window_is_not_cut_like_a_rebuild(self):
        rebuild = self.walkaway("rebuilding", "rebuilding")
        entering = self.walkaway("developing", "entering")
        self.assertAlmostEqual(entering - rebuild, 0.14, places=3)   # the rebuild cut is 0.18, entering 0.04

    def test_a_star_counts_as_a_star_for_the_seasons_extension_count(self):
        from nba_gm_data import save as sv
        with patch.object(ca, "open_market_price_millions", return_value=34.0):
            self.assertTrue(sv.extension_ceiling_exempt({}, {"id": "s"}, {}, "2027-07-10"))
        with patch.object(ca, "open_market_price_millions", return_value=12.0):
            self.assertFalse(sv.extension_ceiling_exempt({}, {"id": "s"}, {}, "2027-07-10"))


class LiveBidCommitmentTests(unittest.TestCase):
    """A team's live free-agent bids are commitments: a new bid may not break them (STAR-FA-PRICES round 3)."""

    def bid(self, live_route, live_aav, quote_route="bi_annual", apron_after=150e6):
        from nba_gm_data import play, cap_ledger
        save = {"free_agent_offers": [{"status": "active", "team_id": "t", "player_id": "other", "aav_millions": live_aav,
                                       "payment": {"route": live_route}}]}
        payroll = {"lines": {"first_apron": 200e6, "second_apron": 210e6}, "cap_room": 0.0, "reserved": {},
                   "exceptions": {}}

        def quote(active, save_, team_id, player, salary, years, **kw):
            if kw.get("route"):   # only the first legal route works in this sketch
                return {"ok": False, "routes": []}
            hard = {"bi_annual": "first_apron", "non_taxpayer_mle": "first_apron"}.get(quote_route)
            return {"ok": True, "apron_after": apron_after, "routes": [],
                    "payment": {"route": quote_route, "hard_cap": hard}}
        with patch.object(cap_ledger, "team_payroll", return_value=payroll), \
             patch.object(cap_ledger, "quote", side_effect=quote), \
             patch.object(play, "restricted_keep_cost", return_value=0.0), \
             patch.object(play, "contract_start_season_for_signing", return_value="2028-29"):
            return play.ai_bid_payment({}, save, {"id": "t", "abbrev": "T"}, {"id": "p"}, 5.0, 2, 2.0, None)

    def test_a_team_holding_room_for_an_offer_does_not_spend_an_exception_that_gives_it_up(self):
        self.assertIsNone(self.bid("cap_room", 23.7))                    # Dallas, Morant and the bi-annual
        self.assertIsNotNone(self.bid("non_taxpayer_mle", 10.0))         # no room held: the bi-annual is fine

    def test_a_hard_capping_bid_must_leave_room_for_its_other_live_offers(self):
        self.assertIsNone(self.bid("bird", 60.0, quote_route="non_taxpayer_mle", apron_after=150e6))   # 210 > 200
        self.assertIsNotNone(self.bid("bird", 40.0, quote_route="non_taxpayer_mle", apron_after=150e6))  # 190

    def test_the_last_calls_minimum_is_one_season_at_his_own_minimum(self):
        from nba_gm_data import play, cap_ledger
        seen = {}

        def quote(active, save_, team_id, player, salary, years, **kw):
            seen.update(route=kw.get("route"), years=years)
            return {"ok": True, "payment": {"route": "minimum", "salary": 3_520_473}}
        with patch.object(cap_ledger, "quote", side_effect=quote), \
             patch.object(play, "contract_start_season_for_signing", return_value="2028-29"):
            paid = play.ai_minimum_payment({}, {}, {"id": "t", "abbrev": "T"}, {"id": "p"}, None)
        self.assertEqual(seen, {"route": "minimum", "years": 1})
        self.assertEqual((paid["aav"], paid["years"]), (3.5, 1))
        with patch.object(cap_ledger, "quote", return_value={"ok": False}), \
             patch.object(play, "contract_start_season_for_signing", return_value="2028-29"):
            self.assertIsNone(play.ai_minimum_payment({}, {}, {"id": "t"}, {"id": "p"}, None))   # no roster room


class LastCallUserOfferTests(unittest.TestCase):
    """The market's last call weighs the user's standing offers against the AI teams' (STAR-FA-PRICES round 4)."""

    def run_last_call(self, user_aav, user_completes=True):
        from contextlib import ExitStack
        from nba_gm_data import play, contract_ai, contract_protection, offseason_decisions, payroll_plan, transactions
        from nba_gm_data import cap_ledger
        player = {"id": "p", "name": "Regular", "age": 27, "team_id": None}
        data = {"players": [player], "teams": [{"id": t, "abbrev": t.upper()} for t in ("t0", "t1", "human")]}
        save = {"meta": {"season": "2027-28"}, "state": {"current_date": "2028-07-04"}, "free_agent_player_ids": ["p"],
                "free_agency_state": {"day": 5, "day_count": 5, "player_asks_millions": {"p": 12.0}},
                "free_agent_offers": [{"id": "u1", "player_id": "p", "team_id": "human", "status": "active",
                                       "aav_millions": user_aav, "years": 2, "source": "user"}]}
        applied = []

        def apply(canonical, save_, offer_id, seed, **kw):
            offer = next(o for o in save_["free_agent_offers"] if o["id"] == offer_id)
            if offer_id == "u1" and not user_completes:
                offer["status"] = "withdrawn_cap_blocked"
                return {"status": "blocked"}
            offer["status"] = "accepted"
            applied.append((offer_id, offer["team_id"], offer["aav_millions"]))
            return {"status": "applied"}
        stack = ExitStack()
        self.addCleanup(stack.close)
        for target, name, value in (
            (play, "canonical_with_save", data), (play, "with_transaction_context", data),
            (play, "human_controlled_team_ids", {"human"}), (play, "contract_start_season_for_signing", "2028-29"),
            (play, "canonical_free_agent_market_by_id", {}), (play, "free_agency_player_priority", 100),
            (play, "free_agency_fitted_bounds", None), (play, "free_agency_preferred_years", 2),
            (play, "extension_safe_year_limit", 4), (play, "origin_team", None), (play, "incumbent_bird_rights", None),
            (play, "display_minutes_projection", 25.0), (play, "active_bid_commitment", 0.0),
            (contract_ai, "valuation_for_player", {}), (transactions, "trade_value_role_minutes", 25.0),
            (offseason_decisions, "restricted_player_ids", []), (payroll_plan, "payroll_check", {"ok": True}),
            (contract_protection, "roster_signing_plan", {"ok": True}), (cap_ledger, "reserve", None),
        ):
            stack.enter_context(patch.object(target, name, return_value=value))
        stack.enter_context(patch.object(play, "ai_free_agency_suitors", side_effect=lambda c, s, p, teams, *a: teams))
        stack.enter_context(patch.object(play, "ai_bid_payment", return_value={"aav": 3.9, "years": 1, "quote": {"payment": {}}}))
        stack.enter_context(patch.object(play, "ai_shape_bid", side_effect=lambda a, s, t, p, paid, *rest: paid))
        stack.enter_context(patch.object(play, "build_free_agency_offer_record", side_effect=lambda a, s, p, t, years, aav, *rest, **kw: {
            "id": f"ai:{t['id']}", "player_id": p["id"], "team_id": t["id"], "years": years, "aav_millions": aav,
            "status": "active", "source": "ai"}))
        stack.enter_context(patch.object(play, "apply_free_agency_offer_state", side_effect=apply))
        play.free_agency_last_call_state({}, save, 7)
        return applied

    def test_he_takes_the_users_offer_when_it_beats_every_ai_offer(self):
        self.assertEqual(self.run_last_call(10.0), [("u1", "human", 10.0)])

    def test_a_better_ai_offer_still_wins(self):
        self.assertEqual(self.run_last_call(3.0)[0][1:], ("t0", 3.9))

    def test_a_user_offer_that_can_no_longer_be_completed_falls_back_to_the_ai(self):
        self.assertEqual(self.run_last_call(10.0, user_completes=False)[0][1:], ("t0", 3.9))


if __name__ == "__main__":
    unittest.main()
