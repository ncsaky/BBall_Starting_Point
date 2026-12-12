"""RFA-BOOKKEEPING: a restricted free agent still unsigned holds a roster place in computer teams' plans, one who has
just taken his qualifying offer isn't the player cut at camp, renouncing a player takes back the offer too, and only an
offer sheet takes a restricted player away from the team that holds him."""
from __future__ import annotations

from contextlib import ExitStack
import unittest
from unittest.mock import patch

from nba_gm_data import app_actions, cap_ledger, contract_protection as cp, offseason_decisions as od, save as sv, two_way as tw
import test_ai_roles

OLD, NEW = "2035-36", "2036-37"


def tender(saved, player_id, team_id, status="tendered"):
    """Give ``team_id`` a sent qualifying offer (and the rights that go with it) on an unsigned player."""
    od.store(saved)["qualifying_offers"][f"{NEW}:{player_id}"] = {
        "player_id": player_id, "team_id": team_id, "season": NEW, "status": status, "amount": 2_000_000}
    saved.setdefault("re_signing_rights", []).append({"player_id": player_id, "team_id": team_id, "season": OLD})
    saved.setdefault("free_agent_player_ids", []).append(player_id)


def july(**extra):
    return {"meta": {"season": OLD, "user_team_id": "human"}, "state": {"current_date": "2036-07-10"}, **extra}


class OpenOffers(unittest.TestCase):
    def test_only_a_live_offer_counts(self):
        saved = july()
        tender(saved, "open", "ai")
        tender(saved, "pulled", "ai", status="withdrawn")
        tender(saved, "done", "ai", status="accepted")
        tender(saved, "theirs", "other")
        tender(saved, "gone", "ai")
        saved["free_agent_player_ids"].remove("gone")   # he signed somewhere
        self.assertEqual(od.open_tender_ids(saved, "ai"), {"open"})

    def test_a_save_without_offers_is_left_alone(self):
        saved = july()
        self.assertEqual(od.open_tender_ids(saved, "ai"), set())
        self.assertNotIn("offseason_decisions", saved)

    def test_renouncing_him_takes_back_the_offer(self):
        for by in ("ai", "user"):
            saved = july()
            tender(saved, "p", "ai")
            self.assertTrue(cap_ledger.renounce(saved, "ai", "p", season=NEW, by=by))
            self.assertEqual(od.qo_record(saved, NEW, "p")["status"], "withdrawn")
            self.assertIsNone(od.restricted_rights_team(saved, "p", NEW))
            self.assertEqual(od.open_tender_ids(saved, "ai"), set())


class RenouncingForRoom(unittest.TestCase):
    """The first market day: a team gives up holds to open room, and takes an offer back only when it must."""

    def run_renounce(self, needed_millions):
        saved = july()
        tender(saved, "offered", "ai")
        saved["re_signing_rights"].append({"player_id": "plain", "team_id": "ai", "season": OLD})
        holds = [{"player_id": "offered", "kind": "early_bird", "amount": 3_000_000, "restricted": True},
                 {"player_id": "plain", "kind": "non_bird", "amount": 9_000_000, "restricted": False}]
        payroll = {"used": {}, "used_room": False, "holds": holds, "roster_count": 13, "hold_total": 12_000_000,
                   "tax_payroll": 100_000_000, "lines": {"salary_cap": 120_000_000}, "date": "2036-07-10"}
        with patch.object(cap_ledger, "team_payroll", return_value=payroll), \
                patch.object(cap_ledger, "offseason_window", return_value=(True, False)):
            done = cap_ledger.ai_renounce_for_room({}, saved, "ai", set(), season=NEW,
                                                   threshold=needed_millions * 1e6)
        return done, od.qo_record(saved, NEW, "offered")["status"]

    def test_the_offer_stands_when_the_other_holds_open_enough(self):
        self.assertEqual(self.run_renounce(17), (["plain"], "tendered"))

    def test_the_offer_is_withdrawn_when_the_room_needs_his_hold_too(self):
        done, status = self.run_renounce(19)
        self.assertEqual((sorted(done), status), (["offered", "plain"], "withdrawn"))

    def test_nothing_is_renounced_for_room_out_of_reach(self):
        self.assertEqual(self.run_renounce(30), ([], "tendered"))


class SigningPlanHoldsHisPlace(unittest.TestCase):
    def plan(self, offer_out, signing="incoming"):
        data, saved = test_ai_roles.AiRoleTests().fixture()
        saved["meta"]["season"] = OLD
        saved["state"]["current_date"] = "2036-07-10"
        data["players"] = [p for p in data["players"] if p["id"] != "ai14"]   # fourteen under contract
        for pid, source in (("incoming", "ai06"), ("rfa", "ai12")):
            data["players"].append(dict(next(p for p in data["players"] if p["id"] == source), id=pid, team_id=None))
            data["traits"].extend(dict(t, player_id=pid) for t in list(data["traits"]) if t["player_id"] == source)
        data["contracts"] = [{"player_id": p["id"], "seasons": [{"season": NEW, "salary": 2_000_000,
                              "guaranteed_salary": 0, "guarantee_date": "2037-01-10"}]}
                             for p in data["players"] if p["team_id"] == "ai"]
        if offer_out:
            tender(saved, "rfa", "ai")
        newcomer = next(p for p in data["players"] if p["id"] == signing)
        return cp.roster_signing_plan(data, saved, newcomer, "ai", 2, 1)

    def test_fourteen_players_and_an_open_offer_leave_no_free_place(self):
        self.assertEqual(self.plan(offer_out=False)["cuts"], [])
        held = self.plan(offer_out=True)
        self.assertEqual(len(held["cuts"]), 1, held)
        self.assertNotEqual(held["cuts"][0]["player_id"], "rfa")

    def test_keeping_the_restricted_player_himself_needs_no_cut(self):
        self.assertEqual(self.plan(offer_out=True, signing="rfa")["cuts"], [])


class RoundedPriceAddsNothing(unittest.TestCase):
    """The owner's payroll check counts only what a re-signing costs above the offer the player would take anyway."""

    def test_a_price_rounded_up_from_the_offer_is_the_offers_own_money(self):
        saved = july()
        tender(saved, "p", "ai")
        od.store(saved)["qualifying_offers"][f"{NEW}:p"]["amount"] = 10_962_335
        self.assertEqual(od.qualifying_offer_baseline(saved, "p", NEW, 11.0), 11_000_000)   # $38K of rounding
        self.assertEqual(od.qualifying_offer_baseline(saved, "p", NEW, 11.1), 10_962_335)   # a real raise
        self.assertEqual(od.qualifying_offer_baseline(saved, "nobody", NEW, 11.0), 0.0)


class TookHisOffer(unittest.TestCase):
    def order(self, accepted_season):
        players = [{"id": f"p{i:02}", "draft_year": 2030} for i in range(16)]
        saved = july(contract_overrides={"p15": {"status": "qualifying_offer_accepted",
                                                 "signed_season": accepted_season}})
        with patch.object(cp, "waiver_projection", return_value={"remaining_cost_millions": 3.0}):
            ordered = cp.roster_cut_order({}, saved, "ai", players, lambda p: 100 - int(p["id"][1:]))
        return [p["id"] for p in ordered]

    def test_the_weakest_player_is_cut_first(self):
        self.assertEqual(self.order(accepted_season="2030-31")[0], "p15")   # an old acceptance doesn't count

    def test_but_not_the_summer_he_took_his_offer(self):
        order = self.order(accepted_season=NEW)
        self.assertEqual(order[0], "p14")
        self.assertGreater(order.index("p15"), order.index("p10"))


class OnlyAnOfferSheetTakesHim(unittest.TestCase):
    def sign(self, team_id, by):
        saved = july(roster_overrides={})
        tender(saved, "p", "ai")
        player = {"id": "p", "name": "P", "age": 21, "draft_year": 2034}
        with ExitStack() as stack:
            enter = stack.enter_context
            enter(patch.object(tw, "eligibility", return_value={"ok": True, "seasons": [NEW], "service": 1}))
            enter(patch.object(tw, "active_limit", return_value=50))
            enter(patch.object(sv, "add_news"))
            tw.sign(saved, player, team_id, by=by, when="2036-07-10")
        return od.qo_record(saved, NEW, "p")

    def test_a_computer_team_cannot_put_another_teams_restricted_player_on_a_two_way(self):
        with self.assertRaisesRegex(ValueError, "restricted free agent"):
            self.sign("other", "ai")

    def test_the_user_is_not_blocked_and_the_offer_is_settled(self):
        self.assertEqual(self.sign("human", "user")["status"], "signed")

    def test_his_own_team_can_and_the_offer_is_settled(self):
        self.assertEqual(self.sign("ai", "ai")["status"], "signed")


class UserIsWarnedNotBlocked(unittest.TestCase):
    """The free-agency card's two-way button stays open for another team's restricted player, with a warning."""

    def two_way_row(self, holder):
        ctx = {"season": NEW, "today": "2036-07-10", "restricted": set(), "tendered": {"p": holder} if holder else {},
               "open_places": 3, "camp_open": False, "camp_deals": 0, "standard_room": {"open": 1, "reason": ""},
               "hard_cap_room": None, "rights": {}, "snt_open": False, "bonus": 0}
        with ExitStack() as stack:
            enter = stack.enter_context
            enter(patch.object(tw, "eligibility", return_value={"ok": True}))
            enter(patch.object(tw, "refusal", return_value=""))
            enter(patch.object(tw, "years_of_service", return_value=1))
            enter(patch.object(tw, "season_fraction_left", return_value=1.0))
            return app_actions.roster_edge_candidate_view({}, july(), "team_bos", {"id": "p"}, ctx)["two_way"]

    def test_another_teams_restricted_player(self):
        row = self.two_way_row("team_chi")
        self.assertTrue(row["ok"])
        self.assertIn("CHI's restricted free agent", row["warning"])

    def test_nothing_to_warn_about(self):
        self.assertEqual(self.two_way_row(None)["warning"], "")
        self.assertEqual(self.two_way_row("team_bos")["warning"], "")


if __name__ == "__main__":
    unittest.main()
