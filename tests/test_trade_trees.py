"""Small saved ledgers, including a diamond and a draft-night resale."""
import copy
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

from nba_gm_data.trade_trees import build_forest, read_forest
from nba_gm_data.trade_trees_export import render
from nba_gm_data.trade_trees_server import Viewer

A, B, C = "team_aaa", "team_bbb", "team_ccc"


def player(key):
    return dict(id=key, kind="player", label=key.title())


def pick(key):
    return dict(id=key, kind="pick")


def deal(key, day, got, sent, peer=B):
    return dict(id=key, date=day, transaction_type="trade", teams=[A, peer],
                assets=dict(from_assets=sent, to_assets=got))


class TradeTrees(unittest.TestCase):
    def setUp(self):
        self.u = dict(players=[], teams=[dict(abbrev=t, name=t) for t in ("AAA", "BBB", "CCC")])
        self.s = dict(meta=dict(user_team_abbrev="AAA"), state=dict(current_date="2030-11-01"),
                      roster_overrides={"rookie": A, "end": A},
                      draft_lottery_events={"2027": dict(date="2027-05-09")},
                      draft_orders={"2027": dict(draft_order=[
                          dict(pick_id="pick_bbb-2027-1", overall_pick=2),
                          dict(pick_id="pick_aaa-2027-1", overall_pick=5)])},
                      incoming_rookies=[dict(draft_year=2027, overall_pick=2, player_id="rookie",
                                             team_id=A, name="Rookie", selection_id="unrelated")])

    def first(self, *rows):
        data = build_forest(self.s, self.u, rows)
        return next(iter(data["deals"].values()))["sides"]["AAA"]["got"][0]

    def test_converging_deals_and_extra_cost(self):
        deals = build_forest(self.s, self.u, [
            deal("one", "2026-10-20", [player("a"),player("b")], [player("x")]),
            deal("two", "2027-01-01", [player("c")], [player("a")], C),
            deal("three", "2028-02-01", [player("end")], [player("b"),player("c"),player("z")]),
        ])["deals"]
        first, second, last = [d["sides"]["AAA"] for d in deals.values()]
        a, b = first["got"]
        c = second["got"][0]
        self.assertIs(deals[a["next"]]["sides"]["AAA"], second)
        self.assertEqual(b["next"], c["next"])
        self.assertEqual([x["name"] for x in last["sent"] if x["key"] not in {b["used"],c["used"]}], ["Z"])
        self.assertEqual(last["got"][0]["status"], "On roster")

    def test_three_way_and_ungraded(self):
        trade = dict(id="multi", date="2028-07-06", teams=[A,B,C], transaction_type="trade",
                     assets=dict(format="multi_team_v1", transfers=[
                         dict(from_team_id=a,to_team_id=b,assets=[player(p)])
                         for a,b,p in [(A,C,"z"),(C,B,"x"),(B,A,"y")]]))
        side = next(iter(build_forest(self.s,self.u,[trade])["deals"].values()))["sides"]["AAA"]
        self.assertEqual(side["grades"], [])
        self.assertEqual(side["sent"][0]["to"],"CCC")
        self.assertEqual(side["got"][0]["via"],"BBB")

    def test_swap_slot_player_award_and_player_moved(self):
        self.s["pick_obligations"] = [dict(id="swap",type="pick_swap",status="resolved_swap_exercised",
            current_rights_holder_team_id=A, resolved_date="2027-05-09", resolved_output_pick_id="pick_bbb-2027-1",
            resolved_remainder_pick_id="pick_aaa-2027-1")]
        self.s["league_awards"] = [dict(player_id="rookie",team_id=A,season="2027-28",label="All-Rookie")]
        first = deal("one","2027-02-03",[dict(id="swap",kind="pick_swap",season="2027",round=1)],[])
        next_deal = deal("two","2028-07-01",[player("x")],[player("rookie")],C)
        a = self.first(first,next_deal)
        self.assertEqual((a["fromSlot"], a["draft"]["number"], a["draft"]["name"]), (5,2,"Rookie"))
        self.assertEqual(a["honors"], ["All-Rookie"])
        self.assertEqual(a["to"],"CCC")
        self.s["pick_obligations"][0]["status"]="resolved_swap_not_exercised"
        self.assertNotIn("draft",self.first(first))

    def test_protected_pick_then_draft_night_trade(self):
        self.s["pick_obligations"] = [dict(id="protected",type="protected_pick",season="2027",
            status="resolved_protected_fallback_conveyed",primary_pick_id="pick_bbb-2027-1",
            fallback_pick_ids=["pick_bbb-2029-1"],sender_team_id=B,receiver_team_id=C)]
        self.s["draft_pick_overrides"]={"pick_bbb-2029-1":C}
        asset=pick("pick_bbb-2027-1")
        before=deal("early","2027-02-03",[],[asset],C)
        before["teams"][0]=B
        after=deal("late","2027-06-22",[asset],[])
        early, late=build_forest(self.s,self.u,[before,after])["deals"].values()
        self.assertEqual(early["sides"]["CCC"]["got"][0]["fallback"],"2029 BBB 1st")
        self.assertEqual(late["sides"]["AAA"]["got"][0]["draft"]["name"],"Rookie")

    def test_ranked_allocation_not_stale_pick_id(self):
        self.s["pick_obligations"]=[dict(id="pool",type="pick_swap",status="resolved_ranked_allocation",
            allocation_slot_pick_ids=["pick_aaa-2027-1"],resolved_ranked_pick_ids=["pick_bbb-2027-1"],
            resolved_date="2027-05-09")]
        self.assertEqual(self.first(deal("a","2026-11-01",[pick("pick_aaa-2027-1")],[]))["draft"]["number"],2)

    def test_leave_and_reacquire_breaks_chain(self):
        row=dict(date="2027-07-04", transaction_type="free_agent_signing", teams=[B],assets={"player_id":"p"})
        original=deal("o","2026-11-01",[player("p")],[])
        returns=deal("r","2028-02-01",[player("p")],[])
        final=deal("f","2029-01-01",[],[player("p")],C)
        a=self.first(original,row,returns,final)
        self.assertNotIn("next",a)
        self.assertEqual(a["status"],"Signed")

    def test_manifest_unchanged_and_escaped_export(self):
        trade=deal("a","2027-01-01",[player("x")],[])
        trade["assets"]["to_assets"][0]["label"]="</script><p>"
        self.s["transaction_logs"]=[trade,trade,dict(trade,id="other",status="rejected")]
        before=copy.deepcopy(self.s)
        with TemporaryDirectory() as tmp:
            p=Path(tmp)/"test.json"
            p.write_text(json.dumps(self.s))
            forest=read_forest(p,self.u)
            self.assertEqual(json.loads(p.read_text()),before)
            self.assertEqual(len(forest["deals"]),1)
            self.assertEqual(list(p.parent.iterdir()),[p])
            page=render({"test":forest})
            self.assertNotIn("</script><p>",page)
            self.assertNotIn("transaction_logs",page)
            self.assertIn("window.edition=",page)

    def test_only_projected_data_served(self):
        # Exercise the HTTP handler without opening a port.
        with TemporaryDirectory() as tmp:
            folder=Path(tmp)
            (folder/"demo.json").write_text(json.dumps(self.s))
            def request(path,host="localhost:8793"):
                out=io.BytesIO()
                conn=SimpleNamespace(makefile=lambda *args:io.BytesIO(
                    f"GET {path} HTTP/1.1\r\nHost: {host}\r\n\r\n".encode()),sendall=out.write)
                Viewer(conn,("127.0.0.1",1000),SimpleNamespace(folder=folder,server_port=8793,universe=self.u))
                return out.getvalue()
            self.assertIn(b"200 OK",request("/"))
            self.assertIn(b"demo",request("/careers"))
            data=request("/career/demo")
            self.assertIn(b'"deals"',data)
            self.assertNotIn(b"roster_overrides",data)
            self.assertIn(b"403",request("/careers","example.org"))
            self.assertIn(b"404",request("/demo.json"))
            self.assertIn(b"404",request("/assets/arenas/../../../demo.json"))
