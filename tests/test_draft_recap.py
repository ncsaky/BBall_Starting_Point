from __future__ import annotations

from nba_gm_data.draft_recap import biggest_gap, views
from nba_gm_data.job_market import release_user_team, take_over_team
from nba_gm_data.save import (complete_offseason_and_rollover, ensure_draft_processed, load_save, note_draft_board,
                              record_draft_class, write_save)

from test_draft_night import HIDDEN, ROOT, TEAM, YEAR, DraftFixture


def keys(value):
    if isinstance(value, dict):
        for key, item in value.items():
            yield key
            yield from keys(item)
    elif isinstance(value, list):
        for item in value:
            yield from keys(item)


class DraftClassTests(DraftFixture):
    def finish(self):
        for _ in range(12):
            room = self.call("draft_sim_to_user")["room"]
            if room["state"]["status"] == "completed":
                return room
            board = [e for e in room["draft_board"]["entries"] if e.get("draft_status") != "drafted"]
            room = self.call("draft_apply_current", prospect_id=board[-1]["prospect"]["id"])["room"]
            if room["state"]["status"] == "completed":
                return room
        self.fail("the draft never finished")

    def test_no_class_before_the_last_pick_then_one_row_a_pick(self):
        first = self.call("draft_room")
        self.assertEqual(first["draft_classes"], [])
        shown = {e["prospect"]["name"]: e["scout_display"]["now"] for e in first["draft_board"]["entries"]}
        room = self.finish()
        item = room["draft_classes"][0]
        self.assertEqual(item["year"], YEAR)
        rookies = sorted(load_save(self.path)["incoming_rookies"], key=lambda r: r["overall_pick"])
        team = load_save(self.path)["meta"]["user_team_id"]
        mine = [r["overall_pick"] for r in rookies if r["team_id"] == team]
        self.assertEqual([row["pick"] for row in item["rows"]], mine)
        for row in item["rows"]:
            self.assertEqual([other["pick"] for other in row["next"]], list(range(row["pick"] + 1, min(row["pick"] + 6, 61))))
            self.assertIsInstance(row["league_rank"], int)
            self.assertIsInstance(row["scout_rank"], int)
            for one in [row, *row["next"]]:
                self.assertEqual(one["your_board"], shown[one["name"]])
            self.assertEqual(row["games"], 0)
        self.assertEqual(sorted(set(keys(room["draft_classes"])) & HIDDEN), [])

    def test_the_night_is_kept_once_and_read_back_a_season_later(self):
        self.finish()
        save = load_save(self.path)
        kept = save["draft_recaps"][YEAR]
        first = kept["rows"][0]
        save.setdefault("player_season_stats", {})[first["player_id"]] = {
            "games": 50, "points": 500, "rebounds": 200, "assists": 100, "team_abbrevs": [TEAM]}
        save["roster_overrides"][first["player_id"]] = "team_bos"
        write_save(self.path, save)
        room = self.call("draft_room")
        row = room["draft_classes"][0]["rows"][0]
        self.assertEqual((row["games"], row["ppg"], row["rpg"], row["apg"], row["where"]), (50, 10.0, 4.0, 2.0, "BOS"))
        self.assertEqual(load_save(self.path)["draft_recaps"][YEAR], kept)

    def test_the_line_names_the_widest_gap_either_way_and_judges_nothing(self):
        rows = [{"name": "A", "league_rank": 20, "scout_rank": 14}, {"name": "B", "league_rank": 5, "scout_rank": 19}]
        self.assertEqual(biggest_gap(rows), "Your scouts had B 14 places lower than the league.")
        self.assertEqual(biggest_gap(rows[:1]), "Your scouts had A 6 places higher than the league.")
        self.assertIsNone(biggest_gap([{"name": "C", "league_rank": 3, "scout_rank": 3}]))

    def test_the_leads_call_is_marked_on_the_board(self):
        room = self.call("draft_room")
        target = room["draft_board"]["entries"][-1]["prospect"]["id"]
        save = load_save(self.path)
        save["scout_calls"] = [{"team_id": save["meta"]["user_team_id"], "prospect_id": target, "draft_year": YEAR,
                                "lead_id": "x", "lead_name": "Terry Vance", "league_rank": 41,
                                "made_on": f"{YEAR}-02-01", "reason": "Their passing stands out."}]
        write_save(self.path, save)
        marked = {e["prospect"]["id"]: e["lead_call"] for e in self.call("draft_room")["draft_board"]["entries"]
                  if e.get("lead_call")}
        self.assertEqual(list(marked), [target])
        self.assertEqual(marked[target]["lead_name"], "Terry Vance")

    def test_a_pick_you_traded_for_says_what_it_cost(self):
        self.call("draft_sim_to_user")
        offers = self.call("draft_offers")["offers"]
        self.assertTrue(offers, "the fixture's pick draws a trade-down offer")
        offer = next(item for item in offers if item["moves_to"])   # one that still leaves you a pick tonight
        self.assertEqual(self.call("draft_accept_offer", offer_id=offer["id"])["status"], "accepted")
        room = self.finish()
        paid = [row["paid"] for row in room["draft_classes"][0]["rows"] if row["paid"]]
        self.assertTrue(paid)


class SkippedDraftTests(DraftFixture):
    def test_a_draft_you_did_not_watch_is_kept_too(self):
        save = load_save(self.path)
        team = save["meta"]["user_team_id"]
        note_draft_board(self.canonical, save, YEAR)
        ensure_draft_processed(self.canonical, save, YEAR, 7)
        record_draft_class(self.canonical, save, YEAR)
        mine = [row for row in save["incoming_rookies"] if row["team_id"] == team]
        self.assertTrue(mine)
        self.assertEqual(len((save.get("draft_recaps") or {}).get(YEAR, {}).get("rows") or []), len(mine))

class JobChangeTests(DraftFixture):
    def test_a_manager_between_jobs_rolls_the_season_over_with_nothing_kept(self):
        save = load_save(self.path)
        release_user_team(save, "fired")
        write_save(self.path, save)
        complete_offseason_and_rollover(ROOT, self.canonical, self.path)
        after = load_save(self.path)
        self.assertNotEqual(after["meta"]["season"], save["meta"]["season"])
        self.assertEqual(after.get("draft_recaps") or {}, {})

    def test_a_new_job_does_not_show_the_old_teams_class_as_its_own(self):
        DraftClassTests.finish(self)
        save = load_save(self.path)
        old = save["meta"]["user_team_id"]
        self.assertEqual(save["draft_recaps"][YEAR]["team_id"], old)
        release_user_team(save, "fired")
        take_over_team(self.canonical, save, "team_bos")
        self.assertEqual(views(self.canonical, save, "team_bos"), [])
        record_draft_class(self.canonical, save, YEAR)
        self.assertEqual(save["draft_recaps"][YEAR]["team_id"], old)

    def test_a_league_without_your_team_keeps_nothing_and_raises_nothing(self):
        save = load_save(self.path)
        save["meta"]["user_team_id"] = "nowhere"
        note_draft_board({"teams": [], "players": []}, save, "2031")
        self.assertEqual((save.get("draft_recaps") or {}), {})

