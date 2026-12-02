"""S2-MEMORY-FORECAST: Stage 2's per-player caches stay bounded and never hand out another state's inputs."""
from __future__ import annotations

import unittest
from unittest import mock

from nba_gm_data import ratings_model
from nba_gm_data.stage2 import cards

REQUIRED = {key: 50.0 for key in cards._FLAT_REQUIRED}


class FlatForPlayerTests(unittest.TestCase):
    def setUp(self):
        cards._FLAT_BY_INPUTS.clear()
        self.inputs: dict[str, dict] = {}
        self.flatten_calls = 0

        def effective_inputs(canonical, pid):
            return self.inputs.get((canonical["state"], pid))

        def flatten(inputs):
            self.flatten_calls += 1
            return {**REQUIRED, "S01": inputs["grade"]}

        patches = [mock.patch.object(ratings_model, "effective_inputs", effective_inputs),
                   mock.patch.object(cards, "flatten_inputs", flatten)]
        for patch in patches:
            patch.start()
            self.addCleanup(patch.stop)
        self.addCleanup(cards._FLAT_BY_INPUTS.clear)

    def test_league_copies_share_one_flat_per_inputs_record(self):
        record = {"grade": 61.0}
        self.inputs[("june", "p1")] = record
        first = cards.flat_for_player({"state": "june"}, {"id": "p1"})
        second = cards.flat_for_player({"state": "june"}, {"id": "p1"})   # another league copy, same record
        self.assertIs(first, second)
        self.assertEqual(self.flatten_calls, 1)
        self.assertEqual(len(cards._FLAT_BY_INPUTS), 1)

    def test_new_development_state_gets_its_own_flat(self):
        self.inputs[("june", "p1")] = {"grade": 61.0}
        self.inputs[("july", "p1")] = {"grade": 64.0}
        self.assertEqual(cards.flat_for_player({"state": "june"}, {"id": "p1"})["S01"], 61.0)
        self.assertEqual(cards.flat_for_player({"state": "july"}, {"id": "p1"})["S01"], 64.0)

    def test_missing_inputs_and_incomplete_flats(self):
        self.assertIsNone(cards.flat_for_player({"state": "june"}, {"id": "nobody"}))
        self.assertIsNone(cards.flat_for_player({"state": "june"}, {}))
        with mock.patch.object(cards, "flatten_inputs", lambda inputs: {"S01": 1.0}):
            self.inputs[("june", "p2")] = {"grade": 1.0}
            self.assertIsNone(cards.flat_for_player({"state": "june"}, {"id": "p2"}))

    def test_bounded(self):
        with mock.patch.object(cards, "_FLAT_BY_INPUTS_LIMIT", 8):
            for n in range(30):
                self.inputs[("june", f"p{n}")] = {"grade": float(n)}
                cards.flat_for_player({"state": "june"}, {"id": f"p{n}"})
            self.assertEqual(len(cards._FLAT_BY_INPUTS), 8)


class CardCacheTests(unittest.TestCase):
    def test_card_is_rebuilt_for_a_different_flat_with_a_reused_id(self):
        built = []

        def build(pid, name, flat, means, group, penalty):
            built.append(flat)
            return ("card", flat["S01"])

        cards._CARD_CACHE.clear()
        self.addCleanup(cards._CARD_CACHE.clear)
        with mock.patch.object(cards, "build_card", build):
            flat = {"S01": 1.0}
            self.assertEqual(cards.card_for("p1", "P", flat, {}), ("card", 1.0))
            self.assertEqual(cards.card_for("p1", "P", flat, {}), ("card", 1.0))
            self.assertEqual(len(built), 1)
            # Simulate a freed flat whose id is reused by a new one: the entry no longer matches its object.
            key = next(iter(cards._CARD_CACHE))
            cards._CARD_CACHE[key] = ({"S01": 1.0}, ("card", 1.0))
            self.assertEqual(cards.card_for("p1", "P", flat, {}), ("card", 1.0))
            self.assertEqual(len(built), 2)

    def test_card_cache_bounded_least_recently_used_first(self):
        cards._CARD_CACHE.clear()
        self.addCleanup(cards._CARD_CACHE.clear)
        flats = [{"S01": float(n)} for n in range(6)]
        with mock.patch.object(cards, "build_card", lambda pid, name, flat, means, group, penalty: flat["S01"]), \
                mock.patch.object(cards, "_CARD_CACHE_LIMIT", 3):
            for n in range(3):
                cards.card_for(f"p{n}", "P", flats[n], {})
            cards.card_for("p0", "P", flats[0], {})          # p0 used again: p1 is now the oldest
            cards.card_for("p3", "P", flats[3], {})
            kept = {key[0] for key in cards._CARD_CACHE}
        self.assertEqual(kept, {"p0", "p2", "p3"})


class SharedInputDocumentsTests(unittest.TestCase):
    def test_stage2_reads_the_ratings_models_copy(self):
        from pathlib import Path
        from nba_gm_data.stage2 import league_inputs
        root = Path(__file__).resolve().parents[1]
        documents = league_inputs.load_league_documents(root)
        inputs = ratings_model.load_league_inputs(root)
        pid = next(iter(documents))
        self.assertIs(documents[pid]["inputs"], inputs[pid])
        self.assertIs(league_inputs.load_league_documents(root), documents)


if __name__ == "__main__":
    unittest.main()
