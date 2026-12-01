"""Players as people, slice 3: answering a player who has spoken up, and the promises that come with it.

When one of the user's players is Restless or Unhappy (player_people's mood ladder), the user can talk to him: he says
what is wrong in one line, and the user answers with a stance or a promise.

| His concern | Answers |
|---|---|
| Role | promise minutes (contract talks' minutes promise), promise a starting spot, "earn it" |
| Coach | back the coach, "we'll review it" (a promise), promise minutes |
| Contract | open contract talks now, promise talks within two months, "not now" |
| Direction | promise help by the trade deadline (before it only), "we're rebuilding" |

A stance costs a little mood (nothing when his complaint is not fair for his level). A promise lifts him a step down
the ladder at once, and he waits to see it kept instead of climbing further. Every promise goes into the same list as
contract talks' promises, so it carries the same mark beside his name and the same monthly checks:

- *starting spot*: checked each month on the games he played; under two-thirds started two months running breaks it;
- *contract talks within two months*: kept when talks with him are opened (or he signs a new deal) by the date;
- *help by the deadline*: kept when a player at a starter's level joins the team by the trade deadline;
- *we'll review it* (the coach): kept when the head coach changes or the player is content again by the season's end;
- *minutes*: contract talks' own monthly check.

**Keeping one** brings him down a step and raises his concern; **breaking one** costs him (his concern drops hard and
he climbs a step at once, in public if that makes him Unhappy), the locker room (every teammate's confidence in the
team), his agency (a step toward Strained), and he will not believe the same kind of promise again this season. Each
kept or broken promise is written to a ledger the team's name as a place to play will read (slice 6). Trade requests
get their own answers in slice 4. Nothing here touches ratings or game results.
"""
from __future__ import annotations

from datetime import date as _date, timedelta
from typing import Any, Mapping

from . import contract_talks as ct
from .player_people import CONCERN_FIELDS, STAGES, STORE_KEY, _current_team, _long_date, expected_minutes, store

NEW_KINDS = ("starter", "talks_by", "help", "coach_review")
TALKS_WITHIN_DAYS = 60
STARTER_SHARE = 2.0 / 3.0
STARTER_MIN_GAMES = 4
HELP_LEVEL_MINUTES = 24.0        # "a player at a starter's level": the minutes his level earns (player_people)
PROMISE_LIFT = 3.0               # his concern on the day you promise
KEPT_LIFT = 4.0                  # ... and when the promise is kept
BROKEN_DROP = -8.0               # ... and when it is broken
BROKEN_TEAMMATES = -2.0          # every teammate's confidence in the team when a promise is broken
STANCE_COST = {"earn_it": ("role", -2.0), "not_now": ("contract", -3.0), "back_coach": ("role", -2.0),
               "rebuilding": ("direction", -1.0)}
FAIR_GAP = 4.0                   # minutes under what his level earns before a role complaint counts as fair

ANSWERS = {
    "promise_minutes": {"label": "Promise him minutes", "kind": "promise", "promise": "minutes",
                        "says": "You'll get at least {minutes} minutes a game."},
    "promise_start": {"label": "Promise him a starting spot", "kind": "promise", "promise": "starter",
                      "says": "You'll start."},
    "earn_it": {"label": "Tell him to earn it", "kind": "stance", "says": "Earn it in practice and the minutes will come."},
    "back_coach": {"label": "Back the coach", "kind": "stance", "says": "The coach decides. I'm behind him."},
    "coach_review": {"label": "Say you'll look into it", "kind": "promise", "promise": "coach_review",
                     "says": "I hear you. I'll look at how the coach is using you."},
    "open_talks": {"label": "Open contract talks", "kind": "stance", "says": "Let's talk about a new deal."},
    "promise_talks": {"label": "Promise talks within two months", "kind": "promise", "promise": "talks_by",
                      "says": "We'll sit down on a new deal by {date}."},
    "not_now": {"label": "Not now", "kind": "stance", "says": "Now isn't the time for a new deal."},
    "promise_help": {"label": "Promise help by the deadline", "kind": "promise", "promise": "help",
                     "says": "We'll add help by the trade deadline."},
    "rebuilding": {"label": "Tell him it's a rebuild", "kind": "stance", "says": "We're building for later. I won't pretend otherwise."},
}
CONCERN_ANSWERS = {
    "role": ("promise_minutes", "promise_start", "earn_it"),
    "coach": ("back_coach", "coach_review", "promise_minutes"),
    "contract": ("open_talks", "promise_talks", "not_now"),
    "direction": ("promise_help", "rebuilding"),
}
PROMISE_LINES = {
    "starter": "You promised him a starting spot",
    "talks_by": "You promised contract talks by {date}",
    "help": "You promised help by the trade deadline",
    "coach_review": "You promised to look at how the coach uses him",
}
KEPT_NEWS = "{name} says the team kept its word."
BROKEN_NEWS = "{name} says the team broke its promise to him."


# ------------------------------------------------------------------------------------------------------ reading
def _row(save: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    return ((save.get(STORE_KEY) or {}).get("ladder") or {}).get(str(player_id))


def _season_line(save: Mapping[str, Any], player_id: str) -> tuple[float, int, int]:
    stats = (save.get("player_season_stats") or {}).get(str(player_id)) or {}
    games = int(stats.get("games") or 0)
    return (float(stats.get("minutes") or 0.0) / games if games else 0.0), games, int(stats.get("games_started") or 0)


MIN_GAMES_FOR_LINE = 3           # fewer games than this and he talks about the coach's plan instead


def _minutes_now(canonical: Mapping[str, Any], save: Mapping[str, Any], player_id: str) -> tuple[float, bool]:
    """His minutes a game this season, or the coach's planned minutes before he has played a few games.
    Returns (minutes, played)."""
    mpg, games, _starts = _season_line(save, player_id)
    if games >= MIN_GAMES_FOR_LINE:
        return mpg, True
    from .save import display_minutes_projection
    player = next((p for p in canonical.get("players", []) or [] if str(p.get("id")) == str(player_id)), {})
    return float(display_minutes_projection(player)), False


def live_promises(save: Mapping[str, Any], player_id: str | None = None) -> list[dict[str, Any]]:
    return [p for p in ((save.get(ct.BOOK_KEY) or {}).get("promises") or [])
            if p.get("status") == "live" and (player_id is None or str(p.get("player_id")) == str(player_id))]


def _distrusts(save: Mapping[str, Any], player_id: str, kind: str, today: str) -> bool:
    until = (((save.get(STORE_KEY) or {}).get("distrust") or {}).get(str(player_id)) or {}).get(kind)
    return bool(until) and today <= str(until)


def _deadline(today: str) -> str:
    from .save import trade_deadline_date
    year, month = int(today[:4]), int(today[5:7])
    return trade_deadline_date(year if month >= 7 else year - 1)


def _opening_line(canonical: Mapping[str, Any], save: Mapping[str, Any], player: Mapping[str, Any],
                  row: Mapping[str, Any], today: str) -> str:
    voiced = row.get("voiced") or row.get("concern") or "role"
    if row.get("stage") == "wants_out":
        return f"I want to be traded by {_long_date(str(row.get('deadline') or today))}."
    minutes, played = _minutes_now(canonical, save, player["id"])
    expected = expected_minutes(save, player["id"])
    if voiced == "role":
        if expected and expected - minutes >= 2.0:   # he only quotes the numbers when they are on his side
            now = f"I'm playing {minutes:.0f} minutes a game." if played else f"The coach has me down for {minutes:.0f} minutes."
            return f"{now} At my level I should be closer to {expected:.0f}."
        return "I want a bigger role."
    if voiced == "coach":
        return "The coach doesn't trust me. I need someone to look at how I'm being used."
    if voiced == "contract":
        return "I want to know where I stand on a new deal."
    record = (save.get("team_records") or {}).get(str(row.get("team_id"))) or {}
    wins, losses = int(record.get("wins") or 0), int(record.get("losses") or 0)
    if wins + losses >= 10:
        return f"We're {wins}-{losses}. I didn't come here to lose."
    return "I want to know the plan. Are we trying to win?"


def _fair(canonical: Mapping[str, Any], save: Mapping[str, Any], player_id: str, voiced: str) -> dict[str, Any] | None:
    """For a role complaint: does his level back it up (minutes he plays against minutes his level earns)?"""
    if voiced not in ("role", "coach"):
        return None
    mpg, played = _minutes_now(canonical, save, player_id)
    expected = expected_minutes(save, player_id)
    if expected is None:
        return None
    fair = expected - mpg >= FAIR_GAP
    text = (f"Players at his level play about {expected:.0f} minutes; he {'plays' if played else 'is down for'} {mpg:.0f}."
            + (" He has a point." if fair else " His level doesn't back him up."))
    return {"fair": fair, "text": text}


def talk_room(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str) -> dict[str, Any]:
    """What the conversation shows for one of the user's players (read only)."""
    from .player_people import mood_summary
    player_id = str(player_id)
    player = next((p for p in canonical.get("players", []) or [] if str(p.get("id")) == player_id), None)
    row = _row(save, player_id)
    mood = mood_summary(save, player_id)
    today = str((save.get("state") or {}).get("current_date") or "")[:10]
    if not player or not row or not mood:
        return {"status": "quiet", "player_id": player_id, "mood": mood}
    stage = row.get("stage") or "content"
    voiced = row.get("voiced") or row.get("concern") or "role"
    out = {"status": "ok", "player_id": player_id, "name": player.get("name"), "headshot_url": player.get("headshot_url"),
           "mood": mood, "stage": stage, "concern": voiced, "thread": list(row.get("thread") or []),
           "promises": [_promise_text(p) for p in live_promises(save, player_id)], "options": []}
    if stage == "content":
        out["status"] = "content"
        return out
    if not out["thread"] or out["thread"][-1].get("stage") != stage:
        out["thread"].append({"who": "him", "text": _opening_line(canonical, save, player, row, today), "date": row.get("since"),
                              "stage": stage})
    out["fair"] = _fair(canonical, save, player_id, voiced)
    out["answered"] = row.get("answered_stage") == stage
    if stage == "wants_out" or out["answered"]:
        return out
    for key in CONCERN_ANSWERS.get(voiced, ()):
        spec = ANSWERS[key]
        option = {"key": key, "label": spec["label"], "kind": spec["kind"]}
        if key == "promise_help" and not (today < _deadline(today) and int(today[5:7]) not in (7, 8, 9)):
            continue   # only while the trade deadline is ahead in the season
        if key == "promise_talks":
            option["label"] = f"Promise talks by {_long_date(_add_days(today, TALKS_WITHIN_DAYS))}"
        if spec.get("promise") and _distrusts(save, player_id, spec["promise"], today):
            option["disabled"] = "He won't believe that again this season."
        if key == "promise_minutes":
            mpg, played = _minutes_now(canonical, save, player_id)
            expected = expected_minutes(save, player_id) or 0.0
            low, high = ct.MINUTES_LIMITS["min"], ct.MINUTES_LIMITS["max"]
            suggest = int(min(high, max(low, round(max(mpg + 4.0, expected) / 2.0) * 2)))
            option["minutes"] = {"min": low, "max": high, "step": ct.MINUTES_LIMITS["step"], "value": suggest,
                                 "playing": round(mpg, 1), "played": played}
        out["options"].append(option)
    return out


def _add_days(today: str, days: int) -> str:
    return (_date.fromisoformat(today[:10]) + timedelta(days=days)).isoformat()


def _promise_text(promise: Mapping[str, Any]) -> str:
    kind = promise.get("kind")
    if kind == "minutes":
        return f"You promised him {promise.get('minutes')} minutes a game"
    if kind == "no_trade":
        return "You promised not to trade him this season"
    return PROMISE_LINES.get(str(kind), "A promise").format(date=_long_date(str(promise.get("until") or "")))


def promise_lines_for_marks(save: Mapping[str, Any], team_id: str) -> dict[str, list[str]]:
    """The new kinds' plain lines per player, for the mark beside his name (contract_promises_view adds them)."""
    out: dict[str, list[str]] = {}
    for promise in live_promises(save):
        if promise.get("kind") in NEW_KINDS and str(promise.get("team_id")) == str(team_id):
            out.setdefault(str(promise["player_id"]), []).append(_promise_text(promise))
    return out


# ------------------------------------------------------------------------------------------------------ answering
def answer(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str, key: str,
           minutes: int | None = None) -> dict[str, Any]:
    """Apply the user's answer; returns the room afterwards. Raises ValueError for an answer that is not on offer."""
    from .save import human_controlled_team_ids
    room = talk_room(canonical, save, player_id)
    if room.get("status") != "ok" or room.get("answered") or room.get("stage") == "wants_out":
        raise ValueError("He has nothing waiting for an answer.")
    option = next((o for o in room["options"] if o["key"] == key), None)
    if option is None:
        raise ValueError("That answer is not on offer.")
    if option.get("disabled"):
        raise ValueError(option["disabled"])
    row = _row(save, player_id)
    team_id = str(row.get("team_id"))
    if team_id not in human_controlled_team_ids(save):
        raise ValueError("He is not on your team.")
    today = str((save.get("state") or {}).get("current_date") or "")[:10]
    spec = ANSWERS[key]
    player = next(p for p in canonical.get("players", []) or [] if str(p.get("id")) == str(player_id))
    thread = row.setdefault("thread", [])
    if not thread or thread[-1].get("stage") != row.get("stage"):
        thread.append({"who": "him", "text": room["thread"][-1]["text"], "date": row.get("since"), "stage": row.get("stage")})
    if spec["kind"] == "promise":
        promise = _make_promise(save, player, team_id, spec["promise"], today, minutes, option)
        says = spec["says"].format(minutes=promise.get("minutes"), date=_long_date(str(promise.get("until"))))
        _lift(save, player_id, row, PROMISE_LIFT)
        index = STAGES.index(row.get("stage") or "content")
        if index > 0:
            row.update(stage=STAGES[index - 1], months=0, since=today)
            if row["stage"] == "content":
                row.update(public=False)
        row["waiting"] = promise["id"]
        row["answered_stage"] = row["stage"]      # he waits to see it kept; nothing more to answer meanwhile
    else:
        says = spec["says"]
        concern, cost = STANCE_COST.get(key, (None, 0.0))
        fair = room.get("fair")
        if concern and not (fair is not None and not fair["fair"]):
            ct._bump_morale(save, player_id, **{CONCERN_FIELDS[concern]: cost})
    if spec["kind"] != "promise":
        row["answered_stage"] = room["stage"]
    thread.append({"who": "you", "text": says, "date": today, "stage": room["stage"], "answer": key})
    for item in save.get("inbox_items") or []:
        if item.get("kind") == "player_mood" and str(item.get("player_id")) == str(player_id):
            item["status"] = "read"
    result = talk_room(canonical, save, player_id)
    result["answer"] = key
    return result


def _lift(save: dict[str, Any], player_id: str, row: Mapping[str, Any], amount: float) -> None:
    concern = row.get("concern") or "role"
    ct._bump_morale(save, player_id, **{CONCERN_FIELDS.get(concern, "role_satisfaction"): amount})


def _head_coach(save: Mapping[str, Any], team_id: str) -> str:
    slot = next((s for s in save.get("staff_slots") or [] if s.get("team_id") == team_id and s.get("slot") == "head_coach"), {})
    return f"{slot.get('id')}|{slot.get('name')}"


def _make_promise(save: dict[str, Any], player: Mapping[str, Any], team_id: str, kind: str, today: str,
                  minutes: int | None, option: Mapping[str, Any]) -> dict[str, Any]:
    pid = str(player["id"])
    base = {"player_id": pid, "player_name": player.get("name"), "team_id": team_id, "agency": ct.agency_for(pid)["id"],
            "made": today, "status": "live", "source": "player_talk", "kind": kind}
    mpg, games, starts = _season_line(save, pid)
    stats = (save.get("player_season_stats") or {}).get(pid) or {}
    if kind == "minutes":
        limits = option.get("minutes") or {}
        value = int(minutes if minutes is not None else limits.get("value") or 24)
        value = max(ct.MINUTES_LIMITS["min"], min(ct.MINUTES_LIMITS["max"], value))
        promise = {**base, "until": ct.season_end_date(today), "minutes": value, "month": today[:7],
                   "snap": {"minutes": float(stats.get("minutes") or 0.0), "games": games}, "hurt_days": 0, "misses": 0,
                   "checks": []}
    elif kind == "starter":
        promise = {**base, "until": ct.season_end_date(today), "month": today[:7],
                   "snap": {"games": games, "starts": starts}, "misses": 0, "checks": []}
    elif kind == "talks_by":
        promise = {**base, "until": _add_days(today, TALKS_WITHIN_DAYS)}
    elif kind == "help":
        roster = ct._team_roster_ids(save, None, team_id)
        promise = {**base, "until": _deadline(today), "roster": roster}
    else:   # coach_review
        promise = {**base, "until": ct.season_end_date(today), "coach": _head_coach(save, team_id)}
    promise["id"] = f"{kind}|talk|{team_id}|{pid}|{today}"
    ct.book(save)["promises"].append(promise)
    return promise


# ------------------------------------------------------------------------------------------------------ checking
def promise_day(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> list[dict[str, Any]]:
    """One calendar day: check the new kinds of promise and settle contract talks' minutes promises made in a
    conversation (their kept or broken costs on the ladder). Returns the promises settled today."""
    stored = save.get(ct.BOOK_KEY) or {}
    promises = stored.get("promises") or []
    if not promises:
        return []
    day = str(day)[:10]
    settled = []
    for promise in promises:
        if promise.get("source") != "player_talk":
            continue
        kind = promise.get("kind")
        if promise.get("people_settled"):
            continue
        if kind == "minutes":            # contract talks checks these; settle them here once it has
            status = promise.get("status")
            if status == "broken" or (status == "kept"):
                settled.append(_settle(canonical, save, promise, status == "kept", day, quiet_break=True))
            elif status == "ended":
                promise["people_settled"] = day
            continue
        if promise.get("status") != "live":
            continue
        team_now = _current_team(canonical, save, str(promise["player_id"]))
        if team_now != promise.get("team_id"):
            promise.update(status="ended", ended=day, ended_by="left the team", people_settled=day)
            continue
        verdict = _verdict(canonical, save, promise, day)
        if verdict is not None:
            promise.update(status="kept" if verdict else "broken", **({"broken": day} if not verdict else {"kept": day}))
            settled.append(_settle(canonical, save, promise, verdict, day))
    return settled


def _verdict(canonical: Mapping[str, Any], save: dict[str, Any], promise: dict[str, Any], day: str) -> bool | None:
    """True kept, False broken, None not yet."""
    kind, pid, until = promise.get("kind"), str(promise["player_id"]), str(promise.get("until") or "")
    if kind == "talks_by":
        record = ((save.get(ct.BOOK_KEY) or {}).get("talks") or {}).get(ct.talks_key(promise["team_id"], pid)) or {}
        if str(record.get("opened") or "") >= str(promise.get("made")) or _new_deal(save, promise):
            return True
        return False if day >= until else None
    if kind == "help":
        if day < until:
            return None
        before = set(promise.get("roster") or [])
        now = ct._team_roster_ids(save, None, promise["team_id"])
        return any(other not in before and (expected_minutes(save, other) or 0.0) >= HELP_LEVEL_MINUTES for other in now)
    if kind == "coach_review":
        if _head_coach(save, promise["team_id"]) != promise.get("coach"):
            return True
        if day < until:
            return None
        row = _row(save, pid) or {}
        return (row.get("stage") or "content") == "content"
    if kind == "starter":
        if day > until:
            return True
        if day[:7] == str(promise.get("month")):
            return None
        _mpg, games, starts = _season_line(save, pid)
        snap = promise.get("snap") or {}
        if games < int(snap.get("games") or 0):
            snap = {"games": 0, "starts": 0}           # a new season's totals
        played, started = games - int(snap.get("games") or 0), starts - int(snap.get("starts") or 0)
        promise["snap"], promise["month"] = {"games": games, "starts": starts}, day[:7]
        if played < STARTER_MIN_GAMES:
            promise.setdefault("checks", []).append({"month": day[:7], "result": "not_counted", "games": played})
            return None
        if started >= STARTER_SHARE * played:
            promise["misses"] = 0
            promise.setdefault("checks", []).append({"month": day[:7], "result": "kept", "started": started, "games": played})
            return None
        promise["misses"] = int(promise.get("misses") or 0) + 1
        promise.setdefault("checks", []).append({"month": day[:7], "result": "missed", "started": started, "games": played})
        return False if promise["misses"] >= 2 else None
    return None


def _new_deal(save: Mapping[str, Any], promise: Mapping[str, Any]) -> bool:
    contract = (save.get("contract_overrides") or {}).get(str(promise["player_id"])) or {}
    signed = str(contract.get("signed_date") or contract.get("date") or "")
    return bool(signed) and signed >= str(promise.get("made"))


def _settle(canonical: Mapping[str, Any], save: dict[str, Any], promise: dict[str, Any], kept: bool, day: str,
            quiet_break: bool = False) -> dict[str, Any]:
    """The costs of a broken promise or the lift of a kept one, on the ladder, the locker room and the agency."""
    from .save import add_news
    pid, team_id = str(promise["player_id"]), str(promise["team_id"])
    promise["people_settled"] = day
    row = _row(save, pid)
    people = store(save)
    name = promise.get("player_name") or "A player"
    if row is not None and row.get("waiting") == promise.get("id"):
        row.pop("waiting", None)
    if kept:
        if row is not None:
            _lift(save, pid, row, KEPT_LIFT)
            index = STAGES.index(row.get("stage") or "content")
            if index > 0:
                row.update(stage=STAGES[index - 1], months=0, since=day)
        add_news(save, "player_mood", KEPT_NEWS.format(name=name), date_value=day)
    else:
        if row is not None:
            _lift(save, pid, row, BROKEN_DROP)
            index = STAGES.index(row.get("stage") or "content")
            if index < len(STAGES) - 1:
                new = STAGES[index + 1]
                row.update(stage=new, months=0, since=day, answered_stage=None)
                row["public"] = bool(row.get("public")) or new == "unhappy"
                if new == "wants_out":
                    from .player_people import _deadline_for
                    row["deadline"] = _deadline_for(day)
        for mate in ct._team_roster_ids(save, None, team_id):
            if mate != pid:
                ct._bump_morale(save, mate, team_confidence=BROKEN_TEAMMATES)
        if promise.get("kind") != "minutes":   # contract talks already moved the agency for a broken minutes promise
            ct._move_relationship(save, team_id, promise.get("agency") or ct.agency_for(pid)["id"], -1, day, "broken promise")
        people.setdefault("distrust", {}).setdefault(pid, {})[str(promise.get("kind"))] = ct.season_end_date(day)
        if not quiet_break:
            add_news(save, "player_mood", BROKEN_NEWS.format(name=name), date_value=day)
    ledger = people.setdefault("promise_ledger", [])
    ledger.append({"date": day, "player_id": pid, "team_id": team_id, "kind": promise.get("kind"),
                   "result": "kept" if kept else "broken"})
    del ledger[:-400]
    return {"player_id": pid, "kind": promise.get("kind"), "kept": kept}
