"""PASS2-1213 (worker R): a rotation the GM sets once. Healthy, Next game and named plans (rotation_plans.py), the
sharing rule around the GM's numbers, Auto minutes with pins, the starters swap, and a coach's rest that is over."""

import copy
import json
import unittest

from nba_gm_data import rotation_plans as rp
from nba_gm_data.minutes_rule import _with_pins
from nba_gm_data.save import starting_five_after_minutes, without_stale_rests
from nba_gm_data.sim import pinned_game_pool
from nba_gm_data import save as save_module

try:   # the small league of the tonight's-five tests (run from tests/ or from the checkout)
    from test_tonight_five import (Fixture as FiveFixture, GMS_FIVE as GMS, ROSTER as FIVE_ROSTER, TEAM as FIVE_TEAM,
                                   out as five_out)
except ImportError:
    from tests.test_tonight_five import (Fixture as FiveFixture, GMS_FIVE as GMS, ROSTER as FIVE_ROSTER,
                                         TEAM as FIVE_TEAM, out as five_out)


def pool_of(minutes, factors=None):
    factors = factors or {}
    return [{"player": {"id": pid}, "minutes": value, **({"return_minutes_factor": factors[pid]} if pid in factors else {})}
            for pid, value in minutes.items()]


# The same cases are checked in tests/rotation_share_1213.test.cjs against home-depth.js (keep the two in step).
CASE_BASE = {"a": 36.0, "b": 30.0, "c": 31.0, "d": 33.0, "e": 31.0, "f": 26.0, "g": 13.0, "h": 28.0, "i": 12.0}
CASE_CAPS = {"d": 33.0, "e": 31.0}
CASE_WHOLE = {"a": 30, "b": 32, "c": 33, "d": 33, "e": 31, "f": 28, "g": 14, "h": 30, "i": 9}


class ShareMinutesTests(unittest.TestCase):
    def test_pins_kept_total_240_and_eased_players_hold_their_cap(self):
        base = dict(CASE_BASE, i=12.0)
        minutes, over, short = rp.share_minutes(base, {"a": 30, "i": 9}, CASE_CAPS)
        self.assertEqual((over, short), (0.0, 0.0))
        self.assertAlmostEqual(sum(minutes.values()), 240.0, places=6)
        self.assertEqual(minutes["a"], 30.0)
        self.assertEqual(minutes["i"], 9.0)
        # Eased back from injury: no more than the coach's eased minutes, the others take the rest.
        self.assertAlmostEqual(minutes["d"], 33.0)
        self.assertAlmostEqual(minutes["e"], 31.0)
        self.assertGreater(minutes["b"], base["b"])
        self.assertEqual(rp.whole_minutes(minutes, 240), CASE_WHOLE)

    def test_without_caps_everyone_shares(self):
        minutes, _, _ = rp.share_minutes(CASE_BASE, {"a": 30, "i": 9})
        self.assertGreater(minutes["d"], 33.0)

    def test_over_and_short_are_reported_not_forced(self):
        _, over, _ = rp.share_minutes({"a": 30.0, "b": 30.0}, {"a": 48, "b": 48}, {})
        self.assertAlmostEqual(over, 0.0)
        _, _, short = rp.share_minutes({"a": 30.0, "b": 30.0}, {"a": 48}, {})
        self.assertAlmostEqual(short, 240 - 96)
        base = {pid: 40.0 for pid in "abcdef"}
        _, over, _ = rp.share_minutes(base, {pid: 45 for pid in "abcdef"})
        self.assertAlmostEqual(over, 30.0)

    def test_whole_minutes_add_up(self):
        values = {"a": 35.6, "b": 30.0, "c": 30.7, "d": 32.7, "e": 28.9, "f": 26.0, "g": 11.8, "h": 13.0, "i": 31.3}
        whole = rp.whole_minutes(values, 240)
        self.assertEqual(sum(whole.values()), 240)
        self.assertTrue(all(abs(whole[k] - values[k]) < 1 for k in values))


class PinnedPoolTests(unittest.TestCase):
    def test_no_pins_returns_the_same_pool(self):
        pool = pool_of({"a": 120.0, "b": 120.0})
        self.assertIs(rp.pinned_pool(pool, {}), pool)
        self.assertIs(pinned_game_pool({}, pool, "team_x", "g1"), pool)
        self.assertIs(pinned_game_pool({"_next_game_pins": {"team_x": {"game_id": "g0", "pins": {"a": 100}}}}, pool, "team_x", "g1"), pool)

    def test_pins_for_this_game_apply_with_the_ease_in_cap(self):
        pool = pool_of({"a": 36.0, "b": 30.0, "c": 31.0, "d": 33.0, "e": 31.0, "f": 26.0, "g": 13.0, "h": 28.0, "i": 12.0},
                       factors={"d": 0.878, "e": 0.977})
        canonical = {"_next_game_pins": {"team_x": {"game_id": "g1", "pins": {"a": 30, "i": 9}}}}
        out = pinned_game_pool(canonical, pool, "team_x", "g1")
        minutes = {item["player"]["id"]: item["minutes"] for item in out}
        self.assertAlmostEqual(sum(minutes.values()), 240.0, places=2)
        self.assertEqual((minutes["a"], minutes["i"]), (30.0, 9.0))
        self.assertAlmostEqual(minutes["d"], 33.0, places=3)
        self.assertTrue(out[0].get("gm_minutes"))

    def test_numbers_that_cannot_fit_leave_the_pool(self):
        pool = pool_of({"a": 30.0, "b": 30.0})
        self.assertIs(rp.pinned_pool(pool, {"a": 48}), pool)


def save_with(plans=None, next_game=None, played=()):
    return {"rotation_plans": {"t": {"plans": plans or [], "next_game": next_game}},
            "schedule_state": {"simulated_game_ids": list(played)}, "state": {"current_date": "2031-02-05"}}


def plan(pid, without, order, minutes=None):
    return {"id": pid, "name": pid, "without": without, "minutes": minutes or {}, "order": order}


class PlanChoiceTests(unittest.TestCase):
    usual = {"poole": 30.0, "kuz": 28.0, "fringe": 4.0, "bench": 12.0}
    roster = {"poole", "kuz", "fringe", "bench", "x"}

    def test_exact_match_then_most_specific_then_older(self):
        save = save_with([plan("p1", ["poole"], 0), plan("p2", ["poole", "kuz"], 1), plan("p3", ["kuz"], 2)])
        self.assertEqual(rp.choose_plan(save, "t", {"poole"}, self.roster, self.usual)["id"], "p1")
        self.assertEqual(rp.choose_plan(save, "t", {"poole", "kuz"}, self.roster, self.usual)["id"], "p2")
        # A fringe absence does not stop the exact match.
        self.assertEqual(rp.choose_plan(save, "t", {"poole", "fringe"}, self.roster, self.usual)["id"], "p1")
        # Poole, Kuzma and the bench player out: no exact plan; the one covering the most usual minutes.
        self.assertEqual(rp.choose_plan(save, "t", {"poole", "kuz", "bench"}, self.roster, self.usual)["id"], "p2")
        tie = save_with([plan("old", ["poole"], 0), plan("new", ["poole"], 1)])
        self.assertEqual(rp.choose_plan(tie, "t", {"poole"}, self.roster, self.usual)["id"], "old")
        self.assertIsNone(rp.choose_plan(save, "t", {"bench"}, self.roster, self.usual))

    def test_a_plan_naming_a_player_who_left_never_applies(self):
        save = save_with([plan("p1", ["poole"], 0)])
        self.assertIsNone(rp.choose_plan(save, "t", {"poole"}, self.roster - {"poole"}, self.usual))

    def test_the_gms_pick_for_the_game_wins_while_it_applies(self):
        nxt = {"game_id": "g1", "date": "2031-02-07", "plan": "p2", "pins": {}}
        save = save_with([plan("p1", ["poole"], 0), plan("p2", ["kuz"], 1)], nxt)
        self.assertEqual(rp.choose_plan(save, "t", {"poole", "kuz"}, self.roster, self.usual, "g1")["id"], "p2")
        nxt["plan"] = "healthy"
        self.assertIsNone(rp.choose_plan(save, "t", {"poole", "kuz"}, self.roster, self.usual, "g1"))


class NextGameEntryTests(unittest.TestCase):
    def test_expires_after_its_game_and_survives_a_reload(self):
        save = save_with()
        rp.set_next_game(save, "t", {"game_id": "g1", "date": "2031-02-07"}, pins={"a": 30})
        reloaded = json.loads(json.dumps(save))
        self.assertEqual(rp.next_game_entry(reloaded, "t")["pins"], {"a": 30})
        reloaded["schedule_state"]["simulated_game_ids"].append("g1")
        self.assertIsNone(rp.next_game_entry(reloaded, "t"))
        rp.clean_expired(reloaded, "t")
        self.assertIsNone(reloaded["rotation_plans"]["t"]["next_game"])

    def test_a_game_never_played_expires_once_its_day_has_passed(self):
        save = save_with()
        rp.set_next_game(save, "t", {"game_id": "g6", "date": "2031-02-07"}, plan="plan-1")   # a game 6 never needed
        save["state"]["current_date"] = "2031-02-07"
        self.assertIsNotNone(rp.next_game_entry(save, "t"))      # its day: still to come
        save["state"]["current_date"] = "2031-02-08"
        self.assertIsNone(rp.next_game_entry(save, "t"))
        rp.clean_expired(save, "t")
        self.assertIsNone(save["rotation_plans"]["t"]["next_game"])

    def test_clearing_numbers_and_plan_removes_the_entry(self):
        save = save_with()
        rp.set_next_game(save, "t", {"game_id": "g1", "date": "2031-02-07"}, pins={"a": 30})
        rp.set_next_game(save, "t", {"game_id": "g1", "date": "2031-02-07"}, pins={})
        self.assertIsNone(save["rotation_plans"]["t"]["next_game"])


class CreatePlanTests(unittest.TestCase):
    def setUp(self):
        self.canonical = {"players": [{"id": pid, "team_id": "t", "name": name} for pid, name in
                                      [("poole", "Jordan Poole"), ("kuz", "Kyle Kuzma"), ("a", "A One"), ("b", "B Two"),
                                       ("c", "C Three"), ("d", "D Four"), ("e", "E Five")]]}

    def test_absent_players_hold_zero_and_the_name_is_made(self):
        save = save_with()
        before = copy.deepcopy(save)
        minutes = {"poole": 0, "kuz": 40, "a": 40, "b": 40, "c": 40, "d": 40, "e": 40}
        made = rp.create_plan(self.canonical, save, "t", ["poole"], minutes)
        self.assertEqual(made["name"], "Without Poole")
        self.assertEqual(made["minutes"]["poole"], 0)
        self.assertEqual(sum(made["minutes"].values()), 240)
        # Creating a plan rests nobody: nothing but the plan list changed.
        self.assertEqual({k: v for k, v in save.items() if k != "rotation_plans"}, {k: v for k, v in before.items() if k != "rotation_plans"})
        with self.assertRaises(ValueError):
            rp.create_plan(self.canonical, save, "t", ["poole"], {"kuz": 100})
        rp.update_plan(save, "t", made["id"], name="Small ball")
        self.assertEqual(rp.plans_of(save, "t")[0]["name"], "Small ball")
        rp.update_plan(save, "t", made["id"], remove=True)
        self.assertEqual(rp.plans_of(save, "t"), [])

    def test_with_plan_view_uses_its_minutes_and_leaves_the_save(self):
        save = save_with([plan("p1", ["poole"], 0, {"poole": 0, "kuz": 48})])
        save["rotation_overrides"] = {"t": {"poole": 30}}
        view = rp.with_plan(save, "t", rp.plans_of(save, "t")[0])
        self.assertEqual(view["rotation_overrides"]["t"], {"poole": 0, "kuz": 48})
        self.assertEqual(save["rotation_overrides"]["t"], {"poole": 30})
        self.assertEqual(view["rotation_plans"]["t"]["plans"], [])


class SaveAsPlanTests(unittest.TestCase):
    def test_an_eased_player_is_saved_at_his_full_number_so_the_game_does_not_cut_twice(self):
        view = {"exact": {"a": 40.0, "b": 40.0, "c": 40.0, "d": 40.0, "e": 40.0, "reed": 26.4, "x": 13.6},
                "factors": {"reed": 0.88}, "pins": {}}
        minutes = rp.plan_minutes_from_game(view)
        self.assertEqual(sum(minutes.values()), 240)
        self.assertGreater(minutes["reed"], 27)            # about 30 before the ease-in, not the eased 26
        self.assertLessEqual(minutes["a"], 40)

    def test_the_gms_numbers_stay(self):
        view = {"exact": {"a": 30.0, "b": 50.0, "c": 40.0, "d": 40.0, "e": 40.0, "f": 40.0}, "factors": {}, "pins": {"a": 30}}
        self.assertEqual(rp.plan_minutes_from_game(view)["a"], 30)

    def test_the_plan_keeps_the_minutes_before_the_matchup_step(self):
        # The game nudged b up and c down for this opponent, and eased reed in; the plan keeps the numbers before both.
        view = {"exact": {"a": 40.0, "b": 44.0, "c": 36.0, "d": 40.0, "e": 40.0, "reed": 26.4, "x": 13.6},
                "planned": {"a": 40.0, "b": 40.0, "c": 40.0, "d": 40.0, "e": 40.0, "reed": 30.0, "x": 10.0},
                "factors": {"reed": 0.88}, "pins": {"x": 12}}
        minutes = rp.plan_minutes_from_game(view)
        self.assertEqual(sum(minutes.values()), 240)
        self.assertEqual(minutes["x"], 12)
        self.assertEqual(minutes["b"], minutes["c"])        # no matchup nudge held in the plan
        self.assertGreaterEqual(minutes["reed"], 29)


class AutoPinsTests(unittest.TestCase):
    def test_pinned_player_keeps_his_number_and_others_share(self):
        minutes = {"a": 36, "b": 35, "c": 34, "d": 32, "e": 31, "f": 20, "g": 18, "h": 16, "i": 12, "j": 6, "out": 0}
        available = set(minutes) - {"out"}
        pinned = _with_pins(minutes, {"f": 30}, available)
        self.assertEqual(pinned["f"], 30)
        self.assertEqual(sum(pinned.values()), 240)
        self.assertEqual(pinned["out"], 0)
        self.assertLess(pinned["a"], 36)
        # A pinned player who is out is left to the rule.
        self.assertEqual(_with_pins(minutes, {"out": 20}, available), minutes)


class StartersAfterMinutesTests(unittest.TestCase):
    def setUp(self):
        self.canonical = {"players": [
            {"id": "hali", "position": "PG", "height_inches": 77}, {"id": "vince", "position": "SG", "height_inches": 77},
            {"id": "aj", "position": "SF", "height_inches": 81}, {"id": "zuby", "position": "PF", "height_inches": 80},
            {"id": "ryan", "position": "C", "height_inches": 85}, {"id": "stef", "position": "PG-SG", "height_inches": 77},
            {"id": "rocco", "position": "C", "height_inches": 84}]}
        self.slots = {"1": "hali", "2": "vince", "3": "aj", "4": "zuby", "5": "ryan"}

    def test_a_round_trip_on_someone_else_keeps_the_five(self):
        before = {"hali": 22, "vince": 22, "aj": 22, "zuby": 22, "ryan": 22, "stef": 23, "rocco": 26}
        # +2 on Haliburton: the coach takes one minute from Williams Jr. and one from VanDijk.
        after = dict(before, hali=24, vince=21, rocco=25)
        five = starting_five_after_minutes(self.canonical, self.slots, before, after, set(), moved={"hali"})
        self.assertEqual(five, self.slots)
        # Without the list of moved players (older pages) the "already behind" rule still keeps the five.
        self.assertEqual(starting_five_after_minutes(self.canonical, self.slots, before, after, set()), self.slots)

    def test_the_gm_moving_a_reserve_past_a_starter_still_promotes(self):
        before = {"hali": 22, "vince": 22, "aj": 22, "zuby": 22, "ryan": 22, "stef": 20, "rocco": 20}
        after = dict(before, stef=30, vince=14)
        five = starting_five_after_minutes(self.canonical, self.slots, before, after, set(), moved={"stef"})
        self.assertIn("stef", five.values())


class StaleRestTests(unittest.TestCase):
    def test_a_rest_for_a_played_game_is_over_and_one_for_tonight_stays(self):
        save = {"state": {"current_date": "2031-02-05"}, "schedule_state": {"simulated_game_ids": ["g_done"]}}
        roster = [{"id": "a"}, {"id": "b"}, {"id": "c"}]
        health = {"a": {"player_id": "a", "rest_game_id": "g_done", "rest_date": "2031-02-05"},
                  "b": {"player_id": "b", "rest_game_id": "g_next", "rest_date": "2031-02-05"},
                  "c": {"player_id": "c", "rest_game_id": "g_old", "rest_date": "2031-02-03"}}
        clean = without_stale_rests(save, roster, health)
        self.assertNotIn("rest_game_id", clean["a"])
        self.assertEqual(clean["b"]["rest_game_id"], "g_next")
        self.assertNotIn("rest_game_id", clean["c"])
        self.assertIn("rest_game_id", health["a"])   # the save's own states are not changed
        plain = {"a": {"player_id": "a"}}
        self.assertIs(without_stale_rests(save, roster, plain), plain)   # nothing to clean: the same index, no copy


class PlanFiveTests(FiveFixture):
    """A plan's tab shows the five the game would start with the plan's players out (Short-handed showed Ejiofor and
    Kalkbrenner in the five as "Out in this plan")."""

    def plan_for(self, *without):
        return {"id": "plan-1", "name": "x", "without": list(without),
                "minutes": {pid: 0 if pid in without else row[2] for pid, row in FIVE_ROSTER.items()}}

    def test_never_starts_a_player_the_plan_marks_out(self):
        for without in (("pg",), ("center",), ("pg", "center"), ("guard2", "forward", "ware")):
            five = rp.plan_five(self.canonical, self.save, FIVE_TEAM, self.plan_for(*without))
            self.assertEqual(len(five), 5, without)
            self.assertEqual(len(set(five)), 5, without)
            self.assertFalse(set(five) & set(without), without)

    def test_matches_the_five_the_game_starts_with_those_players_out(self):
        for without in (("pg",), ("pg", "center"), ("guard2", "forward", "ware")):
            plan_five = rp.plan_five(self.canonical, self.save, FIVE_TEAM, self.plan_for(*without))
            game = dict(self.save, health_states=five_out(*without))
            slots = save_module.starting_lineup_slots(self.canonical, game, FIVE_TEAM, persist=False)
            self.assertEqual(plan_five, [slots[key] for key in sorted(slots, key=int)], without)

    def test_a_starter_the_plan_gives_no_minutes_does_not_start_as_in_the_game(self):
        plan = self.plan_for()
        plan["minutes"]["forward"] = 0          # healthy, in the GM's five, but the plan plays him for nothing
        five = rp.plan_five(self.canonical, self.save, FIVE_TEAM, plan)
        pool = [{"player": {"id": pid}, "minutes": value} for pid, value in plan["minutes"].items()]
        from nba_gm_data.sim import game_starters
        self.assertEqual(set(five), game_starters(pool, [GMS[k] for k in sorted(GMS)], "sandbox-sim"))
        self.assertNotIn("forward", five)
        self.assertEqual(five.index("ware"), 3)  # his place, taken by whoever plays most of the rest

    def test_the_saved_five_is_left_alone(self):
        before = copy.deepcopy(self.save["starting_lineups"])
        rp.plan_five(self.canonical, self.save, FIVE_TEAM, self.plan_for("pg", "center"))
        self.assertEqual(self.save["starting_lineups"], before)


class HumanTeamsOnlyTests(unittest.TestCase):
    """A team the GM left (now computer-run) does not keep playing his plans: the plans step is for human-run teams,
    and leaving a job clears them (job_market.clear_human_settings)."""

    def setUp(self):
        self.canonical = {"teams": [{"id": "me"}, {"id": "ai"}],
                          "players": [{"id": f"{team}{i}", "team_id": team, "minutes_projection": 24.0, "position": "SF"}
                                      for team in ("me", "ai") for i in range(10)]}
        plans = lambda pid: {"plans": [{"id": "plan-1", "name": "x", "without": [pid], "minutes": {}}], "next_game": None}
        self.save = {"meta": {"user_team_id": "me"}, "state": {"current_date": "2031-02-05"},
                     "health_states": [{"player_id": "ai0", "availability_status": "out"}, {"player_id": "me0", "availability_status": "out"}],
                     "rotation_plans": {"ai": plans("ai0"), "me": plans("me0")}}

    def test_only_the_gms_team_reads_its_plans(self):
        from unittest import mock
        asked = []
        with mock.patch.object(rp, "plan_for_projection", lambda canonical, save, team_id, *rest, **kw: asked.append(team_id)):
            save_module.team_rotation_projection(self.canonical, self.save, "ai", integer=True)
            save_module.team_rotation_projection(self.canonical, self.save, "me", integer=True)
        self.assertEqual(asked, ["me"])

    def test_leaving_the_job_clears_the_plans(self):
        from nba_gm_data.job_market import clear_human_settings
        removed = clear_human_settings(self.save, "me")
        self.assertNotIn("me", self.save["rotation_plans"])
        self.assertEqual(removed.get("rotation_plans"), 1)


class NextGameSaveTests(unittest.TestCase):
    """Next game changes are saved for the game the page shows; the numbers are checked against the game as it will
    be played (the plan picked for it included)."""

    def setUp(self):
        from unittest import mock
        from nba_gm_data import app_actions
        self.app = app_actions
        self.save = {"meta": {"user_team_id": "t"}, "state": {"current_date": "2031-02-05"}, "schedule_state": {"simulated_game_ids": []},
                     "rotation_plans": {"t": {"plans": [plan("plan-1", ["b"], 0, {"a": 40})],
                                              "next_game": {"game_id": "g1", "date": "2031-02-05", "plan": "plan-1", "pins": {}}}}}
        self.written, self.views = [], []
        team = {"id": "t", "abbrev": "T"}

        def fake_pregame(root, active, save, team_id, game=None):
            self.views.append(rp.next_game_entry(save, team_id))
            return {"base": {pid: 40.0 for pid in "acdefg"}, "caps": {}}
        for target, name, fake in ((app_actions, "load_save", lambda path: self.save),
                                   (app_actions, "ensure_league_save_defaults", lambda save, canonical: save),
                                   (app_actions, "canonical_with_save", lambda canonical, save: {"players": [{"id": pid, "team_id": "t"} for pid in "acdefg"]}),
                                   (app_actions, "resolve_team", lambda active, abbrev: team),
                                   (app_actions, "write_save", lambda path, save, **kw: self.written.append(True)),
                                   (app_actions, "_minutes_reply", lambda *args: {"rotation": {"rows": {}}}),
                                   (rp, "team_next_game", lambda root, active, save, team_id: {"game_id": "g1", "date": "2031-02-05", "opponent_team_id": "o"}),
                                   (rp, "pregame", fake_pregame)):
            patcher = mock.patch.object(target, name, fake)
            patcher.start()
            self.addCleanup(patcher.stop)

    def act(self, **payload):
        return self.app.rotation_plan_action(".", {}, "x", {"team": "T", "light": True, **payload})

    def test_a_game_that_tipped_off_meanwhile_saves_nothing(self):
        result = self.act(op="next_minutes", pins={"a": 30}, game_id="g0")
        self.assertEqual(result["status"], "blocked")
        self.assertTrue(result["stale_game"])
        self.assertIn("rotation", result)               # the chart's fields for the new next game
        self.assertEqual(self.written, [])
        self.assertEqual(self.act(op="pick", plan="healthy", game_id="g0")["status"], "blocked")

    def test_numbers_are_checked_with_the_plan_picked_for_the_game(self):
        result = self.act(op="next_minutes", pins={"a": 30}, game_id="g1")
        self.assertEqual(result["status"], "updated")
        self.assertEqual(self.views[-1]["plan"], "plan-1")   # the picked plan, not the automatic choice
        self.assertEqual(self.views[-1]["pins"], {})         # the new numbers replace the old ones
        self.assertEqual(self.save["rotation_plans"]["t"]["next_game"]["pins"], {"a": 30})


    def test_a_change_drops_players_who_left(self):
        self.save["rotation_overrides"] = {"t": {"a": 200, "gone": 40}}
        self.save["rotation_plans"]["t"]["plans"][0]["minutes"] = {"a": 40, "gone": 10}
        self.assertEqual(self.act(op="pick", plan="healthy", game_id="g1")["status"], "updated")
        self.assertEqual(self.save["rotation_overrides"]["t"], {"a": 200})
        self.assertEqual(self.save["rotation_plans"]["t"]["plans"][0]["minutes"], {"a": 40})
        self.assertEqual(self.save["rotation_plans"]["t"]["plans"][0]["without"], ["b"])   # b left too: still named, marked


class LiveNextGameTests(unittest.TestCase):
    """During a sim the Next game fields are worked out only on a day something they show can have changed."""

    def setUp(self):
        from unittest import mock
        self.calls = 0

        def fake_pregame(root, active, save, team_id, game=None):
            self.calls += 1
            return {"minutes": {"a": 30, "b": 0}, "parts": {}, "out": {"b": "injury"}, "base": {}, "caps": {},
                    "game": {"id": f"g{self.calls}"}, "five": ["a"], "limited": {}, "rust": {}, "pins": {}, "plan": None,
                    "choices": [], "picked": None}
        self.game = {"game_id": "g", "date": "2031-02-07", "opponent_team_id": "o"}
        patches = [mock.patch.object(rp, "pregame", fake_pregame),
                   mock.patch.object(rp, "team_next_game", lambda root, active, save, team_id: self.game),
                   mock.patch.object(save_module, "plan_list", lambda active, save, team_id: [])]
        for patcher in patches:
            patcher.start()
            self.addCleanup(patcher.stop)
        save_module._LIVE_NEXT["key"] = None
        self.save = {"meta": {"id": "s", "user_team_id": "t"}, "state": {"phase": "regular_season", "current_date": "2031-02-05"},
                     "health_states": [{"player_id": "b", "availability_status": "out", "current_injury_id": "i1"},
                                       {"player_id": "o1", "availability_status": "available"},
                                       {"player_id": "z1", "availability_status": "available"}]}
        self.active = {"players": [{"id": "a", "team_id": "t"}, {"id": "b", "team_id": "t"}, {"id": "o1", "team_id": "o"},
                                   {"id": "z1", "team_id": "z"}]}

    def day(self, games):
        rows = [{"id": "a", "games": games}, {"id": "b", "games": 0}]
        return rows, save_module.simulation_next_game_progress(".", self.active, self.save, rows)

    def test_first_day_then_only_after_a_game_or_a_health_change(self):
        rows, extra = self.day(10)
        self.assertEqual(self.calls, 1)
        self.assertEqual(extra["next_game_plan"]["game"]["id"], "g1")
        self.assertEqual(rows[0]["next_minutes"], 30)
        self.assertEqual(rows[1]["next_out"], "injury")
        rows, extra = self.day(10)                       # an off day: nothing
        self.assertEqual((self.calls, extra), (1, {}))
        self.assertNotIn("next_minutes", rows[0])
        self.day(11)                                     # the team played
        self.assertEqual(self.calls, 2)
        self.save["health_states"][0]["availability_status"] = "available"   # he is back
        self.day(11)
        self.assertEqual(self.calls, 3)
        self.day(11)
        self.assertEqual(self.calls, 3)

    def test_the_opponents_news_and_the_game_day_refresh_it(self):
        self.day(10)
        self.assertEqual(self.calls, 1)
        self.save["health_states"][2]["availability_status"] = "out"     # a team they do not play: nothing
        self.day(10)
        self.assertEqual(self.calls, 1)
        self.save["health_states"][1]["availability_status"] = "out"     # the next opponent's player is hurt
        self.day(10)
        self.assertEqual(self.calls, 2)
        self.save["state"]["current_date"] = "2031-02-06"                # a day closer: same game, nothing new
        self.day(10)
        self.assertEqual(self.calls, 2)
        self.save["state"]["current_date"] = "2031-02-07"                # game day: "tonight"
        self.day(10)
        self.assertEqual(self.calls, 3)
        self.game = {"game_id": "g2", "date": "2031-02-09", "opponent_team_id": "z"}   # another game (a playoff game not needed)
        self.day(10)
        self.assertEqual(self.calls, 4)



class PostseasonNextGameTests(unittest.TestCase):
    """Matrix finding (Dec 14): the Next game view found no game in the play-in or the playoffs. It now reads the
    save's postseason state: a game counts once it is scheduled, with the id, date and home team it will be played with."""

    def setUp(self):
        self.active = {"teams": [{"id": f"team_{abbrev.lower()}", "abbrev": abbrev} for abbrev in ("WAS", "CHA", "BOS", "MIA")],
                       "players": []}
        self.save = {"state": {"current_date": "2031-04-17", "phase": "playoffs"}, "schedule_state": {"simulated_game_ids": []},
                     "playoff_state": {"year": 2031, "round": "first_round", "status": "active", "games": [], "series": [
                         {"id": "s1", "round": "first_round", "team_ids": ["team_was", "team_cha"], "game_ids": [], "wins": {}},
                         {"id": "s2", "round": "first_round", "team_ids": ["team_bos", "team_mia"], "game_ids": [], "wins": {}}]}}

    def fixture_id(self, away, home, day, key):
        return save_module.playoff_game_fixture(self.active, away, home, day, key)["externalGameId"]

    def play(self, series, winner, game_id, day):
        series["game_ids"].append(game_id)
        series["wins"][winner] = series["wins"].get(winner, 0) + 1
        self.save["schedule_state"]["simulated_game_ids"].append(game_id)
        self.save["playoff_state"]["games"].append({"externalGameId": game_id, "gameDate": day})
        self.save["state"]["current_date"] = day

    def test_game_one_then_game_two_after_it_is_played(self):
        game = rp.postseason_next_game(self.active, self.save, "team_cha")
        self.assertEqual((game["date"], game["is_home"], game["opponent_team_id"]), ("2031-04-18", False, "team_was"))
        self.assertEqual(game["game_id"], self.fixture_id("team_cha", "team_was", "2031-04-18", "s1:g1"))
        series = self.save["playoff_state"]["series"][0]
        self.play(series, "team_was", game["game_id"], "2031-04-18")
        game2 = rp.postseason_next_game(self.active, self.save, "team_was")
        self.assertEqual((game2["date"], game2["is_home"]), ("2031-04-20", True))
        self.assertEqual(game2["game_id"], self.fixture_id("team_cha", "team_was", "2031-04-20", "s1:g2"))
        # The save is only read (the bracket repair and the play-in shift are worked out on a copy).
        self.assertNotIn("calendar_shift_days", series)

    def test_game_five_only_once_game_four_is_played_and_the_series_is_open(self):
        series = self.save["playoff_state"]["series"][0]
        # (The other series is over: a series behind the calendar moves the whole round, as save.simulate_playoff_day.)
        self.save["playoff_state"]["series"][1].update(status="completed", winner_team_id="team_bos")
        for number, winner in enumerate(["team_was", "team_was", "team_cha", "team_was"], start=1):
            self.play(series, winner, f"g{number}", f"2031-04-{16 + 2 * number}")
        game5 = rp.postseason_next_game(self.active, self.save, "team_was")
        self.assertEqual((game5["date"], game5["is_home"]), ("2031-04-26", True))
        self.play(series, "team_was", game5["game_id"], "2031-04-26")      # four wins: no game 6
        self.assertIsNone(rp.postseason_next_game(self.active, self.save, "team_was"))

    def test_a_pick_for_a_playoff_game_is_over_once_it_is_played(self):
        game = rp.postseason_next_game(self.active, self.save, "team_was")
        rp.set_next_game(self.save, "team_was", {"game_id": game["game_id"], "date": game["date"]}, plan="healthy", pins={"p": 30})
        self.assertEqual(rp.next_game_entry(self.save, "team_was")["game_id"], game["game_id"])
        self.play(self.save["playoff_state"]["series"][0], "team_was", game["game_id"], "2031-04-18")
        self.assertIsNone(rp.next_game_entry(self.save, "team_was"))

    def test_the_play_in_game_once_both_teams_are_known(self):
        self.save["state"]["current_date"] = "2031-04-12"
        self.save["playoff_state"].update(round="play_in", series=[], play_in={"east": {
            "teams": {"7": "team_was", "8": "team_cha", "9": "team_bos", "10": "team_mia"}, "games": [], "status": "active"}})
        game = rp.postseason_next_game(self.active, self.save, "team_cha")
        self.assertEqual((game["date"], game["opponent_team_id"], game["is_home"]), ("2031-04-13", "team_was", False))
        self.assertEqual(game["game_id"], self.fixture_id("team_cha", "team_was", "2031-04-13", "east:7v8"))
        self.assertIsNone(rp.postseason_next_game(self.active, self.save, "team_bos"))   # 9 v 10 is the next day
        self.assertNotIn("play_in_shift_days", self.save["playoff_state"])

    def test_team_next_game_turns_to_the_postseason_after_the_schedule(self):
        from unittest import mock
        with mock.patch.object(save_module, "next_team_games", lambda *args, **kwargs: []):
            game = rp.team_next_game(".", self.active, self.save, "team_was")
        self.assertEqual(game["game_id"], self.fixture_id("team_cha", "team_was", "2031-04-18", "s1:g1"))
        self.save["playoff_state"]["status"] = "completed"
        with mock.patch.object(save_module, "next_team_games", lambda *args, **kwargs: []):
            self.assertIsNone(rp.team_next_game(".", self.active, self.save, "team_was"))


class DepartedPlayerTests(unittest.TestCase):
    """Matrix finding (Dec 14): ids of players who left (traded, released) stayed in the plans, the Healthy minutes
    and the next game's numbers. They are dropped with the GM's next rotation change; a plan naming one as an absence
    stays, marked, and never applies."""

    def setUp(self):
        self.save = {"meta": {"user_team_id": "t"}, "state": {"current_date": "2031-02-05"}, "schedule_state": {"simulated_game_ids": []},
                     "rotation_overrides": {"t": {"a": 120, "b": 100, "gone": 20}},
                     "rotation_locked_player_ids": {"t": ["a", "b", "gone"]},
                     "rotation_plans": {"t": {"plans": [plan("p1", ["gone"], 0, {"a": 130, "b": 110, "gone": 0}),
                                                        plan("p2", ["b"], 1, {"a": 200, "gone": 40, "b": 0})],
                                              "next_game": {"game_id": "g1", "date": "2031-02-05", "plan": None, "pins": {"gone": 20, "a": 30}}}}}

    def test_dropped_from_minutes_and_numbers_but_the_absence_stays(self):
        self.assertEqual(rp.departed_ids(self.save, "t", {"a", "b"}), {"gone"})
        self.assertTrue(rp.drop_departed(self.save, "t", {"a", "b"}))
        self.assertEqual(self.save["rotation_overrides"]["t"], {"a": 120, "b": 100})
        self.assertEqual(self.save["rotation_locked_player_ids"]["t"], ["a", "b"])
        p1, p2 = self.save["rotation_plans"]["t"]["plans"]
        self.assertEqual((p1["without"], p1["minutes"]), (["gone"], {"a": 130, "b": 110}))
        self.assertEqual(p2["minutes"], {"a": 200, "b": 0})
        self.assertEqual(self.save["rotation_plans"]["t"]["next_game"]["pins"], {"a": 30})
        self.assertEqual(rp.departed_ids(self.save, "t", {"a", "b"}), {"gone"})     # only the marked absence
        self.assertFalse(rp.drop_departed(self.save, "t", {"a", "b"}))
        # The plan naming him never applies: with him gone and b out, the plan for b is the one.
        self.assertEqual(rp.choose_plan(self.save, "t", {"gone", "b"}, {"a", "b"}, {"gone": 30.0, "b": 30.0})["id"], "p2")

    def test_the_chart_marks_the_plan_and_never_sends_the_id(self):
        from unittest import mock
        active = {"players": [{"id": "a", "team_id": "t", "name": "Al A"}, {"id": "b", "team_id": "t", "name": "Bo B"},
                              {"id": "gone", "team_id": "o", "name": "Ryan Kalkbrenner"}]}
        with mock.patch.object(rp, "plan_five", lambda *args: []):
            rows = save_module.plan_list(active, self.save, "t")
        self.assertEqual(rows[0]["left"], "Kalkbrenner has left: this plan no longer applies")
        self.assertEqual(rows[0]["without"], [{"id": "gone", "name": "Ryan Kalkbrenner", "here": False}])
        self.assertIsNone(rows[1]["left"])
        self.assertTrue(all("gone" not in row["minutes"] for row in rows))
        self.assertEqual(rp.left_note(["Ryan Kalkbrenner", "Zuby Ejiofor"]), "Kalkbrenner and Ejiofor have left: this plan no longer applies")

    def test_the_minutes_without_the_id_are_the_same_minutes(self):
        canonical = {"teams": [{"id": "t"}], "players": [{"id": pid, "team_id": "t", "minutes_projection": 24.0, "position": "SF"}
                                                         for pid in ("a", "b", "c", "d", "e", "f", "g", "h", "i", "j")]}
        save = {"meta": {"user_team_id": "t"}, "state": {"current_date": "2031-02-05"}, "health_states": [],
                "rotation_overrides": {"t": {**{pid: 24 for pid in "abcdefghi"}, "gone": 24}}}
        before = save_module.team_rotation_projection(canonical, save, "t", integer=True)
        rp.drop_departed(save, "t", {player["id"] for player in canonical["players"]})
        self.assertEqual(save_module.team_rotation_projection(canonical, save, "t", integer=True), before)



class NewcomerMinutesTests(unittest.TestCase):
    """Matrix finding (Dec 14): a player who joined the team (trade, signing) showed 0 minutes on Healthy and Next game
    until his first game day, when save.seed_user_rotation_arrivals gives him the coach's minutes. The page now shows
    those minutes from the moment he joins (save.arrivals_view, display only)."""

    def setUp(self):
        positions = ["PG", "SG", "SF", "PF", "C", "PG", "SG", "SF", "PF", "C"]
        players = [{"id": f"p{i}", "team_id": "me", "minutes_projection": 30.0 - i * 2, "position": positions[i], "name": f"P {i}"}
                   for i in range(10)]
        players.append({"id": "new", "team_id": "me", "minutes_projection": 34.0, "position": "C", "name": "New Big"})
        players.append({"id": "gone", "team_id": "other", "minutes_projection": 28.0, "position": "C", "name": "Old Big"})
        self.canonical = {"teams": [{"id": "me"}, {"id": "other"}], "players": players}
        # The GM's Healthy minutes from before the trade ("gone" left, "new" came), kept in another order than the
        # roster's: the arrival's minutes come from trims of the biggest numbers, and ties go in roster order.
        minutes = {"gone": 4, "p9": 0, "p8": 10, "p7": 20, "p6": 28, "p5": 28, "p4": 30, "p3": 30, "p2": 30, "p1": 30, "p0": 30}
        self.save = {"meta": {"user_team_id": "me"}, "state": {"current_date": "2031-02-06", "phase": "regular_season"},
                     "schedule_state": {"simulated_game_ids": []}, "health_states": [],
                     "rotation_overrides": {"me": dict(minutes)}, "rotation_locked_player_ids": {"me": list(minutes)},
                     "rotation_plans": {"me": {"plans": [plan("plan-1", ["p0"], 0, {**{k: v for k, v in minutes.items() if k != "p0"}, "p0": 0, "p9": 34})],
                                               "next_game": None}}}

    def test_the_page_shows_what_his_first_game_day_gives_him(self):
        before = copy.deepcopy(self.save)
        chart = save_module.chart_health_view(self.save, "me", self.canonical)
        shown = save_module.rotation_plans(self.canonical, chart, "me")[1]
        tonight = save_module.team_rotation_projection(self.canonical, chart, "me", integer=True)
        self.assertEqual(self.save, before)                       # display only: the save is not changed
        # The game day: the health pass puts the GM's minutes in roster order (merge_health_results), play_day_games
        # seeds the arrival, then the game reads them.
        game_day = copy.deepcopy(self.save)
        save_module.normalize_user_rotation_for_injuries(game_day, self.canonical)
        self.assertTrue(save_module.seed_user_rotation_arrivals(self.canonical, game_day))
        self.assertEqual(shown, save_module.rotation_plans(self.canonical, game_day, "me")[1])
        self.assertEqual(tonight, save_module.team_rotation_projection(self.canonical, game_day, "me", integer=True))
        self.assertGreater(shown["new"], 0)
        self.assertEqual(sum(shown.values()), 240)
        unordered = copy.deepcopy(self.save)          # seeded without the health pass's order: other trims
        save_module.seed_user_rotation_arrivals(self.canonical, unordered)
        self.assertNotEqual(shown, save_module.rotation_plans(self.canonical, unordered, "me")[1])
        self.assertNotIn("gone", shown)
        # A plan still gives him nothing: arrivals never join a plan (the engine's own rule).
        self.assertNotIn("new", save_module.arrivals_view(self.canonical, self.save, "me")["rotation_plans"]["me"]["plans"][0]["minutes"])
        # The first Set saves what the page showed; his first game day then has nothing left to do.
        after_set = copy.deepcopy(self.save)
        after_set["rotation_overrides"]["me"] = {pid: int(value) for pid, value in shown.items()}
        self.assertFalse(save_module.seed_user_rotation_arrivals(self.canonical, after_set))
        self.assertEqual(save_module.rotation_plans(self.canonical, after_set, "me")[1], shown)

    def test_a_plan_for_an_injury_does_not_leave_him_at_zero(self):
        """Dec 2034 finding: with the "without p0" plan active and p0 hurt, the arrival was left out of the plan, got no
        cover and his seeded 0 was saved for good. He now gets the coach's minutes for the healthy team."""
        self.save["health_states"] = [{"player_id": "p0", "availability_status": "out", "current_injury_id": "i1"}]
        game_day = copy.deepcopy(self.save)
        self.assertTrue(save_module.seed_user_rotation_arrivals(self.canonical, game_day))
        saved = game_day["rotation_overrides"]["me"]
        self.assertGreater(saved["new"], 15)
        self.assertGreater(saved["p0"], 0)                       # the injury is not written into the saved minutes
        self.assertNotIn("gone", saved)

    def test_a_minute_the_gm_set_to_zero_stays_zero(self):
        self.save["rotation_overrides"]["me"]["p9"] = 0
        self.save["rotation_locked_player_ids"]["me"] = ["p9"]
        game_day = copy.deepcopy(self.save)
        save_module.seed_user_rotation_arrivals(self.canonical, game_day)
        self.assertEqual(game_day["rotation_overrides"]["me"]["p9"], 0)

    def test_minutes_the_gm_locked_are_trimmed_last(self):
        locked = {"p0", "p1", "p2", "p3"}
        self.save["rotation_locked_player_ids"]["me"] = sorted(locked)
        game_day = copy.deepcopy(self.save)
        save_module.seed_user_rotation_arrivals(self.canonical, game_day)
        saved = game_day["rotation_overrides"]["me"]
        self.assertTrue(all(saved[pid] == 30 for pid in locked))
        self.assertGreater(saved["new"], 0)

    def test_locked_minutes_are_trimmed_only_as_a_last_resort(self):
        """With every player locked there is nobody else to take minutes from: he still gets a place, and only then are
        locked minutes trimmed (the biggest first, one minute at a time, never below 8)."""
        self.save["rotation_locked_player_ids"]["me"] = [f"p{i}" for i in range(10)]
        game_day = copy.deepcopy(self.save)
        self.assertTrue(save_module.seed_user_rotation_arrivals(self.canonical, game_day))
        saved = game_day["rotation_overrides"]["me"]
        self.assertGreater(saved["new"], 0)
        self.assertTrue(all(value >= 8 or value == self.save["rotation_overrides"]["me"][pid] for pid, value in saved.items() if pid != "new"))

    def test_nothing_to_do_when_the_minutes_match_the_roster(self):
        self.save["rotation_overrides"]["me"] = {f"p{i}": 24 for i in range(10)} | {"new": 0}
        self.assertIs(save_module.arrivals_view(self.canonical, self.save, "me"), self.save)


if __name__ == "__main__":
    unittest.main()
