"""Read-only decision support for the extension page; never changes a save."""
from __future__ import annotations

from copy import deepcopy
from statistics import mean, median
from typing import Any

from .health import (
    DEVELOPMENT_TRAITS, LEGACY_DEVELOPMENT_SEASON_VOLATILITY, coach_development_by_team, development_staff_modifiers,
    development_trait_focus, monthly_trait_delta, should_generate_development_event,
)
from .minutes_rule import FORECAST_MINUTES
from .save import RATING_SCALE, cap_lines_for_season, display_minutes_projection, display_ratings_for_traits, player_display_attribute_summary, trait_values_by_player


# Every outlook the game shows (a player's page, the depth chart, the trade and free-agent lists) projects this season
# and the next five, so "Peak", "Floor" and "Ceiling" read the same seasons everywhere (UI notes Dec 11: the depth chart
# asked for four seasons ahead and the page for five, and their peaks differed).
OUTLOOK_SEASONS_AHEAD = 5
# Every outlook assumes at least a regular rotation role: a long view of the player, not of this week's minute plan (UI
# notes Dec 11: a 19-year-old No. 9 pick on 6 minutes a game showed a peak four points under his draft card's, and the
# outlook moved with his minutes slider). The minutes rule forecasts everyone at the same 24.
OUTLOOK_ROLE_MINUTES = FORECAST_MINUTES


def outlook_minutes(player: dict[str, Any]) -> float:
    """Minutes a game every outlook projects him at: a regular rotation role (OUTLOOK_ROLE_MINUTES), or more when his
    role is bigger: his minutes, the role the league knows him in (save.apply_save_rotation_projection's
    _market_role_minutes) or, when he is out, his healthy minutes."""
    return max(OUTLOOK_ROLE_MINUTES, *(display_minutes_projection({"minutes_projection": player.get(key)}) for key in
                                       ("minutes_projection", "_market_role_minutes", "_trade_value_minutes_projection")))


def season_label(year: int) -> str:
    return f"{year}-{str(year + 1)[-2:]}"


def position_group(position: str) -> str:
    position = str(position).upper()
    if "SF" in position or "PF" in position or position == "F":
        return "Forwards"
    if "PG" in position or "SG" in position or position == "G":
        return "Guards"
    return "Centers"


def ability_projection(active: dict[str, Any], player: dict[str, Any], current_year: int, end_year: int) -> list[dict[str, Any]]:
    """The Player Development graph and the extension page: the player's card OVR now and a whole year on, each year.

    The middle line is the engine's own healthy forecast (development_outlook.expected_display_path), the one the AI's
    development upside and the card's upside meter read, at a regular role or his bigger one (outlook_minutes). The
    range runs the same monthly development model through seven fixed role scenarios (more or fewer minutes, better or
    worse coaching, some missed time, good and bad years), and is their spread around their own middle laid on the
    middle line: the scenarios' monthly draws can sit under the forecast, and a range drawn from them as they were put
    a young player's Ceiling at his Peak (UI notes Dec 11). Seeds belong to this preview, not the save's future
    simulation; the envelope is a scenario range, not a confidence interval or a prediction of injuries.

    In new-ratings mode each year's hidden-rating changes are routed through the 94 inputs and re-derived, exactly as
    real development applies them (development_outlook.future_ratings). The card's OVR reads those inputs, so handing
    it raised hidden ratings alone showed almost no growth (DEV-GRAPH, 2026-11-30).
    """
    from .development_outlook import _months_after, expected_display_path, future_ratings, season_of
    from .health import INPUTS_CURVE, LEGACY_CURVE
    from .ratings_model import MODEL_KEY, uses_inputs_model
    player_id = player["id"]
    age = float(player.get("display_age", player.get("age")) or 27)
    healthy = minutes = outlook_minutes(player)
    values = trait_values_by_player(active).get(player_id, {})
    if not values:
        return []
    inputs_model = uses_inputs_model(active)
    curve = INPUTS_CURVE if inputs_model else LEGACY_CURVE
    coaches = coach_development_by_team(active)
    staff = development_staff_modifiers(active, player["team_id"], coaches.get(player["team_id"], 3.0))
    baseline = player_display_attribute_summary(active, player_id)["overall"]
    paths = []
    components = {t["trait_key"]: (t.get("components") or {}).get("career_capacity")
                  for t in active.get("traits", []) if t.get("player_id") == player_id}
    start = str((active.get("meta") or {}).get("current_date") or f"{current_year}-07")[:7]
    years = max(0, end_year - current_year)
    for scenario in range(7):
        projected = dict(player)
        traits = {key: {"value": value} for key, value in values.items()}
        totals: dict[str, float] = {}
        projected_staff = dict(staff)
        context = (scenario - 3) / 3
        projected_staff["development_multiplier"] = float(staff.get("development_multiplier", 1)) * (1 + context * .2)
        role_minutes = max(0, min(40, minutes + context * 4))
        path = [baseline]
        months = _months_after(start, 12 * years)
        for year in range(years):
            for index in range(12 * year, 12 * (year + 1)):
                month_key = months[index]
                # Ages step once a season, as the save's do (save.apply_effective_player_ages): the season that
                # starts in July.
                projected["age"] = age + season_of(month_key) - season_of(start)
                projected["minutes_projection"] = role_minutes
                focus = development_trait_focus(projected, projected_staff, traits, 4100 + scenario, month_key, curve=curve)
                if not should_generate_development_event(projected, projected["age"], role_minutes):
                    continue
                for key in DEVELOPMENT_TRAITS:
                    current = float(traits.get(key, {}).get("value", 50))
                    delta = monthly_trait_delta(projected, key, current, projected["age"], role_minutes, projected_staff, (1 - context) * .25, 4100 + scenario, month_key, focus.get(key, .32), components.get(key),
                                                season_volatility=None if inputs_model else LEGACY_DEVELOPMENT_SEASON_VOLATILITY,
                                                stored_bound=None if inputs_model else 100.0, curve=curve)
                    if abs(delta) >= .015:
                        delta = round(delta, 3)
                        traits[key] = {"value": current + delta if inputs_model else max(1, min(99, current + delta))}
                        totals[key] = totals.get(key, 0.0) + delta
            # Hold the presentation minutes adjustment fixed: this graph shows
            # ability development, not an artificial OVR jump from a new role.
            future = future_ratings(active, player, totals) if inputs_model else None
            if future is not None:
                # The year's growth, routed through the inputs; next year grows from the re-derived hidden ratings,
                # as the season does after each development pass.
                future_model, projected_traits = future
                traits = {key: {"value": value} for key, value in projected_traits.items()}
                shown = display_ratings_for_traits({**active, MODEL_KEY: future_model}, player, projected_traits)
            else:
                projected_traits = {key: value["value"] for key, value in traits.items()}
                # Valued exactly like the card (one OVR display scale; OVERALL-SCALE, 2026-11-21), so the path
                # starts at the player's displayed OVR. Outside new-ratings mode, the summary formula as before.
                shown = display_ratings_for_traits(active, player, projected_traits)
            if shown is None:
                snapshot = {"meta": active.get("meta", {}), "players": [player], "_trait_values_by_player": {player_id: projected_traits}}
                shown = player_display_attribute_summary(snapshot, player_id)
            path.append(shown["overall"])
        paths.append(path)
    expected = expected_display_path(active, {**player, "minutes_projection": healthy}, years, start)
    middle = [baseline] + expected if expected and len(expected) == years else None
    rows = []
    for index, year in enumerate(range(current_year, end_year + 1)):
        values = [path[index] for path in paths]
        centre = median(values)
        line = middle[index] if middle else centre
        rows.append({"season": season_label(year), "age": round(age + year - current_year), "overall": round(line, 1),
                     "low": round(line + min(values) - centre, 1), "high": round(line + max(values) - centre, 1)})
    return rows


def extension_analysis_payload(active: dict[str, Any], player: dict[str, Any], current_season: str, start_season: str, max_years: int,
                               projection: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """``projection``: his outlook as every page shows it this quarter (app_actions.kept_outlooks), from this season on;
    its seasons through the deal's last are used when it reaches that far, else the outlook is made here."""
    current_year, start_year = int(current_season[:4]), int(start_season[:4])
    end_year = start_year + max(1, max_years) - 1
    player_id = player["id"]
    # Local indexes avoid rebuilding all traits for every league peer.
    indexed = dict(active, _trait_values_by_player=trait_values_by_player(active),
                   _players_by_id={p["id"]: p for p in active.get("players", [])})
    kept = [row for row in projection or [] if int(str(row.get("season"))[:4]) <= end_year]
    if len(kept) != end_year - current_year + 1:
        kept = ability_projection(indexed, player, current_year, end_year)
    contracts = {c["player_id"]: c for c in active.get("contracts", [])}
    ratings = {}
    def overall(p):
        if p["id"] not in ratings:
            ratings[p["id"]] = player_display_attribute_summary(indexed, p["id"])["overall"]
        return ratings[p["id"]]
    def age(p):
        return float(p.get("display_age", p.get("age")) or 27)
    def summary(p):
        return {"player_id": p["id"], "name": p["name"], "position": p.get("position"), "age": round(age(p)),
                "overall": overall(p), "minutes": round(display_minutes_projection(p), 1),
                "seasons": deepcopy(contracts.get(p["id"], {}).get("seasons", []))}
    group = position_group(player.get("position", ""))
    teammates = [p for p in active.get("players", []) if p.get("team_id") == player.get("team_id") and p["id"] != player_id
                 and not p.get("_inactive_player") and position_group(p.get("position", "")) == group]
    teammates.sort(key=lambda p: (-display_minutes_projection(p), -overall(p), p["name"]))
    alternatives = [p for p in teammates if display_minutes_projection(p) < 28]
    replacement = max(alternatives, key=overall, default=None)
    peers = []
    target_growth = cap_lines_for_season(start_season)["growth_factor"]
    for peer in active.get("players", []):
        if peer["id"] == player_id or peer.get("_inactive_player") or not peer.get("team_id"):
            continue
        if position_group(peer.get("position", "")) != group or abs(age(peer) - age(player)) > 3:
            continue
        draft_year = int(peer.get("draft_year") or current_year)
        if current_year - draft_year < 5 or abs(overall(peer) - overall(player)) > 4:
            continue
        contract = contracts.get(peer["id"], {})
        signed = str(contract.get("signed_season") or "")
        if not signed[:4].isdigit() or not 0 <= current_year - int(signed[:4]) <= 3:
            continue
        seasons = [s for s in contract.get("seasons", []) if str(s.get("season", "")) >= current_season and float(s.get("salary") or 0) > 0]
        if not seasons:
            continue
        adjusted = mean(float(s["salary"]) / 1e6 * target_growth / cap_lines_for_season(s["season"])["growth_factor"] for s in seasons)
        if adjusted <= 3 * target_growth:
            continue
        peers.append({**summary(peer), "annual_salary": round(adjusted, 2), "signed_season": signed})
    peers.sort(key=lambda p: (abs(p["overall"] - overall(player)), abs(p["age"] - age(player)), p["name"]))
    peers = peers[:10]
    return {"rating_scale": RATING_SCALE, "position_group": group, "player": summary(player),
            "projection": kept,
            "replacement": summary(replacement) if replacement else None,
            "succession": [summary(player)] + [summary(p) for p in teammates[:3]],
            "peers": peers, "peer_median": round(median(p["annual_salary"] for p in peers), 2) if peers else None,
            "peer_criteria": [f"{group}; current age within 3 years and current OVR within 4 points.",
                              "Veterans at least 5 seasons past their draft; contracts signed within 3 seasons; up to 10 closest matches.",
                              "Deals below the cap-adjusted $3M salary floor are excluded.",
                              f"Mean of known remaining salaries, adjusted to the {start_season} cap using the game's cap growth.",
                              "Signing-date ratings and full original contract ledgers are unavailable; these comparisons use current ratings and remaining salaries."],
            "projection_note": "Seven development-model scenarios with varied minutes and development support; current role and staff held broadly stable. Range is illustrative, not a guarantee."}
