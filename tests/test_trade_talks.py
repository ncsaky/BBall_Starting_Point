"""TRADE-TALKS: an AI team's offer as a short conversation (trade_talks.py, docs/agents/tasks/trade-talks.md).

The opener names what the team wants and the players it would ask about; each "ask for more" moves one step toward
the most the AI will give, never past it; "not available" is remembered and keeps that team's offers about that player
out of the inbox for a while; "send your best offer" skips straight to its best and makes it final."""
import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import trade_talks as talks
from nba_gm_data.save import queue_user_trade_offers

USER, AI = "team_usr", "team_ai"
ROOT = Path(__file__).resolve().parents[1]


def offer(offer_id="o1", *, kind="buy", subject="u1", final=None, status="pending_user_review"):
    """An AI offer from the user-offer search: the seller first, with the one player it is about."""
    if kind == "buy":
        proposal = {"id": offer_id, "from_team_id": USER, "to_team_id": AI,
                    "from_assets": [{"kind": "player", "id": subject, "label": "Your Guard"}],
                    "to_assets": [{"kind": "player", "id": "a1", "label": "Their Wing"},
                                  {"kind": "pick", "id": "pick_ai_2028_2", "label": "2028 R2"}]}
    else:
        proposal = {"id": offer_id, "from_team_id": AI, "to_team_id": USER,
                    "from_assets": [{"kind": "player", "id": "a1", "label": "Their Wing"}],
                    "to_assets": [{"kind": "player", "id": subject, "label": "Your Guard"}]}
    context = {"status": status, "created_date": "2027-01-10"}
    if final:
        context["final_offer"] = final
    return {"proposal": proposal, "offer_context": context}


def active():
    return {"meta": {"current_date": "2027-01-20"},
            "teams": [{"id": USER, "abbrev": "USR"}, {"id": AI, "abbrev": "AIT"}],
            "players": [{"id": "u1", "name": "Ann Guard", "team_id": USER}, {"id": "u2", "name": "Bo Guard", "team_id": USER},
                        {"id": "u3", "name": "Cy Guard", "team_id": USER}, {"id": "a1", "name": "Dee Wing", "team_id": AI}],
            "draft_picks": []}


def package(price, user_net, pid):
    return {"id": f"pkg-{pid}", "from_team_id": USER, "to_team_id": AI,
            "from_assets": [{"kind": "player", "id": "u1", "label": "Ann Guard"}],
            "to_assets": [{"kind": "player", "id": pid, "label": pid}], "price": price, "user_net": user_net}


def opener(kind="buy", options=("u1", "u2", "u3")):
    return {"kind": kind, "partner_id": AI, "subject_id": "u1", "stage": "opener", "options": list(options),
            "struck": [], "chosen": None, "ladder": [], "step": 0, "asks_left": 0, "final": False,
            "thread": [{"who": "them", "text": "opener", "date": "2027-01-20"}], "outcome": None}


class ShapeTests(unittest.TestCase):
    def test_kinds_subject_partner_and_one_card_per_team_and_player(self):
        self.assertEqual(talks.talk_kind(offer(kind="buy"), USER), "buy")
        self.assertEqual(talks.talk_kind(offer(kind="sell"), USER), "sell")
        self.assertEqual(talks.subject_id(offer(kind="sell")), "a1")
        self.assertEqual(talks.partner_id(offer(), USER), AI)
        # Two different packages for the same player from the same team are one talk.
        first, second = offer("o1"), offer("o2")
        second["proposal"]["to_assets"] = [{"kind": "pick", "id": "pick_ai_2029_1"}]
        self.assertEqual(talks.group_key(first, USER), talks.group_key(second, USER))
        self.assertNotEqual(talks.group_key(first, USER), talks.group_key(offer("o3", subject="u2"), USER))

    def test_offers_without_a_player_or_user_keep_the_plain_card(self):
        multi = offer()
        multi["proposal"]["transfers"] = [{"from_team_id": USER, "to_team_id": AI, "assets": []}]
        salary = offer()
        salary["offer_context"]["kind"] = "absorb_salary_for_picks"
        self.assertIsNone(talks.talk_kind(multi, USER))  # no player in it (three-team talks: test_trade_talks_2)
        self.assertIsNone(talks.talk_kind(salary, USER))  # a two-team offer of another kind
        self.assertIsNone(talks.talk_kind(offer(), None))

    def test_profile_words(self):
        self.assertEqual(talks.age_words(21.0), "early 20s")
        self.assertEqual(talks.age_words(25.0), "mid-20s")
        self.assertEqual(talks.age_words(29.0), "late 20s")
        self.assertEqual(talks.level_words({"minutes": 30.0, "minutes_rank": 2}), "starting-level")
        self.assertEqual(talks.level_words({"minutes": 18.0, "minutes_rank": 7}), "rotation")
        self.assertEqual(talks.level_words({"minutes": 6.0, "minutes_rank": 12}), "bench")


class FrontierTests(unittest.TestCase):
    def test_each_step_costs_the_ai_less_and_gives_you_more(self):
        rows = [package(12.0, 1.0, "a"), package(10.0, 0.5, "worse_for_both"), package(8.0, 3.0, "b"),
                package(6.0, 3.0, "no_better_for_you"), package(2.0, 6.0, "best")]
        ladder = talks.frontier(rows)
        self.assertEqual([p["to_assets"][0]["id"] for p in ladder], ["a", "b", "best"])
        prices = [p["price"] for p in ladder]
        nets = [p["user_net"] for p in ladder]
        self.assertEqual(prices, sorted(prices, reverse=True))
        self.assertEqual(nets, sorted(nets))


class MoveTests(unittest.TestCase):
    def run_moves(self, talk, moves, packages, *, asks=2, offer_row=None):
        save = {"meta": {"user_team_id": USER}}
        row = offer_row or offer()
        row["talk"] = talk
        with patch.object(talks, "asks_allowed", return_value=asks), \
             patch.object(talks, "_holds", return_value=False), patch.object(talks, "_walks_out", return_value=False), \
             patch.object(talks, "ladder", side_effect=lambda a, o, t, p, u, steps: deepcopy(
                 packages if steps >= len(packages) else ([packages[-1]] if steps == 1 else packages[:steps]))):
            for move, extra in moves:
                talks.act(active(), save, row, move, extra, USER, "2027-01-20")
        return save, row["talk"]

    def test_asking_then_asking_for_more_until_its_best(self):
        ladder = [package(9.0, 1.0, "first"), package(6.0, 2.0, "second"), package(3.0, 4.0, "best")]
        _, talk = self.run_moves(opener(), [("ask_about", {"player_id": "u2"}), ("ask_more", {}), ("ask_more", {}),
                                            ("ask_more", {})], ladder)
        self.assertEqual(talk["stage"], "offer")
        self.assertEqual(talk["chosen"], "u2")
        self.assertEqual(talks.current_package(talk)["to_assets"][0]["id"], "best")
        self.assertTrue(talk["final"])
        # Asking again after its last offer is pressing (TRADE-TALKS-2): still offered, never more value.
        # "Anything else?" (TRADE-ANYTHING-ELSE) stays open too; after a final offer asking is pressing as well.
        self.assertEqual(talks.moves(talk), ["accept", "ask_more", "anything_else", "not_available", "walk_away",
                                             "not_now", "make_offer"])
        self.assertEqual(talk["thread"][-1]["text"], "That's our best offer.")
        self.assertEqual(talk["presses"], 1)
        self.assertIn("What would you give for Bo Guard?", [line["text"] for line in talk["thread"]])

    def test_best_offer_skips_ahead_and_is_final(self):
        ladder = [package(9.0, 1.0, "first"), package(3.0, 4.0, "best")]
        _, talk = self.run_moves(opener(), [("best_offer", {})], ladder)
        self.assertEqual(talks.current_package(talk)["to_assets"][0]["id"], "best")
        self.assertTrue(talk["final"])
        self.assertEqual(talk["thread"][-2]["text"], "Just send your best offer.")

    def test_an_offer_that_arrived_final_sends_its_best_at_once_with_a_date(self):
        # Only trade deadline day makes an offer final on arrival (trade_market.user_offer_terms, user 2026-12-10).
        ladder = [package(9.0, 1.0, "first"), package(3.0, 4.0, "best")]
        row = offer(final={"respond_by": "2027-01-22", "text": "Final"})
        _, talk = self.run_moves(opener(), [("ask_about", {"player_id": "u1"})], ladder, asks=0, offer_row=row)
        self.assertTrue(talk["final"])
        self.assertEqual(talks.current_package(talk)["to_assets"][0]["id"], "best")
        self.assertIn("answer by Jan 22", talk["thread"][-1]["text"])

    def test_not_available_is_remembered_and_the_talk_moves_on(self):
        save, talk = self.run_moves(opener(), [("not_available", {"player_id": "u1"})], [])
        self.assertTrue(talks.not_available(save, AI, "u1", "2027-02-01"))
        self.assertFalse(talks.not_available(save, AI, "u2", "2027-02-01"))
        self.assertFalse(talks.not_available(save, "team_other", "u1", "2027-02-01"))
        self.assertFalse(talks.not_available(save, AI, "u1", "2027-04-01"))  # sixty days later it may ask again
        self.assertEqual(talk["stage"], "opener")
        self.assertEqual(talk["options"], ["u2", "u3"])
        self.assertEqual(talk["thread"][-1]["text"], "Understood. Would you move Bo Guard or Cy Guard?")

    def test_none_available_ends_the_talk(self):
        save, talk = self.run_moves(opener(), [("not_available", {"all": True})], [])
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "not_available"))
        self.assertEqual(sorted(save["trade_market"]["not_available"]),
                         [f"{AI}|u1", f"{AI}|u2", f"{AI}|u3"])
        with self.assertRaises(talks.TalkError):
            self.run_moves(talk, [("ask_more", {})], [])

    def test_no_package_for_an_alternative_falls_back_to_the_rest(self):
        _, talk = self.run_moves(opener(), [("ask_about", {"player_id": "u3"})], [])
        # PASS3-1214: the talk waits for your offer for him, and the rest can still be asked about.
        self.assertEqual(talk["stage"], "build")
        self.assertEqual(talk["options"], ["u1", "u2"])
        self.assertIn("can't find a package for Cy Guard", talk["thread"][-1]["text"])
        self.assertIn("Or would you move Ann Guard or Bo Guard?", talk["thread"][-1]["text"])
        self.assertEqual(talks.moves(talk)[:2], ["make_offer", "ask_about"])

    def test_walk_away_and_selling_words(self):
        ladder = [package(5.0, 1.0, "first"), package(3.0, 2.0, "best")]
        _, talk = self.run_moves(opener("sell", ("a1",)), [("ask_about", {"player_id": "a1"}), ("walk_away", {})],
                                 ladder)
        self.assertEqual(talk["thread"][1]["text"], "What would it take?")
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "walked_away"))
        with self.assertRaises(talks.TalkError):
            self.run_moves(opener(), [("ask_about", {"player_id": "nobody"})], ladder)


class TwoWaysOutTests(unittest.TestCase):
    """Walking away ends these talks only; "not interested" also makes the team stop offering that player."""

    LADDER = [package(5.0, 1.0, "first"), package(3.0, 2.0, "best")]
    run_moves = MoveTests.run_moves

    def test_not_interested_is_remembered_and_walking_away_is_not(self):
        asked = ("ask_about", {"player_id": "a1"})
        walked, talk = self.run_moves(opener("sell", ("a1",)), [asked, ("walk_away", {})], self.LADDER)
        declined, other = self.run_moves(opener("sell", ("a1",)), [asked, ("not_available", {})], self.LADDER)
        self.assertEqual((talk["outcome"], other["outcome"]), ("walked_away", "not_available"))
        self.assertFalse(talks.not_available(walked, AI, "u1", "2027-01-21"))
        self.assertTrue(talks.not_available(declined, AI, "u1", "2027-01-21"))
        self.assertFalse(talks.not_available(declined, AI, "u1", "2027-06-01"))  # for a while, not for good

    def test_a_three_team_deal_has_only_one_way_out_once_priced(self):
        talk = {**opener("sell", ("u1",)), "kind": "multi", "stage": "offer"}
        self.assertNotIn("not_available", talks.moves(talk))
        self.assertIn("walk_away", talks.moves(talk))
        self.assertIn("not_available", talks.moves({**talk, "stage": "opener"}))


class InboxMemoryTests(unittest.TestCase):
    def test_a_remembered_player_keeps_that_teams_new_offers_out_of_the_inbox(self):
        save = {"meta": {"user_team_id": USER}}
        talks.remember_not_available(save, AI, ["u1"], "2027-01-20")
        with patch("nba_gm_data.save.add_news"), patch("nba_gm_data.save.human_controlled_team_ids",
                                                         return_value=[USER]):
            queue_user_trade_offers(save, [offer("same_player"), offer("other_player", subject="u2")], "2027-01-25")
            self.assertEqual([o["proposal"]["id"] for o in save["user_trade_offers"]], ["other_player"])
            queue_user_trade_offers(save, [offer("much_later")], "2027-04-01")  # the memory has lapsed
        self.assertEqual([o["proposal"]["id"] for o in save["user_trade_offers"]], ["other_player", "much_later"])
        self.assertEqual(save["trade_market"]["not_available"], {})

    def refuse(self, kind="buy"):
        """You walk away from a price worth 4 to you; the save remembers it."""
        save = {"meta": {"user_team_id": USER}}
        row = offer(kind=kind)
        row["talk"] = {**opener(kind, ("u1",) if kind == "buy" else ("a1",)), "subject_id": "u1" if kind == "buy" else "a1",
                       "stage": "offer", "ladder": [package(3.0, 4.0, "best")], "final": True}
        talks.act(active(), save, row, "walk_away", {}, USER, "2027-01-20")
        return save

    def queue(self, save, day, best, *, kind="buy", built=True, **extra):
        """A new offer from that team on ``day`` when its best package for him is worth ``best`` to you."""
        found = {"candidates": [{"n": best}]}
        calls = []
        tx = talks._tx()
        with patch("nba_gm_data.save.add_news"), \
             patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]), \
             patch.object(tx, "find_trade_for_assets", side_effect=lambda *a, **k: calls.append(1) or found), \
             patch.object(talks, "fresh_candidate", side_effect=ValueError), \
             patch.object(talks, "_accepted_by_partner", return_value=True), \
             patch.object(talks, "_package", side_effect=lambda c, *_: package(2.0, c.get("n", 0.0), "p")):
            queue_user_trade_offers(save, [offer(f"new-{day}", kind=kind, **extra)], day, active_fn=active if built else None)
        return [o["proposal"]["id"] for o in save["user_trade_offers"]], len(calls)

    def test_a_refused_price_comes_back_only_when_clearly_better(self):
        for kind in ("buy", "sell"):
            save = self.refuse(kind)
            self.assertEqual(self.queue(save, "2027-01-25", 50.0, kind=kind), ([], 0))   # too soon to ask again
            self.assertEqual(self.queue(save, "2027-02-10", 4.0, kind=kind), ([], 1))    # the same price: dropped
            self.assertEqual(self.queue(save, "2027-02-12", 50.0, kind=kind), ([], 0))   # worked out two days ago
            self.assertEqual(self.queue(save, "2027-03-01", 4.0 + talks.BETTER_BY, kind=kind), (["new-2027-03-01"], 1))
            self.assertEqual(save["user_trade_offers"][0]["offer_context"]["beats_refused"], 4.0 + talks.BETTER_BY)

    def test_a_refused_price_is_about_that_player_and_team_only(self):
        save = self.refuse()
        self.assertEqual(self.queue(save, "2027-01-25", 0.0, subject="u2"), (["new-2027-01-25"], 0))
        self.assertIsNone(talks.refused_price(save, "team_other", "u1", "2027-01-25"))
        self.assertEqual(self.queue(self.refuse(), "2027-02-10", 50.0, built=False), ([], 0))

    def test_not_right_now_gives_him_two_months(self):
        save, row = {"meta": {"user_team_id": USER}}, offer()
        row["talk"] = opener()
        talk = talks.act(active(), save, row, "not_now", {}, USER, "2027-01-20")
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "not_now"))
        for player in ("u1", "u2", "u3"):
            self.assertTrue(talks.not_available(save, AI, player, "2027-03-20"))
            self.assertFalse(talks.not_available(save, AI, player, "2027-03-25"))
            self.assertFalse(talks.off_market(save, player, "2027-01-21"))

    def test_a_three_team_deal_you_turned_down_is_not_proposed_again(self):
        save, row = {"meta": {"user_team_id": USER}}, offer()
        talks.remember_refused_deal(save, row, "2027-01-20")
        same, other = offer("again"), offer("other")
        other["proposal"]["to_assets"] = other["proposal"]["to_assets"][:1]
        self.assertTrue(talks.offer_remembered(save, same, "2027-02-20"))
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            self.assertFalse(talks.offer_remembered(save, other, "2027-02-20"))
            self.assertFalse(talks.offer_remembered(save, same, "2027-04-20"))

    def test_another_teams_offer_for_him_still_arrives(self):
        save = {"meta": {"user_team_id": USER}}
        talks.remember_not_available(save, "team_other", ["u1"], "2027-01-20")
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            self.assertFalse(talks.offer_remembered(save, offer(), "2027-01-25"))


class RealLeagueTests(unittest.TestCase):
    """One talk end to end on a real new league: the opener, a real package from the AI's own unchanged check, its
    best offer, and the trade going through the normal trade path."""

    @classmethod
    def setUpClass(cls):
        from nba_gm_data.app_actions import load_app_canonical
        from nba_gm_data.save import create_league_save, write_save, canonical_with_save, ensure_league_save_defaults
        from nba_gm_data import transactions as tx
        cls.tmp = tempfile.TemporaryDirectory()
        cls.canonical = load_app_canonical(ROOT)
        cls.path = Path(cls.tmp.name) / "talks.json"
        create_league_save(ROOT, cls.canonical, "NOP", cls.path, seed=11)
        from nba_gm_data.save import load_save
        save = ensure_league_save_defaults(load_save(cls.path), cls.canonical)
        league = tx.with_transaction_context(canonical_with_save(cls.canonical, save))
        user = save["meta"]["user_team_id"]
        abbrev = tx.team_by_id(league, user)["abbrev"]
        roster = sorted((p for p in league["players"] if p.get("team_id") == user),
                        key=lambda p: -float(p.get("overall") or 0))
        cls.found = None
        for player in roster[:10]:
            report = tx.find_trade_for_assets(league, abbrev, [{"kind": "player", "id": player["id"]}], abbrev,
                                              limit=4, seed=3)
            for candidate in report["candidates"]:
                partner = next(e for e in candidate["evaluations"] if e["perspective_team_id"] != user)
                if partner.get("accepted") and candidate["legality"]["status"] == "legal":
                    cls.found = tx.mark_ai_trade_accepted(candidate)
                    break
            if cls.found:
                break
        if cls.found:
            queue_user_trade_offers(save, [cls.found], save["state"]["current_date"])
        write_save(cls.path, save)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_a_talk_from_opener_to_trade(self):
        from nba_gm_data.app_actions import trade_talk_action, user_trade_offers_payload
        if self.found is None:
            self.skipTest("no AI team would buy any of this roster's top ten on this date")
        inbox = user_trade_offers_payload(self.canonical, self.path)
        card = inbox["offers"][0]
        talk = card["talk"]
        self.assertEqual((talk["kind"], talk["stage"]), ("buy", "opener"))
        self.assertTrue(talk["want"])
        self.assertIn(talk["subject_id"], [tile["id"] for tile in talk["options"]])
        self.assertIn("Would you move", talk["thread"][0]["text"])
        proposal_id = card["proposal"]["id"]
        answer = trade_talk_action(self.canonical, self.path, {"proposal_id": proposal_id, "move": "best_offer"})
        self.assertEqual(answer["status"], "open")
        shown = answer["offers"]["offers"][0]["talk"]
        self.assertEqual(shown["stage"], "offer")
        self.assertTrue(shown["final"])
        partner = next(e for e in shown["current"]["evaluations"] if e["perspective_team_id"] == shown["partner_id"])
        self.assertTrue(partner["accepted"])  # the AI's own unchanged check accepts what it shows
        done = trade_talk_action(self.canonical, self.path, {"proposal_id": proposal_id, "move": "accept"})
        self.assertEqual(done["status"], "applied")
        saved = json.loads(self.path.read_text())
        self.assertEqual(saved["user_trade_offers"][0]["offer_context"]["status"], "accepted_executed")
        self.assertEqual(done["offers"]["offer_count"], 0)


if __name__ == "__main__":
    unittest.main()
