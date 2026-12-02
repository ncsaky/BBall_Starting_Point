"""Player value from the engine's hidden ratings, fitted to real impact (new-ratings mode).

The legacy overall/offense/defense summary is a hand-weighted skill average: no rebounding, defense 60%
perimeter mobility. Honest input-derived ratings exposed that it ranks big men far too low (Gobert ~250th).
This module predicts offensive and defensive impact per 100 possessions from the same 15 hidden ratings plus
body measures and grouped inputs. The fit (scripts/fit_impact_value.py) targets Basketball Index multi-year
O-/D-LEBRON blended with the analysts' consensus order where analysts rank a player (analysts 60%, impact 40%;
2026-11-19 value refit). It then maps each
prediction onto the EXISTING summary scale by league rank. Who ranks where comes from the fit; the spread of
values is unchanged, so every AI cutoff written for the old scale keeps working. Ratings themselves are not
changed (ratings-first rule); only how the engine values them.
"""
from __future__ import annotations

import bisect
import json
from pathlib import Path
from typing import Any, Mapping

from .trait_adapter import LEGACY_TRAITS

FIT_FILE = "data/canonical/impact_value_fit.json"
# The analysts' pull (RATINGS-PLAYTEST-1202, user 2026-12-02: "pull both of those teams towards the analysts ... their
# players individually"). The fit aims at a target led by the analysts' order but can reach it only through the skill
# inputs; for each analyst-ranked player the remaining gap at his 2025-26 inputs (offense, defense) is stored by
# scripts/fit_analyst_anchor.py and added to his value: in full in 2026-27, half as much each later season as the
# evidence ages, while his skills move his value the normal way. Made-up players and draftees have none.
# NBA_GM_ANALYST_ANCHOR=0 switches it off (research and before/after scorecards).
ANCHOR_FILE = "data/canonical/analyst_anchor.json"
ANCHOR_FIRST_SEASON = 2026
ANCHOR_HALF_LIFE_SEASONS = 1.0
NO_ANCHOR = (0.0, 0.0)
PROFILE_PREDICTORS = ("three_per36", "three_pct", "two_pct", "ft_pct")
# Grouped technique grades and involvement from the 94 inputs: the 15 hidden ratings saturate for star guards
# (several sit at the 96th-100th percentile), so the inputs' finer detail is what separates them.
INPUT_GROUPS = {
    "in_shooting": [f"S{n:02d}" for n in range(1, 10)],
    "in_finishing": [f"S{n:02d}" for n in range(10, 16)],
    "in_creation": [f"S{n:02d}" for n in (16, 17, 18, 19, 20, 24)],
    "in_post": ["S21", "S22", "S23"],
    "in_offball": [f"S{n:02d}" for n in range(25, 29)],
    "in_rebounding": [f"S{n:02d}" for n in range(29, 33)],
    # Defense in three groups (2026-11-19 value refit). One average of all 14 defensive skills hid specialists: an elite
    # rim protector who is ordinary at screen navigation and steals (Wembanyama, Holmgren, Gobert, Mobley) averaged out
    # near a solid all-round wing. Grouped by the approved model's defensive capabilities:
    "in_def_interior": ["S36", "S37", "S45"],                  # interior positioning, contest technique, foul control
    "in_def_perimeter": ["S33", "S34", "S35", "S42"],          # containment, contact leverage, screen navigation, on-ball steals
    "in_def_help": ["S38", "S39", "S40", "S41", "S43", "S44", "S46"],   # rotations, off-ball position, closeouts,
                                                               # anticipation, interceptions, attention, communication
    "in_pass_reading": [f"F{n:02d}.recognition" for n in range(1, 10)],
}
DEFENSE_GROUPS = ("in_def_interior", "in_def_perimeter", "in_def_help")
# Elite rim protection is worth more than a straight line gives it: the best rim protectors change which shots opponents
# take at all. Two convex terms, each zero at or below the league middle (interior grade 50, rim deterrence 50) and
# rising with the square of the distance above it, so a better defender never loses value and nothing is capped.
# Out-of-fold defensive fit 0.885 -> 0.901 with them (scripts/fit_impact_value.py); without them Wembanyama's defense
# was predicted about +2.7 against a real +4.2 per 100 possessions.
ELITE_DEFENSE = {"interior_elite": ("in_def_interior", 50.0, 10.0), "rim_elite": ("rim_deterrence", 50.0, 50.0)}
BODY_PREDICTORS = ("height_inches", "weight_lbs", "wingspan_inches")   # fixed body measures (sign-free in the fit)
# Involvement pays off in proportion to the skill and efficiency behind it. A purely additive fit gave every heavy-usage
# player the same credit for usage, so it under-predicted the stars' offense (Brunson O-LEBRON +4.97 predicted +3.14,
# Gilgeous-Alexander +6.06 -> +4.98) and over-credited heavy-usage scorers whose real impact is modest. Each term is
# involvement (T08 share) times the skill's distance from a fixed centre, so with non-negative weights a better skill
# never lowers value, while more involvement with below-average skill can (2026-11-18 ratings audit).
INTERACTIONS = {"in_shooting": (50.0, 10.0), "in_creation": (50.0, 10.0), "in_finishing": (50.0, 10.0), "two_pct": (0.52, 0.04)}
# Offensive rebounding on its real production scale (offensive rebounds per 75 implied by the offensive_rebounding
# rating's league rank; knots fitted by scripts/fit_offensive_rebounding.py). On the rating's own rank scale the top
# crashers (5-8 per 75) sit a few points above good-not-elite rebounders (3 per 75), so a linear fit could not credit
# what the extra possessions are worth: energy bigs (Diabate, Queta, Kornet) were predicted well below their own
# O-LEBRON (2026-11-18 energy-bigs task). Offensive rebounding is offense only: the fit holds the defensive weight of
# both the rating and its production scale at zero (the rating is mostly how often a player crashes, which is not a
# defensive skill; left free, it picked up defensive weight as a stand-in for "plays center").
ORB_SCALE_FILE = "data/canonical/offensive_rebound_scale.json"
OFFENSE_ONLY = ("offensive_rebounding", "orb_per75")
# The defensive groups and the elite rim-protection terms count for defense only (left free, the interior group picked
# up offensive weight as a stand-in for "plays center"), so the card's OFF and DEF stay separate layers.
DEFENSE_ONLY = (*DEFENSE_GROUPS, *ELITE_DEFENSE)
PREDICTORS = [*LEGACY_TRAITS, *BODY_PREDICTORS, *PROFILE_PREDICTORS, *INPUT_GROUPS, "in_involvement",
              *(f"involvement_x_{name}" for name in INTERACTIONS), "orb_per75", *ELITE_DEFENSE]
TABLE_KEY = "_impact_value_tables"
_FIT_CACHE: dict[str, Any] = {}
_DEFAULT_ROOT: Path | None = None
_ORB_KNOTS: list[list[float]] | None = None


def orb_per75(rating: float) -> float:
    """Offensive rebounds per 75 implied by the offensive_rebounding rating (piecewise linear between the fitted knots;
    beyond the ends the end segments continue, so the top keeps separating and nothing is clipped)."""
    global _ORB_KNOTS
    if _ORB_KNOTS is None:
        path = Path(__file__).resolve().parents[2] / ORB_SCALE_FILE
        # The knots ship with the repo; a straight line through the league's typical range keeps a stripped checkout
        # working (rating 0 -> 0.3 per 75, rating 100 -> 6.5 per 75).
        _ORB_KNOTS = json.loads(path.read_text())["knots"] if path.exists() else [[0.0, 0.3], [100.0, 6.5]]
    knots = _ORB_KNOTS
    if rating <= knots[0][0]:
        (x0, y0), (x1, y1) = knots[0], knots[1]
    elif rating >= knots[-1][0]:
        (x0, y0), (x1, y1) = knots[-2], knots[-1]
    else:
        i = bisect.bisect_left([k[0] for k in knots], rating)
        (x0, y0), (x1, y1) = knots[i - 1], knots[i]
    return y0 + (y1 - y0) * (rating - x0) / (x1 - x0)


_PROFILE_DEFAULTS = {"three_per36": 3.0, "three_pct": 0.34, "two_pct": 0.52, "ft_pct": 0.76}


# input_features is read for every player in every game, valuation and summary. The records handed out by
# ratings_model are shared, read-only objects, so the features are kept per record object (by identity, holding a
# reference so the id stays unique; bounded, oldest first). A copy is returned, so callers can never edit the cache.
_FEATURE_CACHE: dict[int, tuple[Mapping[str, Any], tuple[float, ...]]] = {}
_FEATURE_CACHE_LIMIT = 4096


def input_features(inputs: Mapping[str, Any] | None) -> list[float]:
    """Mean technique grade per group plus involvement (T08); league-typical values when inputs are missing."""
    if inputs is None:
        return _input_features(inputs)
    cached = _FEATURE_CACHE.get(id(inputs))
    if cached is None or cached[0] is not inputs:
        cached = (inputs, tuple(_input_features(inputs)))
        if len(_FEATURE_CACHE) >= _FEATURE_CACHE_LIMIT:
            _FEATURE_CACHE.pop(next(iter(_FEATURE_CACHE)))
        _FEATURE_CACHE[id(inputs)] = cached
    return list(cached[1])


def _input_features(inputs: Mapping[str, Any] | None) -> list[float]:
    out = []
    for ids in INPUT_GROUPS.values():
        grades = [float(inputs[i]["value"]["grade"]) for i in ids
                  if inputs and isinstance((inputs.get(i) or {}).get("value"), dict) and "grade" in inputs[i]["value"]]
        out.append(sum(grades) / len(grades) if grades else 50.0)
    try:
        out.append(float(inputs["T08"]["value"]["probability"]))
    except (KeyError, TypeError, ValueError):
        out.append(0.45)
    return out


def predictor_row(traits: Mapping[str, float], player: Mapping[str, Any],
                  profile: Mapping[str, float] | None = None, inputs: Mapping[str, Any] | None = None) -> list[float]:
    """Hidden ratings, height, the engine's shooting profile (observed make rates and three-point volume,
    adjusted by development) and grouped input grades - the same player the game sim plays with."""
    row = [float(traits.get(trait, 50.0)) for trait in LEGACY_TRAITS]
    height = float(player.get("height_inches") or 78.0)
    row.append(height)
    row.append(float(player.get("weight_lbs") or (215.0 + (height - 78.0) * 7.0)))
    row.append(float(player.get("wingspan_inches") or (height + 3.0)))
    profile = profile or {}
    row.extend(float(profile.get(key, default)) for key, default in _PROFILE_DEFAULTS.items())
    row.extend(input_features(inputs))
    named = dict(zip(PREDICTORS, row))
    involvement = named["in_involvement"]
    row.extend(involvement * (named[name] - centre) / scale for name, (centre, scale) in INTERACTIONS.items())
    row.append(orb_per75(named["offensive_rebounding"]))
    row.extend(max(0.0, named[name] - centre) ** 2 / scale for name, centre, scale in ELITE_DEFENSE.values())
    return row


def load_fit(root: Path | None = None) -> dict[str, Any] | None:
    if root is None:
        global _DEFAULT_ROOT
        if _DEFAULT_ROOT is None:
            _DEFAULT_ROOT = Path(__file__).resolve().parents[2]
        root = _DEFAULT_ROOT
    key = str(Path(root) / FIT_FILE)
    if key not in _FIT_CACHE:
        path = Path(key)
        _FIT_CACHE[key] = json.loads(path.read_text()) if path.exists() else None
    return _FIT_CACHE[key]


_ANCHORS: dict[Any, Any] = {}


def anchor_table(root: Path | None = None) -> dict[str, tuple[float, float]]:
    """Player id -> (offense, defense) analysts' pull; empty when switched off or the file is missing."""
    import os
    if os.environ.get("NBA_GM_ANALYST_ANCHOR", "1") == "0":
        return {}
    if root is None:
        # SPEED-1202: resolving the package folder and the file path took most of each call (about 25,000 calls a
        # month); the default table is kept once found.
        default = _ANCHORS.get(None)
        if default is not None:
            return default
        global _DEFAULT_ROOT
        if _DEFAULT_ROOT is None:
            _DEFAULT_ROOT = Path(__file__).resolve().parents[2]
    path = Path(root if root is not None else _DEFAULT_ROOT) / ANCHOR_FILE
    key = str(path)
    if key not in _ANCHORS:
        rows = (json.loads(path.read_text()).get("players") or {}) if path.exists() else {}
        _ANCHORS[key] = {pid: (float(e.get("offense", 0.0)), float(e.get("defense", 0.0))) for pid, e in rows.items()}
    if root is None:
        _ANCHORS[None] = _ANCHORS[key]
    return _ANCHORS[key]


def _season_start(canonical: Mapping[str, Any] | None) -> int:
    meta = (canonical or {}).get("meta") or {}
    label = str(meta.get("active_season") or meta.get("season") or "")
    try:
        return int(label[:4])
    except ValueError:
        return ANCHOR_FIRST_SEASON


def anchor_for(canonical: Mapping[str, Any] | None, player: Mapping[str, Any]) -> tuple[float, float]:
    """This player's analysts' pull (offense, defense) in the canonical's season: full in 2026-27 (and the 2025-26
    replays the evidence comes from), halved each season after."""
    pull = anchor_table().get(str(player.get("id") or ""))
    if pull is None:
        return NO_ANCHOR
    factor = 0.5 ** (max(0, _season_start(canonical) - ANCHOR_FIRST_SEASON) / ANCHOR_HALF_LIFE_SEASONS)
    return (pull[0] * factor, pull[1] * factor)


def predict(fit: Mapping[str, Any], traits: Mapping[str, float], player: Mapping[str, Any],
            profile: Mapping[str, float] | None = None, inputs: Mapping[str, Any] | None = None,
            anchor: tuple[float, float] = NO_ANCHOR) -> dict[str, float]:
    """Fitted offense / defense / overall impact; ``anchor`` is the player's analysts' pull (anchor_for)."""
    row = predictor_row(traits, player, profile, inputs)
    out = {}
    for side, pull in zip(("offense", "defense"), anchor):
        c = fit["coefficients"][side]
        out[side] = c["intercept"] + sum(w * (v - m) / s for w, v, m, s in zip(c["weights"], row, c["mean"], c["sd"])) + pull
    out["overall"] = out["offense"] + out["defense"]
    return out


def _pct(sorted_values: list[float], x: float) -> float:
    n = len(sorted_values)
    lo, hi = bisect.bisect_left(sorted_values, x), bisect.bisect_right(sorted_values, x)
    return ((lo + hi) / 2 + 0.5) / (n + 1)


def _value_at(sorted_values: list[float], u: float) -> float:
    n = len(sorted_values)
    pos = min(max(u * (n + 1) - 1.0, 0.0), n - 1.0)
    lo = int(pos)
    hi = min(lo + 1, n - 1)
    return sorted_values[lo] + (sorted_values[hi] - sorted_values[lo]) * (pos - lo)


SUMMARY_STEP = 0.1   # the summary scale is stored rounded to one decimal


def unround(values: list[float], step: float = SUMMARY_STEP) -> list[float]:
    """Spread each run of identical values evenly inside its rounding interval (value +- step/2, exclusive).

    The summary scale's league table holds values rounded to 0.1, so several players share e.g. 74.2. Mapped through
    such a table, every prediction between those players' predictions lands on exactly 74.2: a flat stretch where
    real differences in value disappear and developed players bunch on one number (RATING-CEILING, 2026-11-21).
    Spreading the run inside 74.15-74.25 keeps every baseline player's value the same after rounding to 0.1 and
    makes the map strictly increasing."""
    out = sorted(float(v) for v in values)
    i = 0
    while i < len(out):
        j = i
        while j + 1 < len(out) and out[j + 1] == out[i]:
            j += 1
        k = j - i + 1
        if k > 1:
            base = out[i]
            for m in range(k):
                out[i + m] = base - step / 2 + (m + 0.5) * step / k
        i = j + 1
    return out


# Keys whose map from fitted impact to the AI's summary scale is smoothed, and over how many players either side.
SMOOTHED_KEYS = frozenset({"overall", "offense", "defense"})
SMOOTH_SPAN = 8


def smooth_pairs(source: list[float], target: list[float], span: int = SMOOTH_SPAN) -> tuple[list[float], list[float]]:
    """A rank map with its steps evened out: each point becomes the average of the ``span`` players either side of it
    (fewer near the ends, so the best and worst opening-day players stay exactly where they were).

    Matched rank for rank, the summary scale followed every accident of the opening-day league. Two players 0.02
    apart in fitted defense sat 2.4 points apart on the AI's scale (88.9 and 91.3), while a whole 0.4 of fitted overall
    (4.0 to 4.4, about 1.2 points on screen) was worth 0.2: so a player crossed a gap in one summer and then sat on one
    number for years (TEN-SEASON-2 finding 2, RATING-STEPS 2026-11-30). Averages of sorted lists stay sorted, so the
    map still only goes up; the league's spread on the scale is the same to within a few tenths."""
    n = len(source)
    if n < 3 or len(target) != n or span <= 0:
        return list(source), list(target)
    xs: list[float] = []
    ys: list[float] = []
    for i in range(n):
        k = min(span, i, n - 1 - i)
        width = 2 * k + 1
        xs.append(sum(source[i - k:i + k + 1]) / width)
        ys.append(sum(target[i - k:i + k + 1]) / width)
    return xs, ys


def build_tables(predictions: Mapping[str, Mapping[str, float]], scale_values: Mapping[str, list[float]]) -> dict[str, Any]:
    """Source (predicted impact) and target (existing scale) distributions per key, fixed at the baseline. The AI's
    summary keys are smoothed (smooth_pairs); the game sim's own impact scale keeps the exact rank match."""
    tables = {}
    for key, target in scale_values.items():
        side = "overall" if key in ("overall", "on_court", "sim_impact") else key
        source = sorted(p[side] for p in predictions.values())
        target = sorted(target)
        if key in SMOOTHED_KEYS:
            source, target = smooth_pairs(source, target)
        tables[key] = {"side": side, "source": source, "target": target}
    return tables


def mapped(tables: Mapping[str, Any], prediction: Mapping[str, float], key: str) -> float:
    """A prediction placed on the existing scale by its league rank.

    Continuous, with no hard ends (RATING-CEILING, 2026-11-21), and with its steps evened out (smooth_pairs,
    2026-11-30): a prediction between two table points is interpolated between their values (it used to snap to
    the midpoint of the pair, so developed players bunched onto a few exact numbers); past the best (worst) baseline
    player the line through the last EXTENSION_SPAN players continues (it used to stop at the best player's value, so
    nobody could ever be valued above the league's opening-day best). Same map as impact_from_summary inverts."""
    table = tables[key]
    source, target = table["source"], table["target"]
    if len(source) >= 2 and len(source) == len(target):
        return _carry(source, target, prediction[table["side"]])
    return _value_at(target, _pct(source, prediction[table["side"]]))


def _profile(canonical: Mapping[str, Any], player: Mapping[str, Any], traits: Mapping[str, float]) -> Mapping[str, float]:
    from .offense import enabled as offense_enabled, offensive_profile
    return offensive_profile(canonical, player, traits) if offense_enabled(canonical) else {}


def _inputs(canonical: Mapping[str, Any], player: Mapping[str, Any]) -> Mapping[str, Any] | None:
    from .ratings_model import effective_inputs
    return effective_inputs(canonical, player["id"])


_TABLE_CACHE: dict[tuple, dict[str, Any]] = {}
_BUILDING = False


def _model(canonical: Mapping[str, Any]) -> Mapping[str, Any] | None:
    from .ratings_model import MODEL_KEY, INPUTS_V1
    model = canonical.get(MODEL_KEY)
    return model if isinstance(model, Mapping) and model.get("mode") == INPUTS_V1 else None


def _tables_version(fit: Mapping[str, Any]) -> str:
    """The summary tables depend on the fit and on whether the analysts' pull is on."""
    return f"{fit.get('version')}|anchor:{len(anchor_table())}"


def tables_built(fitted_key: tuple, root: Path | None = None) -> bool:
    """Whether the summary tables for this ratings fit exist yet (they are filled by the first league that asks)."""
    fit = load_fit(root)
    return fit is None or (tuple(fitted_key), _tables_version(fit)) in _TABLE_CACHE


def install_summary_tables(canonical: dict[str, Any], root: Path | None = None) -> None:
    """Rank tables for the summary (overall / offense / defense), fixed at the league baseline (cached).

    Called by ratings_model.install_inputs_model after the baseline traits are derived. The target scale is
    the existing legacy summary formula's league distribution, so thresholds written for it stay valid."""
    global _BUILDING
    model = _model(canonical)
    fit = load_fit(root)
    if model is None or fit is None:
        return
    key = (tuple(model.get("fitted_key") or ()), _tables_version(fit))
    if key not in _TABLE_CACHE:
        from .save import _uncached_player_attribute_summary, trait_values_by_player
        traits = trait_values_by_player(canonical)
        players = [p for p in canonical.get("players", []) if p.get("id") in traits]
        _BUILDING = True
        try:
            summaries = {p["id"]: _uncached_player_attribute_summary(canonical, p["id"]) for p in players}
        finally:
            _BUILDING = False
        predictions = {p["id"]: predict(fit, traits[p["id"]], p, _profile(canonical, p, traits[p["id"]]), _inputs(canonical, p),
                                        anchor_for(canonical, p))
                       for p in players}
        scales = {k: unround([s[k] for s in summaries.values() if k in s]) for k in ("overall", "offense", "defense")}
        # The game sim's own player impact feature (sim.player_impact_score), same baseline players: its league
        # distribution is the target scale for sim_impact, so team-strength calibrations keep their meaning.
        from .sim import player_impact_score
        from .talent import enabled as talent_enabled
        role_aware = talent_enabled(canonical)
        scales["sim_impact"] = [player_impact_score(lambda k, t=traits[p["id"]]: float(t.get(k, 50.0)), p.get("position"),
                                                    role_aware=role_aware) for p in players]
        _TABLE_CACHE[key] = build_tables(predictions, {k: v for k, v in scales.items() if v})
    model["impact_tables_key"] = list(key[0]) + [key[1]]
    canonical.pop("_trait_values_by_player", None)
    canonical.pop("_need_feature_cache", None)   # SPEED-1202 (transactions._need_features)


def summary_override(canonical: Mapping[str, Any], player: Mapping[str, Any], traits: Mapping[str, float],
                     profile: Mapping[str, float] | None = None) -> dict[str, float] | None:
    """Overall / offense / defense on the existing scale from fitted impact, in new-ratings mode only."""
    if _BUILDING:
        return None
    model = _model(canonical)
    if model is None or not model.get("impact_tables_key") or not traits:
        return None
    key_list = model["impact_tables_key"]
    tables = _TABLE_CACHE.get((tuple(key_list[:-1]), key_list[-1]))
    fit = load_fit()
    if tables is None or fit is None:
        return None
    prediction = predict(fit, traits, player, profile if profile is not None else _profile(canonical, player, traits),
                         _inputs(canonical, player), anchor_for(canonical, player))
    return {key: round(mapped(tables, prediction, key), 1) for key in tables}


def sim_impact(canonical: Mapping[str, Any], player: Mapping[str, Any], traits: Mapping[str, float],
               profile: Mapping[str, float] | None = None) -> float | None:
    """The game sim's player impact in new-ratings mode: fitted real impact placed on the sim's impact scale by rank.

    The hand-weighted impact blend (sim.player_impact_score) averages nine skills, rim deterrence among them. While the
    rim rating mixed in general defensive grades, it also carried perimeter and help defense; once rim deterrence was
    fitted to real rim evidence (2026-11-18), elite non-rim defenders (Anunoby, Draymond Green, Adebayo) lost sim
    impact and team strength followed. The fitted value (offense + defense, Basketball Index multi-year LEBRON blended with the analysts, the same
    model the card shows) reads every defensive input directly. Same league distribution as the blend; only the order
    comes from the fit. None outside new-ratings mode.
    """
    if _BUILDING:
        return None
    model = _model(canonical)
    if model is None or not model.get("impact_tables_key") or not traits:
        return None
    key_list = model["impact_tables_key"]
    tables = _TABLE_CACHE.get((tuple(key_list[:-1]), key_list[-1]))
    fit = load_fit()
    if not tables or "sim_impact" not in tables or fit is None:
        return None
    prediction = predict(fit, traits, player, profile if profile is not None else _profile(canonical, player, traits),
                         _inputs(canonical, player), anchor_for(canonical, player))
    return mapped(tables, prediction, "sim_impact")


_PREDICTIONS: dict[bytes, dict[str, float]] = {}
_PREDICTIONS_LIMIT = 20_000


def _remembered_prediction(canonical: Mapping[str, Any], fit: Mapping[str, Any], player: Mapping[str, Any],
                           traits: Mapping[str, float]) -> dict[str, float]:
    """predict(...) for one player, remembered by every input it reads (SPEED-1202): the hidden ratings, the body
    fields predictor_row and the offensive profile read, the frozen shooting record, the season (the analysts' pull),
    the model switches and the player's inputs (base key, development, generated key). Every trade-market build
    re-predicted all ~700 players although almost none had changed."""
    from .ratings_model import MODEL_KEY
    import pickle
    meta = canonical.get("meta") or {}
    model = canonical.get(MODEL_KEY) or {}
    pid = player.get("id")
    try:
        key = pickle.dumps((
            "impact_prediction_v1", fit.get("version"), pid, dict(traits),
            tuple(player.get(field) for field in ("position", "height_inches", "weight_lbs", "wingspan_inches")),
            meta.get("offense_model_version"), (meta.get("offensive_profiles") or {}).get(pid),
            meta.get("active_season") or meta.get("season"),
            tuple(model.get(field) for field in ("mode", "inputs_key", "fitted_key")),
            (model.get("input_deltas") or {}).get(pid), (model.get("generated") or {}).get(pid),
        ), protocol=pickle.HIGHEST_PROTOCOL)
    except (pickle.PicklingError, TypeError, AttributeError):
        key = None
    cached = _PREDICTIONS.get(key) if key is not None else None
    if cached is not None:
        return cached
    prediction = predict(fit, traits, player, _profile(canonical, player, traits), _inputs(canonical, player),
                         anchor_for(canonical, player))
    if key is not None:
        if len(_PREDICTIONS) >= _PREDICTIONS_LIMIT:
            _PREDICTIONS.pop(next(iter(_PREDICTIONS)))
        _PREDICTIONS[key] = prediction
    return prediction


def remap_on_court(canonical: Mapping[str, Any], players: list[Mapping[str, Any]], traits_by_id: Mapping[str, Mapping[str, float]],
                   legacy_on_court: Mapping[str, float]) -> dict[str, float]:
    """Trade-market on-court values re-ordered by fitted impact on the market's own current scale."""
    fit = load_fit()
    if _model(canonical) is None or fit is None or len(legacy_on_court) < 30:
        return dict(legacy_on_court)
    predictions = {p["id"]: _remembered_prediction(canonical, fit, p, traits_by_id.get(p["id"], {}))
                   for p in players if p["id"] in legacy_on_court}
    tables = build_tables(predictions, {"on_court": list(legacy_on_court.values())})
    return {pid: round(mapped(tables, prediction, "on_court"), 4) for pid, prediction in predictions.items()}


# ---------------------------------------------------------------------------------------------------------------------
# Display scale for OVR / OFF / DEF (OVERALL-SCALE, user decision 2026-11-21). Display only: the AI keeps reading the
# rank-mapped summary above; these numbers never feed a decision.
#
# Each rating is a straight line in the engine's own value (fitted impact, points per 100 possessions in Basketball
# Index LEBRON units), so a gap of N rating points is the same value gap anywhere on the scale, and nothing is capped.
# Anchors were chosen from the real 2026-27 league (docs/agents/tasks/overall-scale.md):
#   overall: 0.0 -> 71.5 and +6.17 -> 90 (between the analysts' clear top five and the next player): 3 rating points
#            per point of net impact. Rotation players sit in the 70s and 80s, the end of the bench in the high 60s.
#   offense: 3 points per point of offensive impact, 0.0 -> 75 (90 at +5.0).
#   defense: 6 points per point of defensive impact, 0.0 -> 72 (90 at +3.0). Real defensive impact varies about half as
#            much between players as offensive impact, so its line is twice as steep to keep elite defenders as visible.
# Because overall impact = offensive + defensive impact, OVR = OFF + DEF / 2 - 39.5 exactly (before rounding).
DISPLAY_LINES = {"overall": (71.5, 3.0), "offense": (75.0, 3.0), "defense": (72.0, 6.0)}
DISPLAY_KEYS = tuple(DISPLAY_LINES)


def display_rating(key: str, impact: float) -> float:
    """One display number from the engine's fitted impact: a + b * impact (no clipping, no compression)."""
    intercept, slope = DISPLAY_LINES[key]
    return intercept + slope * float(impact)


def impact_for_display(key: str, rating: float) -> float:
    """Inverse of display_rating."""
    intercept, slope = DISPLAY_LINES[key]
    return (float(rating) - intercept) / slope


def installed_tables(canonical: Mapping[str, Any] | None) -> dict[str, Any] | None:
    """The league rank tables behind the AI's summary scale, or None outside new-ratings mode."""
    model = _model(canonical) if isinstance(canonical, Mapping) else None
    if model is None or not model.get("impact_tables_key"):
        return None
    key_list = model["impact_tables_key"]
    return _TABLE_CACHE.get((tuple(key_list[:-1]), key_list[-1]))


def player_impact(canonical: Mapping[str, Any], player: Mapping[str, Any], traits: Mapping[str, float] | None = None,
                  profile: Mapping[str, float] | None = None) -> dict[str, float] | None:
    """The engine's fitted impact (overall / offense / defense) for one player, or None outside new-ratings mode.

    `traits` defaults to the player's current hidden ratings; pass projected ratings to value a projection the same way."""
    if _BUILDING or installed_tables(canonical) is None:
        return None
    fit = load_fit()
    if fit is None:
        return None
    if traits is None:
        from .save import trait_values_by_player
        traits = trait_values_by_player(canonical).get(str(player.get("id") or ""))
    if not traits:
        return None
    return predict(fit, traits, player, profile if profile is not None else _profile(canonical, player, traits),
                   _inputs(canonical, player), anchor_for(canonical, player))


def _fractional_index(values: list[float], x: float) -> float:
    """Position of x in a sorted list, interpolated between neighbours (ties: the middle of the tied run)."""
    lo, hi = bisect.bisect_left(values, x), bisect.bisect_right(values, x)
    if hi > lo:
        return (lo + hi - 1) / 2.0
    return lo - 1 + (x - values[lo - 1]) / (values[lo] - values[lo - 1])


EXTENSION_SPAN = 25   # players whose spread sets the slope beyond the ends of the league table


def _carry(xs: list[float], ys: list[float], x: float) -> float:
    """Piecewise-linear map from sorted xs to sorted ys at x; past either end the line through the last
    EXTENSION_SPAN points continues, so nothing is capped."""
    n = len(xs)
    k = min(EXTENSION_SPAN, n - 1)
    if x > xs[-1]:
        return ys[-1] + (ys[-1] - ys[-1 - k]) / max(1e-9, xs[-1] - xs[-1 - k]) * (x - xs[-1])
    if x < xs[0]:
        return ys[0] + (ys[k] - ys[0]) / max(1e-9, xs[k] - xs[0]) * (x - xs[0])
    pos = _fractional_index(xs, x)
    lo = int(pos)
    hi = min(lo + 1, n - 1)
    return ys[lo] + (ys[hi] - ys[lo]) * (pos - lo)


def impact_from_summary(canonical: Mapping[str, Any] | None, key: str, value: float) -> float | None:
    """The fitted impact that a number on the AI's summary scale stands for (the inverse of the rank mapping), or None
    outside new-ratings mode. For numbers that exist only on that scale: potentials, ceilings, projections."""
    tables = installed_tables(canonical)
    table = (tables or {}).get(key)
    if not table or len(table["target"]) < 2 or len(table["target"]) != len(table["source"]):
        return None
    return _carry(table["target"], table["source"], float(value))


def summary_for_impact(canonical: Mapping[str, Any] | None, key: str, impact: float) -> float | None:
    """The AI's summary-scale number for a fitted impact (inverse of impact_from_summary). Turns a display number the
    user types (a trade-want threshold) into the scale the AI compares against."""
    tables = installed_tables(canonical)
    table = (tables or {}).get(key)
    if not table or len(table["target"]) < 2 or len(table["target"]) != len(table["source"]):
        return None
    return _carry(table["source"], table["target"], float(impact))
