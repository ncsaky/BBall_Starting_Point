"""PASS1-1213 worker C1: calls you can trust and offers that can't go stale (docs/agents/tasks/pass1-1213-C1.md).

1. The cornerstone call. In the user's Washington career the Clippers called ("LAC is taking offers on Keaton
   Wagler") about a franchise cornerstone their own trade check refuses to move for any return. A computer team's
   stance on one of its players (trade_stars.sale_stance: open, only a historic offer, not available) now decides
   whether it calls at all, how it answers your call, and what its opener says; a value meter that clears its line
   while the team still says no names the refusal (value_line_refusal).
2. Stale offers (the Keyshawn George flow). Every talk move and every accept is checked again; an offer that no
   longer applies answers status "unavailable" with a plain reason and closes; after a trade, talks whose pieces
   moved close and offers about other players stay."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import trade_stars as ts
from nba_gm_data import trade_talks as talks

USER, AI, OTHER = "team_usr", "team_ai", "team_oth"
TODAY = "2027-01-20"
ROOT = Path(__file__).resolve().parents[1]


def league():
    return {"meta": {"current_date": TODAY},
            "teams": [{"id": USER, "abbrev": "USR", "name": "User Town Users"},
                      {"id": AI, "abbrev": "AIT", "name": "AI City Bots"},
                      {"id": OTHER, "abbrev": "OTH", "name": "Other Town Others"}],
            "players": [{"id": "u1", "name": "Ann Guard", "team_id": USER},
                        {"id": "u2", "name": "Bo Guard", "team_id": USER},
                        {"id": "u3", "name": "Cy Guard", "team_id": USER},
                        {"id": "a1", "name": "Dee Wing", "team_id": AI},
                        {"id": "a2", "name": "Eve Big", "team_id": AI}],
            "draft_picks": [], "_human_team_ids": [USER]}


def stance_patches(*, icon=False, cornerstone=False, asked=False, listens=False):
    return (patch("nba_gm_data.team_planning.franchise_icon_kept", return_value=icon),
            patch("nba_gm_data.trade_stars.is_cornerstone", return_value=cornerstone),
            patch("nba_gm_data.team_planning.asked_out", return_value=asked),
            patch("nba_gm_data.team_planning.owner_listens", return_value=listens))


class Stance:
    def __init__(self, **kw):
        self.patches = stance_patches(**kw)

    def __enter__(self):
        for p in self.patches:
            p.start()

    def __exit__(self, *exc):
        for p in self.patches:
            p.stop()


def buy_offer(offer_id, subject, *, partner=AI, get=("a2",), status="pending_user_review"):
    """An AI team asks for one of your players (the user's side first)."""
    return {"proposal": {"id": offer_id, "from_team_id": USER, "to_team_id": partner,
                         "from_assets": [{"kind": "player", "id": subject, "label": {"u1": "Ann Guard", "u2": "Bo Guard",
                                                                                     "u3": "Cy Guard"}[subject]}],
                         "to_assets": [{"kind": "player", "id": g, "label": g} for g in get]},
            "offer_context": {"status": status, "created_date": "2027-01-15"}}


def sell_offer(offer_id="s1", subject="a1", *, source=None):
    context = {"status": "pending_user_review", "created_date": "2027-01-15"}
    if source:
        context["source"] = source
    return {"proposal": {"id": offer_id, "from_team_id": AI, "to_team_id": USER,
                         "from_assets": [{"kind": "player", "id": subject, "label": "Dee Wing"}],
                         "to_assets": [] if source else [{"kind": "player", "id": "u3", "label": "Cy Guard"}]},
            "offer_context": context}


class StanceTests(unittest.TestCase):
    """The same rules the trade check refuses by (trade_stars._star_issue and the icon refusal), read up front."""

    def stance(self, team=AI, **kw):
        with Stance(**kw):
            return ts.sale_stance(league(), team, {"id": "a1", "name": "Dee Wing", "team_id": team})

    def test_three_states(self):
        self.assertEqual(self.stance()["stance"], "open")
        self.assertEqual(self.stance(cornerstone=True)["stance"], "unavailable")
        self.assertEqual(self.stance(cornerstone=True)["why"], "cornerstone")
        self.assertEqual(self.stance(cornerstone=True, asked=True)["stance"], "open")  # asked out: a star's price
        historic = self.stance(cornerstone=True, listens=True)
        self.assertEqual(historic["stance"], "historic")
        self.assertEqual(historic["terms"], "a comparable star, a top young player with two first-round picks, "
                                            "or five first-round picks")
        self.assertEqual(self.stance(icon=True)["why"], "icon")
        self.assertEqual(self.stance(icon=True, listens=True)["stance"], "historic")
        self.assertEqual(self.stance(team=USER, cornerstone=True)["stance"], "open")  # the user's own: his call

    def test_words(self):
        self.assertEqual(ts.stance_words(self.stance(cornerstone=True), "Keaton Wagler", "LAC"),
                         "Keaton Wagler is a franchise cornerstone. LAC won't trade him unless he asks out.")
        self.assertTrue(ts.stance_words(self.stance(cornerstone=True, listens=True), "Keaton Wagler", "LAC")
                        .startswith("LAC would move Keaton Wagler only for a historic offer: a comparable star"))
        self.assertEqual(ts.stance_words(self.stance(), "X", "LAC"), "")

    def test_a_league_without_valuations_is_open(self):
        self.assertEqual(ts.sale_stance({"players": []}, AI, {"id": "a1"})["stance"], "open")

    def test_a_value_meter_never_reads_as_a_yes(self):
        refused = {"accepted": False, "net_value": 12.0, "acceptance_threshold": 1.5,
                   "decision_reasons": ["Keaton Wagler is a franchise cornerstone who has not asked out; the team is "
                                        "not trading him."]}
        self.assertEqual(ts.value_line_refusal(refused),
                         "Keaton Wagler is a franchise cornerstone who has not asked out; the team is not trading him.")
        icon = {**refused, "decision_reasons": ["Core commitment: Steph Curry is the franchise's icon; the owner will "
                                                "not trade him unless he asks out."]}
        self.assertTrue(ts.value_line_refusal(icon).startswith("Steph Curry is the franchise's icon"))
        self.assertIsNone(ts.value_line_refusal({**refused, "accepted": True}))
        self.assertIsNone(ts.value_line_refusal({**refused, "net_value": -3.0}))  # below the line: no promise made
        self.assertEqual(ts.value_line_refusal({**refused, "decision_reasons": ["Net value 1 is below 2."]}),
                         "The value is there, but the team still says no.")


class CornerstoneCallTests(unittest.TestCase):
    def test_your_call_hears_the_real_answer(self):
        save = {"meta": {"user_team_id": USER}, "trade_market": {"shopping": {
            "a1": {"status": "shopping", "seller_id": AI}}}}  # shopped, as the Clippers shopped Wagler
        with Stance(cornerstone=True), patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            self.assertEqual(talks.call_answer(league(), save, AI, "a1", TODAY), ("not_available", "cornerstone"))
            offer, talk = talks.place_call(league(), save, AI, "a1", USER, TODAY)
        self.assertIsNone(offer)
        self.assertEqual(talk["thread"][-1]["text"], "Dee Wing is a franchise cornerstone. He's not available.")
        save = {"meta": {"user_team_id": USER}}
        with Stance(cornerstone=True, listens=True), \
             patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            offer, talk = talks.place_call(league(), save, AI, "a1", USER, TODAY)
        self.assertEqual(talk["stage"], "build")
        self.assertEqual(talk["thread"][-1]["text"],
                         "We'd move Dee Wing only for a historic offer: a comparable star, a top young player with "
                         "two first-round picks, or five first-round picks. What are you offering?")
        self.assertTrue(talk["condition"])

    def test_icons_follow_the_same_stance(self):
        with Stance(icon=True):
            self.assertEqual(talks.call_answer(league(), {}, AI, "a1", TODAY), ("not_available", "icon"))

    def test_a_shopping_call_about_him_opens_closed_or_with_its_condition(self):
        call = sell_offer(source=talks.SHOPPING_SOURCE)
        with Stance(cornerstone=True):
            talk = talks.new_talk(league(), {}, call, USER, TODAY)
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "unavailable"))
        self.assertEqual(talk["thread"][0]["text"],
                         "Dee Wing is a franchise cornerstone. AIT won't trade him unless he asks out.")
        self.assertEqual(talks.moves(talk), [])
        with Stance(cornerstone=True, listens=True):
            talk = talks.new_talk(league(), {}, call, USER, TODAY)
        self.assertEqual(talk["stage"], "opener")
        self.assertTrue(talk["thread"][-1]["text"].startswith("Only a historic offer moves him: a comparable star"))
        with Stance():
            talk = talks.new_talk(league(), {}, sell_offer(), USER, TODAY)
        self.assertEqual([line["text"] for line in talk["thread"]], ["AIT would listen on Dee Wing. Interested?"])

    def test_a_would_listen_offer_names_the_historic_price(self):
        from nba_gm_data import trade_user_offers as tuo
        pairing = {"buyer_id": USER, "row": {"id": "a1", "name": "Dee Wing", "team_id": AI},
                   "target": {"key": "stated_want", "label": "a wing", "reason": "x", "id": "t"}, "reasons": [],
                   "direction": "offered", "ask": {"ask": 10.0}, "buyer_value": 12.0}
        with Stance(cornerstone=True, listens=True):
            self.assertTrue(tuo.offer_reasons(league(), pairing)["text"].endswith(
                "Only a historic offer moves him: a comparable star, a top young player with two first-round picks, "
                "or five first-round picks."))
        with Stance():
            self.assertNotIn("historic", tuo.offer_reasons(league(), pairing)["text"])

    def shop_save(self):
        entry = lambda pid, seller: {"player_id": pid, "player_name": pid, "seller_id": seller, "started": TODAY,
                                     "status": "shopping", "decide_by": "2027-02-01", "reasons": ["x"]}
        return {"meta": {"user_team_id": USER},
                "trade_market": {"shopping": {"a1": entry("a1", AI), "a2": entry("a2", AI)}}}

    def test_no_call_about_a_player_his_team_wont_move(self):
        save = self.shop_save()
        protected = lambda canonical, team, player: (
            {"stance": "unavailable", "why": "cornerstone", "terms": ""} if player and player["id"] == "a1"
            else {"stance": "open", "why": None, "terms": ""})
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]), \
             patch.object(talks, "sale_stance", side_effect=protected):
            made = talks.open_shopping_talks(save, TODAY, {"a1": 90.0, "a2": 50.0}, active_fn=league)
        self.assertEqual(made, 1)
        self.assertEqual([talks.subject_id(o) for o in save["user_trade_offers"]], ["a2"])  # the slot went to Eve

    def test_a_call_made_without_a_league_is_screened_the_same_day(self):
        save = self.shop_save()
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            talks.open_shopping_talks(save, TODAY, {"a1": 90.0, "a2": 50.0})
        call = save["user_trade_offers"][0]
        self.assertEqual(talks.subject_id(call), "a1")
        built = []
        with Stance(cornerstone=True):
            talks.talk_callbacks(lambda: built.append(1) or league(), save, TODAY)
        self.assertEqual(built, [1])
        self.assertEqual(call["offer_context"]["status"], "withdrawn")
        self.assertIn("franchise cornerstone", call["offer_context"]["unavailable_reason"])
        talks.talk_callbacks(lambda: built.append(1) or league(), save, TODAY)
        self.assertEqual(built, [1])  # nothing left to screen: no league built


class GoneWordsTests(unittest.TestCase):
    def traded_save(self):
        log = {"transaction_type": "trade", "date": "2027-01-18", "teams": [USER, OTHER],
               "assets": {"from_assets": [{"kind": "player", "id": "u1"}, {"kind": "pick", "id": "pick_usr-2029-1"}],
                          "to_assets": [{"kind": "player", "id": "o1"}]}}
        return {"meta": {"user_team_id": USER}, "transaction_logs": [log],
                "roster_overrides": {"u1": OTHER, "u2": None, "a2": OTHER},
                "draft_pick_overrides": {"pick_usr-2029-1": OTHER, "pick_ai-2028-1": "used_draft_pick"}}

    def test_plain_reasons(self):
        save, names = self.traded_save(), talks.team_names(league())
        player = lambda pid, label: {"kind": "player", "id": pid, "label": label}
        self.assertEqual(talks.gone_words(save, player("u1", "Ann Guard"), USER, USER, names),
                         "Ann Guard is no longer on your roster: he went to the Other Town Others in your trade with "
                         "them.")
        self.assertEqual(talks.gone_words(save, player("u2", "Bo Guard"), USER, USER, names),
                         "Bo Guard is no longer on your roster: you waived him.")
        self.assertEqual(talks.gone_words(save, player("a2", "Eve Big"), AI, USER, names),
                         "Eve Big is no longer with the AI City Bots: he is now with the Other Town Others.")
        self.assertEqual(talks.gone_words(save, {"kind": "pick", "id": "pick_usr-2029-1"}, USER, USER, names),
                         "Your 2029 first-round pick is gone: it went to the Other Town Others in your trade with them.")
        self.assertEqual(talks.gone_words(save, {"kind": "pick", "id": "pick_ai-2028-1"}, AI, USER, names),
                         "AI City Bots' 2028 first-round pick has been used.")
        # Without a league the words still read (the abbreviation from the id; a name from the label or the id).
        self.assertEqual(talks.gone_words(save, {"kind": "player", "id": "player_was-kyshawn-george"}, USER, USER),
                         "Kyshawn George is no longer on your roster.")


class StaleOfferTests(unittest.TestCase):
    """The Keyshawn George flow, server side: A asks about Ann Guard; B's price includes her; B completes; A must no
    longer be actionable, and C (about Bo Guard) must survive."""

    def inbox(self):
        a = buy_offer("A", "u1")
        b = sell_offer("B")
        b["talk"] = {"kind": "sell", "partner_id": AI, "subject_id": "a1", "stage": "offer", "options": ["a1"],
                     "struck": [], "chosen": "a1", "step": 0, "asks_left": 1, "final": False, "outcome": None,
                     "thread": [], "table": None,
                     "ladder": [{"id": "b1", "from_team_id": AI, "to_team_id": USER,
                                 "from_assets": [{"kind": "player", "id": "a1", "label": "Dee Wing"}],
                                 "to_assets": [{"kind": "player", "id": "u1", "label": "Ann Guard"}]}]}
        c = buy_offer("C", "u2", partner=OTHER, get=("o1",))
        d = buy_offer("D", "u3")  # a talk about Cy Guard whose price on the table asks for Ann Guard too
        d["talk"] = {"kind": "buy", "partner_id": AI, "subject_id": "u3", "stage": "offer", "options": ["u3"],
                     "struck": [], "chosen": "u3", "step": 0, "asks_left": 1, "final": False, "outcome": None,
                     "thread": [], "table": None,
                     "ladder": [{"id": "d1", "from_team_id": USER, "to_team_id": AI,
                                 "from_assets": [{"kind": "player", "id": "u3", "label": "Cy Guard"},
                                                 {"kind": "player", "id": "u1", "label": "Ann Guard"}],
                                 "to_assets": [{"kind": "player", "id": "a2", "label": "Eve Big"}]}]}
        e = buy_offer("E", "u3", partner=OTHER, get=("o1",))  # an opener naming Ann Guard as one option
        e["talk"] = {"kind": "buy", "partner_id": OTHER, "subject_id": "u3", "stage": "opener",
                     "options": ["u3", "u1"], "struck": [], "chosen": None, "ladder": [], "step": 0, "asks_left": 0,
                     "final": False, "thread": [], "outcome": None}
        return {"meta": {"user_team_id": USER}, "user_trade_offers": [a, b, c, d, e], "transaction_logs": [
            {"transaction_type": "trade", "date": TODAY, "teams": [AI, USER],
             "assets": {"from_assets": [{"kind": "player", "id": "a1"}],
                        "to_assets": [{"kind": "player", "id": "u1"}]}}],
            "roster_overrides": {"u1": AI, "a1": USER}}

    def test_after_the_trade_only_the_talks_that_used_her_close(self):
        save = self.inbox()
        save["user_trade_offers"][1]["offer_context"]["status"] = "accepted_executed"  # B is the trade itself
        closed = talks.prune_stale_offers(save, TODAY, talks.team_names(league()))
        status = {o["proposal"]["id"]: o["offer_context"]["status"] for o in save["user_trade_offers"]}
        self.assertEqual(closed, 2)
        self.assertEqual(status, {"A": "unavailable", "B": "accepted_executed", "C": "pending_user_review",
                                  "D": "unavailable", "E": "pending_user_review"})
        a = save["user_trade_offers"][0]["offer_context"]
        self.assertEqual(a["unavailable_reason"],
                         "Ann Guard is no longer on your roster: he went to the AI City Bots in your trade with them.")
        self.assertEqual(save["user_trade_offers"][3]["talk"]["outcome"], "unavailable")
        e = save["user_trade_offers"][4]["talk"]
        self.assertEqual((e["options"], e["struck"]), (["u3"], ["u1"]))  # still asks about Cy Guard

    def test_a_builder_trade_says_which_talks_it_closed(self):
        # PASS1-1213 review: the trade itself (an older step) or the new pass may close the talk; either way the page
        # is told which talk closed and what of yours its deal used.
        from nba_gm_data.app_actions import _close_overtaken_offers, _waiting_offers
        save = self.inbox()
        save["state"] = {"current_date": TODAY}
        save["user_trade_offers"][1]["offer_context"]["status"] = "accepted_executed"
        waiting = _waiting_offers(save)
        save["user_trade_offers"][0]["offer_context"]["status"] = "stale_asset_moved"  # closed by the trade itself
        lines = _close_overtaken_offers(league(), save, waiting)
        # PASS61-STALE: two talks with one team closed for one reason are said once (A and D both used Ann Guard).
        self.assertEqual(lines, ["AIT talks closed: their deal used Ann Guard."])
        self.assertEqual(_close_overtaken_offers(league(), save), [], "nothing more to close, nothing said")

    def test_an_opener_goes_on_while_one_of_its_players_is_still_there(self):
        save = self.inbox()
        f = buy_offer("F", "u1", partner=OTHER, get=("o1",))  # about Ann Guard first, Cy Guard too
        f["talk"] = {"kind": "buy", "partner_id": OTHER, "subject_id": "u1", "stage": "opener",
                     "options": ["u1", "u3"], "struck": [], "chosen": None, "ladder": [], "step": 0, "asks_left": 0,
                     "final": False, "thread": [], "outcome": None}
        g = sell_offer("G")  # the AI team offered Dee Wing, who is now yours
        g["talk"] = {"kind": "sell", "partner_id": AI, "subject_id": "a1", "stage": "opener", "options": ["a1"],
                     "struck": [], "chosen": None, "ladder": [], "step": 0, "asks_left": 0, "final": False,
                     "thread": [], "outcome": None}
        save["user_trade_offers"] = [f, g]
        talks.prune_stale_offers(save, TODAY, talks.team_names(league()))
        self.assertEqual((f["offer_context"]["status"], f["talk"]["options"]), ("pending_user_review", ["u3"]))
        self.assertEqual(g["offer_context"]["status"], "unavailable")
        self.assertEqual(g["offer_context"]["unavailable_reason"], "Dee Wing is already on your roster.")

    def test_every_move_is_checked_again(self):
        save, base = self.inbox(), league()
        base["players"][0]["team_id"] = AI      # Ann Guard went to the AI team
        base["players"][3]["team_id"] = USER    # ... for Dee Wing
        a, _, c, d, e = save["user_trade_offers"]
        check = talks.unavailable_check(base, save, a, USER, TODAY, "ask_more")
        self.assertEqual(check, {"reason": "Ann Guard is no longer on your roster: he went to the AI City Bots in "
                                           "your trade with them.", "close": True})
        self.assertTrue(talks.unavailable_check(base, save, d, USER, TODAY, "accept")["close"])  # its price used her
        self.assertIsNone(talks.unavailable_check(base, save, c, USER, TODAY, "ask_about"))
        # An option that moved: only that move is out of date; the talk goes on about Cy Guard.
        moved = talks.unavailable_check(base, save, e, USER, TODAY, "ask_about", {"player_id": "u1"})
        self.assertFalse(moved["close"])
        self.assertIsNone(talks.unavailable_check(base, save, e, USER, TODAY, "ask_about", {"player_id": "u3"}))
        # Your own package naming a player you no longer have.
        mine = talks.unavailable_check(base, save, c, USER, TODAY, "make_offer",
                                       {"send": [{"kind": "player", "id": "u1"}], "receive": []})
        self.assertEqual((mine["close"], mine["reason"].split(":")[0]), (False, "Ann Guard is no longer on your roster"))
        # The offer's own state: closed offers say why.
        a["offer_context"]["status"] = "stale_asset_moved"
        self.assertEqual(talks.unavailable_check(base, save, a, USER, TODAY)["reason"],
                         "Ann Guard is no longer on your roster: he went to the AI City Bots in your trade with them.")
        for status, words in (("accepted_executed", "You already made this trade."),
                              ("talk_lapsed", "These talks lapsed."),
                              ("expired_trade_deadline", "The trade deadline has passed.")):
            c["offer_context"]["status"] = status
            self.assertEqual(talks.unavailable_check(base, save, c, USER, TODAY)["reason"], words)

    def test_a_talk_about_their_protected_player_is_refused(self):
        save = {"meta": {"user_team_id": USER}}
        offer = sell_offer()
        with Stance(cornerstone=True):
            check = talks.unavailable_check(league(), save, offer, USER, TODAY, "make_offer", {"send": [], "receive": []})
        self.assertEqual(check["reason"], "Dee Wing is a franchise cornerstone. AIT won't trade him unless he asks out.")
        self.assertTrue(check["close"])
        with Stance(cornerstone=True, listens=True):
            self.assertIsNone(talks.unavailable_check(league(), save, offer, USER, TODAY, "make_offer", {}))

    def test_close_unavailable_closes_the_whole_card(self):
        save = self.inbox()
        repeat = buy_offer("A2", "u1")  # a folded repeat of A (same team, same player)
        save["user_trade_offers"].append(repeat)
        self.assertEqual(talks.close_unavailable(save, save["user_trade_offers"][0], "gone", TODAY, USER), 2)
        self.assertEqual(repeat["offer_context"]["unavailable_reason"], "gone")
        self.assertEqual(save["user_trade_offers"][2]["offer_context"]["status"], "pending_user_review")

    def test_the_daily_pass_runs_with_lapsing(self):
        save = self.inbox()
        talks.lapse_idle_talks(save, TODAY)
        self.assertEqual(save["user_trade_offers"][0]["offer_context"]["status"], "unavailable")
        self.assertEqual(save["user_trade_offers"][2]["offer_context"]["status"], "pending_user_review")


class RealLeagueStaleOfferTests(unittest.TestCase):
    """The George flow end to end on a real new league, through the two handlers: two teams ask about the same player
    (A and B); you trade him in B; A answers "unavailable" with the reason; C, about another player, still talks."""

    @classmethod
    def setUpClass(cls):
        from nba_gm_data.app_actions import load_app_canonical
        from nba_gm_data.save import (canonical_with_save, create_league_save, ensure_league_save_defaults, load_save,
                                      queue_user_trade_offers, write_save)
        from nba_gm_data import transactions as tx
        cls.tmp = tempfile.TemporaryDirectory()
        cls.canonical = load_app_canonical(ROOT)
        cls.path = Path(cls.tmp.name) / "stale.json"
        create_league_save(ROOT, cls.canonical, "NOP", cls.path, seed=11)
        save = ensure_league_save_defaults(load_save(cls.path), cls.canonical)
        # The scenario needs buyers who name one player. The coach's view moves your players' minutes, and so their
        # prices and who asks (PASS81-COACH-PLAN): a buyer that names two rightly stays open about the other.
        save.pop("coach_view", None)
        board = tx.with_transaction_context(canonical_with_save(cls.canonical, save))
        cls.user = user = save["meta"]["user_team_id"]
        abbrev = tx.team_by_id(board, user)["abbrev"]
        roster = sorted((p for p in board["players"] if p.get("team_id") == user),
                        key=lambda p: -float(p.get("overall") or 0))
        found: dict[str, list] = {}
        for player in roster[:12]:
            report = tx.find_trade_for_assets(board, abbrev, [{"kind": "player", "id": player["id"]}], abbrev,
                                              limit=8, seed=3)
            by_team = {}
            for candidate in report["candidates"]:
                partner = next(e for e in candidate["evaluations"] if e["perspective_team_id"] != user)
                if partner.get("accepted") and candidate["legality"]["status"] == "legal":
                    by_team.setdefault(partner["perspective_team_id"], tx.mark_ai_trade_accepted(candidate))
            if by_team:
                found[player["id"]] = list(by_team.values())
            if any(len(v) >= 2 for v in found.values()) and len(found) >= 2:
                break
        twice = next((pid for pid, rows in found.items() if len(rows) >= 2), None)
        other = next((pid for pid in found if pid != twice), None)
        cls.ready = bool(twice and other)
        if cls.ready:
            cls.player_id = twice
            cls.a, cls.b = found[twice][0], found[twice][1]
            cls.c = found[other][0]
            queue_user_trade_offers(save, [cls.a, cls.b, cls.c], save["state"]["current_date"])
        write_save(cls.path, save)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_the_george_flow(self):
        from nba_gm_data.app_actions import respond_user_trade_offer_action, trade_talk_action
        if not self.ready:
            self.skipTest("no player on this roster drew two buyers on this date")
        pid = lambda c: c["proposal"]["id"]
        opened = trade_talk_action(self.canonical, self.path, {"proposal_id": pid(self.a), "move": "ask_about"})
        self.assertEqual(opened["status"], "open")
        trade_talk_action(self.canonical, self.path, {"proposal_id": pid(self.b), "move": "best_offer"})
        done = trade_talk_action(self.canonical, self.path, {"proposal_id": pid(self.b), "move": "accept"})
        self.assertEqual(done["status"], "applied")
        saved = json.loads(self.path.read_text())
        moved_to = saved["roster_overrides"][self.player_id]
        self.assertNotEqual(moved_to, self.user)
        listed = {o["proposal"]["id"] for o in done["offers"]["offers"]}
        self.assertNotIn(pid(self.a), listed)
        self.assertIn(pid(self.c), listed)  # the unrelated offer survives
        # A's window was still open: every way of acting on it says why it is gone and changes nothing.
        name = next(a["label"] for a in self.a["proposal"]["from_assets"] if a["id"] == self.player_id)
        for move in ("ask_more", "accept", "make_offer", "walk_away"):
            answer = trade_talk_action(self.canonical, self.path, {"proposal_id": pid(self.a), "move": move})
            self.assertEqual((answer["status"], answer["closed"]), ("unavailable", True), move)
            self.assertTrue(answer["reason"].startswith(f"{name} is no longer on your roster: he went to the "), answer)
            self.assertTrue(answer["reason"].endswith("in your trade with them."))
        plain = respond_user_trade_offer_action(self.canonical, self.path,
                                                {"proposal_id": pid(self.a), "decision": "accept"})
        self.assertEqual(plain["status"], "unavailable")
        self.assertEqual(json.loads(self.path.read_text())["roster_overrides"][self.player_id], moved_to)
        # Dismissing the completed offer B is harmless; C still talks.
        dismissed = respond_user_trade_offer_action(self.canonical, self.path,
                                                    {"proposal_id": pid(self.b), "decision": "reject",
                                                     "summary_only": True})
        self.assertEqual(dismissed["status"], "not_pending")
        still = trade_talk_action(self.canonical, self.path, {"proposal_id": pid(self.c), "move": "ask_about"})
        self.assertIn(still["status"], {"open", "over"})


if __name__ == "__main__":
    unittest.main()
