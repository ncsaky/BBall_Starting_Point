"""AI-OVER-SIGNING: computer teams plan their summer to the season's 15 standard places.

The September roster pass fills to 15, not 17, and a crowded team moves a second-round pick to an open two-way place
instead of cutting him at camp for his guaranteed first season. (The summer signing plan and the camp cut order are
tested in test_contract_protection.py and test_camp_rotation_cutdown.py.)"""
from __future__ import annotations

from contextlib import ExitStack
import unittest
from unittest.mock import patch

from nba_gm_data import cap_ledger, payroll_plan, save as sv, two_way as tw


def player(pid, team=None):
    return {"id": pid, "name": pid, "team_id": team, "age": 27, "position": "SF"}


class SeptemberPassFillsToFifteen(unittest.TestCase):
    def run_pass(self, standard_count):
        team = {"id": "t", "abbrev": "T"}
        roster = [player(f"r{i}", "t") for i in range(standard_count)]
        free_agents = [player(f"fa{i}") for i in range(6)]
        active = {"teams": [team], "players": roster + free_agents}
        save = {"meta": {"user_team_id": "human"}, "state": {"current_date": "2027-09-01"}, "contract_overrides": {}}
        signed_ids = []
        with ExitStack() as stack:
            enter = stack.enter_context
            enter(patch.object(sv, "canonical_with_save", return_value=active))
            enter(patch.object(sv, "team_cap_summary", return_value={"tax_space_millions": 50, "hard_cap_space_millions": 50}))
            enter(patch.object(sv, "free_agent_team_score", return_value=10.0))
            enter(patch.object(sv, "strategic_signing_salary", return_value=2_000_000))
            enter(patch.object(sv, "human_controlled_team_ids", return_value=set()))
            enter(patch.object(sv, "departure", return_value=None))
            enter(patch.object(sv, "maybe_add_major_free_agent_news"))
            enter(patch.object(cap_ledger, "quote", return_value={"ok": True, "payment": {"salary": 2_000_000}}))
            enter(patch.object(cap_ledger, "contract_seasons", return_value=[]))
            enter(patch.object(cap_ledger, "contract_terms", return_value={}))
            enter(patch.object(cap_ledger, "commit", side_effect=lambda s, tid, pid, pay: signed_ids.append(pid)))
            enter(patch.object(payroll_plan, "payroll_check", return_value={"ok": True}))
            enter(patch.object(tw, "standard_room", return_value={"open": 6}))
            enter(patch("nba_gm_data.waivers.pending_ids", return_value=set()))
            enter(patch("nba_gm_data.release_planning.reacquisition_blocked", return_value=False))
            enter(patch("nba_gm_data.offseason_decisions.restricted_player_ids", return_value={}))
            sv.strategic_free_agent_signings({"teams": [team]}, save, [p["id"] for p in free_agents], "2027-28", 1)
        return signed_ids

    def test_a_team_with_thirteen_signs_two(self):
        self.assertEqual(len(self.run_pass(13)), 2)

    def test_a_full_team_signs_nobody(self):
        # It filled to 17 with one-season guaranteed deals and camp cut them for their full pay.
        self.assertEqual(self.run_pass(15), [])
        self.assertEqual(sv.SEPTEMBER_FILL_TO, 15)


class CrowdedTeamMovesSecondRoundPickToTwoWay(unittest.TestCase):
    def run_fill(self, standard_count, picks):
        rookies = [{"player_id": f"pick{n}", "team_id": "t", "draft_year": "2027", "overall_pick": n} for n in picks]
        players = [player(r["player_id"], "t") for r in rookies]
        active = {"teams": [{"id": "t", "abbrev": "T"}], "players": players}
        save = {"meta": {"season": "2027-28"}, "incoming_rookies": rookies,
                "roster_overrides": {p["id"]: "t" for p in players}, "contract_overrides": {}}
        moved = []
        with ExitStack() as stack:
            enter = stack.enter_context
            enter(patch.object(sv, "human_controlled_team_ids", return_value=set()))
            enter(patch.object(tw, "current_season", return_value="2027-28"))
            enter(patch.object(tw, "team_two_ways", return_value=[]))
            enter(patch.object(tw, "standard_roster_ids", return_value=[f"s{i}" for i in range(standard_count)]))
            enter(patch.object(tw, "eligibility", return_value={"ok": True}))
            enter(patch.object(tw, "eligible_free_agents", return_value=[]))
            enter(patch.object(tw, "refresh_ratings"))
            enter(patch.object(tw, "sign", side_effect=lambda s, p, tid, **kw: moved.append(p["id"]) or {"player_id": p["id"]}))
            tw.ai_fill(active, save, "2027-07-06", 1, seed=1)
        return moved

    def test_a_crowded_team_moves_an_early_second_rounder(self):
        # Sixteen standard players: the 35th pick goes to a two-way place, which brings the team to 15.
        self.assertEqual(self.run_fill(16, [35]), ["pick35"])
        # Seventeen: both second-rounders move (latest pick first), as long as two-way places are open.
        self.assertEqual(self.run_fill(17, [33, 38]), ["pick38", "pick33"])

    def test_a_team_with_room_keeps_its_early_second_rounder_on_a_standard_deal(self):
        self.assertEqual(self.run_fill(14, [35]), [])
        self.assertEqual(self.run_fill(14, [35, 45]), ["pick45"])   # the late pick moves, as before


if __name__ == "__main__":
    unittest.main()
