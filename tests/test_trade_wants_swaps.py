"""First-round swap wants and the one-click recommended wants (PASS6-WANTS)."""
import unittest

from nba_gm_data import trade_wants as wants


def league():
    pick = lambda pid, team, owner, season=2027, rnd=1: {'id': pid, 'season': str(season), 'round': rnd, 'original_team_id': team,
                                                          'current_owner_team_id': owner, 'status': 'future_draft_pick'}
    return {
        'meta': {'current_date': '2027-01-31'},
        'teams': [{'id': 'a', 'abbrev': 'A'}, {'id': 'b', 'abbrev': 'B'}],
        'players': [{'id': 'old', 'team_id': 'a', 'name': 'Incumbent', 'position': 'SF', 'age': 29}],
        'contracts': [], 'traits': [], '_human_team_ids': ['a'],
        'draft_picks': [pick('a27', 'a', 'a'), pick('b27', 'b', 'b'), pick('a28', 'a', 'b', 2028), pick('a27r2', 'a', 'a', 2027, 2)],
        'pick_obligations': [
            {'id': 'swap_ok', 'type': 'pick_swap', 'status': 'active', 'season': 2027, 'round': 1,
             'team_a_pick_id': 'a27', 'team_b_pick_id': 'b27', 'current_rights_holder_team_id': 'b'},
            {'id': 'swap_far', 'type': 'pick_swap', 'status': 'active', 'season': 2032, 'round': 1,
             'team_a_pick_id': 'a27', 'team_b_pick_id': 'b27', 'current_rights_holder_team_id': 'b'},
            {'id': 'swap_second', 'type': 'pick_swap', 'status': 'active', 'season': 2027, 'round': 2,
             'team_a_pick_id': 'a27r2', 'team_b_pick_id': 'b27', 'current_rights_holder_team_id': 'b'},
            {'id': 'swap_other', 'type': 'pick_swap', 'status': 'active', 'season': 2027, 'round': 1,
             'team_a_pick_id': 'b27', 'team_b_pick_id': 'a28', 'current_rights_holder_team_id': 'b'},
        ],
        'team_strategic_states': [{'team_id': 'a', 'phase': 'contending', 'window_phase': 'peak', 'needs': []}],
        'team_trade_wants': {'a': {'revision': 1, 'entries': []}},
    }


SWAP = {'id': 'w', 'kind': 'picks', 'round': 1, 'from': 1, 'through': 3, 'protection': 'any', 'quality': 'any', 'swap': True}


class SwapWantTests(unittest.TestCase):
    def test_normalize_keeps_a_first_round_swap_and_refuses_a_second_round_one(self):
        row = wants.normalize_wants([{**SWAP, 'protection': 'unprotected', 'quality': 'premium'}], set())[0]
        self.assertTrue(row['swap'])
        self.assertEqual((row['protection'], row['quality']), ('any', 'any'))   # a swap carries no pick terms
        with self.assertRaises(ValueError):
            wants.normalize_wants([{**SWAP, 'round': 2}], set())
        with self.assertRaises(ValueError):
            wants.normalize_wants([{**SWAP, 'swap': 'yes'}], set())
        self.assertNotIn('swap', wants.normalize_wants([{k: v for k, v in SWAP.items() if k != 'swap'}], set())[0])

    def test_a_swap_want_matches_swap_rights_in_its_window_only(self):
        data = league()
        match = lambda asset_id, kind='pick_swap': wants.match_want(data, 'a', SWAP, {'kind': kind, 'id': asset_id})
        self.assertEqual(match('swap_ok')['status'], 'exact')
        self.assertEqual(match('swap_far')['status'], 'none')        # outside the next three drafts
        self.assertEqual(match('swap_second')['status'], 'none')     # not a first
        self.assertEqual(match('a27', 'pick')['status'], 'none')     # a pick is not a swap right

    def test_a_swap_the_team_cannot_use_does_not_match(self):
        data = league()
        data['draft_picks'][0]['current_owner_team_id'] = 'b'      # the team no longer holds the pick it would swap
        self.assertEqual(wants.match_want(data, 'a', SWAP, {'kind': 'pick_swap', 'id': 'swap_ok'})['status'], 'none')

    def test_a_pick_want_does_not_match_a_swap_right(self):
        data = league()
        pick = {'id': 'p', 'kind': 'picks', 'round': 1, 'from': 1, 'through': 3, 'protection': 'any', 'quality': 'any'}
        self.assertEqual(wants.match_want(data, 'a', pick, {'kind': 'pick_swap', 'id': 'swap_ok'})['status'], 'none')

    def test_a_swap_needs_a_first_of_its_own_in_the_window(self):
        data = league()
        self.assertIsNone(wants.swap_want_issue(data, 'a', SWAP))
        self.assertEqual(wants.own_first_years(data, 'a', SWAP), [2027])
        for pick in data['draft_picks']:
            if pick['original_team_id'] == 'a':
                pick['current_owner_team_id'] = 'b'
        self.assertIn('none of your own first-round picks', wants.swap_want_issue(data, 'a', SWAP))
        self.assertIsNone(wants.swap_want_issue(data, 'a', {**SWAP, 'swap': False}))

    def test_swap_matching_does_not_change_what_the_ai_pays_for_assets(self):
        data = league()
        data['team_trade_wants'] = {'a': {'revision': 1, 'entries': [dict(SWAP)]}}
        result = wants.package_preference(data, 'a', [{'kind': 'pick_swap', 'id': 'swap_ok'}])
        self.assertEqual(result['adjustment'], 0)   # valuation untouched: swaps earn no want credit


class RecommendedWantsTests(unittest.TestCase):
    def test_every_recommendation_says_why_and_a_contender_gets_a_swap(self):
        data = league()
        rows = wants.recommended_wants(data, 'a', [])
        self.assertTrue(any(r.get('swap') for r in rows))
        self.assertTrue(all(r['reason'] or not r.get('swap') for r in rows))
        self.assertTrue(all(r['reason'] for r in rows if r.get('swap')))

    def test_a_rebuilding_team_is_not_offered_a_swap_and_covered_wants_drop_out(self):
        data = league()
        data['team_strategic_states'][0].update(phase='rebuilding', window_phase='rebuilding')
        self.assertFalse(any(r.get('swap') for r in wants.recommended_wants(data, 'a', [])))
        data['team_strategic_states'][0].update(phase='contending', window_phase='peak')
        rows = wants.recommended_wants(data, 'a', [dict(SWAP)])
        self.assertFalse(any(r.get('swap') for r in rows))

    def test_no_room_left_means_no_recommendations(self):
        data = league()
        full = [{'id': f'x{i}', 'kind': 'picks', 'round': 2, 'from': 1, 'through': 1} for i in range(6)]
        self.assertEqual(wants.recommended_wants(data, 'a', full), [])

    def test_the_computer_teams_own_wants_are_unchanged(self):
        data = league()
        before = wants.suggested_wants(data, 'a')
        wants.recommended_wants(data, 'a', [])
        self.assertEqual(wants.suggested_wants(data, 'a'), before)
        self.assertFalse(any(r.get('swap') for r in before))


if __name__ == '__main__':
    unittest.main()
