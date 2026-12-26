"""What a trade would do to the teams in it: net rating, Four Factors, league rank by season and minutes.

Read only, for the Trade Room (gui/trade-desk.js). Nothing is saved and no decision reads it. Each number is one the
game already works out, on the league as it is and on a copy where the traded players and picks have their new teams:

- Net rating, offense, defense and Four Factors: four_factor_projection (the engine's expected box score, in a season
  against every other team).
- League rank by season: window_projection (the table every AI team reads). A team's strength this season blends its
  roster with its record, which a trade does not change, so only the roster part moves (like projected_phase).
- Minutes: the coach's plan for the roster, with the GM's own minutes as his next game day will set them. The rules are
  trade_team_impact_payload's, so both show the same minutes.
"""
from __future__ import annotations

from typing import Any

RATINGS = (("net", "net_rating"), ("offense", "offensive_rating"), ("defense", "defensive_rating"))


def planned_moves(active: dict[str, Any], payload: dict[str, Any]) -> tuple[list[str], dict[str, str], dict[str, str]]:
    """(teams in the trade, {player_id: new team}, {pick_id: new team}). A piece already there is left out."""
    from .transactions import resolve_team
    players = {row.get("id"): row for row in active.get("players", [])}
    picks = {row.get("id"): row for row in active.get("draft_picks", [])}
    teams: list[str] = []
    moved: dict[str, str] = {}
    moved_picks: dict[str, str] = {}

    def note(team_id: str | None) -> None:
        if team_id and team_id not in teams:
            teams.append(team_id)

    for query in payload.get("teams") or []:
        note(resolve_team(active, str(query))["id"])
    for leg in payload.get("moves") or []:
        to = resolve_team(active, str(leg.get("to_team")))["id"]
        note(to)
        for player_id in map(str, leg.get("player_ids") or []):
            row = players.get(player_id)
            if row is not None and row.get("team_id") != to:
                note(row.get("team_id"))
                moved[player_id] = to
        for pick_id in map(str, leg.get("pick_ids") or []):
            row = picks.get(pick_id)
            if row is not None and row.get("current_owner_team_id") != to:
                note(row.get("current_owner_team_id"))
                moved_picks[pick_id] = to
    return teams, moved, moved_picks


def with_moves(league: dict[str, Any], moved: dict[str, str], moved_picks: dict[str, str], *,
               fresh: bool = False) -> dict[str, Any]:
    """The league with the pieces on their new teams. ``fresh`` drops the caches that index the real rosters; the
    ratings model stays, so before and after read the same player ratings."""
    from .ratings_model import MODEL_KEY
    out = {key: value for key, value in league.items() if not fresh or key == MODEL_KEY or not str(key).startswith("_")}
    if moved:
        out["players"] = [{**row, "team_id": moved[row["id"]]} if row.get("id") in moved else row
                          for row in league.get("players", [])]
    if moved_picks:
        out["draft_picks"] = [{**row, "current_owner_team_id": moved_picks[row["id"]]} if row.get("id") in moved_picks
                              else row for row in league.get("draft_picks", [])]
    if fresh:
        from .save import share_trait_index
        share_trait_index(out, league)
    return out


def team_numbers(row: dict[str, Any] | None) -> dict[str, Any] | None:
    """A four_factor_projection payload as the screen's nine numbers."""
    if not row:
        return None
    return {**{name: row[key] for name, key in RATINGS}, "own": row["offense"], "opponent": row["defense"]}


def league_four_factors(active: dict[str, Any], save: dict[str, Any], team_ids: list[str]) -> dict[str, dict[str, Any] | None]:
    """project_four_factors for a few teams from one set of team features."""
    from .four_factor_projection import _projection_payload, _stage2_save, league_sides
    from .save import save_coach_ratings
    sides = league_sides(active, save)
    coaches = save_coach_ratings(active, save)
    stage2 = _stage2_save(save)
    return {team_id: team_numbers(_projection_payload(active, team_id, sides, coaches, stage2)) for team_id in team_ids}


def _roster_strength(collected: dict[str, Any], team_id: str) -> float:
    from .window_projection import ladder_strength, strength_from
    rows = collected["teams"][team_id][0]
    return strength_from(*ladder_strength([(worth, here) for _, worth, here, _ in rows], collected["replacement"]))


def season_ranks(league: dict[str, Any], moved: dict[str, str], moved_picks: dict[str, str],
                 team_ids: list[str]) -> dict[str, list[dict[str, Any]]]:
    """{team_id: [{season, before, after}]}: league rank by season. ``league`` carries the transaction context."""
    from .window_projection import project_league_windows
    now: dict[str, Any] = {}
    before = project_league_windows(league, collect=now)
    after = before
    if before and (moved or moved_picks):
        view = with_moves(league, moved, moved_picks)
        then: dict[str, Any] = {}
        project_league_windows(view, collect=then)
        shift = {team_id: _roster_strength(then, team_id) - _roster_strength(now, team_id)
                 for team_id in team_ids if team_id in before}
        view["team_strategic_states"] = [
            {**row, "contention_ceiling": float(row["contention_ceiling"]) + shift.get(row["team_id"], 0.0)}
            for row in league.get("team_strategic_states", [])]
        after = project_league_windows(view)
    return {team_id: [{"season": was["season"], "before": was["rank"], "after": will["rank"]}
                      for was, will in zip(before.get(team_id, []), after.get(team_id, []))] for team_id in team_ids}


def coach_base(canonical: dict[str, Any], context: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """(league, save) with the coach's reading of the GM's roster as of today, kept with the shared read context. The
    shared save is not touched: the reading goes in a copy.

    The league is always built again from that copy. The team page reads the roster into the shared save without
    rebuilding the shared league, so "nothing changed" here can still mean a league from before the reading: a new
    reading over an old league gave the same trade another net rating (-0.1 for 0.6)."""
    kept = context.get("trade_forecast_base")
    if kept is None:
        from .coach_view import read_current
        from .save import canonical_with_save
        save = context["save"]
        own = {**save, "coach_view": dict(save.get("coach_view") or {})}
        read_current(context["active"], own, (save.get("meta") or {}).get("user_team_id"))
        kept = context["trade_forecast_base"] = (canonical_with_save(canonical, own), own)
    return kept


def trade_forecast_payload(canonical: dict[str, Any], context: dict[str, Any], league: dict[str, Any],
                           payload: dict[str, Any]) -> dict[str, Any]:
    """``context``: the shared read of this save revision. ``league``: the same league with its valuations."""
    from .coach_view import forecast
    from .save import arrivals_view, team_rotation_projection
    active, save = coach_base(canonical, context)
    team_ids, moved, moved_picks = planned_moves(league, payload)
    kept = context.setdefault("trade_forecast_now", {})
    missing = [team_id for team_id in team_ids if team_id not in kept]
    if missing:
        kept.update(league_four_factors(active, save, missing))
    after_league, after_save, after = active, save, kept
    if moved:
        after_league = with_moves(active, moved, {}, fresh=True)
        for team_id in team_ids:
            after_save = forecast(after_league, after_save, team_id)
            after_save = arrivals_view(after_league, after_save, team_id)
        after = league_four_factors(after_league, after_save, team_ids)
    ranks = season_ranks(league, moved, moved_picks, team_ids)
    abbrevs = {row["id"]: row.get("abbrev") for row in active.get("teams", [])}

    def minutes(team_id: str) -> list[dict[str, Any]]:
        now = team_rotation_projection(active, save, team_id, integer=False)
        then = team_rotation_projection(after_league, after_save, team_id, integer=False) if moved else now
        rows = [{"player_id": player_id,
                 "before": round(float(now[player_id] or 0.0), 1) if player_id in now else None,
                 "after": round(float(then[player_id] or 0.0), 1) if player_id in then else None}
                for player_id in {*now, *then}]
        return sorted(rows, key=lambda row: (-(row["after"] or 0.0), -(row["before"] or 0.0), row["player_id"]))

    return {"teams": [{"team_id": team_id, "abbrev": abbrevs.get(team_id), "before": kept.get(team_id),
                       "after": after.get(team_id), "seasons": ranks.get(team_id, []), "minutes": minutes(team_id)}
                      for team_id in team_ids]}


def trade_cap_note(league: dict[str, Any], save: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any] | None:
    """What the deal stops the GM doing for the rest of the season and what it adds in tax: cap_consequences.for_trade,
    the note the assistant's check carries, so an offer that hard caps the team says so before it is accepted."""
    from .cap_consequences import for_trade
    team_ids, moved, _ = planned_moves(league, payload)
    owners = {str(row.get("id")): row.get("team_id") for row in league.get("players", [])}
    legs: dict[tuple[str, str], list[dict[str, str]]] = {}
    for player_id, to in moved.items():
        legs.setdefault((owners[player_id], to), []).append({"kind": "player", "id": player_id})
    if not legs:
        return None
    transfers = [{"from_team_id": source, "to_team_id": to, "assets": assets} for (source, to), assets in legs.items()]
    return for_trade(league, save, str((save.get("meta") or {}).get("user_team_id")),
                     {"proposal": {"transfers": transfers, "team_ids": team_ids}})
