"""PLAYERS-AS-PEOPLE slice 7: AI teams' players and their front offices (league_moods.py)."""
import unittest
from unittest import mock


class LeagueMoodTests(unittest.TestCase):
    def setUp(self):
        import nba_gm_data.player_people as pp
        import nba_gm_data.league_moods as lm
        self.pp, self.lm = pp, lm
        self.people = {"star": ("ordinary", "ordinary"), "vet": ("ordinary", "ordinary"), "hot": ("outspoken", "difficult"),
                       "bench": ("ordinary", "ordinary"), "lbj": ("outspoken", "ordinary"), "mine": ("ordinary", "ordinary")}
        fake = lambda pid: {"voice": self.people.get(pid, ("ordinary", "ordinary"))[0],
                            "ego": self.people.get(pid, ("ordinary", "ordinary"))[1], "hand_set": False, "reputation": ""}
        for target in (pp, ):
            patcher = mock.patch.object(target, "personality", fake)
            patcher.start()
            self.addCleanup(patcher.stop)
        names = {"lbj": "LeBron James"}
        ages = {"vet": 32, "lbj": 41}
        self.canonical = {"teams": [{"id": "t_me", "city": "Cleveland"}, {"id": "t_ai", "city": "Denver"}],
                          "players": [{"id": pid, "name": names.get(pid, pid.title()), "age": ages.get(pid, 27),
                                       "team_id": "t_me" if pid == "mine" else "t_ai"} for pid in self.people]}
        self.save = {"meta": {"user_team_id": "t_me"}, "news_items": [], "inbox_items": [], "health_states": [],
                     "team_records": {"t_ai": {"wins": 20, "losses": 20}, "t_me": {"wins": 20, "losses": 20}},
                     "player_people": {"expected_minutes": {pid: (8.0 if pid == "bench" else 22.0 if pid == "vet" else 32.0)
                                                            for pid in self.people}},
                     "player_morale": {pid: {"overall": 56.0, "role_satisfaction": 58.0, "team_confidence": 58.0,
                                             "contract_satisfaction": 58.0} for pid in self.people}}

    def month(self, day):
        moves = self.pp.monthly_moods(self.canonical, self.save, day)
        counts = self.lm.ai_month(self.canonical, self.save, day)
        return moves, counts

    def row(self, pid):
        return self.save["player_people"]["ladder"][pid]

    def listed(self):
        return set(self.save.get("ai_trade_pressure_player_ids") or [])

    def test_a_request_puts_him_on_the_list_and_calm_takes_him_off(self):
        self.save["player_morale"]["star"]["team_confidence"] = 30.0
        for month in ("2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01"):
            self.month(month)
            if self.row("star")["stage"] == "wants_out":
                break
        self.assertEqual(self.row("star")["stage"], "wants_out")
        self.assertIn("star", self.listed())
        self.assertEqual(self.save["player_people"]["pressure"]["star"]["why"], "asked_out")
        self.save["player_morale"]["star"]["team_confidence"] = 70.0
        for month in ("2027-10-01", "2027-11-01", "2027-12-01"):
            self.month(month)
        self.assertIn(self.row("star")["stage"], {"content", "restless"})
        self.assertNotIn("star", self.listed())

    def test_a_benched_veteran_is_shopped_and_lebron_never_is(self):
        self.save["player_morale"]["vet"]["role_satisfaction"] = 20.0
        self.save["player_morale"]["lbj"]["team_confidence"] = 5.0
        for month in ("2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01"):
            self.month(month)
        self.assertIn(self.row("vet")["stage"], {"unhappy", "wants_out"})
        self.assertIn("vet", self.listed())
        self.assertEqual(self.row("lbj")["stage"], "unhappy")                # stops at a public complaint
        self.assertNotIn("lbj", self.listed())

    def test_a_difficult_player_refuses_to_play_and_is_suspended(self):
        self.save["player_morale"]["hot"]["overall"] = 35.0              # the most difficult: low mood as well
        self.month("2026-11-01")
        self.save["player_morale"]["hot"]["team_confidence"] = 20.0      # a sharp drop: he skips to a public request
        self.month("2026-12-01")
        row = self.row("hot")
        self.assertEqual((row["stage"], bool(row.get("public"))), ("wants_out", True))
        suspended = 0
        for month in ("2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01"):    # two months on, then monthly
            suspended += self.month(month)[1].get("suspended", 0)
        self.assertEqual(suspended, 3)                                       # February, March, April
        self.assertTrue(row.get("toxic"))
        rest = next(s for s in self.save["health_states"] if s["player_id"] == "hot")["user_rest"]
        self.assertEqual((rest["kind"], rest["games_left"], rest["team_id"]), ("suspension", 7, "t_ai"))
        self.assertTrue(any("refusing to play" in n["headline"] for n in self.save["news_items"]))
        self.assertTrue(any("suspends" in n["headline"] for n in self.save["news_items"]))
        self.assertEqual(self.pp.asked_out_marks(self.save).get("hot"), "toxic")

    def test_league_news_only_for_known_players_and_never_a_flood(self):
        self.save["player_morale"]["bench"]["role_satisfaction"] = 5.0
        self.save["player_morale"]["mine"]["role_satisfaction"] = 5.0
        for month in ("2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01"):
            self.month(month)
        headlines = [n["headline"] for n in self.save["news_items"]]
        self.assertFalse(any("Bench" in h for h in headlines))               # nobody knows him
        for day in ("2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01"):
            self.assertLessEqual(sum(1 for n in self.save["news_items"] if n["date"] == day and "Mine" not in n["headline"]), 3)

    def test_a_prime_star_on_a_loser_and_a_selling_team_sour_him(self):
        self.save["team_records"]["t_ai"] = {"wins": 5, "losses": 25}
        self.save["player_people"]["place"] = {"trades": [
            {"date": "2026-10-01", "player_id": "x1", "from": "t_ai", "to": "t_me", "expected": 30.0},
            {"date": "2026-10-15", "player_id": "x2", "from": "t_ai", "to": "t_me", "expected": 26.0}]}
        self.assertEqual(self.lm.selling_teams(self.save, "2026-11-01"), {"t_ai"})
        self.assertEqual(self.lm.selling_teams(self.save, "2027-06-01"), set())      # five months on
        self.month("2026-11-01")
        self.assertAlmostEqual(self.save["player_morale"]["star"]["team_confidence"], 58.0 - 1.0 - 2.0)
        self.assertAlmostEqual(self.save["player_morale"]["bench"]["team_confidence"], 58.0)

    def test_an_icon_asks_out_only_for_a_serious_reason(self):
        # TRADE-USER-FREEDOM (user, 2026-12-05): an icon stays unless something serious happens; the usual real case is
        # an ageing icon on a team with no route back to contention (Lillard 2023, Pierce and Garnett 2013).
        cap = lambda age, window, wins=8, concern="direction": self.lm.stage_cap(
            self.canonical, {**self.save, "team_records": {"t_ai": {"wins": wins, "losses": 30 - wins}},
                             "team_plans": {"t_ai": {"window_phase": window}}},
            {"id": "star", "age": age}, "t_ai", concern)
        with mock.patch("nba_gm_data.franchise_ties.franchise_tie", return_value={"icon": True}):
            self.assertIsNone(cap(28, "peak"))                  # in his prime on a losing team (as before)
            self.assertIsNone(cap(34, "rebuilding"))            # past it, and the team is years away
            self.assertIsNone(cap(34, "middle"))
            self.assertEqual(cap(34, "entering"), 2)            # the team is rising: he stays
            self.assertEqual(cap(34, "peak"), 2)
            self.assertEqual(cap(34, None), 2)                  # no window label: assume a route back
            self.assertEqual(cap(34, "rebuilding", wins=15), 2) # .500: not losing badly
            self.assertEqual(cap(34, "rebuilding", concern="role"), 2)
        with mock.patch("nba_gm_data.franchise_ties.franchise_tie", return_value={"icon": False}):
            self.assertIsNone(cap(34, "peak"))                  # not an icon: no extra cap

    def test_a_new_season_is_a_fresh_start(self):
        self.save["meta"]["season"] = "2026-27"
        self.lm.ai_month(self.canonical, self.save, "2026-11-01")
        self.save["player_morale"]["star"]["team_confidence"] = 25.0
        self.save["meta"]["season"] = "2027-28"
        counts = self.lm.ai_month(self.canonical, self.save, "2027-10-01")
        self.assertEqual(counts.get("summer_reset"), 1)
        self.assertAlmostEqual(self.save["player_morale"]["star"]["team_confidence"], 25.0 + 0.5 * 30.0)

    def test_nothing_new_in_the_playoffs_and_once_a_month(self):
        self.assertEqual(self.lm.ai_month(self.canonical, self.save, "2027-05-01"), {})
        self.assertNotEqual(self.lm.ai_month(self.canonical, self.save, "2026-11-01"), {})
        self.assertEqual(self.lm.ai_month(self.canonical, self.save, "2026-11-15"), {})


class ReSigningTests(unittest.TestCase):
    def test_a_player_who_asked_out_does_not_re_sign_and_loses_his_pull(self):
        from nba_gm_data.player_people import own_team_loyalty_share
        from nba_gm_data.save import should_ai_retain_expiring_player
        save = {"meta": {"user_team_id": "t_me"}, "player_people": {"ladder": {"p": {"team_id": "t_ai", "stage": "wants_out"}}}}
        self.assertFalse(should_ai_retain_expiring_player(save, {"id": "p", "team_id": "t_ai", "age": 27}, "2026-27", 1))
        self.assertEqual(own_team_loyalty_share(save, "p", "t_ai"), 0.0)
        self.assertEqual(own_team_loyalty_share(save, "p", "t_other"), 1.0)
        save["player_people"]["ladder"]["p"]["stage"] = "unhappy"
        self.assertEqual(own_team_loyalty_share(save, "p", "t_ai"), 0.5)


if __name__ == "__main__":
    unittest.main()
