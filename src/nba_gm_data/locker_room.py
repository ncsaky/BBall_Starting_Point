"""The locker room (PASS7-LOCKER-ROOM, 2026-12-17): why morale was pinned, what a player remembers, and how a trade is read.

**Why morale sat at 100.** A player's stored mood ("overall") and a team's morale, chemistry and confidence were running
tallies of results: a win added, a loss subtracted, and nothing ever faded, so any winning team climbed to the top and
stayed (on the Washington career at 18-4: team morale 99, every starter's mood 100, with 30 to 50 points to spare, so no
trade or complaint could show). Now:

- every game the tallies fade a little toward neutral (a player's mood 2% a game toward 56, a team's numbers 3.5% a game
  toward 55), so a winning team settles high (a 60-win team near 80, a champion's players around 85 shown) instead of at
  the ceiling, and a losing team can climb back;
- the shown mood curves softly near the ends instead of clipping (``soft_scale``), so elite and miserable stay distinguishable;
- the numbers a team shows read its people (``team_view``): morale from the players' moods weighted by minutes, confidence
  from their belief in the team, chemistry from time together, friendships and feuds, blended with the stored results;
- an old save is settled once (``settle_once``): the distance from neutral shrinks by 40%, then the fade does the rest.

**Memory.** Each player keeps a short list of dated memories (``add_memory``): one plain line about what happened ("his
close friend Cason Wallace being traded"), a mood part and a belief part that fade over weeks, and a slower part, trust in
management, that fades over months. Memories explain themselves: they show on his page, in his conversation and in the
inbox, and a conversation can change them (``talked_about``). They never touch ratings or results.

**Reading a trade.** When a player leaves, every teammate who stays reads it (``read_trade``): a franchise cornerstone going
without asking out ("loyalty isn't rewarded"), a close friend, a player flipped soon after a new deal ("promises mean little"),
a title core broken up, a glue guy; and softer when the move is understood: he asked out, he was a problem, the team clearly
got better and wants to win now. A fringe player with no ties produces nothing. Personality scales it (loyalty, voice,
standing) and caps keep one trade from starting a revolt. Applies to every team; only the user's team gets an inbox line.

Everything here is morale. The game engine reads none of it.
"""
from __future__ import annotations

import math
from datetime import date as _date
from typing import Any, Mapping

from .player_people import STORE_KEY, expected_minutes, personality, standing, store

MEMORY_KEY = "memories"
VERSION = 1

# ------------------------------------------------------------------------------------------------ the fade
PLAYER_ANCHOR = 56.0
PLAYER_LEAK = 0.02       # of the distance to neutral, each game he plays
TEAM_ANCHOR = 55.0
TEAM_LEAK = 0.05         # of the distance, each game the team plays
SETTLE_SHARE = 0.6       # an old save keeps this share of its distance from neutral, once
SOFT_FROM_TOP = 70.0     # the shown mood curves above this ...  (a raw 135 reads about 97, not 100)
SOFT_FROM_BOTTOM = 30.0  # ... and below this, reaching 100 and 0 only far away (no clipping)
SOFT_SPAN = 45.0


def soft_scale(value: float) -> float:
    """The shown mood: unchanged in the middle, curving smoothly into 0 and 100 at the ends."""
    value = float(value)
    if value > SOFT_FROM_TOP:
        room = 100.0 - SOFT_FROM_TOP
        return SOFT_FROM_TOP + room * math.tanh((value - SOFT_FROM_TOP) / SOFT_SPAN)
    if value < SOFT_FROM_BOTTOM:
        return SOFT_FROM_BOTTOM - SOFT_FROM_BOTTOM * math.tanh((SOFT_FROM_BOTTOM - value) / SOFT_SPAN)
    return value


def fade_player(morale: dict[str, Any]) -> None:
    """One game's fade of his stored mood toward neutral (save.update_player_game_morale calls it before the result)."""
    now = float(morale.get("overall", 56.0))
    morale["overall"] = round(now - PLAYER_LEAK * (now - PLAYER_ANCHOR), 2)


def fade_team(morale: dict[str, Any]) -> None:
    for key in ("overall", "chemistry", "confidence"):
        now = float(morale.get(key, TEAM_ANCHOR))
        morale[key] = round(now - TEAM_LEAK * (now - TEAM_ANCHOR), 2)


def settle_once(save: dict[str, Any]) -> bool:
    """Bring a save made before this model to the new scale, once: each stored mood and team number keeps 60% of its
    distance from neutral. A pinned dynasty reads about 80 at once and finds its level over the next month of games."""
    book = store(save)
    if book.get("locker_version") == VERSION:
        return False
    book["locker_version"] = VERSION
    if not save.get("player_morale") and not save.get("team_morale"):
        return False
    for row in (save.get("player_morale") or {}).values():
        if "overall" in row:
            row["overall"] = round(PLAYER_ANCHOR + SETTLE_SHARE * (float(row["overall"]) - PLAYER_ANCHOR), 2)
    for row in (save.get("team_morale") or {}).values():
        for key in ("overall", "chemistry", "confidence"):
            if key in row:
                row[key] = round(TEAM_ANCHOR + SETTLE_SHARE * (float(row[key]) - TEAM_ANCHOR), 2)
    return True


# ------------------------------------------------------------------------------------------------ memory
MAX_MEMORIES = 10
MIN_STRENGTH = 0.25      # an entry weaker than this has faded away
TRUST_HALF_LIFE = 240.0  # days
VOICED_FASTER = 0.6      # a grievance he has talked about fades this much faster (half-life times this)


def _today(save: Mapping[str, Any]) -> str:
    return str((save.get("state") or {}).get("current_date") or "")[:10]


def _ordinal(day: str) -> int:
    try:
        return _date.fromisoformat(str(day)[:10]).toordinal()
    except ValueError:
        return 0


def _days_between(first: str, second: str) -> int:
    return max(0, _ordinal(second) - _ordinal(first))


def memories_of(save: Mapping[str, Any], player_id: str) -> list[dict[str, Any]]:
    return list(((save.get(STORE_KEY) or {}).get(MEMORY_KEY) or {}).get(str(player_id)) or [])


def _weights(entry: Mapping[str, Any], today_n: int) -> tuple[float, float, float]:
    """(mood, belief, trust) this entry still carries today."""
    age = max(0, today_n - int(entry.get("n") or today_n))
    half = float(entry.get("half_life") or 60.0) * (VOICED_FASTER if entry.get("voiced") else 1.0)
    fade = 0.5 ** (age / max(1.0, half))
    trust_fade = 0.5 ** (age / TRUST_HALF_LIFE)
    return (float(entry.get("mood") or 0.0) * fade, float(entry.get("belief") or 0.0) * fade,
            float(entry.get("trust") or 0.0) * trust_fade)


def totals(save: Mapping[str, Any], player_id: str, today: str | None = None) -> dict[str, float]:
    """What his memories add up to today: mood points, belief points, trust in management points."""
    entries = ((save.get(STORE_KEY) or {}).get(MEMORY_KEY) or {}).get(str(player_id))
    if not entries:
        return {"mood": 0.0, "belief": 0.0, "trust": 0.0}
    today_n = _ordinal(today or _today(save))
    mood = belief = trust = 0.0
    for entry in entries:
        m, b, t = _weights(entry, today_n)
        mood, belief, trust = mood + m, belief + b, trust + t
    return {"mood": mood, "belief": belief, "trust": trust}


def management_trust(save: Mapping[str, Any], player_id: str) -> float:
    return totals(save, player_id)["trust"]


def add_memory(save: dict[str, Any], player_id: str, kind: str, day: str, *, mood: float = 0.0, belief: float = 0.0,
               trust: float = 0.0, half_life: float = 60.0, text: str = "", about_id: str | None = None,
               about_name: str | None = None, team_id: str | None = None, tone: str | None = None,
               extra: Mapping[str, Any] | None = None) -> dict[str, Any] | None:
    """Remember something. One entry per (kind, subject, day): a second call the same day replaces nothing."""
    if abs(mood) < 0.05 and abs(belief) < 0.05 and abs(trust) < 0.05:
        return None
    book = store(save).setdefault(MEMORY_KEY, {})
    entries = book.setdefault(str(player_id), [])
    entry_id = f"{kind}|{about_id or ''}|{day}"
    if any(item.get("id") == entry_id for item in entries):
        return None
    entry = {"id": entry_id, "kind": kind, "day": day, "n": _ordinal(day), "mood": round(mood, 2),
             "belief": round(belief, 2), "trust": round(trust, 2), "half_life": float(half_life), "text": text,
             "about_id": about_id, "about_name": about_name, "team_id": team_id,
             "tone": tone or ("hurt" if mood + belief < 0 else "glad"), **dict(extra or {})}
    entries.append(entry)
    if len(entries) > MAX_MEMORIES:
        today_n = _ordinal(day)
        entries.sort(key=lambda e: -sum(abs(v) for v in _weights(e, today_n)))
        del entries[MAX_MEMORIES:]
    return entry


def strength(entry: Mapping[str, Any], today_n: int) -> float:
    mood, belief, trust = _weights(entry, today_n)
    return abs(mood) + abs(belief) * 1.2 + abs(trust) * 0.5


def grievance(save: Mapping[str, Any], player_id: str, today: str | None = None, floor: float = 2.2,
              unvoiced: bool = True) -> dict[str, Any] | None:
    """His strongest hurt that still counts (mood + belief at least ``floor`` below nothing), or None."""
    today_n = _ordinal(today or _today(save))
    best, best_value = None, 0.0
    for entry in memories_of(save, player_id):
        if unvoiced and entry.get("voiced"):
            continue
        mood, belief, _trust = _weights(entry, today_n)
        value = -(mood + belief * 1.2)
        if value >= floor and value > best_value:
            best, best_value = entry, value
    return best


def talked_about(save: dict[str, Any], player_id: str, entry_id: str, *, shrink: float = 0.0) -> None:
    """A conversation about a hurt: it fades faster from now on, and a good talk takes part of it away at once."""
    for entry in ((save.get(STORE_KEY) or {}).get(MEMORY_KEY) or {}).get(str(player_id)) or []:
        if entry.get("id") == entry_id:
            entry["voiced"] = _today(save)
            if shrink:
                for key in ("mood", "belief"):
                    entry[key] = round(float(entry.get(key) or 0.0) * (1.0 - shrink), 2)


def upkeep(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> int:
    """Once a month: drop faded memories and memories about a team he has since left (he starts fresh with a new
    team). Returns how many went."""
    from .player_people import _current_team
    book = (save.get(STORE_KEY) or {}).get(MEMORY_KEY)
    if not book:
        return 0
    today_n = _ordinal(day)
    gone = 0
    for pid in list(book):
        team_now = _current_team(canonical, save, pid)
        keep = [e for e in book[pid]
                if strength(e, today_n) >= MIN_STRENGTH and (e.get("team_id") in (None, team_now))]
        gone += len(book[pid]) - len(keep)
        if keep:
            book[pid] = keep
        else:
            del book[pid]
    return gone


# --------------------------------------------------------------------------------------------- recent deals
RECENT_DEAL_DAYS = 200


def recent_deal(save: Mapping[str, Any], player_id: str, team_id: str, today: str) -> dict[str, Any] | None:
    """A deal with his team in the last 200 days: {"days", "kind"} where kind is "free_agent" (he was recruited),
    "re_signing", "extension" or "deal". Contract talks' own records are exact; other teams' deals are read from the
    monthly deal log, or placed at the start of the season they were signed in."""
    from . import contract_talks as ct
    rec = (((save.get(ct.BOOK_KEY) or {}).get("talks") or {}).get(ct.talks_key(team_id, str(player_id))))
    signed = ((rec or {}).get("signed") or {}).get("date") if (rec or {}).get("status") == "signed" else None
    kind = (rec or {}).get("kind") or "deal"
    if not signed:
        contract = (save.get("contract_overrides") or {}).get(str(player_id)) or {}
        signed = contract.get("signed_date")
        kind = "deal"
        if not signed:
            logged = (((save.get("team_place") or {}).get("deals") or {}).get(str(player_id)) or {}).get("deal_on")
            if logged:
                signed = logged
            elif contract.get("signed_season") and str(contract["signed_season"]) == str((save.get("meta") or {}).get("season")):
                signed = f"{str(contract['signed_season'])[:4]}-07-01"
    if not signed:
        return None
    days = _days_between(str(signed)[:10], today)
    if days > RECENT_DEAL_DAYS:
        return None
    return {"days": days, "kind": kind, "date": str(signed)[:10]}


# ------------------------------------------------------------------------------------------------ team view
def _roster_rows(canonical: Mapping[str, Any], save: Mapping[str, Any], team_id: str) -> list[tuple[str, float]]:
    from .player_people import _current_team
    rows = []
    for player in canonical.get("players", []) or []:
        pid = str(player.get("id"))
        if _current_team(canonical, save, pid) != team_id:
            continue
        minutes = expected_minutes(save, pid)
        rows.append((pid, max(0.5, float(minutes if minutes is not None else 12.0))))
    return rows


def effective_belief(save: Mapping[str, Any], player_id: str) -> float:
    morale = (save.get("player_morale") or {}).get(str(player_id)) or {}
    t = totals(save, player_id)
    return float(morale.get("team_confidence", 55.0)) + t["belief"] + 0.3 * t["trust"]


def team_view(canonical: Mapping[str, Any], save: Mapping[str, Any], team_id: str) -> dict[str, Any]:
    """The three numbers a team shows (morale, chemistry, confidence), read from its people and its stored results:
    morale and confidence average the players' moods and belief weighted by the minutes they expect; chemistry is time
    together, friendships among the rotation and live feuds. Half people, half results, so winning helps and a
    broken room still shows. Nothing reads these back (no loop); nothing here touches games."""
    from .player_people import mood_score
    stored = {**{"overall": 58.0, "chemistry": 58.0, "confidence": 56.0}, **((save.get("team_morale") or {}).get(team_id) or {})}
    rows = _roster_rows(canonical, save, team_id)
    if not rows:
        return {**stored, "people": None}
    total = sum(w for _p, w in rows)
    mood = sum(mood_score(save, pid) * w for pid, w in rows) / total
    belief = sum(effective_belief(save, pid) * w for pid, w in rows) / total
    chem = _togetherness(canonical, save, team_id, rows)
    view = {"overall": round(soft_scale(0.5 * float(stored["overall"]) + 0.5 * mood), 1),
            "confidence": round(soft_scale(0.5 * float(stored["confidence"]) + 0.5 * (PLAYER_ANCHOR + 1.4 * (belief - 54.0))), 1),
            "chemistry": round(soft_scale(0.5 * float(stored["chemistry"]) + 0.5 * chem), 1)}
    return {**view, "people": {"mood": round(mood, 1), "belief": round(belief, 1), "together": round(chem, 1)}}


def _togetherness(canonical: Mapping[str, Any], save: Mapping[str, Any], team_id: str,
                  rows: list[tuple[str, float]]) -> float:
    """Chemistry the roster itself would have: how long the rotation has been together, how many are friends, and
    live feuds. 40 for strangers; about 85 for a core of long-time friends."""
    from . import franchise_ties, player_friends
    from .teammates import live_feuds
    rotation = sorted(rows, key=lambda r: -r[1])[:9]
    ids = [pid for pid, _w in rotation]
    weight = sum(w for _p, w in rotation) or 1.0
    by_id = {str(p.get("id")): p for p in canonical.get("players", []) or []}
    years = 0.0
    for pid, w in rotation:
        player = by_id.get(pid)
        seasons = franchise_ties.franchise_tie(dict(save), player, team_id)["seasons"] if player else 0
        years += w * min(1.0, seasons / 4.0)
    continuity = years / weight
    pairs = bonds = 0.0
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            pairs += 1.0
            bonds += min(1.0, player_friends.bond(save, a, b))
    friendship = bonds / pairs if pairs else 0.0
    feuds = len(live_feuds(save, {team_id}))
    return max(0.0, min(100.0, 38.0 + 32.0 * continuity + 24.0 * friendship - 10.0 * feuds))


# --------------------------------------------------------------------------------------------- reading a trade
CORNERSTONE_BASE = 1.6       # an icon leaving unasked costs a teammate this much mood (times his standing and loyalty)
LONG_SERVER_PER_SEASON = 0.3
LONG_SERVER_CAP = 1.6
STAR_LEVEL_SHARE = 1.25      # his minutes are a star's
RELEVANCE = ((24.0, 1.0), (16.0, 0.7), (10.0, 0.4), (0.0, 0.2))   # how much a teammate's loss matters by the minutes his level earns
NEWCOMER_SHARE = 0.6         # a teammate here a season or less, with no friendship, feels a long-timer's exit less
OLD_HAND_SHARE = 1.15        # ... and one who has been here four seasons or more feels it more
FLIP_MOOD, FLIP_STAR = 2.0, 3.0
FLIP_SHARE_NEWLY_SIGNED = 1.5   # teammates who just signed, or whose own deal ends this season, feel it more
TITLE_MOOD, TITLE_BELIEF = 1.0, 0.5
GLUE_PER_FRIEND, GLUE_CAP = 0.35, 1.5
FRIEND_MISSING = 3.0         # the memory a friend leaves (the stored friend rule keeps its own belief hit)
GRANTED_TRUST, GRANTED_RESTLESS = 1.0, 1.0
RELIEF_MOOD = 0.8
PUSH_TALENT, CHEAP_TALENT = 1.0, -1.5   # change in the team's minutes-weighted rating
PUSH_BELIEF, PUSH_BELIEF_WINNER = 1.0, 1.5
CHEAP_BELIEF, CHEAP_BELIEF_WINNER = 1.2, 1.8
CONTENDER_PCT = 0.55
CAP_MOOD, CAP_BELIEF, CAP_TRUST, CAP_GOOD_TRUST = -5.0, -4.0, -3.0, 2.0
FRINGE_MINUTES = 9.0
HL_MOOD, HL_BELIEF = 75.0, 45.0
MIN_ENTRY = 0.5
LOYALTY_HIGH, LOYALTY_LOW = 70.0, 40.0


def _abbrev(team_id: str | None) -> str:
    from .franchise_ties import _abbrev as ab
    return ab(team_id)


def _title_core(save: Mapping[str, Any], player_id: str, team_id: str) -> set[str]:
    """The players who won a title with him for this team in the last three seasons the save kept (empty if none)."""
    from .franchise_ties import LEDGER_KEY
    abbrev = _abbrev(team_id)
    ledger = save.get(LEDGER_KEY) or {}
    for season in sorted(ledger, reverse=True)[:3]:
        entry = ledger[season]
        teams = entry.get("teams") or {}
        if entry.get("champion") == abbrev and teams.get(player_id) == abbrev:
            return {pid for pid, ab in teams.items() if ab == abbrev}
    return set()


def _win_pct(save: Mapping[str, Any], team_id: str) -> float:
    record = (save.get("team_records") or {}).get(team_id) or {}
    wins, losses = int(record.get("wins") or 0), int(record.get("losses") or 0)
    if wins + losses >= 12:
        return wins / (wins + losses)
    from .franchise_ties import _last_record
    try:
        return float(_last_record(dict(save), team_id)[1])
    except Exception:   # a save without a finished season
        return 0.5


def _talent(canonical: Mapping[str, Any], roster: list[dict[str, Any]], minutes: Mapping[str, float]) -> float:
    from .save import player_attribute_summary
    total = sum(float(minutes.get(p["id"]) or 0.0) for p in roster) or 1.0
    return sum(float(minutes.get(p["id"]) or 0.0) * float(player_attribute_summary(canonical, p["id"]).get("overall") or 0.0)
               for p in roster) / total


def trade_context(canonical: Mapping[str, Any], save: Mapping[str, Any], moves: Mapping[str, str],
                  origin: Mapping[str, str | None], rosters_before: Mapping[str, list[dict[str, Any]]],
                  rosters_after: Mapping[str, list[dict[str, Any]]], before_minutes: Mapping[str, Mapping[str, float]],
                  after_minutes: Mapping[str, Mapping[str, float]]) -> dict[str, dict[str, Any]]:
    """For each player who leaves a team in the deal: what the room knows about him and why he is going."""
    from . import franchise_ties, player_friends
    from .player_people import asked_to_leave
    today = _today(save)
    by_id = {str(p.get("id")): p for roster in rosters_before.values() for p in roster}
    ladder = (save.get(STORE_KEY) or {}).get("ladder") or {}
    out: dict[str, dict[str, Any]] = {}
    talent_cache: dict[str, float] = {}
    for pid, dest in moves.items():
        team_id = origin.get(pid)
        player = by_id.get(pid)
        if not team_id or player is None:
            continue
        ex = float(expected_minutes(save, pid) or 0.0)
        tie = franchise_ties.franchise_tie(dict(save), player, team_id)
        row = ladder.get(pid) or {}
        asked = asked_to_leave(save, pid)
        wish = [w.get("team_id") for w in (row.get("wish") or [])] if row.get("stage") == "wants_out" else []
        person = personality(pid)
        stage_n = ("content", "restless", "unhappy", "wants_out").index(row.get("stage") or "content")
        from .teammates import feud_for
        trouble = person["ego"] == "difficult" and (stage_n >= 1 or bool(row.get("toxic")) or feud_for(save, pid) is not None)
        trouble = trouble or bool(row.get("toxic"))
        if team_id not in talent_cache:
            talent_cache[team_id] = (_talent(canonical, rosters_after.get(team_id, []), after_minutes.get(team_id, {}))
                                     - _talent(canonical, rosters_before.get(team_id, []), before_minutes.get(team_id, {})))
        win = _win_pct(save, team_id)
        champion = franchise_ties.defending_champion(dict(save)) == team_id
        contender = win >= CONTENDER_PCT or champion
        age = float(player.get("display_age", player.get("age")) or 27.0)
        core = _title_core(save, pid, team_id)
        teammates_fans = [m["id"] for m in rosters_before.get(team_id, []) if m["id"] != pid
                          and player_friends.bond(save, m["id"], pid) >= player_friends.FRIEND_AT]
        deal = recent_deal(save, pid, team_id, today)
        star_level = ex >= 28.0
        respected = (age >= 31.0 and (tie["seasons"] >= 2 or franchise_ties.championship_rings(dict(save), player) >= 1)) \
            or (tie["star"] and tie["seasons"] >= 3)
        talent = talent_cache[team_id]
        out[pid] = {
            "player_id": pid, "name": player.get("name") or "A teammate", "team_id": team_id, "to_team": dest,
            "age": age, "expected": ex, "star_level": star_level, "seasons": int(tie["seasons"]), "icon": bool(tie["icon"]),
            "drafted": bool(tie["drafted"]), "star": bool(tie["star"]), "asked": asked,
            "granted": bool(asked and (not wish or dest in wish)), "trouble": bool(trouble), "deal": deal,
            "core": core, "fans": teammates_fans, "talent": round(talent, 2), "win_pct": round(win, 3),
            "contender": contender, "respected": bool(respected),
            "push": bool(not asked and contender and talent >= PUSH_TALENT),
            "cheap": bool(not asked and win >= 0.5 and talent <= CHEAP_TALENT and ex >= 16.0),
            "fringe": ex < FRINGE_MINUTES and tie["seasons"] <= 2 and not teammates_fans and not deal and not tie["icon"],
        }
    return out


def relevance(expected: float) -> float:
    return next(share for floor, share in RELEVANCE if float(expected) >= floor)


def friend_factor(ctx: Mapping[str, Any] | None) -> float:
    """How much of a close friend's pain a trade keeps when the move makes sense (stored friend rule, trade_morale):
    he asked out and got where he wanted 0.25, asked out 0.5, was a problem 0.6, the team clearly got better 0.8."""
    if not ctx:
        return 1.0
    if ctx.get("granted"):
        return 0.25
    if ctx.get("asked"):
        return 0.5
    factor = 1.0
    if ctx.get("trouble"):
        factor *= 0.6
    if ctx.get("push"):
        factor *= 0.8
    return max(0.25, factor)


def read_trade(canonical: Mapping[str, Any], save: Mapping[str, Any], contexts: Mapping[str, Mapping[str, Any]],
               rosters_before: Mapping[str, list[dict[str, Any]]], moves: Mapping[str, str]) -> list[dict[str, Any]]:
    """The memories a trade leaves in the players who stay (and in the one who was moved): a list of entries
    {player_id, kind, mood, belief, trust, half_life, text, about_id, about_name, team_id, tone}. Nothing is stored here;
    ``apply_reading`` stores them, so the trade room can preview them."""
    from . import player_friends
    from .player_people import _priorities
    priorities = _priorities(canonical)
    today = _today(save)
    out: list[dict[str, Any]] = []
    for pid, ctx in contexts.items():
        if ctx["fringe"]:
            continue
        team_id = ctx["team_id"]
        name = ctx["name"]
        deal = ctx.get("deal")
        # --- the player himself: recently signed and moved soon, or granted what he asked for
        if ctx["granted"]:
            out.append(_entry(pid, "granted", 2.0, 1.0, 0.0, 60.0, "getting the move he asked for", None, None, ctx["to_team"], "glad", name))
        elif deal and not ctx["asked"]:
            f = max(0.0, 1.0 - (deal["days"] / float(RECENT_DEAL_DAYS)) ** 1.5)
            if f >= 0.15:
                what = "recruited" if deal["kind"] == "free_agent" else "signed"
                out.append(_entry(pid, "moved_fast", -2.5 * f, -1.5 * f, 0.0, 70.0,
                                  f"being moved {deal['days']} days after he {'signed' if what == 'signed' else 'was sold on this place'}",
                                  None, None, ctx["to_team"], "hurt", name))
        # --- everyone who stays
        for mate in rosters_before.get(team_id, []):
            mid = mate["id"]
            if mid == pid or mid in moves:
                continue
            ex_m = float(expected_minutes(save, mid) or 0.0)
            rank_m = standing(ex_m)
            bond = player_friends.bond(save, mid, pid)
            prio = priorities.get(mid) or {}
            loyalty = float(prio.get("loyalty") or 50.0)
            winning_first = float(prio.get("winning") or 0.0) >= max(float(prio.get(k) or 0.0) for k in ("role", "money", "security", "loyalty", "market", "patience") if k in prio) if prio else False
            person = personality(mid)
            mood = belief = trust = 0.0
            dominant, dom_weight, text = None, 0.0, ""

            def bump(kind: str, m: float, b: float, t: float, words: str) -> None:
                nonlocal mood, belief, trust, dominant, dom_weight, text
                mood, belief, trust = mood + m, belief + b, trust + t
                weight = (abs(m) + abs(b) * 1.2 + abs(t) * 0.5) * (1.6 if kind == "friend" else 1.0)
                if weight > dom_weight:
                    dominant, dom_weight, text = kind, weight, words
            understood = 1.0
            if ctx["asked"]:
                understood = 0.25 if ctx["granted"] else 0.5
            elif ctx["push"] and ctx["respected"]:
                understood = 0.6
            elif ctx["push"]:
                understood = 0.75
            if ctx["trouble"]:
                understood = min(understood, 0.5)
            # loyalty not rewarded: a long-time cornerstone goes without asking
            seasons = ctx["seasons"]
            base = CORNERSTONE_BASE if ctx["icon"] else min(LONG_SERVER_CAP, LONG_SERVER_PER_SEASON * max(0, seasons - 3))
            if ctx["drafted"] and seasons >= 4:
                base = max(base, 1.0)
            base *= relevance(ctx["expected"])
            mate_seasons = _seasons_here(save, mate, team_id)
            base *= OLD_HAND_SHARE if mate_seasons >= 4 else NEWCOMER_SHARE if mate_seasons <= 1 and bond < player_friends.FRIEND_AT else 1.0
            if base > 0 and not ctx["asked"]:
                base *= STAR_LEVEL_SHARE if ctx["star_level"] else 1.0
                kind = "cornerstone" if ctx["icon"] else "long_server"
                words = (f"{name}, the face of this team, being traded" if ctx["icon"]
                         else f"{name} being traded after {seasons} seasons here")
                bump(kind, -base * understood, -base * 0.8 * understood, -base * 1.2 * understood, words)
            # promises mean little: moved soon after a new deal
            if deal and not ctx["asked"]:
                f = max(0.0, 1.0 - (deal["days"] / float(RECENT_DEAL_DAYS)) ** 1.5)
                size = (FLIP_STAR if ctx["star_level"] else FLIP_MOOD) * f
                own = recent_deal(save, mid, team_id, today)
                if own or _deal_ends_soon(save, mid):
                    size *= FLIP_SHARE_NEWLY_SIGNED
                if size >= 0.3:
                    bump("flip", -size * understood, -size * 0.8 * understood, -size * 1.5 * understood,
                         f"{name} being traded {deal['days']} days after signing")
            # a close friend: the stored rule keeps his belief hit; this is the missing him
            if bond >= player_friends.FRIEND_AT:
                bump("friend", -FRIEND_MISSING * bond * friend_factor(ctx), 0.0, 0.0,
                     f"his {'close ' if bond >= player_friends.CLOSE_AT else ''}friend {name} being traded")
            elif len(ctx["fans"]) >= 3:
                bump("glue", -min(GLUE_CAP, GLUE_PER_FRIEND * len(ctx["fans"])) * understood * relevance(ctx["expected"]), 0.0, 0.0,
                     f"losing {name}, who held the room together")
            # the title core
            if mid in ctx["core"] and not ctx["asked"] and ctx["expected"] >= 10.0:
                share = relevance(ctx["expected"])
                bump("title", -TITLE_MOOD * understood * share, -TITLE_BELIEF * understood * share, 0.0,
                     f"breaking up the title team with {name}")
            # understood or welcome
            if ctx["granted"]:
                restless = ((save.get(STORE_KEY) or {}).get("ladder") or {}).get(mid, {}).get("stage", "content") != "content"
                bump("granted", GRANTED_RESTLESS if restless else 0.4, 0.0, GRANTED_TRUST,
                     "how they handled it when " + name + " asked out")
            if ctx["trouble"] and bond < player_friends.FRIEND_AT:
                from .teammates import feud_for
                in_feud = (feud_for(save, mid) or {})
                relief = RELIEF_MOOD * (2.5 if in_feud and pid in str(in_feud) else 1.0)
                bump("relief", relief, 0.0, 0.3, f"{name} being moved out")
            if ctx["push"] and not ctx["asked"]:
                bump("push", 0.0, PUSH_BELIEF_WINNER if winning_first else PUSH_BELIEF, 0.0, "the team going for it")
            if ctx["cheap"]:
                bump("cheap", 0.0, -(CHEAP_BELIEF_WINNER if winning_first else CHEAP_BELIEF), -1.0,
                     "the team cutting talent while winning")
            if dominant is None:
                continue
            # personality and standing scale the hurt (not the relief)
            if mood + belief + trust < 0:
                scale = 1.0
                scale *= 1.25 if loyalty >= LOYALTY_HIGH else 0.8 if loyalty <= LOYALTY_LOW else 1.0
                scale *= {"outspoken": 1.1, "patient": 0.9}.get(person["voice"], 1.0)
                scale *= {"star": 1.1, "rotation": 1.0, "bench": 0.6}[rank_m]
                mood, belief, trust = mood * scale, belief * scale, trust * scale
            mood = max(CAP_MOOD, mood) if mood < 0 else min(3.0, mood)
            belief = max(CAP_BELIEF, belief) if belief < 0 else min(2.0, belief)
            trust = max(CAP_TRUST, trust) if trust < 0 else min(CAP_GOOD_TRUST, trust)
            if max(abs(mood), abs(belief), abs(trust)) < MIN_ENTRY:
                continue
            out.append(_entry(mid, dominant, mood, belief, trust, HL_MOOD if dominant != "friend" else 90.0,
                              text, pid, name, team_id, "hurt" if mood + belief < 0 else "glad", mate.get("name")))
    return out


def _seasons_here(save: Mapping[str, Any], mate: Mapping[str, Any], team_id: str) -> int:
    from .franchise_ties import franchise_tie
    return int(franchise_tie(dict(save), dict(mate), team_id)["seasons"])


def _deal_ends_soon(save: Mapping[str, Any], player_id: str) -> bool:
    contract = (save.get("contract_overrides") or {}).get(str(player_id)) or {}
    return int(contract.get("years") or 9) <= 1


def _entry(pid: str, kind: str, mood: float, belief: float, trust: float, half_life: float, text: str,
           about_id: str | None, about_name: str | None, team_id: str | None, tone: str,
           name: str | None = None) -> dict[str, Any]:
    return {"player_id": pid, "name": name, "kind": kind, "mood": round(mood, 2), "belief": round(belief, 2), "trust": round(trust, 2),
            "half_life": half_life, "text": text, "about_id": about_id, "about_name": about_name, "team_id": team_id,
            "tone": tone}


KIND_WORDS = {
    "friend": "took it hard",
    "cornerstone": "didn't like seeing him go",
    "long_server": "didn't like seeing him go",
    "flip": "noticed how fast it came after the new deal",
    "title": "doesn't like breaking up the title team",
    "glue": "feels the room is different",
    "cheap": "doesn't like cutting talent in the middle of a run",
}


def apply_reading(save: dict[str, Any], entries: list[dict[str, Any]], day: str, *, human_ids: set[str],
                  headline_name: str | None = None) -> dict[str, Any] | None:
    """Store a trade's memories. For the user's team, also one line in the inbox when the trade landed hard on someone,
    and a record of who took it how (the player's page and conversation read them). Returns the story or None."""
    if not entries:
        return None
    for e in entries:
        add_memory(save, e["player_id"], e["kind"], day, mood=e["mood"], belief=e["belief"], trust=e["trust"],
                   half_life=e["half_life"], text=e["text"], about_id=e["about_id"], about_name=e["about_name"],
                   team_id=e["team_id"], tone=e["tone"])
    mine = [e for e in entries if e["team_id"] in human_ids and e["about_id"] and (e["mood"] + e["belief"] * 1.2) <= -1.6]
    if not mine:
        return None
    mine.sort(key=lambda e: e["mood"] + e["belief"] * 1.2)
    about = mine[0]["about_name"] or headline_name or "A teammate"
    return {"about_id": mine[0]["about_id"], "about_name": about, "lead": mine[0]["player_id"],
            "players": [e["player_id"] for e in mine[:4]], "kind": mine[0]["kind"], "count": len(mine)}


def story_headline(story: Mapping[str, Any], entries: list[dict[str, Any]]) -> str:
    """One plain inbox line for the user's team after a trade that landed on his players."""
    names = {str(e["player_id"]): e.get("name") or "A player" for e in entries}
    about = story["about_name"]
    lead = names.get(story["lead"], "A teammate")
    last = lead.split()[-1]
    kind = story["kind"]
    others = [names.get(p, "") for p in story["players"][1:3] if names.get(p)]
    tail = f" {others[0].split()[-1]} too." if others else ""
    lines = {
        "friend": f"{last} took the {about} trade hard. They were close.{tail}",
        "cornerstone": f"{last} didn't like seeing {about} go. He was the face of this team.{tail}",
        "long_server": f"{last} wasn't happy to see {about} go after all those seasons here.{tail}",
        "flip": f"{last} noticed {about} was moved soon after his new deal. Some players are wondering what a deal here is worth.{tail}",
        "title": f"{last} doesn't like breaking up the title team with {about}.{tail}",
        "glue": f"{last} says the room feels different without {about}.{tail}",
        "cheap": f"{last} isn't thrilled about the team cutting talent in the middle of a run.{tail}",
    }
    line = lines.get(kind, f"{last} took the {about} trade hard.{tail}")
    if story["count"] >= 4:
        line = f"The {about} trade has the room unsettled. " + line
    return line


NOTE_LINES = {
    "friend": "Missing {about}", "cornerstone": "Unsettled by {about}'s trade", "long_server": "Unsettled by {about}'s trade",
    "flip": "Wary after {about}'s trade", "title": "Bothered by breaking up the title team",
    "glue": "Says the room feels different without {about}", "cheap": "Uneasy about cutting talent in a winning year",
}


def note_line(entry: Mapping[str, Any]) -> str:
    """One short line for his page: what is on his mind."""
    return NOTE_LINES.get(entry.get("kind"), "Still thinking about it").format(about=entry.get("about_name") or "a teammate")


# ----------------------------------------------------------------------------------------- the trade room's note
NOTE_ORDER = ("cornerstone", "flip", "friend", "glue", "title", "granted", "trouble", "long_server")
NOTE_MAX = 3


def _surname(name: str | None) -> str:
    parts = [p for p in str(name or "").replace(",", " ").split() if p]
    while len(parts) > 1 and parts[-1].lower().rstrip(".") in ("jr", "sr", "ii", "iii", "iv", "v"):
        parts.pop()
    return parts[-1] if parts else "He"


def trade_note(canonical: Mapping[str, Any], save: Mapping[str, Any], effect: Mapping[str, Any]) -> list[dict[str, str]]:
    """What the room is likely to make of a trade, in a few plain lines for the trade room's side panel (effect:
    trade_morale.compute_trade_morale). Only the user's own team speaks, only about a player who matters to the room
    (a face of the team, a close friend, a recent commitment, a granted request, a disruptive player), and never a
    number: the real reaction depends on each player and is not promised. An empty list when there is nothing to say."""
    from .save import human_controlled_team_ids
    humans = set(human_controlled_team_ids(dict(save)))
    contexts = {pid: ctx for pid, ctx in (effect.get("context") or {}).items() if ctx.get("team_id") in humans}
    if not contexts:
        return []
    entries = [e for e in effect.get("locker") or [] if e.get("team_id") in humans]
    found: dict[str, list[tuple[str, str, str]]] = {}      # kind -> [(order key, text, tone)]

    def add(kind: str, who: str, text: str, tone: str = "warn") -> None:
        found.setdefault(kind, []).append((who, text, tone))

    for pid, ctx in contexts.items():
        name = _surname(ctx.get("name"))
        mine = [e for e in entries if e.get("about_id") == pid]
        kinds = {e.get("kind") for e in mine}
        if ctx.get("icon") or "cornerstone" in kinds:
            add("cornerstone", pid, f"{name} is the face of this team. The room will feel it.")
        elif "long_server" in kinds and float(ctx.get("expected") or 0.0) >= 12.0:
            add("long_server", pid, f"{name} has been here {int(ctx.get('seasons') or 0)} seasons. People will notice.")
        deal = ctx.get("deal")
        if deal and not ctx.get("asked") and "flip" in kinds and float(ctx.get("expected") or 0.0) >= 10.0:
            add("flip", pid, f"{name} signed {int(deal.get('days') or 0)} days ago. Teammates remember what they were told.")
        friends = sorted((e for e in mine if e.get("kind") == "friend"), key=lambda e: e.get("mood", 0.0))
        if friends:
            names = [_surname(e.get("name")) for e in friends[:2]]
            add("friend", pid, f"{name} is close with {' and '.join(names)}." if len(names) > 1 or len(friends) == 1
                else f"{name} is close with {names[0]}.")
        elif "glue" in kinds:
            add("glue", pid, f"{name} helps hold the room together.")
        if sum(1 for e in mine if e.get("kind") == "title") >= 2:
            add("title", pid, "This breaks up the team that won it.")
        if ctx.get("granted"):
            add("granted", pid, f"{name} asked out. Most of the room will see this as you listening.", "calm")
        elif ctx.get("trouble"):
            add("trouble", pid, f"{name} has been trouble in the room. Some will be relieved.", "calm")
    lines: list[dict[str, str]] = []
    for kind in NOTE_ORDER:
        for _who, text, tone in found.get(kind, [])[:1]:
            lines.append({"kind": kind, "text": text, "tone": tone})
    return lines[:NOTE_MAX]
