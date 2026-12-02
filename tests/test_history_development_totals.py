"""TALENT-FLOW-1202: writing a save that was loaded with its history must not add archived development again.

Archived development events are folded into development_trait_totals when they move to the history store. The social
feed (on by default) loads the save with its history and writes it back; every such write re-added every archived event,
so players' development doubled, then tripled (a season-three player went from +1.4 to +3.1 to +4.8 impact)."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from nba_gm_data.save import load_save, write_save


def event(i: int, day: str) -> dict:
    return {"id": f"dev_{day}_{i:03d}", "player_id": "p1", "date": day, "trait_deltas": {"shooting_range": 1.0}}


class HistoryDevelopmentTotals(unittest.TestCase):
    def test_rewriting_a_history_loaded_save_keeps_the_totals(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "league.json"
            save = {"version": "league_save_v1", "meta": {"id": "fixture", "season": "2026-27"},
                    "development_events": [event(i, f"2026-0{1 + i % 5}-15") for i in range(130)]}
            write_save(path, save)
            archived = load_save(path)["development_trait_totals"]["p1"]["shooting_range"]
            self.assertEqual(archived, 30.0, "130 older events, the newest 100 stay in the save: 30 archived")

            for _ in range(2):   # what the social feed does on each view that changes its cache
                write_save(path, load_save(path, include_history=True))
            self.assertEqual(load_save(path)["development_trait_totals"]["p1"]["shooting_range"], archived)

            # Events archived for the first time still count.
            plain = load_save(path)
            plain["development_events"] += [event(i, "2025-12-01") for i in range(10)]
            write_save(path, plain)
            self.assertEqual(load_save(path)["development_trait_totals"]["p1"]["shooting_range"], archived + 10)


if __name__ == "__main__":
    unittest.main()
