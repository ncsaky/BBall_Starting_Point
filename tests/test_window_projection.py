"""TEAM-FIT step 2: each team's projected strength and contender chances over the next seasons (read-only)."""
import unittest
from unittest.mock import patch

from nba_gm_data import window_projection as wp


def player(pid, team, age, value, end="2026-27", upside=0.0):
    return ({"id": pid, "name": pid, "team_id": team, "age": age},
            {"player_id": pid, "team_id": team, "on_court_value": value, "development_upside": upside},
            {"player_id": pid, "seasons": [{"season": f"{y}-{str(y + 1)[-2:]}"} for y in range(2026, int(end[:4]) + 1)]})


def league(rows, strengths, picks=()):
    players, values, contracts = zip(*rows)
    return {"meta": {"active_season": "2026-27"},
            "teams": [{"id": tid} for tid in strengths],
            "team_strategic_states": [{"team_id": tid, "contention_ceiling": s} for tid, s in strengths.items()],
            "players": list(players), "player_asset_valuations": list(values), "contracts": list(contracts),
            "draft_picks": list(picks)}


class PieceTest(unittest.TestCase):
    def test_age_curve_from_the_ten_season_run(self):
        self.assertGreater(wp.age_change(20), 2.0)
        self.assertAlmostEqual(wp.age_change(27), -0.03)
        self.assertLess(wp.age_change(34), -2.5)
        self.assertEqual(wp.age_change(45), wp.AGE_CHANGE[36])
        # Development upside separates young players only.
        self.assertGreater(wp.age_change(22, upside=12), wp.age_change(22, upside=2))
        self.assertEqual(wp.age_change(28, upside=12), wp.age_change(28, upside=2))

    def test_projected_value_adds_each_season(self):
        self.assertAlmostEqual(wp.projected_value(70.0, 31.0, 0.0, 2), 70.0 - 1.36 - 1.72)
        self.assertEqual(wp.projected_value(70.0, 31.0, 0.0, 0), 70.0)

    def test_keep_share_and_rookies(self):
        self.assertGreater(wp.keep_share(28, 70), wp.keep_share(28, 52))
        self.assertGreater(wp.rookie_value(2, 1), wp.rookie_value(25, 1))
        self.assertGreater(wp.rookie_value(2, 4), wp.rookie_value(2, 1))

    def test_a_player_who_may_leave_is_partly_replaced(self):
        full, _ = wp.ladder_strength([(70.0, 1.0)] * 10, 50.0)
        half, _ = wp.ladder_strength([(70.0, 0.5)] + [(70.0, 1.0)] * 9, 50.0)
        self.assertAlmostEqual(full, 70.0)
        self.assertAlmostEqual(half, 70.0 - 0.5 * 20.0 * 36 / sum(wp.MINUTES_LADDER))


class LeagueTest(unittest.TestCase):
    def setUp(self):
        rows = []
        for i in range(12):
            rows.append(player(f"old{i}", "team_old", 33, 66 - i, end="2029-30"))
            rows.append(player(f"young{i}", "team_young", 21, 60 - i, end="2029-30", upside=8))
            rows.append(player(f"mid{i}", "team_mid", 27, 62 - i, end="2029-30"))
            rows.append(player(f"low{i}", "team_low", 27, 58 - i, end="2029-30"))
        self.canonical = league(rows, {"team_old": 72.0, "team_young": 66.0, "team_mid": 68.0, "team_low": 64.0},
                                picks=[{"round": 1, "season": "2027", "original_team_id": "team_low",
                                        "current_owner_team_id": "team_mid"}])
        self.table = wp.project_league_windows(self.canonical)

    def test_this_season_is_todays_strength(self):
        for state in self.canonical["team_strategic_states"]:
            self.assertAlmostEqual(self.table[state["team_id"]][0]["strength"], state["contention_ceiling"], places=2)

    def test_old_team_falls_and_young_team_rises(self):
        old, young = self.table["team_old"], self.table["team_young"]
        self.assertGreater(old[0]["strength"], old[-1]["strength"])
        self.assertLess(young[0]["strength"], young[-1]["strength"])
        self.assertEqual(len(old), wp.PROJECTION_SEASONS)

    def test_league_average_is_held(self):
        for year in range(wp.PROJECTION_SEASONS):
            mean = sum(rows[year]["strength"] for rows in self.table.values()) / 4
            self.assertAlmostEqual(mean, (72 + 66 + 68 + 64) / 4, places=1)

    def test_star_flag(self):
        # 48 players here, so the line is the 2nd-best player rather than the league's 30th.
        with patch.object(wp, "STAR_RANK", 2):
            table = wp.project_league_windows(self.canonical)
        self.assertTrue(table["team_old"][0]["has_star"])
        self.assertFalse(table["team_low"][0]["has_star"])

    def test_shares_add_to_one_hundred(self):
        for year in range(wp.PROJECTION_SEASONS):
            self.assertAlmostEqual(sum(rows[year]["contender_share"] for rows in self.table.values()), 100.0, places=0)

    def test_a_held_pick_adds_a_rookie(self):
        plain = wp.project_league_windows({**self.canonical, "draft_picks": []}, detail_team="team_mid")
        with_pick = wp.project_league_windows(self.canonical, detail_team="team_mid")
        self.assertFalse(any("pick" in name for name, *_ in plain["team_mid"][1]["players"]))
        self.assertTrue(any("2027 pick" in name for name, *_ in with_pick["team_mid"][1]["players"]))


class WindowTest(unittest.TestCase):
    def rows(self, shares, n=30):
        line = wp.SERIOUS_SHARE_FACTOR * 100 / n
        return [{"contender_share": s, "serious": s >= line, "strength": 70 - i, "rank": 5} for i, s in enumerate(shares)]

    def test_shapes(self):
        self.assertEqual(wp.projected_window(self.rows([6.1, 4.8, 5.0, 5.0])), "peak")
        # Golden State: a contender this season only.
        self.assertEqual(wp.projected_window(self.rows([4.4, 2.0, 0.9, 0.6])), "exiting")
        self.assertEqual(wp.projected_window(self.rows([9.0, 2.0, 0.9, 0.6])), "peak")
        self.assertEqual(wp.projected_window(self.rows([3.9, 4.2, 4.7, 6.9])), "entering")
        self.assertEqual(wp.projected_window(self.rows([3.6, 2.8, 1.9, 1.1])), "exiting")
        self.assertEqual(wp.projected_window(self.rows([3.1, 3.2, 3.7, 3.2])), "middle")
        self.assertEqual(wp.projected_window(self.rows([0.4, 0.5, 0.9, 2.0])), "rebuilding")

    def test_a_star_to_build_around_is_not_a_rebuild(self):
        # Indiana with Haliburton: out of the title picture, but not rebuilding.
        rows = self.rows([1.7, 1.7, 1.0, 0.9])
        self.assertEqual(wp.projected_window(rows), "rebuilding")
        for row in rows:
            row["has_star"] = True
        self.assertEqual(wp.projected_window(rows), "middle")
        rows[1]["has_star"] = False     # his contract runs out and he probably leaves
        self.assertEqual(wp.projected_window(rows), "rebuilding")


if __name__ == "__main__":
    unittest.main()


class LabelSwitchTest(unittest.TestCase):
    """team_planning.window_assessments labels from the projection when the league has a season."""

    def league(self):
        from types import SimpleNamespace as Row
        data = {"players": [], "teams": [], "contracts": [], "draft_picks": [],
                "meta": {"current_date": "2026-11-01", "active_season": "2026-27"}}
        states, values = [], []
        plan = {"t0": (76.0, 27, 70), "t1": (72.0, 36, 70)}   # t1: a serious contender now, not a clear one
        for i in range(8):
            tid = f"t{i}"
            strength, age, value = plan.get(tid, (64.0 + i * 0.3, 27, 58))
            data["teams"].append({"id": tid})
            states.append(Row(team_id=tid, contention_ceiling=strength))
            for j in range(10):
                pid = f"{tid}p{j}"
                data["players"].append({"id": pid, "team_id": tid, "age": age})
                data["contracts"].append({"player_id": pid, "seasons": [{"season": f"{y}-{str(y + 1)[-2:]}"} for y in range(2026, 2030)]})
                values.append(Row(player_id=pid, team_id=tid, on_court_value=value - j * 0.5, development_upside=0,
                                  health_risk=0))
        return data, states, values

    def test_projected_labels_and_the_last_push(self):
        from nba_gm_data import team_planning as tp
        data, states, values = self.league()
        result = tp.window_assessments(data, states, values)
        self.assertEqual(result["t0"]["window_phase"], "peak")
        # An old team that contends this season only: past its peak, but a last push, not a seller.
        self.assertEqual(result["t1"]["window_phase"], "exiting")
        self.assertTrue(result["t1"]["last_push"])
        self.assertFalse(result["t0"]["last_push"])
        with patch.object(tp, "PROJECTED_WINDOWS", False):
            old = tp.window_assessments(data, states, values)
        self.assertFalse(any(row.get("last_push") for row in old.values()))

    def test_core_list_comes_from_the_tiers(self):
        from nba_gm_data import team_planning as tp
        data, states, values = self.league()
        for player in data["players"]:
            player["minutes_projection"] = 30.0 - int(player["id"].split("p")[-1]) * 2
        values = [v if v.player_id != "t0p0" else type(v)(**{**vars(v), "on_court_value": 80.0}) for v in values]
        # The test league has 80 players: build-around line at its 12th-best value, so the best team's star is core
        # and a middling team of near-equal players has none.
        with patch.object(wp, "CORE_RANK", 12):
            result = tp.window_assessments(data, states, values)
        for tid, row in result.items():
            tiers = row["importance_tiers"]
            self.assertEqual(set(tiers), {f"{tid}p{j}" for j in range(10)})
            self.assertEqual(set(row["core_candidates"]), {pid for pid, tier in tiers.items() if tier in tp.CORE_TIERS})
        self.assertTrue(result["t0"]["core_candidates"])            # the best team has players to build around
        self.assertEqual(result["t3"]["core_candidates"], [])       # nobody good enough: no forced core
        # The old rule (the league's 90th-percentile line) when switched off.
        with patch.object(tp, "TIERED_CORE", False):
            old = tp.window_assessments(data, states, values)
        self.assertNotIn("importance_tiers", old["t0"])


class ImportanceTest(unittest.TestCase):
    """TEAM-FIT step 3 (read-only): how much each player's team loses without him, and the tier that gives."""

    def test_a_player_counts_relative_to_who_is_behind_him(self):
        # The same 66 player matters more as a team's best than behind five better players.
        best = [("p", 66.0, 1.0)] + [(f"b{i}", 58.0, 1.0) for i in range(9)]
        deep = [(f"a{i}", 72.0, 1.0) for i in range(5)] + [("p", 66.0, 1.0)] + [(f"b{i}", 58.0, 1.0) for i in range(4)]
        self.assertGreater(wp.strength_without(best, "p", 52.0), wp.strength_without(deep, "p", 52.0))
        self.assertGreater(wp.strength_without(deep, "p", 52.0), 0.0)
        self.assertEqual(wp.strength_without(best, "nobody", 52.0), 0.0)

    def test_an_expiring_player_is_counted_as_staying(self):
        rows = [("p", 70.0, 0.3)] + [(f"b{i}", 58.0, 1.0) for i in range(9)]
        sure = [("p", 70.0, 1.0)] + [(f"b{i}", 58.0, 1.0) for i in range(9)]
        self.assertAlmostEqual(wp.strength_without(rows, "p", 52.0), wp.strength_without(sure, "p", 52.0))

    def test_tiers(self):
        def tier(w, now, later, **extra):
            return wp.importance_tier({"weighted": w, "now": now, "later": later, **extra})
        self.assertEqual(tier(3.3, 3.3, 3.3), "long_term_core")        # Gilgeous-Alexander
        self.assertEqual(tier(1.1, 0.1, 1.4), "long_term_core")        # a top young player on a rebuilding team
        self.assertEqual(tier(2.0, 2.5, 1.1), "core_for_now")          # Leonard at 35: still core later, but fading
        self.assertEqual(tier(1.29, 1.35, 0.896), "core_for_now")     # Curry
        self.assertEqual(tier(0.6, 0.5, 0.7, could_rise=True), "rising")   # Peterson: core on his better path
        self.assertEqual(tier(0.6, 0.5, 1.3), "useful")                # no longer "rising" without that path
        self.assertEqual(tier(0.35, 0.4, 0.3), "useful")
        self.assertEqual(tier(0.05, 0.1, 0.2), "replaceable")

    def test_no_team_is_forced_to_have_a_core(self):
        # Paul Reed: his team would miss him, but he plays five minutes; a thin team's fourth man is not good enough.
        self.assertEqual(wp.importance_tier({"weighted": 1.2, "now": 1.2, "later": 1.2, "builds": False,
                                             "builds_later": True, "plays": False}), "useful")
        self.assertEqual(wp.importance_tier({"weighted": 1.2, "now": 1.2, "later": 1.2, "builds": False,
                                             "builds_later": False, "plays": True}), "useful")
        # Flagg: not yet good enough to build around, but he will be and he plays: long-term core.
        self.assertEqual(wp.importance_tier({"weighted": 3.3, "now": 1.2, "later": 3.9, "builds": False,
                                             "builds_later": True, "plays": True}), "long_term_core")

    def test_a_younger_player_at_his_position_shrinks_his_weight(self):
        info = {"c1": {"bucket": "big"}, "c2": {"bucket": "big"}, "g1": {"bucket": "guard"},
                **{f"w{i}": {"bucket": "wing"} for i in range(8)}}
        wings = [(f"w{i}", 60.0 - i, 1.0) for i in range(8)]
        weak_backup = [("c1", 70.0, 1.0), ("c2", 52.0, 1.0)] + wings
        good_backup = [("c1", 70.0, 1.0), ("c2", 67.0, 1.0)] + wings
        self.assertGreater(wp.strength_without(weak_backup, "c1", 50.0, info),
                           wp.strength_without(good_backup, "c1", 50.0, info))
        # Nobody at his position behind him: everyone moves up one place (the position-blind removal).
        alone = [("g1", 70.0, 1.0)] + wings
        self.assertAlmostEqual(wp.strength_without(alone, "g1", 50.0, info), wp.strength_without(alone, "g1", 50.0))

    def test_injuries_count(self):
        out_for_year = {"availability_status": "out", "current_injury_severity": "season_ending",
                        "current_injury_label": "Illness (no timeline for a return)", "return_date": "2027-06-30"}
        self.assertEqual(wp.availability(out_for_year, 2026, "2026-10-20"), (0.0, wp.NO_TIMELINE_LATER))
        month = {"availability_status": "out", "current_injury_severity": "medium", "return_date": "2026-11-19"}
        now, later = wp.availability(month, 2026, "2026-10-20")
        self.assertAlmostEqual(now, 1 - 30 / wp.SEASON_DAYS)
        self.assertEqual(later, 1.0)
        self.assertEqual(wp.availability({"availability_status": "active"}, 2026, "2026-10-20"), (1.0, 1.0))
        rows = [("p", 74.0, 1.0)] + [(f"b{i}", 60.0, 1.0) for i in range(9)]
        hurt = {"p": {"availability": (0.0, 0.5)}}
        self.assertAlmostEqual(wp.strength_without(rows, "p", 52.0, hurt), 0.0)
        self.assertLess(wp.strength_without(rows, "p", 52.0, hurt, later=True), wp.strength_without(rows, "p", 52.0))

    def test_young_players_grow_with_their_potential(self):
        high = wp.projected_value(56.0, 19.0, 15.0, 3, potential=87.0)
        low = wp.projected_value(56.0, 19.0, 15.0, 3, potential=64.0)
        self.assertAlmostEqual(high, 56.0 + 9.36)
        self.assertAlmostEqual(low, 56.0 + 5.02)
        # After three seasons the age curve takes over; without a potential the age curve is used throughout.
        self.assertAlmostEqual(wp.projected_value(56.0, 19.0, 15.0, 4, potential=87.0), 56.0 + 9.36 + wp.age_change(22))
        self.assertEqual(wp.projected_value(56.0, 19.0, 0.0, 2), wp.projected_value(56.0, 19.0, 0.0, 2, potential=None))
        self.assertAlmostEqual(wp.projected_value(56.0, 19.0, 15.0, 3, potential=87.0, upside_path=True),
                               high + 3 * wp.UPSIDE_PATH_PER_YEAR)
        self.assertEqual(wp.public_potential({"potential": 87.45, "scouting_prior": {"potential": 80.0}}), 80.0)
        self.assertEqual(wp.public_potential({"potential": 87.45}), 87.45)

    def test_horizon_follows_the_label(self):
        rows = []
        for i in range(12):
            rows.append(player(f"old{i}", "team_a", 34 if i == 0 else 27, 72 if i == 0 else 60 - i, end="2029-30"))
            rows.append(player(f"kid{i}", "team_b", 20 if i == 0 else 27, 62 if i == 0 else 60 - i, end="2029-30",
                               upside=10 if i == 0 else 0.0))
        canonical = league(rows, {"team_a": 70.0, "team_b": 66.0})
        win_now = wp.player_importance(canonical, labels={"team_a": "peak", "team_b": "peak"})
        build = wp.player_importance(canonical, labels={"team_a": "rebuilding", "team_b": "rebuilding"})
        # The 34-year-old matters more to a team playing for now; the 20-year-old more to one building for later.
        self.assertGreater(win_now["team_a"]["old0"]["weighted"], build["team_a"]["old0"]["weighted"])
        self.assertGreater(build["team_b"]["kid0"]["weighted"], win_now["team_b"]["kid0"]["weighted"])
        self.assertIn(win_now["team_a"]["old0"]["tier"], wp.TIER_ORDER)
        self.assertEqual(len(win_now["team_a"]["old0"]["by_season"]), wp.PROJECTION_SEASONS)

    def test_no_season_no_tiers(self):
        self.assertEqual(wp.player_importance({"teams": [], "players": []}), {})
