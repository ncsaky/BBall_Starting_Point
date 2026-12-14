"""Tonight's starting five when starters are out (TONIGHT-FIVE, docs/agents/tasks/pass1-1213-B.md).

Washington playtest, Dec 13: with the point guard out, the GM's healthy starters kept their slots and the open point
guard slot went to whichever player was left over from the automatic five, a centre (Kel'el Ware). The five is now
solved as a whole, the saved five is kept for the player's return, and the games start the five the pages show.
"""
import unittest
from unittest import mock

from nba_gm_data import coach_lineups, save as save_module, sim

# id: (position, height in inches, minutes tonight, overall, creation, passing)
ROSTER = {
    "pg": ("PG", 75, 30, 64, 70, 70),          # the starting point guard (out in most tests)
    "guard2": ("SG", 76, 28, 63, 55, 50),
    "tallguard": ("PG", 80, 26, 60, 60, 58),
    "forward": ("SF", 80, 30, 66, 52, 50),
    "center": ("C", 84, 30, 64, 35, 40),
    "ware": ("C", 84, 27, 67, 30, 38),          # a centre who plays big minutes off the bench
    "backup": ("PG", 74, 20, 57, 60, 62),
    "wing": ("SF", 79, 22, 60, 45, 45),
    "big": ("PF", 82, 14, 55, 35, 35),
    "deep": ("SG", 77, 0, 45, 40, 40),           # out of the rotation
}
TEAM = "team_me"
GMS_FIVE = {"1": "pg", "2": "guard2", "3": "tallguard", "4": "forward", "5": "center"}


def player(pid, row, team=TEAM):
    return {"id": pid, "name": pid, "position": row[0], "height_inches": row[1], "team_id": team}


def out(*ids):
    return [{"player_id": pid, "availability_status": "out", "current_injury_id": f"inj_{pid}"} for pid in ids]


class Fixture(unittest.TestCase):
    def setUp(self):
        self.roster = dict(ROSTER)
        self.canonical = {"teams": [{"id": TEAM}, {"id": "team_ai"}],
                          "players": [player(pid, row) for pid, row in self.roster.items()]}
        self.save = {"meta": {"user_team_id": TEAM, "seed": 1, "season": "2029-30"},
                     "state": {"current_date": "2029-11-22"}, "health_states": [],
                     "starting_lineups": {TEAM: {"slots": dict(GMS_FIVE), "source": "user"}}}

        def projection(canonical, save, team_id, integer=False, **kwargs):
            gone = {s["player_id"] for s in save.get("health_states", [])}
            return {p["id"]: 0.0 if p["id"] in gone else float(self.roster.get(p["id"], ("", 0, 10))[2])
                    for p in canonical["players"] if p["team_id"] == team_id}

        def plans(canonical, save, team_id):
            full = {p["id"]: float(self.roster.get(p["id"], ("", 0, 10))[2])
                    for p in canonical["players"] if p["team_id"] == team_id}
            return full, dict(full)

        def attributes(canonical, pid):
            row = self.roster.get(pid, ("SG", 77, 10, 50, 50, 50))
            return {"overall": float(row[3]), "creation": float(row[4]), "passing": float(row[5])}

        for name, fake in (("team_rotation_projection", projection), ("rotation_plans", plans),
                           ("player_attribute_summary", attributes)):
            patcher = mock.patch.object(save_module, name, fake)
            patcher.start()
            self.addCleanup(patcher.stop)

    def tonight(self, persist=True):
        return save_module.starting_lineup_slots(self.canonical, self.save, TEAM, persist=persist)

    def assert_sound(self, five, size=5):
        self.assertEqual(len(five), size)
        self.assertEqual(len(set(five.values())), size, "a player twice in the five")
        for slot, pid in five.items():
            row = self.roster[pid]
            tokens = save_module.player_position_tokens({"position": row[0]})
            self.assertFalse(save_module.starting_slot_hard_violation(slot, row[1], tokens), f"{pid} at slot {slot}")



class TonightFiveTests(Fixture):
    # ---- the reported case
    def test_a_centre_never_fills_in_at_point_guard(self):
        """Codex's reproduction: the stored five is injured point guard, second guard, tall guard, forward, other
        centre; the automatic five with him out is tall guard, second guard, forward, other centre, Ware."""
        self.save["health_states"] = out("pg")
        codex_auto = {"1": "tallguard", "2": "guard2", "3": "forward", "4": "center", "5": "ware"}
        with mock.patch.object(save_module, "auto_starting_five", return_value=codex_auto):
            five = self.tonight()
        self.assert_sound(five)
        self.assertNotEqual(five["1"], "ware")
        self.assertIn(self.roster[five["1"]][0], {"PG", "SG"})
        self.assertTrue({"guard2", "tallguard", "forward", "center"} <= set(five.values()), "a healthy starter benched")
        self.assertEqual(self.save["starting_lineups"][TEAM]["slots"], GMS_FIVE, "the GM's five was rewritten")

    def test_one_starter_out_means_one_new_starter(self):
        self.save["health_states"] = out("pg")
        five = self.tonight()
        self.assert_sound(five)
        self.assertEqual(len(set(five.values()) - set(GMS_FIVE.values())), 1)

    def test_a_like_for_like_reserve_slots_straight_in(self):
        """A backup point guard the coach plays as much as the bench centre takes the point; nobody else moves."""
        self.roster["backup"] = ("PG", 74, 27, 62, 60, 62)
        self.save["health_states"] = out("pg")
        self.assertEqual(self.tonight(), {**GMS_FIVE, "1": "backup"})

    def test_with_no_point_guard_left_the_best_handler_runs_the_point(self):
        self.save["health_states"] = out("pg", "backup", "tallguard")
        five = self.tonight()
        self.assert_sound(five)
        self.assertNotIn(self.roster[five["1"]][0], {"C", "PF"})
        handlers = [pid for pid in five.values() if self.roster[pid][0] in {"SG", "SF"}]
        self.assertIn(five["1"], handlers)

    def test_several_starters_out_no_duplicates_and_the_rest_keep_their_places(self):
        self.save["health_states"] = out("pg", "center", "forward")
        five = self.tonight()
        self.assert_sound(five)
        self.assertTrue({"guard2", "tallguard"} <= set(five.values()))
        self.assertEqual(len(set(five.values()) - set(GMS_FIVE.values())), 3)

    def test_a_player_out_of_the_rotation_does_not_start(self):
        self.save["health_states"] = out("pg", "guard2", "tallguard")
        self.assertNotIn("deep", self.tonight().values())

    def test_the_gms_five_comes_back_when_the_starter_returns(self):
        self.save["health_states"] = out("pg")
        self.assertNotIn("pg", self.tonight().values())
        self.save["health_states"] = []
        with mock.patch.object(save_module, "auto_starting_five", side_effect=AssertionError("no search needed")):
            self.assertEqual(self.tonight(), GMS_FIVE)

    def test_the_page_is_told_whom_each_stand_in_replaces(self):
        """Home > Your team says "in for ..." on a stand-in's tile (save.starting_five_rows "in_for")."""
        self.save["health_states"] = out("pg", "center")
        rows = save_module.starting_five_rows(self.canonical, self.save, TEAM)
        replaced = {row["in_for"]: row["player_id"] for row in rows if "in_for" in row}
        self.assertEqual(set(replaced), {"pg", "center"})
        self.assertTrue(all(pid not in GMS_FIVE.values() for pid in replaced.values()))
        self.save["health_states"] = []
        self.assertFalse(any("in_for" in row for row in save_module.starting_five_rows(self.canonical, self.save, TEAM)))

    def test_a_traded_starters_fill_in_is_not_labelled_in_for_the_injured_one(self):
        """Pass 1 review: a traded starter's permanent replacement and an injury on the same night paired the wrong
        names. Only a starter still on the team is waited for, and each stand-in is paired with his own slot first."""
        next(p for p in self.canonical["players"] if p["id"] == "forward")["team_id"] = "team_ai"
        self.save["starting_lineups"][TEAM] = {"slots": dict(GMS_FIVE), "source": "user"}
        self.save["health_states"] = out("center")
        rows = save_module.starting_five_rows(self.canonical, self.save, TEAM, persist=False)
        labelled = {row["player_id"]: row["in_for"] for row in rows if "in_for" in row}
        self.assertEqual(list(labelled.values()), ["center"], "only the injured starter is waited for")
        stand_in = next(pid for pid, starter in labelled.items())
        slot_of = {row["player_id"]: str(row["slot"]) for row in rows}
        self.assertEqual(slot_of[stand_in], "5", "the centre's stand-in is the one in the centre's slot")

    def test_one_night_of_rest_does_not_touch_the_saved_five(self):
        self.save["health_states"] = [{"player_id": "forward", "user_rest": {"games_left": 1, "games": 1}}]
        five = self.tonight()
        self.assertNotIn("forward", five.values())
        self.assertEqual(self.save["starting_lineups"][TEAM], {"slots": GMS_FIVE, "source": "user"})

    def test_last_nights_coach_rest_is_over_the_morning_after(self):
        """Pass 1 review: the rest note stays until the next day is simulated; the five shown the morning after must
        not keep a stand-in "in for" a player the page calls healthy."""
        # Tonight's rest, game not yet played: he sits.
        self.save["health_states"] = [{"player_id": "forward", "rest_game_id": "g2", "rest_date": "2029-11-22"}]
        self.assertIn("forward", save_module.unavailable_player_ids_for_starting_five(self.save))
        self.assertNotIn("forward", self.tonight().values(), "rested tonight: not in tonight's five")
        # The same rest once tonight's game is played (the note stays until the next day's pass): over.
        self.save["schedule_state"] = {"simulated_game_ids": ["g2"]}
        self.assertNotIn("forward", save_module.unavailable_player_ids_for_starting_five(self.save))
        self.assertIn("forward", self.tonight(persist=False).values())
        # An older rest is over too.
        self.save["schedule_state"] = {"simulated_game_ids": []}
        self.save["health_states"] = [{"player_id": "forward", "rest_game_id": "g1", "rest_date": "2029-11-21"}]
        self.assertNotIn("forward", save_module.unavailable_player_ids_for_starting_five(self.save))

    def test_the_automatic_five_is_saved_at_full_strength(self):
        """No five of the GM's own: a fill-in used to be saved as a starter, so the injured starter never got his
        place back."""
        self.save["starting_lineups"] = {}
        full = self.tonight()
        self.assertEqual(self.save["starting_lineups"][TEAM]["source"], "auto")
        starter = full["1"]
        self.save["health_states"] = out(starter)
        tonight = self.tonight()
        self.assertNotIn(starter, tonight.values())
        self.assert_sound(tonight)
        self.assertEqual(self.save["starting_lineups"][TEAM]["slots"], full)
        self.save["health_states"] = []
        self.assertEqual(self.tonight(), full)

    def test_a_short_bench(self):
        self.save["health_states"] = out("pg", "backup", "wing", "big", "ware", "deep")
        five = self.tonight()
        self.assertEqual(set(five.values()), {"guard2", "tallguard", "forward", "center"})
        self.save["health_states"] = out("pg", "backup", "wing", "big", "ware")
        self.assertEqual(len(set(self.tonight().values())), 5)

    def test_a_traded_starters_place_is_filled_for_full_strength(self):
        next(p for p in self.canonical["players"] if p["id"] == "forward")["team_id"] = "team_ai"
        five = self.tonight()
        self.assert_sound(five)
        self.assertNotIn("forward", five.values())

    # ---- the games start the five the page shows
    def test_the_sim_starts_tonights_five(self):
        self.save["health_states"] = out("pg")
        coach_lineups.refresh_coach_lineups(self.canonical, self.save)
        entry = self.save["starting_lineups"][TEAM]
        self.assertEqual(entry["slots"], GMS_FIVE)
        shown = self.tonight()
        lineup = save_module.saved_starting_lineups(self.save)[TEAM]
        self.assertEqual(lineup, [shown[slot] for slot in sorted(shown)])
        pool = [{"player": {"id": pid}, "minutes": row[2]} for pid, row in self.roster.items() if pid != "pg"]
        self.assertEqual(sim.game_starters(pool, lineup, "sandbox-sim"), set(shown.values()))
        self.save["health_states"] = []
        coach_lineups.refresh_coach_lineups(self.canonical, self.save)
        self.assertNotIn("tonight", self.save["starting_lineups"][TEAM])
        self.assertEqual(save_module.saved_starting_lineups(self.save)[TEAM], [GMS_FIVE[s] for s in sorted(GMS_FIVE)])


class ComputerTonightFiveTests(Fixture):
    """A computer coach's fill-in fits the positions too, and his sixth man stays on the bench."""

    def setUp(self):
        super().setUp()
        for p in self.canonical["players"]:
            p["team_id"] = "team_ai"
        self.save["starting_lineups"] = {"team_ai": {"slots": dict(GMS_FIVE), "source": "coach", "season": "2029-30",
                                                     "month": "2029-11", "roster": sorted(self.roster), "sixth": "ware"}}

    def test_the_backup_point_guard_fills_in_not_the_sixth_man(self):
        self.save["health_states"] = out("pg")
        entry = self.save["starting_lineups"]["team_ai"]
        five = coach_lineups.tonight_five(self.canonical, self.save, "team_ai", entry, {"pg"})
        self.assertNotIn("ware", five.values())
        self.assertNotIn(self.roster[five["1"]][0], {"C", "PF"})
        self.assertEqual(len(set(five.values())), 5)

    def test_the_sim_and_the_page_agree(self):
        self.save["health_states"] = out("pg", "center")
        coach_lineups.refresh_coach_lineups(self.canonical, self.save)
        entry = self.save["starting_lineups"]["team_ai"]
        self.assertEqual(entry["slots"], GMS_FIVE)
        shown = save_module.starting_lineup_slots(self.canonical, self.save, "team_ai")
        self.assertEqual(save_module.saved_starting_lineups(self.save)["team_ai"], [shown[s] for s in sorted(shown)])
        self.assertEqual(len(set(shown.values())), 5)


if __name__ == "__main__":
    unittest.main()
