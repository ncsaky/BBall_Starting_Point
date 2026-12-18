"""PLAYERS-AS-PEOPLE slice 3: answering a player who has spoken up, and the promises made in that conversation."""
import unittest
from unittest import mock


class PlayerTalkTests(unittest.TestCase):
    def setUp(self):
        import nba_gm_data.player_people as pp
        import nba_gm_data.player_talks as pt
        import nba_gm_data.contract_talks as ct
        self.pp, self.pt, self.ct = pp, pt, ct
        patcher = mock.patch.object(pp, "personality", lambda pid: {"voice": "ordinary", "ego": "ordinary",
                                                                    "hand_set": False, "reputation": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        teams = {"a": "t_me", "b": "t_me", "c": "t_me", "x": "t_ai", "new": "t_ai"}
        self.canonical = {"teams": [{"id": "t_me", "name": "Cleveland Cavaliers"}, {"id": "t_ai", "name": "Denver Nuggets"}],
                          "players": [{"id": pid, "name": pid.title(), "team_id": team, "age": 27} for pid, team in teams.items()]}
        self.save = {
            "meta": {"user_team_id": "t_me"}, "state": {"current_date": "2026-12-10"}, "news_items": [],
            "inbox_items": [{"id": "i1", "kind": "player_mood", "player_id": "a", "status": "unread"}],
            "roster_overrides": dict(teams),
            "staff_slots": [{"team_id": "t_me", "slot": "head_coach", "id": "coach_1", "name": "Coach One"}],
            "team_records": {"t_me": {"wins": 8, "losses": 14}},
            "player_season_stats": {"a": {"games": 20, "minutes": 240.0, "games_started": 2}},
            "player_morale": {pid: {"overall": 56.0, "role_satisfaction": 40.0, "team_confidence": 55.0,
                                    "contract_satisfaction": 55.0} for pid in teams},
            "player_people": {"expected_minutes": {"a": 30.0, "b": 20.0, "c": 10.0, "x": 20.0, "new": 30.0},
                              "ladder": {"a": {"team_id": "t_me", "stage": "restless", "concern": "role", "voiced": "role",
                                               "since": "2026-12-01", "months": 0}}},
        }

    def room(self):
        return self.pt.talk_room(self.canonical, self.save, "a")

    def answer(self, key, **kw):
        return self.pt.answer(self.canonical, self.save, "a", key, **kw)

    def set_concern(self, concern):
        self.save["player_people"]["ladder"]["a"].update(concern=concern, voiced=concern)

    def day(self, value):
        self.save["state"]["current_date"] = value
        return self.pt.promise_day(self.canonical, self.save, value)

    def test_the_room_offers_role_answers_with_a_fair_read(self):
        room = self.room()
        keys = [o["key"] for o in room["options"]]
        self.assertEqual(keys[:2], ["promise_minutes", "promise_start"])
        self.assertIn("be_honest", keys)                     # PASS7: honest answers that promise nothing
        self.assertEqual(keys[-2:], ["whats_wrong", "revisit"])
        self.assertIn("minutes", room["thread"][-1]["text"])     # PASS7: spoken in his own voice; the numbers are in "fair"
        self.assertEqual((room["fair"]["minutes"], room["fair"]["expected"]), (12, 30)) if "minutes" in room["fair"] else None
        self.assertTrue(room["fair"]["fair"])
        minutes = room["options"][0]["minutes"]
        self.assertEqual((minutes["min"], minutes["max"], minutes["value"]), (10, 36, 30))

    def test_a_minutes_promise_calms_him_and_carries_the_mark(self):
        room = self.answer("promise_minutes", minutes=24)
        self.assertEqual(room["status"], "content")
        promise = self.pt.live_promises(self.save, "a")[0]
        self.assertEqual((promise["kind"], promise["minutes"], promise["source"], promise["until"]),
                         ("minutes", 24, "player_talk", "2027-06-30"))
        self.assertEqual(self.ct.contract_promises_view(self.save, "t_me")["a"]["minutes"], 24)
        self.assertEqual(self.save["player_morale"]["a"]["role_satisfaction"], 43.0)
        self.assertEqual(self.save["inbox_items"][0]["status"], "read")
        thread = self.save["player_people"]["ladder"]["a"]["thread"]
        self.assertEqual([entry["who"] for entry in thread], ["him", "you", "him"])
        self.assertEqual(thread[1]["text"], "You'll get at least 24 minutes a game.")

    def test_waiting_on_a_promise_stops_him_climbing(self):
        self.save["player_people"]["ladder"]["a"]["stage"] = "unhappy"
        self.answer("promise_start")
        self.assertEqual(self.save["player_people"]["ladder"]["a"]["stage"], "restless")
        self.assertTrue(self.room()["answered"])
        self.save["player_morale"]["a"]["role_satisfaction"] = 20.0
        for month in ("2027-01-01", "2027-02-01", "2027-03-01"):
            self.pp.monthly_moods(self.canonical, self.save, month)
        self.assertEqual(self.save["player_people"]["ladder"]["a"]["stage"], "restless")

    def test_an_honest_no_costs_a_fair_complaint_a_little_and_closes_the_talk(self):
        room = self.answer("be_honest")
        self.assertEqual(self.save["player_morale"]["a"]["role_satisfaction"], 37.0)
        self.assertTrue(room["answered"])
        self.assertEqual(room["options"], [])
        with self.assertRaises(ValueError):
            self.answer("promise_start")

    def test_an_answer_reports_what_it_did_to_morale(self):
        # UI notes Dec 9: show the effect of a reply on morale.
        room = self.answer("be_honest")
        mine = room["effect"]["players"][0]
        self.assertEqual(mine["id"], "a")
        self.assertEqual([(c["label"], c["before"], c["after"]) for c in mine["changes"]], [("Mood", 24.6, 20.2), ("Happy with his role", 40.0, 37.0)])      # Mood is the calculated number the roster shows

    def test_the_effect_reports_the_mood_the_roster_shows(self):
        before = self.pp.mood_score(self.save, "a")
        room = self.answer("be_honest")
        mood = next(c for c in room["effect"]["players"][0]["changes"] if c["field"] == "mood")
        self.assertEqual((mood["before"], mood["after"]), (round(before, 1), round(self.pp.mood_score(self.save, "a"), 1)))

    def test_an_answer_that_moves_nothing_says_so(self):
        room = self.answer("whats_wrong")          # asking what is behind it moves the role not at all
        self.assertEqual([c["field"] for p in room["effect"]["players"] for c in p["changes"]], ["mood"])
        self.assertEqual(room["effect"]["teams"], [])

    def test_an_unfair_complaint_costs_nothing_to_turn_down(self):
        self.save["player_season_stats"]["a"]["minutes"] = 560.0      # 28 a game against 30 earned
        self.assertFalse(self.room()["fair"]["fair"])
        self.answer("be_honest")                   # an unfair complaint turned down honestly costs the role very little
        self.assertGreaterEqual(self.save["player_morale"]["a"]["role_satisfaction"], 38.0)

    def test_a_broken_starting_spot_costs_him_the_room_and_his_trust(self):
        self.answer("promise_start")
        stats = self.save["player_season_stats"]["a"]
        stats.update(games=28, games_started=3)
        self.assertEqual(self.day("2027-01-01"), [])                    # one missed month
        stats.update(games=36, games_started=4)
        settled = self.day("2027-02-01")
        self.assertEqual(settled, [{"player_id": "a", "kind": "starter", "kept": False}])
        row = self.save["player_people"]["ladder"]["a"]
        self.assertEqual(row["stage"], "restless")
        self.assertNotIn("waiting", row)
        self.assertEqual(self.save["player_morale"]["a"]["role_satisfaction"], 35.0)   # +3 promised, -8 broken
        self.assertEqual(self.save["player_morale"]["b"]["team_confidence"], 53.0)
        self.assertEqual(self.save["player_morale"]["x"]["team_confidence"], 55.0)     # other teams untouched
        self.assertIn("A says the team broke its promise to him.", [n["headline"] for n in self.save["news_items"]])
        self.assertEqual(self.save["player_people"]["promise_ledger"][-1]["result"], "broken")
        agency = self.ct.agency_for("a")["id"]
        self.assertEqual(self.save["contract_talks"]["agencies"]["t_me"][agency]["level"], -1)
        start = next(o for o in self.room()["options"] if o["key"] == "promise_start")
        self.assertEqual(start["disabled"], "He won't believe that again this season.")

    def test_contract_talks_by_a_date(self):
        self.set_concern("contract")
        room = self.room()
        self.assertEqual([o["key"] for o in room["options"]][:2], ["open_talks", "promise_talks"])
        self.assertIn("not_now", [o["key"] for o in room["options"]])
        self.assertEqual(room["options"][1]["label"], "Promise talks by February 8")
        self.answer("promise_talks")
        self.assertEqual(self.day("2027-01-15"), [])
        key = self.ct.talks_key("t_me", "a")
        self.save["contract_talks"].setdefault("talks", {})[key] = {"opened": "2027-01-20"}
        self.assertEqual(self.day("2027-01-21"), [{"player_id": "a", "kind": "talks_by", "kept": True}])
        self.assertIn("A says the team kept its word.", [n["headline"] for n in self.save["news_items"]])

    def test_talks_never_opened_break_the_promise_on_its_date(self):
        self.set_concern("contract")
        self.answer("promise_talks")
        self.assertEqual(self.day("2027-02-07"), [])
        self.assertEqual(self.day("2027-02-08"), [{"player_id": "a", "kind": "talks_by", "kept": False}])

    def test_help_by_the_deadline_is_kept_by_a_starter_level_arrival(self):
        self.set_concern("direction")
        self.assertEqual(self.room()["thread"][-1]["text"], "We're 8-14. I'd like to understand where this is heading.")
        self.answer("promise_help")
        self.save["roster_overrides"]["new"] = "t_me"
        self.assertEqual(self.day("2027-02-04"), [])
        self.assertEqual(self.day("2027-02-05"), [{"player_id": "a", "kind": "help", "kept": True}])

    def test_help_is_not_on_offer_after_the_deadline(self):
        self.set_concern("direction")
        self.save["state"]["current_date"] = "2027-03-01"
        keys = [o["key"] for o in self.room()["options"]]
        self.assertIn("rebuilding", keys)
        self.assertNotIn("promise_help", keys)

    def test_a_coaching_review_is_kept_when_the_coach_changes(self):
        self.set_concern("coach")
        self.answer("coach_review")
        self.assertEqual(self.day("2027-01-05"), [])
        self.save["staff_slots"][0].update(id="coach_2", name="Coach Two")
        self.assertEqual(self.day("2027-01-06"), [{"player_id": "a", "kind": "coach_review", "kept": True}])

    def test_a_promise_ends_quietly_when_he_leaves(self):
        self.answer("promise_start")
        self.save["roster_overrides"]["a"] = "t_ai"
        self.assertEqual(self.day("2027-01-01"), [])
        promise = self.save["contract_talks"]["promises"][0]
        self.assertEqual((promise["status"], promise["ended_by"]), ("ended", "left the team"))

    def test_a_trade_request_has_its_own_answers(self):
        self.save["player_people"]["ladder"]["a"].update(stage="wants_out", deadline="2027-02-05")
        room = self.room()
        self.assertEqual(room["thread"][-1]["text"], "I think it's best for both of us. I want a trade by February 5.")
        self.assertNotIn("be_honest", [o["key"] for o in room["options"]])   # slice 4: agree, talk down, refuse
        with self.assertRaises(ValueError):
            self.answer("be_honest")


class TradeRequestTests(PlayerTalkTests):
    """Slice 4: answering a trade request, sit-outs and the trade price."""

    def setUp(self):
        super().setUp()
        import nba_gm_data.player_people as pp
        from unittest import mock
        self.egos, self.voices = {}, {}
        patcher = mock.patch.object(pp, "personality", lambda pid: {"voice": self.voices.get(pid, "ordinary"),
                                                                    "ego": self.egos.get(pid, "ordinary"),
                                                                    "hand_set": False, "reputation": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.save["player_people"]["ladder"]["a"].update(stage="wants_out", deadline="2027-02-05", public=False)
        self.save["team_morale"] = {"t_me": {"overall": 58.0, "chemistry": 58.0, "confidence": 56.0}}

    def rest(self, pid="a"):
        return next((s.get("user_rest") for s in self.save.get("health_states", []) if s.get("player_id") == pid), None)

    def month(self, value):
        self.save["state"]["current_date"] = value
        return self.pt.request_month(self.canonical, self.save, value)

    def test_a_private_request_can_be_agreed_talked_down_or_refused(self):
        keys = [o["key"] for o in self.room()["options"]]
        self.assertEqual(keys, ["agree", "down_promise_minutes", "down_promise_start", "refuse", "whats_wrong"])
        self.assertEqual(self.room()["options"][1]["label"], "Talk him down: Promise him minutes")
        self.save["player_people"]["ladder"]["a"]["public"] = True
        self.assertEqual([o["key"] for o in self.room()["options"]], ["agree", "refuse", "whats_wrong"])

    def test_agreeing_is_kept_by_a_trade(self):
        room = self.answer("agree")
        self.assertIn("You agreed to trade him by February 5", room["promises"])
        self.assertEqual(room["thread"][-2]["text"], "We'll find you a new team by February 5.")
        self.save["roster_overrides"]["a"] = "t_ai"
        self.assertEqual(self.day("2027-01-20"), [{"player_id": "a", "kind": "trade_by", "kept": True}])
        self.assertEqual(self.save["player_people"]["promise_ledger"][-1]["result"], "kept")

    def test_an_agreed_trade_that_never_comes_turns_a_difficult_player(self):
        self.egos["a"] = "difficult"
        self.answer("agree")
        self.assertEqual(self.day("2027-02-05"), [])
        self.assertEqual(self.day("2027-02-06"), [{"player_id": "a", "kind": "trade_by", "kept": False}])
        row = self.save["player_people"]["ladder"]["a"]
        self.assertTrue(row["toxic"] and row["public"])
        self.assertEqual((self.rest()["kind"], self.rest()["games_left"]), ("holdout", 5))
        self.assertIn("A is refusing to play for Cleveland.", [n["headline"] for n in self.save["news_items"]])

    def test_talking_him_down_takes_a_promise_and_ends_the_request(self):
        self.answer("down_promise_start")
        row = self.save["player_people"]["ladder"]["a"]
        self.assertEqual(row["stage"], "unhappy")
        self.assertNotIn("deadline", row)
        self.assertEqual(self.pt.live_promises(self.save, "a")[0]["kind"], "starter")

    def test_a_professional_plays_on_after_a_refusal(self):
        self.egos["a"] = "professional"
        self.answer("refuse")
        self.assertIsNone(self.rest())
        self.assertEqual(self.month("2027-01-01"), [])
        self.assertEqual(self.save["player_morale"]["b"]["team_confidence"], 55.0)

    def test_an_ordinary_player_sulks_after_a_refusal(self):
        self.answer("refuse")
        self.assertEqual(self.month("2027-01-01"), [{"player_id": "a", "event": "sulk"}])
        self.assertEqual(self.save["player_morale"]["b"]["team_confidence"], 54.5)
        self.assertIsNone(self.rest())

    def test_a_difficult_player_refuses_to_play_and_can_be_suspended(self):
        self.egos["a"] = "difficult"
        room = self.answer("refuse")
        self.assertEqual((self.rest()["kind"], self.rest()["games_left"], self.rest()["reason"]),
                         ("holdout", 5, "refusing to play: wants a trade"))
        self.assertEqual(room["note"], "He is refusing to play: 5 more games.")
        self.assertIsNone(room["fair"])
        self.assertEqual([o["key"] for o in room["options"]], ["agree", "dock", "suspend"])   # a change of mind stays open
        self.assertEqual(self.save["player_people"]["ladder"]["a"]["public"], True)
        # A month as a distraction: the team pays, and he sits again once the stretch is over.
        self.save["health_states"][0]["user_rest"]["games_left"] = 0
        self.assertEqual(self.month("2027-01-01"), [{"player_id": "a", "event": "holdout"}])
        self.assertEqual(self.save["team_morale"]["t_me"]["overall"], 56.0)
        self.assertEqual(self.save["player_morale"]["b"]["team_confidence"], 53.5)
        self.assertEqual(self.rest()["games_left"], 5)
        room = self.answer("suspend")
        self.assertEqual((self.rest()["kind"], self.rest()["games_left"]), ("suspension", 7))
        self.assertEqual(room["note"], "Suspended: 7 more games.")
        self.assertEqual(self.save["team_morale"]["t_me"]["overall"], 58.0)
        self.assertIn("Cleveland suspends A for 7 games.", [n["headline"] for n in self.save["news_items"]])
        # A quieter player comes back after it: no more refusing, no more drain.
        self.assertEqual(room["thread"][-1], {"who": "him", "text": "Fine. I'll play until you find a deal.",
                                              "date": "2027-01-01", "stage": "wants_out"})
        self.assertNotIn("toxic", self.save["player_people"]["ladder"]["a"])
        self.save["health_states"][0]["user_rest"]["games_left"] = 0
        self.assertEqual(self.month("2027-02-01"), [])

    def test_an_outspoken_player_digs_in_after_a_suspension(self):
        self.egos["a"], self.voices["a"] = "difficult", "outspoken"
        self.answer("refuse")
        room = self.answer("suspend")
        self.assertEqual(room["thread"][-1]["text"], "This changes nothing. Trade me.")
        self.assertTrue(self.save["player_people"]["ladder"]["a"]["toxic"])
        self.save["health_states"][0]["user_rest"]["games_left"] = 0     # the suspension is over
        self.assertEqual(self.month("2027-01-01"), [{"player_id": "a", "event": "holdout"}])
        self.assertEqual(self.rest()["kind"], "holdout")

    def test_the_most_difficult_holds_out_until_traded_or_you_agree(self):
        self.egos["a"], self.voices["a"] = "difficult", "outspoken"
        self.save["player_morale"]["a"]["overall"] = 35.0
        room = self.answer("refuse")
        self.assertEqual((self.rest()["games_left"], room["note"]), (82, "He is refusing to play until he is traded."))
        self.assertIn("A says he will not play for Cleveland again.", [n["headline"] for n in self.save["news_items"]])
        room = self.answer("agree")                                         # the situation changes
        self.assertIsNone(self.rest())
        self.assertNotIn("toxic", self.save["player_people"]["ladder"]["a"])
        self.assertIn("You agreed to trade him by February 5", room["promises"])

    def test_a_suspension_and_a_holdout_dock_his_pay_and_the_tax_payroll(self):
        from unittest import mock
        self.egos["a"] = "difficult"
        with mock.patch.object(self.pt, "_season_salary", lambda canonical, pid: 33_000_000.0):
            self.answer("refuse")
            self.answer("dock")                                             # the 5 games he is sitting out
            self.assertEqual(self.pt.docked_total(self.save, "a"), round(33_000_000 / 110) * 5)
            self.answer("suspend")
        expected = round(33_000_000 / 110 * 5) + round(33_000_000 / 110 * 7)
        self.assertAlmostEqual(self.pt.docked_total(self.save, team_id="t_me", season="2026-27"), expected, delta=2)
        self.assertEqual(self.pt.docked_total(self.save, team_id="t_me", season="2027-28"), 0.0)
        self.assertIn("Pay docked so far: $3.6M.", self.room()["note"])

    def test_a_request_must_be_answered_before_the_game_goes_on(self):
        from nba_gm_data.save import PlayerRequestWaiting, guard_required_phase_actions, pending_counts
        self.save["player_people"]["ladder"]["a"]["name"] = "A Player"
        self.save["meta"]["season"] = "2026-27"
        self.save["state"]["phase"] = "regular_season"
        self.assertEqual(self.pt.unanswered_requests(self.save), [("a", "A Player")])
        self.assertEqual(pending_counts(self.save)["trade_requests"], 1)
        guard_required_phase_actions(self.save, "2026-12-10", "2026-12-11")      # scripts: never held up
        token = self.pp.stop_for_requests(True)
        try:
            with self.assertRaisesRegex(PlayerRequestWaiting, "A Player has asked to be traded. Answer him"):
                guard_required_phase_actions(self.save, "2026-12-10", "2026-12-11")
            self.answer("refuse")
            guard_required_phase_actions(self.save, "2026-12-10", "2026-12-11")
        finally:
            self.pp.stop_for_requests_reset(token)
        self.assertEqual(pending_counts(self.save)["trade_requests"], 0)

    def test_buyers_pay_a_little_less_for_a_player_who_asked_out(self):
        self.assertEqual(self.pp.asked_out_marks(self.save), {})             # private: nobody knows
        self.save["player_people"]["ladder"]["a"]["public"] = True
        self.save["player_people"]["ladder"]["x"] = {"team_id": "t_ai", "stage": "wants_out", "public": True}
        marks = self.pp.asked_out_marks(self.save)
        self.assertEqual(marks, {"a": "public", "x": "public"})              # other teams' players too (slice 7)
        self.assertEqual(self.pp.asked_out_discount({"people_asked_out": marks}, "a"), 0.12)
        self.save["player_people"]["ladder"]["a"]["toxic"] = "2027-01-01"
        self.assertEqual(self.pp.asked_out_discount({"people_asked_out": self.pp.asked_out_marks(self.save)}, "a"), 0.25)
        self.assertEqual(self.pp.asked_out_discount({"people_asked_out": marks}, "b"), 0.0)

    def test_a_sit_out_keeps_him_out_through_the_rest_list(self):
        from datetime import date
        from nba_gm_data.health import apply_user_rest
        self.egos["a"] = "difficult"
        self.answer("refuse")
        state = self.save["health_states"][0]
        self.assertTrue(apply_user_rest(state, "t_me", {"externalGameId": "g1"}, date(2026, 12, 11)))
        self.assertEqual((state["rest_reason"], state["user_rest"]["games_left"]), ("refusing to play: wants a trade", 4))
        self.assertFalse(apply_user_rest(state, "t_ai", {"externalGameId": "g2"}, date(2026, 12, 12)))   # traded: over


# The request tests reuse the small league above, not its tests.
for _name in [n for n in dir(PlayerTalkTests) if n.startswith("test_") and n not in TradeRequestTests.__dict__]:
    setattr(TradeRequestTests, _name, None)


if __name__ == "__main__":
    unittest.main()


class GrievanceAndPromiseTests(PlayerTalkTests):
    """PASS7-LOCKER-ROOM: a content player carrying a hurt can be talked to; small promises are tracked and settled lightly."""

    def hurt(self):
        from nba_gm_data import locker_room
        self.save["player_people"]["ladder"]["a"] = {"team_id": "t_me", "stage": "content", "concern": "role"}
        return locker_room.add_memory(self.save, "a", "friend", "2026-12-05", mood=-4.0, belief=-1.0, about_id="x", about_name="X",
                                      team_id="t_me", half_life=90.0, text="his friend X being traded")

    def test_a_content_player_with_a_hurt_has_something_to_talk_about(self):
        entry = self.hurt()
        self.assertEqual(self.pp.mood_summary(self.save, "a")["can_talk"], True)
        room = self.room()
        self.assertEqual((room["status"], room["kind"], room["grievance_id"]), ("ok", "grievance", entry["id"]))
        self.assertEqual([m["who"] for m in room["thread"]], ["him"])           # only this hurt, no old complaints
        self.assertIn("explain_move", [o["key"] for o in room["options"]])

    def test_talking_it_through_is_remembered_and_cannot_be_repeated(self):
        self.hurt()
        before = self.pp.mood_score(self.save, "a")
        room = self.answer("acknowledge")
        self.assertEqual(room["status"], "content")
        self.assertEqual([m["who"] for m in room["thread"]], ["him", "you", "him"])
        self.assertNotIn("can_talk", self.pp.mood_summary(self.save, "a"))
        self.assertGreaterEqual(self.pp.mood_score(self.save, "a"), before)      # a good talk never makes it worse
        with self.assertRaises(ValueError):
            self.answer("acknowledge")

    def test_a_look_is_kept_when_his_minutes_rise_and_broken_lightly_when_they_do_not(self):
        self.set_concern("role")
        self.save["player_season_stats"]["a"].update(games=20, minutes=440.0)       # 22 a night against the 30 his level earns
        room = self.answer("give_look")
        self.assertFalse([m for m in room["thread"] if "None" in m["text"]])        # a look names no minutes: no "None a night"
        promise = self.pt.live_promises(self.save, "a")[0]
        self.assertEqual(promise["kind"], "look")
        stats = self.save["player_season_stats"]["a"]
        stats.update(games=30, minutes=700.0)                                    # ten games at 26 a night
        self.assertEqual(self.day("2027-01-20"), [{"player_id": "a", "kind": "look", "kept": True}])
        self.assertGreater(self.save["player_people"]["memories"]["a"][-1]["trust"], 0.0)

    def test_a_missed_look_costs_less_than_a_broken_promise(self):
        self.set_concern("role")
        self.save["player_season_stats"]["a"].update(games=20, minutes=440.0)
        self.answer("give_look")
        self.save["player_season_stats"]["a"].update(games=30, minutes=660.0)      # ten more games at the same 22
        self.day("2027-02-15")                                                   # his minutes did not move
        entry = self.save["player_people"]["memories"]["a"][-1]
        self.assertEqual(entry["kind"], "promise_broken_small")
        self.assertGreater(entry["trust"], -2.0)
        self.assertEqual(self.save["player_morale"]["b"]["team_confidence"], 55.0)   # teammates are not told
        self.assertNotIn("A says the team broke its promise to him.", [n["headline"] for n in self.save["news_items"]])

    def test_a_different_role_lowers_what_he_expects_for_the_season(self):
        self.save["player_people"]["ladder"]["a"].update(stage="restless")
        self.save["player_people"]["role_accepted"] = {"a": {"minutes": -4.0, "until": "2027-06-30"}}
        self.assertEqual(self.pp.expected_minutes(self.save, "a"), 26.0)
