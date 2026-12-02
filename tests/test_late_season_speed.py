"""LATE-SEASON-SPEED: the headless switch for scripted runs, and the roster check's player copies."""
from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from nba_gm_data import save as save_module
from nba_gm_data import save_recovery
from nba_gm_data.save import _AdvanceRuntimeState, active_players_for_roster_checks


class HeadlessSwitchTests(unittest.TestCase):
    def test_off_unless_the_runner_sets_it(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("NBA_GM_HEADLESS", None)
            self.assertFalse(save_recovery.headless_run())
            os.environ["NBA_GM_HEADLESS"] = "0"
            self.assertFalse(save_recovery.headless_run())
            os.environ["NBA_GM_HEADLESS"] = "1"
            self.assertTrue(save_recovery.headless_run())

    def test_headless_run_writes_no_previous_save_backup(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "career.json"
            target.write_text("{}", encoding="utf-8")
            with mock.patch.dict(os.environ, {"NBA_GM_HEADLESS": "1"}):
                save_recovery.preserve_previous_save(target)
            self.assertFalse(save_recovery.previous_backup_path(target).exists())


class RosterCheckPlayersTests(unittest.TestCase):
    def test_returns_rostered_players_with_overrides_applied_and_leaves_inputs_alone(self) -> None:
        canonical = {
            "teams": [{"id": "team_a", "abbrev": "AAA"}, {"id": "team_b", "abbrev": "BBB"}],
            "players": [
                {"id": "p1", "team_id": "team_a", "team_abbrev": "AAA"},
                {"id": "p2", "team_id": "team_a", "team_abbrev": "AAA"},     # released by an override
                {"id": "p3", "team_id": None, "team_abbrev": "FA"},          # signed by an override
                {"id": "p4", "team_id": "team_b", "team_abbrev": "BBB"},     # retired
            ],
        }
        save = {
            "retired_player_ids": ["p4", "g2"],
            "roster_overrides": {"p2": None, "p3": "team_b", "g1": "team_a"},
            "generated_players": [
                {"id": "g1", "team_id": None, "team_abbrev": "FA"},
                {"id": "g2", "team_id": "team_a", "team_abbrev": "AAA"},     # retired
                {"id": "g3", "team_id": None, "team_abbrev": "FA"},          # never signed
                {"id": "p1", "team_id": "team_b", "team_abbrev": "BBB"},     # a starting-universe id wins over a made-up row
                {"id": "g1", "team_id": "team_b", "team_abbrev": "BBB"},     # a repeated made-up row is ignored
            ],
        }
        players = active_players_for_roster_checks(canonical, save)
        self.assertEqual(
            [(p["id"], p["team_id"], p["team_abbrev"]) for p in players],
            [("p1", "team_a", "AAA"), ("p3", "team_b", "BBB"), ("g1", "team_a", "AAA")],
        )
        players[0]["team_id"] = "changed"
        self.assertEqual(canonical["players"][0]["team_id"], "team_a")
        self.assertIsNone(save["generated_players"][0]["team_id"])


class RememberedInputsTests(unittest.TestCase):
    """The league is reused tomorrow only if no input changed; unchanged tables keep yesterday's private copy."""

    def _save(self) -> dict:
        return {
            "state": {"phase": "regular_season", "current_date": "2026-11-03"}, "meta": {"season": "2026-27"},
            "generated_traits": [{"player_id": "g1", "trait_key": "speed", "value": 61.0}],
            "contract_overrides": {"p1": {"team_id": "team_a", "seasons": [{"season": "2026-27", "salary": 5.0}]}},
        }

    def test_same_answer_as_a_full_copy_and_only_changed_tables_are_copied_again(self) -> None:
        state = _AdvanceRuntimeState()
        save = self._save()
        state.remember({"players": []}, save)
        first = state.inputs
        self.assertEqual(first, state._inputs(save))
        self.assertIsNot(first[3]["generated_traits"], save["generated_traits"])      # a private copy, not the save's

        copied: list[set[str]] = []
        real = save_module._copy_runtime_tree
        with mock.patch.object(save_module, "_copy_runtime_tree",
                               side_effect=lambda value: (copied.append(set(value)), real(value))[1]):
            save["contract_overrides"]["p1"]["seasons"][0]["salary"] = 6.0             # edited in place, deep inside
            state.remember({"players": []}, save, isolate=False)
        self.assertEqual(copied, [{"contract_overrides"}])
        second = state.inputs
        self.assertEqual(second, state._inputs(save))
        self.assertNotEqual(second, first)
        self.assertIs(second[3]["generated_traits"], first[3]["generated_traits"])

    def test_a_later_change_to_the_save_is_still_noticed(self) -> None:
        state = _AdvanceRuntimeState()
        save = self._save()
        state.remember({"players": []}, save)
        self.assertIsNotNone(state.take(save))
        state.remember({"players": []}, save)
        save["generated_traits"][0]["value"] = 62.0
        self.assertIsNone(state.take(save))
        state.remember({"players": []}, save)
        self.assertIsNotNone(state.take(save))


class PostseasonViewTests(unittest.TestCase):
    """Playoff games share the day's league while nothing a rebuild reads has changed."""

    def _save(self, phase: str = "playoffs", day: str = "2027-05-03") -> dict:
        return {"state": {"phase": phase, "current_date": day}, "meta": {"season": "2026-27"},
                "roster_overrides": {"p1": "team_a"}, "cap_ledger": {"seasons": {}}, "team_records": {"team_a": {"wins": 1}}}

    def test_kept_only_in_the_postseason_and_handed_out_once(self) -> None:
        state = _AdvanceRuntimeState()
        league = {"players": []}
        state.keep_view(league, self._save("regular_season", "2027-01-03"))
        self.assertIsNone(state.take_view(self._save("regular_season", "2027-01-03")))
        save = self._save()
        state.keep_view(league, save)
        self.assertIs(state.take_view(save), league)
        self.assertIsNone(state.take_view(save))

    def test_tables_the_refresh_recopies_do_not_force_a_rebuild(self) -> None:
        state = _AdvanceRuntimeState()
        save = self._save()
        state.keep_view({"players": []}, save)
        save["team_records"]["team_a"]["wins"] = 2          # a game result
        save["state"]["current_date"] = "2027-05-04"        # the next day
        self.assertIsNotNone(state.take_view(save))

    def test_any_rebuild_input_changing_forces_a_rebuild(self) -> None:
        changes = {
            "a roster move": lambda s: s["roster_overrides"].update(p2="team_b"),
            "a hard cap triggered": lambda s: s["cap_ledger"]["seasons"].update({"2026-27": {"team_a": {"hard_cap": {"amount": 1}}}}),
            "an option decision": lambda s: s.update(offseason_decisions={"options": {"x": {"status": "declined"}}}),
            "the phase": lambda s: s["state"].update(phase="play_in"),
            "picks expiring on July 1": lambda s: s["state"].update(current_date="2027-07-01"),
        }
        for label, change in changes.items():
            with self.subTest(label):
                state = _AdvanceRuntimeState()
                save = self._save()
                state.keep_view({"players": []}, save)
                change(save)
                self.assertIsNone(state.take_view(save))


class PackedStoreTests(unittest.TestCase):
    """Made-up players' stored ratings: older records are packed, never lost."""

    def test_old_records_are_packed_and_come_back_with_the_same_content(self) -> None:
        from nba_gm_data.ratings_model import _PackedStore
        store = _PackedStore(limit=2)
        records = {("p%d" % i, "k"): {"F01.execution": {"grade": 50.0 + i, "evidence": [{"notes": "n" * 50}]}} for i in range(4)}
        for key, value in records.items():
            store[key] = value
        self.assertEqual(len(store), 4)
        self.assertEqual(len(store.packed), 2)
        for key, value in records.items():
            self.assertIn(key, store)
            self.assertEqual(store.get(key), value)
            self.assertEqual(store[key], value)
        self.assertIsNone(store.get(("nobody", "k")))
        with self.assertRaises(KeyError):
            store[("nobody", "k")]

    def test_a_record_a_league_was_just_built_with_stays_live(self) -> None:
        from nba_gm_data.ratings_model import _PackedStore
        store = _PackedStore(limit=2)
        store["a"] = {"v": 1}
        store["b"] = {"v": 2}
        kept = store.get("a")
        store.touch("a")
        store["c"] = {"v": 3}
        self.assertIs(store.get("a"), kept)                 # still the live object
        self.assertIn("b", store.packed)
        store.clear()
        self.assertEqual(len(store), 0)
        self.assertNotIn("b", store)


if __name__ == "__main__":
    unittest.main()


class TeamBooksTests(unittest.TestCase):
    """The hard-cap check on an extension offer reads one team's books without rebuilding the league. It must give
    the answer a full rebuild gives."""

    @classmethod
    def setUpClass(cls) -> None:
        from nba_gm_data.app_actions import load_app_canonical
        cls.root = Path(__file__).resolve().parents[1]
        cls.tmp = tempfile.TemporaryDirectory()
        cls.canonical = load_app_canonical(cls.root)
        cls.save = save_module.create_league_save(cls.root, cls.canonical, "GSW", Path(cls.tmp.name) / "base.json", seed=17)
        league = save_module.canonical_with_save(cls.canonical, cls.save)
        cls.teams = sorted(team["id"] for team in league["teams"])
        cls.rostered = sorted((p for p in league["players"] if p.get("team_id")), key=lambda p: p["id"])
        # A career in progress: a trade, a signing the save wrote, a retirement.
        moved, signed, retired = cls.rostered[0], cls.rostered[40], cls.rostered[80]
        other = next(t for t in cls.teams if t != moved["team_id"])
        cls.save.setdefault("roster_overrides", {})[moved["id"]] = other
        cls.save.setdefault("contract_overrides", {})[signed["id"]] = {
            "team_id": signed["team_id"], "years": 3, "annual_salary": 9_000_000, "start_season": "2026-27",
            "signed_season": "2026-27"}
        cls.save["roster_overrides"][retired["id"]] = None
        cls.save["retired_player_ids"] = [retired["id"]]
        # Every team has put itself under the second apron for the three seasons the offers below cover (BUG-BATCH:
        # the extension check only looks at a ceiling a team has actually triggered).
        from nba_gm_data.cap_ledger import trigger_hard_cap
        for team_id in cls.teams:
            for season in ("2027-28", "2028-29", "2029-30"):
                trigger_hard_cap(cls.save, team_id, season, "second_apron", "test")

    @classmethod
    def tearDownClass(cls) -> None:
        cls.tmp.cleanup()

    def by_rebuild(self, player_id: str, offer: dict) -> bool:
        """How the check answered before: the whole save copied, the league rebuilt with the offer."""
        from copy import deepcopy
        trial = deepcopy(self.save)
        trial.setdefault("contract_overrides", {})[player_id] = deepcopy(offer)
        active = save_module.canonical_with_save(self.canonical, trial)
        seasons = {str(row["season"]) for row in offer.get("seasons", []) if str(row["season"]) >= offer["start_season"]}
        if not seasons:
            projected = save_module.offer_to_contract_seasons({**offer, "season": offer["start_season"]})
            seasons = {str(row["season"]) for row in projected}
        from nba_gm_data.cap_ledger import hard_cap as triggered_hard_cap
        spaces = []
        for season in seasons:
            ceiling = triggered_hard_cap(trial, offer["team_id"], season)
            if ceiling is None:
                continue
            summary = save_module.team_cap_summary(active, trial, offer["team_id"], season)
            spaces.append(float(ceiling["amount"]) / 1_000_000 - float(summary["salary_total_millions"]))
        return all(space >= -0.01 for space in spaces)

    def test_books_match_a_rebuilt_league_for_every_team(self) -> None:
        from nba_gm_data.cap_ledger import team_contracts
        active = save_module.canonical_with_save(self.canonical, self.save)
        for team_id in self.teams:
            self.assertEqual(save_module.team_books_with(self.canonical, self.save, team_id),
                             team_contracts(active, self.save, team_id, fresh=False), team_id)

    def test_hard_cap_answer_matches_a_rebuild(self) -> None:
        answers = []
        for player in self.rostered[5::90]:
            for annual in (4_000_000, 45_000_000, 260_000_000):     # fits, depends on the team, cannot fit
                offer = {"team_id": player["team_id"], "years": 3, "annual_salary": annual, "start_season": "2027-28",
                         "signed_season": "2026-27"}
                expected = self.by_rebuild(player["id"], offer)
                self.assertEqual(save_module.extension_offer_fits_hard_cap(self.canonical, self.save, player["id"], offer),
                                 expected, (player["id"], annual))
                answers.append(expected)
        self.assertIn(True, answers)
        self.assertIn(False, answers)
        self.assertFalse(save_module.extension_offer_fits_hard_cap(self.canonical, self.save, "p", {"years": 2}))

    def test_no_triggered_hard_cap_means_no_limit(self) -> None:
        """A Bird-rights extension may go past the second apron in a season the team has not hard-capped."""
        from copy import deepcopy
        free = deepcopy(self.save)
        free["cap_ledger"] = {"version": 1, "seasons": {}}
        player = self.rostered[5]
        offer = {"team_id": player["team_id"], "years": 3, "annual_salary": 260_000_000, "start_season": "2027-28",
                 "signed_season": "2026-27"}
        self.assertFalse(save_module.extension_offer_fits_hard_cap(self.canonical, self.save, player["id"], offer))
        self.assertTrue(save_module.extension_offer_fits_hard_cap(self.canonical, free, player["id"], offer))
        # A ceiling in only one of the seasons limits only that season.
        free["cap_ledger"]["seasons"] = {}
        from nba_gm_data.cap_ledger import trigger_hard_cap
        trigger_hard_cap(free, player["team_id"], "2026-27", "first_apron", "test")
        self.assertTrue(save_module.extension_offer_fits_hard_cap(self.canonical, free, player["id"], offer))
        trigger_hard_cap(free, player["team_id"], "2028-29", "first_apron", "test")
        self.assertFalse(save_module.extension_offer_fits_hard_cap(self.canonical, free, player["id"], offer))


class QuickTestRunTests(unittest.TestCase):
    """scripts/run_tests_parallel.py --quick leaves out the tests listed in tests/slow_tests.json."""

    def setUp(self) -> None:
        import sys
        scripts = str(Path(__file__).resolve().parents[1] / "scripts")
        if scripts not in sys.path:
            sys.path.insert(0, scripts)
        import run_tests_parallel
        self.runner = run_tests_parallel

    def test_the_slow_list_names_real_tests_and_is_a_small_share_of_them(self) -> None:
        slow = self.runner.slow_tests()
        self.assertTrue(slow)
        self.assertTrue(all(name.startswith("tests.test_") and seconds > 0 for name, seconds in slow.items()))
        modules = {".".join(name.split(".")[:2]) for name in slow}
        self.assertTrue(modules <= set(self.runner.all_modules()), sorted(modules - set(self.runner.all_modules()))[:3])

    def test_a_quick_split_weighs_a_module_without_its_slow_tests(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            times = Path(folder) / "times.json"
            times.write_text('{"tests.test_a": 100.0, "tests.test_b": 30.0, "tests.test_c": 30.0, "tests.test_d": 30.0}')
            names = ["tests.test_a", "tests.test_b", "tests.test_c", "tests.test_d"]
            with mock.patch.object(self.runner, "slow_tests", return_value={"tests.test_a.Case.test_long": 95.0}):
                full = [name for bucket in self.runner.split(names, 2, times) for name in bucket]
                quick = [name for bucket in self.runner.split(names, 2, times, quick=True) for name in bucket]
        self.assertIn("tests.test_a#1/2", full)          # 100 of 190 seconds: dealt out across the workers
        self.assertIn("tests.test_a", quick)             # 5 seconds without its slow test: one worker carries it
