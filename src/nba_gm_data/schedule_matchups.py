"""Who plays whom in a generated regular season.

The calendar comes from the corrected 2025-26 template. Opponents follow the NBA formula for every team:

- 4 games against each of the 4 division rivals
- 4 games against 6 of the other 10 conference teams, 3 games against the remaining 4
- 2 games against each of the 15 teams in the other conference

Which conference teams are the 3-game ones is redrawn each season. Home games are split 2-2, 2-1 or 1-1, so
every team gets 41.
"""
from __future__ import annotations

import random
from collections import Counter
from typing import Any

# Divisions by ESPN team id (the ids the schedule template uses): three Eastern, then three Western.
DIVISIONS = (
    ("2", "17", "18", "20", "28"),  # Atlantic
    ("4", "5", "8", "11", "15"),  # Central
    ("1", "14", "19", "27", "30"),  # Southeast
    ("7", "16", "22", "25", "26"),  # Northwest
    ("9", "12", "13", "21", "23"),  # Pacific
    ("3", "6", "10", "24", "29"),  # Southwest
)


def home_game_targets(rng: random.Random) -> dict[tuple[str, str], int]:
    """How many times each (home, away) pair should be played this season."""
    division = {team: index for index, teams in enumerate(DIVISIONS) for team in teams}
    targets = {(home, away): 2 if division[home] // 3 == division[away] // 3 else 1
               for home in division for away in division if home != away}
    for conference in (DIVISIONS[:3], DIVISIONS[3:]):
        for first, second in ((0, 1), (1, 2), (2, 0)):
            a = rng.sample(conference[first], 5)
            b = rng.sample(conference[second], 5)
            # The 3-game pairs between two divisions form one ring a0-b0-a1-b1-...: each team gets two of them,
            # hosting twice in one and once in the other.
            for k in range(5):
                targets[b[k], a[k]] = 1
                targets[a[(k + 1) % 5], b[k]] = 1
    return targets


def season_matchups(template_games: list[dict[str, Any]], season: str) -> list[dict[str, Any]]:
    """The template's games with this season's opponents. Seeded by the season label.

    Starting from the template, two games on the same date trade opponents (or one game swaps home and away) until
    every pair has its target count. Each team keeps the template's game dates, so nobody is ever double-booked."""
    ordered = sorted(template_games, key=lambda game: (str(game.get("gameDate")), str(game.get("externalGameId"))))
    rng = random.Random(f"{season}:future_schedule")
    targets = home_game_targets(rng)
    pairs = [(str(game["homeTeamId"]), str(game["awayTeamId"])) for game in ordered]
    by_date: dict[str, list[int]] = {}
    for index, game in enumerate(ordered):
        by_date.setdefault(str(game.get("gameDate")), []).append(index)
    same_day = [by_date[str(game.get("gameDate"))] for game in ordered]
    surplus: Counter[tuple[str, str]] = Counter(pairs)
    surplus.subtract(targets)
    error = sum(abs(value) for value in surplus.values())
    wrong: list[int] = []
    for step in range(3_000_000):
        if not error:
            break
        if step % 200 == 0:
            wrong = [index for index, pair in enumerate(pairs) if surplus[pair] > 0]
        first = wrong[int(rng.random() * len(wrong))]
        second = same_day[first][int(rng.random() * len(same_day[first]))]
        home, away = pairs[first]
        other_home, other_away = pairs[second]
        if first == second:
            old, new = (pairs[first],), ((away, home),)
        else:
            old = (pairs[first], pairs[second])
            new = (((home, other_away), (other_home, away)) if rng.random() < 0.8
                   else ((other_home, away), (home, other_away)))
        change = 0
        for pair in old:
            change += abs(surplus[pair] - 1) - abs(surplus[pair])
            surplus[pair] -= 1
        for pair in new:
            change += abs(surplus[pair] + 1) - abs(surplus[pair])
            surplus[pair] += 1
        # A swap that makes things worse is sometimes taken, so the search cannot get stuck.
        if change <= 0 or rng.random() < 0.03 ** change:
            error += change
            pairs[first] = new[0]
            if first != second:
                pairs[second] = new[1]
        else:
            for pair in old:
                surplus[pair] += 1
            for pair in new:
                surplus[pair] -= 1
    if error:
        raise ValueError(f"Could not build NBA matchup counts for {season}")
    return [{**game, "homeTeamId": home, "awayTeamId": away} for game, (home, away) in zip(ordered, pairs)]
