"""The record book (RECORD-BOOK, 2026-11-30; board "Next up" item 4, first slice).

A read-only view of what the save has already recorded about its finished seasons: every champion and Finals, every
award winner, each franchise's records and leaders, the league's single-season records and the user's own résumé as
general manager.

Where it reads from:

- ``save["season_history"]``: one entry per finished season (standings, playoffs, awards, Finals MVP, player season
  stats), with any detail moved to a season archive file put back (``season_archive.full_season_history``).
- The live season, once its Finals are over and before the rollover copies it into the history.

Nothing is simulated, invented or saved here, and nothing comes from real-world history: a new save's first season
has no finished seasons, so every list is empty until its Finals end.

Award codes are read generically: whatever codes a season's awards carry (MVP, DPOY, All-NBA teams, Coach of the Year,
All-Defensive and All-Rookie teams...) appear, in a familiar order where the code is known and by name after that. A
coach's award names the coach (``coach_id``/``coach_name``) instead of a player.

A player's season row in the saved stats holds his whole season, with every team he played for. A season split by a
trade is shared between those teams by the games he played for each (read from the season's schedule); its numbers
count toward each team's career totals in that proportion, but it is never one team's single-season record.
"""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path
from typing import Any

from .season_expectations import biggest_surprise
from . import honors
from .research import ESPN_TEAM_ID_TO_ABBREV

# Awards in the order a record book lists them; codes not named here follow, by label.
AWARD_ORDER = (
    "MVP", "FMVP", "DPOY", "ROTY", "ROY", "SMOY", "MIP", "COY",
    "ALL_NBA_1", "ALL_NBA_2", "ALL_NBA_3", "ALL_DEF_1", "ALL_DEF_2", "ALL_ROOKIE_1", "ALL_ROOKIE_2",
    "POTM", "POTW", "ROTM",   # in-season honors (honors.py)
)
# Team awards share one group in the record book ("All-NBA" holds the First, Second and Third Teams).
AWARD_GROUPS = {
    "ALL_NBA": "All-NBA",
    "ALL_DEF": "All-Defensive",
    "ALL_ROOKIE": "All-Rookie",
}
TEAM_ORDINALS = {"1": "First", "2": "Second", "3": "Third"}
FALLBACK_LABELS = {
    "MVP": "Most Valuable Player", "FMVP": "Finals MVP", "DPOY": "Defensive Player of the Year",
    "ROTY": "Rookie of the Year", "ROY": "Rookie of the Year", "SMOY": "Sixth Man of the Year",
    "MIP": "Most Improved Player", "COY": "Coach of the Year",
}
SHORT_LABELS = {
    "MVP": "MVP", "FMVP": "Finals MVP", "DPOY": "Defensive Player", "ROTY": "Rookie", "ROY": "Rookie",
    "SMOY": "Sixth Man", "MIP": "Most Improved", "COY": "Coach",
}

ROUND_ORDER = ("first_round", "conference_semifinals", "conference_finals", "finals")
# How far a team went, best last. The number is used for sorting and for counting playoff appearances (2 or more).
RESULTS = {
    0: "Missed playoffs",
    1: "Out in play-in",
    2: "Lost in first round",
    3: "Lost in second round",
    4: "Lost in conference finals",
    5: "Lost in Finals",
    6: "Won title",
}

# Franchise leaders and league records.
FRANCHISE_STATS = ("points", "rebounds", "assists", "games")
LEAGUE_STATS = ("points", "rebounds", "assists", "steals", "blocks", "fg3m")
LEADERS_LIMIT = 10
TEAM_SEASONS_LIMIT = 5
# A player qualifies for a per-game season record by playing 70% of the season's games (58 of 82).
QUALIFYING_SHARE = 0.7


# --------------------------------------------------------------------------------------------------- the seasons


def _season_start(label: Any) -> int | None:
    head = str(label or "").split("-")[0]
    return int(head) if head.isdigit() else None


def live_season_finished(save: dict[str, Any]) -> bool:
    """True once the live season's Finals are over (and before the rollover moves it into the history)."""
    label = str((save.get("meta") or {}).get("season") or "")
    start = _season_start(label)
    playoffs = save.get("playoff_state") or {}
    if start is None or playoffs.get("status") != "completed" or not playoffs.get("champion_team_id"):
        return False
    year = str(playoffs.get("year") or "")
    return not year or year == str(start + 1)


def finished_seasons(save: dict[str, Any], save_path: str | Path | None = None) -> list[dict[str, Any]]:
    """Every finished season, oldest first, each with: season, team_records, player_season_stats, playoff_state,
    finals_mvp, awards and schedule_games (the regular-season games, for sharing a traded player's season)."""
    from .season_archive import SCHEDULE_MARKER, archived_tables, full_season_history

    schedules = save.get("season_schedules") or {}

    def schedule_games(label: str) -> list[dict[str, Any]]:
        schedule = schedules.get(label) or {}
        if isinstance(schedule, dict) and SCHEDULE_MARKER in schedule:
            return list(archived_tables(save_path, save, label).get("schedule_games") or [])
        return list(schedule.get("games") or []) if isinstance(schedule, dict) else []

    all_awards = [award for award in save.get("league_awards") or [] if isinstance(award, dict)]
    seasons: list[dict[str, Any]] = []
    seen: set[str] = set()
    for entry in full_season_history(save_path, save):
        label = str(entry.get("season") or "")
        if not label or label in seen:
            continue
        seen.add(label)
        awards = entry.get("awards") or [award for award in all_awards if award.get("season") == label]
        seasons.append({
            "season": label,
            "team_records": entry.get("team_records") or {},
            "player_season_stats": entry.get("player_season_stats") or {},
            "playoff_state": entry.get("playoff_state") or {},
            "finals_mvp": entry.get("finals_mvp"),
            "awards": list(awards),
            "schedule_games": schedule_games(label),
        })
    label = str((save.get("meta") or {}).get("season") or "")
    if label and label not in seen and live_season_finished(save):
        seasons.append({
            "season": label,
            "team_records": save.get("team_records") or {},
            "player_season_stats": save.get("player_season_stats") or {},
            "playoff_state": save.get("playoff_state") or {},
            "finals_mvp": save.get("finals_mvp"),
            "awards": [award for award in all_awards if award.get("season") == label],
            "schedule_games": schedule_games(label),
        })
    return sorted(seasons, key=lambda row: _season_start(row["season"]) or 0)


# ------------------------------------------------------------------------------------------------------ playoffs


def playoff_results(playoff_state: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """{team_id: {"rank": 0-6, "result": words, "seed": int | None}} for every team the postseason touched."""
    out: dict[str, dict[str, Any]] = {}
    seeds: dict[str, int] = {}
    for _conference, table in (playoff_state.get("locked_seeds") or {}).items():
        for seed, team_id in (table or {}).items():
            if str(seed).isdigit() and team_id:
                seeds[str(team_id)] = int(seed)
    for _conference, play_in in (playoff_state.get("play_in") or {}).items():
        play_in = play_in or {}
        for seed_key, seed in (("seed_7_team_id", 7), ("seed_8_team_id", 8)):
            if play_in.get(seed_key):
                seeds[str(play_in[seed_key])] = seed
        for _position, team_id in (play_in.get("teams") or {}).items():
            if team_id:
                out.setdefault(str(team_id), {"rank": 1})
    for series in playoff_state.get("series") or []:
        round_name = str(series.get("round") or "")
        if round_name not in ROUND_ORDER:
            continue
        reached = ROUND_ORDER.index(round_name) + 2
        winner = str(series.get("winner_team_id") or "")
        for team_id in series.get("team_ids") or []:
            team_id = str(team_id)
            rank = reached
            if round_name == "finals" and team_id == winner and series.get("status") == "completed":
                rank = 6
            if rank > out.get(team_id, {}).get("rank", -1):
                out[team_id] = {"rank": rank}
    champion = str(playoff_state.get("champion_team_id") or "")
    if champion:
        out[champion] = {"rank": 6}
    for team_id, row in out.items():
        row["result"] = RESULTS[row["rank"]]
        row["seed"] = seeds.get(team_id) if row["rank"] >= 2 else None
    return out


def finals_series(playoff_state: dict[str, Any]) -> dict[str, Any] | None:
    for series in playoff_state.get("series") or []:
        if series.get("round") == "finals":
            return series
    return None


# ------------------------------------------------------------------------------------------------------- awards


def award_code(award: dict[str, Any]) -> str:
    return str(award.get("award") or award.get("code") or "").strip().upper()


def award_group(code: str) -> tuple[str, str | None]:
    """(group code, team ordinal) for a team award ("ALL_NBA_1" -> ("ALL_NBA", "1")); (code, None) otherwise."""
    for group in AWARD_GROUPS:
        if code.startswith(group + "_"):
            return group, code[len(group) + 1:]
    return code, None


def award_sort_key(code: str, label: str) -> tuple[int, str]:
    group, _ordinal = award_group(code)
    for index, known in enumerate(AWARD_ORDER):
        if known == code or award_group(known)[0] == group and group in AWARD_GROUPS:
            return index, code
    return len(AWARD_ORDER), label or code


def award_person(award: dict[str, Any]) -> dict[str, Any]:
    """Who won it: a player, a coach (Coach of the Year names a coach) or, failing both, the team."""
    if award.get("coach_id") or award.get("coach_name"):
        return {"kind": "coach", "id": str(award.get("coach_id") or ""), "name": str(award.get("coach_name") or award.get("name") or "")}
    if award.get("player_id") or award.get("player_name"):
        return {"kind": "player", "id": str(award.get("player_id") or ""), "name": str(award.get("player_name") or award.get("name") or "")}
    return {"kind": "team", "id": str(award.get("team_id") or ""), "name": str(award.get("team_name") or award.get("team_abbrev") or "")}


def _newest_first(row: dict[str, Any]) -> int:
    """Sort key putting a later week or month first (season awards have no start: 0)."""
    return -int(str(row.get("start") or "0").replace("-", ""))


def season_awards(season: dict[str, Any]) -> list[dict[str, Any]]:
    """A season's awards as plain rows, with the Finals MVP added from the season's own record when the awards list
    does not carry it."""
    awards = [award for award in season.get("awards") or [] if isinstance(award, dict) and award_code(award)]
    finals_mvp = season.get("finals_mvp")
    if isinstance(finals_mvp, dict) and finals_mvp.get("player_id") and not any(award_code(a) == "FMVP" for a in awards):
        awards.append({**finals_mvp, "award": "FMVP", "label": "Finals MVP", "stat_line": finals_mvp.get("finals_line")})
    return awards


# ------------------------------------------------------------------------------------------------------- helpers


def _number(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _team_games(records: dict[str, Any]) -> int:
    return max((int(_number(row.get("wins"))) + int(_number(row.get("losses"))) for row in records.values() if isinstance(row, dict)), default=0)


def _win_pct(wins: int, losses: int) -> float:
    return round(wins / (wins + losses), 3) if wins + losses else 0.0


def _split_shares(row: dict[str, Any], game_teams: dict[str, set[str]], abbrev_to_id: dict[str, str]) -> dict[str, float]:
    """{team_id: share of his games} for a season played for more than one team (empty when it can't be told)."""
    teams = [abbrev_to_id[abbrev] for abbrev in row.get("team_abbrevs") or [] if abbrev in abbrev_to_id]
    if len(teams) < 2:
        return {}
    counts: dict[str, int] = defaultdict(int)
    last = ""
    for game_id in row.get("game_ids") or []:
        both = game_teams.get(str(game_id)) or set()
        mine = [team for team in teams if team in both]
        if len(mine) == 1:
            last = mine[0]
        elif not last:
            continue   # a game between his two teams before any other: whose side he was on can't be told yet
        counts[last] += 1
    total = sum(counts.values())
    return {team: count / total for team, count in counts.items()} if total else {}


# ------------------------------------------------------------------------------------------------------ the book


def build_record_book(
    save: dict[str, Any],
    teams: list[dict[str, Any]],
    save_path: str | Path | None = None,
    *,
    leaders_limit: int = LEADERS_LIMIT,
) -> dict[str, Any]:
    meta = save.get("meta") or {}
    user_team_id = str(meta.get("user_team_id") or "")
    team_by_id = {str(team.get("id")): team for team in teams if team.get("id")}
    abbrev_to_id = {str(team.get("abbrev")): str(team.get("id")) for team in teams if team.get("abbrev")}

    def team_ref(team_id: Any, fallback_abbrev: Any = "") -> dict[str, Any]:
        team = team_by_id.get(str(team_id or ""), {})
        abbrev = str(team.get("abbrev") or fallback_abbrev or str(team_id or "").replace("team_", "").upper())
        return {"id": str(team_id or team.get("id") or ""), "abbrev": abbrev, "name": str(team.get("name") or abbrev)}

    def surprise_row(label: str, records: dict[str, Any]) -> dict[str, Any] | None:
        best = biggest_surprise(save, label, records)
        return {"team": team_ref(best["team_id"]), "wins": best["wins"], "forecast": best["forecast"],
                "diff": best["diff"]} if best else None

    seasons = finished_seasons(save, save_path)

    champions: list[dict[str, Any]] = []
    award_rows: list[dict[str, Any]] = []
    award_types: dict[str, dict[str, Any]] = {}
    franchise_seasons: dict[str, list[dict[str, Any]]] = defaultdict(list)
    career: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    single: dict[str, list[dict[str, Any]]] = defaultdict(list)
    league_rows: list[dict[str, Any]] = []
    team_season_rows: list[dict[str, Any]] = []
    resume_awards: list[dict[str, Any]] = []

    for season in seasons:
        label = season["season"]
        records = season["team_records"]
        playoffs = season["playoff_state"]
        results = playoff_results(playoffs)
        season_games = _team_games(records)

        # Champions and the Finals.
        champion_id = str(playoffs.get("champion_team_id") or "")
        series = finals_series(playoffs)
        if champion_id:
            runner_up = ""
            score = ""
            if series:
                runner_up = next((str(team) for team in series.get("team_ids") or [] if str(team) != champion_id), "")
                wins = series.get("wins") or {}
                score = f"{int(_number(wins.get(champion_id)))}–{int(_number(wins.get(runner_up)))}" if runner_up else ""
            champ_record = records.get(champion_id) or {}
            finals_mvp = next((award for award in season_awards(season) if award_code(award) == "FMVP"), None)
            champions.append({
                "season": label,
                "champion": team_ref(champion_id),
                "wins": int(_number(champ_record.get("wins"))),
                "losses": int(_number(champ_record.get("losses"))),
                "seed": (results.get(champion_id) or {}).get("seed"),
                "runner_up": team_ref(runner_up) if runner_up else None,
                "series": score,
                "surprise": surprise_row(label, records),
                "finals_mvp": {**award_person(finals_mvp), "team": team_ref(finals_mvp.get("team_id"), finals_mvp.get("team_abbrev"))} if finals_mvp else None,
            })

        # Awards.
        for award in season_awards(season):
            code = award_code(award)
            group, ordinal = award_group(code)
            label_text = str(award.get("label") or FALLBACK_LABELS.get(code) or code.replace("_", " ").title())
            group_label = AWARD_GROUPS.get(group) or label_text
            kind = award_person(award)["kind"]
            award_types.setdefault(group, {
                "code": group,
                "label": group_label,
                "short": SHORT_LABELS.get(group, group_label),
                "team_award": group in AWARD_GROUPS,
                "kind": kind,
                "order": award_sort_key(code, label_text),
            })
            line = award.get("stat_line") or {}
            row = {
                "season": label,
                "code": code,
                "group": group,
                "label": label_text,
                "team_rank": TEAM_ORDINALS.get(ordinal or "", ordinal) if ordinal else None,
                **award_person(award),
                "team": team_ref(award.get("team_id"), award.get("team_abbrev")),
                "line": {key: line.get(key) for key in ("pts", "reb", "ast", "gp") if line.get(key) is not None},
            }
            award_rows.append(row)
            if user_team_id and row["team"]["id"] == user_team_id:
                resume_awards.append(row)

        # Every team's season.
        for team_id, record in records.items():
            if not isinstance(record, dict):
                continue
            wins, losses = int(_number(record.get("wins"))), int(_number(record.get("losses")))
            outcome = results.get(str(team_id)) or {"rank": 0, "result": RESULTS[0], "seed": None}
            row = {
                "season": label,
                "team": team_ref(team_id, record.get("team_abbrev")),
                "wins": wins,
                "losses": losses,
                "win_pct": _win_pct(wins, losses),
                "seed": outcome.get("seed"),
                "rank": outcome["rank"],
                "result": outcome["result"],
            }
            franchise_seasons[str(team_id)].append(row)
            if wins + losses:
                team_season_rows.append(row)

        # Players: franchise totals, single seasons, league records.
        game_teams: dict[str, set[str]] = {}
        for game in season.get("schedule_games") or []:
            ids = {abbrev_to_id.get(ESPN_TEAM_ID_TO_ABBREV.get(str(game.get(key)), ""), "") for key in ("homeTeamId", "awayTeamId")}
            ids.discard("")
            if game.get("externalGameId") and ids:
                game_teams[str(game["externalGameId"])] = ids
        qualifying = max(1, int(season_games * QUALIFYING_SHARE)) if season_games else 1
        for player_id, stats in (season.get("player_season_stats") or {}).items():
            if not isinstance(stats, dict):
                continue
            games = int(_number(stats.get("games")))
            if games <= 0:
                continue
            name = str(stats.get("player_name") or player_id)
            abbrevs = [abbrev for abbrev in stats.get("team_abbrevs") or [] if abbrev]
            final_team = str(stats.get("team_id") or abbrev_to_id.get(str(stats.get("team_abbrev") or ""), ""))
            totals = {key: _number(stats.get(key)) for key in ("points", "rebounds", "assists", "steals", "blocks", "fg3m")}
            if len(set(abbrevs)) <= 1:
                shares = {final_team: 1.0} if final_team else {}
            else:
                shares = _split_shares(stats, game_teams, abbrev_to_id)
            for team_id, share in shares.items():
                entry = career[team_id].setdefault(str(player_id), {
                    "player_id": str(player_id), "name": name, "seasons": 0, "first": label, "last": label,
                    "games": 0.0, "points": 0.0, "rebounds": 0.0, "assists": 0.0,
                })
                entry["name"] = name
                entry["seasons"] += 1
                entry["last"] = label
                entry["games"] += games * share
                for key in ("points", "rebounds", "assists"):
                    entry[key] += totals[key] * share
            if len(shares) == 1 and shares.get(final_team) == 1.0:
                single[final_team].append({
                    "player_id": str(player_id), "name": name, "season": label, "games": games,
                    **{key: int(round(totals[key])) for key in ("points", "rebounds", "assists")},
                })
            if games >= qualifying:
                league_rows.append({
                    "player_id": str(player_id), "name": name, "season": label,
                    "team": team_ref(final_team, stats.get("team_abbrev")), "teams": len(set(abbrevs)) or 1,
                    "games": games,
                    **{key: round(totals[key] / games, 1) for key in LEAGUE_STATS},
                })

    def top_union(rows: list[dict[str, Any]], keys: tuple[str, ...], limit: int) -> list[dict[str, Any]]:
        """The rows that are in the top ``limit`` of at least one stat (a table sorted by any of them shows its true
        top ``limit`` first)."""
        chosen: dict[int, dict[str, Any]] = {}
        for key in keys:
            ranked = sorted(rows, key=lambda row: (-_number(row.get(key)), str(row.get("name")), str(row.get("season", ""))))
            for row in ranked[:limit]:
                chosen[id(row)] = row
        return sorted(chosen.values(), key=lambda row: (-_number(row.get(keys[0])), str(row.get("name")), str(row.get("season", ""))))

    # In-season honors (honors.py): every week's and month's winner, the season being played included. Each row has
    # its span ("when") and conference, and its own table in the book.
    for award in honors.awards(save):
        code = str(award.get("kind") or "")
        award_types.setdefault(code, {
            "code": code, "label": honors.LABELS[code], "short": honors.LABELS[code], "team_award": False,
            "period": True, "kind": "player", "order": award_sort_key(code, honors.LABELS[code]),
        })
        row = {
            "season": award["season"], "code": code, "group": code, "label": honors.LABELS[code], "team_rank": None,
            "kind": "player", "id": str(award.get("player_id") or ""), "name": str(award.get("player_name") or ""),
            "team": team_ref(award.get("team_id"), award.get("team_abbrev")),
            "line": {"pts": award.get("points"), "reb": award.get("rebounds"), "ast": award.get("assists"),
                     "gp": award.get("games")},
            "when": honors.span_name(award), "start": award["start"], "conference": award["conference"],
        }
        award_rows.append(row)
        if user_team_id and row["team"]["id"] == user_team_id:
            resume_awards.append(row)

    franchises = []
    for team in sorted(teams, key=lambda item: str(item.get("abbrev") or "")):
        team_id = str(team.get("id") or "")
        rows = franchise_seasons.get(team_id, [])
        played = [row for row in rows if row["wins"] + row["losses"]]
        best = max(played, key=lambda row: (row["win_pct"], row["wins"], -(_season_start(row["season"]) or 0)), default=None)
        worst = min(played, key=lambda row: (row["win_pct"], row["wins"], -(_season_start(row["season"]) or 0)), default=None)
        careers = []
        for entry in career.get(team_id, {}).values():
            careers.append({**entry, **{key: int(round(entry[key])) for key in FRANCHISE_STATS}})
        franchises.append({
            "team": team_ref(team_id),
            "seasons": sorted(rows, key=lambda row: _season_start(row["season"]) or 0, reverse=True),
            "titles": sum(1 for row in rows if row["rank"] == 6),
            "finals": sum(1 for row in rows if row["rank"] >= 5),
            "playoffs": sum(1 for row in rows if row["rank"] >= 2),
            "title_seasons": [row["season"] for row in rows if row["rank"] == 6],
            "best": best,
            "worst": worst,
            "career_leaders": top_union(careers, FRANCHISE_STATS, leaders_limit),
            "season_leaders": top_union(single.get(team_id, []), FRANCHISE_STATS, leaders_limit),
        })

    # The user's résumé: every finished season they ran their team.
    resume_seasons = sorted(franchise_seasons.get(user_team_id, []), key=lambda row: _season_start(row["season"]) or 0, reverse=True) if user_team_id else []
    wins = sum(row["wins"] for row in resume_seasons)
    losses = sum(row["losses"] for row in resume_seasons)
    resume = {
        "team": team_ref(user_team_id) if user_team_id else None,
        "seasons": resume_seasons,
        "totals": {
            "seasons": len(resume_seasons),
            "wins": wins,
            "losses": losses,
            "win_pct": _win_pct(wins, losses),
            "playoffs": sum(1 for row in resume_seasons if row["rank"] >= 2),
            "finals": sum(1 for row in resume_seasons if row["rank"] >= 5),
            "titles": sum(1 for row in resume_seasons if row["rank"] == 6),
        },
        "awards": sorted(resume_awards, key=lambda row: (-(_season_start(row["season"]) or 0), award_sort_key(row["code"], row["label"]), _newest_first(row))),
    }

    by_pct = sorted(team_season_rows, key=lambda row: (-row["win_pct"], -row["wins"], row["season"], row["team"]["abbrev"]))
    worst_first = sorted(team_season_rows, key=lambda row: (row["win_pct"], row["wins"], row["season"], row["team"]["abbrev"]))
    title_counts = sorted(
        ({"team": franchise["team"], "titles": franchise["titles"], "seasons": franchise["title_seasons"]} for franchise in franchises if franchise["titles"]),
        key=lambda row: (-row["titles"], row["team"]["abbrev"]),
    )

    return {
        "season": str(meta.get("season") or ""),
        "seasons": [season["season"] for season in seasons],
        "user_team_id": user_team_id,
        "champions": sorted(champions, key=lambda row: _season_start(row["season"]) or 0, reverse=True),
        "titles": title_counts,
        "award_types": [
            {key: value for key, value in item.items() if key != "order"}
            for item in sorted(award_types.values(), key=lambda item: item["order"])
        ],
        "awards": sorted(award_rows, key=lambda row: (-(_season_start(row["season"]) or 0), award_sort_key(row["code"], row["label"]), _newest_first(row), row["name"])),
        "franchises": franchises,
        "league": {
            "player_seasons": top_union(league_rows, LEAGUE_STATS, leaders_limit),
            "best_teams": by_pct[:TEAM_SEASONS_LIMIT],
            "worst_teams": worst_first[:TEAM_SEASONS_LIMIT],
        },
        "resume": resume,
    }
