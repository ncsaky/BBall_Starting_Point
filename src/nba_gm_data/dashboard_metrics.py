"""Season-start references and live award-watch rankings, separate from award results."""

import math
from collections import defaultdict
from datetime import date, timedelta
from typing import Any


# ---- The MVP vote (S2-MVP-INJURIES, 2026-12-01) ----------------------------------------------------------------------
# Real voters judge the season, not the player's ratings: production with efficiency, on a winning team, and they tire
# of giving it to the same player. The old vote added up points, assists and rebounds (no efficiency, turnovers or
# defence), the player's overall rating, and 17 x his team's winning share in a straight line. That let a high-volume
# star on a 36-win team win (two of today's engine's ten seasons, 2026-11-29 run) and let small record gaps between good
# teams decide close races. Checked on the three ten-season runs and on the real 2025-26 season (Gilgeous-Alexander
# first by 3.8 points); see docs/agents/tasks/s2-mvp-injuries.md.
#
# Production: Hollinger's Game Score per game (points and made shots, minus misses and turnovers, plus rebounds, assists,
# steals and blocks), the same measure as Finals MVP. Rebounds count 0.4 (box scores do not split them).
# Team: an S-shaped credit worth up to MVP_TEAM_CREDIT Game Score points. Real MVPs come from good teams (the only
# sub-.500 winner was 1976), but among good teams the better player wins: a .550 team earns half the credit, .650 earns
# 5.3, .750 earns 5.9. So team record counts less among contenders and more against a star on a losing team.
# Voter fatigue: since 1980 eleven players won two straight and only Bird won the third, so a player going for a third
# straight loses MVP_THIRD_STRAIGHT points; a defending MVP also loses half of any drop in his Game Score per game from
# his MVP season (voters compare him with his own last year).
MVP_TEAM_CREDIT = 6.0
MVP_TEAM_MIDPOINT = 0.55
MVP_TEAM_SPREAD = 0.05
MVP_AVAILABILITY_MAX = 2.0         # games played: up to 2 points (full at 70 games)
MVP_THIRD_STRAIGHT = 2.5
MVP_DECLINE_SHARE = 0.5
# Before a season's first game (the award watch's preseason list only): Game Score per game estimated from the rating.
MVP_PRESEASON_PER_OVERALL = 0.6


def game_score_totals(totals: dict[str, Any]) -> float:
    """Hollinger's Game Score summed over a season's totals (fouls not recorded; rebounds at 0.4)."""
    get = lambda key: float(totals.get(key) or 0.0)  # noqa: E731
    return (get("points") + 0.4 * get("fgm") - 0.7 * get("fga") - 0.4 * (get("fta") - get("ftm")) + 0.4 * get("rebounds")
            + get("steals") + 0.7 * get("assists") + 0.7 * get("blocks") - get("turnovers"))


def game_score_per_game(totals: dict[str, Any]) -> float:
    games = int(totals.get("games") or 0)
    return game_score_totals(totals) / games if games else 0.0


def mvp_team_credit(win_pct: float) -> float:
    return MVP_TEAM_CREDIT / (1.0 + math.exp(-(float(win_pct) - MVP_TEAM_MIDPOINT) / MVP_TEAM_SPREAD))


def mvp_base_score(totals: dict[str, Any], win_pct: float, overall: float | None = None) -> float:
    """The MVP and All-NBA score before voter fatigue: Game Score per game, team credit, games played."""
    games = int(totals.get("games") or 0)
    production = game_score_per_game(totals) if games else (float(overall or 50.0) - 50.0) * MVP_PRESEASON_PER_OVERALL
    return production + mvp_team_credit(win_pct) + min(MVP_AVAILABILITY_MAX, games / 35.0)


# ---- All-NBA: how good he is, not only his box score (ALL-NBA-AND-MAX, 2026-12-11) ----------------------------------
# The All-NBA vote was the MVP score alone (Game Score, team credit, games). In the user's save that put Julius Randle,
# 66th in the league by the game's own ratings, on the 2027-28 First Team: 7th in Game Score among the players who met
# the 65-game rule, on a 53-win team. Real voters also judge how good a player is. The game's measure of that is his
# overall rating, fitted to multi-year impact (Basketball Index's O- and D-LEBRON) blended with the analysts' order
# (ESPN, The Ringer, Nerd Sesh); it ranks the top 160 players as on-court value does (correlation 0.99).
# Evidence (docs/agents/tasks/all-nba-and-max.md): on eight real seasons (2018-19 to 2025-26, players still in the
# league in 2026) the box-score vote picked 103 of the 115 real All-NBA players; the ones it missed are defenders and
# high-impact veterans with modest box scores (Gobert, Chris Paul, Holmgren, Siakam). Every real 2025-26 All-NBA player
# is in the game's top 30 by rating (the First Team 1st-7th). Fitting the weight to the real teams' order (First,
# Second, Third, left out) with each player's rating in a fresh 2026 save: best at 0.8-1.2 points of Game Score per
# rating point on 2025-26 alone (the season the ratings describe), 0.7 with 2024-25 added; every value from 0.1 to 2.0
# picks the same 14 of 2025-26's 15 and places 10 on the right team (8 without the rating).
ALL_NBA_QUALITY_WEIGHT = 0.8     # Game Score points per point of overall rating
ALL_NBA_QUALITY_CENTRE = 70.0    # an All-NBA-level rating (2025-26's real teams: 68-79): the credit is 0 there


def all_nba_quality_credit(overall: float | None) -> float:
    """The All-NBA vote's credit for how good he is: ``ALL_NBA_QUALITY_WEIGHT`` per point of overall rating above
    ``ALL_NBA_QUALITY_CENTRE`` (negative below it)."""
    return ALL_NBA_QUALITY_WEIGHT * (float(50.0 if overall is None else overall) - ALL_NBA_QUALITY_CENTRE)


def all_nba_base_score(totals: dict[str, Any], win_pct: float, overall: float | None) -> float:
    """The All-NBA score before the vote's seeded noise: the MVP score without voter fatigue (``mvp_base_score``) plus
    the credit for his overall rating (``all_nba_quality_credit``)."""
    return mvp_base_score(totals, win_pct, overall) + all_nba_quality_credit(overall)


def mvp_fatigue(totals: dict[str, Any], straight_wins: int, last_mvp_game_score: float | None) -> float:
    """Points a past winner loses with the voters: a drop from his last MVP season, and a third straight."""
    if straight_wins <= 0 or not int(totals.get("games") or 0):
        return 0.0
    penalty = 0.0
    if last_mvp_game_score is not None:
        penalty += max(0.0, float(last_mvp_game_score) - game_score_per_game(totals)) * MVP_DECLINE_SHARE
    if straight_wins >= 2:
        penalty += MVP_THIRD_STRAIGHT
    return penalty


def _previous_label(season: str) -> str:
    start = int(str(season)[:4]) - 1
    return f"{start}-{str(start + 1)[-2:]}"


def mvp_streaks(save: dict[str, Any], season: str) -> dict[str, tuple[int, float | None]]:
    """{player_id: (MVPs won in the seasons straight before `season`, Game Score per game in the last of them)}."""
    winners = {str(row.get("season")): row for row in save.get("league_awards", []) or [] if row.get("award") == "MVP"}
    out: dict[str, tuple[int, float | None]] = {}
    label = _previous_label(season)
    last = winners.get(label)
    if not last or not last.get("player_id"):
        return out
    player_id, count = last["player_id"], 0
    while (winners.get(label) or {}).get("player_id") == player_id:
        count += 1
        label = _previous_label(label)
    score = last.get("game_score")
    out[player_id] = (count, float(score) if score is not None else None)
    return out


# The award watch's preseason ranking fades out as the team plays (MISSED-GAMES-1202): mostly preseason in the first
# weeks, even at about 17 games, mostly this season's play by 27 (a third of the year), gone by 41 (half of the year).
AWARD_PRESEASON_FADE = ((0, 1.0), (7, 0.75), (17, 0.5), (27, 0.25), (41, 0.0))


def award_preseason_weight(team_games: int) -> float:
    """Share of an award-watch score that still comes from the preseason ranking after this many team games."""
    games = max(0, int(team_games))
    for (lo, lo_w), (hi, hi_w) in zip(AWARD_PRESEASON_FADE, AWARD_PRESEASON_FADE[1:]):
        if games <= hi:
            return lo_w + (hi_w - lo_w) * (games - lo) / (hi - lo)
    return 0.0


def blend_with_preseason(score: float, baseline_score: float | None, team_games: int) -> float:
    """This season's award score pulled toward the preseason score, by how few games the team has played."""
    if baseline_score is None:
        return score
    weight = award_preseason_weight(team_games)
    return weight * float(baseline_score) + (1.0 - weight) * score


def award_score(award: str, ratings: dict[str, Any], totals: dict[str, Any], win_pct: float) -> float:
    games = max(1, int(totals.get("games") or 0))
    def pg(key: str) -> float:
        return float(totals.get(key) or 0) / games
    overall = float(ratings.get("overall") or 50)
    if award == "DPOY":
        return float(ratings.get("defense") or overall) * .58 + float(ratings.get("rim_deterrence") or overall) * .55 + pg("blocks") * 3.2 + pg("steals") * 2.6 + win_pct * 5
    if award == "ROTY":
        return pg("points") * 1.18 + pg("assists") * .92 + pg("rebounds") * .72 + overall * .48 + pg("minutes") * .18
    return mvp_base_score(totals, win_pct, overall)


def build_award_baselines(active: dict[str, Any], save: dict[str, Any]) -> dict[str, Any]:
    from .save import CANONICAL_SEASON, is_rookie_for_awards, player_attribute_summary

    season = str((save.get("meta") or {}).get("season") or CANONICAL_SEASON)
    previous = next((item for item in reversed(save.get("season_history", [])) if str(item.get("season") or "") < season), {})
    prior_stats = previous.get("player_season_stats") or {}
    previous_awards = {(row.get("award"), row.get("player_id")): float(row.get("score") or 0) for row in previous.get("awards", [])}
    players = [p for p in active.get("players", []) if p.get("team_id")]
    attributes = {p["id"]: player_attribute_summary(active, p["id"]) for p in players}
    strengths = defaultdict(list)
    for player in players:
        strengths[player["team_id"]].append(float(attributes[player["id"]].get("overall") or 50))
    team_strength = {team: sum(sorted(values, reverse=True)[:8]) / min(8, len(values)) for team, values in strengths.items()}
    mean_strength = sum(team_strength.values()) / max(1, len(team_strength))
    result = {}
    for award in ("MVP", "DPOY", "ROTY"):
        scores = {}
        for player in players:
            if award == "ROTY" and not is_rookie_for_awards(player, season, save):
                continue
            ratings = attributes[player["id"]]
            expected_win_pct = max(.2, min(.8, .5 + (team_strength[player["team_id"]] - mean_strength) / 50))
            totals = prior_stats.get(player["id"], {})
            # New leagues and rookies have no vote history: use their preseason rating proxy.
            proxy = award_score(award, ratings, totals, expected_win_pct)
            age = float(player.get("age") or 27)
            growth = max(.92, min(1.08, 1 + (26 - age) * .006))
            prior_votes = previous_awards.get((award, player["id"]), proxy)
            scores[player["id"]] = prior_votes * growth * (.85 + .3 * expected_win_pct)
        ordered = sorted(scores, key=lambda player_id: (-scores[player_id], player_id))
        result[award] = {player_id: {"rank": index + 1, "score": round(scores[player_id], 3)} for index, player_id in enumerate(ordered)}
    return result


AWARD_CARD_STATS = ("points", "rebounds", "assists", "steals", "blocks")


def award_watch_payload(rows: list[dict[str, Any]], save: dict[str, Any],
                        active: dict[str, Any] | None = None) -> dict[str, list[dict[str, Any]]]:
    """The award races "if the vote were today": MVP, DPOY and ROTY (with last week's ranks), and Sixth Man, Most
    Improved, Coach and Executive of the Year (see vote_races_payload; the last three need `active`)."""
    races = _award_watch_core(rows, save)
    races.update(vote_races_payload(rows, save, active))
    return races


def _award_watch_core(rows: list[dict[str, Any]], save: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    season = str((save.get("meta") or {}).get("season") or "")
    baselines = (save.get("award_preseason_baselines") or {}).get(season, {})
    records = save.get("team_records") or {}
    totals = save.get("player_season_stats") or {}
    season_has_games = any(int(item.get("games") or 0) for item in totals.values())
    current_date = str((save.get("state") or {}).get("current_date") or "")[:10]
    try:
        previous_week_date = (date.fromisoformat(current_date) - timedelta(days=7)).isoformat()
    except ValueError:
        previous_week_date = ""
    races = {}
    streaks = mvp_streaks(save, season) if season else {}
    for award in ("MVP", "DPOY", "ROTY"):
        candidates = []
        for row in rows:
            if award == "ROTY" and not row.get("rookie"):
                continue
            record = records.get(row["team_id"], {})
            games = int(record.get("wins") or 0) + int(record.get("losses") or 0)
            baseline = baselines.get(award, {}).get(row["player_id"])
            player_totals = totals.get(row["player_id"], {})
            score = award_score(award, row.get("award_ratings", row["values"]), player_totals, float(record.get("wins") or 0) / games if games else .5)
            if award == "MVP" and row["player_id"] in streaks:
                score -= mvp_fatigue(player_totals, *streaks[row["player_id"]])   # the same voter fatigue as the vote
            if not season_has_games:
                score = (baseline or {}).get("score", score)
            else:
                score = blend_with_preseason(score, (baseline or {}).get("score"), games)
            candidates.append({key: row[key] for key in ("player_id", "player_name", "headshot_url", "team_id", "team_abbrev")})
            values = row.get("values") or {}
            played = int(player_totals.get("games") or 0) > 0
            candidates[-1].update(
                score=score,
                season_start_rank=(baseline or {}).get("rank"),
                _award_ratings=row.get("award_ratings", row.get("values", {})),
                # Display only (the award cards' stat line): ratings always, per-game numbers once he has played.
                stats={
                    "overall": values.get("overall"),
                    "defense": values.get("defense"),
                    **({key: values.get(key) for key in AWARD_CARD_STATS} if played else {}),
                },
            )
        candidates.sort(key=lambda row: (-row["score"], row["player_id"]))
        previous_ranks = _award_ranks_as_of(award, candidates, save, previous_week_date)
        for rank, row in enumerate(candidates, 1):
            row["rank"] = rank
            previous_rank = previous_ranks.get(row["player_id"])
            row["previous_week_rank"] = previous_rank
            row["rank_change"] = previous_rank - rank if previous_rank is not None else None
            row.pop("_award_ratings", None)
        races[award] = candidates[:10]
    return races


def _award_ranks_as_of(
    award: str,
    candidates: list[dict[str, Any]],
    save: dict[str, Any],
    cutoff: str,
) -> dict[str, int]:
    """Rank this week's candidates using only games completed by the prior week."""
    season = str((save.get("meta") or {}).get("season") or "")
    preseason = ((save.get("award_preseason_baselines") or {}).get(season) or {}).get(award, {})
    if not cutoff:
        return {player_id: int(entry.get("rank") or 0) for player_id, entry in preseason.items() if entry.get("rank")}

    player_logs = [
        log for log in save.get("player_game_logs", []) or []
        if str(log.get("date") or "")[:10] and str(log.get("date") or "")[:10] <= cutoff
    ]
    if not player_logs:
        return {player_id: int(entry.get("rank") or 0) for player_id, entry in preseason.items() if entry.get("rank")}

    prior_totals: dict[str, dict[str, float]] = defaultdict(lambda: {
        "games": 0.0, "minutes": 0.0, "points": 0.0, "rebounds": 0.0,
        "assists": 0.0, "steals": 0.0, "blocks": 0.0,
    })
    prior_team: dict[str, str] = {}
    for log in sorted(player_logs, key=lambda item: (str(item.get("date") or ""), str(item.get("id") or ""))):
        player_id = str(log.get("player_id") or "")
        if not player_id:
            continue
        prior_totals[player_id]["games"] += 1
        for stat in ("minutes", "points", "rebounds", "assists", "steals", "blocks"):
            prior_totals[player_id][stat] += float(log.get(stat) or 0.0)
        if log.get("team_id"):
            prior_team[player_id] = str(log["team_id"])

    team_records: dict[str, dict[str, int]] = defaultdict(lambda: {"wins": 0, "losses": 0})
    for log in save.get("team_game_logs", []) or []:
        if str(log.get("date") or "")[:10] > cutoff:
            continue
        team_id = str(log.get("team_id") or "")
        if not team_id:
            continue
        key = "wins" if str(log.get("result") or "").upper() == "W" else "losses"
        team_records[team_id][key] += 1

    scored = []
    for row in candidates:
        player_id = str(row.get("player_id") or "")
        team_id = prior_team.get(player_id, str(row.get("team_id") or ""))
        record = team_records.get(team_id, {})
        games = int(record.get("wins", 0)) + int(record.get("losses", 0))
        win_pct = record.get("wins", 0) / games if games else 0.5
        score = award_score(
            award,
            row.get("_award_ratings", row.get("award_ratings", row.get("values", {}))),
            prior_totals.get(player_id, {}),
            win_pct,
        )
        score = blend_with_preseason(score, (preseason.get(player_id) or {}).get("score"), games)
        scored.append((player_id, score))
    scored.sort(key=lambda item: (-item[1], item[0]))
    return {player_id: index + 1 for index, (player_id, _score) in enumerate(scored)}


# ---- The other award races and the award teams (MISSING-AWARD-RACES, 2026-12-08) --------------------------------------
# "If the vote were today" for every award the end-of-season vote (save.generate_league_awards) decides. Each list uses
# the vote's own score without its small seeded noise (the MVP race's relationship to the vote), and the vote's games
# minimums pro-rated to the share of the season the player's team has played (35 games and 650 minutes to be considered
# at all; the 65-game rule for MVP-type awards). All-NBA and All-Rookie are pulled toward the preseason MVP and ROTY
# rankings as those races are; the others have no preseason ranking and start with the season.
SEASON_GAMES = 82


def _season_share(team_games: int) -> float:
    return min(1.0, max(0, int(team_games)) / SEASON_GAMES)


def _vote_rows(rows: list[dict[str, Any]], save: dict[str, Any],
               previous: dict[str, dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """Each player who has played, as generate_league_awards' candidate row (same keys and rounding), plus
    `candidate` / `eligible`: the vote's 35-game, 650-minute and 65-game rules pro-rated to his team's games so far."""
    from .save import (AWARD_MIN_GAMES, award_production_per_game, award_qualifying_games, per_game_stat,
                       sixth_man_bench_counts)

    stats = save.get("player_season_stats") or {}
    records = save.get("team_records") or {}
    previous = previous or {}
    out = []
    for row in rows:
        totals = stats.get(row["player_id"]) or {}
        games = int(totals.get("games") or 0)
        if not games:
            continue
        attrs = row.get("award_ratings") or row.get("values") or {}
        team_id = totals.get("team_id") or row["team_id"]
        record = records.get(team_id, {})
        played = int(record.get("wins", 0)) + int(record.get("losses", 0))
        share = _season_share(played)
        minutes_total = float(totals.get("minutes") or 0.0)
        prior = previous.get(row["player_id"]) or {}
        candidate = games >= 35 * share and minutes_total >= 650 * share
        vote_row = {
            "row": row, "player_id": row["player_id"], "games": games, "team_games": played,
            **sixth_man_bench_counts(totals),
            "minutes_per_game": round(minutes_total / max(1, games), 1),
            "points_per_game": per_game_stat(totals, "points"),
            "rebounds_per_game": per_game_stat(totals, "rebounds"),
            "assists_per_game": per_game_stat(totals, "assists"),
            "steals_per_game": per_game_stat(totals, "steals"),
            "blocks_per_game": per_game_stat(totals, "blocks"),
            "production": round(award_production_per_game(totals), 2),
            "previous_games": int(prior.get("games") or 0),
            "previous_production": round(award_production_per_game(prior), 2) if prior else None,
            "win_pct": round(float(record.get("wins", 0)) / max(1, played), 3),
            "rookie": bool(row.get("rookie")),
            "candidate": candidate,
            "eligible": candidate and award_qualifying_games(totals) >= AWARD_MIN_GAMES * share,
        }
        for key in ("overall", "defense", "rim_deterrence", "def_effort", "screen_nav", "steal", "block",
                    "lateral_agility", "scheme_iq"):
            vote_row[key] = float(attrs.get(key) or 50.0)
        out.append(vote_row)
    return out


def _race_row(row: dict[str, Any], score: float, rank: int, *, played: bool = True, season_start_rank: int | None = None,
              detail: dict[str, Any] | None = None) -> dict[str, Any]:
    """A player row in the award races' shape (per-game stats once he has played). No last-week rank for these lists."""
    values = row.get("values") or {}
    out = {key: row.get(key) for key in ("player_id", "player_name", "headshot_url", "team_id", "team_abbrev")}
    out.update(
        score=round(float(score), 3), rank=rank, previous_week_rank=None, rank_change=None,
        season_start_rank=season_start_rank,
        stats={"overall": values.get("overall"), "defense": values.get("defense"),
               **({key: values.get(key) for key in AWARD_CARD_STATS} if played else {})},
    )
    if detail:
        out["detail"] = detail
    return out


def _ranked(scored: list[tuple[float, dict[str, Any]]]) -> list[tuple[float, dict[str, Any]]]:
    return sorted(scored, key=lambda item: (-item[0], item[1]["player_id"]))


def vote_races_payload(rows: list[dict[str, Any]], save: dict[str, Any],
                       active: dict[str, Any] | None = None) -> dict[str, list[dict[str, Any]]]:
    """Sixth Man (SMOY), Most Improved (MIP), Coach (COTY) and Executive of the Year (EOY), ten rows each, empty until
    the season's first game. MIP, COTY and EOY need `active` (canonical_with_save) and are empty without it."""
    from .save import CANONICAL_SEASON, already_a_star, improved_base_score, improved_qualifies, previous_season_totals, \
        sixth_man_base_score, sixth_man_qualifies

    out: dict[str, list[dict[str, Any]]] = {"SMOY": [], "MIP": [], "COTY": [], "EOY": []}
    stats = save.get("player_season_stats") or {}
    if not any(int(item.get("games") or 0) for item in stats.values()):
        return out
    season = str((save.get("meta") or {}).get("season") or CANONICAL_SEASON)
    previous = previous_season_totals(active, save, season) if active is not None else {}
    vote_rows = _vote_rows(rows, save, previous)
    smoy = _ranked([(sixth_man_base_score(v), v) for v in vote_rows if v["candidate"] and sixth_man_qualifies(v)])
    out["SMOY"] = [_race_row(v["row"], score, rank, detail={"bench_games": v["bench_games"], "starts": v["top_minutes_games"]})
                   for rank, (score, v) in enumerate(smoy[:10], 1)]
    if active is None:
        return out
    players = {player["id"]: player for player in active.get("players", [])}
    mip = _ranked([(improved_base_score(v), v) for v in vote_rows
                   if v["eligible"] and improved_qualifies(v) and v["production"] > float(v["previous_production"])
                   and v["player_id"] in players
                   and not already_a_star(players[v["player_id"]], save, season, float(v["previous_production"]))])
    out["MIP"] = [_race_row(v["row"], score, rank, detail={"production": v["production"], "previous_production": v["previous_production"]})
                  for rank, (score, v) in enumerate(mip[:10], 1)]
    out["COTY"] = _coach_race(active, save, season)
    out["EOY"] = _executive_race(active, save, season)
    return out


def _staff_row(name: Any, person_id: Any, headshot: Any, team_id: str, team_abbrev: Any, score: float, rank: int,
               stats: dict[str, Any], **extra: Any) -> dict[str, Any]:
    return {"player_id": None, "player_name": name, "name": name, "person_id": person_id, "headshot_url": headshot,
            "team_id": team_id, "team_abbrev": team_abbrev, "score": round(float(score), 3), "rank": rank,
            "previous_week_rank": None, "rank_change": None, "season_start_rank": None, "stats": stats, **extra}


def _coach_race(active: dict[str, Any], save: dict[str, Any], season: str) -> list[dict[str, Any]]:
    """Coach of the Year: the vote's own scoring (save.coach_of_the_year_candidates) without its noise; the vote's
    50-game minimum pro-rated to the most games any team has played."""
    from .save import COY_MIN_GAMES, coach_of_the_year_candidates
    from .staff_lifecycle import staff_person_id

    league_games = max((int(r.get("wins") or 0) + int(r.get("losses") or 0) for r in (save.get("team_records") or {}).values()), default=0)
    if not league_games:
        return []
    teams = {team["id"]: team for team in active.get("teams", [])}
    found = coach_of_the_year_candidates(active, save, season, min_games=COY_MIN_GAMES * _season_share(league_games))
    found.sort(key=lambda item: (item[0], item[1]), reverse=True)   # the vote's max(): a tie goes to the later team id
    return [
        _staff_row(head.get("name"), staff_person_id(head), head.get("headshot_url"), team_id, teams.get(team_id, {}).get("abbrev"),
                   score, rank, {"wins": review["wins"], "losses": review["losses"], "expected_wins": review["expected_wins"],
                                 "wins_above_expected": review["gap"],
                                 "previous_wins": round(before, 1) if before is not None else None})
        for rank, (score, team_id, head, review, before) in enumerate(found[:10], 1)
    ]


def _executive_race(active: dict[str, Any], save: dict[str, Any], season: str) -> list[dict[str, Any]]:
    """Executive of the Year (reputation.executive_of_the_year): wins per 82 above the roster's expectation (the same
    review the summer's general-manager review records), 1.5 per playoff series won, and 0.15 per win of improvement on
    his last season with the team. Mid-season the improvement uses the team's current pace per 82 games."""
    from .coach_review import lost_wins_by_team, team_review
    from .general_managers import USER_PERSON_ID, store

    value = store(save)
    if value is None:
        return []
    expectations = (save.get("staff_preseason_expectations") or {}).get(season) or {}
    losses = lost_wins_by_team(save)
    playoffs = save.get("playoff_state") or {}
    series_wins: dict[str, int] = {}
    if str(playoffs.get("season") or season) == season:
        for row in playoffs.get("series", []) or []:
            if row.get("winner_team_id"):
                series_wins[row["winner_team_id"]] = series_wins.get(row["winner_team_id"], 0) + 1
    teams = {team["id"]: team for team in active.get("teams", [])}
    scored = []
    for team_id, person_id in sorted(value["teams"].items()):
        person = value["people"].get(person_id)
        if not person:
            continue
        review = team_review(active, save, team_id, float(expectations.get(team_id, 0.5)), losses)
        if not review:
            continue
        prior = [r for r in person.get("record") or [] if r.get("team_id") == team_id and r.get("season") < season]
        pace = 82.0 * review["wins"] / review["games"]
        improvement = (pace - float(prior[-1]["wins"])) if prior else 0.0
        score = float(review["gap"]) + 1.5 * series_wins.get(team_id, 0) + 0.15 * improvement
        scored.append((score, person["id"], person, team_id, review, prior))
    scored.sort(key=lambda item: (-item[0], item[1]))   # the vote: a tie goes to the lower person id
    return [
        _staff_row(person.get("name"), person["id"], None, team_id, teams.get(team_id, {}).get("abbrev"), score, rank,
                   {"wins": review["wins"], "losses": review["losses"], "expected_wins": review["expected_wins"],
                    "wins_above_expected": review["gap"], "series_wins": series_wins.get(team_id, 0),
                    "previous_wins": prior[-1]["wins"] if prior else None},
                   is_user=person["id"] == USER_PERSON_ID)
        for rank, (score, _pid, person, team_id, review, prior) in enumerate(scored[:10], 1)
    ]


def award_teams_payload(rows: list[dict[str, Any]], save: dict[str, Any],
                        dpoy_ranking: list[str] | tuple[str, ...] = ()) -> dict[str, list[list[dict[str, Any]]]]:
    """All-NBA (three teams of five), All-Defensive and All-Rookie (two each), positionless as in the vote, `rank`
    being the order of selection (1-15 or 1-10). `dpoy_ranking`: the DPOY race's player ids in order; the best of
    them eligible for All-Defense is put on the First Team, as the vote does with its DPOY winner.
    Before the first game: the stored preseason MVP, DPOY and ROTY rankings."""
    from .save import CANONICAL_SEASON, all_defense_base_score, rookie_base_score

    season = str((save.get("meta") or {}).get("season") or CANONICAL_SEASON)
    baselines = (save.get("award_preseason_baselines") or {}).get(season, {})
    stats = save.get("player_season_stats") or {}
    plan = (("ALL_NBA", "MVP", 3), ("ALL_DEF", "DPOY", 2), ("ALL_ROOKIE", "ROTY", 2))

    def split(ranked: list[dict[str, Any]], count: int) -> list[list[dict[str, Any]]]:
        return [ranked[index * 5:(index + 1) * 5] for index in range(count)]

    by_id = {row["player_id"]: row for row in rows}
    if not any(int(item.get("games") or 0) for item in stats.values()):
        out = {}
        for key, award, count in plan:
            base = baselines.get(award, {})
            ids = sorted((pid for pid in base if pid in by_id and (award != "ROTY" or by_id[pid].get("rookie"))),
                         key=lambda pid: (int(base[pid].get("rank") or 0), pid))[:5 * count]
            out[key] = split([_race_row(by_id[pid], float(base[pid].get("score") or 0.0), rank, played=False,
                                        season_start_rank=base[pid].get("rank"))
                              for rank, pid in enumerate(ids, 1)], count)
        return out

    vote_rows = _vote_rows(rows, save)

    def start(award: str, player_id: str) -> dict[str, Any]:
        return baselines.get(award, {}).get(player_id) or {}

    # All-NBA: the vote's all_nba_score (the MVP score without voter fatigue, plus the credit for his overall rating),
    # pulled toward the preseason MVP ranking exactly as the MVP race is.
    nba = _ranked([(blend_with_preseason(all_nba_base_score(stats[v["player_id"]], v["win_pct"], v["overall"]),
                                         start("MVP", v["player_id"]).get("score"), v["team_games"]), v)
                   for v in vote_rows if v["eligible"]])
    defense = _ranked([(all_defense_base_score(v), v) for v in vote_rows if v["eligible"]])
    eligible_def = {v["player_id"] for _score, v in defense}
    leader = next((pid for pid in dpoy_ranking if pid in eligible_def), None)
    at = next((index for index, (_score, v) in enumerate(defense) if v["player_id"] == leader), None)
    if at is not None and at >= 5:
        defense.insert(4, defense.pop(at))
    rookies = _ranked([(blend_with_preseason(rookie_base_score(v), start("ROTY", v["player_id"]).get("score"), v["team_games"]), v)
                       for v in vote_rows if v["rookie"] and v["candidate"]])
    out = {}
    for (key, award, count), ranked in zip(plan, (nba, defense, rookies)):
        out[key] = split([_race_row(v["row"], score, rank, season_start_rank=start(award, v["player_id"]).get("rank") if award != "DPOY" else None)
                          for rank, (score, v) in enumerate(ranked[:5 * count], 1)], count)
    return out
