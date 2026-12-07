"""The prospect page's college season is played as the save's calendar reaches it (college_season.py)."""
import unittest
from datetime import date

from nba_gm_data.college_season import real_prospect_seasons

EARLIER = {'season': '2025-26', 'games': 30, 'mpg': 28.0, 'ppg': 15.0, 'rpg': 5.0, 'apg': 3.0, 'spg': 1.0, 'bpg': 0.5,
           'topg': 2.0, 'fga_per_game': 11.0, 'fg3a_per_game': 4.0, 'fg3m_per_game': 1.4, 'fta_per_game': 4.0,
           'fg_pct': 45.0, 'ft_pct': 78.0, 'college_team': 'State'}
REAL_NOW = {**EARLIER, 'season': '2026-27', 'games': 4, 'ppg': 31.0}
COLLEGE = {'team': 'State', 'profile': {'three_pct': 0.35, 'ft_pct': 0.76}}


def seasons(day, draft_year='2027', seed=7):
    return real_prospect_seasons(COLLEGE, [REAL_NOW, EARLIER], 'prospect-a', seed, day, draft_year)


class CollegeSeasonTests(unittest.TestCase):
    def test_before_the_season_only_earlier_real_seasons_show(self):
        self.assertEqual(seasons(date(2026, 7, 1)), [EARLIER])

    def test_games_follow_the_calendar_and_replace_the_real_current_season(self):
        january, march = seasons(date(2027, 1, 27)), seasons(date(2027, 4, 1))
        self.assertEqual([row['season'] for row in january], ['2026-27', '2025-26'])
        self.assertTrue(18 <= january[0]['team_games'] <= 24)
        self.assertLessEqual(january[0]['games'], january[0]['team_games'])
        self.assertTrue(32 <= march[0]['team_games'] <= 34)
        self.assertGreater(march[0]['games'], january[0]['games'])
        self.assertEqual(january, seasons(date(2027, 1, 27)))

    def test_a_later_draft_class_plays_each_season_up_to_now(self):
        rows = seasons(date(2028, 2, 1), draft_year='2028')
        self.assertEqual([row['season'] for row in rows], ['2027-28', '2026-27', '2025-26'])
        self.assertEqual(len(seasons(date(2028, 2, 1))), 2)  # drafted in 2027: no college games after that


if __name__ == '__main__':
    unittest.main()
