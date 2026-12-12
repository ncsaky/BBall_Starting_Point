"""Build data/canonical/playoff_series_2025_26.json from the real 2025-26 box scores in the repo.

Only finished best-of-seven series are kept (one side reached four wins); the box scores end part-way through the
conference finals, so those and the Finals are left out rather than guessed. Also keeps every pair's real
regular-season head-to-head and each team's record, for the game's rivalry history (rivalries.py)."""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ESPN_ABBREVS = {"NY": "NYK", "SA": "SAS", "GS": "GSW", "NO": "NOP", "UTAH": "UTA", "WSH": "WAS"}
ROUNDS = ("first_round", "conference_semifinals", "conference_finals", "finals")


def team_abbrevs(games: list[dict]) -> dict[str, str]:
    """ESPN team id -> abbrev: the abbrev present in every one of that id's box scores."""
    seen: dict[str, Counter] = defaultdict(Counter)
    for game in games:
        names = {player["team_abbrev"] for player in game["players"]}
        for espn_id in (game["home_team_id"], game["away_team_id"]):
            seen[espn_id].update(names)
    return {espn_id: ESPN_ABBREVS.get(count.most_common(1)[0][0], count.most_common(1)[0][0]) for espn_id, count in seen.items()}


def main() -> None:
    games = json.loads((ROOT / "data/research/game_boxscores_2025_26.json").read_text())["games"]
    games = sorted(games, key=lambda game: (game["date"], game["game_id"]))
    abbrevs = team_abbrevs(games)
    records: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    regular: dict[tuple[str, str], Counter] = defaultdict(Counter)
    playoffs: dict[tuple[str, str], Counter] = defaultdict(Counter)
    played: Counter = Counter()   # team -> playoff series started, which is the round
    rounds: dict[tuple[str, str], int] = {}
    for game in games:
        home, away = abbrevs[game["home_team_id"]], abbrevs[game["away_team_id"]]
        winner, loser = (home, away) if game["home_score"] > game["away_score"] else (away, home)
        pair = tuple(sorted((home, away)))
        if game["phase"] == "playoffs":
            if pair not in rounds:
                rounds[pair] = max(played[home], played[away])
                played[home] += 1
                played[away] += 1
            playoffs[pair][winner] += 1
        else:
            records[winner][0] += 1
            records[loser][1] += 1
            regular[pair][winner] += 1
    series = []
    for pair, wins in playoffs.items():
        winner, top = wins.most_common(1)[0]
        if top < 4:
            continue
        loser = pair[1] if winner == pair[0] else pair[0]
        series.append({"round": ROUNDS[rounds[pair]], "winner": winner, "loser": loser, "wins": top, "losses": wins[loser]})
    payload = {
        "source": "ESPN public NBA game summaries (data/research/game_boxscores_2025_26.json)",
        "note": "Finished series only: the box scores stop during the 2026 conference finals.",
        "playoff_year": 2026,
        "season": "2025-26",
        "series": sorted(series, key=lambda row: (ROUNDS.index(row["round"]), row["winner"])),
        "records": {team: {"wins": wins, "losses": losses} for team, (wins, losses) in sorted(records.items())},
        "head_to_head": {f"{a}:{b}": [wins[a], wins[b]] for (a, b), wins in sorted(regular.items())},
    }
    (ROOT / "data/canonical/playoff_series_2025_26.json").write_text(json.dumps(payload, indent=1) + "\n")
    print(f"{len(series)} finished series, {len(payload['head_to_head'])} regular-season pairs")


if __name__ == "__main__":
    main()
