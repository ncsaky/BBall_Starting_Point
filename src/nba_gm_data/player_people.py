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
    book = save.get(STORE_KEY) or {}
    value = (book.get("expected_minutes") or {}).get(str(player_id))
    if value is None:
        return None
    # PASS7-LOCKER-ROOM: a player who agreed to a different role this season expects fewer minutes until it ends.
    accepted = (book.get("role_accepted") or {}).get(str(player_id))
    if accepted and str((save.get("state") or {}).get("current_date") or "")[:10] <= str(accepted.get("until") or ""):
        return max(0.0, float(value) + float(accepted.get("minutes") or 0.0))
    return float(value)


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


# ------------------------------------------------------------------------------------------ the mood ladder (slice 2)
# Once a month every rostered player's three morale concerns (role, contract, confidence in the team) are read against
# a line set by his personality, his standing and what he cares about. A concern that stays under its line moves him up
# one stage at a time: Restless (a private word), Unhappy (in public), Wants out (a private trade request with a date,
# public if he is still there on that date). A difficult player hit by a sharp drop can skip ahead. Calm months bring
# him back down. Only the user's team sees anything in slice 2; the same ladder runs silently for every team so the
# league-wide numbers can be tuned (AI teams act on it in slice 7). Nothing here touches ratings or game results.

STAGES = ("content", "restless", "unhappy", "wants_out")
STAGE_WORDS = {"restless": "Restless", "unhappy": "Unhappy", "wants_out": "Wants out"}
CONCERNS = ("role", "contract", "direction")
CONCERN_FIELDS = {"role": "role_satisfaction", "contract": "contract_satisfaction", "direction": "team_confidence"}
# Under this a concern counts. Tuned on a hands-off season (2026-11-30): at 42/40/40 with 6 for "deep" the league
# had 2 public complaints and 1 trade request in a year (targets 8-15 and 3-6); role and confidence in the team spread
# to about 41-65 by April (10th to 90th percentile), contract stays 53-57 because only your contract talks move it.
CONCERN_LINES = {"role": 46.0, "contract": 40.0, "direction": 46.0}
DEEP = 4.0                       # this far under the line it can make him go public, or ask out
CALM = 4.0                       # this far over the line he comes down a stage
WANTS_OUT_CALM = 10.0            # a trade request needs a clearly better situation to be taken back
VOICE_LINE = {"patient": -4.0, "ordinary": 0.0, "outspoken": 4.0}
VOICE_MONTHS = {"patient": 3, "ordinary": 2, "outspoken": 1}        # months under the line before each step up
PRIORITY_LINE = 3.0              # a concern he ranks first in his priorities counts this much sooner
PRIORITY_KEYS = {"role": "role", "contract": "money", "direction": "winning"}
# Standing, from the minutes his level earns: lesser players usually know their place (user, 2026-11-30).
STAR_MINUTES, ROTATION_MINUTES = 28.0, 16.0
STANDING_LINE = {"star": 0.0, "rotation": -3.0, "bench": -8.0}
STARTER_LEVEL_MINUTES = 24.0     # a rotation player whose level earns this many minutes counts as a starter
STANDING_TOP = {"star": 3, "rotation": 2, "bench": 1}                # the highest stage each standing reaches ...
DIFFICULT_TOP = {"star": 3, "rotation": 3, "bench": 2}               # ... and for a difficult player
YOUNG_AGE, YOUNG_DIRECTION_LINE = 23.0, -6.0                         # young players are patient about losing
SHARP_DROP = 10.0                # a concern that fell this much in a month can make a difficult player skip a step
BIG_DROP = 15.0                  # ... and this much, for a star, straight to a public trade request
COACH_BUY_IN = 2.5               # a role complaint is about the coach when his "player buy-in" is this low (stars)
NEW_WORDS_A_MONTH = 2            # at most this many of the user's players move up in one month; the rest wait
EVENTS_KEPT = 1500

# The morale shown (mood_score). A player with an ordinary role, ordinary faith in the team and an ordinary contract sits
# at MOOD_MIDDLE; on three saves at the start of February 2027 the middle 80% of players ran about 40 to 85.
MOOD_MIDDLE = 57.0
MOOD_PARTS = {"role_satisfaction": (58.0, 1.6), "team_confidence": (54.0, 1.6), "contract_satisfaction": (55.0, 1.0)}
MOOD_STAGE_COST = {"restless": 8.0, "unhappy": 16.0, "wants_out": 24.0}
HAPPY_MOOD = 75.0
MOOD_ROLE_SHORTFALL = {"star": 1.0, "rotation": 0.8, "bench": 0.4}   # how hard a smaller role than he earns hits

PRIVATE_LINES = {
    "role": "{name}'s agent called. He wants a bigger role.",
    "contract": "{name}'s agent called about his contract.",
    "direction": "{name} is frustrated with where the team is heading.",
    "coach": "{name} is losing faith in the coach.",
}
PUBLIC_LINES = {
    "role": "{name} wants a bigger role in {place}.",
    "contract": "{name} says he wants a new deal in {place}.",
    "direction": "{name} is frustrated with the direction in {place}.",
    "coach": "{name} and the {place} coaching staff are not on the same page.",
}
REQUEST_PRIVATE = "{name} has asked to be traded by {date}."
REQUEST_PUBLIC = "{name} has asked {place} for a trade."
REASON_WORDS = {"role": "wants a bigger role", "contract": "wants a new deal", "direction": "unhappy with the direction",
                "coach": "losing faith in the coach", "teammate": "can't play with {teammate}"}


def players_speak_up(save: Mapping[str, Any]) -> bool:
    return bool((save.get("game_settings") or {}).get("players_speak_up", True))


def standing(expected: float | None) -> str:
    expected = float(expected or 0.0)
    return "star" if expected >= STAR_MINUTES else "rotation" if expected >= ROTATION_MINUTES else "bench"


def _priorities(canonical: Mapping[str, Any]) -> dict[str, dict[str, float]]:
    cached = canonical.get("_people_priorities") if isinstance(canonical, dict) else None
    if isinstance(cached, dict):
        return cached
    rows = {str(row.get("player_id")): dict(row.get("priorities") or {})
            for row in canonical.get("player_contract_preferences", []) or [] if row.get("player_id")}
    if isinstance(canonical, dict) and canonical.get("_allow_internal_caches"):
        canonical["_people_priorities"] = rows
    return rows


def concern_lines(player: Mapping[str, Any], expected: float | None, priorities: Mapping[str, float] | None) -> dict[str, float]:
    """The line each concern must stay under before he says something (higher = sooner)."""
    person = personality(str(player.get("id")))
    base = VOICE_LINE[person["voice"]] + STANDING_LINE[standing(expected)]
    age = float(player.get("display_age", player.get("age")) or 27.0)
    first = None
    if priorities:
        ranked = sorted(((float(priorities.get(key) or 0.0), concern) for concern, key in PRIORITY_KEYS.items()), reverse=True)
        first = ranked[0][1]
    lines = {}
    for concern in CONCERNS:
        line = CONCERN_LINES[concern] + base + (PRIORITY_LINE if concern == first else 0.0)
        if concern == "direction" and age <= YOUNG_AGE:
            line += YOUNG_DIRECTION_LINE
        lines[concern] = line
    return lines


def _deadline_for(day: str) -> str:
    """The date a private trade request names: the trade deadline while it is ahead, otherwise the draft."""
    from .offseason_calendar import draft_dates
    from .save import trade_deadline_date
    year, month = int(day[:4]), int(day[5:7])
    start_year = year if month >= 7 else year - 1
    deadline = trade_deadline_date(start_year)
    if day < deadline:
        return deadline
    draft_year = start_year + 1 if day < f"{start_year + 1}-06-22" else start_year + 2
    return draft_dates(draft_year)[1].isoformat()


def _long_date(value: str) -> str:
    months = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
              "November", "December")
    return f"{months[int(value[5:7]) - 1]} {int(value[8:10])}"


def mood_word(save: Mapping[str, Any], player_id: str) -> str:
    row = ((save.get(STORE_KEY) or {}).get("ladder") or {}).get(str(player_id)) or {}
    stage = row.get("stage") or "content"
    if stage != "content":
        return STAGE_WORDS[stage]
    return "Happy" if mood_score(save, player_id) >= HAPPY_MOOD else "Fine"


def mood_score(save: Mapping[str, Any], player_id: str) -> float:
    """His morale, 0-100: the one number the screens show and the mood rules read (user, 2026-12-07: spread it out).

    The stored "overall" alone barely left 50-64. This starts from it (results, trades, feuds and signings move it) and
    adds, magnified, how far his role, his confidence in the team and his contract are from ordinary, less a step for
    each rung of complaint he is on. Nothing is stored and the complaint ladder still reads the three parts as before."""
    from .locker_room import soft_scale, totals
    morale = (save.get("player_morale") or {}).get(str(player_id)) or {}
    stage = (((save.get(STORE_KEY) or {}).get("ladder") or {}).get(str(player_id)) or {}).get("stage") or "content"
    memory = totals(save, player_id)   # PASS7-LOCKER-ROOM: what he remembers (trades, promises) fades but is not erased by wins
    value = MOOD_MIDDLE + float(morale.get("overall", 56.0)) - 56.0 - MOOD_STAGE_COST.get(stage, 0.0) + memory["mood"]
    for field, (ordinary, weight) in MOOD_PARTS.items():
        have = float(morale.get(field, ordinary))
        if field == "team_confidence":
            have += memory["belief"] + 0.3 * memory["trust"]
        part = weight * (have - ordinary)
        if field == "role_satisfaction" and part < 0:      # lesser players know their place (user, 2026-11-30)
            part *= MOOD_ROLE_SHORTFALL[standing(expected_minutes(save, player_id))]
        value += part
    return round(min(100.0, max(0.0, soft_scale(value))), 2)   # a soft curve at the ends, not a clip at 100


def mood_summary(save: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    """What the screens show for one of the user's players: his mood word and, when he has said something, why."""
    from .save import human_controlled_team_ids
    if not players_speak_up(save):
        return None
    from .teammates import mood_for    # slice 5: a tension or feud with a teammate, when nothing else is wrong
    row = ((save.get(STORE_KEY) or {}).get("ladder") or {}).get(str(player_id))
    if not row or row.get("team_id") not in set(human_controlled_team_ids(dict(save))):
        return mood_for(save, player_id)   # other teams' players keep their moods to themselves (mood_for checks)
    stage = row.get("stage") or "content"
    if stage == "content":
        feud = mood_for(save, player_id)
        if feud:
            return feud
    summary = {"word": mood_word(save, player_id), "stage": stage}
    if stage == "content":
        # PASS7-LOCKER-ROOM: still carrying a hurt (a friend traded, a teammate moved soon after a new deal)
        from .locker_room import note_line
        from .player_talk_ways import grievance_for
        today = str((save.get("state") or {}).get("current_date") or "")[:10]
        entry = grievance_for(save, row, str(player_id), today)
        if entry is not None:
            summary["note"] = note_line(entry)
            summary["can_talk"] = True
    if stage != "content":
        voiced = row.get("voiced") or row.get("concern") or ""
        summary["reason"] = REASON_WORDS.get(voiced, "").format(teammate=_teammate_name(save, row))
        summary["public"] = bool(row.get("public"))
        if stage == "wants_out":
            summary["by"] = row.get("deadline")
    return summary


def _teammate_name(save: Mapping[str, Any], row: Mapping[str, Any]) -> str:
    if row.get("teammate_name"):
        return str(row["teammate_name"])
    other = str(row.get("teammate") or "")
    ladder = ((save.get(STORE_KEY) or {}).get("ladder") or {}).get(other) or {}
    stats = (save.get("player_season_stats") or {}).get(other) or {}
    return str(ladder.get("name") or stats.get("player_name") or "a teammate")


def _place(canonical: Mapping[str, Any], team_id: str) -> str:
    """"Cleveland", or the full name where two teams share a city (contract talks' rule)."""
    from .contract_talks_fa import _team_place
    return _team_place(next((t for t in canonical.get("teams", []) or [] if t.get("id") == team_id), {}))


def _coach_buy_in(canonical: Mapping[str, Any], save: Mapping[str, Any]) -> dict[str, float]:
    from .save import save_coach_ratings
    try:
        ratings = save_coach_ratings(dict(canonical), dict(save))
    except Exception:   # a save without staff slots (tests, very old saves)
        return {}
    return {team_id: float((rating.ratings or {}).get("player_buy_in") or 3.0) for team_id, rating in ratings.items()}


def monthly_moods(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> list[dict[str, Any]]:
    """The month's ladder check (first call in a new month; nothing during the playoffs). Returns the moves made."""
    from .save import add_news, human_controlled_team_ids, phase_for_date
    book = store(save)
    month = str(day)[:7]
    if book.get("ladder_month") == month:
        return []
    book["ladder_month"] = month
    day = str(day)[:10]
    if phase_for_date(day) in {"playoffs", "play_in"}:
        return []
    ladder = book.setdefault("ladder", {})
    expected_all = book.get("expected_minutes") or {}
    morale_all = save.get("player_morale") or {}
    priorities = _priorities(canonical)
    humans = set(human_controlled_team_ids(save))
    speak = players_speak_up(save)
    buy_in = _coach_buy_in(canonical, save)
    from .locker_room import totals as locker_totals
    moves: list[dict[str, Any]] = []
    candidates: list[tuple[float, dict[str, Any]]] = []
    seen = set()
    for player in canonical.get("players", []) or []:
        player_id = str(player.get("id"))
        team_id = _current_team(canonical, save, player_id)
        if team_id is None or player_id in seen:
            continue
        seen.add(player_id)
        human = team_id in humans
        row = ladder.get(player_id)
        if row is None or row.get("team_id") != team_id:
            row = ladder[player_id] = {"team_id": team_id, "stage": "content", "months": 0, "since": day}
        if human and not speak:
            row.update(stage="content", months=0, public=False)
            row.pop("deadline", None)
            continue
        morale = morale_all.get(player_id) or {}
        values = {concern: float(morale.get(field, 55.0)) for concern, field in CONCERN_FIELDS.items()}
        remembered = locker_totals(save, player_id, day)   # PASS7-LOCKER-ROOM: hurts he carries, and trust in management
        values["direction"] += remembered["belief"] + 0.3 * remembered["trust"]
        previous = row.get("last") or values
        row["last"] = values
        expected = expected_all.get(player_id)
        rank = standing(expected)
        lines = concern_lines(player, expected, priorities.get(player_id))
        gaps = {concern: lines[concern] - values[concern] for concern in CONCERNS}   # > 0: under the line
        concern = max(CONCERNS, key=lambda c: gaps[c])
        gap = gaps[concern]
        drop = previous.get(concern, values[concern]) - values[concern]
        person = personality(player_id)
        difficult = person["ego"] == "difficult"
        top = (DIFFICULT_TOP if difficult else STANDING_TOP)[rank]
        if rank == "rotation" and float(expected or 0.0) >= STARTER_LEVEL_MINUTES:
            top = 3          # a starter-level player may ask out too, not only a star (slice 7 tuning, 2026-12-01)
        stage = row.get("stage") or "content"
        index = STAGES.index(stage)
        # His request date has come and he is still here: it goes public.
        if stage == "wants_out" and not row.get("public") and day >= str(row.get("deadline") or "9999"):
            row["public"] = True
            moves.append({"player_id": player_id, "team_id": team_id, "from": stage, "to": stage, "concern": row.get("voiced"),
                          "public": True, "human": human, "date": day, "kind": "request_public", "level": rank})
        # Coming down.
        calm_needed = WANTS_OUT_CALM if stage == "wants_out" else CALM
        held = row.get("concern") or concern
        if held == "teammate":           # slice 5: he asked out over a teammate; he calms once the feud is over
            from .teammates import feud_live
            over_line = -calm_needed if feud_live(save, player_id) else 99.0
        else:
            over_line = -gaps.get(held, -99.0)
        if index > 0 and over_line >= calm_needed:
            new = STAGES[index - 1]
            row.update(stage=new, months=0, since=day)
            if new == "content":
                row.update(public=False)
                row.pop("voiced", None)
            row.pop("deadline", None)
            row.pop("wish", None)
            moves.append({"player_id": player_id, "team_id": team_id, "from": stage, "to": new, "concern": row.get("concern"),
                          "public": False, "human": human, "date": day, "kind": "calmer"})
            continue
        if row.get("waiting") and any(p.get("id") == row["waiting"] and p.get("status") == "live"
                                      for p in ((save.get("contract_talks") or {}).get("promises") or [])):
            row["months"] = 0                 # he was promised something and waits to see it kept (player_talks)
            continue
        if row.get("calm_until") and day <= str(row["calm_until"]):
            continue                          # PASS7: you talked it through (or asked him to wait): the clock pauses, it is not rewound
            continue
        if gap <= 0:
            row["months"] = 0
            continue
        row["months"] = int(row.get("months") or 0) + 1
        target = index
        skipped = False
        if difficult and drop >= SHARP_DROP and index < top:
            target = min(top, 3 if (rank == "star" and drop >= BIG_DROP) else max(index + 1, 2))
            skipped = target > index + 1
        elif row["months"] >= VOICE_MONTHS[person["voice"]] and index < top:
            if index == 0 or gap >= DEEP:
                target = index + 1
        if target >= 3 and target > index:
            # Franchise icons and LeBron James stop at a public complaint (league_moods.stage_cap; PLAYERS-AS-PEOPLE 7).
            from .league_moods import stage_cap
            cap = stage_cap(canonical, save, player, team_id, concern)
            if cap is not None:
                target = min(target, cap)
                skipped = skipped and target > index + 1
        if target > index:
            candidates.append((gap + (100.0 if human and target == 3 else 0.0), {
                "row": row, "player": player, "player_id": player_id, "team_id": team_id, "from": stage,
                "to": STAGES[target], "concern": concern, "human": human, "skipped": skipped, "level": rank,
                "coach": concern == "role" and rank == "star" and buy_in.get(team_id, 3.0) <= COACH_BUY_IN}))
    # The user's team: at most a couple of new words a month, the most pressing first; the rest wait a month.
    budget = NEW_WORDS_A_MONTH
    for _gap, move in sorted(candidates, key=lambda item: -item[0]):
        if move["human"]:
            if budget <= 0:
                continue
            budget -= 1
        row, target = move["row"], move["to"]
        voiced = "coach" if move["coach"] else move["concern"]
        row.update(stage=target, months=0, since=day, concern=move["concern"], voiced=voiced,
                   name=move["player"].get("name"))
        # A complaint is public; a trade request starts private (it goes public on its date), unless he skipped ahead.
        # On an AI team there is no general manager to tell first: the request is reported at once (slice 7 tuning).
        row["public"] = (True if target == "unhappy" else (bool(move["skipped"]) or not move["human"])
                         if target == "wants_out" else False)
        if target == "wants_out":
            row["deadline"] = _deadline_for(day)
            # PLAYER-FRIENDS: he names where he wants to go (a friend's team; a star who wants to win, contenders).
            from .player_friends import ensure as ensure_friends, wish_list
            ensure_friends(canonical, save)
            wish = wish_list(canonical, save, move["player_id"], move["team_id"], star=move["level"] == "star",
                             concern=move["concern"])
            if wish:
                row["wish"] = wish
            else:
                row.pop("wish", None)
        moves.append({"player_id": move["player_id"], "team_id": move["team_id"], "from": move["from"], "to": target,
                      "concern": voiced, "public": row["public"], "human": move["human"], "date": day,
                      "kind": "skipped" if move["skipped"] else "up", "level": move["level"],
                      **({"wish": [w["team_id"] for w in row["wish"]]} if target == "wants_out" and row.get("wish") else {})})
    # What the user sees: an inbox line for every private word, news for every public one.
    names = {str(p.get("id")): p.get("name") or "A player" for p in canonical.get("players", []) or []}
    for move in moves:
        if not move["human"] or move["kind"] == "calmer":
            continue
        name, place = names.get(move["player_id"], "A player"), _place(canonical, move["team_id"])
        concern = move.get("concern") or "role"
        row = ladder[move["player_id"]]
        if move["to"] == "wants_out":
            from .player_friends import wish_sentence
            wish = wish_sentence(canonical, row.get("wish") or [])
            if move["public"]:
                add_news(save, "player_mood", f"{REQUEST_PUBLIC.format(name=name, place=place)} {wish}".strip(),
                         date_value=day)
            if move["kind"] != "request_public":
                _inbox(save, move, f"{REQUEST_PRIVATE.format(name=name, date=_long_date(row['deadline']))} {wish}".strip(),
                       day)
        elif move["to"] == "unhappy":
            add_news(save, "player_mood", PUBLIC_LINES[concern].format(name=name, place=place), date_value=day)
        elif move["to"] == "restless":
            _inbox(save, move, PRIVATE_LINES[concern].format(name=name), day)
    events = book.setdefault("events", [])
    events.extend({k: v for k, v in move.items() if k != "human"} | {"user_team": move["human"]} for move in moves)
    del events[:-EVENTS_KEPT]
    return moves


def _inbox(save: dict[str, Any], move: Mapping[str, Any], headline: str, day: str) -> None:
    from .save import stable_id
    item = {"id": stable_id("inbox", "player_mood", move["player_id"], move["to"], day), "date": day,
            "kind": "player_mood", "headline": headline, "status": "unread", "player_id": move["player_id"],
            "stage": move["to"], "concern": move.get("concern")}
    items = save.setdefault("inbox_items", [])
    if all(existing.get("id") != item["id"] for existing in items):
        items.append(item)


def _still_yours(canonical: Mapping[str, Any] | None, save: Mapping[str, Any], player_id: str, humans: set[str]) -> bool:
    """Whether he is on one of your teams today. The ladder keeps the team he spoke up on; a player traded or released
    since has nothing to ask you (UI notes Dec 7: a traded player's Locker room window still came up)."""
    return canonical is None or _current_team(canonical, save, player_id) in humans


def waiting_answers(save: Mapping[str, Any], canonical: Mapping[str, Any] | None = None) -> list[str]:
    """Your players who have spoken up and not had an answer at their current stage (player_talks), most upset first."""
    from .save import human_controlled_team_ids
    if not players_speak_up(save):
        return []
    humans = set(human_controlled_team_ids(dict(save)))
    ladder = (save.get(STORE_KEY) or {}).get("ladder") or {}
    rows = [(STAGES.index(row.get("stage") or "content"), pid) for pid, row in ladder.items()
            if row.get("team_id") in humans and (row.get("stage") or "content") != "content"
            and _still_yours(canonical, save, pid, humans)
            and row.get("answered_stage") != row.get("stage")]
    out = [pid for _stage, pid in sorted(rows, key=lambda item: (-item[0], item[1]))]
    from .teammates import waiting as feuds_waiting   # slice 5: a tension or feud with a teammate
    return out + [pid for pid in feuds_waiting(save) if pid not in out and _still_yours(canonical, save, pid, humans)]


def open_concerns(save: Mapping[str, Any], canonical: Mapping[str, Any] | None = None) -> int:
    """How many of your players need something from you (the to-do list's count): players with a personal complaint, and
    the player who feels wronged in a dispute with a teammate you have not answered. A dispute counts once, not once per
    player, and not at all while it waits on its own after your answer (see disputes)."""
    from .save import human_controlled_team_ids
    if not players_speak_up(save):
        return 0
    humans = set(human_controlled_team_ids(save))
    ladder = (save.get(STORE_KEY) or {}).get("ladder") or {}
    upset = {pid for pid, row in ladder.items() if row.get("team_id") in humans and (row.get("stage") or "content") != "content"}
    from .teammates import live_feuds   # slice 5: a tension or feud with a teammate
    upset |= {row["a"] for row in live_feuds(save, humans) if row.get("answered_stage") != row["stage"]}
    return len({pid for pid in upset if _still_yours(canonical, save, pid, humans)})


def disputes(save: Mapping[str, Any], canonical: Mapping[str, Any] | None = None) -> list[dict[str, Any]]:
    """The disputes between your players that are still live: who, how far it has gone and whether you have answered it at
    this step (an answered one stays: answering is not the end of a feud, only what you can do about it for now)."""
    from .save import human_controlled_team_ids
    if not players_speak_up(save):
        return []
    humans = set(human_controlled_team_ids(dict(save)))
    from .teammates import live_feuds
    names = {str(p.get("id")): p.get("name") for p in (canonical or {}).get("players", []) or []}
    out = []
    for row in live_feuds(save, humans):
        if _still_yours(canonical, save, row["a"], humans) and _still_yours(canonical, save, row["b"], humans):
            out.append({"a": row["a"], "b": row["b"], "a_name": names.get(str(row["a"])), "b_name": names.get(str(row["b"])),
                        "stage": row["stage"], "answered": row.get("answered_stage") == row["stage"]})
    return out


def reset_for_new_manager(save: dict[str, Any], team_id: str) -> int:
    """The user has left the team (design section 9): every player who had spoken up comes down a stage, and answers
    and promises he was waiting on are gone with the old general manager. Returns how many came down."""
    from .player_talks import _end_holdout
    ladder = (save.get(STORE_KEY) or {}).get("ladder") or {}
    calmer = 0
    for pid, row in ladder.items():
        if row.get("team_id") != team_id:
            continue
        if row.get("toxic") or row.get("holdout"):
            _end_holdout(save, pid)
            row.pop("holdout", None)
        row.pop("waiting", None)
        row.pop("answered_stage", None)
        stage = row.get("stage") or "content"
        if stage == "content":
            continue
        new = STAGES[STAGES.index(stage) - 1]
        row.update(stage=new, months=0)
        row.pop("deadline", None)
        row.pop("toxic", None)
        if new == "content":
            row["public"] = False
            row.pop("voiced", None)
        calmer += 1
    return calmer


def asked_to_leave(save: Mapping[str, Any], player_id: str) -> bool:
    """True when the player has asked to be traded (any team)."""
    row = ((save.get(STORE_KEY) or {}).get("ladder") or {}).get(str(player_id)) or {}
    return row.get("stage") == "wants_out"


def own_team_loyalty_share(save: Mapping[str, Any], player_id: Any, team_id: str) -> float:
    """How much of his loyalty to his own team a free agent still feels (design section 7): none after asking out, half
    while unhappy there, all of it otherwise. Read from the last ladder row he had with that team."""
    row = ((save.get(STORE_KEY) or {}).get("ladder") or {}).get(str(player_id)) or {}
    if row.get("team_id") != team_id:
        return 1.0
    stage = row.get("stage") or "content"
    return 0.0 if stage == "wants_out" else 0.5 if stage == "unhappy" else 1.0


# ------------------------------------------------------------------------------------ the price of asking out (slice 4)
# A buyer pays less for one of your players who has asked out in public (the seller has less leverage) and less again
# for one refusing to play. Started at 8% and 18%; worked examples on a new save (players-as-people-build.md) put the
# 8% at about a seventh of a first-round pick for a star, light next to the returns for Butler (2025) and Lillard
# (2023), so nudged up (2026-12-01, the user: "maybe a little generous to the selling team").
ASKED_OUT_DISCOUNT = 0.12
TOXIC_DISCOUNT = 0.25


def asked_out_marks(save: Mapping[str, Any]) -> dict[str, str]:
    """{player_id: "public" | "toxic"} for players who have asked out in public, on every team (copied into the league
    view the trade AI reads, as canonical["people_asked_out"]). The off switch quiets only the user's players."""
    from .save import human_controlled_team_ids
    speak = players_speak_up(save)
    humans = set(human_controlled_team_ids(dict(save)))
    out = {}
    for pid, row in ((save.get(STORE_KEY) or {}).get("ladder") or {}).items():
        if row.get("team_id") in humans and not speak:
            continue
        if row.get("toxic") and row.get("stage") == "wants_out":
            out[pid] = "toxic"
        elif row.get("stage") == "wants_out" and row.get("public"):
            out[pid] = "public"
    return out


def asked_out_discount(canonical: Mapping[str, Any], player_id: str) -> float:
    mark = (canonical.get("people_asked_out") or {}).get(str(player_id))
    return TOXIC_DISCOUNT if mark == "toxic" else ASKED_OUT_DISCOUNT if mark == "public" else 0.0


# ------------------------------------------------------------------------- a trade request must be answered (slice 4)
# The game's own sim buttons ask the engine to stop for an unanswered trade request (app_actions.advance_action, the
# "interactive" flag the GUI sends); scripted seasons and the scorecards do not, so a hands-off team is never held up.
import contextvars as _contextvars

_STOP_FOR_REQUESTS: _contextvars.ContextVar[bool] = _contextvars.ContextVar("stop_for_player_requests", default=False)


def stopping_for_requests() -> bool:
    return _STOP_FOR_REQUESTS.get()


def stop_for_requests(on: bool = True) -> _contextvars.Token:
    return _STOP_FOR_REQUESTS.set(bool(on))


def stop_for_requests_reset(token: _contextvars.Token) -> None:
    _STOP_FOR_REQUESTS.reset(token)


# ------------------------------------------------------------------- the minutes page: how he would take a role (ROLE-FEEL)
# The user's minutes sliders show what each of his players expects and, while a slider moves, how the player would take
# the new role. Nothing here decides anything: it reads the rules above (role_target, the concern line, the months each
# voice waits, how far his standing lets him go) and runs them forward on the team's remaining game dates. The page runs
# the same steps (gui/home-depth.js roleForecast); tests/test_role_feel.py and tests/role_feel.test.cjs hold both to the
# same answers.
def role_rules() -> dict[str, float]:
    """The numbers the page needs to run role_forecast itself while a slider moves."""
    return {"at_par": ROLE_AT_PAR, "short": ROLE_PER_MINUTE_SHORT, "over": ROLE_PER_MINUTE_OVER, "floor": ROLE_FLOOR,
            "ceiling": ROLE_CEILING, "step": ROLE_STEP, "deep": DEEP, "calm": CALM}


def role_outlook(canonical: Mapping[str, Any], save: Mapping[str, Any], player: Mapping[str, Any],
                 team_id: str) -> dict[str, Any] | None:
    """One of the user's players, for his minutes slider: the minutes he expects, his role mood now, the line under which
    it makes him speak up, how many monthly checks his voice waits, where his complaint ladder stands and how far his
    standing lets it go. None until the month's expectations include him (a new signing waits for the next refresh)."""
    player_id = str(player.get("id"))
    expected = expected_minutes(save, player_id)
    if expected is None:
        return None
    morale = (save.get("player_morale") or {}).get(player_id) or {}
    row = ((save.get(STORE_KEY) or {}).get("ladder") or {}).get(player_id) or {}
    person = personality(player_id)
    rank = standing(expected)
    top = (DIFFICULT_TOP if person["ego"] == "difficult" else STANDING_TOP)[rank]
    if rank == "rotation" and expected >= STARTER_LEVEL_MINUTES:
        top = 3
    if top >= 3:
        from .league_moods import stage_cap
        cap = stage_cap(canonical, save, player, team_id, "role")
        if cap is not None:
            top = min(top, cap)
    lines = concern_lines(player, expected, _priorities(canonical).get(player_id))
    here = row.get("team_id") in (None, team_id)
    stage = (row.get("stage") or "content") if here else "content"
    return {"expects": round(float(expected), 1), "now": round(float(morale.get("role_satisfaction", 55.0)), 2),
            "line": round(lines["role"], 2), "wait": VOICE_MONTHS[person["voice"]], "voice": person["voice"],
            "months": int(row.get("months") or 0) if row.get("team_id") == team_id else 0,
            "stage": stage, "about": (row.get("concern") if here and stage != "content" else None),
            "top": top, "speaks": players_speak_up(save)}


def _checks_after(today: str, season_end: str) -> list[str]:
    """The months ("2027-01") whose first day comes after ``today`` and inside the regular season: the ladder looks once
    a month, on the first day simmed in it, and not in the playoffs."""
    if len(today) < 7 or not season_end:
        return []
    year, month = int(today[:4]), int(today[5:7])
    out = []
    while True:
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)
        label = f"{year:04d}-{month:02d}"
        if f"{label}-01" > season_end:
            return out
        out.append(label)


def role_forecast(outlook: Mapping[str, Any], minutes: float, dates: list[str], today: str, season_end: str,
                  rules: Mapping[str, float] | None = None) -> dict[str, Any]:
    """What playing ``minutes`` a night does to him, by the ladder's own rules run forward one monthly check at a time:
    his role mood moves ``step`` of the way to its target each game (``dates``: the team's remaining regular-season
    games); at each check it is under his line or not, and the months he has been under it count toward his voice's
    wait. ``kind`` is "word" (``next``: the stage he moves to, ``month``: the check), "calmer" (an existing complaint
    eases at that check; only a complaint about his role eases with minutes) or "fine". ``target`` is where his role
    mood settles. Only role is read: a contract or direction complaint can still come on its own, a difficult player
    can jump ahead after a sharp drop, and the user's team hears at most two new words a month."""
    rules = rules or role_rules()
    expected, now, line = float(outlook["expects"]), float(outlook["now"]), float(outlook["line"])
    gap = float(minutes) - expected
    target = rules["at_par"] + gap * (rules["over"] if gap >= 0 else rules["short"])
    target = round(min(rules["ceiling"], max(rules["floor"], target)), 2)
    out: dict[str, Any] = {"target": target, "kind": "fine", "next": None, "month": None}
    index = STAGES.index(outlook.get("stage") or "content")
    top, wait, months = int(outlook["top"]), int(outlook["wait"]), int(outlook.get("months") or 0)
    for label in _checks_after(today, season_end):
        played = sum(1 for day in dates if day < f"{label}-01")
        mood = target + (now - target) * (1.0 - rules["step"]) ** played
        under = line - mood
        if index > 0 and -under >= rules["calm"] and outlook.get("about") in (None, "role"):
            out.update(kind="calmer", month=label)
            return out
        if under <= 0:
            months = 0
            continue
        months += 1
        if months >= wait and index < top and (index == 0 or under >= rules["deep"]):
            if outlook.get("speaks", True):
                out.update(kind="word", next=STAGES[index + 1], month=label)
            return out
    return out
