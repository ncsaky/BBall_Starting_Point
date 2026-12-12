"""TALENT-FLOW-1202: a rotation-level player on a camp deal is not cut ahead of weaker teammates at the cutdown.

In two four-season Stage 2 runs, 9-26 players a season above the game's rotation line (the league's best 300 by
value) signed a camp deal in July, were waived at the October cutdown because only a team's top-7 camp signee was
kept, and stayed unsigned all season. Fringe camp deals keep the evidence's rule."""
from __future__ import annotations

import unittest
from unittest.mock import patch

from nba_gm_data import camp, contract_protection as cp, save as sv, two_way as tw


class CampDealsWorthAPlace(unittest.TestCase):
    def test_only_rotation_level_camp_deals_that_outscore_a_teammate(self):
        standard = ["a", "b", "c", "camp_good", "camp_fringe", "camp_good_low"]
        camp_ids = ["camp_good", "camp_fringe", "camp_good_low"]
        scores = {"a": 70, "b": 60, "c": 50, "camp_good": 62, "camp_fringe": 65, "camp_good_low": 45}
        values = {"camp_good": 60.0, "camp_fringe": 52.0, "camp_good_low": 59.0}
        kept = camp.camp_deals_worth_a_place(camp_ids, standard, scores, values, line=58.0)
        # camp_fringe outscores teammates but is below the rotation line: the evidence's rule applies to him.
        # camp_good_low is rotation-level but the team rates every standard teammate above him.
        self.assertEqual(kept, {"camp_good"})

    def test_no_standard_teammates_means_no_exception(self):
        self.assertEqual(camp.camp_deals_worth_a_place(["x"], ["x"], {"x": 90}, {"x": 99.0}, line=1.0), set())


class CutdownKeepsRotationCampDeal(unittest.TestCase):
    def test_the_weakest_standard_player_goes_instead(self):
        team = [{"id": f"p{i}", "team_id": "t"} for i in range(15)]
        camp_players = [{"id": "camp_good", "team_id": "t"}, {"id": "camp_fringe", "team_id": "t"}]
        active = {"teams": [{"id": "t", "abbrev": "T"}], "players": team + camp_players}
        save = {"meta": {"user_team_id": "human"}, "free_agent_player_ids": []}
        scores = {f"p{i}": 80 - i for i in range(15)}          # p14 is the weakest at 66
        scores.update({"camp_good": 70, "camp_fringe": 68})     # both outscore p11-p14
        values = {"camp_good": 60.0, "camp_fringe": 50.0}
        waived = []
        with patch.object(camp, "camp_deal_ids", return_value=["camp_good", "camp_fringe"]), \
                patch.object(tw, "open_places", return_value=0), \
                patch.object(tw, "standard_roster_ids", return_value=[p["id"] for p in active["players"]]), \
                patch.object(sv, "human_controlled_team_ids", return_value=set()), \
                patch.object(sv, "roster_retention_context", return_value={"players": active["players"]}), \
                patch.object(sv, "ai_roster_retention_score", side_effect=lambda ctx, s, p: scores[p["id"]]), \
                patch.object(camp, "_value", side_effect=lambda a, pid: values.get(pid, 55.0)), \
                patch.object(camp, "rotation_line", return_value=58.0), \
                patch.object(camp, "waive", side_effect=lambda a, s, pid, tid, day, reason="": waived.append(pid) or {"id": pid}):
            counts = camp.ai_cutdown({}, save, "2027-10-17", active)
        # The fringe camp deal is waived as before; the rotation-level one stays and the weakest teammate goes.
        self.assertEqual(waived, ["camp_fringe", "p14"])
        self.assertEqual(counts["camp_kept_rotation"], 1)


class CutdownKeepsWellPaidPlayers(unittest.TestCase):
    """OVER-SIGNING-CUTS: over 15, small contracts outside a ten-man rotation go before anyone owed more than the
    ceiling (real camp cuts of guaranteed deals were all under 3% of the cap); the rotation is never cut first."""

    def run_cutdown(self, owed, extra=None):
        team = [{"id": f"p{i}", "team_id": "t", **(extra or {}).get(f"p{i}", {})} for i in range(17)]
        active = {"teams": [{"id": "t", "abbrev": "T"}], "players": team}
        save = {"meta": {"user_team_id": "human", "season": "2027-28"}, "state": {"current_date": "2027-10-17"},
                "free_agent_player_ids": []}
        scores = {f"p{i}": 80 - i for i in range(17)}           # p16 is the weakest
        waived = []
        with patch.object(camp, "camp_deal_ids", return_value=[]), \
                patch.object(tw, "open_places", return_value=0), \
                patch.object(tw, "standard_roster_ids", return_value=[p["id"] for p in team]), \
                patch.object(sv, "human_controlled_team_ids", return_value=set()), \
                patch.object(sv, "roster_retention_context", return_value={"players": team}), \
                patch.object(sv, "ai_roster_retention_score", side_effect=lambda ctx, s, p: scores[p["id"]]), \
                patch.object(cp, "roster_cut_ceiling_millions", return_value=5.0), \
                patch.object(cp, "waiver_projection",
                             side_effect=lambda c, s, p, tid: {"remaining_cost_millions": owed.get(p["id"], 1.0)}), \
                patch.object(camp, "rotation_line", return_value=58.0), \
                patch.object(camp, "waive", side_effect=lambda a, s, pid, tid, day, reason="": waived.append(pid) or {"id": pid}):
            counts = camp.ai_cutdown({}, save, "2027-10-17", active)
        return waived, counts

    def test_the_cheaper_fringe_player_goes_instead_of_a_big_contract(self):
        waived, counts = self.run_cutdown({"p16": 36.4, "p15": 2.0, "p14": 3.0, "p3": 0.5})
        # p16 is owed $36.4M; p3 is cheap but in the rotation. Among the rest (owed $1M each unless named) the team
        # cuts whoever costs it least, his score plus 2.5 points per $1M still owed (AI-OVER-SIGNING): p13 (67 + 2.5)
        # and p15 (65 + 5.0) go before p12 (68 + 2.5) and p14 (66 + 7.5).
        self.assertEqual(waived, ["p13", "p15"])
        self.assertEqual(counts["waived_other"], 2)

    def test_a_player_whose_deal_is_not_guaranteed_goes_before_a_paid_one_slightly_weaker(self):
        # AI-OVER-SIGNING: Utah cut Jeremiah Wilkinson (owed $1.7M) and kept KJ Lewis (owed nothing), half a point
        # better. Now the free cut goes first; a clearly better free player (by more than the money) is still kept.
        owed = {f"p{i}": 0.0 for i in range(17)}
        owed.update({"p16": 1.7})
        waived, _ = self.run_cutdown({**owed, "p15": 0.0})
        self.assertEqual(waived, ["p15", "p14"])       # p16 (64 + 4.25) outlasts p15 (65) and p14 (66)
        owed.update({"p15": 0.0, "p14": 0.0, "p13": 0.0, "p12": 0.0, "p11": 0.0, "p10": 0.0})
        waived, _ = self.run_cutdown({**owed, "p16": 0.6})
        self.assertEqual(waived, ["p15", "p16"])       # p16 (64 + 1.5) goes before p14 (66): 2 points beat $0.6M

    def test_big_contracts_go_by_score_when_nothing_cheaper_is_outside_the_rotation(self):
        owed = {f"p{i}": 20.0 for i in range(10, 17)}
        waived, _ = self.run_cutdown(owed)
        self.assertEqual(waived, ["p16", "p15"])

    def test_a_young_first_round_pick_is_kept_like_a_rotation_player(self):
        # p15 is this June's 22nd pick and p13 last year's 12th: real teams kept 238 of 240 first-rounders in their
        # first two seasons. A second-round pick (p14) gets no such protection.
        extra = {"p15": {"draft_year": "2027", "draft_pick": 22}, "p13": {"draft_year": 2026, "draft_round": 1,
                 "draft_position": 12}, "p14": {"draft_year": 2027, "draft_round": 2, "draft_position": 41}}
        waived, _ = self.run_cutdown({}, extra)
        self.assertEqual(waived, ["p16", "p14"])


if __name__ == "__main__":
    unittest.main()


class SecondRoundPickGoesToTwoWay(unittest.TestCase):
    """AI-OVER-SIGNING: a second-round pick the team would waive while he is still owed money goes to a two-way place
    instead, releasing its weakest two-way player (two-way deals are not guaranteed), unless that player is worth more
    than the pick plus the money a cut would waste (2.5 points per $1M)."""

    DAY = "2027-10-17"

    def run_move(self, *, pick=35, owed=1.7, values=None, two_ways=("tw_a", "tw_b", "tw_c"), signed_today=(),
                 draft_year="2027"):
        values = {"rookie": 45.0, "tw_a": 40.0, "tw_b": 60.0, "tw_c": 62.0, **(values or {})}
        save = {"meta": {"season": "2027-28"}, "state": {"current_date": self.DAY},
                "incoming_rookies": [{"player_id": "rookie", "overall_pick": pick, "draft_year": draft_year}],
                "two_way": {"contracts": {pid: {"player_id": pid, "team_id": "t",
                                                "signed_date": self.DAY if pid in signed_today else "2027-07-06"}
                                          for pid in two_ways}}}
        context = {"players": [{"id": "rookie", "name": "Rookie", "team_id": "t"}]}
        released, signed = [], []
        with patch.object(camp, "_value", side_effect=lambda a, pid: values[pid]), \
                patch.object(cp, "waiver_projection", return_value={"remaining_cost_millions": owed}), \
                patch.object(tw, "current_season", return_value="2027-28"), \
                patch.object(tw, "eligibility", return_value={"ok": True}), \
                patch.object(tw, "release", side_effect=lambda s, pid, **kw: released.append(pid)
                             or s["two_way"]["contracts"].pop(pid)), \
                patch.object(tw, "sign", side_effect=lambda s, p, tid, **kw: signed.append((p["id"], kw["years"]))):
            moved = camp.second_round_pick_to_two_way({}, context, save, "t", "rookie", self.DAY)
        return moved, released, signed

    def test_the_weakest_two_way_makes_room_for_the_pick(self):
        self.assertEqual(self.run_move(), (True, ["tw_a"], [("rookie", 2)]))

    def test_a_two_way_worth_more_than_the_pick_and_the_money_stays(self):
        # tw_a at 50 beats the pick's 45 + 1.7 x 2.5 = 49.25: the team pays the cut instead.
        self.assertEqual(self.run_move(values={"tw_a": 50.0}), (False, [], []))

    def test_an_open_place_needs_no_release(self):
        self.assertEqual(self.run_move(two_ways=("tw_b", "tw_c")), (True, [], [("rookie", 2)]))

    def test_a_two_way_signed_today_is_not_released(self):
        moved, released, _ = self.run_move(values={"tw_b": 41.0}, signed_today=("tw_a",))
        self.assertEqual((moved, released), (True, ["tw_b"]))

    def test_an_earlier_years_second_round_pick_is_left_to_the_cutdown(self):
        # A third-year player once taken 35th, now on a guaranteed deal (Amari Allen in a 2029 replay): a two-way move
        # would wipe what he is owed.
        self.assertEqual(self.run_move(draft_year="2025"), (False, [], []))

    def test_first_round_picks_and_free_cuts_are_left_to_the_cutdown(self):
        self.assertEqual(self.run_move(pick=22), (False, [], []))
        self.assertEqual(self.run_move(owed=0.0), (False, [], []))

    def test_the_cutdown_keeps_the_moved_pick_off_the_waiver_list(self):
        team = [{"id": f"p{i}", "team_id": "t"} for i in range(17)]
        active = {"teams": [{"id": "t", "abbrev": "T"}], "players": team}
        save = {"meta": {"user_team_id": "human", "season": "2027-28"}, "state": {"current_date": self.DAY},
                "free_agent_player_ids": []}
        scores = {f"p{i}": 80 - i for i in range(17)}
        waived = []
        with patch.object(camp, "camp_deal_ids", return_value=[]), \
                patch.object(tw, "open_places", return_value=0), \
                patch.object(tw, "standard_roster_ids", return_value=[p["id"] for p in team]), \
                patch.object(sv, "human_controlled_team_ids", return_value=set()), \
                patch.object(sv, "roster_retention_context", return_value={"players": team}), \
                patch.object(sv, "ai_roster_retention_score", side_effect=lambda ctx, s, p: scores[p["id"]]), \
                patch.object(cp, "waiver_projection", return_value={"remaining_cost_millions": 0.0}), \
                patch.object(camp, "rotation_line", return_value=58.0), \
                patch.object(camp, "second_round_pick_to_two_way", side_effect=lambda a, c, s, tid, pid, day: pid == "p16"), \
                patch.object(camp, "waive", side_effect=lambda a, s, pid, tid, day, reason="": waived.append(pid) or {"id": pid}):
            counts = camp.ai_cutdown({}, save, self.DAY, active)
        self.assertEqual(waived, ["p15"])
        self.assertEqual((counts["pick_to_two_way"], counts["waived_other"]), (1, 1))


class CampDealGivesWayToAPaidPlayer(unittest.TestCase):
    """AI-OVER-SIGNING: a camp deal who earned a place keeps it only if he is worth more than the player he pushes out
    plus the money that cut would waste (2.5 points per $1M). The game had kept Jaxson Hayes, a Clippers camp invite,
    and waived Bradley Beal with $38.8M still owed."""

    def test_the_camp_deal_goes_instead_of_a_costly_cut(self):
        scores = {"hayes": 60.2, "beal": 45.7, "free": 50.0}
        owed = {"beal": 38.77, "free": 0.0, "hayes": 0.0}
        self.assertEqual(camp.camp_deals_before_paid_cuts(["beal"], ["hayes"], scores, owed.get), ["hayes"])

    def test_a_cheap_cut_a_camp_deal_is_clearly_better_than_stands(self):
        # 70 against 50 + 1.5 x 2.5 = 53.75: the camp invite is worth the $1.5M.
        scores = {"camp": 70.0, "vet": 50.0}
        self.assertEqual(camp.camp_deals_before_paid_cuts(["vet"], ["camp"], scores, {"vet": 1.5}.get), ["vet"])

    def test_free_cuts_and_teams_without_a_kept_camp_deal_are_unchanged(self):
        scores = {"camp": 55.0, "a": 50.0, "b": 49.0}
        self.assertEqual(camp.camp_deals_before_paid_cuts(["a"], ["camp"], scores, {"a": 0.2}.get), ["a"])
        self.assertEqual(camp.camp_deals_before_paid_cuts(["a", "b"], [], scores, {"a": 9.0, "b": 9.0}.get), ["a", "b"])

    def test_each_camp_deal_replaces_one_cut_weakest_first(self):
        scores = {"c1": 58.0, "c2": 61.0, "x": 50.0, "y": 52.0}
        owed = {"x": 20.0, "y": 20.0}
        self.assertEqual(camp.camp_deals_before_paid_cuts(["x", "y"], ["c2", "c1"], scores, owed.get), ["c1", "c2"])
        self.assertEqual(camp.camp_deals_before_paid_cuts(["x", "y"], ["c1"], scores, owed.get), ["c1", "y"])

    def test_the_cutdown_waives_the_camp_deal_and_keeps_the_paid_veteran(self):
        team = [{"id": f"p{i}", "team_id": "t"} for i in range(15)]
        camp_players = [{"id": "camp_good", "team_id": "t"}]
        active = {"teams": [{"id": "t", "abbrev": "T"}], "players": team + camp_players}
        save = {"meta": {"user_team_id": "human", "season": "2028-29"}, "state": {"current_date": "2028-10-17"},
                "free_agent_player_ids": []}
        scores = {f"p{i}": 80 - i for i in range(15)}
        scores["camp_good"] = 70
        owed = {f"p{i}": 30.0 for i in range(15)}      # every bench player owed more than the cut ceiling
        waived = []
        with patch.object(camp, "camp_deal_ids", return_value=["camp_good"]), \
                patch.object(tw, "open_places", return_value=0), \
                patch.object(tw, "standard_roster_ids", return_value=[p["id"] for p in active["players"]]), \
                patch.object(sv, "human_controlled_team_ids", return_value=set()), \
                patch.object(sv, "roster_retention_context", return_value={"players": active["players"]}), \
                patch.object(sv, "ai_roster_retention_score", side_effect=lambda ctx, s, p: scores[p["id"]]), \
                patch.object(cp, "roster_cut_ceiling_millions", return_value=5.0), \
                patch.object(cp, "waiver_projection",
                             side_effect=lambda c, s, p, tid: {"remaining_cost_millions": owed.get(p["id"], 0.0)}), \
                patch.object(camp, "_value", side_effect=lambda a, pid: 60.0), \
                patch.object(camp, "rotation_line", return_value=58.0), \
                patch.object(camp, "waive", side_effect=lambda a, s, pid, tid, day, reason="": waived.append(pid) or {"id": pid}):
            camp.ai_cutdown({}, save, "2028-10-17", active)
        self.assertEqual(waived, ["camp_good"])
