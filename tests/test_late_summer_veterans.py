"""AI-OVER-SIGNING follow-up: useful veterans still unsigned late in the summer sign by camp, as real ones do.

The game's 2028 summer left Fred VanVleet, Kentavious Caldwell-Pope, Bruce Brown and Jay Huff (31-35, asking at or near
their minimum) unsigned through camp: no team had a guaranteed place, a rotation player turned down every camp deal,
and no team invited anyone over 32. Real late signers took the minimum, often on a deal that was not guaranteed."""
from __future__ import annotations

import unittest
from unittest.mock import patch

from nba_gm_data import camp, two_way as tw


def market_save(asks, bounds, *, status="completed", offers=(), date="2028-08-15", phase="training_camp"):
    return {"meta": {"season": "2027-28"}, "state": {"current_date": date, "phase": phase},
            "free_agent_player_ids": sorted(asks),
            "free_agency_state": {"status": status, "player_asks_millions": dict(asks),
                                  "fitted_ask_salary_bounds_millions": dict(bounds)},
            "free_agent_offers": [{"player_id": pid, "team_id": "team_x", "status": "active"} for pid in offers]}


class LateSummerAsks(unittest.TestCase):
    def setUp(self):
        self.held = patch("nba_gm_data.offseason_decisions.restricted_player_ids", return_value={})
        self.held.start()

    def tearDown(self):
        self.held.stop()

    def test_halfway_in_august_then_the_minimum_in_september(self):
        save = market_save({"vet": 8.5, "min": 4.5}, {"vet": [4.5, 60.0], "min": [4.5, 60.0]})
        self.assertEqual(camp.lower_late_summer_asks(save, 0.5), 1)
        self.assertEqual(save["free_agency_state"]["player_asks_millions"], {"vet": 6.5, "min": 4.5})
        camp.lower_late_summer_asks(save, 0.0)
        self.assertEqual(save["free_agency_state"]["player_asks_millions"]["vet"], 4.5)

    def test_a_player_with_a_standard_offer_or_held_rights_keeps_his_price(self):
        save = market_save({"bid": 9.0, "rfa": 9.0, "free": 9.0}, {k: [2.0, 60.0] for k in ("bid", "rfa", "free")},
                           offers=["bid"])
        with patch("nba_gm_data.offseason_decisions.restricted_player_ids", return_value={"rfa": "team_x"}):
            camp.lower_late_summer_asks(save, 0.0)
        self.assertEqual(save["free_agency_state"]["player_asks_millions"], {"bid": 9.0, "rfa": 9.0, "free": 2.0})

    def test_nothing_moves_while_the_market_is_still_open(self):
        save = market_save({"vet": 8.5}, {"vet": [4.5, 60.0]}, status="active")
        self.assertEqual(camp.lower_late_summer_asks(save, 0.0), 0)
        self.assertEqual(save["free_agency_state"]["player_asks_millions"]["vet"], 8.5)

    def test_the_camp_calendar_lowers_asks_once_per_step(self):
        save = market_save({"vet": 8.5}, {"vet": [4.5, 60.0]}, date="2028-08-15")
        with patch.object(camp, "ai_invites", return_value={"signed": 0, "waived": 0}), \
                patch.object(camp, "overseas_pass", return_value=[]), \
                patch.object(camp, "record_affiliate_bonuses", return_value=0):
            camp.daily({}, save, "2028-08-15", lambda: {}, seed=1)
            camp.daily({}, save, "2028-08-16", lambda: {}, seed=1)
            self.assertEqual(save["free_agency_state"]["player_asks_millions"]["vet"], 6.5)
            camp.daily({}, save, "2028-09-15", lambda: {}, seed=1)
        self.assertEqual(save["free_agency_state"]["player_asks_millions"]["vet"], 4.5)


class RotationVeteranTakesACampDealLate(unittest.TestCase):
    def refusal_on(self, day, *, offers=()):
        player = {"id": "vet", "minutes_projection": 18.0}
        save = market_save({"vet": 4.5}, {"vet": [4.5, 60.0]}, offers=offers, date=day)
        with patch("nba_gm_data.cap_ledger.minimum_salary", return_value=4_410_000), \
                patch("nba_gm_data.cap_ledger.years_of_service", return_value=10), \
                patch.object(camp, "opening_night", return_value="2028-10-20"):
            return camp.refusal({}, save, player)

    def test_waits_for_a_standard_contract_until_mid_september(self):
        self.assertIn("rotation player waits", self.refusal_on("2028-09-14"))
        self.assertEqual(self.refusal_on("2028-09-15"), "")

    def test_still_says_no_while_a_team_has_a_standard_offer_out(self):
        self.assertIn("offered him a standard contract", self.refusal_on("2028-09-20", offers=["vet"]))


class PlaceInvites(unittest.TestCase):
    """Each team invites the best unsigned veteran who would win a place at its cutdown (keep-or-cut score)."""

    def run_invites(self, scores, pool, standard, *, camp_ids=None, owed=None):
        signed = []
        people = [{"id": pid} for pid in scores]
        with patch.object(camp, "invite_candidates", return_value=pool), \
                patch.object(camp, "camp_deal_ids", side_effect=lambda s, tid: (camp_ids or {}).get(tid, [])), \
                patch.object(camp, "is_camp_deal", return_value=False), \
                patch.object(tw, "standard_room", return_value={"open": 3}), \
                patch.object(tw, "standard_roster_ids", side_effect=lambda a, s, tid: standard[tid]), \
                patch("nba_gm_data.save.roster_retention_context", return_value={"players": people}), \
                patch("nba_gm_data.save.ai_roster_retention_score", side_effect=lambda c, s, p: scores[p["id"]]), \
                patch("nba_gm_data.contract_protection.roster_cut_order",
                      side_effect=lambda c, s, tid, players, value: sorted(players, key=lambda p: value(p))), \
                patch("nba_gm_data.contract_protection.waiver_projection",
                      side_effect=lambda c, s, p, tid: {"remaining_cost_millions": (owed or {}).get(p["id"], 0.0)}), \
                patch.object(camp, "invite", side_effect=lambda a, s, p, tid, **kw: signed.append((tid, p["id"], kw["for_a_place"]))):
            count = camp.place_invites({}, {}, "2028-09-15", sorted(standard))
        return count, signed

    def test_each_team_takes_the_best_veteran_who_beats_its_weakest(self):
        scores = {"fa_vet": 56.0, "fa_mid": 52.0, "a1": 60.0, "a2": 50.0, "b1": 60.0, "b2": 53.0, "c1": 60.0, "c2": 49.0}
        pool = [{"id": "fa_vet", "display_age": 34.0}, {"id": "fa_mid", "display_age": 33.0}]
        count, signed = self.run_invites(scores, pool, {"a": ["a1", "a2"], "b": ["b1", "b2"], "c": ["c1", "c2"]})
        # a takes the best; nobody left beats b's 53; c takes the next.
        self.assertEqual(signed, [("a", "fa_vet", True), ("c", "fa_mid", True)])
        self.assertEqual(count, 2)

    def test_a_full_team_needs_him_to_beat_the_cut_and_its_money(self):
        standard = [f"p{i}" for i in range(15)]
        scores = {pid: 60.0 for pid in standard}
        scores.update({"p14": 50.0, "fa_vet": 55.0})
        pool = [{"id": "fa_vet", "display_age": 34.0}]
        # The player he would push out is owed $3M: 50 + 3 x 2.5 = 57.5 is more than he is worth.
        self.assertEqual(self.run_invites(scores, pool, {"a": standard}, owed={"p14": 3.0})[1], [])
        # Owed nothing, the place is his to win.
        self.assertEqual(self.run_invites(scores, pool, {"a": standard})[1], [("a", "fa_vet", True)])

    def test_only_veterans_the_usual_invites_never_reach(self):
        scores = {"fa_young": 58.0, "fa_rotation": 55.0, "fa_old": 54.0, "a1": 40.0, "b1": 40.0, "c1": 40.0}
        pool = [{"id": "fa_young", "display_age": 24.0, "minutes_projection": 8.0},
                {"id": "fa_rotation", "display_age": 27.0, "minutes_projection": 18.0},
                {"id": "fa_old", "display_age": 34.0, "minutes_projection": 9.0}]
        signed = self.run_invites(scores, pool, {"a": ["a1"], "b": ["b1"], "c": ["c1"]})[1]
        # The young fringe player goes through the usual invites, not this one.
        self.assertEqual([s[:2] for s in signed], [("a", "fa_rotation"), ("b", "fa_old")])

    def test_a_team_with_six_camp_deals_does_not_invite(self):
        scores = {"fa_vet": 56.0, "a1": 40.0}
        count, signed = self.run_invites(scores, [{"id": "fa_vet", "display_age": 34.0}], {"a": ["a1"]},
                                         camp_ids={"a": ["x"] * camp.EXHIBIT_10_MAXIMUM})
        self.assertEqual((count, signed), (0, []))

    def test_only_from_mid_september(self):
        save = {"state": {"current_date": "2028-09-14", "phase": "training_camp"}, "meta": {"season": "2027-28"}}
        with patch.object(camp, "opening_night", return_value="2028-10-20"):
            self.assertFalse(camp.late_summer(save))
            self.assertTrue(camp.late_summer(save, "2028-09-15"))
            self.assertFalse(camp.late_summer(save, "2028-10-20"))


class PlaceInviteCompetesAtTheCutdown(unittest.TestCase):
    def test_below_the_rotation_line_but_invited_for_a_place(self):
        standard = ["a", "b", "vet", "fringe"]
        scores = {"a": 70, "b": 50, "vet": 55, "fringe": 56}
        values = {"vet": 53.0, "fringe": 52.0}
        self.assertEqual(camp.camp_deals_worth_a_place(["vet", "fringe"], standard, scores, values, line=58.0,
                                                       for_a_place={"vet"}), {"vet"})
        # He still has to outscore a teammate on a standard deal.
        scores["vet"] = 45
        self.assertEqual(camp.camp_deals_worth_a_place(["vet"], standard, scores, values, line=58.0,
                                                       for_a_place={"vet"}), set())


class AWonPlaceHoldsAtTheDeadline(unittest.TestCase):
    """The deadline pass, two days after the cutdown, does not cut a camp deal who kept his place at the cutdown: the
    first cut raised the team's weakest teammate above him, which made him look like a camp body again."""

    def test_kept_at_the_cutdown_then_kept_at_the_deadline(self):
        from nba_gm_data import contract_protection as cp, save as sv
        team = [{"id": f"p{i}", "team_id": "t"} for i in range(15)] + [{"id": "vet", "team_id": "t"}]
        active = {"teams": [{"id": "t", "abbrev": "T"}], "players": team}
        save = {"meta": {"user_team_id": "human", "season": "2027-28"}, "state": {"current_date": "2027-10-17"},
                "free_agent_player_ids": [], "roster_overrides": {p["id"]: "t" for p in team},
                "contract_overrides": {"vet": {"exhibit_10": {"for_a_place": True}}}}
        scores = {f"p{i}": 80 - i for i in range(15)}           # p13 67, p14 66
        scores["vet"] = 67                                      # above p14, level with p13
        waived = []

        def waive(a, s, pid, tid, day, reason=""):
            waived.append((day, pid))
            s["roster_overrides"][pid] = None
            return {"id": pid}
        on_team = lambda: [pid for pid, tid in save["roster_overrides"].items() if tid == "t"]
        with patch.object(camp, "camp_deal_ids", side_effect=lambda s, tid: [p for p in ["vet"] if p in on_team()]), \
                patch.object(tw, "open_places", return_value=0), \
                patch.object(tw, "standard_roster_ids", side_effect=lambda a, s, tid: on_team()), \
                patch.object(sv, "human_controlled_team_ids", return_value=set()), \
                patch.object(sv, "roster_retention_context", return_value={"players": team}), \
                patch.object(sv, "ai_roster_retention_score", side_effect=lambda ctx, s, p: scores[p["id"]]), \
                patch.object(cp, "waiver_projection", side_effect=lambda c, s, p, tid: {"remaining_cost_millions": 0.0}), \
                patch.object(camp, "_value", return_value=50.0), \
                patch.object(camp, "rotation_line", return_value=58.0), \
                patch.object(camp, "waive", side_effect=waive):
            camp.ai_cutdown({}, save, "2027-10-17", active)
            camp.ai_cutdown({}, save, "2027-10-19", active)
        self.assertEqual(waived, [("2027-10-17", "p14")])
        self.assertEqual(save["contract_overrides"]["vet"]["exhibit_10"]["kept_at_cutdown"], "2027-10-17")


if __name__ == "__main__":
    unittest.main()
