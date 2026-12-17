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


class MoodLadderTests(unittest.TestCase):
    """Slice 2: the monthly ladder on a small made-up league (personalities fixed by a patch)."""

    def setUp(self):
        from unittest import mock
        import nba_gm_data.player_people as pp
        self.pp = pp
        self.people = {"star": ("ordinary", "ordinary"), "bench": ("ordinary", "ordinary"),
                       "hot": ("ordinary", "difficult"), "ai": ("ordinary", "ordinary"),
                       "two": ("outspoken", "ordinary"), "three": ("outspoken", "ordinary")}
        patcher = mock.patch.object(pp, "personality", lambda pid: {
            "voice": self.people[pid][0], "ego": self.people[pid][1], "hand_set": False, "reputation": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.canonical = {"teams": [{"id": "t_me", "city": "Cleveland"}, {"id": "t_ai", "city": "Denver"}],
                          "players": [{"id": pid, "name": pid.title(), "team_id": "t_ai" if pid == "ai" else "t_me",
                                       "age": 27} for pid in self.people]}
        self.save = {"meta": {"user_team_id": "t_me"}, "news_items": [], "inbox_items": [],
                     "player_people": {"expected_minutes": {pid: (8.0 if pid == "bench" else 32.0) for pid in self.people}},
                     "player_morale": {pid: {"overall": 56.0, "role_satisfaction": 58.0, "team_confidence": 58.0,
                                             "contract_satisfaction": 58.0} for pid in self.people}}

    def month(self, day):
        return self.pp.monthly_moods(self.canonical, self.save, day)

    def stage(self, pid):
        return self.save["player_people"]["ladder"][pid]["stage"]

    def test_a_star_climbs_one_step_at_a_time_and_goes_public_on_his_date(self):
        self.save["player_morale"]["star"]["role_satisfaction"] = 30.0
        stages = []
        for day in ("2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01"):
            self.month(day)
            stages.append(self.stage("star"))
        self.assertEqual(stages, ["content", "restless", "restless", "unhappy", "unhappy", "wants_out"])
        row = self.save["player_people"]["ladder"]["star"]
        self.assertFalse(row["public"])                                   # the request starts private
        self.assertNotIn("Star has asked Cleveland for a trade.", [item["headline"] for item in self.save["news_items"]])
        self.assertEqual(row["deadline"], "2027-06-23")                  # past the trade deadline: the draft
        kinds = [item["stage"] for item in self.save["inbox_items"] if item.get("player_id") == "star"]
        self.assertEqual(kinds, ["restless", "wants_out"])
        news = [item["headline"] for item in self.save["news_items"]]
        self.assertIn("Star wants a bigger role in Cleveland.", news)
        self.month("2027-07-01")
        self.assertIn("Star has asked Cleveland for a trade.", [item["headline"] for item in self.save["news_items"]])
        summary = self.pp.mood_summary(self.save, "star")
        self.assertEqual((summary["word"], summary["reason"], summary["public"]), ("Wants out", "wants a bigger role", True))

    def test_the_morale_shown_spreads_with_role_team_and_complaints(self):
        ordinary = self.pp.mood_score(self.save, "star")
        self.save["player_morale"]["star"].update(role_satisfaction=34.0, team_confidence=44.0)
        benched = self.pp.mood_score(self.save, "star")
        self.assertGreater(ordinary - benched, 40.0)          # far wider than the stored number moves
        self.save["player_people"]["ladder"] = {"star": {"team_id": "t_me", "stage": "unhappy"}}
        unhappy = self.pp.mood_score(self.save, "star")      # PASS7: the bottom of the scale bends instead of clipping
        self.assertLess(unhappy, benched)
        self.assertGreaterEqual(unhappy, 0.0)
        self.save["player_morale"]["bench"].update(role_satisfaction=66.0, team_confidence=70.0)
        self.assertGreaterEqual(self.pp.mood_score(self.save, "bench"), self.pp.HAPPY_MOOD)

    def test_a_bench_player_knows_his_place(self):
        self.save["player_morale"]["bench"]["role_satisfaction"] = 20.0
        for day in ("2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01"):
            self.month(day)
        self.assertEqual(self.stage("bench"), "restless")

    def test_a_difficult_star_can_skip_straight_to_a_public_request(self):
        self.month("2026-11-01")
        self.save["player_morale"]["hot"]["role_satisfaction"] = 38.0        # down 20 in a month
        self.month("2026-12-01")
        row = self.save["player_people"]["ladder"]["hot"]
        self.assertEqual((row["stage"], row["public"], row["deadline"]), ("wants_out", True, "2027-02-05"))
        self.assertIn("Hot has asked Cleveland for a trade.", [item["headline"] for item in self.save["news_items"]])

    def test_calm_months_bring_him_back_down(self):
        self.save["player_morale"]["star"]["role_satisfaction"] = 30.0
        self.month("2026-11-01"); self.month("2026-12-01")
        self.assertEqual(self.stage("star"), "restless")
        self.save["player_morale"]["star"]["role_satisfaction"] = 50.0
        self.month("2027-01-01")
        self.assertEqual(self.stage("star"), "content")
        self.assertEqual(self.pp.mood_summary(self.save, "star")["word"], "Fine")

    def test_a_couple_of_new_words_a_month_on_your_team(self):
        self.people["star"] = ("outspoken", "ordinary")                   # outspoken: one month is enough
        for pid in ("star", "two", "three"):
            self.save["player_morale"][pid]["role_satisfaction"] = 30.0
        self.month("2026-11-01")
        stages = {pid: self.stage(pid) for pid in ("star", "two", "three")}
        self.assertEqual(sorted(stages.values()), ["content", "restless", "restless"])
        waiting = next(pid for pid, stage in stages.items() if stage == "content")
        self.assertEqual(self.save["player_people"]["ladder"][waiting]["months"], 1)   # he waits for next month
        self.assertEqual(len(self.save["inbox_items"]), 2)

    def test_off_switch_quiets_your_players_only(self):
        self.save["game_settings"] = {"players_speak_up": False}
        for pid in ("star", "ai"):
            self.save["player_morale"][pid]["role_satisfaction"] = 30.0
        self.month("2026-11-01"); self.month("2026-12-01")
        self.assertEqual((self.stage("star"), self.stage("ai")), ("content", "restless"))
        self.assertEqual(self.save["inbox_items"], [])
        self.assertIsNone(self.pp.mood_summary(self.save, "star"))
        self.assertEqual(self.pp.open_concerns(self.save), 0)

    def test_other_teams_moods_stay_hidden_and_quiet(self):
        self.save["player_morale"]["ai"]["role_satisfaction"] = 30.0
        for day in ("2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01"):
            self.month(day)
        self.assertEqual(self.stage("ai"), "unhappy")
        self.assertIsNone(self.pp.mood_summary(self.save, "ai"))
        self.assertEqual(self.save["news_items"], [])
        events = self.save["player_people"]["events"]
        self.assertTrue(events and all(not event["user_team"] for event in events))

    def test_no_check_in_the_playoffs_and_once_a_month(self):
        self.save["player_morale"]["star"]["role_satisfaction"] = 30.0
        self.month("2027-05-01"); self.month("2027-05-15")
        self.assertNotIn("star", self.save["player_people"].get("ladder", {}))
        self.month("2027-07-01"); self.month("2027-07-02")
        self.assertEqual(self.save["player_people"]["ladder"]["star"]["months"], 1)
