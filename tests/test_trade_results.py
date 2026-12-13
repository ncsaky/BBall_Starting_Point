"""TRADE-RESULTS: how trades with you turned out moves a GM's standing with you (trade_standing.py;
docs/agents/tasks/trade-results.md).

The reporters' grade on the day goes on the GM's record; the yearly re-grade replaces it once it can judge the deal
(never while a pick is pending, and a salary dump stays judged on the day); goodwill gives more asks and first calls;
what the other GMs lost to you becomes a shark's name that the sharpest GMs feel most."""
import unittest
from unittest.mock import patch

from nba_gm_data import trade_standing as standing
from nba_gm_data import trade_talks as talks
from nba_gm_data.trade_report_cards import store

from tests.test_trade_talks import AI, USER

OTHER = "team_oth"
DAY = "2027-01-10"


def gm_save():
    return {"meta": {"user_team_id": USER},
            "general_managers": {"teams": {AI: "gm_ai", OTHER: "gm_oth", USER: "gm_user"},
                                 "people": {"gm_ai": {"id": "gm_ai", "name": "Al Gm", "traits": {"savvy": 75.0}},
                                            "gm_oth": {"id": "gm_oth", "name": "Otto Gm", "traits": {"savvy": 45.0}},
                                            "gm_user": {"id": "gm_user", "name": "You", "origin": "user"}}}}


def trade_log(log_id, ai_got, ai_gave, *, tax=0.0, partner=AI, date=DAY):
    """A two-team trade: the user gets 'Big Star', the partner gets 'Old Vet'."""
    return {"id": log_id, "transaction_type": "trade", "status": "applied", "date": date, "teams": [USER, partner],
            "assets": {"from_assets": [{"kind": "player", "id": "u1", "label": "Old Vet"}],
                       "to_assets": [{"kind": "player", "id": "a1", "label": "Big Star"}]},
            "evaluations": [
                {"perspective_team_id": partner, "incoming_asset_value": ai_got, "outgoing_value": ai_gave,
                 "strategic_adjustment": 0.0, "notes": f"Trading him saves about ${tax:.1f}M in tax." if tax else ""},
                {"perspective_team_id": USER, "incoming_asset_value": ai_gave, "outgoing_value": ai_got,
                 "strategic_adjustment": 0.0, "notes": ""}]}


def regraded(save, log_id, edge, *, partner=AI, picks=(), count=1):
    """The yearly re-grade's record for that trade: the partner's edge in wins against the user's."""
    sides = {partner: {"assets": [{"kind": "player", "id": "u1"}, *picks]}, USER: {"assets": [{"kind": "player", "id": "a1"}]}}
    grade = "D" if edge < -4 else "A" if edge > 2.5 else "B"
    grades = {partner: {"grade": grade, "edge": edge, "wins": 1.0}, USER: {"grade": "B", "edge": -edge, "wins": 1.0 - edge}}
    store(save)["trades"][log_id] = {"id": log_id, "sides": sides,
                                     "regrades": [{"season": f"20{26 + i}-{27 + i}", "grades": grades} for i in range(count)]}


class ResultsTestCase(unittest.TestCase):
    def setUp(self):
        self.humans = patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER])
        self.humans.start()

    def tearDown(self):
        self.humans.stop()

    def trade(self, save, log, partner=AI, day=DAY):
        save.setdefault("transaction_logs", []).append(log)
        standing.trade_done(save, [partner], day)


class DayGradeTests(ResultsTestCase):
    def test_a_lopsided_deal_makes_him_sore_on_the_day(self):
        save = gm_save()
        self.trade(save, trade_log("t1", 22.0, 40.0))
        entry = save["general_managers"]["people"]["gm_ai"][standing.RESULT_KEY]["t1"]
        self.assertEqual((entry["grade"], entry["basis"], entry["label"]), ("D", "day", "the Big Star trade"))
        self.assertAlmostEqual(entry["points"], -11.52, places=2)
        view = standing.view(save, AI, DAY)
        self.assertEqual(view["words"], "Strained")  # +2 for the completed trade, -11.5 for how it went
        self.assertEqual(view["why"][0], "Got the worse of the Big Star trade (D for his side)")
        self.assertEqual(standing.patience_cut(view["total"]), 1)

    def test_a_fair_deal_only_mends(self):
        save = gm_save()
        self.trade(save, trade_log("t1", 30.0, 30.0))
        self.assertEqual(standing.results_points(save, AI, DAY), 0.0)
        self.assertEqual(standing.gm_standing(save, AI, DAY), 2.0)

    def test_taking_his_tax_means_he_owes_you(self):
        save = gm_save()
        self.trade(save, trade_log("t1", 30.0, 30.0, tax=20.0))
        self.assertEqual(standing.results_points(save, AI, DAY), 4.0)
        self.assertEqual(standing.view(save, AI, DAY)["why"][0],
                         "You took about $20M in tax off his books in the Big Star trade")
        regraded(save, "t1", -8.0)  # the player he dumped did well for you: still judged on the day
        standing.after_regrades(save, "2027-07-01")
        self.assertEqual(save["general_managers"]["people"]["gm_ai"][standing.RESULT_KEY]["t1"]["basis"], "day")

    def test_no_records_no_trouble(self):
        save = {"meta": {"user_team_id": USER}, "transaction_logs": [trade_log("t1", 22.0, 40.0)]}
        standing.trade_done(save, [AI], DAY)  # today's engine: the talks part only
        self.assertEqual(standing.gm_standing(save, AI, DAY), 2.0)


class RegradeTests(ResultsTestCase):
    def test_the_regrade_replaces_the_day_and_the_news_says_so(self):
        save = gm_save()
        self.trade(save, trade_log("t1", 40.0, 30.0))  # an A for him on the day
        self.assertGreater(standing.results_points(save, AI, DAY), 0)
        regraded(save, "t1", -6.0)
        standing.after_regrades(save, "2027-07-01")
        entry = save["general_managers"]["people"]["gm_ai"][standing.RESULT_KEY]["t1"]
        self.assertEqual((entry["basis"], entry["grade"], entry["set"]), ("regrade", "D", "2027-07-01"))
        self.assertAlmostEqual(entry["points"], -10.32)  # 2 per win beyond the fair band (12% of the 7 wins you got)
        news = [n["headline"] for n in save.get("news_items") or []]
        self.assertIn("Around the league: Al Gm (AI) is said to still be sore about the Big Star trade, graded D for "
                      "his side now.", news)
        self.assertEqual(standing.view(save, AI, "2027-07-01")["why"][0],
                         "Still sore about the Big Star trade (D for his side)")
        standing.after_regrades(save, "2028-07-01")  # unchanged next year: no second story
        self.assertEqual(len([n for n in save["news_items"] if "sore" in n["headline"]]), 1)

    def test_a_deal_that_aged_well_for_him_pleases_him(self):
        save = gm_save()
        self.trade(save, trade_log("t1", 30.0, 30.0))
        regraded(save, "t1", 5.0)
        standing.after_regrades(save, "2027-07-01")
        self.assertAlmostEqual(standing.results_points(save, AI, "2027-07-01"), 5.1)
        self.assertEqual(standing.view(save, AI, "2027-07-01")["why"][0], "The Big Star trade turned out well for him (A)")

    def test_a_pick_waits_until_it_has_played(self):
        save = gm_save()
        self.trade(save, trade_log("t1", 30.0, 30.0))
        regraded(save, "t1", -6.0, picks=[{"kind": "pick", "status": "pending"}], count=4)
        standing.after_regrades(save, "2027-07-01")
        entry = save["general_managers"]["people"]["gm_ai"][standing.RESULT_KEY]["t1"]
        self.assertEqual(entry["basis"], "day")
        regraded(save, "t1", -6.0, picks=[{"kind": "pick", "status": "drafted"}], count=2)
        standing.after_regrades(save, "2028-07-01")
        self.assertEqual(entry["basis"], "day")
        regraded(save, "t1", -6.0, picks=[{"kind": "pick", "status": "drafted"}], count=3)
        standing.after_regrades(save, "2029-07-01")
        self.assertEqual(entry["basis"], "regrade")


class MemoryTests(ResultsTestCase):
    def test_results_fade_and_follow_the_gm(self):
        save = gm_save()
        self.trade(save, trade_log("t1", 22.0, 40.0))
        two_years = "2029-01-09"  # 730 days
        self.assertAlmostEqual(standing.results_points(save, AI, two_years), -5.76, places=2)
        save["general_managers"]["teams"][OTHER] = "gm_ai"  # hired by another team: the memory goes with him
        save["general_managers"]["teams"][AI] = "gm_new"
        save["general_managers"]["people"]["gm_new"] = {"id": "gm_new", "name": "New Gm"}
        self.assertAlmostEqual(standing.results_points(save, OTHER, two_years), -5.76, places=2)
        self.assertEqual(standing.results_points(save, AI, two_years), 0.0)


class SharkTests(ResultsTestCase):
    def test_other_gms_losses_make_a_shark_felt_most_by_the_sharpest(self):
        save = gm_save()
        self.trade(save, trade_log("t1", 22.0, 40.0, partner=AI), partner=AI)
        self.trade(save, trade_log("t2", 22.0, 40.0, partner=OTHER), partner=OTHER)
        self.assertAlmostEqual(standing.shark_level(save, DAY), -5.76, places=2)
        self.assertEqual(standing.shark_words(standing.shark_level(save, DAY)), "")  # two bad deals: no name yet
        # Each GM feels the other one's loss, not his own twice: savvy 75 fully, savvy 45 a quarter.
        self.assertAlmostEqual(standing.shark_for(save, AI, DAY), -2.88, places=2)
        self.assertAlmostEqual(standing.shark_for(save, OTHER, DAY), -0.72, places=2)
        self.assertNotIn("Your name", " ".join(standing.view(save, AI, DAY)["why"]))
        self.trade(save, trade_log("t3", 22.0, 40.0, partner=AI), partner=AI)
        self.assertEqual(standing.shark_words(standing.shark_level(save, DAY)), "Hard bargainer")
        self.assertIn("Your name around the league: hard bargainer", standing.view(save, OTHER, DAY)["why"])

    def test_the_news_says_when_the_league_turns_careful(self):
        save = gm_save()
        for log_id, partner in (("t1", AI), ("t2", OTHER)):
            self.trade(save, trade_log(log_id, 30.0, 30.0, partner=partner), partner=partner)
            regraded(save, log_id, -12.0, partner=partner)
        standing.after_regrades(save, "2027-07-01")
        news = [n["headline"] for n in save["news_items"]]
        self.assertTrue(any("getting careful about dealing with you" in text for text in news))


class GoodwillTests(ResultsTestCase):
    def test_words_and_asks(self):
        self.assertEqual([standing.words(v) for v in (16, 9, 0, -7, -10, -20)],
                         ["Owes you", "Friendly", "Good", "Cool", "Strained", "Poor"])
        self.assertEqual([standing.patience_cut(v) for v in (16, 9, 0, -7, -16)], [-2, -1, 0, 1, 2])
        self.assertTrue(standing.first_call(8.0))
        self.assertFalse(standing.first_call(7.9))

    def test_a_friend_calls_first_and_past_the_days_limit(self):
        save = gm_save()
        save["general_managers"]["people"]["gm_oth"][standing.RESULT_KEY] = {
            "t0": {"team_id": OTHER, "set": "2027-01-19", "points": 9.0, "basis": "regrade", "grade": "A", "label": "x"}}
        save["trade_market"] = {"shopping": {
            "a1": {"player_id": "a1", "player_name": "Dee Wing", "seller_id": AI, "started": "2027-01-20",
                   "status": "shopping", "decide_by": "2027-02-01", "reasons": []},
            "a2": {"player_id": "a2", "player_name": "Eve", "seller_id": OTHER, "started": "2027-01-20",
                   "status": "shopping", "decide_by": "2027-02-01", "reasons": []}}}
        self.assertEqual(talks.open_shopping_talks(save, "2027-01-20", {"a1": 70.0, "a2": 50.0}), 2)
        self.assertEqual([talks.subject_id(c) for c in save["user_trade_offers"]], ["a2", "a1"])


if __name__ == "__main__":
    unittest.main()
