"""PASS 15: a series line appears only when the numbers are there, only about the lower seed, and says facts."""
import unittest

from nba_gm_data import playoff_surprises as ps

NAMES = {"star": "Sam Star", "b": "Bo Bench", "c": "Cy Wing", "new": "Ned New"}
TEAMS = {"low": "Low City", "high": "High City"}


def line(points=10, minutes=30, **stats):
    return {"minutes": minutes, "points": points, **stats}


def day(i):
    return f"2026-{11 + i // 28 if i < 56 else 0:02d}-{i % 28 + 1:02d}" if i < 56 else f"2027-{(i - 56) // 28 + 1:02d}-{(i - 56) % 28 + 1:02d}"


def team(rows):
    """rows: [(won, {pid: line})]"""
    return [{"date": day(i), "won": won, "lines": lines} for i, (won, lines) in enumerate(rows)]


def rotation(extra=None, star=True, star_points=30):
    lines = {"b": line(12), "c": line(8), **(extra or {})}
    if star:
        lines["star"] = line(star_points)
    return lines


def season(with_wins=20, with_games=30, without_wins=8, without_games=20, high_wins=25):
    low = [(i < without_wins, rotation(star=False)) for i in range(without_games)]
    low += [(i < with_wins, rotation()) for i in range(with_games)]
    return ps.Season({"low": team(low), "high": team([(i < high_wins, {"x": line()}) for i in range(50)])})


def game(winner, **low):
    lines = rotation()
    lines.update(low)
    return {"winner": winner, "lines": {"low": {k: v for k, v in lines.items() if v}, "high": {"x": line()}}}


def said(stored, games=(), **kwargs):
    found = ps.series_line(stored, {"lower": "low", "higher": "high", "games": list(games)}, NAMES, TEAMS, **kwargs)
    return found and found["text"]


class ReturningStarTests(unittest.TestCase):
    def test_the_record_with_and_without_him(self):
        self.assertEqual("Low City went 20-10 with Sam Star, 8-12 without him.", said(season()))

    def played(self, pattern):
        """One game a letter: x he played, - he missed. The team wins two in three with him, one in three without."""
        low, counts = [], {True: 0, False: 0}
        for mark in pattern:
            on = mark == "x"
            counts[on] += 1
            low.append((counts[on] % 3 != 0 if on else counts[on] % 3 == 0, rotation(star=on)))
        return ps.Season({"low": team(low), "high": team([(i < 10, {"x": line()}) for i in range(50)])})

    def test_he_is_back_only_after_a_real_and_recent_absence(self):
        records = "Low City went 20-10 with Sam Star, 5-10 without him."
        back = records + " He is back."
        for pattern, words in (("-" * 15 + "x" * 30, records),                  # missed the start, then played thirty
                               ("x" * 22 + "-" * 15 + "x" * 8, back),            # out until eight games ago
                               ("x" * 10 + "-" * 15 + "x" * 20, records),        # back a while already
                               ("x" * 3 + ("-" * 5 + "x" * 9) * 3, records)):    # three short absences
            self.assertEqual(words, said(self.played(pattern)), pattern)
        ended_hurt = self.played("x" * 30 + "-" * 15)
        self.assertIsNone(said(ended_hurt))
        self.assertEqual(back, said(ended_hurt, [game("low")]))                  # returned in the series

    def test_a_player_traded_for_did_not_miss_the_games_before_he_came(self):
        stored = self.played("-" * 20 + "x" * 30)
        arrived = stored.teams["low"][20]["date"]
        self.assertIsNotNone(said(stored))
        self.assertIsNone(said(stored, trades={"star": arrived}))                # hurt for his old team: no game there
        stored = self.played("-" * 10 + "-" * 15 + "x" * 25)
        since = said(stored, trades={"star": stored.teams["low"][10]["date"]})
        self.assertIn("5-10 without him", since)                                 # only the games he missed for us

    def test_no_line_without_the_numbers(self):
        self.assertIsNone(said(season(without_games=14, without_wins=4)))           # missed fewer than fifteen
        self.assertIsNone(said(season(with_wins=16)))                               # not clearly better with him
        self.assertIsNone(said(season(high_wins=40)))                               # still not the opponent's equal
        self.assertIsNone(said(season(), out={"star"}))                             # hurt today
        self.assertIsNone(said(season(), [game("high", star=None)]))                # not playing the series

    def test_a_lead_is_surprise_enough(self):
        self.assertIsNotNone(said(season(high_wins=40), [game("low")]))


class BreakoutTests(unittest.TestCase):
    def even(self):
        return ps.Season({"low": team([(i % 2 == 0, rotation()) for i in range(40)]),
                          "high": team([(i < 30, {"x": line()}) for i in range(40)])})

    def test_three_games_far_above_his_season_while_leading(self):
        games = [game("low", b=line(27)), game("low", b=line(28)), game("high", b=line(26))]
        self.assertEqual("Bo Bench: 27 a game in this series, 12 in the season.", said(self.even(), games))
        self.assertIsNone(said(self.even(), games[:2]))                             # two games are too few
        behind = [game("high", b=line(27)), game("high", b=line(27)), game("low", b=line(27))]
        self.assertIsNone(said(self.even(), behind))
        self.assertIsNone(said(self.even(), [game("low", b=line(19))] * 3))          # under twenty

    def test_a_big_man_by_rebounds(self):
        games = [game("low", c=line(8, rebounds=14))] * 3
        self.assertEqual("Cy Wing: 14 rebounds a game in this series, 0 in the season.", said(self.even(), games))


class PickupTests(unittest.TestCase):
    def traded(self):
        low = [(i % 3 == 0, rotation()) for i in range(60)]
        low += [(i < 16, rotation({"new": line(20, minutes=35)})) for i in range(22)]
        other = team([(False, {"new": line()}) for _ in range(10)])
        return ps.Season({"low": team(low), "old": other, "high": team([(i < 40, {"x": line()}) for i in range(80)])})

    def test_the_record_since_the_trade(self):
        stored = self.traded()
        since = stored.teams["low"][60]["date"]
        self.assertGreater(since, "2027-01-01")
        self.assertEqual("Low City traded for Ned New on January 5 and went 16-6 after.",
                         said(stored, trades={"new": since}))
        self.assertIsNone(said(stored, trades={}))                                   # signed or unknown: no trade


class BracketLineTests(unittest.TestCase):
    def test_the_favourite_never_gets_a_line(self):
        stored = season()
        self.assertIsNone(ps.series_line(stored, {"lower": "high", "higher": "low", "games": []}, {"x": "X"},
                                         TEAMS))


if __name__ == "__main__":
    unittest.main()
