"""Players treated as retired in all but name: a contract and a roster spot, nothing else (RATINGS-BASE-1202).

User, 2026-12-02, on Kristaps Porziņģis (out for all of 2026-27 with an illness, no timeline for a return): "Basically
consider him retired already, just with a contract and not officially retired. His value should be extremely low,
basically just a contract and roster spot, nothing else."

Each such player is listed by id in data/canonical/contract_only_players.json with his reason, the evidence and the
decision. There is no general rule that puts anyone else here. For a listed player:
- coaches never play him (both engines read player availability through health.player_is_available);
- the computer teams count no on-court value for him: trade value, team strength, planning and contract talks see a
  contract and a roster spot only;
- the card shows his note;
- he retires once no team holds his contract (save.should_retire).
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping

FILE = "data/canonical/contract_only_players.json"
_TABLE: dict[str, dict[str, Any]] | None = None


def table() -> dict[str, dict[str, Any]]:
    """player id -> entry (name, reason, card_note, evidence, decision)."""
    global _TABLE
    if _TABLE is None:
        from .resource_paths import game_resource_root
        path = Path(game_resource_root()) / FILE
        _TABLE = (json.loads(path.read_text()).get("players") or {}) if path.exists() else {}
    return _TABLE


def _pid(player: Any) -> str:
    if isinstance(player, Mapping):
        return str(player.get("id") or player.get("player_id") or "")
    return str(player or "")


def is_contract_only(player: Any) -> bool:
    """True for a listed player (a player record, a row with player_id, or an id)."""
    pid = _pid(player)
    return bool(pid) and pid in table()


def entry(player: Any) -> dict[str, Any] | None:
    return table().get(_pid(player))


def card_note(player: Any) -> str | None:
    e = entry(player)
    return str(e.get("card_note") or e.get("reason")) if e else None
