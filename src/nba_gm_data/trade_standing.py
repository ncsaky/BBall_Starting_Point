"""The user's standing among general managers (TRADE-TALKS-2; docs/agents/tasks/trade-talks-2.md).

Pressing an AI general manager for more after he has shown his best, or making him do the work and walking away,
dents how he feels about dealing with you, and a little how the league's GMs in general do. A completed trade mends it
a little. Dents fade by half every HALF_LIFE_DAYS.

Where it lives: on a Stage 2 save, on the general-manager records (general_managers.py): the GM's own record holds his
standing with you (so a new GM in that job starts fresh), the user's record the league-wide part. On a save without
general managers (today's engine) it lives in the trade-market ledger by team.

What it changes, only in dealings with the user (AI-vs-AI trading never reads it):
- fewer calls: an AI team's offer reaches your inbox with chance ``call_chance`` (seeded on the offer, no game dice);
- shorter patience: fewer asks for more before its last offer (``patience_cut``);
- a slightly tougher price: below TOUGH_AT its best package in a talk is held back, and in the trade window it wants
  ``price_premium`` points of value more than its own check would.

Trade results (TRADE-RESULTS, user 2026-12-13; docs/agents/tasks/trade-results.md). How a trade with you turned out
for the GM across the table counts too, and goodwill is worth something:
- **On the day**, his side's grade from the reporters (trade_report_cards.grade_at_trade): B- or worse makes him sore,
  an A-range grade pleases him, and taking tax off his books (a salary dump) means he owes you one.
- **Looking back**, once the yearly re-grade can judge it, his side's latest re-grade replaces the day's grade: a deal
  that aged badly for him makes him sore, one that aged well pleases him. Wins on the court cannot judge a draft pick
  until it has been used and played, so a deal with picks is re-judged only when none is pending and it has been
  graded PICK_TRADE_REGRADES times; a salary dump stays judged on the day (it did what he wanted).
- Results are kept per trade on the GM's own record (they follow him to a new job) and fade by half every
  RESULT_HALF_LIFE_DAYS from when they were last set.
- **Goodwill**: from FRIEND_AT ("Friendly") a GM allows one more ask for more, and his calls about a player he is
  shopping reach you first (ahead of the day's call limit); from OWES_AT ("Owes you"), two more asks. Every deal he
  agrees to is still one his own unchanged check accepts.
- **A shark's name**: part of what the other GMs lost to you (SHARK_SHARE) becomes a league-wide dent, felt more by
  the sharpest GMs (their savvy, SHARK_SAVVY). The news says when the league starts to see you that way.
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

# TRADE-RESULTS: how trades with you turned out for the other side.
RESULT_KEY = "trade_results_with_user"
RESULT_HALF_LIFE_DAYS = 730.0
RESULT_KEEP = 12
DAY_SORE_FROM, DAY_SORE_SCALE = -0.12, 25.0  # the reporters' score (B- starts at -0.12): a D (-0.6) is -12
DAY_GLAD_FROM, DAY_GLAD_SCALE = 0.16, 10.0   # A- starts at 0.16: an A (0.28) is +2.1
DAY_RANGE = (-12.0, 8.0)
TAX_HELP_PER_M, TAX_DUMP_M = 0.2, 3.0        # each $1M of tax you took off him; from $3M the deal is a salary dump
REGRADE_SORE_SCALE, REGRADE_GLAD_SCALE = 2.0, 1.2   # per win of edge beyond the re-grade's "fair" band
REGRADE_RANGE = (-18.0, 10.0)
PICK_TRADE_REGRADES = 3
FRIEND_AT, OWES_AT = 8.0, 15.0
PATIENCE_GIFTS = ((OWES_AT, 2), (FRIEND_AT, 1))
GOOD_WORDS = ((OWES_AT, "Owes you"), (FRIEND_AT, "Friendly"))  # from these, like the asks they bring
SHARK_SHARE, SHARK_CAP = 0.25, -12.0         # share of the other GMs' losses to you that the league holds against you
SHARK_SAVVY = (35.0, 40.0, 0.25, 1.0)        # (savvy at zero, savvy per 1.0, least, most): savvy 75+ feels it fully
SHARK_WORDS = ((-10.0, "Shark"), (-6.0, "Hard bargainer"))  # one bad trade for a GM is not a name; two or three are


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
    """That team's GM: how your talks went plus how your trades with him turned out."""
    if not team_id:
        return 0.0
    return round(_value(_slot(save, team_id, create=False), today) + results_points(save, team_id, today), 2)


def league_standing(save: dict[str, Any], today: str) -> float:
    return round(_value(_slot(save, None, create=False), today), 2)


def standing(save: dict[str, Any], team_id: str | None, today: str) -> float:
    """Combined standing with that team's GM: his own, the league-wide part, and your name as a shark as he feels it."""
    return round(gm_standing(save, team_id, today) + league_standing(save, today) + shark_for(save, team_id, today), 2)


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
    """A trade with you just went through (the newest trade log): it mends the talks a little, and its grade on the day
    goes on each partner GM's record."""
    for team_id in team_ids:
        change(save, team_id, today, gm=TRADE_DONE_GM, why="a completed trade")
    try:
        record_trade_results(save, team_ids, today)
    except Exception:  # noqa: BLE001 - a log without valuations or a save without GM records: talks part only
        pass


# ------------------------------------------------------------------------------------------------ trade results


def _people(save: dict[str, Any]) -> dict[str, Any]:
    records = _gm_records(save)
    return (records or {}).get("people") or {}


def _person_for(save: dict[str, Any], team_id: str | None) -> dict[str, Any] | None:
    records = _gm_records(save)
    if records is None or not team_id:
        return None
    return records["people"].get(records["teams"].get(team_id) or "")


def _result_value(entry: dict[str, Any], today: str) -> float:
    try:
        days = date.fromisoformat(_day(today)).toordinal() - date.fromisoformat(_day(entry.get("set"))).toordinal()
    except ValueError:
        days = 0
    return float(entry.get("points") or 0.0) * 0.5 ** (max(0, days) / RESULT_HALF_LIFE_DAYS)


def _person_results(person: dict[str, Any] | None, today: str) -> float:
    return sum(_result_value(e, today) for e in ((person or {}).get(RESULT_KEY) or {}).values())


def results_points(save: dict[str, Any], team_id: str | None, today: str) -> float:
    return round(_person_results(_person_for(save, team_id), today), 2)


def _day_points(score: float, tax: float) -> float:
    points = DAY_SORE_SCALE * (score - DAY_SORE_FROM) if score <= DAY_SORE_FROM else \
        DAY_GLAD_SCALE * (score - 0.07) if score >= DAY_GLAD_FROM else 0.0
    points += TAX_HELP_PER_M * max(0.0, tax)
    return round(max(DAY_RANGE[0], min(DAY_RANGE[1], points)), 2)


def _trade_label(log: dict[str, Any], team_id: str, user_id: str) -> str:
    """'the Aaron Gordon trade': the best-known player who went to you, else the one he got."""
    from .trade_report_cards import receipts
    got = receipts(log)
    for side in (user_id, team_id):
        players = [a for a in got.get(side) or [] if a.get("kind") == "player"]
        if players:
            return f"the {players[0].get('label') or players[0].get('id')} trade"
    return "a trade with you"


def record_trade_results(save: dict[str, Any], team_ids: list[str], today: str) -> None:
    """Put the newest trade's grade on the day on each partner GM's record."""
    from .trade_market import _human_ids
    from .trade_report_cards import grade_at_trade, is_trade_log, package_values
    logs = save.get("transaction_logs") or []
    log = logs[-1] if logs else None
    user_id = (save.get("meta") or {}).get("user_team_id")
    if not log or not is_trade_log(log) or user_id not in (log.get("teams") or []):
        return
    grades, values = grade_at_trade(log), package_values(log)
    humans = set(_human_ids(save))
    for team_id in team_ids:
        person = _person_for(save, team_id)
        if person is None or team_id in humans or team_id not in grades:
            continue
        tax = float((values.get(team_id) or {}).get("tax_saving") or 0.0)
        grade = grades[team_id]
        book = person.setdefault(RESULT_KEY, {})
        book[str(log.get("id"))] = {
            "team_id": team_id, "date": _day(log.get("date") or today), "set": _day(today), "basis": "day",
            "grade": grade["grade"], "tax": round(tax, 1), "label": _trade_label(log, team_id, user_id),
            "points": _day_points(float(grade.get("score") or 0.0), tax)}
        _trim(book, today)


def _trim(book: dict[str, Any], today: str) -> None:
    while len(book) > RESULT_KEEP:
        del book[min(book, key=lambda key: (abs(_result_value(book[key], today)), key))]


def _regrade_points(record: dict[str, Any], team_id: str) -> tuple[float, str] | None:
    """His side's latest re-grade as points, or None while the re-grade cannot judge the deal yet."""
    regrades = record.get("regrades") or []
    grades = (regrades[-1].get("grades") or {}) if regrades else {}
    mine = grades.get(team_id)
    if not mine:
        return None
    picks = [a for side in (record.get("sides") or {}).values() for a in side.get("assets") or []
             if a.get("kind") in {"pick", "pick_swap"}]
    if any(a.get("status") == "pending" for a in picks) or (picks and len(regrades) < PICK_TRADE_REGRADES):
        return None
    edge = float(mine.get("edge") or 0.0)
    band = max(0.75, 0.12 * max([abs(float(g.get("wins") or 0.0)) for g in grades.values()] or [0.0]))
    points = REGRADE_SORE_SCALE * (edge + band) if edge <= -band else \
        REGRADE_GLAD_SCALE * (edge - band) if edge >= band else 0.0
    return round(max(REGRADE_RANGE[0], min(REGRADE_RANGE[1], points)), 2), str(mine.get("grade") or "")


def after_regrades(save: dict[str, Any], today: str) -> dict[str, Any] | None:
    """At the season rollover, after the yearly re-grade: re-judge every trade with you that the re-grade can now
    judge, and say in the news when a GM has turned sore or the league has started to see you as a shark."""
    from .trade_report_cards import store
    people = _people(save)
    if not people:
        return None
    trades = store(save).get("trades") or {}
    before = shark_level(save, today)
    soured = []
    for person in people.values():
        for trade_id, entry in (person.get(RESULT_KEY) or {}).items():
            record = trades.get(trade_id)
            if not record or float(entry.get("tax") or 0.0) >= TAX_DUMP_M:
                continue
            judged = _regrade_points(record, entry.get("team_id"))
            if judged is None:
                continue
            points, grade = judged
            if entry.get("basis") == "regrade" and abs(points - float(entry.get("points") or 0.0)) < 1.0:
                continue
            if points <= TOUGH_AT and (entry.get("basis") != "regrade" or float(entry.get("points") or 0.0) > TOUGH_AT):
                soured.append((points, person, entry, grade))
            entry.update(basis="regrade", grade=grade, points=points, set=_day(today))
    _results_news(save, today, soured, before)
    return {"soured": len(soured), "shark": shark_level(save, today)}


def _results_news(save: dict[str, Any], today: str, soured: list, before: float) -> None:
    from .save import add_news
    if soured:
        points, person, entry, grade = min(soured, key=lambda item: (item[0], str(item[1].get("id"))))
        team = str(entry.get("team_id") or "").removeprefix("team_").upper()
        add_news(save, "gm_standing", f"Around the league: {person.get('name') or 'a general manager'} ({team}) is said "
                 f"to still be sore about {entry.get('label') or 'a trade with you'}, graded {grade} for his side now.",
                 date_value=_day(today))
    after = shark_level(save, today)
    if shark_words(after) and shark_words(after) != shark_words(before) and after < before:
        add_news(save, "gm_standing", "Around the league: general managers are getting careful about dealing with you; "
                 "too many of your trades have gone badly for the other side.", date_value=_day(today))


def _negatives_by_person(save: dict[str, Any], today: str) -> dict[str, float]:
    return {pid: sum(min(0.0, _result_value(e, today)) for e in (p.get(RESULT_KEY) or {}).values())
            for pid, p in _people(save).items() if p.get(RESULT_KEY)}


def shark_level(save: dict[str, Any], today: str, *, leave_out: str | None = None) -> float:
    """The league-wide dent from what other GMs lost to you (before each GM's savvy)."""
    losses = sum(v for pid, v in _negatives_by_person(save, today).items() if pid != leave_out)
    return round(max(SHARK_CAP, SHARK_SHARE * losses), 2)


def _savvy_factor(person: dict[str, Any] | None) -> float:
    zero, per, least, most = SHARK_SAVVY
    savvy = float(((person or {}).get("traits") or {}).get("savvy") or 50.0)
    return max(least, min(most, (savvy - zero) / per))


def shark_for(save: dict[str, Any], team_id: str | None, today: str) -> float:
    """Your name as a shark as that team's GM feels it: the other GMs' losses, scaled by his savvy."""
    person = _person_for(save, team_id)
    if person is None:
        return 0.0
    level = shark_level(save, today, leave_out=person.get("id"))
    return round(level * _savvy_factor(person), 2) if level else 0.0


def shark_words(level: float) -> str:
    return next((text for limit, text in SHARK_WORDS if level <= limit), "")


def reasons(save: dict[str, Any], team_id: str | None, today: str) -> list[str]:
    """Plain words for what is moving his standing most: trades first, then talks, then your name."""
    out: list[tuple[float, str]] = []
    person = _person_for(save, team_id)
    for entry in ((person or {}).get(RESULT_KEY) or {}).values():
        value = _result_value(entry, today)
        if abs(value) < 1.0:
            continue
        label = entry.get("label") or "a trade with you"
        if value > 0 and float(entry.get("tax") or 0.0) >= TAX_DUMP_M and entry.get("basis") == "day":
            text = f"You took about ${float(entry['tax']):.0f}M in tax off his books in {label}"
        elif value > 0:
            text = f"{label[0].upper()}{label[1:]} turned out well for him ({entry.get('grade')})" if entry.get("basis") == "regrade" \
                else f"He came out ahead in {label} ({entry.get('grade')})"
        else:
            text = f"Still sore about {label} ({entry.get('grade')} for his side)" if entry.get("basis") == "regrade" \
                else f"Got the worse of {label} ({entry.get('grade')} for his side)"
        out.append((value, text))
    talks = _value(_slot(save, team_id, create=False), today) if team_id else 0.0
    if talks <= -1.0:
        out.append((talks, "You pressed him in talks"))
    shark = shark_for(save, team_id, today)
    name = shark_words(shark_level(save, today))
    if shark <= -1.0 and name:
        out.append((shark, f"Your name around the league: {name.lower()}"))
    out.sort(key=lambda item: -abs(item[0]))
    return [text for _value_, text in out[:3]]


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
    """Asks fewer for poor standing; negative (asks more) for a GM who is friendly or owes you."""
    gift = next((count for limit, count in PATIENCE_GIFTS if value >= limit), 0)
    return -gift if gift else next((cut for limit, cut in PATIENCE_CUTS if value <= limit), 0)


def first_call(value: float) -> bool:
    """A GM this friendly calls you first when he shops a player (ahead of the day's call limit)."""
    return value >= FRIEND_AT


def holds_back_best(value: float) -> bool:
    return value <= TOUGH_AT


def price_premium(value: float) -> float:
    return next((points for limit, points in PRICE_PREMIUMS if value <= limit), 0.0)


def words(value: float) -> str:
    good = next((text for limit, text in GOOD_WORDS if value >= limit), None)
    return good or next((text for limit, text in WORDS if value > limit), "Poor")


def view(save: dict[str, Any], team_id: str | None, today: str) -> dict[str, Any]:
    gm = gm_standing(save, team_id, today)
    league = league_standing(save, today)
    shark = shark_for(save, team_id, today)
    total = round(gm + league + shark, 1)
    return {"gm": round(gm, 1), "league": round(league, 1), "trades": results_points(save, team_id, today),
            "shark": round(shark, 1), "total": total, "words": words(total), "why": reasons(save, team_id, today)}
