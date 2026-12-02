"""Each real player's own playoff change (RATINGS-PLAYTEST-1202), for the play-in and playoffs only.

Stage 2 played every player the same in the playoffs as in the regular season: a long, documented playoff decline
(James Harden: fewer shots, slightly worse shooting) or rise (Kawhi Leonard) never showed. The evidence file
(data/canonical/playoff_change.json, built by scripts/fit_playoff_change.py from real playoff and regular-season box
totals, 2013-14..2025-26) holds, per player, the part of his playoff change that is his own: measured against the
league's pooled change and shrunk by how much of it is real rather than luck (a short playoff record keeps almost
none). The league-wide change is not applied here: tougher opponents already bring it.

A playoff game's card takes the player's shot-load multiplier on its usage (how often he ends possessions) and his
true-shooting change as a shift in every make chance (logit units per true-shooting point below). Made-up players,
players with no playoff record and regular-season games are unchanged.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping

CHANGE_FILE = "data/canonical/playoff_change.json"
# True shooting to make-chance logits: a change of x in true shooting changes points per shot attempt by 2x; at the
# league's ~2.4 points per made shot and ~47% makes that is a make-chance change of ~0.83x, or 0.83x / (0.47 * 0.53)
# = ~3.35x in logits (checked in the engine: tests/test_stage2_playoff_change.py).
LOGIT_PER_TRUE_SHOOTING = 3.35
NO_CHANGE = (1.0, 0.0)
_CACHE: dict[str, dict[str, tuple[float, float]]] = {}


def load(root: str | Path) -> dict[str, tuple[float, float]]:
    """ESPN player id -> (usage multiplier, make-logit shift); empty when the file is missing."""
    path = Path(root) / CHANGE_FILE
    key = str(path)
    if key not in _CACHE:
        table: dict[str, tuple[float, float]] = {}
        if path.exists():
            for espn_id, entry in (json.loads(path.read_text()).get("players") or {}).items():
                table[str(espn_id)] = (float(entry.get("load_multiplier", 1.0)),
                                       LOGIT_PER_TRUE_SHOOTING * float(entry.get("true_shooting_change", 0.0)))
        _CACHE[key] = table
    return _CACHE[key]


def for_player(root: str | Path, player: Mapping[str, Any]) -> tuple[float, float]:
    espn_id = player.get("espn_player_id")
    if not espn_id or player.get("_stage2_empty"):
        return NO_CHANGE
    return load(root).get(str(espn_id), NO_CHANGE)
