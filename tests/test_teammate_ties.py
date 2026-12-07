"""Roster icons: which teammates carry a tie mark, from the friction book only."""
import unittest

from nba_gm_data.teammates import ties_for_team


class TieTests(unittest.TestCase):
    def setUp(self):
        self.canonical = {"players": [{"id": pid, "name": name, "team_id": "t_me"}
                                      for pid, name in (("a", "Ann Ames"), ("b", "Bob Reid"), ("c", "Cal Cole"), ("x", "Xan Xu"))]}
        self.canonical["players"][3]["team_id"] = "t_ai"
        self.save = {"meta": {"user_team_id": "t_me"}, "roster_overrides": {"a": "t_me", "b": "t_me", "c": "t_me", "x": "t_ai"},
                     "player_people": {"friction": {}}}

    def row(self, key, **extra):
        self.save["player_people"]["friction"][key] = {"a": "a", "b": "b", "team_id": "t_me", "value": 20.0, "stage": "none", "source": "minutes", **extra}

    def test_live_friction_is_bad_blood_on_both_players(self):
        self.row("a|b", stage="feud")
        ties = ties_for_team(self.canonical, self.save, "t_me")
        self.assertEqual({k: [t["kind"] for t in v] for k, v in ties.items()}, {"a": ["bad"], "b": ["bad"]})
        self.assertIn("Feuding with Bob Reid over minutes", ties["a"][0]["text"])

    def test_cooled_feud_is_patched_up_and_quiet_friction_has_no_icon(self):
        self.row("a|b", made_up="2026-12-01")
        self.row("a|c", value=14.0)
        ties = ties_for_team(self.canonical, self.save, "t_me")
        self.assertEqual(ties["a"][0]["kind"], "good")
        self.assertNotIn("c", ties)

    def test_other_teams_and_traded_players_show_nothing(self):
        self.row("a|b", stage="tension")
        self.assertEqual(ties_for_team(self.canonical, self.save, "t_ai"), {})
        self.save["roster_overrides"]["b"] = "t_ai"
        self.assertEqual(ties_for_team(self.canonical, self.save, "t_me"), {})

    def test_off_when_players_do_not_speak_up(self):
        self.row("a|b", stage="feud")
        self.save["game_settings"] = {"players_speak_up": False}
        self.assertEqual(ties_for_team(self.canonical, self.save, "t_me"), {})


if __name__ == "__main__":
    unittest.main()
