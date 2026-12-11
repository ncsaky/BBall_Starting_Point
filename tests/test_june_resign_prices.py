"""JUNE-RESIGN-PRICES: an AI team's June price for its own free agent outside the league's top 60 is what real players
of his standing, minutes and age signed for (contract_ai.re_signing_role_price_millions), not the minutes rule."""
from copy import deepcopy
import math
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai, save as sv
from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.cap_rules import cap_lines_for_season, max_salary

ROOT = Path(__file__).resolve().parents[1]


class StandingRoleShareTests(unittest.TestCase):
    def test_the_fit_at_its_centre(self):
        # A 25-minute player ranked 100th, 31 or younger: exp(intercept), about 7.4% of the cap.
        self.assertAlmostEqual(contract_ai.standing_role_share(100, 25.0, 28.0), math.exp(-2.61), places=9)

    def test_better_standing_more_minutes_and_youth_pay_more(self):
        share = contract_ai.standing_role_share
        self.assertGreater(share(80, 30.0, 27.0), share(250, 30.0, 27.0))
        self.assertGreater(share(150, 32.0, 27.0), share(150, 22.0, 27.0))
        self.assertGreater(share(150, 30.0, 30.0), share(150, 30.0, 36.0))
        self.assertEqual(share(150, 30.0, 26.0), share(150, 30.0, 31.0))   # age counts only past 31

    def test_minutes_count_for_more_the_better_the_player(self):
        share = contract_ai.standing_role_share
        self.assertGreater(share(80, 32.0, 27.0) / share(80, 22.0, 27.0), share(300, 32.0, 27.0) / share(300, 22.0, 27.0))

    def test_no_extrapolation_past_the_real_deals_minutes(self):
        self.assertEqual(contract_ai.standing_role_share(150, 41.0, 27.0), contract_ai.standing_role_share(150, 36.0, 27.0))

    def test_real_examples_of_the_june_problem(self):
        # Sabonis (ranked 322nd, 30 minutes, 32) and Ingram (181st, 33 minutes, 31) were paid $19.9M and $23.0M (11-13%
        # of the cap) in June 2028; real players of that standing and role signed for about 6% and 10%.
        self.assertAlmostEqual(contract_ai.standing_role_share(322, 30.1, 32.0), 0.057, delta=0.003)
        self.assertAlmostEqual(contract_ai.standing_role_share(181, 33.0, 31.0), 0.103, delta=0.003)


class RoleOnlyPriceTests(unittest.TestCase):
    player = {"id": "p", "age": 28, "minutes_projection": 30.0, "draft_year": 2019}

    def price(self, rank, *, ask=40.0, award=False, player=None):
        with patch.object(contract_ai, "open_market_price_millions", return_value=ask), \
                patch("nba_gm_data.max_contracts.recent_award_star", return_value=award):
            return contract_ai.re_signing_role_price_millions({}, player or self.player, "2027-28", rank, save={})

    def test_the_top_60_keep_the_star_rules(self):
        self.assertIsNone(self.price(60))
        self.assertIsNone(self.price(None))
        self.assertIsNotNone(self.price(61))

    def test_an_all_nba_level_player_keeps_the_star_rules_at_any_rank(self):
        self.assertIsNone(self.price(140, award=True))

    def test_the_fitted_share_of_the_cap(self):
        cap = cap_lines_for_season("2027-28")["salary_cap"]
        expected = contract_ai.standing_role_share(140, 30.0, 28.0) * cap / 1e6
        self.assertAlmostEqual(self.price(140), round(expected, 1), places=6)

    def test_never_more_than_his_own_ask_or_his_max(self):
        self.assertEqual(self.price(140, ask=6.5), 6.5)
        young = {**self.player, "minutes_projection": 36.0, "draft_year": 2024}
        self.assertLessEqual(self.price(61, player=young), max_salary("2027-28", 3) / 1e6)


class JuneTermsTests(unittest.TestCase):
    saved = {"meta": {"human_team_ids": []}, "team_records": {}, "player_season_stats": {}}

    def test_the_role_price_replaces_the_minutes_rule_and_the_ask(self):
        player = {"id": "p", "team_id": "a", "age": 30, "minutes_projection": 31.0, "draft_year": 2018,
                  "_star_ask_millions": 24.0}
        before = sv.ai_re_signing_contract_terms(self.saved, player, "2027-28")
        after = sv.ai_re_signing_contract_terms(self.saved, {**player, "_role_price_millions": 11.3}, "2027-28")
        self.assertEqual(before["salary"], 24_000_000)
        self.assertEqual(after["salary"], 11_300_000)
        self.assertEqual((after["years"], after["raise_rate"]), (before["years"], before["raise_rate"]))

    def test_never_below_his_minimum(self):
        player = {"id": "p", "team_id": "a", "age": 33, "minutes_projection": 3.0, "draft_year": 2014,
                  "_role_price_millions": 1.2}
        from nba_gm_data.cap_ledger import minimum_salary
        terms = sv.ai_re_signing_contract_terms(self.saved, player, "2027-28")
        self.assertEqual(terms["salary"], minimum_salary("2027-28", 13))


class AnnotateTests(unittest.TestCase):
    """The June annotation on a new league's 2027 expiring contracts."""

    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        cls.folder = tempfile.TemporaryDirectory()
        response = dispatch_app_action("create_save", {"team": "BKN", "seed": 7, "save_name": "june"}, root=ROOT,
                                       save_dir=Path(cls.folder.name), canonical=cls.canonical)
        cls.saved = sv.ensure_league_save_defaults(sv.load_save(response["save_path"]), cls.canonical)

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def annotate(self, *, role=True):
        active = sv.canonical_with_save(self.canonical, deepcopy(self.saved))
        contracts = {c.get("player_id"): c for c in active.get("contracts", [])}
        if role:
            sv.annotate_star_asks(active, contracts, "2027-28", self.saved)
        else:
            with patch.object(contract_ai, "re_signing_role_price_millions", return_value=None):
                sv.annotate_star_asks(active, contracts, "2027-28", self.saved)
        return {p["id"]: p for p in active["players"]
                if p.get("team_id") and (sv.contract_last_season(contracts.get(p["id"])) or "9999") < "2027-28"}

    def test_every_expiring_player_is_ranked_and_only_those_past_60_are_role_priced(self):
        rows = self.annotate()
        self.assertGreater(len(rows), 50)
        self.assertTrue(all("_value_rank" in p for p in rows.values()))
        priced = [p for p in rows.values() if p.get("_role_price_millions")]
        self.assertGreater(len(priced), 20)
        self.assertTrue(all(p["_value_rank"] > 60 and not p.get("_restricted") for p in priced))

    def test_the_star_rules_are_untouched(self):
        new, old = self.annotate(), self.annotate(role=False)
        keys = ("_star_ask_millions", "_ordinary_ask_millions", "_star_rank", "_market_ask_millions", "_restricted",
                "_bird", "_years_of_service", "_team_phase", "_franchise_icon")
        for pid, row in new.items():
            self.assertEqual({k: row.get(k) for k in keys}, {k: old[pid].get(k) for k in keys}, pid)
            if row["_value_rank"] <= 60:
                self.assertEqual(sv.ai_re_signing_contract_terms(self.saved, row, "2027-28"),
                                 sv.ai_re_signing_contract_terms(self.saved, old[pid], "2027-28"), pid)

    def test_a_june_price_past_60_is_the_role_price(self):
        rows = self.annotate()
        for row in rows.values():
            if row.get("_role_price_millions"):
                terms = sv.ai_re_signing_contract_terms(self.saved, row, "2027-28")
                self.assertGreaterEqual(terms["salary"], round(row["_role_price_millions"] * 1e6) - 1, row["id"])


if __name__ == "__main__":
    unittest.main()
