"""The recap shown when a sim step ends (AFTER-SIM-RECAP): your team's games over the stretch, the best individual
games, new highs, streaks and milestones.

Read-only. It is built once, after the step, from what the save already stores: box-score game logs, team game logs,
season totals, finished seasons and the real players' season totals from before the save. Nothing here changes a save
or a game. The year-end recap is separate (season_slides.py).
"""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from typing import Any

# A recap is for a stretch, not one game: your team played at least this often...
MIN_USER_GAMES = 2
# ...or the league ran for most of a week (your own team may have had a quiet one).
MIN_QUIET_DAYS = 6
MIN_QUIET_LEAGUE_GAMES = 20

CARDS = 6
# Your players come first among the new highs, but leave room for the league's.
USER_HIGH_CARDS = 4
STREAK_ROWS = 7
LEADERS = 6
HIGH_HISTORY = 12

# stat -> (label, season-high floor, career-high floor, floors for your own players)
HIGH_STATS = {
    "points": ("points", 32, 22, 22, 15),
    "rebounds": ("rebounds", 16, 12, 12, 9),
    "assists": ("assists", 13, 9, 9, 7),
    "fg3m": ("threes", 8, 5, 5, 4),
    "steals": ("steals", 6, 4, 4, 3),
    "blocks": ("blocks", 6, 4, 4, 3),
}
# Earlier games a player needs before a new best means anything.
MIN_GAMES_FOR_SEASON_HIGH = 10
MIN_GAMES_FOR_CAREER_HIGH = 8

# Scoring runs: (points in every game, games in a row needed), the hardest first. Your players need less.
SCORING_RUNS = ((40, 2), (30, 3), (25, 4), (20, 4))
USER_SCORING_RUNS = ((30, 2), (25, 3), (20, 4))
MIN_WIN_STREAK = 4
MIN_LOSING_STREAK = 5
MIN_USER_STREAK = 3

MILESTONES = {
    "points": (5000, 10000, 15000, 20000, 25000, 30000, 35000, 40000, 45000, 50000),
    "rebounds": (5000, 10000, 15000, 20000),
    "assists": (5000, 10000, 15000),
    "fg3m": (1000, 2000, 3000, 4000, 5000),
    "steals": (1500, 2000, 2500, 3000),
    "blocks": (1500, 2000, 2500, 3000),
}
# Smaller steps that matter for your own players only.
USER_MILESTONES = {"points": (1000, 2500), "rebounds": (1000, 2500), "assists": (1000, 2500), "fg3m": (500,)}
MILESTONE_LABELS = {"points": "points", "rebounds": "rebounds", "assists": "assists", "fg3m": "threes",
                    "steals": "steals", "blocks": "blocks"}
DOUBLE_STATS = ("points", "rebounds", "assists", "steals", "blocks")


def _n(value: Any) -> float:
    try:
        return float(value or 0.0)
    except (TypeError, ValueError):
        return 0.0


def _i(value: Any) -> int:
    return int(round(_n(value)))


def game_score(row: dict[str, Any]) -> float:
    """The same game score the player page charts (app_actions.player_card_payload)."""
    return round(_n(row.get("points")) + 1.2 * _n(row.get("rebounds")) + 1.5 * _n(row.get("assists"))
                 + 3.0 * _n(row.get("steals")) + 3.0 * _n(row.get("blocks")) - 1.5 * _n(row.get("turnovers")), 1)


def recap_eligible(save: dict[str, Any], from_date: str, through_date: str) -> bool:
    """Whether the games after ``from_date`` up to ``through_date`` make a stretch worth recapping."""
    logs = _stretch_team_logs(save, from_date, through_date)
    if not logs:
        return False
    user = str((save.get("meta") or {}).get("user_team_id") or "")
    if sum(1 for row in logs if row.get("team_id") == user) >= MIN_USER_GAMES:
        return True
    try:
        days = (date.fromisoformat(through_date[:10]) - date.fromisoformat(from_date[:10])).days
    except ValueError:
        return False
    return days >= MIN_QUIET_DAYS and len(logs) // 2 >= MIN_QUIET_LEAGUE_GAMES


def _stretch_team_logs(save: dict[str, Any], from_date: str, through_date: str) -> list[dict[str, Any]]:
    # A day's step plays the games after the day it started on, up to and including the day it ends on.
    return [row for row in save.get("team_game_logs", [])
            if str(from_date) < str(row.get("date") or "") <= str(through_date)]


def player_logs(save: dict[str, Any], save_path: str | Path | None) -> list[dict[str, Any]]:
    """Every box-score line the save still holds (this season and last), oldest first."""
    rows: dict[str, dict[str, Any]] = {}
    if save_path is not None and save.get("history_store"):
        from .history_store import load_history_records

        for row in load_history_records(save_path, save, "player_game_logs", _validated=True):
            rows[str(row.get("id"))] = row
    for row in save.get("player_game_logs", []):
        rows[str(row.get("id"))] = row
    return sorted(rows.values(), key=lambda row: (str(row.get("date") or ""), str(row.get("game_id") or "")))


class _Stretch:
    def __init__(self, active: dict[str, Any], save: dict[str, Any], save_path: str | Path | None,
                 from_date: str, through_date: str):
        self.active, self.save, self.save_path = active, save, save_path
        self.from_date, self.through_date = str(from_date), str(through_date)
        meta = save.get("meta") or {}
        self.user = str(meta.get("user_team_id") or "")
        self.season = str(meta.get("season") or "")
        # Regular-season games of this season only (playoff games are logged elsewhere).
        self.season_floor = f"{self.season[:4]}-07-01" if self.season[:4].isdigit() else ""
        self.teams = {str(team.get("id")): team for team in active.get("teams", [])}
        self.team_logs = sorted(
            (row for row in save.get("team_game_logs", []) if str(row.get("date") or "") <= self.through_date),
            key=lambda row: (str(row.get("date") or ""), str(row.get("game_id") or "")))
        self.stretch_team_logs = _stretch_team_logs(save, self.from_date, self.through_date)
        self.team_log = {(str(row.get("game_id")), str(row.get("team_id"))): row for row in self.team_logs}
        logs = player_logs(save, save_path)
        self.logs = [row for row in logs if str(row.get("date") or "") <= self.through_date and _n(row.get("minutes")) > 0]
        self.by_player: dict[str, list[dict[str, Any]]] = {}
        for row in self.logs:
            self.by_player.setdefault(str(row.get("player_id")), []).append(row)
        stretch_games = {str(row.get("game_id")) for row in self.stretch_team_logs}
        self.stretch = [row for row in self.logs if str(row.get("game_id")) in stretch_games]
        self.stretch_by_player: dict[str, list[dict[str, Any]]] = {}
        for row in self.stretch:
            self.stretch_by_player.setdefault(str(row.get("player_id")), []).append(row)
        self._refs: dict[str, dict[str, Any]] = {}

    def team(self, team_id: Any) -> dict[str, Any]:
        team = self.teams.get(str(team_id or "")) or {}
        abbrev = team.get("abbrev") or str(team_id or "").replace("team_", "").upper()
        return {"id": str(team_id or ""), "abbrev": abbrev, "name": team.get("name") or abbrev,
                "conference": team.get("conference")}

    def player(self, player_id: str, row: dict[str, Any] | None = None) -> dict[str, Any]:
        ref = self._refs.get(player_id)
        if ref is None:
            from .save import player_past_or_present

            player = player_past_or_present(self.active, player_id) or {}
            ref = self._refs[player_id] = {"id": player_id, "name": player.get("name") or (row or {}).get("player_name") or player_id,
                                           "headshot_url": player.get("headshot_url"),
                                           "espn_player_id": player.get("espn_player_id")}
        public = {key: ref[key] for key in ("id", "name", "headshot_url")}
        team_id = (row or {}).get("team_id")
        public["team"] = self.team(team_id)
        public["user"] = bool(self.user) and str(team_id) == self.user
        return public

    def game(self, row: dict[str, Any]) -> dict[str, Any]:
        """The game a box-score line came from, seen from that player's team."""
        log = self.team_log.get((str(row.get("game_id")), str(row.get("team_id")))) or {}
        return {"game_id": str(row.get("game_id")), "date": row.get("date"),
                "opponent": self.team(log.get("opponent_team_id")), "home": bool(log.get("is_home")),
                "result": log.get("result"), "points": _i(log.get("points")), "opponent_points": _i(log.get("opponent_points"))}


def line(row: dict[str, Any]) -> dict[str, int]:
    return {key: _i(row.get(key)) for key in ("minutes", "points", "rebounds", "assists", "steals", "blocks",
                                              "fg3m", "fgm", "fga")}


# ------------------------------------------------------------------------------------------------ your team


def _standings(records: dict[str, dict[str, Any]], teams: dict[str, dict[str, Any]]) -> dict[str, int]:
    """Conference place by record, as the standings table orders it (win share, point difference, abbreviation)."""
    rows: dict[str, list[tuple[float, float, str, str]]] = {}
    for team_id, record in records.items():
        team = teams.get(team_id)
        if not team:
            continue
        wins, losses = _i(record.get("wins")), _i(record.get("losses"))
        share = round(wins / (wins + losses), 3) if wins + losses else 0.0
        difference = _n(record.get("points_for")) - _n(record.get("points_against"))
        rows.setdefault(str(team.get("conference") or ""), []).append((-share, -difference, str(team.get("abbrev")), team_id))
    return {team_id: place for group in rows.values()
            for place, (_, _, _, team_id) in enumerate(sorted(group), start=1)}


def team_slide(ctx: _Stretch) -> dict[str, Any] | None:
    mine = [row for row in ctx.stretch_team_logs if str(row.get("team_id")) == ctx.user]
    if not mine:
        return None
    mine.sort(key=lambda row: (str(row.get("date") or ""), str(row.get("game_id") or "")))
    games = [{"game_id": str(row.get("game_id")), "date": row.get("date"), "opponent": ctx.team(row.get("opponent_team_id")),
              "home": bool(row.get("is_home")), "result": row.get("result"), "points": _i(row.get("points")),
              "opponent_points": _i(row.get("opponent_points"))} for row in mine]
    now = {str(team_id): dict(record) for team_id, record in (ctx.save.get("team_records") or {}).items()}
    before = {team_id: dict(record) for team_id, record in now.items()}
    for row in ctx.stretch_team_logs:
        record = before.get(str(row.get("team_id")))
        if record is None:
            continue
        key = "wins" if row.get("result") == "W" else "losses"
        record[key] = _i(record.get(key)) - 1
        record["points_for"] = _n(record.get("points_for")) - _n(row.get("points"))
        record["points_against"] = _n(record.get("points_against")) - _n(row.get("opponent_points"))
    record = now.get(ctx.user) or {}
    had_games = any(_i(r.get("wins")) + _i(r.get("losses")) for r in [before.get(ctx.user) or {}])
    ids = {str(row.get("game_id")) for row in mine}
    totals = ctx.save.get("player_season_stats") or {}
    players = []
    for player_id, rows in ctx.stretch_by_player.items():
        rows = [row for row in rows if str(row.get("team_id")) == ctx.user and str(row.get("game_id")) in ids]
        if not rows:
            continue
        count = len(rows)
        season = totals.get(player_id) or {}
        earlier_games = _i(season.get("games")) - len(ctx.stretch_by_player[player_id])
        earlier_points = _n(season.get("points")) - sum(_n(r.get("points")) for r in ctx.stretch_by_player[player_id])
        players.append({
            **ctx.player(player_id, rows[-1]), "games": count,
            **{key: round(sum(_n(r.get(key)) for r in rows) / count, 1) for key in ("minutes", "points", "rebounds", "assists")},
            # Points a game in the season before this stretch (None until there are enough games to compare).
            "points_before": round(earlier_points / earlier_games, 1) if earlier_games >= 5 else None,
        })
    # Each of your players' best game of the stretch, best first (the recap is about your team: user, 2026-12-07).
    best: dict[str, dict[str, Any]] = {}
    for row in ctx.stretch:
        if str(row.get("team_id")) != ctx.user or str(row.get("game_id")) not in ids:
            continue
        player_id = str(row.get("player_id"))
        if player_id not in best or game_score(row) > game_score(best[player_id]):
            best[player_id] = row
    best_games = [{**ctx.player(player_id, row), **line(row), "game": ctx.game(row), "game_score": game_score(row)}
                  for player_id, row in sorted(best.items(), key=lambda item: (-game_score(item[1]), item[0]))][:CARDS]
    enough = [row for row in players if row["games"] * 2 >= len(games)]
    players = sorted(enough or players, key=lambda row: (-row["points"], -row["minutes"], row["name"]))[:LEADERS]
    return {
        "key": "stretch_team", "title": "Your games", "team": ctx.team(ctx.user),
        "wins": sum(1 for game in games if game["result"] == "W"),
        "losses": sum(1 for game in games if game["result"] == "L"),
        "season_wins": _i(record.get("wins")), "season_losses": _i(record.get("losses")),
        "place": _standings(now, ctx.teams).get(ctx.user),
        "place_before": _standings(before, ctx.teams).get(ctx.user) if had_games else None,
        "conference": (ctx.teams.get(ctx.user) or {}).get("conference"),
        "games": games, "players": players, "best_games": best_games,
    }


# ------------------------------------------------------------------------------------------------ injuries


def injuries_slide(ctx: _Stretch) -> dict[str, Any] | None:
    """Your team's injuries over the stretch: who got hurt, who came back, who is still out."""
    rows = []
    for event in ctx.save.get("injury_events") or []:
        if str(event.get("team_id")) != ctx.user:
            continue
        start, back = str(event.get("start_date") or "")[:10], str(event.get("return_date") or "")[:10]
        if not start or start > ctx.through_date:
            continue
        new = start > ctx.from_date
        returned = bool(back) and ctx.from_date < back <= ctx.through_date
        still_out = not back or back > ctx.through_date
        if not (new or returned or still_out):
            continue
        status = "back" if returned else "new" if new else "out"
        rows.append({**ctx.player(str(event.get("player_id")), {"team_id": ctx.user}), "status": status,
                     "diagnosis": event.get("diagnosis") or event.get("body_part") or "injury",
                     "start_date": start, "return_date": back or None,
                     "expected_games_missed": _i(event.get("expected_games_missed")),
                     "minutes": round(_n(event.get("player_minutes_projection")), 1)})
    if not rows:
        return None
    order = {"new": 0, "out": 1, "back": 2}
    rows.sort(key=lambda row: (order[row["status"]], -row["minutes"], row["name"]))
    return {"key": "stretch_injuries", "title": "Injuries", "rows": rows}


# ------------------------------------------------------------------------------------------------ best games


def best_games_slide(ctx: _Stretch) -> dict[str, Any] | None:
    best: dict[str, dict[str, Any]] = {}
    for row in ctx.stretch:
        player_id = str(row.get("player_id"))
        if player_id not in best or game_score(row) > game_score(best[player_id]):
            best[player_id] = row
    if not best:
        return None
    ranked = sorted(best.values(), key=lambda row: (-game_score(row), -_n(row.get("points")), str(row.get("player_id"))))
    chosen = ranked[:CARDS]
    # Your team's best game always makes the page.
    mine = next((row for row in ranked if str(row.get("team_id")) == ctx.user), None)
    if mine is not None and not any(str(row.get("team_id")) == ctx.user for row in chosen):
        chosen = [*chosen[:CARDS - 1], mine]
    return {"key": "stretch_stars", "title": "Best games",
            "rows": [{**ctx.player(str(row["player_id"]), row), **line(row), **{"game": ctx.game(row)},
                      "game_score": game_score(row)} for row in chosen]}


# ------------------------------------------------------------------------------------------------ highs


class _Careers:
    """Regular-season career numbers: real seasons from before the save, finished seasons and this one."""

    def __init__(self, ctx: _Stretch):
        from .season_archive import full_season_history

        self.ctx = ctx
        self.history = full_season_history(ctx.save_path, ctx.save)
        starts = [int(str(row.get("season"))[:4]) for row in [*self.history, {"season": ctx.season}]
                  if str(row.get("season") or "")[:4].isdigit()]
        self.cutoff = min(starts) if starts else 2026
        self.current_start = int(ctx.season[:4]) if ctx.season[:4].isdigit() else self.cutoff
        self.generated = {str(player.get("id")) for player in ctx.save.get("generated_players", [])}

    def real_seasons(self, player_id: str) -> list[dict[str, Any]]:
        if player_id in self.generated:
            return []
        from .career_stats import career_record

        self.ctx.player(player_id)
        ref = self.ctx._refs[player_id]
        record = career_record({"espn_player_id": ref.get("espn_player_id"), "name": ref.get("name")})
        return [row for row in record.get("seasons", []) if int(str(row.get("season"))[:4]) < self.cutoff]

    def whole_career_logged(self, player_id: str) -> bool:
        """True when every NBA game he has played is still in the save's box scores, so a career best is certain."""
        if self.real_seasons(player_id):
            return False
        for season in self.history:
            start = str(season.get("season") or "")[:4]
            totals = (season.get("player_season_stats") or {}).get(player_id) or {}
            if _i(totals.get("games")) and start.isdigit() and int(start) < self.current_start - 1:
                return False
        return True

    def totals(self, player_id: str) -> dict[str, float]:
        rows = list(self.real_seasons(player_id))
        for season in self.history:
            rows.append((season.get("player_season_stats") or {}).get(player_id) or {})
        rows.append((self.ctx.save.get("player_season_stats") or {}).get(player_id) or {})
        return {key: sum(_n(row.get(key)) for row in rows) for key in MILESTONES}


def highs_slide(ctx: _Stretch, careers: _Careers) -> dict[str, Any] | None:
    found: list[tuple[tuple[Any, ...], dict[str, Any]]] = []
    for player_id, rows in ctx.stretch_by_player.items():
        every = ctx.by_player.get(player_id, [])
        stretch_ids = {str(row.get("game_id")) for row in rows}
        options: list[tuple[tuple[Any, ...], dict[str, Any]]] = []
        logged = None
        for stat, (label, season_floor, career_floor, user_season_floor, user_career_floor) in HIGH_STATS.items():
            peak = max(rows, key=lambda row: (_n(row.get(stat)), str(row.get("date") or "")))
            value = _i(peak.get(stat))
            mine = str(peak.get("team_id")) == ctx.user
            if value < (user_career_floor if mine else career_floor):
                continue
            # Every game before this one: the number he had to beat.
            earlier = []
            for row in every:
                if row.get("game_id") == peak.get("game_id"):
                    break
                earlier.append(row)
            season = [row for row in earlier if str(row.get("date") or "") >= ctx.season_floor]
            if logged is None:
                logged = careers.whole_career_logged(player_id)
            kind = None
            if logged and len(earlier) >= MIN_GAMES_FOR_CAREER_HIGH and value > max(_i(r.get(stat)) for r in earlier):
                kind, previous = "career", max(_i(r.get(stat)) for r in earlier)
            elif (value >= (user_season_floor if mine else season_floor) and len(season) >= MIN_GAMES_FOR_SEASON_HIGH
                    and value > max(_i(r.get(stat)) for r in season)):
                kind, previous = "season", max(_i(r.get(stat)) for r in season)
            if kind is None or str(peak.get("game_id")) not in stretch_ids:
                continue
            history = [*(season if kind == "season" else earlier)[-(HIGH_HISTORY - 1):], peak]
            # Your players first, then the biggest numbers against a league-wide bar; a career best counts for more,
            # and points before the other numbers.
            size = value / season_floor + (0.3 if kind == "career" else 0.0) + (0.1 if stat == "points" else 0.0)
            rank = (not mine, -size, -value, player_id)
            options.append((rank, {**ctx.player(player_id, peak), "stat": stat, "label": label, "value": value,
                                   "previous": previous, "kind": kind, "game": ctx.game(peak),
                                   "history": [_i(row.get(stat)) for row in history]}))
        if options:
            found.append(min(options, key=lambda item: item[0]))
    ranked = [row for _, row in sorted(found, key=lambda item: item[0])]
    mine = [row for row in ranked if row["user"]]
    others = [row for row in ranked if not row["user"]]
    shown = max(min(len(mine), USER_HIGH_CARDS), min(len(mine), CARDS - len(others)))
    rows = [*mine[:shown], *others][:CARDS]
    if not rows:
        return None
    kinds = {row["kind"] for row in rows}
    title = "Career highs" if kinds == {"career"} else "Season highs" if kinds == {"season"} else "New highs"
    return {"key": "stretch_highs", "title": title, "rows": rows}


# ------------------------------------------------------------------------------------------------ streaks


def streaks_slide(ctx: _Stretch) -> dict[str, Any] | None:
    by_team: dict[str, list[dict[str, Any]]] = {}
    for row in ctx.team_logs:
        if str(row.get("date") or "") >= ctx.season_floor:
            by_team.setdefault(str(row.get("team_id")), []).append(row)
    teams = []
    for team_id, rows in by_team.items():
        result = rows[-1].get("result")
        run = []
        for row in reversed(rows):
            if row.get("result") != result:
                break
            run.append(row)
        if str(rows[-1].get("date") or "") <= ctx.from_date:
            continue   # nothing new in this stretch
        mine = team_id == ctx.user
        if len(run) < (MIN_USER_STREAK if mine else MIN_WIN_STREAK if result == "W" else MIN_LOSING_STREAK):
            continue
        teams.append({"team": ctx.team(team_id), "user": mine, "result": result, "length": len(run),
                      "games": [{"result": row.get("result"), "opponent": ctx.team(row.get("opponent_team_id")),
                                 "points": _i(row.get("points")), "opponent_points": _i(row.get("opponent_points"))}
                                for row in reversed(run)]})
    # Yours, then the winning streaks, then the losing ones; longest first.
    teams.sort(key=lambda row: (not row["user"], row["result"] != "W", -row["length"], row["team"]["abbrev"]))
    players = []
    for player_id, rows in ctx.stretch_by_player.items():
        season = [row for row in ctx.by_player.get(player_id, []) if str(row.get("date") or "") >= ctx.season_floor]
        if not season:
            continue
        mine = str(season[-1].get("team_id")) == ctx.user
        for threshold, needed in (USER_SCORING_RUNS if mine else SCORING_RUNS):
            run = []
            for row in reversed(season):
                if _n(row.get("points")) < threshold:
                    break
                run.append(row)
            if len(run) < needed:
                continue
            values = [_i(row.get("points")) for row in reversed(run)]
            players.append({**ctx.player(player_id, season[-1]), "threshold": threshold, "length": len(run),
                            "values": values, "average": round(sum(values) / len(values), 1)})
            break
    players.sort(key=lambda row: (not row["user"], -row["threshold"] * row["length"], -row["average"], row["name"]))
    if not teams and not players:
        return None
    return {"key": "stretch_streaks", "title": "Streaks", "teams": teams[:STREAK_ROWS], "players": players[:STREAK_ROWS]}


# ------------------------------------------------------------------------------------------------ milestones


def milestones_slide(ctx: _Stretch, careers: _Careers) -> dict[str, Any] | None:
    crossed = []
    for player_id, rows in ctx.stretch_by_player.items():
        totals = careers.totals(player_id)
        mine = str(rows[-1].get("team_id")) == ctx.user
        for stat, steps in MILESTONES.items():
            if mine:
                steps = tuple(sorted({*steps, *USER_MILESTONES.get(stat, ())}))
            total = _i(totals.get(stat))
            start = total - sum(_i(row.get(stat)) for row in rows)
            passed = [step for step in steps if start < step <= total]
            if not passed:
                continue
            step, running, hit = passed[-1], start, rows[-1]
            for row in rows:
                running += _i(row.get(stat))
                if running >= step:
                    hit = row
                    break
            # How big a landmark it is, on one scale across the stats (30,000 points beats 5,000 assists).
            size = step / steps[-1] if stat != "points" else step / 40000
            crossed.append(((not mine, -size, player_id, stat),
                            {**ctx.player(player_id, hit), "stat": stat, "label": MILESTONE_LABELS[stat], "step": step,
                             "total": total, "game": ctx.game(hit)}))
    triples: dict[str, list[dict[str, Any]]] = {}
    for row in ctx.stretch:
        if sum(1 for key in DOUBLE_STATS if _n(row.get(key)) >= 10) >= 3:
            triples.setdefault(str(row.get("player_id")), []).append(row)
    rows_out = []
    for player_id, rows in triples.items():
        season = sum(1 for row in ctx.by_player.get(player_id, [])
                     if str(row.get("date") or "") >= ctx.season_floor
                     and sum(1 for key in DOUBLE_STATS if _n(row.get(key)) >= 10) >= 3)
        top = max(rows, key=game_score)
        rows_out.append({**ctx.player(player_id, top), **line(top), "game": ctx.game(top), "count": len(rows),
                         "season_count": season})
    rows_out.sort(key=lambda row: (not row["user"], -row["count"], -row["season_count"], -row["points"], row["name"]))
    milestones = [item for _, item in sorted(crossed, key=lambda item: item[0])][:CARDS]
    if not milestones and not rows_out:
        return None
    title = "Milestones" if milestones else "Triple-doubles"
    return {"key": "stretch_milestones", "title": title, "milestones": milestones, "triple_doubles": rows_out[:CARDS]}


# ------------------------------------------------------------------------------------------------ the recap


def build_sim_recap(active: dict[str, Any], save: dict[str, Any], save_path: str | Path | None,
                    from_date: str, through_date: str) -> dict[str, Any] | None:
    """The recap for the games after ``from_date`` up to ``through_date``; None when there is no stretch to show."""
    if not recap_eligible(save, from_date, through_date):
        return None
    ctx = _Stretch(active, save, save_path, from_date, through_date)
    careers = _Careers(ctx)
    slides = [team_slide(ctx), best_games_slide(ctx), highs_slide(ctx, careers), streaks_slide(ctx),
              milestones_slide(ctx, careers), injuries_slide(ctx)]
    slides = [slide for slide in slides if slide]
    if not slides:
        return None
    first_day = (date.fromisoformat(ctx.from_date[:10]) + timedelta(days=1)).isoformat()
    first_game = min(str(row.get("date")) for row in ctx.stretch_team_logs)
    last_game = max(str(row.get("date")) for row in ctx.stretch_team_logs)
    return {"kind": "stretch", "season": ctx.season, "from_date": first_day, "through_date": ctx.through_date,
            "first_game_date": first_game, "last_game_date": last_game, "user_team_id": ctx.user, "slides": slides}
