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
from .player_people import CONCERN_FIELDS, STAGES, STORE_KEY, _current_team, _long_date, expected_minutes, players_speak_up, store

NEW_KINDS = ("starter", "talks_by", "help", "coach_review", "trade_by", "look", "shop")
LIGHT_KINDS = ("look", "shop")   # PASS7: smaller promises, smaller costs when they are not kept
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
ANSWERS.update({
    "give_look": {"label": "Offer him a look", "kind": "promise", "promise": "look", "says": ""},
    "shop": {"label": "Say you'll see what's out there", "kind": "promise", "promise": "shop", "says": ""},
})
WAYS = ("be_honest", "explain_value", "different_role", "earn_it", "firm_no", "revisit", "whats_wrong", "back_coach",
        "rebuilding", "not_now")
CONCERN_ANSWERS = {
    "role": ("promise_minutes", "promise_start", "earn_it"),
    "coach": ("back_coach", "coach_review", "promise_minutes"),
    "contract": ("open_talks", "promise_talks", "not_now"),
    "direction": ("promise_help", "rebuilding"),
    "teammate": ("promise_minutes", "promise_start"),   # slice 5: talking down a player who asked out over a teammate
}
PROMISE_LINES = {
    "starter": "You promised him a starting spot",
    "talks_by": "You promised contract talks by {date}",
    "help": "You promised help by the trade deadline",
    "coach_review": "You promised to look at how the coach uses him",
    "trade_by": "You agreed to trade him by {date}",
    "look": "You promised him a real look by {date}",
    "shop": "You said you would see what is out there for him",
}
# ---- slice 4: a trade request (Wants out) and what follows a refusal.
REQUEST_ANSWERS = {
    "agree": {"label": "Agree to move him", "kind": "promise", "promise": "trade_by",
              "says": "We'll find you a new team by {date}."},
    "refuse": {"label": "Tell him he's under contract", "kind": "stance", "says": "You're under contract. We expect you to play."},
    "suspend": {"label": "Suspend him", "kind": "stance", "says": "You're suspended for {games} games, without pay."},
    "dock": {"label": "Dock his pay while he sits out", "kind": "stance", "says": "You won't be paid for games you skip."},
}
TALK_DOWN_PREFIX = "Talk him down: "
HOLDOUT_GAMES = 5                # a difficult player who has been turned down sits out this many games each month
INDEFINITE_GAMES = 82            # ... and the most difficult refuses to play until traded or the situation changes
EXTREME_MOOD = 22.0              # "the most difficult": difficult, outspoken, and his overall mood this low or lower
PAY_SHARE_PER_GAME = 1.0 / 110.0  # a suspended (or docked) player forfeits 1/110 of his season's salary per game
SUSPENSION_GAMES = 7             # Miami's first suspension of Butler (January 2025)
TOXIC_TEAM_MORALE = -2.0         # each month he is a distraction (team morale, spread to chemistry and confidence)
TOXIC_TEAMMATES = -1.5           # ... and every teammate's confidence in the team
SULK_TEAMMATES = -0.5            # an ordinary player who was turned down sulks in public
SUSPEND_TEAM_MORALE = 2.0        # the locker room steadies when the team acts
SUSPEND_CONTRACT = -4.0          # ... and he takes it badly
REFUSED_NEWS = "{name} is refusing to play for {place}."
HOLDOUT_NEWS = "{name} says he will not play for {place} again."
DIGS_IN_REPLY = "This changes nothing. Trade me."
CALMS_REPLY = "Fine. I'll play until you find a deal."
SUSPENDED_NEWS = "{place} suspends {name} for {games} games."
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
    from . import player_talk_ways as ways, player_voice as voice
    voiced = row.get("voiced") or row.get("concern") or "role"
    if row.get("stage") == "wants_out":
        if voiced == "teammate" and row.get("teammate"):
            from .player_people import _teammate_name
            return (f"I can't play with {_teammate_name(save, row)}. "
                    f"Trade me by {_long_date(str(row.get('deadline') or today))}.")
        f = ways.facts(canonical, save, player, row, today)
        return voice.opening({**f, "date": _long_date(str(row.get("deadline") or today))}, voiced, "wants_out", today[:7])
    f = ways.facts(canonical, save, player, row, today)
    if voiced == "role" and not f["played"]:       # before he has played: he quotes the coach's plan
        expected = f["expected"]
        if expected and expected - f["mpg"] >= 2.0:
            return f"The coach has me down for {f['mpg']:.0f} minutes. A player as good as me should be closer to {expected:.0f}."
    return voice.opening(f, voiced if voiced in ("role", "coach", "contract", "direction") else "role", row.get("stage") or "unhappy", today[:7])


def _fair(canonical: Mapping[str, Any], save: Mapping[str, Any], player_id: str, voiced: str) -> dict[str, Any] | None:
    """For a role complaint: does his level back it up (minutes he plays against minutes his level earns)?"""
    if voiced not in ("role", "coach"):
        return None
    mpg, played = _minutes_now(canonical, save, player_id)
    expected = expected_minutes(save, player_id)
    if expected is None:
        return None
    fair = expected - mpg >= FAIR_GAP
    short = round(expected) - round(mpg)
    verdict = (f"He is {short} short, so he has a point." if fair
               else f"Being {short} short isn't much of a case." if short > 0
               else "He already gets that, so he has no case.")
    text = f"Going by overall rating at his position, a player like him usually gets about {expected:.0f} minutes. {verdict}"
    return {"fair": fair, "text": text}


def talk_room(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str) -> dict[str, Any]:
    """What the conversation shows for one of the user's players (read only)."""
    from .player_people import mood_summary
    player_id = str(player_id)
    player = next((p for p in canonical.get("players", []) or [] if str(p.get("id")) == player_id), None)
    row = _row(save, player_id)
    # Slice 5: a tension or feud with a teammate has its own conversation when his own concerns are quiet or
    # already answered (his own complaint comes first when both wait).
    from .teammates import room as feud_room
    feud = feud_room(canonical, save, player_id)
    if feud is not None:
        stage_now = (row or {}).get("stage") or "content"
        own_waiting = stage_now != "content" and (row or {}).get("answered_stage") != stage_now
        if stage_now == "content" or (not own_waiting and not feud.get("answered") and stage_now != "wants_out"):
            return feud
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
        # PASS7-LOCKER-ROOM: content, but carrying a hurt (a friend traded, a teammate moved soon after a deal): he can
        # be talked to. Nothing forces it; it shows on his page.
        from . import player_talk_ways as ways
        entry = ways.grievance_for(save, row, player_id, today) if players_speak_up(save) else None
        if entry is not None:
            out.update(status="ok", kind="grievance", concern="grievance", stage="grievance", grievance_id=entry["id"])
            tag = "grievance:" + entry["id"]
            out["thread"] = [m for m in out["thread"] if m.get("stage") == tag]      # only this hurt, not old complaints
            if not out["thread"]:
                out["thread"].append({"who": "him", "text": ways.grievance_opening(canonical, save, player, row, entry, today),
                                      "date": today, "stage": tag})
            out["options"] = ways.grievance_room_options(entry)
            return out
        out["status"] = "content"
        return out
    if not out["thread"] or out["thread"][-1].get("stage") != stage:
        out["thread"].append({"who": "him", "text": _opening_line(canonical, save, player, row, today), "date": row.get("since"),
                              "stage": stage})
    out["fair"] = _fair(canonical, save, player_id, voiced)
    out["answered"] = row.get("answered_stage") == stage
    if stage == "wants_out":
        return _request_room(canonical, save, player_id, row, out, voiced, today)
    if out["answered"]:
        return out
    out["options"] = _concern_options(canonical, save, player_id, voiced, today)
    return out


def _request_room(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str, row: dict[str, Any],
                  out: dict[str, Any], voiced: str, today: str) -> dict[str, Any]:
    """A trade request: agree to move him, talk him down while it is private (with a promise), or refuse him; and
    once he is refusing to play, suspend him."""
    out["fair"] = None   # his minutes now say nothing once he is asking out (and are 0 while he refuses to play)
    out["request"] = {"by": row.get("deadline"), "public": bool(row.get("public")), "agreed": bool(row.get("agreed")),
                      "refused": bool(row.get("refused")), "toxic": bool(row.get("toxic"))}
    sitting = sitting_out(save, player_id)
    notes = []
    if sitting:
        if sitting["kind"] == "suspension":
            notes.append(f"Suspended: {sitting['games_left']} more games.")
        elif row.get("holdout") == "indefinite":
            notes.append("He is refusing to play until he is traded.")
        else:
            notes.append(f"He is refusing to play: {sitting['games_left']} more games.")
    docked = docked_total(save, player_id)
    if docked:
        notes.append(f"Pay docked so far: ${docked / 1e6:.1f}M.")
    if notes:
        out["note"] = " ".join(notes)
    options = out["options"]
    if not row.get("agreed"):                      # a change of mind is always open
        options.append({"key": "agree", "label": REQUEST_ANSWERS["agree"]["label"], "kind": "promise"})
    if not out["answered"]:
        if not row.get("public"):
            for option in _concern_options(canonical, save, player_id, voiced, today):
                if option["kind"] == "promise" and option["key"] != "shop":
                    options.append({**option, "key": f"down_{option['key']}", "label": TALK_DOWN_PREFIX + option["label"]})
        options.append({"key": "refuse", "label": REQUEST_ANSWERS["refuse"]["label"], "kind": "stance"})
        if row.get("asked_stage") != "wants_out":     # PASS7: ask what is really behind it (not an answer)
            options.append({"key": "whats_wrong", "label": "Ask what's really behind it", "kind": "ask", "secondary": True,
                            "hint": "Ask what else is going on"})
    if row.get("toxic"):
        if sitting and sitting["kind"] == "holdout" and not row.get("docking"):
            options.append({"key": "dock", "label": REQUEST_ANSWERS["dock"]["label"], "kind": "stance"})
        if not (sitting and sitting["kind"] == "suspension"):
            options.append({"key": "suspend", "label": f"Suspend him ({SUSPENSION_GAMES} games, without pay)", "kind": "stance"})
    return out


def _concern_options(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str, voiced: str,
                     today: str) -> list[dict[str, Any]]:
    """The answers that fit this player (player_talk_ways.pick_options), with the older answers' limits kept: help only
    while the deadline is ahead, a promise he will not believe again this season greyed out, the minutes slider."""
    from . import player_talk_ways as ways
    row = _row(save, player_id) or {}
    player = next((p for p in canonical.get("players", []) or [] if str(p.get("id")) == str(player_id)), {"id": player_id})
    f = {**ways.facts(canonical, save, player, row, today), "asked_stage": row.get("asked_stage")}
    concern = voiced if voiced in ("role", "coach", "contract", "direction", "teammate") else "role"
    if concern == "teammate":
        base = [{"key": key, "label": ANSWERS[key]["label"], "kind": ANSWERS[key]["kind"]} for key in CONCERN_ANSWERS["teammate"]]
    else:
        base = ways.pick_options(concern, f, ANSWERS, today)
    options = []
    for option in base:
        key = option["key"]
        spec = ANSWERS.get(key) or {}
        if key == "promise_help" and not (today < _deadline(today) and int(today[5:7]) not in (7, 8, 9)):
            continue   # only while the trade deadline is ahead in the season
        if key == "promise_talks":
            option["label"] = f"Promise talks by {_long_date(_add_days(today, TALKS_WITHIN_DAYS))}"
        if spec.get("promise") and _distrusts(save, player_id, spec["promise"], today):
            option["disabled"] = "He won't believe that again this season."
        if key == "shop":
            team_id = str(row.get("team_id") or "")
            block = (save.get("team_trade_blocks") or {}).get(team_id) or []
            if str(player_id) not in block and len(block) >= 6:
                option["disabled"] = "Your trade block is full."
        if key == "promise_minutes":
            mpg, played = _minutes_now(canonical, save, player_id)
            expected = expected_minutes(save, player_id) or 0.0
            low, high = ct.MINUTES_LIMITS["min"], ct.MINUTES_LIMITS["max"]
            suggest = int(min(high, max(low, round(max(mpg + 4.0, expected) / 2.0) * 2)))
            option["minutes"] = {"min": low, "max": high, "step": ct.MINUTES_LIMITS["step"], "value": suggest,
                                 "playing": round(mpg, 1), "played": played}
        options.append(option)
    return options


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
# PASS7: the "Morale" a player shows everywhere else is his calculated mood (player_people.mood_score: the stored parts, what
# he remembers of you, and the soft curve), not the stored overall part, so the effect list reports that number and then the
# parts under it.
MORALE_PARTS = (("role_satisfaction", "Happy with his role"),
                ("team_confidence", "Belief in the team"), ("contract_satisfaction", "Happy with his contract"))
TEAM_MORALE_PARTS = (("overall", "Team morale"), ("chemistry", "Chemistry"), ("confidence", "Confidence"))


def answer(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str, key: str,
           minutes: int | None = None) -> dict[str, Any]:
    """Apply the user's answer; returns the room afterwards, with what the answer did to morale (UI notes Dec 9: show the
    effect of a reply): every player whose morale moved, the team's morale and his mood word before and after."""
    morale_before = {pid: dict(row) for pid, row in (save.get("player_morale") or {}).items()}
    team_before = {tid: dict(row) for tid, row in (save.get("team_morale") or {}).items()}
    book_before = _mood_book(canonical, save, player_id)
    try:
        mood_before = (talk_room(canonical, save, player_id).get("mood") or {}).get("word")
    except Exception:  # noqa: BLE001 - the effect line is extra; the answer itself must not fail over it
        mood_before = None
    result = _answer(canonical, save, player_id, key, minutes)
    result["effect"] = answer_effect(canonical, save, morale_before, team_before, mood_before, result, player_id,
                                     book_before=book_before)
    return result


def _mood_book(canonical: Mapping[str, Any], save: Mapping[str, Any], player_id: str) -> dict[str, Any]:
    """The numbers the screens show for his team right now: each player's calculated mood and the team's three numbers
    (locker_room.team_view), so an answer's effect is reported in the same terms as the roster and the team page."""
    from .player_people import _current_team, mood_score
    team = _current_team(canonical, save, player_id)
    ids = {str(player_id)} | {str(p["id"]) for p in canonical.get("players", []) or [] if team and p.get("team_id") == team}
    view: dict[str, Any] = {}
    if team:
        try:
            from .save import locker_team_view
            view = locker_team_view(dict(canonical), dict(save), team) or {}
        except Exception:  # noqa: BLE001 - extra information only
            view = {}
    return {"team": team, "moods": {pid: mood_score(save, pid) for pid in ids},
            "view": {key: view.get(key) for key in ("overall", "chemistry", "confidence") if view.get(key) is not None}}


def answer_effect(canonical: Mapping[str, Any], save: Mapping[str, Any], morale_before: Mapping[str, Mapping[str, Any]],
                  team_before: Mapping[str, Mapping[str, Any]], mood_before: str | None, room: Mapping[str, Any],
                  player_id: str, book_before: Mapping[str, Any] | None = None) -> dict[str, Any]:
    """Each morale number that moved (player first, then anyone else, then teams), before and after, rounded. With
    `book_before` (_mood_book taken before the answer) a player's "Mood" is the calculated one the roster shows, and the
    team's numbers are the ones the team page shows."""
    names = {str(p.get("id")): p.get("name") or "A player" for p in canonical.get("players", []) or []}
    def moved(before: Mapping[str, Any], after: Mapping[str, Any], parts: tuple[tuple[str, str], ...]) -> list[dict[str, Any]]:
        out = []
        for field, label in parts:
            if field not in after:
                continue
            old, new = float(before.get(field, after[field])), float(after[field])
            if abs(new - old) >= 0.05:
                out.append({"field": field, "label": label, "before": round(old, 1), "after": round(new, 1)})
        return out
    players = []
    book_after = _mood_book(canonical, save, player_id) if book_before is not None else None
    for pid, after in (save.get("player_morale") or {}).items():
        changes = moved(morale_before.get(pid) or {}, after, MORALE_PARTS)
        if book_before is not None and pid in book_before["moods"]:
            old_mood, new_mood = book_before["moods"][pid], book_after["moods"].get(pid, book_before["moods"][pid])
            if abs(new_mood - old_mood) >= 0.5:
                changes.insert(0, {"field": "mood", "label": "Mood", "before": round(old_mood, 1), "after": round(new_mood, 1)})
        if changes:
            players.append({"id": pid, "name": names.get(str(pid), "A player"), "changes": changes})
    if book_before is not None:     # players whose only change is a memory (no stored part moved)
        listed = {row["id"] for row in players}
        for pid, old_mood in book_before["moods"].items():
            new_mood = book_after["moods"].get(pid, old_mood)
            if pid not in listed and abs(new_mood - old_mood) >= 0.5:
                players.append({"id": pid, "name": names.get(str(pid), "A player"),
                                "changes": [{"field": "mood", "label": "Mood", "before": round(old_mood, 1), "after": round(new_mood, 1)}]})
    players.sort(key=lambda row: (row["id"] != str(player_id), row["name"]))
    abbrevs = {str(t.get("id")): t.get("abbrev") or str(t.get("id")).replace("team_", "").upper() for t in canonical.get("teams", []) or []}
    teams = []
    if book_before is not None:
        tid = book_before.get("team")
        changes = []
        for field, label in TEAM_MORALE_PARTS:
            old, new = book_before["view"].get(field), book_after["view"].get(field)
            if old is not None and new is not None and abs(float(new) - float(old)) >= 0.5:
                changes.append({"field": field, "label": label, "before": round(float(old), 1), "after": round(float(new), 1)})
        if changes and tid:
            teams.append({"id": tid, "abbrev": abbrevs.get(str(tid), str(tid)), "changes": changes})
    else:
        for tid, after in (save.get("team_morale") or {}).items():
            changes = moved(team_before.get(tid) or {}, after, TEAM_MORALE_PARTS)
            if changes:
                teams.append({"id": tid, "abbrev": abbrevs.get(str(tid), str(tid)), "changes": changes})
    mood_after = (room.get("mood") or {}).get("word")
    return {"players": players, "teams": teams,
            "mood": [mood_before, mood_after] if mood_before and mood_after and mood_before != mood_after else None}


def _answer(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str, key: str,
            minutes: int | None = None) -> dict[str, Any]:
    """Apply the user's answer; returns the room afterwards. Raises ValueError for an answer that is not on offer."""
    from .save import human_controlled_team_ids
    if str(key).startswith("feud_"):              # slice 5: a tension or feud with a teammate
        from .teammates import answer as feud_answer
        return feud_answer(canonical, save, player_id, key, minutes)
    room = talk_room(canonical, save, player_id)
    if room.get("status") != "ok" or (room.get("answered") and key not in ("suspend", "dock", "agree")):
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
    player = next(p for p in canonical.get("players", []) or [] if str(p.get("id")) == str(player_id))
    from . import player_talk_ways as ways, player_voice as voice
    thread = row.setdefault("thread", [])
    if not thread or thread[-1].get("stage") not in (row.get("stage"), room.get("stage")) and room.get("kind") != "grievance":
        thread.append({"who": "him", "text": room["thread"][-1]["text"], "date": row.get("since"), "stage": row.get("stage")})
    if room.get("kind") == "grievance":                  # PASS7: a hurt he carries, no complaint
        entry = next(e for e in locker_room_memories(save, player_id) if e["id"] == room["grievance_id"])
        if not any(m.get("stage") == "grievance:" + entry["id"] for m in thread):
            thread.append(room["thread"][0])
        done = ways.apply_grievance(canonical, save, player, row, entry, key, today)
        thread.append({"who": "you", "text": done["says"], "date": today, "stage": "grievance:" + entry["id"], "answer": key})
        thread.append({"who": "him", "text": done["reply"], "date": today, "stage": "grievance:" + entry["id"]})
        del thread[:-16]
        result = talk_room(canonical, save, player_id)
        result["answer"] = key
        result["answered_grievance"] = True
        result["thread"] = [m for m in result["thread"] if m.get("stage") == "grievance:" + entry["id"]]
        result["status"] = "content"
        result["options"] = []
        return result
    if room["stage"] == "wants_out" and key == "whats_wrong":
        done = ways.apply_way(canonical, save, player, row, key, today, ways.facts(canonical, save, player, row, today))
        thread.append({"who": "you", "text": done["says"], "date": today, "stage": "wants_out", "answer": key})
        thread.append({"who": "him", "text": done["reply"], "date": today, "stage": "wants_out"})
        result = talk_room(canonical, save, player_id)
        result["answer"] = key
        return result
    if room["stage"] == "wants_out":
        says = _answer_request(canonical, save, player, row, team_id, key, today, minutes, option)
        if says:
            thread.append({"who": "you", "text": says, "date": today, "stage": room["stage"], "answer": key})
            reply = _request_reply(save, player, row, key, today)
            if reply:
                thread.append({"who": "him", "text": reply, "date": today, "stage": room["stage"]})
        _read_inbox(save, player_id)
        result = talk_room(canonical, save, player_id)
        result["answer"] = key
        return result
    spec = ANSWERS.get(key) or {"kind": option["kind"]}
    f = ways.facts(canonical, save, player, row, today)
    if spec["kind"] == "promise":
        promise = _make_promise(save, player, team_id, spec["promise"], today, minutes, option)
        if spec["promise"] in ("look", "shop"):
            says = ways.gm_says("give_look" if spec["promise"] == "look" else "shop", f)
        else:
            says = spec["says"].format(minutes=promise.get("minutes"), date=_long_date(str(promise.get("until"))))
        doubt = bool(f["broken_recently"]) or float(f["trust"]) <= -3.0
        lift = PROMISE_LIFT * (0.6 if doubt else 1.0)
        _lift(save, player_id, row, lift)
        index = STAGES.index(row.get("stage") or "content")
        if index > 0:
            row.update(stage=STAGES[index - 1], months=0, since=today)
            if row["stage"] == "content":
                row.update(public=False)
        row["waiting"] = promise["id"]
        row["answered_stage"] = row["stage"]      # he waits to see it kept; nothing more to answer meanwhile
        thread.append({"who": "you", "text": says, "date": today, "stage": room["stage"], "answer": key})
        reply_kind = {"look": "give_look"}.get(spec["promise"], spec["promise"])      # a "look" has its own lines (it named no minutes)
        reply = voice.promise_reply(reply_kind if reply_kind in voice.PROMISE_REPLIES else "minutes", doubt,
                                    {**f, "minutes": promise.get("minutes"), "date": _long_date(str(promise.get("until")))}, today[:7])
        thread.append({"who": "him", "text": reply, "date": today, "stage": room["stage"]})
        ways._remember(row, today, key, "promise", f["voiced"])
    elif key == "open_talks":
        thread.append({"who": "you", "text": spec["says"], "date": today, "stage": room["stage"], "answer": key})
        row["answered_stage"] = room["stage"]
    else:
        done = ways.apply_way(canonical, save, player, row, key, today, f)
        thread.append({"who": "you", "text": done["says"], "date": today, "stage": room["stage"], "answer": key})
        thread.append({"who": "him", "text": done["reply"], "date": today, "stage": room["stage"]})
        if done["closes"]:
            row["answered_stage"] = room["stage"]
    del thread[:-16]
    _read_inbox(save, player_id)
    result = talk_room(canonical, save, player_id)
    result["answer"] = key
    return result


def locker_room_memories(save: Mapping[str, Any], player_id: str) -> list[dict[str, Any]]:
    from .locker_room import memories_of
    return memories_of(save, player_id)


def _request_reply(save: Mapping[str, Any], player: Mapping[str, Any], row: Mapping[str, Any], key: str, today: str) -> str:
    """What he says back to a trade-request answer (agree, talk him down, refuse)."""
    from . import player_talk_ways as ways, player_voice as voice
    f = {"pid": str(player["id"]), "ego": personality_ego(player["id"]), "age": float(player.get("age") or 27.0),
         "voice": "ordinary", "coach": "", "date": _long_date(str(row.get("deadline") or today))}
    if key == "agree":
        return voice.promise_reply("agree", False, f, today[:7])
    if key.startswith("down_"):
        return voice.promise_reply("down", False, f, today[:7])
    if key == "refuse":
        return voice.refuse_reply(f["ego"], f, today[:7])
    return ""


def personality_ego(pid: Any) -> str:
    from .player_people import personality
    return personality(str(pid))["ego"]


def _read_inbox(save: dict[str, Any], player_id: str) -> None:
    for item in save.get("inbox_items") or []:
        if item.get("kind") == "player_mood" and str(item.get("player_id")) == str(player_id):
            item["status"] = "read"


def _answer_request(canonical: Mapping[str, Any], save: dict[str, Any], player: Mapping[str, Any], row: dict[str, Any],
                    team_id: str, key: str, today: str, minutes: int | None, option: Mapping[str, Any]) -> str:
    """Agree, talk him down (a promise from his complaint's list), refuse him, or suspend him once he sits out."""
    from .player_people import _deadline_for, _place, personality
    from .save import add_news, apply_team_morale_delta
    pid = str(player["id"])
    name, place = player.get("name") or "He", _place(canonical, team_id)
    if key == "agree":
        until = row.get("deadline") if str(row.get("deadline") or "") > today else _deadline_for(today)
        promise = _make_promise(save, player, team_id, "trade_by", today, None, {"until": until})
        row.update(agreed=today, waiting=promise["id"], answered_stage="wants_out", deadline=promise["until"])
        if row.get("toxic"):                     # the situation has changed: he plays while you look for a deal
            _end_holdout(save, pid)
            row.pop("toxic", None)
            row.pop("holdout", None)
        return REQUEST_ANSWERS["agree"]["says"].format(date=_long_date(str(promise["until"])))
    if key.startswith("down_"):
        spec = ANSWERS[key[len("down_"):]]
        promise = _make_promise(save, player, team_id, spec["promise"], today, minutes, option)
        _lift(save, pid, row, PROMISE_LIFT)
        row.update(stage="unhappy", months=0, since=today, waiting=promise["id"], answered_stage="unhappy")
        row.pop("deadline", None)
        if row.get("concern") == "teammate":        # slice 5: the promise also settles the feud a little
            from .teammates import settle_from_request
            settle_from_request(save, pid, promise["id"])
        return spec["says"].format(minutes=promise.get("minutes"), date=_long_date(str(promise.get("until"))))
    if key == "refuse":
        row.update(refused=today, answered_stage="wants_out")
        ego = personality(pid)["ego"]
        if ego != "professional":
            row["public"] = True                 # he lets it be known
        if ego == "difficult":
            _turn_toxic(canonical, save, row, pid, team_id, today, name, place)
        return REQUEST_ANSWERS["refuse"]["says"]
    if key == "dock":
        row["docking"] = today
        sitting = sitting_out(save, pid)
        if sitting:
            _dock(canonical, save, pid, team_id, sitting["games_left"] if row.get("holdout") != "indefinite"
                  else _games_this_month(save, team_id, today), "holdout", today)
        return REQUEST_ANSWERS["dock"]["says"]
    if key == "suspend":
        _sit(save, pid, team_id, SUSPENSION_GAMES, "suspension", "suspended by the team", today)
        _dock(canonical, save, pid, team_id, SUSPENSION_GAMES, "suspension", today)
        apply_team_morale_delta(save, team_id, SUSPEND_TEAM_MORALE)
        ct._bump_morale(save, pid, contract_satisfaction=SUSPEND_CONTRACT)
        ct._move_relationship(save, team_id, ct.agency_for(pid)["id"], -1, today, "suspension")
        row["suspended"] = today
        add_news(save, "player_mood", SUSPENDED_NEWS.format(name=name, place=place, games=SUSPENSION_GAMES), date_value=today)
        # How he takes it is who he is (no dice): an outspoken player digs in, a quieter one comes back.
        says = REQUEST_ANSWERS["suspend"]["says"].format(games=SUSPENSION_GAMES)
        if personality(pid)["voice"] == "outspoken":
            row["digs_in"] = today
            ct._bump_morale(save, pid, overall=-4.0)
            reply = DIGS_IN_REPLY
        else:
            row.pop("toxic", None)
            row.pop("holdout", None)
            row["calmed"] = today
            reply = CALMS_REPLY
        row.setdefault("thread", []).append({"who": "you", "text": says, "date": today, "stage": "wants_out", "answer": key})
        row["thread"].append({"who": "him", "text": reply, "date": today, "stage": "wants_out"})
        return ""
    raise ValueError("That answer is not on offer.")


def _turn_toxic(canonical: Mapping[str, Any], save: dict[str, Any], row: dict[str, Any], pid: str, team_id: str,
                today: str, name: str, place: str) -> None:
    """A difficult player who was turned down (or whose agreed trade never came) refuses to play, and the locker room
    pays (request_month). How long depends on how difficult he is, by his personality and mood (no dice): the most
    difficult (outspoken as well, and deeply unhappy) holds out until he is traded or the situation changes (Simmons
    2021-22, Harden 2023, Butler 2025); the others sit out a stretch of games now and another each month."""
    from .player_people import personality
    from .save import add_news
    if row.get("toxic"):
        return
    row["toxic"] = today
    row["public"] = True
    person = personality(pid)
    from .player_people import mood_score
    mood = mood_score(save, pid)
    extreme = person["voice"] == "outspoken" and mood <= EXTREME_MOOD
    row["holdout"] = "indefinite" if extreme else "monthly"
    _sit(save, pid, team_id, INDEFINITE_GAMES if extreme else HOLDOUT_GAMES, "holdout", "refusing to play: wants a trade", today)
    add_news(save, "player_mood", (HOLDOUT_NEWS if extreme else REFUSED_NEWS).format(name=name, place=place), date_value=today)


def _end_holdout(save: dict[str, Any], pid: str) -> None:
    for state in save.get("health_states") or []:
        if str(state.get("player_id")) == pid and ((state.get("user_rest") or {}).get("kind") == "holdout"):
            state.pop("user_rest", None)


def _games_this_month(save: Mapping[str, Any], team_id: str, today: str) -> int:
    """About how many games the team plays in the month ahead (for docking an open-ended holdout a month at a time)."""
    return 15 if int(today[5:7]) in (11, 12, 1, 2, 3) else 8 if int(today[5:7]) in (10, 4) else 0


def _season_salary(canonical: Mapping[str, Any], pid: str) -> float:
    from .transactions import contract_for_player, current_salary
    try:
        return float(current_salary(contract_for_player(dict(canonical), pid)) or 0.0)
    except Exception:   # a league view without contracts (tests)
        return 0.0


def _dock(canonical: Mapping[str, Any], save: dict[str, Any], pid: str, team_id: str, games: int, kind: str,
          today: str) -> float:
    """Dock his pay for these games at 1/110 of his season's salary each (the league's rule for a suspension). The
    team keeps the money and its luxury-tax bill counts payroll less the docked pay (trade_tax.record_season_payrolls);
    the salary cap figure is unchanged. Returns the amount."""
    amount = round(_season_salary(canonical, pid) * PAY_SHARE_PER_GAME * max(0, int(games)))
    if amount <= 0:
        return 0.0
    from .save import season_label_from_start, season_start_year_from_date
    season = season_label_from_start(season_start_year_from_date(today))
    store(save).setdefault("docked", []).append({"date": today, "season": season, "team_id": team_id,
                                                 "player_id": pid, "games": int(games), "amount": amount, "kind": kind})
    return float(amount)


def docked_total(save: Mapping[str, Any], player_id: str | None = None, team_id: str | None = None,
                 season: str | None = None) -> float:
    return float(sum(row["amount"] for row in ((save.get(STORE_KEY) or {}).get("docked") or [])
                     if (player_id is None or row["player_id"] == str(player_id))
                     and (team_id is None or row["team_id"] == str(team_id))
                     and (season is None or row["season"] == season)))


def sitting_out(save: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    """His current sit-out or suspension: {"kind", "games_left"} (the GM's rest list carries it), or None."""
    state = next((s for s in save.get("health_states") or [] if str(s.get("player_id")) == str(player_id)), None)
    rest = (state or {}).get("user_rest") or {}
    if rest.get("kind") in ("holdout", "suspension") and int(rest.get("games_left") or 0) > 0:
        return {"kind": rest["kind"], "games_left": int(rest["games_left"])}
    return None


def _sit(save: dict[str, Any], pid: str, team_id: str, games: int, kind: str, reason: str, today: str) -> None:
    """Keep him out of his team's next games, through the same list the GM's own rest uses (health.apply_user_rest):
    he is simply not in the lineup; when he plays he plays at his full ratings."""
    from .health import default_state_dict
    states = save.setdefault("health_states", [])
    state = next((s for s in states if str(s.get("player_id")) == pid), None)
    if state is None:
        state = default_state_dict(pid, today)
        states.append(state)
    state["user_rest"] = {"games_left": int(games), "games": int(games), "since": today, "team_id": team_id,
                          "kind": kind, "reason": reason}


def request_month(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> list[dict[str, Any]]:
    """Once a month, for your players who asked out: a player refusing to play sits out another stretch (or goes on
    holding out) and costs the locker room (not while suspended), with his pay docked if you chose to; an ordinary
    player who was turned down sulks. A request always has an answer first: an unanswered one stops the sim
    (unanswered_requests). Returns what happened."""
    from .player_people import _place, personality, players_speak_up
    from .save import apply_team_morale_delta, human_controlled_team_ids
    people = store(save)
    month = str(day)[:7]
    if people.get("request_month") == month:
        return []
    people["request_month"] = month
    if not players_speak_up(save):
        return []
    day = str(day)[:10]
    humans = set(human_controlled_team_ids(save))
    names = {str(p.get("id")): p.get("name") or "He" for p in canonical.get("players", []) or []}
    events = []
    for pid, row in list(((save.get(STORE_KEY) or {}).get("ladder") or {}).items()):
        team_id = row.get("team_id")
        if team_id not in humans or row.get("stage") != "wants_out":
            row.pop("toxic", None)
            continue
        if _current_team(canonical, save, pid) != team_id:
            continue
        ego = personality(pid)["ego"]
        if row.get("toxic"):
            sitting = sitting_out(save, pid)
            if sitting and sitting["kind"] == "suspension":
                continue
            apply_team_morale_delta(save, team_id, TOXIC_TEAM_MORALE)
            for mate in ct._team_roster_ids(save, None, team_id):
                if mate != pid:
                    ct._bump_morale(save, mate, team_confidence=TOXIC_TEAMMATES)
            indefinite = row.get("holdout") == "indefinite"
            if not sitting:
                _sit(save, pid, team_id, INDEFINITE_GAMES if indefinite else HOLDOUT_GAMES, "holdout",
                     "refusing to play: wants a trade", day)
            if row.get("docking"):
                _dock(canonical, save, pid, team_id, _games_this_month(save, team_id, day) if indefinite
                      else (0 if sitting else HOLDOUT_GAMES), "holdout", day)
            events.append({"player_id": pid, "event": "holdout"})
        elif row.get("refused") and ego == "ordinary":
            for mate in ct._team_roster_ids(save, None, team_id):
                if mate != pid:
                    ct._bump_morale(save, mate, team_confidence=SULK_TEAMMATES)
            events.append({"player_id": pid, "event": "sulk"})
    return events


def _live_kind(save: Mapping[str, Any], player_id: str, kind: str) -> bool:
    return any(p.get("kind") == kind for p in live_promises(save, player_id))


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
    elif kind == "trade_by":
        promise = {**base, "until": str(option.get("until") or _deadline(today))}
    elif kind == "look":                         # PASS7: a real chance, no number; kept if his minutes rise
        from .player_talk_ways import LOOK_DAYS
        promise = {**base, "until": _add_days(today, LOOK_DAYS), "base_mpg": round(mpg, 2), "light": True,
                   "snap": {"games": games, "minutes": float(stats.get("minutes") or 0.0)}}
    elif kind == "shop":                         # PASS7: "I'll see what's out there": he goes on your trade block, and stays
        from .player_talk_ways import SHOP_DAYS
        block = save.setdefault("team_trade_blocks", {}).setdefault(team_id, [])
        if pid not in block:
            if len(block) >= 6:
                raise ValueError("Your trade block is full.")
            block.append(pid)
        promise = {**base, "until": _add_days(today, SHOP_DAYS), "light": True}
    else:   # coach_review
        promise = {**base, "until": ct.season_end_date(today), "coach": _head_coach(save, team_id)}
    promise["id"] = f"{kind}|talk|{team_id}|{pid}|{today}"
    ct.book(save)["promises"].append(promise)
    return promise


# ------------------------------------------------------------------------------------------------------ checking
def promise_day(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> list[dict[str, Any]]:
    """One calendar day: check the new kinds of promise and settle contract talks' minutes promises made in a
    conversation (their kept or broken costs on the ladder). Returns the promises settled today."""
    from .player_talk_ways import revisit_due
    revisit_due(canonical, save, str(day)[:10])      # PASS7: "give it until a date" has come round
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
            if kind in ("trade_by", "shop"):     # he was moved, as agreed (or as you said you would try)
                promise.update(status="kept", kept=day, people_settled=day)
                ledger = store(save).setdefault("promise_ledger", [])
                ledger.append({"date": day, "player_id": str(promise["player_id"]), "team_id": promise["team_id"],
                               "kind": kind, "result": "kept"})
                settled.append({"player_id": str(promise["player_id"]), "kind": kind, "kept": True})
                continue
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
    if kind == "look":
        from .player_talk_ways import look_verdict
        return look_verdict(save, promise, day)
    if kind == "shop":
        from .player_talk_ways import shop_verdict
        return shop_verdict(save, promise, day, _current_team(canonical, save, pid))
    if kind == "trade_by":                       # still here on the agreed date (a move ends it as kept, above)
        return False if day > until else None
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
    light = promise.get("kind") in LIGHT_KINDS
    from .locker_room import add_memory
    if kept:
        if row is not None:
            _lift(save, pid, row, KEPT_LIFT * (0.6 if light else 1.0))
            index = STAGES.index(row.get("stage") or "content")
            if index > 0:
                row.update(stage=STAGES[index - 1], months=0, since=day)
        # PASS7: he remembers that you did what you said (trust in management), a little for a small promise
        add_memory(save, pid, "promise_kept", day, mood=1.5 if not light else 0.6, trust=1.2 if not light else 0.5,
                   half_life=90.0, text="that you kept your word", about_id=str(promise.get("id")), team_id=team_id, tone="glad")
        if not light:
            add_news(save, "player_mood", KEPT_NEWS.format(name=name), date_value=day)
    elif light:
        # A smaller promise, smaller costs: he is let down, not betrayed (no agency step, no teammate hit, no news).
        if row is not None:
            _lift(save, pid, row, BROKEN_DROP * 0.5)
            row.update(answered_stage=None)
        add_memory(save, pid, "promise_broken_small", day, mood=-1.5, belief=-0.5, trust=-1.2, half_life=75.0,
                   text="the small thing you said you would do", about_id=str(promise.get("id")), team_id=team_id, tone="hurt")
        people.setdefault("distrust", {}).setdefault(pid, {})[str(promise.get("kind"))] = ct.season_end_date(day)
    else:
        add_memory(save, pid, "promise_broken", day, mood=-3.0, belief=-1.0, trust=-3.0, half_life=120.0,
                   text="the promise you broke", about_id=str(promise.get("id")), team_id=team_id, tone="hurt")
        for mate in ct._team_roster_ids(save, None, team_id):
            if mate != pid:
                add_memory(save, mate, "promise_broken_other", day, trust=-0.8, half_life=120.0,
                           text=f"how {name} was treated", about_id=str(promise.get("id")), team_id=team_id, tone="hurt")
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
        if promise.get("kind") == "trade_by" and row is not None:
            from .player_people import _place, personality
            row["public"] = True
            if personality(pid)["ego"] == "difficult":
                _turn_toxic(canonical, save, row, pid, team_id, day, name, _place(canonical, team_id))
        if not quiet_break:
            add_news(save, "player_mood", BROKEN_NEWS.format(name=name), date_value=day)
    ledger = people.setdefault("promise_ledger", [])
    ledger.append({"date": day, "player_id": pid, "team_id": team_id, "kind": promise.get("kind"),
                   "result": "kept" if kept else "broken"})
    del ledger[:-400]
    return {"player_id": pid, "kind": promise.get("kind"), "kept": kept}


def unanswered_requests(save: Mapping[str, Any]) -> list[tuple[str, str]]:
    """Your players with a trade request you have not answered: [(player_id, name)]. A request must be answered: the
    game's own sim stops for it (save.guard_required_phase_actions, when player_people.stopping_for_requests)."""
    from .player_people import players_speak_up
    from .save import human_controlled_team_ids
    if not players_speak_up(save):
        return []
    humans = set(human_controlled_team_ids(dict(save)))
    names = {str(p.get("player_id")): p.get("player_name") for p in live_promises(save)}
    out = []
    for pid, row in ((save.get(STORE_KEY) or {}).get("ladder") or {}).items():
        if row.get("team_id") in humans and row.get("stage") == "wants_out" and row.get("answered_stage") != "wants_out":
            out.append((pid, row.get("name") or names.get(pid) or pid))
    return sorted(out)
