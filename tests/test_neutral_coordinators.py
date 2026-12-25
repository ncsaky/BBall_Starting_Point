"""NEUTRAL-COORDINATORS (2026-11-21): a new save's starting offensive and defensive coordinators have neutral ratings.

Their made-up starting ratings pushed real teams' results the wrong way (docs/agents/tasks/odds-coach.md); the user
decided no real coordinators are needed. Head coaches keep their evidence-based ratings; coordinators hired later from
the market can still be better or worse; the betting test's 2025-26 replay starts coordinators the same way."""
from pathlib import Path
import unittest

from nba_gm_data import sim
from nba_gm_data.save import save_coach_ratings
from nba_gm_data.staff import (
    COORDINATOR_SLOTS, initialize_save_staff_slots,
    staff_budget_for_team,
)

from test_odds_coach import fake_canonical

ROOT = Path(__file__).resolve().parents[1]
COORDINATOR_TERMS = ("offense_core", "spacing_term", "creator_term", "defense_core", "matchup_term", "discipline_term")


class NewSaveBenchTests(unittest.TestCase):
    """ONE-COACH: no coordinator jobs; every employed head coach's assistants are neutral."""

    def setUp(self):
        self.canonical = fake_canonical()
        self.shares = {}
        self.slots = initialize_save_staff_slots(self.canonical, seed=11, shares=self.shares)
        self.seeded = {(slot["team_id"], slot["slot"]): slot for slot in self.canonical["gameplay_staff_slots"]}

    def test_no_coordinator_jobs_and_their_salaries_leave_the_budget(self):
        self.assertEqual([slot for slot in self.slots if slot["slot"] in COORDINATOR_SLOTS], [])
        self.assertEqual(set(self.shares), {team["id"] for team in self.canonical["teams"]})
        for team_id, share in self.shares.items():
            self.assertGreater(share, 0)
            save = {"bench_budget_share": self.shares}
            self.assertAlmostEqual(staff_budget_for_team(self.canonical, team_id, save),
                                   staff_budget_for_team(self.canonical, team_id) - share)
            spent = sum(slot["contract"]["annual_salary_millions"] for slot in self.slots if slot["team_id"] == team_id)
            self.assertLessEqual(spent, staff_budget_for_team(self.canonical, team_id, save) + 0.011)

    def test_identity_and_personality_stay(self):
        for slot in self.slots:
            seeded = self.seeded[(slot["team_id"], slot["slot"])]
            for field in ("id", "personality_traits", "status"):
                self.assertEqual(slot[field], seeded[field], field)
            self.assertGreater(slot["contract"]["annual_salary_millions"], 0)
            self.assertIn("age", slot)

    def test_head_coaches_are_unchanged(self):
        for slot in self.slots:
            if slot["slot"] == "head_coach":
                self.assertEqual(slot["skill_traits"], self.seeded[(slot["team_id"], "head_coach")]["skill_traits"])
                self.assertNotIn("starting_ratings", slot)

    def test_assistant_effects_are_zero_and_head_coach_effects_remain(self):
        ratings = save_coach_ratings(self.canonical, {"staff_slots": self.slots})
        head_effects = []
        for team in self.canonical["teams"]:
            effect = sim.coach_effect(ratings[team["id"]])
            for term in COORDINATOR_TERMS:
                self.assertEqual(effect[term], 0.0, (team["abbrev"], term))
            self.assertEqual(sim.foul_rate_multiplier(ratings[team["id"]]), 1.0)
            head_effects.append(effect["rotation"])
        self.assertGreater(len(set(head_effects)), 1)  # head coaches still differ


class ReplayCoordinatorTests(unittest.TestCase):
    def test_replay_coordinators_are_neutral_like_a_new_save(self):
        canonical = fake_canonical()
        stints = sim.replay_staff_stints(canonical, ROOT)
        self.assertEqual(len(stints), 30)
        for entries in stints.values():
            for _first_date, rating in entries:
                effect = sim.coach_effect(rating)
                for term in COORDINATOR_TERMS:
                    self.assertEqual(effect[term], 0.0)
                for key in ("shot_quality", "spacing_design", "creator_usage", "coverage_design", "matchup_scheming", "discipline"):
                    self.assertEqual(rating.ratings[key], 3.0)


if __name__ == "__main__":
    unittest.main()
