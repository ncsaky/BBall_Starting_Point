"""CONTENDERS-AND-COACHES-1205: a team in this season's race keeps its rotation regulars until the summer, and coach
reviews value injured players by what they are worth (docs/agents/tasks/contenders-and-coaches-1205.md)."""
import unittest

from nba_gm_data import coach_review as cr
from nba_gm_data import trade_ownership as own
from nba_gm_data import trade_tax as tax
from nba_gm_data import transactions as tx

from test_trade_step4 import P, SEASON, league, set_contract

MIDSEASON = "2027-01-20"


def race_league(wins=30, losses=20, date=MIDSEASON, window="exiting", rivals_pct=0.6):
    """Team A over the tax line (a0 on $230M), in a conference with eight rivals at ``rivals_pct``."""
    data = league()
    set_contract(data, "a0", [(SEASON, 230_000_000), ("2027-28", 230_000_000)])
    data["meta"]["current_date"] = date
    for team in data["teams"]:
        team["conference"] = "East" if team["id"] == "a" else "West"
    rivals = [f"x{i}" for i in range(8)]
    data["teams"] = data["teams"] + [{"id": rid, "conference": "East"} for rid in rivals]
    games = wins + losses
    data["save_team_records"] = {"a": {"wins": wins, "losses": losses},
                                 **{rid: {"wins": round(games * rivals_pct), "losses": games - round(games * rivals_pct)}
                                    for rid in rivals}}
    for state in data["team_strategic_states"]:
        if state["team_id"] == "a":
            state["window_phase"] = window
    data.pop("_race_memo", None)
    return data


def regular(data, place=1):
    """A player of A's who plays and sits ``place`` on its depth chart (a0 is the star)."""
    return tax._depth_chart(data, "a")[place][1]


class InTheRaceTests(unittest.TestCase):
    def test_a_winning_record_puts_a_team_in_the_race_whatever_its_window_label(self):
        self.assertTrue(tax.in_the_race(race_league(30, 20, window="exiting"), "a"))      # .600
        # Ninth of nine at .400: out.
        self.assertFalse(tax.in_the_race(race_league(20, 30, window="peak"), "a"))
        # A play-in place at .500 still counts; .480 in ninth does not.
        self.assertTrue(tax.in_the_race(race_league(25, 25, rivals_pct=0.45), "a"))
        self.assertFalse(tax.in_the_race(race_league(24, 26, rivals_pct=0.6), "a"))

    def test_before_ten_games_the_window_label_decides_and_the_summer_is_unchanged(self):
        self.assertTrue(tax.in_the_race(race_league(1, 4, date="2026-10-30", window="entering"), "a"))
        self.assertFalse(tax.in_the_race(race_league(4, 1, date="2026-10-30", window="exiting"), "a"))
        self.assertFalse(tax.in_the_race(race_league(60, 22, date="2027-07-05"), "a"))

    def test_regulars_are_the_seven_best_who_play(self):
        data = race_league()
        self.assertTrue(tax.race_regular(data, "a", tx.player_by_id(data, "a0")))
        self.assertFalse(tax.race_regular(data, "a", tx.player_by_id(data, "a5")))   # 8 minutes
        self.assertEqual(len(tax._race_regulars(data, "a")), tax.RACE_REGULARS)


class FewerTaxDumpsMidseasonTests(unittest.TestCase):
    def test_tax_savings_count_for_much_less_when_a_regular_leaves(self):
        data = race_league()
        full = tax.tax_value(race_league(15, 35), "a", [], [P("a0")])     # out of the race
        self.assertGreater(full, 0.0)
        cut = tax.tax_value(data, "a", [], [P("a0")])
        self.assertAlmostEqual(cut, full * tax.RACE_TAX_SHARE, places=2)
        self.assertGreater(cut, 0.0)   # discounted, not banned
        # A close call is not refused for a regular (only a contender's top three).
        self.assertFalse(tax.contender_core_outgoing(data, "a", [P(regular(data))]))
        # In the summer the savings count in full again (against that summer's own full value: the next season's
        # tax line is higher, so the same payroll saves less).
        summer_full = tax.tax_value(race_league(15, 35, date="2027-07-05"), "a", [], [P("a0")])
        self.assertGreater(summer_full, 0.0)
        self.assertAlmostEqual(tax.tax_value(race_league(date="2027-07-05"), "a", [], [P("a0")]), summer_full, places=2)

    def test_a_tax_averse_owner_minds_more(self):
        data = race_league()
        full = tax.tax_value(race_league(15, 35), "a", [], [P("a0")])
        original = tax.owner_tax_averse
        tax.owner_tax_averse = lambda canonical, team_id: True
        try:
            self.assertAlmostEqual(tax.tax_value(data, "a", [], [P("a0")]), full * tax.RACE_TAX_SHARE_AVERSE, places=2)
            self.assertIn("over_tax_line", own.move_reasons(data, tx.player_by_id(data, "a0"), "a"))
        finally:
            tax.owner_tax_averse = original

    def test_bench_salary_counts_in_full(self):
        data = race_league()
        set_contract(data, "a5", [(SEASON, 15_750_000)])
        self.assertFalse(tax.race_regular_outgoing(data, "a", [P("a5")]))

    def test_money_and_timeline_reasons_do_not_shop_a_regular(self):
        data = race_league()
        star = tx.player_by_id(data, "a0")
        out_of_race = race_league(15, 35)
        self.assertIn("over_tax_line", own.move_reasons(out_of_race, tx.player_by_id(out_of_race, "a0"), "a"))
        self.assertNotIn("over_tax_line", own.move_reasons(data, star, "a"))


class CoachInjuryAllowanceTests(unittest.TestCase):
    def test_worth_grows_with_quality_and_minutes(self):
        data = league()
        star, bench = tx.player_by_id(data, "a0"), tx.player_by_id(data, "a5")
        self.assertGreater(cr.player_worth(data, star), 4.0)     # on-court 76, 32 minutes
        self.assertEqual(cr.player_worth(data, bench), 0.0)      # below replacement level
        self.assertLessEqual(cr.player_worth(data, star), cr.KEY_PLAYER_MAX_WINS)

    def test_an_early_record_is_mostly_luck(self):
        early = cr.in_season_gap({"gap": -20.0, "games": 21})
        late = cr.in_season_gap({"gap": -20.0, "games": 60})
        self.assertGreater(early, -9.0)
        self.assertLess(late, -12.0)
        # A 20-win miss 21 games in now draws the in-season chance of a 7-win miss, not a 12-win one.
        self.assertLess(cr.head_coach_firing_chance(early, offseason=False),
                        cr.head_coach_firing_chance(-20.0, offseason=False))


if __name__ == "__main__":
    unittest.main()
