"""PASS2-1213 trade help, on the small three-team league of test_multi_team_trades (runs anywhere, no save needed):

- ``transactions.evaluate_trade_team`` (one team's own answer) agrees with ``evaluate_trade_participants``;
- ``multi_team_trades.payment_picks`` never pays with a pick the payer's own swap right rests on;
- a redirect route goes through the app's normal apply path (``apply_trade_candidate_action``), and the same route
  sent again after it is stale is refused with the save left as it was;
- the page actions read what the page sends (team abbreviations, {kind, value} assets), answer in the page's shape,
  write nothing, and say plainly what is missing.
"""
from __future__ import annotations

import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import transactions as tx
from nba_gm_data.multi_team_trades import evaluate_multi_team_trade, payment_picks
from nba_gm_data.save import load_save, write_save
from tests.test_multi_team_trades import fixture, legs, no_cornerstones, saved


A33, B33 = "pick_future-a-2033-1-own", "pick_future-b-2033-1-own"


def swap_tied(data):
    """Team A holds the swap right on the 2033 A and B firsts (it may take the better of the two): A's 2033 first,
    its cheapest first, is what the right rests on."""
    data = deepcopy(data)
    data["pick_obligations"].append({
        "id": "swap-a-b-2033", "type": "pick_swap", "status": "active", "season": "2033", "round": 1,
        "team_a_pick_id": A33, "team_b_pick_id": B33, "primary_pick_id": A33, "counterparty_pick_id": B33, "receiver_team_id": "a", "original_rights_holder_team_id": "a",
        "current_rights_holder_team_id": "a", "benefit": "better"})
    return data


class Prepared(unittest.TestCase):
    def setUp(self):
        rule = no_cornerstones(); rule.start(); self.addCleanup(rule.stop)
        original = tx.with_transaction_context

        def prepared(data, config=None):
            data = deepcopy(data)
            reference = fixture("".join(t["id"] for t in data["teams"]))
            for field in ("player_asset_valuations", "team_strategic_states", "front_office_profiles", "trade_block_entries"):
                data[field] = reference[field]
            data["_strategy_model_version"] = tx.STRATEGY_MODEL_VERSION
            return original(data, config)
        context = patch.object(tx, "with_transaction_context", side_effect=prepared)
        context.start(); self.addCleanup(context.stop)


class OneTeamAnswerTest(Prepared):
    def test_agrees_with_the_whole_deal_evaluation(self):
        from types import SimpleNamespace
        data = tx.with_transaction_context(fixture())
        config = tx.default_transaction_model_config()
        packages = [legs(), [*legs()[:3], {"from_team_id": "c", "to_team_id": "a",
                                           "assets": [{"kind": "player", "value": "c3"}]}],
                    [*legs()[:3], {"from_team_id": "c", "to_team_id": "a", "assets": [{"kind": "pick", "value": "c2028r1"}]}]]
        compared = 0
        for package in packages:
            whole = evaluate_multi_team_trade(data, package, seed=3, date="2027-01-31", include_presentation=False)
            if whole["legality"]["status"] != "legal":
                continue
            proposal = SimpleNamespace(**{k: v for k, v in whole["proposal"].items() if k in {"id", "date", "transfers", "format", "team_ids"}})
            viable_all = True
            mine = {}
            for row in whole["evaluations"]:
                viable, evaluation = tx.evaluate_trade_team(data, proposal, row["perspective_team_id"], 3, config)
                viable_all &= viable
                mine[row["perspective_team_id"]] = evaluation
            compared += 1
            for row in whole["evaluations"]:
                evaluation = mine[row["perspective_team_id"]]
                if viable_all:  # every team passes the screen: the whole deal reads each team's final answer
                    self.assertEqual(bool(evaluation.accepted), bool(row["accepted"]), row["perspective_team_id"])
                    self.assertAlmostEqual(float(evaluation.net_value), float(row["net_value"]), places=6)
                    self.assertAlmostEqual(float(evaluation.acceptance_threshold), float(row["acceptance_threshold"]), places=6)
                else:
                    self.assertFalse(whole["accepted_by_all"])
        self.assertGreaterEqual(compared, 2)

    def test_screen_failure_is_reported(self):
        from types import SimpleNamespace
        data = tx.with_transaction_context(fixture())
        config = tx.default_transaction_model_config()
        # A gives its best player for C's weakest: A is far below even, so the deal stops at the screen.
        package = [{"from_team_id": "a", "to_team_id": "b", "assets": [{"kind": "player", "value": "a0"}]},
                   {"from_team_id": "b", "to_team_id": "c", "assets": [{"kind": "player", "value": "b12"}]},
                   {"from_team_id": "c", "to_team_id": "a", "assets": [{"kind": "player", "value": "c12"}]}]
        whole = evaluate_multi_team_trade(data, package, seed=3, date="2027-01-31", include_presentation=False)
        proposal = SimpleNamespace(**{k: v for k, v in whole["proposal"].items() if k in {"id", "date", "transfers", "format", "team_ids"}})
        viable, evaluation = tx.evaluate_trade_team(data, proposal, "a", 3, config)
        self.assertFalse(viable)
        self.assertFalse(evaluation.accepted)
        self.assertFalse(whole["accepted_by_all"])


class SwapTiedPaymentTest(Prepared):
    def test_a_swap_tied_first_is_never_the_payment(self):
        data = tx.with_transaction_context(swap_tied(fixture()))
        seconds = {f"pick:{p['id']}" for p in tx.tradeable_picks_for_team(data, "a") if int(p.get("round") or 0) == 2}
        picks = payment_picks(data, "a", "c", 40.0, set(seconds), allow_first=True)
        self.assertTrue(picks)
        self.assertNotIn(A33, [p["id"] for p in picks])
        # Paid alone, that pick is exactly what the trade rules refuse.
        probe = {"transfers": [{"from_team_id": "a", "to_team_id": "c", "assets": [{"kind": "pick", "id": A33}]}]}
        self.assertTrue(tx.split_swap_right_issues(data, probe))
        # Without the swap the same call pays with A's cheapest first, as before the fix.
        plain_data = tx.with_transaction_context(fixture())
        plain = payment_picks(plain_data, "a", "c", 40.0, set(seconds), allow_first=True)
        self.assertEqual([p["id"] for p in plain], [A33])


class RedirectApplyTest(Prepared):
    """A route the redirect search returns goes through the app's normal apply path; sent again once stale, the
    apply says no and changes nothing."""

    def test_route_applies_then_refuses_when_stale(self):
        from nba_gm_data import app_actions as aa
        from nba_gm_data.trade_redirect import find_redirects
        data = fixture("abcd")
        data["_human_team_ids"] = ["a"]
        deal = {"proposal": {"from_team_id": "a", "to_team_id": "b", "date": "2027-01-31",
                             "from_assets": [{"kind": "player", "id": "a1"}, {"kind": "player", "id": "a2"}],
                             "to_assets": [{"kind": "player", "id": "b1"}, {"kind": "player", "id": "b2"}]}}
        result = find_redirects(tx.with_transaction_context(data), deal, "a", "b1", date="2027-01-31")
        self.assertIn(result["status"], {"found", "none"})
        if result["status"] != "found":
            self.skipTest(f"no route on the toy league: {result.get('text')}")
        route = result["routes"][0]
        self.assertNotIn("b1", [a["value"] for leg in route["legs"] if leg["to_team_id"] == "a" for a in leg["assets"]])
        candidate = evaluate_multi_team_trade(data, route["legs"], pick_rules=route["pick_rules"] or None, date="2027-01-31")
        # Every computer team says yes (the user's own evaluation is the GM's call, as in the builder).
        self.assertTrue(all(e["accepted"] for e in candidate["evaluations"] if e["perspective_team_id"] != "a"))
        state = saved(candidate)
        state["meta"]["user_team_id"] = "a"
        state["pending_trade_proposals"] = []
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "career.json"
            write_save(path, state)
            with patch.object(aa, "ensure_league_save_defaults", side_effect=lambda s, *_: s), \
                    patch.object(aa, "active_canonical", return_value=data), \
                    patch.object(aa, "home_payload", return_value={}):
                applied = aa.apply_trade_candidate_action(data, path, {"candidate": json.loads(json.dumps(candidate))})
                self.assertEqual(applied["status"], "applied", applied)
                after = load_save(path)
                self.assertEqual(after["roster_overrides"].get("b1"), route["team_id"])
                before = path.read_bytes()
                # The league has moved on (b1 is no longer on B): the same route is refused, nothing is written.
                moved = deepcopy(data)
                for player in moved["players"]:
                    if player["id"] == "b1":
                        player["team_id"] = route["team_id"]
                with patch.object(aa, "active_canonical", return_value=moved):
                    again = aa.apply_trade_candidate_action(moved, path, {"candidate": json.loads(json.dumps(candidate))})
                self.assertNotEqual(again["status"], "applied")
                self.assertEqual(path.read_bytes(), before)


class TradeHelpActionTest(Prepared):
    """The two page actions: read-only, the page's own payload shapes, plain errors."""

    DEAL = {"candidate": {"proposal": {"from_team_id": "A", "to_team_id": "B",
                                       "from_assets": [{"kind": "player", "value": "a1"}, {"kind": "player", "value": "a2"}],
                                       "to_assets": [{"kind": "player", "value": "b1"}, {"kind": "player", "value": "b2"}]}}}

    def run_action(self, name, payload):
        from nba_gm_data import app_actions as aa
        from nba_gm_data.trade_help_actions import trade_help_action
        data = fixture("abcd")
        data["_human_team_ids"] = ["a"]
        active = tx.with_transaction_context(data)
        state = {"meta": {"user_team_id": "a"}, "state": {"current_date": "2027-01-31"}}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "career.json"
            path.write_text("{}")
            with patch.object(aa, "dashboard_read_context", return_value={"save": state}), \
                    patch.object(aa, "transaction_read_active", return_value=active):
                result = trade_help_action(name, data, path, payload)
            self.assertEqual(path.read_text(), "{}")  # a preview writes nothing
        return result

    def test_page_payload_shapes(self):
        from nba_gm_data.trade_help_actions import deal_from_payload
        data = fixture("abc")
        built = deal_from_payload(data, {"transfers": [{"from_team_id": "A", "to_team_id": "B", "assets": [{"kind": "pick", "value": "a2028r1"}]},
                                                       {"from_team_id": "B", "to_team_id": "C", "assets": [{"kind": "player", "value": "b1"}]}],
                                         "pick_rules": [{"pick_id": "a2028r1", "type": "protection"}]}, "2027-01-31")
        self.assertEqual([(leg["from_team_id"], leg["to_team_id"]) for leg in built["proposal"]["transfers"]], [("a", "b"), ("b", "c")])
        self.assertEqual(built["proposal"]["transfers"][0]["assets"], [{"kind": "pick", "id": "a2028r1"}])
        self.assertEqual(built["ui_pick_rules"][0]["pick_id"], "a2028r1")
        offer = deal_from_payload(data, self.DEAL, "2027-01-31")["proposal"]
        self.assertEqual((offer["from_team_id"], offer["to_team_id"]), ("a", "b"))
        self.assertEqual(offer["to_assets"][0], {"kind": "player", "id": "b1"})

    def test_redirect_answers_in_the_page_shape(self):
        view = self.run_action("trade_redirect", {**self.DEAL, "player_id": "b1"})
        self.assertIn(view["status"], {"found", "none"})
        self.assertIsInstance(view["no_suitor"], list)
        for route in view["routes"]:
            self.assertIn(route["group"], {"salary_relief", "player_back"})
            self.assertTrue(route["salary_text"])
            self.assertTrue(route["legs"])
            self.assertNotIn("b1", [a["value"] for leg in route["legs"] if leg["to_team_id"] == "a" for a in leg["assets"]])

    def test_no_reroute_when_the_partner_refuses_the_deal(self):
        """The partner's answer reads only what it sends and gets, which a reroute keeps: the search stops at once."""
        view = self.run_action("trade_redirect", {"player_id": "b0", "candidate": {"proposal": {
            "from_team_id": "A", "to_team_id": "B", "from_assets": [{"kind": "player", "value": "a10"}],
            "to_assets": [{"kind": "player", "value": "b0"}]}}})
        self.assertEqual(view["status"], "partner_refuses")
        self.assertEqual(view["routes"], [])
        self.assertIn("B doesn't take this deal", view["text"])

    def test_use_this_check_names_what_moved(self):
        fresh = self.run_action("trade_help_check", {"legs": [{"from_team_id": "A", "to_team_id": "B", "assets": [{"kind": "player", "value": "a1"}]},
                                                              {"from_team_id": "B", "to_team_id": "A", "assets": [{"kind": "pick", "value": "b2028r1"}]}]})
        self.assertEqual(fresh, {"fresh": True, "text": ""})
        stale = self.run_action("trade_help_check", {"legs": [{"from_team_id": "A", "to_team_id": "B", "assets": [{"kind": "player", "value": "b1"}]}]})
        self.assertFalse(stale["fresh"])
        self.assertEqual(stale["text"], "b1 is no longer with A.")  # the toy league names its players by id (b1 is on B)
        gone = self.run_action("trade_help_check", {"legs": [{"from_team_id": "B", "to_team_id": "A", "assets": [{"kind": "pick", "value": "a2028r1"}]}]})
        self.assertRegex(gone["text"], r"is no longer B's to trade\.$")

    def test_plain_errors(self):
        from nba_gm_data.app_actions import AppActionError
        with self.assertRaisesRegex(AppActionError, "which player"):
            self.run_action("trade_redirect", self.DEAL)
        with self.assertRaisesRegex(AppActionError, "needs a deal"):
            self.run_action("trade_pick_years", {"candidate": {"proposal": {"from_team_id": "A", "to_team_id": "B"}}})


if __name__ == "__main__":
    unittest.main()
