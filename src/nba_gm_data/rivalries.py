"""Rivalries: who has beaten whom (display and news only; nothing here touches the simulation or saves a result).

History comes from two places: the real 2025-26 playoffs and regular season (data/canonical/
playoff_series_2025_26.json, built from the real box scores; only finished series) and the save's own finished and
current playoffs and games.

How strong a rivalry is (``score``), so it can be explained in a sentence:
- each playoff series between the two: 10, plus 1 if it went five games, 3 for six, 6 for seven, plus 2 for a second-round
  series, 4 for a conference final, 6 for the Finals; a series from the latest playoffs counts fully and each year
  older counts three quarters as much;
- same division 3, otherwise same conference 1;
- each of the last three seasons in which both won at least 55% of their games: 2, faded the same way.
A team's rivals are those with a playoff meeting, the same division or several good seasons together (score 3 or
more)."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import Any

from .season_archive import full_season_history

REAL_FILE = "data/canonical/playoff_series_2025_26.json"
ROUNDS = ("first_round", "conference_semifinals", "conference_finals", "finals")
ROUND_WORDS = {"first_round": "first round", "conference_semifinals": "semifinals", "conference_finals": "finals"}
LENGTH_POINTS = {4: 0, 5: 1, 6: 3, 7: 6}
ROUND_POINTS = {"first_round": 0, "conference_semifinals": 2, "conference_finals": 4, "finals": 6}
YEAR_FADE = 0.75
GOOD_WIN_SHARE = 0.55
RIVAL_FLOOR = 3.0
_REAL_CACHE: dict[str, dict[str, Any]] = {}


def real_history(root: str | Path) -> dict[str, Any]:
    path = str(Path(root) / REAL_FILE)
    if path not in _REAL_CACHE:
        try:
            _REAL_CACHE[path] = json.loads(Path(path).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            _REAL_CACHE[path] = {}
    return _REAL_CACHE[path]


def _start_year(label: Any) -> int | None:
    head = str(label or "").split("-")[0]
    return int(head) if head.isdigit() else None


def _pair(a: str, b: str) -> frozenset[str]:
    return frozenset((a, b))


def season_name(playoff_year: int) -> str:
    return f"{playoff_year - 1}-{playoff_year % 100:02d}"


class Rivalries:
    """One save's rivalry history. Build once per save revision (it reads the season archives)."""

    def __init__(self, root: str | Path, save: dict[str, Any], teams: list[dict[str, Any]],
                 save_path: str | Path | None = None):
        self.teams = {team["id"]: team for team in teams}
        by_abbrev = {team["abbrev"]: team["id"] for team in teams}
        meta = save.get("meta") or {}
        start = _start_year(meta.get("season")) or 2026
        self.season_year = start + 1          # the playoff year this season ends in
        self.meetings: dict[frozenset[str], list[dict[str, Any]]] = {}
        self.records: dict[int, dict[str, tuple[int, int]]] = {}   # playoff year -> team -> (wins, losses)
        self.head_to_head: dict[int, dict[frozenset[str], dict[str, int]]] = {}
        seen: set[tuple[int, frozenset[str]]] = set()

        def add_series(year: int, round_name: str, conference: str, winner: str, loser: str, wins: int, losses: int):
            key = (year, _pair(winner, loser))
            if key in seen or winner not in self.teams or loser not in self.teams or round_name not in ROUNDS:
                return
            seen.add(key)
            self.meetings.setdefault(key[1], []).append({"year": year, "round": round_name, "conference": conference,
                                                         "winner": winner, "loser": loser, "wins": wins, "losses": losses})

        def add_playoffs(state: dict[str, Any], fallback_year: int | None):
            year = int(state.get("year") or fallback_year or 0)
            for series in (state.get("series") or []) if year else []:
                winner = series.get("winner_team_id")
                ids = list(series.get("team_ids") or [])
                if series.get("status") != "completed" or winner not in ids or len(ids) != 2:
                    continue
                loser = ids[1] if ids[0] == winner else ids[0]
                wins = series.get("wins") or {}
                add_series(year, str(series.get("round") or ""), str(series.get("conference") or ""),
                           winner, loser, int(wins.get(winner) or 4), int(wins.get(loser) or 0))

        real = real_history(root)
        if real:
            year = int(real.get("playoff_year") or 0)
            for row in real.get("series") or []:
                winner, loser = by_abbrev.get(row["winner"]), by_abbrev.get(row["loser"])
                if winner and loser:
                    conference = self.teams[winner].get("conference") or ""
                    add_series(year, row["round"], conference, winner, loser, row["wins"], row["losses"])
            self.records[year] = {by_abbrev[a]: (r["wins"], r["losses"])
                                  for a, r in (real.get("records") or {}).items() if a in by_abbrev}
            table = self.head_to_head.setdefault(year, {})
            for key, (first, second) in (real.get("head_to_head") or {}).items():
                a, b = key.split(":")
                if a in by_abbrev and b in by_abbrev:
                    table[_pair(by_abbrev[a], by_abbrev[b])] = {by_abbrev[a]: first, by_abbrev[b]: second}

        for entry in full_season_history(save_path, save):
            began = _start_year(entry.get("season"))
            if began is None:
                continue
            self.records[began + 1] = {tid: (int(row.get("wins") or 0), int(row.get("losses") or 0))
                                       for tid, row in (entry.get("team_records") or {}).items()}
            add_playoffs(entry.get("playoff_state") or {}, began + 1)
        add_playoffs(save.get("playoff_state") or {}, self.season_year)

        # Regular-season head-to-head for this season and last, from the save's own score lines (game ids carry the
        # season); a season the save never played (2025-26) is the real one added above.
        prefixes = {f"sim_game_{began}-{(began + 1) % 100:02d}-": began + 1 for began in (start - 1, start)}
        for result in save.get("game_result_summaries") or []:
            game_id = str(result.get("game_id") or "")
            year = next((year for prefix, year in prefixes.items() if game_id.startswith(prefix)), None)
            home, away = result.get("home_team_id"), result.get("away_team_id")
            if year is None or home not in self.teams or away not in self.teams:
                continue
            winner = home if float(result.get("home_score") or 0) > float(result.get("away_score") or 0) else away
            row = self.head_to_head.setdefault(year, {}).setdefault(_pair(home, away), {home: 0, away: 0})
            row[winner] = row.get(winner, 0) + 1

        for rows in self.meetings.values():
            rows.sort(key=lambda row: (row["year"], ROUNDS.index(row["round"])))

    # ------------------------------------------------------------------------------------------------ strength

    def _good(self, year: int, team_id: str) -> bool:
        wins, losses = (self.records.get(year) or {}).get(team_id, (0, 0))
        return wins + losses > 0 and wins / (wins + losses) >= GOOD_WIN_SHARE

    def score(self, a: str, b: str) -> float:
        meetings = self.meetings.get(_pair(a, b), [])
        latest = max([year for year in self.records] + [row["year"] for rows in self.meetings.values() for row in rows],
                     default=self.season_year)
        total = sum((10 + LENGTH_POINTS.get(row["wins"] + row["losses"], 0) + ROUND_POINTS[row["round"]])
                    * YEAR_FADE ** (latest - row["year"]) for row in meetings)
        left, right = self.teams[a], self.teams[b]
        if left.get("division") and left.get("division") == right.get("division"):
            total += 3
        elif left.get("conference") == right.get("conference"):
            total += 1
        for year in sorted(self.records)[-3:]:
            if self._good(year, a) and self._good(year, b):
                total += 2 * YEAR_FADE ** (latest - year)
        return round(total, 2)

    def rivals(self, team_id: str, limit: int = 3) -> list[str]:
        def beat_us(other: str) -> int:   # their regular-season wins over this team, last season and this one
            return sum((self.season_series(team_id, other, year) or [0, 0])[1] for year in (self.season_year - 1, self.season_year))

        scored = [(self.score(team_id, other), len(self.meetings.get(_pair(team_id, other), [])), beat_us(other), other)
                  for other in self.teams if other != team_id]
        scored.sort(key=lambda row: (-row[0], -row[1], -row[2], self.teams[row[3]]["abbrev"]))
        return [other for score, _count, _lost, other in scored if score >= RIVAL_FLOOR][:limit]

    def league_top(self, limit: int = 5) -> list[tuple[str, str, float]]:
        ids = sorted(self.teams, key=lambda tid: self.teams[tid]["abbrev"])
        pairs = [(a, b, self.score(a, b)) for i, a in enumerate(ids) for b in ids[i + 1:]]
        return sorted(pairs, key=lambda row: -row[2])[:limit]

    # ------------------------------------------------------------------------------------------------ words

    def abbrev(self, team_id: str) -> str:
        return str((self.teams.get(team_id) or {}).get("abbrev") or team_id)

    def round_words(self, meeting: dict[str, Any]) -> str:
        if meeting["round"] == "finals":
            return "Finals"
        return f"{meeting.get('conference') or ''} {ROUND_WORDS[meeting['round']]}".strip()

    def result_words(self, meeting: dict[str, Any]) -> str:
        return f"{self.abbrev(meeting['winner'])} won {meeting['wins']}-{meeting['losses']}"

    def reason(self, a: str, b: str) -> str:
        meetings = self.meetings.get(_pair(a, b), [])
        if not meetings:
            left, right = self.teams[a], self.teams[b]
            where = "Same division" if left.get("division") == right.get("division") else "Good in the same years"
            return f"{where}; never met in the playoffs"
        if len(meetings) == 1:
            row = meetings[0]
            return f"Met in the {row['year']} {self.round_words(row)}; {self.result_words(row)}"
        won = {tid: sum(row["winner"] == tid for row in meetings) for tid in (a, b)}
        leader = max((a, b), key=lambda tid: won[tid])
        tally = f"each won {won[a]}" if won[a] == won[b] else f"{self.abbrev(leader)} won {won[leader]}"
        return f"Met in the playoffs {len(meetings)} times since {meetings[0]['year']}; {tally}"

    def last_meeting(self, a: str, b: str, before_year: int | None = None) -> dict[str, Any] | None:
        rows = [row for row in self.meetings.get(_pair(a, b), []) if before_year is None or row["year"] < before_year]
        return rows[-1] if rows else None

    def rematch_line(self, a: str, b: str, year: int) -> str | None:
        """"Rematch of last year's East semifinals (BOS won 4-2)" for two teams meeting in ``year``'s playoffs."""
        row = self.last_meeting(a, b, before_year=year)
        if row is None:
            return None
        when = "last year's" if row["year"] == year - 1 else f"the {row['year']}"
        return f"Rematch of {when} {self.round_words(row)} ({self.result_words(row)})"

    def season_series(self, team_id: str, other: str, year: int) -> list[int] | None:
        """[team wins, rival wins] in the regular season ending in ``year``; None if they have not played."""
        row = (self.head_to_head.get(year) or {}).get(_pair(team_id, other))
        if not row or not (row.get(team_id, 0) or row.get(other, 0)):
            return None
        return [int(row.get(team_id, 0)), int(row.get(other, 0))]

    def team_rows(self, team_id: str, limit: int = 3) -> list[dict[str, Any]]:
        """The team page's Rivals table, strongest first."""
        rows = []
        for other in self.rivals(team_id, limit):
            meetings = self.meetings.get(_pair(team_id, other), [])
            last = meetings[-1] if meetings else None
            won = sum(row["winner"] == team_id for row in meetings)
            rows.append({
                "team": self.abbrev(other), "team_id": other, "name": self.teams[other].get("name"),
                "score": self.score(team_id, other), "reason": self.reason(team_id, other),
                "playoffs": [won, len(meetings) - won] if meetings else None,
                "last": None if not last else {"year": last["year"], "round": self.round_words(last),
                                                "won": last["winner"] == team_id,
                                                "games": f"{last['wins']}-{last['losses']}"},
                "this_label": season_name(self.season_year), "last_label": season_name(self.season_year - 1),
                "this_season": self.season_series(team_id, other, self.season_year),
                "last_season": self.season_series(team_id, other, self.season_year - 1),
            })
        return rows


def home_entries(history: Rivalries, user_team_id: str, today: str, next_games: list[dict[str, Any]],
                 playoff_state: dict[str, Any] | None, days_ahead: int = 5) -> list[dict[str, Any]]:
    """Today's storylines: a game against your top rival in the next few days, and rematches being played in these
    playoffs (yours first). ``next_games`` are your coming games as {"date", "opponent_id", "home"}."""
    out: list[dict[str, Any]] = []
    top = history.rivals(user_team_id, 1) if user_team_id in history.teams else []
    for game in next_games if top else []:
        if game["opponent_id"] != top[0]:
            continue
        try:
            ahead = (date.fromisoformat(game["date"]) - date.fromisoformat(today)).days
        except ValueError:
            continue
        if not 0 <= ahead <= days_ahead:
            continue
        opponent = history.abbrev(top[0])
        out.append({"key": f"game:{opponent}:{game['date']}", "team": opponent, "date": game["date"], "mine": True,
                    "name": f"{history.abbrev(user_team_id)} {'vs' if game['home'] else 'at'} {opponent}",
                    "status": "Rival game", "reason": history.reason(user_team_id, top[0]),
                    "series": history.season_series(user_team_id, top[0], history.season_year),
                    "last_series": history.season_series(user_team_id, top[0], history.season_year - 1)})
        break
    state = playoff_state or {}
    year = int(state.get("year") or history.season_year)
    live = []
    for series in state.get("series") or [] if state.get("status") != "completed" else []:
        ids = list(series.get("team_ids") or [])
        if series.get("status") == "completed" or len(ids) != 2 or not all(tid in history.teams for tid in ids):
            continue
        mine = user_team_id in ids
        line = history.rematch_line(ids[0], ids[1], year)
        if line is None and not (mine and top and top[0] in ids):
            continue
        wins = series.get("wins") or {}
        first, second = sorted(ids, key=lambda tid: (-int(wins.get(tid) or 0), tid != user_team_id))
        score = f"{int(wins.get(first) or 0)}-{int(wins.get(second) or 0)}"
        standing = (f"Series tied {score}" if wins.get(first, 0) == wins.get(second, 0)
                    else f"{history.abbrev(first)} leads {score}")
        live.append((not mine, -history.score(*ids), {
            "key": f"series:{series.get('id')}:{year}", "team": history.abbrev(user_team_id if mine else first),
            "date": "", "mine": mine, "name": f"{history.abbrev(first)} and {history.abbrev(second)}",
            "status": "Rematch" if line else "Rival series", "reason": line or history.reason(*ids),
            "standing": standing if series.get("game_ids") else ""}))
    return out + [row for _other, _score, row in sorted(live, key=lambda item: item[:2])][:3]
