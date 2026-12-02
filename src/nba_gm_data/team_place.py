"""Players as people, slice 6: each team's name as a place to play (design section 6,
docs/agents/tasks/players-as-people-design.md).

One number per team, all 30, 5 to 95 with 50 neutral, shown as a word ("Players' choice", "Good", "Neutral", "Wary",
"Avoided"). It belongs to the team, not to its general manager (design section 9: a culture outlasts one general
manager; the general manager's own standing is reputation.py, and agencies remember *him*, job_market.py). Three parts:

- **Winning:** the last three seasons' wins (a new save reads the real 2025-26 records), a little for every win above or
  below an average team.
- **Development:** whether the team's young players (24 or younger) grew more than the league's did over the last year.
- **How it treats players** (conduct), built from what happens and fading by a quarter each summer:
  promises kept and broken (contract talks' and the player conversations', sized by the promise and the player's
  level), stars and starters asking out in public, players re-signing or extending (and signing happy in talks), and
  trading a player within about six months of giving him a new deal.

It is worked out once a month (first call in a new month) from records the save already keeps, so it costs nothing per
game. What reads it:

- **free agents' interest** (play.free_agency_offer_context_score): replaces most of the old random "market" number
  for each team, up to about 6 points of the team score at the extremes (about 5% of his asking salary);
- **contract talks' starting patience** for every player talking to the team (contract_talks.new_record);
- **AI teams keeping their own free agents** (save.should_ai_retain_expiring_player): a few points of chance;
- **agencies:** a team with a bad name (Wary or Avoided) starts every agency relationship it has not built yet a step
  lower (contract_talks.relationship_level).

Nothing here touches ratings or how anyone plays.
"""
from __future__ import annotations

from datetime import date as _date
from typing import Any, Mapping

KEY = "place"
NEUTRAL = 50.0
FLOOR, CEILING = 5.0, 95.0
WORDS = ((70.0, "Players' choice"), (58.0, "Good"), (42.0, "Neutral"), (30.0, "Wary"), (-1.0, "Avoided"))
BAD_NAME = 42.0                    # under this ("Wary", "Avoided") new agency relationships start a step lower

WIN_POINTS = 0.3                   # per win per 82 above or below 41, averaged over the last three seasons
WIN_SEASONS = 3
WIN_CAP = 10.0
DEV_POINTS = 0.6                   # per overall point his young players grew beyond the league's average growth
DEV_CAP = 3.0
YOUNG_AGE = 24.0
CONDUCT_FADE = 0.75                # conduct keeps this share each summer
CONDUCT_CAP = 30.0
LOG_KEPT = 40

STANDING_SIZE = {"star": 1.5, "rotation": 1.0, "bench": 0.4}
PROMISE_KEPT = {"minutes": 1.0, "starter": 1.0, "talks_by": 0.6, "help": 1.2, "coach_review": 0.6, "trade_by": 0.8,
                "no_trade": 1.5}
PROMISE_BROKEN = {"minutes": 2.0, "starter": 2.0, "talks_by": 1.5, "help": 2.5, "coach_review": 1.5, "trade_by": 2.5,
                  "no_trade": 4.0}
ASKED_OUT = {"star": 3.0, "rotation": 1.5, "bench": 0.5}     # a public trade request
RE_SIGNED = {"star": 1.2, "rotation": 0.5}                   # a new deal with the same team (extension or re-signing)
HAPPY_SIGNING = 0.8                                          # contract talks ended happy (times his level)
QUICK_TRADE = {"star": 3.0, "rotation": 1.5}                 # traded within QUICK_TRADE_DAYS of a new deal
QUICK_TRADE_DAYS = 200
TRADES_KEPT = 300

FA_POINTS_AT_EXTREME = 6.5        # free-agent team score at 5 or 95 (about 5% of his asking salary)
PATIENCE_PER_POINT = 0.15         # contract talks' starting patience per point from neutral
RETAIN_AT_EXTREME = 0.06          # an AI team keeping its own free agent: chance at the extremes

WORD_NEWS = "Players around the league see {place} as {words}."
WORD_PHRASES = {"Players' choice": "a place they want to play", "Good": "a good place to play",
                "Neutral": "an ordinary place to play", "Wary": "a place to be wary of", "Avoided": "a place to avoid"}


# ------------------------------------------------------------------------------------------------------ reading
def _book(save: Mapping[str, Any]) -> dict[str, Any]:
    return ((save.get("player_people") or {}).get(KEY) or {}) if isinstance(save, Mapping) else {}


def value(save: Mapping[str, Any], team_id: str | None) -> float:
    """The team's name as a place to play, 5-95 (50 when the save has none yet)."""
    row = (_book(save).get("teams") or {}).get(str(team_id or ""))
    return float(row.get("value", NEUTRAL)) if row else NEUTRAL


def word(score: float) -> str:
    for cut, label in WORDS:
        if score >= cut:
            return label
    return WORDS[-1][1]


def fa_points(save: Mapping[str, Any], team_id: str | None) -> float:
    """Points on the free-agent team score (play.free_agency_offer_context_score)."""
    return round((value(save, team_id) - NEUTRAL) / (CEILING - NEUTRAL) * FA_POINTS_AT_EXTREME, 2)


def patience_points(save: Mapping[str, Any], team_id: str | None) -> float:
    return round((value(save, team_id) - NEUTRAL) * PATIENCE_PER_POINT, 2)


def retain_share(save: Mapping[str, Any], team_id: str | None) -> float:
    return (value(save, team_id) - NEUTRAL) / (CEILING - NEUTRAL) * RETAIN_AT_EXTREME


def bad_name(save: Mapping[str, Any], team_id: str | None) -> bool:
    row = (_book(save).get("teams") or {}).get(str(team_id or ""))
    return bool(row) and float(row.get("value", NEUTRAL)) < BAD_NAME


def summary(save: Mapping[str, Any], team_id: str | None) -> dict[str, Any] | None:
    """What the screens show: the word, the number and the three parts, and the latest things that moved it."""
    row = (_book(save).get("teams") or {}).get(str(team_id or ""))
    if not row:
        return None
    score = float(row.get("value", NEUTRAL))
    return {"word": word(score), "value": round(score), "winning": round(float(row.get("winning") or 0.0), 1),
            "development": round(float(row.get("development") or 0.0), 1),
            "conduct": round(float(row.get("conduct") or 0.0), 1),
            "recent": [{"date": e.get("date"), "why": e.get("why"), "delta": e.get("delta")}
                       for e in list(row.get("log") or [])[-4:]][::-1]}


# ------------------------------------------------------------------------------------------------------ moving it
def _team_row(book: dict[str, Any], team_id: str) -> dict[str, Any]:
    return book.setdefault("teams", {}).setdefault(team_id, {"value": NEUTRAL, "winning": 0.0, "development": 0.0,
                                                             "conduct": 0.0, "wins": [], "log": []})


def _recompute(row: dict[str, Any]) -> None:
    total = NEUTRAL + float(row.get("winning") or 0.0) + float(row.get("development") or 0.0) + float(row.get("conduct") or 0.0)
    row["value"] = round(min(CEILING, max(FLOOR, total)), 2)


def note(book: dict[str, Any], team_id: str | None, delta: float, why: str, day: str) -> None:
    """One thing a team did that players notice (conduct)."""
    if not team_id or not delta:
        return
    row = _team_row(book, str(team_id))
    row["conduct"] = round(min(CONDUCT_CAP, max(-CONDUCT_CAP, float(row.get("conduct") or 0.0) + float(delta))), 2)
    row.setdefault("log", []).append({"date": str(day)[:10], "delta": round(float(delta), 2), "why": why})
    del row["log"][:-LOG_KEPT]
    _recompute(row)


def _standing(save: Mapping[str, Any], player_id: str) -> str:
    from .player_people import expected_minutes, standing
    return standing(expected_minutes(save, player_id))


def _expected(save: Mapping[str, Any], player_id: str) -> float:
    from .player_people import expected_minutes
    return float(expected_minutes(save, player_id) or 0.0)


def _days(a: str, b: str) -> int:
    try:
        return (_date.fromisoformat(str(b)[:10]) - _date.fromisoformat(str(a)[:10])).days
    except ValueError:
        return 9999


def _promises(book: dict[str, Any], save: dict[str, Any], names: Mapping[str, str], day: str) -> None:
    """Kept and broken promises not counted yet: the conversations' ledger, and contract talks' own promises (the
    conversations' minutes promises are in the ledger already)."""
    people = save.get("player_people") or {}
    for entry in people.get("promise_ledger") or []:
        if entry.get("placed"):
            continue
        entry["placed"] = True
        _promise_note(book, save, names, entry.get("team_id"), str(entry.get("player_id")), entry.get("kind"),
                      entry.get("result") == "kept", str(entry.get("date") or day))
    for promise in ((save.get("contract_talks") or {}).get("promises") or []):
        if promise.get("source") == "player_talk" or promise.get("placed") or promise.get("status") not in {"kept", "broken"}:
            continue
        promise["placed"] = True
        _promise_note(book, save, names, promise.get("team_id"), str(promise.get("player_id")), promise.get("kind"),
                      promise.get("status") == "kept", str(promise.get("broken") or promise.get("kept") or day))


def _promise_note(book: dict[str, Any], save: Mapping[str, Any], names: Mapping[str, str], team_id: Any, pid: str,
                  kind: Any, kept: bool, day: str) -> None:
    size = STANDING_SIZE[_standing(save, pid)]
    table = PROMISE_KEPT if kept else PROMISE_BROKEN
    delta = table.get(str(kind), 1.0) * size * (1.0 if kept else -1.0)
    name = names.get(pid, "a player")
    note(book, team_id, delta, f"kept a promise to {name}" if kept else f"broke a promise to {name}", day)


def _asked_out(book: dict[str, Any], save: dict[str, Any], names: Mapping[str, str], day: str) -> None:
    """Public trade requests on the mood ladder (every team: the ladder runs league-wide)."""
    for event in ((save.get("player_people") or {}).get("events") or []):
        if event.get("placed"):
            continue
        event["placed"] = True
        public_request = event.get("to") == "wants_out" and event.get("public") and event.get("kind") in {"up", "skipped", "request_public", "ai_public"}
        if not public_request:
            continue
        pid = str(event.get("player_id"))
        rank = _standing(save, pid)
        note(book, event.get("team_id"), -ASKED_OUT[rank], f"{names.get(pid, 'a player')} asked out", str(event.get("date") or day))


def _happy_signings(book: dict[str, Any], save: dict[str, Any], day: str) -> None:
    for record in ((save.get("contract_talks") or {}).get("talks") or {}).values():
        if record.get("status") != "signed" or record.get("placed"):
            continue
        record["placed"] = True
        if record.get("ending") != "happy":
            continue
        pid = str(record.get("player_id"))
        note(book, record.get("team_id"), HAPPY_SIGNING * STANDING_SIZE[_standing(save, pid)],
             f"{record.get('player_name') or 'a player'} signed happy", day)


def _deals(book: dict[str, Any], canonical: Mapping[str, Any], save: dict[str, Any], names: Mapping[str, str], day: str) -> None:
    """Re-signings and extensions with the same team, and trades soon after a new deal, read from each player's team and
    contract compared with last month's."""
    from .player_people import _contract_mark, _current_team
    deals = book.setdefault("deals", {})
    seen = set()
    for player in canonical.get("players", []) or []:
        pid = str(player.get("id"))
        if pid in seen:
            continue
        seen.add(pid)
        team_id = _current_team(canonical, save, pid)
        before = deals.get(pid)
        if team_id is None:
            deals.pop(pid, None)
            continue
        mark = _contract_mark(save, pid)
        if before is None:
            deals[pid] = {"team": team_id, "mark": mark}
            continue
        rank = _standing(save, pid)
        if before.get("team") == team_id:
            if mark and mark != before.get("mark"):
                if rank in RE_SIGNED:
                    note(book, team_id, RE_SIGNED[rank], f"{names.get(pid, 'a player')} signed a new deal", day)
                deals[pid] = {"team": team_id, "mark": mark, "deal_on": day}
            continue
        # A new team. The same contract means he was traded (or claimed); a new one means he signed elsewhere.
        if mark == before.get("mark") and before.get("team"):
            # A trade: the record league_moods reads for a team that keeps selling.
            trades = book.setdefault("trades", [])
            trades.append({"date": day, "player_id": pid, "from": before.get("team"), "to": team_id,
                           "expected": _expected(save, pid)})
            del trades[:-TRADES_KEPT]
        if mark == before.get("mark") and before.get("deal_on") and _days(before["deal_on"], day) <= QUICK_TRADE_DAYS \
                and rank in QUICK_TRADE:
            note(book, before.get("team"), -QUICK_TRADE[rank], f"traded {names.get(pid, 'a player')} soon after a new deal", day)
        deals[pid] = {"team": team_id, "mark": mark}


def _young_overalls(canonical: Mapping[str, Any], save: Mapping[str, Any]) -> dict[str, list]:
    from .player_people import _current_team
    from .save import player_attribute_summary
    out = {}
    for player in canonical.get("players", []) or []:
        age = float(player.get("display_age", player.get("age")) or 30.0)
        if age > YOUNG_AGE:
            continue
        pid = str(player.get("id"))
        team_id = _current_team(canonical, save, pid)
        if team_id:
            out[pid] = [team_id, float(player_attribute_summary(dict(canonical), pid).get("overall") or 0.0)]
    return out


def _yearly(book: dict[str, Any], canonical: Mapping[str, Any], save: dict[str, Any], season: str, first: bool) -> None:
    """Once a season (when the save's season changes, and when a save first has a name): winning, development, and
    conduct fading."""
    from .save import previous_season_wins
    try:
        wins = previous_season_wins(dict(canonical), save, season)
    except Exception:   # a thin test league
        wins = {}
    team_ids = [str(t.get("id")) for t in canonical.get("teams", []) or [] if t.get("id")]
    young_now = _young_overalls(canonical, save)
    young_before = book.get("young") or {}
    gains: dict[str, list[float]] = {}
    for pid, (team_id, overall) in young_before.items():
        now = young_now.get(pid)
        if now and now[0] == team_id:
            gains.setdefault(team_id, []).append(now[1] - float(overall))
    everyone = [g for rows in gains.values() for g in rows]
    league = sum(everyone) / len(everyone) if everyone else 0.0
    for team_id in team_ids:
        row = _team_row(book, team_id)
        if team_id in wins:
            row["wins"] = (list(row.get("wins") or []) + [round(float(wins[team_id]), 1)])[-WIN_SEASONS:]
        seasons = row.get("wins") or []
        if seasons:
            average = sum(seasons) / len(seasons)
            row["winning"] = round(max(-WIN_CAP, min(WIN_CAP, WIN_POINTS * (average - 41.0))), 2)
        mine = gains.get(team_id) or []
        if len(mine) >= 2:
            dev = max(-DEV_CAP, min(DEV_CAP, DEV_POINTS * (sum(mine) / len(mine) - league)))
            row["development"] = round(0.5 * float(row.get("development") or 0.0) + 0.5 * dev, 2)
        if not first:
            row["conduct"] = round(float(row.get("conduct") or 0.0) * CONDUCT_FADE, 2)
        _recompute(row)
    book["young"] = young_now
    book["season"] = season


def monthly_place(canonical: Mapping[str, Any], save: dict[str, Any], day: str) -> bool:
    """The month's update (first call in a new month): the season's step when the season has changed, then every new
    kept or broken promise, public trade request, re-signing and quick trade. True when it ran."""
    from .player_people import store
    people = store(save)
    book = people.setdefault(KEY, {})
    day = str(day)[:10]
    month = day[:7]
    if book.get("month") == month:
        return False
    book["month"] = month
    user_team = (save.get("meta") or {}).get("user_team_id")
    before = word(value(save, user_team)) if user_team and (book.get("teams") or {}).get(user_team) else None
    season = str((save.get("meta") or {}).get("season") or "")
    if book.get("season") != season:
        _yearly(book, canonical, save, season, first=not book.get("teams"))
    names = {str(p.get("id")): p.get("name") or "a player" for p in canonical.get("players", []) or []}
    _promises(book, save, names, day)
    _asked_out(book, save, names, day)
    _happy_signings(book, save, day)
    _deals(book, canonical, save, names, day)
    if before is not None and user_team:
        after = word(value(save, user_team))
        if after != before:
            from .player_people import _place
            from .save import add_news
            add_news(save, "team_place", WORD_NEWS.format(place=_place(canonical, user_team), words=WORD_PHRASES[after]),
                     date_value=day)
    return True
