"""The in-game manual's numbers (manual_figures.py) and the tokens its words use (gui/manual-content.js)."""
from __future__ import annotations

import re
import unittest
from pathlib import Path

from nba_gm_data.cap_ledger import exception_amount
from nba_gm_data.cap_rules import cap_lines_for_season
from nba_gm_data.manual_figures import manual_figures

CONTENT = Path(__file__).resolve().parents[1] / "src" / "nba_gm_data" / "gui" / "manual-content.js"


def save_on(day: str, season: str = "2026-27") -> dict:
    return {"meta": {"season": season}, "state": {"current_date": day}}


class ManualFiguresTests(unittest.TestCase):
    def test_every_token_in_the_manual_words_has_a_figure(self):
        figures = manual_figures(save_on("2026-10-20"))
        text = CONTENT.read_text(encoding="utf-8")
        tokens = re.findall(r"\{(\$|d:|n:)?([a-z_0-9]+)\}", text)
        self.assertGreater(len(tokens), 30)
        for kind, name in tokens:
            if name == "season":
                self.assertTrue(figures["season"])
            elif kind == "$":
                self.assertTrue(name in figures["cap_millions"] or name in figures["rates"], name)
            elif kind == "d:":
                self.assertIn(name, figures["dates"], name)
            else:
                self.assertIn(name, figures["rates"], name)

    def test_figures_are_the_games_own_numbers_for_the_season_the_save_is_in(self):
        figures = manual_figures(save_on("2026-10-20"))
        lines = cap_lines_for_season("2026-27")
        self.assertEqual(figures["season"], "2026-27")
        self.assertAlmostEqual(figures["cap_millions"]["salary_cap"], lines["salary_cap"] / 1e6, places=3)
        self.assertAlmostEqual(figures["cap_millions"]["second_apron"], lines["second_apron"] / 1e6, places=3)
        self.assertAlmostEqual(figures["cap_millions"]["non_taxpayer_mle"], exception_amount("non_taxpayer_mle", "2026-27") / 1e6, places=3)
        # After the offseason opens the contract season is the next one, and the figures grow with it.
        later = manual_figures(save_on("2027-07-10"))
        self.assertEqual(later["season"], "2027-28")
        self.assertGreater(later["cap_millions"]["salary_cap"], figures["cap_millions"]["salary_cap"])

    def test_each_date_is_the_next_one_on_or_after_today(self):
        early = manual_figures(save_on("2026-10-20"))["dates"]
        self.assertEqual(early["rookie_option_deadline"], "2026-11-02")
        self.assertEqual(early["trade_deadline"], "2027-02-05")
        self.assertEqual(early["decisions_deadline"], "2027-06-29")
        spring = manual_figures(save_on("2027-03-01"))["dates"]
        self.assertEqual(spring["trade_deadline"], "2028-02-05")
        for day in early.values():
            self.assertGreaterEqual(day, "2026-10-20")


if __name__ == "__main__":
    unittest.main()
