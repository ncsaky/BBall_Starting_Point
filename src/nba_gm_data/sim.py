"""Deterministic feature-based basketball game simulation.

The simulator consumes an active league snapshot and returns results without
owning save persistence. Reusable context and indices avoid repeating I/O and
normalization when a date range contains many games.
"""

from __future__ import annotations

import json
import math
import pickle
import random
import statistics
from collections import Counter, defaultdict
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import Any

from .defense import block_rate_per36, poisson_count
from .research import BETTING_ODDS_FILE, COACH_REPUTATION_FILE, GAME_BOXSCORES_FILE, TRACKING_SOURCES_FILE
from .schema import CoachRating, SimFeatureVector, SimGameResult, ValidationReport, to_plain
from .spatial import (
    flatten_spatial_profile,
    league_playmaking_mean,
    player_spatial_profile,
    spatial_matchup_adjustment,
    spatial_profile_from_features,
    spatial_zones_from_features,
    team_spatial_profile,
)
from .teams import TEAM_INFO
from .talent import enabled as talent_enabled, role_skill_value
from .box_rates import normal_to_uniform, poisson_quantile
from .utils import normalize_name, stable_id


SCHEDULE_FILE = Path("NBA Schedule/schedule_v2025_2026.json")
REAL_MINUTES_FILE = Path("NBA Schedule/real_game_minutes_2025_26.json")
SIM_MODES = {"replay-real-minutes", "sandbox-sim"}
MARGIN_DISTRIBUTION_MIN_STD = 12.0
LINEUP_QUALITY_MARGIN_FACTOR = 0.34
LINEUP_QUALITY_EFFECT_CAP = 10.2
PROBABILITY_BETA_ALPHA = 6.0
PROBABILITY_MARGIN_WEIGHT_BASE = 0.90
PROBABILITY_MARGIN_WEIGHT_PER_RUN = 0.003
_SIM_FEATURE_CACHE: dict[int, dict[str, Any]] = {}
_SIM_FEATURE_CACHE_LIMIT = 4

COACH_DEFAULTS = {
    "rotation_trust": 3.0,
    "development": 3.0,
    "offensive_structure": 3.0,
    "defensive_structure": 3.0,
    "matchup_adjustments": 3.0,
    "player_buy_in": 3.0,
    "playoff_preparation": 3.0,
    "experimentation": 3.0,
    "hands_on_control": 3.0,
}

COACH_REPUTATION_OVERRIDES = {
    "Erik Spoelstra": {"defensive_structure": 4.8, "matchup_adjustments": 5.0, "playoff_preparation": 5.0, "player_buy_in": 4.6, "offensive_structure": 4.2},
    "Rick Carlisle": {"offensive_structure": 4.8, "matchup_adjustments": 4.7, "playoff_preparation": 4.6, "experimentation": 4.2},
    "Mark Daigneault": {"development": 4.8, "rotation_trust": 4.6, "matchup_adjustments": 4.5, "player_buy_in": 4.7},
    "Tyronn Lue": {"matchup_adjustments": 4.8, "player_buy_in": 4.5, "playoff_preparation": 4.6, "hands_on_control": 4.1},
    "Ime Udoka": {"defensive_structure": 4.7, "player_buy_in": 4.5, "hands_on_control": 4.4, "development": 4.1},
    "Kenny Atkinson": {"development": 4.5, "offensive_structure": 4.1, "player_buy_in": 4.0},
    "Nick Nurse": {"matchup_adjustments": 4.6, "experimentation": 4.5, "defensive_structure": 4.2, "hands_on_control": 4.4},
    "Tom Thibodeau": {"defensive_structure": 4.4, "hands_on_control": 4.8, "rotation_trust": 2.4, "playoff_preparation": 4.0},
    "Steve Kerr": {"offensive_structure": 4.5, "player_buy_in": 4.4, "playoff_preparation": 4.5, "experimentation": 4.0},
    "Billy Donovan": {"development": 4.0, "player_buy_in": 3.8, "rotation_trust": 3.5},
    "Jamahl Mosley": {"development": 4.0, "player_buy_in": 4.0, "defensive_structure": 3.6},
}


def load_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


@lru_cache(maxsize=4)
def _reference_json_bytes(path: str, stamp: tuple[int, ...]) -> bytes:
    # Only serialize our JSON parser's output. Never unpickle bytes from disk.
    return pickle.dumps(load_json(Path(path)), protocol=pickle.HIGHEST_PROTOCOL)


def load_reference_json(path: Path) -> Any:
    """Reuse reference parsing without sharing mutable data across contexts."""
    stat = path.stat()
    if stat.st_size > 32 * 1024 * 1024:
        return load_json(path)
    stamp = (stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns)
    return pickle.loads(_reference_json_bytes(str(path.resolve()), stamp))


def load_sim_reference(root: str | Path) -> dict[str, Any]:
    """The read-only reference tables a sim context starts from (schedule, box scores, minutes, odds, manifestos)."""
    root = Path(root)
    return {
        "schedule": load_reference_json(root / SCHEDULE_FILE)["games"],
        "boxscores": load_optional_research(root, GAME_BOXSCORES_FILE, "games"),
        "real_minutes": load_reference_json(root / REAL_MINUTES_FILE) if (root / REAL_MINUTES_FILE).exists() else {},
        "odds": load_odds(root),
        "manifestos": load_manifestos(root),
    }


def load_sim_context(root: str | Path, canonical: dict[str, Any] | None = None, *,
                     reference: dict[str, Any] | None = None, indices: bool = True) -> dict[str, Any]:
    """A sim context. ``reference`` reuses tables from load_sim_reference (the simulation only reads them);
    ``indices=False`` leaves the lookup indexes to a caller that replaces the schedule first."""
    root = Path(root)
    replay = canonical is None
    if canonical is None:
        canonical = load_json(root / "data/canonical/universe_2026_27_offseason.json")
        from .ratings_model import INPUTS_V1, install_inputs_model, ratings_model_for
        if ratings_model_for() == INPUTS_V1:
            # Save-less tools (calibration report, betting-odds validation) opt in via NBA_GM_RATINGS_MODEL.
            # They replay 2025-26, so they use last season's level (the opening-day projection undone).
            install_inputs_model(canonical, root, replay_last_season=True)
    tables = reference if reference is not None else load_sim_reference(root)
    context = {
        "root": root,
        "canonical": canonical,
        "schedule": tables["schedule"],
        "real_minutes": tables["real_minutes"],
        "boxscores": tables["boxscores"],
        "odds": tables["odds"],
        "manifestos": tables["manifestos"],
        "sim_cache": {"player_pools": {}, "team_features": {}, "game_contexts": {}},
    }
    if replay:
        # Save-less tools replay the real 2025-26 season: its real coaches, rated by the save staff model.
        # Saves pass their own canonical and install their staff's ratings (save.save_coach_ratings).
        context["replay_staff_stints"] = replay_staff_stints(canonical, root)
    if indices:
        context["indices"] = build_sim_indices(context)
    return context


def load_optional_research(root: Path, relative: Path, key: str) -> list[dict[str, Any]]:
    path = root / relative
    if not path.exists():
        return []
    return list(load_reference_json(path).get(key, []))


def load_odds(root: Path) -> dict[str, dict[str, Any]]:
    path = root / BETTING_ODDS_FILE
    if not path.exists():
        return {}
    payload = load_json(path)
    return {str(game["game_id"]): normalize_odds_record(game) for game in payload.get("games", [])}


def load_manifestos(root: Path) -> dict[str, str]:
    directory = root / "Pre-Season manifestos"
    if not directory.exists():
        return {}
    return {path.stem.upper(): path.read_text(encoding="utf-8") for path in sorted(directory.glob("*.txt"))}


def normalize_odds_record(record: dict[str, Any]) -> dict[str, Any]:
    moneyline = dict(record.get("moneyline") or {})
    home_odds = moneyline.get("home_american")
    away_odds = moneyline.get("away_american")
    if home_odds is not None and away_odds is not None:
        home_raw = american_to_implied_probability(float(home_odds))
        away_raw = american_to_implied_probability(float(away_odds))
        no_vig = no_vig_probabilities(home_raw, away_raw)
        moneyline["home_implied_no_vig"] = no_vig["home"]
        moneyline["away_implied_no_vig"] = no_vig["away"]
    return {
        **record,
        "moneyline": moneyline,
        "spread": dict(record.get("spread") or {}),
        "total": dict(record.get("total") or {}),
        "player_props": list(record.get("player_props") or []),
    }


def build_sim_indices(context: dict[str, Any]) -> dict[str, Any]:
    canonical = context["canonical"]
    teams_by_espn_id = espn_team_id_map(canonical)
    espn_id_by_team_id = {team["id"]: espn_id for espn_id, team in teams_by_espn_id.items()}
    schedule_by_game_id = {str(game.get("externalGameId")): game for game in context["schedule"]}
    boxscores_by_game_id = {str(game.get("game_id")): game for game in context["boxscores"]}
    schedule_by_team_espn_id: dict[str, list[dict[str, Any]]] = defaultdict(list)
    boxscores_by_team_espn_id: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for game in context["schedule"]:
        for key in ["homeTeamId", "awayTeamId"]:
            value = game.get(key)
            if value is not None:
                schedule_by_team_espn_id[str(value)].append(game)
    for game in context["boxscores"]:
        for key in ["home_team_id", "away_team_id"]:
            value = game.get(key)
            if value is not None:
                boxscores_by_team_espn_id[str(value)].append(game)
    for games in schedule_by_team_espn_id.values():
        games.sort(key=lambda item: item.get("gameDate") or item.get("date") or "")
    for games in boxscores_by_team_espn_id.values():
        games.sort(key=lambda item: item.get("date") or item.get("gameDate") or "")
    return {
        "schedule_by_game_id": schedule_by_game_id,
        "boxscores_by_game_id": boxscores_by_game_id,
        "teams_by_espn_id": teams_by_espn_id,
        "espn_id_by_team_id": espn_id_by_team_id,
        "players_by_name": {normalize_name(player["name"]): player for player in canonical["players"]},
        **replay_coach_indices(context),
        "schedule_by_team_espn_id": dict(schedule_by_team_espn_id),
        "boxscores_by_team_espn_id": dict(boxscores_by_team_espn_id),
    }


def canonical_sim_cache(canonical: dict[str, Any]) -> dict[str, Any]:
    from .offense import enabled as offense_enabled
    key = id(canonical)
    traits = canonical.get("traits", [])
    players = canonical.get("players", [])
    owned = canonical.get("_allow_internal_caches")
    cache = canonical.get("_sim_feature_cache") if owned else _SIM_FEATURE_CACHE.get(key)
    if cache and cache.get("owner_id") == key and cache.get("traits_source") is traits and cache.get("players_source") is players and cache.get("talent_model") == talent_enabled(canonical) and cache.get("offense_model") == offense_enabled(canonical):
        return cache
    traits_by_player: dict[str, dict[str, Any]] = defaultdict(dict)
    for trait in traits:
        traits_by_player[trait["player_id"]][trait["trait_key"]] = trait
    cache = {
        "owner_id": key,
        "traits_source": traits,
        "players_source": players,
        "talent_model": talent_enabled(canonical),
        "offense_model": offense_enabled(canonical),
        "traits_by_player": traits_by_player,
        "player_features": {},
    }
    if owned:
        # Disposable universes own their indexes; global entries kept entire
        # discarded trait graphs alive for the lifetime of a long simulation.
        canonical["_sim_feature_cache"] = cache
    else:
        if len(_SIM_FEATURE_CACHE) >= _SIM_FEATURE_CACHE_LIMIT:
            _SIM_FEATURE_CACHE.pop(next(iter(_SIM_FEATURE_CACHE)))
        _SIM_FEATURE_CACHE[key] = cache
    return cache


def invalidate_sim_cache(canonical: dict[str, Any]) -> None:
    """Discard derived feature vectors after active traits or roles change."""
    _SIM_FEATURE_CACHE.pop(id(canonical), None)
    canonical.pop("_sim_feature_cache", None)
    canonical.pop("_need_feature_cache", None)   # SPEED-1202 (transactions._need_features)


# MONTH-SPEED-2: player feature vectors remembered across league views. Every rebuilt league (one or more a day, plus
# the many hypothetical rosters of the AI's planning) used to recompute every player's features although almost none
# of their inputs had changed. The key holds everything the computation reads (_feature_memo_key); the player's
# effective inputs are checked by identity (ratings_model caches those records per base record and delta values and
# never edits them). NBA_GM_RUNTIME_AUDIT=1 recomputes every hit and stops on a difference.
_FEATURE_MEMO: dict[bytes, tuple[Any, SimFeatureVector]] = {}
# LATE-SEASON-SPEED: a limit near the league's size, not tens of thousands. Every entry keeps one rating state of one
# player alive (about a quarter of a megabyte even packed), the league has about 1,200 players, and the old limit let
# a long run keep tens of thousands of states no player is in any more: 10 GB by season ten.
_FEATURE_MEMO_LIMIT = 4_096
_FEATURE_MEMO_AUDIT = __import__("os").environ.get("NBA_GM_RUNTIME_AUDIT") == "1"
_NO_VALUE = "__no_value__"
# Player fields no feature or rotation calculation reads (checked by search, MONTH-SPEED-2): the season box totals
# (new after every game; only a zone profile's signature text reads them) and the daily minutes refresh's own outputs
# (the coach's fill-in minutes for absent teammates and their size, the trade-value minutes of injured players, the
# rotation note). Left out of the memo keys so yesterday's outputs don't split today's identical inputs.
MEMO_IGNORED_PLAYER_FIELDS = frozenset({"_save_stats", "_absence_fill", "_fill_size", "_trade_value_unavailable",
                                        "_trade_value_minutes_projection", "rotation_note"})


def _feature_memo_key(canonical: dict[str, Any], cache: dict[str, Any], player: dict[str, Any],
                      include_spatial: bool) -> bytes | None:
    """Everything the minutes-free part of player_feature_vector reads (_compute_player_feature_core), pickled: the
    player record without his minutes projection, his trait values in trait order, the talent / offense model
    switches, his frozen offensive priors, the new-ratings tables and his input deltas. None when it cannot be keyed
    (the caller then computes as before).

    Left out: the season box totals (_save_stats, new after every game: the strength features never read them, and
    the zone grids read them only into the profile's signature text, never into the zone values the vector keeps);
    tonight's minutes projection (SIM-SPEED-2: only usage, scoring usage and the zone grids read it, and those are
    redone from the record on every lookup, _assemble_player_feature_vector); and the league playmaking baseline (it
    moves only the spatial profile's playmaking lifts, which the vector never reads: it keeps the zone grids)."""
    from . import impact_value
    if impact_value.building():
        return None
    from .offense import enabled as offense_enabled
    from .ratings_model import MODEL_KEY
    pid = player.get("id")
    traits = cache["traits_by_player"].get(pid, {})
    meta = canonical.get("meta") or {}
    model = canonical.get(MODEL_KEY) or {}
    record = {k: v for k, v in player.items() if k not in MEMO_IGNORED_PLAYER_FIELDS and k != "minutes_projection"}
    try:
        return pickle.dumps((
            "player_features_core_v2", include_spatial, record,
            tuple((key, row.get("value", _NO_VALUE) if isinstance(row, dict) else row) for key, row in traits.items()),
            talent_enabled(canonical), offense_enabled(canonical),
            (meta.get("offensive_profiles") or {}).get(pid),
            model.get("mode"), model.get("inputs_key"), model.get("fitted_key"), model.get("impact_tables_key"),
            (model.get("input_deltas") or {}).get(pid), (model.get("generated") or {}).get(pid),
        ), protocol=pickle.HIGHEST_PROTOCOL)
    except (pickle.PicklingError, TypeError, AttributeError):
        return None


def player_feature_vector(canonical: dict[str, Any], player: dict[str, Any], *, include_spatial: bool = True) -> SimFeatureVector:
    """Full game features by default; strength-only forecasts can omit zone expansion."""
    cache = canonical_sim_cache(canonical)
    feature_key = (
        player.get("id"),
        player.get("rotation_priority"),
        float(player.get("minutes_projection") or 0),
        float(player.get("actual_points") or 0),
        include_spatial,
    )
    cached = cache["player_features"].get(feature_key)
    if cached:
        return cached
    memo_key = _feature_memo_key(canonical, cache, player, include_spatial)
    if memo_key is None:
        vector = _compute_player_feature_vector(canonical, cache, player, include_spatial)
    else:
        vector = _finished_player_features(cache, player, _feature_memo_entry(canonical, cache, player, include_spatial, memo_key))[0]
        if _FEATURE_MEMO_AUDIT and _compute_player_feature_vector(canonical, cache, player, include_spatial) != vector:
            raise AssertionError(f"player feature memo disagrees for {player.get('id')}")
    cache["player_features"][feature_key] = vector
    return vector


def _feature_memo_entry(canonical: dict[str, Any], cache: dict[str, Any], player: dict[str, Any], include_spatial: bool,
                        memo_key: bytes) -> tuple:
    """SIM-SPEED-2: the memo holds, per minutes-free key, the player's effective inputs (checked by identity), the
    minutes-free part (core) and, per minutes projection, the finished vector and zone grids."""
    from .ratings_model import effective_inputs
    inputs = effective_inputs(canonical, player["id"])
    remembered = _FEATURE_MEMO.get(memo_key)
    if remembered is None or remembered[0] is not inputs:
        core = _compute_player_feature_core(canonical, cache, player, include_spatial)
        if len(_FEATURE_MEMO) >= _FEATURE_MEMO_LIMIT:
            _FEATURE_MEMO.pop(next(iter(_FEATURE_MEMO)))
        remembered = (inputs, core, {})
        _FEATURE_MEMO[memo_key] = remembered
    return remembered


def _finished_player_features(cache: dict[str, Any], player: dict[str, Any], remembered: tuple) -> tuple:
    """(vector, zone grids or None) for this record's minutes projection, remembered per minutes value."""
    by_minutes = remembered[2]
    minutes = player.get("minutes_projection")
    try:
        finished = by_minutes.get(minutes)
    except TypeError:   # an unhashable minutes value: computed, never remembered
        finished, by_minutes = None, None
    if finished is None:
        finished = _assemble_player_feature_parts(cache, player, remembered[1])
        if by_minutes is not None:
            if len(by_minutes) >= 64:
                by_minutes.clear()
            by_minutes[minutes] = finished
    return finished


def player_zone_grids_for(canonical: dict[str, Any], player: dict[str, Any]) -> dict[str, Any]:
    """spatial.player_spatial_profile(canonical, player)'s offense and defense zone grids (SIM-SPEED-2)."""
    return _player_zone_parts(canonical, player)[1]


def player_zone_profile(canonical: dict[str, Any], player: dict[str, Any]) -> dict[str, Any]:
    """The lean spatial profile spatial.team_zone_grids reads (zone grids, playmaking lifts): the same values as
    spatial.player_spatial_profile(canonical, player), from the parts player_feature_vector remembers (SIM-SPEED-2)."""
    from .spatial import lean_player_profile
    static, grids = _player_zone_parts(canonical, player)
    return lean_player_profile(static, grids, canonical)


def _player_zone_parts(canonical: dict[str, Any], player: dict[str, Any]) -> tuple:
    """(minutes-free zone part, zone grids) for this exact player record: keyed by the whole record like
    player_spatial_profile's own signature (never by id alone), so hypothetical records get their own values."""
    from .spatial import player_zone_grids, player_zone_static
    cache = canonical_sim_cache(canonical)
    memo_key = _feature_memo_key(canonical, cache, player, True)
    if memo_key is None or _FEATURE_MEMO_AUDIT:
        static = player_zone_static(canonical, player)
        fresh = (static, player_zone_grids(static, player))
        if memo_key is not None:
            remembered = _feature_memo_entry(canonical, cache, player, True, memo_key)
            if _finished_player_features(cache, player, remembered)[1] != fresh[1]:
                raise AssertionError(f"player zone memo disagrees for {player.get('id')}")
        return fresh
    remembered = _feature_memo_entry(canonical, cache, player, True, memo_key)
    return remembered[1][2], _finished_player_features(cache, player, remembered)[1]


def team_zone_grids(canonical: dict[str, Any], team_id: str, minutes: dict[str, float] | None = None,
                    roster: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """spatial.team_spatial_profile(canonical, team_id, minutes, roster=roster)'s zone grids, the only part the game
    reads (SIM-SPEED-2)."""
    from .spatial import team_zone_grids as _team_zone_grids
    return _team_zone_grids(canonical, team_id, minutes, roster=roster,
                            player_profile=lambda player: player_zone_profile(canonical, player))


def _compute_player_feature_vector(canonical: dict[str, Any], cache: dict[str, Any], player: dict[str, Any],
                                   include_spatial: bool) -> SimFeatureVector:
    return _assemble_player_feature_vector(cache, player,
                                           _compute_player_feature_core(canonical, cache, player, include_spatial))


def _assemble_player_feature_vector(cache: dict[str, Any], player: dict[str, Any], core: tuple) -> SimFeatureVector:
    return _assemble_player_feature_parts(cache, player, core)[0]


def _assemble_player_feature_parts(cache: dict[str, Any], player: dict[str, Any], core: tuple) -> tuple:
    """The finished vector: the minutes-free features (core) plus the parts that read tonight's minutes projection
    (usage, scoring usage, zone grids), in the original key order and rounding; and the zone grids (None without)."""
    base, usage_impact, zone_static = core
    traits = cache["traits_by_player"].get(player["id"], {})
    get = lambda key, default=50.0: float(traits.get(key, {}).get("value", default))
    features = dict(base)
    if player.get("rotation_priority") == "actual_boxscore_unmatched":
        features["usage"] = synthetic_actual_usage(player)
        features["scoring_usage"] = synthetic_actual_usage(player)
    else:
        features["usage"] = projected_usage(player, get, usage_impact)
        features["scoring_usage"] = projected_scoring_usage(player, get, usage_impact)
    grids = None
    if zone_static is not None:
        from .spatial import player_zone_grids
        grids = player_zone_grids(zone_static, player)
        features.update(flatten_spatial_profile(grids))
    rounded = {key: round(value, 3) for key, value in features.items()}
    return SimFeatureVector(
        id=stable_id("sim_feature", "player", player["id"]),
        entity_type="player",
        entity_id=player["id"],
        features=dict(rounded),
        confidence=0.62,
        source_ids=["src_trait_method_v1", "src_tracking_sources_2025_26"],
        notes="V0 sim feature vector from canonical hidden traits, roles, and public/raw stat proxies.",
    ), grids


def _compute_player_feature_core(canonical: dict[str, Any], cache: dict[str, Any], player: dict[str, Any],
                                 include_spatial: bool) -> tuple:
    """Everything in the player's feature vector that does not read his minutes projection: the features (unrounded,
    in final key order, usage and scoring usage left as placeholders), the impact blend usage reads, and the
    minutes-free part of his zone grids (None without zone grids)."""
    traits = cache["traits_by_player"].get(player["id"], {})
    get = lambda key, default=50.0: float(traits.get(key, {}).get("value", default))
    from .defense import defensive_components
    defense = defensive_components(get)
    defensive_mobility = defense.activity
    impact = player_impact_score(get, player.get("position"), role_aware=talent_enabled(canonical))
    usage_impact = impact
    usage = scoring_usage = None   # minutes-dependent: _assemble_player_feature_vector
    from .impact_value import sim_impact
    fitted_impact = sim_impact(canonical, player, {key: float(row["value"]) for key, row in traits.items()})
    if fitted_impact is not None:
        impact = fitted_impact   # new ratings: team strength reads the evidence-fitted value (usage keeps the blend)
    features = {
        "impact": impact,
        "usage": usage,
        "shot_creation": shot_creation_value(get),
        "scoring_usage": scoring_usage,
        "spacing": nonlinear_high(get("shooting_range"), 65),
        "rim_pressure": nonlinear_high(get("rim_pressure"), 64),
        "offensive_rebounding": nonlinear_high(get("offensive_rebounding"), 66),
        "defensive_events": defensive_mobility,
        "rim_deterrence": defense.rim,
        "passing": blend([get("passing_reads"), get("scheme_iq")]),
        "stamina": get("stamina_cardio"),
        "playoff_translation": get("playoff_translation"),
        "defensive_weak_link": nonlinear_low(defensive_mobility, 48),
    }
    # Box-score allocation rates (who gets the turnovers, steals and free throws; box_rates.py). Game scores do
    # not use them. Old-ratings fits on the legacy traits are the fallback for players without inputs.
    from . import box_rates
    trait_values = {key: get(key) for key in traits}
    features["turnovers_per36"] = box_rates.turnovers_per36_from_traits(trait_values)
    features["steals_per36"] = box_rates.steals_per36_from_traits(trait_values)
    features["fta_per_point"] = box_rates.fta_per_point_from_traits(trait_values)
    from .ratings_model import effective_inputs, uses_inputs_model
    if uses_inputs_model(canonical):
        # New ratings: each player's share of his team's points follows a fit to real points per 36
        # (box_rates.POINTS_INPUTS); see distribute_player_lines. Old ratings keep the hand-tuned scoring weights.
        features["points_per36"] = box_rates.points_per36_from_traits(trait_values)
        player_inputs = effective_inputs(canonical, player["id"])
        if player_inputs:
            points = box_rates.points_per36_from_inputs(player_inputs)
            if points is not None:
                features["points_per36"] = points
            playmaking = playmaking_assists_per36(player_inputs)
            if playmaking is not None:
                features["playmaking_ast36"] = playmaking
            for key, rate in (("turnovers_per36", box_rates.turnovers_per36_from_inputs(player_inputs)),
                              ("steals_per36", box_rates.steals_per36_from_inputs(player_inputs)),
                              ("fta_per_point", box_rates.fta_per_point_from_inputs(player_inputs)),
                              ("rebounds_per36", box_rates.rebounds_per36_from_inputs(player_inputs)),
                              ("fouls_per36", box_rates.fouls_per36_from_inputs(player_inputs)),
                              ("screen_assists_per36", box_rates.screen_assists_per36_from_inputs(player_inputs))):
                if rate is not None:
                    features[key] = rate
            from .defense import contest_jump_share
            jump = contest_jump_share(player_inputs)
            if jump is not None:
                features["contest_jump"] = jump
            # Shot difficulty tolerance (T04): how much of the team's shooting luck a player's own line absorbs
            # (box_variation.team_context_share). Box score only.
            difficulty = box_rates.tendency_from_inputs(player_inputs, "T04")
            if difficulty is not None:
                features["shot_difficulty"] = difficulty
            # Pace / early-attack habit (T05): how often he pushes before the defence is set; sets team pace
            # (draw_team_score, PACE_HABIT_POSSESSIONS).
            pace = box_rates.tendency_from_inputs(player_inputs, "T05")
            if pace is not None:
                features["pace_habit"] = pace
            # Shot-location habit (T02): his share of shots from three, for the shooters' points (shot_points_blend).
            three_share = box_rates.tendency_from_inputs(player_inputs, "T02.three")
            if three_share is not None:
                features["three_share_habit"] = three_share
    from .offense import enabled as offense_enabled, offensive_profile
    if offense_enabled(canonical):
        profile = offensive_profile(canonical, player, {key: float(row['value']) for key, row in traits.items()})
        features.update({key: value for key, value in profile.items() if key != 'offensive_rebounding'})
        features['offensive_rebound_skill'] = profile['offensive_rebounding']
        features['spacing'] *= clamp(profile['three_per36']/5, 0, 1)
        if features.get("three_share_habit") is not None and features.get("points_per36") is not None:
            # Shooters' points follow their own shots (box_rates.shot_points_blend): box score only.
            features["points_per36"] = box_rates.shot_points_blend(
                float(features["points_per36"]), features["three_share_habit"], profile["three_per36"],
                profile["three_pct"], profile["two_pct"], features.get("fta_per_point"), profile["ft_pct"])
    zone_static = None
    if include_spatial:
        from .spatial import player_zone_static
        zone_static = player_zone_static(canonical, player)
    return features, usage_impact, zone_static


def synthetic_actual_usage(player: dict[str, Any]) -> float:
    minutes = float(player.get("minutes_projection") or 0)
    actual_points = float(player.get("actual_points") or 0)
    return clamp(43 + minutes * 0.22 + actual_points * 0.55, 42, 72)


def player_impact_score(get: Any, position: str | None = None, *, role_aware: bool = False) -> float:
    skill_values = [
        get("shooting_range"),
        get("shot_versatility"),
        get("handle_pressure"),
        get("rim_pressure"),
        get("passing_reads"),
        get("defensive_effort"),
        get("rim_deterrence"),
        get("scheme_iq"),
        get("portability"),
    ]
    balanced_skill = blend(skill_values)
    elite_skill = weighted_top_average(skill_values, [1.0 for _ in skill_values], top_n=3)
    impact = balanced_skill * 0.48 + elite_skill * 0.34 + get("playoff_translation") * 0.18
    if role_aware:
        from .defense import defensive_components
        avg = lambda keys: sum(get(key) for key in keys) / len(keys)
        role = role_skill_value((
            avg(["shooting_range", "shot_versatility", "release_speed"]),
            avg(["handle_pressure", "passing_reads", "rim_pressure", "shot_versatility"]),
            defensive_components(get).skill,
            avg(["foot_speed_lateral_agility", "stamina_cardio", "rim_pressure"]),
            avg(["scheme_iq", "passing_reads", "portability", "playoff_translation"]),
            get("offensive_rebounding") * .66 + get("rim_deterrence") * .18 + get("stamina_cardio") * .16,
        ), position)
        impact = impact * .55 + role * .45
    return clamp(impact, 1, 99)


def shot_creation_value(get: Any) -> float:
    shot_creation = get("shot_versatility")
    if shot_creation > 5:
        return shot_creation
    return blend([get("handle_pressure"), get("rim_pressure"), get("shooting_range")])


def projected_usage(player: dict[str, Any], get: Any, impact: float) -> float:
    minutes = projected_game_minutes(player)
    shot_creation = shot_creation_value(get)
    handle = get("handle_pressure")
    rim_pressure = get("rim_pressure")
    passing = get("passing_reads")
    shooting_range = get("shooting_range")
    value = (
        40
        + minutes * 0.85
        + (shot_creation - 50) * 0.35
        + max(0.0, handle - 55) * 0.12
        + max(0.0, rim_pressure - 55) * 0.12
        + max(0.0, passing - 55) * 0.08
        + max(0.0, impact - 60) * 0.16
        + max(0.0, shooting_range - 72) * 0.08
        - max(0.0, 48 - impact) * 0.18
        - max(0.0, 45 - passing) * 0.06
    )
    return clamp(value, 8, 92)


def projected_scoring_usage(player: dict[str, Any], get: Any, impact: float) -> float:
    minutes = projected_game_minutes(player)
    shot_creation = shot_creation_value(get)
    handle = get("handle_pressure")
    rim_pressure = get("rim_pressure")
    passing = get("passing_reads")
    shooting_range = get("shooting_range")
    release = get("release_speed")
    connector_discount = max(0.0, passing - 74) * max(0.0, 60 - shot_creation) * 0.006
    value = (
        37
        + minutes * 0.48
        + max(0.0, shot_creation - 45) * 0.26
        + max(0.0, handle - 55) * 0.18
        + max(0.0, rim_pressure - 52) * 0.16
        + max(0.0, shooting_range - 58) * 0.11
        + max(0.0, shooting_range - 84) * max(0.0, release - 84) * 0.010
        + max(0.0, impact - 72) * 0.12
        + max(0.0, passing - 82) * 0.13
        - max(0.0, 50 - shot_creation) * 0.16
        - connector_discount
    )
    if curry_off_ball_veteran_profile(player):
        value -= 5.5
    return clamp(value, 12, 88)


def team_feature_vector(canonical: dict[str, Any], team: dict[str, Any], *, include_spatial: bool = True) -> SimFeatureVector:
    """Aggregate all game features, or only non-spatial features for private forecasts."""
    players = [player for player in canonical["players"] if player["team_id"] == team["id"]]
    player_features = {player["id"]: player_feature_vector(canonical, player, include_spatial=include_spatial).features for player in players}
    weights = {player["id"]: max(1.0, projected_game_minutes(player)) for player in players}
    features = {}
    for key in ["impact", "scoring_usage", "shot_creation", "spacing", "rim_pressure", "offensive_rebounding", "defensive_events", "rim_deterrence", "passing", "stamina", "playoff_translation", "defensive_weak_link"]:
        features[key] = weighted_average([player_features[player["id"]][key] for player in players], [weights[player["id"]] for player in players])
    features.update(age_context_features(players, [weights[player["id"]] for player in players]))
    features["depth"] = sum(1 for player in players if projected_game_minutes(player) >= 12)
    features["creation_burden"] = max([player_features[player["id"]]["usage"] for player in players] or [50])
    usage_values = [player_features[player["id"]]["usage"] for player in players]
    usage_weights = [weights[player["id"]] for player in players]
    features["top_creation"] = weighted_top_average(usage_values, usage_weights, top_n=3)
    features["star_power"] = weighted_top_average([player_star_power_score(player_features[player["id"]]) for player in players], usage_weights, top_n=3)
    features["primary_creator"] = max([primary_creator_score(player_features[player["id"]]) for player in players] or [50])
    features["defensive_anchor"] = max([defensive_anchor_score(player_features[player["id"]]) for player in players] or [50])
    if include_spatial:
        spatial_weights = {player["id"]: max(0.0, projected_game_minutes(player)) for player in players}
        features.update(flatten_spatial_profile(team_zone_grids(canonical, team["id"], spatial_weights)))
    features.update(lineup_fit_features([(player, player_features[player["id"]], projected_game_minutes(player)) for player in players]))
    from .offense import extend_lineup_features
    extend_lineup_features(features, player_features, weights)
    features.update(offensive_feature_summary_from_values(features))
    features.update(defensive_feature_summary_from_values(features))
    return SimFeatureVector(
        id=stable_id("sim_feature", "team", team["id"]),
        entity_type="team",
        entity_id=team["id"],
        features={key: round(value, 3) for key, value in features.items()},
        confidence=0.58,
        source_ids=["src_trait_method_v1", "src_tracking_sources_2025_26"],
        notes="V0 team context vector from projected rotation-weighted player features.",
    )


def coach_ratings(canonical: dict[str, Any]) -> list[CoachRating]:
    ratings = []
    for team in canonical["teams"]:
        head = next((staff for staff in canonical["staff_profiles"] if staff["team_id"] == team["id"] and staff["role"] == "head_coach"), None)
        name = head.get("name") if head else "Unknown Coach"
        values = dict(COACH_DEFAULTS)
        values.update(COACH_REPUTATION_OVERRIDES.get(name, {}))
        ratings.append(
            CoachRating(
                id=stable_id("coach_rating", team["id"], name),
                team_id=team["id"],
                coach_name=name,
                ratings={key: round(float(value), 2) for key, value in values.items()},
                confidence=0.64 if name in COACH_REPUTATION_OVERRIDES else 0.42,
                source_ids=["src_coach_reputation_sources_2025_26"],
                notes="0-5 star v1 coach ratings from public reputation sources plus conservative defaults. Tunable after validation.",
            )
        )
    return ratings


REPLAY_STAFFS_FILE = Path("data/research/staffs_2025_26.json")


def replay_staff_stints(canonical: dict[str, Any], root: str | Path) -> dict[str, list[tuple[str | None, CoachRating]]]:
    """Each team's real 2025-26 head coaches (in order, with their first game date), rated by the save staff model.

    Every coach gets the slots a new save starts that team with (gameplay_staff_slots: head coach and coordinators),
    his head-coach slot calibrated to his reputation grade exactly as a new save calibrates a real coach
    (staff.apply_head_coach_reputation), then save.save_coach_ratings turns the slots into the sim's ratings."""
    path = Path(root) / REPLAY_STAFFS_FILE
    if not path.exists():
        return {}
    from copy import deepcopy
    from .save import save_coach_ratings
    from .staff import apply_head_coach_reputation, neutral_starting_coordinator, normalize_name as staff_name
    data = load_json(path)
    extra_grades = {staff_name(name): entry["grade"] for name, entry in (data.get("unrated_coach_grades") or {}).items()}
    teams_by_abbrev = {team["abbrev"]: team for team in canonical.get("teams", [])}
    stints: dict[str, list[tuple[str | None, CoachRating]]] = {}
    for abbrev, entry in sorted((data.get("teams") or {}).items()):
        team = teams_by_abbrev.get(abbrev)
        if team is None:
            continue
        # The coordinators start neutral, exactly as a new save starts them (NEUTRAL-COORDINATORS, 2026-11-21).
        base = [neutral_starting_coordinator(deepcopy(slot))
                for slot in canonical.get("gameplay_staff_slots", []) if slot.get("team_id") == team["id"]]
        for coach in entry.get("head_coaches") or []:
            slots = deepcopy(base)
            head = next((slot for slot in slots if slot.get("slot") == "head_coach"), None)
            if head is None:
                continue
            head["name"] = coach["name"]
            apply_head_coach_reputation(head, coach["name"], grade=extra_grades.get(staff_name(coach["name"])))
            rating = save_coach_ratings({"teams": [team]}, {"staff_slots": slots}).get(team["id"])
            if rating is not None:
                stints.setdefault(team["id"], []).append((coach.get("first_game_date"), rating))
    return stints


def replay_coach_indices(context: dict[str, Any]) -> dict[str, Any]:
    """coach_by_team (each team's opening-night coach) plus a replayed season's dated coaching changes."""
    stints = context.get("replay_staff_stints")
    if not stints:
        return {"coach_by_team": {rating.team_id: rating for rating in coach_ratings(context["canonical"])}}
    return {"coach_by_team": {team_id: entries[0][1] for team_id, entries in stints.items()},
            "coach_changes_by_team": {team_id: entries for team_id, entries in stints.items() if len(entries) > 1}}


def coaches_on_date(context: dict[str, Any], coach_by_team: dict[str, CoachRating], game_date: str | None) -> dict[str, CoachRating]:
    """The coach in charge of each team on a replayed game's date (in-season firings and interims)."""
    changes = context.get("indices", {}).get("coach_changes_by_team")
    if not changes or not game_date:
        return coach_by_team
    day = str(game_date)[:10]
    current = dict(coach_by_team)
    for team_id, entries in changes.items():
        for first_date, rating in entries:
            if first_date is None or first_date <= day:
                current[team_id] = rating
    return current


# Game engines: "current" (the first engine, played by saves made before 2026-12-01) and "stage2" (the possession
# engine on the 94-input player model; the default since 2026-12-01, user: "Stage 2 is the default").
ENGINES = ("current", "stage2")
# The engine a save's own games use (daily games, play-in and playoffs), in this order (S2-READINESS):
# 1. NBA_GM_SAVE_ENGINE in the environment (research runs and playtest servers; wins over everything);
# 2. the engine the save recorded when it was created (meta.game_engine);
# 3. the first engine ("current"), for a save that recorded none (every save made before Stage 2 became the default).
# A new save records NEW_SAVE_ENGINE (or the environment's choice) only when it is not the first engine, so saves made
# on the first engine are unchanged.
SAVE_ENGINE_ENV = "NBA_GM_SAVE_ENGINE"
SAVE_ENGINE_FALLBACK = "current"
NEW_SAVE_ENGINE = "stage2"
# The scorecards' default engine (betting-odds test and calibration report): the one new saves play, so the scorecards
# judge what the game plays. A single sim_game_with_context call without engine= still plays the first engine (research
# scripts and tests that measure it).
DEFAULT_ENGINE = NEW_SAVE_ENGINE


def _checked_engine(engine: str, where: str) -> str:
    if engine not in ENGINES:
        raise ValueError(f"{where}={engine!r} is not an engine; choose one of {', '.join(ENGINES)}")
    return engine


def save_game_engine(save: Any = None) -> str:
    """The engine a save's season loop plays its games with (see the order above). save=None: the environment's
    choice, else today's engine."""
    import os
    env = (os.environ.get(SAVE_ENGINE_ENV) or "").strip()
    if env:
        return _checked_engine(env, SAVE_ENGINE_ENV)
    recorded = ((save or {}).get("meta") or {}).get("game_engine") if isinstance(save, dict) else None
    if recorded:
        return _checked_engine(str(recorded), "the save's game_engine")
    return SAVE_ENGINE_FALLBACK


def new_save_game_engine(requested: str | None = None) -> str:
    """The engine a save being created should record: an explicit request, else the environment's choice, else
    NEW_SAVE_ENGINE."""
    import os
    if requested:
        return _checked_engine(str(requested), "game_engine")
    env = (os.environ.get(SAVE_ENGINE_ENV) or "").strip()
    return _checked_engine(env, SAVE_ENGINE_ENV) if env else NEW_SAVE_ENGINE


def sim_game(root: str | Path, game_id: str, mode: str = "replay-real-minutes", seed: int = 1) -> SimGameResult:
    return sim_game_with_context(load_sim_context(root), game_id, mode=mode, seed=seed)


def sim_game_with_context(context: dict[str, Any], game_id: str, mode: str = "replay-real-minutes", seed: int = 1, *, interior_experiment: Any = None, engine: str = "current") -> SimGameResult:
    """Simulate one game from preloaded context using a domain-scoped seed.

    engine: "current" (the first engine; the default here, for research scripts and tests that measure it) or "stage2"
    (the possession engine new saves play). A save's own games choose through save.play_save_game, never this default."""
    if mode not in SIM_MODES:
        raise ValueError(f"Unknown sim mode {mode!r}")
    if engine not in ENGINES:
        raise ValueError(f"Unknown engine {engine!r}; choose one of {', '.join(ENGINES)}")
    canonical = context["canonical"]
    game = context.get("indices", {}).get("schedule_by_game_id", {}).get(str(game_id))
    if game is None:
        boxscore_game = context.get("indices", {}).get("boxscores_by_game_id", {}).get(str(game_id))
        if boxscore_game:
            game = {
                "externalGameId": boxscore_game["game_id"],
                "gameDate": boxscore_game["date"],
                "phase": boxscore_game.get("phase"),
                "round": boxscore_game.get("round"),
                "homeTeamId": boxscore_game.get("home_team_id"),
                "awayTeamId": boxscore_game.get("away_team_id"),
            }
    if game is None:
        raise ValueError(f"No scheduled game found for {game_id}")
    teams_by_espn_id = context.get("indices", {}).get("teams_by_espn_id") or espn_team_id_map(canonical)
    home_team = teams_by_espn_id[str(game["homeTeamId"])]
    away_team = teams_by_espn_id[str(game["awayTeamId"])]
    rng = random.Random(f"{seed}:{game_id}:{mode}")
    game_date = game.get("gameDate") or game.get("date")
    home_players = game_player_pool(context, game_id, home_team, mode, game_date=game_date)
    away_players = game_player_pool(context, game_id, away_team, mode, game_date=game_date)
    if engine == "stage2":
        # Stage 2 seam (S2-SEAM-SHOOTING): the new possession engine gets the same game, teams and tonight's player
        # pools. Explicit scorecard/research choice only; saves and the GUI never pass it.
        from .stage2.engine import simulate_stage2_game
        if mode == "sandbox-sim":
            home_players = short_handed_recall(context, home_team, home_players, game_date)
            away_players = short_handed_recall(context, away_team, away_players, game_date)

        return simulate_stage2_game(context, game, home_team, away_team, home_players, away_players,
                                    game_id=str(game_id), mode=mode, seed=seed)
    if interior_experiment is not None:
        # Explicit isolated mechanism experiment; saves/settings never enable it.
        # Ordinary preparation/scoring/RNG and response schemas remain unchanged.
        from .interior_game import simulate_interior_game

        return simulate_interior_game(canonical, game, home_team, away_team,
                                      home_players, away_players, mode, seed, interior_experiment)
    coach_by_team = coaches_on_date(context, context.get("indices", {}).get("coach_by_team")
                                    or {rating.team_id: rating for rating in coach_ratings(canonical)}, game_date)
    if mode == "sandbox-sim":
        # Minutes the coach planned for absent teammates' replacements lean toward size or toward guards for tonight's
        # opponent (absence_fill; no random draws).
        from .absence_fill import opponent_adjusted_pool
        home_players, away_players = (opponent_adjusted_pool(canonical, home_players, away_players),
                                      opponent_adjusted_pool(canonical, away_players, home_players))
        home_players = matchup_adjusted_player_pool(
            canonical,
            home_players,
            away_players,
            coach_by_team.get(home_team["id"]),
            game_id,
            seed,
        )
        away_players = matchup_adjusted_player_pool(
            canonical,
            away_players,
            home_players,
            coach_by_team.get(away_team["id"]),
            game_id,
            seed,
        )
    if mode == "sandbox-sim":
        home_players = return_ramped_player_pool(home_players, coach_by_team.get(home_team["id"]))
        away_players = return_ramped_player_pool(away_players, coach_by_team.get(away_team["id"]))
        home_players = pinned_game_pool(canonical, home_players, home_team["id"], game_id)
        away_players = pinned_game_pool(canonical, away_players, away_team["id"], game_id)
    lineups = context.get("starting_lineups") or {}
    sixth_men = context.get("sixth_men") or frozenset()
    starter_ids = (game_starters(home_players, lineups.get(home_team["id"]), mode, sixth_men)
                   | game_starters(away_players, lineups.get(away_team["id"]), mode, sixth_men))
    if mode == "sandbox-sim":
        if "_human_team_ids" in canonical:
            depths = context.get("indices", {}).get("rotation_depth_by_team") or {}
            home_players = game_day_rotation(home_players, home_team["id"], game_id, seed, starter_ids,
                                             depths.get(home_team["id"], 0.0))
            away_players = game_day_rotation(away_players, away_team["id"], game_id, seed, starter_ids,
                                             depths.get(away_team["id"], 0.0))
    home_features = game_team_features(context, canonical, home_team, home_players, mode, game_date=game_date)
    away_features = game_team_features(context, canonical, away_team, away_players, mode, game_date=game_date)
    home_game_context = game_context_for_team(context, game, home_team)
    away_game_context = game_context_for_team(context, game, away_team)
    if str(game.get("phase") or "") in ("playoffs", "playoff", "play_in"):
        # Coaching game management and matchup scheming matter most in the postseason (head coach overhaul).
        home_game_context = {**(home_game_context or {}), "is_playoff": True}
        away_game_context = {**(away_game_context or {}), "is_playoff": True}
    home_score = away_score = None
    in_game: dict[str, tuple[dict[str, list[float]], set[str]]] = {}
    if mode == "sandbox-sim":
        # Tonight's tired legs: the rotation's tip-off fatigue replaces the plain back-to-back rule (fatigue_rest_effect).
        home_excess, away_excess = team_fatigue_excess(home_players), team_fatigue_excess(away_players)
        if home_excess is not None:
            home_game_context = {**(home_game_context or {}), "team_fatigue": round(home_excess, 3)}
        if away_excess is not None:
            away_game_context = {**(away_game_context or {}), "team_fatigue": round(away_excess, 3)}
        # Draw both scores first, so the coach's in-game minutes (foul trouble, blowout rest) can follow the game.
        home_score, away_score = draw_both_scores(canonical, home_features, away_features, coach_by_team.get(home_team["id"]),
                                                  coach_by_team.get(away_team["id"]), rng, home_game_context, away_game_context)
        margin = home_score["points"] - away_score["points"]
        home_players = in_game_minutes(context, home_team, home_players, margin, game_id, mode, seed, game_date,
                                       coach_by_team.get(home_team["id"]), in_game)
        away_players = in_game_minutes(context, away_team, away_players, margin, game_id, mode, seed, game_date,
                                       coach_by_team.get(away_team["id"]), in_game)
    else:
        # Replayed games draw both scores first too (2026-11-19, win-pick audit). The away score used to be drawn after
        # the home box score, from the same random stream, so any change to who scores (how many random numbers the
        # home box score used) handed the away team different random numbers: a reshuffle of the result, not a change
        # in team strength. Now the game's first four random numbers set both scores, and the rest of this stream only
        # splits the points between players; who scores can no longer change who wins.
        home_score, away_score = draw_both_scores(canonical, home_features, away_features, coach_by_team.get(home_team["id"]),
                                                  coach_by_team.get(away_team["id"]), rng, home_game_context, away_game_context)
    home_line, home_team_line = simulate_team_line(
        canonical,
        home_team,
        away_team,
        home_players,
        home_features,
        away_features,
        coach_by_team.get(home_team["id"]),
        coach_by_team.get(away_team["id"]),
        rng,
        is_home=True,
        rest_context=home_game_context,
        opp_rest_context=away_game_context,
        score_state=home_score,
    )
    away_line, away_team_line = simulate_team_line(
        canonical,
        away_team,
        home_team,
        away_players,
        away_features,
        home_features,
        coach_by_team.get(away_team["id"]),
        coach_by_team.get(home_team["id"]),
        rng,
        is_home=False,
        rest_context=away_game_context,
        opp_rest_context=home_game_context,
        score_state=away_score,
    )
    scoring_periods = []
    fouled_out = set().union(*(out for _, out in in_game.values())) if in_game else set()
    # Players hurt during the game left it: they do not return for overtime, and the box score says why.
    left_injured = {item["player"]["id"]: item.get("health_injury_label") or "injury"
                    for item in home_players + away_players if item.get("left_injured")}
    if left_injured:
        for line in home_line + away_line:
            if line["player_id"] in left_injured:
                line["in_game_injury"] = left_injured[line["player_id"]]
    # Overtime has its own random stream (2026-11-19): it used to continue the game stream after both box scores, so a
    # change to who scores could flip the winner of a tied game.
    overtime_rng = random.Random(f"{seed}:{game_id}:{mode}:overtime")
    overtime_periods = resolve_overtime_if_tied(home_line, away_line, home_team_line, away_team_line, overtime_rng,
                                             tracking_periods=scoring_periods, exclude_ids=fouled_out | set(left_injured))
    from .box_variation import vary_box_score
    vary_box_score(canonical, [home_line, away_line], [home_team_line, away_team_line],
                   [home_features, away_features], f"{seed}:{game_id}:{mode}:box-variation")
    from .box_score import reconcile_box_score
    reconcile_box_score(home_line + away_line, [home_team_line, away_team_line])
    for line in home_line + away_line:
        line["starter"] = line["player_id"] in starter_ids
    foul_rng =random.Random(f"{seed}:{game_id}:{mode}:personal-fouls")
    for player_lines, team_line, team in [(home_line, home_team_line, home_team), (away_line, away_team_line, away_team)]:
        staff_rating = coach_by_team.get(team["id"])
        if team["id"] in in_game:
            from .game_minutes import fouls_from_times
            fouls_from_times(player_lines, *in_game[team["id"]])
        else:
            assign_personal_fouls(player_lines, foul_rng, rate_multiplier=foul_rate_multiplier(staff_rating),
                                  player_rates=player_foul_multipliers(canonical, home_players + away_players))
        team_line["personal_fouls"] = sum(line["personal_fouls"] for line in player_lines)
    from .plus_minus import track_plus_minus
    defense = {}
    for item in home_players+away_players:
        feat = health_adjusted_player_features(player_feature_vector(canonical, item['player']).features, item)
        defense[item['player']['id']] = feat['defensive_events']*.6+feat['rim_deterrence']*.4
    plus_minus_tracking = track_plus_minus(home_line+away_line, [home_team_line, away_team_line],
        f'{seed}:{game_id}:{mode}:plus-minus-v1', snapshots=scoring_periods, defense=defense)
    possessions = round((home_team_line["possessions"] + away_team_line["possessions"]) / 2, 1)
    notes = "V0 deterministic sim result. Replay-real-minutes uses actual availability/minutes where available; sandbox-sim uses generated rotation minutes."
    if overtime_periods:
        notes = f"{notes} Overtime resolved over {overtime_periods} period(s)."
    return SimGameResult(
        id=stable_id("sim_game", game_id, mode, seed),
        game_id=str(game_id),
        mode=mode,
        seed=seed,
        home_team_id=home_team["id"],
        away_team_id=away_team["id"],
        home_score=int(home_team_line["points"]),
        away_score=int(away_team_line["points"]),
        possessions=possessions,
        player_lines=home_line + away_line,
        team_lines=[home_team_line, away_team_line],
        source_ids=["src_player_skill_input_2025_26", "src_trait_method_v1", *(["src_injury_model_config_v1"] if mode == "sandbox-sim" else [])],
        notes=notes,
        plus_minus_tracking=plus_minus_tracking,
    )


def foul_rate_multiplier(coach: CoachRating | None) -> float:
    """Defensive coordinator discipline: about 4% fewer fouls per discipline star above average (save staff only)."""
    discipline = float((coach.ratings if coach else {}).get("discipline", 3.0)) - 3.0
    return clamp(1.0 - 0.04 * discipline, 0.9, 1.1)


def available_reserves(context: dict[str, Any], team: dict[str, Any], game_id: str, game_date: str | None) -> list[dict[str, Any]]:
    """Healthy players on the roster outside the planned rotation (garbage-time candidates), from the pool pass."""
    cache = context.setdefault("sim_cache", {}).setdefault("player_pools", {})
    key = ("reserves", str(game_id), team["id"], "sandbox-sim", game_date)
    if key not in cache:
        game_player_pool(context, game_id, team, "sandbox-sim", game_date=game_date)
    return cache.get(key, [])


def in_game_minutes(context: dict[str, Any], team: dict[str, Any], pool: list[dict[str, Any]], margin: float,
                    game_id: str, mode: str, seed: int, game_date: str | None, coach: CoachRating | None,
                    record: dict[str, tuple[dict[str, list[float]], set[str]]]) -> list[dict[str, Any]]:
    """The coach's in-game minutes for one team of a sandbox game (foul trouble, blowout rest)."""
    from .game_minutes import manage_game_minutes
    used = {item["player"]["id"] for item in pool}
    managed, fouls, fouled_out = manage_game_minutes(
        pool, [item for item in available_reserves(context, team, game_id, game_date) if item["player"]["id"] not in used],
        margin,
        random.Random(f"{seed}:{game_id}:{team['id']}:in-game-minutes"),
        random.Random(f"{seed}:{game_id}:{mode}:{team['id']}:foul-times"),
        foul_rate_multiplier(coach),
        player_foul_multipliers(context["canonical"], pool),
    )
    if fouls:
        record[team["id"]] = (fouls, fouled_out)
    return managed


def game_player_pool(context: dict[str, Any], game_id: str, team: dict[str, Any], mode: str, game_date: str | None = None) -> list[dict[str, Any]]:
    cache = context.setdefault("sim_cache", {}).setdefault("player_pools", {})
    cache_key = (str(game_id), team["id"], mode, game_date)
    if cache_key in cache:
        return cache[cache_key]
    canonical = context["canonical"]
    players_by_name = context.get("indices", {}).get("players_by_name") or {normalize_name(player["name"]): player for player in canonical["players"]}
    if mode == "replay-real-minutes":
        actual = actual_players_for_game(context, game_id, team["abbrev"])
        if actual:
            pool = []
            for row in actual:
                player = players_by_name.get(normalize_name(row["player_name"] or row.get("name")))
                if player and not row.get("dnp") and float(row.get("minutes") or 0) > 0:
                    pool.append({"player": player, "minutes": float(row.get("minutes") or 0), "actual": row})
                elif not row.get("dnp") and float(row.get("minutes") or 0) > 0:
                    pool.append({"player": synthetic_actual_player(row, team), "minutes": float(row.get("minutes") or 0), "actual": row})
            if pool:
                cache[cache_key] = normalize_minutes(pool)
                return cache[cache_key]
    roster = [player for player in canonical["players"] if player.get("team_id") == team["id"] and projected_game_minutes(player) > 0]
    top = sorted(roster, key=projected_game_minutes, reverse=True)[:14]
    pool = [{"player": player, "minutes": projected_game_minutes(player), "actual": None} for player in top]
    if mode == "sandbox-sim":
        from .health import sandbox_health_adjusted_pool
        from .game_minutes import GARBAGE_EXTRAS_LIMIT

        # One availability pass covers the rotation and the healthy players outside it (garbage-time candidates).
        used = {player["id"] for player in top}
        others = [{"player": player, "minutes": 0.0, "actual": None} for player in canonical["players"]
                  if player.get("team_id") == team["id"] and player["id"] not in used and not player.get("_inactive_player")]
        checked = sandbox_health_adjusted_pool(canonical, game_date, pool + others)
        pool = [item for item in checked if item["player"]["id"] in used]
        reserves = sorted((item for item in checked if item["player"]["id"] not in used),
                          key=lambda item: (-float(item["player"].get("current_ability") or 0.0), item["player"]["id"]))
        cache[("reserves", *cache_key)] = reserves[:GARBAGE_EXTRAS_LIMIT]
    cache[cache_key] = normalize_minutes(pool)
    return cache[cache_key]


SHORT_HANDED_MIN_PLAYERS = 5


def short_handed_recall(context: dict[str, Any], team: dict[str, Any], pool: list[dict[str, Any]],
                        game_date: str | None) -> list[dict[str, Any]]:
    """Season-loop bridge for Stage 2 in a save (S2-MULTISEASON; generated games, Stage 2 path only).

    Late in a season a team out of the race shuts healthy veterans down, and with injuries on top the health pass can
    leave fewer than five players (SAC on 2028-04-10 of the seed-20261125 run had four). Today's engine plays such a
    game short-handed; Stage 2 needs five on the floor. Here the coach recalls the best healthy players he had rested or
    shut down, just enough to field five. Injured players stay out. Normal play (today's engine) never calls this."""
    playing = [item for item in pool if float(item.get("minutes") or 0.0) > 0]
    if len(playing) >= SHORT_HANDED_MIN_PLAYERS:
        return pool
    from .health import sandbox_health_adjusted_pool
    canonical = context["canonical"]
    used = {item["player"]["id"] for item in pool}
    candidates = [{"player": player, "minutes": 0.0, "actual": None} for player in canonical["players"]
                  if player.get("team_id") == team["id"] and player["id"] not in used
                  and not player.get("_inactive_player")]
    rest_keys = ("rest_shutdown", "rest_game_id", "rest_date", "user_rest")
    ids = {item["player"]["id"] for item in candidates}
    states = [{k: v for k, v in state.items() if k not in rest_keys} if state.get("player_id") in ids else state
              for state in canonical.get("player_health_states") or []]
    healthy = sandbox_health_adjusted_pool({"player_health_states": states, "injury_events": canonical.get("injury_events", [])},
                                           game_date, candidates)
    healthy.sort(key=lambda item: (-float(item["player"].get("current_ability") or 0.0), item["player"]["id"]))
    recalled = [{**item, "minutes": max(projected_game_minutes(item["player"]), 12.0), "short_handed_recall": True}
                for item in healthy[:SHORT_HANDED_MIN_PLAYERS - len(playing)]]
    if not recalled:
        return pool
    return normalize_minutes(playing + recalled)


def return_ramped_player_pool(pool: list[dict[str, Any]], coach: CoachRating | None) -> list[dict[str, Any]]:
    """Players back from an absence play fewer minutes for a few games (evidence ramp, head coach rotation management)."""
    if not any(item.get("health_return_absence") for item in pool):
        return pool
    from .injury_model import return_minutes_multiplier
    star = float((coach.ratings if coach else {}).get("rotation_management", 3.0))
    adjusted = []
    for item in pool:
        absence = int(item.get("health_return_absence") or 0)
        if absence:
            factor = return_minutes_multiplier(absence, int(item.get("health_games_since_return") or 0), star)
            item = {**item, "minutes": round(float(item.get("minutes") or 0.0) * factor, 3), "return_minutes_factor": factor}
        adjusted.append(item)
    return normalize_minutes(adjusted, exact=True)


def pinned_game_pool(canonical: dict[str, Any], pool: list[dict[str, Any]], team_id: Any, game_id: Any) -> list[dict[str, Any]]:
    """The GM's own numbers for this one game (Home's Next game tab; save.apply_save_rotation_projection puts them on
    the league as "_next_game_pins"): his players keep them and the others share the rest (rotation_plans.pinned_pool).
    Both engines call it right after the return ramp. Without numbers for this game the pool is returned untouched (no
    random draws either way)."""
    entry = (canonical.get("_next_game_pins") or {}).get(team_id)
    if not entry or not entry.get("pins"):
        return pool
    from .rotation_plans import is_for_game, pinned_pool
    if not is_for_game(entry, game_id):
        return pool
    return pinned_pool(pool, entry["pins"])


def game_starters(pool: list[dict[str, Any]], lineup: list[str] | None, mode: str,
                  sixth_men: set[str] | frozenset[str] = frozenset()) -> set[str]:
    """The five who start tonight (recorded in the box score as `starter`).

    Replayed games: the real box score's starters. Generated games: the coach's starting five (the save's stored lineup,
    slot order) among tonight's available players; any open spot goes to the healthy player with the most planned
    minutes tonight (the coach's next man up), a computer coach's sixth man staying on the bench unless nobody else is left
    (coach_lineups). Without a stored lineup the five biggest planned minutes start."""
    playing = [item for item in pool if float(item.get("minutes") or 0.0) > 0]
    if mode == "replay-real-minutes" and any(item.get("actual") for item in playing):
        return {item["player"]["id"] for item in playing if (item.get("actual") or {}).get("starter")}
    available = {item["player"]["id"] for item in playing}
    starters = [pid for pid in (lineup or []) if pid in available][:5]
    rest = sorted((item for item in playing if item["player"]["id"] not in starters),
                  key=lambda item: (item["player"]["id"] in sixth_men, -float(item.get("minutes") or 0.0), str(item["player"]["id"])))
    starters += [item["player"]["id"] for item in rest[:5 - len(starters)]]
    return set(starters)


def game_day_rotation(
    pool: list[dict[str, Any]], team_id: str, game_id: str, seed: int, starters: set[str] | None = None,
    depth: float = 0.0,
) -> list[dict[str, Any]]:
    """Tonight's rotation around the coach's or GM's targets (game_minutes.tonight_rotation); tonight's starters always
    play.

    Kept under the old name because stage2/engine.py imports it."""
    from .game_minutes import tonight_rotation
    return tonight_rotation(pool, team_id, game_id, seed, starters, depth)


def matchup_adjusted_player_pool(
    canonical: dict[str, Any],
    pool: list[dict[str, Any]],
    opponent_pool: list[dict[str, Any]],
    coach: CoachRating | None,
    game_id: str,
    seed: int,
) -> list[dict[str, Any]]:
    """Small coach-driven game-plan minutes nudges around the shared rotation."""
    if not pool or not opponent_pool or coach is None:
        return pool
    ratings = coach.ratings
    if "rotation_management" in ratings:
        # Save staff: the head coach's rotation management and the defensive coordinator's matchup scheming.
        adjustment_skill = ((float(ratings["rotation_management"]) - 3.0) * 0.45
                            + (float(ratings.get("matchup_scheming", 3.0)) - 3.0) * 0.32)
    else:
        adjustment_skill = (
            (float(ratings.get("matchup_adjustments", 3.0)) - 3.0) * 0.55
            + (float(ratings.get("hands_on_control", 3.0)) - 3.0) * 0.22
        )
    if abs(adjustment_skill) < 0.05:
        return pool

    def weighted_opp_feature(key: str) -> float:
        total = sum(float(item.get("minutes") or 0.0) for item in opponent_pool) or 1.0
        return sum(
            player_feature_vector(canonical, item["player"]).features.get(key, 50.0) * float(item.get("minutes") or 0.0)
            for item in opponent_pool
        ) / total

    opp_creation = weighted_opp_feature("shot_creation")
    opp_spacing = weighted_opp_feature("spacing")
    opp_rim = weighted_opp_feature("rim_deterrence")
    opp_rebounding = weighted_opp_feature("offensive_rebounding")
    rng = random.Random(f"{seed}:{game_id}:{coach.team_id}:matchup_rotation")
    adjusted: list[dict[str, Any]] = []
    deltas: dict[str, float] = {}
    for item in pool:
        player = item["player"]
        features = player_feature_vector(canonical, player).features
        minutes = float(item.get("minutes") or 0.0)
        if minutes <= 0:
            adjusted.append(item)
            continue
        defense_score = (
            max(0.0, opp_creation - 58.0) * (features.get("defensive_events", 50.0) - 50.0) * 0.0024
            + max(0.0, opp_spacing - 60.0) * (features.get("defensive_weak_link", 50.0) - 50.0) * -0.0018
        )
        offense_score = max(0.0, opp_rim - 60.0) * (features.get("spacing", 50.0) - 50.0) * 0.0018
        glass_score = max(0.0, opp_rebounding - 58.0) * (
            features.get("offensive_rebounding", 50.0) + features.get("rim_deterrence", 50.0) - 100.0
        ) * 0.0012
        raw_delta = (defense_score + offense_score + glass_score + rng.uniform(-0.12, 0.12)) * adjustment_skill
        cap = 1.8 if minutes >= 18 else 1.2
        deltas[player["id"]] = clamp(raw_delta, -cap, cap)
        adjusted.append({**item})
    for item in adjusted:
        player_id = item["player"]["id"]
        current = float(item.get("minutes") or 0.0)
        item["minutes"] = clamp(current + deltas.get(player_id, 0.0), max(0.0, current - 2.0), min(42.0, current + 2.0))
    return normalize_minutes(adjusted)


def synthetic_actual_player(row: dict[str, Any], team: dict[str, Any]) -> dict[str, Any]:
    name = row.get("player_name") or row.get("name") or "Unknown Player"
    return {
        "id": stable_id("actual_player", team["id"], name),
        "name": name,
        "normalized_name": normalize_name(name),
        "team_id": team["id"],
        "position": "",
        "minutes_projection": float(row.get("minutes") or 0),
        "actual_points": float(row.get("points") or 0),
        "rotation_priority": "actual_boxscore_unmatched",
    }


def actual_players_for_game(context: dict[str, Any], game_id: str, team_abbrev: str) -> list[dict[str, Any]]:
    boxscore = context.get("indices", {}).get("boxscores_by_game_id", {}).get(str(game_id))
    if boxscore:
        return [player for player in boxscore["players"] if normalize_game_team_abbrev(player.get("team_abbrev")) == team_abbrev]
    minutes = context["real_minutes"].get(str(game_id), {}).get("players", [])
    return [{"player_name": row.get("name"), **row} for row in minutes if normalize_game_team_abbrev(row.get("team_abbr")) == team_abbrev]


def normalize_game_team_abbrev(abbrev: str | None) -> str | None:
    if abbrev is None:
        return None
    return {
        "WSH": "WAS",
        "UTAH": "UTA",
        "GS": "GSW",
        "SA": "SAS",
        "NY": "NYK",
        "NO": "NOP",
        "PHO": "PHX",
        "BRK": "BKN",
        "CHO": "CHA",
    }.get(abbrev, abbrev)


def normalize_minutes(pool: list[dict[str, Any]], *, exact: bool = False, cap: float = 48.0) -> list[dict[str, Any]]:
    """Scale a team's minutes to 240 without anyone passing `cap` (a full game unless the caller sets less)."""
    raw_minutes = [max(0.0, float(item.get("minutes") or 0.0)) for item in pool]
    total = sum(raw_minutes)
    if total <= 0:
        return pool
    minutes = [value * 240.0 / total for value in raw_minutes]
    capped = {idx for idx, value in enumerate(minutes) if value >= cap}
    while capped:
        remaining_total = 240.0 - cap * len(capped)
        uncapped = [idx for idx in range(len(minutes)) if idx not in capped]
        if not uncapped:
            break
        uncapped_raw = sum(raw_minutes[idx] for idx in uncapped)
        if uncapped_raw <= 0:
            break
        changed = False
        for idx in uncapped:
            next_value = raw_minutes[idx] * remaining_total / uncapped_raw
            if next_value >= cap:
                capped.add(idx)
                changed = True
            minutes[idx] = min(cap, next_value)
        if not changed:
            break
    for idx in capped:
        minutes[idx] = cap
    if exact:
        # Assign the leftover hundredths to the largest fractional remainders.
        # A full-game player or a DNP cannot receive a rounding minute.
        hundredths = [math.floor(value * 100) for value in minutes]
        remainders = sorted(
            (idx for idx, value in enumerate(minutes) if 0 < value < cap),
            key=lambda idx: minutes[idx] * 100 - hundredths[idx],
            reverse=True,
        )
        left = 24000 - sum(hundredths)
        for idx in remainders[:left]:
            hundredths[idx] += 1
        return [{**item, "minutes": value / 100} for item, value in zip(pool, hundredths)]
    return [{**item, "minutes": round(min(cap, max(0.0, minutes[idx])), 2)} for idx, item in enumerate(pool)]


def projected_game_minutes(player: dict[str, Any]) -> float:
    """Normalize mixed raw minute inputs into a single-game rotation estimate."""
    minutes = float(player.get("minutes_projection") or 0.0)
    if minutes > 80:
        minutes = minutes / 82.0
    return round(clamp(minutes, 0.0, 42.0), 3)


def curry_off_ball_veteran_profile(player: dict[str, Any] | None) -> bool:
    return normalize_name((player or {}).get("name") or "") == "stephen curry"


def game_team_features(context: dict[str, Any] | None, canonical: dict[str, Any], team: dict[str, Any], pool: list[dict[str, Any]], mode: str,
                       game_date: str | None = None) -> dict[str, float]:
    """Team features for tonight's pool. game_date: replayed games judge absences against the real season's rotation
    (replay_expected_rotation) instead of the save-less universe's roster."""
    expected = None
    if mode == "replay-real-minutes" and context is not None and game_date and REPLAY_SEASON_ROTATION:
        expected = replay_expected_rotation(context, team, game_date)
    cache_key = None
    if context is not None:
        pool_key = tuple(
            (
                item["player"]["id"],
                round(float(item.get("minutes") or 0), 3),
                round(float(item.get("health_fatigue") or 0), 3),
                round(float(item.get("health_rust") or 0), 3),
                item.get("health_status"),
            )
            for item in pool
        )
        cache_key = (team["id"], mode, pool_key, game_date if expected is not None else None)
        cache = context.setdefault("sim_cache", {}).setdefault("team_features", {})
        if cache_key in cache:
            return dict(cache[cache_key])
    if pool:
        features = lineup_feature_vector(canonical, pool)
    else:
        features = team_feature_vector(canonical, team).features
    features = (apply_availability_dependency_adjustments(canonical, team, pool, features, expected=expected,
                                                          absent_only=expected is not None) if pool else features)
    features = apply_manifesto_feature_adjustments(context, canonical, team, pool, features)
    if mode == "sandbox-sim" and "pace_habit" in features:
        features = {**features, "pace_habit_ref": round(league_pace_habit_reference(canonical), 4)}
    if context is not None and cache_key is not None:
        context["sim_cache"]["team_features"][cache_key] = dict(features)
    return features


def apply_manifesto_feature_adjustments(context: dict[str, Any] | None, canonical: dict[str, Any], team: dict[str, Any], pool: list[dict[str, Any]], features: dict[str, float]) -> dict[str, float]:
    """Compatibility hook: historical write-ups are context, never live ratings.

    Creation, spacing, defense and availability are calculated from the current
    personnel above. Prose has no roster/date/health ownership and may describe
    negated or hypothetical situations, so it cannot adjust those features.
    """
    return features


def apply_availability_dependency_adjustments(canonical: dict[str, Any], team: dict[str, Any], pool: list[dict[str, Any]], features: dict[str, float],
                                              *, expected: list[tuple[dict[str, Any], float]] | None = None,
                                              absent_only: bool = False) -> dict[str, float]:
    adjusted = dict(features)
    rows = (availability_dependency_rows(canonical, team, pool, expected=expected, absent_only=absent_only)
            if ABSENCE_PENALTY_SCALE else [])
    if rows and ABSENCE_PENALTY_SCALE != 1.0:
        rows = [{key: value * ABSENCE_PENALTY_SCALE for key, value in row.items()} for row in rows]
    if not rows:
        adjusted["availability_dependency_penalty"] = 0.0
        adjusted["availability_dependency_count"] = 0
        for key in ["creation_gap", "spacing_gap", "passing_gap", "anchor_gap", "defensive_event_gap"]:
            adjusted[f"availability_{key}"] = 0.0
        return adjusted
    total_penalty = 0.0
    gap_totals = {"creation_gap": 0.0, "spacing_gap": 0.0, "passing_gap": 0.0, "anchor_gap": 0.0, "defensive_event_gap": 0.0}
    for row in rows:
        penalty = row["penalty"]
        total_penalty += penalty
        for key in gap_totals:
            gap_totals[key] += float(row.get(key) or 0.0)
        adjusted["impact"] = adjusted.get("impact", 50) - penalty * 0.45
        adjusted["primary_creator"] = adjusted.get("primary_creator", 50) - penalty * 0.75 - row["creation_gap"] * 0.035
        adjusted["top_creation"] = adjusted.get("top_creation", 50) - penalty * 0.55 - row["creation_gap"] * 0.025
        adjusted["star_power"] = adjusted.get("star_power", 50) - penalty * 0.5
        adjusted["shot_creation"] = adjusted.get("shot_creation", 50) - penalty * 0.45 - row["creation_gap"] * 0.03
        adjusted["scoring_usage"] = adjusted.get("scoring_usage", 50) - penalty * 0.5 - row["creation_gap"] * 0.04
        adjusted["passing"] = adjusted.get("passing", 50) - row["passing_gap"] * 0.03
        adjusted["spacing"] = adjusted.get("spacing", 50) - row["spacing_gap"] * 0.025
        adjusted["defensive_anchor"] = adjusted.get("defensive_anchor", 50) - penalty * 0.55 - row["anchor_gap"] * 0.035
        adjusted["rim_deterrence"] = adjusted.get("rim_deterrence", 50) - row["anchor_gap"] * 0.025
        adjusted["defensive_events"] = adjusted.get("defensive_events", 50) - row["defensive_event_gap"] * 0.025
    for key in ["impact", "scoring_usage", "shot_creation", "spacing", "rim_pressure", "offensive_rebounding", "defensive_events", "rim_deterrence", "passing", "defensive_weak_link", "top_creation", "star_power", "primary_creator", "defensive_anchor"]:
        if key in adjusted:
            adjusted[key] = clamp(float(adjusted[key]), 1, 99)
    adjusted.update(offensive_feature_summary_from_values(adjusted))
    adjusted.update(defensive_feature_summary_from_values(adjusted))
    adjusted["availability_dependency_penalty"] = round(total_penalty, 3)
    adjusted["availability_dependency_count"] = len(rows)
    for key, value in gap_totals.items():
        adjusted[f"availability_{key}"] = round(value, 3)
    return {key: round(value, 3) for key, value in adjusted.items()}


# Replayed 2025-26 games used to judge absences against the save-less universe's roster, which is the 2026-27 offseason
# roster: every player a team added in the 2026 offseason counted as missing from every one of its 2025-26 games, and
# players it lost never did. Replayed games now use the real season's rotation (2026-11-20, game-context audit).
REPLAY_SEASON_ROTATION = True
REPLAY_ROTATION_MIN_GAMES = 5
# Extra penalty for a missing rotation player (availability_dependency_rows: lost creation, spacing, rim protection),
# on top of tonight's lineup already lacking him (his minutes go to the players who actually play). Measured
# 2026-11-20 with the real season's rotation: the market priced the extra penalty at -0.14 (se 0.04) of its size and
# the real results at +0.06 (se 0.19); every bit of it made the engine's win picks worse. The lineup itself carries the
# absence, so the extra penalty is off (0.0); the machinery stays for experiments.
ABSENCE_PENALTY_SCALE = 0.0


def replay_expected_rotation(context: dict[str, Any], team: dict[str, Any], game_date: str) -> list[tuple[dict[str, Any], float]]:
    """The team's real 2025-26 rotation on game_date: every player who played for it on or before and on or after that
    date (on the roster then), with his average minutes in the games he played for it. Replayed games only."""
    cache = context.setdefault("sim_cache", {}).setdefault("replay_rotation", {})
    abbrev = team["abbrev"]
    if abbrev not in cache:
        players_by_name = context.get("indices", {}).get("players_by_name") or {
            normalize_name(player["name"]): player for player in context["canonical"]["players"]}
        stints: dict[str, list[tuple[str, float]]] = defaultdict(list)
        for box in context.get("boxscores") or []:
            day = str(box.get("date") or "")[:10]
            for row in box.get("players") or []:
                if normalize_game_team_abbrev(row.get("team_abbrev")) != abbrev or row.get("dnp"):
                    continue
                minutes = float(row.get("minutes") or 0.0)
                if minutes > 0 and day:
                    stints[normalize_name(row.get("player_name") or "")].append((day, minutes))
        cache[abbrev] = [
            (players_by_name[name], min(d for d, _ in games), max(d for d, _ in games), sum(m for _, m in games) / len(games))
            for name, games in sorted(stints.items())
            if name in players_by_name and len(games) >= REPLAY_ROTATION_MIN_GAMES
        ]
    day = str(game_date)[:10]
    return [(player, round(minutes, 3)) for player, first, last, minutes in cache[abbrev] if first <= day <= last]


def availability_dependency_rows(canonical: dict[str, Any], team: dict[str, Any], pool: list[dict[str, Any]], *,
                                 expected: list[tuple[dict[str, Any], float]] | None = None,
                                 absent_only: bool = False) -> list[dict[str, float]]:
    """Rotation players missing tonight. expected: (player, expected minutes) in place of the roster's projections;
    absent_only: only players who did not play at all count as missing (replayed games, where partial minutes would
    leak the game's flow)."""
    if expected is None:
        expected = [(player, projected_game_minutes(player)) for player in canonical["players"] if player["team_id"] == team["id"]]
    team_players = [(player, minutes) for player, minutes in expected if minutes >= 18]
    if not team_players:
        return []
    available_minutes = {normalize_name(item["player"]["name"]): float(item.get("minutes") or 0) for item in pool}
    available_features = [
        health_adjusted_player_features(player_feature_vector(canonical, item["player"]).features, item)
        for item in pool
        if float(item.get("minutes") or 0) >= 8
    ]
    rows = []
    for player, expected_minutes in team_players:
        actual_minutes = available_minutes.get(normalize_name(player["name"]), 0.0)
        if absent_only:
            actual_minutes = expected_minutes if actual_minutes > 0 else 0.0
        lost_share = clamp((expected_minutes - actual_minutes) / max(expected_minutes, 1.0), 0.0, 1.0)
        if lost_share < 0.45:
            continue
        player_features = player_feature_vector(canonical, player).features
        primary = primary_creator_score(player_features)
        anchor = defensive_anchor_score(player_features)
        dependency = max(
            player_features.get("impact", 50),
            primary,
            anchor,
            player_features.get("spacing", 50) if player_features.get("spacing", 50) >= 78 else 50,
            player_features.get("passing", 50) if player_features.get("passing", 50) >= 78 else 50,
        )
        if dependency < 65 and expected_minutes < 28:
            continue
        replacement = replacement_context_for_absence(player_features, available_features)
        creation_gap = max(0.0, primary - replacement["primary_creator"])
        anchor_gap = max(0.0, anchor - replacement["defensive_anchor"])
        spacing_gap = max(0.0, player_features.get("spacing", 50) - replacement["spacing"]) if player_features.get("spacing", 50) >= 78 else 0.0
        passing_gap = max(0.0, player_features.get("passing", 50) - replacement["passing"]) if player_features.get("passing", 50) >= 78 else 0.0
        event_gap = max(0.0, player_features.get("defensive_events", 50) - replacement["defensive_events"]) if player_features.get("defensive_events", 50) >= 70 else 0.0
        role_gap = max(creation_gap, anchor_gap, spacing_gap * 0.65, passing_gap * 0.6, event_gap * 0.55)
        penalty = lost_share * clamp((dependency - 60) * 0.035 + role_gap * 0.028 + expected_minutes * 0.012, 0.15, 4.6)
        rows.append(
            {
                "penalty": round(penalty, 3),
                "creation_gap": round(creation_gap * lost_share, 3),
                "anchor_gap": round(anchor_gap * lost_share, 3),
                "spacing_gap": round(spacing_gap * lost_share, 3),
                "passing_gap": round(passing_gap * lost_share, 3),
                "defensive_event_gap": round(event_gap * lost_share, 3),
            }
        )
    return rows


def replacement_context_for_absence(player_features: dict[str, float], available_features: list[dict[str, float]]) -> dict[str, float]:
    if not available_features:
        return {"primary_creator": 50.0, "defensive_anchor": 50.0, "spacing": 50.0, "passing": 50.0, "defensive_events": 50.0}
    return {
        "primary_creator": max(primary_creator_score(features) for features in available_features),
        "defensive_anchor": max(defensive_anchor_score(features) for features in available_features),
        "spacing": weighted_top_average([features.get("spacing", 50) for features in available_features], [1.0 for _ in available_features], top_n=3),
        "passing": max(features.get("passing", 50) for features in available_features),
        "defensive_events": weighted_top_average([features.get("defensive_events", 50) for features in available_features], [1.0 for _ in available_features], top_n=3),
    }


def apply_manifesto_expectation_adjustments(low: str, adjusted: dict[str, float], notes: list[str]) -> None:
    """Retained for callers of the old helper; expectations do not alter skills."""
    return None


def lineup_feature_vector(canonical: dict[str, Any], pool: list[dict[str, Any]]) -> dict[str, float]:
    player_features = {
        item["player"]["id"]: health_adjusted_player_features(player_feature_vector(canonical, item["player"]).features, item)
        for item in pool
    }
    weights = {item["player"]["id"]: max(1.0, float(item.get("minutes") or 0)) for item in pool}
    features = {}
    for key in ["impact", "scoring_usage", "shot_creation", "spacing", "rim_pressure", "offensive_rebounding", "defensive_events", "rim_deterrence", "passing", "stamina", "playoff_translation", "defensive_weak_link"]:
        features[key] = weighted_average([player_features[item["player"]["id"]][key] for item in pool], [weights[item["player"]["id"]] for item in pool])
    features.update(age_context_features([item["player"] for item in pool], [weights[item["player"]["id"]] for item in pool]))
    if pool and all(player_features[item["player"]["id"]].get("pace_habit") is not None for item in pool):
        features["pace_habit"] = weighted_average([player_features[item["player"]["id"]]["pace_habit"] for item in pool],
                                                  [weights[item["player"]["id"]] for item in pool])
    usage_values = [player_features[item["player"]["id"]]["usage"] for item in pool]
    usage_weights = [weights[item["player"]["id"]] for item in pool]
    features["depth"] = sum(1 for item in pool if float(item.get("minutes") or 0) >= 12)
    features["creation_burden"] = max(usage_values or [50])
    features["top_creation"] = weighted_top_average(usage_values, usage_weights, top_n=3)
    features["star_power"] = weighted_top_average([player_star_power_score(player_features[item["player"]["id"]]) for item in pool], usage_weights, top_n=3)
    features["primary_creator"] = max([primary_creator_score(player_features[item["player"]["id"]]) for item in pool] or [50])
    features["defensive_anchor"] = max([defensive_anchor_score(player_features[item["player"]["id"]]) for item in pool] or [50])
    features.update(
        flatten_spatial_profile(
            team_zone_grids(
                canonical,
                str(pool[0]["player"].get("team_id") or "lineup") if pool else "lineup",
                {item["player"]["id"]: float(item.get("minutes") or 0.0) for item in pool},
                roster=[item["player"] for item in pool],
            )
        )
    )
    features.update(lineup_fit_features([(item["player"], player_features[item["player"]["id"]], float(item.get("minutes") or 0.0)) for item in pool]))
    from .offense import extend_lineup_features
    extend_lineup_features(features, player_features, weights)
    features.update(offensive_feature_summary_from_values(features))
    features.update(defensive_feature_summary_from_values(features))
    return {key: round(value, 3) for key, value in features.items()}


RUST_PENALTY_PER_POINT = 0.08
RUST_PENALTY_CAP = 4.0
RUST_DECAY_PER_STEP = 7.5  # health config tuning "rust_decay_per_game" at an average recovery staff


def rust_penalty_points(rust: float) -> float:
    """In-game rating penalty for return-from-injury rust (scaled per feature in health_adjusted_player_features)."""
    return clamp(float(rust or 0.0) * RUST_PENALTY_PER_POINT, 0.0, RUST_PENALTY_CAP)


def rust_display(state: dict[str, Any] | None) -> dict[str, Any]:
    """Return-to-play fields for the GUI (active players): the exact current rust penalty and how many games until
    it is gone, the coach's minutes limit for his next game (share of normal at an average rotation manager) and how
    many games until full minutes, and the coach's rest suggestion (user's team)."""
    state = state or {}
    if str(state.get("availability_status") or "active") != "active":
        return {}
    out: dict[str, Any] = {}
    rust = float(state.get("rust") or 0.0)
    absence = int(state.get("return_absence_games") or 0)
    # Games played since the return, including his last game (the state is read after the day's games).
    played = int(state.get("games_since_return") or 0) + (1 if state.get("ramp_last_game") else 0)
    if absence and state.get("return_rust") is not None:
        rust = max(0.0, float(state["return_rust"]) - RUST_DECAY_PER_STEP * played)   # what his next game carries
    if rust > 0:
        games = max(1, math.ceil(rust / RUST_DECAY_PER_STEP))
        out.update({"rust": round(rust, 1), "rust_penalty": round(rust_penalty_points(rust), 1), "rust_games": games,
                    "rust_days": games})
    if absence:
        from .injury_model import return_minutes_multiplier, return_ramp_length
        left = return_ramp_length(absence) - played
        if left > 0:
            out.update({"minutes_limit_pct": round(100 * return_minutes_multiplier(absence, played)),
                        "minutes_limit_games": left})
    if state.get("rest_suggestion"):
        out["rest_suggestion"] = dict(state["rest_suggestion"])
    return out


FATIGUE_PLAYER_THRESHOLD = 50.0
FATIGUE_PLAYER_PENALTY = 0.05
# Team cost of tip-off fatigue (generated games): offense points per 100 possessions for each point of the rotation's
# minutes-weighted tip-off fatigue above the level of a team on one day's rest (12, measured in a full simulated
# season: on one day's rest about 12, on the second night of a back-to-back about 18, after two or more days about 6).
# Fitted so that a typical back-to-back costs about 1.5 points (the old schedule rule's 1.35; real 2025-26 teams on
# the second night of a back-to-back did 1.4 points worse than expected, 1.7 worse than on one day's rest and 2.1
# against a rested opponent: output/fatigue-rest/real_fatigue.py). A rested team gains a little, at most +0.4 (real
# teams with two or more days' rest did only 0.1 better than on one day's rest; the old rule gave +0.35 to +0.55).
FATIGUE_TEAM_REFERENCE = 12.0
FATIGUE_TEAM_OFFENSE_PER_POINT = 0.25
FATIGUE_TEAM_BONUS_CAP = 0.4
FATIGUE_TEAM_PENALTY_CAP = 4.0


def team_fatigue_excess(pool: list[dict[str, Any]]) -> float | None:
    """Minutes-weighted tip-off fatigue of the players dressing tonight, above a team's level on one day's rest;
    None without health tracking (replays and standalone games keep the schedule rule)."""
    if not pool or not any("health_fatigue" in item for item in pool):
        return None
    total = sum(float(item.get("minutes") or 0.0) for item in pool)
    if total <= 0:
        return None
    return sum(float(item.get("minutes") or 0.0) * (float(item.get("health_fatigue") or 0.0) - FATIGUE_TEAM_REFERENCE)
               for item in pool) / total


def fatigue_rest_effect(excess: float) -> dict[str, float]:
    offense = clamp(-FATIGUE_TEAM_OFFENSE_PER_POINT * excess, -FATIGUE_TEAM_PENALTY_CAP, FATIGUE_TEAM_BONUS_CAP)
    # Tired teams also play a little slower (the schedule rule's -0.85 pace on a back-to-back, scaled the same way).
    pace = offense * 0.63 if offense < 0 else min(0.1, offense * 0.2)
    return {"offense": round(offense, 4), "pace": round(pace, 4)}


def health_adjusted_player_features(features: dict[str, float], item: dict[str, Any]) -> dict[str, float]:
    fatigue = float(item.get("health_fatigue") or 0.0)
    rust = float(item.get("health_rust") or 0.0)
    if fatigue <= 0 and rust <= 0:
        return features
    # Only unusually high tip-off fatigue costs a player individually: real regulars' scoring and box production per
    # minute do not drop on the second night of a back-to-back (2025-26 box scores, output/fatigue-rest/real_fatigue.py),
    # so the normal back-to-back cost is the team-level effect (fatigue_rest_effect). Judgment: up to 2.5 rating points.
    fatigue_penalty = clamp(max(0.0, fatigue - FATIGUE_PLAYER_THRESHOLD) * FATIGUE_PLAYER_PENALTY, 0.0, 2.5)
    rust_penalty = rust_penalty_points(rust)
    penalty = fatigue_penalty + rust_penalty
    adjusted = dict(features)
    weights = {
        "impact": 1.0,
        "usage": 0.5,
        "scoring_usage": 0.7,
        "shot_creation": 0.75,
        "rim_pressure": 0.8,
        "defensive_events": 0.82,
        "rim_deterrence": 0.28,
        "passing": 0.32,
        "stamina": 1.15,
        "playoff_translation": 0.2,
        "defensive_weak_link": -0.62,
        "post_creation": 0.75,
        "assisted_finishing": 0.8,
        "screening": 0.6,
        "offensive_passing": 0.32,
    }
    for key, weight in weights.items():
        if key not in adjusted:
            continue
        if weight >= 0:
            # Upper bound is the player's own value: a fatigue penalty must never clip an elite (>99) rim protector.
            adjusted[key] = clamp(float(adjusted[key]) - penalty * weight, 1, max(99.0, float(adjusted[key])))
        else:
            adjusted[key] = clamp(float(adjusted[key]) + penalty * abs(weight), 1, 99)
    if adjusted.get("points_per36") is not None:
        # Fitted scoring rate (new ratings): ~1.2% fewer points per penalty point, about what the scoring-usage
        # weight above does to the old scoring weights.
        adjusted["points_per36"] = float(adjusted["points_per36"]) * (1.0 - penalty * 0.012)
    if features.get('offense_model_version'):
        for key, weight in (('two_pct', .0018), ('three_pct', .0012), ('ft_pct', .0006)):
            adjusted[key] = clamp(float(adjusted[key])-penalty*weight, .20, .95)
    return {key: round(value, 3) for key, value in adjusted.items()}


def age_context_features(players: list[dict[str, Any]], weights: list[float]) -> dict[str, float]:
    ages = [float(player.get("age") or 0.0) for player in players]
    known = [(age, weight) for age, weight in zip(ages, weights, strict=False) if age > 0]
    if not known:
        return {"average_age": 27.0, "old_core_share": 0.0, "very_old_core_share": 0.0}
    total_weight = sum(weight for _, weight in known)
    average_age = sum(age * weight for age, weight in known) / total_weight if total_weight else 27.0
    old_share = sum(weight for age, weight in known if age >= 34) / total_weight if total_weight else 0.0
    very_old_share = sum(weight for age, weight in known if age >= 37) / total_weight if total_weight else 0.0
    return {
        "average_age": round(average_age, 3),
        "old_core_share": round(old_share, 4),
        "very_old_core_share": round(very_old_share, 4),
    }


def offensive_feature_summary_from_values(features: dict[str, float]) -> dict[str, float]:
    creation = features.get("top_creation", features.get("creation_burden", 50))
    primary_creator = features.get("primary_creator", creation)
    spacing = features.get("spacing", 50)
    passing = features.get("passing", 50)
    rim_pressure = features.get("rim_pressure", 50)
    offensive_rebounding = features.get("offensive_rebounding", 50)
    return {
        "offense_creation": blend([creation, primary_creator, features.get("star_power", 50), passing]),
        "offense_spacing": spacing,
        "offense_pressure": blend([rim_pressure, creation]),
        "offense_possession_extension": offensive_rebounding,
        "offense_balance": blend([spacing, passing, rim_pressure]),
    }


def defensive_feature_summary_from_values(features: dict[str, float]) -> dict[str, float]:
    events = features.get("defensive_events", 50)
    rim = features.get("rim_deterrence", 50)
    anchor = features.get("defensive_anchor", blend([events, rim]))
    weak_link = features.get("defensive_weak_link", 50)
    return {
        "defense_activity": events,
        "defense_rim": rim,
        "defense_integrity": clamp(100 - weak_link, 1, 99),
        "defense_total": blend([events, rim, anchor, clamp(100 - weak_link, 1, 99)]),
    }


# New-ratings mode league scoring level (points per 100 possessions), 2026-11-17. The base constants were
# tuned on fully healthy projected rotations; with real availability and minutes (replaying the 2025-26 season,
# real absences included) new-ratings mode scored 113.2 points per team vs the NBA's 115.6, and a new-ratings
# save averaged 113.7 through Dec 15. Both teams get the same offset, so margins are unchanged.
# 2026-11-18 (ratings audit): 2.45 -> 1.60. The evidence-fitted rim recipe moved rim protection from high-minute
# guards to bigs and the evidence-shaped response lowered good-not-elite bigs, so league rim protection fell and the
# replay scored 116.8 per team (was 115.95; NBA 115.6). Re-centred by the same 0.85 points per 100; margins unchanged.
INPUTS_OFFENSE_CALIBRATION = 1.60
# League-average possessions and points per 100 before matchup/rest/coach adjustments. Were 99.5 / 110.5, which gave
# 116 points per 100 possessions (NBA 112.75) at low pace once box scores were split by real shooting rates. With the
# box now tied to the engine's possessions (box_variation MISS_FILL), 101.3 / 107.9 give pace ~102.5, ~112 per 100 and
# TS ~.58 in real-minutes replay for both rating sets (2026-11-17).
BASE_POSSESSIONS = 101.3
# Players' pace habit (T05, early-attack / transition frequency) and team pace (2026-11-19, unused-ratings 2). Over the
# 30 teams of 2025-26, the real pace the engine missed (real minus a full-season replay with real minutes) rose with the
# team's minutes-weighted habit: slope 50.6 (se 13.7) possessions per unit in Basketball Index's possession-length
# pace, 56.6 on the engine's scale (r 0.57; output/unused-ratings-2/team_evidence.py). Pace is a game-level thing (both
# teams play the same number of possessions), so each team's possessions move by the sum of both teams' departures
# from the league habit. One team standard deviation of the habit (0.017) is about one possession a game.
PACE_HABIT_POSSESSIONS = 56.6
PACE_HABIT_REF = 0.4035   # league mean of the team habit (30 teams, real 2025-26 minutes): replayed games
PACE_HABIT_LIMIT = 4.0
# Generated games: the coaches' rotations give more minutes to quicker-paced players than real 2025-26 minutes did (the
# league's projected-minutes mean is ~0.416), which would add a possession to every game. The habit should spread
# teams, not move the league, so generated games are centred on the league's own projected-minutes mean.


def league_pace_habit_reference(canonical: dict[str, Any]) -> float:
    cache = canonical_sim_cache(canonical)
    if "pace_habit_ref" not in cache:
        num = den = 0.0
        for player in canonical.get("players", []):
            minutes = float(player.get("minutes_projection") or 0.0)
            if minutes <= 0 or player.get("_inactive_player"):
                continue
            habit = player_feature_vector(canonical, player, include_spatial=False).features.get("pace_habit")
            if habit is not None:
                num += habit * minutes
                den += minutes
        cache["pace_habit_ref"] = num / den if den else PACE_HABIT_REF
    return cache["pace_habit_ref"]


def pace_habit_possessions(team_features: dict[str, float], opp_features: dict[str, float]) -> float:
    own, opp = team_features.get("pace_habit"), opp_features.get("pace_habit")
    if own is None or opp is None or not PACE_HABIT_POSSESSIONS:
        return 0.0
    ref = float(team_features.get("pace_habit_ref", PACE_HABIT_REF))
    return clamp(PACE_HABIT_POSSESSIONS * ((float(own) - ref) + (float(opp) - ref)), -PACE_HABIT_LIMIT, PACE_HABIT_LIMIT)


# Was 107.9. The absence penalty (now off) and the old-core penalty (now a fifth) used to take about 2 points per 100
# off nearly every replayed team (the absence check counted 2026 offseason signings as missing), and the league level
# had been tuned with them on; removing them raised replayed totals by 4.0 points. 105.9 puts the league back.
BASE_OFF_RATING = 105.9


def league_offense_calibration(canonical: dict[str, Any]) -> float:
    from .ratings_model import uses_inputs_model
    return INPUTS_OFFENSE_CALIBRATION if uses_inputs_model(canonical) else 0.0


def mean_off_rating(
    canonical: dict[str, Any],
    team_features: dict[str, float],
    opp_features: dict[str, float],
    coach_mod: dict[str, float],
    opp_coach_mod: dict[str, float],
    shot_diet: dict[str, float],
    *,
    home_mod: float,
    rest_mod: dict[str, float],
    age_mod: dict[str, float],
    opp_age_mod: dict[str, float],
    availability_mod: dict[str, float],
    opp_availability_mod: dict[str, float],
    game_env_mod: dict[str, float],
    matchup_total_mod: dict[str, float],
    creator_mod: float,
    spacing_mod: float,
    rest_context: dict[str, Any] | None,
) -> float:
    """Expected points per 100 possessions before game-to-game noise (the terms are summed in a fixed order)."""
    from .offense import team_contribution
    return (
        BASE_OFF_RATING
        + league_offense_calibration(canonical)
        + lineup_quality_effect(team_features, opp_features)
        + unsupported_creation_effect(team_features)
        + (team_features["offense_creation"] - 50) * 0.16
        + (team_features["offense_spacing"] - 50) * 0.15
        + (team_features["offense_pressure"] - 50) * 0.08
        + (team_features["offense_possession_extension"] - 50) * 0.06
        + team_contribution(team_features)
        + coach_mod["offense"]
        + ((float(coach_mod.get("playoff", 0.0)) - float(opp_coach_mod.get("playoff", 0.0))) * 0.5
           if (rest_context or {}).get("is_playoff") else 0.0)
        + availability_mod["offense"]
        + home_mod
        + rest_mod["offense"]
        + age_mod["offense"]
        + game_env_mod["offense"]
        + matchup_total_mod["offense"]
        + creator_mod
        + spacing_mod
        - (opp_features["defense_rim"] - 50) * 0.085
        - (opp_features["defense_total"] - 50) * 0.055
        - defensive_pressure_effect(team_features, opp_features)
        + opp_availability_mod["defense_leak"]
        + opp_age_mod["defense_leak"]
        - opp_coach_mod["defense"]
        - opponent_targeting_penalty(team_features, opp_features, opp_coach_mod)
        + shot_diet["shot_quality_delta"]
        + team_features.get("lineup_fit_offense", 0.0)
        + opp_features.get("lineup_fit_defense", 0.0)
    )


def lineup_fit_features(entries: list[tuple[dict[str, Any], dict[str, float], float]]) -> dict[str, float]:
    """Expected non-additive lineup fit (points per 100) for (player, features, minutes); see lineup_fit.py."""
    from .lineup_fit import lineup_fit_effect, player_fit_flags
    effect = lineup_fit_effect([(player_fit_flags(features, player), minutes) for player, features, minutes in entries])
    return {"lineup_fit_offense": effect["offense"], "lineup_fit_defense": effect["defense"]}


def neutral_off_rating(canonical: dict[str, Any], team_features: dict[str, float], opp_features: dict[str, float],
                       coach: CoachRating | None = None, opp_coach: CoachRating | None = None) -> float:
    """Expected offensive rating on a neutral floor with no rest, age or availability context (lineup analysis)."""
    coach_mod = scaled_coach_effect(coach, team_features)
    opp_coach_mod = scaled_coach_effect(opp_coach, opp_features)
    return mean_off_rating(
        canonical, team_features, opp_features, coach_mod, opp_coach_mod, team_shot_diet(team_features, opp_features, coach),
        home_mod=0.75, rest_mod=rest_effect(None), age_mod=age_fatigue_effect(team_features, None),
        opp_age_mod=age_fatigue_effect(opp_features, None), availability_mod=availability_gap_effect(team_features),
        opp_availability_mod=availability_gap_effect(opp_features), game_env_mod=game_environment_effect(None, None),
        matchup_total_mod=matchup_total_environment_effect(team_features, opp_features),
        creator_mod=creator_advantage(team_features, opp_features), spacing_mod=spacing_creation_interaction(team_features),
        rest_context=None,
    )


def simulate_team_line(
    canonical: dict[str, Any],
    team: dict[str, Any],
    opponent: dict[str, Any],
    pool: list[dict[str, Any]],
    team_features: dict[str, float],
    opp_features: dict[str, float],
    coach: CoachRating | None,
    opp_coach: CoachRating | None,
    rng: random.Random,
    is_home: bool = False,
    rest_context: dict[str, Any] | None = None,
    opp_rest_context: dict[str, Any] | None = None,
    *,
    score_state: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """One team's box score. A sandbox game draws both scores first (score_state) so the coach can manage minutes."""
    if score_state is None:
        score_state = draw_team_score(canonical, team_features, opp_features, coach, opp_coach, rng, is_home=is_home,
                                      rest_context=rest_context, opp_rest_context=opp_rest_context)
    player_lines = distribute_player_lines(canonical, team, pool, score_state["points"], score_state["possessions"], rng)
    return player_lines, _team_line(team, team_features, opp_features, score_state, player_lines)


# Scale on the gap between the two teams' expected ratings (1.0 = off). Tested 2026-11-19 on the betting-odds test (20
# runs a game, same random numbers): the engine's expected margins spread wider than the market's (game-specific swings
# 1.7x, team strengths 1.3x), and 0.85 cut the spread error vs the market 5.34 -> 4.61 (seed 1) and 5.22 -> 4.46 (seed
# 1001), but did not improve win-picking (Brier +0.0002 / +0.0005) and narrows team records (win% spread .156 -> .141 vs
# real .166), so it stays off. See docs/agents/tasks/winpick-shooters.md.
MATCHUP_STRENGTH_SCALE = 1.0
# Home court in points per 100 possessions (home, away). Were +1.9 / -0.4: a 2.3-point gap, which put the engine's
# average expected home margin at +2.6 against the market's +1.9 (2025-26 spreads; real home margin +1.6, se 0.4).
# Refit 2026-11-20 to a 1.75-point gap with the same sum, so league scoring is unchanged.
HOME_COURT_RATING = 1.625
AWAY_COURT_RATING = -0.125
# Shared pace (2026-11-20). Both teams in a game play nearly the same number of possessions: in the real 2025-26 box
# scores the two teams' possession counts correlate 0.86 and differ by about 2 (estimated; 1,018 games), and their
# scores' departures from the market's expectation correlate +0.26 (margins vary 14.1 around the market spread, totals
# 18.5 around the market total). The engine drew each team's possessions independently (sd 4.2), which made margins
# swing too much (14.9) and totals too little (14.9). Now tonight's pace is drawn once around the average of the two
# teams' expected possessions and each team departs from it a little.
SHARED_PACE = True
POSSESSION_SHARED_SD = 4.8
POSSESSION_OWN_SD = 1.5
POSSESSION_OWN_EXPECTED_SHARE = 0.0   # share of a team's own expected-pace difference it keeps (0: both use the average)


def draw_both_scores(canonical: dict[str, Any], home_features: dict[str, float], away_features: dict[str, float],
                     home_coach: CoachRating | None, away_coach: CoachRating | None, rng: random.Random,
                     home_context: dict[str, Any] | None, away_context: dict[str, Any] | None) -> tuple[dict, dict]:
    """Both teams' scores from the game's first random numbers: with SHARED_PACE, tonight's pace, then the home team's own
    possessions and rating, then the away team's (five numbers); without it, four (each team's possessions drawn alone).

    MATCHUP_STRENGTH_SCALE scales the gap between the two teams' expected offensive ratings (home court left out), with
    the game's expected total unchanged."""
    home_shift = away_shift = 0.0
    home_pace = away_pace = None
    if MATCHUP_STRENGTH_SCALE != 1.0:
        home = draw_team_score(canonical, home_features, away_features, home_coach, away_coach, rng, is_home=True,
                               rest_context=home_context, opp_rest_context=away_context, mean_only=True)
        away = draw_team_score(canonical, away_features, home_features, away_coach, home_coach, rng, is_home=False,
                               rest_context=away_context, opp_rest_context=home_context, mean_only=True)
        gap = (home["mean_off_rating"] - home["home_mod"]) - (away["mean_off_rating"] - away["home_mod"])
        home_shift = -(1.0 - MATCHUP_STRENGTH_SCALE) * gap / 2.0
        away_shift = -home_shift
    if SHARED_PACE:
        home_expected = expected_team_possessions(home_features, away_features, home_coach, away_coach, home_context, away_context)
        away_expected = expected_team_possessions(away_features, home_features, away_coach, home_coach, away_context, home_context)
        game_expected = (home_expected + away_expected) / 2.0
        game_pace = game_expected + rng.gauss(0, POSSESSION_SHARED_SD)
        home_pace = game_pace + POSSESSION_OWN_EXPECTED_SHARE * (home_expected - game_expected)
        away_pace = game_pace + POSSESSION_OWN_EXPECTED_SHARE * (away_expected - game_expected)
    home_score = draw_team_score(canonical, home_features, away_features, home_coach, away_coach, rng, is_home=True,
                                 rest_context=home_context, opp_rest_context=away_context, rating_shift=home_shift,
                                 game_pace=home_pace)
    away_score = draw_team_score(canonical, away_features, home_features, away_coach, home_coach, rng, is_home=False,
                                 rest_context=away_context, opp_rest_context=home_context, rating_shift=away_shift,
                                 game_pace=away_pace)
    return home_score, away_score


def _expected_possessions(team_features: dict[str, float], opp_features: dict[str, float], coach_mod: dict[str, float],
                          opp_coach_mod: dict[str, float], availability_mod: dict[str, float], rest_mod: dict[str, float],
                          age_mod: dict[str, float], game_env_mod: dict[str, float], matchup_total_mod: dict[str, float]) -> float:
    return (
        BASE_POSSESSIONS
        + (team_features["stamina"] - 50) * 0.05
        + (team_features["offensive_rebounding"] - 50) * 0.025
        + coach_mod["tempo"]
        + availability_mod["pace"]
        + rest_mod["pace"]
        + age_mod["pace"]
        + game_env_mod["pace"]
        + matchup_total_mod["pace"]
        + pace_habit_possessions(team_features, opp_features)
        - opp_coach_mod["tempo_control"] * 0.25
    )


def expected_team_possessions(team_features: dict[str, float], opp_features: dict[str, float], coach: CoachRating | None,
                              opp_coach: CoachRating | None, rest_context: dict[str, Any] | None,
                              opp_rest_context: dict[str, Any] | None) -> float:
    """A team's expected possessions before any random draw (the pace terms of draw_team_score only; cheap)."""
    return _expected_possessions(
        team_features, opp_features, scaled_coach_effect(coach, team_features), scaled_coach_effect(opp_coach, opp_features),
        availability_gap_effect(team_features), rest_effect(rest_context), age_fatigue_effect(team_features, rest_context),
        game_environment_effect(rest_context, opp_rest_context), matchup_total_environment_effect(team_features, opp_features))


def draw_team_score(
    canonical: dict[str, Any],
    team_features: dict[str, float],
    opp_features: dict[str, float],
    coach: CoachRating | None,
    opp_coach: CoachRating | None,
    rng: random.Random,
    *,
    is_home: bool = False,
    rest_context: dict[str, Any] | None = None,
    opp_rest_context: dict[str, Any] | None = None,
    rating_shift: float = 0.0,
    mean_only: bool = False,
    game_pace: float | None = None,
) -> dict[str, Any]:
    """Possessions, offensive rating and points for one team (two draws from the game RNG).

    rating_shift: added to the expected offensive rating (matchup_rating_shifts). mean_only: return only the expected
    offensive rating, expected possessions and the home-court term, with no random draw. game_pace: tonight's shared
    possession count (draw_both_scores); the team's possessions are drawn around it instead of around its own
    expectation."""
    coach_mod = scaled_coach_effect(coach, team_features)
    opp_coach_mod = scaled_coach_effect(opp_coach, opp_features)
    availability_mod = availability_gap_effect(team_features)
    opp_availability_mod = availability_gap_effect(opp_features)
    age_mod = age_fatigue_effect(team_features, rest_context)
    opp_age_mod = age_fatigue_effect(opp_features, opp_rest_context)
    shot_diet = team_shot_diet(team_features, opp_features, coach)
    home_mod = HOME_COURT_RATING if is_home else AWAY_COURT_RATING
    rest_mod = rest_effect(rest_context)
    game_env_mod = game_environment_effect(rest_context, opp_rest_context)
    matchup_total_mod = matchup_total_environment_effect(team_features, opp_features)
    creator_mod = creator_advantage(team_features, opp_features)
    spacing_mod = spacing_creation_interaction(team_features)

    def expected_rating() -> float:
        return mean_off_rating(
            canonical, team_features, opp_features, coach_mod, opp_coach_mod, shot_diet,
            home_mod=home_mod, rest_mod=rest_mod, age_mod=age_mod, opp_age_mod=opp_age_mod,
            availability_mod=availability_mod, opp_availability_mod=opp_availability_mod, game_env_mod=game_env_mod,
            matchup_total_mod=matchup_total_mod, creator_mod=creator_mod, spacing_mod=spacing_mod, rest_context=rest_context,
        )

    def expected_possessions() -> float:
        return _expected_possessions(team_features, opp_features, coach_mod, opp_coach_mod, availability_mod, rest_mod,
                                     age_mod, game_env_mod, matchup_total_mod)

    if mean_only:
        return {"mean_off_rating": expected_rating(), "home_mod": home_mod, "expected_possessions": expected_possessions()}
    if game_pace is not None:
        # Shared pace (draw_both_scores): tonight's game pace plus this team's own small departure from it.
        possessions = clamp(game_pace + rng.gauss(0, POSSESSION_OWN_SD), 84, 120)
    else:
        possessions = clamp(expected_possessions() + rng.gauss(0, 4.2), 84, 120)
    off_rating = expected_rating() + rating_shift + rng.gauss(0, 9.2)
    points = max(70, round(possessions * off_rating / 100))
    return {
        "coach_mod": coach_mod, "opp_coach_mod": opp_coach_mod, "availability_mod": availability_mod,
        "opp_availability_mod": opp_availability_mod, "age_mod": age_mod, "opp_age_mod": opp_age_mod,
        "shot_diet": shot_diet, "home_mod": home_mod, "rest_mod": rest_mod, "game_env_mod": game_env_mod,
        "matchup_total_mod": matchup_total_mod, "creator_mod": creator_mod, "spacing_mod": spacing_mod,
        "possessions": possessions, "off_rating": off_rating, "points": points, "rest_context": rest_context,
    }


def _team_line(team: dict[str, Any], team_features: dict[str, float], opp_features: dict[str, float],
               score_state: dict[str, Any], player_lines: list[dict[str, Any]]) -> dict[str, Any]:
    coach_mod = score_state["coach_mod"]
    opp_coach_mod = score_state["opp_coach_mod"]
    availability_mod = score_state["availability_mod"]
    opp_availability_mod = score_state["opp_availability_mod"]
    age_mod = score_state["age_mod"]
    opp_age_mod = score_state["opp_age_mod"]
    shot_diet = score_state["shot_diet"]
    home_mod = score_state["home_mod"]
    rest_mod = score_state["rest_mod"]
    game_env_mod = score_state["game_env_mod"]
    matchup_total_mod = score_state["matchup_total_mod"]
    creator_mod = score_state["creator_mod"]
    spacing_mod = score_state["spacing_mod"]
    possessions = score_state["possessions"]
    off_rating = score_state["off_rating"]
    points = score_state["points"]
    rest_context = score_state["rest_context"]
    team_line = {
        "team_id": team["id"],
        "team_abbrev": team["abbrev"],
        "points": points,
        "possessions": round(possessions, 1),
        "off_rating": round(off_rating, 2),
        "shot_diet": {key: round(value, 3) for key, value in shot_diet.items() if key != "shot_quality_delta"},
        "shot_quality_delta": round(shot_diet["shot_quality_delta"], 3),
        "feature_context": {
            "lineup_weighted": True,
            "lineup_fit_offense_delta": round(float(team_features.get("lineup_fit_offense", 0.0)), 3),
            "opponent_lineup_fit_defense_delta": round(float(opp_features.get("lineup_fit_defense", 0.0)), 3),
            "home_court_delta": round(home_mod, 3),
            "availability_offense_delta": round(availability_mod["offense"], 3),
            "availability_pace_delta": round(availability_mod["pace"], 3),
            "opponent_availability_defense_leak_delta": round(opp_availability_mod["defense_leak"], 3),
            "rest_offense_delta": round(rest_mod["offense"], 3),
            "rest_pace_delta": round(rest_mod["pace"], 3),
            "rest_context": rest_context or {},
            "age_offense_delta": round(age_mod["offense"], 3),
            "age_pace_delta": round(age_mod["pace"], 3),
            "opponent_age_defense_leak_delta": round(opp_age_mod["defense_leak"], 3),
            "recent_scoring_offense_delta": round(game_env_mod["offense"], 3),
            "recent_scoring_pace_delta": round(game_env_mod["pace"], 3),
            "matchup_total_offense_delta": round(matchup_total_mod["offense"], 3),
            "matchup_total_pace_delta": round(matchup_total_mod["pace"], 3),
            "creator_delta": round(creator_mod, 3),
            "spacing_creation_delta": round(spacing_mod, 3),
            "lineup_quality_delta": round(lineup_quality_effect(team_features, opp_features), 3),
            "unsupported_creation_delta": round(unsupported_creation_effect(team_features), 3),
            "coach_offense_delta": round(coach_mod["offense"], 3),
            "opponent_coach_defense_delta": round(-opp_coach_mod["defense"], 3),
            "defensive_pressure_delta": round(-defensive_pressure_effect(team_features, opp_features), 3),
        },
        "rebounds": sum(line["rebounds"] for line in player_lines),
        "assists": sum(line["assists"] for line in player_lines),
        "turnovers": sum(line["turnovers"] for line in player_lines),
        "steals": sum(line["steals"] for line in player_lines),
        "blocks": sum(line["blocks"] for line in player_lines),
        "fgm": sum(line.get("fgm", 0) for line in player_lines),
        "fga": sum(line.get("fga", 0) for line in player_lines),
        "fg3m": sum(line.get("fg3m", 0) for line in player_lines),
        "fg3a": sum(line.get("fg3a", 0) for line in player_lines),
        "ftm": sum(line.get("ftm", 0) for line in player_lines),
        "fta": sum(line.get("fta", 0) for line in player_lines),
    }
    missed_shots = max(0, int(team_line["fga"]) - int(team_line["fgm"]))
    offensive_rebound_rate = clamp(0.24 + (team_features["offensive_rebounding"] - 50.0) * 0.0022, 0.16, 0.38)
    team_line["offensive_rebounds"] = min(int(team_line["rebounds"]), int(round(missed_shots * offensive_rebound_rate)))
    team_line["defensive_rebounds"] = max(0, int(team_line["rebounds"]) - int(team_line["offensive_rebounds"]))
    return team_line


# How a team's points are shared between its players (STAR-LINES, 2026-11-30). Each player comes into the game with a
# fitted scoring rate (points per 36) that matches real players' rates one for one. A team scores what the game says it
# scores, so the rates on the floor have to be fitted to that total, and how they are fitted decides whether stars
# keep star lines:
# - SCORING_SHARE_POWER: the rate is raised to this power before sharing. The later steps of the box score (room for
#   made threes, rounding, role floors) pull scorers toward the middle by about 7%; this gives it back, so a replayed
#   2025-26 season returns each scorer his real rate (1.0 real -> 0.90 at power 1.0).
# - SCORING_CUT_POWER: when the rates on the floor add up to MORE than the team scores, the shortfall is not taken
#   in proportion to each player's points (which costs the best scorer the most shots); each player gives up a number
#   of points per minute proportional to (league rate / his rate) ^ SCORING_CUT_POWER, so the offense still runs
#   through its scorers and the lost shots come mostly from the bottom of the rotation. In live seasons the rates add up
#   to 106-110% of team points (a healthier league than the 2025-26 the rates were fitted on, strong rookie classes,
#   made-up players), and the proportional cut left 6 players at 25 points a game against a real 13.
#   When the rates add up to LESS than the team scores, everyone is scaled up in plain proportion, as before.
# At 1.0 and 0.0 this is the plain proportion used until 2026-11-30. The cut alone returns a replayed 2025-26 season's
# scorers to their real rates (25+ per-36 scorers 28.0 real: 26.8 -> 28.1; under 14: 12.0 real, 12.5 -> 11.8), so the
# power stays at 1.0; a live season one goes from 6 players at 25 points and 24 at 20 to 9 and 35 (real 13 and 38), and
# 40-point games from 93 to 134 (real 133).
SCORING_SHARE_POWER = 1.0
SCORING_CUT_POWER = 2.0
SCORING_SHARE_REFERENCE = 17.4   # the league's points per 36 a player
SCORING_RATE_FLOOR = 0.25        # nobody is cut below this share of his own rate


def scoring_share_rate(points_per36: float) -> float:
    if SCORING_SHARE_POWER == 1.0 or points_per36 <= 0:
        return points_per36
    return SCORING_SHARE_REFERENCE * (points_per36 / SCORING_SHARE_REFERENCE) ** SCORING_SHARE_POWER


def shared_scoring_expectations(minutes: list[float], rates: list[float], team_points: float) -> list[float]:
    """Each player's expected points tonight: his (powered) rate times his minutes, fitted to the team's points."""
    raw = [max(0.0, m) * max(0.0, r) / 36.0 for m, r in zip(minutes, rates)]
    total = sum(raw)
    if total <= 0:
        return [0.0 for _ in raw]
    if SCORING_CUT_POWER <= 0 or total <= team_points:
        return [team_points * value / total for value in raw]
    burden = [(SCORING_SHARE_REFERENCE / max(3.0, r)) ** SCORING_CUT_POWER for r in rates]

    def handed_out(cut: float) -> float:
        return sum(max(0.0, m) * max(SCORING_RATE_FLOOR * r, r - cut * b) / 36.0 for m, r, b in zip(minutes, rates, burden))

    low, high = 0.0, 60.0
    for _ in range(50):
        middle = (low + high) / 2.0
        if handed_out(middle) > team_points:
            low = middle
        else:
            high = middle
    cut = (low + high) / 2.0
    shares = [max(0.0, m) * max(SCORING_RATE_FLOOR * r, r - cut * b) / 36.0 for m, r, b in zip(minutes, rates, burden)]
    scale = team_points / (sum(shares) or 1.0)   # exact total (and the fallback if every player is at his floor)
    return [value * scale for value in shares]


def distribute_player_lines(canonical: dict[str, Any], team: dict[str, Any], pool: list[dict[str, Any]], team_points: int, possessions: float, rng: random.Random) -> list[dict[str, Any]]:
    from .offense import support_passing
    features = {
        item["player"]["id"]: health_adjusted_player_features(player_feature_vector(canonical, item["player"]).features, item)
        for item in pool
    }
    new_ratings_lines = bool(pool) and all(features[item["player"]["id"]].get("points_per36") is not None for item in pool)
    if new_ratings_lines:
        # New ratings: each player's expected share of the team's points is his fitted points per 36
        # (box_rates.POINTS_INPUTS, out-of-fold r 0.93 with real 2025-26 scoring) times his minutes. The old
        # hand-tuned weights and per-player caps held stars well under their real scoring (Wembanyama 20.5 per 36
        # vs 30.8, Porter Jr. 18.6 vs 26.8) and gave low-usage starters too much (2026-11-18).
        share_minutes = [max(0.0, float(item.get("minutes") or 0.0)) for item in pool]
        share_rates = [scoring_share_rate(float(features[item["player"]["id"]]["points_per36"])) for item in pool]
        scoring_expectations = shared_scoring_expectations(share_minutes, share_rates, team_points)
        # Tonight's shares also weight the later hand-outs (a capped point going to someone else).
        weights = list(scoring_expectations) if (SCORING_CUT_POWER > 0 or SCORING_SHARE_POWER != 1.0) else [
            minutes * rate / 36.0 for minutes, rate in zip(share_minutes, share_rates)]
    else:
        weights = [scoring_weight(item, features[item["player"]["id"]],
                   feeder=support_passing(pool, features, item['player']['id'])
                   if features[item['player']['id']].get('offense_model_version') else 50) for item in pool]
        scoring_expectations = scoring_expectations_with_caps(pool, features, team_points, weights)
    point_values = []
    # New ratings: tonight's threes are drawn first and the player's scoring night leans on them (2026-11-19, shooters).
    # Points used to be handed out first and made threes drawn afterwards, capped by the points: a shooter whose points
    # are mostly threes had no room for a good shooting night, so his made threes ran ~5% under his own percentage (the
    # spot-up group .362 vs .381 own; the cap bound on 73% of their lines) and the lost points became two-point attempts.
    # Real shooters' big nights are their made threes. His hot/cold draw now shares the part of his scoring swing that his
    # three-point makes explain (rho = sd of his three-point points / sd of his points, up to .95), from the same
    # standardised count; the rest stays independent. Long-run points and percentages are unchanged.
    # SHOOTING-SPLITS (2026-11-26): this now covers every player (THREES_FIRST_MIN_SHARE 0). For the rest, made threes were
    # drawn after the points at a chance scaled by tonight's points (offense.night_three_pct), and a one- or two-point
    # night holds no three, so the league shot ~1.2 points under its players' own percentage (2.5-3.7 in a season, where
    # the scaling also used unshared points per 36). True shooting against real moves .0200 -> .0213 (150 players, three
    # seeds), within the noise that turned the 2026-11-19 test against it.
    from .offense import draw_threes
    pre_threes: list[tuple[int, int] | None] = []
    for index, item in enumerate(pool):
        minutes = float(item.get("minutes") or 0.0)
        feat = features[item["player"]["id"]]
        usage = float(feat.get("scoring_usage") or feat.get("usage") or 50)
        hot_cold_sigma = scoring_game_volatility(item, feat)
        if new_ratings_lines and SCORING_COUNT_SPREAD:
            # Scoring nights spread like counts: variance about SCORING_COUNT_SPREAD x his expected points on top of his
            # role's swing (see SCORING_COUNT_SPREAD).
            hot_cold_sigma = math.sqrt(hot_cold_sigma ** 2
                                       + math.log(1.0 + SCORING_COUNT_SPREAD / max(0.5, scoring_expectations[index])))
        threes = (draw_threes(feat, minutes, rng) if THREES_FIRST and new_ratings_lines and feat.get("offense_model_version")
                  and float(feat.get("three_share_habit") or 0.0) >= THREES_FIRST_MIN_SHARE
                  else None)
        pre_threes.append(threes)
        if threes is not None:
            attempts, made = threes
            pct = float(feat["three_pct"])
            expected_attempts = minutes * float(feat["three_per36"]) / 36.0
            three_spread = 3.0 * math.sqrt(expected_attempts * pct * (1 - pct))
            # A shooter's scoring swings at least as much as his made threes do.
            hot_cold_sigma = max(hot_cold_sigma, three_spread / max(0.5, scoring_expectations[index]))
            spread = hot_cold_sigma * max(0.5, scoring_expectations[index])
            rho = min(0.95, three_spread / spread) if spread > 0 else 0.0
            luck = (made - attempts * pct) / math.sqrt(max(0.25, attempts * pct * (1 - pct)))
            swing = rho * luck + math.sqrt(1.0 - rho * rho) * rng.gauss(0.0, 1.0)
            hot_cold = math.exp(-0.5 * hot_cold_sigma * hot_cold_sigma + hot_cold_sigma * swing)
        else:
            # A mean-one lognormal draw changes who supplies the fixed team total
            # without moving the player's long-run scoring expectation.
            hot_cold = rng.lognormvariate(-0.5 * hot_cold_sigma * hot_cold_sigma, hot_cold_sigma)
        if minutes >= 18.0 and usage >= 65.0:
            swing = rng.random()
            if swing < 0.035:
                hot_cold *= rng.uniform(1.35, 1.65)
            elif swing < 0.080:
                hot_cold *= rng.uniform(1.15, 1.35)
            elif swing < 0.115:
                hot_cold *= rng.uniform(0.55, 0.75)
            elif swing < 0.170:
                hot_cold *= rng.uniform(0.72, 0.90)
        point_values.append(max(0.0, scoring_expectations[index] * hot_cold))
    point_values = normalize_point_values(point_values, team_points)
    point_values = cap_and_redistribute_points(
        pool,
        features,
        point_values,
        team_points,
        weights,
        rng,
        scoring_expectations,
    )
    if any(threes is not None for threes in pre_threes):
        point_values = make_room_for_threes(pool, features, point_values, pre_threes)
    lines = []
    from .ratings_model import uses_inputs_model
    expected = {"assists": 0.0, "steals": 0.0, "assist_model": "inputs" if uses_inputs_model(canonical) else "legacy"}
    # Each player's normal output tonight: his expected share of tonight's team points (new ratings: his fitted points
    # per 36 times his minutes, scaled so the team's shares add up to its points). Tonight's three-point accuracy follows
    # his points relative to it (offense.night_three_pct). This used to be his points per 36 times his minutes, unscaled:
    # those add up to more than a team scores (a team of scorers shares one ball), so players averaged ~95% of it and shot
    # threes ~2.5 points under their own percentage all season (SHOOTING-SPLITS, 2026-11-26; Markkanen .255 vs .351).
    normal_points = scoring_expectations
    for index, item in enumerate(pool):
        player = item["player"]
        points = point_values[index]
        feat = features[player["id"]]
        expected["assists"] += item["minutes"] * assist_rate_for_player(player, feat)
        expected["steals"] += item["minutes"] * steal_rate_per_minute(feat)
        lines.append(
            {
                "player_id": player["id"],
                "player_name": player["name"],
                "team_id": team["id"],
                "team_abbrev": team["abbrev"],
                "minutes": round(item["minutes"], 2),
                "health_status": item.get("health_status", "actual_or_untracked"),
                "health_fatigue": round(float(item.get("health_fatigue") or 0), 2),
                "health_rust": round(float(item.get("health_rust") or 0), 2),
                "points": points,
                **shooting_line(points, feat, item["minutes"], rng, normal_points[index], threes=pre_threes[index],
                                defer_parity=PAIR_ODD_LINES),
                "rim_attempts": max(0, int(round(item["minutes"] * feat["rim_pressure"] / 1150 + rng.random()))),
                # Rebounds: a Poisson count around his own rate from the same single Gaussian draw (2026-11-19). The old
                # +0.45 plus wide Gaussian noise, floored at zero, flattened everyone toward the middle; the 1.32 sharing
                # power that offset it then over-concentrated rebounds on the top rebounders (Claxton 12.7 per 36 vs his
                # fitted 11.3 and real 9.0; Davis, Antetokounmpo and Duren ~1.5 over).
                "rebounds": poisson_quantile(item["minutes"] * rebound_rate_per_minute(player, feat), normal_to_uniform(rng.gauss(0.0, 1.0))),
                # Assists, turnovers and steals: a Poisson count around the player's own expected rate, drawn from
                # the same single random number the old rounded-noise formulas used (the random stream, and so
                # every score, is unchanged). The old noise (a floor at zero on Gaussian noise for assists, and
                # +U(0, 0.6) rounding for turnovers and steals) gave every bench player a near-fixed extra event,
                # which compressed stars toward the middle once team totals were rescaled (2026-11-18).
                "assists": poisson_quantile(item["minutes"] * assist_rate_for_player(player, feat), normal_to_uniform(rng.gauss(0.0, 1.0))),
                "turnovers": poisson_quantile(item["minutes"] * turnover_rate_per_minute(feat), rng.random()),
                "steals": poisson_quantile(item["minutes"] * steal_rate_per_minute(feat), rng.random()),
                # Fitted per-36 rate (defense.block_rate_per36), one Poisson draw from the same single random number.
                "blocks": poisson_count(rng.random(), item["minutes"] / 36.0 * block_rate_per36(feat["rim_deterrence"], feat.get("contest_jump"))),
            }
        )
    if PAIR_ODD_LINES:
        from .offense import settle_odd_lines
        settle_odd_lines(lines, [features[item["player"]["id"]] for item in pool], f"{team['id']}:{team_points}:{point_values}")
    normalize_secondary_box_score_totals(lines, features, team_points, possessions, expected=expected)
    return lines


# Odd point remainders are settled across the team (offense.settle_odd_lines) instead of with a free throw on each line.
PAIR_ODD_LINES = True


# Game-to-game spread of a player's points (new ratings; SHOOTING-SPLITS, 2026-11-26). The hot/cold draw alone held
# every scoring tier to 68-87% of its real spread (every 2025-26 game replayed with real minutes: 10-15 points a game sd
# 4.4 vs 6.3; top-30 scorers 6.2 vs 8.1), so 40-point games ran 47-51 a season against 133 real. Points scored are counts
# of baskets, and real variance runs ~2.5-3.7x the mean, so the draw's squared spread gains log(1 + K / expected points).
# K = 2 brings every tier to 92-107% of real; 40-point games 143-154, 50-point 16-17 (real 133 and 17).
SCORING_COUNT_SPREAD = 2.0
THREES_FIRST = True   # tonight's threes drawn before the points split (distribute_player_lines)
THREES_FIRST_MIN_SHARE = 0.0   # every player (SHOOTING-SPLITS, 2026-11-26; was 0.70: only players who take 70%+ of shots from three)


def make_room_for_threes(pool: list[dict[str, Any]], features: dict[str, dict[str, float]], points: list[int],
                         pre_threes: list[tuple[int, int] | None]) -> list[int]:
    """A player's points hold tonight's made threes (new ratings).

    When they do not, the missing points come from his teammates in proportion to their points above their own made
    threes (largest remainders, deterministic, no random draws); the team total is unchanged. A hot shooter takes points
    from his teammates instead of losing made threes to the points cap (offense.shooting_line, where his free throws
    give way first)."""
    from .box_variation import increased_counts
    need = [3 * threes[1] if threes is not None else 0 for threes in pre_threes]
    out = list(points)
    short = sum(max(0, n - p) for n, p in zip(need, out))
    if not short:
        return out
    out = [max(p, n) for p, n in zip(out, need)]
    surplus = [p - n for p, n in zip(out, need)]
    if sum(surplus) < short:
        return list(points)   # the team's points cannot hold everyone's threes (never seen in a real-minutes season)
    ids = [item["player"]["id"] for item in pool]
    # Proportional shares, never below a donor's own threes; repeat for any share a small surplus could not cover.
    while short > 0:
        cut = increased_counts([max(0, s) for s in surplus], short, ids)
        cut = [min(c, max(0, s)) for c, s in zip(cut, surplus)]
        out = [p - c for p, c in zip(out, cut)]
        surplus = [s - c for s, c in zip(surplus, cut)]
        short -= sum(cut)
        if not any(s > 0 for s in surplus):
            break
    return out


# League scale on the replayed games' foul rate: with players fouling less once in trouble (as in generated games) the
# league ran 18.75 fouls per 100 possessions at 1.0 vs the real 19.37.
FOUL_LEVEL = 1.03
LEAGUE_FOULS_PER36 = 2.95


def player_foul_multipliers(canonical: dict[str, Any], pool: list[dict[str, Any]]) -> dict[str, float]:
    """Each player's foul rate relative to the league rate (new ratings: his fitted fouls per 36); 1.0 without inputs."""
    out = {}
    for item in pool:
        per36 = player_feature_vector(canonical, item["player"]).features.get("fouls_per36")
        if per36 is not None:
            out[item["player"]["id"]] = float(per36) / LEAGUE_FOULS_PER36
    return out


def assign_personal_fouls(lines: list[dict[str, Any]], rng: random.Random, rate_multiplier: float = 1.0,
                          player_rates: dict[str, float] | None = None) -> None:
    """Record minute-weighted fouls using a separate game RNG after overtime.

    This box-score statistic does not consume the scoring RNG or alter rotations. player_rates: each player's foul rate
    relative to the league's (player_foul_multipliers); players not in it foul at the league rate.
    """
    from .game_minutes import draw_foul_times
    for line in lines:
        minutes = max(0.0, float(line.get("minutes") or 0.0))
        # Fouls arrive at the player's own rate (2.95 per 36 for the league: the 2025-26 NBA rate, 19.4 per 100
        # possessions, at the sim's pace) and, as in a generated game (game_minutes.draw_foul_times), more slowly once
        # he carries four or five: real players foul out in about 1.4% of their games, a plain Poisson count at the
        # same rate gave 3.9% (2026-11-19).
        own = (player_rates or {}).get(line.get("player_id"), 1.0)
        times = draw_foul_times(rng, rate_multiplier * own * FOUL_LEVEL) if minutes > 0 else []
        line["personal_fouls"] = sum(1 for t in times if t <= minutes)


def scoring_game_volatility(item: dict[str, Any], features: dict[str, float]) -> float:
    """Estimate scoring volatility from role and shot profile, not reputation."""
    player = item.get("player") or {}
    minutes = max(1.0, sim_line_minutes(item))
    usage = float(features.get("scoring_usage") or features.get("usage") or 50.0)
    creation = float(features.get("shot_creation") or usage)
    spacing = float(features.get("spacing") or 50.0)
    rim_pressure = float(features.get("rim_pressure") or 50.0)
    passing = float(features.get("passing") or 50.0)
    volatility = 0.245
    volatility += clamp((24.0 - minutes) * 0.005, -0.040, 0.065)
    volatility += max(0.0, spacing - rim_pressure) * 0.00115
    volatility += max(0.0, usage - 76.0) * 0.0020
    volatility += max(0.0, creation - 82.0) * 0.0012
    volatility -= max(0.0, rim_pressure - spacing) * 0.00065
    volatility -= max(0.0, passing - 90.0) * 0.0010
    # A small deterministic latent component gives similarly shaped players
    # distinct stability without relying on real-world reputation.
    marker = sum(ord(char) for char in str(player.get("id") or player.get("name") or "player"))
    volatility += ((marker % 15) - 7) * 0.004
    return clamp(volatility, 0.17, 0.43)


def scoring_expectations_with_caps(
    pool: list[dict[str, Any]],
    features: dict[str, dict[str, float]],
    team_points: int,
    weights: list[float],
) -> list[float]:
    """Build the old calibrated scoring hierarchy as a soft expectation.

    The former single-game caps were doing useful season-average calibration,
    but applying them after every random draw made stars land on the same two
    or three values nightly. Water filling preserves that calibrated hierarchy;
    the game draw can then move above or below it.
    """
    if not pool:
        return []
    caps = [
        float(plausible_point_cap(item, features[item["player"]["id"]]))
        for item in pool
    ]
    output = [0.0 for _ in pool]
    remaining = set(range(len(pool)))
    points_left = float(max(0, team_points))
    while remaining and points_left > 0.0001:
        weight_total = sum(max(0.01, float(weights[index])) for index in remaining)
        capped: list[int] = []
        for index in remaining:
            proposed = points_left * max(0.01, float(weights[index])) / weight_total
            if proposed >= caps[index]:
                output[index] = caps[index]
                capped.append(index)
        if not capped:
            for index in remaining:
                output[index] = points_left * max(0.01, float(weights[index])) / weight_total
            points_left = 0.0
            break
        for index in capped:
            points_left -= output[index]
            remaining.remove(index)
    if points_left > 0.0001 and output:
        # Defensive fallback for an unusually low-cap roster.
        total = sum(output) or 1.0
        output = [value + points_left * value / total for value in output]
    return output


def normalize_secondary_box_score_totals(
    lines: list[dict[str, Any]],
    features: dict[str, dict[str, float]],
    team_points: int,
    possessions: float,
    expected: dict[str, float] | None = None,
) -> None:
    """Keep generated player texture while restoring NBA-scale team totals.

    Player-level formulas intentionally create noisy, role-sensitive lines. A
    direct sum of those independent draws, however, inflates every secondary
    category as roster depth grows. Rescaling after all draws preserves who
    produced the events and consumes no extra RNG, so scores, winners, and the
    opposing team's simulation remain bit-for-bit unaffected.

    ``expected`` holds the team's summed expected assists and steals (players' own rates x minutes). When
    given, the team total follows it, so a team of good passers keeps its extra assists instead of having them
    pulled back to the league average (that pull cost Jokic ~12% of his assists, 2026-11-18).
    """
    if not lines:
        return

    total_minutes = sum(max(0.0, float(line.get("minutes") or 0.0)) for line in lines) or 1.0

    def weighted_feature(key: str) -> float:
        return sum(
            max(0.0, float(line.get("minutes") or 0.0))
            * float((features.get(str(line.get("player_id"))) or {}).get(key) or 50.0)
            for line in lines
        ) / total_minutes

    # Blocks are not rescaled: each player's count is already drawn from a rate fitted to real blocks per 36, so the
    # team total is realistic and a power-weighted rescale would only re-concentrate blocks on whoever drew two.
    raw = {key: sum(max(0, int(line.get(key) or 0)) for line in lines) for key in ("rebounds", "assists", "steals")}
    targets = {
        "rebounds": round(clamp(43.8 + (weighted_feature("offensive_rebounding") - 60.0) * 0.055 + (possessions - 99.0) * 0.11 + (raw["rebounds"] - 66.0) * 0.16, 35, 54)),
        # Assists and steals: the formulas below are only the fallback when no expected sums are given; see
        # `expected` further down.
        "assists": round(clamp(26.2 + (weighted_feature("passing") - 60.0) * 0.075 + (team_points - 114.0) * 0.045 + (raw["assists"] - 32.0) * 0.18, 18, 36)),
        "steals": round(clamp(7.7 + (weighted_feature("defensive_events") - 60.0) * 0.045 + (possessions - 99.0) * 0.035 + (raw["steals"] - 11.5) * 0.16, 3, 14)),
    }
    powers = {"rebounds": 1.32, "assists": 1.20, "steals": 1.55}
    if expected is not None:
        powers["rebounds"] = 1.0   # unbiased Poisson draws around each player's own rate: shared in plain proportion
        powers["steals"] = STEAL_SHARE_POWER
        # The players' own expected assists/steals set the team level (a share of each game's lucky or unlucky
        # draws is kept as texture); made baskets add assist chances and possessions add steal chances. Raw
        # counts are unbiased Poisson draws around each player's own rate (2026-11-18), so they are shared out in
        # plain proportion (power 1). The old powers (assists 1.20, steals 1.55) partly offset the old
        # flattening noise; on unbiased draws they would reward a lucky night rather than the player's rate.
        model = ASSIST_TEAM_MODEL[expected.get("assist_model", "inputs")]
        targets["assists"] = round(clamp(
            ASSIST_TEAM_BASE + (expected["assists"] - model["reference"]) * model["slope"]
            + (team_points - 114.0) * 0.10 + (raw["assists"] - expected["assists"]) * 0.18, 16, 40))
        targets["steals"] = round(clamp(
            STEAL_TEAM_BASE + (expected["steals"] - STEAL_RAW_REFERENCE) * STEAL_TEAM_SLOPE
            + (possessions - 99.0) * 0.035 + (raw["steals"] - expected["steals"]) * 0.16, 2, 15))
        powers["assists"] = model["power"]
    for key, target in targets.items():
        if key == "steals" and expected is not None and RESHARE_STEALS_BY_RATE:
            rates = [max(0.0, float(line.get("minutes") or 0.0))
                     * steal_rate_per_minute(features.get(str(line.get("player_id"))) or {}) for line in lines]
            reshare_by_rates(lines, key, int(target), rates)
        else:
            redistribute_integer_stat(lines, key, int(target), powers[key])


# Team steal totals move by adding or removing single steals (reshare_by_rates), not by scaling players' draws.
RESHARE_STEALS_BY_RATE = True


def reshare_by_rates(lines: list[dict[str, Any]], key: str, target: int, rates: list[float]) -> None:
    """Bring a team's count of `key` to `target` without scaling anyone's own draws (SHOOTING-SPLITS, 2026-11-26).

    Players' counts are Poisson draws around their own rates; the team total is then set on its own. Sharing that
    total in proportion to the draws (redistribute_integer_stat) multiplied whoever drew a few on a quiet night:
    3 raw steals on a team that drew 4, scaled to a total of 9, became 6 or 7. Six-steal games ran ~2.7x real
    (2025-26: 27; season review: 52, Jarrett Allen 9) and steals game-to-game spread wider than real. Here each missing
    steal goes to a player in proportion to his own expected steals tonight (`rates`), and each extra one is taken from
    a drawn steal at random, which keeps every player's count Poisson-like around his own rate. A side generator
    seeded from the lines (as in redistribute_integer_stat's tie-break) makes the choices; the game's stream is
    unchanged."""
    counts = [max(0, int(line.get(key) or 0)) for line in lines]
    have, target = sum(counts), max(0, int(target))
    if target == have or not lines:
        return
    import hashlib
    salt = hashlib.sha256("|".join(
        f"{line.get('player_id')}:{line.get('minutes')}:{line.get('points')}:{line.get(key)}" for line in lines
    ).encode()).hexdigest() + f":{key}:{target}"
    side = random.Random(salt)
    weights = [max(0.0, float(rate)) for rate in rates]
    if target > have and sum(weights) <= 0:
        redistribute_integer_stat(lines, key, target, 1.0)
        return
    for _ in range(abs(target - have)):
        pool = weights if target > have else counts
        mark, running, pick = side.random() * sum(pool), 0.0, len(pool) - 1
        for index, weight in enumerate(pool):
            running += weight
            if weight > 0 and running >= mark:
                pick = index
                break
        counts[pick] += 1 if target > have else -1
    for line, count in zip(lines, counts):
        line[key] = count


def redistribute_integer_stat(lines: list[dict[str, Any]], key: str, target: int, power: float) -> None:
    weights = [max(0.0, float(line.get(key) or 0.0)) ** power for line in lines]
    total_weight = sum(weights)
    if total_weight <= 0:
        return
    scaled = [target * weight / total_weight for weight in weights]
    assigned = [int(value) for value in scaled]
    remainder = max(0, int(target) - sum(assigned))
    # Ties (common: most players start from the same small count) are broken by a hash that changes from game
    # to game. A fixed player-id order handed every leftover unit to the same players all season, so players
    # whose ids sorted early (first names A-D) simulated zero steals and blocks. No RNG is consumed.
    import hashlib
    game_salt = hashlib.sha256("|".join(
        f"{line.get('player_id')}:{line.get('minutes')}:{line.get('points')}" for line in lines
    ).encode()).hexdigest() + f":{key}:{target}"
    tiebreak = [hashlib.sha256(f"{game_salt}:{line.get('player_id')}".encode()).hexdigest() for line in lines]
    order = sorted(
        range(len(lines)),
        key=lambda index: (scaled[index] - assigned[index], tiebreak[index]),
        reverse=True,
    )
    for index in order[:remainder]:
        assigned[index] += 1
    for index, line in enumerate(lines):
        line[key] = assigned[index]


# League-level scale on the fitted per-player turnover rates (box_rates). 1.0 keeps players at their real
# per-36 level; the league total then runs ~0.5 per 100 possessions under the NBA's because real totals include
# team turnovers (shot-clock and 5-second violations) that are credited to no player.
TURNOVER_LEVEL = 1.0
STEAL_LEVEL = 1.0
# Team assist/steal totals before box variation (normalize_secondary_box_score_totals): base + slope x (the
# team's summed expected events - reference). Players' events are then shared in proportion (power 1).
ASSIST_TEAM_BASE = 26.6
# reference: a league-average team's summed expected assists (the old-ratings formula runs ~10% higher than the
# fitted new-ratings one, so each is centred on its own average). slope: how much of a team's passing talent
# above that average shows in its total. power: how players share the total (1 = in proportion to their draws).
# The old-ratings assist formula is hand-tuned (r 0.64 with real assists vs 0.95 for the inputs fit), so its team
# totals lean less on it, and it keeps the 1.2 sharing power it was tuned with.
ASSIST_TEAM_MODEL = {
    "inputs": {"reference": 26.5, "slope": 0.6, "power": 1.0},
    "legacy": {"reference": 29.3, "slope": 0.25, "power": 1.2},
}
STEAL_TEAM_BASE = 8.4
STEAL_RAW_REFERENCE = 8.2
STEAL_TEAM_SLOPE = 0.6
STEAL_SHARE_POWER = 1.0


def turnover_rate_per_minute(feat: dict[str, float]) -> float:
    """Expected turnovers per minute: the player's fitted rate (box_rates), or the old usage formula."""
    per36 = feat.get("turnovers_per36")
    if per36 is None:
        return 0.015 + float(feat.get("usage") or 50.0) / 2200
    return float(per36) * TURNOVER_LEVEL / 36.0


def steal_rate_per_minute(feat: dict[str, float]) -> float:
    """Expected steals per minute before the team total is set: the fitted rate, or the old activity formula."""
    per36 = feat.get("steals_per36")
    if per36 is None:
        return float(feat.get("defensive_events") or 50.0) / 1850
    return float(per36) * STEAL_LEVEL / 36.0


def rebound_rate_per_minute(player: dict[str, Any], feat: dict[str, float]) -> float:
    """Raw rebound chances per minute before the team total is rescaled to a realistic game total.

    Fitted (2026-11-17) to real 2025-26 rebounds per 36 for 150 rotation players: height carries most of the
    defensive-rebounding signal that the 15 hidden ratings lack (correlation with real rebounding 0.74 -> 0.82).
    """
    if feat.get("rebounds_per36") is not None:
        # New ratings: the fit on the rebounding inputs (box_rates.REBOUNDS_INPUTS, out-of-fold r 0.94).
        return float(feat["rebounds_per36"]) / 36.0
    height = float(player.get("height_inches") or 78.0)
    per36 = clamp(-30.58 + 0.0411 * float(feat.get("offensive_rebounding") or 50.0) + 0.4408 * height, 1.5, 16.0)
    return per36 / 36.0




def playmaking_assists_per36(inputs: dict[str, Any]) -> float | None:
    """Assists per 36 minutes implied by a player's playmaking inputs (new-ratings mode only).

    Log-linear fit (refitted 2026-11-18, box_rates.ASSISTS_INPUTS) to real 2025-26 assists per 36 for 377
    rotation players, out-of-fold correlation 0.95 (the 2026-11-17 fit: 0.91; the trait-based formula: 0.62):
    how often the player chooses to pass (T01 pass share), how involved he is (T08), passing delivery (the
    passing families' execution grades), passing risk appetite (T07) and post-hub decisions (T01 post). The
    post term is what the old fit lacked: it predicted Jokic at 7.1 assists per 36 (real 11.1); now ~10.7.
    Box-score allocation only; game scores do not use it.
    """
    from .box_rates import assists_per36_from_inputs
    rate = assists_per36_from_inputs(inputs)
    return None if rate is None else round(rate, 3)


def _ramp(value: float, low: float, high: float) -> float:
    return clamp((value - low) / (high - low), 0.0, 1.0)


def assist_rate_for_player(player: dict[str, Any], feat: dict[str, float]) -> float:
    if feat.get("playmaking_ast36") is not None:
        # New ratings: read the playmaking inputs directly (no hand-set cutoffs or player-specific lines).
        return clamp(float(feat["playmaking_ast36"]) / 36.0, 0.012, 0.40)
    rate = assist_rate_from_features(feat)
    position = str(player.get("position") or "").upper()
    passing = float(feat.get("passing") or 50.0)
    usage = float(feat.get("usage") or feat.get("scoring_usage") or 50.0)
    creation = float(feat.get("shot_creation") or usage)
    is_guard = "PG" in position or "SG" in position
    is_big = "C" in position or "PF" in position
    # Old-ratings formula with its former step cutoffs smoothed into short ramps that END at the old cutoff
    # (2026-11-17): anyone who qualified before gets exactly the old rate; players just short now get part of
    # the bonus instead of none, so one rating point no longer halves or doubles assists.
    if is_guard:
        rate += (0.010 + max(0.0, passing - 78.0) * 0.0018) * _ramp(passing, 68.0, 72.0)
    if "PG" in position:
        rate += (0.012 + max(0.0, creation - 72.0) * 0.0012) * _ramp(usage, 62.0, 66.0)
    if normalize_name(player.get("name")) == normalize_name("Luka Doncic"):
        rate += 0.032 + max(0.0, passing - 84.0) * 0.0026 + max(0.0, usage - 78.0) * 0.0018
    if is_big:
        rate = min(rate, 0.175 + (0.36 - 0.175) * _ramp(passing, 84.0, 88.0))
        rate += 0.020 * _ramp(passing, 90.0, 94.0) * _ramp(usage, 66.0, 70.0)
    if curry_off_ball_veteran_profile(player):
        rate *= 0.58
    return clamp(rate, 0.035, 0.36)


def assist_rate_from_features(feat: dict[str, float]) -> float:
    passing = float(feat.get("passing") or 50.0)
    usage = float(feat.get("usage") or feat.get("scoring_usage") or 50.0)
    creation = float(feat.get("shot_creation") or usage)
    rate = 0.026 + passing / 900.0 + usage / 3300.0
    rate += max(0.0, passing - 68.0) * 0.0012
    rate += max(0.0, passing - 76.0) * 0.0014
    rate += max(0.0, passing - 74.0) * 0.0032
    rate += max(0.0, passing - 88.0) * 0.0042
    rate += max(0.0, creation - 80.0) * 0.0012
    rate += (0.018 + max(0.0, passing - 90.0) * 0.003 + max(0.0, usage - 76.0) * 0.0015) * _ramp(passing, 84.0, 88.0) * _ramp(usage, 66.0, 70.0)
    rate += (0.095 + max(0.0, passing - 80.0) * 0.004 + max(0.0, usage - 86.0) * 0.002) * _ramp(passing, 76.0, 80.0) * _ramp(usage, 82.0, 86.0) * _ramp(creation, 74.0, 78.0)
    rate -= 0.012 * (1.0 - _ramp(passing, 54.0, 58.0)) * (1.0 - _ramp(usage, 58.0, 62.0))
    return clamp(rate, 0.035, 0.36)


def shooting_line(points: int, feat: dict[str, float], minutes: float, rng: random.Random,
                  expected_points: float | None = None, threes: tuple[int, int] | None = None,
                  defer_parity: bool = False) -> dict[str, int]:
    if feat.get('offense_model_version'):
        from .offense import shooting_line as profile_shooting_line
        return profile_shooting_line(points, feat, minutes, rng, expected_points, threes=threes, defer_parity=defer_parity)
    spacing = float(feat.get("spacing") or 50)
    rim_pressure = float(feat.get("rim_pressure") or 50)
    creation = float(feat.get("shot_creation") or feat.get("usage") or 50)
    usage = float(feat.get("usage") or creation)
    ft_rate = clamp(0.13 + max(0.0, rim_pressure - 55) * 0.0028 + max(0.0, creation - 70) * 0.0015, 0.08, 0.34)
    fta = max(0, int(round(points * ft_rate + rng.random() * 1.8)))
    ft_pct = clamp(0.70 + max(0.0, spacing - 55) * 0.0022 + max(0.0, creation - 65) * 0.0012, 0.58, 0.92)
    sampled_ftm = min(fta, max(0, int(round(fta * ft_pct + rng.gauss(0, 0.7)))))
    volume_role = clamp(0.45 + max(0.0, usage - 55) * 0.018 + max(0.0, creation - 70) * 0.006, 0.35, 1.08)
    fg3a = max(0, int(round(minutes * (0.048 + spacing / 980 + max(0.0, creation - 70) / 2100 + max(0.0, spacing - 78) * 0.010 * volume_role + max(0.0, creation - 82) * 0.003) + rng.random() * 1.35)))
    fg3_pct = clamp(0.30 + max(0.0, spacing - 50) * 0.0017 + max(0.0, creation - 72) * 0.0009, 0.25, 0.45)
    sampled_fg3m = min(fg3a, max(0, int(round(fg3a * fg3_pct + rng.gauss(0, 0.55)))))
    ftm = min(sampled_ftm, points)
    fg3m = min(sampled_fg3m, (points - ftm) // 3)
    # When the point budget caps threes, reduce their sampled volume as well.
    # Otherwise low-scoring lines systematically acquire extra missed threes.
    fg3a = max(fg3m, fg3a - int(round((sampled_fg3m - fg3m) / fg3_pct)))
    two_points = points - ftm - fg3m * 3
    fg2m = int(two_points // 2)
    if two_points % 2:
        # Adjust one free throw so the remaining points form two-point makes.
        ftm += 1
        fg2m = (points - ftm - fg3m * 3) // 2
    fta = max(ftm, fta + ftm - sampled_ftm)
    fg_pct = clamp(0.45 + max(0.0, rim_pressure - 58) * 0.0017 + max(0.0, creation - 72) * 0.0008 - max(0.0, spacing - 82) * 0.0005, 0.38, 0.62)
    fgm = fg2m + fg3m
    fga = max(fgm, int(round(fgm / fg_pct + rng.random() * 1.4)))
    fg3a = max(fg3a, fg3m)
    fga = max(fga, fg3a + fg2m)
    return {"fgm": fgm, "fga": fga, "fg3m": fg3m, "fg3a": fg3a, "ftm": ftm, "fta": fta}


def normalize_point_values(values: list[float], team_points: int) -> list[int]:
    if not values:
        return []
    raw_total = sum(values)
    if raw_total <= 0:
        output = [0 for _ in values]
    else:
        output = [max(0, int(round(value * team_points / raw_total))) for value in values]
    diff = int(team_points) - sum(output)
    while diff != 0 and output:
        if diff > 0:
            index = max(range(len(output)), key=lambda idx: values[idx])
            output[index] += 1
            diff -= 1
        else:
            candidates = [idx for idx, value in enumerate(output) if value > 0]
            if not candidates:
                break
            index = max(candidates, key=lambda idx: output[idx])
            output[index] -= 1
            diff += 1
    return output


def cap_and_redistribute_points(
    pool: list[dict[str, Any]],
    features: dict[str, dict[str, float]],
    points: list[int],
    team_points: int,
    weights: list[float],
    rng: random.Random,
    expected_points: list[float] | None = None,
) -> list[int]:
    if not points:
        return points
    expected_points = expected_points or [
        team_points * max(0.0, weight) / (sum(weights) or 1.0)
        for weight in weights
    ]
    caps = []
    for idx, item in enumerate(pool):
        feat = features[item["player"]["id"]]
        expected = max(0.0, float(expected_points[idx] if idx < len(expected_points) else 0.0))
        usage = float(feat.get("scoring_usage") or feat.get("usage") or 50.0)
        statistical_ceiling = expected + 4.25 * math.sqrt(max(1.0, expected))
        if usage >= 80.0:
            statistical_ceiling += 3.0
        caps.append(max(plausible_point_cap(item, feat), int(round(statistical_ceiling))))
    output = [min(value, caps[idx]) for idx, value in enumerate(points)]
    surplus = int(team_points) - sum(output)
    while surplus > 0:
        candidates = [idx for idx, value in enumerate(output) if value < caps[idx]]
        if not candidates:
            candidates = list(range(len(output)))
        candidate_weights = [max(0.1, weights[idx]) * max(0.25, caps[idx] - output[idx] + 1) for idx in candidates]
        index = weighted_index(candidates, candidate_weights, rng)
        output[index] += 1
        surplus -= 1
    while surplus < 0:
        candidates = [idx for idx, value in enumerate(output) if value > 0]
        if not candidates:
            break
        index = max(candidates, key=lambda idx: output[idx] - caps[idx])
        output[index] -= 1
        surplus += 1
    return output


def enforce_elite_scoring_floors(pool: list[dict[str, Any]], features: dict[str, dict[str, float]], points: list[int]) -> list[int]:
    output = list(points)
    for idx, item in sorted(enumerate(pool), key=lambda pair: elite_scoring_floor(pair[1], features[pair[1]["player"]["id"]]), reverse=True):
        feat = features[item["player"]["id"]]
        floor = elite_scoring_floor(item, feat)
        if floor <= 0 or output[idx] >= floor:
            continue
        needed = floor - output[idx]
        donors = sorted(
            [
                donor_idx
                for donor_idx, donor in enumerate(pool)
                if donor_idx != idx and output[donor_idx] > role_scoring_floor(donor, features[donor["player"]["id"]])
            ],
            key=lambda donor_idx: output[donor_idx] - role_scoring_floor(pool[donor_idx], features[pool[donor_idx]["player"]["id"]]),
            reverse=True,
        )
        for donor_idx in donors:
            if needed <= 0:
                break
            donor_floor = role_scoring_floor(pool[donor_idx], features[pool[donor_idx]["player"]["id"]])
            transferable = min(needed, max(0, output[donor_idx] - donor_floor))
            if transferable <= 0:
                continue
            output[donor_idx] -= transferable
            output[idx] += transferable
            needed -= transferable
    return output


def elite_scoring_floor(item: dict[str, Any], features: dict[str, float]) -> int:
    minutes = sim_line_minutes(item)
    if minutes < 26:
        return 0
    scoring_usage = float(features.get("scoring_usage") or features.get("usage") or 50)
    shot_creation = float(features.get("shot_creation") or scoring_usage)
    spacing = float(features.get("spacing") or 50)
    rim_pressure = float(features.get("rim_pressure") or 50)
    impact = float(features.get("impact") or 50)
    passing = float(features.get("passing") or 50)
    if max(scoring_usage, shot_creation, impact) < 80 and not (impact >= 82 and passing >= 90):
        return 0
    position = str((item.get("player") or {}).get("position") or "").upper()
    ppm = (
        0.49
        + max(0.0, scoring_usage - 72) * 0.009
        + max(0.0, shot_creation - 78) * 0.004
        + max(0.0, spacing - 82) * 0.003
        + max(0.0, rim_pressure - 72) * 0.004
        + max(0.0, impact - 82) * 0.003
    )
    if ("C" in position or "PF" in position) and impact >= 82 and passing >= 90:
        ppm += 0.09 + max(0.0, passing - 90) * 0.004
    if ("PG" in position or "SG" in position) and spacing >= 88 and shot_creation >= 82:
        ppm += 0.05 + max(0.0, spacing - 90) * 0.002
    if rim_pressure >= 86 and shot_creation >= 84:
        ppm += 0.028
    if curry_off_ball_veteran_profile(item.get("player")):
        ppm -= 0.09
    return int(round(minutes * clamp(ppm, 0.0, 0.86)))


def role_scoring_floor(item: dict[str, Any], features: dict[str, float]) -> int:
    minutes = sim_line_minutes(item)
    usage = float(features.get("scoring_usage") or features.get("usage") or 50)
    return int(round(minutes * clamp(0.16 + max(0.0, usage - 52) * 0.003, 0.12, 0.35)))


def weighted_index(candidates: list[int], weights: list[float], rng: random.Random) -> int:
    total = sum(max(0.0, weight) for weight in weights)
    if total <= 0:
        return candidates[0]
    mark = rng.random() * total
    running = 0.0
    for candidate, weight in zip(candidates, weights, strict=False):
        running += max(0.0, weight)
        if running >= mark:
            return candidate
    return candidates[-1]


def plausible_point_cap(item: dict[str, Any], features: dict[str, float]) -> int:
    minutes = max(1.0, sim_line_minutes(item))
    # Additional regular-season workload creates opportunity, but scoring does
    # not continue scaling linearly into 38-40 minute emergency rotations.
    # Keeping the scoring exposure at a star-sized 34 minutes prevents an
    # injury-thinned roster from manufacturing a 39 PPG season by itself.
    scoring_minutes = min(minutes, 34.0)
    scoring_usage = float(features.get("scoring_usage") or features.get("usage") or 50)
    ball_usage = float(features.get("usage") or scoring_usage)
    impact = float(features.get("impact") or 50)
    rim_pressure = float(features.get("rim_pressure") or 50)
    passing = float(features.get("passing") or 50)
    shot_creation = float(features.get("shot_creation") or scoring_usage)
    spacing = float(features.get("spacing") or 50)
    position = str((item.get("player") or {}).get("position") or "").upper()
    ppm = (
        0.55
        + max(0.0, scoring_usage - 60) * 0.008
        + max(0.0, ball_usage - 78) * 0.014
        + max(0.0, impact - 82) * 0.006
        + max(0.0, rim_pressure - 62) * 0.012
    )
    if ("C" in position or "PF" in position) and impact >= 78:
        ppm += max(0.0, passing - 85) * 0.006
    skill_ceiling = (
        0.54
        + max(0.0, scoring_usage - 55) * 0.008
        + max(0.0, shot_creation - 60) * 0.005
        + max(0.0, spacing - 60) * 0.002
        + max(0.0, rim_pressure - 75) * 0.004
        + max(0.0, impact - 78) * 0.003
        + max(0.0, ball_usage - 80) * 0.008
    )
    if shot_creation < 58 and spacing < 55:
        skill_ceiling = min(skill_ceiling, 0.78)
    ppm = min(ppm, skill_ceiling)
    star_cap_bonus = 0.0
    if impact >= 82 and (shot_creation >= 82 or passing >= 90):
        star_cap_bonus += 0.04
    if spacing >= 90 and shot_creation >= 82:
        star_cap_bonus += 0.03
    if curry_off_ball_veteran_profile(item.get("player")):
        star_cap_bonus -= 0.08
    return max(4, int(round(scoring_minutes * clamp(ppm + star_cap_bonus, 0.45, 0.98))))


def sim_line_minutes(item: dict[str, Any]) -> float:
    minutes = float(item.get("minutes") or 0.0)
    if minutes > 80:
        minutes /= 82.0
    return minutes


def resolve_overtime_if_tied(
    home_line: list[dict[str, Any]],
    away_line: list[dict[str, Any]],
    home_team_line: dict[str, Any],
    away_team_line: dict[str, Any],
    rng: random.Random,
    *, tracking_periods: list | None = None, exclude_ids: set[str] | None = None,
) -> int:
    if int(home_team_line["points"]) != int(away_team_line["points"]):
        return 0
    periods = 1
    # Who scores and misses in overtime has its own stream, seeded from the overtime stream's state without drawing
    # from it: the team totals of every period, and so the winner, stay what the same seed always gave.
    shot_rng = random.Random(f"overtime-shots:{rng.getstate()}")
    if tracking_periods is not None:
        from .plus_minus import scoring_snapshot
        tracking_periods.append(scoring_snapshot(home_line+away_line))
    while int(home_team_line["points"]) == int(away_team_line["points"]) and periods <= 4:
        home_extra = max(4, int(round(rng.gauss(10.2, 3.0))))
        away_extra = max(4, int(round(rng.gauss(10.0, 3.0))))
        if home_extra == away_extra:
            if rng.random() >= 0.5:
                home_extra += 1 + int(rng.random() * 3)
            else:
                away_extra += 1 + int(rng.random() * 3)
        add_overtime_points(home_line, home_extra, shot_rng, exclude_ids)
        add_overtime_points(away_line, away_extra, shot_rng, exclude_ids)
        add_overtime_minutes(home_line, exclude_ids)
        add_overtime_minutes(away_line, exclude_ids)
        if tracking_periods is not None:
            tracking_periods.append(scoring_snapshot(home_line+away_line))
        home_team_line["points"] = int(home_team_line["points"]) + home_extra
        away_team_line["points"] = int(away_team_line["points"]) + away_extra
        home_team_line["possessions"] = round(float(home_team_line.get("possessions") or 0) + OVERTIME_POSSESSIONS, 1)
        away_team_line["possessions"] = round(float(away_team_line.get("possessions") or 0) + OVERTIME_POSSESSIONS, 1)
        for players, team in [(home_line, home_team_line), (away_line, away_team_line)]:
            for key in ["fgm", "fga", "fg3m", "fg3a", "ftm", "fta"]:
                team[key] = sum(int(line.get(key) or 0) for line in players)
            team["off_rating"] = round(team["points"] / max(1.0, team["possessions"]) * 100.0, 2)
        home_team_line["overtime_periods"] = periods
        away_team_line["overtime_periods"] = periods
        periods += 1
    return int(home_team_line.get("overtime_periods") or 0)


# Overtime scoring (OVERTIME-BOX-LINES, 2026-12-01). An extra period's points arrive as baskets and free throws, each
# with the misses that go with it. Until then every overtime attempt went in, and the ~10 points a team scored were
# spread so thin that most players got exactly one, a made free throw (7.4 of every 10 points).
# OVERTIME_POINT_SHARE: where a player's points come from (1 free throws, 2 twos, 3 threes) before his own game is mixed
# in. (made, attempted, typical make rate, low, high) per kind of shot: his own rate tonight, pulled toward the typical
# rate by OVERTIME_PRIOR_ATTEMPTS attempts' worth and kept inside sane bounds.
# A team has about 10 possessions in five minutes (about 100 in 48). The box score sizes its shot attempts from the
# possession count (box_variation), which used to gain only 5 a period and so took misses back out of overtime games.
OVERTIME_POSSESSIONS = 10.0
OVERTIME_POINT_SHARE = {1: 0.16, 2: 0.50, 3: 0.34}
OVERTIME_PRIOR_POINTS = 12.0
OVERTIME_PRIOR_ATTEMPTS = 10.0
OVERTIME_MAKE_RATES = {1: (0.78, 0.55, 0.92), 2: (0.45, 0.35, 0.60), 3: (0.36, 0.25, 0.45)}


def overtime_shooting_profile(line: dict[str, Any]) -> dict[int, tuple[float, float]]:
    """(chance a scoring play of his is this kind, his make rate on it) for free throws, twos and threes."""
    made = {1: int(line.get("ftm") or 0), 3: int(line.get("fg3m") or 0)}
    made[2] = max(0, int(line.get("fgm") or 0) - made[3])
    tried = {1: int(line.get("fta") or 0), 3: int(line.get("fg3a") or 0)}
    tried[2] = max(made[2], int(line.get("fga") or 0) - tried[3])
    own_points = sum(kind * count for kind, count in made.items())
    profile = {}
    for kind, (typical, low, high) in OVERTIME_MAKE_RATES.items():
        share = ((kind * made[kind] + OVERTIME_PRIOR_POINTS * OVERTIME_POINT_SHARE[kind])
                 / (own_points + OVERTIME_PRIOR_POINTS))
        rate = (made[kind] + OVERTIME_PRIOR_ATTEMPTS * typical) / (max(tried[kind], made[kind]) + OVERTIME_PRIOR_ATTEMPTS)
        profile[kind] = (share / kind, clamp(rate, low, high))
    return profile


def add_overtime_points(lines: list[dict[str, Any]], extra_points: int, rng: random.Random | None = None,
                        exclude_ids: set[str] | None = None) -> None:
    """Add one overtime period's points to a team's lines, with realistic shot attempts.

    The points go to players still in the game (not fouled out or hurt: exclude_ids), as separate baskets and free
    throws picked in proportion to tonight's scoring and minutes. Each make brings its share of misses, which anyone in
    the game can take."""
    if not lines or extra_points <= 0:
        return
    rng = rng or random.Random(f"overtime-points:{extra_points}:{len(lines)}")
    active = [line for line in lines if float(line.get("minutes") or 0) > 0
              and not (exclude_ids and line.get("player_id") in exclude_ids)]
    active = active or [line for line in lines if float(line.get("minutes") or 0) > 0] or lines
    weights = [max(1.0, float(line.get("points") or 0) + float(line.get("minutes") or 0) * 0.18) for line in active]
    profiles = [overtime_shooting_profile(line) for line in active]
    players = range(len(active))
    plays: list[tuple[int, int]] = []  # (player, points)
    left = int(extra_points)
    while left > 0:
        shooter = rng.choices(players, weights)[0]
        kinds = [kind for kind in (1, 2, 3) if kind <= left]
        kind = rng.choices(kinds, [profiles[shooter][item][0] for item in kinds])[0]
        plays.append((shooter, kind))
        left -= kind
    misses: list[tuple[int, int]] = []
    for shooter, kind in plays:
        # Misses before a make average (1 - rate) / rate, so a team's overtime percentages come out at its own rates.
        for _ in range(12):
            if rng.random() < profiles[shooter][kind][1]:
                break
            taker = rng.choices(players, [weights[i] * profiles[i][kind][0] * (1 - profiles[i][kind][1])
                                          for i in players])[0]
            misses.append((taker, kind))
    for events, made in ((plays, True), (misses, False)):
        for player, kind in events:
            line = active[player]
            keys = ["fta"] if kind == 1 else ["fga"] if kind == 2 else ["fga", "fg3a"]
            if made:
                keys += ["ftm"] if kind == 1 else ["fgm"] if kind == 2 else ["fgm", "fg3m"]
                line["points"] = int(line.get("points") or 0) + kind
            for key in keys:
                line[key] = int(line.get(key) or 0) + 1


def add_overtime_minutes(lines: list[dict[str, Any]], exclude_ids: set[str] | None = None) -> None:
    """Five players over five minutes; a player who has fouled out (exclude_ids) does not return."""
    active = [line for line in lines if float(line.get("minutes") or 0) > 0
              and not (exclude_ids and line.get("player_id") in exclude_ids)]
    if len(active) < 5:
        active = [line for line in lines if float(line.get("minutes") or 0) > 0]
    if not active:
        return
    # Five players over five minutes: allocate exactly 2,500 hundredths.
    extras = normalize_point_values([float(line["minutes"]) for line in active], 2500)
    # Regulation rounding can leave 239.99 minutes and give a capped player
    # 5.01 overtime minutes. Move any excess to another participant.
    for index in range(len(extras)):
        excess = max(0, extras[index] - 500)
        if not excess:
            continue
        for other in range(len(extras)):
            moved = min(excess, max(0, 500 - extras[other]))
            extras[other] += moved
            extras[index] -= moved
            excess -= moved
            if not excess:
                break
    for line, extra in zip(active, extras, strict=True):
        line["minutes"] = round(float(line["minutes"]) + extra / 100.0, 2)


def scoring_weight(item: dict[str, Any], features: dict[str, float], *, feeder: float = 50) -> float:
    from .offense import finishing_multiplier
    minutes = max(1.0, float(item.get("minutes") or 0))
    usage = features.get("scoring_usage", features.get("usage", 50))
    ball_usage = features.get("usage", usage)
    impact = features.get("impact", 50)
    shot_creation = features.get("shot_creation", usage)
    creation = features.get("passing", 50)
    spacing = features.get("spacing", 50)
    rim_pressure = features.get("rim_pressure", 50)
    self_creation = 1 + max(0.0, usage - 70) ** 1.13 * 0.014 + max(0.0, shot_creation - 64) * 0.014
    assisted_finishing = 1 + max(0.0, rim_pressure - 60) * 0.006
    if features.get('offense_model_version'):
        assisted_finishing = finishing_multiplier(features, feeder)
    spot_up_spacing = 1 + max(0.0, spacing - 70) * 0.0045
    connective_creation = 1 + max(0.0, creation - 60) * 0.003
    role_suppression = 1 - max(0.0, 52 - usage) * 0.01
    connector_discount = 1 - max(0.0, creation - 74) * max(0.0, 58 - shot_creation) * 0.0019
    low_creation_cap = 1 - max(0.0, 54 - shot_creation) * 0.006
    star_floor = 1 + max(0.0, usage - 78) * 0.014 + max(0.0, impact - 82) * 0.004
    minutes_role = clamp((minutes / 32.0) ** 0.8, 0.45, 1.08)
    on_ball_star = 1 + max(0.0, ball_usage - 78) * 0.017 + max(0.0, impact - 80) * 0.005 + max(0.0, rim_pressure - 62) * 0.006
    position = str((item.get("player") or {}).get("position") or "").upper()
    frontcourt_hub = 1.0
    if ("C" in position or "PF" in position) and impact >= 78:
        frontcourt_hub += max(0.0, creation - 88) * 0.019 + max(0.0, ball_usage - 76) * 0.007
    primary_guard_star = 1.0
    if ("PG" in position or "SG" in position) and ball_usage >= 80:
        primary_guard_star += max(0.0, ball_usage - 80) * 0.014 + max(0.0, rim_pressure - 60) * 0.006
        primary_guard_star = min(primary_guard_star, 1.32)
    elite_hub = 1.0
    if ball_usage >= 72 and impact >= 76:
        elite_hub += max(0.0, creation - 85) * 0.014 + max(0.0, impact - 80) * 0.012 + max(0.0, ball_usage - 76) * 0.007
    off_ball_veteran_discount = 0.86 if curry_off_ball_veteran_profile(item.get("player")) else 1.0
    return (
        minutes
        * max(0.32, usage / 62)
        * self_creation
        * assisted_finishing
        * spot_up_spacing
        * connective_creation
        * max(0.48, role_suppression)
        * max(0.66, connector_discount)
        * max(0.72, low_creation_cap)
        * star_floor
        * minutes_role
        * on_ball_star
        * elite_hub
        * frontcourt_hub
        * primary_guard_star
        * off_ball_veteran_discount
        * (1 + max(0.0, impact - 78) * 0.002)
    )


def validate(root: str | Path, through_date: str | None = None, playoffs: bool = False, seed: int = 1) -> ValidationReport:
    context = load_sim_context(root)
    games = []
    actual_scores = {
        game["game_id"]: game
        for game in context["boxscores"]
        if game.get("status") == "STATUS_FINAL" and (game.get("home_score") or 0) > 0 and (game.get("away_score") or 0) > 0
    }
    source_games = context["boxscores"] if playoffs else context["schedule"]
    for game in source_games:
        game_date = game.get("date") or game.get("gameDate")
        if through_date and game_date > through_date:
            continue
        if playoffs and game.get("phase") != "playoffs":
            continue
        game_id = str(game.get("game_id") or game.get("externalGameId"))
        if game_id not in context["real_minutes"] and game_id not in actual_scores:
            continue
        games.append(game)
    misses = []
    win_error = 0
    scored_games = 0
    for game in games:
        game_id = str(game.get("game_id") or game.get("externalGameId"))
        actual = actual_scores.get(game_id)
        if not actual:
            continue
        result = sim_game_with_context(context, game_id, mode="replay-real-minutes", seed=seed)
        scored_games += 1
        sim_home_win = result.home_score > result.away_score
        actual_home_win = actual["home_score"] > actual["away_score"]
        if sim_home_win != actual_home_win:
            win_error += 1
        margin_error = abs((result.home_score - result.away_score) - (actual["home_score"] - actual["away_score"]))
        misses.append({"game_id": result.game_id, "date": game.get("date") or game.get("gameDate"), "margin_error": margin_error, "sim": [result.away_score, result.home_score], "actual": [actual["away_score"], actual["home_score"]]})
    summary = {
        "available_games": len(games),
        "games_with_actual_scores": scored_games,
        "win_error_rate": round(win_error / scored_games, 3) if scored_games else None,
        "mean_margin_error": round(sum(item["margin_error"] for item in misses) / len(misses), 2) if misses else None,
        "mode_note": "Uses real minutes/availability when available; production is simulated.",
    }
    return ValidationReport(
        id=stable_id("validation", "replay-real-minutes", through_date or "all", seed),
        mode="replay-real-minutes",
        through_date=through_date,
        game_count=len(games),
        summary=summary,
        biggest_misses=sorted(misses, key=lambda item: item["margin_error"], reverse=True)[:20],
        source_ids=["src_espn_game_boxscores_2025_26", "src_trait_method_v1"],
    )


def validate_game_probabilities(root: str | Path, game_id: str, runs: int = 1000, seed: int = 1, mode: str = "replay-real-minutes", engine: str = DEFAULT_ENGINE) -> dict[str, Any]:
    context = load_sim_context(root)
    return validate_game_probabilities_with_context(context, game_id, runs=runs, seed=seed, mode=mode, engine=engine)


def validate_game_probabilities_with_context(context: dict[str, Any], game_id: str, runs: int = 1000, seed: int = 1, mode: str = "replay-real-minutes", include_player_stats: bool = True, engine: str = DEFAULT_ENGINE) -> dict[str, Any]:
    actual = actual_score_for_game(context, game_id)
    odds = context["odds"].get(str(game_id))
    results = [sim_game_with_context(context, game_id, mode=mode, seed=seed + run, engine=engine) for run in range(runs)]
    home_team_id = results[0].home_team_id
    away_team_id = results[0].away_team_id
    home_wins = [1 if result.home_score > result.away_score else 0 for result in results]
    home_margins = [result.home_score - result.away_score for result in results]
    totals = [result.home_score + result.away_score for result in results]
    player_stats = monte_carlo_player_stats(results) if include_player_stats else {}
    raw_home_probability = sum(home_wins) / runs
    beta_home_probability = beta_smoothed_win_probability(sum(home_wins), runs)
    margin_home_probability = margin_distribution_win_probability(home_margins)
    calibrated_home_probability = calibrated_win_probability(sum(home_wins), runs, home_margins)
    report = {
        "game_id": str(game_id),
        "mode": mode,
        "engine": engine,
        "runs": runs,
        "seed": seed,
        "home_team_id": home_team_id,
        "away_team_id": away_team_id,
        "sim": {
            "home_win_probability": round(calibrated_home_probability, 4),
            "raw_home_win_probability": round(raw_home_probability, 4),
            "beta_home_win_probability": round(beta_home_probability, 4),
            "margin_home_win_probability": round(margin_home_probability, 4),
            "probability_calibration": "normal_margin_beta_blend_v4_full_season_uncertainty",
            "spread_home_margin": distribution_summary(home_margins),
            "total_points": distribution_summary(totals),
            "player_stats": player_stats,
        },
        "actual": actual,
        "market": odds,
        "calibration": {
            **calibration_metrics(home_wins, home_margins, totals, actual, odds),
            "player_props": player_prop_calibration_metrics(results, odds),
        },
    }
    return report


def validate_season_probabilities(root: str | Path, through_date: str | None = None, runs: int = 1000, seed: int = 1, playoffs: bool = False, limit: int | None = None, engine: str = DEFAULT_ENGINE) -> dict[str, Any]:
    context = load_sim_context(root)
    games = validation_game_ids(context, through_date=through_date, playoffs=playoffs)
    if limit is not None:
        games = games[:limit]
    reports = [validate_game_probabilities_with_context(context, game_id, runs=runs, seed=seed, mode="replay-real-minutes", engine=engine) for game_id in games]
    summary = summarize_market_reports(reports)
    return {
        "mode": "replay-real-minutes",
        "engine": engine,
        "runs_per_game": runs,
        "seed": seed,
        "through_date": through_date,
        "game_count": len(reports),
        "games_with_actuals": summary["games_with_actuals"],
        "games_with_market": summary["games_with_market"],
        "summary": summary,
        "market_disagreements": sorted(
            [report for report in reports if report["calibration"].get("market_vs_sim_home_prob_delta") is not None],
            key=lambda item: abs(item["calibration"]["market_vs_sim_home_prob_delta"]),
            reverse=True,
        )[:20],
        "game_reports": reports[:20],
    }


def calibrate_market(root: str | Path, through_date: str | None = None, holdout_start: str | None = None, runs: int = 1000, seed: int = 1, limit: int | None = None, playoffs: bool = False, scored_only: bool = False) -> dict[str, Any]:
    context = load_sim_context(root)
    game_ids = [game_id for game_id in validation_game_ids(context, through_date=through_date, playoffs=playoffs) if game_id in context["odds"]]
    if scored_only:
        game_ids = [game_id for game_id in game_ids if actual_score_for_game(context, game_id)]
    if limit is not None:
        game_ids = game_ids[:limit]
    reports = [validate_game_probabilities_with_context(context, game_id, runs=runs, seed=seed, mode="replay-real-minutes", include_player_stats=False) for game_id in game_ids]
    tuning_reports = []
    holdout_reports = []
    for report in reports:
        game_date = game_date_for_id(context, report["game_id"])
        if holdout_start and game_date and game_date >= holdout_start:
            holdout_reports.append(report)
        else:
            tuning_reports.append(report)
    return {
        "mode": "replay-real-minutes",
        "runs_per_game": runs,
        "seed": seed,
        "through_date": through_date,
        "holdout_start": holdout_start,
        "scored_only": scored_only,
        "game_count": len(reports),
        "summary": summarize_market_reports(reports),
        "tuning": market_bucket_report(tuning_reports),
        "holdout": market_bucket_report(holdout_reports),
        "edge_candidates": edge_candidates(reports),
        "top_recurring_miss_patterns": recurring_miss_patterns(reports),
        "notes": "Market lines are calibration benchmarks only. Edge candidates are diagnostics, not betting advice.",
    }


def market_bucket_report(reports: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "game_count": len(reports),
        "summary": summarize_market_reports(reports),
        "top_market_disagreements": sorted(
            [report for report in reports if report["calibration"].get("market_vs_sim_home_prob_delta") is not None],
            key=lambda item: abs(item["calibration"]["market_vs_sim_home_prob_delta"]),
            reverse=True,
        )[:10],
    }


def summarize_market_reports(reports: list[dict[str, Any]]) -> dict[str, Any]:
    scored = [report for report in reports if report["actual"]]
    with_market = [report for report in reports if report.get("market")]
    sim_briers = [report["calibration"].get("brier_score") for report in scored if report["calibration"].get("brier_score") is not None]
    sim_log_losses = [report["calibration"].get("log_loss") for report in scored if report["calibration"].get("log_loss") is not None]
    market_briers = [report["calibration"].get("market_brier_score") for report in scored if report["calibration"].get("market_brier_score") is not None]
    market_log_losses = [report["calibration"].get("market_log_loss") for report in scored if report["calibration"].get("market_log_loss") is not None]
    spread_errors = [report["calibration"].get("spread_error_vs_market") for report in reports if report["calibration"].get("spread_error_vs_market") is not None]
    total_errors = [report["calibration"].get("total_error_vs_market") for report in reports if report["calibration"].get("total_error_vs_market") is not None]
    return {
        "games_with_actuals": len(scored),
        "games_with_market": len(with_market),
        "mean_brier_score": mean_or_none(sim_briers, 4),
        "mean_log_loss": mean_or_none(sim_log_losses, 4),
        "mean_market_brier_score": mean_or_none(market_briers, 4),
        "mean_market_log_loss": mean_or_none(market_log_losses, 4),
        "sim_minus_market_brier": round(mean_or_none(sim_briers, 8) - mean_or_none(market_briers, 8), 4) if sim_briers and market_briers else None,
        "sim_minus_market_log_loss": round(mean_or_none(sim_log_losses, 8) - mean_or_none(market_log_losses, 8), 4) if sim_log_losses and market_log_losses else None,
        "mean_abs_spread_error_vs_market": mean_abs_or_none(spread_errors, 3),
        "mean_abs_total_error_vs_market": mean_abs_or_none(total_errors, 3),
        "probability_buckets": probability_calibration_buckets(scored),
    }


def explain_game_probability(root: str | Path, game_id: str, runs: int = 200, seed: int = 1, mode: str = "replay-real-minutes") -> dict[str, Any]:
    context = load_sim_context(root)
    report = validate_game_probabilities_with_context(context, game_id, runs=runs, seed=seed, mode=mode)
    game = scheduled_game_for_context(context, game_id)
    canonical = context["canonical"]
    by_espn = context.get("indices", {}).get("teams_by_espn_id") or espn_team_id_map(canonical)
    home_team = by_espn[str(game["homeTeamId"])]
    away_team = by_espn[str(game["awayTeamId"])]
    game_date = game.get("gameDate") or game.get("date")
    home_pool = game_player_pool(context, game_id, home_team, mode, game_date=game_date)
    away_pool = game_player_pool(context, game_id, away_team, mode, game_date=game_date)
    home_features = game_team_features(context, canonical, home_team, home_pool, mode, game_date=game_date)
    away_features = game_team_features(context, canonical, away_team, away_pool, mode, game_date=game_date)
    coach_by_team = coaches_on_date(context, context.get("indices", {}).get("coach_by_team")
                                    or {rating.team_id: rating for rating in coach_ratings(canonical)}, game_date)
    return {
        "game_id": str(game_id),
        "mode": mode,
        "market": report["market"],
        "actual": report["actual"],
        "sim": {
            "home_win_probability": report["sim"]["home_win_probability"],
            "spread_home_margin": report["sim"]["spread_home_margin"],
            "total_points": report["sim"]["total_points"],
        },
        "calibration": report["calibration"],
        "market_vs_sim_vs_actual": market_sim_actual_summary(report),
        "teams": {
            "away": explain_team_context(context, away_team, away_pool, away_features, coach_by_team.get(away_team["id"])),
            "home": explain_team_context(context, home_team, home_pool, home_features, coach_by_team.get(home_team["id"])),
        },
        "feature_deltas_home_minus_away": {
            key: round(home_features.get(key, 0) - away_features.get(key, 0), 3)
            for key in ["impact", "scoring_usage", "shot_creation", "spacing", "rim_pressure", "offensive_rebounding", "defensive_events", "rim_deterrence", "passing", "creation_burden", "top_creation", "primary_creator", "star_power", "defensive_anchor", "depth"]
        },
        "offensive_feature_deltas_home_minus_away": {
            key: round(home_features.get(key, 0) - away_features.get(key, 0), 3)
            for key in ["offense_creation", "offense_spacing", "offense_pressure", "offense_possession_extension", "offense_balance"]
        },
        "defensive_feature_deltas_home_minus_away": {
            key: round(home_features.get(key, 0) - away_features.get(key, 0), 3)
            for key in ["defense_activity", "defense_rim", "defense_integrity", "defense_total"]
        },
        "diagnosis": diagnose_probability_report(report, home_features, away_features),
    }


def scheduled_game_for_context(context: dict[str, Any], game_id: str) -> dict[str, Any]:
    game = context.get("indices", {}).get("schedule_by_game_id", {}).get(str(game_id))
    if game:
        return game
    boxscore_game = context.get("indices", {}).get("boxscores_by_game_id", {}).get(str(game_id))
    if not boxscore_game:
        raise ValueError(f"No scheduled game found for {game_id}")
    return {
        "externalGameId": boxscore_game["game_id"],
        "gameDate": boxscore_game["date"],
        "phase": boxscore_game.get("phase"),
        "round": boxscore_game.get("round"),
        "homeTeamId": boxscore_game.get("home_team_id"),
        "awayTeamId": boxscore_game.get("away_team_id"),
    }


def explain_team_context(context: dict[str, Any], team: dict[str, Any], pool: list[dict[str, Any]], features: dict[str, float], coach: CoachRating | None) -> dict[str, Any]:
    profile = next((profile for profile in context["canonical"].get("team_profiles", []) if profile["team_id"] == team["id"]), None)
    return {
        "team_id": team["id"],
        "abbrev": team["abbrev"],
        "lineup_features": {key: round(features.get(key, 0), 3) for key in ["impact", "scoring_usage", "shot_creation", "spacing", "rim_pressure", "offensive_rebounding", "defensive_events", "rim_deterrence", "passing", "creation_burden", "top_creation", "primary_creator", "star_power", "defensive_anchor", "depth", "average_age", "old_core_share", "very_old_core_share"]},
        "offensive_features": {key: round(features.get(key, 0), 3) for key in ["offense_creation", "offense_spacing", "offense_pressure", "offense_possession_extension", "offense_balance"]},
        "defensive_features": {key: round(features.get(key, 0), 3) for key in ["defense_activity", "defense_rim", "defense_integrity", "defense_total"]},
        "manifesto_feature_adjustments": {
            "dependency_penalty": round(features.get("manifesto_dependency_penalty", 0), 3),
            "adjustment_count": int(features.get("manifesto_adjustment_count", 0)),
        },
        "availability_dependency": {
            "penalty": round(features.get("availability_dependency_penalty", 0), 3),
            "missing_core_count": int(features.get("availability_dependency_count", 0)),
            "creation_gap": round(features.get("availability_creation_gap", 0), 3),
            "spacing_gap": round(features.get("availability_spacing_gap", 0), 3),
            "passing_gap": round(features.get("availability_passing_gap", 0), 3),
            "anchor_gap": round(features.get("availability_anchor_gap", 0), 3),
            "defensive_event_gap": round(features.get("availability_defensive_event_gap", 0), 3),
        },
        "usage_star_load": usage_star_load_summary(context["canonical"], pool),
        "rotation": [
            {
                "player": item["player"]["name"],
                "minutes": round(float(item.get("minutes") or 0), 2),
                "health_status": item.get("health_status", "actual_or_untracked"),
                "fatigue": round(float(item.get("health_fatigue") or 0), 2),
                "rust": round(float(item.get("health_rust") or 0), 2),
            }
            for item in sorted(pool, key=lambda row: row.get("minutes") or 0, reverse=True)[:10]
        ],
        "coach": {
            "name": coach.coach_name if coach else None,
            "ratings": coach.ratings if coach else {},
            "effects": scaled_coach_effect(coach, features),
            "base_effects": coach_effect(coach),
        },
        "manifesto_context": manifesto_context(profile),
    }


def usage_star_load_summary(canonical: dict[str, Any], pool: list[dict[str, Any]]) -> dict[str, Any]:
    rows = []
    total_weight = 0.0
    for item in pool:
        features = player_feature_vector(canonical, item["player"]).features
        weight = scoring_weight(item, features)
        total_weight += weight
        rows.append(
            {
                "player": item["player"]["name"],
                "minutes": round(float(item.get("minutes") or 0), 2),
                "usage": round(features.get("usage", 0), 2),
                "scoring_usage": round(features.get("scoring_usage", 0), 2),
                "shot_creation": round(features.get("shot_creation", 0), 2),
                "impact": round(features.get("impact", 0), 2),
                "spacing": round(features.get("spacing", 0), 2),
                "rim_pressure": round(features.get("rim_pressure", 0), 2),
                "scoring_weight": weight,
            }
        )
    rows.sort(key=lambda row: row["scoring_weight"], reverse=True)
    for row in rows:
        row["scoring_share_estimate"] = round(row["scoring_weight"] / total_weight, 4) if total_weight else 0
        row["scoring_weight"] = round(row["scoring_weight"], 3)
    top_three_share = sum(row["scoring_share_estimate"] for row in rows[:3])
    return {"top_three_scoring_share_estimate": round(top_three_share, 4), "top_options": rows[:6]}


def market_sim_actual_summary(report: dict[str, Any]) -> dict[str, Any]:
    market = report.get("market") or {}
    sim = report.get("sim") or {}
    actual = report.get("actual")
    calibration = report.get("calibration") or {}
    return {
        "sim_home_win_probability": sim.get("home_win_probability"),
        "market_home_win_probability": calibration.get("market_home_win_probability"),
        "actual_home_win": actual.get("home_win") if actual else None,
        "sim_spread_mean": (sim.get("spread_home_margin") or {}).get("mean"),
        "market_home_spread": (market.get("spread") or {}).get("home_line"),
        "actual_home_margin": actual.get("home_margin") if actual else None,
        "sim_total_mean": (sim.get("total_points") or {}).get("mean"),
        "market_total": (market.get("total") or {}).get("line"),
        "actual_total": actual.get("total") if actual else None,
        "sim_minus_market_log_loss": calibration.get("sim_minus_market_log_loss"),
        "sim_minus_market_brier": calibration.get("sim_minus_market_brier"),
    }


def manifesto_context(profile: dict[str, Any] | None) -> dict[str, Any] | None:
    if not profile or not profile.get("confidence"):
        return None
    return {
        "identity": profile.get("identity"),
        "offensive_style": profile.get("offensive_style", [])[:5],
        "defensive_style": profile.get("defensive_style", [])[:5],
        "strengths": profile.get("strengths", [])[:3],
        "weaknesses": profile.get("weaknesses", [])[:3],
        "strategic_behavior": profile.get("strategic_behavior", [])[:5],
        "notes": profile.get("notes"),
    }


def diagnose_probability_report(report: dict[str, Any], home_features: dict[str, float], away_features: dict[str, float]) -> list[str]:
    notes = []
    calibration = report.get("calibration") or {}
    market = report.get("market") or {}
    total_error = calibration.get("total_error_vs_market")
    prob_delta = calibration.get("market_vs_sim_home_prob_delta")
    spread_error = calibration.get("spread_error_vs_market")
    if total_error is not None and total_error < -12:
        notes.append("Sim total is materially below market; inspect pace/offensive-rating baseline or lineup offensive efficiency.")
    if total_error is not None and total_error > 12:
        notes.append("Sim total is materially above market; inspect defensive effects, pace, or shot-quality inflation.")
    if prob_delta is not None and abs(prob_delta) > 0.18:
        side = "home" if prob_delta > 0 else "away"
        notes.append(f"Sim is much higher than market on the {side} side.")
    if spread_error is not None and abs(spread_error) > 6:
        notes.append("Spread mean is far from market; check lineup feature deltas and star-creation weighting.")
    if home_features.get("top_creation", 50) - away_features.get("top_creation", 50) > 10 and market.get("moneyline"):
        notes.append("Home top-creation advantage is large in the engine.")
    if away_features.get("top_creation", 50) - home_features.get("top_creation", 50) > 10 and market.get("moneyline"):
        notes.append("Away top-creation advantage is large in the engine.")
    home_unsupported = unsupported_creation_effect(home_features)
    away_unsupported = unsupported_creation_effect(away_features)
    if home_unsupported < -1.0 or away_unsupported < -1.0:
        notes.append("At least one lineup has high creation without enough spacing, passing, or impact support.")
    return notes


def validation_game_ids(context: dict[str, Any], through_date: str | None, playoffs: bool) -> list[str]:
    source_games = context["boxscores"] if playoffs else context["schedule"]
    ids = []
    for game in source_games:
        game_date = game.get("date") or game.get("gameDate")
        if through_date and game_date > through_date:
            continue
        if playoffs and game.get("phase") != "playoffs":
            continue
        game_id = str(game.get("game_id") or game.get("externalGameId"))
        if game_id in context["real_minutes"] or actual_score_for_game(context, game_id):
            ids.append(game_id)
    return ids


def actual_score_for_game(context: dict[str, Any], game_id: str) -> dict[str, Any] | None:
    game = context.get("indices", {}).get("boxscores_by_game_id", {}).get(str(game_id))
    if not game or game.get("status") != "STATUS_FINAL" or not game.get("home_score") or not game.get("away_score"):
        return None
    return {
        "home_score": game["home_score"],
        "away_score": game["away_score"],
        "home_margin": game["home_score"] - game["away_score"],
        "total": game["home_score"] + game["away_score"],
        "home_win": game["home_score"] > game["away_score"],
    }


def calibration_metrics(home_wins: list[int], home_margins: list[int], totals: list[int], actual: dict[str, Any] | None, odds: dict[str, Any] | None) -> dict[str, Any]:
    runs = len(home_wins)
    home_prob = calibrated_win_probability(sum(home_wins), runs, home_margins)
    spread_mean = sum(home_margins) / runs
    total_mean = sum(totals) / runs
    metrics: dict[str, Any] = {}
    if actual:
        outcome = 1 if actual["home_win"] else 0
        metrics["brier_score"] = round((home_prob - outcome) ** 2, 5)
        metrics["log_loss"] = round(-(outcome * math.log(clamp(home_prob, 1e-6, 1 - 1e-6)) + (1 - outcome) * math.log(clamp(1 - home_prob, 1e-6, 1 - 1e-6))), 5)
        metrics["actual_margin_percentile"] = percentile_rank(home_margins, actual["home_margin"])
        metrics["actual_total_percentile"] = percentile_rank(totals, actual["total"])
    if odds:
        market_home_prob = odds.get("moneyline", {}).get("home_implied_no_vig")
        if market_home_prob is not None:
            metrics["market_home_win_probability"] = market_home_prob
            metrics["market_vs_sim_home_prob_delta"] = round(home_prob - market_home_prob, 4)
            if actual:
                outcome = 1 if actual["home_win"] else 0
                metrics["market_brier_score"] = round((market_home_prob - outcome) ** 2, 5)
                metrics["market_log_loss"] = round(-(outcome * math.log(clamp(market_home_prob, 1e-6, 1 - 1e-6)) + (1 - outcome) * math.log(clamp(1 - market_home_prob, 1e-6, 1 - 1e-6))), 5)
                metrics["sim_minus_market_brier"] = round(metrics["brier_score"] - metrics["market_brier_score"], 5) if "brier_score" in metrics else None
                metrics["sim_minus_market_log_loss"] = round(metrics["log_loss"] - metrics["market_log_loss"], 5) if "log_loss" in metrics else None
        home_spread = odds.get("spread", {}).get("home_line")
        if home_spread is not None:
            metrics["spread_error_vs_market"] = round(spread_mean + float(home_spread), 3)
        market_total = odds.get("total", {}).get("line")
        if market_total is not None:
            metrics["total_error_vs_market"] = round(total_mean - float(market_total), 3)
    return metrics


def calibrated_win_probability(home_win_count: int, runs: int, home_margins: list[int] | None = None, alpha: float | None = None) -> float:
    alpha = PROBABILITY_BETA_ALPHA if alpha is None else alpha
    beta_prob = beta_smoothed_win_probability(home_win_count, runs, alpha=alpha)
    if not home_margins:
        return beta_prob
    margin_prob = margin_distribution_win_probability(home_margins)
    margin_weight = clamp(PROBABILITY_MARGIN_WEIGHT_BASE + min(runs, 80) * PROBABILITY_MARGIN_WEIGHT_PER_RUN, 0.58, 0.94)
    return clamp(margin_prob * margin_weight + beta_prob * (1 - margin_weight), 0.025, 0.975)


def beta_smoothed_win_probability(home_win_count: int, runs: int, alpha: float = 6.0) -> float:
    if runs <= 0:
        return 0.5
    return (home_win_count + alpha) / (runs + alpha * 2)


def margin_distribution_win_probability(home_margins: list[int], min_std: float | None = None) -> float:
    if not home_margins:
        return 0.5
    min_std = MARGIN_DISTRIBUTION_MIN_STD if min_std is None else min_std
    mean_margin = sum(home_margins) / len(home_margins)
    spread_std = max(min_std, statistics.pstdev(home_margins) if len(home_margins) > 1 else min_std)
    z = mean_margin / spread_std
    return normal_cdf(z)


def normal_cdf(value: float) -> float:
    return 0.5 * (1 + math.erf(value / math.sqrt(2)))


def monte_carlo_player_stats(results: list[SimGameResult]) -> dict[str, dict[str, Any]]:
    by_player: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    names = {}
    for result in results:
        for line in result.player_lines:
            player_id = line["player_id"]
            names[player_id] = line["player_name"]
            for key in ["points", "rebounds", "assists", "turnovers", "steals", "blocks", "fg3m"]:
                by_player[player_id][key].append(float(line.get(key, 0)))
            by_player[player_id]["pra"].append(float(line.get("points", 0) + line.get("rebounds", 0) + line.get("assists", 0)))
    summaries = {}
    for player_id, stats in by_player.items():
        summaries[player_id] = {"player_name": names[player_id]}
        for key, values in stats.items():
            summaries[player_id][key] = distribution_summary(values)
    return summaries


def player_prop_calibration_metrics(results: list[SimGameResult], odds: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not odds:
        return []
    props = odds.get("player_props") or []
    if not props:
        return []
    lines_by_player: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    names_by_player: dict[str, str] = {}
    for result in results:
        for line in result.player_lines:
            player_key = normalize_name(line["player_name"])
            names_by_player[player_key] = line["player_name"]
            lines_by_player[player_key]["points"].append(float(line.get("points", 0)))
            lines_by_player[player_key]["rebounds"].append(float(line.get("rebounds", 0)))
            lines_by_player[player_key]["assists"].append(float(line.get("assists", 0)))
            lines_by_player[player_key]["threes"].append(float(line.get("fg3m", 0)))
            lines_by_player[player_key]["steals"].append(float(line.get("steals", 0)))
            lines_by_player[player_key]["blocks"].append(float(line.get("blocks", 0)))
            lines_by_player[player_key]["turnovers"].append(float(line.get("turnovers", 0)))
            lines_by_player[player_key]["pra"].append(float(line.get("points", 0) + line.get("rebounds", 0) + line.get("assists", 0)))
    reports = []
    for prop in props:
        player_key = normalize_name(prop.get("player_name", ""))
        market = normalize_prop_market(prop.get("market"))
        matched_key = match_prop_player_key(player_key, lines_by_player)
        values = lines_by_player.get(matched_key or player_key, {}).get(market)
        line_value = prop.get("line")
        if not values or line_value is None:
            reports.append({"player_name": prop.get("player_name"), "market": prop.get("market"), "status": "player_or_market_not_in_sim_lines"})
            continue
        line_float = float(line_value)
        over_probability = sum(1 for value in values if value > line_float) / len(values)
        under_probability = sum(1 for value in values if value < line_float) / len(values)
        report = {
            "player_name": names_by_player.get(matched_key or player_key, prop.get("player_name")),
            "market_player_name": prop.get("player_name"),
            "market": market,
            "line": line_float,
            "sim_over_probability": round(over_probability, 4),
            "sim_under_probability": round(under_probability, 4),
            "sim_stat": distribution_summary(values),
        }
        over_odds = prop.get("over_american")
        under_odds = prop.get("under_american")
        if over_odds is not None and under_odds is not None:
            over_raw = american_to_implied_probability(float(over_odds))
            under_raw = american_to_implied_probability(float(under_odds))
            no_vig = no_vig_probabilities(over_raw, under_raw)
            report["market_over_probability"] = no_vig["home"]
            report["market_vs_sim_over_prob_delta"] = round(over_probability - no_vig["home"], 4)
        reports.append(report)
    return reports


def match_prop_player_key(player_key: str, lines_by_player: dict[str, Any]) -> str | None:
    if player_key in lines_by_player:
        return player_key
    compact = player_key.replace(" jr", "").replace(" iii", "").replace(" ii", "").strip()
    for candidate in lines_by_player:
        candidate_compact = candidate.replace(" jr", "").replace(" iii", "").replace(" ii", "").strip()
        if compact == candidate_compact or compact in candidate_compact or candidate_compact in compact:
            return candidate
    return None


def normalize_prop_market(market: Any) -> str:
    key = str(market or "").strip().lower().replace("_", " ")
    aliases = {
        "3pm": "threes",
        "three pointers made": "threes",
        "threes made": "threes",
        "pts": "points",
        "reb": "rebounds",
        "ast": "assists",
        "stl": "steals",
        "blk": "blocks",
        "to": "turnovers",
        "pra": "pra",
    }
    return aliases.get(key, key.replace(" ", "_") if key == "turnovers" else key)


def distribution_summary(values: list[float]) -> dict[str, float]:
    ordered = sorted(values)
    return {
        "mean": round(sum(values) / len(values), 3) if values else 0,
        "std": round(statistics.pstdev(values), 3) if len(values) > 1 else 0,
        "p10": percentile_value(ordered, 0.1),
        "p50": percentile_value(ordered, 0.5),
        "p90": percentile_value(ordered, 0.9),
    }


def percentile_value(ordered: list[float], pct: float) -> float:
    if not ordered:
        return 0.0
    index = min(len(ordered) - 1, max(0, round((len(ordered) - 1) * pct)))
    return round(ordered[index], 3)


def percentile_rank(values: list[float], actual: float) -> float:
    if not values:
        return 0.0
    return round(sum(1 for value in values if value <= actual) / len(values), 4)


def american_to_implied_probability(odds: float) -> float:
    if odds < 0:
        return round(abs(odds) / (abs(odds) + 100), 6)
    return round(100 / (odds + 100), 6)


def no_vig_probabilities(home_raw: float, away_raw: float) -> dict[str, float]:
    total = home_raw + away_raw
    if total <= 0:
        return {"home": 0.5, "away": 0.5}
    return {"home": round(home_raw / total, 6), "away": round(away_raw / total, 6)}


def game_date_for_id(context: dict[str, Any], game_id: str) -> str | None:
    game = next((item for item in context["schedule"] if str(item.get("externalGameId")) == str(game_id)), None)
    if game:
        return game.get("gameDate")
    game = next((item for item in context["boxscores"] if str(item.get("game_id")) == str(game_id)), None)
    return game.get("date") if game else None


def edge_candidates(reports: list[dict[str, Any]], limit: int = 20) -> list[dict[str, Any]]:
    candidates = []
    for report in reports:
        delta = report["calibration"].get("market_vs_sim_home_prob_delta")
        if delta is None or abs(delta) < 0.12:
            continue
        market = report.get("market") or {}
        candidates.append(
            {
                "game_id": report["game_id"],
                "away_team_abbrev": market.get("away_team_abbrev"),
                "home_team_abbrev": market.get("home_team_abbrev"),
                "diagnostic_only": True,
                "sim_home_win_probability": report["sim"]["home_win_probability"],
                "market_home_win_probability": report["calibration"].get("market_home_win_probability"),
                "probability_delta": delta,
                "spread_error_vs_market": report["calibration"].get("spread_error_vs_market"),
                "total_error_vs_market": report["calibration"].get("total_error_vs_market"),
            }
        )
    return sorted(candidates, key=lambda item: abs(item["probability_delta"]), reverse=True)[:limit]


def recurring_miss_patterns(reports: list[dict[str, Any]], limit: int = 12) -> list[dict[str, Any]]:
    team_counts: Counter[str] = Counter()
    player_prop_counts: Counter[str] = Counter()
    pattern_counts: Counter[str] = Counter()
    for report in reports:
        calibration = report.get("calibration") or {}
        market = report.get("market") or {}
        delta = calibration.get("market_vs_sim_home_prob_delta")
        if delta is not None and abs(delta) > 0.18:
            if delta > 0:
                team_counts[f"sim_high_on_home:{market.get('home_team_abbrev')}"] += 1
            else:
                team_counts[f"sim_high_on_away:{market.get('away_team_abbrev')}"] += 1
        total_error = calibration.get("total_error_vs_market")
        if total_error is not None:
            if total_error < -10:
                pattern_counts["sim_total_low"] += 1
            elif total_error > 10:
                pattern_counts["sim_total_high"] += 1
        for prop in calibration.get("player_props") or []:
            if prop.get("status"):
                continue
            delta_over = prop.get("market_vs_sim_over_prob_delta")
            if delta_over is not None and abs(delta_over) > 0.25:
                player_prop_counts[prop.get("player_name", "unknown")] += 1
    rows = [{"kind": "team_probability", "key": key, "count": count} for key, count in team_counts.most_common(limit)]
    rows += [{"kind": "scoring_total", "key": key, "count": count} for key, count in pattern_counts.most_common(limit)]
    rows += [{"kind": "player_prop", "key": key, "count": count} for key, count in player_prop_counts.most_common(limit)]
    return sorted(rows, key=lambda item: item["count"], reverse=True)[:limit]


def probability_calibration_buckets(reports: list[dict[str, Any]]) -> list[dict[str, Any]]:
    buckets = [
        (0.0, 0.2, "heavy_away_favorite"),
        (0.2, 0.4, "away_favorite"),
        (0.4, 0.6, "coin_flip"),
        (0.6, 0.8, "home_favorite"),
        (0.8, 1.0, "heavy_home_favorite"),
    ]
    rows = []
    for low, high, label in buckets:
        bucket_reports = [
            report
            for report in reports
            if report.get("actual")
            and report["calibration"].get("market_home_win_probability") is not None
            and low <= float(report["calibration"]["market_home_win_probability"]) < (high if high < 1.0 else 1.001)
        ]
        if not bucket_reports:
            continue
        sim_probs = [float(report["sim"]["home_win_probability"]) for report in bucket_reports]
        market_probs = [float(report["calibration"]["market_home_win_probability"]) for report in bucket_reports]
        outcomes = [1.0 if report["actual"]["home_win"] else 0.0 for report in bucket_reports]
        rows.append(
            {
                "bucket": label,
                "count": len(bucket_reports),
                "mean_sim_home_probability": round(sum(sim_probs) / len(sim_probs), 4),
                "mean_market_home_probability": round(sum(market_probs) / len(market_probs), 4),
                "actual_home_win_rate": round(sum(outcomes) / len(outcomes), 4),
                "mean_sim_minus_market": round(sum(sim - market for sim, market in zip(sim_probs, market_probs, strict=False)) / len(sim_probs), 4),
            }
        )
    return rows


def game_context_for_team(context: dict[str, Any], game: dict[str, Any], team: dict[str, Any]) -> dict[str, Any]:
    game_id = str(game.get("externalGameId") or game.get("game_id"))
    cache = context.setdefault("sim_cache", {}).setdefault("game_contexts", {})
    cache_key = (game_id, team["id"])
    if cache_key in cache:
        return dict(cache[cache_key])
    rest = rest_context_for_team(context, game, team)
    value = {**rest, "recent_scoring": recent_scoring_context_for_team(context, game, team)}
    cache[cache_key] = dict(value)
    return value


def rest_context_for_team(context: dict[str, Any], game: dict[str, Any], team: dict[str, Any]) -> dict[str, Any]:
    game_date = game.get("gameDate") or game.get("date")
    if not game_date:
        return {"days_since_previous_game": None, "rest_days": None}
    current = date_from_iso(game_date)
    team_espn_id = context.get("indices", {}).get("espn_id_by_team_id", {}).get(team["id"])
    if not current or not team_espn_id:
        return {"days_since_previous_game": None, "rest_days": None}
    previous_dates = []
    for scheduled in context.get("indices", {}).get("schedule_by_team_espn_id", {}).get(str(team_espn_id), context["schedule"]):
        scheduled_id = str(scheduled.get("externalGameId"))
        if scheduled_id == str(game.get("externalGameId") or game.get("game_id")):
            continue
        scheduled_date = date_from_iso(scheduled.get("gameDate"))
        if scheduled_date and scheduled_date < current:
            previous_dates.append(scheduled_date)
    if not previous_dates:
        return {"days_since_previous_game": None, "rest_days": None, "rest_label": "season_opener_or_unknown"}
    days_since = (current - max(previous_dates)).days
    rest_days = max(0, days_since - 1)
    label = "back_to_back" if rest_days == 0 else "one_day_rest" if rest_days == 1 else "extended_rest" if rest_days >= 3 else "normal_rest"
    return {"days_since_previous_game": days_since, "rest_days": rest_days, "rest_label": label}


# Game-context strengths, refit 2026-11-20 against the betting market's expected margins and the real 2025-26 results
# (docs/agents/tasks/overnight-game-context-margins.md; per-game margin split by term, output/overnight-margins/).
# Rest: with one team on the second night of a back-to-back the engine's rest terms gave the rested team +2.41 points;
# the market's game-specific edge was +2.08 (se 0.27), the real results' +1.68 (se 0.99).
REST_EFFECT_SCALE = 0.8
# Old-core wear (age_fatigue_effect): the ratings already describe how these players performed; the extra team penalty
# was priced at 0.10 (se 0.06) of its size by the market and 0.33 (se 0.30) by the real results.
AGE_FATIGUE_SCALE = 0.2


def rest_effect(rest_context: dict[str, Any] | None) -> dict[str, float]:
    effect = _rest_effect_unscaled(rest_context)
    if REST_EFFECT_SCALE == 1.0:
        return effect
    return {key: round(value * REST_EFFECT_SCALE, 4) for key, value in effect.items()}


def _rest_effect_unscaled(rest_context: dict[str, Any] | None) -> dict[str, float]:
    if rest_context and rest_context.get("team_fatigue") is not None:
        return fatigue_rest_effect(float(rest_context["team_fatigue"]))   # generated games: the players' own fatigue
    if not rest_context or rest_context.get("rest_days") is None:
        return {"offense": 0.0, "pace": 0.0}
    rest_days = int(rest_context["rest_days"])
    if rest_days == 0:
        return {"offense": -1.35, "pace": -0.85}
    if rest_days == 1:
        return {"offense": 0.0, "pace": 0.0}
    if rest_days == 2:
        return {"offense": 0.35, "pace": 0.1}
    if rest_days == 3:
        return {"offense": 0.55, "pace": 0.05}
    return {"offense": 0.25, "pace": -0.05}


def availability_gap_effect(team_features: dict[str, float]) -> dict[str, float]:
    penalty = float(team_features.get("availability_dependency_penalty") or 0.0)
    creation_gap = float(team_features.get("availability_creation_gap") or 0.0)
    spacing_gap = float(team_features.get("availability_spacing_gap") or 0.0)
    passing_gap = float(team_features.get("availability_passing_gap") or 0.0)
    anchor_gap = float(team_features.get("availability_anchor_gap") or 0.0)
    event_gap = float(team_features.get("availability_defensive_event_gap") or 0.0)
    if penalty <= 0 and creation_gap <= 0 and anchor_gap <= 0 and event_gap <= 0:
        return {"offense": 0.0, "pace": 0.0, "defense_leak": 0.0}
    offense = -clamp(penalty * 0.18 + creation_gap * 0.09 + spacing_gap * 0.018 + passing_gap * 0.025, 0.0, 4.8)
    pace = -clamp(penalty * 0.06 + creation_gap * 0.012, 0.0, 1.4)
    defense_leak = clamp(penalty * 0.06 + anchor_gap * 0.04 + event_gap * 0.025, 0.0, 3.2)
    return {"offense": round(offense, 4), "pace": round(pace, 4), "defense_leak": round(defense_leak, 4)}


def age_fatigue_effect(team_features: dict[str, float], rest_context: dict[str, Any] | None) -> dict[str, float]:
    old_share = float(team_features.get("old_core_share") or 0.0)
    very_old_share = float(team_features.get("very_old_core_share") or 0.0)
    average_age = float(team_features.get("average_age") or 27.0)
    if old_share <= 0 and average_age < 31:
        return {"offense": 0.0, "pace": 0.0, "defense_leak": 0.0}
    rest_days = (rest_context or {}).get("rest_days")
    rest_multiplier = 1.0
    if rest_days == 0:
        rest_multiplier = 1.65
    elif rest_days == 1:
        rest_multiplier = 1.15
    elif rest_days is not None and rest_days >= 3:
        rest_multiplier = 0.78
    age_pressure = old_share * 2.35 + very_old_share * 3.05 + max(0.0, average_age - 30.5) * 0.18
    scale = AGE_FATIGUE_SCALE
    return {
        "offense": round(-clamp(age_pressure * rest_multiplier, 0.0, 4.8) * scale, 4),
        "pace": round(-clamp((old_share * 1.1 + very_old_share * 1.2) * rest_multiplier, 0.0, 2.5) * scale, 4),
        "defense_leak": round(clamp((old_share * 1.65 + very_old_share * 2.05 + max(0.0, average_age - 31.0) * 0.12) * rest_multiplier, 0.0, 4.2) * scale, 4),
    }


# Recent form only counts games from the last 45 days. The box scores it reads are the real 2025-26 season's, so in a
# save (2026-27 onward) every team used to carry its last ten real games of April 2026 as "recent form" all season, a
# fixed bonus or penalty of up to 5.5 points per 100. Replayed 2025-26 games are unchanged (ten games span ~3 weeks).
RECENT_FORM_WINDOW_DAYS = 45


def recent_scoring_context_for_team(context: dict[str, Any], game: dict[str, Any], team: dict[str, Any], lookback: int = 10) -> dict[str, Any]:
    game_date = game.get("gameDate") or game.get("date")
    current = date_from_iso(game_date)
    team_espn_id = context.get("indices", {}).get("espn_id_by_team_id", {}).get(team["id"])
    if not current or not team_espn_id:
        return {"recent_game_count": 0}
    rows = []
    for boxscore in context.get("indices", {}).get("boxscores_by_team_espn_id", {}).get(str(team_espn_id), context["boxscores"]):
        box_date = date_from_iso(boxscore.get("date"))
        if not box_date or box_date >= current or (current - box_date).days > RECENT_FORM_WINDOW_DAYS:
            continue
        if boxscore.get("status") != "STATUS_FINAL" or not boxscore.get("home_score") or not boxscore.get("away_score"):
            continue
        is_home = str(boxscore.get("home_team_id")) == str(team_espn_id)
        is_away = str(boxscore.get("away_team_id")) == str(team_espn_id)
        if not is_home and not is_away:
            continue
        team_score = float(boxscore["home_score"] if is_home else boxscore["away_score"])
        opp_score = float(boxscore["away_score"] if is_home else boxscore["home_score"])
        rows.append({"date": box_date, "team_score": team_score, "opp_score": opp_score, "total": team_score + opp_score})
    recent = sorted(rows, key=lambda row: row["date"])[-lookback:]
    if len(recent) < 3:
        return {"recent_game_count": len(recent)}
    mean_for = sum(row["team_score"] for row in recent) / len(recent)
    mean_against = sum(row["opp_score"] for row in recent) / len(recent)
    mean_total = sum(row["total"] for row in recent) / len(recent)
    return {
        "recent_game_count": len(recent),
        "points_for": round(mean_for, 3),
        "points_against": round(mean_against, 3),
        "total": round(mean_total, 3),
        "pace_delta": round(clamp((mean_total - 228.0) * 0.08, -3.0, 3.4), 3),
        "offense_delta": round(clamp((mean_for - 114.0) * 0.1, -3.0, 3.0), 3),
        "defense_allowed_delta": round(clamp((mean_against - 114.0) * 0.1, -3.0, 3.0), 3),
    }


def game_environment_effect(team_context: dict[str, Any] | None, opp_context: dict[str, Any] | None) -> dict[str, float]:
    own = (team_context or {}).get("recent_scoring") or {}
    opp = (opp_context or {}).get("recent_scoring") or {}
    if own.get("recent_game_count", 0) < 3 and opp.get("recent_game_count", 0) < 3:
        return {"offense": 0.0, "pace": 0.0}
    pace = float(own.get("pace_delta") or 0.0) * 0.5 + float(opp.get("pace_delta") or 0.0) * 0.5
    offense = (
        float(own.get("offense_delta") or 0.0) * 0.58
        + float(opp.get("defense_allowed_delta") or 0.0) * 0.48
        + float(own.get("pace_delta") or 0.0) * 0.12
        + float(opp.get("pace_delta") or 0.0) * 0.08
    )
    recent_total = recent_environment_total(team_context, opp_context)
    if recent_total is not None:
        low_total_pressure = max(0.0, 226.0 - recent_total)
        high_total_release = max(0.0, recent_total - 235.0)
        offense += high_total_release * 0.08 - low_total_pressure * 0.12
        pace += high_total_release * 0.05 - low_total_pressure * 0.05
    return {"offense": round(clamp(offense * 1.7, -5.5, 5.5), 4), "pace": round(clamp(pace * 1.8, -4.5, 4.5), 4)}


def recent_environment_total(team_context: dict[str, Any] | None, opp_context: dict[str, Any] | None) -> float | None:
    totals = []
    for context in [team_context or {}, opp_context or {}]:
        recent = context.get("recent_scoring") or {}
        if recent.get("recent_game_count", 0) >= 3 and recent.get("total"):
            totals.append(float(recent["total"]))
    return sum(totals) / len(totals) if totals else None


def matchup_total_environment_effect(team_features: dict[str, float], opp_features: dict[str, float]) -> dict[str, float]:
    own_def = team_features.get("defense_total", 50)
    opp_def = opp_features.get("defense_total", 50)
    own_pressure = team_features.get("offense_pressure", 50)
    opp_pressure = opp_features.get("offense_pressure", 50)
    weak_defense_pace = max(0.0, 52 - own_def) * 0.045 + max(0.0, 52 - opp_def) * 0.045
    weak_rim_pace = max(0.0, 52 - team_features.get("defense_rim", 50)) * 0.025 + max(0.0, 52 - opp_features.get("defense_rim", 50)) * 0.025
    pressure_pace = max(0.0, own_pressure - 58) * 0.025 + max(0.0, opp_pressure - 58) * 0.025
    grind_pace = max(0.0, own_def - 56) * 0.075 + max(0.0, opp_def - 56) * 0.075
    low_pressure_drag = max(0.0, 56 - own_pressure) * 0.025 + max(0.0, 56 - opp_pressure) * 0.025
    raw_pace = weak_defense_pace + weak_rim_pace + pressure_pace - grind_pace - low_pressure_drag

    # Keep this layer as shared total environment; direct offensive-rating edits improved totals
    # but distorted spread calibration in full-sample checks.
    pace = clamp(raw_pace * 1.8, -4.2, 4.4)
    return {"pace": round(pace, 4), "offense": 0.0}


def date_from_iso(value: str | None) -> Any:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value[:10]).date()
    except ValueError:
        return None


def defensive_pressure_effect(team_features: dict[str, float], opp_features: dict[str, float]) -> float:
    activity = max(0.0, opp_features.get("defense_activity", opp_features.get("defensive_events", 50)) - 56)
    integrity = max(0.0, opp_features.get("defense_integrity", 50) - 55)
    ball_security = max(0.0, 58 - team_features.get("passing", 50))
    creation_resistance = max(0.0, 72 - team_features.get("top_creation", team_features.get("creation_burden", 50)))
    elite_creator_relief = max(0.0, team_features.get("top_creation", 50) - 78) * 0.035
    pressure = activity * (0.018 + ball_security * 0.0015 + creation_resistance * 0.001) + integrity * 0.012 - elite_creator_relief
    return clamp(pressure, -1.5, 4.0)


def mean_or_none(values: list[float], digits: int = 4) -> float | None:
    return round(sum(values) / len(values), digits) if values else None


def mean_abs_or_none(values: list[float], digits: int = 4) -> float | None:
    return round(sum(abs(value) for value in values) / len(values), digits) if values else None


def espn_team_id_map(canonical: dict[str, Any]) -> dict[str, dict[str, Any]]:
    teams_by_abbrev = {team["abbrev"]: team for team in canonical["teams"]}
    espn_to_abbrev = {
        "1": "ATL", "2": "BOS", "3": "NOP", "4": "CHI", "5": "CLE", "6": "DAL", "7": "DEN", "8": "DET", "9": "GSW", "10": "HOU",
        "11": "IND", "12": "LAC", "13": "LAL", "14": "MIA", "15": "MIL", "16": "MIN", "17": "BKN", "18": "NYK", "19": "ORL", "20": "PHI",
        "21": "PHX", "22": "POR", "23": "SAC", "24": "SAS", "25": "OKC", "26": "UTA", "27": "WAS", "28": "TOR", "29": "MEM", "30": "CHA",
    }
    return {espn_id: teams_by_abbrev[abbrev] for espn_id, abbrev in espn_to_abbrev.items() if abbrev in teams_by_abbrev}


# Save staff (coaching overhaul 2026-11-18): every head-coach and coordinator rating has its own effect.
STAFF_EFFECT_KEYS = ("shot_quality", "spacing_design", "creator_usage", "coverage_design", "matchup_scheming", "discipline",
                     "rotation_management", "player_relations", "game_management")


def staff_coach_effect(ratings: dict[str, float]) -> dict[str, float]:
    """Per-rating effects (stars, 3 = league average). Offense/defense in points per 100 possessions."""
    def d(key: str) -> float:
        return float(ratings.get(key, 3.0)) - 3.0
    hands_on = (float(ratings.get("hands_on_control", 3.0)) - 3) * 0.3
    return {
        "offense_core": d("shot_quality") * 0.75,            # offensive coordinator: shot quality of the scheme
        "spacing_term": d("spacing_design") * 0.55,          # offensive coordinator: pays off with shooters on the floor
        "creator_term": d("creator_usage") * 0.55,           # offensive coordinator: pays off with a primary creator
        "defense_core": d("coverage_design") * 0.8,          # defensive coordinator: coverage scheme
        "matchup_term": d("matchup_scheming") * 0.5,         # defensive coordinator: hiding/targeting matchups
        "discipline_term": d("discipline") * 0.35,           # defensive coordinator: fewer fouls and breakdowns
        "relations": d("player_relations") * 0.25,           # head coach: player buy-in, both ends
        "game_management": d("game_management") * 0.2,      # head coach: in-game adjustments, both ends
        "playoff": clamp(d("game_management") * 0.8 + d("matchup_scheming") * 0.35, -2.5, 2.5),  # applied in playoff games
        "rotation": d("rotation_management"),                # head coach: minutes decisions (matchup minutes, return ramp)
        "discipline": d("discipline"),
        "tempo": clamp((float(ratings.get("experimentation", 3.0)) - 3) * 0.4 - (float(ratings.get("hands_on_control", 3.0)) - 3) * 0.2, -2, 2),
        "tempo_control": clamp(d("coverage_design") * 0.5 + (float(ratings.get("hands_on_control", 3.0)) - 3) * 0.25, -1.5, 1.5),
        "hands_on": hands_on,
        "staff_model": 1.0,
    }


def coach_effect(coach: CoachRating | None) -> dict[str, float]:
    if coach is None:
        return {"offense": 0.0, "defense": 0.0, "tempo": 0.0, "tempo_control": 0.0, "hands_on": 0.0, "playoff": 0.0}
    ratings = coach.ratings
    if all(key in ratings for key in STAFF_EFFECT_KEYS):
        effect = staff_coach_effect(ratings)
        offense = effect["offense_core"] + effect["spacing_term"] + effect["creator_term"] + effect["relations"] + effect["game_management"]
        defense = effect["defense_core"] + effect["matchup_term"] + effect["discipline_term"] + effect["relations"] + effect["game_management"]
        return {**effect, "offense": clamp(offense, -3.0, 3.0), "defense": clamp(defense, -3.2, 3.2)}
    hands_on = (ratings["hands_on_control"] - 3) * 0.3
    offense = (ratings["offensive_structure"] - 3) * 0.85 + (ratings["matchup_adjustments"] - 3) * 0.45 + hands_on * 0.55
    defense = (ratings["defensive_structure"] - 3) * 0.9 + (ratings["matchup_adjustments"] - 3) * 0.5 + hands_on * 0.55
    tempo = (ratings["experimentation"] - 3) * 0.4 - (ratings["hands_on_control"] - 3) * 0.2
    tempo_control = (ratings["defensive_structure"] - 3) * 0.5 + (ratings["hands_on_control"] - 3) * 0.25
    playoff = (ratings["playoff_preparation"] - 3) * 0.8 + (ratings["matchup_adjustments"] - 3) * 0.35
    return {"offense": clamp(offense, -3.0, 3.0), "defense": clamp(defense, -3.2, 3.2), "tempo": clamp(tempo, -2, 2), "tempo_control": clamp(tempo_control, -1.5, 1.5), "hands_on": hands_on, "playoff": clamp(playoff, -2.5, 2.5)}


def scaled_coach_effect(coach: CoachRating | None, team_features: dict[str, float]) -> dict[str, float]:
    base = coach_effect(coach)
    if base.get("staff_model"):
        # Each coordinator rating pays off when the roster can use it; the scheme cores apply to every roster.
        spacing_fit = clamp((team_features.get("spacing", 50) - 40) / 20.0, 0.25, 1.3)
        creator_fit = clamp((team_features.get("primary_creator", 50) - 45) / 25.0, 0.25, 1.3)
        offense = (base["offense_core"] + base["spacing_term"] * spacing_fit + base["creator_term"] * creator_fit
                   + base["relations"] + base["game_management"])
        defense = base["defense_core"] + base["matchup_term"] + base["discipline_term"] + base["relations"] + base["game_management"]
        return {**base, "offense": round(clamp(offense, -3.0, 3.0), 4), "defense": round(clamp(defense, -3.2, 3.2), 4),
                "offense_fit": round(spacing_fit, 4), "defense_fit": 1.0, "creator_fit": round(creator_fit, 4)}
    offense_fit = clamp(
        0.5
        + max(-10.0, team_features.get("offense_balance", 50) - 50) * 0.018
        + max(-10.0, team_features.get("primary_creator", 50) - 65) * 0.012
        + max(0.0, team_features.get("spacing", 50) - 55) * 0.008,
        0.35,
        1.0,
    )
    defense_fit = clamp(
        0.5
        + max(-10.0, team_features.get("defense_total", 50) - 50) * 0.018
        + max(-10.0, team_features.get("defensive_anchor", 50) - 62) * 0.01
        + max(0.0, team_features.get("defensive_events", 50) - 55) * 0.006,
        0.35,
        1.0,
    )
    return {
        **base,
        "offense": round(base["offense"] * offense_fit, 4),
        "defense": round(base["defense"] * defense_fit, 4),
        "tempo_control": round(base["tempo_control"] * defense_fit, 4),
        "offense_fit": round(offense_fit, 4),
        "defense_fit": round(defense_fit, 4),
    }


def primary_creator_score(features: dict[str, float]) -> float:
    return (
        features.get("usage", 50) * 0.62
        + features.get("impact", 50) * 0.23
        + features.get("passing", 50) * 0.1
        + features.get("rim_pressure", 50) * 0.05
    )


def player_star_power_score(features: dict[str, float]) -> float:
    return (
        features.get("impact", 50) * 0.5
        + features.get("usage", 50) * 0.35
        + features.get("playoff_translation", 50) * 0.15
    )


def defensive_anchor_score(features: dict[str, float]) -> float:
    return (
        features.get("rim_deterrence", 50) * 0.45
        + features.get("defensive_events", 50) * 0.3
        + features.get("impact", 50) * 0.15
        + clamp(100 - features.get("defensive_weak_link", 50), 1, 99) * 0.1
    )


def lineup_quality_effect(team_features: dict[str, float], opp_features: dict[str, float]) -> float:
    own_quality = blend([team_features.get("impact", 50), team_features.get("star_power", 50), team_features.get("primary_creator", 50), team_features.get("offense_creation", 50), team_features.get("offense_balance", 50)])
    opp_quality = blend([opp_features.get("impact", 50), opp_features.get("star_power", 50), opp_features.get("defense_total", 50), opp_features.get("defensive_anchor", 50)])
    return clamp((own_quality - opp_quality) * LINEUP_QUALITY_MARGIN_FACTOR, -LINEUP_QUALITY_EFFECT_CAP, LINEUP_QUALITY_EFFECT_CAP)


def unsupported_creation_effect(team_features: dict[str, float]) -> float:
    creation = blend([team_features.get("top_creation", team_features.get("creation_burden", 50)), team_features.get("primary_creator", team_features.get("creation_burden", 50))])
    if creation < 72:
        return 0.0
    support = blend([team_features.get("impact", 50), team_features.get("spacing", 50), team_features.get("passing", 50), team_features.get("offense_balance", 50)])
    penalty = max(0.0, creation - 72) * max(0.0, 58 - support) * 0.03
    bonus = max(0.0, support - 62) * max(0.0, creation - 74) * 0.006
    return clamp(bonus - penalty, -3.4, 1.2)


def creator_advantage(team_features: dict[str, float], opp_features: dict[str, float]) -> float:
    top_creation = blend([team_features.get("top_creation", team_features.get("creation_burden", 50)), team_features.get("primary_creator", team_features.get("creation_burden", 50))])
    star_power = team_features.get("star_power", team_features.get("impact", 50))
    pressure_release = max(0.0, team_features.get("passing", 50) - 55) * 0.025
    creation = max(0.0, top_creation - 70) ** 1.08 * 0.09
    star = max(0.0, star_power - 60) ** 1.12 * 0.08
    defensive_pressure = max(0.0, opp_features.get("defensive_events", 50) - 62) * 0.035
    return clamp(creation + star + pressure_release - defensive_pressure, -3.5, 5.0)


def spacing_creation_interaction(team_features: dict[str, float]) -> float:
    spacing = team_features.get("spacing", 50)
    top_creation = team_features.get("top_creation", team_features.get("creation_burden", 50))
    if spacing < 48 and top_creation > 75:
        return clamp((spacing - 48) * 0.07, -2.5, 0)
    if spacing > 60 and top_creation > 72:
        return clamp((spacing - 60) * 0.14 + (top_creation - 72) * 0.045, 0, 4.2)
    return 0.0


def opponent_targeting_penalty(team_features: dict[str, float], opp_features: dict[str, float], opp_coach_mod: dict[str, float]) -> float:
    weak_link = max(0.0, opp_features.get("defensive_weak_link", 50) - 58)
    creation = max(0.0, team_features.get("top_creation", team_features.get("creation_burden", 50)) - 68)
    coach_activation = 1 + max(0.0, opp_coach_mod.get("defense", 0)) * 0.04
    return clamp(weak_link * creation * 0.0025 / coach_activation, 0, 2.5)


def team_shot_diet(team_features: dict[str, float], opp_features: dict[str, float], coach: CoachRating | None) -> dict[str, float]:
    coach_mod = coach_effect(coach)
    rim_suppression = max(0.0, opp_features["rim_deterrence"] - 60) * 0.0028
    spacing_boost = max(0.0, team_features["spacing"] - 58) * 0.0025
    rim = clamp(0.335 + (team_features["rim_pressure"] - 50) * 0.002 - rim_suppression, 0.18, 0.48)
    pull_up_three = clamp(0.095 + (team_features["creation_burden"] - 55) * 0.0014 + spacing_boost * 0.5, 0.04, 0.2)
    corner_three = clamp(0.105 + spacing_boost + coach_mod["hands_on"] * 0.008, 0.04, 0.21)
    above_break_three = clamp(0.205 + spacing_boost * 0.7, 0.12, 0.34)
    free_throw = clamp(0.165 + (team_features["rim_pressure"] - 50) * 0.0012, 0.08, 0.26)
    midrange = max(0.04, 1.0 - (rim + pull_up_three + corner_three + above_break_three + free_throw))
    # The matchup reads only the zone grids, so the display parts (pockets, chart) are not built (MONTH-SPEED-2).
    spatial = spatial_matchup_adjustment(
        spatial_zones_from_features(team_features),
        spatial_zones_from_features(opp_features),
    )
    category_delta = spatial["category_delta"]
    rim = clamp(rim + category_delta.get("rim", 0.0), 0.18, 0.48)
    midrange = clamp(midrange + category_delta.get("midrange", 0.0), 0.04, 0.35)
    corner_three = clamp(corner_three + category_delta.get("corner_three", 0.0), 0.04, 0.21)
    above_break_three = clamp(above_break_three + category_delta.get("above_break_three", 0.0), 0.12, 0.34)
    total = rim + pull_up_three + corner_three + above_break_three + free_throw + midrange
    diet = {
        "rim": rim / total,
        "midrange": midrange / total,
        "corner_three": corner_three / total,
        "above_break_three": above_break_three / total,
        "pull_up_three": pull_up_three / total,
        "free_throw": free_throw / total,
    }
    shot_quality_delta = (
        (diet["rim"] - 0.32) * 9
        + ((diet["corner_three"] + diet["above_break_three"] + diet["pull_up_three"]) - 0.38) * 7
        + max(0.0, opp_features["defensive_weak_link"] - 55) * 0.025
        - max(0.0, opp_features["rim_deterrence"] - 65) * 0.035
        - max(0.0, opp_features["defensive_events"] - 62) * 0.02
        + float(spatial["shot_quality_delta"])
    )
    diet["shot_quality_delta"] = clamp(shot_quality_delta, -4.5, 4.5)
    return diet


def blend(values: list[float]) -> float:
    return sum(values) / len(values) if values else 50.0


def weighted_average(values: list[float], weights: list[float]) -> float:
    total = sum(weights)
    return sum(value * weight for value, weight in zip(values, weights, strict=False)) / total if total else 50.0


def weighted_top_average(values: list[float], weights: list[float], top_n: int = 3) -> float:
    pairs = sorted(zip(values, weights, strict=False), key=lambda item: item[0], reverse=True)[:top_n]
    total = sum(weight for _, weight in pairs)
    return sum(value * weight for value, weight in pairs) / total if total else 50.0


def nonlinear_high(value: float, threshold: float) -> float:
    bonus = max(0.0, value - threshold) ** 1.18
    return clamp(value + bonus * 0.18, 1, 99)


def nonlinear_low(value: float, threshold: float) -> float:
    gap = max(0.0, threshold - value) ** 1.15
    return clamp(50 + gap * 0.55, 1, 99)


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def print_json(value: Any) -> None:
    print(json.dumps(to_plain(value), indent=2, sort_keys=True))
