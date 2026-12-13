"""Players as people, slice 7: AI teams' players (design section 8, docs/agents/tasks/players-as-people-design.md).

Every player in the league runs on the same mood ladder (player_people.monthly_moods). On the user's team he talks to
the user; on an AI team nobody talks, and the front office answers by rule, once a month, right after the ladder:

- **A trade request** (Wants out, private or public) puts him on the existing trade-pressure list, which makes his
  team shop him (transactions.trade_block_score, trade_ownership's willingness to move him). A **benched veteran**
  (30 or older, a rotation player or better, Unhappy about his role) goes on it too: the team shops him rather than
  promise him minutes. AI coaches do not change minutes for a complaint (morale never changes how teams play).
- **He comes off the list** when he is calm again (back to Content or Restless), or traded (player_people's daily
  pruning). LeBron James never goes on it (product rule 11) and never asks out.
- **Refusing to play.** The most difficult players (difficult, outspoken and overall mood 40 or lower, as on your own team), once a trade request has been public for two months, and who is still there
  refuses to play; his team suspends him (7 games without pay, at most three times a season, as Miami did with Butler
  in 2025) and buyers pay the price player_people sets for a player who turned toxic.
- **Two new ways to sour on a team** besides failed extension talks, both through his confidence in the team (so they
  climb the same ladder): a star in his prime (25 to 31) on a losing team, and a team that keeps selling (two or more
  starter-level players traded away in five months without one coming back).
- **Franchise icons almost never ask out** (the ladder stops them at a public complaint) unless their team is losing
  badly and either he is in his prime or, past it, the team has no route back to contention (its window reads
  rebuilding, middle or exiting: not a contender now and not rising into one). The second is the usual real case
  (Lillard in 2023, Pierce and Garnett in 2013; user, 2026-12-05). When one does, the news gives the motive, and he
  stops being protected from trades (team_planning.franchise_icon_source).
- **League news** only at public stages and only for players fans know (a star, or a player with a hand-set public
  reputation), at most a few a month, most notable first.

Nothing here changes a rating, a tendency or how anyone plays; the only way it reaches games is a suspension, which
keeps a player out of the lineup for those games.
"""
from __future__ import annotations

from datetime import date as _date
from typing import Any, Mapping

KEY = "league"
SUSPENSION_GAMES = 7
SUSPENSIONS_A_SEASON = 3
EXTREME_MOOD = 22.0               # "the most difficult" as for your own players (player_talks.EXTREME_MOOD): difficult,
                                  # outspoken, and his overall mood this low or lower
REFUSE_AFTER_DAYS = 56            # a public request this old, still on the team: the most difficult refuse to play
                                  # (tuned from 28 and any difficult player: three refusals in one season, target 0-1)
VETERAN_AGE = 30.0
PRIME_AGES = (25.0, 31.0)
LOSING_PCT, LOSING_GAMES = 0.40, 20
PRIME_LOSER_CONFIDENCE = -1.0     # each month, a prime star's confidence in a losing team (tuned from -2, 2026-12-01)
SELLING_DAYS = 150
SELLING_COUNT = 2                 # starter-level players traded away, net of those brought in
SELLING_CONFIDENCE = -2.0         # each month the team is selling, its starter-level players 25 and older (from -3)
SUMMER_RESET = 0.5                # each new season, confidence in the team moves this share of the way back to ...
SUMMER_LEVEL = 55.0               # ... the save's middle: a new season is a fresh start (tuning, 2026-12-01)
STARTER_MINUTES = 24.0
ICON_MOTIVE_PCT = 0.35            # an icon asks out only when his team is this bad (and he is unhappy) ...
ICON_NO_ROUTE_WINDOWS = frozenset({"rebuilding", "middle", "exiting"})   # ... in his prime, or past it on a team
                                                                        # with no route back (team_plans window)
NEWS_A_MONTH = 3
LOG_KEPT = 2000
PEOPLE_WHYS = ("asked_out", "benched_veteran")

MOTIVES = {"role": "He wants a bigger role.", "coach": "He has lost faith in the coach.",
           "contract": "He wants a new deal.", "direction": "He wants to win now."}
SELLING_MOTIVE = "He does not want to be part of a rebuild."
AGEING_ICON_MOTIVE = "At {age}, he wants a real chance at a title before he retires, and the team is years away."
REQUEST_NEWS = "{name} has asked {place} for a trade. {motive}"
ICON_REQUEST_NEWS = "{name}, with {place} for {seasons} seasons, has asked for a trade. {motive}"
REFUSES_NEWS = "{name} is refusing to play for {place}."
SUSPENDED_NEWS = "{place} suspends {name} for {games} games."


# ------------------------------------------------------------------------------------------------------ helpers
def _book(save: dict[str, Any]) -> dict[str, Any]:
    from .player_people import store
    return store(save).setdefault(KEY, {})


def _log(book: dict[str, Any], **row: Any) -> None:
    log = book.setdefault("log", [])
    log.append(row)
    del log[:-LOG_KEPT]


def _days(a: str, b: str) -> int:
    try:
        return (_date.fromisoformat(str(b)[:10]) - _date.fromisoformat(str(a)[:10])).days
    except ValueError:
        return 0


def _win_pct(save: Mapping[str, Any], team_id: str) -> tuple[float, int]:
    record = (save.get("team_records") or {}).get(team_id) or {}
    wins, losses = int(record.get("wins") or 0), int(record.get("losses") or 0)
    games = wins + losses
    return (wins / games if games else 0.5), games


def _age(player: Mapping[str, Any]) -> float:
    return float(player.get("display_age", player.get("age")) or 27.0)


def notable(player_id: str, expected: float | None) -> bool:
    """A player fans would know: a star by his level, or one with a hand-set public reputation."""
    from .player_people import STAR_MINUTES, hand_set_personalities
    return float(expected or 0.0) >= STAR_MINUTES or str(player_id) in hand_set_personalities()


def selling_teams(save: Mapping[str, Any], day: str) -> set[str]:
    """Teams that traded away at least two more starter-level players than they brought in over the last five months
    (team_place records each trade it sees)."""
    moves = (((save.get("player_people") or {}).get("place") or {}).get("trades") or [])
    net: dict[str, int] = {}
    for move in moves:
        if _days(move.get("date") or day, day) > SELLING_DAYS or float(move.get("expected") or 0.0) < STARTER_MINUTES:
            continue
        net[move.get("from")] = net.get(move.get("from"), 0) + 1
        net[move.get("to")] = net.get(move.get("to"), 0) - 1
    return {team for team, count in net.items() if team and count >= SELLING_COUNT}


# ------------------------------------------------------------------------------------- caps on the ladder (all teams)
def stage_cap(canonical: Mapping[str, Any], save: Mapping[str, Any], player: Mapping[str, Any], team_id: str,
              concern: str) -> int | None:
    """The highest stage this player may reach, when lower than his standing allows: LeBron James and franchise icons
    stop at a public complaint (an icon may ask out over a losing team in his prime, or past it when the team has no
    route back to contention). None: no extra cap."""
    from .transactions import goat_exception_player
    if goat_exception_player(dict(player)):
        return 2
    from .franchise_ties import franchise_tie
    if not franchise_tie(dict(save), dict(player), team_id).get("icon"):
        return None
    pct, games = _win_pct(save, team_id)
    if concern == "direction" and games >= LOSING_GAMES and pct <= ICON_MOTIVE_PCT:
        if _age(player) <= PRIME_AGES[1] or icon_has_no_route(save, team_id):
            return None
    return 2


def icon_has_no_route(save: Mapping[str, Any], team_id: str) -> bool:
    """The team is not contending and not rising toward it (its window label; no label: assume it has a route)."""
    window = ((save.get("team_plans") or {}).get(team_id) or {}).get("window_phase")
    return window in ICON_NO_ROUTE_WINDOWS


# ------------------------------------------------------------------------------------------------ the trade-pressure list
def put_on_list(save: dict[str, Any], player_id: str, team_id: str, why: str, day: str) -> bool:
    from .player_people import PRESSURE_KEY, _contract_mark, store
    ids = set(save.get(PRESSURE_KEY) or [])
    book = store(save).setdefault("pressure", {})
    row = book.get(player_id)
    if player_id in ids:
        if row is not None and not row.get("why"):
            row["why"] = why if why else row.get("why")
        return False
    ids.add(player_id)
    save[PRESSURE_KEY] = sorted(ids)
    book[player_id] = {"team_id": team_id, "since": str(day)[:10], "contract": _contract_mark(save, player_id), "why": why}
    return True


def take_off_list(save: dict[str, Any], player_id: str) -> None:
    from .player_people import PRESSURE_KEY, store
    save[PRESSURE_KEY] = sorted(set(save.get(PRESSURE_KEY) or []) - {player_id})
    store(save).setdefault("pressure", {}).pop(player_id, None)


# ------------------------------------------------------------------------------------------------------ the month
def ai_month(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> dict[str, Any]:
    """The AI front offices' monthly answers (first call in a new month, after player_people.monthly_moods; nothing
    in the playoffs). Returns a short count of what happened."""
    from .player_people import STORE_KEY, _current_team, _place, mood_score, personality
    from .save import add_news, human_controlled_team_ids, phase_for_date, players_by_id_index
    book = _book(save)
    day = str(day)[:10]
    if book.get("month") == day[:7]:
        return {}
    book["month"] = day[:7]
    phase = phase_for_date(day)
    if phase in {"playoffs", "play_in"}:
        return {}
    people = save.get(STORE_KEY) or {}
    ladder = people.get("ladder") or {}
    expected_all = people.get("expected_minutes") or {}
    humans = set(human_controlled_team_ids(save))
    players = players_by_id_index(dict(canonical))
    selling = selling_teams(save, day)
    from .transactions import goat_exception_player
    counts = {"listed": 0, "unlisted": 0, "suspended": 0, "news": 0}
    news: list[tuple[float, str]] = []
    season_key = day[:4] if day[5:7] >= "07" else str(int(day[:4]) - 1)

    # 0. A new season is a fresh start: confidence in the team moves part of the way back to the middle (every team).
    #    Without it, losing teams' players stayed sour from one season into the next and complaints about the team's
    #    direction doubled in the second season of the tuning runs.
    season = str((save.get("meta") or {}).get("season") or "")
    if book.get("season") != season:
        if book.get("season"):
            for morale in (save.get("player_morale") or {}).values():
                value = float(morale.get("team_confidence", SUMMER_LEVEL))
                morale["team_confidence"] = round(value + SUMMER_RESET * (SUMMER_LEVEL - value), 2)
            counts["summer_reset"] = 1
        book["season"] = season

    # 1. Two new ways to sour on a team (every team: one set of rules), through confidence in the team.
    for pid, row in ladder.items():
        team_id = row.get("team_id")
        player = players.get(pid)
        if not team_id or player is None or _current_team(canonical, save, pid) != team_id:
            continue
        expected = float(expected_all.get(pid) or 0.0)
        morale = (save.get("player_morale") or {}).get(pid)
        if morale is None:
            continue
        hit = 0.0
        pct, games = _win_pct(save, team_id)
        if expected >= 28.0 and PRIME_AGES[0] <= _age(player) <= PRIME_AGES[1] and games >= LOSING_GAMES and pct <= LOSING_PCT:
            hit += PRIME_LOSER_CONFIDENCE
        if team_id in selling and expected >= STARTER_MINUTES and _age(player) >= PRIME_AGES[0]:
            hit += SELLING_CONFIDENCE
            row["selling"] = day
        elif team_id not in selling:
            row.pop("selling", None)
        if hit:
            morale["team_confidence"] = round(max(0.0, float(morale.get("team_confidence", 55.0)) + hit), 2)

    # 2. The front office's answers, AI teams only.
    for pid, row in ladder.items():
        team_id = row.get("team_id")
        if not team_id or team_id in humans:
            continue
        player = players.get(pid)
        if player is None or _current_team(canonical, save, pid) != team_id:
            continue
        stage = row.get("stage") or "content"
        expected = float(expected_all.get(pid) or 0.0)
        concern = row.get("voiced") or row.get("concern") or "role"
        pressure = ((people.get("pressure") or {}).get(pid) or {})
        if stage == "wants_out" and not goat_exception_player(player):
            why = "asked_out"
        elif (stage == "unhappy" and concern in {"role", "coach"} and _age(player) >= VETERAN_AGE
              and expected >= 16.0 and not goat_exception_player(player)):
            why = "benched_veteran"
        else:
            why = None
        if why:
            if put_on_list(save, pid, team_id, why, day):
                counts["listed"] += 1
                _log(book, date=day, kind="listed", player_id=pid, team_id=team_id, why=why)
        elif pressure.get("why") in PEOPLE_WHYS and stage in {"content", "restless"}:
            take_off_list(save, pid)
            counts["unlisted"] += 1
            _log(book, date=day, kind="unlisted", player_id=pid, team_id=team_id, why="calm")
        # Refusing to play: a difficult player whose request has been public for a month, still here.
        if stage == "wants_out" and row.get("public"):
            row.setdefault("public_on", day)
        else:
            row.pop("public_on", None)
            if stage != "wants_out":
                row.pop("toxic", None)
        person = personality(pid)
        if (phase == "regular_season" and stage == "wants_out" and row.get("public") and person["ego"] == "difficult"
                and person["voice"] == "outspoken"
                and mood_score(save, pid) <= EXTREME_MOOD
                and _days(row["public_on"], day) >= REFUSE_AFTER_DAYS):
            served = row.setdefault("suspensions", {})
            if int(served.get(season_key) or 0) < SUSPENSIONS_A_SEASON:
                first = not row.get("toxic")
                row["toxic"] = row.get("toxic") or day
                served[season_key] = int(served.get(season_key) or 0) + 1
                from .player_talks import _dock, _sit
                _sit(save, pid, team_id, SUSPENSION_GAMES, "suspension", "suspended by his team", day)
                _dock(canonical, save, pid, team_id, SUSPENSION_GAMES, "suspension", day)
                counts["suspended"] += 1
                _log(book, date=day, kind="suspended", player_id=pid, team_id=team_id, first=first)
                name, place = player.get("name") or "A player", _place(canonical, team_id)
                if first:
                    news.append((300.0 + expected, REFUSES_NEWS.format(name=name, place=place)))
                news.append((299.0 + expected, SUSPENDED_NEWS.format(place=place, name=name, games=SUSPENSION_GAMES)))

    # 3. League news: this month's public steps on AI teams, for players fans know.
    for event in people.get("events") or []:
        if event.get("ai_seen"):
            continue
        event["ai_seen"] = True
        if event.get("user_team") or event.get("kind") == "calmer":
            continue
        pid, team_id = str(event.get("player_id")), str(event.get("team_id"))
        player = players.get(pid) or {}
        expected = float(expected_all.get(pid) or 0.0)
        public_request = event.get("to") == "wants_out" and event.get("public")
        complaint = event.get("to") == "unhappy" and event.get("kind") != "calmer"
        if not (public_request or complaint) or not notable(pid, expected):
            continue
        _log(book, date=day, kind="public_request" if public_request else "public_complaint", player_id=pid,
             team_id=team_id, concern=event.get("concern"), star=expected >= 28.0)
        name, place = player.get("name") or "A player", _place(canonical, team_id)
        concern = str(event.get("concern") or "role")
        if public_request:
            motive = SELLING_MOTIVE if (ladder.get(pid) or {}).get("selling") and concern == "direction" else MOTIVES.get(concern, "")
            from .franchise_ties import franchise_tie
            tie = franchise_tie(save, dict(player), team_id) if player else {}
            if tie.get("icon") and concern == "direction" and _age(player) > PRIME_AGES[1]:
                motive = AGEING_ICON_MOTIVE.format(age=int(_age(player)))
            from .player_friends import wish_sentence   # PLAYER-FRIENDS: where he wants to go
            wish = wish_sentence(canonical, (ladder.get(pid) or {}).get("wish") or [])
            motive = f"{motive} {wish}".strip()
            if tie.get("icon"):
                line = ICON_REQUEST_NEWS.format(name=name, place=place, seasons=tie.get("seasons"), motive=motive)
            else:
                line = REQUEST_NEWS.format(name=name, place=place, motive=motive)
            news.append((200.0 + expected, line.strip()))
        else:
            from .player_people import PUBLIC_LINES
            news.append((100.0 + expected, PUBLIC_LINES.get(concern, PUBLIC_LINES["role"]).format(name=name, place=place)))
    for _weight, headline in sorted(news, key=lambda item: -item[0])[:NEWS_A_MONTH]:
        add_news(save, "player_mood", headline, date_value=day)
        counts["news"] += 1
    return counts
