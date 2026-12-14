"""The draft lottery is a mandatory event on its real May date (LOTTERY-EVENT, 2026-12-01).

A sim started from the game's own buttons (the "interactive" flag) stops on the lottery day, during the playoffs,
whichever button was used; nothing is simulated again until the person playing has opened the lottery (watched the
reveal or skipped to the result); then the playoffs carry on with the same games as a sim that never stopped.
Scripted runs never stop for it."""
from contextlib import ExitStack
from copy import deepcopy
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from nba_gm_data import app_actions as aa, save as sv
from nba_gm_data.offseason_calendar import lottery_date
from nba_gm_data.player_people import stop_for_requests, stop_for_requests_reset

LOTTERY_DAY = lottery_date(2027).isoformat()   # Sunday, May 9, 2027


class LotteryDateTests(unittest.TestCase):
    def test_the_game_uses_the_real_lottery_sunday(self):
        # Real lotteries: May 12, 2024; May 12, 2025 (a Monday); May 10, 2026. The game's rule: the Sunday May 8-14.
        self.assertEqual(lottery_date(2026).isoformat(), "2026-05-10")
        self.assertEqual(lottery_date(2024).isoformat(), "2024-05-12")
        self.assertEqual(LOTTERY_DAY, "2027-05-09")


class LotteryEventSimTests(unittest.TestCase):
    """The postseason calendar with stand-in games and lifecycle (as tests/test_postseason_calendar.py)."""

    def setUp(self):
        self.canonical = {"teams": [
            {"id": f"{conf}{i}", "abbrev": f"{conf[0]}{i}", "conference": conf}
            for conf in ("East", "West") for i in range(1, 11)
        ], "players": []}
        self.start = {"meta": {"season": "2026-27", "seed": 17, "user_team_id": "East9"},
                      "state": {"current_date": "2027-04-13", "phase": "play_in"},
                      "postseason_entry_confirmed": "2027-04-13",
                      "schedule_state": {"simulated_game_ids": []},
                      "team_records": {t["id"]: {"team_id": t["id"], "wins": 60 - i, "losses": 22 + i}
                                       for i, t in enumerate(self.canonical["teams"])}}
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.stack.enter_context(patch.object(sv, "advance_lifecycle_to", side_effect=self.lifecycle))
        self.stack.enter_context(patch.object(sv, "simulate_playoff_game", side_effect=self.game))
        self.stack.enter_context(patch.object(sv, "run_draft_lottery_state", side_effect=self.draw))
        self.draws: list[str] = []
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "fixture.json"
        self.path.write_text("{}")
        self.stored = deepcopy(self.start)

        def write(path, save):
            self.stored = deepcopy(save)

        def load(*args):
            return deepcopy(self.stored)

        def snapshot(*args, **kwargs):
            return {"home": {"save": deepcopy(self.stored["state"])}}

        for target, name, effect in ((aa, "normalized_read_save", load), (aa, "load_save", load), (sv, "load_save", load),
                                     (sv, "ensure_league_save_defaults", lambda s, c: s),
                                     (aa, "ensure_league_save_defaults", lambda s, c: s),
                                     (sv, "write_save", write), (aa, "write_save", write),
                                     (aa, "dashboard_snapshot_payload", snapshot),
                                     # The check after a sim reads the save through Home's read (SAVE-WAIT).
                                     (aa, "dashboard_read_context", lambda *args: {"save": load()})):
            self.stack.enter_context(patch.object(target, name, side_effect=effect))

    def lifecycle(self, canonical, save, target, seed, root=None, **kwargs):
        cursor = save.setdefault("lifecycle_state", {}).get("through_date", save["state"]["current_date"])
        self.assertGreaterEqual(target, cursor)
        save["lifecycle_state"]["through_date"] = target
        sv.set_save_date_phase(save, target)
        if target[5:7] in {"05", "06"}:
            sv.maybe_run_spring_lottery(canonical, save, target)   # the real daily pass draws it on its date
        return {"active": canonical, "development_events": []}

    def draw(self, canonical, save, year, seed, date_value=None):
        self.draws.append(str(date_value))
        order = {"draft_order": [], "seed": seed}
        save.setdefault("draft_orders", {})[str(year)] = order
        return order

    def game(self, canonical, save, root, away, home, day, seed, key):
        self.lifecycle(canonical, save, day, seed, root)
        fixture = sv.playoff_game_fixture(canonical, away, home, day, key)
        result = {"game_id": fixture["externalGameId"], "away_team_id": away, "home_team_id": home,
                  "away_score": 100 + len(key) % 7, "home_score": 104,
                  "player_lines": [{"player_id": f"p-{team}", "team_id": team, "minutes": 32,
                                    "points": 20, "rebounds": 6, "assists": 4, "turnovers": 2}
                                   for team in (away, home)]}
        sv.record_playoff_game_result(save, fixture, result)
        return result

    def advance(self, interactive=True, **payload):
        token = stop_for_requests(interactive)
        try:
            return aa.advance_action(Path("."), self.canonical, self.path, payload)
        finally:
            stop_for_requests_reset(token)

    def games(self):
        return [(g["externalGameId"], g["gameDate"]) for g in self.stored["playoff_state"]["games"]]

    def open_lottery(self):
        sv.mark_lottery_event_seen(self.stored, "2027", "East9")

    def scripted_playoffs(self):
        saved = deepcopy(self.stored)
        self.stored = deepcopy(self.start)
        self.advance(interactive=False, postseason_sim="all")
        while self.stored["playoff_state"].get("status") != "completed":
            self.advance(interactive=False, postseason_sim="all")
        finished, self.stored = self.stored, saved
        return finished

    def test_sim_to_the_end_of_the_playoffs_stops_on_the_lottery_day_and_is_held_there(self):
        stop = self.advance(postseason_sim="all")
        self.assertEqual(stop["status"], "draft_lottery")
        self.assertEqual(stop["lottery_checkpoint"]["year"], "2027")
        self.assertEqual(stop["lottery_checkpoint"]["date"], LOTTERY_DAY)
        self.assertEqual(self.stored["state"]["current_date"], LOTTERY_DAY)
        self.assertEqual(self.draws, [LOTTERY_DAY])
        self.assertTrue(all(day <= LOTTERY_DAY for _, day in self.games()))
        self.assertNotEqual(self.stored["playoff_state"]["status"], "completed")
        played = self.games()
        for mode in ({"postseason_sim": "game"}, {"postseason_sim": "series"}, {"days": 7}, {"next_event": True}):
            with self.subTest(mode=mode):
                held = self.advance(**mode)
                self.assertEqual(held["status"], "draft_lottery")
                self.assertEqual(held["result"]["games_simulated"], 0)
                self.assertEqual(self.games(), played)
                self.assertEqual(self.stored["state"]["current_date"], LOTTERY_DAY)

    def test_after_the_lottery_the_playoffs_carry_on_with_the_same_games(self):
        self.advance(postseason_sim="all")
        self.open_lottery()
        self.assertIsNone(sv.lottery_event_pending(self.stored))
        resumed = self.advance(postseason_sim="all")
        while self.stored["playoff_state"].get("status") != "completed":
            resumed = self.advance(postseason_sim="all")
        self.assertNotEqual(resumed["status"], "draft_lottery")
        interactive = deepcopy(self.stored)
        scripted = self.scripted_playoffs()
        self.assertEqual(interactive["playoff_state"]["games"], scripted["playoff_state"]["games"])
        self.assertEqual(interactive["playoff_state"]["champion_team_id"], scripted["playoff_state"]["champion_team_id"])
        self.assertEqual(interactive["draft_orders"], scripted["draft_orders"])
        self.assertEqual(self.draws, [LOTTERY_DAY, LOTTERY_DAY])

    def test_day_week_and_month_sims_end_on_the_lottery_day(self):
        self.advance(postseason_sim="series")            # play-in
        self.advance(postseason_sim="series")            # first round
        before = self.stored["state"]["current_date"]
        self.assertLess(before, LOTTERY_DAY)
        stop = self.advance(days=31, checkpoint_days=31)
        self.assertEqual(stop["status"], "draft_lottery")
        self.assertEqual(self.stored["state"]["current_date"], LOTTERY_DAY)
        self.assertEqual(stop["lottery_checkpoint"]["requested_to_date"], aa.add_days(before, 31))
        self.assertTrue(all(day <= LOTTERY_DAY for _, day in self.games()))

    def test_one_game_at_a_time_stops_on_the_lottery_day(self):
        statuses = []
        for _ in range(60):
            statuses.append(self.advance(postseason_sim="game")["status"])
            if statuses[-1] == "draft_lottery":
                break
        self.assertEqual(statuses[-1], "draft_lottery")
        self.assertEqual(self.stored["state"]["current_date"], LOTTERY_DAY)

    def test_scripted_runs_never_stop_for_it(self):
        finished = self.scripted_playoffs()
        self.assertEqual(finished["playoff_state"]["status"], "completed")
        self.assertIn("2027", finished["draft_orders"])
        self.assertEqual(finished["draft_lottery_events"]["2027"]["date"], LOTTERY_DAY)

    def test_who_never_waits(self):
        self.stored["draft_orders"] = {"2027": {"draft_order": []}}
        self.stored["draft_lottery_events"] = {"2027": {"date": LOTTERY_DAY}}
        self.stored["state"]["current_date"] = "2027-05-20"
        self.assertEqual(sv.lottery_event_pending(self.stored), {"year": "2027", "date": LOTTERY_DAY})
        for change in ({"multiplayer_state": {"revision": 1}}, {"meta": {**self.stored["meta"], "out_of_work": True}},
                       {"draft_state": {"year": "2027", "status": "in_progress"}}):
            with self.subTest(change=sorted(change)):
                self.assertIsNone(sv.lottery_event_pending({**self.stored, **change}))
        # A save that starts after the lottery date (a new career in the summer) has an order but no event.
        summer = {**self.stored, "draft_lottery_events": {}}
        self.assertIsNone(sv.lottery_event_pending(summer))
        token = stop_for_requests(True)
        try:
            self.assertIsNone(sv.lottery_pause_date(summer, "2027-06-20", "2027-07-20"))
        finally:
            stop_for_requests_reset(token)


if __name__ == "__main__":
    unittest.main()
