"""Players as people, slice 5: teammates (design: docs/agents/tasks/players-as-people-design.md, section 3a).

The game keeps a friction number for pairs of teammates who have reason to rub, built only from what happens in games:

| Builds friction | How the game sees it (once a month, from the month's box scores) |
|---|---|
| Taking minutes from each other | same position group; one's minutes a game rose by 4+ as the other's fell by 4+ |
| Fighting for shots | both take a big share of the team's shots; one's share rose as the other's fell |
| A poor fit | both played 20+ minutes and both ran a plus-minus well under the team's result, game after game |
| Losing big games | a close playoff or play-in loss where one played well and the other badly: the first blames the second |

How fast it builds is personality: each player's ego multiplies it (two difficult players rub fast; a professional
rarely starts one and rarely answers back), and a bench player usually knows his place. Every month it cools: time
alone takes a fifth off, a winning month and settled roles (both players' minutes steady) take more.

Steps, one a month at most and never during the playoffs: **tension** (private: an inbox line for your team),
**feud** (public: news, the team's chemistry drops, teammates' confidence slides each month it lasts), then
**him or me**: a star who feels wronged by a lesser teammate wants him gone by a date and asks out himself if he is
still there; anyone else simply asks out (into slice 4's trade-request path, with "a teammate" as the reason). A
difficult player hit hard in one month can skip from nothing to a feud. A feud ends when one of them leaves or when
friction has stayed low for two months; the news says so.

Your answers (the same conversation room as player_talks): settle their roles (a minutes or starting-spot promise to
the one who feels wronged, using the existing promise kinds and checks), back one of them (the other's mood drops),
or let it ride; trading either one ends it. With "Players speak up" off your players never reach a step (friction is
still counted). AI teams' players run on the same rules silently (their answers are slice 7).

Chemistry is stored and shown as before and does not change how a team plays; nothing here touches a rating.
"""
from __future__ import annotations

from itertools import combinations
from typing import Any, Mapping

from .player_people import (STAGES, STORE_KEY, _current_team, _deadline_for, _long_date, _place, expected_minutes,
                            personality, players_speak_up, standing, store)

# --------------------------------------------------------------------------------------------------- the numbers
MIN_GAMES = 4                    # a month counts for a player only with this many games played ...
FULL_MONTH = 0.75                # ... and, for minutes and shots, this share of his team's games (an injury, an absence
                                 # or a return on a minutes limit is not a teammate taking his role)
MINUTES_SWING = 3.0              # minutes a game: one up this much while the other is down this much
# Tuned 2026-12-01 on replayed box scores, then measured on six hands-off seasons (players-as-people-part5.md): about
# 17 tensions, 1.8 public feuds and one "him or me" every three seasons, league-wide.
MINUTES_PER = 3.5                # friction per minute of the smaller swing ...
MINUTES_CAP = 18.0               # ... up to this
LINGER_SHORT = 3.0              # a pair already rubbing over minutes: while he stays this far under his minutes from
LINGER_GAIN = 2.0                # before the slight and the other keeps this much of his gain, it builds this much a
LINGER_PER = 2.5                 # minute short ...
LINGER_CAP = 8.0                 # ... up to this a month (a lasting demotion, not one swing, is what makes a feud)
SHOT_SHARE = 0.14                # "high usage": this share of his team's shots (last month and this)
SHOT_SWING = 0.025               # one's share up this much while the other's is down this much
SHOTS_PER = 250.0                # friction per unit of the smaller swing (0.03 -> 7.5) ...
SHOTS_CAP = 14.0
FIT_MINUTES = 20.0               # both played at least this much in the game
FIT_BAD = -6.0                   # a plus-minus this far under his share of the team's margin is a bad night
FIT_MIN_SHARED = 6               # games in the month both played 20+ minutes
FIT_MIN_BAD = 3                  # ... and bad nights together in that month
FIT_BAD_SHARE = 0.25
FIT_PER = 4.0                    # friction per bad night together over two ...
FIT_CAP = 14.0
BLAME_MARGIN = 6                 # a playoff or play-in loss this close
BLAME_GOOD, BLAME_BAD, BLAME_GAP = 15.0, 4.0, 14.0   # game scores: one played well, one badly, this far apart
BLAME = 8.0
EGO_RATE = {"professional": 0.4, "ordinary": 1.0, "difficult": 2.0}   # the two players' factors multiply
BENCH_RATE = 0.5                 # the one who feels wronged is a bench player: he usually knows his place
SETTLED_RATE = 0.5               # while a promise settling their roles is live, friction builds at half the rate
COOL = 0.85                      # each month keeps this share (time) ...
WIN_COOL = 4.0                   # ... a winning month (60%+) takes this much more ...
WIN_SHARE = 0.6
ROLE_COOL = 2.0                  # ... and so do settled roles (both players' minutes within 2 of last month)
ROLE_STEADY = 2.0
TENSION, FEUD, SHOWDOWN = 15.0, 27.0, 48.0          # stages: tension, a public feud, "him or me"
SKIP_ADD = 35.0                  # a difficult player hit this hard in one month can go straight to a feud (about a 5-minute swing against an ordinary teammate)
TENSION_EASES = 10.0             # tension ends under this
FEUD_LOW, FEUD_LOW_MONTHS = 15.0, 2                 # a feud ends after friction stays under this for two months
FEUD_CHEMISTRY = -6.0            # the team's chemistry when a feud goes public ...
FEUD_MONTH_CHEMISTRY = -2.0      # ... and each month it lasts
FEUD_MOOD = -4.0                 # both players' overall mood when it goes public
FEUD_TEAMMATES = -2.0            # every other teammate's confidence in the team when it goes public ...
FEUD_MONTH_TEAMMATES = -1.0      # ... and each month it lasts
FEUD_OVER_CHEMISTRY = 3.0        # chemistry recovers a little when it ends
SETTLE_DROP = 10.0               # your answers: settling their roles ...
BACK_DROP = 12.0                 # ... backing one of them
BACK_COST = -6.0                 # the other one's overall mood when you back one
BACK_LIFT = 2.0                  # ... and the backed one's
BROKEN_SETTLE = 15.0             # a broken promise that was meant to settle it adds this much back
EVENTS_KEPT = 1500
LIVE = ("tension", "feud", "showdown")

GROUPS = {"PG": {"guard"}, "SG": {"guard", "wing"}, "SF": {"wing"}, "PF": {"wing", "big"}, "C": {"big"}}

TENSION_LINE = "{a} and {b} aren't getting along."
FEUD_NEWS = "{a} and {b} are feuding in {place}."
GONE_LINE = "{a} wants {b} gone by {date}."
OVER_NEWS = "{a} and {b} have put their feud behind them."
LEFT_NEWS = "{gone}'s exit ends his feud with {stays}."
OPENING = {
    "minutes": "{b} is taking my minutes. Somebody needs to sort it out.",
    "shots": "{b} is taking my shots. We can't both have the ball.",
    "fit": "{b} and I don't work on the floor together. Look at the numbers.",
    "blame": "We lost that one because of {b}. Everybody saw it.",
}
SHOWDOWN_LINE = "It's him or me. Move {b} by {date}."
WORDS = {"tension": "Restless", "feud": "Unhappy", "showdown": "Unhappy"}   # the ladder's mood words (design section 10)
REASONS = {"tension": "not getting along with {b}", "feud": "feuding with {b}", "showdown": "wants {b} gone"}
ANSWERS = {
    "feud_minutes": {"label": "Settle their roles: promise him minutes", "kind": "promise", "promise": "minutes",
                     "says": "Your minutes are yours: at least {minutes} a game."},
    "feud_start": {"label": "Settle their roles: promise him a starting spot", "kind": "promise", "promise": "starter",
                   "says": "You're starting. That's settled."},
    "feud_back_him": {"label": "Back {a}", "kind": "stance", "says": "I'm with you on this one."},
    "feud_back_other": {"label": "Back {b}", "kind": "stance", "says": "{b} stays in his role. Make it work."},
    "feud_ride": {"label": "Let it ride", "kind": "stance", "says": "You two will have to work it out."},
}


# ---------------------------------------------------------------------------------------------------- helpers
def pair_key(a: str, b: str) -> str:
    a, b = sorted((str(a), str(b)))
    return f"{a}|{b}"


def _book(save: dict[str, Any]) -> dict[str, Any]:
    return store(save).setdefault("friction", {})


def _same_group(a: Mapping[str, Any], b: Mapping[str, Any]) -> bool:
    return bool(GROUPS.get(str(a.get("position") or "").upper(), set()) & GROUPS.get(str(b.get("position") or "").upper(), set()))


def _rate(save: Mapping[str, Any], wronged: str, other: str) -> float:
    rate = EGO_RATE[personality(wronged)["ego"]] * EGO_RATE[personality(other)["ego"]]
    if standing(expected_minutes(save, wronged)) == "bench":
        rate *= BENCH_RATE
    return rate


def _game_score(line: Mapping[str, Any]) -> float:
    g = lambda key: float(line.get(key) or 0.0)
    return (g("points") + 0.4 * g("fgm") - 0.7 * g("fga") - 0.4 * (g("fta") - g("ftm")) + 0.5 * g("rebounds")
            + 0.7 * g("assists") + g("steals") + 0.7 * g("blocks") - 0.4 * g("personal_fouls") - g("turnovers"))


# -------------------------------------------------------------------------------------------------- per game
def game_friction(save: dict[str, Any], result: Mapping[str, Any], day: str | None, playoff: bool = False) -> None:
    """Count one game: each player's minutes and shots for the month, poor-fit nights for pairs, and in a close
    playoff or play-in loss, blame. A few dictionary updates per player; no simulation."""
    lines = [line for line in result.get("player_lines") or [] if line.get("player_id") and float(line.get("minutes") or 0.0) > 0]
    if not lines:
        return
    day = str(day or result.get("game_date") or "")[:10]
    scores = {str(result.get("home_team_id")): int(result.get("home_score") or 0),
              str(result.get("away_team_id")): int(result.get("away_score") or 0)}
    by_team: dict[str, list[Mapping[str, Any]]] = {}
    for line in lines:
        by_team.setdefault(str(line.get("team_id")), []).append(line)
    if playoff:
        _blame(save, by_team, scores, day)
        return
    people = store(save)
    month = people.setdefault("friction_games", {}).setdefault(day[:7], {"players": {}, "teams": {}, "pairs": {}})
    for team_id, team_lines in by_team.items():
        opponent = next((points for tid, points in scores.items() if tid != team_id), 0)
        margin = scores.get(team_id, 0) - opponent
        team = month["teams"].setdefault(team_id, [0, 0.0, 0])    # games, shots, wins
        team[0] += 1
        team[1] += sum(float(line.get("fga") or 0.0) for line in team_lines)
        team[2] += 1 if margin > 0 else 0
        heavy = []
        for line in team_lines:
            pid, minutes = str(line["player_id"]), float(line.get("minutes") or 0.0)
            row = month["players"].setdefault(pid, [team_id, 0, 0.0, 0.0])   # team, games, minutes, shots
            if row[0] != team_id:
                row[:] = [team_id, 0, 0.0, 0.0]                        # moved mid-month: this team's games only
            row[1] += 1
            row[2] += minutes
            row[3] += float(line.get("fga") or 0.0)
            pm = line.get("plus_minus")
            if minutes >= FIT_MINUTES and pm is not None:
                heavy.append((pid, float(pm) - margin * minutes / 48.0 <= FIT_BAD))
        for (a, bad_a), (b, bad_b) in combinations(sorted(heavy), 2):
            pair = month["pairs"].setdefault(pair_key(a, b), [0, 0])
            pair[0] += 1
            pair[1] += 1 if (bad_a and bad_b) else 0


def _blame(save: dict[str, Any], by_team: Mapping[str, list[Mapping[str, Any]]], scores: Mapping[str, int], day: str) -> None:
    if len(scores) != 2:
        return
    (t1, s1), (t2, s2) = scores.items()
    if s1 == s2 or abs(s1 - s2) > BLAME_MARGIN:
        return
    loser = t1 if s1 < s2 else t2
    rotation = [line for line in by_team.get(loser, []) if float(line.get("minutes") or 0.0) >= FIT_MINUTES]
    if len(rotation) < 2:
        return
    ranked = sorted(rotation, key=lambda line: (_game_score(line), str(line["player_id"])))
    worst, best = ranked[0], ranked[-1]
    good, bad = _game_score(best), _game_score(worst)
    if good >= BLAME_GOOD and bad <= BLAME_BAD and good - bad >= BLAME_GAP:
        wronged, other = str(best["player_id"]), str(worst["player_id"])
        _add(save, loser, wronged, other, "blame", BLAME * _rate(save, wronged, other), day)


def _add(save: dict[str, Any], team_id: str, wronged: str, other: str, source: str, amount: float, day: str) -> dict[str, Any]:
    book = _book(save)
    key = pair_key(wronged, other)
    row = book.get(key)
    if row is None or row.get("team_id") != team_id:
        row = book[key] = {"a": wronged, "b": other, "team_id": team_id, "value": 0.0, "stage": "none", "since": day}
    if row.get("stage") == "none" or not row.get("source"):
        row["a"], row["b"] = wronged, other             # the one who feels wronged speaks first
    settled = row.get("settled")
    if settled and _promise_live(save, settled):
        amount *= SETTLED_RATE
    row["value"] = round(float(row.get("value") or 0.0) + amount, 2)
    row["added"] = round(float(row.get("added") or 0.0) + amount, 2)
    if amount >= float(row.get("source_amount") or 0.0) or not row.get("source"):
        row["source"], row["source_amount"] = source, round(amount, 2)
    return row


def _promise_live(save: Mapping[str, Any], promise_id: str) -> bool:
    return any(p.get("id") == promise_id and p.get("status") == "live"
               for p in ((save.get("contract_talks") or {}).get("promises") or []))


def _promise_status(save: Mapping[str, Any], promise_id: str) -> str | None:
    return next((p.get("status") for p in ((save.get("contract_talks") or {}).get("promises") or [])
                 if p.get("id") == promise_id), None)


# --------------------------------------------------------------------------------------------------- monthly
def _month_lines(month: Mapping[str, Any]) -> dict[str, dict[str, Any]]:
    teams = month.get("teams") or {}
    out = {}
    for pid, (team_id, games, minutes, shots) in (month.get("players") or {}).items():
        team = teams.get(team_id) or [0, 0.0, 0]
        if games < MIN_GAMES or not team[0] or not team[1]:
            continue
        out[pid] = {"team": team_id, "mpg": minutes / games, "share": (shots / games) / (team[1] / team[0]),
                    "full": games >= FULL_MONTH * team[0]}
    return out


def _from_month(canonical: Mapping[str, Any], save: dict[str, Any], label: str, month: Mapping[str, Any],
                previous: Mapping[str, Any], players: Mapping[str, Mapping[str, Any]]) -> dict[str, dict[str, Any]]:
    """Friction from one finished month of games, against the month before it."""
    now = _month_lines(month)
    day = f"{label}-28"
    by_team: dict[str, list[str]] = {}
    for pid, row in now.items():
        last = previous.get(pid)
        if last and last.get("team") == row["team"] and pid in players and row["full"] and last.get("full", True):
            by_team.setdefault(row["team"], []).append(pid)
    for team_id, ids in by_team.items():
        # A player who lost minutes (or shots) blames the one teammate who gained the most: one in his position group
        # for minutes, any high-usage teammate for shots.
        minutes_blame: dict[str, tuple[float, str]] = {}
        shots_blame: dict[str, tuple[float, str]] = {}
        for a, b in combinations(sorted(ids), 2):
            da = now[a]["mpg"] - previous[a]["mpg"]
            db = now[b]["mpg"] - previous[b]["mpg"]
            if _same_group(players[a], players[b]) and min(abs(da), abs(db)) >= MINUTES_SWING and da * db < 0:
                wronged, other = (a, b) if da < 0 else (b, a)
                swing = min(abs(da), abs(db))
                if swing > minutes_blame.get(wronged, (0.0, ""))[0]:
                    minutes_blame[wronged] = (swing, other)
            sa = now[a]["share"] - previous[a]["share"]
            sb = now[b]["share"] - previous[b]["share"]
            if (min(now[a]["share"], now[b]["share"], previous[a]["share"], previous[b]["share"]) >= SHOT_SHARE
                    and min(abs(sa), abs(sb)) >= SHOT_SWING and sa * sb < 0):
                wronged, other = (a, b) if sa < 0 else (b, a)
                swing = min(abs(sa), abs(sb))
                if swing > shots_blame.get(wronged, (0.0, ""))[0]:
                    shots_blame[wronged] = (swing, other)
        for wronged, (swing, other) in sorted(minutes_blame.items()):
            row = _add(save, team_id, wronged, other, "minutes",
                       min(MINUTES_CAP, MINUTES_PER * swing) * _rate(save, wronged, other), day)
            if row["a"] == wronged:
                row.setdefault("base", [round(previous[wronged]["mpg"], 1), round(previous[other]["mpg"], 1)])
        for wronged, (swing, other) in sorted(shots_blame.items()):
            _add(save, team_id, wronged, other, "shots", min(SHOTS_CAP, SHOTS_PER * swing) * _rate(save, wronged, other), day)
    # A demotion that lasts: pairs already rubbing over minutes keep building while it stays that way.
    for row in list(_book(save).values()):
        a, b = row["a"], row["b"]
        base = row.get("base")
        if not base or row.get("added") or a not in now or b not in now:
            continue
        if not (now[a]["full"] and now[b]["full"] and now[a]["team"] == now[b]["team"] == row["team_id"]):
            continue
        short = base[0] - now[a]["mpg"]
        if short >= LINGER_SHORT and now[b]["mpg"] - base[1] >= LINGER_GAIN:
            _add(save, row["team_id"], a, b, "minutes", min(LINGER_CAP, LINGER_PER * short) * _rate(save, a, b), day)
    for key, (shared, bad) in (month.get("pairs") or {}).items():
        if shared < FIT_MIN_SHARED or bad < FIT_MIN_BAD or bad < FIT_BAD_SHARE * shared:
            continue
        a, b = key.split("|")
        team_id = (now.get(a) or {}).get("team")
        if not team_id or team_id != (now.get(b) or {}).get("team"):
            continue
        # The bigger player blames the other.
        wronged, other = sorted((a, b), key=lambda pid: (-(expected_minutes(save, pid) or 0.0), pid))
        amount = min(FIT_CAP, FIT_PER * (bad - 2))
        _add(save, team_id, wronged, other, "fit", amount * _rate(save, wronged, other), day)
    return now


def monthly_friction(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> list[dict[str, Any]]:
    """The month's teammates check (first call in a new month): last month's friction, cooling, and steps. Returns
    the steps taken (also kept in the save's events for tuning)."""
    from .save import human_controlled_team_ids, phase_for_date
    people = store(save)
    month_label = str(day)[:7]
    if people.get("friction_month") == month_label:
        return []
    people["friction_month"] = month_label
    day = str(day)[:10]
    players = {str(p.get("id")): p for p in canonical.get("players", []) or []}
    book = _book(save)
    # Last month's games (and any older month not yet read), in order.
    games = people.get("friction_games") or {}
    previous = people.get("friction_last") or {}
    wins: dict[str, float] = {}
    steady: set[str] = set()
    for label in sorted(key for key in games if key < month_label):
        month = games.pop(label)
        now = _from_month(canonical, save, label, month, previous, players)
        steady = {pid for pid, row in now.items() if pid in previous and abs(row["mpg"] - previous[pid]["mpg"]) < ROLE_STEADY}
        wins = {tid: (team[2] / team[0]) for tid, team in (month.get("teams") or {}).items() if team[0]}
        previous = {**{pid: row for pid, row in previous.items() if pid not in now}, **now}
        previous = {pid: row for pid, row in previous.items() if pid in now or _current_team(canonical, save, pid) == row["team"]}
    people["friction_last"] = previous
    playoffs = phase_for_date(day) in {"playoffs", "play_in"}
    humans = set(human_controlled_team_ids(save))
    speak = players_speak_up(save)
    names = {pid: p.get("name") or "A player" for pid, p in players.items()}
    steps: list[dict[str, Any]] = []
    for key in sorted(book):
        row = book[key]
        a, b, team_id = row["a"], row["b"], row["team_id"]
        human = team_id in humans
        row["names"] = [names.get(a, "A player"), names.get(b, "a teammate")]
        here_a, here_b = _current_team(canonical, save, a) == team_id, _current_team(canonical, save, b) == team_id
        if not (here_a and here_b):
            if row.get("stage") in ("feud", "showdown"):
                gone, stays = (a, b) if not here_a else (b, a)
                steps.append(_step(row, "over", day, human, "left"))
                if human and speak:
                    _news(save, LEFT_NEWS.format(gone=names.get(gone, "He"), stays=names.get(stays, "his teammate")), day)
            book.pop(key)
            continue
        if playoffs:
            continue                              # no cooling or steps during the playoffs; the offseason check reads them
        added = float(row.get("added") or 0.0)
        value = float(row.get("value") or 0.0) - added
        value *= COOL
        if wins.get(team_id, 0.0) >= WIN_SHARE:
            value -= WIN_COOL
        if a in steady and b in steady:
            value -= ROLE_COOL
        settled = row.get("settled")
        if settled and _promise_status(save, settled) == "broken":
            value += BROKEN_SETTLE
            row.pop("settled", None)
        elif settled and not _promise_live(save, settled):
            row.pop("settled", None)
        row["value"] = round(max(0.0, value) + added, 2)
        row["added"] = 0.0                        # blame from the playoffs waits here until the offseason check
        steps.extend(_stage(canonical, save, row, day, human, speak, names, added))
        if row.get("stage") == "none" and row["value"] < 1.0:
            book.pop(key)
    events = people.setdefault("friction_events", [])
    events.extend(steps)
    del events[:-EVENTS_KEPT]
    return steps


def _step(row: Mapping[str, Any], to: str, day: str, human: bool, why: str = "") -> dict[str, Any]:
    return {"a": row["a"], "b": row["b"], "team_id": row["team_id"], "from": row.get("stage"), "to": to, "date": day,
            "user_team": human, "source": row.get("source"), "value": row.get("value"), **({"why": why} if why else {})}


def _stage(canonical: Mapping[str, Any], save: dict[str, Any], row: dict[str, Any], day: str, human: bool, speak: bool,
           names: Mapping[str, str], added: float) -> list[dict[str, Any]]:
    """One month's step for one pair: up one (a difficult player can skip to a feud), or down, with what follows."""
    from .save import add_news
    stage, value = row.get("stage") or "none", float(row["value"])
    a, b, team_id = row["a"], row["b"], row["team_id"]
    if human and not speak:
        if stage != "none":
            row.update(stage="none", since=day, low=0)
        return []
    na, nb = names.get(a, "A player"), names.get(b, "a teammate")
    place = _place(canonical, team_id)
    out = []
    if stage in ("feud", "showdown"):
        _locker_room(save, row, FEUD_MONTH_CHEMISTRY, FEUD_MONTH_TEAMMATES)
        row["low"] = int(row.get("low") or 0) + 1 if value < FEUD_LOW else 0
        if row["low"] >= FEUD_LOW_MONTHS:
            out.append(_step(row, "over", day, human, "cooled"))
            _chemistry(save, team_id, FEUD_OVER_CHEMISTRY)
            if human:
                add_news(save, "player_mood", OVER_NEWS.format(a=na, b=nb), date_value=day)
            row.update(stage="none", since=day, low=0, answered_stage=None, made_up=day)   # made_up: the "patched up" mark
            row.pop("gone_by", None)
            return out
        if stage == "showdown":
            if row.get("gone_by") and day > str(row["gone_by"]) and not row.get("asked_out"):
                _asks_out(canonical, save, row, a, b, day, human, names)
                out.append(_step(row, "showdown", day, human, "asks_out"))
            return out
        if value >= SHOWDOWN and _may_ask_out(save, a):
            out.append(_step(row, "showdown", day, human))
            row.update(stage="showdown", since=day, answered_stage=None)
            if standing(expected_minutes(save, a)) == "star" and (expected_minutes(save, b) or 0.0) < (expected_minutes(save, a) or 0.0):
                row["gone_by"] = _deadline_for(day)
                if human:
                    _inbox(save, a, "showdown", GONE_LINE.format(a=na, b=nb, date=_long_date(row["gone_by"])), day)
            else:
                _asks_out(canonical, save, row, a, b, day, human, names)
        return out
    if stage == "tension":
        if value < TENSION_EASES:
            out.append(_step(row, "none", day, human, "eased"))
            row.update(stage="none", since=day, answered_stage=None)
        elif value >= FEUD:
            out.append(_step(row, "feud", day, human))
            _go_public(save, row, day, human, na, nb, place)
        return out
    # No step yet.
    difficult = personality(a)["ego"] == "difficult"
    if difficult and added >= SKIP_ADD and value >= FEUD:
        out.append(_step(row, "feud", day, human, "skipped"))
        _go_public(save, row, day, human, na, nb, place)
    elif value >= TENSION:
        out.append(_step(row, "tension", day, human))
        row.update(stage="tension", since=day, answered_stage=None, low=0)
        if human:
            _inbox(save, a, "tension", TENSION_LINE.format(a=na, b=nb), day)
    return out


def _may_ask_out(save: Mapping[str, Any], pid: str) -> bool:
    """Lesser players usually know their place (the ladder's rule): a bench player stops at a feud unless difficult."""
    return standing(expected_minutes(save, pid)) != "bench" or personality(pid)["ego"] == "difficult"


def _go_public(save: dict[str, Any], row: dict[str, Any], day: str, human: bool, na: str, nb: str, place: str) -> None:
    from .save import add_news
    from .contract_talks import _bump_morale
    row.update(stage="feud", since=day, answered_stage=None, low=0)
    _chemistry(save, row["team_id"], FEUD_CHEMISTRY)
    _locker_room(save, row, 0.0, FEUD_TEAMMATES)
    for pid in (row["a"], row["b"]):
        _bump_morale(save, pid, overall=FEUD_MOOD)
    if human:
        add_news(save, "player_mood", FEUD_NEWS.format(a=na, b=nb, place=place), date_value=day)


def _chemistry(save: dict[str, Any], team_id: str, delta: float) -> None:
    if not delta:
        return
    morale = save.setdefault("team_morale", {}).setdefault(team_id, {"overall": 58.0, "chemistry": 58.0, "confidence": 56.0})
    morale["chemistry"] = round(min(100.0, max(0.0, float(morale.get("chemistry", 58.0)) + delta)), 2)


def _locker_room(save: dict[str, Any], row: Mapping[str, Any], chemistry: float, teammates: float) -> None:
    from .contract_talks import _bump_morale, _team_roster_ids
    _chemistry(save, row["team_id"], chemistry)
    if teammates:
        for mate in _team_roster_ids(save, None, row["team_id"]):
            if mate not in (row["a"], row["b"]):
                _bump_morale(save, mate, team_confidence=teammates)


def _asks_out(canonical: Mapping[str, Any], save: dict[str, Any], row: dict[str, Any], a: str, b: str, day: str,
              human: bool, names: Mapping[str, str]) -> None:
    """He asks out himself: slice 4's trade request, with a teammate as the reason (private first, with a date)."""
    from .player_people import REQUEST_PRIVATE, _inbox as ladder_inbox
    ladder = store(save).setdefault("ladder", {})
    person = ladder.get(a)
    if person is None or person.get("team_id") != row["team_id"]:
        person = ladder[a] = {"team_id": row["team_id"], "stage": "content", "months": 0, "since": day}
    row["asked_out"] = day
    if person.get("stage") == "wants_out":
        return
    before = person.get("stage") or "content"
    person.update(stage="wants_out", months=0, since=day, concern="teammate", voiced="teammate", teammate=b,
                  teammate_name=names.get(b),
                  name=names.get(a), public=False, deadline=_deadline_for(day), answered_stage=None)
    person.pop("waiting", None)
    move = {"player_id": a, "team_id": row["team_id"], "from": before, "to": "wants_out", "concern": "teammate",
            "public": False, "date": day, "kind": "teammate", "user_team": human}
    events = store(save).setdefault("events", [])
    events.append(move)
    if human:
        ladder_inbox(save, move, REQUEST_PRIVATE.format(name=names.get(a, "A player"),
                                                        date=_long_date(person["deadline"])), day)


def _inbox(save: dict[str, Any], pid: str, stage: str, headline: str, day: str) -> None:
    from .save import stable_id
    item = {"id": stable_id("inbox", "teammates", pid, stage, day), "date": day, "kind": "player_mood",
            "headline": headline, "status": "unread", "player_id": pid, "stage": stage, "concern": "teammate"}
    items = save.setdefault("inbox_items", [])
    if all(existing.get("id") != item["id"] for existing in items):
        items.append(item)


def _news(save: dict[str, Any], headline: str, day: str) -> None:
    from .save import add_news
    add_news(save, "player_mood", headline, date_value=day)


# ------------------------------------------------------------------------------------------------- reading
def live_feuds(save: Mapping[str, Any], team_ids: set[str] | None = None) -> list[dict[str, Any]]:
    rows = [row for row in ((save.get(STORE_KEY) or {}).get("friction") or {}).values() if row.get("stage") in LIVE]
    rows = [row for row in rows if team_ids is None or row.get("team_id") in team_ids]
    return [row for row in rows if _still_teammates(save, row)] if rows else rows


def _still_teammates(save: Mapping[str, Any], row: Mapping[str, Any]) -> bool:
    """Both players are still on the team the feud is about. A trade, release or retirement ends it at once for
    everything that reads it (UI notes Dec 9: Sarr still "not getting along with Anthony Davis" after Davis was traded);
    the monthly check then closes the row and writes the news. A player the save has never moved is still on his
    starting team, which is the feud's team."""
    gone = (set(save.get("free_agent_player_ids") or []) | set(save.get("retired_player_ids") or [])
            | set(save.get("league_exit_player_ids") or []))
    overrides = save.get("roster_overrides") or {}
    return all(pid not in gone and (pid not in overrides or (overrides[pid] or None) == row.get("team_id"))
               for pid in (row.get("a"), row.get("b")))


def feud_for(save: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    """His most serious live tension or feud (as either side), or None."""
    player_id = str(player_id)
    rows = [row for row in live_feuds(save) if player_id in (row.get("a"), row.get("b"))]
    if not rows:
        return None
    return max(rows, key=lambda row: (LIVE.index(row["stage"]), float(row.get("value") or 0.0)))


def feud_live(save: Mapping[str, Any], player_id: str) -> bool:
    """For the mood ladder: a player who asked out over a teammate calms only once that is over."""
    row = feud_for(save, player_id)
    return bool(row and row.get("stage") in ("feud", "showdown"))


def _human_feud(save: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    from .save import human_controlled_team_ids
    if not players_speak_up(save):
        return None
    row = feud_for(save, player_id)
    if not row or row.get("team_id") not in set(human_controlled_team_ids(dict(save))):
        return None
    return row


def _names(canonical: Mapping[str, Any], *ids: str) -> list[dict[str, Any]]:
    by_id = {str(p.get("id")): p for p in canonical.get("players", []) or []}
    return [by_id.get(str(pid)) or {"id": pid, "name": "A teammate"} for pid in ids]


def mood_for(save: Mapping[str, Any], player_id: str, names: Mapping[str, str] | None = None) -> dict[str, Any] | None:
    """The mood word a feud gives one of your players when he is otherwise content (screens)."""
    row = _human_feud(save, player_id)
    if not row:
        return None
    other = row["b"] if str(player_id) == row["a"] else row["a"]
    stored = row.get("names") or []
    other_name = ((names or {}).get(other) or (stored[1] if other == row["b"] and len(stored) > 1 else stored[0] if stored else "")
                  or _short(save, other))
    stage = row["stage"]
    reason = (REASONS[stage] if str(player_id) == row["a"] else REASONS["feud" if stage != "tension" else "tension"])
    return {"word": WORDS[stage], "stage": "restless" if stage == "tension" else "unhappy",
            "reason": reason.format(b=other_name), "teammate": other, "public": stage != "tension"}


TIE_REASONS = {"minutes": "over minutes", "shots": "over shots", "fit": "over how they play together", "blame": "after a lost game"}
TIE_BAD = {"tension": "Not getting along with {b} {why}", "feud": "Feuding with {b} {why}", "showdown": "Wants {b} gone {why}"}
TIE_GOOD = "Patched things up with {b} after a feud {why}"


def ties_for_team(canonical: Mapping[str, Any], save: Mapping[str, Any], team_id: str) -> dict[str, list[dict[str, Any]]]:
    """Icons for a human team's roster: player id -> [{"kind": "bad"|"good", "other_id", "other", "text"}].
    A live tension, feud or "him or me" is bad blood; a feud that cooled off on its own and has not flared again is
    "patched up"; friends (player_friends, PLAYER-FRIENDS) are good, unless the pair has bad blood now. Both players
    must still be on the team."""
    from .save import human_controlled_team_ids
    if not players_speak_up(save) or str(team_id) not in set(human_controlled_team_ids(dict(save))):
        return {}
    by_id = {str(p.get("id")): p for p in canonical.get("players", []) or []}
    out: dict[str, list[dict[str, Any]]] = {}
    for row in (((save.get(STORE_KEY) or {}).get("friction")) or {}).values():
        stage = row.get("stage")
        if row.get("team_id") != team_id or not (stage in LIVE or (stage == "none" and row.get("made_up"))):
            continue
        a, b = str(row["a"]), str(row["b"])
        if any(_current_team(canonical, save, pid) != team_id for pid in (a, b)):
            continue
        why = TIE_REASONS.get(row.get("source") or "", "")
        for me, other in ((a, b), (b, a)):
            name = str((by_id.get(other) or {}).get("name") or _short(save, other))
            bad = stage in LIVE
            text = (TIE_BAD[stage] if bad else TIE_GOOD).format(b=name, why=why).strip()
            out.setdefault(me, []).append({"kind": "bad" if bad else "good", "other_id": other, "other": name, "text": text})
    from .player_friends import ensure as ensure_friends, friends_of, history_words, is_close
    ensure_friends(canonical, save)
    gone = (set(save.get("free_agent_player_ids") or []) | set(save.get("retired_player_ids") or [])
            | set(save.get("league_exit_player_ids") or []))
    moved = save.get("roster_overrides") or {}
    roster = {pid for pid, p in by_id.items()
              if pid not in gone and (moved[pid] if pid in moved else p.get("team_id")) == team_id}
    for me in sorted(roster):
        for row in friends_of(save, me):
            other = row["id"]
            if other not in roster or any(t["other_id"] == other for t in out.get(me, [])):
                continue
            name = str(by_id[other].get("name") or _short(save, other))
            text = f"{'Close with' if is_close(row) else 'Friends with'} {name} ({history_words(row)})"
            out.setdefault(me, []).append({"kind": "good", "other_id": other, "other": name, "text": text})
    return out


def _short(save: Mapping[str, Any], pid: str) -> str:
    stats = (save.get("player_season_stats") or {}).get(str(pid)) or {}
    return str(stats.get("player_name") or "a teammate")


def waiting(save: Mapping[str, Any]) -> list[str]:
    """Your players who feel wronged in a tension or feud you have not answered at its step."""
    from .save import human_controlled_team_ids
    if not players_speak_up(save):
        return []
    humans = set(human_controlled_team_ids(dict(save)))
    return [row["a"] for row in sorted(live_feuds(save, humans), key=lambda r: (-LIVE.index(r["stage"]), r["a"]))
            if row.get("answered_stage") != row["stage"]]


def open_count(save: Mapping[str, Any]) -> int:
    from .save import human_controlled_team_ids
    if not players_speak_up(save):
        return 0
    return len(live_feuds(save, set(human_controlled_team_ids(dict(save)))))


# ---------------------------------------------------------------------------------------------- conversation
def room(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str) -> dict[str, Any] | None:
    """The conversation about a tension or feud, from the side of the one who feels wronged (either player's page
    opens it). None when he has none on your team."""
    row = _human_feud(save, player_id)
    if not row:
        return None
    a, b = _names(canonical, row["a"], row["b"])
    today = str((save.get("state") or {}).get("current_date") or "")[:10]
    stage = row["stage"]
    thread = list(row.get("thread") or [])
    if not thread or thread[-1].get("stage") != stage:
        if stage == "showdown" and row.get("gone_by"):
            text = SHOWDOWN_LINE.format(b=b.get("name"), date=_long_date(str(row["gone_by"])))
        else:
            text = OPENING.get(row.get("source") or "fit", OPENING["fit"]).format(b=b.get("name"))
        thread.append({"who": "him", "text": text, "date": row.get("since"), "stage": stage})
    mood = mood_for(save, row["a"], {row["b"]: b.get("name")}) or {}
    out = {"status": "ok", "player_id": row["a"], "name": a.get("name"), "headshot_url": a.get("headshot_url"),
           "mood": mood, "stage": mood.get("stage", "restless"), "concern": "teammate", "thread": thread,
           "teammate": {"id": row["b"], "name": b.get("name"), "headshot_url": b.get("headshot_url")},
           "feud": stage, "promises": [], "options": [],
           "trade_targets": [{"id": row["b"], "label": f"Trade {_first(b)}"}, {"id": row["a"], "label": f"Trade {_first(a)}"}]}
    from .player_talks import _promise_text, live_promises
    out["promises"] = [_promise_text(p) for p in live_promises(save, row["a"])]
    out["answered"] = row.get("answered_stage") == stage
    if out["answered"]:
        return out
    from .player_talks import _concern_options
    promises = {o["key"]: o for o in _concern_options(canonical, save, row["a"], "role", today)}
    for key, spec in ANSWERS.items():
        option = {"key": key, "label": spec["label"].format(a=_first(a), b=_first(b)), "kind": spec["kind"]}
        if key == "feud_minutes":
            source = promises.get("promise_minutes") or {}
            option.update({k: v for k, v in source.items() if k in ("minutes", "disabled")})
        elif key == "feud_start":
            source = promises.get("promise_start") or {}
            if source.get("disabled"):
                option["disabled"] = source["disabled"]
        out["options"].append(option)
    return out


SUFFIXES = {"jr", "jr.", "sr", "sr.", "ii", "iii", "iv", "v"}


def _first(player: Mapping[str, Any]) -> str:
    """His surname for a button: "Hardaway" for Tim Hardaway Jr."""
    parts = [part for part in str(player.get("name") or "him").split(" ") if part]
    while len(parts) > 1 and parts[-1].lower() in SUFFIXES:
        parts.pop()
    return parts[-1] if parts else "him"


def answer(canonical: Mapping[str, Any], save: dict[str, Any], player_id: str, key: str,
           minutes: int | None = None) -> dict[str, Any]:
    """Apply your answer to a tension or feud; returns the room afterwards."""
    from .contract_talks import _bump_morale
    from .player_talks import _make_promise
    current = room(canonical, save, player_id)
    if not current or current.get("answered"):
        raise ValueError("There is nothing between them waiting for an answer.")
    option = next((o for o in current["options"] if o["key"] == key), None)
    if option is None:
        raise ValueError("That answer is not on offer.")
    if option.get("disabled"):
        raise ValueError(option["disabled"])
    row = _human_feud(save, player_id)
    a, b = row["a"], row["b"]
    today = str((save.get("state") or {}).get("current_date") or "")[:10]
    spec = ANSWERS[key]
    names = _names(canonical, a, b)
    says = spec["says"]
    if spec["kind"] == "promise":
        promise = _make_promise(save, names[0], row["team_id"], spec["promise"], today, minutes, option)
        row["settled"] = promise["id"]
        row["value"] = round(max(0.0, float(row["value"]) - SETTLE_DROP), 2)
        ladder = store(save).setdefault("ladder", {}).get(a)
        if ladder is not None and (ladder.get("stage") or "content") == "content":
            ladder.setdefault("concern", "role")      # a broken promise lands on his role (player_talks._settle)
        says = says.format(minutes=promise.get("minutes"))
    elif key in ("feud_back_him", "feud_back_other"):
        backed, other = (a, b) if key == "feud_back_him" else (b, a)
        _bump_morale(save, other, overall=BACK_COST)
        _bump_morale(save, backed, overall=BACK_LIFT)
        row["backed"] = backed
        row["value"] = round(max(0.0, float(row["value"]) - BACK_DROP), 2)
        says = says.format(b=names[1].get("name"))
    row["answered_stage"] = row["stage"]
    thread = row.setdefault("thread", [])
    if not thread or thread[-1].get("stage") != row["stage"]:
        thread.append(current["thread"][-1])
    thread.append({"who": "you", "text": says, "date": today, "stage": row["stage"], "answer": key})
    for item in save.get("inbox_items") or []:
        if item.get("kind") == "player_mood" and item.get("concern") == "teammate" and str(item.get("player_id")) == a:
            item["status"] = "read"
    result = room(canonical, save, a) or {"status": "content", "player_id": a}
    result["answer"] = key
    return result


def settle_from_request(save: dict[str, Any], player_id: str, promise_id: str) -> None:
    """A promise made to talk down a player who asked out over a teammate also settles that feud a little."""
    row = feud_for(save, player_id)
    if row and row.get("a") == str(player_id):
        row["settled"] = promise_id
        row["value"] = round(max(0.0, float(row["value"]) - SETTLE_DROP), 2)
