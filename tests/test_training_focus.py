import copy
import tempfile
import unittest
from pathlib import Path

from nba_gm_data import app_actions, save as S, training_focus as T
from nba_gm_data.health import advance_development, traits_by_player
from nba_gm_data.ratings_model import MODEL_KEY, _player_base_inputs, route_trait_deltas

ROOT = Path(__file__).resolve().parents[1]
MONTH = "2026-12"


class TrainingFocusTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = app_actions.load_app_canonical(ROOT)
        with tempfile.TemporaryDirectory() as folder:
            cls.save = S.create_league_save(ROOT, cls.canonical, "WAS", Path(folder) / "s.json", seed=880)
        cls.team = cls.save["meta"]["user_team_id"]
        cls.active = S.canonical_with_save(cls.canonical, cls.save)
        cls.players = {p["id"]: p for p in cls.active["players"]}
        cls.young = sorted((p for p in cls.players.values() if p.get("team_id") == cls.team and T.eligible(p)
                            and float(p.get("minutes_projection") or 0) >= 14), key=lambda p: p["id"])

    def ready(self, rating=65.0):
        save = copy.deepcopy(self.save)
        lead = T.team_lead(save, self.team)
        lead.update(status="fictional_gameplay_staff_hired", contract={},
                    skill_traits={key: rating for key in ("skill_development", "prospect_patience", "feedback_clarity")})
        return save

    def month(self, projects=None):
        events = advance_development(self.active, MONTH, seed=880, projects=projects)["events"]
        return {event["player_id"]: event["trait_deltas"] for event in events}

    def test_the_lead_sets_how_many_projects_run(self):
        for rating, room in ((62.9, 1), (63.0, 2), (70.9, 2), (71.0, 3)):
            self.assertEqual(T.slots(T.team_lead(self.ready(rating), self.team)), room)
        self.assertEqual(T.slots(None), 0)
        self.assertEqual(T.slots({"status": "interim_staff_vacancy"}), 0)

    def test_the_rules_for_choosing(self):
        save = self.ready(55.0)
        first, second = self.young[0], self.young[1]
        T.set_focus(save, self.players, self.team, first["id"], "shooting")
        with self.assertRaisesRegex(T.TrainingFocusError, "no room"):
            T.set_focus(save, self.players, self.team, second["id"], "body")
        with self.assertRaisesRegex(T.TrainingFocusError, "already changed"):
            T.set_focus(save, self.players, self.team, first["id"], "body")
        T.set_focus(save, self.players, self.team, first["id"], "shooting")          # the same again is no change
        save["state"]["current_date"] = "2027-01-02"
        T.set_focus(save, self.players, self.team, first["id"], "body")
        self.assertEqual(T.monthly_projects(save, self.players), {first["id"]: "body"})
        old = next(p for p in self.players.values() if p.get("team_id") == self.team and not T.eligible(p))
        with self.assertRaisesRegex(T.TrainingFocusError, "24 or younger"):
            T.set_focus(save, self.players, self.team, old["id"], "body")
        other = next(p for p in self.players.values() if p.get("team_id") != self.team and T.eligible(p))
        with self.assertRaisesRegex(T.TrainingFocusError, "not on your team"):
            T.set_focus(save, self.players, self.team, other["id"], "body")
        gone = {**self.players, first["id"]: {**first, "team_id": "team_bos"}}      # traded: the project ends
        self.assertEqual(T.monthly_projects(save, gone), {})

    def test_everyone_without_a_focus_gets_exactly_todays_numbers(self):
        plain = self.month()
        chosen = self.young[0]["id"]
        focused = self.month({chosen: "body"})
        self.assertNotEqual(focused[chosen], plain[chosen])
        self.assertEqual({k: v for k, v in focused.items() if k != chosen}, {k: v for k, v in plain.items() if k != chosen})
        self.assertFalse([pid for pid, deltas in plain.items() if T.STRENGTH_KEY in deltas])

    def test_a_month_moves_growth_and_only_body_gives_up_overall(self):
        for player in self.young[:3]:
            weights = T.overall_weights(self.active, player)
            expected = {trait: 0.3 for trait in weights}
            base = _player_base_inputs(self.active[MODEL_KEY], player["id"])
            for focus in T.FOCUSES:
                body = focus == "body"
                move = T.shift(T.focus_traits(focus, player), expected, weights, T.strength_per_point(base),
                               body=body, share=T.MOVED_SHARE[focus])
                worth = sum(max(0.0, weights.get(key, 0.0)) * value for key, value in move.items() if key != T.STRENGTH_KEY)
                if body:                                        # the body costs overall: the games count it
                    self.assertLess(worth, 0.0, f"{player['name']} {focus}")
                else:
                    self.assertAlmostEqual(worth, 0.0, places=6, msg=f"{player['name']} {focus}")
                self.assertEqual(T.STRENGTH_KEY in move, body)

    def test_body_builds_strength_without_outrunning_conditioning(self):
        for player in self.young[:3]:
            base = _player_base_inputs(self.active[MODEL_KEY], player["id"])
            step = {trait: 1.0 for trait in T.FOCUSES["body"]}
            plain = route_trait_deltas(base, step)
            more = route_trait_deltas(base, {**step, T.STRENGTH_KEY: T.strength_per_point(base)})
            self.assertEqual({k: v for k, v in more.items() if k != "P08"}, {k: v for k, v in plain.items() if k != "P08"})
            gain = more["P08"] - plain.get("P08", 0.0)
            self.assertTrue(0 < gain <= plain["P11"], (gain, plain))

    def test_a_guard_on_defense_or_body_does_not_work_on_rim_protection(self):
        guard = {"position": "SG"}
        self.assertNotIn("rim_deterrence", T.focus_traits("defense", guard))
        self.assertIn("rim_deterrence", T.focus_traits("defense", {"position": "C"}))

    def test_the_card_lists_slots_picks_and_locks(self):
        save = self.ready(65.0)
        first = self.young[0]["id"]
        card = T.card(self.active, save, self.team)
        self.assertEqual((card["slots"], card["rows"]), (2, []))
        self.assertTrue(all(row["pick"] in T.FOCUSES for row in card["candidates"] if row["player_id"] == first))
        self.assertTrue(T.player_line(self.active, save, self.team, first)["can_start"])
        T.set_focus(save, self.players, self.team, first, "defense")
        card = T.card(self.active, save, self.team)
        self.assertEqual([(row["player_id"], row["focus"]) for row in card["rows"]], [(first, "defense")])
        self.assertEqual(card["rows"][0]["locked_until"], "January 2027")
        self.assertNotIn(first, [row["player_id"] for row in card["candidates"]])
        line = T.player_line(self.active, save, self.team, first)
        self.assertEqual((line["focus"], line["can_start"]), ("defense", False))
        T.set_focus(save, self.players, self.team, self.young[1]["id"], "body")
        self.assertIsNone(T.player_line(self.active, save, self.team, self.young[2]["id"]))   # no free slot


if __name__ == "__main__":
    unittest.main()
