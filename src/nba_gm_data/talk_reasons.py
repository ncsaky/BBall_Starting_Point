"""PASS 14: one line in a contract talk saying why his patience, the relationship or his price is not the usual one.

Read from what the game stored (the agency's history, broken promises, what he remembers, the team's name) at the moment
the talk's numbers are made, so the line names what actually moved them. The strongest reason only; nothing when all is
ordinary or the reason is not stored. No numbers, and nothing here changes a talk."""
from __future__ import annotations

from typing import Any, Mapping

from . import contract_talks as ct

UNHAPPY = "He is unhappy here, so staying counts for less."
JUNE = "He has not forgotten the low offers in June."
SHORT_CHANGED = "He felt short-changed by the last deal."
PLACE_BAD = "Players do not rate this team as a place to play."
PLACE_GOOD = "Players rate this team as a place to play."
SUSPENDED = "His agency has not forgotten a suspension."
TALKS_FAILED = "His agency has not forgotten how earlier talks ended."
GOOD_DEAL = "His agency remembers a deal that went well."
# How much each counts, in starting-patience points (his patience runs 40 to 95); a price or a cut-off counts most.
CUT_OFF, PRICE = 100.0, 50.0
TRUST_SHOWN = 1.0     # patience points from what he remembers, below which it goes unsaid


def staying_counts_less(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team: dict[str, Any],
                        years: int, pull: float, *, open_market: bool = False) -> bool:
    """True when his complaint really changes what he asks of his own team: the same pull worked out without it gives a
    different share of his price (on the open market, a different team score)."""
    from .play import free_agency_offer_context_score
    from .player_people import own_team_loyalty_share
    pid, team_id = str(player.get("id")), str(team.get("id"))
    if own_team_loyalty_share(save, pid, team_id) >= 1.0:
        return False
    people = save.get("player_people") or {}
    ladder = {k: v for k, v in (people.get("ladder") or {}).items() if k != pid}
    without = {**save, "player_people": {**people, "ladder": ladder}}
    try:
        other = float(free_agency_offer_context_score(active, without, player, team, years, "user").get("context_score") or 70.0)
    except Exception:   # a thin test league without the context the score reads
        return False
    return abs(other - pull) > 0.05 if open_market else abs(ct.pull_share(other) - ct.pull_share(pull)) > 1e-6


def _broken_promise(save: Mapping[str, Any], team_id: str, agency_id: str, player_id: str) -> str | None:
    rows = [p for p in (save.get(ct.BOOK_KEY) or {}).get("promises") or []
            if p.get("status") == "broken" and p.get("team_id") == team_id and p.get("agency") == agency_id]
    if not rows:
        return None
    mine = [p for p in rows if str(p.get("player_id")) == player_id]
    promise = max(mine or rows, key=lambda p: str(p.get("broken") or p.get("made") or ""))
    other = "" if str(promise.get("player_id")) == player_id else f" {promise.get('player_name') or 'another client'}"
    if promise.get("kind") == "minutes":
        return f"His agency has not forgotten the minutes you promised{other}."
    return f"His agency has not forgotten a promise you broke{' to' + other if other else ''}."


def _relationship(save: Mapping[str, Any], facts: Mapping[str, Any]) -> tuple[float, str] | None:
    """Why the agency relationship is not New, from its stored history (None: nothing stored says)."""
    team_id, agency_id, pid = str(facts.get("team_id")), str(facts["agency"]["id"]), str(facts.get("player_id"))
    row = ((save.get(ct.BOOK_KEY) or {}).get("agencies") or {}).get(team_id, {}).get(agency_id) or {}
    history = row.get("history") or []
    if facts.get("relationship_broken"):
        for entry in reversed(history):
            why = str(entry.get("why") or "")
            if why.startswith("traded ") and why.endswith(" after a no-trade promise"):
                name = why[len("traded "):-len(" after a no-trade promise")]
                return CUT_OFF, f"His agency has not forgotten that you traded {name} after promising not to."
        return None
    level = int(facts.get("relationship") or 0)
    if not level:
        return None
    step = next((e for e in reversed(history) if e.get("step") == (1 if level > 0 else -1)), None)
    if step is None:
        return None
    if level > 0:
        return ct.RELATIONSHIP_PATIENCE[1], GOOD_DEAL
    why = str(step.get("why") or "")
    if why == "broken promise":
        text = _broken_promise(save, team_id, agency_id, pid)
    else:
        text = SUSPENDED if why == "suspension" else TALKS_FAILED
    return (abs(ct.RELATIONSHIP_PATIENCE[-1]), text) if text else None


def _remembered(save: Mapping[str, Any], player_id: str, today: str) -> tuple[float, str] | None:
    """What he remembers, when it moves his starting patience by at least ``TRUST_SHOWN`` points."""
    from .locker_room import _ordinal, _weights, memories_of
    points = ct._trust_patience(save, player_id)
    if abs(points) < TRUST_SHOWN:
        return None
    today_n = _ordinal(today)
    same_way = [(abs(t), str(e.get("text"))) for e in memories_of(save, player_id)
                for t in [_weights(e, today_n)[2]] if t * points > 0 and e.get("text")]
    return (abs(points), f"He has not forgotten {max(same_way)[1]}.") if same_way else None


def reason(save: Mapping[str, Any], facts: Mapping[str, Any], today: str, *, trust: bool = True) -> dict[str, str] | None:
    """The one reason that counts most, as {"text", "about"} ("relationship", "price" or "patience"), or None.
    ``trust``: whether this talk's patience counts what he remembers (extensions do, free agency does not)."""
    from .team_place import patience_points, value, word
    team_id, pid = str(facts.get("team_id")), str(facts.get("player_id"))
    found: list[tuple[float, str, str]] = []
    relationship = _relationship(save, facts)
    if relationship:
        found.append((*relationship, "relationship"))
    if facts.get("staying_counts_less"):
        found.append((PRICE, UNHAPPY, "price"))
    fuse = float(facts.get("fuse") or 0.0)
    if fuse > 0:
        promised = _broken_promise(save, team_id, str(facts["agency"]["id"]), pid)
        mine = any(p.get("status") == "broken" and str(p.get("player_id")) == pid and p.get("kind") == "minutes"
                   for p in (save.get(ct.BOOK_KEY) or {}).get("promises") or [])
        strained = relationship is not None and int(facts.get("relationship") or 0) < 0
        found.append((fuse + (relationship[0] if mine and strained else 0.0),
                      promised if mine and promised else SHORT_CHANGED, "patience"))
    carry = float(facts.get("patience_carry") or 0.0)
    if carry > 0:
        found.append((carry, JUNE, "patience"))
    if word(value(save, team_id)) != "Neutral":
        points = patience_points(save, team_id)
        found.append((abs(points), PLACE_GOOD if points > 0 else PLACE_BAD, "patience"))
    if trust:
        remembered = _remembered(save, pid, today)
        if remembered:
            found.append((*remembered, "patience"))
    if not found:
        return None
    _weight, text, about = max(found, key=lambda row: row[0])
    return {"text": text, "about": about}
