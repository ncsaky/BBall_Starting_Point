"""Pass 9: minutes set while the next playoff opponent is unknown reach whichever opponent arrives."""
from __future__ import annotations

import unittest

from nba_gm_data.rotation_plans import is_for_game, next_game_entry, playoff_wait, set_next_game, waiting_next_game
from nba_gm_data.save import next_round_series, playoff_game_fixture, playoff_series_record


def series(conference, a, b, slot, winner=None, round_name="first_round"):
    record = {**playoff_series_record(conference, round_name, a, b), "bracket_slot": slot}
    if winner:
        record.update(winner_team_id=winner, status="completed")
    return record


def bracket(**winners):
    pairs = [("East", "e1", "e8", 0), ("East", "e4", "e5", 1), ("East", "e3", "e6", 2), ("East", "e2", "e7", 3),
             ("West", "w1", "w8", 0), ("West", "w4", "w5", 1), ("West", "w3", "w6", 2), ("West", "w2", "w7", 3)]
    return {"playoff_state": {"round": "first_round", "status": "in_progress",
                              "series": [series(c, a, b, slot, winners.get(a)) for c, a, b, slot in pairs]},
            "state": {"current_date": "2027-04-28"}}


class PlayoffWaitTests(unittest.TestCase):
    def test_after_winning_a_series_the_sibling_series_is_who_you_might_face(self):
        wait = playoff_wait(bracket(e1="e1"), "e1")
        self.assertEqual(wait, {"round": "conference_semifinals", "conference": "East", "candidates": ["e4", "e5"]})
        self.assertEqual(playoff_wait(bracket(e1="e1", e4="e5"), "e1")["candidates"], ["e5"])

    def test_no_wait_while_playing_eliminated_or_outside_the_playoffs(self):
        self.assertIsNone(playoff_wait(bracket(), "e1"))
        self.assertIsNone(playoff_wait(bracket(e1="e8"), "e1"))
        self.assertIsNone(playoff_wait(bracket(), "lottery"))
        self.assertIsNone(playoff_wait({"playoff_state": {"status": "completed"}}, "e1"))

    def test_play_in_waits(self):
        save = {"playoff_state": {"round": "play_in", "status": "in_progress",
                                  "locked_seeds": {"East": {str(n): f"s{n}" for n in range(1, 7)}},
                                  "play_in": {"East": {"teams": {"7": "p7", "8": "p8", "9": "p9", "10": "p10"}, "games": []}}}}
        self.assertEqual(playoff_wait(save, "s3")["candidates"], ["s6"])
        self.assertEqual(playoff_wait(save, "s2")["candidates"], ["p7", "p8"])
        save["playoff_state"]["play_in"]["East"]["games"] = ["g1"]
        save["game_results"] = [{"game_id": "g1", "home_team_id": "p7", "away_team_id": "p8", "home_score": 90, "away_score": 99}]
        self.assertEqual(playoff_wait(save, "s2")["candidates"], ["p8"])
        self.assertEqual(playoff_wait(save, "p7"), {"round": "play_in", "conference": "East", "candidates": ["p9", "p10"]})

    def test_minutes_set_while_waiting_belong_to_the_real_first_game_and_end_with_it(self):
        save = bracket(e1="e1")
        game = waiting_next_game({"teams": []}, save, "e1")
        set_next_game(save, "e1", game, pins={"star": 40})
        for series_ in save["playoff_state"]["series"]:
            series_.update(winner_team_id=series_.get("winner_team_id") or series_["team_ids"][0], status="completed")
        winners = [s["winner_team_id"] for s in save["playoff_state"]["series"]]
        following = next_round_series({"teams": []}, save["playoff_state"], winners, "conference_semifinals")
        real = next(s for s in following if "e1" in s["team_ids"])
        away, home = real["team_ids"][1], real["team_ids"][0]
        real_id = playoff_game_fixture({"teams": []}, away, home, "2027-05-03", f"{real['id']}:g1")["externalGameId"]
        entry = next_game_entry(save, "e1")
        self.assertTrue(is_for_game(entry, real_id))
        self.assertEqual(entry["pins"], {"star": 40})
        save["schedule_state"] = {"simulated_game_ids": [real_id]}
        self.assertIsNone(next_game_entry(save, "e1"))


if __name__ == "__main__":
    unittest.main()
