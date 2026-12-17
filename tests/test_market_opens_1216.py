"""PASS62: nobody else's free agent signs from the play-in until the market opens on June 30: not in the play-in, the
playoffs, the re-signing window or on the two draft days."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from nba_gm_data import contract_talks_fa, save as sv
from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.offseason_calendar import draft_dates


class MarketOpensTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = Path(__file__).resolve().parents[1]
        cls.canonical = load_app_canonical(cls.root)
        cls.folder = TemporaryDirectory()
        cls.path = Path(cls.folder.name) / 'disposable.json'
        sv.create_league_save(cls.root, cls.canonical, 'TOR', cls.path, seed=17)

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def offer(self, day, own=False, season=None):
        saved = sv.load_save(self.path)
        sv.set_save_date_phase(saved, day)
        active = sv.canonical_with_save(self.canonical, saved)
        player = next(p for p in active['players'] if p['id'] in saved['free_agent_player_ids']
                      and float(p.get('minutes_projection') or 0) <= 4)
        saved['re_signing_rights'] = [{'team_id': saved['meta']['user_team_id'], 'player_id': player['id'],
                                       'status': 'exclusive_review_window', 'season': season or saved['meta'].get('season')}] if own else []
        sv.write_save(self.path, saved)
        result = dispatch_app_action('submit_free_agent_offer', {'save_path': str(self.path), 'player_id': player['id'],
                                     'years': 1, 'aav_millions': 2.25, 'seed': 17},
                                     root=self.root, save_dir=self.folder.name, canonical=self.canonical)
        return result, sv.load_save(self.path)

    def refused(self, day, phase):
        before = len(sv.load_save(self.path).get('pending_contract_negotiations') or [])
        result, saved = self.offer(day)
        self.assertEqual(saved['state']['phase'], phase)
        self.assertEqual(result.get('status'), 'blocked', result)
        self.assertIn("hasn't opened yet", result.get('reason', ''))
        self.assertEqual(len(saved.get('pending_contract_negotiations') or []), before, 'nothing was written')
        return saved

    def test_outside_free_agent_is_refused_on_both_draft_days(self):
        for day in draft_dates(2027):
            with self.subTest(day=day):
                self.refused(day.isoformat(), 'draft')

    def test_outside_free_agent_is_refused_in_the_play_in(self):
        self.refused('2027-04-15', 'play_in')

    def test_outside_free_agent_is_refused_in_the_playoffs(self):
        for day in ('2027-04-18', '2027-05-10', '2027-06-16'):
            with self.subTest(day=day):
                self.refused(day, 'playoffs')

    def test_his_page_does_not_send_you_to_sign_him(self):
        saved = self.refused('2027-05-10', 'playoffs')
        player_id = next(pid for pid in saved['free_agent_player_ids'] if not contract_talks_fa._restricted_holder(saved, pid))
        kind, reason = contract_talks_fa.talks_kind(saved, player_id)
        self.assertIsNone(kind)
        self.assertIn("hasn't opened yet", reason)

    def test_signing_is_open_up_to_the_end_of_the_regular_season(self):
        result, saved = self.offer('2027-04-12')
        self.assertEqual(saved['state']['phase'], 'regular_season')
        self.assertNotIn("hasn't opened yet", str(result.get('reason') or ''))

    def test_your_own_expiring_player_can_still_be_re_signed_on_a_draft_day(self):
        result, _ = self.offer(draft_dates(2027)[0].isoformat(), own=True)
        self.assertNotIn("hasn't opened yet", str(result.get('reason') or ''))
        self.assertNotIn('re-signing window', str(result.get('reason') or ''))

    def test_a_right_from_another_summer_opens_nothing(self):
        for day in ('2027-04-15', '2027-05-10', '2027-06-19', draft_dates(2027)[0].isoformat()):
            with self.subTest(day=day):
                result, saved = self.offer(day, own=True, season='2019-20')
                self.assertEqual(result.get('status'), 'blocked', result)
                # Loading a save drops such a right; the calendar check doesn't lean on that.
                sv.set_save_date_phase(saved, day)
                team_id = saved['meta']['user_team_id']
                player_id = saved['free_agent_player_ids'][0]
                saved['re_signing_rights'] = [{'team_id': team_id, 'player_id': player_id,
                                               'status': 'exclusive_review_window', 'season': '2019-20'}]
                self.assertIsNotNone(contract_talks_fa.signing_closed(saved, player_id, team_id))

    def test_your_own_player_has_the_same_talks_on_the_draft_days(self):
        for day in ('2027-06-19', *(d.isoformat() for d in draft_dates(2027)), '2027-06-25'):
            with self.subTest(day=day):
                _, saved = self.offer(day, own=True)
                right = saved['re_signing_rights'][0]
                player_id, team_id = right['player_id'], right['team_id']
                self.assertEqual(contract_talks_fa.talks_kind(saved, player_id), ('re_signing', None))
                right['season'] = '2019-20'
                self.assertIsNone(contract_talks_fa.june_right(saved, player_id, team_id))

    def test_the_re_signing_window_keeps_its_rule(self):
        result, _ = self.offer('2027-06-19')
        self.assertEqual(result.get('status'), 'blocked', result)
        self.assertIn('re-signing window', result['reason'])

    def test_the_market_is_open_from_june_30(self):
        result, _ = self.offer('2027-06-30')
        self.assertNotEqual(result.get('status'), 'blocked', result)


if __name__ == '__main__':
    unittest.main()
