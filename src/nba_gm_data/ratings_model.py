"""Stage 1 ratings model: legacy traits derived from the 94 approved inputs.

Modes:
- "inputs_v1" (default since 2026-11-19): each player's 15 legacy traits are derived from their inputs by
  trait_adapter. Development (still produced as trait-delta events by the existing growth model) is routed onto
  the inputs, and the traits are re-derived, so displayed inputs and engine traits always agree.
- "legacy_traits": the older hand-built ratings, unchanged.

A save records its mode in save["meta"]["ratings_model"] (new saves: the default); a save without one predates the
94-input model and keeps the older ratings. Save-less tools (calibration report, betting-odds validation) use the
default unless the environment variable NBA_GM_RATINGS_MODEL names a mode (e.g. NBA_GM_RATINGS_MODEL=legacy_traits).
Players without input records (e.g. newly generated draftees, until Stage 1 F) keep their legacy traits.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import pickle
import threading
import zlib
from pathlib import Path
from typing import Any, Callable, Iterable, Mapping

from .resource_paths import game_resource_root
from .trait_adapter import FittedAdapter, derive_traits, fit_adapter, trait_input_weights

LEGACY = "legacy_traits"
INPUTS_V1 = "inputs_v1"
MODES = (LEGACY, INPUTS_V1)
DEFAULT = INPUTS_V1
INPUTS_FILE = "data/canonical/player_inputs_2026_27.json"
MODEL_KEY = "_ratings_model"
# Development deltas are in trait points. Each movable input moves by the weighted mean of the deltas of the
# traits that use it (an unchanged trait counts as zero), times this many grade points per trait point.
# The routing keeps LEVELS: when every trait gains a point, every input gains the same amount. (It used to split
# each trait's delta across its inputs, so +1 on all 15 traits added ~+0.2 to a typical input and young players
# barely grew in the new ratings.) The value makes a uniform one-point gain move the card overall by about as much
# as in the legacy ratings (median over real players), so both rating sets develop at the size the growth model
# was tuned for. Measured by scripts/research/prospect_realism_routing.py.
GRADE_POINTS_PER_TRAIT_POINT = 0.41
STRENGTH_FOCUS_KEY = "strength"   # grade points of P08 from a body focus (training_focus.py)
# Each input moves by its own league spread (DEV-CURVE, 2026-11-21). The constant above is the step for an input with
# the reference spread (the median technique grade's); an input with half that spread moves half as far. Physical
# capacity grades (conditioning, recovery, agility, speed) have a league spread of about 3-5 grade points against about
# 14 for a technique grade, so the same grade-point step moved them four times as far relative to the league, and a
# young player's stamina could jump 10+ points in one season. Spreads: scripts/research/dev_curve_spread.py.
INPUT_SPREAD_FILE = "data/canonical/development_input_spread.json"
# Involvement (T08, true usage share) follows offensive skill as a player develops. Real draftees' true usage rises
# a median +3 to +7 points from year 1 to year 4 (Basketball Index leaderboards, 2013-2022 classes) as their games
# grow; veterans' usage falls as their skills fade. Slope: league cross-section of measured true usage on the mean
# of the creation, shooting, finishing and pass-reading grade groups (567 players with measured usage, r = 0.74;
# scripts/research/prospect_realism.py involvement-slope). Only the part explained by skill moves; the rest of a
# player's involvement preference stays his own.
INVOLVEMENT_PER_SKILL_GRADE = 0.0093
INVOLVEMENT_SKILL_GROUPS = (
    tuple(f"S{n:02d}" for n in (16, 17, 18, 19, 20, 24)),      # creation
    tuple(f"S{n:02d}" for n in range(1, 10)),                  # shooting
    tuple(f"S{n:02d}" for n in range(10, 16)),                 # finishing
    tuple(f"F{n:02d}.recognition" for n in range(1, 10)),      # pass reading
)
INVOLVEMENT_BOUNDS = (0.05, 0.65)

# Shot location and age (S2-READINESS, 2026-11-29; Stage 2 saves only, see save.apply_stage2_habit_aging).
# A player's shot-location habit (T02) was fixed for his whole career, while real players add threes as they age and
# each real draft class arrives shooting more threes than the veterans. With habits frozen, Stage 2's league three
# share slid about half a point a season (.407 -> .389 over four seasons) as shots passed from older shooters to
# younger players. Measured (docs/agents/tasks/s2-readiness.md; data/research/player_career_stats.json):
# - 1,259 back-to-back season pairs since 2018-19 (250+ shots in each), a player's change in three share less the
#   league's change that year, weighted by shots: +0.23 points a year for everyone; ages 22 and up +0.29, 21 and
#   under -0.10 (not different from zero). Used: nothing before 22, +0.3 points a year from 22.
# - Players in their first three seasons against everyone else, share of shots from three: 2023-24 .398 v .385,
#   2024-25 .427 v .415, 2025-26 .423 v .411, so +1.2 points each season (within position, +1.1 on 2025-26). Generated
#   players take their habits from real players of every age, so they get that +1.2 on arrival.
# Both are applied on the log-odds scale at the league's three share (.39), so a non-shooter stays a non-shooter: a
# player at .39 moves by the measured points, a centre at .02 by a twentieth of that. The other three regions keep
# their proportions. No real player's opening-day rating changes (the shift is zero in his first season).
HABIT_AGING_KEY = "T02.three"          # input_deltas key: the log-odds shift of the three share
THREE_SHARE_LEAGUE = 0.39
THREE_SHARE_AGING_FROM_AGE = 22
THREE_SHARE_POINTS_PER_YEAR = 0.003
NEWCOMER_THREE_SHARE_POINTS = 0.012


def three_share_shift(base_age: float, years: int, generated: bool) -> float:
    """Log-odds shift of a player's three share after `years` seasons from `base_age` (plus the newcomer step for a
    generated player)."""
    per_point = 1.0 / (THREE_SHARE_LEAGUE * (1.0 - THREE_SHARE_LEAGUE))
    aging = sum(1 for k in range(max(0, int(years))) if float(base_age) + k >= THREE_SHARE_AGING_FROM_AGE)
    points = aging * THREE_SHARE_POINTS_PER_YEAR + (NEWCOMER_THREE_SHARE_POINTS if generated else 0.0)
    return round(points * per_point, 6)


def _shift_three_share(record: Mapping[str, Any], shift: float) -> dict[str, Any] | None:
    """T02 with its three share moved by `shift` log-odds; the other regions keep their proportions."""
    value = (record or {}).get("value") or {}
    rows = value.get("rows") or []
    probs = rows[0].get("probabilities") if rows else None
    if not probs or "three" not in probs:
        return None
    three = float(probs["three"])
    rest = sum(float(v) for k, v in probs.items() if k != "three")
    total = three + rest
    if three <= 0.0 or rest <= 0.0 or total <= 0.0:
        return None
    share = three / total
    odds = share / (1.0 - share) * math.exp(shift)
    moved = odds / (1.0 + odds)
    scale = (1.0 - moved) / (1.0 - share)
    new = {k: round((moved * total) if k == "three" else float(v) * scale, 8) for k, v in probs.items()}
    return {**record, "value": {**value, "rows": [{**rows[0], "probabilities": new}, *rows[1:]]}}


# Conditioning follows workload (S2-BIGS-MINUTES, 2026-12-01; Stage 2 saves, players drafted from 2027 on: made-up
# players and real college prospects; see save.apply_stage2_workload_conditioning). Real players' conditioning (P11) and
# recovery (P12) were estimated with their real minutes per game as evidence (input_estimator's 'workload' signal), so
# real heavy-minute players keep long stints in the game. A drafted player takes the conditioning of real players at his
# draft-day ability (who average
# MADE_UP_TYPICAL_MPG) and kept it when he became his team's leader: in two ten-season runs made-up team leaders had
# conditioning 58.3 against 60.4 for real team leaders and played 33.2 minutes against 34.2, so fewer players reached
# 34+ minutes as the league turned over. Measured on the 138 real players with 30+ games in 2025-26 (inputs file and
# data/calibration/nba_2025_26_targets.json), holding ability equal:
#   P11 = 45.2 + .133 x ability + 8.36 x tanh((mpg - 24) / 14),  P12 = 47.7 + .079 x ability + 4.59 x tanh(...),
#   mpg = -3.8 + .541 x ability.
# So after each season a made-up player's conditioning and recovery move by those amounts times the change in the
# workload signal between his own minutes (last season with 20+ games) and the typical minutes at his ability. No NBA
# veteran's ratings change (their conditioning already carries their real minutes). Feedback (more minutes, more conditioning, longer stints) is damped: about .4 of a conditioning point
# per minute, and a conditioning point is worth about half a minute.
# Off until a season check shows it helps: in the first ten-season comparison (seed B, seasons 2-7, together with the
# made-up profile correction) players at 34+ minutes went 17.7 -> 14.3 a season and made-up team leaders did not gain
# minutes (S2-BIGS-MINUTES report). save.apply_stage2_workload_conditioning reads it; the season-end record is kept.
WORKLOAD_CONDITIONING = False
WORKLOAD_KEY = "P11.workload"          # input_deltas key: change in the workload signal (dimensionless)
CONDITIONING_PER_WORKLOAD = 8.36       # P11 grade points per unit of the workload signal
RECOVERY_PER_WORKLOAD = 4.59           # P12 grade points per unit
MADE_UP_TYPICAL_MPG = (-3.8, 0.541)    # typical minutes per game of real players at an ability: a + b x ability
WORKLOAD_MIN_GAMES = 20


def workload_signal(minutes_per_game: float) -> float:
    """The estimator's workload evidence for conditioning (input_estimator: tanh((mpg - 24) / 14))."""
    return math.tanh((float(minutes_per_game) - 24.0) / 14.0)


def workload_shift(ability: float, games: float, minutes: float) -> float:
    """Change in the workload signal for a made-up player at `ability` who played `minutes` in `games` games."""
    if float(games or 0) < WORKLOAD_MIN_GAMES or float(minutes or 0) <= 0:
        return 0.0
    a, b = MADE_UP_TYPICAL_MPG
    return round(workload_signal(float(minutes) / float(games)) - workload_signal(a + b * float(ability)), 6)


def _shift_grade(input_id: str, record: Mapping[str, Any] | None, delta: float) -> dict[str, Any] | None:
    field = _grade_field(input_id, record)
    if not field or not delta:
        return None
    if field == "grade":
        return {**record, "value": {**record["value"], "grade": round(max(0.0, float(record["value"]["grade"]) + delta), 3)}}
    display = record["value"]["display_grade"]
    moved = {**display, "grade": round(max(0.0, float(display["grade"]) + delta), 3)}
    return {**record, "value": {**record["value"], "display_grade": moved}}


def apply_workload_conditioning(canonical: dict[str, Any], shifts: Mapping[str, float]) -> list[str]:
    """Set each made-up player's workload shift (workload_shift) and return the players it changed. Like the three-share
    aging, it is set, not added, each time the league is rebuilt from the save; the caller derives the traits."""
    model = canonical.get(MODEL_KEY)
    if not model:
        return []
    touched = []
    for pid, shift in shifts.items():
        current = (model["input_deltas"].get(pid) or {}).get(WORKLOAD_KEY, 0.0)
        if shift == current or _player_base_inputs(model, pid) is None:
            continue
        model["input_deltas"].setdefault(pid, {})[WORKLOAD_KEY] = shift
        touched.append(pid)
    return touched

# Large, immutable tables live here, not inside the canonical dict, because parts of the game deep-copy
# the active universe; the canonical only carries small cache keys plus developed players' inputs.
_INPUT_CACHE: dict[str, dict[str, dict[str, Any]]] = {}
# The whole players section of each inputs file, read once (S2-MEMORY-FORECAST): Stage 2's bridge
# (stage2.league_inputs.load_league_documents) reads the same documents; it used to parse its own copy (about 300 MB).
# The documents hold the file's inputs as built from the evidence; _INPUT_CACHE holds the same "inputs" objects except
# for the players with a starting-skill correction (base_corrections). Both readers only read them.
_DOCUMENT_CACHE: dict[str, dict[str, dict[str, Any]]] = {}
_RAW_INPUTS: dict[str, dict[str, dict[str, Any]]] = {}      # file key -> {pid: inputs as in the file}
# inputs key -> (the corrected league handed out under that key, the same league before the corrections)
_UNCORRECTED: dict[str, tuple[dict[str, Any], dict[str, Any]]] = {}
_FITTED_CACHE: dict[tuple[str, str], FittedAdapter] = {}


class _PackedStore(dict):
    """Made-up players' estimated inputs: the recently used records live, the rest packed.

    A league looks its made-up players' inputs up here by key for as long as it exists, so nothing may ever be
    dropped. But every change to a player's definition (a birthday, a new team) makes a new record of about 360 KB,
    and a ten-season career had kept 8,000 of them alive (about 3 GB). Records beyond ``limit`` are packed (about
    19 KB each) in least-recently-used order and unpacked on the next read: the same content as a new object, which
    the identity-checked caches downstream treat as a miss and recompute to the same values.
    """

    def __init__(self, limit: int) -> None:
        super().__init__()
        self.limit = limit
        self.packed: dict[Any, bytes] = {}

    def __contains__(self, key: object) -> bool:
        return dict.__contains__(self, key) or key in self.packed

    def __setitem__(self, key: Any, value: Any) -> None:
        self.packed.pop(key, None)
        dict.pop(self, key, None)                       # re-inserting makes it the most recent
        dict.__setitem__(self, key, value)
        while dict.__len__(self) > self.limit:
            oldest = next(iter(dict.keys(self)))
            self.packed[oldest] = zlib.compress(pickle.dumps(dict.pop(self, oldest), protocol=pickle.HIGHEST_PROTOCOL), 1)

    def touch(self, key: Any) -> None:
        """A league was just built with this record: keep it among the live ones."""
        if dict.__contains__(self, key):
            dict.__setitem__(self, key, dict.pop(self, key))

    def get(self, key: Any, default: Any = None) -> Any:
        if dict.__contains__(self, key):
            return dict.__getitem__(self, key)
        blob = self.packed.get(key)
        if blob is None:
            return default
        value = pickle.loads(zlib.decompress(blob))     # only bytes packed above, in this process
        self[key] = value
        return value

    def __getitem__(self, key: Any) -> Any:
        value = self.get(key, _PackedStore)
        if value is _PackedStore:
            raise KeyError(key)
        return value

    def __len__(self) -> int:
        return dict.__len__(self) + len(self.packed)

    def clear(self) -> None:
        dict.clear(self)
        self.packed.clear()


_GENERATED_LIVE_LIMIT = 2_048        # the league has about 600 made-up players by season ten
_GENERATED_CACHE: _PackedStore = _PackedStore(_GENERATED_LIVE_LIMIT)
# (fitted key, player id, base-inputs identity, sorted input deltas) -> (base inputs, derived traits)
_DERIVED_CACHE: dict[tuple[Any, ...], tuple[dict[str, Any], dict[str, float]]] = {}
_DERIVED_CACHE_LIMIT = 4_096      # see sim._FEATURE_MEMO_LIMIT: one entry keeps one rating state of one player alive
_EFFECTIVE_CACHE: dict[tuple[Any, ...], tuple[dict[str, Any], dict[str, Any]]] = {}
_EFFECTIVE_CACHE_LIMIT = 2_048     # also the routed-deltas cache; each entry is a full copy of one player's inputs


def ratings_model_for(save: Mapping[str, Any] | None = None) -> str:
    """The rating set for a save, or for save-less tools (save=None: the scorecards, fit scripts).

    Every save created since the 94-input model existed records its set, so a save without one was made on the
    older ratings (or is a hand-built test league too small to fit the 94-input model on) and keeps them.
    Save-less tools measure the default set unless NBA_GM_RATINGS_MODEL names one.
    """
    fallback = DEFAULT if save is None else LEGACY
    mode = ((save or {}).get("meta") or {}).get("ratings_model") or os.environ.get("NBA_GM_RATINGS_MODEL") or fallback
    if mode not in MODES:
        raise ValueError(f"Unknown ratings model {mode!r}; expected one of {MODES}")
    return mode


def _inputs_path(root: Path | None = None) -> Path:
    """The uncompressed build output when it is at least as new as the git-tracked .json.gz copy, otherwise the .gz.

    The unpacked .json is git-ignored, so a pull or merge updates only the .gz. Preferring any existing .json left a
    stale copy in charge: the main checkout played on 2026-11-23 inputs after the 2026-11-25 ratings merge (found by
    S2-TENTH). A fresh build writes both files, so the .json still wins right after a local build."""
    if root is None:
        from .resource_paths import game_resource_root
        root = game_resource_root()
    path = Path(root) / INPUTS_FILE
    compressed = path.with_name(path.name + ".gz")
    if not compressed.exists():
        return path
    if path.exists() and path.stat().st_mtime >= compressed.stat().st_mtime:
        return path
    return compressed


def _load_raw_keyed(root: Path | None = None) -> tuple[str, dict[str, dict[str, Any]]]:
    """The inputs file as built from the evidence (no starting-skill corrections), read once per file."""
    path = _inputs_path(root)
    key = str(path.resolve())
    if key not in _RAW_INPUTS:
        if not path.exists():
            raise FileNotFoundError(f"{path} is missing; build it with scripts/build_player_inputs.py")
        if path.suffix == ".gz":
            import gzip
            with gzip.open(path, "rt", encoding="utf-8") as handle:
                section = json.load(handle)
        else:
            section = json.loads(path.read_text())
        _DOCUMENT_CACHE[key] = section["players"]
        _RAW_INPUTS[key] = {pid: doc["inputs"] for pid, doc in section["players"].items()}
    return key, _RAW_INPUTS[key]


def _load_inputs_keyed(root: Path | None = None) -> tuple[str, dict[str, dict[str, Any]]]:
    """The league's starting inputs: the file's, with the starting-skill corrections applied (base_corrections).
    The key is the file's path; with the corrections switched off it carries UNCORRECTED_SUFFIX."""
    file_key, raw = _load_raw_keyed(root)
    table = base_corrections(root)
    key = file_key if table else file_key + UNCORRECTED_SUFFIX
    if key not in _INPUT_CACHE:
        corrected = apply_base_corrections(raw, table)
        _INPUT_CACHE[key] = corrected
        _UNCORRECTED[key] = (corrected, raw)
    return key, _INPUT_CACHE[key]


def load_input_documents(root: Path | None = None) -> dict[str, dict[str, Any]]:
    """player_id -> the inputs file's whole player document (as built, no starting-skill corrections), read once per
    file and shared (read only). Stage 2 takes its league norms (group priors, league centres) from these; the players
    it plays come from effective_inputs, which include the corrections."""
    key, _ = _load_raw_keyed(root)
    return _DOCUMENT_CACHE[key]


# Starting-skill corrections (RATINGS-BASE-1202, user 2026-12-02: "I wanted you to fix the base ratings of players for
# the start of a save. How those players evolve over time is up to our game's logic."). The value formula aims at a
# target that is 60% the analysts' order (ESPN NBA Rank, The Ringer top 100, the Nerd Sesh redraft) and 40% Basketball
# Index multi-year LEBRON, but reaches it only through the skill inputs; for analyst-ranked players it missed by up to
# 1.5 points per 100 possessions (data/canonical/analyst_anchor.json, scripts/fit_analyst_anchor.py). Each such player's
# technique skills are shifted evenly, offense and defense separately, by the amount that makes the formula's value at
# his 2025-26 inputs equal that target (scripts/fit_base_rating_corrections.py). The shift is part of his starting
# inputs, so the card, Stage 2's games and the computer teams all read the same skills, and from then on only
# development moves him. Directly measured shooting skills and rebounding stay as measured (see the script). The shift
# is applied on top of the file's inputs when they are read, in the opening-day league and in the 2025-26 replay alike;
# everything league-wide (the trait adapter's tables, Stage 2's league norms) keeps using the file's inputs, so no other
# player moves. NBA_GM_BASE_CORRECTIONS=0 switches it off (research and before/after scorecards).
CORRECTIONS_FILE = "data/canonical/base_rating_corrections.json"
CORRECTION_METHOD = "analyst_consensus_v1: starting-skill shift to the analysts' and impact target (RATINGS-BASE-1202)"
UNCORRECTED_SUFFIX = "#uncorrected"
_CORRECTIONS: dict[str, dict[str, dict[str, float]]] = {}


def base_corrections(root: Path | None = None) -> dict[str, dict[str, float]]:
    """player id -> {input id: grade shift} for the starting-skill corrections; empty when switched off or missing."""
    if os.environ.get("NBA_GM_BASE_CORRECTIONS", "1") == "0":
        return {}
    path = _inputs_path(root).parent / Path(CORRECTIONS_FILE).name
    key = str(path)
    if key not in _CORRECTIONS:
        table: dict[str, dict[str, float]] = {}
        if path.exists():
            data = json.loads(path.read_text())
            sets = data.get("input_sets") or {}
            for pid, entry in (data.get("players") or {}).items():
                deltas = {}
                for side in ("offense", "defense"):
                    shift = float(entry.get(f"{side}_shift") or 0.0)
                    if shift:
                        deltas.update({iid: shift for iid in sets.get(side, ())})
                if deltas:
                    table[pid] = deltas
        _CORRECTIONS[key] = table
    return _CORRECTIONS[key]


def _corrected_inputs(inputs: Mapping[str, Any], deltas: Mapping[str, float]) -> dict[str, Any]:
    """One player's inputs with his starting-skill shift applied to each technique grade, recorded as evidence."""
    out = dict(inputs)
    for input_id, delta in deltas.items():
        record = out.get(input_id)
        if not delta or _grade_field(input_id, record) != "grade":
            continue
        before = float(record["value"]["grade"])
        note = json.dumps({"step": "analyst_consensus", "before": round(before, 6), "delta": round(float(delta), 4)})
        out[input_id] = {**record, "value": {**record["value"], "grade": round(max(0.0, before + delta), 6)},
                         "evidence": [*(record.get("evidence") or ()),
                                      {"method": CORRECTION_METHOD, "source": CORRECTIONS_FILE, "notes": note}]}
    return out


def apply_base_corrections(league: Mapping[str, Mapping[str, Any]],
                           table: Mapping[str, Mapping[str, float]]) -> dict[str, dict[str, Any]]:
    """The league with the starting-skill corrections applied (players without one keep their record objects)."""
    if not table:
        return league   # type: ignore[return-value]
    out = dict(league)
    for pid, deltas in table.items():
        if pid in out:
            out[pid] = _corrected_inputs(out[pid], deltas)
    return out


def _fit_source(inputs_key: str, league: dict[str, Any]) -> dict[str, Any]:
    """The league the trait adapter is fitted on: the inputs before the starting-skill corrections, so the adapter's
    league tables (and so every uncorrected player's ratings) are exactly those of the evidence-built file."""
    pair = _UNCORRECTED.get(inputs_key)
    return pair[1] if pair is not None and pair[0] is league else league


# Tools that replay the real 2025-26 season (the betting-odds test, the real-stat scorecard, fit scripts) judge the
# engine with 2025-26-level ratings. The canonical inputs describe opening day 2026-27: veterans are carried forward by
# their age (and later steps such as return from major injury), and each such step records, per moved input, the value
# before the step (evidence notes "replay_undo"). The replay copy restores the earliest recorded value, so every
# opening-day projection is undone and every evidence step that describes the player's level is kept
# (RATINGS-FOLLOWUPS, 2026-11-22). The level steps (thin samples, no NBA track record) record the same note so a
# diagnostic replay can undo them too. Environment, for comparisons only: NBA_GM_REPLAY_OPENING_DAY=1 keeps the
# projection; NBA_GM_REPLAY_UNDO=all also undoes the level steps.
REPLAY_SUFFIX = "#replay-2025-26"
REPLAY_UNDO_STEPS = frozenset({"age_projection", "physical_aging"})   # return from injury is part of the age step


def _replay_steps() -> frozenset[str] | None:
    return None if os.environ.get("NBA_GM_REPLAY_UNDO") == "all" else REPLAY_UNDO_STEPS


def _replay_record(record: Mapping[str, Any], steps: frozenset[str] | None = REPLAY_UNDO_STEPS) -> Mapping[str, Any]:
    """steps: the steps to undo (None = every recorded step)."""
    first = None
    for evidence in record.get("evidence") or ():
        notes = evidence.get("notes") if isinstance(evidence, Mapping) else None
        if isinstance(notes, str) and "replay_undo" in notes:
            undo = json.loads(notes).get("replay_undo")
            if undo and (steps is None or undo.get("step") in steps):
                first = undo
                break
    if first is None:
        return record
    value = dict(record["value"])
    if first["field"] == "grade":
        value["grade"] = first["before"]
    elif first["field"] == "display_grade":
        value["display_grade"] = {**value["display_grade"], "grade": first["before"]}
    elif first["field"] == "jump_cm":
        measurements = list(value["measurements"])
        measurements[0] = {**measurements[0], "value": first["before"]}
        value["measurements"] = measurements
    else:
        raise ValueError(f"unknown replay_undo field {first['field']!r}")
    return {**record, "value": value}


def replay_last_season_inputs(league_inputs: Mapping[str, Mapping[str, Any]],
                              steps: frozenset[str] | None = REPLAY_UNDO_STEPS) -> dict[str, dict[str, Any]]:
    """The league's inputs with every opening-day projection undone (see REPLAY_SUFFIX)."""
    return {pid: {iid: _replay_record(rec, steps) for iid, rec in inputs.items()} for pid, inputs in league_inputs.items()}


def _replay_keyed(root: Path | None = None) -> tuple[str, dict[str, dict[str, Any]]]:
    key, league = _load_inputs_keyed(root)
    if os.environ.get("NBA_GM_REPLAY_OPENING_DAY") == "1":
        return key, league
    steps = _replay_steps()
    replay_key = key + REPLAY_SUFFIX + ("" if steps == REPLAY_UNDO_STEPS else "-all")
    if replay_key not in _INPUT_CACHE:
        # The replay undoes the opening-day steps from the file's records, then applies the same starting-skill
        # corrections: they describe the player's level, which the replay keeps.
        file_key, raw = _load_raw_keyed(root)
        raw_replay = replay_last_season_inputs(raw, steps)
        corrected = apply_base_corrections(raw_replay, base_corrections(root) if key == file_key else {})
        _INPUT_CACHE[replay_key] = corrected
        _UNCORRECTED[replay_key] = (corrected, raw_replay)
    return replay_key, _INPUT_CACHE[replay_key]


def load_league_inputs(root: Path | None = None) -> dict[str, dict[str, Any]]:
    """player_id -> {input_id: record}, read once per file."""
    return _load_inputs_keyed(root)[1]


def _trait_values(canonical: Mapping[str, Any], *, skip_placeholders: bool = False) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = {}
    for trait in canonical.get("traits", []):
        if trait.get("value") is None or (skip_placeholders and is_placeholder_trait(trait)):
            continue
        out.setdefault(trait["player_id"], {})[trait["trait_key"]] = float(trait["value"])
    return out


def is_placeholder_trait(trait: Mapping[str, Any]) -> bool:
    """A legacy trait filled with the flat 50.0 default because its source stats were all missing.

    About 1,100 legacy cells (mostly two-way and deep-bench players) are exactly 50.0 with every source
    component empty. They carry no evidence; if they shaped the adapter's target distribution, everyone whose
    inputs rank between roughly the 20th and 36th percentile would collapse onto the same 50.0 value.
    """
    if trait.get("value") != 50.0:
        return False
    detail = trait.get("components")
    parts = detail.get("components") if isinstance(detail, dict) else None
    return isinstance(parts, list) and bool(parts) and all(part is None for part in parts)


def route_trait_deltas(inputs: Mapping[str, Any], trait_deltas: Mapping[str, float]) -> dict[str, float]:
    """Spread trait-point deltas onto the grade inputs behind each trait, by adapter weight.

    Technique grades and physical-capacity grades (speed, agility, strength, balance, vertical, conditioning,
    recovery) move: young players get stronger and better conditioned, veterans lose speed and burst. Body
    dimensions (height, wingspan, reach, mass), propensities and tendency mixes are not changed by growth.
    """
    weighted: dict[str, float] = {}
    for trait, delta in trait_deltas.items():
        try:
            weights = trait_input_weights(trait)
        except KeyError:
            continue
        for input_id, weight in weights.items():
            if _grade_field(input_id, inputs.get(input_id)):
                weighted[input_id] = weighted.get(input_id, 0.0) + float(delta) * weight
    totals = _input_trait_weight_totals()
    step = _development_steps()
    out = {input_id: step.get(input_id, GRADE_POINTS_PER_TRAIT_POINT) * value / totals[input_id]
           for input_id, value in weighted.items() if value and input_id not in DEVELOPS_LIKE}
    # Inputs outside the blended traits (or with only a token share in one) that the box score now reads develop
    # like their closest skill (DEVELOPS_LIKE), scaled to their own spread; strength and jump capacity follow a
    # physical trait's own curve.
    for input_id, like in DEVELOPS_LIKE.items():
        if like in out and _grade_field(input_id, inputs.get(input_id)):
            out[input_id] = (out[like] * step.get(input_id, GRADE_POINTS_PER_TRAIT_POINT)
                             / step.get(like, GRADE_POINTS_PER_TRAIT_POINT))
    for input_id, trait in DEVELOPS_WITH_TRAIT.items():
        delta = float(trait_deltas.get(trait) or 0.0)
        if not delta:
            continue
        if input_id in JUMP_CM_PER_GRADE_POINT and _jump_field(inputs.get(input_id)):
            out[input_id] = step.get(input_id, GRADE_POINTS_PER_TRAIT_POINT * JUMP_CM_PER_GRADE_POINT[input_id]) * delta
        elif _grade_field(input_id, inputs.get(input_id)):
            out[input_id] = step.get(input_id, GRADE_POINTS_PER_TRAIT_POINT) * delta
    # PASS87: strength worked on directly by a body-focused player (training_focus), in its own grade points. No
    # development event carries this key without a focus.
    strength = float(trait_deltas.get(STRENGTH_FOCUS_KEY) or 0.0)
    if strength and _grade_field("P08", inputs.get("P08")):
        out["P08"] = out.get("P08", 0.0) + strength
    involvement = _involvement_delta(inputs, out)
    if involvement:
        out["T08"] = involvement
    return out


_WEIGHT_TOTALS: dict[str, float] = {}
_STEPS: dict[str, float] | None = None


def _spread_table() -> dict[str, Any] | None:
    path = game_resource_root() / INPUT_SPREAD_FILE
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def _development_steps() -> dict[str, float]:
    """Grade points (cm for jump height) that one hidden-rating point of development moves each input: the constant
    step scaled by the input's league spread over the reference spread. Inputs missing from the table keep the
    constant."""
    global _STEPS
    if _STEPS is None:
        table = _spread_table()
        _STEPS = ({input_id: GRADE_POINTS_PER_TRAIT_POINT * float(sd) / float(table["reference"])
                   for input_id, sd in table["spread"].items()} if table else {})
    return _STEPS


def _input_trait_weight_totals() -> dict[str, float]:
    """Sum over all 15 traits of each input's share of the trait (the denominator of the level-keeping mean)."""
    if not _WEIGHT_TOTALS:
        from .trait_adapter import LEGACY_TRAITS
        for trait in LEGACY_TRAITS:
            for input_id, weight in trait_input_weights(trait).items():
                _WEIGHT_TOTALS[input_id] = _WEIGHT_TOTALS.get(input_id, 0.0) + weight
    return _WEIGHT_TOTALS


def _involvement_delta(inputs: Mapping[str, Any], grade_deltas: Mapping[str, float]) -> float:
    """Change in involvement (T08) implied by this development's change in offensive skill (see the slope note)."""
    record = inputs.get("T08") or {}
    if not isinstance(record.get("value"), dict) or "probability" not in record["value"]:
        return 0.0
    group_changes = []
    for group in INVOLVEMENT_SKILL_GROUPS:
        present = [i for i in group if _is_grade(inputs.get(i))]
        if present:
            group_changes.append(sum(grade_deltas.get(i, 0.0) for i in present) / len(present))
    if not group_changes:
        return 0.0
    return INVOLVEMENT_PER_SKILL_GRADE * sum(group_changes) / len(group_changes)


def _is_grade(record: Mapping[str, Any] | None) -> bool:
    value = (record or {}).get("value")
    return isinstance(value, dict) and "grade" in value and record.get("status") != "unknown"


# Development for inputs the box score reads that sit outside the 15 blended traits (they never changed over a career
# before 2026-11-19). Each follows the skill whose real aging it matches, measured on Basketball Index's year-to-year
# talent grades by age (output/unused-ratings-2/aging_curves.py, change per year in league standard deviations at
# 19-22 / 23-25 / 26-28 / 29-31 / 32+):
# - defensive rebounding (S30-S32) like offensive rebounding technique (S29): defensive rebounding talent
#   +.11/-.01/-.07/-.11/-.20 vs offensive +.10/+.01/-.06/-.08/-.18;
# - screen setting (S27) like screen-action reads (S28): screening talent +.05/+.03/+.08/-.03/-.02, an experience skill;
# - steal technique (S42, S43) like defensive anticipation (S41): steals per 75 +.09/.00/.00/-.05/+.01;
# - foul control (S45) like attention / responsibility (S44): fouls per 75 -.12/-.06/-.01/+.02/+.04 (fewer fouls while
#   young, slightly more late).
DEVELOPS_LIKE = {"S27": "S28", "S30": "S29", "S31": "S29", "S32": "S29", "S42": "S41", "S43": "S41", "S45": "S44"}
# Strength and jump capacity follow a physical rating's own curve, the same curves physical_evidence uses to age the
# NBA Draft Combine tests: jumping the athletic one (foot speed and agility, declining from about 28), strength the
# general one (declining from about 30).
DEVELOPS_WITH_TRAIT = {"P10": "foot_speed_lateral_agility", "P08": "rim_deterrence"}
# Jump capacity is stored in cm: one grade point of a physical capacity is this many cm of standing jump (league spread
# of standing jump height, 5.28 cm, over league spread of the acceleration grade P05, 4.05; 691 players).
JUMP_CM_PER_GRADE_POINT = {"P10": 1.30}


def _jump_field(record: Mapping[str, Any] | None) -> bool:
    value = (record or {}).get("value")
    return (isinstance(value, dict) and bool(value.get("measurements")) and record.get("status") != "unknown"
            and value["measurements"][0].get("metric") == "jump_height")


# Body dimensions are fixed for development purposes; the other physical families are trainable capacities.
BODY_DIMENSIONS = frozenset({"P01", "P02", "P03", "P04"})


def _grade_field(input_id: str, record: Mapping[str, Any] | None) -> str | None:
    """Which stored grade development moves for this input: a technique "grade", a physical capacity's
    "display_grade" (the value the adapter and the player card read), or None (not moved)."""
    if _is_grade(record):
        return "grade"
    value = (record or {}).get("value")
    if (str(input_id)[:1] == "P" and input_id not in BODY_DIMENSIONS and isinstance(value, dict)
            and isinstance(value.get("display_grade"), dict) and "grade" in value["display_grade"]
            and record.get("status") != "unknown"):
        return "display_grade"
    return None


def apply_input_deltas(inputs: Mapping[str, Any], deltas: Mapping[str, float]) -> dict[str, Any]:
    """Return new input records with grade deltas applied. Grades keep a floor at 0 but have no top (AGENTS.md rule 3,
    no clipping at 100: a star who keeps improving can pass today's best grade, and the rating maps continue past the
    league's best); involvement (T08) moves within INVOLVEMENT_BOUNDS."""
    out = dict(inputs)
    for input_id, delta in deltas.items():
        if input_id == HABIT_AGING_KEY:
            moved_record = _shift_three_share(out.get("T02"), float(delta)) if delta else None
            if moved_record is not None:
                out["T02"] = moved_record
            continue
        if input_id == WORKLOAD_KEY:
            for target, per_unit in (("P11", CONDITIONING_PER_WORKLOAD), ("P12", RECOVERY_PER_WORKLOAD)):
                moved_record = _shift_grade(target, out.get(target), per_unit * float(delta or 0.0))
                if moved_record is not None:
                    out[target] = moved_record
            continue
        record = out.get(input_id)
        if input_id == "T08" and delta and isinstance((record or {}).get("value"), dict) and "probability" in record["value"]:
            low, high = INVOLVEMENT_BOUNDS
            current = float(record["value"]["probability"])
            # Bound the move only; a value already outside the bounds is never pushed across them.
            moved = min(max(current + delta, min(low, current)), max(high, current))
            out[input_id] = {**record, "value": {**record["value"], "probability": round(moved, 6)}}
            continue
        if input_id in JUMP_CM_PER_GRADE_POINT and delta and _jump_field(record):
            first = record["value"]["measurements"][0]
            moved = {**first, "value": round(max(0.0, float(first["value"]) + delta), 3)}
            if isinstance(first.get("interval"), list):
                moved["interval"] = [round(max(0.0, float(v) + delta), 3) for v in first["interval"]]
            out[input_id] = {**record, "value": {**record["value"], "measurements": [moved, *record["value"]["measurements"][1:]]}}
            continue
        field = _grade_field(input_id, record)
        if not field or not delta:
            continue
        if field == "grade":
            grade = max(0.0, float(record["value"]["grade"]) + delta)
            out[input_id] = {**record, "value": {**record["value"], "grade": round(grade, 3)}}
        else:
            display = record["value"]["display_grade"]
            grade = max(0.0, float(display["grade"]) + delta)
            out[input_id] = {**record, "value": {**record["value"], "display_grade": {**display, "grade": round(grade, 3)}}}
    return out


def _sum_trait_deltas(totals: Mapping[str, Mapping[str, float]] | None,
                      events: Iterable[Mapping[str, Any]] | None) -> dict[str, dict[str, float]]:
    combined: dict[str, dict[str, float]] = {
        str(pid): {str(k): float(v or 0.0) for k, v in values.items()} for pid, values in (totals or {}).items()
    }
    for event in events or []:
        pid = str(event.get("player_id"))
        for trait, delta in (event.get("trait_deltas") or {}).items():
            combined.setdefault(pid, {})[trait] = combined.get(pid, {}).get(trait, 0.0) + float(delta)
    return combined


def install_inputs_model(canonical: dict[str, Any], root: Path | None = None, *, replay_last_season: bool = False,
                         starting_universe: Mapping[str, Any] | None = None) -> None:
    """Fit the adapter on the baseline league and derive every player's traits from inputs.

    Must run on the baseline (pre-development) traits. The adapter is fitted only on players in the
    canonical inputs file, so its league tables stay fixed for the whole save (rookies joining or players
    developing never shift anyone else's ratings). Players without canonical inputs (drafted rookies,
    generated players) get inputs from the estimator's prospect path, using their current legacy traits only
    as weak prior evidence; their traits are then derived from those inputs like everyone else's.
    replay_last_season: tools replaying 2025-26 use the inputs with the opening-day projection undone.
    starting_universe: the untouched opening-day league this one was built from. impact_value's overall / offense /
    defense tables are kept per ratings fit and filled by the first league that asks. A new save asks with the
    opening-day league; a session that opened an existing save used to ask with that save's league (its drafted,
    made-up and retired players included), so one player's hidden overall and trade value differed between the
    session that started a career and one that reopened it. Given the starting universe, the tables are built
    from a scratch copy of it first, so every session uses the opening-day tables (LATE-SEASON-SPEED).
    """
    inputs_key, league_inputs = _replay_keyed(root) if replay_last_season else _load_inputs_keyed(root)
    baseline = _trait_values(canonical)
    # The adapter's target distributions come from evidence-backed legacy values only (placeholders excluded).
    evidence_traits = _trait_values(canonical, skip_placeholders=True)
    fit_traits = {pid: values for pid, values in evidence_traits.items() if pid in league_inputs}
    signature = hashlib.sha256(json.dumps(fit_traits, sort_keys=True).encode()).hexdigest()
    fitted_key = (inputs_key, signature)
    if fitted_key not in _FITTED_CACHE:
        fit_source = _fit_source(inputs_key, league_inputs)
        _FITTED_CACHE[fitted_key] = fit_adapter({pid: fit_source[pid] for pid in fit_traits}, fit_traits)
    if starting_universe is not None and starting_universe is not canonical:
        from .impact_value import tables_built
        if not tables_built(fitted_key, root):
            scratch = {key: value for key, value in starting_universe.items() if not str(key).startswith("_")}
            scratch["traits"] = [dict(trait) for trait in starting_universe.get("traits") or []]
            scratch["players"] = [dict(player) for player in starting_universe.get("players") or []]
            install_inputs_model(scratch, root, replay_last_season=replay_last_season)
    canonical[MODEL_KEY] = {"mode": INPUTS_V1, "inputs_key": inputs_key, "fitted_key": list(fitted_key),
                            "input_deltas": {}, "generated": {}}
    generated = _install_generated_players(canonical, baseline, league_inputs, root)
    derived_baseline = _rederive(canonical, [*league_inputs.keys(), *generated])
    _rebase_offensive_profile_anchors(canonical, derived_baseline)
    # Player value (overall / offense / defense) from the hidden ratings fitted to real impact; see impact_value.
    from .impact_value import install_summary_tables
    install_summary_tables(canonical, root)
    # Players drafted in 2026 or later take the roles of the veterans their ratings most resemble (no NBA usage yet).
    from .role_estimate import assign_estimated_roles
    assign_estimated_roles(canonical, _trait_values(canonical))


_SCALE_MAP_CACHE: dict[str, Any] = {}


def _scale_map(root: Path | None) -> dict[str, Any] | None:
    from .bbi_evidence import load_scale_map
    base = Path(root) if root is not None else game_resource_root()
    key = str(base)
    if key not in _SCALE_MAP_CACHE:
        _SCALE_MAP_CACHE[key] = load_scale_map(base)
    return _SCALE_MAP_CACHE[key]


# Player fields input_estimator never reads (checked: no estimator path touches them).
_ESTIMATOR_IGNORED_PLAYER_KEYS = frozenset({"_save_stats"})


def _install_generated_players(canonical: dict[str, Any], baseline: Mapping[str, Mapping[str, float]],
                               league_inputs: Mapping[str, Any], root: Path | None = None) -> list[str]:
    """Estimate inputs for players missing from the canonical inputs file (e.g. drafted rookies)."""
    from .input_estimator import InputEstimator, fictional_estimate_fields

    model = canonical[MODEL_KEY]
    estimator = None
    added = []
    for player in canonical.get("players", []):
        pid = str(player.get("id") or "")
        if not pid or pid in league_inputs or pid not in baseline:
            continue
        traits = dict(baseline[pid])
        # Keyed on everything the estimator could read. The season stats the save attaches to each player
        # (_save_stats) change after every game and are never read by the estimator; keying on them re-estimated
        # every generated player on every league rebuild (a quarter of a month's extra time in an aged league)
        # and grew this cache without bound.
        # A made-up player's estimate reads 14 fixed fields of his record and nothing else (input_estimator.
        # _generated_player_inputs), so his key holds only those. Keyed on the whole record, every birthday, change of
        # team or new minutes projection re-estimated him to the identical result and stored another 360 KB copy
        # (LATE-SEASON-SPEED: about 770 new copies in one season-ten offseason).
        definition = fictional_estimate_fields(player)
        if definition is None:
            definition = {k: v for k, v in player.items() if k not in _ESTIMATOR_IGNORED_PLAYER_KEYS}
        key = hashlib.sha256(json.dumps([definition, traits], sort_keys=True, default=str).encode()).hexdigest()
        if (pid, key) not in _GENERATED_CACHE and (pid, key) in _PROSPECT_LAST:
            _GENERATED_CACHE[(pid, key)] = _PROSPECT_LAST[(pid, key)]
        if (pid, key) not in _GENERATED_CACHE:
            estimator = estimator or InputEstimator()
            estimated = estimator.estimate_player_inputs(player, traits, prospect=True).to_dict()["inputs"]
            # League inputs carry measured scales for the action mix and involvement; put rookies on the same scales.
            scale_map = _scale_map(root)
            if scale_map:
                from .bbi_evidence import map_tendency_inputs
                map_tendency_inputs(estimated, scale_map)
            _GENERATED_CACHE[(pid, key)] = estimated
        else:
            _GENERATED_CACHE.touch((pid, key))
        model["generated"][pid] = key
        added.append(pid)
    return added


_PROSPECT_LOCK = threading.Lock()     # two careers may read the same class at once
# The last few prospects' estimates (about 360 KB each): a draft board asks for a prospect's ratings and then for his
# playing style, and each used to estimate him from scratch.
_PROSPECT_LAST: dict[tuple[str, str], Any] = {}
_PROSPECT_LAST_LIMIT = 4


def estimate_prospect(canonical: Mapping[str, Any], context: dict[str, Any], read: Callable[[], Any]) -> Any:
    """``read()`` with the single unsigned prospect in ``context`` rated on 94 inputs, the way a signed rookie is.

    His record must say source_kind "generated_prospect": his estimate is then the typical player of his definition,
    without the one-of-a-kind detail a rookie gets when he signs, which no scout can see. Nothing is kept: the league's
    store of made-up players never drops a record, and scouts' reads of a class change every month."""
    model = canonical[MODEL_KEY]
    context[MODEL_KEY] = {**model, "input_deltas": {}, "generated": {}}
    with _PROSPECT_LOCK:
        added = _install_generated_players(context, _trait_values(context), {})
        try:
            _rederive(context, added)
            return read()
        finally:
            for pid, key in context[MODEL_KEY]["generated"].items():
                estimated = _GENERATED_CACHE.get((pid, key))
                if estimated is not None and (pid, key) not in _PROSPECT_LAST:
                    while len(_PROSPECT_LAST) >= _PROSPECT_LAST_LIMIT:
                        _PROSPECT_LAST.pop(next(iter(_PROSPECT_LAST)))
                    _PROSPECT_LAST[(pid, key)] = estimated
                dict.pop(_GENERATED_CACHE, (pid, key), None)


def _rebase_offensive_profile_anchors(canonical: dict[str, Any], derived: Mapping[str, Mapping[str, float]]) -> None:
    """Re-anchor observed offensive profiles to the input-derived baseline traits.

    offense.offensive_profile starts from a player's frozen observed rates (e.g. threes per 36) and adjusts by
    each trait's change since its "anchor" value. Anchors were legacy trait values; switching models would
    otherwise read as instant development and distort real observed volumes. After rebasing, only genuine
    development (change from the derived baseline) moves the observed rates. The meta dict is copied so a
    shared canonical universe is never mutated.
    """
    meta = canonical.get("meta") or {}
    profiles = meta.get("offensive_profiles")
    if not profiles:
        return
    rebased = {}
    for pid, profile in profiles.items():
        anchors = profile.get("anchors") if isinstance(profile, dict) else None
        values = derived.get(pid)
        if anchors and values:
            profile = {**profile, "anchors": {k: values.get(k, v) for k, v in anchors.items()}}
        rebased[pid] = profile
    canonical["meta"] = {**meta, "offensive_profiles": rebased}


def _base_inputs(model: Mapping[str, Any]) -> dict[str, dict[str, Any]]:
    return _INPUT_CACHE[model["inputs_key"]]


def _player_base_inputs(model: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    base = _base_inputs(model).get(player_id)
    if base is not None:
        return base
    key = (model.get("generated") or {}).get(player_id)
    return _GENERATED_CACHE.get((player_id, key)) if key else None


def _effective(model: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    """Base (or generated) inputs plus this save's accumulated development, computed on demand.

    Only the small per-input deltas live in the active universe, which gets deep-copied by parts of the game.
    """
    base = _player_base_inputs(model, player_id)
    if base is None:
        return None
    deltas = (model.get("input_deltas") or {}).get(player_id)
    if not deltas:
        return base
    # apply_input_deltas is a pure function of (base inputs, deltas). Base and generated records are cached for the
    # process and never edited (the result is already shared like the base when a player has no deltas), so the
    # result is kept per (base object, delta values) and handed out again. Callers only read these records.
    key = (player_id, tuple(deltas.items()))
    cached = _EFFECTIVE_CACHE.get(key)
    if cached is None or cached[0] is not base:
        cached = (base, apply_input_deltas(base, deltas))
        if len(_EFFECTIVE_CACHE) >= _EFFECTIVE_CACHE_LIMIT:
            _EFFECTIVE_CACHE.pop(next(iter(_EFFECTIVE_CACHE)))
        _EFFECTIVE_CACHE[key] = cached
    return cached[1]


def _rederive(canonical: dict[str, Any], player_ids: Iterable[str]) -> dict[str, dict[str, float]]:
    model = canonical[MODEL_KEY]
    fitted = _FITTED_CACHE[tuple(model["fitted_key"])]
    derived: dict[str, dict[str, float]] = {}
    fitted_key = tuple(model["fitted_key"])
    for pid in {str(p) for p in player_ids}:
        base = _player_base_inputs(model, pid)
        if base is None:
            continue
        # derive_traits is a pure function of (base inputs, this save's deltas, fitted tables). Base and
        # generated input records are cached for the process and never edited, so reuse by identity is exact.
        deltas = (model.get("input_deltas") or {}).get(pid)
        key = (fitted_key, pid, id(base), tuple(sorted(deltas.items())) if deltas else None)
        cached = _DERIVED_CACHE.get(key)
        if cached is None or cached[0] is not base:
            cached = (base, derive_traits(apply_input_deltas(base, deltas) if deltas else base, fitted))
            if len(_DERIVED_CACHE) >= _DERIVED_CACHE_LIMIT:
                _DERIVED_CACHE.pop(next(iter(_DERIVED_CACHE)))
            _DERIVED_CACHE[key] = cached
        derived[pid] = dict(cached[1])
    for trait in canonical.get("traits", []):
        values = derived.get(trait.get("player_id"))
        if values and trait.get("trait_key") in values:
            trait["value"] = values[trait["trait_key"]]
    canonical.pop("_trait_values_by_player", None)
    canonical.pop("_need_feature_cache", None)   # SPEED-1202 (transactions._need_features)
    return derived


def derived_traits_for(model: Mapping[str, Any], player_id: str) -> dict[str, float] | None:
    """derive_traits(_effective(model, player_id), fitted tables), from the same per-(base, deltas) memo _rederive
    uses (SPEED-1202: the AI's development forecasts derived every young player's current ratings again on each
    forecast). A private copy; None for a player without inputs."""
    base = _player_base_inputs(model, player_id)
    if base is None:
        return None
    fitted_key = tuple(model["fitted_key"])
    deltas = (model.get("input_deltas") or {}).get(player_id)
    key = (fitted_key, player_id, id(base), tuple(sorted(deltas.items())) if deltas else None)
    cached = _DERIVED_CACHE.get(key)
    if cached is None or cached[0] is not base:
        cached = (base, derive_traits(apply_input_deltas(base, deltas) if deltas else base, _FITTED_CACHE[fitted_key]))
        if len(_DERIVED_CACHE) >= _DERIVED_CACHE_LIMIT:
            _DERIVED_CACHE.pop(next(iter(_DERIVED_CACHE)))
        _DERIVED_CACHE[key] = cached
    return dict(cached[1])


_ROUTED_CACHE: dict[tuple[Any, ...], tuple[Mapping[str, Any], dict[str, float]]] = {}


def _routed_deltas(base: Mapping[str, Any], trait_deltas: Mapping[str, float]) -> dict[str, float]:
    """route_trait_deltas for a cached (never edited) base record set, kept per (base object, trait deltas).

    Every league rebuild replays the whole season's development for every player; the routing of the same totals
    onto the same base inputs gives the same grade deltas each time."""
    key = (id(base), tuple(trait_deltas.items()))
    cached = _ROUTED_CACHE.get(key)
    if cached is None or cached[0] is not base:
        cached = (base, route_trait_deltas(base, trait_deltas))
        if len(_ROUTED_CACHE) >= _EFFECTIVE_CACHE_LIMIT:
            _ROUTED_CACHE.pop(next(iter(_ROUTED_CACHE)))
        _ROUTED_CACHE[key] = cached
    return cached[1]


def apply_development(canonical: dict[str, Any], totals: Mapping[str, Mapping[str, float]] | None,
                      events: Iterable[Mapping[str, Any]] | None) -> None:
    """Inputs-model replacement for the legacy development-to-traits helpers."""
    model = canonical[MODEL_KEY]
    touched = []
    for pid, trait_deltas in _sum_trait_deltas(totals, events).items():
        base = _player_base_inputs(model, pid)
        if base is None:
            continue
        accumulated = model["input_deltas"].setdefault(pid, {})
        for input_id, delta in _routed_deltas(base, trait_deltas).items():
            accumulated[input_id] = round(accumulated.get(input_id, 0.0) + delta, 6)
        touched.append(pid)
    _rederive(canonical, touched)


def apply_habit_aging(canonical: dict[str, Any], shifts: Mapping[str, float], *, rederive: bool = True) -> list[str]:
    """Set each player's shot-location shift (three_share_shift) for the season being played and return the players
    it changed. The shift is a pure function of his age and seasons played, so it is set, not added, each time the
    league is rebuilt from the save. rederive=False leaves the traits for the caller (the league rebuild sets the
    shifts before development is applied, so one pass derives both; see rederive_players)."""
    model = canonical.get(MODEL_KEY)
    if not model:
        return []
    touched = []
    for pid, shift in shifts.items():
        current = (model["input_deltas"].get(pid) or {}).get(HABIT_AGING_KEY, 0.0)
        if shift == current or _player_base_inputs(model, pid) is None:
            continue
        model["input_deltas"].setdefault(pid, {})[HABIT_AGING_KEY] = shift
        touched.append(pid)
    if touched and rederive:
        _rederive(canonical, touched)
    return touched


def rederive_players(canonical: dict[str, Any], player_ids: Iterable[str]) -> None:
    """Derive these players' traits again from their inputs and this save's deltas."""
    ids = list(player_ids)
    if ids and canonical.get(MODEL_KEY):
        _rederive(canonical, ids)


def uses_inputs_model(canonical: Mapping[str, Any]) -> bool:
    return (canonical.get(MODEL_KEY) or {}).get("mode") == INPUTS_V1


def effective_inputs(canonical: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    """The inputs the engine is currently using for a player (for the new player card)."""
    model = canonical.get(MODEL_KEY) or {}
    return _effective(model, player_id) if model else None
