"""TEAM-FIT: the AI's "does this player fit our team" score reads the team's listed skill needs, and a team only
entering its window charges a 30+ player's age once, not twice."""
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai as ca
from nba_gm_data import franchise_ties
from nba_gm_data import team_planning as tp
from nba_gm_data import transactions as tx


# Jimmy Butler's readings in a new seed-7 save: elite rim pressure, a good rebounder, not a rim protector.
BUTLER_FEATURES = {"rim_pressure": 93.0, "offensive_rebounding": 66.0, "rim_deterrence": 42.0,
                   "passing": 70.8, "defensive_events": 79.0}
BUTLER = {"id": "player_butler", "age": 37, "position": "SF", "minutes_projection": 30}
BUTLER_VALUE = {"player_value": 59.0, "playoff_value": 69.5, "portability": 82.0, "development_upside": 0.0,
                "health_risk": 2.5, "on_court_value": 68.0}
GSW_NEEDS = ["rebounding", "rim_pressure", "rim_protection", "wing_depth", "youth_and_picks"]


def state(phase="developing", window="entering", needs=GSW_NEEDS):
    return {"team_id": "team_gsw", "phase": phase, "window_phase": window, "needs": list(needs), "excesses": [],
            "salary_posture": "expensive_tax_team"}


class NeedSkillFitTest(unittest.TestCase):
    def fit(self, needs, features=BUTLER_FEATURES):
        with patch.object(tx, "_valuation_features", return_value=dict(features)):
            return tx.need_skill_fit({}, BUTLER, needs)

    def test_reads_the_needs_the_old_fit_ignored(self):
        # Rim pressure 93 is past the full-credit line (82): 2.5. Rebounding 66: 2.5 x 4/20 = 0.5. Rim protection 42: 0.
        self.assertAlmostEqual(self.fit(GSW_NEEDS), 3.0, places=3)

    def test_each_listed_skill_maps_to_its_own_reading(self):
        self.assertAlmostEqual(self.fit(["passing"]), 2.5 * (70.8 - 62) / 20, places=3)
        self.assertAlmostEqual(self.fit(["point_of_attack_defense"]), 2.5 * (79.0 - 62) / 20, places=3)
        self.assertEqual(self.fit(["rim_protection"]), 0.0)

    def test_no_skill_needs_no_credit_and_no_feature_read(self):
        with patch.object(tx, "_valuation_features", side_effect=AssertionError("read without a skill need")):
            self.assertEqual(tx.need_skill_fit({}, BUTLER, ["wing_depth", "youth_and_picks", "shooting"]), 0.0)

    def test_lacking_a_skill_is_not_a_penalty_and_the_total_is_capped(self):
        weak = {key: 10.0 for key in BUTLER_FEATURES}
        self.assertEqual(self.fit(list(tx.NEED_SKILL_FEATURES), weak), 0.0)
        strong = {key: 99.0 for key in BUTLER_FEATURES}
        self.assertEqual(self.fit(list(tx.NEED_SKILL_FEATURES), strong), tx.NEED_SKILL_CAP)


class TeamFitTest(unittest.TestCase):
    def fit(self, team_state, canonical=None):
        with patch.object(tx, "_valuation_features", return_value=dict(BUTLER_FEATURES)):
            return tx.team_fit_for_player(BUTLER, BUTLER_VALUE, team_state, canonical, include_spatial=False)

    def test_entering_team_charges_age_once(self):
        # Without a league the skill needs are not read: -4 for 30+ on a young-label team, +2.6 wing depth need.
        self.assertAlmostEqual(self.fit(state(window="entering")), -1.4, places=3)

    def test_rebuilding_team_still_charges_both_age_terms(self):
        self.assertAlmostEqual(self.fit(state(phase="rebuilding", window="rebuilding")), -4 - 2 - 6 + 2.6, places=3)

    def test_a_league_turns_on_the_skill_needs(self):
        self.assertAlmostEqual(self.fit(state(), canonical={}), -1.4 + 3.0, places=3)


class SigningFitTest(unittest.TestCase):
    def test_signing_fit_reads_the_skill_needs(self):
        canonical = {"team_strategic_states": [state()],
                     "front_office_profiles": [{"team_id": "team_gsw", "financial_discipline": 55}]}
        with patch.object(tx, "_valuation_features", return_value=dict(BUTLER_FEATURES)), \
                patch.object(ca, "spatial_fit_delta", return_value=0.0):
            score = ca.signing_fit_score(canonical, "team_gsw", BUTLER, BUTLER_VALUE)
        # 50 + (team fit 1.6 x 4) + 8 wing need - 4 (31+, entering) - 5 tax team. It was 19.4 before TEAM-FIT.
        self.assertAlmostEqual(score, 50 + 1.6 * 4 + 8 - 4 - 5, places=2)


class FranchiseIconTest(unittest.TestCase):
    """An AI team keeps a franchise icon who has been its star unless he asks out (team_planning.ICON_PROTECTION)."""

    def league(self, demands=(), human=()):
        save = {"meta": {"season": "2026-27"}, "franchise_ledger": {}, "incoming_rookies": [],
                "league_events": [
                    {"kind": "trade_demand", "date": "2026-11-02", "player_ids": list(demands)},
                    {"kind": "trade_demand", "date": "2026-03-01", "player_ids": ["player_last_season"]},
                ]}
        return {"players": [{"id": "player_curry", "name": "Stephen Curry", "team_id": "team_gsw"}],
                "_human_team_ids": list(human), "team_plans": {}, "meta": {"current_date": "2026-11-20"},
                "_trade_planning_save": {"franchise_icons": tp.franchise_icon_source(save)}}

    def kept(self, canonical, icon=True, star=True):
        tp._ICON_MEMO.clear()
        with patch.object(franchise_ties, "franchise_tie", return_value={"icon": icon, "star": star}):
            return tp.franchise_icon_kept(canonical, "team_gsw", "player_curry")

    def test_icon_who_starred_is_kept_and_counts_as_core(self):
        canonical = self.league()
        self.assertTrue(self.kept(canonical))
        self.assertTrue(tp.core_commitment(canonical, "team_gsw", "player_curry"))
        self.assertEqual(tp.franchise_icon_outgoing(canonical, "team_gsw", [{"kind": "player", "id": "player_curry"}]),
                         "Stephen Curry")

    def test_tenure_alone_is_not_enough(self):
        self.assertFalse(self.kept(self.league(), star=False))
        self.assertFalse(self.kept(self.league(), icon=False))

    def test_a_trade_demand_this_season_lifts_it(self):
        self.assertFalse(self.kept(self.league(demands=["player_curry"])))
        self.assertEqual(tp.franchise_icon_source({"meta": {"season": "2026-27"}, "league_events": [
            {"kind": "trade_demand", "date": "2026-03-01", "player_ids": ["player_curry"]}]})["trade_demand_ids"], [])

    def test_the_users_own_icon_is_the_users_call(self):
        self.assertFalse(self.kept(self.league(human=["team_gsw"])))

    def test_without_the_save_view_nothing_is_protected(self):
        self.assertFalse(tp.franchise_icon_kept({"players": []}, "team_gsw", "player_curry"))


if __name__ == "__main__":
    unittest.main()
