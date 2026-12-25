"""PASS 12: the owner's one January talk (no season simulated)."""
import unittest
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import owner
from nba_gm_data import save as sv
from nba_gm_data.sim_watch import talk_stops
from nba_gm_data.simulation_progress import SimulationStop, progress_listener

TEAM, SEASON = "team_probe", "2026-27"


def career(wins=10, losses=27, patience=70.0, plan_ids=("playoff_round", "playoffs", "play_in"), chosen="playoffs",
           states=()):
    players = {f"p{i}": 8.0 - i for i in range(3)}
    save = {"meta": {"user_team_id": TEAM, "season": SEASON}, "game_settings": {}, "owner_confidence": {TEAM: 66.0},
            "state": {"current_date": "2027-01-10"}, "team_records": {TEAM: {"wins": wins, "losses": losses}},
            "staff_season_expectations": {SEASON: {TEAM: {"key_players": players}}},
            "staff_preseason_expectations": {SEASON: {TEAM: 0.5}}, "health_states": list(states)}
    owner.job(save)["plans"][SEASON] = {
        "season": SEASON, "expected_wins": 41.0, "chosen": chosen, "money_line": None, "result": None,
        "options": [owner.make_option(p, 41.0) for p in plan_ids], "owner": {"patience": patience, "favourites": []}}
    return save


class OwnerTalkTests(unittest.TestCase):
    def setUp(self):
        for target, value in (("nba_gm_data.owner.enabled", lambda _s: True),
                              ("nba_gm_data.save.add_news", lambda *a, **k: None)):
            patcher = patch(target, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def offer(self, save, day="2027-01-10"):
        return owner.offer_talk({"players": [{"id": "p0", "name": "Star Man"}]}, save, day)

    def test_no_talk_unless_the_season_has_changed_and_only_in_the_window(self):
        self.assertIsNone(self.offer(career(wins=19, losses=18)))
        self.assertIsNone(self.offer(career(), day="2027-01-04"))
        self.assertIsNone(self.offer(career(), day="2027-01-26"))
        self.assertIsNone(self.offer(career(chosen="play_in")))      # nothing lower to ask for
        save = career()
        first = self.offer(save)
        self.assertEqual(("behind", "playoffs", "play_in"), (first["kind"], first["from"], first["to"]))
        self.assertIs(first, self.offer(save, day="2027-01-20"))     # once a season

    def test_the_talk_for_being_behind_comes_only_when_the_owner_would_agree(self):
        for patience, offered in ((70.0, True), (50.0, False), (30.0, False)):
            self.assertEqual(offered, bool(self.offer(career(patience=patience))), patience)
        out = [{"player_id": "p0", "availability_status": "out", "return_date": "2027-07-01", "games_missed": 20}]
        save = career(patience=30.0, states=out)
        self.offer(save)
        talk = owner.answer_talk(save, True)["talk"]
        self.assertEqual(("yes", "Agreed. Nobody planned on losing Star Man."), (talk["answer"], talk["reply"]))
        save = career(patience=70.0, states=out)
        owner.job(save)["stage"] = "ultimatum"
        self.assertIsNone(self.offer(save))

    def test_asking_and_being_refused_or_holding_changes_nothing(self):
        for ask in (False,):
            save = career(patience=70.0)
            self.offer(save)
            owner.answer_talk(save, ask)
            self.assertEqual("playoffs", owner.job(save)["plans"][SEASON]["chosen"])
            self.assertEqual(66.0, owner.meter(save))
            self.assertEqual("blocked", owner.answer_talk(save, ask)["status"])

    def test_the_price_of_a_lowered_and_a_raised_plan(self):
        playoffs, play_in, round_one = ("playoffs", 1), ("seed", 10), ("series_wins", 1)
        lowered = career(patience=70.0)
        self.offer(lowered)
        owner.answer_talk(lowered, True)
        self.assertEqual("playoffs", owner.opening_plan(owner.job(lowered)["plans"][SEASON])["id"])
        with patch.object(owner, "move_meter") as move, patch.object(owner, "plan_met", lambda _s, _t, k, v: (k, v) == play_in), \
                patch("nba_gm_data.coach_review.team_review", lambda *a: {"gap": 0.0}):
            owner.season_end({}, lowered)
        self.assertEqual(owner.LOWERED_MET_POINTS, move.call_args_list[0].args[1])
        for met, points in (({playoffs, round_one}, 14.0), ({playoffs}, -12.0), (set(), -13.0)):
            raised = career(wins=30, losses=7, patience=70.0)
            self.offer(raised)
            owner.answer_talk(raised, True)
            with patch.object(owner, "move_meter") as move:
                with patch.object(owner, "plan_met", lambda _s, _t, k, v, met=met: (k, v) in met), \
                        patch("nba_gm_data.coach_review.team_review", lambda *a: {"gap": 0.0}):
                    owner.season_end({}, raised)
            self.assertEqual(points, move.call_args_list[0].args[1], met)

    def test_a_promise_buys_one_step_on_the_money_line_and_the_top_plan_gets_no_talk(self):
        for spending, after in (("frugal", "near_tax"), ("normal", None)):
            save = career(wins=30, losses=7)
            plan = owner.job(save)["plans"][SEASON]
            plan["money_line"] = owner.money_line({"spending": spending})
            self.offer(save)
            owner.answer_talk(save, True)
            self.assertEqual(after, (plan["money_line"] or {}).get("kind"), spending)
        held = career(wins=30, losses=7)
        plan = owner.job(held)["plans"][SEASON]
        plan["money_line"] = owner.money_line({"spending": "frugal"})
        self.offer(held)
        owner.answer_talk(held, False)
        self.assertEqual("under_tax", plan["money_line"]["kind"])
        self.assertIsNone(self.offer(career(wins=30, losses=7, chosen="playoff_round")))

    def test_nothing_to_win_means_no_talk_for_being_ahead(self):
        for meter, line, offered in ((85.0, None, False), (84.0, None, True), (100.0, "frugal", True)):
            save = career(wins=30, losses=7)
            save["owner_confidence"][TEAM] = meter
            if line:
                owner.job(save)["plans"][SEASON]["money_line"] = owner.money_line({"spending": line})
            self.assertEqual(offered, bool(self.offer(save)), (meter, line))

    def test_the_buttons_say_the_terms_before_the_click(self):
        save = career()
        self.offer(save)
        view = owner.status_view(save)["talk"]
        self.assertEqual("Ask for: reach the play-in", view["ask"]["label"])
        self.assertEqual("Meeting it counts for less.", view["ask"]["note"])
        self.assertTrue(owner.talk_waiting(save))
        answered = owner.answer_talk(save, True)["talk"]
        self.assertEqual("yes", answered["answer"])
        self.assertFalse(owner.talk_waiting(save))
        self.assertIn("the owner agreed", owner.talk_story(save)["line"])

    def test_the_trade_room_line_uses_the_judgement_of_the_trade_itself(self):
        save = career()
        owner.job(save)["plans"][SEASON]["owner"]["favourites"] = [{"player_id": "p0", "name": "Star Man"}]
        deal = lambda incoming: {"evaluations": [{"perspective_team_id": TEAM, "outgoing_value": 100.0, "incoming_value": incoming}]}
        flows = [(TEAM, [{"kind": "player", "id": "p0"}], [])]
        with patch("nba_gm_data.transactions.trade_team_flows", lambda _p: flows):
            self.assertEqual(["p0"], [w["player_id"] for w in owner.trade_warnings(save, deal(90.0))])
            self.assertEqual([], owner.trade_warnings(save, deal(115.0)))
            with patch("nba_gm_data.player_people.asked_to_leave", lambda *_a: True):
                self.assertEqual([], owner.trade_warnings(save, deal(90.0)))
                self.assertEqual([], owner.costly_favourites(save, TEAM))


class OwnerTalkStopTests(unittest.TestCase):
    """The real day loop and the real offer; only the day's basketball is left out."""

    def setUp(self):
        for target, value in (("nba_gm_data.owner.enabled", lambda _s: True),
                              ("nba_gm_data.save.add_news", lambda *a, **k: None),
                              ("nba_gm_data.save_recovery.headless_run", lambda: False),
                              ("nba_gm_data.save.write_save", lambda *a, **k: None),
                              ("nba_gm_data.save.guard_required_phase_actions", lambda *a, **k: None)):
            patcher = patch(target, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def january(self, wins=10, losses=27):
        save = career(wins, losses)
        save.update(version=sv.SAVE_VERSION, schedule_state={"simulated_game_ids": []}, applied_development_months=[])
        save["meta"].update(seed=17, user_team_id=TEAM)
        save["state"] = {"current_date": "2027-01-01", "phase": "regular_season"}
        return save

    def sim(self, save, watched):
        def day(root, canonical, path, save, current, target, seed):
            sv.set_save_date_phase(save, target)
            owner.offer_talk({"players": []}, save, target)
            return {"ai_applied_count": 0, "inseason_free_agent_signings": 0}

        def run():
            result = sv.advance_save(Path("."), {}, Path("unused.json"), to_date="2027-01-31", prepared_save=save)
            return result["through_date"], [row["id"] for row in talk_stops()]

        with patch.object(sv, "advance_save_day", side_effect=day):
            if not watched:
                return run()
            with progress_listener(lambda _event: None, stop_event=SimulationStop()):
                return run()

    def talk(self, save):
        return owner.job(save)["plans"][SEASON].get("talk")

    def test_a_watched_month_stops_on_the_day_of_the_talk_and_only_once(self):
        watched = self.january()
        self.assertEqual(("2027-01-05", ["owner|2027-01-05"]), self.sim(watched, True))
        self.assertEqual(("2027-01-31", []), self.sim(watched, True))     # unanswered: no second stop
        scripted = self.january()
        self.assertEqual("2027-01-31", self.sim(scripted, False)[0])
        self.assertEqual(self.talk(watched), self.talk(scripted))

    def test_a_season_with_no_talk_stops_nowhere_new(self):
        save = self.january(wins=19, losses=18)
        self.assertEqual(("2027-01-31", []), self.sim(save, True))
        self.assertIsNone(self.talk(save))


if __name__ == "__main__":
    unittest.main()
