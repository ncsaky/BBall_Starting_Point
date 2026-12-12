"""In-season honors, as the NBA gives them: Player of the Week (every Monday), Player of the Month and Rookie of the
Month (October/November together, December, January, February, March/April), one of each per conference.

News and display only. Winners are read from the box scores the games already stored, with no random draw, so no
random stream moves and no result changes. They are kept in ``save["period_honors"]``, apart from
``save["league_awards"]`` (the end-of-season vote treats any award there for a season as the vote already held).

A Player of the Week or Month is the best MVP score over the span (``dashboard_metrics.mvp_base_score``: Game Score
per game, credit for winning, games played), with the team's record read over the games he played, taken from those
whose record was not a losing one when there is such a player. The weekly voters spread their award around, as the
MVP's do (``dashboard_metrics.mvp_fatigue``): a player who has won it this season must clearly beat the next one. The rookie is picked on his numbers, as the season's
Rookie of the Year is (no team credit). The All-Star week, with hardly any games, has no winner. The same pass fills in last season's
honors for a save that was played before this existed (its box scores are still in the history).
"""

from __future__ import annotations

import logging
from copy import deepcopy
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from .dashboard_metrics import game_score_per_game, mvp_base_score

LOG = logging.getLogger(__name__)

KEY = "period_honors"
KINDS = ("POTW", "POTM", "ROTM")
LABELS = {"POTW": "Player of the Week", "POTM": "Player of the Month", "ROTM": "Rookie of the Month"}
CONFERENCES = ("East", "West")
# Month awards: (first month, last month, the name). October's few games go with November, April's with March.
MONTHS = ((10, 11, "October/November"), (12, 12, "December"), (1, 1, "January"), (2, 2, "February"),
          (3, 4, "March/April"))
# A week needs most of its games (at least two); a month needs most of the month's.
WEEK_MIN_GAMES = 2
# A week in which teams played fewer games than this on average (the All-Star break) gives no weekly award.
WEEK_MIN_TEAM_GAMES = 1.5
MONTH_GAMES_SHARE = 0.6
# Weekly voter fatigue, in points of the MVP score: per Player of the Week already won this season, and more for last
# week's winner. No real count is in the repo; judged from recent seasons, whose leader usually takes 4 to 6 and rarely
# 7. On the user's 2027-28 box scores this takes the leader from 10 to 6 (none: 10; 1 and 2: 7; 1.5 and 3: 6).
POTW_REPEAT_PER_WIN = 1.5
POTW_BACK_TO_BACK = 3.0
# A winner is news only if his span closed this recently (older ones are history being filled in).
NEWS_DAYS = 8
STATS = ("points", "rebounds", "assists", "steals", "blocks", "turnovers", "fgm", "fga", "ftm", "fta", "fg3m", "minutes")


def season_label(start_year: int) -> str:
    return f"{start_year}-{(start_year + 1) % 100:02d}"


def periods(start_year: int) -> list[dict[str, Any]]:
    """Every honor period of the season that starts in ``start_year``: Monday-to-Sunday weeks, then the months."""
    out: list[dict[str, Any]] = []
    season = season_label(start_year)
    day = date(start_year, 10, 1)
    day -= timedelta(days=day.weekday())
    while day <= date(start_year + 1, 4, 30):
        out.append({"id": f"week:{day.isoformat()}", "type": "week", "season": season, "start": day.isoformat(),
                    "end": (day + timedelta(days=6)).isoformat(), "name": ""})
        day += timedelta(days=7)
    for first, last, name in MONTHS:
        first_year = start_year if first >= 7 else start_year + 1
        last_year = start_year if last >= 7 else start_year + 1
        after = date(last_year + (last == 12), last % 12 + 1, 1)
        start = date(first_year, first, 1)
        out.append({"id": f"month:{start.isoformat()}", "type": "month", "season": season, "start": start.isoformat(),
                    "end": (after - timedelta(days=1)).isoformat(), "name": name})
    return out


def _after(day: str, days: int = 1) -> str:
    return (date.fromisoformat(day) + timedelta(days=days)).isoformat()


def periods_of(seasons: set[str]) -> list[dict[str, Any]]:
    return [period for season in sorted(seasons) for period in periods(int(season[:4]))]


def due_periods(save: dict[str, Any]) -> list[dict[str, Any]]:
    """Periods that have closed and are not decided yet: this season's, and last season's for the fill-in."""
    from .save import phase_for_date

    today = str((save.get("state") or {}).get("current_date") or "")[:10]
    current = str((save.get("meta") or {}).get("season") or "")
    if len(today) != 10 or len(current) != 7:
        return []
    done = set((save.get(KEY) or {}).get("done") or [])
    start_year = int(current[:4])
    years = [start_year]
    if any(str(row.get("season")) == season_label(start_year - 1) for row in save.get("season_history") or []):
        years.insert(0, start_year - 1)
    # Past the regular season (play-in onward, or the summer), every period that started has all its games.
    over = phase_for_date(today) not in {"preseason", "regular_season"}
    out = []
    for year in years:
        for period in periods(year):
            if period["id"] in done:
                continue
            past_season = year < start_year or (over and today > f"{year + 1}-04-01")
            if today > period["end"] or (past_season and today >= period["start"]):
                out.append(period)
    return out


def _regular_game(game_id: str) -> bool:
    return bool(game_id) and not game_id.startswith("playoff_game_") and "play_in" not in game_id and "play-in" not in game_id


def _box_lines(save: dict[str, Any], save_path: str | Path | None, since: str) -> list[dict[str, Any]]:
    """Regular-season box score lines from ``since`` on: the history's rows plus the ones not written there yet."""
    rows: dict[str, dict[str, Any]] = {}
    if save_path and save.get("history_store"):
        from .history_store import load_history_records

        for row in load_history_records(save_path, save, "player_game_logs", event_date_from=since):
            rows[str(row.get("id"))] = row
    for row in save.get("player_game_logs") or []:
        if str(row.get("date") or "") >= since:
            rows[str(row.get("id"))] = row
    return [row for row in rows.values() if _regular_game(str(row.get("game_id") or ""))]


def _game_winners(save: dict[str, Any], lines: list[dict[str, Any]]) -> dict[str, str]:
    """{game_id: winning team_id}, from the team game logs and stored scores, else from the box's own points."""
    points: dict[str, dict[str, float]] = {}
    for row in lines:
        game = points.setdefault(str(row["game_id"]), {})
        team = str(row.get("team_id") or "")
        game[team] = game.get(team, 0.0) + float(row.get("points") or 0)
    winners = {game_id: max(sorted(teams), key=teams.get) for game_id, teams in points.items() if teams}
    for row in save.get("game_result_summaries") or []:
        game_id = str(row.get("game_id") or "")
        if game_id in winners:
            home = float(row.get("home_score") or 0) > float(row.get("away_score") or 0)
            winners[game_id] = str(row.get("home_team_id") if home else row.get("away_team_id"))
    for row in save.get("team_game_logs") or []:
        if row.get("result") == "W" and str(row.get("game_id") or "") in winners:
            winners[str(row["game_id"])] = str(row.get("team_id"))
    return winners


def _span_totals(lines: list[dict[str, Any]], winners: dict[str, str]) -> dict[str, dict[str, Any]]:
    """Each player's totals over the lines: games, wins and the box-score fields; his team is his latest one."""
    out: dict[str, dict[str, Any]] = {}
    for row in sorted(lines, key=lambda item: (str(item.get("date")), str(item.get("game_id")))):
        if float(row.get("minutes") or 0) <= 0:
            continue
        player_id = str(row.get("player_id") or "")
        entry = out.setdefault(player_id, {"player_id": player_id, "games": 0, "wins": 0, **{key: 0.0 for key in STATS}})
        entry["games"] += 1
        entry["wins"] += int(winners.get(str(row["game_id"])) == str(row.get("team_id")))
        for key in STATS:
            entry[key] += float(row.get(key) or 0)
        entry.update(player_name=row.get("player_name"), team_id=row.get("team_id"), team_abbrev=row.get("team_abbrev"))
    return out


def _rookie_score(row: dict[str, Any]) -> float:
    """The Rookie of the Year score (``save.rookie_base_score``) without the rating: what he did in the span."""
    games = row["games"]
    return (row["points"] * 1.18 + row["assists"] * 0.92 + row["rebounds"] * 0.72 + row["minutes"] * 0.18) / games


def weekly_fatigue(past: list[dict[str, Any]], season: str, conference: str) -> dict[str, float]:
    """{player_id: points the voters take off} from the season's Players of the Week decided before now."""
    weekly = [row for row in past if row.get("kind") == "POTW" and row.get("season") == season]
    out: dict[str, float] = {}
    for row in weekly:
        out[row["player_id"]] = out.get(row["player_id"], 0.0) + POTW_REPEAT_PER_WIN
    latest = max((row for row in weekly if row.get("conference") == conference), key=lambda row: row["start"], default=None)
    if latest:
        out[latest["player_id"]] += POTW_BACK_TO_BACK
    return out


def pick_winners(period: dict[str, Any], totals: dict[str, dict[str, Any]], conferences: dict[str, str],
                 rookies: set[str], past: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """The period's winners, one per conference per award. ``past``: the honors decided before this period."""
    most = max((row["games"] for row in totals.values()), default=0)
    if period["type"] == "week":
        floor = max(WEEK_MIN_GAMES, most - 1)
        races = (("POTW", None),)
    else:
        floor = max(WEEK_MIN_GAMES, round(most * MONTH_GAMES_SHARE))
        races = (("POTM", None), ("ROTM", rookies))
    def order(score):
        return sorted((row for row in totals.values() if row["games"] >= floor),
                      key=lambda row: (-score(row), -row["points"] / row["games"], row["player_id"]))

    # The players' awards go to a winner when there is one; the rookie's is read on his numbers alone.
    by_player = sorted(order(lambda row: mvp_base_score(row, row["wins"] / row["games"])),
                       key=lambda row: row["wins"] * 2 < row["games"])
    by_rookie = order(_rookie_score)
    out = []
    for kind, pool in races:
        for conference in CONFERENCES:
            ranked = by_player if pool is None else by_rookie
            if kind == "POTW":
                tired = weekly_fatigue(past or [], period["season"], conference)
                ranked = order(lambda row: mvp_base_score(row, row["wins"] / row["games"]) - tired.get(row["player_id"], 0.0))
                ranked.sort(key=lambda row: row["wins"] * 2 < row["games"])
            row = next((row for row in ranked if conferences.get(str(row.get("team_id"))) == conference
                        and (pool is None or row["player_id"] in pool)), None)
            if row is None:
                continue
            games = row["games"]
            out.append({
                "id": f"{kind}:{period['start']}:{conference}", "kind": kind, "conference": conference,
                "season": period["season"], "start": period["start"], "end": period["end"], "month": period["name"],
                "player_id": row["player_id"], "player_name": row.get("player_name"), "team_id": row.get("team_id"),
                "team_abbrev": row.get("team_abbrev"), "games": games, "wins": row["wins"], "losses": games - row["wins"],
                "points": round(row["points"] / games, 1), "rebounds": round(row["rebounds"] / games, 1),
                "assists": round(row["assists"] / games, 1), "game_score": round(game_score_per_game(row), 1),
            })
    return out


def headline(row: dict[str, Any]) -> str:
    return (f"{LABELS[row['kind']]} ({row['conference']}): {row['player_name']}, "
            f"{row['points']:.1f} points, {row['wins']}-{row['losses']}")


def _announce(save: dict[str, Any], row: dict[str, Any]) -> None:
    from .save import add_league_event, add_news

    text = headline(row)
    add_news(save, "honor", text, row["date"])
    add_league_event(
        save, "honor", text, date_value=row["date"], team_ids=[row["team_id"]], player_ids=[row["player_id"]],
        importance=0.3,   # below anything a press conference or a rumour is built from
        details={key: row[key] for key in ("kind", "conference", "player_id", "team_id", "points", "wins", "losses",
                                           "start", "end", "month")},
    )


def update(canonical: dict[str, Any], save: dict[str, Any], save_path: str | Path | None) -> list[dict[str, Any]]:
    """Decide every period that has closed; returns the new winners. Cheap on a day with nothing due."""
    due = due_periods(save)
    if not due:
        return []
    from .save import is_rookie_for_awards

    today = str(save["state"]["current_date"])[:10]
    lines = _box_lines(save, save_path, min(period["start"] for period in due))
    winners = _game_winners(save, lines)
    players = {str(player.get("id")): player for player in
               [*canonical.get("players", []), *(save.get("generated_players") or [])]}
    conferences = {str(team.get("id")): str(team.get("conference")) for team in canonical.get("teams", [])}
    store = save.setdefault(KEY, {"awards": [], "done": []})
    rookies: dict[str, set[str]] = {}
    new: list[dict[str, Any]] = []
    current = str(save["meta"]["season"])
    from .save import phase_for_date
    over = phase_for_date(today) not in {"preseason", "regular_season"}
    last_game: dict[str, str] = {}
    for period in periods_of({period["season"] for period in due}):
        day = max((str(row["date"]) for row in lines if period["start"] <= str(row.get("date") or "") <= period["end"]), default="")
        last_game[period["season"]] = max(day, last_game.get(period["season"], ""))
    for period in due:
        window = [row for row in lines if period["start"] <= str(row.get("date") or "") <= period["end"]]
        team_games = len({(row["game_id"], row.get("team_id")) for row in window}) / max(1, len(conferences))
        if not window or (period["type"] == "week" and team_games < WEEK_MIN_TEAM_GAMES):
            store["done"].append(period["id"])
            continue
        season = period["season"]
        if period["type"] == "month" and season not in rookies:
            rookies[season] = {pid for pid, player in players.items() if is_rookie_for_awards(player, season, save)}
        # Announced the morning after the span closes; the season's last one the day after its last game.
        closes = period["end"]
        if (period["season"] < current or over) and closes > last_game[period["season"]]:
            closes = last_game[period["season"]]
        announced = _after(closes)
        for row in pick_winners(period, _span_totals(window, winners), conferences, rookies.get(season, set()),
                                store["awards"]):
            row["date"] = announced
            store["awards"].append(row)
            new.append(row)
            if announced >= _after(today, -NEWS_DAYS):
                _announce(save, row)
        store["done"].append(period["id"])
    return new


def update_safely(canonical: dict[str, Any], save: dict[str, Any], save_path: str | Path | None) -> list[dict[str, Any]]:
    """``update`` for the sim and the read screens: a problem with honors never stops either. Nothing is marked
    decided when the history cannot be read, so it is tried again next time."""
    try:
        return update(canonical, save, save_path)
    except Exception:  # noqa: BLE001
        LOG.warning("In-season honors could not be decided", exc_info=True)
        return []


_READ_CACHE: dict[tuple, dict[str, Any]] = {}


def ensure_for_reading(canonical: dict[str, Any], save: dict[str, Any], save_path: str | Path | None) -> None:
    """For the player card and the record book, before a save played without honors has advanced a day: fill in the
    closed periods on the loaded save (nothing is written), once per saved state."""
    if not due_periods(save):
        return
    state = (str(save_path), (save.get("meta") or {}).get("save_revision"), (save.get("state") or {}).get("current_date"))
    if state not in _READ_CACHE:
        update_safely(canonical, save, save_path)
        if len(_READ_CACHE) >= 4:
            _READ_CACHE.clear()
        _READ_CACHE[state] = deepcopy(save.get(KEY) or {"awards": [], "done": []})
    save[KEY] = deepcopy(_READ_CACHE[state])


def awards(save: dict[str, Any]) -> list[dict[str, Any]]:
    return list((save.get(KEY) or {}).get("awards") or [])


def span_name(row: dict[str, Any]) -> str:
    """"Nov 6, 2027" for a week (its Monday), "January 2028" for a month."""
    start = date.fromisoformat(row["start"])
    if row["kind"] == "POTW":
        return f"{start.strftime('%b')} {start.day}, {start.year}"
    year = date.fromisoformat(row["end"]).year if row.get("month") == "March/April" else start.year
    return f"{row.get('month') or start.strftime('%B')} {year}"
