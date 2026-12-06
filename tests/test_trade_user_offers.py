"""OFFERS-TARGET-SEARCH: offers to the human team start from front-office targets
(docs/agents/tasks/offers-target-search.md)."""
import os
import random
import unittest
from contextlib import ExitStack
from unittest.mock import MagicMock, patch

from nba_gm_data import trade_targets as tt
from nba_gm_data import trade_user_offers as tuo
from nba_gm_data import transactions as tx

from test_trade_targets import league, row

CONFIG = {"decision": {}}


def human_league(window_phase, *, reasons=None, extra_rows=(), wants=None):
    """Team 'x' is the human team; team 'y' is an AI team on the rise. ``reasons``: {player id: [sell reasons]}."""
    canonical = league(window_phase, extra_rows=extra_rows)
    canonical["_human_team_ids"] = ["x"]
    if wants is not None:
        canonical["team_trade_wants"] = {"x": {"entries": wants}}
    by_team = {}
    for pid, why in (reasons or {}).items():
        team = canonical["_trade_target_memo"]["rows"][pid]["team_id"]
        by_team.setdefault(team, {})[pid] = list(why)
    canonical["_test_sell_reasons"] = by_team
    return canonical


def pairings(canonical, *, ask=50.0, value=55.0, depth=2):
    """Pairings with the price functions replaced: every player asked at ``ask`` and worth ``value`` to the buyer."""
    with ExitStack() as stack:
        stack.enter_context(patch.object(tt, "asking_price", return_value={"ask": ask, "threshold": 1.5, "own": ask,
                                                                           "tax": 0.0, "personality": 0.0}))
        stack.enter_context(patch.object(tt, "buyer_value", return_value=value))
        stack.enter_context(patch.object(tt, "trade_surplus", return_value=0.0))
        stack.enter_context(patch.object(tt, "team_sell_reasons",
                                         side_effect=lambda c, team: c["_test_sell_reasons"].get(team, {})))
        stack.enter_context(patch.object(tx, "effectively_untouchable", return_value=False))
        stack.enter_context(patch.object(tx, "re_trade_hold", return_value={}))
        return tuo.user_offer_pairings(canonical, ["x"], set(), depth, CONFIG, random.Random(3))


class PairingTests(unittest.TestCase):
    def test_an_ai_team_asks_about_a_human_player_who_fits_one_of_its_targets(self):
        canonical = human_league("rebuilding", reasons={"x1": ["gm_listed"]})
        found = pairings(canonical)
        wanted = [p for p in found if p["direction"] == "wanted"]
        self.assertTrue(wanted)
        for pairing in wanted:
            self.assertEqual(pairing["buyer_id"], "y")
            self.assertEqual(pairing["row"]["team_id"], "x")
            self.assertEqual(pairing["target"]["team_id"], "y")   # the reason is the AI team's own target
        self.assertIn("x1", {p["row"]["id"] for p in wanted})     # the listed veteran a rising team buys from a seller
        self.assertIn("seller_veteran", {p["target"]["key"] for p in wanted if p["row"]["id"] == "x1"})

    def test_a_target_that_needs_a_reason_to_sell_skips_players_with_none(self):
        found = pairings(human_league("rebuilding"))
        keys = {p["target"]["key"] for p in found if p["direction"] == "wanted"}
        self.assertNotIn("seller_veteran", keys)
        self.assertNotIn("backup", keys)

    def test_a_young_piece_is_asked_about_only_when_the_human_team_has_a_reason_to_move_him(self):
        kid = row("kid", "x", age=22.0, on_court=66.0, minutes=20.0)
        quiet = pairings(human_league("rebuilding", extra_rows=[kid]))
        self.assertNotIn("kid", {p["row"]["id"] for p in quiet})
        listed = pairings(human_league("rebuilding", extra_rows=[kid], reasons={"kid": ["gm_listed"]}))
        self.assertIn("kid", {p["row"]["id"] for p in listed if p["direction"] == "wanted"})

    def test_an_ai_team_offers_a_player_the_human_roster_needs(self):
        prospect = row("pro", "y", age=21.0, on_court=66.0, minutes=8.0, development=12.0, salary=4e6)
        found = pairings(human_league("rebuilding", extra_rows=[prospect], reasons={"pro": ["blocked_prospect"]}))
        offered = [p for p in found if p["direction"] == "offered"]
        self.assertIn("pro", {p["row"]["id"] for p in offered})
        for pairing in offered:
            self.assertEqual(pairing["buyer_id"], "x")            # the human team is the buyer in this direction
            self.assertEqual(pairing["row"]["team_id"], "y")

    def test_prices_that_cannot_meet_are_not_pursued(self):
        canonical = human_league("rebuilding", reasons={"x1": ["gm_listed"]})
        self.assertEqual(pairings(canonical, ask=80.0, value=50.0), [])

    def test_stated_wants_come_first_and_say_so(self):
        want = {"id": "w1", "kind": "player", "positions": [], "conditions": []}
        canonical = human_league("rebuilding", wants=[want], reasons={"y3": ["position_surplus"]})
        match = lambda c, team, w, asset, **kw: {"score": 1.0 if asset["id"] == "y3" else 0.0}
        with patch("nba_gm_data.trade_wants.match_want", side_effect=match):
            found = pairings(canonical)
        stated = [p for p in found if p["target"]["key"] == "stated_want"]
        self.assertEqual([p["row"]["id"] for p in stated], ["y3"])
        self.assertEqual(stated[0]["rank"], tuo.WANT_RANK)
        self.assertEqual(stated[0]["direction"], "offered")
        text = tuo.offer_reasons(canonical, stated[0])["text"]
        self.assertIn("he matches a want you listed", text)
        self.assertIn("a surplus at his position", text)

    def test_a_picks_want_is_not_a_player_target(self):
        canonical = human_league("rebuilding", wants=[{"id": "w1", "kind": "picks", "round": 1, "from": 1, "through": 3}])
        self.assertEqual(tuo.stated_want_targets(canonical, "x"), [])

    def test_no_cold_calls_for_a_contending_human_teams_star(self):
        canonical = human_league("peak")
        star = dict(canonical["_trade_target_memo"]["rows"]["x0"], on_court=80.0, value=85.0)
        self.assertTrue(tuo._cold_call_refused(canonical, "y", star, []))
        self.assertFalse(tuo._cold_call_refused(canonical, "y", star, ["gm_listed"]))       # he is available
        self.assertFalse(tuo._cold_call_refused(human_league("rebuilding"), "y", star, []))  # not a contender

    def test_franchise_level_players_draw_rare_calls_on_any_human_team(self):
        # TRADE-USER-FREEDOM: other teams want the user's franchise player, but only an urgent buyer high on him calls,
        # whatever the user's window; one the user put on the block is open to everyone.
        canonical = human_league("rebuilding")
        star = dict(canonical["_trade_target_memo"]["rows"]["x0"], on_court=80.0, value=85.0)
        with patch.object(tx, "untouchable_standing", return_value=True):
            self.assertTrue(tuo._cold_call_refused(canonical, "y", star, []))
            self.assertFalse(tuo._cold_call_refused(canonical, "y", star, ["gm_listed"]))
            with patch("nba_gm_data.front_office.office", return_value={"id": "y"}), \
                    patch("nba_gm_data.front_office.player_opinion", return_value={"points": 2}), \
                    patch("nba_gm_data.front_office.urgency_level", return_value=0.5):
                self.assertFalse(tuo._cold_call_refused(canonical, "y", star, []))

    def test_reasons_are_plain_words(self):
        canonical = human_league("rebuilding", reasons={"x1": ["gm_listed"]})
        for pairing in pairings(canonical):
            reasons = tuo.offer_reasons(canonical, pairing)
            self.assertNotIn("_", reasons["text"])
            self.assertEqual(reasons["user_offer_direction"], pairing["direction"])
            if pairing["direction"] == "wanted":
                self.assertIn("It asked about", reasons["text"])
                self.assertEqual(reasons["buyer_team_id"], "y")


def fake_pairing(buyer, pid, team, direction="wanted"):
    return {"buyer_id": buyer, "row": row(pid, team), "direction": direction, "reasons": [], "rank": 0,
            "ask": {"ask": 40.0, "threshold": 1.5}, "buyer_value": 45.0, "buyer_minutes": 24.0, "priority": 1.0,
            "target": {"id": f"{buyer}:t", "team_id": buyer, "key": "rotation_upgrade", "label": "a wing",
                       "reason": "it is thin on the wing", "filters": {}}}


class SearchTests(unittest.TestCase):
    def run_search(self, found, **kwargs):
        canonical = human_league("rebuilding")
        canonical["teams"].append({"id": "z", "abbrev": "Z"})
        canonical["team_strategic_states"].append({"team_id": "z", "window_phase": "peak", "phase": "contending"})
        checks = []

        def decide(league_, seller, buyer, from_assets, to_assets, **kw):
            checks.append((seller, buyer, from_assets[0]["value"]))
            return {"proposal": {"id": f"p{len(checks)}", "from_team_id": seller, "to_team_id": buyer},
                    "legality": {"status": "legal"}, "evaluations": [], "accepted_by_all": True}

        with ExitStack() as stack:
            stack.enter_context(patch.object(tuo, "user_offer_pairings", return_value=found))
            stack.enter_context(patch.object(tx, "recently_traded_player_ids", return_value=set()))
            stack.enter_context(patch.object(tx, "contract_for_player", return_value=None))
            stack.enter_context(patch.object(tx, "buyer_offer_packages_for_value",
                                             return_value=[{"assets": [{"kind": "player", "value": "filler"}]}]))
            stack.enter_context(patch.object(tt, "ranked_packages", side_effect=lambda c, p, options, *a, **k: options))
            stack.enter_context(patch.object(tx, "evaluate_trade_decision", side_effect=decide))
            stack.enter_context(patch.object(tx, "candidate_from_decision", side_effect=lambda report: dict(report)))
            stack.enter_context(patch.object(tx, "ai_trade_candidate_accepted", return_value=True))
            stack.enter_context(patch.object(tx, "prepare_retained_offers", side_effect=lambda c, proposals, *a, **k: proposals))
            stack.enter_context(patch("nba_gm_data.front_office.with_market_reasons", side_effect=lambda c, candidate: candidate))
            result = tuo.target_driven_user_offers(canonical, "2027-01-20", "2027-01-20", seed=1, limit=12,
                                                   config=CONFIG, search_depth=2, user_ids={"x"}, **kwargs)
        return result, checks

    def test_it_stops_once_it_has_the_offers_the_caller_will_use(self):
        found = [fake_pairing("y", "x1", "x"), fake_pairing("z", "x2", "x"), fake_pairing("z", "x3", "x")]
        result, checks = self.run_search(found, offers_wanted=1)
        self.assertEqual(len(result["proposals"]), 1)
        self.assertEqual(len(checks), 1)   # nothing was priced after the offer it needed

    def test_one_call_a_day_from_a_front_office_and_one_offer_per_player(self):
        found = [fake_pairing("y", "x1", "x"), fake_pairing("y", "x2", "x"), fake_pairing("z", "x1", "x"),
                 fake_pairing("z", "x3", "x")]
        result, _ = self.run_search(found)
        self.assertEqual([(o["trade_reasons"]["buyer_team_id"], o["trade_reasons"]["player_id"])
                          for o in result["proposals"]], [("y", "x1"), ("z", "x3")])

    def test_every_offer_carries_its_reason(self):
        result, _ = self.run_search([fake_pairing("y", "x1", "x"), fake_pairing("x", "z4", "z", "offered")])
        self.assertEqual(len(result["proposals"]), 2)
        for offer in result["proposals"]:
            self.assertTrue(offer["trade_reasons"]["text"])
            self.assertEqual(offer["target_source"], "front_office_target")
        self.assertEqual(result["search_diagnostics"]["facilitator_attempts"], 0)

    def test_a_team_that_just_called_about_a_player_waits_before_calling_again(self):
        found = [fake_pairing("y", "x1", "x"), fake_pairing("y", "x2", "x")]
        result, _ = self.run_search(found, rested_calls={("y", "x1")})
        self.assertEqual([o["trade_reasons"]["player_id"] for o in result["proposals"]], ["x2"])
        self.assertEqual(result["search_diagnostics"]["rested_calls_skipped"], 1)


    def test_when_packages_at_the_asking_price_fail_it_builds_toward_market_value(self):
        canonical = human_league("rebuilding")
        market = [{"assets": [{"kind": "player", "value": "matching salary"}]}]
        ranked = iter([[], market])   # nothing clears at the asking price; the market-value packages do
        sent = []

        def decide(league_, seller, buyer, from_assets, to_assets, **kw):
            sent.append(to_assets)
            return {"proposal": {"id": "p1", "from_team_id": seller, "to_team_id": buyer},
                    "legality": {"status": "legal"}, "evaluations": [], "accepted_by_all": True}

        with ExitStack() as stack:
            stack.enter_context(patch.object(tuo, "user_offer_pairings", return_value=[fake_pairing("y", "x1", "x")]))
            stack.enter_context(patch.object(tx, "recently_traded_player_ids", return_value=set()))
            stack.enter_context(patch.object(tx, "contract_for_player", return_value=None))
            stack.enter_context(patch.object(tx, "buyer_offer_packages_for_value", return_value=[{"assets": []}]))
            build = stack.enter_context(patch.object(tx, "buyer_offer_package_options", return_value=market))
            screen = stack.enter_context(patch.object(tt, "ranked_packages", side_effect=lambda *a, **k: next(ranked)))
            stack.enter_context(patch.object(tx, "evaluate_trade_decision", side_effect=decide))
            stack.enter_context(patch.object(tx, "candidate_from_decision", side_effect=lambda report: dict(report)))
            stack.enter_context(patch.object(tx, "ai_trade_candidate_accepted", return_value=True))
            stack.enter_context(patch.object(tx, "prepare_retained_offers", side_effect=lambda c, proposals, *a, **k: proposals))
            stack.enter_context(patch("nba_gm_data.front_office.with_market_reasons", side_effect=lambda c, candidate: candidate))
            result = tuo.target_driven_user_offers(canonical, "2027-01-20", "2027-01-20", seed=1, limit=12,
                                                   config=CONFIG, search_depth=2, user_ids={"x"})
        self.assertEqual(build.call_count, 1)
        self.assertEqual(result["search_diagnostics"]["market_value_builds"], 1)
        self.assertEqual(sent, [market[0]["assets"]])
        # The human team's own roster plan is not pre-judged (the acceptance check does not judge it either).
        self.assertTrue(all("x" in call.kwargs["plan_exempt"] for call in screen.call_args_list))


    def test_after_a_refused_pick_spend_the_next_package_sent_has_fewer_picks(self):
        canonical = human_league("rebuilding")
        pick = lambda n: {"kind": "pick", "value": f"k{n}"}
        swap = {"assets": [{"kind": "player", "value": "bench"}]}
        ranked = [{"assets": [{"kind": "player", "value": "bench"}, pick(1)]},
                  {"assets": [{"kind": "player", "value": "other"}, pick(2)]}, swap]
        sent = []

        def decide(league_, seller, buyer, from_assets, to_assets, **kw):
            sent.append(to_assets)
            picks = any(a["kind"] == "pick" for a in to_assets)
            return {"proposal": {"id": f"p{len(sent)}", "from_team_id": seller, "to_team_id": buyer},
                    "legality": {"status": "legal"}, "accepted_by_all": not picks,
                    "evaluations": [{"perspective_team_id": buyer, "decision": "reject_pick_investment"}] if picks else []}

        with ExitStack() as stack:
            stack.enter_context(patch.object(tuo, "user_offer_pairings", return_value=[fake_pairing("y", "x1", "x")]))
            stack.enter_context(patch.object(tx, "recently_traded_player_ids", return_value=set()))
            stack.enter_context(patch.object(tx, "contract_for_player", return_value=None))
            stack.enter_context(patch.object(tx, "buyer_offer_packages_for_value", return_value=ranked))
            stack.enter_context(patch.object(tt, "ranked_packages", return_value=ranked))
            stack.enter_context(patch.object(tx, "evaluate_trade_decision", side_effect=decide))
            stack.enter_context(patch.object(tx, "candidate_from_decision", side_effect=lambda report: dict(report)))
            stack.enter_context(patch.object(tx, "ai_trade_candidate_accepted", side_effect=lambda c, cand: cand["accepted_by_all"]))
            stack.enter_context(patch.object(tx, "prepare_retained_offers", side_effect=lambda c, proposals, *a, **k: proposals))
            stack.enter_context(patch("nba_gm_data.front_office.with_market_reasons", side_effect=lambda c, candidate: candidate))
            result = tuo.target_driven_user_offers(canonical, "2027-01-20", "2027-01-20", seed=1, limit=12,
                                                   config=CONFIG, search_depth=2, user_ids={"x"})
        self.assertEqual(sent, [ranked[0]["assets"], swap["assets"]])   # the second pick package was not sent
        self.assertEqual(len(result["proposals"]), 1)
        self.assertEqual(result["search_diagnostics"]["pick_spend_skipped"], 1)


class PlanExemptTests(unittest.TestCase):
    """The quick screen's two roster-plan rules are a front office's own judgement; the human team makes its own."""

    def test_a_competing_human_seller_may_be_offered_picks_for_a_rotation_player(self):
        canonical = human_league("peak")
        pairing = {"row": canonical["_trade_target_memo"]["rows"]["x0"], "buyer_id": "y", "buyer_minutes": 30.0}
        picks_only = [{"kind": "pick", "id": "k"}]
        with patch.object(tx, "premium_return_issue", return_value=False):
            self.assertFalse(tt.package_fits_rules(canonical, pairing, picks_only))       # an AI contender would refuse
            self.assertTrue(tt.package_fits_rules(canonical, pairing, picks_only, plan_exempt={"x"}))

    def test_a_human_buyer_may_spend_picks_on_a_bench_player(self):
        canonical = human_league("rebuilding")
        pairing = {"row": canonical["_trade_target_memo"]["rows"]["y8"], "buyer_id": "x", "buyer_minutes": 10.0}
        picks = [{"kind": "pick", "id": "k"}]
        with patch.object(tx, "premium_return_issue", return_value=False), \
                patch.object(tx, "package_value_for_team", return_value=50.0), \
                patch.object(tt, "quick_capital_limit", return_value=5.0):
            self.assertFalse(tt.package_fits_rules(canonical, pairing, picks))            # an AI buyer's limit
            self.assertTrue(tt.package_fits_rules(canonical, pairing, picks, plan_exempt={"x"}))

    def test_the_premium_return_rule_still_applies_to_the_human_team(self):
        canonical = human_league("peak")
        pairing = {"row": canonical["_trade_target_memo"]["rows"]["x0"], "buyer_id": "y", "buyer_minutes": 30.0}
        with patch.object(tx, "premium_return_issue", return_value=True):
            self.assertFalse(tt.package_fits_rules(canonical, pairing, [], plan_exempt={"x", "y"}))


class RecentCallTests(unittest.TestCase):
    def test_recent_calls_come_from_the_inbox(self):
        def offer(day, other, pid, named=True):
            return {"offer_context": {"created_date": day},
                    "proposal": {"from_team_id": "x", "to_team_id": other,
                                 "from_assets": [{"kind": "player", "id": pid}], "to_assets": [{"kind": "pick", "id": "k"}]},
                    "trade_reasons": {"player_id": pid} if named else {}}
        save = {"meta": {"user_team_id": "x"},
                "user_trade_offers": [offer("2027-01-18", "y", "x1"), offer("2027-01-02", "z", "x2"),
                                      offer("2027-01-20", "z", "x3", named=False)]}
        self.assertEqual(tuo.recent_calls(save, "2027-01-20"), {("y", "x1"), ("z", "x3")})
        self.assertEqual(tuo.recent_calls(save, "not a date"), set())


class DispatchTests(unittest.TestCase):
    def league(self):
        return {"meta": {"current_date": "2027-01-20"}, "teams": [], "players": [], "trade_block_entries": [],
                "_human_team_ids": ["x"]}

    def test_user_offers_use_the_target_search_by_default(self):
        review = MagicMock()
        review.prepare.return_value = self.league()
        with patch.dict(os.environ, {}, clear=False), \
                patch.object(tuo, "target_driven_user_offers", return_value={"proposals": []}) as search:
            os.environ.pop("NBA_GM_USER_OFFER_SEARCH", None)
            tx.simulate_ai_trades({}, "2027-01-20", "2027-01-20", seed=1, involving_team_ids={"x"}, review=review,
                                  search_depth=2, offers_wanted=2)
        self.assertEqual(search.call_args.kwargs["user_ids"], {"x"})
        self.assertEqual(search.call_args.kwargs["offers_wanted"], 2)

    def test_the_old_listed_search_is_still_reachable_for_comparison_runs(self):
        review = MagicMock()
        review.prepare.return_value = self.league()
        with patch.dict(os.environ, {"NBA_GM_USER_OFFER_SEARCH": "listed"}), \
                patch.object(tuo, "target_driven_user_offers") as search, \
                patch.object(tx, "recently_traded_player_ids", return_value=set()):
            result = tx.simulate_ai_trades({}, "2027-01-20", "2027-01-20", seed=1, involving_team_ids={"x"}, review=review)
        search.assert_not_called()
        self.assertEqual(result["proposals"], [])


if __name__ == "__main__":
    unittest.main()
