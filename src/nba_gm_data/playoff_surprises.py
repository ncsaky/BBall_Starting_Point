"""PASS15: at most one line per playoff series saying who the surprising team is doing it with.

Facts from games played, never a cause. Only the lower seed can be a surprise. In this order: a top-two player the
team was much better with (and "he is back" when he has just returned), a player far above his season in the series, a
trade after January 1 the team has been much better since. Nothing changes a result, a rating or a random draw."""
from __future__ import annotations

from collections import OrderedDict
from datetime import date
from pathlib import Path
from typing import Any, Iterable

MIN_GAMES = 15          # on each side of "with / without" and "before / since"
CLEARLY_BETTER = 0.150  # in win share (the trade)
# A returning star needs more, so that a line appears in about one series in four (measured on ten playoffs).
STAR_BETTER = 0.200
# "He is back": he missed at least AWAY_GAMES in a row (about three weeks; shorter absences are everyday ones) and
# returned within the team's last BACK_WITHIN games (about a month), or only in this series.
AWAY_GAMES = 10
BACK_WITHIN = 15
# Before the lower seed has led: how far its record with him (or since the trade) must reach past the opponent's season.
REACH = 0.05
BREAKOUT_GAMES = 3
# (stat, words, how far above his season, and at least this a game); points first.
JUMPS = (("points", "", 6.0, 20.0), ("rebounds", " rebounds", 4.0, 12.0), ("assists", " assists", 4.0, 9.0),
         ("blocks", " blocks", 1.5, 3.0), ("steals", " steals", 1.5, 3.0))


def game_score(line: dict[str, Any]) -> float:
    g = lambda key: float(line.get(key) or 0)
    return (g("points") + 0.3 * g("rebounds") + 0.7 * g("assists") + g("steals") + 0.7 * g("blocks")
            - 0.7 * (g("fga") - g("fgm")) - g("turnovers"))


def played(line: dict[str, Any] | None) -> bool:
    return bool(line) and float(line.get("minutes") or 0) > 0


class Season:
    """The regular season, from ``teams``: {team_id: [{"date", "won", "lines": {player_id: line}}]}."""

    def __init__(self, teams: dict[str, list[dict[str, Any]]]):
        self.teams = {team: sorted(games, key=lambda g: g["date"]) for team, games in teams.items()}
        self.appearances: dict[str, list[tuple[str, str, dict[str, Any]]]] = {}   # player -> (date, team, line)
        for team, games in self.teams.items():
            for game in games:
                for pid, line in game["lines"].items():
                    if played(line):
                        self.appearances.setdefault(pid, []).append((game["date"], team, line))
        for rows in self.appearances.values():
            rows.sort(key=lambda row: row[0])

    def share(self, team: str) -> float:
        games = self.teams.get(team) or []
        return sum(g["won"] for g in games) / len(games) if games else 0.0

    def mine(self, pid: str, team: str) -> list[dict[str, Any]]:
        return [line for _date, t, line in self.appearances.get(pid, []) if t == team]

    def joined(self, pid: str, team: str) -> str | None:
        """The first date he played for this team, only if he had played for another one before it."""
        rows = self.appearances.get(pid) or []
        first = next((d for d, t, _ in rows if t == team), None)
        return first if first and any(t != team and d < first for d, t, _ in rows) else None

    def average(self, lines: list[dict[str, Any]], key: str) -> float:
        return sum(float(line.get(key) or 0) for line in lines) / len(lines) if lines else 0.0

    def roster(self, team: str) -> list[str]:
        return sorted({pid for game in self.teams.get(team, []) for pid, line in game["lines"].items() if played(line)})


def record(games: Iterable[dict[str, Any]]) -> tuple[int, int, float]:
    rows = list(games)
    wins = sum(g["won"] for g in rows)
    return wins, len(rows) - wins, wins / len(rows) if rows else 0.0


def _available(season: Season, team: str, pid: str, series_games: list[dict[str, Any]], out: set[str]) -> bool:
    if pid in out:
        return False
    if series_games:
        return played((series_games[-1]["lines"].get(team) or {}).get(pid))
    return any(played(game["lines"].get(pid)) for game in season.teams.get(team, [])[-3:])


def just_back(games: list[dict[str, Any]], pid: str) -> bool:
    """``games``: the team's season while he was on it, in order, for a player who is playing now."""
    away, returned = 0, None
    for index, game in enumerate(games):
        if not played(game["lines"].get(pid)):
            away += 1
            continue
        if away >= AWAY_GAMES:
            returned = index
        away = 0
    return away >= AWAY_GAMES or (returned is not None and len(games) - returned <= BACK_WITHIN)


def returning_star(season: Season, team: str, series_games: list[dict[str, Any]], out: set[str],
                   trades: dict[str, str] | None = None):
    """A top-two player the team was much better with: (player, record with, record without, just back). A player
    traded for is judged from the trade: he did not miss the games before it."""
    ranked = sorted(((sum(map(game_score, lines)) / len(lines), pid)
                     for pid in season.roster(team) if len(lines := season.mine(pid, team)) >= MIN_GAMES), reverse=True)
    for _score, pid in ranked[:2]:
        since = str((trades or {}).get(pid) or season.joined(pid, team) or "")[:10]
        games = [g for g in season.teams[team] if g["date"] >= since]
        with_him = record(g for g in games if played(g["lines"].get(pid)))
        without = record(g for g in games if not played(g["lines"].get(pid)))
        if (sum(with_him[:2]) >= MIN_GAMES and sum(without[:2]) >= MIN_GAMES
                and with_him[2] - without[2] >= STAR_BETTER and _available(season, team, pid, series_games, out)):
            return pid, with_him, without, just_back(games, pid)
    return None


def breakout(season: Season, team: str, series_games: list[dict[str, Any]]):
    best = None
    for pid in season.roster(team):
        lines = [(g["lines"].get(team) or {}).get(pid) for g in series_games]
        lines = [line for line in lines if played(line)]
        regular = [line for _d, _t, line in season.appearances.get(pid, [])]
        if len(lines) < BREAKOUT_GAMES or len(regular) < MIN_GAMES:
            continue
        for order, (key, words, jump, least) in enumerate(JUMPS):
            now, before = season.average(lines, key), season.average(regular, key)
            if now - before >= jump and now >= least and round(now) > round(before):
                candidate = ((-order, (now - before) / jump), pid, words, now, before)
                if best is None or candidate[0] > best[0]:
                    best = candidate
    return best and best[1:]


def pickup(season: Season, team: str, trades: dict[str, str], series_games: list[dict[str, Any]], out: set[str]):
    """``trades``: {player_id: the date he was traded}. Top five in minutes now, and the team much better since."""
    games = season.teams.get(team) or []
    if not games:
        return None
    new_year = f"{int(games[-1]['date'][:4])}-01-01"
    minutes = sorted(((season.average(season.mine(pid, team), "minutes"), pid)
                      for pid in season.roster(team) if len(season.mine(pid, team)) >= 5), reverse=True)
    for _minutes, pid in minutes[:5]:
        traded = str(trades.get(pid) or "")[:10]
        if traded <= new_year or not season.joined(pid, team):
            continue
        since = record(g for g in games if g["date"] >= traded)
        before = record(g for g in games if g["date"] < traded)
        if (sum(since[:2]) >= MIN_GAMES and sum(before[:2]) >= MIN_GAMES and since[2] - before[2] >= CLEARLY_BETTER
                and _available(season, team, pid, series_games, out)):
            return pid, traded, since
    return None


def series_line(season: Season, series: dict[str, Any], names: dict[str, str], team_names: dict[str, str],
                trades: dict[str, str] | None = None, out: set[str] | None = None) -> dict[str, str] | None:
    """``series``: {"lower": team_id, "higher": team_id, "games": [{"winner", "lines": {team_id: {player_id: line}}}]}.
    The one line for the series, about its lower seed, or None."""
    team, other, games = series["lower"], series["higher"], series.get("games") or []
    out = out or set()
    wins = sum(g["winner"] == team for g in games)
    ahead = wins > len(games) - wins   # leading, or has won it

    def made(kind: str, pid: str, text: str) -> dict[str, str]:
        return {"kind": kind, "team_id": team, "player_id": pid, "text": text}

    back = returning_star(season, team, games, out, trades)
    if back and (ahead or back[1][2] >= season.share(other) + REACH):
        pid, (w, l, _), (wo, lo, _), returned = back
        return made("returning", pid, f"{team_names[team]} went {w}-{l} with {names[pid]}, {wo}-{lo} without him."
                    + (" He is back." if returned else ""))
    if ahead and len(games) >= BREAKOUT_GAMES:
        found = breakout(season, team, games)
        if found:
            pid, words, now, before = found
            return made("breakout", pid, f"{names[pid]}: {round(now)}{words} a game in this series, {round(before)} in the season.")
    got = pickup(season, team, trades or {}, games, out)
    if got and (ahead or got[2][2] >= season.share(other) + REACH):
        pid, traded, (w, l, _) = got
        day = date.fromisoformat(traded)
        return made("pickup", pid, f"{team_names[team]} traded for {names[pid]} on {day:%B} {day.day} and went {w}-{l} after.")
    return None


# --- reading a save -------------------------------------------------------------------------------------------------

_SEASONS: "OrderedDict[tuple, tuple[Season, dict[str, str]]]" = OrderedDict()
_LINES: "OrderedDict[tuple, dict[str, dict[str, str]]]" = OrderedDict()
_GAMES: "OrderedDict[tuple, dict[str, Any]]" = OrderedDict()   # one played playoff game's box score never changes


def _keep(cache: OrderedDict, key: Any, value: Any, size: int) -> Any:
    cache[key] = value
    while len(cache) > size:
        cache.popitem(last=False)
    return value


def _season(save_path: Path, save: dict[str, Any]) -> tuple[Season, dict[str, str]]:
    from .history_store import active_season_floor, load_history_records
    floor = active_season_floor(save)
    key = (str(save_path), floor, int((save.get("meta") or {}).get("seed") or 0),
           len((save.get("schedule_state") or {}).get("simulated_game_ids") or []) - len((save.get("playoff_state") or {}).get("games") or []))
    if key in _SEASONS:
        return _SEASONS[key]

    def rows(kind: str) -> list[dict[str, Any]]:
        stored = load_history_records(save_path, save, kind, event_date_from=floor)
        return list({str(r.get("id")): r for r in [*stored, *(save.get(kind) or [])]}.values())

    names: dict[str, str] = {}
    lines: dict[tuple[str, str], dict[str, dict[str, Any]]] = {}
    for row in rows("player_game_logs"):
        pid = str(row.get("player_id"))
        names[pid] = str(row.get("player_name") or pid)
        lines.setdefault((str(row.get("game_id")), str(row.get("team_id"))), {})[pid] = row
    teams: dict[str, list[dict[str, Any]]] = {}
    for row in rows("team_game_logs"):
        team = str(row.get("team_id"))
        teams.setdefault(team, []).append({"date": str(row.get("date"))[:10], "won": row.get("result") == "W",
                                           "lines": lines.get((str(row.get("game_id")), team)) or {}})
    return _keep(_SEASONS, key, (Season(teams), names), 2)


def _playoff_games(save_path: Path, save: dict[str, Any], ids: list[str]) -> dict[str, dict[str, Any]]:
    from .history_store import load_history_records
    seed = int((save.get("meta") or {}).get("seed") or 0)
    hot = {str(r.get("game_id")): r for r in save.get("game_results") or []}
    found = {}
    for game_id in ids:
        key = (str(save_path), seed, game_id)
        if key not in _GAMES:
            result = hot.get(game_id) or next(iter(load_history_records(save_path, save, "game_results", game_id=game_id)), None)
            if not result or not result.get("player_lines"):
                continue
            lines: dict[str, dict[str, Any]] = {}
            for line in result["player_lines"]:
                lines.setdefault(str(line.get("team_id")), {})[str(line.get("player_id"))] = line
            home, away = str(result.get("home_team_id")), str(result.get("away_team_id"))
            winner = home if int(result.get("home_score") or 0) > int(result.get("away_score") or 0) else away
            _keep(_GAMES, key, {"winner": winner, "lines": lines}, 400)
        found[game_id] = _GAMES[key]
    return found


def save_lines(save_path: Path, save: dict[str, Any], series_rows: list[dict[str, Any]],
               teams: dict[str, dict[str, Any]]) -> dict[str, dict[str, str]]:
    """{series id: line} for the bracket, worked out once per day and set of games played."""
    state = save.get("state") or {}
    played_ids = [str(g) for s in series_rows for g in s.get("game_ids") or []]
    key = (str(save_path), int((save.get("meta") or {}).get("seed") or 0), str(state.get("current_date"))[:10],
           len(played_ids), tuple(sorted(str(s.get("id")) for s in series_rows)))
    if key in _LINES:
        return _LINES[key]
    wanted = [s for s in series_rows if s.get("lower_seed_team_id") and s.get("higher_seed_team_id")]
    if not wanted:
        return _keep(_LINES, key, {}, 4)
    season, names = _season(save_path, save)
    games = _playoff_games(save_path, save, played_ids)
    from .history_store import active_season_floor
    floor = active_season_floor(save)
    trades: dict[str, str] = {}
    from .transactions import transaction_log_player_ids
    for log in save.get("transaction_logs") or []:
        when = str(log.get("date") or "")[:10]
        if log.get("transaction_type") == "trade" and log.get("status") in {"applied_to_save_ledger", "applied"} and when >= floor:
            for pid in transaction_log_player_ids(log):
                trades[str(pid)] = max(when, trades.get(str(pid), ""))
    states = save.get("health_states") or []
    states = [{"player_id": pid, **row} for pid, row in states.items()] if isinstance(states, dict) else states
    out = {str(row.get("player_id")) for row in states if str(row.get("availability_status") or "active") != "active"}
    for row in games.values():
        for team_lines in row["lines"].values():
            for pid, line in team_lines.items():
                names.setdefault(pid, str(line.get("player_name") or pid))
    team_names = {str(t): str(row.get("name") or t) for t, row in teams.items()}
    found = {}
    for series in wanted:
        lower, higher = str(series["lower_seed_team_id"]), str(series["higher_seed_team_id"])
        rows = [games[str(g)] for g in series.get("game_ids") or [] if str(g) in games]
        if len(rows) != len(series.get("game_ids") or []) or lower not in season.teams or higher not in season.teams:
            continue   # a box score is missing: say nothing rather than something half counted
        # A finished series is judged on its own games, not on who is hurt today.
        line = series_line(season, {"lower": lower, "higher": higher, "games": rows}, names, team_names, trades,
                           set() if series.get("winner_team_id") else out)
        if line:
            found[str(series.get("id"))] = line
    return _keep(_LINES, key, found, 4)
