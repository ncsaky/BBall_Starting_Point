"""One difficulty (user, 2026-12-02): the game screens offer no choice and the trade finder hides nothing for it."""

from pathlib import Path
import unittest
from unittest import mock

from nba_gm_data import app_actions

GUI = Path(app_actions.__file__).parent / "gui"


def candidate(user_net):
    return {"evaluations": [{"perspective_team_id": "me", "net_value": user_net}]}


class OneDifficultyTests(unittest.TestCase):
    def test_the_trade_finder_returns_every_offer_however_lopsided(self):
        report = {"candidates": [candidate(5), candidate(30), candidate(400)], "candidate_count": 3}
        with mock.patch.object(app_actions, "active_canonical", return_value={}), \
             mock.patch.object(app_actions, "find_trade", return_value=report), \
             mock.patch.object(app_actions, "enhance_trade_finder_report", side_effect=lambda _active, found, _path: found):
            found = app_actions.dispatch_save_action(
                "find_trade", {"player": "x", "for_team": "GSW"}, Path("."), {}, Path("no-save-needed.json"))
        self.assertEqual(found["candidates"], report["candidates"])

    def test_no_screen_offers_or_shows_a_difficulty(self):
        for path in [GUI / "index.html", *GUI.glob("app*.js"), *GUI.glob("*.css")]:
            text = path.read_text(encoding="utf-8")
            for marker in ("difficultySelect", "ai_difficulty", "AI difficulty", "startup-difficulty"):
                self.assertNotIn(marker, text, f"{path.name}: {marker}")


if __name__ == "__main__":
    unittest.main()
