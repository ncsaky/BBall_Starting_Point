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


def award_watch_payload(rows: list[dict[str, Any]], save: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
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
