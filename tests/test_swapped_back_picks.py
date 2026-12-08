import unittest

from nba_gm_data.save import resolve_pick_obligations_for_year
from nba_gm_data.transactions import (annotate_pick_obligation_context, pick_asset_value, pick_swap_asset_value,
                                      split_swap_right_issues, swapped_back_pick_issues)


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


class SplitSwapRights(unittest.TestCase):
    # BKN holds the right and owns its own side (the NYK pick); CHI owns the other pick.
    def test_trading_away_your_side_and_keeping_the_right_is_refused(self):
        issues = split_swap_right_issues(league(), deal([("pick", "nyk29")], []))
        self.assertEqual(len(issues), 1)
        self.assertIn("without owning either pick", issues[0])

    def test_the_right_alone_to_a_team_with_neither_pick_is_refused(self):
        only_right = {"transfers": [{"from_team_id": "bkn", "to_team_id": "nyk", "assets": [{"kind": "pick_swap", "id": "swap"}]}]}
        self.assertEqual(len(split_swap_right_issues(league(), only_right)), 1)

    def test_moves_that_keep_the_right_with_a_pick_are_allowed(self):
        self.assertEqual(split_swap_right_issues(league(), deal([("pick", "nyk29"), ("pick_swap", "swap")], [])), [])
        self.assertEqual(split_swap_right_issues(league(), deal([("pick_swap", "swap")], [])), [])  # CHI owns a pick
        self.assertEqual(split_swap_right_issues(league(), deal([], [("pick", "chi29")])), [])

    def test_a_right_whose_holder_owns_neither_pick_lapses_at_the_draft(self):
        world = league()
        world["pick_obligations"][0]["season"] = "2029"
        save = {"state": {"current_date": "2029-06-22"}, "pick_obligations": world["pick_obligations"],
                "draft_pick_overrides": {"nyk29": "nyk"}}
        order = {"draft_order": [{**world["draft_picks"][0], "overall_pick": 3},
                                 {**world["draft_picks"][1], "overall_pick": 25, "current_owner_team_id": "nyk"}]}
        resolve_pick_obligations_for_year(save, order, "2029")
        self.assertEqual(save["pick_obligations"][0]["status"], "resolved_swap_lapsed_holder_owns_neither")
        self.assertEqual(save["draft_pick_overrides"], {"nyk29": "nyk"})

    def test_the_holder_owning_its_side_still_swaps(self):
        world = league()
        world["pick_obligations"][0]["season"] = "2029"
        save = {"state": {"current_date": "2029-06-22"}, "pick_obligations": world["pick_obligations"]}
        order = {"draft_order": [{**world["draft_picks"][0], "overall_pick": 3},
                                 {**world["draft_picks"][1], "overall_pick": 25}]}
        resolve_pick_obligations_for_year(save, order, "2029")
        self.assertEqual(save["draft_pick_overrides"], {"chi29": "bkn", "nyk29": "chi"})


def priced(chi_finish, nyk_finish, **term):
    world = league()
    world["meta"] = {"active_season": "2026-27"}
    for pick, finish in zip(world["draft_picks"], (chi_finish, nyk_finish)):
        pick.update(projected_finish_rank=finish, projected_pick_slot=int(finish))
    world["pick_obligations"][0].update(term)
    annotate_pick_obligation_context(world)
    chi, nyk = world["draft_picks"]
    alone = [pick_asset_value({**pick, "_tied_pick": None}, "balanced") for pick in (chi, nyk)]
    return world, chi, nyk, alone


class TiedPickPrices(unittest.TestCase):
    def test_the_pick_under_a_swap_right_is_worth_no_more_than_either_pick(self):
        world, chi, nyk, (chi_alone, nyk_alone) = priced(3.0, 27.0)
        self.assertGreater(chi_alone, nyk_alone)
        self.assertLessEqual(pick_asset_value(chi, "balanced"), nyk_alone)
        # The holder's own pick and the right on it keep their prices.
        self.assertEqual(pick_asset_value(nyk, "balanced"), nyk_alone)
        self.assertGreater(pick_swap_asset_value(world, world["pick_obligations"][0], "balanced"), 0)

    def test_a_right_to_the_worse_pick_raises_the_other_one(self):
        _, chi, _, (chi_alone, nyk_alone) = priced(27.0, 3.0, benefit="worse")
        self.assertGreaterEqual(pick_asset_value(chi, "balanced"), max(chi_alone, nyk_alone))

    def test_a_resolved_right_leaves_the_pick_at_its_own_price(self):
        _, chi, _, (chi_alone, _) = priced(3.0, 27.0, status="resolved_swap_exercised")
        self.assertEqual(pick_asset_value(chi, "balanced"), chi_alone)


if __name__ == "__main__":
    unittest.main()
