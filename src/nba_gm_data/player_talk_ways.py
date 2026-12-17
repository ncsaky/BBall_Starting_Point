"""More ways to answer a player (PASS7-LOCKER-ROOM, 2026-12-17): the conversation layer on top of player_talks.

Until now an answer to an unhappy player was a promise (tracked) or "earn it" (a flat cost). Most of the time a GM can't
or won't give what is asked, and the only honest options hurt. Now a player may be answered in ways that fit who he is:

| Way | What it is | Tracked? |
|---|---|---|
| be honest | the rotation stays, and why (who is ahead of him, what the coach plans) | no, but remembered |
| explain his value | what he gives the team | no, remembered |
| a different role | a job that fits (veterans, role players); lowers what he expects of his minutes for the season | until season's end |
| a look | a real chance with no number: kept if his minutes rise over the next five weeks | yes (lighter than a promise) |
| earn it / firm no | no, plainly | remembered |
| come back later | "give me until a date"; he waits, then returns on the date | yes (a date) |
| a move that suits us both | "I'll see what's out there": he goes on your trade block | yes (stays on the block) |
| what else is bothering him | he says what is behind it (a memory, money, losing); not an answer | no |

How a player takes an answer is **not random and not the same for everyone** (``reaction``): a score from who he is
(patient or outspoken, professional or difficult), his age (a veteran takes honesty and a changed role; a 22-year-old
wants a real chance), what he cares about most (minutes, winning, money, loyalty), whether his complaint is fair for his
level, how much he trusts the front office, whether you have broken a promise to him lately, and what you have
**already told him**: the same answer twice in ten weeks lands worse. It lands, lands halfway, or sours. Nothing is
rolled: the same player in the same spot always answers the same way, and the screens never show the score.

A good answer calms him for a while (he does not move up the ladder), a half answer gives him one quiet month, a bad one
costs him and counts as another month under his line. Nothing here touches ratings or results.
"""
from __future__ import annotations

from datetime import date as _date, timedelta
from typing import Any, Mapping

from . import locker_room, player_voice as voice
from . import player_people as _people
from .player_people import STORE_KEY, _priorities, expected_minutes, standing, store

HISTORY_KEPT = 14
REPEAT_DAYS = 75
FAIR_GAP = 4.0

# reaction score -> outcome
LANDS, MIXED = 0.9, 0.1

# how each way sits with an ordinary player (added to; see reaction())
BASE = {"be_honest": 0.5, "explain_value": 0.3, "different_role": 0.0, "give_look": 0.5, "earn_it": -0.2, "firm_no": 0.0,
        "revisit": 0.4, "shop": 0.3, "back_coach": 0.0, "rebuilding": 0.2, "not_now": 0.0,
        "explain_move": 0.3, "acknowledge": 0.7, "move_on": -0.3}

EFFECTS = {   # per outcome: concern points, overall, calm days, trust
    "lands": {"concern": 5.0, "overall": 2.0, "calm": 45, "trust": 0.8},
    "mixed": {"concern": 1.5, "overall": 0.0, "calm": 21, "trust": 0.0},
    "sours": {"concern": -3.0, "overall": -2.0, "calm": 0, "trust": -0.5},
}
WAY_EFFECT_SCALE = {"earn_it": 0.6, "firm_no": 1.0, "back_coach": 0.8, "rebuilding": 0.6, "not_now": 0.6}

LOOK_DAYS = 35
LOOK_MIN_GAMES = 6
LOOK_GAIN = 2.5
SHOP_DAYS = 45
REVISIT_DAYS = 30
ROLE_ACCEPTED_MINUTES = 4.0


def _first_last(name: str) -> tuple[str, str]:
    parts = [p for p in str(name or "").replace(",", " ").split() if p]
    suffixes = {"jr.", "jr", "sr.", "sr", "ii", "iii", "iv", "v"}
    core = [p for p in parts if p.lower() not in suffixes] or parts or ["He"]
    return core[0], core[-1]


def _date_text(value: str) -> str:
    from .player_people import _long_date
    return _long_date(value)


def _add_days(today: str, days: int) -> str:
    return (_date.fromisoformat(today[:10]) + timedelta(days=days)).isoformat()


# ----------------------------------------------------------------------------------------------------- the facts
def facts(canonical: Mapping[str, Any], save: Mapping[str, Any], player: Mapping[str, Any], row: Mapping[str, Any],
          today: str) -> dict[str, Any]:
    """Everything the words and the reactions may use about him right now."""
    from . import franchise_ties
    from .player_talks import _fair, _head_coach, _minutes_now, _season_line
    pid = str(player["id"])
    team_id = str(row.get("team_id") or player.get("team_id") or "")
    person = _people.personality(pid)      # looked up at call time (tests replace it)
    age = float(player.get("display_age", player.get("age")) or 27.0)
    mpg, played = _minutes_now(canonical, save, pid)
    expected = float(expected_minutes(save, pid) or 0.0)
    voiced = row.get("voiced") or row.get("concern") or "role"
    fair = _fair(canonical, save, pid, voiced)
    first, last = _first_last(player.get("name"))
    prio = _priorities(canonical).get(pid) or {}
    top = max(("role", "winning", "money", "loyalty"), key=lambda k: float(prio.get(k) or 0.0)) if prio else "role"
    record = (save.get("team_records") or {}).get(team_id) or {}
    wins, losses = int(record.get("wins") or 0), int(record.get("losses") or 0)
    pct = wins / (wins + losses) if wins + losses >= 10 else 0.5
    coach = _head_coach(save, team_id).split("|")[-1]
    coach_last = _first_last(coach)[1] if coach and coach != "None" else "the coach"
    centre = str(player.get("position") or "").upper() == "C"
    ahead = []
    for mate in canonical.get("players", []) or []:
        mid = str(mate.get("id"))
        if mid == pid or locker_room_team(canonical, save, mid) != team_id:
            continue
        if (str(mate.get("position") or "").upper() == "C") != centre:
            continue
        mate_mpg, mate_played = _minutes_now(canonical, save, mid)
        if mate_mpg > mpg + 1.0:
            ahead.append((mate_mpg, _first_last(mate.get("name"))[1]))
    ahead = [name for _m, name in sorted(ahead, reverse=True)[:2]]
    tie = franchise_ties.franchise_tie(dict(save), dict(player), team_id) if team_id else {"seasons": 0}
    history = list(row.get("talks") or [])
    today_n = locker_room._ordinal(today)
    recent = [h for h in history if today_n - locker_room._ordinal(h.get("date") or today) <= REPEAT_DAYS]
    ledger = (store_get(save)).get("promise_ledger") or []
    broken = [x for x in ledger if x.get("player_id") == pid and x.get("result") == "broken"
              and today_n - locker_room._ordinal(x.get("date") or today) <= 180]
    return {
        "pid": pid, "first": first, "last": last, "name": player.get("name"), "team_id": team_id,
        "voice": person["voice"], "ego": person["ego"], "age": age, "expected": expected, "minutes": f"{mpg:.0f}",
        "mpg": mpg, "played": played, "gap": max(0.0, expected - mpg), "fair": bool(fair and fair.get("fair")),
        "unfair": bool(fair and not fair.get("fair")), "top": top, "contender": pct >= 0.55 or _champion(save, team_id),
        "record": f"{wins}-{losses}" if wins + losses >= 10 else "", "wins": wins, "losses": losses,
        "coach": coach_last, "ahead": " and ".join(ahead), "seasons": int(tie.get("seasons") or 0),
        "starter_level": expected >= 24.0, "star_level": expected >= 28.0,
        "history": recent, "all_history": history, "broken_recently": len(broken),
        "trust": locker_room.management_trust(save, pid), "stage": row.get("stage") or "content",
        "voiced": voiced, "again": bool(recent), "asked_stage": row.get("asked_stage"),
    }


def store_get(save: Mapping[str, Any]) -> Mapping[str, Any]:
    return save.get(STORE_KEY) or {}


def locker_room_team(canonical: Mapping[str, Any], save: Mapping[str, Any], pid: str) -> str | None:
    from .player_people import _current_team
    return _current_team(canonical, save, pid)


def _champion(save: Mapping[str, Any], team_id: str) -> bool:
    from .franchise_ties import defending_champion
    return defending_champion(dict(save)) == team_id


# ------------------------------------------------------------------------------------------------ the reaction
def reaction_score(approach: str, f: Mapping[str, Any]) -> float:
    """How well this player takes this answer, from who he is and what has gone before. Never shown, never random."""
    score = BASE.get(approach, 0.0)
    voice_, ego, age, top = f["voice"], f["ego"], f["age"], f["top"]
    score += {"patient": 0.4, "ordinary": 0.0, "outspoken": -0.4}[voice_]
    score += {"professional": 0.4, "ordinary": 0.0, "difficult": -0.5}[ego]
    vet, young = age >= 31.0, age <= 23.0
    fair, unfair = f["fair"], f["unfair"]
    if approach in ("be_honest", "firm_no"):
        score += 0.3 if vet else -0.3 if young else 0.0
        score += {"role": -0.3, "winning": 0.1, "loyalty": 0.3, "money": 0.0}.get(top, 0.0)
        score += -0.3 if fair else 0.3 if unfair else 0.0
        score += -0.4 if f["gap"] >= 10 else 0.0
        if approach == "firm_no":
            score += -0.5 if fair else 0.4
    elif approach == "explain_value":
        score += 0.4 if vet else -0.3 if young else 0.0
        score += {"winning": 0.4, "role": -0.3, "money": -0.2, "loyalty": 0.2}.get(top, 0.0)
        score += 0.2 if f["contender"] else 0.0
        score += -0.3 if f["gap"] >= 10 else 0.0
        score += -0.3 if f["broken_recently"] else 0.0
    elif approach == "different_role":
        score += 0.6 if vet else -0.7 if young else (0.2 if age >= 28 else 0.0)
        score += {"winning": 0.3, "role": -0.4, "loyalty": 0.2}.get(top, 0.0)
        score += 0.2 if f["contender"] else 0.0
        score += -0.5 if f["star_level"] else 0.0
    elif approach == "give_look":
        score += 0.3 if young else 0.0
        score += {"role": 0.2, "winning": 0.0}.get(top, 0.0)
        score += -0.6 if f["broken_recently"] else 0.0
        score += -0.3 if f["gap"] >= 12 else 0.0
    elif approach == "earn_it":
        score += -0.6 if fair else 0.3 if unfair else 0.0
        score += 0.3 if vet or ego == "professional" else 0.0
    elif approach == "revisit":
        score += -0.3 if young else 0.0
        score += {"loyalty": 0.3, "winning": 0.0, "role": -0.1}.get(top, 0.0)
        score += -0.4 if f["gap"] >= 10 else 0.0
    elif approach == "shop":
        score += 0.4 if f["stage"] in ("unhappy", "wants_out") else 0.0
        score += -0.7 if f["top"] == "loyalty" else 0.0
        score += -0.4 if f["seasons"] >= 5 else 0.0
        score += 0.3 if f["gap"] >= 8 else 0.0
    elif approach in ("explain_move", "acknowledge", "move_on"):
        pass   # their own kind-by-kind adjustment is added by grievance_reaction
    elif approach == "rebuilding":
        score += 0.4 if young else -0.4 if vet else 0.0
        score += -0.5 if f["top"] == "winning" else 0.0
    # what you have told him already
    repeats = sum(1 for h in f["history"] if h.get("approach") == approach)
    score -= 0.7 * repeats * (1.3 if approach == "revisit" else 1.0)
    if f["history"] and approach in ("be_honest", "explain_value", "earn_it", "firm_no", "different_role") \
            and not any(h.get("approach") == approach for h in f["history"]):
        pass
    score += max(-0.5, min(0.5, 0.04 * float(f["trust"])))
    grief = locker_room.grievance(f["_save"], f["pid"]) if f.get("_save") is not None else None
    if grief and approach not in ("explain_move", "acknowledge", "move_on"):
        score -= 0.3          # "this isn't about the minutes"
    return score


def reaction(approach: str, f: Mapping[str, Any]) -> tuple[str, float]:
    score = reaction_score(approach, f)
    return ("lands" if score >= LANDS else "mixed" if score >= MIXED else "sours"), score


# ---------------------------------------------------------------------------------------------------- the lines
def _why_rotation(f: Mapping[str, Any]) -> str:
    if f["ahead"]:
        return f"{f['ahead']} {'are' if ' and ' in f['ahead'] else 'is'} ahead of you, and {f['coach']} trusts the rotation he has."
    return f"{f['coach']} has the minutes where he wants them."


def _value_line(f: Mapping[str, Any]) -> str:
    if f["contender"] and f["record"]:
        return f"We're {f['record']}, and you're a reason why."
    if f["record"]:
        return f"We'd be worse without what you do. We're {f['record']} and I know it."
    return "We need what you do. I wouldn't say it if it weren't true."


def gm_says(key: str, f: Mapping[str, Any], date_text: str = "") -> str:
    """What you say, in one or two sentences (the thread shows it as your message)."""
    return {
        "be_honest": f"I'll be straight with you. The rotation isn't changing right now. {_why_rotation(f)}",
        "explain_value": f"Here's how I see it. {_value_line(f)}",
        "different_role": "What if your job changed? A clear role that wins games, instead of a spot you're fighting for.",
        "give_look": "I can't give you a number. You'll get a real look over the next month.",
        "earn_it": "Earn it in practice and the minutes will come.",
        "firm_no": "The answer is no. That isn't going to change this month.",
        "revisit": f"Give me until {date_text}. Then we sit down again.",
        "shop": "If you want a fresh start, I'll see what's out there. Nothing's decided.",
        "whats_wrong": "Is it just the minutes? Is anything else going on?",
        "explain_move": "Let me tell you why we did it.",
        "acknowledge": "You're right to be bothered. It wasn't easy for me either.",
        "move_on": "It's done. Let's focus on what's ahead.",
    }[key]


HINTS = {
    "be_honest": "Say the rotation stays, and why", "explain_value": "Tell him what he gives the team",
    "different_role": "A job that fits, for this season", "give_look": "A real chance, no number",
    "earn_it": "No promises", "firm_no": "The answer is no", "revisit": "Ask him to wait, with a date",
    "shop": "Put him on your trade block", "whats_wrong": "Ask what else is going on",
    "explain_move": "Why you made the trade", "acknowledge": "Admit it hurt", "move_on": "It's done",
}
LABELS = {
    "be_honest": "Be straight about the rotation", "explain_value": "Tell him what he gives you",
    "different_role": "Talk about a different role", "give_look": "Offer him a look",
    "earn_it": "Tell him to earn it", "firm_no": "Tell him it's no",
    "revisit": "Ask him to give it until {date}", "shop": "Say you'll see what's out there",
    "whats_wrong": "Ask what else is bothering him", "explain_move": "Explain the trade",
    "acknowledge": "Tell him it was hard", "move_on": "Tell him to move on",
}
SECONDARY = {"whats_wrong", "revisit"}


def role_ways(f: Mapping[str, Any]) -> list[tuple[str, float]]:
    """Which role-complaint answers fit this player, most fitting first (relevance, not the reaction)."""
    out: list[tuple[str, float]] = []
    age, gap, expected = f["age"], f["gap"], f["expected"]
    out.append(("promise_minutes", 0.8 if f["fair"] else 0.5))
    if expected >= 22.0 and f["mpg"] < 26.0:
        out.append(("promise_start", 0.7 if f["fair"] else 0.35))
    if 3.0 <= gap <= 14.0:
        out.append(("give_look", 0.85 if age <= 25 else 0.65))
    out.append(("be_honest", 0.8 if f["unfair"] or f["ego"] == "professional" or age >= 31 else 0.55))
    if not f["star_level"] and (age >= 28 or expected < 20.0):
        out.append(("different_role", 0.85 if age >= 31 else 0.6 if f["top"] == "winning" else 0.3))
    if expected >= 10.0:
        out.append(("explain_value", 0.8 if age >= 29 or f["top"] == "winning" else 0.4))
    if f["unfair"]:
        out.append(("firm_no", 0.7))
    out.append(("earn_it", 0.5 if f["unfair"] else 0.3))
    if f["stage"] == "unhappy" or (f["fair"] and gap >= 6.0):
        out.append(("shop", 0.6))
    return out


def direction_ways(f: Mapping[str, Any]) -> list[tuple[str, float]]:
    out = [("promise_help", 0.9), ("be_honest", 0.7 if f["age"] >= 29 else 0.5), ("rebuilding", 0.6)]
    if f["expected"] >= 10.0:
        out.append(("explain_value", 0.5 if f["top"] == "winning" else 0.3))
    if f["stage"] == "unhappy":
        out.append(("shop", 0.55))
    return out


def contract_ways(f: Mapping[str, Any]) -> list[tuple[str, float]]:
    return [("open_talks", 0.9), ("promise_talks", 0.8), ("be_honest", 0.5), ("not_now", 0.4)]


def pick_options(concern: str, f: Mapping[str, Any], builtin: Mapping[str, dict[str, Any]], today: str) -> list[dict[str, Any]]:
    """The answers to offer: the five that fit him best, then the quiet ones (what else is bothering him; ask him to
    wait). ``builtin`` carries the older answers' labels (player_talks.ANSWERS)."""
    ways = {"role": role_ways, "coach": role_ways, "direction": direction_ways, "contract": contract_ways}.get(concern, role_ways)(f)
    ways = sorted(ways, key=lambda item: (-item[1], item[0]))
    chosen: list[str] = []
    for key, _score in ways:
        if key in chosen:
            continue
        chosen.append(key)
        if len(chosen) == 5:
            break
    if concern == "coach":
        # a coach complaint always has the coach's own answers
        for key in ("back_coach", "coach_review"):
            if key not in chosen:
                chosen.insert(1, key)
        chosen = chosen[:6]
    until = _add_days(today, REVISIT_DAYS)
    options = []
    for key in chosen:
        options.append(_option(key, builtin, until))
    ask_done = f.get("asked_stage") == f["stage"]
    if not ask_done:
        options.append(_option("whats_wrong", builtin, until))
    if "revisit" not in chosen and f["stage"] != "wants_out":
        options.append(_option("revisit", builtin, until))
    return options


def _option(key: str, builtin: Mapping[str, dict[str, Any]], until: str) -> dict[str, Any]:
    spec = builtin.get(key) or {}
    kind = spec.get("kind") or ("promise" if key in ("give_look", "shop") else "stance")
    label = LABELS.get(key) or spec.get("label") or key
    option = {"key": key, "label": label.format(date=_date_text(until)), "kind": kind}
    if key in HINTS:
        option["hint"] = HINTS[key]
    if key in SECONDARY:
        option["secondary"] = True
    if key == "whats_wrong":
        option["kind"] = "ask"
    return option


# ------------------------------------------------------------------------------------------------ applying them
def _remember(row: dict[str, Any], today: str, approach: str, outcome: str, concern: str) -> None:
    talks = row.setdefault("talks", [])
    talks.append({"date": today, "approach": approach, "reaction": outcome, "concern": concern})
    del talks[:-HISTORY_KEPT]


def apply_way(canonical: Mapping[str, Any], save: dict[str, Any], player: Mapping[str, Any], row: dict[str, Any],
              key: str, today: str, f: dict[str, Any]) -> dict[str, Any]:
    """Apply a stance-like answer: returns {"says", "reply", "outcome", "closes"}. Does not make promises (the caller
    does, for "give_look" and "shop")."""
    from . import contract_talks as ct
    from .player_people import CONCERN_FIELDS
    pid = str(player["id"])
    month = today[:7]
    f = {**f, "_save": save}
    month_d = month
    if key == "whats_wrong":
        grief = locker_room.grievance(save, pid, today, floor=1.2, unvoiced=False)
        concern = f["voiced"] if f["voiced"] in ("role", "coach", "contract", "direction") else "role"
        text = grief.get("text") if grief else None
        reply = voice.whats_wrong(f, concern, text, month_d)
        if grief:
            locker_room.talked_about(save, pid, grief["id"], shrink=0.2)
        ct._bump_morale(save, pid, overall=1.5)          # at least somebody asked
        row["asked_stage"] = row.get("stage")
        _remember(row, today, key, "asked", concern)
        return {"says": gm_says(key, f), "reply": reply, "outcome": "asked", "closes": False}
    outcome, score = reaction(key, f)
    effect = EFFECTS[outcome]
    # PASS7: talking is not a faucet. Each earlier talk about his complaint in the last REPEAT_DAYS (whatever the answer)
    # halves what this one can do: he has heard it, and what moves him now is what you do, not another conversation.
    heard = sum(1 for h in f["history"] if h.get("reaction") != "asked" and h.get("concern") != "grievance")
    scale = WAY_EFFECT_SCALE.get(key, 1.0) * (0.5 ** heard if outcome != "sours" else 1.0)   # a bad answer never softens
    concern = f["voiced"] if f["voiced"] in CONCERN_FIELDS or f["voiced"] == "coach" else "role"
    field = CONCERN_FIELDS.get("role" if concern == "coach" else concern, "role_satisfaction")
    ct._bump_morale(save, pid, **{field: effect["concern"] * scale, "overall": effect["overall"] * scale})
    until = None
    if key == "revisit":
        until = _add_days(today, REVISIT_DAYS)
        row["revisit"] = {"date": until, "made": today}
        calm_to = None if outcome == "sours" else until      # "Later. It's always later.": the date stands, the patience does not
    else:
        calm_to = _add_days(today, int(effect["calm"] * 0.5 ** heard)) if int(effect["calm"] * 0.5 ** heard) >= 7 else None
    if calm_to:
        row["calm_until"] = calm_to
    if outcome == "sours":
        row["months"] = int(row.get("months") or 0) + 1       # it counts as another month under his line
    if outcome == "lands" and key == "different_role":
        store(save).setdefault("role_accepted", {})[pid] = {"minutes": -ROLE_ACCEPTED_MINUTES,
                                                           "until": ct.season_end_date(today), "made": today}
    if effect["trust"] and heard == 0 and key in ("be_honest", "explain_value", "firm_no", "earn_it", "different_role", "acknowledge"):
        locker_room.add_memory(save, pid, f"talk_{key}", today, trust=effect["trust"] * (1.2 if key == "be_honest" else 1.0),
                               half_life=120.0, text="how straight you were with him", team_id=f["team_id"],
                               tone="glad" if outcome == "lands" else "hurt")
    _remember(row, today, key, outcome, concern)
    says = gm_says(key, f, _date_text(until) if until else "")
    reply = voice.reply(key, outcome, {**f, "date": _date_text(until) if until else ""}, month)
    return {"says": says, "reply": reply, "outcome": outcome, "closes": True, "score": round(score, 2)}


# --------------------------------------------------------------------------------------- the grievance conversation
def grievance_room_options(entry: Mapping[str, Any]) -> list[dict[str, Any]]:
    return [{"key": key, "label": LABELS[key], "kind": "stance", "hint": HINTS[key]}
            for key in ("explain_move", "acknowledge", "move_on")]


GRIEVANCE_KIND = {   # how each hurt takes each answer (added to the reaction score)
    "friend": {"explain_move": -0.5, "acknowledge": 0.5, "move_on": -0.4},
    "cornerstone": {"explain_move": 0.0, "acknowledge": 0.2, "move_on": -0.5},
    "long_server": {"explain_move": 0.1, "acknowledge": 0.2, "move_on": -0.3},
    "flip": {"explain_move": -0.3, "acknowledge": 0.6, "move_on": -0.6},
    "title": {"explain_move": 0.3, "acknowledge": 0.0, "move_on": -0.2},
    "glue": {"explain_move": 0.1, "acknowledge": 0.2, "move_on": 0.0},
    "cheap": {"explain_move": 0.2, "acknowledge": -0.1, "move_on": -0.3},
}


def grievance_opening(canonical: Mapping[str, Any], save: Mapping[str, Any], player: Mapping[str, Any],
                      row: Mapping[str, Any], entry: Mapping[str, Any], today: str) -> str:
    f = facts(canonical, save, player, row, today)
    seasons = 0
    about = entry.get("about_id")
    about_player = next((p for p in canonical.get("players", []) or [] if str(p.get("id")) == str(about)), None)
    if about_player:
        from . import franchise_ties
        seasons = int(franchise_ties.franchise_tie(dict(save), dict(about_player), f["team_id"])["seasons"] or 0)
    days = locker_room._days_between(str(entry.get("day") or today), today)
    return voice.grievance_opening({**f, "about_seasons": seasons}, {**entry, "days": days}, today[:7])


def apply_grievance(canonical: Mapping[str, Any], save: dict[str, Any], player: Mapping[str, Any], row: dict[str, Any],
                    entry: Mapping[str, Any], key: str, today: str) -> dict[str, Any]:
    from . import contract_talks as ct
    pid = str(player["id"])
    f = {**facts(canonical, save, player, row, today), "_save": save}
    score = reaction_score(key, f) + GRIEVANCE_KIND.get(entry.get("kind"), {}).get(key, 0.0)
    # understanding the move helps most when the team got better or he asked out; naming it helps when he is hurt
    if key == "explain_move" and entry.get("kind") in ("cheap", "cornerstone", "long_server") and f["contender"] and f["top"] == "winning":
        score += 0.4
    outcome = "lands" if score >= LANDS else "mixed" if score >= MIXED else "sours"
    shrink = {"lands": 0.6, "mixed": 0.3, "sours": 0.0}[outcome]
    locker_room.talked_about(save, pid, entry["id"], shrink=shrink)
    if outcome == "lands":
        locker_room.add_memory(save, pid, f"heard_{key}", today, trust=0.6, half_life=120.0, text="how you handled it with him",
                               team_id=f["team_id"], tone="glad")
        ct._bump_morale(save, pid, overall=1.5)
    elif outcome == "sours":
        ct._bump_morale(save, pid, overall=-1.5)
    row.setdefault("grievances_talked", []).append(entry["id"])
    _remember(row, today, key, outcome, "grievance")
    reply = voice.grievance_reply(key, outcome, f, today[:7])
    return {"says": gm_says(key, f), "reply": reply, "outcome": outcome}


def grievance_for(save: Mapping[str, Any], row: Mapping[str, Any] | None, player_id: str, today: str) -> dict[str, Any] | None:
    """His strongest hurt he has not talked through, when he has no complaint to answer first."""
    entry = locker_room.grievance(save, player_id, today)
    if entry is None:
        return None
    if entry["id"] in ((row or {}).get("grievances_talked") or []):
        return None
    return entry


# -------------------------------------------------------------------------------------------- tracked: look, shop, wait
def look_verdict(save: Mapping[str, Any], promise: dict[str, Any], day: str) -> bool | None:
    """True kept, False broken, None not yet: five weeks, at least six games, his minutes up 2.5 a game."""
    until = str(promise.get("until") or "")
    if day < until:
        return None
    stats = (save.get("player_season_stats") or {}).get(str(promise["player_id"])) or {}
    games, minutes = int(stats.get("games") or 0), float(stats.get("minutes") or 0.0)
    snap = promise.get("snap") or {}
    if games < int(snap.get("games") or 0):
        snap = {"games": 0, "minutes": 0.0}
    played = games - int(snap.get("games") or 0)
    if played < LOOK_MIN_GAMES:
        if not promise.get("extended"):
            promise["extended"] = True
            promise["until"] = _add_days(day, 14)       # he was hurt or the schedule was thin: two more weeks, once
            return None
        return True                                        # not his fault and not yours
    mpg_now = (minutes - float(snap.get("minutes") or 0.0)) / max(1, played)
    return mpg_now >= float(promise.get("base_mpg") or 0.0) + LOOK_GAIN


def shop_verdict(save: Mapping[str, Any], promise: dict[str, Any], day: str, team_now: str | None) -> bool | None:
    block = (save.get("team_trade_blocks") or {}).get(str(promise["team_id"])) or []
    if team_now != promise.get("team_id"):
        return True
    if str(promise["player_id"]) not in block:
        return False                                        # you took him off the block
    return True if day >= str(promise.get("until") or "") else None


def revisit_due(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> list[str]:
    """Players whose "give it until" date has come: he is waiting for you again (or says never mind if it passed)."""
    from .player_people import _current_team, STAGES
    ladder = (save.get(STORE_KEY) or {}).get("ladder") or {}
    out = []
    by_id = {str(p.get("id")): p for p in canonical.get("players", []) or []}
    for pid, row in ladder.items():
        wait = row.get("revisit")
        if not wait:
            continue
        if _current_team(canonical, save, pid) != row.get("team_id"):
            row.pop("revisit", None)
            continue
        if day < str(wait.get("date")):
            continue
        row.pop("revisit", None)
        row.pop("calm_until", None)
        stage = row.get("stage") or "content"
        player = by_id.get(pid)
        if stage == "content" or player is None:
            continue
        f = facts(canonical, save, player, row, day)
        f["date"] = _date_text(wait["date"])
        thread = row.setdefault("thread", [])
        if f["gap"] <= 1.0 and f["voiced"] in ("role", "coach"):
            thread.append({"who": "him", "text": voice.never_mind_line(f, day[:7]), "date": day, "stage": stage})
            continue
        thread.append({"who": "him", "text": voice.due_line(f, day[:7]), "date": day, "stage": stage})
        row["answered_stage"] = None                  # he is waiting for you again
        row["due"] = day
        out.append(pid)
    return out
