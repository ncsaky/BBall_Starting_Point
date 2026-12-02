"""PLAYERS-AS-PEOPLE slice 6: each team's name as a place to play (team_place.py)."""
import unittest
from unittest import mock


class TeamPlaceTests(unittest.TestCase):
    """A small made-up league: two teams, a star and a bench player on each."""

    def setUp(self):
        import nba_gm_data.save as save_module
        import nba_gm_data.team_place as tp
        self.tp = tp
        self.wins = {"t_me": 60.0, "t_ai": 20.0}
        self.overall = {"me_star": 80.0, "me_kid": 60.0, "me_kid2": 58.0, "ai_star": 78.0, "ai_kid": 60.0, "ai_kid2": 58.0}
        for name, fake in (("previous_season_wins", lambda active, save, season: dict(self.wins)),
                           ("player_attribute_summary", lambda canonical, pid: {"overall": self.overall.get(pid, 50.0)})):
            patcher = mock.patch.object(save_module, name, fake)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.canonical = {"teams": [{"id": "t_me", "city": "Cleveland"}, {"id": "t_ai", "city": "Denver"}],
                          "players": [{"id": pid, "name": pid.replace("_", " ").title(), "team_id": pid.split("_")[0] == "me" and "t_me" or "t_ai",
                                       "age": 21 if "kid" in pid else 28} for pid in self.overall]}
        self.save = {"meta": {"user_team_id": "t_me", "season": "2026-27"}, "news_items": [], "contract_overrides": {},
                     "player_people": {"expected_minutes": {pid: (32.0 if "star" in pid else 8.0) for pid in self.overall}}}

    def month(self, day):
        return self.tp.monthly_place(self.canonical, self.save, day)

    def row(self, team_id):
        return self.save["player_people"]["place"]["teams"][team_id]

    def test_a_new_name_starts_from_last_seasons_wins(self):
        self.assertTrue(self.month("2026-08-01"))
        self.assertFalse(self.month("2026-08-20"))                     # once a month
        self.assertAlmostEqual(self.tp.value(self.save, "t_me"), 50.0 + 0.3 * 19.0)
        self.assertAlmostEqual(self.tp.value(self.save, "t_ai"), 50.0 - 0.3 * 21.0)
        self.assertEqual(self.tp.word(self.tp.value(self.save, "t_me")), "Neutral")
        self.assertEqual(self.tp.value(self.save, "nobody"), 50.0)
        self.assertEqual([self.tp.word(v) for v in (80, 60, 50, 35, 10)], ["Players' choice", "Good", "Neutral", "Wary", "Avoided"])

    def test_promises_count_once_and_by_size(self):
        self.month("2026-08-01")
        start = self.tp.value(self.save, "t_me")
        self.save["player_people"]["promise_ledger"] = [
            {"date": "2026-08-10", "player_id": "me_star", "team_id": "t_me", "kind": "starter", "result": "broken"},
            {"date": "2026-08-12", "player_id": "me_kid", "team_id": "t_me", "kind": "minutes", "result": "kept"}]
        self.save["contract_talks"] = {"promises": [
            {"player_id": "me_star", "team_id": "t_me", "kind": "no_trade", "status": "broken", "broken": "2026-08-20"},
            {"player_id": "me_kid", "team_id": "t_me", "kind": "minutes", "status": "kept", "source": "player_talk"}]}
        self.month("2026-09-01")
        expected = -2.0 * 1.5 + 1.0 * 0.4 - 4.0 * 1.5
        self.assertAlmostEqual(self.tp.value(self.save, "t_me") - start, expected)
        self.month("2026-10-01")
        self.assertAlmostEqual(self.tp.value(self.save, "t_me") - start, expected)       # not counted twice
        self.assertIn("broke a promise", self.tp.summary(self.save, "t_me")["recent"][0]["why"])

    def test_a_public_trade_request_costs_the_team(self):
        self.month("2026-08-01")
        start = self.tp.value(self.save, "t_ai")
        self.save["player_people"]["events"] = [
            {"player_id": "ai_star", "team_id": "t_ai", "to": "wants_out", "public": False, "kind": "up", "date": "2026-08-05"},
            {"player_id": "ai_star", "team_id": "t_ai", "to": "unhappy", "public": True, "kind": "up", "date": "2026-08-06"},
            {"player_id": "ai_star", "team_id": "t_ai", "to": "wants_out", "public": True, "kind": "request_public", "date": "2026-08-30"}]
        self.month("2026-09-01")
        self.assertAlmostEqual(self.tp.value(self.save, "t_ai") - start, -3.0)

    def test_re_signing_helps_and_a_quick_trade_hurts(self):
        self.month("2026-08-01")
        start_me, start_ai = self.tp.value(self.save, "t_me"), self.tp.value(self.save, "t_ai")
        self.save["contract_overrides"]["me_star"] = {"annual_salary": 40e6, "years": 4, "signed_season": "2027-28"}
        self.month("2026-09-01")
        self.assertAlmostEqual(self.tp.value(self.save, "t_me") - start_me, 1.2)
        self.save["roster_overrides"] = {"me_star": "t_ai"}                        # traded, same contract
        self.month("2026-11-01")
        self.assertAlmostEqual(self.tp.value(self.save, "t_me") - start_me, 1.2 - 3.0)
        self.assertAlmostEqual(self.tp.value(self.save, "t_ai"), start_ai)          # the buyer is not judged

    def test_a_new_season_fades_conduct_and_averages_winning(self):
        self.month("2026-08-01")
        self.tp.note(self.save["player_people"]["place"], "t_me", -8.0, "test", "2026-08-02")
        self.wins = {"t_me": 30.0, "t_ai": 50.0}
        self.overall.update(me_kid=66.0, me_kid2=64.0)                                # his young players grew 6
        self.save["meta"]["season"] = "2027-28"
        self.month("2027-10-01")
        row = self.row("t_me")
        self.assertEqual(row["wins"], [60.0, 30.0])
        self.assertAlmostEqual(row["winning"], 0.3 * (45.0 - 41.0))
        self.assertAlmostEqual(row["conduct"], -6.0)
        self.assertGreater(row["development"], 0.0)
        self.assertLess(self.row("t_ai")["development"], 0.0)

    def test_what_reads_it(self):
        self.month("2026-08-01")
        place = self.save["player_people"]["place"]
        self.tp.note(place, "t_ai", -20.0, "test", "2026-08-02")
        self.assertTrue(self.tp.bad_name(self.save, "t_ai"))
        self.assertFalse(self.tp.bad_name(self.save, "t_me"))
        self.assertLess(self.tp.fa_points(self.save, "t_ai"), -2.0)
        self.assertGreater(self.tp.fa_points(self.save, "t_me"), 0.0)
        self.assertAlmostEqual(self.tp.fa_points({"player_people": {"place": {"teams": {"x": {"value": 95.0}}}}}, "x"), 6.5)
        self.assertAlmostEqual(self.tp.patience_points(self.save, "t_me"), 0.15 * 5.7, delta=0.01)
        from nba_gm_data.contract_talks import _move_relationship, relationship_level
        self.assertEqual(relationship_level(self.save, "t_ai", "agency_x"), -1)      # a bad name starts a step lower
        self.assertEqual(relationship_level(self.save, "t_me", "agency_x"), 0)
        _move_relationship(self.save, "t_ai", "agency_x", 1, "2026-08-03", "test")
        self.assertEqual(relationship_level(self.save, "t_ai", "agency_x"), 0)

    def test_the_word_change_on_your_team_makes_the_news(self):
        self.month("2026-08-01")
        self.assertEqual(self.tp.word(self.tp.value(self.save, "t_me")), "Neutral")
        self.save["player_people"]["promise_ledger"] = [
            {"date": "2026-08-10", "player_id": "me_star", "team_id": "t_me", "kind": "no_trade", "result": "kept"}, {"date": "2026-08-11", "player_id": "me_star", "team_id": "t_me", "kind": "no_trade", "result": "kept"}]
        self.month("2026-09-01")
        self.assertEqual(self.tp.word(self.tp.value(self.save, "t_me")), "Good")
        self.assertTrue(any(item.get("kind") == "team_place" for item in self.save["news_items"]))


class FreeAgentScoreTests(unittest.TestCase):
    def test_the_name_moves_a_free_agents_team_score(self):
        from nba_gm_data.play import free_agency_offer_context_score
        canonical = {"players": [{"id": "fa", "name": "Free Agent", "position": "G", "age": 27, "team_id": None}],
                     "teams": [{"id": "t1"}]}
        player = canonical["players"][0]
        team = {"id": "t1", "abbrev": "ONE"}
        save = {"team_records": {}, "meta": {}}
        neutral = free_agency_offer_context_score(canonical, save, player, team, 3, "ai")
        save["player_people"] = {"place": {"teams": {"t1": {"value": 95.0}}}}
        loved = free_agency_offer_context_score(canonical, save, player, team, 3, "ai")
        self.assertEqual(neutral["place"], 0.0)
        self.assertEqual(loved["place"], 6.5)
        self.assertAlmostEqual(loved["context_score"] - neutral["context_score"], 6.5, places=1)


class NewManagerTests(unittest.TestCase):
    def test_players_calm_and_agencies_follow_the_general_manager(self):
        from nba_gm_data.job_market import take_over_team
        from nba_gm_data.player_people import reset_for_new_manager
        save = {"meta": {"user_team_id": "t_old", "season": "2027-28"}, "state": {"current_date": "2027-12-01"},
                "player_people": {"ladder": {
                    "p1": {"team_id": "t_old", "stage": "unhappy", "public": True, "voiced": "role", "waiting": "x"},
                    "p2": {"team_id": "t_old", "stage": "restless", "voiced": "role"},
                    "p3": {"team_id": "t_new", "stage": "unhappy"}}},
                "contract_talks": {"agencies": {"t_old": {"agency_x": {"level": -1, "history": []}}}}}
        self.assertEqual(reset_for_new_manager(save, "t_old"), 2)
        ladder = save["player_people"]["ladder"]
        self.assertEqual((ladder["p1"]["stage"], ladder["p2"]["stage"], ladder["p3"]["stage"]), ("restless", "content", "unhappy"))
        self.assertNotIn("waiting", ladder["p1"])
        canonical = {"teams": [{"id": "t_new", "abbrev": "NEW"}, {"id": "t_old", "abbrev": "OLD"}]}
        take_over_team(canonical, save, "t_new")
        agencies = save["contract_talks"]["agencies"]
        self.assertEqual(agencies["t_new"]["agency_x"]["level"], -1)               # your broken promises follow you
        self.assertNotIn("t_old", agencies)                                          # the old team starts fresh


if __name__ == "__main__":
    unittest.main()
