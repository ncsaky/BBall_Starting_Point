"""AGING-CURVE-CHECK (2026-12-11): good and bad development years fade, and only seasons played in the game fade.

Each season a player draws a good-or-bad-year swing; the next two seasons take back 0.65 and 0.35 of it. The take-back
also reached the two seasons before the save began (2024-25, 2025-26), which were never played in the game, so at the
start of every save each real player's level moved for good by a random amount. Julius Randle's two phantom years were
both -2.5 in the user's save, and he rose about 3 overall points between 31 and 33 (docs/agents/tasks/aging-curve-check.md).
"""
import unittest

from nba_gm_data import health

USER_SEED = 565705397
RANDLE = {"id": "player_bkn-julius-randle", "draft_year": 2014, "age": 32.0, "minutes_projection": 34.0,
          "rotation_priority": "core_rotation"}


def form(seed, player, season):
    return health._development_season_form(seed, player["id"], season)


class FormCountsOnlyPlayedSeasons(unittest.TestCase):
    def test_real_players_first_season_is_the_league_opening(self):
        self.assertEqual(health.development_form_first_season(RANDLE), 2026)
        self.assertEqual(health.development_form_first_season({"id": "x"}), 2026)
        self.assertEqual(health.development_form_first_season({"id": "x", "age_base_season": "2027-28"}), 2027)

    def test_drafted_players_first_season_is_the_draft_year(self):
        drafted = {"id": "gen_x", "age_base_start_year": 2028, "draft_year": 2028}
        self.assertEqual(health.development_form_first_season(drafted), 2028)
        self.assertEqual(health.development_season_form_change(7, drafted, 2028), form(7, drafted, 2028))

    def test_nothing_is_taken_back_for_seasons_before_the_save(self):
        change = lambda season: health.development_season_form_change(USER_SEED, RANDLE, season)
        f = lambda season: form(USER_SEED, RANDLE, season)
        self.assertAlmostEqual(change(2026), f(2026))
        self.assertAlmostEqual(change(2027), f(2027) - 0.65 * f(2026))
        self.assertAlmostEqual(change(2028), f(2028) - 0.65 * f(2027) - 0.35 * f(2026))

    def test_good_and_bad_years_never_move_a_career_for_good(self):
        # Summed from the first season, the swings are this season's draw plus 0.35 of last season's: no lasting part.
        for seed in (1, 17, USER_SEED):
            for player in (RANDLE, {"id": "gen_y", "age_base_start_year": 2027, "draft_year": 2027}):
                first = health.development_form_first_season(player)
                total = 0.0
                for season in range(first, first + 8):
                    total += health.development_season_form_change(seed, player, season)
                    expected = form(seed, player, season) + (0.35 * form(seed, player, season - 1) if season > first else 0.0)
                    self.assertAlmostEqual(total, expected, places=9)


class RandleInTheUsersSave(unittest.TestCase):
    def test_his_phantom_slumps_no_longer_lift_his_first_season(self):
        # His draws for the two seasons before the save are both at the floor; his first played season's own draw is
        # ordinary. The year's good-or-bad swing on a fully weighted rating (rim deterrence) is now his own draw.
        self.assertLessEqual(form(USER_SEED, RANDLE, 2024), -2.5)
        self.assertLessEqual(form(USER_SEED, RANDLE, 2025), -2.5)
        months = [f"2026-{m:02d}" for m in range(7, 13)] + [f"2027-{m:02d}" for m in range(1, 7)]

        def delta(month, expected):
            return health.monthly_trait_delta(RANDLE, "rim_deterrence", 40.0, 32.0, 34.0, {}, 0.0, USER_SEED, month,
                                              0.5, None, expected=expected, curve=health.INPUTS_CURVE)

        swing = sum(delta(m, False) - delta(m, True) for m in months)
        own = 12 * health.DEVELOPMENT_SEASON_VOLATILITY * form(USER_SEED, RANDLE, 2026)
        self.assertAlmostEqual(swing, own, delta=0.3)    # the rest is the small monthly noise
        self.assertLess(swing, 2.0)                       # it was about +9.3 hidden points with the phantom slumps


if __name__ == "__main__":
    unittest.main()
