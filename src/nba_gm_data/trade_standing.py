"""The user's standing among general managers (TRADE-TALKS-2; docs/agents/tasks/trade-talks-2.md).

Pressing an AI general manager for more after he has shown his best, or making him do the work and walking away,
dents how he feels about dealing with you, and a little how the league's GMs in general do. A completed trade mends it
a little. Dents fade by half every HALF_LIFE_DAYS.

Where it lives: on a Stage 2 save, on the general-manager records (general_managers.py): the GM's own record holds his
standing with you (so a new GM in that job starts fresh), the user's record the league-wide part. On a save without
general managers (today's engine) it lives in the trade-market ledger by team.

What it changes, only ever toward a tougher AI and only in dealings with the user (AI-vs-AI trading never reads it):
- fewer calls: an AI team's offer reaches your inbox with chance ``call_chance`` (seeded on the offer, no game dice);
- shorter patience: fewer asks for more before its last offer (``patience_cut``);
- a slightly tougher price: below TOUGH_AT its best package in a talk is held back, and in the trade window it wants
  ``price_premium`` points of value more than its own check would.
"""
from __future__ import annotations

import zlib
from datetime import date
from typing import Any

HALF_LIFE_DAYS = 120.0
PRESS_GM, PRESS_LEAGUE = -4.0, -1.0          # each ask for more after its last offer
WALKED_OUT_GM = -2.0                         # ... and the GM ends the talks over it
WALK_AFTER_ASKS_GM = -1.0                    # you made him work (asked for more) and walked away
TRADE_DONE_GM, POSITIVE_CAP = 2.0, 6.0       # a completed trade mends it, up to this
FLOOR = -40.0
CALL_SCALE, CALL_FLOOR = 30.0, 0.3           # chance an offer reaches you: 1 + S/30, at least 30%
PATIENCE_CUTS = ((-15.0, 2), (-6.0, 1))      # one ask fewer from -6, two from -15
TOUGH_AT = -8.0                              # from here its best talk package is held back ...
PRICE_PREMIUMS = ((-15.0, 4.0), (-8.0, 2.0))  # ... and the trade window wants this much more value
WORDS = ((-6.0, "Good"), (-8.0, "Cool"), (-15.0, "Strained"))  # each word starts where an effect does
LOG_KEEP = 8


def _day(value: Any) -> str:
    return str(value or "")[:10]


def _faded(points: float, since: str, today: str) -> float:
    try:
        days = date.fromisoformat(_day(today)).toordinal() - date.fromisoformat(_day(since)).toordinal()
    except ValueError:
        return points
    return points * 0.5 ** (max(0, days) / HALF_LIFE_DAYS)


def _gm_records(save: dict[str, Any]) -> dict[str, Any] | None:
    from .general_managers import store
    return store(save)


def _slot(save: dict[str, Any], team_id: str | None, *, create: bool) -> dict[str, Any] | None:
    """The record that holds standing: the GM in that team's job, the user's own record for the league-wide part
    (team_id None), or the trade-market ledger without general managers."""
    records = _gm_records(save)
    if records is not None:
        from .general_managers import USER_PERSON_ID
        person_id = USER_PERSON_ID if team_id is None else records["teams"].get(team_id)
        person = records["people"].get(person_id or "")
        if person is None:
            return None
        key = "standing_among_gms" if team_id is None else "standing_with_user"
        if create:
            return person.setdefault(key, {"points": 0.0, "date": None, "log": []})
        return person.get(key)
    if not create and not (save.get("trade_market") or {}).get("standing"):
        return None
    from .trade_market import ledger
    book = (ledger(save) if create else save["trade_market"]).setdefault("standing", {"league": {}, "teams": {}})
    if team_id is None:
        if create:
            book["league"] = book.get("league") or {"points": 0.0, "date": None, "log": []}
        return book.get("league") or None
    if create:
        return book["teams"].setdefault(team_id, {"points": 0.0, "date": None, "log": []})
    return book["teams"].get(team_id)


def _value(row: dict[str, Any] | None, today: str) -> float:
    if not row or not row.get("date"):
        return float((row or {}).get("points") or 0.0)
    return _faded(float(row.get("points") or 0.0), row["date"], today)


def gm_standing(save: dict[str, Any], team_id: str | None, today: str) -> float:
    return round(_value(_slot(save, team_id, create=False), today), 2) if team_id else 0.0


def league_standing(save: dict[str, Any], today: str) -> float:
    return round(_value(_slot(save, None, create=False), today), 2)


def standing(save: dict[str, Any], team_id: str | None, today: str) -> float:
    """Combined standing with that team's GM: his own plus the league-wide part."""
    return round(gm_standing(save, team_id, today) + league_standing(save, today), 2)


def _move(row: dict[str, Any] | None, delta: float, today: str, why: str) -> None:
    if row is None or not delta:
        return
    value = _value(row, today) + delta
    row["points"] = round(max(FLOOR, min(POSITIVE_CAP, value)), 2)
    row["date"] = _day(today)
    row["log"] = (list(row.get("log") or []) + [{"date": _day(today), "delta": delta, "why": why}])[-LOG_KEEP:]


def change(save: dict[str, Any], team_id: str, today: str, *, gm: float = 0.0, league: float = 0.0,
           why: str = "") -> None:
    """Move the user's standing with that team's GM and with the league's GMs in general."""
    from .trade_market import _human_ids
    if not team_id or team_id in _human_ids(save):
        return
    _move(_slot(save, team_id, create=True), gm, today, why)
    _move(_slot(save, None, create=True), league, today, why)


def trade_done(save: dict[str, Any], team_ids: list[str], today: str) -> None:
    for team_id in team_ids:
        change(save, team_id, today, gm=TRADE_DONE_GM, why="a completed trade")


# ------------------------------------------------------------------------------------------------ effects


def call_chance(value: float) -> float:
    return 1.0 if value >= 0 else max(CALL_FLOOR, 1.0 + value / CALL_SCALE)


def call_passes(save: dict[str, Any], offer: dict[str, Any], team_id: str | None, today: str) -> bool:
    """Whether an AI team's offer reaches your inbox given its standing with you (seeded on the offer)."""
    value = standing(save, team_id, today)
    if value >= 0:
        return True
    key = str((offer.get("proposal") or {}).get("id") or offer.get("id") or "")
    roll = (zlib.crc32(f"call|{key}".encode()) % 10000) / 10000.0
    return roll < call_chance(value)


def patience_cut(value: float) -> int:
    return next((cut for limit, cut in PATIENCE_CUTS if value <= limit), 0)


def holds_back_best(value: float) -> bool:
    return value <= TOUGH_AT


def price_premium(value: float) -> float:
    return next((points for limit, points in PRICE_PREMIUMS if value <= limit), 0.0)


def words(value: float) -> str:
    return next((text for limit, text in WORDS if value > limit), "Poor")


def view(save: dict[str, Any], team_id: str | None, today: str) -> dict[str, Any]:
    gm = gm_standing(save, team_id, today)
    league = league_standing(save, today)
    total = round(gm + league, 1)
    return {"gm": round(gm, 1), "league": round(league, 1), "total": total, "words": words(total)}
