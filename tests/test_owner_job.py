"""Your owner, the job-security meter, being fired and hired again (OWNER-JOB-REPUTATION steps 4 and 5)."""

from __future__ import annotations

import os
import unittest
from unittest import mock

from nba_gm_data import general_managers as gm
from nba_gm_data import job_market, owner
from nba_gm_data.save import human_controlled_team_ids

from tests.test_general_managers import TEAMS, league_save


def started(meter: float = 60.0, plan: str = "playoffs") -> dict:
    save = league_save()
    gm.ensure_general_managers(save, {"teams": TEAMS})
    save["owner_confidence"] = {"team_bos": meter}
    state = owner.job(save)
    state["protected_until"] = "2025-26"
    state["plans"]["2026-27"] = {"season": "2026-27", "team_id": "team_bos", "expected_wins": 45.0, "chosen": plan,
                                 "chosen_by": "user", "options": [{"id": plan}], "money_line": None, "ask": None,
                                 "owner": {"favourites": [{"player_id": "p_star", "name": "Star Player", "why": "a franchise icon"}]},
                                 "result": None}
    return save


class OwnerTests(unittest.TestCase):
    def setUp(self):
        self._env = mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": ""})
        self._env.start()

    def tearDown(self):
        self._env.stop()

    def test_plans_follow_the_roster_and_the_owner(self):
        patient = {"patience": 70.0}
        impatient = {"patience": 30.0}
        self.assertEqual(owner.offered_plans(61, "peak", impatient), ["title", "conference_finals"])
        self.assertIn("develop", owner.offered_plans(36, "rebuilding", patient))
        self.assertNotIn("develop", owner.offered_plans(36, "middle", {"patience": 50.0}))
        self.assertEqual(owner.offered_plans(28, "rebuilding", impatient), ["play_in", "wins"])

    def test_off_switch_and_todays_engine(self):
        save = started()
        save["game_settings"] = {"owner_job": False}
        self.assertFalse(owner.enabled(save))
        self.assertIsNone(owner.move_meter(save, -20, "test", "test"))
        save = started()
        save["meta"]["game_engine"] = "current"
        self.assertFalse(owner.enabled(save))

    def test_the_switch_is_chosen_at_save_creation_and_settings_cannot_change_it(self):
        from nba_gm_data import app_actions
        for chosen in (True, False):
            save = started()
            save["game_settings"] = {"owner_job": chosen}
            with mock.patch.object(app_actions, "load_save", return_value=save), \
                 mock.patch.object(app_actions, "ensure_league_save_defaults", side_effect=lambda loaded, _canonical: loaded), \
                 mock.patch.object(app_actions, "write_save"):
                result = app_actions.update_game_settings_action({}, "unused.json", {"owner_job": not chosen, "sim_recap": False})
            self.assertEqual(result["game_settings"]["owner_job"], chosen)
            self.assertFalse(result["game_settings"]["sim_recap"])   # other settings still change
            self.assertEqual(owner.enabled(save), chosen)

    def test_meter_stages_are_announced_and_an_ultimatum_names_its_condition(self):
        save = started(meter=50.0)
        owner.move_meter(save, -10, "bad month", "month")
        self.assertEqual(owner.job(save)["stage"], "review")
        owner.move_meter(save, -15, "worse month", "month")
        state = owner.job(save)
        self.assertEqual(state["stage"], "ultimatum")
        self.assertEqual(state["ultimatum"]["target"], "Make the playoffs")
        self.assertTrue(any("Ultimatum" in n["headline"] for n in save["news_items"]))

    def test_a_protected_season_never_reaches_the_ultimatum(self):
        save = started(meter=40.0)
        owner.job(save)["protected_until"] = "2026-27"
        owner.move_meter(save, -40, "collapse", "month")
        self.assertGreaterEqual(owner.meter(save), owner.REVIEW)
        self.assertNotEqual(owner.job(save)["stage"], "ultimatum")

    def test_trading_the_favourite_costs_standing_unless_the_return_is_strong(self):
        save = started(meter=60.0)
        owner.favourite_traded(save, ["p_star"], 50.0, 70.0)
        self.assertEqual(owner.meter(save), 60.0)
        owner.favourite_traded(save, ["p_star"], 50.0, 40.0)
        self.assertLess(owner.meter(save), 60.0)

    def test_missing_the_ultimatum_gets_you_fired_and_the_team_becomes_an_ai_team(self):
        save = started(meter=20.0)
        state = owner.job(save)
        state["stage"] = "ultimatum"
        state["ultimatum"] = {"issued": "2026-12-01", "season": "2026-27", "target": "Make the playoffs",
                              "judged_by": "playoffs", "value": 1}
        save["rotation_overrides"] = {"team_bos": {"p1": 30}}
        save["team_trade_wants"] = {"team_bos": {"need": "guard"}}
        save["user_trade_offers"] = [{"id": "offer", "status": "pending", "to_team_id": "team_bos"}]
        result = owner.season_end({"teams": TEAMS}, save)
        self.assertEqual(result["fired"]["status"], "fired")
        self.assertTrue(save["meta"]["out_of_work"])
        self.assertNotIn("team_bos", human_controlled_team_ids(save))
        self.assertNotIn("team_bos", save["rotation_overrides"])
        self.assertNotIn("team_bos", save["team_trade_wants"])
        self.assertEqual(save["user_trade_offers"], [])
        self.assertNotEqual(save[gm.STORE]["teams"].get("team_bos"), gm.USER_PERSON_ID)
        self.assertIsNotNone(save[gm.STORE]["teams"].get("team_bos"))        # a new general manager took over

    def test_never_fired_without_an_ultimatum(self):
        save = started(meter=31.0)
        result = owner.season_end({"teams": TEAMS}, save)
        self.assertIsNone(result["fired"])
        self.assertFalse(save["meta"].get("out_of_work"))


class DevelopmentYearTests(unittest.TestCase):
    """A development year counts the young players' games and minutes for this team only (review finding 4)."""
    KIDS = ("kid1", "kid2")

    def setUp(self):
        self._env = mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": ""})
        self._env.start()
        self.addCleanup(self._env.stop)

    def play(self, save, team, games, start=0, minutes=25.0):
        from nba_gm_data.save import update_player_stats
        for n in range(start, start + games):
            for pid in self.KIDS:
                update_player_stats(save, {"player_id": pid, "player_name": pid, "team_id": team, "team_abbrev": team[-3:].upper(),
                                           "minutes": minutes, "points": 10}, {"externalGameId": f"g{n}", "gameDate": "2026-11-01"})

    def judged(self, save, team_now):
        """The whole year-end verdict, with the two 22-year-olds on ``team_now``."""
        plan = owner.job(save)["plans"]["2026-27"]
        plan["options"] = [owner.make_option("develop", 25.0)]
        plan["chosen"] = "develop"
        canonical = {"teams": TEAMS, "players": [{"id": pid, "name": pid, "age": 22, "team_id": team_now} for pid in self.KIDS]}
        with mock.patch("nba_gm_data.save.canonical_with_save", side_effect=lambda data, _save, **_k: data):
            owner.season_end(canonical, save)
        return plan["result"]["met"]

    def test_minutes_played_for_another_team_do_not_count(self):
        save = started()
        self.play(save, "team_sac", 40)
        self.assertFalse(self.judged(save, "team_bos"))      # traded for after the season: they never played here

    def test_a_deadline_arrival_counts_only_what_he_played_here(self):
        save = started()
        self.play(save, "team_sac", 50)
        self.play(save, "team_bos", 28, start=50)
        self.assertFalse(self.judged(save, "team_bos"))
        save = started()
        self.play(save, "team_sac", 50, minutes=10)
        self.play(save, "team_bos", 31, start=50)
        self.assertTrue(self.judged(save, "team_bos"))       # 25 a game here, 16 over the whole season

    def test_young_players_traded_away_later_still_count(self):
        save = started()
        self.play(save, "team_bos", 50)
        self.play(save, "team_sac", 30, start=50)
        self.assertTrue(self.judged(save, "team_sac"))

    def test_a_player_who_left_and_came_back(self):
        save = started()
        self.play(save, "team_bos", 20)
        self.play(save, "team_sac", 10, start=20)
        self.play(save, "team_bos", 20, start=30)
        self.assertTrue(self.judged(save, "team_bos"))
        self.assertEqual({"games": 40, "minutes": 1000.0}, save["player_season_stats"]["kid1"]["by_team"]["team_bos"])


class JobMarketTests(unittest.TestCase):
    def setUp(self):
        self._env = mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": ""})
        self._env.start()

    def tearDown(self):
        self._env.stop()

    def fired(self) -> dict:
        save = started()
        job_market.user_fired({"teams": TEAMS}, save, "test")
        return save

    def test_offers_follow_reputation_and_the_floor_guarantees_one(self):
        save = self.fired()
        with mock.patch.object(job_market, "team_bar", return_value=90.0):
            self.assertEqual(job_market.consider_openings(save, ["team_sac"]), [])
            save["meta"]["out_of_work"]["since"] = "2026-01-01"           # out of work for well over a year
            self.assertEqual(job_market.consider_openings(save, ["team_sac"]), ["team_sac"])
        with mock.patch.object(job_market, "team_bar", return_value=10.0):
            self.assertEqual(job_market.consider_openings(save, ["team_mia"]), ["team_mia"])

    def test_accepting_an_offer_points_the_save_at_the_new_team(self):
        save = self.fired()
        with mock.patch.object(job_market, "team_bar", return_value=10.0):
            job_market.consider_openings(save, ["team_sac"])
        old_gm = save[gm.STORE]["teams"].get("team_sac")
        result = job_market.answer_offer({"teams": TEAMS}, save, "team_sac", True)
        self.assertEqual(result["status"], "hired")
        self.assertEqual(save["meta"]["user_team_id"], "team_sac")
        self.assertNotIn("out_of_work", save["meta"])
        self.assertIn("team_sac", human_controlled_team_ids(save))
        self.assertEqual(save[gm.STORE]["teams"]["team_sac"], gm.USER_PERSON_ID)
        if old_gm:
            self.assertEqual(save[gm.STORE]["people"][old_gm]["status"], "available")
        self.assertEqual(save["owner_confidence"]["team_sac"], owner.START_METER)
        self.assertEqual(owner.job(save)["stage"], "secure")

    def test_an_unanswered_offer_expires_and_the_team_hires_elsewhere(self):
        save = self.fired()
        with mock.patch.object(job_market, "team_bar", return_value=10.0):
            job_market.consider_openings(save, ["team_sac"])
        save[gm.STORE]["teams"].pop("team_sac", None)
        save["state"]["current_date"] = "2027-07-30"
        job_market.daily_check({"teams": TEAMS}, save)
        self.assertEqual(save["meta"]["out_of_work"]["offers"][0]["status"], "expired")
        self.assertIn("team_sac", save[gm.STORE]["teams"])


if __name__ == "__main__":
    unittest.main()


class SummerOrderTests(unittest.TestCase):
    def setUp(self):
        self._env = mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": ""})
        self._env.start()

    def tearDown(self):
        self._env.stop()

    def test_fired_at_seasons_end_you_hear_about_this_summers_openings(self):
        save = started(meter=20.0)
        state = owner.job(save)
        state["stage"] = "ultimatum"
        state["ultimatum"] = {"issued": "2026-12-01", "season": "2026-27", "target": "Make the playoffs",
                              "judged_by": "playoffs", "value": 1}
        canonical = {"teams": TEAMS}
        with mock.patch.object(gm, "firing_chance", side_effect=lambda gap, **k: 1.0 if gap < -20 else 0.0), \
                mock.patch.object(gm, "retire_chance", return_value=0.0), \
                mock.patch.object(job_market, "team_bar", return_value=10.0):
            gm.season_review(canonical, save, 7, between=lambda: owner.season_end(canonical, save))
        offers = save["meta"]["out_of_work"]["offers"]
        self.assertEqual([o["team_id"] for o in offers], ["team_sac"])
        self.assertNotIn("team_sac", save[gm.STORE]["teams"])        # waiting for your answer
        bos = save[gm.STORE]["teams"]["team_bos"]                     # your old job went to someone, who kept it
        self.assertNotEqual(bos, gm.USER_PERSON_ID)
        you = save[gm.STORE]["people"][gm.USER_PERSON_ID]
        self.assertEqual(you["record"][-1]["team_id"], "team_bos")    # your last season counts in your record


class BetweenJobsQuietTests(unittest.TestCase):
    def test_no_press_conferences_or_roster_reminders_for_the_old_team(self):
        from nba_gm_data.save import queue_aggregated_press_event
        save = league_save()
        save["meta"]["out_of_work"] = {"since": "2027-01-12", "from_team_id": "team_bos", "offers": []}
        self.assertIsNone(queue_aggregated_press_event(save, "trade", "BOS trades a guard", ["team_bos"]))
        self.assertEqual(save.get("pending_press_events") or [], [])


class PlanAndOfferFixTests(unittest.TestCase):
    """Found by the career run (scripts/probe_owner_career.py, 2026-12-01)."""

    def setUp(self):
        self._env = mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": ""})
        self._env.start()

    def tearDown(self):
        self._env.stop()

    def test_a_weak_team_is_asked_to_beat_its_forecast_not_to_reach_the_play_in(self):
        self.assertEqual(owner.offered_plans(30, "middle", {"patience": 30.0}), ["play_in", "wins"])
        self.assertEqual(owner.offered_plans(30, "middle", {"patience": 50.0}), ["wins", "develop"])
        option = owner.make_option("wins", 30.2)
        self.assertEqual((option["label"], option["value"]), ("Win at least 33 games", 33))

    def test_one_missed_season_moves_you_about_one_stage(self):
        save = started(meter=46.0, plan="play_in")
        save["team_records"]["team_bos"] = {"wins": 35, "losses": 47}
        save["playoff_state"]["series"] = []
        owner.season_end({"teams": TEAMS}, save)
        self.assertEqual(owner.job(save)["stage"], "review")

    def test_accepting_one_offer_releases_the_other_waiting_jobs(self):
        save = started()
        job_market.user_fired({"teams": TEAMS}, save, "test")
        for team_id in ("team_sac", "team_mia"):
            save[gm.STORE]["teams"].pop(team_id, None)
        with mock.patch.object(job_market, "team_bar", return_value=10.0):
            job_market.consider_openings(save, ["team_sac", "team_mia"])
        job_market.answer_offer({"teams": TEAMS}, save, "team_sac", True)
        self.assertIn("team_mia", save[gm.STORE]["teams"])
        self.assertNotEqual(save[gm.STORE]["teams"]["team_mia"], gm.USER_PERSON_ID)


class OwnerFollowupTests(unittest.TestCase):
    """The user's follow-ups of 2026-12-01 (OWNER-FOLLOWUPS): press conferences removed, the meter's start."""

    def setUp(self):
        self._env = mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": ""})
        self._env.start()

    def tearDown(self):
        self._env.stop()

    def test_press_conferences_are_removed_and_never_queue(self):
        from nba_gm_data.save import press_conferences_enabled, queue_aggregated_press_event
        save = league_save()
        save["game_settings"] = {"press_conferences_enabled": True}     # an old setting cannot bring them back
        self.assertFalse(press_conferences_enabled(save))
        self.assertIsNone(queue_aggregated_press_event(save, "trade", "BOS trades a guard", ["team_bos"]))
        self.assertEqual(save.get("pending_press_events") or [], [])

    def test_a_new_save_starts_the_meter_at_the_honeymoon(self):
        save = league_save()
        save["owner_confidence"] = {"team_bos": 56.0, "team_sac": 55.0}
        gm.ensure_general_managers(save, {"teams": TEAMS})
        self.assertEqual(save["owner_confidence"]["team_bos"], owner.START_METER)
        self.assertEqual(save["owner_confidence"]["team_sac"], 55.0)       # AI teams untouched

    def test_first_meeting_moves_the_start_once_by_owner_and_roster(self):
        self.assertEqual(owner.first_meeting_steps({"patience": 50.0}, 45.0), [])
        steps = owner.first_meeting_steps({"patience": 70.0}, 28.0)
        self.assertEqual(sum(d for d, _ in steps), owner.FIRST_MEETING_PATIENT + owner.FIRST_MEETING_WEAK_ROSTER)
        steps = owner.first_meeting_steps({"patience": 30.0}, 58.0)
        self.assertEqual(sum(d for d, _ in steps), -owner.FIRST_MEETING_PATIENT + owner.FIRST_MEETING_CONTENDER)
        save = started(meter=owner.START_METER)
        state = owner.job(save)
        state["job_started"] = "2026-27"
        owner.first_meeting(save, state, "2026-27", {"patience": 70.0}, 28.0, "2026-10-21")
        self.assertEqual(owner.meter(save), owner.START_METER + 8.0)
        self.assertEqual(state["events"][-1]["kind"], "first_meeting")
        owner.first_meeting(save, state, "2026-27", {"patience": 70.0}, 28.0, "2026-10-22")
        self.assertEqual(owner.meter(save), owner.START_METER + 8.0)       # once per job
        state.pop("first_meeting_done")
        owner.first_meeting(save, state, "2027-28", {"patience": 70.0}, 28.0, "2027-10-21")
        self.assertEqual(owner.meter(save), owner.START_METER + 8.0)       # only in the job's first season

    def test_job_security_summary_only_when_the_meter_moves(self):
        from nba_gm_data.save import job_security_summary
        save = started(meter=40.0)
        owner.job(save)["stage"] = "review"
        self.assertEqual(job_security_summary(save, "team_bos"), {"value": 40.0, "stage": "review"})
        self.assertIsNone(job_security_summary(save, "team_sac"))
        save["game_settings"] = {"owner_job": False}
        self.assertIsNone(job_security_summary(save, "team_bos"))
        save = started()
        save["meta"]["game_engine"] = "current"
        self.assertIsNone(job_security_summary(save, "team_bos"))
