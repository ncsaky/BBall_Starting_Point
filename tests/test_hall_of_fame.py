"""HALL-OF-FAME: send-offs for retiring greats and the Hall of Fame (hall_of_fame.py, season_slides.py hooks)."""
from __future__ import annotations

import unittest

from nba_gm_data import hall_of_fame as hof
from nba_gm_data.season_slides import build_farewells, farewell_seasons, pending_slideshow, recap_hall_of_fame_slide

LEBRON = {"id": "player_lal-lebron-james", "name": "LeBron James", "espn_player_id": "1966", "position": "SF", "age": 41}


def season_row(games=70, minutes=2400, points=1800, rebounds=500, assists=450, steals=80, blocks=40, turnovers=200,
               fga=1300, fgm=650, fta=400, ftm=320, team="LAL"):
    return {"games": games, "minutes": minutes, "points": points, "rebounds": rebounds, "assists": assists,
            "steals": steals, "blocks": blocks, "turnovers": turnovers, "fga": fga, "fgm": fgm, "fta": fta, "ftm": ftm,
            "team_abbrev": team, "team_abbrevs": [team]}


def made_up(player_id, name):
    """A player with no real career (a draftee made by the game)."""
    return {"id": player_id, "name": name, "espn_player_id": f"none-{player_id}", "position": "PG", "age": 37}


def fake_save(seasons: int, start: int = 2026) -> dict:
    """A save that has played ``seasons`` seasons, live season next."""
    history = [{"season": f"{start + i}-{str(start + i + 1)[-2:]}", "player_season_stats": {}, "awards": []} for i in range(seasons)]
    live = start + seasons
    return {"meta": {"season": f"{live}-{str(live + 1)[-2:]}"}, "season_history": history, "news_items": [],
            "state": {"phase": "re_signing", "current_date": f"{live + 1}-07-01"}}


def star_career(save, player_id, *, all_nba=0, mvp=0, titles=0, great=True):
    """Give a made-up player every season of ``save`` as a star (or a bench player), with awards and titles."""
    ledger = save.setdefault("franchise_ledger", {})
    for i, entry in enumerate(save["season_history"]):
        label = entry["season"]
        entry["player_season_stats"][player_id] = season_row() if great else season_row(minutes=900, points=300, rebounds=120, assists=60, fga=280, fgm=120, fta=60, ftm=45, turnovers=50)
        if i < all_nba:
            entry["awards"].append({"award": "ALL_NBA_1", "season": label, "player_id": player_id})
        if i < mvp:
            entry["awards"].append({"award": "MVP", "season": label, "player_id": player_id})
        row = ledger.setdefault(label, {"champion": "BOS", "teams": {}, "stars": []})
        row["teams"][player_id] = "LAL"
        if i < titles:
            row["champion"] = "LAL"


class SeasonValueTest(unittest.TestCase):
    def test_a_better_line_is_worth_more_and_bench_minutes_alone_are_worth_little(self):
        star = hof.season_value(season_row())
        bench = hof.season_value(season_row(minutes=900, points=300, rebounds=120, assists=60, fga=280, fgm=120, fta=60, ftm=45, turnovers=50))
        self.assertGreater(star, 8)
        self.assertLess(bench, 2)
        self.assertEqual(hof.season_value({}), 0.0)

    def test_a_real_great_is_a_first_ballot_lock_on_real_data(self):
        summary = hof.career_summary(LEBRON, {"meta": {"season": "2026-27"}}, seasons=[])
        self.assertGreaterEqual(summary["seasons"], 20)
        self.assertEqual(len(summary["awards"]["MVP"]), 4)        # 2008-09, 2009-10, 2011-12, 2012-13
        self.assertEqual(len(summary["titles"]), 4)
        self.assertGreaterEqual(summary["score"], hof.LOCK_SCORE)
        self.assertEqual(summary["best"]["season"][:2], "20")


class CareerSummaryTest(unittest.TestCase):
    def test_real_seasons_come_before_the_save_and_the_save_adds_its_own(self):
        save = fake_save(2)
        save["season_history"][0]["player_season_stats"][LEBRON["id"]] = season_row(team="GSW")
        save["season_history"][0]["awards"].append({"award": "ALL_NBA_2", "season": "2026-27", "player_id": LEBRON["id"]})
        save["franchise_ledger"] = {"2026-27": {"champion": "GSW", "teams": {LEBRON["id"]: "GSW"}, "stars": []}}
        before = hof.career_summary(LEBRON, {"meta": {"season": "2026-27"}}, seasons=[])
        after = hof.career_summary(LEBRON, save)
        self.assertEqual(after["seasons"], before["seasons"] + 1)
        self.assertEqual(after["last"], "2026-27")
        self.assertEqual(after["teams"][-1]["abbrev"], "GSW")
        self.assertIn("2026-27", after["awards"]["ALL_NBA_2"])
        self.assertIn("2026-27", after["titles"])
        # Real awards stop where the save begins: nothing after 2025-26 comes from the real-world file.
        self.assertTrue(all(season < "2026-27" for code, seasons in before["awards"].items() for season in seasons))

    def test_award_counts_group_all_nba_teams_and_put_the_biggest_first(self):
        counts = hof.award_counts({"ALL_NBA_1": ["a", "b"], "ALL_NBA_3": ["c"], "MVP": ["a"], "ROTY": ["x"]})
        self.assertEqual([row["code"] for row in counts], ["MVP", "ALL_NBA", "ROY"])
        self.assertEqual(counts[1]["count"], 3)


class SendOffTest(unittest.TestCase):
    def test_a_great_gets_a_send_off_and_a_news_item_once(self):
        save = fake_save(10)
        star_career(save, "player_gen-star", all_nba=6, mvp=1, titles=2)
        star_career(save, "player_gen-bench", great=False)
        players = {"player_gen-star": made_up("player_gen-star", "Made Star"), "player_gen-bench": made_up("player_gen-bench", "Bench Guy")}
        kept = hof.record_departures(save, players, list(players), "2035-36")
        self.assertEqual([row["player_id"] for row in kept], ["player_gen-star"])   # the bench career is not kept
        star = save["hall_of_fame"]["retirees"]["player_gen-star"]
        self.assertTrue(star["send_off"])
        self.assertEqual(star["left"], "2035-36")
        headlines = [item["headline"] for item in save["news_items"] if item["kind"] == "send_off"]
        self.assertEqual(headlines, ["Made Star retires after 10 seasons: 2 titles, MVP, 6 All-NBA teams."])
        hof.record_departures(save, players, list(players), "2035-36")
        self.assertEqual(len([item for item in save["news_items"] if item["kind"] == "send_off"]), 1)

    def test_farewells_open_once_in_the_offseason(self):
        save = fake_save(10)
        star_career(save, "player_gen-star", all_nba=6, mvp=1, titles=2)
        hof.record_departures(save, {"player_gen-star": made_up("player_gen-star", "Made Star")}, ["player_gen-star"], "2036-37")
        self.assertEqual(farewell_seasons(save), ["2036-37"])
        show = build_farewells(save, "2036-37")
        self.assertEqual([slide["key"] for slide in show["slides"]], ["send_off"])
        self.assertEqual(show["slides"][0]["title"], "Made Star")
        self.assertEqual(len(show["slides"][0]["season_values"]), 10)
        self.assertEqual(pending_slideshow(save), {"kind": "farewell", "season": "2036-37"})
        save.setdefault("season_slideshows", {}).setdefault("seen", {})["farewell:2036-37"] = "2037-07-01"
        self.assertIsNone(pending_slideshow(save))


class HallOfFameTest(unittest.TestCase):
    def remembered(self, rows):
        save = {"meta": {"season": "2035-36"}, "news_items": [], "hall_of_fame": {"retirees": {}, "classes": {}}}
        for player_id, score, last in rows:
            save["hall_of_fame"]["retirees"][player_id] = {"player_id": player_id, "name": player_id.title(), "score": score,
                                                          "last": last, "send_off": True, "left": last, "awards": {}, "titles": []}
        return save

    def test_wait_period_locks_bar_and_class_size(self):
        save = self.remembered([
            ("lock", 120, "2027-28"), ("lock2", 99, "2027-28"), ("good", 80, "2027-28"), ("fine", 60, "2027-28"),
            ("short", 50, "2027-28"), ("waiting", 150, "2028-29"),
        ])
        # Retired after 2027-28 (ends 2028): eligible from the summer of 2031 (three full seasons away).
        self.assertEqual(hof.choose_class(save, 2030), [])
        chosen = [row["player_id"] for row in hof.induct_class(save, 2031)]
        self.assertEqual(chosen, ["lock", "lock2", "good"])          # locks first, then the best above the bar, up to three
        self.assertEqual(save["hall_of_fame"]["retirees"]["good"]["ballot"], 1)
        news = [item["headline"] for item in save["news_items"] if item["kind"] == "hall_of_fame"]
        self.assertEqual(news, ["Hall of Fame class of 2031: Lock, Lock2 and Good."])
        # The same summer again changes nothing; the next summer takes the next in line, never one below the bar.
        self.assertEqual([row["player_id"] for row in hof.induct_class(save, 2031)], chosen)
        self.assertEqual([row["player_id"] for row in hof.induct_class(save, 2032)], ["waiting", "fine"])
        self.assertEqual(save["hall_of_fame"]["retirees"]["fine"]["ballot"], 2)
        self.assertEqual(hof.induct_class(save, 2033), [])
        self.assertEqual(save["hall_of_fame"]["classes"]["2033"], [])
        view = hof.hall_view(save)
        self.assertEqual([row["year"] for row in view["classes"]], [2032, 2031])
        self.assertEqual(view["members"], 5)
        self.assertEqual(view["waiting"], [])

    def test_every_lock_goes_in_even_past_the_class_target(self):
        save = self.remembered([(f"lock{i}", 100 + i, "2027-28") for i in range(5)])
        self.assertEqual(len(hof.induct_class(save, 2031)), 5)

    def test_the_recap_announces_the_class(self):
        save = self.remembered([("lock", 120, "2027-28")])
        hof.induct_class(save, 2031)
        slide = recap_hall_of_fame_slide({"save": save, "season": "2030-31"})
        self.assertEqual(slide["title"], "Hall of Fame class of 2031")
        self.assertEqual([row["player_id"] for row in slide["members"]], ["lock"])
        self.assertIsNone(recap_hall_of_fame_slide({"save": save, "season": "2031-32"}))

    def test_summer_remembers_then_inducts(self):
        save = fake_save(10)
        star_career(save, "player_gen-star", all_nba=10, mvp=3, titles=3)
        players = {"player_gen-star": made_up("player_gen-star", "Made Star")}
        result = hof.summer(save, players, ["player_gen-star"], "2035-36")
        self.assertEqual((result["send_offs"], result["inducted"]), (1, 0))
        self.assertGreaterEqual(save["hall_of_fame"]["retirees"]["player_gen-star"]["score"], hof.LOCK_SCORE)
        self.assertEqual([row["player_id"] for row in hof.induct_class(save, 2039)], ["player_gen-star"])

    def test_the_offseason_hook_remembers_retirees_and_unsigned_veterans_who_leave(self):
        from nba_gm_data.save import remember_careers
        save = fake_save(10)
        star_career(save, "player_gen-star", all_nba=6, mvp=1, titles=2)
        star_career(save, "player_gen-vet", all_nba=4, titles=1)
        players = {"player_gen-star": made_up("player_gen-star", "Made Star"), "player_gen-vet": made_up("player_gen-vet", "Old Vet")}
        remember_careers(save, players, "2035-36", "2036-37", ["player_gen-star"], None, left_ids=["player_gen-vet"])
        retirees = save["hall_of_fame"]["retirees"]
        self.assertEqual((retirees["player_gen-star"]["how"], retirees["player_gen-vet"]["how"]), ("retired", "left"))
        self.assertEqual(save["hall_of_fame"]["classes"], {"2036": []})
        self.assertTrue(all(item["date"] == "2036-07-01" for item in save["news_items"]))



class TitlesInSaveTest(unittest.TestCase):
    def test_titles_won_in_the_save_for_the_arena_banners(self):
        save = {"meta": {"season": "2029-30"}, "franchise_ledger": {"2026-27": {"champion": "WAS"}, "2027-28": {"champion": "BOS"}},
                "season_history": [{"season": "2028-29", "playoff_state": {"champion_team_id": "team_was"}}],
                "playoff_state": {"status": "completed", "champion_team_id": "team_was"}}
        self.assertEqual(hof.titles_won_in_save(save, "team_was"), ["2027", "2029", "2030"])
        self.assertEqual(hof.titles_won_in_save(save, "team_bos"), ["2028"])
        save["playoff_state"]["status"] = "in_progress"
        self.assertEqual(hof.titles_won_in_save(save, "team_was"), ["2027", "2029"])
        self.assertEqual(hof.titles_won_in_save(save, None), [])


if __name__ == "__main__":
    unittest.main()
