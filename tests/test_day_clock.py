"""REAL-TIME-CLOCK: a day's games are played at their tip-off, and the day can still be finished by an ordinary sim."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from nba_gm_data import day_clock, save as engine
from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.resource_paths import game_resource_root

ROOT = Path(game_resource_root())


class DayClockTests(unittest.TestCase):
    def test_tip_off_follows_the_home_arena(self):
        monday, sunday = {"gameDate": "2026-11-02"}, {"gameDate": "2026-11-01"}
        self.assertEqual([day_clock.tip_off(monday, t) // 60 for t in ("BOS", "MIL", "LAL")], [19, 20, 22])
        self.assertLess(day_clock.tip_off(sunday, "BOS"), day_clock.tip_off(monday, "BOS"))

    def test_games_play_at_tip_off_and_the_day_still_finishes(self):
        canonical = load_app_canonical(ROOT)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "clock.json"
            saved = engine.create_league_save(ROOT, canonical, "GSW", path, seed=17)
            self.assertFalse(engine.ensure_game_settings(saved)["real_time_clock"])   # off by default (user, 2026-12-08)
            saved["game_settings"]["real_time_clock"] = True
            engine.set_save_date_phase(saved, "2026-11-03")
            saved["lifecycle_state"] = {"through_date": "2026-11-03", "health_game_ids": []}
            engine.write_save(path, saved)

            def act(name, **payload):
                return dispatch_app_action(name, {"save_path": str(path), **payload}, root=ROOT,
                                           save_dir=Path(directory), canonical=canonical)

            clock = act("home")["day_clock"]
            self.assertEqual(clock["date"], "2026-11-04")
            times = sorted({game["tip_off"] for game in clock["games"]})
            self.assertTrue(1 < len(times) <= 3)
            first = act("advance_save", days=1, tipoff_through=times[0], seed=7)
            due = sum(game["tip_off"] == times[0] for game in clock["games"])
            self.assertEqual(first["result"]["games_simulated"], due)
            self.assertEqual(first["home"]["save"]["current_date"], "2026-11-03")
            self.assertEqual(sum(game["played"] for game in first["home"]["day_clock"]["games"]), due)
            again = act("advance_save", days=1, tipoff_through=times[0], seed=7)
            self.assertEqual(again["result"]["games_simulated"], 0)
            # A star who has played is traded to a team that plays later tonight: he sits that one out.
            early = next(game for game in clock["games"] if game["tip_off"] == times[0])
            late = next(game for game in clock["games"] if game["tip_off"] == times[-1])
            new_team = next(late[side] for side in ("home_team_id", "away_team_id") if late[side] != "team_gsw")
            saved = engine.load_save(path)
            star = max((row for row in saved["player_season_stats"].values() if row["team_id"] == early["home_team_id"]),
                       key=lambda row: row["minutes"])["player_id"]
            saved["roster_overrides"][star] = new_team
            engine.write_save(path, saved)
            # A game already played tonight is no longer the team's next one.
            upcoming = engine.next_team_games(ROOT, canonical, saved, early["home_team_id"])
            self.assertGreater(upcoming[0]["date"], clock["date"])
            rest = act("advance_save", days=1, seed=7)   # any ordinary sim button finishes the day
            self.assertEqual(rest["home"]["save"]["current_date"], "2026-11-04")
            self.assertEqual(rest["result"]["games_simulated"], len(clock["games"]) - due)
            saved = engine.load_save(path)
            self.assertEqual(saved["player_season_stats"][star]["games"], 1)
            self.assertEqual(saved["roster_overrides"][star], new_team)
            record = saved["team_records"]
            self.assertEqual(sum(r["wins"] + r["losses"] for r in record.values()), 2 * len(clock["games"]))


class TradeBeforeTipOffTests(unittest.TestCase):
    """Round 5: a player acquired in the afternoon plays that night, for the minutes the GM's plan had for the one who left."""

    def test_arrival_gets_minutes_and_plays_while_the_player_sent_away_plays_for_his_new_team(self):
        canonical = load_app_canonical(ROOT)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "trade.json"
            saved = engine.create_league_save(ROOT, canonical, "GSW", path, seed=17)
            engine.set_save_date_phase(saved, "2026-11-03")
            saved["lifecycle_state"] = {"through_date": "2026-11-03", "health_game_ids": []}
            engine.write_save(path, saved)

            def act(name, **payload):
                return dispatch_app_action(name, {"save_path": str(path), **payload}, root=ROOT,
                                           save_dir=Path(directory), canonical=canonical)

            clock = act("home")["day_clock"]
            game = clock["games"][0]
            mine, other = game["home_team_id"], game["away_team_id"]
            saved = engine.load_save(path)
            saved["meta"]["user_team_id"] = mine
            active = engine.canonical_with_save(canonical, saved)
            roster = lambda team: [p for p in active["players"] if p.get("team_id") == team]
            plan = engine.team_rotation_projection(active, saved, mine, integer=True)
            saved.setdefault("rotation_overrides", {})[mine] = {pid: int(m) for pid, m in plan.items()}
            sent = max(roster(mine), key=lambda p: plan.get(p["id"], 0))
            star = max(roster(other), key=lambda p: plan.get(p["id"], 0) or float(p.get("minutes_projection") or 0))
            saved["roster_overrides"][sent["id"]] = other
            saved["roster_overrides"][star["id"]] = mine
            for team in (mine, other):
                saved.get("rotation_snapshots", {}).pop(team, None)
            engine.write_save(path, saved)
            act("advance_save", days=1, tipoff_through=game["tip_off"], seed=7)
            result = next(r for r in engine.load_save(path)["game_results"] if r["game_id"] == game["game_id"])
            lines = {line["player_id"]: line for line in result["player_lines"]}
            self.assertEqual(lines[star["id"]]["team_id"], mine)
            self.assertGreater(lines[star["id"]]["minutes"], 10)
            self.assertEqual(lines[sent["id"]]["team_id"], other)
            kept = engine.load_save(path)["rotation_overrides"][mine]
            self.assertNotIn(sent["id"], kept)
            self.assertGreater(kept[star["id"]], 10)
            self.assertLessEqual(sum(kept.values()), 240)

    def test_short_roster_after_sitters_still_plays_and_nobody_plays_twice(self):
        canonical = load_app_canonical(ROOT)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "short.json"
            saved = engine.create_league_save(ROOT, canonical, "GSW", path, seed=17)
            engine.set_save_date_phase(saved, "2026-11-03")
            saved["lifecycle_state"] = {"through_date": "2026-11-03", "health_game_ids": []}
            engine.write_save(path, saved)

            def act(name, **payload):
                return dispatch_app_action(name, {"save_path": str(path), **payload}, root=ROOT,
                                           save_dir=Path(directory), canonical=canonical)

            clock = act("home")["day_clock"]
            times = sorted({game["tip_off"] for game in clock["games"]})
            act("advance_save", days=1, tipoff_through=times[0], seed=7)
            others = [g for g in clock["games"] if "team_gsw" not in (g["home_team_id"], g["away_team_id"])]
            early = next(g for g in others if g["tip_off"] == times[0])
            late = next(g for g in others if g["tip_off"] == times[-1])
            saved = engine.load_save(path)
            played = {line["player_id"] for r in saved["game_results"] if r["game_id"] == early["game_id"] for line in r["player_lines"]}
            active = engine.canonical_with_save(canonical, saved)
            late_team = late["home_team_id"]
            busy = {t for g in clock["games"] for t in (g["home_team_id"], g["away_team_id"])}
            idle = next(t["id"] for t in canonical["teams"] if t["id"] not in busy)
            for p in active["players"]:
                if p.get("team_id") == late_team:
                    saved["roster_overrides"][p["id"]] = idle
                elif p["id"] in played and p.get("team_id") == early["home_team_id"]:
                    saved["roster_overrides"][p["id"]] = late_team
            for team in (late_team, early["home_team_id"]):
                saved.get("rotation_snapshots", {}).pop(team, None)
            engine.write_save(path, saved)
            act("advance_save", days=1, seed=7)
            saved = engine.load_save(path)
            today = [r for r in saved["game_results"] if r["game_id"] in {g["game_id"] for g in clock["games"]}]
            self.assertEqual(len(today), len(clock["games"]))
            seen = [line["player_id"] for r in today for line in r["player_lines"]]
            self.assertEqual(len(seen), len(set(seen)), "nobody plays twice in a day")


class RookieOptionStopTests(unittest.TestCase):
    """An undecided rookie option stops the calendar on its deadline, also when days pass one at a time."""

    def test_one_day_step_onto_the_deadline_stops(self):
        from unittest import mock
        from nba_gm_data.app_actions import rookie_option_stop
        row = {"player_id": "p", "name": "P", "salary": 1_000_000, "season": "2027-28"}
        with mock.patch("nba_gm_data.save.rookie_option_deadline_for", return_value="2026-10-30"), \
                mock.patch("nba_gm_data.offseason_decisions.user_pending_options", return_value=[row]):
            self.assertEqual(rookie_option_stop({}, {}, "2026-10-29", "2026-10-30")["date"], "2026-10-30")
            self.assertIsNone(rookie_option_stop({}, {}, "2026-10-30", "2026-10-31"))
            self.assertIsNone(rookie_option_stop({}, {}, "2026-10-28", "2026-10-29"))


if __name__ == "__main__":
    unittest.main()
