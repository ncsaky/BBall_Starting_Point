"""PASS81-COACH-PLAN: the user's automatic plan follows his head coach's current view, and nothing he set moves."""
import copy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import app_actions, save as S
from nba_gm_data.coach_view import (LEAN_POINTS, close_call_adjustments, coach_view_roles, refresh_coach_views,
                                    tilt_adjustments, veteran_adjustments)
from nba_gm_data.staff import coach_defense_lean, coach_veteran_trust

ROOT = Path(__file__).resolve().parents[1]


class CoachViewTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = app_actions.load_app_canonical(ROOT)
        with tempfile.TemporaryDirectory() as folder:
            cls.opening = S.create_league_save(ROOT, cls.canonical, "WAS", Path(folder) / "was.json", seed=880)
        S.ensure_league_save_defaults(cls.opening, cls.canonical)

    def setUp(self):
        self.save = copy.deepcopy(self.opening)
        self.team = self.save["meta"]["user_team_id"]
        self.active = S.canonical_with_save(self.canonical, self.save)
        self.roster = [p for p in self.active["players"] if p.get("team_id") == self.team]

    def plan(self, save=None):
        return S.team_rotation_projection(self.active, save or self.save, self.team, integer=True)

    def best(self):
        return max(self.plan().items(), key=lambda item: item[1])[0]

    def heal(self):
        """The opening save has players out; these tests are about the healthy plan."""
        mine = {p["id"] for p in self.roster}
        self.save["health_states"] = [s for s in self.save["health_states"] if s.get("player_id") not in mine]

    def assert_full_plan(self, plan):
        self.assertEqual(sum(plan.values()), 240)
        self.assertTrue(all(0 <= minutes <= 48 for minutes in plan.values()))

    def test_new_save_has_a_view_for_the_user_team_only(self):
        self.assertEqual(set(self.save["coach_view"]), {self.team})
        roles = self.save["coach_view"][self.team]["roles"]
        self.assertEqual(sum(roles.values()), 240)
        self.assert_full_plan(self.plan())

    def test_average_coach_is_the_no_coach_plan(self):
        head = {"slot": "head_coach", "name": "Average", "team_id": self.team,
                "personality_traits": {"star_workload": 50.0, "rotation_depth": 50.0, "veteran_trust": 0.0,
                                       "defense_lean": 0.0}}
        self.assertEqual(coach_view_roles(self.active, self.save, self.team, head),
                         coach_view_roles(self.active, self.save, self.team, None))

    def test_close_call_leans_are_bounded(self):
        players = [{"id": "old", "age": 33}, {"id": "mid", "age": 26}, {"id": "kid", "age": 20}]
        self.assertEqual(veteran_adjustments(players, 0.0), {})
        veterans = veteran_adjustments(players, 1.0)
        self.assertEqual(veterans, {"old": LEAN_POINTS, "kid": -LEAN_POINTS})
        attrs = {"old": {"defense": 80, "offense": 40}, "mid": {"defense": 50, "offense": 50},
                 "kid": {"defense": 30, "offense": 70}}
        defence = tilt_adjustments(attrs, 1.0)
        self.assertGreater(defence["old"], 0)
        self.assertLess(defence["kid"], 0)
        both = close_call_adjustments(veterans, defence)
        self.assertTrue(all(abs(points) <= LEAN_POINTS for points in both.values()), both)
        self.assertEqual(close_call_adjustments({}, {}), {})

    def test_only_made_up_coaches_get_an_unmeasured_habit(self):
        real = {"slot": "head_coach", "name": "Someone Unmeasured", "id": "x", "source_ids": ["src_real"]}
        self.assertEqual((coach_veteran_trust(real), coach_defense_lean(real)), (0.0, 0.0))
        self.assertEqual(coach_veteran_trust({**real, "name": "Mark Daigneault"}), 0.0)
        self.assertGreater(coach_defense_lean({**real, "name": "Mark Daigneault"}), 0)
        made_up = [{**real, "id": f"m{i}", "source_ids": ["src_gameplay_staff_seed_v1"]} for i in range(8)]
        self.assertTrue(any(coach_veteran_trust(c) for c in made_up))
        self.assertTrue(any(coach_defense_lean(c) for c in made_up))

    def test_screen_preview_hand_over_and_undo(self):
        from nba_gm_data import coach_desk
        roster = [p["id"] for p in self.active["players"] if p.get("team_id") == self.team]
        head = next(s for s in self.save["staff_slots"] if s["slot"] == "head_coach" and s["team_id"] == self.team)
        save = copy.deepcopy(self.save)
        refresh_coach_views(self.active, save, save["state"]["current_date"][:10], calendar=False)   # as the screen does
        even = self.plan(save)
        save["rotation_overrides"] = {self.team: {pid: int(even.get(pid, 0)) for pid in roster}}
        playing = sorted((pid for pid in roster if even.get(pid, 0) >= 10), key=lambda pid: -even[pid])
        save["rotation_overrides"][self.team][playing[0]] -= 8
        save["rotation_overrides"][self.team][playing[-1]] += 8
        save["rotation_locked_player_ids"] = {self.team: [playing[1]]}
        before = copy.deepcopy(save["rotation_overrides"][self.team])
        coach = coach_desk.plan_for(self.active, save, self.team, head)
        self.assertEqual(sum(coach.values()), 240)
        self.assertEqual(save["rotation_overrides"][self.team], before)   # reading writes nothing
        self.assertEqual(coach_desk.hand_over(self.active, save, self.team), "")
        after = save["rotation_overrides"][self.team]
        self.assertEqual(sum(after.values()), 240)
        self.assertEqual(after[playing[1]], before[playing[1]])
        for pid in roster:
            if before[pid] == 0:
                self.assertEqual(after[pid], 0)
            low, high = sorted((before[pid], int(coach.get(pid, 0))))
            self.assertTrue(low <= after[pid] <= high or after[pid] == before[pid],
                            (pid, before[pid], coach.get(pid), after[pid], S.rotation_plans(self.active, save, self.team)[0].get(pid)))
        self.assertEqual(coach_desk.undo(save, self.team), "")
        self.assertEqual(save["rotation_overrides"][self.team], before)

    def test_real_coaches_get_no_invented_habit(self):
        from nba_gm_data.staff import coach_defense_lean, coach_veteran_trust
        heads = [s for s in self.save["staff_slots"] if s["slot"] == "head_coach"]
        self.assertTrue(all(h.get("real_person") for h in heads))
        self.assertEqual({coach_veteran_trust(h) for h in heads}, {0.0})
        unmeasured = next(h for h in heads if h["name"] == "Jordi Fernandez")
        self.assertEqual(coach_defense_lean(unmeasured), 0.0)

    def test_nobody_is_planned_for_a_token_stint(self):
        from nba_gm_data.coach_view import MINIMUM_STINT, without_token_stints
        out = without_token_stints({"a": 36, "b": 34, "c": 30, "d": 4, "e": 2, "f": 1, "g": 133},
                                   {"d": 50, "e": 60, "f": 40})
        self.assertEqual(sum(out.values()), 240)
        self.assertEqual((out["e"], out["d"], out["f"]), (MINIMUM_STINT + 2, 0, 0))   # the leftover is his too
        roles = self.save["coach_view"][self.team]["roles"]
        self.assertFalse([m for m in roles.values() if 0 < m < MINIMUM_STINT], roles)

    def test_healthy_plan_is_the_coach_view(self):
        self.heal()
        roles = self.save["coach_view"][self.team]["roles"]
        self.assertEqual(self.plan(), {p["id"]: roles.get(p["id"], 0) for p in self.roster})
        without = {k: v for k, v in self.save.items() if k != "coach_view"}
        self.assert_full_plan(self.plan(without))   # a save from before the view plays as it did

    def test_a_minutes_request_is_still_heard(self):
        self.heal()
        plan = self.plan()
        bench = min(plan, key=lambda pid: (plan[pid], pid))
        self.save["rotation_recommendations"] = {bench: {"target_minutes": 20, "coach_commitment": 1.0}}
        asked = self.plan()
        self.assert_full_plan(asked)
        self.assertGreaterEqual(asked[bench], 16)

    def test_a_top_rookie_keeps_his_floor(self):
        self.heal()
        roles = self.save["coach_view"][self.team]["roles"]
        bench = min(roles, key=lambda pid: (roles[pid], pid))
        self.assertEqual(self.plan()[bench], 0)
        for player in self.roster:
            if player["id"] == bench:
                player.update(source_kind="generated_rookie", draft_pick=3, age_base_start_year=2026)
        self.save["rotation_baselines"][bench] = 24.0
        plan = self.plan()
        self.assert_full_plan(plan)
        self.assertGreaterEqual(plan[bench], 18)

    def test_saved_minutes_locks_and_zeroes_do_not_move(self):
        ids = [p["id"] for p in self.roster]
        saved = {pid: (30 if i < 8 else 0) for i, pid in enumerate(ids)}
        self.save.setdefault("rotation_overrides", {})[self.team] = saved
        self.save.setdefault("rotation_locked_player_ids", {})[self.team] = ids[:3]
        without = {k: v for k, v in self.save.items() if k != "coach_view"}
        self.assertEqual(self.plan(), self.plan(without))
        before = copy.deepcopy((self.save["rotation_overrides"], self.save["rotation_locked_player_ids"],
                                self.save["rotation_baselines"]))
        self.save["coach_view"] = {}
        self.assertEqual(refresh_coach_views(self.active, self.save, "2026-11-01"), [])   # nothing the sim uses changed
        self.assertIn(self.team, self.save["coach_view"])
        self.assertEqual(before, (self.save["rotation_overrides"], self.save["rotation_locked_player_ids"],
                                  self.save["rotation_baselines"]))

    def test_minutes_rule_does_not_use_the_view(self):
        from nba_gm_data.minutes_rule import rule_for
        self.save["minutes_rules"] = {self.team: {"mode": "youth"}}
        self.assertTrue(rule_for(self.save, self.team))
        without = {k: v for k, v in self.save.items() if k != "coach_view"}
        self.assertEqual(self.plan(), self.plan(without))

    def test_saved_plan_does_not_use_the_view(self):
        _, mine = S.rotation_plans(self.active, self.save, self.team)
        self.save.setdefault("rotation_overrides", {})[self.team] = mine
        other = copy.deepcopy(self.save)
        other["coach_view"][self.team]["roles"] = {p["id"]: 0 for p in self.roster}
        self.assertEqual(S.rotation_plans(self.active, self.save, self.team)[1],
                         S.rotation_plans(self.active, other, self.team)[1])

    def test_injury_is_covered_and_the_view_does_not_change(self):
        out = self.best()
        view = copy.deepcopy(self.save["coach_view"])
        states = [s for s in self.save["health_states"] if s.get("player_id") != out]
        self.save["health_states"] = states + [{"player_id": out, "availability_status": "out", "days_left": 10}]
        plan = self.plan()
        self.assert_full_plan(plan)
        self.assertEqual(plan[out], 0)
        self.assertEqual(self.save["coach_view"], view)

    def test_short_handed_uses_as_many_men_as_a_computer_coach(self):
        def opening(code):
            with tempfile.TemporaryDirectory() as folder:
                return S.create_league_save(ROOT, self.canonical, code, Path(folder) / "s.json", seed=5)

        def rotation(plan):   # men with real minutes; a computer coach also hands out token stints, his own plan does not
            return sum(1 for minutes in plan.values() if minutes >= 8)

        elsewhere = opening("BOS")
        for code in ("GSW", "WAS", "MIN", "OKC"):
            save = opening(code)
            active = S.canonical_with_save(self.canonical, save)
            team = save["meta"]["user_team_id"]
            ids = {p["id"] for p in active["players"] if p.get("team_id") == team}
            view = save["coach_view"][team]["roles"]
            regulars = sorted(ids, key=lambda pid: (view.get(pid, 0), pid), reverse=True)
            for count in (1, 2, 4):
                with self.subTest(team=code, out=count):
                    out = regulars[:count]
                    extra = [{"player_id": pid, "availability_status": "out", "days_left": 10} for pid in out]
                    plans = []
                    for source in (save, elsewhere):   # the same roster under your coach, then as a computer team
                        hurt = copy.deepcopy(source)
                        hurt["health_states"] = [h for h in hurt["health_states"] if h.get("player_id") not in ids] + extra
                        plans.append(S.team_rotation_projection(S.canonical_with_save(self.canonical, hurt), hurt, team,
                                                                integer=True))
                    mine, computer = plans
                    self.assertEqual(sum(mine.values()), 240)
                    self.assertTrue(all(mine[pid] == 0 for pid in out))
                    self.assertLessEqual(max(mine.values()), 42)
                    self.assertGreaterEqual(rotation(mine), rotation(computer) - 1)

    def test_saved_minutes_locks_and_zeroes_hold_with_players_out(self):
        self.heal()
        ids = [pid for pid, _ in sorted(self.plan().items(), key=lambda item: (item[1], item[0]), reverse=True)]
        saved = {pid: (24 if i < 10 else 0) for i, pid in enumerate(ids)}
        self.save.setdefault("rotation_overrides", {})[self.team] = saved
        self.save.setdefault("rotation_locked_player_ids", {})[self.team] = ids[2:5]
        self.save["health_states"] += [{"player_id": pid, "availability_status": "out", "days_left": 10}
                                       for pid in ids[:2]]
        plan = self.plan()
        # Tonight's rule for covering absences decides what the others gain; his coach's view has no say in it.
        self.assertEqual(plan, self.plan({k: v for k, v in self.save.items() if k != "coach_view"}))
        self.assertTrue(all(plan[pid] >= 24 for pid in ids[2:5]))
        self.assertTrue(all(plan[pid] == 0 for pid in ids[:2] + ids[10:]))
        self.assertEqual(self.save["rotation_overrides"][self.team], saved)

    def test_a_set_target_stays_with_players_out(self):
        self.heal()
        ranked = sorted(self.plan().items(), key=lambda item: (item[1], item[0]), reverse=True)
        target, others = ranked[0][0], [pid for pid, _ in ranked[1:5]]
        self.save.setdefault("rotation_recommendations", {})[target] = {
            "player_id": target, "team_id": self.team, "target_minutes": 24.0, "coach_commitment": 0.68}
        self.save["health_states"] += [{"player_id": pid, "availability_status": "out", "days_left": 10}
                                       for pid in others]
        self.assertTrue(24 <= self.plan()[target] <= 28)

    def test_trade_arrival_is_ranked_on_the_next_date(self):
        other = max((p for p in self.active["players"] if p.get("team_id") != self.team and p.get("team_id")),
                    key=lambda p: S.player_attribute_summary(self.active, p["id"])["overall"])
        other["team_id"] = self.team
        self.assertNotIn(other["id"], self.save["coach_view"][self.team]["roles"])
        stamp = self.save["state"]["current_date"]
        self.assertEqual(refresh_coach_views(self.active, self.save, stamp, calendar=False), [self.team])
        self.assertGreater(self.save["coach_view"][self.team]["roles"][other["id"]], 20)

    def test_month_changes_wait_for_a_calendar_pass_and_reading_changes_nothing(self):
        # A new save sets the team's direction after the first view; the first screen or game day reads it.
        refresh_coach_views(self.active, self.save, self.save["state"]["current_date"][:10], calendar=False)
        before = copy.deepcopy(self.save["coach_view"])
        self.plan()
        S.rotation_plans(self.active, self.save, self.team)
        refresh_coach_views(self.active, self.save, "2027-01-02", calendar=False)
        self.assertEqual(self.save["coach_view"], before)
        refresh_coach_views(self.active, self.save, "2027-01-02")
        self.assertEqual(self.save["coach_view"][self.team]["period"], "2027-01")

    def test_a_candidates_card_opens_from_the_market(self):
        from nba_gm_data.staff import generate_staff_market
        candidate = generate_staff_market(self.canonical, self.save, slot="head_coach")[0]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "was.json"
            S.write_save(path, self.save)
            card = app_actions.dispatch_save_action("coach_card", {"staff_id": candidate["id"]}, ROOT, self.canonical, path)
        self.assertEqual(card["staff"]["id"], candidate["id"])


if __name__ == "__main__":
    unittest.main()
