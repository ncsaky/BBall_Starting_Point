"""BUG-BATCH: locks what the trade impact, player outlook and Home storylines payloads return today (they had no
Python tests). These are display-only payloads: nothing may be written to the save."""
from copy import deepcopy
from pathlib import Path
import tempfile
import unittest

from unittest import mock

from nba_gm_data import extension_analysis
from nba_gm_data.app_actions import (home_storylines_payload, injury_body_map, load_app_canonical, outlook_store_path,
                                     player_card_payload, player_outlook_payload,
                                     team_injury_risk_payload, team_outlook_payload, trade_locker_note_payload, trade_team_impact_payload,
                                     two_way_candidates_view)
from nba_gm_data.save import ensure_league_save_defaults, player_display_attribute_summary
from nba_gm_data.save import canonical_with_save, create_league_save, load_save, write_save

ROOT = Path(__file__).resolve().parents[1]


class DisplayPayloadTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        cls.tmp = tempfile.TemporaryDirectory(prefix="display-payloads-")
        cls.path = Path(cls.tmp.name) / "save.json"
        cls.save = create_league_save(ROOT, cls.canonical, "GSW", cls.path, seed=17)
        league = canonical_with_save(cls.canonical, cls.save)
        rostered = [p for p in league["players"] if p.get("team_id")]
        cls.mine = next(p for p in rostered if p["team_id"] == "team_gsw")
        cls.theirs = next(p for p in rostered if p["team_id"] == "team_bos")
        cls.today = cls.save["state"]["current_date"][:10]

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def with_save(self, **changes):
        path = Path(self.tmp.name) / f"copy-{len(list(Path(self.tmp.name).iterdir()))}.json"
        save = deepcopy(load_save(self.path))
        save.update(changes)
        write_save(path, save)
        return path


class TradeImpactTests(DisplayPayloadTests):
    def move(self, to_team, player):
        return {"to_team": to_team, "player_ids": [player["id"]]}

    def test_no_moves_means_before_equals_after(self):
        result = trade_team_impact_payload(self.canonical, self.path, {"teams": ["GSW"]})
        self.assertEqual(result["moved_player_ids"], [])
        self.assertEqual(result["league_team_count"], 30)
        (team,) = result["teams"]
        self.assertEqual((team["team_id"], team["abbrev"]), ("team_gsw", "GSW"))
        self.assertEqual(team["before"], team["after"])
        self.assertIn("overall", team["before"]["metrics"])
        self.assertIn("overall", team["before"]["ranks"])
        self.assertTrue(all(row["before"] == row["after"] for row in team["minutes"]))

    def test_the_locker_room_note_runs_and_changes_nothing(self):
        """PASS7: the trade room's note answers for any deal (an empty list when there is nothing to say) and saves nothing."""
        before_bytes = self.path.read_bytes()
        result = trade_locker_note_payload(self.canonical, self.path, {
            "teams": ["GSW", "BOS"], "moves": [self.move("BOS", self.mine), self.move("GSW", self.theirs)]})
        self.assertIsInstance(result["lines"], list)
        self.assertLessEqual(len(result["lines"]), 3)
        self.assertTrue(all(set(line) == {"kind", "text", "tone"} for line in result["lines"]))
        self.assertEqual(trade_locker_note_payload(self.canonical, self.path, {"teams": ["GSW"]}), {"lines": []})
        self.assertEqual(self.path.read_bytes(), before_bytes)

    def test_a_swap_changes_both_teams_and_their_minutes(self):
        before_bytes = self.path.read_bytes()
        result = trade_team_impact_payload(self.canonical, self.path, {
            "teams": ["GSW", "BOS"],
            "moves": [self.move("BOS", self.mine), self.move("GSW", self.theirs)]})
        self.assertEqual(result["moved_player_ids"], sorted([self.mine["id"], self.theirs["id"]]))
        self.assertEqual([t["abbrev"] for t in result["teams"]], ["GSW", "BOS"])
        for team in result["teams"]:
            self.assertNotEqual(team["before"]["metrics"]["overall"], team["after"]["metrics"]["overall"], team["abbrev"])
            totals = [row["after"] for row in team["minutes"] if row["after"] is not None]
            self.assertEqual(totals, sorted(totals, reverse=True), "rows run from most to fewest minutes after the trade")
        gsw = result["teams"][0]
        incoming = next(row for row in gsw["minutes"] if row["player_id"] == self.theirs["id"])
        self.assertIsNone(incoming["before"])
        self.assertIsNotNone(incoming["after"])
        outgoing = next((row for row in gsw["minutes"] if row["player_id"] == self.mine["id"]), None)
        self.assertTrue(outgoing is None or not outgoing["after"])
        self.assertEqual(self.path.read_bytes(), before_bytes, "display only: nothing is saved")

    def test_with_the_gms_own_minutes_a_newcomer_gets_what_the_next_game_day_gives_him(self):
        # PASS 6: the "Who plays" table seats an arriving starter the way the game will (arrivals_view), the same
        # minutes the fit map shows for him, not the coach's fill around a plan that has no line for him.
        from nba_gm_data.app_actions import _fit_projection
        from nba_gm_data.save import team_rotation_projection
        league = canonical_with_save(self.canonical, load_save(self.path))
        gsw = team_rotation_projection(league, load_save(self.path), "team_gsw", integer=True)
        bos = team_rotation_projection(league, load_save(self.path), "team_bos", integer=True)
        star_out = max(gsw, key=gsw.get)
        star_in = max(bos, key=bos.get)
        path = self.with_save(rotation_overrides={"team_gsw": dict(gsw)})
        result = trade_team_impact_payload(self.canonical, path, {
            "teams": ["GSW", "BOS"],
            "moves": [{"to_team": "BOS", "player_ids": [star_out]}, {"to_team": "GSW", "player_ids": [star_in]}]})
        rows = {row["player_id"]: row for row in result["teams"][0]["minutes"]}
        save = load_save(path)
        expected = _fit_projection(canonical_with_save(self.canonical, save), save, "team_gsw", [star_out], [star_in])
        self.assertGreater(rows[star_in]["after"], 20, "an arriving starter plays a starter's minutes")
        self.assertAlmostEqual(rows[star_in]["after"], expected["minutes"][star_in], delta=1.0)

    def test_teams_come_from_the_moves_and_unknown_players_are_ignored(self):
        result = trade_team_impact_payload(self.canonical, self.path, {
            "moves": [{"to_team": "BOS", "player_ids": [self.mine["id"], "no-such-player"]}]})
        self.assertEqual(result["moved_player_ids"], [self.mine["id"]])
        self.assertEqual({t["abbrev"] for t in result["teams"]}, {"BOS", "GSW"})
        # A player already on the destination team does not move.
        again = trade_team_impact_payload(self.canonical, self.path, {"moves": [self.move("GSW", self.mine)]})
        self.assertEqual(again["moved_player_ids"], [])


class PlayerOutlookTests(DisplayPayloadTests):
    def test_a_rostered_player_gets_this_season_and_five_more(self):
        result = player_outlook_payload(self.canonical, self.path, self.mine["id"])
        self.assertEqual((result["player_id"], result["start_season"]), (self.mine["id"], 2026))
        rows = result["projection"]
        self.assertEqual([row["season"] for row in rows], [f"{y}-{str(y + 1)[2:]}" for y in range(2026, 2032)])
        ages = [row["age"] for row in rows]
        self.assertEqual(ages, list(range(ages[0], ages[0] + 6)), "he ages a year each season")
        for row in rows:
            self.assertLessEqual(row["low"], row["overall"] + 1e-9)
            self.assertGreaterEqual(row["high"], row["overall"] - 1e-9)
        self.assertEqual(rows[0]["low"], rows[0]["high"], "this season is known: no range")

    def test_an_unknown_or_retired_player_has_no_projection(self):
        self.assertEqual(player_outlook_payload(self.canonical, self.path, "no-such-player"),
                         {"player_id": "no-such-player", "start_season": 2026, "projection": []})
        retired = deepcopy(self.save)
        retired["retired_player_ids"] = [self.mine["id"]]
        path = Path(self.tmp.name) / "retired.json"
        write_save(path, retired)
        self.assertEqual(player_outlook_payload(self.canonical, path, self.mine["id"])["projection"], [])

    def test_a_free_agent_is_projected_too_with_a_league_average_staff(self):
        # User notes, 2026-12-09: "There needs to be the projection here even in the offseason."
        free = deepcopy(self.save)
        free.setdefault("roster_overrides", {})[self.mine["id"]] = None
        path = Path(self.tmp.name) / "free.json"
        write_save(path, free)
        rows = player_outlook_payload(self.canonical, path, self.mine["id"])["projection"]
        self.assertEqual(len(rows), 6)
        self.assertEqual(rows[0]["low"], rows[0]["high"])

    def test_it_writes_nothing(self):
        before = self.path.read_bytes()
        player_outlook_payload(self.canonical, self.path, self.theirs["id"])
        self.assertEqual(self.path.read_bytes(), before)

    def test_the_depth_chart_and_lists_read_the_same_seasons_as_his_page(self):
        # UI notes, 2026-12-11: the depth chart's outlook (team_outlook) projected four seasons ahead and his page five,
        # so their peaks and ranges differed. One source now: the same rows, season for season.
        page = player_outlook_payload(self.canonical, self.path, self.mine["id"])["projection"]
        lists = team_outlook_payload(self.canonical, self.path, [self.mine["id"], self.theirs["id"]])["players"]
        self.assertEqual(lists[self.mine["id"]], page)
        self.assertEqual(len(lists[self.theirs["id"]]), 6)

    def test_the_outlook_is_made_once_a_quarter(self):
        # UI notes Dec 11: "The outlook is a long term view, it should only really be updated at most every 3 months."
        # It is made once a quarter and kept beside the save; every page reads that copy, and only Now (his overall
        # today) is live. The kept copy is never listed as a save.
        path = self.with_save()
        made = []
        real = extension_analysis.ability_projection

        def counted(active, player, *args):
            made.append(player["id"])
            return real(active, player, *args)

        def move_to(day):
            save = load_save(path)
            save["state"]["current_date"] = day
            write_save(path, save)

        year, month = int(self.today[:4]), int(self.today[5:7])
        first = 3 * ((month - 1) // 3) + 1
        with mock.patch.object(extension_analysis, "ability_projection", counted):
            kept = team_outlook_payload(self.canonical, path, [self.mine["id"]])["players"][self.mine["id"]]
            self.assertEqual(player_outlook_payload(self.canonical, path, self.mine["id"])["projection"], kept)
            move_to(f"{year}-{first + 2:02d}-15")
            self.assertEqual(team_outlook_payload(self.canonical, path, [self.mine["id"]])["players"][self.mine["id"]], kept)
            self.assertEqual(made, [self.mine["id"]], "made once this quarter")
            next_year, next_first = (year + 1, 1) if first == 10 else (year, first + 3)
            move_to(f"{next_year}-{next_first:02d}-01")
            team_outlook_payload(self.canonical, path, [self.mine["id"]])
            self.assertEqual(made, [self.mine["id"]] * 2, "made again the next quarter")
        league = canonical_with_save(self.canonical, load_save(path))
        self.assertEqual(kept[0]["overall"], player_display_attribute_summary(league, self.mine["id"])["overall"])
        self.assertTrue(outlook_store_path(path).exists())
        self.assertFalse(outlook_store_path(path).name.endswith(".json"))

    def test_the_depth_charts_injury_risk_is_his_cards_body_map(self):
        # UI notes, 2026-12-11 ("There should be a checkbox for injury risk"): the depth chart's Injury risk box reads
        # the body map his card shows (the injury model the sim uses), and the request writes nothing.
        before = self.path.read_bytes()
        rows = team_injury_risk_payload(self.canonical, self.path, [self.mine["id"], "no-such-player"])["players"]
        self.assertEqual(self.path.read_bytes(), before)
        self.assertNotIn("no-such-player", rows)
        league = canonical_with_save(self.canonical, load_save(self.path))
        player = next(p for p in league["players"] if p["id"] == self.mine["id"])
        body = injury_body_map(league, player, None)
        row = rows[self.mine["id"]]
        self.assertEqual(row["games"], body["expected_games_total"])
        self.assertEqual(row["typical"], body["typical_games_total"])
        top = max(body["parts"], key=lambda part: part["expected_games"])
        self.assertEqual((row["part"], row["part_relative"]), (top["label"], top["relative"]))

    def test_a_free_agents_card_says_he_is_one(self):
        # UI notes, 2026-12-11: a free agent's header read "Contract $45.4M × 1", the deal that ended. The card says
        # whether he is a free agent; a player on a team is not.
        league = canonical_with_save(self.canonical, load_save(self.path))
        free = next((p for p in league["players"] if not p.get("team_id") and not p.get("_inactive_player")), None)
        self.assertFalse(player_card_payload(self.canonical, self.path, self.mine["id"])["free_agent"])
        if free is not None:
            self.assertTrue(player_card_payload(self.canonical, self.path, free["id"])["free_agent"])

    def test_a_peak_range_always_brackets_the_peak(self):
        # Floor and Ceiling are the best season of the range's low and high sides (tradeOutlookSummary); each season's
        # range holds its middle line and this season has none, so Now <= Floor <= Peak <= Ceiling for anyone.
        rows = player_outlook_payload(self.canonical, self.path, self.theirs["id"])["projection"]
        floor, peak, ceiling = (max(row[key] for row in rows) for key in ("low", "overall", "high"))
        self.assertLessEqual(rows[0]["overall"], floor)
        self.assertLessEqual(floor, peak)
        self.assertLessEqual(peak, ceiling)


class TwoWayCandidateTests(DisplayPayloadTests):
    def test_a_candidate_shows_the_overall_his_card_shows(self):
        # UI notes, 2026-12-11: the depth chart's two-way free agents showed the engine's internal rating (57 for a
        # player whose card read 76). They carry the card's overall and ratings, and the season numbers the boxes read.
        save = ensure_league_save_defaults(load_save(self.path), self.canonical)
        active = canonical_with_save(self.canonical, save)
        season = str(save["meta"]["season"])
        rows = two_way_candidates_view(active, save, "team_gsw", season, self.today, 1)
        self.assertTrue(rows)
        for row in rows:
            shown = player_display_attribute_summary(active, row["player_id"])
            self.assertEqual(row["overall"], round(float(shown["overall"]), 1))
            self.assertEqual(row["display_ratings"]["overall"], shown["overall"])
            self.assertIn("games", row)


class HomeStorylinesTests(DisplayPayloadTests):
    def day(self, back):
        from datetime import date, timedelta
        return (date.fromisoformat(self.today) - timedelta(days=back)).isoformat()

    def test_a_quiet_save_has_nothing_to_tell(self):
        result = home_storylines_payload(self.canonical, self.path)
        # PASS12: the payload also carries the owner's January talk, None when there is none.
        self.assertEqual(result, {"date": self.today, "owner_talk": None, "talks": [], "shopped": [], "streaks": [],
                                  "injuries": [], "hot_seats": [], "gm_changes": [], "gm_hot_seats": [], "rivalries": []})

    def test_general_managers_fired_lately_and_under_pressure_are_stories(self):
        other = next(team["id"] for team in self.canonical["teams"] if team["id"] != self.mine["team_id"])
        abbrev = next(team["abbrev"] for team in self.canonical["teams"] if team["id"] == other)
        managers = {"people": {"gm_old": {"name": "Old Boss"}, "gm_new": {"name": "New Boss"}, "gm_mine": {"name": "Me"}},
                    "changes": [{"team_id": other, "person_id": "gm_old", "name": "Old Boss", "how": "fired", "reason": "three losing seasons",
                                 "date": self.day(10), "hired": "gm_new"},
                                {"team_id": other, "person_id": "gm_x", "name": "Long Ago", "how": "fired", "date": self.day(90)},
                                {"team_id": self.mine["team_id"], "person_id": "gm_mine", "name": "Me", "how": "fired", "date": self.day(5)}],
                    "hot_seats": {other: {"person_id": "gm_new", "since": self.day(3), "gap": -6.5},
                                  self.mine["team_id"]: {"person_id": "gm_mine", "since": self.day(3), "gap": -9.0}}}
        result = home_storylines_payload(self.canonical, self.with_save(general_managers=managers))
        self.assertEqual(result["gm_changes"], [{"team": abbrev, "name": "Old Boss", "how": "fired", "reason": "three losing seasons",
                                                 "date": self.day(10), "hired_name": "New Boss"}],
                         "the last two months, and never your own team")
        self.assertEqual(result["gm_hot_seats"], [{"team": abbrev, "name": "New Boss", "since": self.day(3), "wins_vs_expected": -6.5}])

    def test_talks_and_shopped_players_leave_out_your_own_and_old_ones(self):
        market = {
            "negotiations": {
                "ai": {"key": "ai", "buyer_id": "team_bos", "seller_id": "team_nyk", "player_id": self.theirs["id"],
                       "opened": self.day(5), "last_date": self.day(1), "status": "open",
                       "rounds": [{"date": self.day(2), "offer": {"team_bos": ["Pick 1"]}, "final_by": ["team_bos"]}]},
                "mine": {"key": "mine", "buyer_id": "team_bos", "seller_id": "team_gsw", "player_id": self.mine["id"],
                         "opened": self.day(5), "last_date": self.day(1), "status": "open", "rounds": []},
                "old": {"key": "old", "buyer_id": "team_bos", "seller_id": "team_nyk", "player_id": self.theirs["id"],
                        "opened": self.day(60), "last_date": self.day(45), "status": "closed", "rounds": []}},
            "shopping": {
                "s1": {"seller_id": "team_nyk", "player_id": self.theirs["id"], "started": self.day(3),
                       "last_date": self.day(1), "status": "shopping", "interested": ["team_bos", "team_gsw"],
                       "bids": [{"date": self.day(1), "leader": "team_bos", "bidders": ["team_bos"],
                                 "offer": {"team_bos": ["Pick 2"]}}]},
                "s2": {"seller_id": "team_gsw", "player_id": self.mine["id"], "started": self.day(3),
                       "last_date": self.day(1), "status": "shopping"}}}
        result = home_storylines_payload(self.canonical, self.with_save(trade_market=market))
        (talk,) = result["talks"]
        self.assertEqual((talk["buyer"], talk["seller"], talk["status"]), ("BOS", "NYK", "open"))
        self.assertEqual(talk["player"]["player_id"], self.theirs["id"])
        self.assertEqual(talk["player"]["name"], self.theirs["name"])
        self.assertEqual(talk["rounds"], [{"date": self.day(2), "offer": {"BOS": ["Pick 1"]}, "final_by": ["BOS"]}])
        (shopped,) = result["shopped"]
        self.assertEqual((shopped["seller"], shopped["interested"]), ("NYK", ["BOS", "GSW"]))
        self.assertEqual(shopped["bids"][0]["leader"], "BOS")
        self.assertEqual(shopped["bids"][0]["offer"], {"BOS": ["Pick 2"]})

    def test_live_streaks_and_a_just_ended_long_run(self):
        def logs(team, results, opponent="team_nyk"):
            return [{"team_id": team, "result": result, "date": self.day(len(results) - index), "opponent_team_id": opponent}
                    for index, result in enumerate(results)]
        game_logs = [*logs("team_bos", "WWWWWW"),                   # a live six-game run
                     *logs("team_nyk", "LLLL"),                      # four is not a streak
                     *logs("team_den", "WWWWWWWWL", "team_lal")]    # eight wins, then a loss yesterday
        result = home_storylines_payload(self.canonical, self.with_save(team_game_logs=game_logs))
        by_team = {row["team"]: row for row in result["streaks"]}
        self.assertEqual(set(by_team), {"BOS", "DEN"})
        self.assertEqual((by_team["BOS"]["result"], by_team["BOS"]["length"]), ("W", 6))
        self.assertNotIn("ended", by_team["BOS"])
        self.assertEqual((by_team["DEN"]["result"], by_team["DEN"]["length"], by_team["DEN"]["ended_by"]), ("W", 8, "LAL"))
        self.assertEqual(by_team["DEN"]["ended"], self.day(1))

    def test_a_season_that_is_over_has_no_live_streaks(self):
        old = [{"team_id": "team_bos", "result": "W", "date": self.day(30 + i), "opponent_team_id": "team_nyk"} for i in range(8)]
        result = home_storylines_payload(self.canonical, self.with_save(team_game_logs=old))
        self.assertEqual(result["streaks"], [])

    def test_key_injuries_are_regulars_out_a_while(self):
        def event(player, minutes, games, back):
            return {"player_id": player["id"], "start_date": self.day(3), "return_date": back,
                    "player_minutes_projection": minutes, "expected_games_missed": games, "diagnosis": "sprain"}
        events = [event(self.theirs, 30.0, 12, self.day(-20)),   # a regular, out for weeks: counts
                  event(self.mine, 12.0, 12, self.day(-20)),     # not a regular
                  event(self.mine, 30.0, 3, self.day(-2))]       # a short injury
        result = home_storylines_payload(self.canonical, self.with_save(injury_events=events))
        (injury,) = result["injuries"]
        self.assertEqual(injury["player"]["player_id"], self.theirs["id"])
        self.assertFalse(injury["returned"])
        self.assertEqual((injury["expected_games_missed"], injury["diagnosis"]), (12, "sprain"))
        back = home_storylines_payload(self.canonical, self.with_save(injury_events=[event(self.theirs, 30.0, 12, self.day(1))]))
        self.assertTrue(back["injuries"][0]["returned"], "just back from a long injury still shows")


if __name__ == "__main__":
    unittest.main()
