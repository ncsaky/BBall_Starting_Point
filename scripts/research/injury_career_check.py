"""Injury counts, lengths and games lost in a multi-season career, counted the way the real records count (INJURY-LENGTHS,
2026-12-01).

    PYTHONPATH=src .venv/bin/python scripts/research/injury_career_check.py SAVE.json [--games GAMES.jsonl.gz] [--real]

SAVE.json is a career save (its `injury_events`); GAMES.jsonl.gz is the run's game file with every regular-season game
(team ids and dates), as the ten-season harness writes it. Without it each team's remaining games are estimated from the
date (82 games evenly from October 21 to April 12), which runs within a few tenths of a percent of the exact count.

Counted: the game's own in-season injuries and illnesses (`generated_injury_v2`, started on a regular-season date) that
cost at least one game. Two ways:
- whole absence: `expected_games_missed`, which for an injury still running at the season's end includes the next
  season's games;
- this season only: the team's regular-season games he misses before the season ends. This is how the complete public
  records the injury model is anchored to count (`scripts/research/injury_anchor_measure.py`: regular-season games of
  that season only), so this column, not the whole absence, compares with their 3.7-4.0% of absences at 21+ games and
  180-195 games lost a team.

--real also prints the public records both ways: their raw this-season count, and the whole-absence length mix the model
is tuned to (Kaplan-Meier over all games, playoffs included, an absence still running at the team's last game counting
as at least that long), with that mix cut at each real absence's season end.
"""
from __future__ import annotations

import argparse
import bisect
from collections import Counter, defaultdict
from datetime import date
import gzip
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
BANDS = ((1, "1"), (5, "2-5"), (10, "6-10"), (20, "11-20"), (10**9, "21+"))   # games missed
SEASON_OPEN, SEASON_CLOSE = (10, 21), (4, 12)     # date estimate when no game file is given
TEAMS = 30


def band_index(games: int) -> int:
    return next(k for k, (limit, _) in enumerate(BANDS) if games <= limit)


def season_year(day: date) -> int:
    """The season's opening year: 2026 for October 2026 to June 2027."""
    return day.year if day.month >= 8 else day.year - 1


def load_schedules(games_path: str | Path) -> dict[str, list[str]]:
    """Each team's regular-season game dates, all seasons, from a ten-season harness game file."""
    days: dict[str, set] = defaultdict(set)
    with gzip.open(games_path, "rt") as handle:
        for line in handle:
            game = json.loads(line)
            if game.get("kind", "regular") != "regular":
                continue
            for key in ("home", "away"):
                days[game[key]].add(str(game["date"])[:10])
    return {team: sorted(values) for team, values in days.items()}


def season_window(year: int, team_days: list[str] | None) -> tuple[str, str]:
    """First and last regular-season date of the season opening in `year` (the team's own when known)."""
    if team_days:
        lo = bisect.bisect_left(team_days, f"{year}-08-01")
        hi = bisect.bisect_left(team_days, f"{year + 1}-08-01")
        if hi > lo:
            return team_days[lo], team_days[hi - 1]
    return (date(year, *SEASON_OPEN).isoformat(), date(year + 1, *SEASON_CLOSE).isoformat())


def games_left(start: str, team_days: list[str] | None) -> int:
    """The team's regular-season games after `start` (the injury's own game) to the end of that season."""
    year = season_year(date.fromisoformat(start))
    first, last = season_window(year, team_days)
    if team_days:
        return bisect.bisect_right(team_days, last) - bisect.bisect_right(team_days, start)
    a, b, d = date.fromisoformat(first), date.fromisoformat(last), date.fromisoformat(start)
    return round(82 * max(0, (b - d).days) / max(1, (b - a).days))


def career_absences(events: list[dict], schedules: dict[str, list[str]] | None = None) -> list[dict]:
    """The game's in-season absences that cost a game: season, part, whole length and this-season length."""
    out = []
    for event in events:
        if event.get("status") != "generated_injury_v2":
            continue
        whole = int(event.get("expected_games_missed") or 0)
        if whole < 1:
            continue
        start = str(event["start_date"])[:10]
        team_days = (schedules or {}).get(event.get("team_id"))
        first, last = season_window(season_year(date.fromisoformat(start)), team_days)
        if not first <= start <= last:
            continue      # playoffs, play-in or offseason
        out.append({"season": season_year(date.fromisoformat(start)), "part": event.get("body_part"), "whole": whole,
                    "this_season": max(1, min(whole, games_left(start, team_days)))})
    return out


def summarize(rows: list[dict], key: str) -> tuple[list[float], float]:
    """(band shares, games lost per team-season) over rows, counting length `key`."""
    seasons = len({r["season"] for r in rows}) or 1
    bands = Counter(band_index(r[key]) for r in rows)
    n = len(rows) or 1
    return [bands[k] / n for k in range(len(BANDS))], sum(r[key] for r in rows) / (TEAMS * seasons)


def _fmt(shares: list[float]) -> str:
    return " / ".join(f"{100 * s:4.1f}" for s in shares)


def report(rows: list[dict]) -> None:
    print("season | injuries a team | whole absence: 1 / 2-5 / 6-10 / 11-20 / 21+ %, games lost a team | "
          "this season only (as the real records count): bands, games lost a team")
    by_season = defaultdict(list)
    for r in rows:
        by_season[r["season"]].append(r)
    for season in sorted(by_season) + ["all"]:
        part = rows if season == "all" else by_season[season]
        whole, whole_lost = summarize(part, "whole")
        this, this_lost = summarize(part, "this_season")
        count = len(part) / TEAMS / (len(by_season) if season == "all" else 1)
        label = "all" if season == "all" else f"{season}-{str(season + 1)[2:]}"
        print(f"{label:7s} | {count:5.1f} | {_fmt(whole)} | {whole_lost:6.1f} | {_fmt(this)} | {this_lost:6.1f}")


def real_shares() -> dict[str, object]:
    """The public records (2023-24 to 2025-26) counted both ways: this season only (raw), the whole-absence mix the
    model is tuned to (Kaplan-Meier), and the whole-absence mix of absences starting 21+ games before the season's end,
    whose band needs no guessing."""
    sys.path.insert(0, str(ROOT / "scripts"))
    import build_injury_model as builder
    rows = []
    for season, path in builder.PUBLIC_HISTORIES.items():
        stretches = json.loads(Path(path).read_text())["stretches"]
        regular = defaultdict(set)
        for s in stretches:
            for source in s.get("sources") or []:
                if source.get("phase") == "regular":
                    regular[s["team"]].add(source["date"])
        regular = {team: sorted(days) for team, days in regular.items()}
        new = builder.new_in_season(stretches)
        lengths = builder.absence_lengths(stretches, new)
        for index in new:
            days = regular[stretches[index]["team"]]
            left = len(days) - bisect.bisect_left(days, stretches[index]["first_game_missed"])
            rows.append((season, *lengths[index], left))
    seasons = len(builder.PUBLIC_HISTORIES)
    raw = Counter(band_index(max(1, r[2])) for r in rows)
    observed = [r for r in rows if r[4] >= 21]
    seen = Counter(band_index(max(1, r[1])) for r in observed)
    return {
        "absences_a_team": len(rows) / TEAMS / seasons,
        "this_season": [raw[k] / len(rows) for k in range(len(BANDS))],
        "this_season_lost_a_team": sum(r[2] for r in rows) / TEAMS / seasons,
        "whole_km": builder.km_band_shares([(r[1], r[3]) for r in rows]),
        "whole_seen": [seen[k] / len(observed) for k in range(len(BANDS))],
    }


def real_report() -> None:
    real = real_shares()
    print(f"real, this season only (raw): {_fmt(real['this_season'])}, {real['this_season_lost_a_team']:.1f} games lost "
          f"a team, {real['absences_a_team']:.1f} absences a team")
    print(f"real, whole absence (Kaplan-Meier, the model's target): {_fmt(real['whole_km'])}")
    print(f"real, whole absence, only absences starting 21+ games before the season's end (no guessing): "
          f"{_fmt(real['whole_seen'])}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("save")
    parser.add_argument("--games", help="the run's games.jsonl.gz, for exact team schedules")
    parser.add_argument("--real", action="store_true", help="also print the public records both ways")
    args = parser.parse_args()
    save = json.loads(Path(args.save).read_text())
    schedules = load_schedules(args.games) if args.games else None
    report(career_absences(save.get("injury_events") or [], schedules))
    if args.real:
        real_report()


if __name__ == "__main__":
    main()
