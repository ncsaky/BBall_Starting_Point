"""Computer coaches keep a starting five for the season, some with a sixth man (BENCH-SCORING)."""
import unittest
from unittest import mock

from nba_gm_data import coach_lineups, save as save_module, sim


def player(pid, position, height, team="team_ai"):
    return {"id": pid, "name": pid, "position": position, "height_inches": height, "team_id": team}


# id: (position, height, planned minutes, overall, creation)
ROSTER = {
    "star": ("SF", 79, 36, 75, 70), "big": ("C", 84, 33, 68, 40), "guard": ("PG", 75, 32, 65, 65),
    "wing": ("SG", 77, 28, 55, 40), "scorer": ("SG", 76, 27, 57, 66), "forward": ("PF", 81, 26, 56, 45),
    "stopper": ("SG", 78, 24, 55, 30), "backup": ("PG", 74, 18, 52, 50), "deep": ("C", 85, 6, 60, 30),
}


class CoachLineupTests(unittest.TestCase):
    def setUp(self):
        self.canonical = {"teams": [{"id": "team_ai"}, {"id": "team_me"}],
                          "players": [player(pid, row[0], row[1]) for pid, row in ROSTER.items()]}
        self.save = {"meta": {"user_team_id": "team_me", "seed": 1, "season": "2026-27"},
                     "state": {"current_date": "2026-10-20"}, "health_states": [], "starting_lineups": {}}

        def projection(canonical, save, team_id, integer=False, **kwargs):
            out = {s["player_id"] for s in save.get("health_states", [])}
            return {p["id"]: 0.0 if p["id"] in out else float(ROSTER.get(p["id"], (0, 0, 34))[2])
                    for p in canonical["players"] if p["team_id"] == team_id}

        def attributes(canonical, pid):
            row = ROSTER.get(pid, ("PG", 75, 34, 66, 60))
            return {"overall": float(row[3]), "creation": float(row[4]), "passing": 50.0}

        for name, fake in (("team_rotation_projection", projection), ("player_attribute_summary", attributes)):
            patcher = mock.patch.object(save_module, name, fake)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = mock.patch.object(coach_lineups, "SIXTH_MAN_SHARE", 1.0)
        patcher.start()
        self.addCleanup(patcher.stop)

    def entry(self):
        coach_lineups.refresh_coach_lineups(self.canonical, self.save)
        return self.save["starting_lineups"]["team_ai"]

    def shown(self):
        return set(save_module.starting_lineup_slots(self.canonical, self.save, "team_ai").values())

    def test_the_scorer_leads_the_bench_and_the_stars_start(self):
        entry = self.entry()
        self.assertEqual(entry["sixth"], "scorer")
        five = set(entry["slots"].values())
        self.assertEqual(len(five), 5)
        self.assertTrue({"star", "big", "guard"} <= five)
        self.assertNotIn("scorer", five)
        self.assertNotIn("deep", five)

    def test_a_coach_without_a_sixth_man_keeps_none(self):
        with mock.patch.object(coach_lineups, "SIXTH_MAN_SHARE", 0.0):
            self.assertIsNone(self.entry()["sixth"])

    def test_an_injured_starters_fill_in_is_for_the_night_only(self):
        entry = dict(self.entry())
        self.save["health_states"] = [{"player_id": "guard", "availability_status": "out"}]
        tonight = self.shown()
        self.assertNotIn("guard", tonight)
        self.assertNotIn("scorer", tonight)
        self.assertEqual(len(tonight), 5)
        self.assertEqual(self.save["starting_lineups"]["team_ai"]["slots"], entry["slots"])
        self.save["health_states"] = []
        self.assertEqual(self.shown(), set(entry["slots"].values()))

    def test_the_five_holds_until_a_starter_leaves_or_a_better_man_arrives(self):
        five = dict(self.entry()["slots"])
        self.save["state"]["current_date"] = "2027-01-02"
        self.assertEqual(self.entry()["slots"], five)
        self.canonical["players"].append(player("newcomer", "PG", 75))
        self.assertIn("newcomer", self.entry()["slots"].values())
        next(p for p in self.canonical["players"] if p["id"] == "big")["team_id"] = "team_me"
        self.assertNotIn("big", self.entry()["slots"].values())

    def test_the_gms_own_team_is_left_alone(self):
        # The coach never picks the GM's five; before the games the GM's automatic five is kept (TONIGHT-FIVE), so
        # the games start the five his page shows.
        self.save["meta"]["user_team_id"] = "team_ai"
        coach_lineups.refresh_coach_lineups(self.canonical, self.save)
        self.assertEqual(self.save["starting_lineups"]["team_ai"]["source"], "auto")
        self.shown()
        self.assertEqual(self.save["starting_lineups"]["team_ai"]["source"], "auto")

    def test_a_gm_taking_over_drops_the_coachs_pick(self):
        self.entry()
        self.save["meta"]["user_team_id"] = "team_ai"
        coach_lineups.refresh_coach_lineups(self.canonical, self.save)
        self.assertNotEqual(self.save["starting_lineups"]["team_ai"]["source"], "coach")
        self.assertNotIn("sixth", self.save["starting_lineups"]["team_ai"])

    def test_the_sixth_man_stays_on_the_bench_when_a_spot_opens(self):
        pool = [{"player": {"id": pid}, "minutes": minutes}
                for pid, minutes in (("a", 34), ("b", 32), ("c", 30), ("d", 28), ("six", 27), ("f", 20))]
        lineup = ["a", "b", "c", "d", "injured"]
        self.assertIn("six", sim.game_starters(pool, lineup, "sandbox-sim"))
        self.assertEqual(sim.game_starters(pool, lineup, "sandbox-sim", {"six"}), {"a", "b", "c", "d", "f"})


if __name__ == "__main__":
    unittest.main()
