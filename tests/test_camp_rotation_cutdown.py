"""TALENT-FLOW-1202: a rotation-level player on a camp deal is not cut ahead of weaker teammates at the cutdown.

In two four-season Stage 2 runs, 9-26 players a season above the game's rotation line (the league's best 300 by
value) signed a camp deal in July, were waived at the October cutdown because only a team's top-7 camp signee was
kept, and stayed unsigned all season. Fringe camp deals keep the evidence's rule."""
from __future__ import annotations

import unittest
from unittest.mock import patch

from nba_gm_data import camp, save as sv, two_way as tw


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


if __name__ == "__main__":
    unittest.main()
