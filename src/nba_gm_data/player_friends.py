"""Player friendships (PLAYER-FRIENDS, user 2026-12-13; docs/agents/tasks/player-friends.md).

The modern NBA runs on player relationships: stars recruit stars, a star who asks out names where he wants to go, and
trading a player's close friend is felt in the locker room. Until now the game held no friendships at all
(teammates.py keeps only feuds). Here every player gets at most MAX_FRIENDS friends, built only from seasons the game
knows two players spent on the same team:

- **Real seasons** 2003-04 to 2025-26 (data/research/player_career_stats.json: each season's teams and minutes), and
  **the save's own seasons** (franchise_ties' ledger: each player's team and minutes at the end of each season).
- A season together counts by the minutes the lesser-used of the two played (FULL_SEASON_MINUTES or more counts in
  full: two starters who carried a team together, not a star and a twelfth man), half when either moved during it.
  It fades SEASON_FADE a season since, never below FADE_FLOOR (old bonds last: Harden and Westbrook).
- A **title won together** adds RING_BOND (faded the same way).
- Bond = seasons together / FULL_HISTORY + rings, at most 1; a difficult player's bonds count DIFFICULT_SHARE. Friends
  from FRIEND_AT, close friends from CLOSE_AT. Pairs are taken strongest first while both players have room
  (friendship is mutual), ranked before the cap at 1 so a longer history wins.

Nothing random: the same history gives the same friends, and every friendship can be explained in one line
("DEN 2016-26, won 2023 together").

No shared-agent links: the game's agencies are made up (contract_talks.agency_for hashes them), so a link through one
would invent a friendship. Real friendships between players who never shared a team (Kawhi Leonard and Paul George)
are not here; they would need a sourced research pass.

What friendships do (each where the decision is made; nothing here changes a rating or how anyone plays):
- free agency: ``fa_points`` on the free-agent team score (play.free_agency_offer_context_score);
- trade requests: ``wish_list`` names up to two teams (player_people.monthly_moods); buyers off the list pay less
  (``off_list_discount``, transactions' asked-out discount);
- morale: a friend traded away or arriving (``trade_friend_effects``, trade_morale.compute_trade_morale).

Stored in ``save["player_friends"]`` and rebuilt once a season (``ensure``). No random numbers are drawn.
"""
from __future__ import annotations

from typing import Any, Mapping

STORE_KEY = "player_friends"
VERSION = 1
MAX_FRIENDS = 5
MIN_GAMES = 10
FULL_SEASON_MINUTES = 1800.0
LEDGER_DEFAULT_MINUTES = 1000.0   # a simulated season recorded before the ledger kept minutes
SEASON_FADE, FADE_FLOOR = 0.93, 0.4
FULL_HISTORY = 4.0
RING_BOND = 0.3
DIFFICULT_SHARE = 0.75
FRIEND_AT, CLOSE_AT = 0.5, 0.75

# Free agency: context points for friends on a team's roster (play.free_agency_offer_context_score). A context point is
# worth about 0.8% of his ask (play.offer_interest_score), so a close friend who is a star (bond 0.9, 9 points) is
# about 7% and the cap about 10%; a ringless star's title chase is 10-30 points and an icon's loyalty up to 34. The
# strongest friend counts in full, the next half, the next a quarter (a locker room of old teammates is not four
# reasons to sign).
FA_POINTS_PER_BOND = 10.0
FA_POINTS_CAP = 12.0
FA_FRIEND_SHARES = (1.0, 0.5, 0.25, 0.125, 0.0625)
STANDING_WEIGHT = {"star": 1.0, "rotation": 0.7, "bench": 0.4}

# Trade requests: the teams he names, and what a buyer off his list pays.
WISH_TEAMS = 2
WISH_MIN = 0.45               # bond x the friend's standing weight a team needs to be named for a friend
OFF_LIST_DISCOUNT = 0.12      # on top of the asked-out discount (player_people.ASKED_OUT_DISCOUNT)
WISH_GRANTED_CONFIDENCE = 10.0   # traded where he asked to go: his confidence in his new team rises this much
WISH_DENIED_CONFIDENCE = -8.0    # ... and falls this much when he is sent somewhere else

# Morale (trade_morale.compute_trade_morale): per unit of bond.
FRIEND_GONE_CONFIDENCE, FRIEND_GONE_OVERALL = -6.0, -1.5
FRIEND_CAME_CONFIDENCE, FRIEND_CAME_OVERALL = 3.0, 1.0


def _season_start(label: str) -> int | None:
    try:
        return int(str(label)[:4])
    except ValueError:
        return None


def _team_id(abbrev: str) -> str:
    return f"team_{str(abbrev).lower()}"


def _seasons_by_player(canonical: Mapping[str, Any], save: Mapping[str, Any]) -> dict[str, list[tuple[int, str, float, float]]]:
    """{player_id: [(season start, team abbrev, minutes, share)]}: real seasons and the save's own; share is 1 for a
    season with one team, 0.5 when he moved during it."""
    from .career_stats import career_record
    from .franchise_ties import LEDGER_KEY
    from .research import ESPN_TEAM_ID_TO_ABBREV
    out: dict[str, list[tuple[int, str, float, float]]] = {}
    retired = {str(pid) for pid in [*(save.get("retired_player_ids") or []), *(save.get("league_exit_player_ids") or [])]}
    for player in canonical.get("players", []) or []:
        pid = str(player.get("id"))
        if pid in retired:
            continue
        rows = out.setdefault(pid, [])
        for season in (career_record(player) or {}).get("seasons") or []:
            start = _season_start(season.get("season"))
            teams = [ESPN_TEAM_ID_TO_ABBREV.get(str(t), "") for t in season.get("team_ids") or []]
            teams = [t for t in teams if t]
            if start is None or not teams or int(season.get("games") or 0) < MIN_GAMES:
                continue
            share = 1.0 if len(teams) == 1 else 0.5
            minutes = float(season.get("minutes") or 0.0)
            rows.extend((start, team, minutes, share) for team in dict.fromkeys(teams))
    for label, row in (save.get(LEDGER_KEY) or {}).items():
        start = _season_start(label)
        if start is None:
            continue
        minutes = row.get("minutes") or {}
        for pid, abbrev in (row.get("teams") or {}).items():   # players drafted in the save have only these
            if str(pid) in retired:
                continue
            rows = out.setdefault(str(pid), [])
            if abbrev and not any(s == start for s, *_rest in rows):
                rows.append((start, str(abbrev), float(minutes.get(pid, LEDGER_DEFAULT_MINUTES)), 1.0))
    return out


def _champions(save: Mapping[str, Any]) -> dict[int, str]:
    from .franchise_ties import LEDGER_KEY, real_champions
    out = {start: team for label, team in real_champions().items() if (start := _season_start(label)) is not None}
    for label, row in (save.get(LEDGER_KEY) or {}).items():
        start = _season_start(label)
        if start is not None and row.get("champion"):
            out[start] = str(row["champion"])
    return out


def _fade(now: int, start: int) -> float:
    return max(FADE_FLOOR, SEASON_FADE ** max(0, now - 1 - start))


def build(canonical: Mapping[str, Any], save: Mapping[str, Any], season: str) -> dict[str, Any]:
    """Every player's friends for the season that starts with ``season``."""
    from .franchise_ties import LEDGER_KEY
    from .player_people import personality
    # Every season the save has recorded is finished, also in the offseason, while the season label still names it.
    recorded = [start for label in (save.get(LEDGER_KEY) or {}) if (start := _season_start(label)) is not None]
    now = max([_season_start(season) or 2026, *(start + 1 for start in recorded)])
    seasons = _seasons_by_player(canonical, save)
    champions = _champions(save)
    groups: dict[tuple[int, str], list[tuple[str, float, float]]] = {}
    for pid, rows in seasons.items():
        for start, team, minutes, share in rows:
            if start < now:
                groups.setdefault((start, team), []).append((pid, minutes, share))
    shared: dict[tuple[str, str], dict[str, Any]] = {}
    for (start, team), members in groups.items():
        fade = _fade(now, start)
        ring = champions.get(start) == team
        members.sort()
        for i, (a, ma, sa) in enumerate(members):
            for b, mb, sb in members[i + 1:]:
                weight = min(1.0, min(ma, mb) / FULL_SEASON_MINUTES) * min(sa, sb)
                if weight <= 0.0:
                    continue
                row = shared.setdefault((a, b), {"seasons": 0.0, "rings": 0.0, "teams": {}, "ring_years": []})
                row["seasons"] += weight * fade
                spans = row["teams"].setdefault(team, [start, start, 0.0])
                spans[0], spans[1] = min(spans[0], start), max(spans[1], start)
                spans[2] += weight
                if ring:
                    row["rings"] = max(row["rings"], fade)
                    row["ring_years"].append(start)
    difficult: dict[str, bool] = {}
    candidates = []
    for (a, b), row in shared.items():
        raw = row["seasons"] / FULL_HISTORY + RING_BOND * row["rings"]
        for pid in (a, b):
            if pid not in difficult:
                difficult[pid] = personality(pid)["ego"] == "difficult"
        if difficult[a] or difficult[b]:
            raw *= DIFFICULT_SHARE
        if raw >= FRIEND_AT:
            candidates.append((round(raw, 3), a, b, row))
    candidates.sort(key=lambda item: (-item[0], item[1], item[2]))
    by_player: dict[str, list[dict[str, Any]]] = {}
    for raw, a, b, row in candidates:
        if len(by_player.get(a, [])) >= MAX_FRIENDS or len(by_player.get(b, [])) >= MAX_FRIENDS:
            continue
        team, (first, last, _weight) = max(row["teams"].items(), key=lambda kv: (kv[1][2], kv[1][1]))
        ring = max(row["ring_years"]) if row["ring_years"] else None
        for me, other in ((a, b), (b, a)):
            by_player.setdefault(me, []).append({"id": other, "bond": round(min(1.0, raw), 3), "team": team,
                                                 "first": first, "last": last, "ring": ring})
    return {"version": VERSION, "season": season, "players": by_player}


def ensure(canonical: Mapping[str, Any], save: dict[str, Any]) -> dict[str, Any]:
    """The season's friendships, built when missing, from an earlier season, or older than the last season the save
    recorded (the ledger and the season label change at different points of the rollover)."""
    from .franchise_ties import LEDGER_KEY
    season = str((save.get("meta") or {}).get("season") or "")
    seasons = len(save.get(LEDGER_KEY) or {})
    book = save.get(STORE_KEY)
    if (not isinstance(book, dict) or book.get("version") != VERSION or book.get("season") != season
            or book.get("ledger_seasons") != seasons):
        book = save[STORE_KEY] = build(canonical, save, season) | {"ledger_seasons": seasons}
    return book


def friends_of(save: Mapping[str, Any], player_id: str | None) -> list[dict[str, Any]]:
    book = save.get(STORE_KEY) or {}
    return list((book.get("players") or {}).get(str(player_id or ""), []))


def bond(save: Mapping[str, Any], a: str, b: str) -> float:
    return next((row["bond"] for row in friends_of(save, a) if row["id"] == str(b)), 0.0)


def is_close(row: Mapping[str, Any]) -> bool:
    return float(row.get("bond") or 0.0) >= CLOSE_AT


def _standing_weight(save: Mapping[str, Any], player_id: str) -> float:
    from .player_people import expected_minutes, standing
    return STANDING_WEIGHT[standing(expected_minutes(save, player_id))]


def history_words(row: Mapping[str, Any]) -> str:
    """'MIA 2021-24, won 2023 together'."""
    first, last = int(row.get("first") or 0), int(row.get("last") or 0)
    span = f"{first}-{str(last + 1)[2:]}"
    text = f"{row.get('team')} {span}"
    if row.get("ring"):
        text += f", won {int(row['ring']) + 1} together"
    return text


# ------------------------------------------------------------------------------------------------ free agency


def fa_points(save: Mapping[str, Any], player_id: str | None, roster_ids: set[str]) -> tuple[float, list[str]]:
    """Context points for friends on a team's roster, and their ids (strongest pull first)."""
    pulls = sorted(((float(row["bond"]) * FA_POINTS_PER_BOND * _standing_weight(save, row["id"]), row["id"])
                    for row in friends_of(save, player_id) if row["id"] in roster_ids), key=lambda x: (-x[0], x[1]))
    points = sum(pull * share for (pull, _id), share in zip(pulls, FA_FRIEND_SHARES))
    return round(min(FA_POINTS_CAP, points), 2), [pid for _pull, pid in pulls]


# ------------------------------------------------------------------------------------------------ trade requests


def wish_list(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str, team_id: str, *,
              star: bool, concern: str | None) -> list[dict[str, Any]]:
    """The teams a player who asks out names: where his friends play (by bond x the friend's standing), else, for a star
    unhappy with the direction, the strongest contenders. [{team_id, why, friend_id}]"""
    from .player_people import _current_team
    scores: dict[str, tuple[float, str]] = {}
    for row in friends_of(save, player_id):
        where = _current_team(canonical, save, row["id"])
        if not where or where == team_id:
            continue
        score = float(row["bond"]) * _standing_weight(save, row["id"])
        if score >= WISH_MIN and score > scores.get(where, (0.0, ""))[0]:
            scores[where] = (score, row["id"])
    ranked = sorted(scores.items(), key=lambda kv: (-kv[1][0], kv[0]))[:WISH_TEAMS]
    out = [{"team_id": where, "why": "friend", "friend_id": friend} for where, (_score, friend) in ranked]
    if not out and star and concern == "direction":
        from .franchise_ties import _last_record, contender_level
        teams = [t.get("id") for t in canonical.get("teams", []) or [] if t.get("id") and t.get("id") != team_id]
        ranked_teams = sorted(((contender_level(canonical, save, t), _last_record(save, t)[1], t) for t in teams),
                              key=lambda x: (-x[0], -x[1], x[2]))
        out = [{"team_id": t, "why": "contender", "friend_id": None} for level, _share, t in ranked_teams
               if level][:WISH_TEAMS]
    return out


def wish_marks(save: Mapping[str, Any]) -> dict[str, list[str]]:
    """{player_id: [team ids]} for public trade requests that name teams (copied into the league view the trade AI
    reads, as canonical["people_wish"])."""
    from .player_people import STORE_KEY as PEOPLE
    out = {}
    for pid, row in ((save.get(PEOPLE) or {}).get("ladder") or {}).items():
        if row.get("stage") == "wants_out" and row.get("public") and row.get("wish"):
            out[pid] = [w["team_id"] for w in row["wish"] if w.get("team_id")]
    return out


def off_list_discount(canonical: Mapping[str, Any], player_id: str, buyer_team_id: str | None) -> float:
    """What a buyer off a public request's list pays less, on top of the asked-out discount."""
    wish = (canonical.get("people_wish") or {}).get(str(player_id))
    return OFF_LIST_DISCOUNT if wish and buyer_team_id and buyer_team_id not in wish else 0.0


def wish_words(canonical: Mapping[str, Any], save: Mapping[str, Any], wish: list[Mapping[str, Any]]) -> str:
    """'Houston (Kevin Durant) or Miami'."""
    from .player_people import _place
    names = {str(p.get("id")): p.get("name") for p in canonical.get("players", []) or []}
    parts = []
    for row in wish:
        place = _place(canonical, str(row.get("team_id")))
        friend = names.get(str(row.get("friend_id") or ""))
        parts.append(f"{place} ({friend})" if friend else place)
    return " or ".join(parts)


def wish_sentence(canonical: Mapping[str, Any], wish: list[Mapping[str, Any]]) -> str:
    """'He would like to join Kevin Durant in Houston.' / '... or Bam Adebayo in Miami.' / 'He would like a contender: Boston or
    Oklahoma City.' ('' for no list)."""
    from .player_people import _place
    names = {str(p.get("id")): p.get("name") for p in canonical.get("players", []) or []}
    friends = [(names.get(str(w.get("friend_id"))), _place(canonical, str(w.get("team_id")))) for w in wish
               if w.get("friend_id")]
    friends = [(name, place) for name, place in friends if name]
    if friends:
        return "He would like to join " + " or ".join(f"{name} in {place}" for name, place in friends) + "."
    places = [_place(canonical, str(w.get("team_id"))) for w in wish if w.get("team_id")]
    return f"He would like a contender: {' or '.join(places)}." if places else ""


# ------------------------------------------------------------------------------------------------ morale


def trade_friend_effects(save: Mapping[str, Any], moves: Mapping[str, str], origin: Mapping[str, str | None],
                         rosters_before: Mapping[str, list[dict[str, Any]]],
                         factors: Mapping[str, float] | None = None) -> dict[str, dict[str, Any]]:
    """{player_id: {confidence, overall, reasons}} for players whose friends leave or join their team in a trade, and for
    a traded player who asked out (traded where he asked to go, or somewhere else)."""
    from .player_people import STORE_KEY as PEOPLE
    out: dict[str, dict[str, Any]] = {}
    names = {str(p["id"]): p.get("name") or "a friend" for roster in rosters_before.values() for p in roster}

    def add(pid: str, confidence: float, overall: float, reason: str) -> None:
        row = out.setdefault(pid, {"confidence": 0.0, "overall": 0.0, "reasons": []})
        row["confidence"] += confidence
        row["overall"] += overall
        row["reasons"].append(reason)

    for team_id, roster in rosters_before.items():
        for player in roster:
            pid = str(player["id"])
            if pid in moves:
                continue
            for row in friends_of(save, pid):
                friend = row["id"]
                if friend in moves and origin.get(friend) == team_id:
                    # PASS7-LOCKER-ROOM: a friend who asked out, or was a problem, hurts less (locker_room.friend_factor)
                    share = float((factors or {}).get(friend, 1.0))
                    add(pid, FRIEND_GONE_CONFIDENCE * row["bond"] * share, FRIEND_GONE_OVERALL * row["bond"] * share,
                        f"his friend {names.get(friend, 'a friend')} is traded away")
    for pid, destination in moves.items():
        for row in friends_of(save, pid):
            for teammate in rosters_before.get(destination, []):
                if str(teammate["id"]) == row["id"] and row["id"] not in moves:
                    add(row["id"], FRIEND_CAME_CONFIDENCE * row["bond"], FRIEND_CAME_OVERALL * row["bond"],
                        f"his friend {names.get(pid, 'a friend')} arrives")
                    add(pid, FRIEND_CAME_CONFIDENCE * row["bond"], FRIEND_CAME_OVERALL * row["bond"],
                        f"joins his friend {names.get(row['id'], 'a friend')}")
        ladder = (((save.get(PEOPLE) or {}).get("ladder") or {}).get(pid) or {})
        wish = [w.get("team_id") for w in ladder.get("wish") or []] if ladder.get("stage") == "wants_out" else []
        if wish:
            if destination in wish:
                add(pid, WISH_GRANTED_CONFIDENCE, 0.0, "traded where he asked to go")
            else:
                add(pid, WISH_DENIED_CONFIDENCE, 0.0, "not where he asked to go")
    return out


# ------------------------------------------------------------------------------------------------ what the screens show


def _abbrevs(canonical: Mapping[str, Any]) -> dict[str, str]:
    return {str(t.get("id")): str(t.get("abbrev") or str(t.get("id") or "").removeprefix("team_").upper())
            for t in canonical.get("teams", []) or []}


def friends_view(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str,
                 user_team_id: str | None = None) -> list[dict[str, Any]]:
    """His friends, closest first: [{id, name, team_abbrev (None: a free agent), close, history, yours}]."""
    ensure(canonical, save)
    players = {str(p.get("id")): p for p in canonical.get("players", []) or []}
    abbrevs = _abbrevs(canonical)
    out = []
    for row in sorted(friends_of(save, player_id), key=lambda r: -float(r.get("bond") or 0.0)):
        friend = players.get(row["id"])
        if not friend:
            continue
        team = friend.get("team_id")
        out.append({"id": row["id"], "name": friend.get("name"), "team_abbrev": abbrevs.get(str(team)) if team else None,
                    "close": is_close(row), "history": history_words(row),
                    "yours": bool(user_team_id and team == user_team_id)})
    return out


def fa_lean(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str) -> dict[str, Any] | None:
    """The team a free agent leans toward for his friends (the most friend points, as the signing rule counts them):
    {team_abbrev, team_id, friends: [names], points}, or None."""
    team_of = {str(p.get("id")): p.get("team_id") for p in canonical.get("players", []) or []}
    teams = {str(team_of[row["id"]]) for row in friends_of(save, player_id) if team_of.get(row["id"])}
    rosters: dict[str, set[str]] = {team: set() for team in teams}
    for pid, team in team_of.items():
        if team and str(team) in rosters:
            rosters[str(team)].add(pid)
    best = None
    for team_id, roster in rosters.items():
        points, ids = fa_points(save, player_id, roster)
        if points > 0 and (best is None or points > best[0]):
            best = (points, team_id, ids)
    if best is None:
        return None
    names = {str(p.get("id")): p.get("name") for p in canonical.get("players", []) or []}
    return {"team_id": best[1], "team_abbrev": _abbrevs(canonical).get(best[1]), "points": best[0],
            "friends": [names.get(i) for i in best[2] if names.get(i)]}


def wish_view(canonical: Mapping[str, Any], save: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    """Where a player who has asked out wants to go, when it is known: public requests, and your own players'
    private ones. {text: "Houston (Kevin Durant) or Miami", teams: [abbrevs]}."""
    from .player_people import STORE_KEY as PEOPLE
    from .save import human_controlled_team_ids
    row = (((save.get(PEOPLE) or {}).get("ladder") or {}).get(str(player_id))) or {}
    if row.get("stage") != "wants_out" or not row.get("wish"):
        return None
    if not row.get("public") and row.get("team_id") not in set(human_controlled_team_ids(dict(save))):
        return None
    abbrevs = _abbrevs(canonical)
    return {"text": wish_words(canonical, save, row["wish"]), "teams": [abbrevs.get(str(w.get("team_id"))) for w in row["wish"]]}
