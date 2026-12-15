"""Pass 4 (C5, docs/agents/tasks/pass4-1214-T.md): a buyer asking about several of your players remembers the others
when the discussion about one of them fails.

On the user's Washington career Milwaukee asked about Rocco VanDijk, Efe Fall II and Kasparas Jakučionis (Oct 8 2033);
the user turned down its price for Fall II and the whole talk ended, VanDijk and Jakučionis with it (Phoenix the same
on Feb 2 2034). Now one player ruled out (offer too low, not right now, untouchable, his deal falling through, him
leaving your roster) takes only him out of the talk: the team asks about the players still worth talking about.
"End talks" ends all of it; the opener's no's for everyone, the team walking out and expiry still end it; what you
said about the player (a refused price, not right now, untouchable) and what walking away after asks cost you stay."""
import unittest
from copy import deepcopy
from unittest.mock import patch

from nba_gm_data import trade_standing as standing
from nba_gm_data import trade_talks as talks

from tests.test_trade_talks import AI, USER, active, offer, opener, package

TODAY = "2027-01-20"
PRICES = {p: [package(9.0, 1.0, f"{p}-first"), package(6.0, 2.0, f"{p}-second")] for p in ("u1", "u2", "u3")}


def run(talk, moves, *, prices=PRICES, row=None, save=None, league=None, asks=2):
    save = save if save is not None else {"meta": {"user_team_id": USER}}
    row = row or offer()
    row["talk"] = talk
    with patch.object(talks, "asks_allowed", return_value=asks), \
         patch.object(talks, "_holds", return_value=False), patch.object(talks, "_walks_out", return_value=False), \
         patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]), \
         patch.object(talks, "ladder", side_effect=lambda a, o, t, p, u, steps: deepcopy(prices.get(p, [])[:steps])):
        for move, extra in moves:
            talks.act(league or active(), save, row, move, extra, USER, TODAY)
    return save, row


def said(talk, who="them"):
    return [line["text"] for line in talk["thread"] if line["who"] == who][-1]


class OnePlayerRuledOutTests(unittest.TestCase):
    def test_offer_too_low_for_one_goes_on_about_the_other_two(self):
        save, row = run(opener(), [("ask_about", {"player_id": "u2"}), ("walk_away", {})])
        talk = row["talk"]
        self.assertEqual((talk["stage"], talk["outcome"]), ("opener", None))
        self.assertEqual(talk["options"], ["u1", "u3"])
        self.assertIn("u2", talk["struck"])
        self.assertEqual(said(talk, "you"), "That's not enough for him.")
        self.assertEqual(said(talk), "Understood. We'll call if we can do better on Bo Guard. "
                                     "Would you move Ann Guard or Cy Guard?")
        # His refused price is kept (the team comes back for him only with a clearly better one); the others are free.
        self.assertIsNotNone(talks.refused_price(save, AI, "u2", TODAY))
        self.assertIsNone(talks.refused_price(save, AI, "u1", TODAY))
        self.assertEqual(row["offer_context"]["status"], "pending_user_review")
        # Back at its question: ask about either, or end the whole talk.
        self.assertEqual(talks.moves(talk), ["ask_about", "not_available", "best_offer", "not_now", "walk_away"])
        _, row = run(talk, [("ask_about", {"player_id": "u3"})], row=row, save=save)
        self.assertEqual(row["talk"]["stage"], "offer")
        self.assertEqual(talks.current_package(row["talk"])["to_assets"][0]["id"], "u3-first")

    def test_not_right_now_for_one_is_remembered_for_him_only(self):
        save, row = run(opener(), [("ask_about", {"player_id": "u1"}), ("not_now", {})])
        talk = row["talk"]
        self.assertEqual(talk["stage"], "opener")
        self.assertEqual(talk["options"], ["u2", "u3"])
        self.assertEqual(said(talk), "Understood. We'll check back on Ann Guard in a couple of months. "
                                     "Would you move Bo Guard or Cy Guard?")
        self.assertTrue(talks.not_available(save, AI, "u1", "2027-03-20"))
        self.assertFalse(talks.not_available(save, AI, "u2", "2027-01-21"))

    def test_untouchable_for_one_goes_on_as_before(self):
        save, row = run(opener(), [("ask_about", {"player_id": "u1"}), ("not_available", {"scope": "league"})])
        self.assertEqual(said(row["talk"]), "Understood. Would you move Bo Guard or Cy Guard?")
        self.assertTrue(talks.off_market(save, "u1", "2027-02-01"))

    def test_no_price_then_not_right_now_goes_on_about_the_rest(self):
        prices = {"u2": PRICES["u2"]}
        save, row = run(opener(), [("ask_about", {"player_id": "u1"}), ("not_now", {})], prices=prices)
        self.assertEqual(row["talk"]["stage"], "opener")
        self.assertEqual(row["talk"]["options"], ["u2", "u3"])
        self.assertTrue(talks.not_available(save, AI, "u1", "2027-02-01"))

    def test_each_one_ruled_out_in_turn_then_the_talk_ends(self):
        save, row = run(opener(), [("ask_about", {"player_id": "u1"}), ("walk_away", {}),
                                   ("ask_about", {"player_id": "u2"}), ("walk_away", {})])
        self.assertEqual(row["talk"]["options"], ["u3"])
        _, row = run(row["talk"], [("ask_about", {"player_id": "u3"}), ("walk_away", {})], row=row, save=save)
        talk = row["talk"]
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "walked_away"))
        self.assertEqual(said(talk), "Understood. We'll call if we can do better.")  # the last one: as before
        for player in ("u1", "u2", "u3"):
            self.assertIsNotNone(talks.refused_price(save, AI, player, TODAY))

    def test_its_best_offer_after_one_was_ruled_out_is_about_the_rest(self):
        _, row = run(opener(), [("ask_about", {"player_id": "u1"}), ("walk_away", {}), ("best_offer", {})])
        talk = row["talk"]
        self.assertEqual((talk["stage"], talk["chosen"]), ("offer", "u2"))
        self.assertTrue(talk["final"])


class WholeTalkEndsTests(unittest.TestCase):
    def test_end_talks_on_a_price_ends_all_of_it(self):
        save, row = run(opener(), [("ask_about", {"player_id": "u2"}), ("walk_away", {"all": True})])
        talk = row["talk"]
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "walked_away"))
        self.assertEqual((said(talk, "you"), said(talk)), ("We'll pass.", "Understood. AIT will keep looking."))
        self.assertIsNotNone(talks.refused_price(save, AI, "u2", TODAY))  # the price on the table was turned down
        self.assertFalse(talks.not_available(save, AI, "u1", TODAY))      # the others: nothing remembered

    def test_end_talks_back_at_its_question(self):
        save, row = run(opener(), [("ask_about", {"player_id": "u2"}), ("walk_away", {}), ("walk_away", {"all": True})])
        talk = row["talk"]
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "walked_away"))
        self.assertEqual(said(talk, "you"), "We'll pass.")
        self.assertIsNone(talks.refused_price(save, AI, "u1", TODAY))

    def test_the_openers_no_for_everyone_still_ends_it(self):
        _, row = run(opener(), [("not_now", {})])
        self.assertEqual((row["talk"]["stage"], row["talk"]["outcome"]), ("over", "not_now"))
        self.assertNotIn("walk_away", talks.moves(opener()))  # a fresh opener keeps its three remembered no's

    def test_a_buyer_asking_about_one_player_ends_as_before(self):
        _, row = run(opener(options=("u1",)), [("ask_about", {"player_id": "u1"}), ("walk_away", {})])
        self.assertEqual((row["talk"]["stage"], row["talk"]["outcome"]), ("over", "walked_away"))

    def test_a_seller_ends_as_before(self):
        talk = opener("sell", ("a1",))
        talk["subject_id"] = "a1"
        _, row = run(talk, [("ask_about", {"player_id": "a1"}), ("walk_away", {})], row=offer(kind="sell"),
                     prices={"a1": PRICES["u1"]})
        self.assertEqual((row["talk"]["stage"], row["talk"]["outcome"]), ("over", "walked_away"))

    def test_the_team_walking_out_still_ends_it(self):
        talk = opener()
        talk.update(stage="offer", chosen="u2", ladder=[package(3.0, 4.0, "best")], step=0, asks_left=0, final=True)
        with patch.object(talks, "_walks_out", return_value=True):
            save, row = {"meta": {"user_team_id": USER}}, offer()
            row["talk"] = talk
            with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
                talks.act(active(), save, row, "ask_more", {}, USER, TODAY)
        self.assertEqual((row["talk"]["stage"], row["talk"]["outcome"]), ("over", "they_walked"))


class WhatIsKeptTests(unittest.TestCase):
    def test_walking_away_after_asks_still_costs_and_says_so(self):
        save, row = run(opener(), [("ask_about", {"player_id": "u2"}), ("ask_more", {}), ("walk_away", {})])
        talk = row["talk"]
        self.assertEqual(talk["stage"], "opener")
        self.assertEqual(standing.gm_standing(save, AI, TODAY), standing.WALK_AFTER_ASKS_GM)
        self.assertEqual(talk["thread"][-1]["note"], "That cost you with AIT's GM: you walked away after making him "
                                                     "work. From here he'll call you a little less often.")

    def test_pressing_counts_carry_on_and_a_final_offer_date_does_not(self):
        talk = opener()
        talk.update(stage="offer", chosen="u2", ladder=[package(3.0, 4.0, "best")], step=0, asks_left=0, final=True,
                    presses=1)
        row = offer()
        row["offer_context"]["final_offer"] = {"respond_by": "2027-01-22", "made_in_talks": True}
        _, row = run(talk, [("walk_away", {})], row=row)
        self.assertEqual(row["talk"]["presses"], 1)      # the GM still remembers being pressed in these talks
        self.assertNotIn("final_offer", row["offer_context"])  # its answer-by day was for his price

    def test_a_final_offer_that_arrived_final_stays_final(self):
        row = offer(final={"respond_by": "2027-01-21", "text": "Final"})
        _, row = run(opener(), [("ask_about", {"player_id": "u1"}), ("walk_away", {}),
                                ("ask_about", {"player_id": "u2"})], row=row, asks=0)
        self.assertTrue(row["talk"]["final"])

    def test_only_players_still_worth_talking_about(self):
        league = active()
        league["players"][2]["team_id"] = "team_other"   # Cy Guard (u3) has moved on
        save = {"meta": {"user_team_id": USER}}
        talks.remember_not_available(save, AI, ["u1"], "2027-01-01")  # told this team earlier: not Ann Guard
        _, row = run(opener(), [("ask_about", {"player_id": "u2"}), ("walk_away", {})], league=league, save=save)
        self.assertEqual((row["talk"]["stage"], row["talk"]["outcome"]), ("over", "walked_away"))
        held = active()
        with patch.object(talks, "_unmovable", return_value={"u3"}):  # the trade rules hold him (just signed)
            _, row = run(opener(), [("ask_about", {"player_id": "u2"}), ("walk_away", {})], league=held)
        self.assertEqual(row["talk"]["options"], ["u1"])


class TheirSideTests(unittest.TestCase):
    """The deal about one player falls through on the team's side: a call back, an accept, a trade elsewhere."""

    def priced(self, chosen="u2"):
        talk = opener()
        talk.update(stage="offer", chosen=chosen, ladder=[package(3.0, 4.0, "best")], step=0, asks_left=1,
                    final=False, seen={"date": TODAY}, names={"u1": "Ann Guard", "u2": "Bo Guard", "u3": "Cy Guard"})
        row = offer()
        row["talk"] = talk
        return row

    def test_a_call_back_about_a_deal_that_fell_through_asks_about_the_others(self):
        row = self.priced()
        with patch.object(talks, "_off_the_table", return_value=True):
            outcome = talks.callback(active(), {"meta": {"user_team_id": USER}}, row, USER, "2027-01-24")
        self.assertEqual(outcome, "others")
        self.assertEqual(row["talk"]["stage"], "opener")
        self.assertEqual(said(row["talk"]), "Things have changed on our end. That deal is off the table. "
                                            "Would you move Ann Guard or Cy Guard?")
        self.assertEqual(row["talk"]["called_back"], "2027-01-24")

    def test_a_call_back_with_nothing_left_for_him_asks_about_the_others(self):
        row = self.priced()
        with patch.object(talks, "position_change", return_value="cap"), patch.object(talks, "ladder", return_value=[]), \
             patch.object(talks, "_off_the_table", return_value=False), \
             patch.object(talks, "_needed_price", return_value=None), \
             patch.object(talks, "fresh_candidate", side_effect=ValueError), \
             patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            outcome = talks.callback(active(), {"meta": {"user_team_id": USER}}, row, USER, "2027-01-24")
        self.assertEqual(outcome, "others")
        self.assertEqual(said(row["talk"]), "Our cap picture has changed. We can't make it work on Bo Guard anymore. "
                                            "Would you move Ann Guard or Cy Guard?")

    def test_he_left_your_roster_the_talk_goes_on_from_the_saves_records(self):
        row = self.priced()
        save = {"meta": {"user_team_id": USER}, "user_trade_offers": [row], "roster_overrides": {"u2": "team_other"}}
        self.assertEqual(talks.prune_stale_offers(save, "2027-01-22"), 0)
        talk = row["talk"]
        self.assertEqual((talk["stage"], talk["options"]), ("opener", ["u1", "u3"]))
        self.assertEqual(said(talk), "With Bo Guard gone, that deal is off. Would you move Ann Guard or Cy Guard?")
        self.assertEqual(row["offer_context"]["status"], "pending_user_review")

    def test_a_piece_of_theirs_moved(self):
        row = self.priced()
        save = {"meta": {"user_team_id": USER}, "user_trade_offers": [row], "roster_overrides": {"best": "team_other"}}
        self.assertEqual(talks.prune_stale_offers(save, "2027-01-22"), 0)
        self.assertEqual(said(row["talk"]), "Things have changed on our end. That deal is off the table. "
                                            "Would you move Ann Guard or Cy Guard?")

    def test_nobody_left_it_closes_as_before(self):
        row = self.priced()
        save = {"meta": {"user_team_id": USER}, "user_trade_offers": [row],
                "roster_overrides": {"u1": "team_other", "u2": "team_other", "u3": None}}
        self.assertEqual(talks.prune_stale_offers(save, "2027-01-22"), 1)
        self.assertEqual(row["offer_context"]["status"], talks.UNAVAILABLE)


if __name__ == "__main__":
    unittest.main()
