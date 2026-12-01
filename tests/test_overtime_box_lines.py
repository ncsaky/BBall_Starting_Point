"""Overtime points come with realistic misses (OVERTIME-BOX-LINES, 2026-12-01)."""
from collections import Counter
import random
import unittest

from nba_gm_data import sim

KEYS = ["points", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta"]


def tied_game(seed):
    """Two nine-man lines tied at the same score, with ordinary regulation shooting."""
    rng = random.Random(f"tied:{seed}")
    teams = []
    for side in ("home", "away"):
        lines = []
        for i, minutes in enumerate([38, 36, 34, 31, 28, 26, 22, 15, 10, 0]):
            two, three, free = (rng.randrange(7), rng.randrange(4), rng.randrange(6)) if minutes else (0, 0, 0)
            missed_two, missed_three = (rng.randrange(6), rng.randrange(4)) if minutes else (0, 0)
            lines.append({"player_id": f"{side}-{i}", "minutes": minutes, "points": 2 * two + 3 * three + free,
                          "fgm": two + three, "fga": two + three + missed_two + missed_three, "fg3m": three,
                          "fg3a": three + missed_three, "ftm": free, "fta": free + rng.randrange(3)})
        teams.append(lines)
    level = max(sum(line["points"] for line in lines) for lines in teams)
    for lines in teams:
        short = level - sum(line["points"] for line in lines)
        lines[0]["points"] += short
        lines[0]["ftm"] += short
        lines[0]["fta"] += short
    totals = [{**{key: sum(line[key] for line in lines) for key in KEYS}, "possessions": 99.0} for lines in teams]
    return teams[0], teams[1], totals[0], totals[1]


class OvertimeBoxLineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.added = Counter()
        cls.games = []
        for seed in range(500):
            home, away, home_team, away_team = tied_game(seed)
            before = [dict(line) for line in home + away]
            team_before = [dict(home_team), dict(away_team)]
            periods = sim.resolve_overtime_if_tied(home, away, home_team, away_team, random.Random(seed))
            cls.games.append((periods, before, home, away, team_before, home_team, away_team))
            for old, new in zip(before, home + away):
                cls.added.update({key: new[key] - old[key] for key in KEYS})
            cls.added["team_periods"] += 2 * periods

    def test_overtime_shooting_looks_like_ordinary_shooting(self):
        added = self.added
        self.assertTrue(.40 < added["fgm"] / added["fga"] < .50, added)
        self.assertTrue(.30 < added["fg3m"] / added["fg3a"] < .40, added)
        self.assertTrue(.70 < added["ftm"] / added["fta"] < .85, added)

    def test_overtime_volume_is_that_of_five_minutes(self):
        per_period = {key: self.added[key] / self.added["team_periods"] for key in KEYS}
        self.assertTrue(7.0 < per_period["fga"] < 9.5, per_period)
        self.assertTrue(2.0 < per_period["fg3a"] < 4.0, per_period)
        self.assertTrue(1.8 < per_period["fta"] < 3.8, per_period)

    def test_team_points_and_winners_are_the_ones_the_seed_always_gave(self):
        # The team totals still come from the same draws, in the same order, from the overtime stream alone.
        for seed, (periods, _, _, _, before, home_team, away_team) in enumerate(self.games):
            rng = random.Random(seed)
            home, away = before[0]["points"], before[1]["points"]
            count = 0
            while home == away and count < 4:
                home_extra = max(4, int(round(rng.gauss(10.2, 3.0))))
                away_extra = max(4, int(round(rng.gauss(10.0, 3.0))))
                if home_extra == away_extra:
                    if rng.random() >= 0.5:
                        home_extra += 1 + int(rng.random() * 3)
                    else:
                        away_extra += 1 + int(rng.random() * 3)
                home, away, count = home + home_extra, away + away_extra, count + 1
            self.assertEqual((periods, home_team["points"], away_team["points"]), (count, home, away), seed)

    def test_lines_stay_whole(self):
        for seed, (periods, before, home, away, _, home_team, away_team) in enumerate(self.games):
            for line in home + away:
                self.assertEqual(line["points"], 2 * line["fgm"] + line["fg3m"] + line["ftm"], seed)
                self.assertTrue(0 <= line["ftm"] <= line["fta"] and 0 <= line["fg3m"] <= line["fg3a"] <= line["fga"], seed)
                self.assertTrue(0 <= line["fgm"] - line["fg3m"] <= line["fga"] - line["fg3a"], seed)
            for lines, team in [(home, home_team), (away, away_team)]:
                for key in KEYS:
                    self.assertEqual(team[key], sum(line[key] for line in lines), (seed, key))
                self.assertAlmostEqual(sum(line["minutes"] for line in lines), 240 + 25 * periods, places=2)
                self.assertEqual(team["possessions"], 99.0 + 10.0 * periods)

    def test_players_out_of_the_game_get_nothing(self):
        for seed in range(100):
            home, away, home_team, away_team = tied_game(seed)
            out = {"home-0", "away-1"}
            before = {line["player_id"]: dict(line) for line in home + away}
            sim.resolve_overtime_if_tied(home, away, home_team, away_team, random.Random(seed), exclude_ids=out)
            for line in home + away:
                if line["player_id"] in out or line["player_id"].endswith("-9"):
                    self.assertEqual(line, before[line["player_id"]])

    def test_same_seed_gives_the_same_lines(self):
        first, second = tied_game(7), tied_game(7)
        sim.resolve_overtime_if_tied(*first, random.Random(11))
        sim.resolve_overtime_if_tied(*second, random.Random(11))
        self.assertEqual(first, second)


if __name__ == "__main__":
    unittest.main()
