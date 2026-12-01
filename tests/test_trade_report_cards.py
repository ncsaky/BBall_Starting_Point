"""Trade report cards (TRADE-REGRADES): the reporter's grade at the time, the yearly re-grade from what each side
actually got, and the three-season re-draft."""
from __future__ import annotations

import copy
import inspect
import unittest

from nba_gm_data import trade_report_cards as cards


def evaluation(team, incoming, outgoing, direction=0.0, phase="entering", notes=""):
    return {"perspective_team_id": team, "incoming_asset_value": incoming, "outgoing_value": outgoing,
            "strategic_adjustment": direction, "window_phase": phase, "notes": notes, "accepted": True}


def player(pid, name, minutes=30.0):
    return {"kind": "player", "id": pid, "label": name, "minutes_projection": minutes}


def pick(pid, season, rnd, original):
    return {"kind": "pick", "id": pid, "season": season, "round": rnd, "original_team_id": original, "label": pid}


def two_team_log(day="2026-12-01", from_assets=None, to_assets=None, evaluations=None, log_id="trade_1"):
    return {"id": log_id, "date": day, "transaction_type": "trade", "status": "applied_to_save_ledger",
            "teams": ["team_aaa", "team_bbb"],
            "assets": {"from_assets": from_assets or [], "to_assets": to_assets or []},
            "evaluations": evaluations or []}


def lopsided_log(**kwargs):
    # team_aaa sends a bench player and gets a starter; team_bbb takes the bench player and a second-round pick.
    return two_team_log(
        from_assets=[player("p_bench", "Bench Guy", 10.0)],
        to_assets=[player("p_star", "Star Guy", 34.0)],
        evaluations=[evaluation("team_aaa", 60.0, 8.0, phase="peak"), evaluation("team_bbb", 9.0, 55.0, phase="entering")],
        **kwargs)


def game(pid, team, day, points, minutes, **extra):
    row = {"id": f"log_{pid}_{day}", "game_id": f"g_{day}", "player_id": pid, "team_id": team, "date": day,
           "minutes": minutes, "points": points, "fgm": points / 2.4, "fga": points / 2.1, "fta": 2, "ftm": 2,
           "rebounds": 5, "assists": 3, "steals": 1, "blocks": 0.5, "turnovers": 1.5}
    row.update(extra)
    return row


def minimal_save(logs):
    return {"meta": {"season": "2026-27", "user_team_id": "team_aaa"}, "state": {"current_date": "2027-06-30"},
            "transaction_logs": logs, "player_game_logs": [], "player_season_stats": {}, "playoff_player_stats": {},
            "news_items": [], "league_events": [], "social_feed": [], "incoming_rookies": [], "draft_orders": {}}


CANONICAL = {"teams": [{"id": "team_aaa", "abbrev": "AAA", "name": "Alphas"}, {"id": "team_bbb", "abbrev": "BBB", "name": "Betas"}],
             "players": []}


class GradeAtTradeTests(unittest.TestCase):
    def test_lopsided_trade_grades_the_winner_high_and_the_loser_low(self):
        grades = cards.grade_at_trade(lopsided_log())
        self.assertEqual(set(grades), {"team_aaa", "team_bbb"})
        self.assertIn(grades["team_aaa"]["grade"], {"A+", "A"})
        self.assertIn(grades["team_bbb"]["grade"], {"D", "F"})
        self.assertIn("Star Guy", grades["team_aaa"]["reason"])
        self.assertIn("Star Guy", grades["team_bbb"]["reason"])  # gives up the starter

    def test_even_trade_is_a_b_for_both(self):
        log = two_team_log(from_assets=[player("p1", "One", 20)], to_assets=[player("p2", "Two", 20)],
                           evaluations=[evaluation("team_aaa", 20, 20), evaluation("team_bbb", 20, 20)])
        grades = cards.grade_at_trade(log)
        self.assertEqual({card["grade"] for card in grades.values()}, {"B"})

    def test_tax_saving_counts_and_is_the_reason(self):
        log = two_team_log(from_assets=[player("p1", "Salary Dump", 25)], to_assets=[pick("pick_bbb-2030-2", "2030", 2, "team_bbb")],
                           evaluations=[evaluation("team_aaa", 3, 20, direction=30, phase="exiting",
                                                   notes="Luxury tax: the deal saves about $40.0M (value +30.0)."),
                                        evaluation("team_bbb", 20, 3)])
        without_tax = copy.deepcopy(log)
        without_tax["evaluations"][0].update(strategic_adjustment=0, notes="")
        graded, plain = cards.grade_at_trade(log)["team_aaa"], cards.grade_at_trade(without_tax)["team_aaa"]
        self.assertGreater(graded["score"], plain["score"])
        self.assertIn("$40M in luxury tax", graded["reason"])

    def test_rebuilder_adding_firsts_reads_as_stocking_up(self):
        log = two_team_log(from_assets=[player("p1", "Veteran", 30)],
                           to_assets=[pick("pick_bbb-2028-1", "2028", 1, "team_bbb"), pick("pick_bbb-2030-1", "2030", 1, "team_bbb")],
                           evaluations=[evaluation("team_aaa", 30, 25, phase="rebuilding"), evaluation("team_bbb", 25, 30, phase="peak")])
        reason = cards.grade_at_trade(log)["team_aaa"]["reason"]
        self.assertIn("rebuilding team stocks up", reason)
        self.assertIn("first-round pick", reason)

    def test_log_without_valuations_is_not_graded(self):
        log = lopsided_log()
        log["evaluations"] = []
        self.assertEqual(cards.grade_at_trade(log), {})

    def test_multi_team_trade_grades_every_team(self):
        log = {"id": "multi", "date": "2027-06-22", "transaction_type": "trade", "status": "applied_to_save_ledger",
               "teams": ["team_aaa", "team_bbb", "team_ccc"],
               "assets": {"format": "multi_team_v1", "transfers": [
                   {"from_team_id": "team_aaa", "to_team_id": "team_bbb", "assets": [pick("pick_aaa-2027-1", "2027", 1, "team_aaa")]},
                   {"from_team_id": "team_bbb", "to_team_id": "team_ccc", "assets": [pick("pick_bbb-2027-1", "2027", 1, "team_bbb")]},
                   {"from_team_id": "team_ccc", "to_team_id": "team_aaa", "assets": [pick("pick_ccc-2027-1", "2027", 1, "team_ccc")]}]},
               "evaluations": [evaluation("team_aaa", 40, 20), evaluation("team_bbb", 20, 20), evaluation("team_ccc", 10, 30)]}
        grades = cards.grade_at_trade(log)
        self.assertEqual(set(grades), {"team_aaa", "team_bbb", "team_ccc"})
        self.assertGreater(grades["team_aaa"]["score"], grades["team_bbb"]["score"])
        self.assertGreater(grades["team_bbb"]["score"], grades["team_ccc"]["score"])

    def test_news_post_gets_the_grades_first(self):
        save = minimal_save([lopsided_log()])
        events = [{"id": "e1", "kind": "trade", "date": "2026-12-01", "team_ids": ["team_aaa", "team_bbb"],
                   "player_ids": ["p_star", "p_bench"], "activity_comments": ["The full return..."]}]
        cards.attach_report_cards(save, events, {"team_aaa": "Alphas", "team_bbb": "Betas"})
        self.assertTrue(events[0]["activity_comments"][0].startswith("Grade for the Alphas: A"))
        self.assertEqual(events[0]["activity_comments"][-1], "The full return...")
        self.assertEqual(set(events[0]["report_card"]), {"team_aaa", "team_bbb"})


class RegradeTests(unittest.TestCase):
    def season_one_save(self):
        log = lopsided_log()
        log["assets"]["to_assets"].append(pick("pick_aaa-2027-1", "2027", 1, "team_aaa"))  # team_aaa also sends a first
        log["assets"]["from_assets"], log["assets"]["to_assets"] = log["assets"]["from_assets"] + [pick("pick_aaa-2027-1", "2027", 1, "team_aaa")], log["assets"]["to_assets"][:1]
        save = minimal_save([log])
        save["player_game_logs"] = (
            [game("p_star", "team_bbb", "2026-11-20", 30, 34)]                                  # before the trade: not counted
            + [game("p_star", "team_aaa", f"2027-0{m}-1{d}", 28, 34) for m in (1, 2, 3) for d in range(10)]
            + [game("p_bench", "team_bbb", f"2027-0{m}-1{d}", 4, 12) for m in (1, 2, 3) for d in range(10)])
        save["incoming_rookies"] = [{"draft_year": "2027", "player_id": "rookie_x", "name": "Rookie X", "overall_pick": 9,
                                     "team_id": "team_bbb", "selection_id": "draft_selection_pick-aaa-2027-1-draft-prospect-x"}]
        save["draft_orders"] = {"2027": {"draft_order": [{"overall_pick": 9, "pick_id": "pick_aaa-2027-1", "owner_team_id": "team_bbb"}]}}
        return save

    def test_regrade_follows_what_each_side_got(self):
        save = self.season_one_save()
        result = cards.season_review(CANONICAL, save, None, "2026-27")
        self.assertEqual(result["status"], "reviewed")
        record = next(iter(save["trade_report_cards"]["trades"].values()))
        latest = record["regrades"][-1]["grades"]
        self.assertEqual(latest["team_aaa"]["verdict"], "good")
        self.assertEqual(latest["team_bbb"]["verdict"], "bad")
        self.assertGreater(latest["team_aaa"]["edge"], 2.0)
        star = record["sides"]["team_aaa"]["by_player"]["p_star"]
        self.assertEqual(star["games"], 30)  # the game before the trade, for the other team, does not count
        # The pick became a player for the team that received it.
        first = next(a for a in record["sides"]["team_bbb"]["assets"] if a["kind"] == "pick")
        self.assertEqual((first["status"], first["player_id"]), ("drafted", "rookie_x"))
        self.assertFalse(record["final"])

    def test_review_runs_once_a_season_and_later_seasons_add_up(self):
        save = self.season_one_save()
        cards.season_review(CANONICAL, save, None, "2026-27")
        before = copy.deepcopy(save["trade_report_cards"])
        self.assertEqual(cards.season_review(CANONICAL, save, None, "2026-27")["status"], "already_reviewed")
        self.assertEqual(save["trade_report_cards"], before)
        # Season two: the drafted rookie becomes a star for team_bbb; the star leaves team_aaa.
        save["player_game_logs"] = ([game("rookie_x", "team_bbb", f"2027-1{m}-1{d}", 32, 36) for m in (0, 1, 2) for d in range(10)]
                                    + [game("rookie_x", "team_bbb", f"2028-0{m}-1{d}", 32, 36) for m in (1, 2, 3) for d in range(10)]
                                    + [game("p_star", "team_zzz", "2027-11-10", 30, 34)])
        cards.season_review(CANONICAL, save, None, "2027-28")
        record = next(iter(save["trade_report_cards"]["trades"].values()))
        side_b = record["sides"]["team_bbb"]
        self.assertEqual(set(side_b["by_season"]), {"2026-27", "2027-28"})
        self.assertGreater(side_b["by_player"]["rookie_x"]["wins"], 3.0)
        self.assertEqual(record["sides"]["team_aaa"]["by_season"]["2027-28"], 0.0)
        self.assertEqual([r["season"] for r in record["regrades"]], ["2026-27", "2027-28"])

    def test_draft_night_trade_waits_for_a_season_it_played_in(self):
        save = minimal_save([lopsided_log(day="2027-06-22", log_id="draft_night")])
        cards.season_review(CANONICAL, save, None, "2026-27")
        record = save["trade_report_cards"]["trades"]["draft_night"]
        self.assertEqual(record["regrades"], [])
        self.assertIn(record["at_trade"]["team_aaa"]["grade"], {"A+", "A"})  # the reporters' grade is kept
        save["player_game_logs"] = [game("p_star", "team_aaa", "2027-11-10", 25, 33)]
        cards.season_review(CANONICAL, save, None, "2027-28")
        self.assertEqual([r["season"] for r in record["regrades"]], ["2027-28"])

    def test_front_office_record_counts_verdicts(self):
        save = self.season_one_save()
        cards.season_review(CANONICAL, save, None, "2026-27")
        payload = cards.trade_history_payload(CANONICAL, save)
        records = {row["team"]["abbrev"]: row for row in payload["records"]}
        self.assertEqual((records["AAA"]["good"], records["AAA"]["bad"]), (1, 0))
        self.assertEqual((records["BBB"]["good"], records["BBB"]["bad"]), (0, 1))
        self.assertEqual(payload["records"][0]["team"]["abbrev"], "AAA")
        trade = payload["trades"][0]
        self.assertTrue(trade["mine"])
        self.assertEqual({side["grade_then"] is not None for side in trade["sides"]}, {True})

    def test_rollover_calls_the_review(self):
        from nba_gm_data.save import complete_offseason_and_rollover
        self.assertIn("season_review(canonical, save, save_path, current_season)", inspect.getsource(complete_offseason_and_rollover))


class RedraftTests(unittest.TestCase):
    def test_class_is_redrafted_after_three_seasons_by_production(self):
        save = minimal_save([])
        save["incoming_rookies"] = [
            {"draft_year": "2027", "player_id": f"r{n}", "name": f"Rookie {n}", "overall_pick": n, "team_id": "team_aaa", "selection_id": ""}
            for n in (1, 2, 3, 40)]
        cards.season_review(CANONICAL, save, None, "2026-27")
        self.assertIn("2027", save["trade_report_cards"]["classes"])
        # Pick 40 outplays everyone; pick 1 is the worst.
        lines = {"r1": (6, 900), "r2": (14, 1800), "r3": (11, 1500), "r40": (22, 2400)}
        for season in ("2027-28", "2028-29", "2029-30"):
            save["player_season_stats"] = {pid: {"points": ppg * 70, "fgm": ppg * 70 / 2.3, "fga": ppg * 70 / 2.1, "minutes": minutes,
                                                 "rebounds": 300, "assists": 150, "steals": 40, "blocks": 20, "turnovers": 90, "games": 70}
                                           for pid, (ppg, minutes) in lines.items()}
            cards.season_review(CANONICAL, save, None, season)
            entry = save["trade_report_cards"]["classes"]["2027"]
            if season != "2029-30":
                self.assertIsNone(entry["redraft"])
        order = entry["redraft"]
        self.assertEqual([row["id"] for row in order], ["r40", "r2", "r3", "r1"])
        self.assertEqual((order[0]["pick"], order[0]["redraft"], order[0]["move"]), (40, 1, 39))
        self.assertEqual(order[-1]["move"], -3)
        self.assertTrue(any(item["kind"] == "redraft" and "Rookie 40" in item["headline"] for item in save["news_items"]))

    def test_production_measures_are_steady(self):
        poor = {"minutes": 1000, "points": 280, "fgm": 110, "fga": 260, "fta": 40, "ftm": 30, "rebounds": 150,
                "assists": 60, "steals": 20, "blocks": 10, "turnovers": 40}
        self.assertLess(cards.wins_added(poor), -0.5)       # below a bench player
        self.assertAlmostEqual(cards.wins_added({"minutes": 1000, "points": 330}), 0.0)   # bench level: 0.33 a minute
        self.assertAlmostEqual(cards.wins_added({"minutes": 1000, "points": 430}), 1.27)  # league average, 0.43 a minute
        star = {"minutes": 2800, "points": 2100, "fgm": 750, "fga": 1450, "fta": 600, "ftm": 500, "rebounds": 700,
                "assists": 500, "steals": 90, "blocks": 70, "turnovers": 250}
        self.assertGreater(cards.wins_added(star), 10)


if __name__ == "__main__":
    unittest.main()
