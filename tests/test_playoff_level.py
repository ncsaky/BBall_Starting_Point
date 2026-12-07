"""PLAYOFF-TRANSLATE: Playoff level on the card and the AI's playoff value (playoff_level.py)."""
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from nba_gm_data import playoff_level as pl


def fake_card(usage, foul=0.0, three=0.3, crash=0.3, ast=1.0, trans=0.2, off=1.0, de=1.0):
    reb = SimpleNamespace(profile=SimpleNamespace(crash=crash), off_ability=off, def_ability=de)
    return SimpleNamespace(usage=usage, foul_s=foul, three=three, reb=reb, ast_w=ast, trans_pref=trans)


def league(n_teams=6):
    players = []
    for t in range(n_teams):
        for j in range(9):
            players.append({"id": f"t{t}p{j}", "name": f"t{t}p{j}", "team_id": f"team_{t}",
                            "minutes_projection": 34.0 - 3 * j})
    return {"players": players}


CARDS = {}


def card_for_test(canonical, player):
    j = int(player["id"].split("p")[-1])
    return CARDS.setdefault(player["id"], fake_card(usage=1.6 if j == 0 else 1.0))


class LevelTest(unittest.TestCase):
    def test_level_formula(self):
        self.assertAlmostEqual(pl.level(80.0, pl.LEAGUE_KEPT), 80.0)            # the league's typical share: unchanged
        self.assertLess(pl.level(90.0, pl.LEAGUE_KEPT - 0.1), 90.0)            # keeps less: drops
        self.assertGreater(pl.level(70.0, pl.LEAGUE_KEPT + 0.03), 70.0)        # keeps more: rises
        # Above the base only: a big drop in share costs a star more points than a bench player.
        star = 90.0 - pl.level(90.0, 0.8)
        bench = 60.0 - pl.level(60.0, 0.8)
        self.assertGreater(star, bench)

    def test_first_option_keeps_less_than_a_role_player(self):
        canonical = league()
        with patch.object(pl, "card", side_effect=card_for_test):
            star = canonical["players"][0]
            role = canonical["players"][5]
            self.assertGreater(pl.team_share(canonical, star), 0.2)
            self.assertLess(pl.team_share(canonical, role), 0.2)
            self.assertLess(pl.kept_share(canonical, star), pl.kept_share(canonical, role))

    def test_share_depends_on_the_team(self):
        # The same player is a smaller share of a team of high-usage teammates.
        canonical = league(2)
        with patch.object(pl, "card", side_effect=card_for_test):
            alone = pl.team_share(canonical, canonical["players"][0])
            for p in canonical["players"][1:9]:
                CARDS[p["id"]] = fake_card(usage=1.6)
            crowded = pl.team_share(canonical, canonical["players"][0])
        CARDS.clear()
        self.assertLess(crowded, alone)

    def test_a_player_without_a_team_is_measured_against_an_average_rotation(self):
        # A free agent's or retired player's share doesn't depend on which other teamless players a league view holds.
        free = {"id": "fa", "name": "fa", "team_id": None, "minutes_projection": 0.0}
        others = [{"id": f"x{i}", "name": f"x{i}", "team_id": None, "minutes_projection": 30.0} for i in range(5)]
        cards = {"fa": fake_card(usage=1.2), **{o["id"]: fake_card(usage=2.0) for o in others}}
        alone = pl.team_share({"players": [free]}, free, cards)
        crowded = pl.team_share({"players": [free, *others]}, free, cards)
        self.assertEqual(alone, crowded)
        own = 1.2 ** pl._usage_power()
        self.assertAlmostEqual(alone, own / (own + 4 * pl.LEAGUE_MATE_WEIGHT))

    def test_ai_values_keep_the_rating_scale_and_follow_the_level(self):
        canonical = league()
        on_court = {p["id"]: 70.0 - 2 * int(p["id"].split("p")[-1]) for p in canonical["players"]}
        scale = {pid: 30.0 + i for i, pid in enumerate(sorted(on_court))}
        with patch.object(pl, "card", side_effect=card_for_test):
            values = pl.ai_playoff_values(canonical, on_court, scale)
        CARDS.clear()
        self.assertEqual(sorted(values.values()), sorted(scale.values()))      # same spread, only the order moves
        self.assertGreater(values["t0p0"], values["t0p8"])                     # the better player stays ahead

    def test_small_or_rating_less_leagues_keep_the_rating(self):
        self.assertEqual(pl.ai_playoff_values({"players": []}, {}, {}), {})


if __name__ == "__main__":
    unittest.main()
