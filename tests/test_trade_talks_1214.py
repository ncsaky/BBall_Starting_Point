"""PASS3-1214 (docs/agents/tasks/pass3-1214-T3.md): a trade talk stays alive while there is still a deal to make, and
a move that changed your standing with that GM says so in the conversation.

On the Jan 31 Washington save 9 of the 10 talks that ended "no deal" ended on the user's first line: the team found
no package on the user's roster for the player and closed the talk. Now a talk with no price waits for the user's
offer (judged by the team's own unchanged check), with the other players it asked about and its ways out; a talk
the team refuses (not available, player gone) still closes. Standing notes appear only when the standing moved."""
import unittest
from copy import deepcopy
from unittest.mock import patch

from nba_gm_data import trade_standing as standing
from nba_gm_data import trade_talks as talks

from tests.test_trade_talks import AI, USER, active, offer, opener, package
from tests.test_talks_you_call import Patched

TODAY = "2027-01-20"


def run(talk, moves, prices, *, row=None, asks=2, min_price=None, save=None):
    """Moves on one talk; ``prices`` maps a player id to the price ladder the team would name for him ([]: none)."""
    save = save if save is not None else {"meta": {"user_team_id": USER}}
    row = row or offer()
    row["talk"] = talk
    with patch.object(talks, "asks_allowed", return_value=asks), \
         patch.object(talks, "_holds", return_value=False), patch.object(talks, "_walks_out", return_value=False), \
         patch.object(talks, "shop_min_price", return_value=min_price), \
         patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]), \
         patch.object(talks, "ladder", side_effect=lambda a, o, t, p, u, steps: deepcopy(prices.get(p, [])[:steps])):
        for move, extra in moves:
            talks.act(active(), save, row, move, extra, USER, TODAY)
    return save, row["talk"]


def shopping_row():
    row = offer(kind="sell", subject="u1")
    row["offer_context"]["source"] = talks.SHOPPING_SOURCE
    return row


def sell_opener():
    talk = opener(kind="sell", options=("a1",))
    talk.update(subject_id="a1", origin="shopping")
    return talk


class NoPriceKeepsTheTalkTests(unittest.TestCase):
    def test_a_shopped_player_with_no_price_waits_for_your_offer(self):
        save, talk = run(sell_opener(), [("ask_about", {"player_id": "a1"})], {}, row=shopping_row())
        self.assertEqual(talk["stage"], "build")
        self.assertIsNone(talk.get("outcome"))
        self.assertEqual(talk["thread"][-1]["text"], "Nothing on your roster jumps out at us for Dee Wing. Make us an offer.")
        self.assertEqual(talks.moves(talk), ["make_offer", "not_available", "walk_away"])
        self.assertTrue(talks.can_counter(talk))
        self.assertIsNone(talks.current_package(talk))
        # A plain way out: no price was refused, so nothing about one is remembered.
        save, talk = run(talk, [("walk_away", {})], {}, row=shopping_row(), save=save)
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "walked_away"))
        self.assertIsNone(talks.refused_price(save, AI, "a1", TODAY))

    def test_a_rival_bid_is_named_when_nothing_of_yours_beats_it(self):
        _, talk = run(sell_opener(), [("ask_about", {"player_id": "a1"})], {}, row=shopping_row(), min_price=5.0)
        self.assertEqual(talk["stage"], "build")
        self.assertIn("Another team has offered more. Make us an offer.", talk["thread"][-1]["text"])

    def test_buying_with_no_package_for_the_last_player_it_named_waits_for_your_price(self):
        _, talk = run(opener(options=("u1",)), [("ask_about", {"player_id": "u1"})], {})
        self.assertEqual(talk["stage"], "build")
        self.assertEqual(talk["thread"][-1]["text"],
                         "We can't find a package for Ann Guard that works for us. Tell us what you'd want for him.")
        self.assertEqual(talks.moves(talk), ["make_offer", "not_available", "not_now", "walk_away"])
        self.assertEqual(talk["chosen"], "u1")

    def test_the_other_players_it_named_can_still_be_asked_about(self):
        prices = {"u2": [package(9.0, 1.0, "first"), package(6.0, 2.0, "second")]}
        _, talk = run(opener(), [("ask_about", {"player_id": "u3"}), ("ask_about", {"player_id": "u2"})], prices)
        self.assertEqual(talk["stage"], "offer")
        self.assertEqual(talk["chosen"], "u2")
        self.assertEqual(talks.current_package(talk)["to_assets"][0]["id"], "first")
        self.assertNotIn("u3", talk["options"])

    def test_a_refusal_still_closes(self):
        _, talk = run(sell_opener(), [("not_available", {})], {}, row=shopping_row())
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "not_available"))


class StandingNoteTests(unittest.TestCase):
    def final_talk(self):
        talk = opener()
        talk.update(stage="offer", chosen="u1", ladder=[package(3.0, 4.0, "best")], step=0, asks_left=0, final=True)
        return talk

    def test_pressing_says_what_it_cost_and_what_it_now_means(self):
        save, talk = run(self.final_talk(), [("ask_more", {})], {})
        self.assertEqual(talk["thread"][-1]["text"], "That's our best offer.")
        self.assertEqual(talk["thread"][-1]["note"],
                         "That cost you with AIT's GM: you pressed after his final offer. Other GMs hear about it too. "
                         "From here he'll call you a little less often.")
        # Pressing again: the felt word changes, with the newest thing it costs you.
        _, talk = run(talk, [("ask_more", {})], {}, save=save)
        self.assertEqual(standing.words(standing.standing(save, AI, TODAY)), "Strained")
        self.assertTrue(talk["thread"][-1]["note"].endswith("He's now Strained toward you: he holds back his best offer and asks a higher price in any deal."))

    def test_no_note_when_nothing_changed(self):
        prices = {"u2": [package(9.0, 1.0, "first"), package(6.0, 2.0, "second")]}
        _, talk = run(opener(), [("ask_about", {"player_id": "u2"}), ("ask_more", {})], prices)
        self.assertFalse([line for line in talk["thread"] if line.get("note")])
        _, talk = run(opener(options=("u1",)), [("ask_about", {"player_id": "u1"}), ("walk_away", {})], {})
        self.assertFalse([line for line in talk["thread"] if line.get("note")])  # walking from no price costs nothing

    def test_walking_away_after_making_him_work_says_so(self):
        prices = {"u2": [package(9.0, 1.0, "first"), package(6.0, 2.0, "second"), package(3.0, 4.0, "third")]}
        # Pass 4: "End talks" (walk away from all of it); turning down only his price goes on about the others, with
        # the same note (tests/test_trade_talk_targets_pass4.py).
        _, talk = run(opener(), [("ask_about", {"player_id": "u2"}), ("ask_more", {}), ("walk_away", {"all": True})],
                      prices)
        self.assertEqual(talk["outcome"], "walked_away")
        self.assertEqual(talk["thread"][-1]["note"], "That cost you with AIT's GM: you walked away after making him "
                                                     "work. From here he'll call you a little less often.")


class RepeatCallNoteTests(Patched):
    def test_calling_again_about_a_player_it_refused_says_what_it_cost(self):
        from tests.test_talks_you_call import league
        save = {"meta": {"user_team_id": USER}}
        with patch.object(talks, "call_answer", return_value=("not_available", "core")):
            _, first = talks.place_call(league(), save, AI, "a1", USER, TODAY)
        self.assertFalse([line for line in first["thread"] if line.get("note")])  # asking once is fine
        with patch.object(talks, "call_answer", return_value=("wants", "anything")):
            _, again = talks.place_call(league(), save, AI, "a1", USER, "2027-01-30")
        self.assertEqual(again["thread"][-1]["note"],
                         "That cost you with AIT's GM: you called again about a player he said is not available. "
                         "Other GMs hear about it too. From here he'll call you a little less often.")


class AnythingElseSwapTests(unittest.TestCase):
    """When the finder has nothing in the band, the marked piece swapped directly for the team's other pieces nearest
    it is tried too; each swap is checked in full and the team's own verdict and the value band still decide."""

    def setUp(self):
        from tests import test_trade_anything_else as ae
        self.ae = ae

    def table(self):
        ae = self.ae
        talk = opener()
        talk.update(stage="offer", chosen="u1", asks_left=2, final=False, presses=0,
                    ladder=[talks._package(ae.candidate("o", [ae.WING, ae.R2_2028], price=10.0, user_net=2.0), AI, USER)])
        row = offer()
        row["talk"] = talk
        return row

    def ask(self, row, swaps):
        from nba_gm_data import trade_alternatives as alt
        with patch.object(alt, "search", return_value=[]), \
             patch.object(alt, "swap_candidates", return_value=swaps) as swap, \
             patch.object(talks, "_walks_out", return_value=False), patch.object(talks, "_holds", return_value=False):
            talks.act(self.ae.league(), {"meta": {"user_team_id": USER}}, row, "anything_else", {"unwanted": ["a1"]},
                      USER, TODAY)
        return swap, row["talk"]

    def test_a_swap_the_team_accepts_in_the_band_is_offered(self):
        ae = self.ae
        swap, talk = self.ask(self.table(), [ae.candidate("s", [ae.BIG, ae.R2_2028], price=9.0, user_net=2.5)])
        self.assertEqual(swap.call_args.args[2], AI)          # its own pieces are swapped
        self.assertEqual(list(swap.call_args.args[3]), ["a1"])
        self.assertEqual(swap.call_args.kwargs["date"], TODAY)  # checked on the day
        self.assertEqual(ae.ids(talks._sides(talks.current_package(talk), AI)[0]), ["a2", "pick_ai_2028_2"])
        self.assertTrue(talk["thread"][-1]["text"].startswith("Without Dee Wing, we could do"))

    def test_a_swap_it_refuses_or_outside_the_band_is_not(self):
        ae = self.ae
        for swaps in ([ae.candidate("s", [ae.BIG, ae.R2_2028], price=9.0, user_net=2.5, accepted=False)],
                      [ae.candidate("s", [ae.BIG, ae.R2_2028], price=9.0, user_net=2.0 + alt_band() + 1.0)]):
            _, talk = self.ask(self.table(), swaps)
            self.assertIn("We don't have anything else that works for us at that value.", talk["thread"][-1]["text"])
            self.assertEqual(ae.ids(talks._sides(talks.current_package(talk), AI)[0]), ["a1", "pick_ai_2028_2"])

    def test_swaps_keep_the_rest_of_the_deal_and_only_legal_ones_come_back(self):
        from nba_gm_data import trade_alternatives as alt
        ae = self.ae
        proposal = ae.candidate("o", [ae.WING, ae.R2_2028], price=10.0, user_net=2.0)["proposal"]
        seen = []

        def check(canonical, from_id, to_id, sent, got, **kwargs):
            seen.append((sorted(a["value"] for a in got), kwargs["date"]))
            return {"proposal": {}, "legality": {"status": "illegal" if any(a["value"] == "a3" for a in got) else "legal"}}

        with patch("nba_gm_data.transactions.normalize_assets", side_effect=lambda c, t, specs: specs), \
             patch.object(alt, "replacement_packages", return_value=[[ae.BIG], [ae.GUARD], [ae.WING]]), \
             patch("nba_gm_data.transactions.evaluate_trade", side_effect=check):
            out = alt.swap_candidates(ae.league(), proposal, AI, ["a1"], alt.exclusion(ae.league(), [ae.WING, ae.R2_2028], ["a1"]),
                                      seed=3, date=TODAY)
        self.assertEqual(seen, [(["a2", "pick_ai_2028_2"], TODAY), (["a3", "pick_ai_2028_2"], TODAY)])  # never Dee Wing back
        self.assertEqual(len(out), 1)


def alt_band():
    from nba_gm_data import trade_alternatives as alt
    return alt.ALT_BAND


class DealNoteTests(unittest.TestCase):
    def note(self, entry, *, before_words="Good", after_words="Good"):
        save = {"transaction_logs": [{"id": "t9"}]}
        person = {standing.RESULT_KEY: {"t9": entry}} if entry else {}
        with patch.object(standing, "_person_for", return_value=person), \
             patch.object(talks, "standing_mark", return_value={"total": 0.0, "words": after_words, "seen": ([], [])}):
            return talks.deal_note(save, AI, "AIT", TODAY, {"total": 0.0, "words": before_words, "seen": ([], [])})

    def test_a_deal_he_lost_says_so(self):
        self.assertEqual(self.note({"points": -3.0, "grade": "D", "tax": 0.0}),
                         "AIT's GM feels he got the worse of it (D for his side).")
        self.assertEqual(self.note({"points": -3.0, "grade": "D", "tax": 0.0}, after_words="Cool"),
                         "AIT's GM feels he got the worse of it (D for his side); he is now Cool toward you.")

    def test_a_salary_dump_and_a_win_for_him(self):
        self.assertEqual(self.note({"points": 2.0, "grade": "B", "tax": 8.4}),
                         "AIT's GM owes you one: you took about $8M in tax off his books.")
        self.assertEqual(self.note({"points": 1.5, "grade": "A-", "tax": 0.0}),
                         "AIT's GM feels he came out ahead (A-).")

    def test_a_fair_deal_says_nothing(self):
        self.assertIsNone(self.note({"points": 0.0, "grade": "C", "tax": 0.0}))
        self.assertIsNone(self.note(None))


if __name__ == "__main__":
    unittest.main()
