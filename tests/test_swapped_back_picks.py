import unittest

from nba_gm_data.transactions import swapped_back_pick_issues


def league(*extra_terms):
    swap = {"id": "swap", "type": "pick_swap", "status": "active", "benefit": "better",
            "current_rights_holder_team_id": "bkn", "team_a_pick_id": "chi29", "team_b_pick_id": "nyk29"}
    return {
        "teams": [{"id": t, "abbrev": t.upper(), "name": t} for t in ("bkn", "chi", "nyk")],
        "draft_picks": [
            {"id": "chi29", "season": "2029", "round": 1, "original_team_id": "chi", "current_owner_team_id": "chi"},
            {"id": "nyk29", "season": "2029", "round": 1, "original_team_id": "nyk", "current_owner_team_id": "bkn"},
        ],
        "pick_obligations": [swap, *extra_terms],
    }


def deal(gives, gets):
    return {"from_team_id": "bkn", "to_team_id": "chi",
            "from_assets": [{"kind": kind, "id": pid} for kind, pid in gives],
            "to_assets": [{"kind": kind, "id": pid} for kind, pid in gets]}


class SwappedBackPicks(unittest.TestCase):
    def test_trading_both_sides_of_a_swap_right_is_refused(self):
        issues = swapped_back_pick_issues(league(), deal([("pick", "nyk29")], [("pick", "chi29")]))
        self.assertEqual(len(issues), 1)
        self.assertIn("changes nothing", issues[0])

    def test_moving_one_pick_or_the_right_with_them_is_allowed(self):
        self.assertEqual(swapped_back_pick_issues(league(), deal([], [("pick", "chi29")])), [])
        both = deal([("pick", "nyk29"), ("pick_swap", "swap")], [("pick", "chi29")])
        self.assertEqual(swapped_back_pick_issues(league(), both), [])

    def test_another_condition_on_a_pick_leaves_the_trade_alone(self):
        other = {"id": "protect", "type": "protected_pick", "status": "active", "primary_pick_id": "chi29"}
        self.assertEqual(swapped_back_pick_issues(league(other), deal([("pick", "nyk29")], [("pick", "chi29")])), [])


if __name__ == "__main__":
    unittest.main()
