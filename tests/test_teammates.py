"""PLAYERS-AS-PEOPLE slice 5: teammates (friction from games, tension, feuds, "him or me", and your answers)."""
import unittest
from unittest import mock


def line(pid, team, minutes, fga=10, pm=0, **extra):
    return {"player_id": pid, "team_id": team, "minutes": minutes, "fga": fga, "plus_minus": pm, **extra}


class TeammateTests(unittest.TestCase):
    EGOS = {}

    def setUp(self):
        import nba_gm_data.player_people as pp
        import nba_gm_data.teammates as tm
        import nba_gm_data.player_talks as pt
        self.pp, self.tm, self.pt = pp, tm, pt
        egos = self.egos = {}
        fake = lambda pid: {"voice": "ordinary", "ego": egos.get(str(pid), "ordinary"), "hand_set": False, "reputation": ""}
        for module in (pp, tm):
            patcher = mock.patch.object(module, "personality", fake)
            patcher.start()
            self.addCleanup(patcher.stop)
        # The mechanics at fixed numbers (the tuned values live in teammates.py and move with tuning).
        pinned = mock.patch.multiple(tm, MINUTES_SWING=4.0, MINUTES_PER=2.0, MINUTES_CAP=16.0, LINGER_PER=1.5,
                                     SHOT_SHARE=0.15, SHOT_SWING=0.03, COOL=0.8, TENSION=20.0, FEUD=34.0,
                                     SHOWDOWN=48.0, TENSION_EASES=12.0, SKIP_ADD=15.0)
        pinned.start()
        self.addCleanup(pinned.stop)
        teams = {"a": "t_me", "b": "t_me", "c": "t_me", "d": "t_me", "e": "t_me", "x": "t_ai", "y": "t_ai", "z": "t_ai"}
        positions = {"a": "SG", "b": "SF", "c": "C", "d": "PF", "e": "PG", "x": "SG", "y": "SG", "z": "C"}
        names = {"a": "Ann Ames", "b": "Bob Reid", "c": "Cal Cole", "d": "Dee Dunn", "e": "Eve East",
                 "x": "Xan Xu", "y": "Yul Yates", "z": "Zed Zane"}
        self.canonical = {"teams": [{"id": "t_me", "name": "Cleveland Cavaliers"}, {"id": "t_ai", "name": "Denver Nuggets"}],
                          "players": [{"id": pid, "name": names[pid], "team_id": team, "position": positions[pid], "age": 27}
                                      for pid, team in teams.items()]}
        self.save = {
            "meta": {"user_team_id": "t_me"}, "state": {"current_date": "2026-11-01"}, "news_items": [], "inbox_items": [],
            "roster_overrides": dict(teams),
            "player_morale": {pid: {"overall": 56.0, "role_satisfaction": 55.0, "team_confidence": 55.0,
                                    "contract_satisfaction": 55.0} for pid in teams},
            "team_morale": {"t_me": {"overall": 58.0, "chemistry": 58.0, "confidence": 56.0}},
            "player_people": {"expected_minutes": {"a": 30.0, "b": 24.0, "c": 26.0, "d": 20.0, "e": 18.0,
                                                   "x": 30.0, "y": 20.0, "z": 26.0}, "ladder": {}},
        }

    # -- helpers
    def games(self, month, lines_by_team, count=5, scores=(110, 105)):
        """`count` games in `month` with the same lines (home team first in lines_by_team)."""
        teams = list(lines_by_team)
        for n in range(count):
            home, away = teams[0], teams[1] if len(teams) > 1 else "t_other"
            result = {"home_team_id": home, "away_team_id": away, "home_score": scores[0], "away_score": scores[1],
                      "player_lines": [l for ls in lines_by_team.values() for l in ls]}
            self.tm.game_friction(self.save, result, f"{month}-{10 + n:02d}")

    def check(self, day):
        self.save["state"]["current_date"] = day
        return self.tm.monthly_friction(self.canonical, self.save, day)

    def pair(self, a, b):
        return self.save["player_people"].get("friction", {}).get(self.tm.pair_key(a, b))

    def swap_minutes(self, before=(30, 20), after=(22, 30)):
        """Ann loses minutes to Bob (both wings) between October and November."""
        mates = [line("c", "t_me", 28), line("d", "t_me", 24)]
        self.games("2026-10", {"t_me": [line("a", "t_me", before[0]), line("b", "t_me", before[1]), *mates]})
        self.games("2026-11", {"t_me": [line("a", "t_me", after[0]), line("b", "t_me", after[1]), *mates]})

    # -- what builds it
    def test_losing_minutes_to_a_teammate_builds_friction_toward_him(self):
        self.swap_minutes()
        self.check("2026-11-01")
        self.assertIsNone(self.pair("a", "b"))          # one month alone shows no swing
        self.check("2026-12-01")
        row = self.pair("a", "b")
        self.assertEqual((row["a"], row["b"], row["source"]), ("a", "b", "minutes"))
        self.assertAlmostEqual(row["value"], 16.0)       # two per minute of the smaller swing (8), capped at 16
        self.assertEqual(row["stage"], "none")           # under the tension line for two ordinary players

    def test_a_month_he_missed_games_does_not_count(self):
        mates = [line("c", "t_me", 28), line("d", "t_me", 24)]
        self.games("2026-10", {"t_me": [line("a", "t_me", 30), line("b", "t_me", 20), *mates]})
        self.games("2026-11", {"t_me": [line("a", "t_me", 22), line("b", "t_me", 30), *mates]}, count=2)
        self.games("2026-11", {"t_me": [line("b", "t_me", 30), *mates]}, count=6)   # Ann is hurt for six games
        self.games("2026-11", {"t_me": [line("a", "t_me", 22), line("b", "t_me", 30), *mates]}, count=3)
        self.check("2026-11-01")
        self.check("2026-12-01")
        self.assertIsNone(self.pair("a", "b"))

    def test_different_position_groups_do_not_fight_over_minutes(self):
        self.games("2026-10", {"t_me": [line("e", "t_me", 30), line("c", "t_me", 20)]})
        self.games("2026-11", {"t_me": [line("e", "t_me", 20), line("c", "t_me", 30)]})
        self.check("2026-12-01")
        self.assertIsNone(self.pair("c", "e"))

    def test_personality_sets_the_pace_and_a_difficult_player_can_skip_to_a_feud(self):
        self.egos.update(a="difficult", b="difficult")
        self.swap_minutes()
        self.check("2026-11-01")
        steps = self.check("2026-12-01")
        row = self.pair("a", "b")
        self.assertAlmostEqual(row["value"], 64.0)       # 16, times 2 for each difficult player
        self.assertEqual(row["stage"], "feud")
        self.assertEqual(steps[0]["why"], "skipped")
        self.assertEqual(self.save["news_items"][-1]["headline"], "Ann Ames and Bob Reid are feuding in Cleveland.")
        self.assertEqual(self.save["team_morale"]["t_me"]["chemistry"], 52.0)
        self.assertEqual(self.save["player_morale"]["c"]["team_confidence"], 53.0)
        self.assertEqual(self.save["player_morale"]["a"]["overall"], 52.0)

    def test_a_professional_rarely_starts_one(self):
        self.egos.update(a="professional")
        self.swap_minutes()
        self.check("2026-11-01")
        self.check("2026-12-01")
        self.assertAlmostEqual(self.pair("a", "b")["value"], 6.4)

    def test_tension_is_private_then_a_feud_a_month_later(self):
        self.egos.update(a="difficult")                    # 32: tension, not enough to skip
        self.swap_minutes()
        self.check("2026-11-01")
        steps = self.check("2026-12-01")
        self.assertEqual([s["to"] for s in steps], ["tension"])
        self.assertEqual(self.save["inbox_items"][-1]["headline"], "Ann Ames and Bob Reid aren't getting along.")
        self.assertEqual(self.save["news_items"], [])
        mood = self.pp.mood_summary(self.save, "a")
        self.assertEqual((mood["word"], mood["stage"], mood["reason"]), ("Restless", "restless", "not getting along with Bob Reid"))
        self.assertEqual(self.pp.waiting_answers(self.save), ["a"])
        self.assertEqual(self.pp.open_concerns(self.save), 1)      # one dispute, one answer owed (not one per player)
        self.assertEqual([(d["a"], d["b"], d["answered"]) for d in self.pp.disputes(self.save)], [("a", "b", False)])
        # Your answer does not end it, and does not make it a job: it is still a dispute, no longer an answer owed.
        row = self.pair("a", "b")
        row["answered_stage"] = row["stage"]
        self.assertEqual(self.pp.open_concerns(self.save), 0)
        self.assertEqual([(d["a"], d["b"], d["answered"]) for d in self.pp.disputes(self.save)], [("a", "b", True)])
        row["answered_stage"] = None
        # Another month of the same swing: a public feud.
        self.games("2026-12", {"t_me": [line("a", "t_me", 14), line("b", "t_me", 38), line("c", "t_me", 28)]})
        steps = self.check("2027-01-01")
        self.assertEqual([s["to"] for s in steps], ["feud"])
        self.assertEqual(self.pp.mood_summary(self.save, "b")["reason"], "feuding with Ann Ames")

    def test_a_poor_fit_shows_in_shared_bad_nights(self):
        bad = [line("a", "t_me", 32, pm=-14), line("c", "t_me", 30, pm=-12), line("d", "t_me", 26, pm=4)]
        good = [line("a", "t_me", 32, pm=6), line("c", "t_me", 30, pm=5), line("d", "t_me", 26, pm=4)]
        self.games("2026-11", {"t_me": bad}, count=4, scores=(100, 100))
        self.games("2026-11", {"t_me": good}, count=3, scores=(100, 100))
        self.check("2026-12-01")
        row = self.pair("a", "c")
        self.assertEqual((row["a"], row["b"], row["source"]), ("a", "c", "fit"))   # the bigger player blames the other
        self.assertAlmostEqual(row["value"], 8.0)        # four bad nights together: 4 x (4 - 2)
        self.assertIsNone(self.pair("a", "d"))

    def test_a_close_playoff_loss_brings_blame(self):
        result = {"home_team_id": "t_me", "away_team_id": "t_ai", "home_score": 101, "away_score": 104, "player_lines": [
            line("a", "t_me", 38, points=31, fgm=11, fga=20, rebounds=6, assists=5),
            line("c", "t_me", 30, points=2, fgm=1, fga=9, turnovers=4),
            line("d", "t_me", 30, points=10, fgm=4, fga=8)]}
        self.tm.game_friction(self.save, result, "2027-05-02", playoff=True)
        row = self.pair("a", "c")
        self.assertEqual((row["a"], row["source"], row["value"]), ("a", "blame", 8.0))
        self.check("2027-06-01")                         # the playoffs: no cooling or steps
        self.assertEqual(self.pair("a", "c")["value"], 8.0)

    # -- how it cools and ends
    def test_a_lasting_demotion_keeps_building_while_winning_and_steady_roles_cool_it(self):
        self.egos.update(a="difficult")
        self.swap_minutes()
        self.check("2026-11-01")
        self.check("2026-12-01")
        self.assertEqual(self.pair("a", "b")["base"], [30.0, 20.0])     # their minutes before the slight
        self.games("2026-12", {"t_me": [line("a", "t_me", 22), line("b", "t_me", 30), line("c", "t_me", 28)]})
        self.check("2027-01-01")
        # 32 x 0.8 - 4 (a winning month) - 2 (both roles steady) + 16 (still 8 short of his old minutes: 8, times 2)
        self.assertAlmostEqual(self.pair("a", "b")["value"], 35.6)

    def test_getting_his_minutes_back_lets_it_cool(self):
        self.egos.update(a="difficult")
        self.swap_minutes()
        self.check("2026-11-01")
        self.check("2026-12-01")
        self.games("2026-12", {"t_me": [line("a", "t_me", 29), line("b", "t_me", 27), line("c", "t_me", 28)]})
        self.check("2027-01-01")
        self.assertAlmostEqual(self.pair("a", "b")["value"], 21.6)     # 32 x 0.8 - 4 (a winning month)

    def test_he_blames_the_one_who_gained_most(self):
        self.games("2026-10", {"t_me": [line("a", "t_me", 30), line("b", "t_me", 20), line("e", "t_me", 20)]})
        self.games("2026-11", {"t_me": [line("a", "t_me", 20), line("b", "t_me", 26), line("e", "t_me", 28)]})
        self.check("2026-11-01")
        self.check("2026-12-01")
        self.assertIsNotNone(self.pair("a", "e"))
        self.assertIsNone(self.pair("a", "b"))

    def test_a_trade_ends_a_feud_and_the_news_says_so(self):
        self.egos.update(a="difficult", b="difficult")
        self.swap_minutes()
        self.check("2026-11-01")
        self.check("2026-12-01")
        self.save["roster_overrides"]["b"] = "t_ai"
        steps = self.check("2027-01-01")
        self.assertEqual((steps[0]["to"], steps[0]["why"]), ("over", "left"))
        self.assertIsNone(self.pair("a", "b"))
        self.assertEqual(self.save["news_items"][-1]["headline"], "Bob Reid's exit ends his feud with Ann Ames.")

    def test_a_trade_ends_a_feud_at_once_for_everything_that_reads_it(self):
        # UI notes Dec 9: the locker room still said "not getting along with Anthony Davis" after he was traded,
        # until the next monthly check closed the row.
        self.egos.update(a="difficult", b="difficult")
        self.swap_minutes()
        self.check("2026-11-01")
        self.check("2026-12-01")
        self.assertIsNotNone(self.tm.feud_for(self.save, "a"))
        self.save["roster_overrides"]["b"] = "t_ai"
        self.assertIsNone(self.tm.feud_for(self.save, "a"))
        self.assertIsNone(self.tm.feud_for(self.save, "b"))
        self.assertFalse(self.tm.live_feuds(self.save))
        self.save["roster_overrides"]["b"] = "t_me"
        self.assertIsNotNone(self.tm.feud_for(self.save, "a"), "back on the team, the row still stands until the monthly check")
        self.save["free_agent_player_ids"] = ["b"]
        self.assertIsNone(self.tm.feud_for(self.save, "a"), "a released player's feud ends too")

    def test_a_feud_ends_after_two_quiet_months(self):
        self.egos.update(a="difficult", b="difficult")
        self.swap_minutes()
        self.check("2026-11-01")
        self.check("2026-12-01")
        self.pair("a", "b")["value"] = 10.0
        self.check("2027-01-01")
        self.assertEqual(self.pair("a", "b")["stage"], "feud")
        self.check("2027-02-01")
        self.assertEqual(self.pair("a", "b")["stage"], "none")
        self.assertEqual(self.save["news_items"][-1]["headline"], "Ann Ames and Bob Reid have put their feud behind them.")

    # -- the top step
    def test_a_star_wants_the_lesser_player_gone_then_asks_out_himself(self):
        self.egos.update(a="difficult", b="difficult")
        self.swap_minutes()
        self.check("2026-11-01")
        self.check("2026-12-01")
        self.pair("a", "b")["value"] = 70.0
        self.check("2027-01-01")
        row = self.pair("a", "b")
        self.assertEqual((row["stage"], row["gone_by"]), ("showdown", "2027-02-05"))
        self.assertEqual(self.save["inbox_items"][-1]["headline"], "Ann Ames wants Bob Reid gone by February 5.")
        room = self.pt.talk_room(self.canonical, self.save, "a")
        self.assertEqual(room["thread"][-1]["text"], "It's him or me. Move Bob Reid by February 5.")
        row["value"] = 70.0
        self.check("2027-02-01")
        self.assertNotIn("asked_out", row)                # his date has not come yet
        row["value"] = 70.0
        self.check("2027-03-01")
        ladder = self.save["player_people"]["ladder"]["a"]
        self.assertEqual((ladder["stage"], ladder["concern"], ladder["teammate"], ladder["public"]),
                         ("wants_out", "teammate", "b", False))
        self.assertEqual(self.pp.mood_summary(self.save, "a")["reason"], "can't play with Bob Reid")
        self.assertIn(("a", "Ann Ames"), self.pt.unanswered_requests(self.save))
        room = self.pt.talk_room(self.canonical, self.save, "a")
        self.assertTrue(room["thread"][-1]["text"].startswith("I can't play with Bob Reid. Trade me by"))
        self.assertIn("down_promise_minutes", [o["key"] for o in room["options"]])

    def test_a_bench_player_stops_at_a_feud(self):
        self.save["player_people"]["expected_minutes"]["a"] = 12.0
        self.egos.update(b="difficult")
        self.swap_minutes()
        self.check("2026-11-01")
        self.check("2026-12-01")
        row = self.pair("a", "b")
        row.update(stage="feud", value=90.0)
        self.check("2027-01-01")
        self.assertEqual(row["stage"], "feud")

    # -- who sees what
    def test_ai_teams_feud_silently(self):
        self.egos.update(x="difficult", y="difficult")
        self.games("2026-10", {"t_ai": [line("x", "t_ai", 30), line("y", "t_ai", 20), line("z", "t_ai", 28)]})
        self.games("2026-11", {"t_ai": [line("x", "t_ai", 22), line("y", "t_ai", 30), line("z", "t_ai", 28)]})
        self.check("2026-11-01")
        steps = self.check("2026-12-01")
        self.assertEqual([(s["to"], s["user_team"]) for s in steps], [("feud", False)])
        self.assertEqual((self.save["news_items"], self.save["inbox_items"]), ([], []))
        self.assertIsNone(self.pp.mood_summary(self.save, "x"))

    def test_with_players_speak_up_off_your_players_never_reach_a_step(self):
        self.save["game_settings"] = {"players_speak_up": False}
        self.egos.update(a="difficult", b="difficult")
        self.swap_minutes()
        self.check("2026-11-01")
        self.check("2026-12-01")
        row = self.pair("a", "b")
        self.assertEqual((row["stage"], row["value"]), ("none", 64.0))   # friction is still counted
        self.assertEqual((self.save["news_items"], self.save["inbox_items"]), ([], []))
        self.assertEqual(self.pp.waiting_answers(self.save), [])

    # -- your answers
    def tension(self):
        self.egos.update(a="difficult")
        self.swap_minutes()
        self.check("2026-11-01")
        self.check("2026-12-01")
        self.save["state"]["current_date"] = "2026-12-02"
        self.save["player_season_stats"] = {"a": {"games": 10, "minutes": 260.0, "games_started": 10, "player_name": "Ann Ames"}}

    def test_the_room_offers_settle_back_or_let_it_ride(self):
        self.tension()
        room = self.pt.talk_room(self.canonical, self.save, "b")          # either player's page opens it
        self.assertEqual((room["player_id"], room["teammate"]["name"], room["feud"]), ("a", "Bob Reid", "tension"))
        self.assertEqual(room["thread"][-1]["text"], "Bob Reid is taking my minutes. Somebody needs to sort it out.")
        self.assertEqual([o["key"] for o in room["options"]],
                         ["feud_minutes", "feud_start", "feud_back_him", "feud_back_other", "feud_ride"])
        self.assertEqual(room["options"][2]["label"], "Back Ames")
        self.assertEqual(self.tm._first({"name": "Tim Hardaway Jr."}), "Hardaway")
        self.assertIn("minutes", room["options"][0])

    def test_settling_their_roles_is_a_real_promise(self):
        self.tension()
        room = self.pt.answer(self.canonical, self.save, "a", "feud_minutes", minutes=28)
        self.assertTrue(room["answered"])
        promise = self.pt.live_promises(self.save, "a")[0]
        self.assertEqual((promise["kind"], promise["minutes"], promise["source"]), ("minutes", 28, "player_talk"))
        row = self.pair("a", "b")
        self.assertEqual((row["settled"], row["value"]), (promise["id"], 22.0))
        self.assertEqual(self.pp.waiting_answers(self.save), [])
        with self.assertRaises(ValueError):
            self.pt.answer(self.canonical, self.save, "a", "feud_ride")

    def test_backing_one_costs_the_other(self):
        self.tension()
        self.pt.answer(self.canonical, self.save, "a", "feud_back_other")
        morale = self.save["player_morale"]
        self.assertEqual((morale["a"]["overall"], morale["b"]["overall"]), (50.0, 58.0))
        self.assertEqual(self.pair("a", "b")["value"], 20.0)
        self.assertEqual(self.pair("a", "b")["thread"][-1]["text"], "Bob Reid stays in his role. Make it work.")

    def test_letting_it_ride_changes_nothing_but_is_an_answer(self):
        self.tension()
        self.pt.answer(self.canonical, self.save, "a", "feud_ride")
        self.assertEqual(self.pair("a", "b")["value"], 32.0)
        self.assertEqual(self.pair("a", "b")["answered_stage"], "tension")

    def test_a_broken_settling_promise_adds_friction_back(self):
        self.tension()
        self.pt.answer(self.canonical, self.save, "a", "feud_start")
        promise = self.pt.live_promises(self.save, "a")[0]
        promise["status"] = "broken"
        self.games("2026-12", {"t_me": [line("a", "t_me", 22), line("b", "t_me", 30)]})
        self.check("2027-01-01")
        # (32 - 10) x 0.8 - 4 (winning) - 2 (steady) + 15 (broken) + 16 (still demoted)
        self.assertAlmostEqual(self.pair("a", "b")["value"], 42.6)
        self.assertNotIn("settled", self.pair("a", "b"))


class LadderHookTests(unittest.TestCase):
    def test_a_player_who_asked_out_over_a_teammate_calms_when_it_is_over(self):
        import nba_gm_data.player_people as pp
        canonical = {"teams": [{"id": "t_ai", "name": "Denver Nuggets"}],
                     "players": [{"id": "a", "name": "Ann", "team_id": "t_ai", "age": 27},
                                 {"id": "b", "name": "Bob", "team_id": "t_ai", "age": 27}]}
        save = {"meta": {"user_team_id": "t_me"}, "state": {"current_date": "2027-01-01"}, "roster_overrides": {"a": "t_ai", "b": "t_ai"},
                "player_morale": {pid: {"overall": 56.0, "role_satisfaction": 58.0, "team_confidence": 58.0,
                                        "contract_satisfaction": 55.0} for pid in "ab"},
                "player_people": {"expected_minutes": {"a": 30.0, "b": 24.0}, "ladder": {
                    "a": {"team_id": "t_ai", "stage": "wants_out", "concern": "teammate", "voiced": "teammate",
                          "teammate": "b", "since": "2026-12-01", "months": 0, "deadline": "2027-02-05"}},
                    "friction": {"a|b": {"a": "a", "b": "b", "team_id": "t_ai", "stage": "feud", "value": 40.0}}}}
        pp.monthly_moods(canonical, save, "2027-01-01")
        self.assertEqual(save["player_people"]["ladder"]["a"]["stage"], "wants_out")
        save["player_people"]["friction"]["a|b"]["stage"] = "none"
        pp.monthly_moods(canonical, save, "2027-02-01")
        self.assertEqual(save["player_people"]["ladder"]["a"]["stage"], "unhappy")


if __name__ == "__main__":
    unittest.main()
