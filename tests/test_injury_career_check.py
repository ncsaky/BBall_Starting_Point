"""INJURY-LENGTHS (2026-12-01): a career's injuries counted the way the real records count.

The complete public records the injury model is anchored to count an absence's regular-season games in that season
only; the game's `expected_games_missed` counts the whole absence, next season's games included. Compared directly, the
game looked a quarter high on games lost and half again as high on 21+ game absences. These tests pin the counting."""
import unittest

from scripts.research import injury_career_check as check

# A team's regular-season dates over two seasons (five games each), and a playoff date between them.
DAYS = ["2030-10-22", "2030-12-01", "2031-01-15", "2031-03-01", "2031-04-10",
        "2031-10-21", "2031-11-20", "2032-01-10", "2032-02-20", "2032-04-11"]
SCHEDULES = {"team_a": DAYS}


def event(start, games, status="generated_injury_v2", part="knee"):
    return {"status": status, "start_date": start, "expected_games_missed": games, "team_id": "team_a",
            "body_part": part}


class CareerCheckTests(unittest.TestCase):
    def test_games_left_counts_the_teams_games_after_the_injury_to_that_seasons_end(self):
        self.assertEqual(check.games_left("2030-10-22", DAYS), 4)
        self.assertEqual(check.games_left("2031-03-01", DAYS), 1)
        self.assertEqual(check.games_left("2031-04-10", DAYS), 0)
        self.assertEqual(check.games_left("2031-10-21", DAYS), 4)    # next season's games are not this season's

    def test_an_absence_past_the_season_end_counts_whole_and_cut_at_the_end(self):
        rows = check.career_absences([event("2031-01-15", 30), event("2030-12-01", 2)], SCHEDULES)
        self.assertEqual([(r["whole"], r["this_season"]) for r in rows], [(30, 2), (2, 2)])
        self.assertEqual({r["season"] for r in rows}, {2030})

    def test_injury_in_the_last_game_still_costs_one_game_this_season(self):
        rows = check.career_absences([event("2031-04-10", 12)], SCHEDULES)
        self.assertEqual((rows[0]["whole"], rows[0]["this_season"]), (12, 1))

    def test_only_the_games_own_regular_season_injuries_that_cost_a_game_count(self):
        rows = check.career_absences([
            event("2031-05-01", 5),                                  # playoffs
            event("2031-08-15", 5),                                  # offseason
            event("2031-11-20", 0),                                  # cost no game
            event("2031-11-20", 3, status="season_start_injury"),   # drawn at the opener, not in a game
            event("2031-11-20", 3),
        ], SCHEDULES)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["season"], 2031)

    def test_date_estimate_without_a_game_file(self):
        self.assertEqual(check.games_left("2030-10-21", None), 82)
        self.assertEqual(check.games_left("2031-04-12", None), 0)
        self.assertTrue(40 <= check.games_left("2031-01-15", None) <= 44)

    def test_summary_bands_and_games_lost(self):
        rows = [{"season": 2030, "whole": g, "this_season": min(g, 10)} for g in (1, 1, 3, 8, 15, 40)]
        shares, lost = check.summarize(rows, "whole")
        self.assertEqual([round(6 * s) for s in shares], [2, 1, 1, 1, 1])
        self.assertAlmostEqual(lost, 68 / 30)
        shares, lost = check.summarize(rows, "this_season")
        self.assertEqual([round(6 * s) for s in shares], [2, 1, 3, 0, 0])
        self.assertAlmostEqual(lost, 33 / 30)

    def test_real_records_count_far_fewer_long_absences_this_season_than_whole(self):
        """The finding: the real 3.7-4.0% at 21+ games is a this-season count; the whole-absence mix the model draws
        from is about 6%."""
        real = check.real_shares()
        self.assertLess(real["this_season"][-1], 0.045)
        self.assertGreater(real["whole_km"][-1], 0.055)
        self.assertTrue(180 <= real["this_season_lost_a_team"] <= 195)
        self.assertTrue(40.5 <= real["absences_a_team"] <= 45.6)


if __name__ == "__main__":
    unittest.main()
