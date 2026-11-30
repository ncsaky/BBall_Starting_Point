"""Players as people, slice 1 (PLAYERS-AS-PEOPLE, design in docs/agents/tasks/players-as-people-design.md).

Two pieces the later slices (complaints, trade requests, teammate friction) stand on. Neither changes a rating or how
anyone plays.

**Personality.** Two traits per player, fixed for his career:

- *voice* (patient, ordinary, outspoken): how soon and how publicly he says he is unhappy;
- *ego* (professional, ordinary, difficult): how he behaves once he is.

Stars and each team's top two or three players are hand-set from a sourced research pass on public reputation
(``data/overrides/player_personality.json``; each entry carries its sources and a short public reputation line that the
player page shows). Everyone else draws both traits from a fixed hash of his id, so a player is the same person in
every save. Lesser players "usually know their place" (user, 2026-11-30): that is applied where the traits are used,
by how much a bench player's standing lets him push (slice 2), not by changing who he is.

**The role he expects.** Role satisfaction used to follow raw minutes (28+ minutes happy, under 10 unhappy), so a
tenth man at 10 minutes felt as slighted as a benched starter, and a season at 8 minutes cost about 2 points. Now a
player judges his minutes against what his level earns: his rank by overall rating within his position group (centres
against centres, everyone else against everyone else), read as the slot he would hold on an average team (the group's
30 best first, the next 30 second, ...), each slot carrying the minutes such a player gets. Players 34 and older
expect a little less. His role satisfaction moves toward a target set
by the gap between the minutes he plays and the minutes he expects, a few percent each game, so a month of a changed
role shows and one odd game does not.

The expected minutes are worked out once a month (and when a save is made), stored in ``save["player_people"]``, and
read per game, so the game-by-game update stays a dictionary lookup.
"""
from __future__ import annotations

import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Mapping

from .resource_paths import game_resource_root

STORE_KEY = "player_people"
OVERRIDES_FILE = Path("data") / "overrides" / "player_personality.json"

VOICES = ("patient", "ordinary", "outspoken")
EGOS = ("professional", "ordinary", "difficult")
# Shares for players without a hand-set entry (judgment: most players are ordinary; few are hard work).
VOICE_SHARES = (0.35, 0.50, 0.15)
EGO_SHARES = (0.35, 0.55, 0.10)

# Minutes a player of each level gets on an average team, within his position group: centres compete with centres (a
# team plays one at a time, so the league's 40th-best centre is a backup however good his rating), everyone else with
# everyone else. Slot 0 = the 30 best of the group, slot 1 = the next 30, and so on; between slots the line is
# straight. Shaped on a simulated month (October-November 2026, 407 players with 8+ games: centres by slot 27, 15, 9;
# others 33, 32, 27, 25, 24, 20, then about 15 for the slots below), with the deep tail set by judgment because
# players who barely play drop out of those averages.
CENTRE_SLOT_MINUTES = (30.0, 16.0, 8.0, 3.0, 0.0)
SLOT_MINUTES = (34.0, 32.0, 29.0, 27.0, 24.5, 21.0, 18.0, 15.5, 13.0, 11.0, 9.0, 7.0, 5.0, 3.0, 1.5, 0.0)
TEAMS_PER_SLOT = 30
VETERAN_AGE = 34.0
VETERAN_EXPECTS_LESS = 4.0

# Role satisfaction target from the gap (minutes played minus minutes expected). At par he sits at 58, a little above
# the save's old middle; each minute short costs 2 points down to 26, each minute over adds 1 up to 66 (a bigger role
# than his level earns pleases him less than a smaller one hurts).
ROLE_AT_PAR = 58.0
ROLE_PER_MINUTE_SHORT = 2.0
ROLE_PER_MINUTE_OVER = 1.0
ROLE_FLOOR, ROLE_CEILING = 26.0, 66.0
ROLE_STEP = 0.06          # share of the way to the target one game moves him (about 15 games for 60%)
OVERALL_PER_ROLE = 0.35   # the weight role has in overall mood (save.initial_player_morale, trade_morale)


# ---------------------------------------------------------------------------------------------------- personality
@lru_cache(maxsize=1)
def _overrides(path: str) -> dict[str, dict[str, Any]]:
    try:
        rows = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    entries = rows.get("players", rows) if isinstance(rows, dict) else rows
    return {str(row["id"]): row for row in entries if isinstance(row, dict) and row.get("id")}


def hand_set_personalities() -> dict[str, dict[str, Any]]:
    return _overrides(str(game_resource_root() / OVERRIDES_FILE))


def _unit(*parts: object) -> float:
    digest = hashlib.sha256(":".join(str(part) for part in parts).encode("utf-8")).hexdigest()
    return int(digest[:12], 16) / float(16 ** 12)


def _pick(levels: tuple[str, ...], shares: tuple[float, ...], u: float) -> str:
    total = 0.0
    for level, share in zip(levels, shares):
        total += share
        if u < total:
            return level
    return levels[-1]


def personality(player_id: str) -> dict[str, Any]:
    """His voice and ego, whether they were hand-set, and the public reputation line (empty for made-up traits)."""
    player_id = str(player_id)
    row = hand_set_personalities().get(player_id)
    if row and row.get("voice") in VOICES and row.get("ego") in EGOS:
        return {"voice": row["voice"], "ego": row["ego"], "hand_set": True,
                "reputation": str(row.get("reputation") or "")}
    return {"voice": _pick(VOICES, VOICE_SHARES, _unit(player_id, "voice")),
            "ego": _pick(EGOS, EGO_SHARES, _unit(player_id, "ego")),
            "hand_set": False, "reputation": ""}


# ---------------------------------------------------------------------------------------------- the role he expects
def is_centre(player: Mapping[str, Any]) -> bool:
    return str(player.get("position") or "").upper() == "C"


def slot_minutes(rank: int, centre: bool = False) -> float:
    """Minutes the player ranked ``rank`` in his position group (0 = its best) would get on an average team."""
    table = CENTRE_SLOT_MINUTES if centre else SLOT_MINUTES
    slot = max(0.0, float(rank) / TEAMS_PER_SLOT)
    low = int(slot)
    if low >= len(table) - 1:
        return table[-1]
    share = slot - low
    return table[low] + (table[low + 1] - table[low]) * share


def expected_minutes_by_player(canonical: Mapping[str, Any]) -> dict[str, float]:
    """Minutes each rostered player expects from his rank by overall rating within his position group (see the
    module notes)."""
    from .save import player_attribute_summary
    groups: dict[bool, list[tuple[float, str, float]]] = {True: [], False: []}
    for player in canonical.get("players", []) or []:
        if not player.get("team_id"):
            continue
        overall = float(player_attribute_summary(canonical, player["id"]).get("overall") or 0.0)
        groups[is_centre(player)].append((-overall, str(player["id"]), float(player.get("display_age", player.get("age")) or 27.0)))
    output = {}
    for centre, rows in groups.items():
        rows.sort()
        for rank, (_neg, player_id, age) in enumerate(rows):
            minutes = slot_minutes(rank, centre)
            if age >= VETERAN_AGE:
                minutes = max(0.0, minutes - VETERAN_EXPECTS_LESS)
            output[player_id] = round(minutes, 1)
    return output


def role_target(minutes: float, expected: float) -> float:
    """Role satisfaction a player settles at when he plays ``minutes`` and expects ``expected``."""
    gap = float(minutes or 0.0) - float(expected or 0.0)
    if gap >= 0:
        value = ROLE_AT_PAR + gap * ROLE_PER_MINUTE_OVER
    else:
        value = ROLE_AT_PAR + gap * ROLE_PER_MINUTE_SHORT
    return round(min(ROLE_CEILING, max(ROLE_FLOOR, value)), 2)


def store(save: dict[str, Any]) -> dict[str, Any]:
    return save.setdefault(STORE_KEY, {})


def expected_minutes(save: Mapping[str, Any], player_id: str) -> float | None:
    value = ((save.get(STORE_KEY) or {}).get("expected_minutes") or {}).get(str(player_id))
    return None if value is None else float(value)


def refresh_expectations(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> bool:
    """Work out every player's expected minutes again, once a month (first call in a new month). True when it ran."""
    book = store(save)
    month = str(day)[:7]
    if book.get("expected_month") == month and book.get("expected_minutes"):
        return False
    book["expected_minutes"] = expected_minutes_by_player(canonical)
    book["expected_month"] = month
    return True


def game_role_update(save: Mapping[str, Any], morale: dict[str, Any], player_id: str, minutes: float) -> float:
    """Move his role satisfaction a step toward the target this game's minutes set. Returns the change (0 when the
    save has no expectation for him yet: a new signing until the month's refresh)."""
    expected = expected_minutes(save, player_id)
    if expected is None:
        return 0.0
    before = float(morale.get("role_satisfaction", 55.0))
    after = before + ROLE_STEP * (role_target(minutes, expected) - before)
    after = round(min(100.0, max(0.0, after)), 2)
    morale["role_satisfaction"] = after
    return after - before


# ------------------------------------------------------------------------------------ the AI trade-pressure list
PRESSURE_KEY = "ai_trade_pressure_player_ids"


def _current_team(canonical: Mapping[str, Any], save: Mapping[str, Any], player_id: str) -> str | None:
    """His team in the save today (the save's roster moves over the starting rosters), None when he has no team."""
    gone = (set(save.get("free_agent_player_ids") or []) | set(save.get("retired_player_ids") or [])
            | set(save.get("league_exit_player_ids") or []))
    if player_id in gone:
        return None
    overrides = save.get("roster_overrides") or {}
    if player_id in overrides:
        return overrides[player_id] or None
    from .save import players_by_id_index
    return (players_by_id_index(canonical).get(player_id) or {}).get("team_id") or None


def _contract_mark(save: Mapping[str, Any], player_id: str) -> str:
    """A fingerprint of his contract in the save, so a new deal (an extension, a re-signing) shows as a change."""
    contract = (save.get("contract_overrides") or {}).get(player_id)
    if not contract:
        return ""
    return json.dumps([contract.get(key) for key in ("annual_salary", "years", "original_contract_years", "signed_season",
                                                       "signed_date", "contract_type")], default=str)


def prune_trade_pressure(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> list[str]:
    """Take players off the AI trade-pressure list once the reason has passed: traded, signed a new deal, or without a
    team. The list used to keep a name for ever, so a star whose extension talks once stalled stayed on his team's
    block after he re-signed. LeBron James never stays on it (his fixed trade rule). Returns the ids taken off."""
    ids = list(save.get(PRESSURE_KEY) or [])
    if not ids:
        (save.get(STORE_KEY) or {}).pop("pressure", None)
        return []
    from .transactions import goat_exception_player
    from .save import players_by_id_index
    book = store(save).setdefault("pressure", {})
    players = players_by_id_index(canonical)
    keep, removed = [], []
    for player_id in ids:
        team_id = _current_team(canonical, save, player_id)
        mark = _contract_mark(save, player_id)
        row = book.get(player_id)
        if team_id is None or goat_exception_player(players.get(player_id)):
            removed.append(player_id)
        elif row is None:
            book[player_id] = {"team_id": team_id, "since": str(day)[:10], "contract": mark}
            keep.append(player_id)
        elif row.get("team_id") != team_id or row.get("contract") != mark:
            removed.append(player_id)
        else:
            keep.append(player_id)
    for player_id in removed:
        book.pop(player_id, None)
    for player_id in [pid for pid in book if pid not in keep]:
        book.pop(player_id, None)
    if removed:
        save[PRESSURE_KEY] = sorted(keep)
    return removed
