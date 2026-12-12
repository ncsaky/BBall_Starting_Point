"""ANYTHING-ELSE-EVERYWHERE (docs/agents/tasks/anything-else-everywhere.md).

User, 2026-12-11, on the first version of "Anything else?" (it only worked when a team offered something for the
user's player): "it doesn't work when I'm buying or in three-team deals ... I would like to fix this", then "Do this
now as well".

1. **Buying.** The team named what it wants from the user; the user marks pieces of its own it would rather keep and
   the team names a different package of the user's assets it would also take (its own check, the trade rules, about
   the same value to it), or says plainly that nothing else of the user's works. The team's side stays as it was.
2. **Three-team deals.** One team's part at a time: what it sends the user, or what the user sends it. That part is
   rebuilt from the sender's other assets; the rest of the deal stays; the whole deal must pass the rule it was made
   under. In talks every ask costs patience like the first version (after the final offer it is pressing)."""
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import trade_alternatives as alt
from nba_gm_data import trade_standing as standing
from nba_gm_data import trade_talks as talks

from tests.test_trade_anything_else import BIG, GUARD, R1_2029, WING, candidate, ids, league
from tests.test_trade_talks import AI, USER, offer, opener
from tests.test_trade_talks_2 import OTHER

ROOT = Path(__file__).resolve().parents[1]
BO = {"kind": "player", "id": "u2", "label": "Bo Guard"}
CY = {"kind": "player", "id": "u3", "label": "Cy Guard"}
DOT = {"kind": "player", "id": "u4", "label": "Dot Wing"}
U2_2028 = {"kind": "pick", "id": "pick_usr_2028_2", "label": "2028 R2 USR"}
U2_2029 = {"kind": "pick", "id": "pick_usr_2029_2", "label": "2029 R2 USR"}
U1_2030 = {"kind": "pick", "id": "pick_usr_2030_1", "label": "2030 R1 USR"}
BIG_CONTRACT = {"kind": "player", "id": "o1", "label": "Big Contract"}
OTH_GUARD = {"kind": "player", "id": "o3", "label": "Oto Guard"}


def buy_league():
    canonical = league()
    canonical["players"].append({"id": "u4", "name": "Dot Wing", "team_id": USER})
    canonical["draft_picks"] += [
        {"id": "pick_usr_2028_2", "season": "2028", "round": 2, "current_owner_team_id": USER},
        {"id": "pick_usr_2029_2", "season": "2029", "round": 2, "current_owner_team_id": USER},
        {"id": "pick_usr_2030_1", "season": "2030", "round": 1, "current_owner_team_id": USER},
    ]
    return canonical


def multi_league():
    canonical = buy_league()
    canonical["teams"].append({"id": OTHER, "abbrev": "OTH"})
    canonical["players"] += [{"id": "o1", "name": "Big Contract", "team_id": OTHER},
                             {"id": "o3", "name": "Oto Guard", "team_id": OTHER}]
    return canonical


def multi_deal(*, ai_sends=(WING,), user_sends=(BO,), price=3.0, user_net=2.0):
    """A three-team deal: OTH sends you Big Contract (the player the deal is about), AIT sends you ``ai_sends``,
    you send OTH ``user_sends``, and OTH and AIT trade between them."""
    legs = [{"from_team_id": OTHER, "to_team_id": USER, "assets": [BIG_CONTRACT]},
            {"from_team_id": AI, "to_team_id": USER, "assets": list(ai_sends)},
            {"from_team_id": USER, "to_team_id": OTHER, "assets": list(user_sends)},
            {"from_team_id": OTHER, "to_team_id": AI, "assets": [OTH_GUARD]}]
    return {"proposal": {"id": "m1", "transfers": deepcopy(legs)},
            "offer_context": {"status": "pending_user_review", "kind": "absorb_salary_for_picks",
                              "absorbed_player_id": "o1", "payer_team_id": AI},
            "bounded_ai_acceptance": True, "legality": {"status": "legal"},
            "evaluations": [{"perspective_team_id": AI, "accepted": True, "net_value": price, "acceptance_threshold": 0.0},
                            {"perspective_team_id": OTHER, "accepted": True, "net_value": price, "acceptance_threshold": 0.0},
                            {"perspective_team_id": USER, "accepted": True, "net_value": user_net}]}


def multi_row(deal, sender, receiver, new_part, *, asked_price, user_net):
    """A rebuilt deal as ``trade_alternatives.multi_rows`` returns it."""
    rebuilt = deepcopy(deal)
    legs = rebuilt["proposal"]["transfers"]
    for leg in legs:
        if (leg["from_team_id"], leg["to_team_id"]) == (sender, receiver):
            leg["assets"] = deepcopy(new_part)
    rebuilt["proposal"]["id"] = "m-" + "-".join(a["id"] for a in new_part)
    asked = sender if receiver == USER else receiver
    for evaluation in rebuilt["evaluations"]:
        if evaluation["perspective_team_id"] == asked:
            evaluation["net_value"] = asked_price
        if evaluation["perspective_team_id"] == USER:
            evaluation["net_value"] = user_net
    fixed = [a for leg in legs if (leg["from_team_id"], leg["to_team_id"]) != (sender, receiver) for a in leg["assets"]]
    return {"price": asked_price, "user_net": user_net, "moving": new_part, "fixed": fixed, "item": rebuilt}


class PartTests(unittest.TestCase):
    """Which pieces can be asked about: the team's (selling), yours (buying), one team's part of a three-team deal."""

    def test_two_team_sides(self):
        deal = candidate("o", [WING, BIG], price=5.0, user_net=1.0, yours=[BO, U2_2028])["proposal"]
        theirs = alt.part_of(deal, ["a1"], USER)
        self.assertEqual((theirs["asking"], theirs["asked"], theirs["marked"]), ("theirs", AI, ["a1"]))
        yours = alt.part_of(deal, ["u2", "pick_usr_2028_2"], USER)
        self.assertEqual((yours["asking"], yours["asked"]), ("yours", AI))
        self.assertEqual(yours["marked"], ["pick_usr_2028_2", "u2"])
        with self.assertRaises(ValueError):
            alt.part_of(deal, ["a1", "u2"], USER)  # both sides at once
        with self.assertRaises(ValueError):
            alt.part_of(deal, ["nobody"], USER)

    def test_three_team_parts_touch_you_one_at_a_time(self):
        deal = multi_deal(ai_sends=(WING, BIG))["proposal"]
        part = alt.part_of(deal, ["a2"], USER)
        self.assertEqual((part["sender"], part["receiver"], part["asked"], part["asking"]), (AI, USER, AI, "theirs"))
        self.assertEqual(ids(part["assets"]), ["a1", "a2"])
        mine = alt.part_of(deal, ["u2"], USER)
        self.assertEqual((mine["sender"], mine["receiver"], mine["asked"], mine["asking"]), (USER, OTHER, OTHER, "yours"))
        with self.assertRaises(ValueError):
            alt.part_of(deal, ["a1", "u2"], USER)  # two teams' parts
        with self.assertRaises(ValueError):
            alt.part_of(deal, ["o3"], USER)  # a piece moving between the other two teams


class BuyingNearestTests(unittest.TestCase):
    """Buying, only what you send changes; the same value band holds both ways and a pick year never counts."""

    def rows(self, *cands):
        return [{"price": alt.price(c, AI), "user_net": alt.user_net(c, USER), "item": c,
                 "theirs": alt.side_assets(c["proposal"], AI), "yours": alt.side_assets(c["proposal"], USER)}
                for c in cands]

    def pick(self, original, marked, *cands):
        canonical = buy_league()
        yours = alt.side_assets(original["proposal"], USER)
        rule = alt.exclusion(canonical, yours, marked)
        row = alt.nearest(canonical, self.rows(*cands), theirs=alt.side_assets(original["proposal"], AI), yours=yours,
                          base_price=alt.price(original, AI), base_user=alt.user_net(original, USER),
                          width=alt.band(original, AI), rule=rule, asking="yours")
        return row["item"]["proposal"]["id"] if row else None

    def test_your_side_changes_and_theirs_stays(self):
        original = candidate("o", [WING], price=10.0, user_net=-2.0, yours=[BO, U2_2028])
        self.assertEqual(self.pick(original, ["u2"],
                                   candidate("more_back", [WING, BIG], price=10.0, user_net=-2.0, yours=[CY, U2_2028]),
                                   candidate("cheap", [WING], price=2.0, user_net=6.0, yours=[DOT]),      # a free win
                                   candidate("near", [WING], price=9.0, user_net=-1.0, yours=[CY, U2_2028])),
                         "near")

    def test_your_marked_second_cannot_come_back_as_another_second(self):
        original = candidate("o", [WING], price=10.0, user_net=-2.0, yours=[BO, U2_2028])
        self.assertIsNone(self.pick(original, ["pick_usr_2028_2"],
                                    candidate("year", [WING], price=10.0, user_net=-2.0, yours=[BO, U2_2029])))
        self.assertEqual(self.pick(original, ["pick_usr_2028_2"],
                                   candidate("player", [WING], price=10.0, user_net=-2.0, yours=[BO, DOT])), "player")


class FinderBuyingTests(unittest.TestCase):
    def test_the_finder_asks_for_another_package_of_yours(self):
        canonical = buy_league()
        original = candidate("o", [WING], price=10.0, user_net=-2.0, yours=[BO, U2_2028])
        with patch.object(alt, "search", return_value=[candidate("x", [WING], price=9.0, user_net=-1.5, yours=[CY, U2_2028])]) as search, \
                patch("nba_gm_data.transactions.prepare_ai_trade_candidate", side_effect=lambda c, cand, **k: deepcopy(cand)):
            found = alt.finder_alternative(canonical, original, ["u2"], USER)
            self.assertEqual(found["status"], "found")
            self.assertEqual(search.call_args.kwargs["asking"], "yours")
            self.assertEqual(ids(search.call_args.args[2]), ["a1"])  # the search is built around their player
            self.assertEqual(search.call_args.args[4]["ids"], ["u2"])
            self.assertEqual(ids(alt.side_assets(found["candidate"]["proposal"], USER)), ["pick_usr_2028_2", "u3"])
            self.assertEqual(ids(alt.side_assets(found["candidate"]["proposal"], AI)), ["a1"])
            # Asking again adds to what you keep, and the first package's value is still the yardstick.
            search.return_value = [candidate("y", [WING], price=10.0 - alt.ALT_BAND - 0.5, user_net=-2.0, yours=[DOT])]
            again = alt.finder_alternative(canonical, found["candidate"], ["u3"], USER)
            self.assertEqual(search.call_args.args[4]["ids"], ["u2", "u3"])
            self.assertEqual(again, {"status": "none", "rule": again["rule"],
                                     "text": "Nothing else of yours works for AIT at that value."})


class SellTalkTests(unittest.TestCase):
    """Buying in talks: 'Close, but we'd rather keep Bo Guard. Would you take anything else?'"""

    def table(self, asks_left=2, final=False, origin=None):
        talk = opener("sell", ("a1",))
        talk.update(subject_id="a1", stage="offer", chosen="a1", asks_left=asks_left, final=final, presses=0,
                    ladder=[talks._package(candidate("o", [WING], price=10.0, user_net=-2.0, yours=[BO, U2_2028]),
                                           AI, USER)])
        if origin:
            talk["origin"] = origin
        row = offer(kind="sell")
        row["talk"] = talk
        return row

    def run_ask(self, row, unwanted, options, save=None):
        save = save if save is not None else {"meta": {"user_team_id": USER}}
        with patch.object(alt, "search", return_value=options) as search, \
                patch.object(talks, "_walks_out", return_value=False), patch.object(talks, "_holds", return_value=False):
            talks.act(buy_league(), save, row, "anything_else", {"unwanted": unwanted}, USER, "2027-01-20")
        return save, row["talk"], search

    def test_another_package_of_yours_for_the_same_player(self):
        row = self.table()
        self.assertIn("anything_else", talks.moves(row["talk"]))
        options = [candidate("x", [WING], price=9.0, user_net=-1.5, yours=[CY, U2_2028]),
                   candidate("y", [WING], price=4.0, user_net=3.0, yours=[DOT]),
                   candidate("theirs_changed", [WING, BIG], price=9.5, user_net=-1.8, yours=[CY])]
        _, talk, search = self.run_ask(row, ["u2"], options)
        self.assertEqual(search.call_args.kwargs["asking"], "yours")
        self.assertEqual(talk["thread"][-2]["text"], "Close, but we'd rather keep Bo Guard. Would you take anything else?")
        self.assertTrue(talk["thread"][-1]["text"].startswith("Instead of Bo Guard, we'd take Cy Guard"), talk["thread"][-1])
        self.assertTrue(talk["thread"][-1]["text"].endswith("for Dee Wing."))
        theirs, yours = talks._sides(talks.current_package(talk), AI)
        self.assertEqual((ids(theirs), ids(yours)), (["a1"], ["pick_usr_2028_2", "u3"]))
        self.assertEqual(talk["asks_left"], 1)
        self.assertEqual(talk["unwanted"]["ids"], ["u2"])
        # Asking for a lower price afterwards moves along packages that keep Bo Guard out.
        self.assertTrue(all("u2" not in ids(talks._sides(p, AI)[1]) for p in talk["ladder"]))

    def test_a_plain_no_then_the_last_ask_is_final_then_pressing(self):
        row = self.table(asks_left=1)
        _, talk, _ = self.run_ask(row, ["pick_usr_2028_2"],
                                  [candidate("year", [WING], price=10.0, user_net=-2.0, yours=[BO, U2_2029])])
        self.assertTrue(talk["thread"][-1]["text"].startswith(
            "Nothing else of yours works for us at that value. That's our lowest price."), talk["thread"][-1])
        self.assertTrue(talk["final"])
        with patch.object(standing, "change") as change:
            _, talk, _ = self.run_ask(row, ["u2"], [])
        self.assertEqual(talk["presses"], 1)
        self.assertEqual(change.call_args.kwargs["gm"], standing.PRESS_GM)

    def test_a_shopped_player_still_beats_the_best_rival_bid(self):
        row = self.table(origin="shopping")
        row["talk"]["min_price"] = 9.5
        _, talk, _ = self.run_ask(row, ["u2"], [candidate("x", [WING], price=9.0, user_net=-1.5, yours=[CY, U2_2028])])
        self.assertEqual(talk["thread"][-1]["text"], "Nothing else of yours works for us at that value. Our price stands.")

    def test_their_player_or_their_side_cannot_be_ruled_out(self):
        with self.assertRaises(talks.TalkError):
            self.run_ask(self.table(), ["a1"], [])


class MultiTalkTests(unittest.TestCase):
    """Three-team talks: one team's part at a time; the rest of the deal stays."""

    def row(self, **kwargs):
        deal = multi_deal(**kwargs)
        talk = talks._blank_talk("multi", AI, "o1", "2027-01-20")
        first = talks._multi_package(multi_league(), deal, AI, USER, deal)
        first["candidate"] = None
        talk.update(stage="offer", chosen="o1", ladder=[first], asks_left=2)
        deal["talk"] = talk
        return deal

    def run_ask(self, row, unwanted, rows):
        save = {"meta": {"user_team_id": USER}}
        with patch.object(alt, "multi_rows", return_value=rows) as built, \
                patch.object(talks, "_walks_out", return_value=False), patch.object(talks, "_holds", return_value=False):
            talks.act(multi_league(), save, row, "anything_else", {"unwanted": unwanted}, USER, "2027-01-20")
        return row["talk"], built

    def test_the_paying_team_sends_something_else(self):
        row = self.row()
        self.assertIn("anything_else", talks.moves(row["talk"]))
        choice = multi_row(row, AI, USER, [BIG], asked_price=2.0, user_net=2.5)
        talk, built = self.run_ask(row, ["a1"], [multi_row(row, AI, USER, [BIG, GUARD], asked_price=-5.0, user_net=9.0),
                                                  choice])
        part = built.call_args.args[2]
        self.assertEqual((part["sender"], part["receiver"], part["marked"]), (AI, USER, ["a1"]))
        self.assertEqual(talk["thread"][-2]["text"], "Close, but we're not interested in Dee Wing. Is there anything else?")
        self.assertEqual(talk["thread"][-1]["text"], "Without Dee Wing, we could send Eli Big.")
        current = talks.current_package(talk)
        self.assertEqual(talks.multi_candidate(row, current)["proposal"]["id"], current["id"])  # accepting runs this deal
        self.assertEqual(talk["unwanted_parts"], {f"{AI}>{USER}": {"ids": ["a1"], "rounds": [], "keep": []}})
        self.assertEqual(talk["asks_left"], 1)

    def test_the_other_team_takes_something_else_of_yours(self):
        row = self.row()
        talk, _ = self.run_ask(row, ["u2"], [multi_row(row, USER, OTHER, [CY], asked_price=3.5, user_net=1.5)])
        self.assertEqual(talk["thread"][-2]["text"], "Close, but we'd rather keep Bo Guard. Would OTH take anything else?")
        self.assertEqual(talk["thread"][-1]["text"], "Instead of Bo Guard, OTH would take Cy Guard.")

    def test_nothing_else_and_one_part_at_a_time(self):
        row = self.row()
        talk, _ = self.run_ask(row, ["u2"], [])
        self.assertEqual(talk["thread"][-1]["text"], "Nothing else of yours works for OTH at that value. The deal stands.")
        talk, _ = self.run_ask(self.row(), ["a1"], [])
        self.assertEqual(talk["thread"][-1]["text"], "We don't have anything else that works at that value. The deal stands.")
        with self.assertRaises(talks.TalkError):
            self.run_ask(self.row(), ["a1", "u2"], [])
        with self.assertRaises(talks.TalkError):
            self.run_ask(self.row(), ["o1"], [])  # the player the deal is about

    def test_asking_for_more_never_adds_a_second_you_ruled_out(self):
        canonical = multi_league()
        canonical["draft_picks"] += [{"id": "pick_ai_2031_2", "season": "2031", "round": 2, "current_owner_team_id": AI}]
        row = self.row()
        talk = row["talk"]
        talk["unwanted_parts"] = {f"{AI}>{USER}": {"ids": ["pick_ai_2028_2"], "rounds": ["pick:2"], "keep": []}}
        with patch("nba_gm_data.multi_team_trades.evaluate_multi_team_trade") as evaluate:
            self.assertIsNone(talks._multi_next(canonical, row, talk, USER, "2027-01-20"))
        evaluate.assert_not_called()


class LeagueTests(unittest.TestCase):
    """End to end on the new-save league (Washington): buying Herbert Jones from New Orleans, and three-team deals
    built from Bub Carrington's found trades with a third team trading second-round picks with Washington."""

    @classmethod
    def setUpClass(cls):
        from nba_gm_data.app_actions import load_app_canonical
        from nba_gm_data.transactions import find_trade_for_assets, resolve_player, with_transaction_context
        cls.league = with_transaction_context(load_app_canonical(ROOT))
        cls.user = next(t for t in cls.league["teams"] if t["abbrev"] == "WAS")["id"]
        cls.league["_human_team_ids"] = [cls.user]
        jones = resolve_player(cls.league, "Herbert Jones")
        cls.buy = find_trade_for_assets(cls.league, "NOP", [{"kind": "player", "value": jones["id"]}], "WAS",
                                        limit=12, seed=7)
        cls.carrington = resolve_player(cls.league, "Bub Carrington")
        cls.sell = find_trade_for_assets(cls.league, "WAS", [{"kind": "player", "value": cls.carrington["id"]}], "WAS",
                                         limit=12, seed=7)

    def test_buying_another_package_of_yours_or_a_plain_no(self):
        found = 0
        for original in [c for c in self.buy["candidates"] if not c["proposal"].get("transfers")][:4]:
            proposal = original["proposal"]
            partner = next(t for t in (proposal["from_team_id"], proposal["to_team_id"]) if t != self.user)
            yours, theirs = alt.side_assets(proposal, self.user), alt.side_assets(proposal, partner)
            answer = alt.finder_alternative(self.league, original, [yours[0]["id"]], self.user)
            if answer["status"] == "none":
                self.assertIn("Nothing else of yours works for NOP at that value", answer["text"])
                continue
            found += 1
            new = answer["candidate"]
            new_yours = alt.side_assets(new["proposal"], self.user)
            self.assertTrue(alt.accepted(new, partner))  # legal, and the team's own check says yes
            self.assertEqual(ids(alt.side_assets(new["proposal"], partner)), ids(theirs))  # their side as it was
            self.assertNotIn(yours[0]["id"], ids(new_yours))
            self.assertFalse(alt.breaks_rule(self.league, new_yours, answer["rule"]))
            self.assertTrue(set(ids(new_yours)) - set(ids(yours)), "something new of yours")
            self.assertTrue(alt.in_band(alt.price(new, partner), alt.user_net(new, self.user), alt.price(original, partner),
                                        alt.user_net(original, self.user), alt.band(original, partner)))
        self.assertGreaterEqual(found, 1, "New Orleans should take something else for Herbert Jones")

    def test_the_buying_search_keeps_your_ruled_out_pieces_out(self):
        from nba_gm_data.transactions import find_trade_for_assets
        original = next(c for c in self.buy["candidates"] if not c["proposal"].get("transfers"))
        yours = alt.side_assets(original["proposal"], self.user)
        rule = alt.exclusion(self.league, yours, [yours[0]["id"]])
        report = find_trade_for_assets(self.league, "NOP", [{"kind": "player", "value": a["id"]}
                                                             for a in alt.side_assets(original["proposal"], original["proposal"]["to_team_id"]
                                                                                      if original["proposal"]["from_team_id"] == self.user
                                                                                      else original["proposal"]["from_team_id"])],
                                       "WAS", limit=12, seed=7, excluded=rule)
        for row in report["candidates"]:
            self.assertFalse(alt.breaks_rule(self.league, alt.side_assets(row["proposal"], self.user), rule))

    def three_team_deals(self):
        from nba_gm_data.multi_team_trades import bounded_multi_team_accept, evaluate_multi_team_trade
        from nba_gm_data.transactions import pick_asset_value, tradeable_picks_for_team
        bases = [c for c in self.sell["candidates"] if not c["proposal"].get("transfers")][:5]
        out = []
        for base in bases:
            legs = alt._leg_specs(alt.proposal_legs(base["proposal"]))
            partner = next(t for t in (base["proposal"]["from_team_id"], base["proposal"]["to_team_id"]) if t != self.user)
            used = {a["value"] for leg in legs for a in leg["assets"]}
            mine = sorted((p for p in tradeable_picks_for_team(self.league, self.user)
                           if int(p.get("round") or 0) == 2 and p["id"] not in used),
                          key=lambda p: (-pick_asset_value(p, "neutral"), p["id"]))
            for team in sorted(self.league["teams"], key=lambda t: t["id"]):
                if team["id"] in {self.user, partner} or not mine:
                    continue
                theirs = sorted((p for p in tradeable_picks_for_team(self.league, team["id"]) if int(p.get("round") or 0) == 2),
                                key=lambda p: (pick_asset_value(p, "neutral"), p["id"]))
                if not theirs:
                    continue
                trial = legs + [{"from_team_id": team["id"], "to_team_id": self.user, "assets": [{"kind": "pick", "value": theirs[0]["id"]}]},
                                {"from_team_id": self.user, "to_team_id": team["id"], "assets": [{"kind": "pick", "value": mine[0]["id"]}]}]
                result = evaluate_multi_team_trade(self.league, trial, seed=7, include_presentation=False, search_only=True)
                if bounded_multi_team_accept(self.league, result, {team["id"]}):
                    result.update(bounded_ai_acceptance=True, joiner_team_ids=[team["id"]])
                    out.append(result)
                    break
        return out

    def test_three_team_parts_are_rebuilt_under_the_deals_own_rule(self):
        deals = self.three_team_deals()
        self.assertTrue(deals, "three-team deals to ask about")
        found = 0
        for deal in deals:
            for leg in deal["proposal"]["transfers"]:
                if self.user not in (leg["from_team_id"], leg["to_team_id"]):
                    continue
                for asset in leg["assets"]:
                    if asset["id"] == self.carrington["id"]:
                        continue
                    answer = alt.finder_alternative(self.league, deal, [asset["id"]], self.user)
                    if answer["status"] == "none":
                        self.assertRegex(answer["text"], r"(doesn't have anything else|Nothing else of yours) .*at that value")
                        continue
                    found += 1
                    new = answer["candidate"]
                    self.assertTrue(alt.deal_accepts(self.league, deal, new))
                    self.assertTrue(new["bounded_ai_acceptance"])
                    self.assertEqual(new["joiner_team_ids"], deal["joiner_team_ids"])
                    pair = (leg["from_team_id"], leg["to_team_id"])
                    old_parts = {(l["from_team_id"], l["to_team_id"]): ids(l["assets"]) for l in deal["proposal"]["transfers"]}
                    new_parts = {(l["from_team_id"], l["to_team_id"]): ids(l["assets"]) for l in new["proposal"]["transfers"]}
                    self.assertEqual({k: v for k, v in old_parts.items() if k != pair},
                                     {k: v for k, v in new_parts.items() if k != pair}, "the rest of the deal stays")
                    self.assertNotIn(asset["id"], new_parts[pair])
                    self.assertTrue(set(new_parts[pair]) - set(old_parts[pair]), "something new in that part")
                    asked = leg["from_team_id"] if leg["to_team_id"] == self.user else leg["to_team_id"]
                    self.assertLessEqual(abs(alt.price(new, asked) - alt.price(deal, asked)), alt.band(deal, asked))
        self.assertGreaterEqual(found, 1, "some team should have something else for its part")


if __name__ == "__main__":
    unittest.main()
