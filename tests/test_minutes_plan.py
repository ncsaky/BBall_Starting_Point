"""The GM's minutes plan (UI notes Dec 11): the minutes he sets are each player's minutes with everyone available. A
player who is out keeps his; tonight the coach spreads them over the others; minutes nobody was given go to the players
he gave minutes to, in proportion; a player the coach shut down for the season can be brought back."""
import json
import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import app_actions as aa
from nba_gm_data import health
from nba_gm_data import save as sv

POSITIONS = [("PG", 75), ("SG", 77), ("SF", 79), ("PF", 81), ("C", 84), ("PG", 74), ("SF", 79), ("C", 83), ("SG", 77), ("PF", 81)]


def roster(count=10, team="was"):
    return [{"id": f"p{i}", "name": f"P{i}", "team_id": team, "position": pos, "height_inches": h}
            for i, (pos, h) in enumerate(POSITIONS[:count])]


def injured(pid):
    return {"player_id": pid, "availability_status": "out", "current_injury_id": "x", "days_left": 9}


class SpreadMinutesTests(unittest.TestCase):
    def test_shared_in_proportion_and_never_past_48(self):
        self.assertEqual(sv.spread_minutes({"a": 30, "b": 10, "c": 0}, ["a", "b"], 8), {"a": 36, "b": 12, "c": 0})
        self.assertEqual(sv.spread_minutes({"a": 46, "b": 10}, ["a", "b"], 10), {"a": 48, "b": 18})

    def test_leftover_minutes_go_to_players_with_minutes(self):
        # A player the GM gave 20 minutes to has been traded: his 20 go to the others the GM gave minutes to, in
        # proportion, not one at a time to everyone (bench players at 0 stay at 0).
        players = roster()
        override = {"p0": 36, "p1": 34, "p2": 32, "p3": 30, "p4": 30, "p5": 20, "p6": 18, "p7": 10, "p8": 0, "p9": 0}
        with patch.object(sv, "player_attribute_summary", lambda canonical, pid: {"overall": 55.0}):
            result = sv.user_rotation_override_projection(players, {}, override, canonical={"players": players}, save={},
                                                          team_id="was")
        self.assertEqual(sum(result.values()), 240.0)
        self.assertEqual((result["p8"], result["p9"]), (0.0, 0.0))
        for pid, target in override.items():
            if target:
                self.assertGreater(result[pid], target)
        self.assertGreater(result["p0"] - override["p0"], result["p7"] - override["p7"])


class OutReasonTests(unittest.TestCase):
    def test_reasons(self):
        self.assertIsNone(sv.rotation_out_reason({"player_id": "p", "availability_status": "active"}))
        self.assertEqual(sv.rotation_out_reason(injured("p")), "injury")
        self.assertEqual(sv.rotation_out_reason({"player_id": "p", "rest_shutdown": {"team_id": "t"}}), "shutdown")
        self.assertEqual(sv.rotation_out_reason({"player_id": "p", "user_rest": {"games_left": 2}}), "gm_rest")
        tonight = {"player_id": "p", "rest_game_id": "g", "rest_date": "2028-03-08"}
        self.assertEqual(sv.rotation_out_reason(tonight, "2028-03-08"), "rest")
        self.assertIsNone(sv.rotation_out_reason(tonight, "2028-03-09"), "last night's rest is over")

    def test_a_shut_down_player_is_marked_on_his_health(self):
        label = sv.player_health_label({"player_id": "p", "availability_status": "active",
                                        "rest_shutdown": {"team_id": "t", "since": "2028-03-01"}}, "2028-03-08")
        self.assertEqual(label["status"], "ok")
        self.assertEqual(label["shutdown"], {"since": "2028-03-01"})
        lifted = sv.player_health_label({"player_id": "p", "availability_status": "active",
                                         "shutdown_lifted": {"team_id": "t", "date": "2028-03-08"}}, "2028-03-08")
        self.assertTrue(lifted["shutdown_lifted"])
        self.assertNotIn("shutdown", lifted)


class LiftedShutdownTests(unittest.TestCase):
    def test_coach_only_rests_him_on_ordinary_nights(self):
        assessment = {"chance": 0.02 + 0.98 * 0.10, "shutdown_chance": 0.02, "kind": "rest", "reason": "back-to-back"}
        lifted = {"shutdown_lifted": {"team_id": "t", "date": "2028-03-08"}}
        after = health.without_lifted_shutdown(assessment, lifted, "t")
        self.assertEqual(after["shutdown_chance"], 0.0)
        self.assertAlmostEqual(after["chance"], 0.10)
        self.assertEqual(after["reason"], "back-to-back")
        self.assertIs(health.without_lifted_shutdown(assessment, lifted, "other"), assessment, "after a trade")
        self.assertIs(health.without_lifted_shutdown(assessment, {}, "t"), assessment)
        only = {"chance": 0.02, "shutdown_chance": 0.02, "kind": "shutdown", "reason": health.SHUTDOWN_REASON}
        self.assertIsNone(health.rest_decision(health.without_lifted_shutdown(only, lifted, "t"), 0.0))
        self.assertEqual(health.rest_decision(only, 0.0)[0], "shutdown")


class SetMinutesTests(unittest.TestCase):
    """set_rotation_minutes saves the plan the GM sent: an injured player keeps his minutes and stays his."""

    def act(self, save, players, minutes, locked, **extra):
        active = {"players": players, "teams": [{"id": "was", "abbrev": "WAS"}], "traits": []}
        with ExitStack() as stack:
            for name, value in (("load_save", save), ("ensure_league_save_defaults", save), ("canonical_with_save", active),
                                ("resolve_team", {"id": "was", "abbrev": "WAS"}), ("team_dashboard", {})):
                stack.enter_context(patch(f"nba_gm_data.app_actions.{name}", return_value=value))
            stack.enter_context(patch.object(sv, "player_attribute_summary", lambda canonical, pid: {"overall": 55.0}))
            stack.enter_context(patch("nba_gm_data.app_actions.write_save"))
            return aa.set_rotation_minutes_action(Path("."), {}, Path("unused.json"),
                                                  {"team": "WAS", "minutes": minutes, "locked_player_ids": locked, **extra})

    def test_an_injured_player_keeps_his_minutes(self):
        players = roster()
        save = {"meta": {"user_team_id": "was"}, "health_states": [injured("p4")]}
        minutes = {"p0": 36, "p1": 34, "p2": 32, "p3": 30, "p4": 30, "p5": 22, "p6": 20, "p7": 16, "p8": 12, "p9": 8}
        result = self.act(save, players, minutes, list(minutes))
        self.assertEqual(result["status"], "updated")
        self.assertEqual(save["rotation_overrides"]["was"], minutes, "saved as sent: p4's 30 wait for his return")
        self.assertIn("p4", save["rotation_locked_player_ids"]["was"])
        tonight = sv.team_rotation_projection({"players": players}, save, "was", integer=True)
        self.assertEqual((tonight["p4"], sum(tonight.values())), (0.0, 240.0))
        save["health_states"] = []
        with patch.object(sv, "player_attribute_summary", lambda canonical, pid: {"overall": 55.0}):
            back = sv.team_rotation_projection({"players": players}, save, "was", integer=True)
        self.assertEqual(back, {pid: float(value) for pid, value in minutes.items()}, "back to his minutes")

    def test_the_total_counts_players_who_are_out(self):
        save = {"meta": {"user_team_id": "was"}, "health_states": [injured("p4")]}
        minutes = {"p0": 36, "p1": 34, "p2": 32, "p3": 30, "p5": 22, "p6": 20, "p7": 16, "p8": 12, "p9": 8}   # 210
        result = self.act(save, roster(), {**minutes, "p4": 0}, list(minutes))
        self.assertEqual(result["status"], "blocked")
        self.assertEqual(result["total_minutes"], 210)

    def test_an_injured_starter_keeps_his_place_in_the_five(self):
        players = roster()
        five = {"1": "p0", "2": "p1", "3": "p2", "4": "p3", "5": "p4"}
        save = {"meta": {"user_team_id": "was"}, "health_states": [injured("p4")],
                "starting_lineups": {"was": {"slots": dict(five), "source": "user"}},
                "rotation_overrides": {"was": {"p0": 36, "p1": 34, "p2": 32, "p3": 30, "p4": 30, "p5": 22, "p6": 20,
                                               "p7": 16, "p8": 12, "p9": 8}}}
        self.assertEqual(aa.full_strength_five({"players": players}, save, "was", {}, set()), five)
        minutes = dict(save["rotation_overrides"]["was"], p9=10, p8=10)   # nothing that moves a starter
        self.act(save, players, minutes, list(minutes), update_starters=True)
        self.assertEqual(save["starting_lineups"]["was"]["slots"], five, "his fill-in is not saved as a starter")


class BringBackTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "s.json"
        self.canonical = {"teams": [{"id": "team_was", "abbrev": "WAS"}],
                          "players": [{"id": "tre", "name": "Tre", "team_id": "team_was"}]}
        self.path.write_text(json.dumps({
            "meta": {"user_team_id": "team_was"}, "state": {"current_date": "2028-03-08", "phase": "regular_season"},
            "health_states": [{"player_id": "tre", "availability_status": "active", "current_injury_id": None,
                               "rest_shutdown": {"team_id": "team_was", "since": "2028-03-01", "reason": "x"},
                               "rest_game_id": "g", "rest_date": "2028-03-07"}]}))
        for name, value in (("load_save", lambda p: json.loads(Path(p).read_text())),
                            ("ensure_league_save_defaults", lambda s, c: s),
                            ("canonical_with_save", lambda c, s: c),
                            ("write_save", lambda p, s, **_: Path(p).write_text(json.dumps(s))),
                            ("team_dashboard", lambda *a, **k: {"team": "WAS"})):
            patcher = patch.object(aa, name, side_effect=value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def stored(self):
        return json.loads(self.path.read_text())["health_states"][0]

    def test_bring_back_and_hand_back(self):
        result = aa.set_rest_override_action(Path("."), self.canonical, self.path, {"player_id": "tre", "keep_playing": True})
        self.assertEqual(result["status"], "updated")
        state = self.stored()
        for key in ("rest_shutdown", "rest_game_id", "rest_date"):
            self.assertNotIn(key, state)
        self.assertEqual(state["shutdown_lifted"], {"team_id": "team_was", "date": "2028-03-08"})
        self.assertFalse(sv.player_unavailable_for_rotation(state))
        aa.set_rest_override_action(Path("."), self.canonical, self.path, {"player_id": "tre", "keep_playing": False})
        self.assertNotIn("shutdown_lifted", self.stored())


if __name__ == "__main__":
    unittest.main()
