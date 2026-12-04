"""Who may appear on a per-game leaders list: one rule for Home, the League page, the year-end recap and the slideshows.

The NBA's own idea: a player qualifies by playing a share of his team's games (58 of 82, about 70%), and a percentage
leader also needs enough makes (300 field goals, 82 threes, 125 free throws in an 82-game year). Both scale with the
season so far, so after 20 team games a player needs 14 games and a one-game wonder (19 rebounds in his only game of
three weeks) stays off the lists, while in the first days a player who has played every game still qualifies.
"""
from __future__ import annotations

import math
from typing import Any

QUALIFY_SHARE = 58 / 82          # of his team's games played so far
SEASON_GAMES = 82
# Makes a percentage leader needs per team game: the league's season minimums spread over 82 games.
PERCENTAGE_MAKES = {"fg_pct": ("fgm", 300), "fg3_pct": ("fg3m", 82), "ft_pct": ("ftm", 125)}


def team_games_played(record: dict[str, Any] | None) -> int:
    return int((record or {}).get("wins") or 0) + int((record or {}).get("losses") or 0)


def minimum_games(team_games: int) -> int:
    """Games a player needs for a per-game list when his team has played `team_games`: 70.7% rounded up, at least 1."""
    return max(1, math.ceil(QUALIFY_SHARE * max(0, int(team_games)) - 1e-9))


def minimum_makes(stat: str, team_games: int) -> int:
    """Makes a percentage list needs, scaled to the games played (None-like 0 for a stat without a makes rule)."""
    rule = PERCENTAGE_MAKES.get(stat)
    if not rule:
        return 0
    return max(1, math.ceil(rule[1] / SEASON_GAMES * max(0, int(team_games)) - 1e-9))


def qualifies(totals: dict[str, Any], team_games: int, stat: str | None = None) -> bool:
    """True when his games (and, for a percentage, his makes) meet the minimum for a team that has played `team_games`."""
    if int(totals.get("games") or 0) < minimum_games(team_games):
        return False
    rule = PERCENTAGE_MAKES.get(stat or "")
    return not rule or float(totals.get(rule[0]) or 0.0) >= minimum_makes(stat, team_games)


def team_games_for(save: dict[str, Any], team_id: str | None, records: dict[str, Any] | None = None) -> int:
    """Games the player's team has played; the league's most when the team is unknown (a free agent's stat line)."""
    records = records if records is not None else (save.get("team_records") or {})
    if team_id and team_id in records:
        return team_games_played(records[team_id])
    return max((team_games_played(record) for record in records.values()), default=0)


def note(team_games: int) -> str:
    """The line for a list's footer: 'Minimum 58 games' for a full season, scaled before that."""
    return f"Minimum {minimum_games(min(team_games, SEASON_GAMES) or SEASON_GAMES)} games"
