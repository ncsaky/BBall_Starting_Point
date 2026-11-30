"""PLAYERS-AS-PEOPLE slice 1: personality, the role a player expects, and the AI trade-pressure list clearing."""
from collections import Counter
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class PersonalityTests(unittest.TestCase):
    def test_hand_set_entries_carry_traits_and_a_public_line(self):
        from nba_gm_data.player_people import EGOS, VOICES, hand_set_personalities, personality
        rows = hand_set_personalities()
        self.assertGreaterEqual(len(rows), 80)
        for player_id, row in rows.items():
            self.assertIn(row["voice"], VOICES, row["name"])
            self.assertIn(row["ego"], EGOS, row["name"])
            self.assertLessEqual(len(row.get("reputation") or ""), 60, row["name"])
            if row["ego"] != "ordinary" or row["voice"] == "outspoken":
                self.assertTrue(row.get("sources"), f"{row['name']}: a non-default call needs a source")
        harden = next(pid for pid, row in rows.items() if row["name"] == "James Harden")
        read = personality(harden)
        self.assertEqual((read["ego"], read["hand_set"]), ("difficult", True))
        self.assertTrue(read["reputation"])

    def test_made_up_traits_are_fixed_and_follow_the_shares(self):
        from nba_gm_data.player_people import personality
        self.assertEqual(personality("made_up_player_1"), personality("made_up_player_1"))
        reads = [personality(f"made_up_player_{i}") for i in range(4000)]
        self.assertFalse(any(r["hand_set"] or r["reputation"] for r in reads))
        egos = Counter(r["ego"] for r in reads)
        voices = Counter(r["voice"] for r in reads)
        self.assertAlmostEqual(egos["difficult"] / 4000, 0.10, delta=0.02)
        self.assertAlmostEqual(voices["outspoken"] / 4000, 0.15, delta=0.02)


class ExpectedRoleTests(unittest.TestCase):
    def test_slot_minutes(self):
        from nba_gm_data.player_people import slot_minutes
        self.assertEqual(slot_minutes(0), 34.0)
        self.assertEqual(slot_minutes(30), 32.0)
        self.assertEqual(slot_minutes(15), 33.0)
        self.assertEqual(slot_minutes(30, centre=True), 16.0)
        self.assertEqual(slot_minutes(1000), 0.0)

    def test_role_target_reads_the_gap_not_the_minutes(self):
        from nba_gm_data.player_people import role_target
        self.assertEqual(role_target(10, 10), 58.0)                 # a tenth man at 10 minutes is fine
        self.assertEqual(role_target(10, 30), 26.0)                 # a starter at 10 minutes is not
        self.assertEqual(role_target(22, 30), 42.0)
        self.assertEqual(role_target(34, 30), 62.0)
        self.assertEqual(role_target(48, 10), 66.0)

    def test_one_game_moves_a_few_percent_of_the_way(self):
        from nba_gm_data.player_people import game_role_update
        save = {"player_people": {"expected_minutes": {"p1": 30.0}}}
        morale = {"role_satisfaction": 58.0}
        change = game_role_update(save, morale, "p1", 14.0)        # target 26
        self.assertAlmostEqual(change, -1.92, places=2)
        self.assertEqual(game_role_update(save, {"role_satisfaction": 50.0}, "new_signing", 20.0), 0.0)

    def test_new_save_judges_role_against_level(self):
        from nba_gm_data.player_people import expected_minutes, role_target
        from nba_gm_data.save import create_league_save, display_minutes_projection, load_save
        from nba_gm_data.storage import JSON_FILENAME, load_universe_json
        canonical = load_universe_json(ROOT / "data" / "canonical" / JSON_FILENAME)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "people.json"
            create_league_save(ROOT, canonical, "MIN", path, seed=5)
            save = load_save(path)
        book = save["player_people"]
        self.assertEqual(book["expected_month"], save["state"]["current_date"][:7])
        rostered = [p for p in canonical["players"] if p.get("team_id")]
        self.assertEqual(len(book["expected_minutes"]), len(rostered))
        self.assertEqual(max(book["expected_minutes"].values()), 34.0)
        for player in rostered[:60]:
            expected = expected_minutes(save, player["id"])
            role = save["player_morale"][player["id"]]["role_satisfaction"]
            target = role_target(display_minutes_projection(player), expected)
            self.assertLessEqual(abs(role - target), 2.76, player["name"])   # the target plus the save's small jitter


class TradePressureTests(unittest.TestCase):
    def setUp(self):
        self.canonical = {"players": [
            {"id": "a", "name": "A Player", "team_id": "t1"},
            {"id": "b", "name": "B Player", "team_id": "t1"},
            {"id": "c", "name": "C Player", "team_id": "t2"},
            {"id": "lbj", "name": "LeBron James", "team_id": "t2"},
        ]}
        self.save = {"ai_trade_pressure_player_ids": ["a", "b", "c", "lbj"], "contract_overrides": {}}

    def test_names_come_off_when_the_reason_has_passed(self):
        from nba_gm_data.player_people import prune_trade_pressure
        removed = prune_trade_pressure(self.canonical, self.save, "2026-11-01")
        self.assertEqual(removed, ["lbj"])
        self.assertEqual(self.save["ai_trade_pressure_player_ids"], ["a", "b", "c"])
        self.assertEqual(prune_trade_pressure(self.canonical, self.save, "2026-11-02"), [])
        self.save["roster_overrides"] = {"a": "t2"}                               # traded
        self.save["contract_overrides"]["b"] = {"annual_salary": 30_000_000, "years": 4, "signed_season": "2027-28"}
        self.save["free_agent_player_ids"] = ["c"]                                # no team
        removed = prune_trade_pressure(self.canonical, self.save, "2026-11-03")
        self.assertEqual(sorted(removed), ["a", "b", "c"])
        self.assertEqual(self.save["ai_trade_pressure_player_ids"], [])
        self.assertEqual(self.save["player_people"]["pressure"], {})

    def test_an_unchanged_player_stays(self):
        from nba_gm_data.player_people import prune_trade_pressure
        self.save["ai_trade_pressure_player_ids"] = ["a"]
        prune_trade_pressure(self.canonical, self.save, "2026-11-01")
        self.save["roster_overrides"] = {"b": "t2"}
        self.assertEqual(prune_trade_pressure(self.canonical, self.save, "2026-12-01"), [])
        self.assertEqual(self.save["ai_trade_pressure_player_ids"], ["a"])


if __name__ == "__main__":
    unittest.main()
