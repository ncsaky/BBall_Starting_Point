"""PASS83-COACH-MARKET: shown grades with no cutoff, a market worth shopping in, and first-time head coaches."""
import ast
import copy
import tempfile
import unittest
from unittest import mock
from pathlib import Path

from nba_gm_data import app_actions, save as S
from nba_gm_data.staff import (as_seen, market_ask_spread, coach_rotation_depth, coach_star_workload, generate_staff_market,
                               generated_staff_candidates, grade_strength, judged_grade, settle_first_timers, shown_grade,
                               staff_contract, staff_save_seed,
                               veil_payload,
                               shown_scale, staff_grade, veiled)
from nba_gm_data.staff_lifecycle import refill_staff_pool

ROOT = Path(__file__).resolve().parents[1]


def walk(value):
    yield value
    for item in value.values() if isinstance(value, dict) else value if isinstance(value, (list, tuple)) else ():
        yield from walk(item)


def source_actions():
    """Every action name the dispatcher answers to, read from its source."""
    tree = ast.parse((ROOT / "src/nba_gm_data/app_actions.py").read_text(encoding="utf-8"))
    dispatcher = next(f for f in tree.body if getattr(f, "name", "") == "_dispatch_save_action")
    return {item.value for node in ast.walk(dispatcher) if isinstance(node, ast.Compare)
            and getattr(node.left, "id", "") == "action" for side in node.comparators for item in ast.walk(side)
            if isinstance(item, ast.Constant)}


# Reads that simulate a season or pack the whole career: nothing of theirs is a screen.
SLOW_OR_OUTSIDE = {"export_save", "recover_save", "problem_report", "diagnostic_runtime", "create_save"}


class CoachMarketTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = app_actions.load_app_canonical(ROOT)
        cls.saves = []
        for seed in (880, 881, 882):
            with tempfile.TemporaryDirectory() as folder:
                save = S.create_league_save(ROOT, cls.canonical, "WAS", Path(folder) / "s.json", seed=seed)
            cls.saves.append(save)

    def heads(self, save):
        return [s for s in save["staff_slots"] if s["slot"] == "head_coach"]

    def test_the_shown_grade_keeps_order_without_a_cutoff(self):
        previous = -1.0
        for tenth in range(-200, 1401):
            value = shown_scale(tenth / 10)
            self.assertGreater(value, previous)
            self.assertLess(value, 99)
            previous = value
        for point in (30, 55, 60, 68, 70, 75):
            self.assertEqual(shown_scale(point), point)

    def test_the_best_coaches_are_apart_and_the_deciding_grade_is_unchanged(self):
        for save in self.saves:
            heads = self.heads(save)
            for coach in heads:
                self.assertEqual(staff_grade(coach), max(1, min(99, grade_strength(coach))))
            top = sorted((shown_grade(c) for c in heads), reverse=True)[:7]
            self.assertEqual(len({round(value, 1) for value in top}), 7)
            self.assertLess(top[1], 97)

    def test_a_new_league_market_has_the_promised_shape(self):
        for save in self.saves:
            employed = sorted(shown_grade(c) for c in self.heads(save))
            market = generate_staff_market(self.canonical, save, slot="head_coach")
            grades = sorted((c["grade"] for c in market), reverse=True)
            first = [c for c in market if c.get("first_time_head_coach")]
            self.assertEqual(len(first), 4)
            self.assertTrue(all(c["asking_years"] == 2 and c["age"] <= 45 for c in first))
            self.assertLess(grades[0], employed[-4])                      # nobody matches the best employed
            self.assertGreaterEqual(grades[2], employed[len(employed) // 4])   # a few worth a look
            self.assertLess(grades[len(grades) // 2], employed[len(employed) // 2] - 15)
            for coach in first:   # priced from the middle of the range, at a discount
                middle = staff_grade(as_seen(coach))
                self.assertLess(coach["asking_salary_millions"],
                                ((8.0 + max(0, middle - 60) * 0.12 + 0.2) * 1.08 + 0.9) * 0.8 + 0.01)

    def test_later_summers_keep_the_shape(self):
        for seed, save in zip((880, 881, 882), self.saves):
            pool, former = [], []
            for year in range(10):
                season = f"{2027 + year}-{28 + year}"
                refill_staff_pool(pool, former, seed, season)
                heads = [c for c in pool if c["slot"] == "head_coach"]
                self.assertGreaterEqual(sum(1 for c in heads if c.get("first_time_head_coach")), 4, season)
                self.assertLess(max(grade_strength(c) for c in heads), 90, season)
                # A summer's hiring takes the best three and the youngest two; some age out.
                gone = sorted(heads, key=grade_strength, reverse=True)[:3]
                gone += sorted((c for c in heads if c.get("first_time_head_coach")), key=lambda c: c["age"])[:2]
                pool[:] = [c for c in pool if c not in gone]

    def test_computer_teams_fill_every_job_within_budget_after_one_summer(self):
        from nba_gm_data.staff import STAFF_SLOTS, staff_budget_for_team, staff_budget_salary
        save = copy.deepcopy(self.saves[0])
        active = S.canonical_with_save(self.canonical, save)
        opening = save["state"]["current_date"]
        # The rollover's staff steps, in its order (save.py): expiries, then every empty job is filled.
        S.age_staff_contracts(save, self.canonical, seed=880)
        vacancies = S.simulate_ai_staff_changes(active, save, opening, opening, seed=880,
                                                limit=len(save["staff_slots"]), vacancies_only=True)
        S.apply_ai_staff_recommendations(active, save, vacancies, 880, offseason_appointment=True)
        hired = [s["id"] for s in save["staff_slots"]]
        self.assertEqual(len(hired), len(set(hired)))
        mine = save["meta"]["user_team_id"]
        for team in active["teams"]:
            if team["id"] == mine:
                continue
            staff = [s for s in save["staff_slots"] if s.get("team_id") == team["id"]]
            self.assertEqual(sorted(s["slot"] for s in staff), sorted(STAFF_SLOTS))
            self.assertLessEqual(sum(staff_budget_salary(s) for s in staff),
                                 staff_budget_for_team(active, team["id"]) + 0.01)

    def first_timers(self, seed_count=20):
        for seed in range(900, 900 + seed_count):
            for coach in generated_staff_candidates(seed, "head_coach"):
                if coach.get("first_time_head_coach"):
                    yield coach

    def test_the_truth_is_inside_the_range_but_not_always_in_its_middle(self):
        places = []                       # where in its range the truth falls, 0 to 1
        for coach in self.first_timers(200):
            shown = veiled(coach)
            low, high = shown["grade_range"]
            truth = shown_scale(grade_strength(coach))
            self.assertLessEqual(low, truth)
            self.assertGreaterEqual(high, truth)
            self.assertTrue(19 <= high - low <= 22, (low, high))
            places.append((truth - low) / (high - low))
            for group in ("skill_traits", "personality_traits"):
                for key, value in coach[group].items():
                    if key in shown["trait_ranges"]:
                        bounds = shown["trait_ranges"][key]
                        self.assertTrue(bounds[0] <= value <= bounds[1], (key, value, bounds))
            self.assertEqual(coach_star_workload(shown), coach_star_workload(coach))
            self.assertEqual(coach_rotation_depth(shown), coach_rotation_depth(coach))
        for fifth in range(5):            # spread across the range, so its middle gives nothing away
            share = sum(fifth / 5 <= p < (fifth + 1) / 5 for p in places) / len(places)
            self.assertTrue(0.12 <= share <= 0.30, (fifth, share))

    def test_computer_teams_judge_the_middle_and_games_use_the_truth(self):
        coach = max(self.first_timers(), key=lambda c: abs(staff_grade(c) - judged_grade(c)))
        self.assertNotEqual(staff_grade(coach), judged_grade(coach))
        self.assertEqual(judged_grade(coach), staff_grade(as_seen(coach)))
        self.assertAlmostEqual(shown_grade(coach), shown_scale(grade_strength(as_seen(coach))))
        self.assertEqual(as_seen(as_seen(coach)), as_seen(coach))
        veteran = next(c for c in generated_staff_candidates(900, "head_coach") if not c.get("first_time_head_coach"))
        self.assertIs(as_seen(veteran), veteran)

    def hired(self, save, team_id, hired_on, pick):
        """``team_id``'s head coach replaced by the first-timer ``pick`` of the market."""
        market = [c for c in generated_staff_candidates(880, "head_coach") if c.get("first_time_head_coach")]
        coach = {**copy.deepcopy(market[pick]), "team_id": team_id, "staff_hired_on": hired_on, "market_status": "employed",
                 "contract": {"annual_salary_millions": 7.0, "years_remaining": 2}, "job_security": 65.0, "morale": 68.0}
        save["staff_slots"] = [s for s in save["staff_slots"]
                               if not (s["team_id"] == team_id and s["slot"] == "head_coach")] + [coach]
        return coach

    def test_the_numbers_settle_after_half_a_season_and_only_your_own_is_news(self):
        save = copy.deepcopy(self.saves[0])
        mine = save["meta"]["user_team_id"]
        other = next(s["team_id"] for s in self.heads(save) if s["team_id"] != mine)
        a, b = self.hired(save, mine, "2026-10-20", 0), self.hired(save, other, "2026-10-20", 1)
        settle_first_timers(save, "2026-12-20")
        self.assertTrue(a.get("first_time_head_coach") and b.get("first_time_head_coach"))
        before = len(save.get("news_items", []))
        settle_first_timers(save, "2027-02-01")
        settle_first_timers(save, "2027-03-01")
        self.assertFalse(a.get("first_time_head_coach") or b.get("first_time_head_coach"))
        fresh = save["news_items"][before:] if len(save["news_items"]) > before else save["news_items"][:1]
        self.assertEqual(sum(a["name"] in str(item) for item in save["news_items"]), 1)
        self.assertEqual(sum(b["name"] in str(item) for item in save["news_items"]), 0)

    def test_a_first_timer_let_go_early_keeps_the_range_and_the_price(self):
        save = copy.deepcopy(self.saves[0])
        mine = save["meta"]["user_team_id"]
        coach = self.hired(save, mine, "2026-10-20", 0)
        save["staff_slots"] = [s for s in save["staff_slots"] if s is not coach]
        save.setdefault("former_staff", []).append({**coach, "team_id": "", "market_status": "free_agent"})
        row = next(c for c in generate_staff_market(self.canonical, save, slot="head_coach") if c.get("former_staff_id") == coach["id"])
        self.assertEqual(veiled(row)["grade_range"], veiled(coach)["grade_range"])    # the same range as before
        self.assertTrue(row.get("first_time_head_coach"))
        self.assertEqual(row["asking_years"], 2)
        full = staff_contract("head_coach", judged_grade(coach), staff_save_seed(save), row["id"])["annual_salary_millions"]
        self.assertAlmostEqual(row["asking_salary_millions"], round(round(full * 0.95 + market_ask_spread(staff_save_seed(save), row["id"]), 2) * 0.8, 2))

    def market_save(self, folder):
        """A save with a first-timer on your bench and one on another team's, and the market's first-timers."""
        path = Path(folder) / "s.json"
        save = copy.deepcopy(self.saves[0])
        mine = save["meta"]["user_team_id"]
        other = next(s["team_id"] for s in self.heads(save) if s["team_id"] != mine)
        own, theirs = self.hired(save, mine, "2026-10-20", 0), self.hired(save, other, "2026-10-20", 1)
        market = [c for c in generate_staff_market(self.canonical, save, slot="head_coach")
                  if c.get("first_time_head_coach")]
        S.write_save(path, save)
        return path, own, theirs, market

    def assert_nothing_exact(self, answer, coaches, where):
        """Nowhere in ``answer`` does anything that names one of ``coaches`` carry their true ratings or grade."""
        for coach in coaches:
            traits = {**coach["skill_traits"], **{k: coach["personality_traits"][k]
                      for k in ("communication", "adaptability", "ambition")}}
            truth = {round(shown_scale(grade_strength(coach)), 1), round(shown_scale(grade_strength(coach)), 2),
                     round(staff_grade(coach), 1), round(staff_grade(coach), 2)}
            for node in walk(answer):
                if not (isinstance(node, dict) and coach["name"] in (node.get("name"), node.get("staff_name"))):
                    continue
                for inner in walk({k: v for k, v in node.items() if k not in ("peer_values", "market")}):
                    if not isinstance(inner, dict):
                        continue
                    for key, value in inner.items():
                        if key in traits and isinstance(value, float) and key not in ("star_workload", "rotation_depth"):
                            self.assertNotEqual(round(value, 2), round(traits[key], 2), (where, coach["name"], key))
                        if key in ("grade", "staff_grade", "candidate_grade", "reputation") and value is not None:
                            self.assertNotIn(round(float(value), 2), truth, (where, coach["name"], key))

    def test_nothing_exact_reaches_the_browser_from_any_screen(self):
        """Every action that only reads, with whatever it needs to answer, and the hiring actions."""
        with tempfile.TemporaryDirectory() as folder:
            path, own, theirs, market = self.market_save(folder)
            secrets = [own, theirs] + market
            team = next(t["abbrev"] for t in self.canonical["teams"] if t["id"] == theirs["team_id"])
            staff = [("staff_room", {"slot": "head_coach"}), ("staff_market", {}), ("coach_card", {"staff_id": own["id"]}),
                     ("coach_card", {"staff_id": theirs["id"]}), ("coach_card", {"staff_id": market[0]["id"]}),
                     ("coach_desk", {"staff_id": market[0]["id"]}), ("team_dashboard", {"team": "WAS"}),
                     ("team_dashboard", {"team": team}), ("team_page", {"team": team}), ("dashboard_snapshot", {})]
            reads = sorted(source_actions() - app_actions.MUTATING_ACTIONS - SLOW_OR_OUTSIDE)
            hiring = [("negotiate_staff", {"staff_id": market[0]["id"], "slot": "head_coach", "salary_millions": 9.0,
                                           "years": 2})]
            answered = set()
            for action, payload in staff + [(name, {}) for name in reads] + hiring:
                try:
                    answer = app_actions.dispatch_save_action(action, dict(payload), ROOT, self.canonical, path)
                except Exception:       # needs a payload this sweep does not have: it answered nothing
                    continue
                answered.add(action)
                self.assert_nothing_exact(answer, secrets, action)
            self.assertLessEqual({name for name, _ in staff + hiring}, answered)
            self.assertGreater(len(answered), 50)

    def test_every_action_is_veiled_unless_it_can_hold_no_coach(self):
        """A new screen cannot leak by accident: whatever any action returns passes the filter."""
        coach = next(self.first_timers())
        answer = {"rows": [{"deep": ({"coach": copy.deepcopy(coach)},)}]}
        # No save behind these made-up answers: each kept read gets an empty context of its own (SPEED-1224).
        with mock.patch.object(app_actions, "_dispatch_save_action", lambda *args: copy.deepcopy(answer)), \
             mock.patch.object(app_actions, "dashboard_read_context", lambda *args: {"revision": None}), \
             mock.patch.object(app_actions, "save_file_revision", lambda *args: None):
            for action in source_actions() - app_actions.NO_STAFF_ACTIONS:
                out = app_actions.dispatch_save_action(action, {}, ROOT, self.canonical, ROOT)
                sent = out["rows"][0]["deep"][0]["coach"]
                self.assertIn("grade_range", sent, action)
                self.assertNotEqual(sent["skill_traits"], coach["skill_traits"], action)
        source = (ROOT / "src/nba_gm_data").glob("*.py")
        calls = sum(file.read_text(encoding="utf-8").count("_dispatch_save_action(") for file in source)
        self.assertEqual(calls, 2)      # its definition and the one call through the filter
        untouched = {"rows": [{"a": 1}]}
        self.assertIs(veil_payload(untouched), untouched)

    def test_the_answers_left_unsearched_hold_no_coach(self):
        with tempfile.TemporaryDirectory() as folder:
            path = self.market_save(folder)[0]
            for action in app_actions.NO_STAFF_ACTIONS:
                answer = app_actions._dispatch_save_action(action, {}, ROOT, self.canonical, path)
                self.assertTrue(answer.get("rows"), action)
                self.assertFalse([node for node in walk(answer) if isinstance(node, dict) and "skill_traits" in node])

    def test_a_candidates_plan_can_leave_out_your_best_player_and_saves_nothing(self):
        with tempfile.TemporaryDirectory() as folder:
            path, own, _, market = self.market_save(folder)
            before = path.read_bytes()

            def plan(**fields):
                return app_actions.dispatch_save_action("coach_desk", fields, ROOT, self.canonical, path)
            healthy = plan(staff_id=market[0]["id"])
            short = plan(staff_id=market[0]["id"], without=True)
            gone = {row["name"] for row in healthy["players"]} - {row["name"] for row in short["players"]}
            self.assertEqual(gone, {healthy["best_player"]})
            self.assertTrue(short["without"])
            for column in ("current", "coach"):                        # both coaches fill the minutes without him
                self.assertEqual(sum(row[column] for row in short["players"]), 240, column)
            self.assertIsNone(plan(staff_id=own["id"])["best_player"])      # your own coach has no switch
            self.assertEqual(path.read_bytes(), before)

    def test_every_screen_shows_one_grade(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "s.json"
            save = copy.deepcopy(self.saves[0])
            S.write_save(path, save)
            board = app_actions.dispatch_save_action("dashboard_snapshot", {}, ROOT, self.canonical, path)
            slot = next(s for s in self.heads(save) if s["team_id"] == save["meta"]["user_team_id"])
            card = app_actions.dispatch_save_action("coach_card", {"staff_id": slot["id"]}, ROOT, self.canonical, path)
        dash = board.get("dashboard") or board
        shown = next(s for s in dash["staff_slots"] if s["slot"] == "head_coach")["grade"]
        self.assertEqual(shown, round(shown_grade(slot), 2))
        self.assertEqual(round(card["staff"].get("grade", card.get("grade")), 2), shown)


if __name__ == "__main__":
    unittest.main()
