"""PASS61-STALE: the league's change journal and the server's re-check before a trade (league_changes.py,
docs/agents/tasks/pass61-1215-stale.md).

Every save write notes what changed hands (players, picks, pick-swap rights, retirements) with one counter step; the
page asks what moved since its counter and redraws only the trade screens whose pieces moved. Before a trade the page
brings back as agreed goes through, the server checks it again on today's league: a stale screen can never complete a
trade."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import league_changes as lc
from nba_gm_data.save import load_save, write_save

CANON = {
    "teams": [{"id": "team_was", "abbrev": "WAS"}, {"id": "team_tor", "abbrev": "TOR"}, {"id": "team_den", "abbrev": "DEN"},
              {"id": "team_ind", "abbrev": "IND"}],
    "players": [{"id": "p_fall", "name": "Efe Fall II", "team_id": "team_was"}, {"id": "p_cut", "name": "Cal Cut", "team_id": "team_was"},
                {"id": "p_fa", "name": "Free Agent", "team_id": None}, {"id": "p_old", "name": "Old Timer", "team_id": "team_den"}],
    "draft_picks": [{"id": "pick_future-ind-2037-1-own", "original_team_id": "team_ind", "current_owner_team_id": "team_was"}],
}


def fixture(date="2027-02-05"):
    return {"version": "league_save_v1", "meta": {"id": "fixture", "season": "2026-27", "user_team_id": "team_was"},
            "state": {"current_date": date}}


def trade_log(ident="t1"):
    return {"id": ident, "transaction_type": "trade", "teams": ["team_was", "team_tor"], "date": "2027-02-05",
            "assets": {"from_assets": [{"kind": "player", "id": "p_fall", "label": "Efe Fall II"},
                                       {"kind": "pick", "id": "pick_future-ind-2037-1-own", "label": "2037 R1 IND (owned by WAS)"}],
                       "to_assets": []}}


class JournalTests(unittest.TestCase):
    def test_moves_say_what_changed_hands_and_why(self):
        before = {"roster_overrides": {"p_old": "team_den"}, "draft_pick_overrides": {},
                  "pick_obligations": [{"id": "swap1", "type": "pick_swap", "status": "active", "current_rights_holder_team_id": "team_was"}]}
        after = {"roster_overrides": {"p_old": "team_den", "p_fall": "team_tor", "p_cut": None, "p_fa": "team_den"},
                 "draft_pick_overrides": {"pick_future-ind-2037-1-own": "team_tor", "pick_future-was-2027-2-own": "used_draft_pick"},
                 "pick_obligations": [{"id": "swap1", "type": "pick_swap", "status": "active", "current_rights_holder_team_id": "team_den"}],
                 "retired_player_ids": ["p_old"],
                 "transaction_logs": [trade_log(),
                                      {"id": "c1", "transaction_type": "roster_cut", "assets": {"player_id": "p_cut", "name": "Cal Cut"}},
                                      {"id": "s1", "transaction_type": "free_agent_signing", "assets": {"player_id": "p_fa", "name": "Free Agent"}}]}
        found = {(entry["kind"], entry["id"]): entry for entry in lc.moves(before, after)}
        self.assertEqual(found[("player", "p_fall")], {"kind": "player", "id": "p_fall", "from": "team_was", "to": "team_tor", "why": "trade", "name": "Efe Fall II"})
        self.assertEqual(found[("pick", "pick_future-ind-2037-1-own")]["name"], "2037 R1 IND", "the label without its owner")
        self.assertEqual(found[("player", "p_cut")]["why"], "waived")
        self.assertIsNone(found[("player", "p_cut")]["to"])
        self.assertEqual(found[("player", "p_fa")]["why"], "signed")
        self.assertEqual(found[("pick", "pick_future-was-2027-2-own")]["why"], "drafted")
        self.assertEqual(found[("swap", "swap1")]["from"], "team_was")
        self.assertEqual(found[("swap", "swap1")]["to"], "team_den")
        self.assertEqual(found[("player", "p_old")]["to"], "retired")
        self.assertEqual(lc.moves(after, after), [], "nothing moved: nothing noted")

    def test_write_save_keeps_the_journal_one_step_per_write_that_moves_something(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "j.json"
            save = fixture()
            write_save(path, save)
            self.assertEqual(lc.seq_of(path), 0)
            save = load_save(path)
            save["roster_overrides"] = {"p_fall": "team_tor"}
            save["draft_pick_overrides"] = {"pick_future-ind-2037-1-own": "team_tor"}
            save["transaction_logs"] = [trade_log()]
            write_save(path, save)
            self.assertEqual(lc.seq_of(path), 1)
            journal = load_save(path)["league_changes"]
            self.assertEqual({(e["kind"], e["id"], e["seq"], e["date"]) for e in journal["entries"]},
                             {("player", "p_fall", 1, "2027-02-05"), ("pick", "pick_future-ind-2037-1-own", 1, "2027-02-05")})
            # A write that moves nothing (a setting, a sim day without moves) leaves the counter where it was.
            save = load_save(path)
            save["meta"]["note"] = "x"
            write_save(path, save)
            self.assertEqual(lc.seq_of(path), 1)
            lc._JOURNALS.clear()   # read from the file, not the kept copy
            self.assertEqual(lc.seq_of(path), 1)

    def test_journal_keeps_the_latest_entries_only(self):
        # Steps 2 and 3 fill the journal; a write that moves one more piece pushes step 2 out. It goes whole: a step cut
        # in half would give a page at counter 1 a partial list with no reset (PASS61 review).
        half = lc.KEEP // 2
        previous = {"league_changes": {"seq": 3, "entries": [{"seq": 2, "kind": "player", "id": f"a{i}"} for i in range(half)]
                                       + [{"seq": 3, "kind": "player", "id": f"b{i}"} for i in range(lc.KEEP - half)]},
                    "roster_overrides": {}}
        working = {"roster_overrides": {"p_new": "team_den"}, "state": {"current_date": "2027-02-06"}}
        journal = lc.note_write(previous, working)
        self.assertEqual(journal["seq"], 4)
        self.assertEqual([entry["seq"] for entry in journal["entries"]], [3] * (lc.KEEP - half) + [4])
        self.assertEqual(journal["entries"][-1]["id"], "p_new")
        self.assertIs(working["league_changes"], journal)

    def test_a_step_bigger_than_the_journal_resets_the_pages_behind_it(self):
        entries = [{"seq": 4, "kind": "player", "id": "x"}] + [{"seq": 5, "kind": "player", "id": f"p{i}"} for i in range(lc.KEEP + 3)]
        self.assertEqual(lc._trim(entries), [], "step 5 alone is more than the journal keeps")
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "big.json"
            path.write_text("{}")
            lc.remember(path, {"seq": 5, "entries": []})
            self.assertTrue(lc.changes_since(CANON, path, 4)["reset"], "a page one step behind reads everything again")
            self.assertEqual(lc.changes_since(CANON, path, 5), {"seq": 5, "reset": False, "changes": []})

    def test_a_journal_that_cannot_be_built_never_costs_the_save(self):
        previous = {"league_changes": {"seq": 2, "entries": []}}
        with patch.object(lc, "moves", side_effect=RuntimeError("boom")):
            journal = lc.note_write(previous, {})
        self.assertEqual(journal["seq"], 2)


class ChangesReadTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "r.json"
        self.path.write_text("{}")
        lc.remember(self.path, {"seq": 5, "entries": [
            {"seq": 4, "date": "2027-02-04", "kind": "player", "id": "p_cut", "from": None, "to": None, "why": "waived"},
            {"seq": 5, "date": "2027-02-05", "kind": "player", "id": "p_fall", "from": "team_was", "to": "team_tor", "why": "trade", "name": "Efe Fall II"},
            {"seq": 5, "date": "2027-02-05", "kind": "pick", "id": "pick_future-ind-2037-1-own", "from": None, "to": "team_den", "why": "trade"},
            {"seq": 5, "date": "2027-02-05", "kind": "swap", "id": "swap1", "from": "team_was", "to": "team_den", "why": "trade", "name": "2030 R1 WAS/DEN"}]})

    def test_changes_since_a_counter_in_plain_words_with_team_abbreviations(self):
        out = lc.changes_since(CANON, self.path, 4)
        self.assertEqual(out["seq"], 5)
        self.assertFalse(out["reset"])
        words = [change["words"] for change in out["changes"]]
        self.assertEqual(words, ["Efe Fall II was traded to TOR", "2037 R1 IND went to DEN in a trade", "The 2030 R1 WAS/DEN swap went to DEN in a trade"])
        fall = out["changes"][0]
        self.assertEqual((fall["from"], fall["to"], fall["teams"]), ("WAS", "TOR", ["WAS", "TOR"]))
        pick = out["changes"][1]
        self.assertEqual(pick["from"], "WAS", "a first move's team comes from the league")
        self.assertEqual(pick["teams"], ["WAS", "DEN"])

    def test_a_waived_player_says_by_whom(self):
        out = lc.changes_since(CANON, self.path, 3)
        self.assertEqual(out["changes"][0]["words"], "Cal Cut was waived by WAS")
        self.assertEqual(out["changes"][0]["teams"], ["WAS"])

    def test_reset_when_the_page_is_ahead_or_further_behind_than_kept(self):
        self.assertTrue(lc.changes_since(CANON, self.path, 9)["reset"], "a restored save: the page is ahead")
        self.assertTrue(lc.changes_since(CANON, self.path, 1)["reset"], "older than the journal keeps")
        self.assertFalse(lc.changes_since(CANON, self.path, 3)["reset"])
        self.assertEqual(lc.changes_since(CANON, self.path, 5)["changes"], [])

    def test_words_for_each_kind_of_move(self):
        teams = {"team_was": "WAS", "team_den": "DEN"}
        self.assertEqual(lc.words({"kind": "player", "name": "A", "to": "retired"}, teams), "A retired")
        self.assertEqual(lc.words({"kind": "player", "name": "A", "to": "team_den", "why": "claim"}, teams), "A was claimed off waivers by DEN")
        self.assertEqual(lc.words({"kind": "player", "name": "A", "to": "team_den", "why": "signed"}, teams), "A signed with DEN")
        self.assertEqual(lc.words({"kind": "player", "name": "A", "to": "team_den", "why": "drafted"}, teams), "A was drafted by DEN")
        self.assertEqual(lc.words({"kind": "player", "name": "A", "to": None, "from": None}, teams), "A is a free agent now")
        self.assertEqual(lc.words({"kind": "pick", "name": "2031 R1 WAS", "to": "used_draft_pick"}, teams), "2031 R1 WAS was used in the draft")
        self.assertEqual(lc.words({"kind": "swap", "name": "2030 R1", "to": "used"}, teams), "The 2030 R1 swap is no longer in force")
        self.assertEqual(lc._pick_name("pick_future-ind-2037-1-own"), "2037 R1 IND")

    def test_counter_on_answers_is_per_request(self):
        lc.forget()
        self.assertIsNone(lc.take())
        lc.saw(self.path)
        self.assertEqual(lc.take(), 5)
        self.assertIsNone(lc.take(), "taken once")
        lc.saw(None)
        self.assertIsNone(lc.take())


class RecheckTests(unittest.TestCase):
    """The deal the page brings back as agreed is checked again with the engine's own re-check of a kept offer."""

    def candidate(self, **extra):
        return {"proposal": {"id": "x", "from_team_id": "team_was", "to_team_id": "team_den",
                             "from_assets": [{"kind": "player", "id": "p_fall"}], "to_assets": [{"kind": "player", "id": "p_old"}]},
                "legality": {"status": "legal"}, "accepted_by_all": True, "evaluation_seed": 7,
                "evaluations": [{"perspective_team_id": "team_den", "accepted": True}], **extra}

    def fresh(self, legal=True, yes=True, issues=()):
        return {"proposal": self.candidate()["proposal"], "legality": {"status": "legal" if legal else "illegal", "issues": list(issues)},
                "evaluations": [{"perspective_team_id": "team_den", "accepted": yes}]}

    def run_check(self, fresh, candidate=None, trusted=False):
        save = fixture()
        with patch("nba_gm_data.transactions.prepare_ai_trade_candidate", return_value=fresh) as prepared:
            out = lc.recheck_user_trade(CANON, save, candidate or self.candidate(), "team_was", "2027-02-05", trusted=trusted)
        return out, prepared

    def test_still_agreed_runs_the_deal_checked_here(self):
        fresh = self.fresh()
        out, prepared = self.run_check(fresh)
        self.assertIsNone(out["refusal"])
        self.assertIs(out["candidate"], fresh, "the trade that runs is the one checked on the server, never the page's copy")
        self.assertEqual(prepared.call_args.kwargs["seed"], 7, "the same seed that showed the yes")

    def test_a_partner_that_no_longer_agrees_refuses_in_plain_words(self):
        out, _ = self.run_check(self.fresh(yes=False))
        self.assertEqual(out["refusal"], "DEN won't do this deal now. Things have changed since it was checked.")

    def test_a_deal_that_broke_a_rule_says_which_without_internal_names(self):
        out, _ = self.run_check(self.fresh(legal=False, issues=["Pick pick_future-ind-2037-1-own is not owned by WAS."]))
        self.assertTrue(out["refusal"].startswith("It can't go through anymore."))
        self.assertNotIn("pick_future", out["refusal"])

    def test_the_pages_acceptance_override_is_never_trusted(self):
        forged = self.candidate(ai_acceptance_override={"team_den": True})
        _, prepared = self.run_check(self.fresh(), candidate=forged)
        self.assertNotIn("ai_acceptance_override", prepared.call_args.args[1])
        _, prepared = self.run_check(self.fresh(), candidate=forged, trusted=True)
        self.assertIn("ai_acceptance_override", prepared.call_args.args[1], "an offer from the save keeps its own yes")

    def test_a_deal_with_no_computer_team_is_left_to_the_people_in_it(self):
        with patch("nba_gm_data.trade_offers.partner_ids", return_value=[]):
            out, prepared = self.run_check(self.fresh())
        self.assertEqual(out, {"candidate": None, "refusal": None})
        prepared.assert_not_called()

    def test_an_offer_is_asked_again_only_when_its_team_moved_since_it_was_made(self):
        save = fixture()
        save["league_changes"] = {"seq": 2, "entries": [
            {"seq": 1, "date": "2027-02-01", "kind": "player", "id": "a", "from": "team_den", "to": "team_ind"},
            {"seq": 2, "date": "2027-02-05", "kind": "player", "id": "b", "from": "team_tor", "to": "team_ind"}]}
        offer = {"proposal": {"from_team_id": "team_den", "to_team_id": "team_was", "from_assets": [], "to_assets": []},
                 "offer_context": {"created_date": "2027-02-03"}}
        self.assertFalse(lc.offer_needs_recheck(save, offer), "DEN's move came before its offer")
        offer["offer_context"]["created_date"] = "2027-01-30"
        self.assertTrue(lc.offer_needs_recheck(save, offer))
        with patch.object(lc, "recheck_user_trade", return_value={"candidate": {}, "refusal": "DEN won't do this deal now. Things have changed since it was checked."}), \
             patch("nba_gm_data.trade_offers._abbrev", side_effect=lambda active, team: team.replace("team_", "").upper()):
            said = lc.offer_still_agreed(CANON, save, offer, "team_was", "2027-02-05")
        self.assertEqual(said, "DEN changed course after a move of their own: that offer is off.")

    # PASS61 review: a computer team's own three-team offer, made under the bounded rule (a main team's narrow plain no
    # still counts as yes, multi_team_trades.bounded_multi_team_accept), is judged by that rule, as the trade is.
    def three_team(self, **extra):
        legs = [{"from_team_id": "team_was", "to_team_id": "team_den", "assets": [{"kind": "player", "id": "p_fall"}]},
                {"from_team_id": "team_den", "to_team_id": "team_ind", "assets": [{"kind": "player", "id": "p_old"}]},
                {"from_team_id": "team_ind", "to_team_id": "team_was", "assets": [{"kind": "pick", "id": "pick_future-ind-2037-1-own"}]}]
        return {"proposal": {"id": "m", "transfers": legs}, "legality": {"status": "legal"}, "evaluation_seed": 7,
                "evaluations": [{"perspective_team_id": "team_den", "accepted": True},
                                {"perspective_team_id": "team_ind", "accepted": False}], **extra}

    def test_a_three_team_offer_made_under_the_bounded_rule_is_judged_by_it(self):
        offer = self.three_team(bounded_ai_acceptance=True, joiner_team_ids=["team_tor"])
        fresh = self.three_team()   # IND's plain check says no, narrowly
        with patch("nba_gm_data.multi_team_trades.bounded_multi_team_accept", return_value=True) as bounded:
            out, _ = self.run_check(fresh, candidate=offer, trusted=True)
        self.assertIsNone(out["refusal"], "the rule it was made under still says yes")
        self.assertEqual(bounded.call_args.args[2], {"team_tor"}, "its joining teams, as the trade path passes them")
        with patch("nba_gm_data.multi_team_trades.bounded_multi_team_accept", return_value=False):
            out, _ = self.run_check(fresh, candidate=offer, trusted=True)
        self.assertEqual(out["refused"], ["team_ind"], "only the team that says no is named")
        self.assertEqual(out["refusal"], "IND won't do this deal now. Things have changed since it was checked.")

    def test_the_bounded_rule_is_never_taken_from_the_page(self):
        forged = self.three_team(bounded_ai_acceptance=True)
        with patch("nba_gm_data.multi_team_trades.bounded_multi_team_accept", return_value=True) as bounded:
            out, _ = self.run_check(self.three_team(), candidate=forged, trusted=False)
        bounded.assert_not_called()
        self.assertEqual(out["refused"], ["team_ind"])

    def test_a_changed_offer_blames_only_the_teams_that_now_say_no(self):
        save = fixture()
        offer = self.three_team(bounded_ai_acceptance=True, offer_context={"created_date": "2027-01-30"})
        refusal = {"candidate": {}, "refused": ["team_ind"],
                   "refusal": "IND won't do this deal now. Things have changed since it was checked."}
        with patch.object(lc, "recheck_user_trade", return_value=refusal), \
             patch("nba_gm_data.trade_offers._abbrev", side_effect=lambda active, team: team.replace("team_", "").upper()):
            said = lc.offer_still_agreed(CANON, save, offer, "team_was", "2027-02-05")
        self.assertEqual(said, "IND changed course after a move of their own: that offer is off.")


class ServerCounterTests(unittest.TestCase):
    """Every answer of the app server carries the counter of the league it was computed on."""

    def test_answers_carry_the_counter_and_the_changes_read_is_cheap(self):
        import http.client
        import json
        import threading
        from nba_gm_data import app_server
        with tempfile.TemporaryDirectory() as td:
            saves = Path(td) / "saves"
            saves.mkdir()
            path = saves / "counter.json"
            save = fixture()
            save["league_changes"] = {"seq": 3, "entries": [
                {"seq": 3, "date": "2027-02-05", "kind": "player", "id": "p_fall", "from": "team_was", "to": "team_tor", "why": "trade"}]}
            write_save(path, save)
            with patch.object(app_server, "load_app_canonical", return_value=CANON):
                server = app_server.make_gui_server(root=Path(td), save_dir=saves, port=0)
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                port = server.server_address[1]

                def call(method, url, body=None, token=None):
                    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
                    headers = {"Host": f"127.0.0.1:{port}"}
                    if token:
                        headers[app_server.API_TOKEN_HEADER] = token
                    data = json.dumps(body).encode() if body is not None else None
                    if data is not None:
                        headers.update({"Content-Type": "application/json", "Content-Length": str(len(data))})
                    connection.request(method, url, body=data, headers=headers)
                    reply = json.loads(connection.getresponse().read())
                    connection.close()
                    return reply

                token = call("GET", "/api/session")["token"]
                answer = call("POST", "/api/action", {"action": "league_changes", "payload": {"save_path": str(path), "since": 2}}, token)
                self.assertEqual(answer["league_seq"], 3)
                self.assertEqual(answer["result"]["seq"], 3)
                self.assertEqual([c["words"] for c in answer["result"]["changes"]], ["Efe Fall II was traded to TOR"])
                plain = call("POST", "/api/action", {"action": "list_saves", "payload": {}}, token)
                self.assertNotIn("league_seq", plain, "an answer that read no save carries no counter")
            finally:
                server.shutdown()
                server.server_close()
                worker.join(5)


class RealLeagueTests(unittest.TestCase):
    """On a real new save: a deal the other team turned down, brought back as agreed, is refused; one it agrees to
    goes through, lands in the change journal, and can't be completed a second time from the stale screen."""

    @classmethod
    def setUpClass(cls):
        from nba_gm_data.app_actions import load_app_canonical
        cls.root = Path(__file__).resolve().parents[1]
        cls.canonical = load_app_canonical(cls.root)

    def test_stale_or_forged_agreement_never_completes_a_trade(self):
        from copy import deepcopy
        from nba_gm_data import save as sv
        from nba_gm_data.app_actions import active_canonical, dispatch_app_action
        from nba_gm_data.transactions import evaluate_trade
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "recheck.json"
            sv.create_league_save(self.root, self.canonical, "WAS", path, seed=17)
            active = active_canonical(self.canonical, path)
            day = load_save(path)["state"]["current_date"]
            ids = {team["abbrev"]: team["id"] for team in active["teams"]}
            roster = lambda team: sorted(p["id"] for p in active["players"] if p.get("team_id") == ids[team])
            found = {}
            for mine in roster("WAS"):
                for theirs in roster("ATL"):
                    deal = evaluate_trade(active, ids["WAS"], ids["ATL"], [{"kind": "player", "value": mine}],
                                          [{"kind": "player", "value": theirs}], seed=7, date=day)
                    if deal["legality"]["status"] != "legal":
                        continue
                    yes = next(e for e in deal["evaluations"] if e["perspective_team_id"] == ids["ATL"])["accepted"]
                    found.setdefault("yes" if yes else "no", deal)
                    if len(found) == 2:
                        break
                if len(found) == 2:
                    break
            self.assertEqual(set(found), {"yes", "no"}, "a deal ATL takes and one it turns down")

            def apply(candidate):
                return dispatch_app_action("apply_trade_candidate", {"save_path": str(path), "candidate": candidate, "source": "builder"},
                                           root=self.root, save_dir=folder, canonical=self.canonical)

            forged = deepcopy(found["no"])
            forged["accepted_by_all"] = True
            for row in forged["evaluations"]:
                row["accepted"] = True
            refused = apply(forged)
            self.assertEqual(refused["status"], "not_applied_changed")
            self.assertEqual(refused["notes"], "ATL won't do this deal now. Things have changed since it was checked.")
            self.assertEqual(lc.seq_of(path), 0, "nothing moved")

            agreed = deepcopy(found["yes"])
            done = apply(agreed)
            self.assertEqual(done["status"], "applied", done.get("notes"))
            self.assertEqual(lc.seq_of(path), 1)
            changes = dispatch_app_action("league_changes", {"save_path": str(path), "since": 0}, root=self.root,
                                          save_dir=folder, canonical=self.canonical)["changes"]
            moved = {c["id"]: c for c in changes}
            mine, theirs = agreed["proposal"]["from_assets"][0]["id"], agreed["proposal"]["to_assets"][0]["id"]
            self.assertEqual((moved[mine]["from"], moved[mine]["to"]), ("WAS", "ATL"))
            self.assertEqual((moved[theirs]["from"], moved[theirs]["to"]), ("ATL", "WAS"))
            self.assertTrue(moved[mine]["words"].endswith("was traded to ATL"))

            again = apply(deepcopy(found["yes"]))
            self.assertEqual(again["status"], "not_applied_changed", "the same screen can't complete it twice")
            self.assertTrue(again["notes"].startswith("It can't go through anymore."), again["notes"])
            self.assertEqual(lc.seq_of(path), 1)


if __name__ == "__main__":
    unittest.main()
