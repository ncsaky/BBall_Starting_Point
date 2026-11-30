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
