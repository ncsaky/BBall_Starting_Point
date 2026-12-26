"""Per-body-part injury model (v2), fitted to Basketball Index Injury Tracker evidence.

data/canonical/injury_model_v2.json is built by scripts/build_injury_model.py: for each of 16 body parts (plus illness) a
Poisson model of injuries per game played, from real player-seasons 2015-16..2025-26. Inputs: age, height, weight,
workload (possessions per game), rim pressure, offensive rebounding, conditioning (stamina), center/guard, and the
player's own injury history: recent injuries to the same part (the compounding term) and to other parts, both
fading over about 1.5 years. Each injury draws a diagnosis for the part, then a length from that diagnosis's own real
absences (recent seasons weighted more), so names and durations agree and follow the evidence instead of hand-set
severity bands.
"""
from __future__ import annotations

import bisect
import json
import math
import random
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any, Iterable, Mapping

from .resource_paths import game_resource_root

# Where data/ lives (the checkout, or the packaged app's game folder); resolved once instead of on every lookup.
_PACKAGE_ROOT = game_resource_root()

MODEL_FILE = "data/canonical/injury_model_v2.json"
POSSESSIONS_PER_MINUTE = 2.1      # a player's on-court possessions per minute at a ~101-possession pace
MIN_MINUTES_FOR_EXPOSURE = 4.0    # deep reserves who barely play still get hurt occasionally (Codex INJ)
# The builder anchors the built-in per-part rates to the complete public records for 2023-24 through 2025-26 (every
# injury and illness that cost a regular-season game; INJURY-ANCHOR, 2026-11-21), no longer to the tracker.
# This multiplier defaults to neutral and remains available for the injury season research script.
LEAGUE_RATE_SCALE = 1.0
# How much a real player's recorded injury history counts, against the strength the fit found (1.0). Measured on a
# season the model was not fitted on (STAR-INJURIES, 2026-11-21, scripts/research/injury_history_foldin_check.py): over
# 2025-26, with history from the tracker plus the public 2025-26 stretches, the weight that best predicts who got hurt
# next is 0.65-0.80 depending on the cut date (90% ranges 0.50-0.75, 0.60-0.75, 0.75-0.85); with the tracker alone over
# the whole season it is 0.80 (0.75-0.85). 0.75 sits inside every range. In the seasons the slopes were fitted on
# (2021-22 to 2024-25) the best weight is 0.95-1.0 (TOP30-GAMES, scripts/research/injury_history_weight.py), which is
# partly the fit grading itself. The old 0.55 under-predicted the best players' injuries by 18-23% in both checks.
# The model file's league rates are anchored with this weight (rate_fit.history_weight); rebuild it when this changes.
HISTORY_WEIGHT = 0.75
# How much injuries the game itself draws count. Set so the league's injury rate stays steady over four seasons back
# to back (scripts/research/injury_multiseason_check.py, fixed rosters, spells costing a game per team, seasons 1-4,
# seeds 17 / 29): 0.75 -> 41.5/41.6/39.8/41.7 and 42.9/44.4/44.1/42.9; 0.65 -> 40.1 to 37.7 and 41.9 to 39.7;
# 0.55 -> 39.6 to 35.3 and 41.1 to 37.6. With the 2025-26 history complete the game's own draws need no discount; the
# rate climb that once argued for one (TOP30-GAMES) came from starting the game on the thin 2025-26 tracker season.
# The split stays so the two can be set apart if a persistent frailty trait is added.
SIMULATED_HISTORY_WEIGHT = 0.75
# Events that are real injuries (the real opening-night list) count as real history.
REAL_EVENT_SOURCES = ("src_opening_night_injuries_2026_27",)
# Manual startup scaffolds that mirror a real injury already in the recorded history (Tatum's, Haliburton's and
# Lillard's 2025 Achilles tears, entered as season-long "ankle/foot" absences on 2025-10-21): not counted again.
DUPLICATE_EVENT_SOURCES = ("src_player_health_overrides_v1",)
# Severity labels kept for the existing consumers (GUI, news, AI), now derived from the real duration.
SEVERITY_BY_DAYS = ((3, "day_to_day"), (14, "short"), (42, "medium"), (90, "long"))
# Legacy six-area labels (older saves, prospect medicals, profile tags) -> the closest body parts.
LEGACY_AREA_PARTS = {
    "ankle_foot": ("ankle", "foot", "toe", "achilles"), "knee": ("knee",), "back_core": ("back",),
    "hip_groin": ("hip", "groin"), "shoulder_arm_hand": ("shoulder", "wrist", "hand", "thumb"),
    "head_illness": ("head", "illness"),
}
PART_AREA = {part: area for area, parts in LEGACY_AREA_PARTS.items() for part in parts}
PART_AREA.update({"hamstring": "hip_groin", "quadriceps": "knee", "calf": "ankle_foot"})
PART_LABELS = {"ankle": "Ankle", "knee": "Knee", "back": "Back", "hamstring": "Hamstring", "hip": "Hip", "foot": "Foot",
               "calf": "Calf", "shoulder": "Shoulder", "groin": "Groin", "quadriceps": "Quad", "toe": "Toe",
               "head": "Head", "wrist": "Wrist", "hand": "Hand", "achilles": "Achilles", "thumb": "Thumb",
               "illness": "Illness"}


@lru_cache(maxsize=4)
def _load(path: str) -> dict[str, Any] | None:
    p = Path(path)
    return json.loads(p.read_text()) if path and p.is_file() else None


# Local only (per-player Basketball Index evidence, plus the public 2023-24 to 2025-26 injuries and illnesses the tracker
# lacks; built by scripts/build_injury_model.py). Older files are used, newest first, when v4 has not been built yet:
# v3 (public 2025-26 injuries only), v2 (tracker only).
EVIDENCE_FILE = "data/canonical/injury_player_evidence_v4.json"
FALLBACK_EVIDENCE_FILES = ("data/canonical/injury_player_evidence_v3.json", "data/canonical/injury_player_evidence_v2.json")
EVIDENCE_SUMMARY_KEYS = ("version", "public_history", "public_history_2025_26")


@lru_cache(maxsize=4)
def _load_with_evidence(path: str, evidence_path: str) -> dict[str, Any] | None:
    model = _load(path)
    if model is None:
        return None
    evidence = _load(evidence_path) or {}
    return {**model, **{k: v for k, v in evidence.items() if k not in EVIDENCE_SUMMARY_KEYS}}


def main_checkout(root: str | Path) -> Path | None:
    """The main checkout of the git repository whose linked worktree `root` is, or None. A worktree's `.git` is a file
    pointing at <main>/.git/worktrees/<name>."""
    marker = Path(root) / ".git"
    try:
        text = marker.read_text(encoding="utf-8").strip() if marker.is_file() else ""
    except OSError:
        return None
    if not text.startswith("gitdir:"):
        return None
    gitdir = Path(text[len("gitdir:"):].strip())
    if not gitdir.is_absolute():
        gitdir = (Path(root) / gitdir).resolve()
    return gitdir.parent.parent.parent if gitdir.parent.name == "worktrees" else None


def evidence_file(root: str | Path) -> Path | None:
    """The newest real-injury evidence file under `root`, else under the main checkout when `root` is a git worktree.

    The evidence is local only (Basketball Index data stays on this machine, so it is git-ignored) and a worktree has no
    copy. Before this lookup a run from a worktree silently played with no real injury history: the 2026-11-29
    ten-season run drew 29 injuries a team that cost a game in its first season (real 40.5-45.6) and its injury-prone
    stars stayed healthy, climbing back to the real rate only as the game's own injuries built a history
    (S2-MVP-INJURIES, 2026-12-01)."""
    for base in (Path(root), main_checkout(root)):
        if base is None:
            continue
        for name in (EVIDENCE_FILE, *FALLBACK_EVIDENCE_FILES):
            if (base / name).is_file():
                return base / name
    return None


_WARNED_NO_EVIDENCE: set[str] = set()


def load_model(root: str | Path | None = None) -> dict[str, Any] | None:
    """The fitted model, plus real players' injury history/forecasts/recovery speed when the local evidence file exists."""
    root = Path(root) if root is not None else _PACKAGE_ROOT
    evidence = evidence_file(root)
    if evidence is None and str(root) not in _WARNED_NO_EVIDENCE and (root / MODEL_FILE).exists():
        _WARNED_NO_EVIDENCE.add(str(root))
        import sys
        print(f"WARNING: no real injury history ({EVIDENCE_FILE}) under {root} or its main checkout: injuries will run "
              f"about a quarter low at first and injury-prone players will look healthy.", file=sys.stderr, flush=True)
    return _load_with_evidence(str(root / MODEL_FILE), str(evidence) if evidence is not None else "")


def _parse(value: Any) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def event_part(event: Mapping[str, Any]) -> str:
    """Body part of an injury event (v2 events carry it; legacy area labels map to their first part)."""
    part = str(event.get("body_part") or "")
    if part:
        return part
    area = str(event.get("body_area") or "")
    return area if area in PART_LABELS else (LEGACY_AREA_PARTS.get(area, ("",))[0] or "other")


def simulated_event(event: Mapping[str, Any]) -> bool:
    """True for an injury the game drew itself (not a real recorded one)."""
    return not any(source in REAL_EVENT_SOURCES for source in (event.get("source_ids") or []))


def history_entry(d: date, part: str, simulated: bool) -> tuple:
    """A history entry: (date, part) for a real injury, (date, part, True) for one the game drew, which counts
    SIMULATED_HISTORY_WEIGHT / HISTORY_WEIGHT as much (prior_terms)."""
    return (d, part, True) if simulated else (d, part)


def player_history(model: Mapping[str, Any], player_id: str, events: Iterable[Mapping[str, Any]]) -> list[tuple]:
    """(start date, part[, simulated]) of the player's known injuries: real recent history plus the save's own events.

    Illness stays out (INJURY-ANCHOR, 2026-11-21). Over the three complete public seasons, counting it would predict who
    gets sick next much better (Poisson log-likelihood +31.5) and who gets hurt next a little better (+5.7;
    scripts/research/injury_anchor_measure.py --section illness), but the illness slopes were fit on the tracker, which
    logs few illnesses. Counted in the game, its own illnesses feed back: over four seasons back to back illness rose
    from 7.7 to 12.5 a team (real 5.6-7.0) and all spells from 46.6 to 53.7 (injury_multiseason_check.py, seed 17);
    with illness left out the rate holds (42.4 to 42.7). Revisit once the slopes are refit on complete records."""
    out = []
    for start, part, *_ in (model.get("player_history") or {}).get(player_id, []):
        d = _parse(start)
        if d:
            out.append((d, part))
    seen = {(d, p) for d, p in out}
    for event in events:
        if event.get("player_id") != player_id:
            continue
        if any(source in DUPLICATE_EVENT_SOURCES for source in (event.get("source_ids") or [])):
            continue
        d, part = _parse(event.get("start_date")), event_part(event)
        if d and part and part != "illness" and (d, part) not in seen:
            out.append(history_entry(d, part, simulated_event(event)))
            seen.add((d, part))
    return sorted(out)


def prior_terms(history: list[tuple], on: date, decay_years: float) -> dict[str, float]:
    """Time-decayed history counts per part; the game's own draws count SIMULATED_HISTORY_WEIGHT / HISTORY_WEIGHT."""
    share = SIMULATED_HISTORY_WEIGHT / HISTORY_WEIGHT if HISTORY_WEIGHT else 1.0
    terms: dict[str, float] = {}
    for d, part, *simulated in history:
        if d < on:
            terms[part] = terms.get(part, 0.0) + (share if simulated and simulated[0] else 1.0) * math.exp(
                -((on - d).days / 365.25) / decay_years)
    return terms


def part_hazards(model: Mapping[str, Any], player: Mapping[str, Any], traits: Mapping[str, float], minutes: float,
                 history: list[tuple[date, str]], on: date) -> dict[str, float]:
    """Chance of an injury to each part in one game played (before league calibration and staff/fatigue effects)."""
    std = model["standardization"]
    mean, sd = std["mean"], std["sd"]
    age = float(player.get("age") or 27.0)
    raw = {
        "age": age, "height": float(player.get("height_inches") or 78.0), "weight": float(player.get("weight_lbs") or 215.0),
        "poss_pg": max(0.0, minutes) * POSSESSIONS_PER_MINUTE,
        "rim_pressure": float(traits.get("rim_pressure", 50.0)),
        "offensive_rebounding": float(traits.get("offensive_rebounding", 50.0)),
        "stamina": float(traits.get("stamina_cardio", 50.0)),
    }
    z = {k: (raw[k] - mean[k]) / (sd[k] or 1.0) for k in raw}
    pos = str(player.get("position") or "")
    center = 1.0 if "C" in pos else 0.0
    guard = 1.0 if pos.startswith(("PG", "SG", "G")) else 0.0
    priors = prior_terms(history, on, float(model.get("history_decay_years") or 1.5))
    total_prior = sum(priors.values())
    out = {}
    for part, info in model["parts"].items():
        c = info["coef"]
        same = priors.get(part, 0.0)
        eta = (info["intercept"] + c["age"] * z["age"] + c["age2"] * z["age"] ** 2 + c["height"] * z["height"]
               + c["weight"] * z["weight"] + c["poss_pg"] * z["poss_pg"] + c["rim_pressure"] * z["rim_pressure"]
               + c["offensive_rebounding"] * z["offensive_rebounding"] + c["stamina"] * z["stamina"]
               + c["center"] * center + c["guard"] * guard
               + HISTORY_WEIGHT * (c["prior_same"] * same + c["prior_other"] * (total_prior - same)))
        out[part] = math.exp(max(-20.0, min(2.0, eta)))
    return out


def _days_at(quantiles: list[int], u: float) -> float:
    pos = max(0.0, min(1.0, u)) * (len(quantiles) - 1)
    lo = int(pos)
    hi = min(lo + 1, len(quantiles) - 1)
    return quantiles[lo] + (quantiles[hi] - quantiles[lo]) * (pos - lo)


def sample_recovery(root: str | Path | None, part: str, rng: random.Random) -> dict[str, Any]:
    """A diagnosis for this body part, then days out from that diagnosis's own recovery times, so the two agree."""
    model = load_model(root) or {}
    diagnoses = ((model.get("recovery_summary") or {}).get(part) or {}).get("diagnoses")
    if not diagnoses:
        return {"label": f"{part} injury", "days": 3, "games": 1, "surgery": 0}
    marker, running, case = rng.random() * sum(d["share"] for d in diagnoses), 0.0, diagnoses[-1]
    for row in diagnoses:
        running += row["share"]
        if marker <= running:
            case = row
            break
    days = max(1, int(round(_days_at(case["quantiles"], rng.random()))))
    label = case["label"]
    return {"label": label, "days": days, "games": 0, "surgery": int("surgery" in str(label).lower())}


def recovery_days(part_summary: Mapping[str, Any], points: int = 200) -> Iterable[tuple[int, float]]:
    """(days, probability) over a part's recovery times: `points` evenly spaced draws of every diagnosis, as
    sample_recovery makes them. The probabilities sum to 1."""
    diagnoses = part_summary.get("diagnoses") or []
    total = sum(d["share"] for d in diagnoses) or 1.0
    for row in diagnoses:
        for k in range(points):
            yield max(1, int(round(_days_at(row["quantiles"], (k + 0.5) / points)))), row["share"] / total / points


def typical_diagnosis(model: Mapping[str, Any], part: str, days: int) -> str:
    """The likeliest diagnosis for an absence of about this many days (season-start injuries, whose length is drawn
    first): among the part's diagnoses whose range holds it, the one with the most injuries near that length. A length
    outside every range takes the diagnosis whose range comes closest."""
    diagnoses = ((model.get("recovery_summary") or {}).get(part) or {}).get("diagnoses")
    if not diagnoses:
        return f"{PART_LABELS.get(part, part)} injury"
    low, high = days / 1.4 - 1.0, days * 1.4 + 1.0

    def fit(row: Mapping[str, Any]) -> tuple[float, float, float]:
        q = row["quantiles"]
        gap = max(q[0] / max(1, days), days / max(1, q[-1]), 1.0)   # 1.0 inside the range, larger the further outside
        near = row["share"] * sum(low <= value <= high for value in q) / len(q) if gap == 1.0 else 0.0
        return -gap, near, row["share"]

    return str(max(diagnoses, key=fit)["label"])


# Diagnoses that take no article: "with knee soreness", "with back spasms".
NO_ARTICLE_ENDINGS = ("soreness", "spasms", "inflammation", "tendinitis", "fasciitis", "damage")


def injury_phrase(diagnosis: str) -> str:
    """How a sentence continues after "... miss about 12 games": "with an ankle sprain", "with back spasms",
    "recovering from knee surgery"."""
    text = str(diagnosis or "").strip()
    low = text.lower()
    if low.endswith(" surgery recovery"):
        return f"recovering from {text[:-len(' recovery')]}"
    if low == "flu":
        return "with the flu"
    if low.endswith(NO_ARTICLE_ENDINGS):
        return f"with {text}"
    first = text.split()[0] if text else ""
    initials = len(first) > 1 and first.isupper()   # read letter by letter: "an ACL tear", "an MCL sprain"
    vowel = first[:1].upper() in ("AEFHILMNORSX" if initials else "AEIOU")
    return f"with {'an' if vowel else 'a'} {text}"


def severity_for_days(days: int) -> str:
    for limit, label in SEVERITY_BY_DAYS:
        if days <= limit:
            return label
    return "season_ending" if days > 150 else "long"


def basketball_return_date(start: date, days: int) -> date:
    """Basketball Index counts days out within the basketball calendar; the July-September offseason is skipped."""
    current, left = start, max(0, int(days))
    while True:
        if date(current.year, 7, 1) <= current < date(current.year, 10, 1):
            current = date(current.year, 10, 1)
        season_end = date(current.year + (1 if current.month >= 10 else 0), 7, 1)
        room = (season_end - current).days
        if left <= room:
            return current + timedelta(days=left)
        left -= room
        current = date(season_end.year, 10, 1)


def lasting_effect(model: Mapping[str, Any], label: str | None, part: str) -> float:
    """Evidence-based lasting impact change (RAPM points next season, negative) for this diagnosis, else 0.

    Only diagnoses (or, failing a specific match, body parts) whose Basketball Index long-term estimate has a 90% interval
    entirely below zero count (user decision 2026-11-18)."""
    text = str(label or "").lower()
    specific = [r for r in model.get("lasting_effects") or [] if r.get("level") == "specific"]
    for row in sorted(specific, key=lambda r: -len(str(r.get("bucket") or ""))):
        bucket = str(row.get("bucket") or "").lower()
        if bucket and bucket in text:
            return float(row.get("d_rapm_1y_shrunk") or 0.0)
    return 0.0


# Lasting effects become permanent losses on the four physical ratings. Scale: league spread of overall rating (9.06) vs
# real impact (LEBRON, 1.94) gives 4.67 overall points per impact point; lowering the four physical ratings by 1 lowers
# overall by ~0.30, so one impact point = ~15.7 points on each physical rating (measured 2026-11-18).
LASTING_TRAIT_POINTS_PER_RAPM = 15.7
LASTING_TRAITS = ("foot_speed_lateral_agility", "rim_pressure", "stamina_cardio", "defensive_effort")
STRUCTURAL_WORDS = ("tear", "rupture", "surgery", "fracture")


def lasting_trait_deltas(event: Mapping[str, Any]) -> dict[str, float]:
    """Permanent physical rating changes for an injury with evidence of a lasting decline (empty when none applies).

    Applies to tears, ruptures, fractures and surgeries, or any qualifying diagnosis that kept the player out 14+ days,
    so a minor flare-up with a scary label does not cost ability."""
    change = float(event.get("lasting_rapm_change") or 0.0)
    if change >= 0:
        return {}
    label = str(event.get("diagnosis") or "").lower()
    if not (any(word in label for word in STRUCTURAL_WORDS) or int(event.get("surgery") or 0)
            or int(event.get("expected_days_missed") or 0) >= 14):
        return {}
    return {trait: round(change * LASTING_TRAIT_POINTS_PER_RAPM, 3) for trait in LASTING_TRAITS}


# Return-to-minutes ramp: the coach's planned cut in the first game back, by games missed, fading to full minutes
# over 6-10 games. The head coach's rotation management decides how closely it is followed: an average coach follows
# it, a poor one rushes players back, a strong one is slightly more careful. Targets: minutes in the first game back
# and over the first five, against the five games before the absence, in real 2025-26 box scores (players at 15+
# minutes: -7%/-7% after 2 games out, -14%/-9% after 3-5, -19%/-15% after 6-10, -26%/-22% after 11-20, -34%/-30%
# after 21+; Basketball Index's injury-only version is a little smaller: -7%, -10%, -16%, -21%, -30% first game).
# The planned cut is larger than the measured one because teammates' minutes are renormalized around it.
RETURN_FIRST_GAME_DROP = ((1, 0.02), (2, 0.10), (5, 0.16), (10, 0.25), (20, 0.32), (10_000, 0.42))


def return_ramp_length(absence_games: int) -> int:
    return 6 if absence_games <= 5 else 8 if absence_games <= 10 else 10


def return_minutes_multiplier(absence_games: int, games_since_return: int, rotation_star: float = 3.0) -> float:
    if absence_games <= 0:
        return 1.0
    length = return_ramp_length(absence_games)
    if games_since_return >= length:
        return 1.0
    drop = next(value for limit, value in RETURN_FIRST_GAME_DROP if absence_games <= limit)
    careful = max(0.5, min(1.3, 1.0 + 0.2 * (float(rotation_star) - 3.0)))
    return round(1.0 - drop * careful * (1.0 - games_since_return / length), 4)


# ---- When the injury happens, and rust after it (INJURY-REST, 2026-11-19) ------------------------------------------
# An injury drawn from a game's minutes happens in that game or is found after it (soreness the next morning); either
# way the player plays that game and the absence starts with the next one. Basketball Index measures days out from that
# first missed game (INJURIES-2: health.injury_return_date), so the return date is that game plus the drawn days. The
# share that happen during play, by days
# out (interpolated on log days): fitted so the minutes played in the last game before an absence, and regulars'
# early exits (under half their usual minutes in a close game: 0.9% real), match real 2025-26 box scores
# (output/injury-rest/). Illness is never an in-game exit.
IN_GAME_SHARE_BY_DAYS = ((1, 0.15), (3, 0.20), (8, 0.28), (15, 0.45), (25, 0.55), (60, 0.70), (150, 0.80))


def in_game_share(days: int, part: str) -> float:
    if part == "illness":
        return 0.0
    points = IN_GAME_SHARE_BY_DAYS
    d = max(float(days), float(points[0][0]))
    if d >= points[-1][0]:
        return points[-1][1]
    for (lo, lo_v), (hi, hi_v) in zip(points, points[1:]):
        if d <= hi:
            t = (math.log(d) - math.log(lo)) / (math.log(hi) - math.log(lo))
            return lo_v + (hi_v - lo_v) * t
    return points[-1][1]


# Rust: a small in-game rating penalty for the first games back, by games missed (rust points; 0.08 rating points
# each, sim.RUST_PENALTY_PER_POINT). It fades by RUST_DECAY_PER_GAME with each game played (an average performance
# staff; a better recovery planner clears it faster), not by calendar days, so a player returning after a long layoff
# always carries it into his first game. Real 2025-26 returns score about 1-6% fewer points per minute over the first
# three games after missing 3+ games (noisy) and Basketball Index's true-shooting change is small (-0.5 to -1.1 points
# after 2-5 games, intervals spanning zero), so the effect is kept small: at most 1.6 rating points, gone within three
# games. The bigger, well-measured return effect is the minutes limit below.
RUST_BY_GAMES_MISSED = ((1, 0.0), (2, 4.0), (5, 8.0), (10, 12.0), (20, 16.0), (10_000, 20.0))
RUST_DECAY_PER_GAME = 7.5


def return_rust(absence_games: int) -> float:
    if absence_games <= 0:
        return 0.0
    return next(value for limit, value in RUST_BY_GAMES_MISSED if absence_games <= limit)


@lru_cache(maxsize=32)
def _mean_games_out(path: str, part: str) -> float:
    model = _load(path) or {}
    summary = (model.get("recovery_summary") or {}).get(part) or {}
    if not summary.get("diagnoses"):
        return 2.0
    # The engine's days-to-games conversion (health.injury_return_date): Basketball Index's two days per game missed.
    return sum((days // 2) * weight for days, weight in recovery_days(summary))


def expected_injury_games_82(model: Mapping[str, Any], player: Mapping[str, Any], traits: Mapping[str, float], minutes: float,
                             history: list[tuple[date, str]], on: date, root: str | Path | None = None) -> float:
    """Games a player is expected to miss to injury over 82 team games under the v2 model (before staff effects)."""
    root = Path(root) if root is not None else _PACKAGE_ROOT
    hazards = part_hazards(model, player, traits, minutes, history, on)
    path = str(root / MODEL_FILE)
    return 82.0 * LEAGUE_RATE_SCALE * sum(h * _mean_games_out(path, part) for part, h in hazards.items())


def health_risk_scores(canonical: Mapping[str, Any], legacy_scores: Mapping[str, float]) -> dict[str, float]:
    """AI injury-risk scores from the v2 model, placed on the legacy score's scale by league rank.

    The AI's thresholds were written for the old 0-34 score, so each player's v2 expected injury games are ranked across
    the league and given the legacy score at the same rank (same technique as impact_value). Only the ordering comes
    from the new model."""
    model = load_model()
    if not model or len(legacy_scores) < 30:
        return dict(legacy_scores)
    from datetime import date as _date
    on = _parse((canonical.get("meta") or {}).get("current_date")) or _date(2026, 10, 20)
    by_player: dict[str, list] = {}
    for event in canonical.get("injury_events", []):
        if event.get("player_id"):
            by_player.setdefault(event["player_id"], []).append(event)
    traits: dict[str, dict[str, float]] = {}
    for row in canonical.get("traits", []):
        if row.get("trait_key") in ("rim_pressure", "offensive_rebounding", "stamina_cardio"):
            traits.setdefault(row["player_id"], {})[row["trait_key"]] = float(row.get("value") or 50.0)
    expected = {}
    for player in canonical.get("players", []):
        pid = player.get("id")
        if pid not in legacy_scores:
            continue
        # An injured player is projected for 0 minutes while he is out; his exposure is the minutes he plays when healthy
        # (_trade_value_minutes_projection, as the rest-day rules read it). Reading today's 0 ranked a player out for the
        # season as the league's least exposed, so the AI's lowest injury risk (AI-PLAYER-VALUE, 2026-11-30).
        minutes = max(MIN_MINUTES_FOR_EXPOSURE,
                      float(player.get("_trade_value_minutes_projection") or player.get("minutes_projection") or 0.0))
        history = player_history(model, pid, by_player.get(pid, []))
        expected[pid] = expected_injury_games_82(model, player, traits.get(pid, {}), minutes, history, on)
    if not expected:
        return dict(legacy_scores)

    def ranks(values: Mapping[str, float]) -> dict[str, float]:
        ordered = sorted(values.values())
        n = len(ordered)
        return {pid: (bisect.bisect_left(ordered, v) + bisect.bisect_right(ordered, v) - 1) / 2.0 / max(1, n - 1)
                for pid, v in values.items()}

    model_rank = ranks(expected)
    # Basketball Index's 2026-27 forecast for real players (validated: rank r 0.66 vs outcomes) gets 70% weight in the
    # first season, halving each later season; our model (r 0.52 vs those forecasts) carries the rest and all generated players.
    forecast = {pid: float(v) for pid, v in (model.get("player_forecast_2026_27") or {}).items() if pid in expected}
    forecast_rank = ranks(forecast) if len(forecast) >= 30 else {}
    seasons_on = max(0, on.year - 2026 - (1 if on.month < 7 else 0))
    weight = 0.7 * 0.5 ** seasons_on
    blended = {pid: (1 - weight) * r + weight * forecast_rank[pid] if pid in forecast_rank else r for pid, r in model_rank.items()}
    final_rank = ranks(blended)
    target = sorted(legacy_scores[pid] for pid in expected)
    n = len(target)
    return {pid: round(target[min(n - 1, max(0, int(round(r * (n - 1)))))], 3) for pid, r in final_rank.items()}


# ---- Body map for the player card (2026-11-19) --------------------------------------------------------------------
BODY_MAP_TRAITS = ("rim_pressure", "offensive_rebounding", "stamina_cardio")
BODY_MAP_BASELINE_MPG = 20.0       # "typical rotation player" baseline: league players projected for 20+ minutes
_BASELINE_CACHE: dict[tuple, dict[str, float]] = {}


_LOOKUP_CACHE: dict[tuple, tuple[dict[str, dict[str, float]], dict[str, list]]] = {}


def _league_lookups(canonical: Mapping[str, Any]) -> tuple[dict[str, dict[str, float]], dict[str, list]]:
    """Body-map traits and injury events by player, built once per league state (tables call this per row)."""
    rows, events = canonical.get("traits", []), canonical.get("injury_events", [])
    key = (id(rows), len(rows), id(events), len(events))
    cached = _LOOKUP_CACHE.get(key)
    if cached is not None:
        return cached
    traits: dict[str, dict[str, float]] = {}
    for row in rows:
        if row.get("trait_key") in BODY_MAP_TRAITS:
            traits.setdefault(str(row["player_id"]), {})[row["trait_key"]] = float(row.get("value") or 50.0)
    by_player: dict[str, list] = {}
    for event in events:
        if event.get("player_id"):
            by_player.setdefault(str(event["player_id"]), []).append(event)
    if len(_LOOKUP_CACHE) >= 4:
        _LOOKUP_CACHE.clear()
    _LOOKUP_CACHE[key] = (traits, by_player)
    return traits, by_player


def _games_by_part(model, path, player, traits, minutes, history, on) -> dict[str, float]:
    hazards = part_hazards(model, player, traits, minutes, history, on)
    raw = {part: 82.0 * LEAGUE_RATE_SCALE * h * _mean_games_out(path, part) for part, h in hazards.items()}
    # A hurt player can't be hurt again: the raw figure (rate x whole-absence length, as if he were always available)
    # overstated what the season sim loses. Scaling by the share of the season he is available (steady state,
    # 1 / (1 + raw / 82)) brings rotation players' average to the sim's (2026-12-02, MISSED-GAMES-1202).
    share = 1.0 / (1.0 + sum(raw.values()) / 82.0)
    return {part: value * share for part, value in raw.items()}


def role_minutes(player: Mapping[str, Any]) -> float:
    """Minutes a game the outlook assumes: the player's current role, or his normal role when the current target is
    low (benched or injured), so the map describes his body rather than this week's rotation."""
    current = float(player.get("minutes_projection") or 0.0)
    normal = min(36.0, float(player.get("prior_minutes") or 0.0) / 82.0)
    return round(max(MIN_MINUTES_FOR_EXPOSURE, current, normal), 1)


def body_risk_map(canonical: Mapping[str, Any], player: Mapping[str, Any], health_state: Mapping[str, Any] | None = None,
                  root: str | Path | None = None) -> dict[str, Any] | None:
    """Per-body-part injury outlook for the player card, straight from the injury model the sim uses.

    For each part: games this player is expected to miss per 82 team games from injuries there (the sim's own
    per-game chance at his projected minutes x the real recovery-time distribution), and how that compares with a
    typical rotation player. A current injury is flagged on its part."""
    model = load_model(root)
    if not model:
        return None
    root = Path(root) if root is not None else _PACKAGE_ROOT
    path = str(root / MODEL_FILE)
    on = _parse((canonical.get("meta") or {}).get("current_date")) or date(2026, 10, 20)
    events = canonical.get("injury_events", [])
    traits, events_by_player = _league_lookups(canonical)
    key = (path, on.isoformat(), len(canonical.get("players", [])), len(events))
    baseline = _BASELINE_CACHE.get(key)
    if baseline is None:
        by_player = events_by_player
        totals: dict[str, float] = {}
        count = 0
        for other in canonical.get("players", []):
            minutes = float(other.get("minutes_projection") or 0.0)
            if not other.get("team_id") or minutes < BODY_MAP_BASELINE_MPG:
                continue
            pid = str(other.get("id"))
            games = _games_by_part(model, path, other, traits.get(pid, {}), minutes,
                                   player_history(model, pid, by_player.get(pid, [])), on)
            for part, value in games.items():
                totals[part] = totals.get(part, 0.0) + value
            count += 1
        baseline = {part: value / max(1, count) for part, value in totals.items()}
        if len(_BASELINE_CACHE) > 8:
            _BASELINE_CACHE.clear()
        _BASELINE_CACHE[key] = baseline
    pid = str(player.get("id"))
    minutes = role_minutes(player)
    history = player_history(model, pid, events_by_player.get(pid, []))
    games = _games_by_part(model, path, player, traits.get(pid, {}), minutes, history, on)
    state = health_state or {}
    current = ""
    if state.get("current_injury_id"):
        current = str(state.get("current_injury_part") or "")
        if not current:   # injuries seeded from real data carry an area on the event, not a part on the state
            event = next((e for e in events_by_player.get(pid, []) if e.get("id") == state.get("current_injury_id")), None)
            current = event_part(event) if event else ""
    recent = {}
    for d, part, *_ in history:
        if d <= on and (on - d).days <= 3 * 365:
            recent[part] = recent.get(part, 0) + 1
    parts = []
    for part, value in sorted(games.items(), key=lambda kv: -kv[1]):
        base = baseline.get(part) or 0.0
        parts.append({"part": part, "label": PART_LABELS.get(part, part.title()), "expected_games": round(value, 2),
                      "typical_games": round(base, 2), "relative": round(value / base, 2) if base > 0 else None,
                      "recent_injuries": recent.get(part, 0), "current": part == current})
    return {"parts": parts, "expected_games_total": round(sum(games.values()), 1),
            "typical_games_total": round(sum(baseline.values()), 1), "minutes_basis": round(minutes, 1),
            "current_part": current or None,
            "current_label": (state.get("current_injury_label") or PART_LABELS.get(current, current)) if current else None}


def compact_body_map(body: Mapping[str, Any] | None, highlight: str | None = None) -> dict[str, Any] | None:
    """Small form of body_risk_map for tables: [part, expected games, vs typical] per part, plus the injured part."""
    if not body:
        return None
    return {"p": [[row["part"], row["expected_games"], row["relative"]] for row in body["parts"]],
            "c": highlight or body.get("current_part"), "t": body["expected_games_total"], "y": body["typical_games_total"]}
