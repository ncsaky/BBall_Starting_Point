"""AI difficulty (BETA-HELPERS): chosen at new-save time, stored, shown, and limiting the trade finder's lopsided offers."""

from pathlib import Path
import tempfile
import unittest

from nba_gm_data import app_actions
from nba_gm_data.save import normalize_ai_difficulty, write_save
from tests.test_save_recovery import fixture


def candidate(user_net):
    return {"evaluations": [{"perspective_team_id": "me", "net_value": user_net}, {"perspective_team_id": "them", "net_value": 1.0}]}


class AiDifficultyTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="nba-difficulty-")
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)

    def save_with(self, level):
        path = self.directory / f"{level}.json"
        if path.exists():
            return path
        save = fixture("x", count=0)
        save["meta"].update({"ai_difficulty": level, "user_team_id": "me"})
        write_save(path, save)
        return path

    def test_levels_are_normalized(self):
        self.assertEqual([normalize_ai_difficulty(v) for v in ("Easy", "HARD", "", None, "brutal", "normal")],
                         ["easy", "hard", "normal", "normal", "normal", "normal"])

    def test_finder_drops_offers_that_favor_the_user_beyond_the_levels_limit(self):
        report = {"candidates": [candidate(5), candidate(15), candidate(30), candidate(40)], "candidate_count": 4}
        kept = {level: [c["evaluations"][0]["net_value"] for c in app_actions.apply_difficulty_to_finder(report, self.save_with(level))["candidates"]]
                for level in ("easy", "normal", "hard")}
        self.assertEqual(kept["hard"], [5])
        self.assertEqual(kept["normal"], [5, 15])
        self.assertEqual(kept["easy"], [5, 15, 30])
        self.assertEqual(app_actions.apply_difficulty_to_finder(report, self.save_with("hard"))["candidate_count"], 1)
        self.assertEqual(len(report["candidates"]), 4)  # the report passed in is left alone

    def test_save_list_shows_the_level(self):
        self.save_with("hard")
        self.assertEqual(app_actions.list_saves(self.directory)["saves"][0]["ai_difficulty"], "hard")


if __name__ == "__main__":
    unittest.main()
