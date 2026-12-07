"""The real-time day (REAL-TIME-CLOCK, user 2026-12-03): when each game tips off, and playing a day's games in parts.

The save's date is the last finished day. While the clock runs, the day on screen is the next one: its games are played
at their tip-off (play_tipoffs) without moving the date, and an ordinary one-day sim then plays whatever is left and does
the front offices' work. So every sim button still works in the middle of a day.

The schedule has dates but no times, so a game's time follows its home arena: evening local time, a little earlier on
Sundays. Times are minutes after midnight, Eastern. A day has at most three of them: each one is a short sim.
"""
from __future__ import annotations

from datetime import date
from typing import Any

from .sim import espn_team_id_map

CENTRAL = frozenset({"CHI", "DAL", "HOU", "MEM", "MIL", "MIN", "NOP", "OKC", "SAS"})
WEST = frozenset({"DEN", "GSW", "LAC", "LAL", "PHX", "POR", "SAC", "UTA"})
EVENING = {"east": 19 * 60, "central": 20 * 60, "west": 22 * 60}
SUNDAY = {"east": 15 * 60 + 30, "central": 18 * 60, "west": 21 * 60}


def tip_off(game: dict[str, Any], home_abbrev: str | None) -> int:
    zone = "central" if home_abbrev in CENTRAL else "west" if home_abbrev in WEST else "east"
    return (SUNDAY if date.fromisoformat(game["gameDate"]).weekday() == 6 else EVENING)[zone]


def _next_day_games(root: Any, canonical: dict[str, Any], save: dict[str, Any]) -> tuple[str, list[tuple[int, dict[str, Any]]]]:
    from .save import next_date_str, scheduled_games_between
    current = str(save["state"]["current_date"])
    day = next_date_str(current, 1)
    teams = espn_team_id_map(canonical)
    games = [(tip_off(game, (teams.get(str(game.get("homeTeamId"))) or {}).get("abbrev")), game)
             for game in scheduled_games_between(root, save, current, day)]
    return day, sorted(games, key=lambda row: (row[0], str(row[1]["externalGameId"])))


def day_clock(root: Any, canonical: dict[str, Any], save: dict[str, Any]) -> dict[str, Any]:
    """The day the clock is running: its date and games, with tip-off times and which have been played."""
    day, games = _next_day_games(root, canonical, save)
    played = set(save.get("schedule_state", {}).get("simulated_game_ids", []))
    teams = espn_team_id_map(canonical)
    return {"date": day, "games": [{
        "game_id": str(game["externalGameId"]), "tip_off": minute, "played": str(game["externalGameId"]) in played,
        "home_team_id": (teams.get(str(game.get("homeTeamId"))) or {}).get("id"),
        "away_team_id": (teams.get(str(game.get("awayTeamId"))) or {}).get("id"),
    } for minute, game in games]}


def play_tipoffs(root: Any, canonical: dict[str, Any], save_path: Any, save: dict[str, Any], through: int,
                 seed: int) -> dict[str, Any]:
    """Play the next day's games that tip off by `through`; the date stays, so the day can still be finished."""
    from .save import action_runtime_scope, guard_required_phase_actions, play_day_games, set_save_date_phase, write_save
    current = str(save["state"]["current_date"])
    day, games = _next_day_games(root, canonical, save)
    played = set(save.get("schedule_state", {}).get("simulated_game_ids", []))
    due = [game for minute, game in games if minute <= through and str(game["externalGameId"]) not in played]
    if due:
        guard_required_phase_actions(save, current, day)
        with action_runtime_scope():
            play_day_games(root, canonical, save, current, day, seed, due)
        set_save_date_phase(save, current)
        write_save(save_path, save)
    return {"status": "tipped_off", "from_date": current, "through_date": current, "games_simulated": len(due),
            "phase": save["state"]["phase"]}
