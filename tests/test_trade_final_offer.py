"""TRADE-FINAL-OFFER (docs/agents/tasks/trade-final-offer.md): a team's first answer in trade talks is a normal offer
you can ask more from or counter, never already its final one.

User playtest note, 2026-12-10: "Still every time in negotiations on the first round I am getting that it's the final
offer." Sacramento's first answer for Tari Eason was "Our best for Tari Eason: Domantas Sabonis. That's as far as we
go." (a one-player offer: nothing smaller to open with), and Denver's was final with an answer-by date (an impatient
office made every offer final on arrival). Final, take it or leave it, now comes once the office's patience runs out
after asks for more, or on trade deadline day, and the words say why."""
import unittest
from copy import deepcopy
from unittest.mock import patch

from nba_gm_data import trade_market as tm
from nba_gm_data import trade_standing as standing
from nba_gm_data import trade_talks as talks
from nba_gm_data.save import queue_user_trade_offers

from tests.test_trade_market import office_row
from tests.test_trade_talks import AI, USER, active, offer, opener, package

SUMMER = "2027-07-01"


def league(patience):
    """The talks' league with the AI office's traits (``front_office.office`` reads them)."""
    canonical = active()
    canonical["front_office_traits"] = {AI: office_row("AIT", patience=patience)}
    return canonical


def save_with(patience, day):
    return {"meta": {"user_team_id": USER}, "state": {"current_date": day},
            "front_office_traits": {"teams": {AI: office_row("AIT", patience=patience)}, "base_season": 2026}}


def queued(save, day, row=None):
    """The offer as it reaches your inbox on ``day`` (where an offer used to be stamped final on arrival)."""
    with patch("nba_gm_data.save.add_news"), \
            patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
        queue_user_trade_offers(save, [row or offer("o1")], day)
    return save["user_trade_offers"][-1]


class Talks:
    """Runs moves with the office's real patience count (``counter_round_limit`` stubbed to ``limit``), the ladder
    given, and no holds or walk-outs unless asked for."""

    def __init__(self, patience, limit, packages, *, day=SUMMER):
        self.league, self.packages, self.day = league(patience), packages, day
        self.limit = limit

    def run(self, save, row, moves):
        packages = self.packages
        with patch("nba_gm_data.trade_counters.counter_round_limit", return_value=self.limit), \
                patch.object(talks, "_holds", return_value=False), patch.object(talks, "_walks_out", return_value=False), \
                patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]), \
                patch.object(talks, "ladder", side_effect=lambda a, o, t, p, u, steps: deepcopy(
                    packages if steps >= len(packages) else ([packages[-1]] if steps == 1 else packages[:steps]))):
            if "talk" not in row:
                row["talk"] = opener()
            for move, extra in moves:
                talks.act(self.league, save, row, move, extra, USER, self.day)
        return row["talk"]


class FirstAnswerTests(unittest.TestCase):
    LADDER = [package(9.0, 1.0, "first"), package(3.0, 4.0, "best")]

    def assert_open(self, talk, row):
        self.assertEqual(talk["stage"], "offer")
        self.assertFalse(talk["final"])
        self.assertGreaterEqual(talk["asks_left"], 1)
        self.assertIn("ask_more", talks.moves(talk))
        self.assertIn("make_offer", talks.moves(talk))  # you can counter
        self.assertFalse((row.get("offer_context") or {}).get("final_offer"))
        last = talk["thread"][-1]["text"]
        for final_words in ("Our best", "as far as we go", "final", "answer by"):
            self.assertNotIn(final_words, last)

    def test_an_impatient_office_answers_first_with_a_normal_offer(self):
        """Denver (patience 26, the league's second lowest): its offer no longer arrives final; one ask for more, then
        its final offer, which says why and wants an answer the next day."""
        save = save_with(15.0, SUMMER)
        row = queued(save, SUMMER)
        self.assertIsNone(row["offer_context"]["final_offer"])
        run = Talks(15.0, 1, self.LADDER)
        talk = run.run(save, row, [("ask_about", {"player_id": "u1"})])
        self.assert_open(talk, row)
        self.assertEqual(talk["thread"][-1]["text"], "For Ann Guard: first.")
        talk = run.run(save, row, [("ask_more", {})])
        self.assertTrue(talk["final"])
        self.assertEqual(talk["final_why"], "value")
        self.assertEqual(talks.current_package(talk)["to_assets"][0]["id"], "best")
        self.assertEqual(talk["thread"][-1]["text"], "Our best for Ann Guard: best. We can't add any more and still make "
                                                     "it work for us. We don't drag talks out: answer by Jul 2.")
        final = row["offer_context"]["final_offer"]
        self.assertEqual((final["respond_by"], final["cause"]), ("2027-07-02", "impatient"))
        self.assertEqual(standing.standing(save, AI, SUMMER), 0.0)  # asking within its patience costs nothing
        # Its answer-by day lapses as final offers always have.
        self.assertEqual(tm.expire_final_offers(save, "2027-07-02"), 0)
        self.assertEqual(tm.expire_final_offers(save, "2027-07-03"), 1)

    def test_a_one_package_offer_is_not_final_at_once(self):
        """Sacramento's case: a single package (nothing smaller to open with and no pick of yours to ask for). Its
        first answer is a normal offer; asking for more hears it is already its best, and why, at no cost."""
        save = save_with(60.0, SUMMER)
        row = queued(save, SUMMER)
        run = Talks(60.0, 3, [package(3.0, 4.0, "sabonis")])
        talk = run.run(save, row, [("ask_about", {"player_id": "u1"})])
        self.assert_open(talk, row)
        self.assertEqual(talk["thread"][-1]["text"], "For Ann Guard: sabonis.")
        talk = run.run(save, row, [("ask_more", {})])
        self.assertTrue(talk["final"])
        self.assertEqual(talk["thread"][-1]["text"],
                         "That's already our best for Ann Guard. We can't add any more and still make it work for us.")
        self.assertEqual((talk.get("presses", 0), standing.standing(save, AI, SUMMER)), (0, 0.0))
        self.assertFalse(row["offer_context"].get("final_offer"))  # a patient office waits for your answer
        talk = run.run(save, row, [("ask_more", {})])  # now that is pressing
        self.assertEqual(talk["presses"], 1)
        self.assertEqual(standing.gm_standing(save, AI, SUMMER), standing.PRESS_GM)

    def test_poor_standing_shortens_patience_but_never_to_no_asks(self):
        save = save_with(15.0, SUMMER)
        row = queued(save, SUMMER)
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            standing.change(save, AI, SUMMER, gm=-16.0)  # two asks fewer: more than an impatient office has
        talk = Talks(15.0, 1, self.LADDER).run(save, row, [("ask_about", {"player_id": "u1"})])
        self.assert_open(talk, row)

    def test_a_new_player_starts_a_new_round(self):
        """After an impatient office's final offer on one player, the next player you ask about gets a normal first
        answer again (its answer-by day was about the first one)."""
        save = save_with(15.0, SUMMER)
        row = queued(save, SUMMER)
        run = Talks(15.0, 1, self.LADDER)
        talk = run.run(save, row, [("ask_about", {"player_id": "u1"}), ("ask_more", {})])
        self.assertTrue(talk["final"])
        talk = run.run(save, row, [("not_available", {"player_id": "u1"}), ("ask_about", {"player_id": "u2"})])
        self.assert_open(talk, row)

    def test_deadline_week_allows_one_ask_and_says_why(self):
        day = "2027-02-02"
        save = save_with(90.0, day)
        row = queued(save, day)
        self.assertIsNone(row["offer_context"]["final_offer"])
        run = Talks(90.0, 4, self.LADDER, day=day)
        talk = run.run(save, row, [("ask_about", {"player_id": "u1"})])
        self.assert_open(talk, row)
        self.assertEqual(talk["asks_left"], 1)
        talk = run.run(save, row, [("ask_more", {})])
        self.assertTrue(talk["final"])
        self.assertTrue(talk["thread"][-1]["text"].endswith("The deadline is close: answer by Feb 4."))

    def test_deadline_day_is_final_at_once_and_says_why(self):
        day = "2027-02-05"
        save = save_with(90.0, day)
        row = queued(save, day)
        self.assertEqual(row["offer_context"]["final_offer"]["cause"], "deadline_day")
        talk = Talks(90.0, 4, self.LADDER, day=day).run(save, row, [("ask_about", {"player_id": "u1"})])
        self.assertTrue(talk["final"])
        self.assertEqual(talk["thread"][-1]["text"], "Our best for Ann Guard: best. It's deadline day: answer today.")

    def test_asking_for_its_best_is_still_final_at_once(self):
        save = save_with(60.0, SUMMER)
        row = queued(save, SUMMER)
        talk = Talks(60.0, 3, self.LADDER).run(save, row, [("best_offer", {})])
        self.assertTrue(talk["final"])
        self.assertEqual(talk["thread"][-1]["text"], "Our best for Ann Guard: best. That's as far as we go.")


class OpeningTests(unittest.TestCase):
    """A buyer whose offer is one player opens by also asking for one of your cheapest picks, so there is something to
    talk down (Sabonis for Tari Eason): every opening is a deal its own unchanged check accepts."""

    def picks_league(self):
        canonical = league(60.0)
        canonical["meta"]["active_season"] = "2026-27"
        canonical["draft_picks"] = [
            {"id": "pick_usr_2031_2", "season": "2031-32", "round": 2, "original_team_id": USER,
             "current_owner_team_id": USER},
            {"id": "pick_usr_2029_1", "season": "2029-30", "round": 1, "original_team_id": USER,
             "current_owner_team_id": USER},
        ]
        return canonical

    def checked(self, _active, package_, _today, _seed):
        """Its own check: accepts anything at least as good for it as the one-player deal."""
        ids = [a["id"] for a in package_["from_assets"]]
        extra = 5.0 if "pick_usr_2031_2" in ids else 20.0 if "pick_usr_2029_1" in ids else 0.0
        proposal = {**deepcopy(package_), "id": "p-" + "-".join(ids)}
        return {"proposal": proposal, "legality": {"status": "legal"},
                "evaluations": [{"perspective_team_id": AI, "accepted": True, "net_value": 3.0 + extra,
                                 "acceptance_threshold": 0.0},
                                {"perspective_team_id": USER, "net_value": 4.0 - extra}]}

    def test_a_one_player_buyer_asks_for_your_cheapest_pick_first(self):
        canonical = self.picks_league()
        save = save_with(60.0, SUMMER)
        row = queued(save, SUMMER)
        row["talk"] = opener()
        only = package(3.0, 4.0, "a1")
        tx = talks._tx()
        values = {"pick_usr_2031_2": 6.0, "pick_usr_2029_1": 40.0}
        with patch("nba_gm_data.trade_counters.counter_round_limit", return_value=3), \
                patch.object(talks, "_holds", return_value=False), \
                patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]), \
                patch.object(talks, "ladder", return_value=[deepcopy(only)]), \
                patch.object(talks, "fresh_candidate", side_effect=self.checked), \
                patch.object(tx, "pick_asset_value", side_effect=lambda pick, *_: values[pick["id"]]):
            talks.act(canonical, save, row, "ask_about", {"player_id": "u1"}, USER, SUMMER)
            talk = row["talk"]
            self.assertFalse(talk["final"])
            self.assertEqual(len(talk["ladder"]), 2)  # one opening on top of its price, never two of your picks
            self.assertEqual(talk["thread"][-1]["text"], "For Ann Guard and a 2031 second-round pick: Dee Wing.")
            talks.act(canonical, save, row, "ask_more", {}, USER, SUMMER)
        self.assertTrue(talk["final"])
        self.assertEqual(talk["thread"][-1]["text"],
                         "Our best for Ann Guard: Dee Wing. We can't add any more and still make it work for us.")


if __name__ == "__main__":
    unittest.main()
