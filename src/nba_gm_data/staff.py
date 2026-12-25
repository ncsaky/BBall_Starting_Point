from __future__ import annotations

import math
import random
from copy import deepcopy
from typing import Any

from . import faces
from .coach_review import (IN_SEASON_MIN_GAMES, firing_reason, head_coach_firing_chance, in_season_gap, lost_wins_by_team,
                           note_departures, record_coach_titles, remember_review, review_context, team_review)
from .faces import draw_staff_identity
from .schema import TransactionLog, to_plain
from .staff_lifecycle import (
    initialize_staff_bio, staff_bio_evidence, staff_person_id, staff_retires_after_season, staff_win_expectations,
    _regular_season_service,
)
from .utils import clamp, normalize_name as evidence_name, stable_id


STAFF_SLOTS = [
    "head_coach",
    "development_lead",
    "scouting_lead",
    "performance_lead",
]

VOLATILE_STAFF_SLOTS = {"head_coach", "development_lead", "scouting_lead", "performance_lead"}

ROLE_LABELS = {
    "head_coach": "Head Coach",
    "offensive_coordinator": "Offensive Coordinator",
    "defensive_coordinator": "Defensive Coordinator",
    "development_lead": "Development Lead",
    "scouting_lead": "Scouting Lead",
    "performance_lead": "Performance Lead",
}

ROLE_EFFECTS = {
    "head_coach": "Game-plan minutes and easing players back from injury (rotation management), player buy-in and development (player relations), in-game and playoff edge (game management).",
    "offensive_coordinator": "Shot quality of the scheme, plus boosts that grow with shooters on the floor (spacing design) and with a primary creator (creator usage).",
    "defensive_coordinator": "Coverage scheme, hiding and targeting matchups, and fewer fouls and breakdowns (discipline).",
    "development_lead": "Monthly player growth: overall rate, young-player growth, and which skills improve fastest.",
    "scouting_lead": "Narrows draft scouting fog: less noise on prospect grades, especially international prospects.",
    "performance_lead": "Lower injury odds, less fatigue, shorter absences and faster return from post-injury rust.",
}

# The original twelve-by-twelve name grid. It no longer names anyone (staff_names.py does, by gender); its two
# draws still key each generated candidate's id, so contracts, ages and the rest of every candidate are unchanged.
FIRST_NAMES = [
    "Andre",
    "Caleb",
    "Damon",
    "Elliot",
    "Gabe",
    "Isaiah",
    "Julian",
    "Marcus",
    "Nolan",
    "Quentin",
    "Reid",
    "Theo",
]

LAST_NAMES = [
    "Bennett",
    "Coleman",
    "Ellis",
    "Foster",
    "Hayes",
    "Lang",
    "Mercer",
    "Porter",
    "Reed",
    "Sullivan",
    "Turner",
    "Wallace",
]

SLOT_ARCHETYPES = {
    "head_coach": ["culture setter", "rotation tactician", "scheme balancer"],
    "offensive_coordinator": ["spacing architect", "creator optimizer", "shot-quality designer"],
    "defensive_coordinator": ["coverage technician", "matchup planner", "discipline teacher"],
    "development_lead": ["prospect builder", "mechanics teacher", "confidence developer"],
    "scouting_lead": ["upside detector", "risk modeler", "global talent scout"],
    "performance_lead": ["availability planner", "conditioning specialist", "recovery coordinator"],
}

SLOT_SKILLS = {
    "head_coach": ["rotation_management", "locker_room", "scheme_balance"],
    "offensive_coordinator": ["shot_quality", "spacing_design", "player_usage"],
    "defensive_coordinator": ["coverage_design", "matchup_adjustment", "discipline"],
    "development_lead": ["skill_development", "prospect_patience", "feedback_clarity"],
    "scouting_lead": ["talent_eval", "risk_modeling", "international_coverage"],
    "performance_lead": ["injury_prevention", "conditioning", "recovery_planning"],
}

COORDINATOR_SLOTS = ("offensive_coordinator", "defensive_coordinator")

# The staff model's no-effect rating: save.star_rating turns a 60 rating into 3 stars, and sim.staff_coach_effect
# gives 3 stars (league average) no effect on either end.
NEUTRAL_STAFF_RATING = 60.0
COORDINATOR_KEEP_GRADE = 60.0
COACHING_SLOTS = ("head_coach",)

# ONE-COACH (PASS17): there are no coordinator jobs; the assistants are part of the head coach and add nothing of their
# own. COORDINATOR_SLOTS stays only for the league data, which still lists those jobs.
MARKET_ASK_SPREAD = 0.9          # millions either way on a market head coach's price
MARKET_ASK_RANGE = (6.8, 12.7)    # the spread never takes a price outside what the market asked before it
ASSISTANT_CITIES = ("Atlanta", "Boston", "Brooklyn", "Charlotte", "Chicago", "Cleveland", "Dallas", "Denver", "Detroit",
                    "Golden State", "Houston", "Indiana", "Los Angeles", "Memphis", "Miami", "Milwaukee", "Minnesota",
                    "New Orleans", "New York", "Oklahoma City", "Orlando", "Philadelphia", "Phoenix", "Portland",
                    "Sacramento", "San Antonio", "Toronto", "Utah", "Washington")


def market_ask_spread(seed: int, key: str) -> float:
    """A head coach's own idea of their price, so equal grades do not all ask the same."""
    return random.Random(f"{seed}:ask:{key}").uniform(-MARKET_ASK_SPREAD, MARKET_ASK_SPREAD)


def neutral_starting_coordinator(record: dict[str, Any]) -> dict[str, Any]:
    """Start a new save's offensive or defensive coordinator at neutral ratings (NEUTRAL-COORDINATORS, 2026-11-21).

    The starting coordinators are generated per team, not scouted, and on real 2025-26 teams their made-up ratings
    pushed results against both the betting market and real results (docs/agents/tasks/odds-coach.md). User decision
    2026-11-21: no real coordinators needed, so every starting coordinator's effect ratings are neutral. Name,
    archetype, personality and age stay; coordinators hired later from the market can still be better or worse."""
    if record.get("slot") not in COORDINATOR_SLOTS:
        return record
    keys = set(SLOT_SKILLS[record["slot"]]) | set(record.get("skill_traits") or {})
    record["skill_traits"] = {key: NEUTRAL_STAFF_RATING for key in sorted(keys)}
    record["starting_ratings"] = "neutral"
    note = "Starting coordinator ratings are neutral (no evidence-based ratings for real coordinators)."
    if note not in str(record.get("notes") or ""):
        record["notes"] = f"{record.get('notes') or ''} {note}".strip()
    return record


HEAD_COACH_REPUTATION_GRADES = {
    "steve kerr": 93.0,
    "erik spoelstra": 92.0,
    "rick carlisle": 88.0,
    "tyronn lue": 86.0,
    "joe mazzulla": 85.0,
    "mark daigneault": 85.0,
    "ime udoka": 83.0,
    "mike brown": 80.0,
    "j.b. bickerstaff": 78.0,
    "jb bickerstaff": 78.0,
    "chris finch": 78.0,
    "nick nurse": 77.0,
    "jason kidd": 76.0,
    "doc rivers": 74.0,
    "kenny atkinson": 73.0,
    "quin snyder": 72.0,
    "jamahl mosley": 71.0,
    "charles lee": 69.0,
    "david adelman": 68.0,
    "chauncey billups": 66.0,
    "jj redick": 65.0,
    "billy donovan": 65.0,
    "willie green": 63.0,
    "darko rajakovic": 62.0,
    "darko rajaković": 62.0,
    "will hardy": 61.0,
    "mitch johnson": 60.0,
    "tuomas iisalo": 59.0,
    "doug christie": 58.0,
    "brian keefe": 57.0,
    "jordi fernandez": 56.0,
    "jordi fernández": 56.0,
    "jordan ott": 55.0,
    # 2026 offseason hires (added 2026-11-19). Placed between the graded coaches next to them in Fadeaway World's
    # 2026-27 preseason ranking of all 30 head coaches (Eddie Bitar, 2026-08-16): Jenkins 19th (Atkinson 18th, Mosley
    # 20th), Nori 22nd (Lee 21st, Rajakovic 23rd), Splitter 24th (Rajakovic, Christie 25th), May 29th and Sweeney 30th
    # (below Iisalo 28th and Fernandez 27th, the lowest graded neighbors).
    "taylor jenkins": 72.0,
    "micah nori": 65.5,
    "tiago splitter": 60.0,
    "dusty may": 54.0,
    "sean sweeney": 53.0,
}


# Star workload (SMART-MINUTES, 2026-11-19): how many more (or fewer) minutes a head coach plans for his two best
# players than an average coach. Measured from real team-seasons 2021-22 to 2025-26 (the top two minute-getters'
# minutes per game above that season's league average, for each coach's teams), each coach's average shrunk toward
# zero by how many seasons he has (output/smart-minutes/coach_trait.py). Between coaches the true spread is about 1.7
# minutes; one season varies about 1.25 minutes around a coach's norm. A coach not listed draws from that spread.
HEAD_COACH_STAR_WORKLOAD = {
    "nick nurse": 2.77,
    "jj redick": 1.67,
    "david adelman": 1.62,
    "ime udoka": 1.44,
    "quin snyder": 1.29,
    "joe mazzulla": 1.27,
    "mike brown": 0.83,
    "chris finch": 0.82,
    "jason kidd": 0.68,
    "billy donovan": 0.5,
    "tyronn lue": 0.48,
    "jamahl mosley": 0.42,
    "darko rajakovic": -0.04,
    "darko rajaković": -0.04,
    "erik spoelstra": -0.1,
    "jordan ott": -0.38,
    "chauncey billups": -0.4,
    "will hardy": -0.42,
    "jb bickerstaff": -0.49,
    "charles lee": -0.85,
    "mark daigneault": -0.97,
    "kenny atkinson": -0.97,
    "mitch johnson": -1.31,
    "jordi fernandez": -1.53,
    "jordi fernández": -1.53,
    "doug christie": -1.55,
    "rick carlisle": -1.56,
    "steve kerr": -2.04,
    "tuomas iisalo": -2.08,
    "taylor jenkins": -2.31,
    "brian keefe": -2.7,
}
STAR_WORKLOAD_SPREAD = 1.66
STAR_WORKLOAD_LIMIT = 3.5
# Shown on the 0-100 coach-trait scale: 50 is an average coach, each 12 points one minute a game for each star.
STAR_WORKLOAD_POINTS = 12.0


def star_workload_score(minutes: float) -> float:
    return round(clamp(50.0 + STAR_WORKLOAD_POINTS * float(minutes), 0.0, 100.0), 1)


def star_workload_minutes_from_score(score: float) -> float:
    return (float(score) - 50.0) / STAR_WORKLOAD_POINTS


def default_star_workload(staff: dict[str, Any]) -> float:
    """A real coach's measured value; anyone else draws from the measured spread (fixed per person)."""
    measured = HEAD_COACH_STAR_WORKLOAD.get(normalize_name(staff.get("name") or ""))
    if measured is not None:
        return measured
    rng = random.Random(f"star-workload:{staff_person_id(staff)}")
    return round(clamp(rng.gauss(0.0, STAR_WORKLOAD_SPREAD), -STAR_WORKLOAD_LIMIT, STAR_WORKLOAD_LIMIT), 2)


def coach_star_workload(staff: dict[str, Any] | None) -> float:
    """Minutes a game this head coach plans for each of his two best players, above an average coach."""
    if not staff or (staff.get("slot") or staff.get("role")) != "head_coach":
        return 0.0
    stored = (staff.get("personality_traits") or {}).get("star_workload")
    if stored is not None:
        return star_workload_minutes_from_score(stored)
    return default_star_workload(staff)


def ensure_star_workload(staff: dict[str, Any]) -> None:
    """Record a head coach's star workload with his working-style traits (shown on his card, used by the engine)."""
    if (staff.get("slot") or staff.get("role")) != "head_coach":
        return
    personality = staff.setdefault("personality_traits", {})
    if personality.get("star_workload") is None:
        personality["star_workload"] = star_workload_score(default_star_workload(staff))


def star_workload_text(minutes: float) -> str:
    if abs(minutes) < 0.25:
        return "Plays his two best players about as much as an average coach."
    more = "more" if minutes > 0 else "fewer"
    style = "Rides his stars" if minutes > 0 else "Limits his stars' minutes"
    return f"{style}: plans about {abs(minutes):.1f} {more} minutes a game for each of his two best players than an average coach."


# Rotation depth (COACH-DEPTH, 2026-11-30): how many more (or fewer) players a night a head coach plays at least five
# minutes, than an average coach. Measured from the real 2023-24 to 2025-26 regular seasons (data/research/
# rotation_evidence.json coach_comparison.team_seasons: players with 5+ minutes per game above that season's league
# average, for each coach's teams), each coach's average shrunk toward zero by how many seasons he has
# (output/coach-depth/coach_trait.py). Between coaches the true spread is about 0.29 players; one season varies about
# 0.29 around a coach's norm. A coach not listed draws from that spread.
HEAD_COACH_ROTATION_DEPTH = {
    "mark daigneault": 0.55,
    "steve kerr": 0.49,
    "jamahl mosley": 0.39,
    "rick carlisle": 0.31,
    "gregg popovich": 0.29,
    "charles lee": 0.27,
    "monty williams": 0.18,
    "kenny atkinson": 0.16,
    "jason kidd": 0.15,
    "jb bickerstaff": 0.15,
    "jordi fernandez": 0.13,
    "jordi fernández": 0.13,
    "will hardy": 0.09,
    "jordan ott": 0.08,
    "michael malone": 0.06,
    "mike budenholzer": 0.06,
    "mitch johnson": 0.06,
    "tyronn lue": 0.04,
    "brian keefe": 0.02,
    "darko rajakovic": 0.01,
    "darko rajaković": 0.01,
    "mike brown": 0.0,
    "tuomas iisalo": -0.02,
    "nick nurse": -0.03,
    "ime udoka": -0.08,
    "willie green": -0.08,
    "billy donovan": -0.1,
    "frank vogel": -0.1,
    "taylor jenkins": -0.13,
    "doug christie": -0.14,
    "steve clifford": -0.16,
    "joe mazzulla": -0.17,
    "jj redick": -0.19,
    "chauncey billups": -0.19,
    "doc rivers": -0.21,
    "david adelman": -0.21,
    "darvin ham": -0.22,
    "erik spoelstra": -0.32,
    "quin snyder": -0.34,
    "chris finch": -0.41,
    "tom thibodeau": -0.65,
}
ROTATION_DEPTH_SPREAD = 0.29
ROTATION_DEPTH_LIMIT = 0.9
# Shown on the 0-100 coach-trait scale: 50 is an average coach, each 40 points one more player a night.
ROTATION_DEPTH_POINTS = 40.0


def rotation_depth_score(players: float) -> float:
    return round(clamp(50.0 + ROTATION_DEPTH_POINTS * float(players), 0.0, 100.0), 1)


def rotation_depth_from_score(score: float) -> float:
    return (float(score) - 50.0) / ROTATION_DEPTH_POINTS


def default_rotation_depth(staff: dict[str, Any]) -> float:
    """A real coach's measured value; anyone else draws from the measured spread (fixed per person)."""
    measured = HEAD_COACH_ROTATION_DEPTH.get(normalize_name(staff.get("name") or ""))
    if measured is not None:
        return measured
    rng = random.Random(f"rotation-depth:{staff_person_id(staff)}")
    return round(clamp(rng.gauss(0.0, ROTATION_DEPTH_SPREAD), -ROTATION_DEPTH_LIMIT, ROTATION_DEPTH_LIMIT), 2)


def coach_rotation_depth(staff: dict[str, Any] | None) -> float:
    """Players a night with 5+ minutes under this head coach, above an average coach."""
    if not staff or (staff.get("slot") or staff.get("role")) != "head_coach":
        return 0.0
    stored = (staff.get("personality_traits") or {}).get("rotation_depth")
    if stored is not None:
        return rotation_depth_from_score(stored)
    return default_rotation_depth(staff)


def ensure_rotation_depth(staff: dict[str, Any]) -> None:
    """Record a head coach's rotation depth with his working-style traits (shown on his card, used by the engine)."""
    if (staff.get("slot") or staff.get("role")) != "head_coach":
        return
    personality = staff.setdefault("personality_traits", {})
    if personality.get("rotation_depth") is None:
        personality["rotation_depth"] = rotation_depth_score(default_rotation_depth(staff))


def rotation_depth_text(players: float) -> str:
    if abs(players) < 0.1:
        return "Uses about as many players a night as an average coach."
    more = "more" if players > 0 else "fewer"
    style = "Plays a deep bench" if players > 0 else "Shortens his rotation"
    return f"{style}: about {abs(players):.1f} {more} players a night get real minutes than with an average coach."


# Veteran trust and defence-or-scoring (PASS81-COACH-PLAN): close-call habits of the user's coach view only, each -1 to 1
# (positive: veterans; defence). A coach's stored trait wins.
#
# Veteran trust is for made-up coaches only: the real record repeats for a coach who stays with his team, and four
# coaches who changed teams are too few to show whether it follows the coach (scripts/research/pass81_habits.py).
# The made-up spread is a design choice, not a measurement.
VETERAN_TRUST_SPREAD = 0.3
# Defence or scoring, real coaches: 2021-22 to 2025-26, the slope of a coach's extra minutes on players' earlier-season
# defensive minus offensive box plus-minus, shrunk, over twice the spread between coaches, then halved; only coaches
# with three or more measured seasons (scripts/research/pass81_lean.py). The held-out test cannot separate a coach from
# his team: season to season the lean repeats at .40 with the same coach (68 pairs) and at .36 when the team changed
# coaches (20 pairs). Half strength is a design choice.
HEAD_COACH_DEFENSE_LEAN = {
    "jamahl mosley": 0.38, "mark daigneault": 0.32, "erik spoelstra": 0.23, "rick carlisle": 0.19, "jason kidd": 0.12,
    "chris finch": 0.11, "steve kerr": 0.04, "ime udoka": 0.04, "quin snyder": 0.03, "taylor jenkins": -0.07,
    "billy donovan": -0.08, "chauncey billups": -0.1, "jb bickerstaff": -0.14, "will hardy": -0.15,
    "darko rajakovic": -0.15, "darko rajaković": -0.15, "joe mazzulla": -0.17, "tyronn lue": -0.19,
    "nick nurse": -0.23, "mike brown": -0.31,
}
# Made-up coaches: a design choice.
DEFENSE_LEAN_SPREAD = 0.4


def made_up_coach(staff: dict[str, Any]) -> bool:
    """Created by the game, not a real person (a real coach the measurements don't cover gets no invented habit).
    Real coaches carry the same seed source as made-up ones; faces.is_real_staff is what tells them apart."""
    from .faces import is_real_staff
    return not is_real_staff(staff) and "src_gameplay_staff_seed_v1" in (staff.get("source_ids") or [])


def _close_call_lean(staff: dict[str, Any] | None, trait: str, measured: dict[str, float], spread: float) -> float:
    if not staff or (staff.get("slot") or staff.get("role")) != "head_coach":
        return 0.0
    stored = (staff.get("personality_traits") or {}).get(trait)
    if stored is not None:
        return clamp(float(stored), -1.0, 1.0)
    name = normalize_name(staff.get("name") or "")
    if name in measured:
        return measured[name]
    if not made_up_coach(staff):
        return 0.0
    rng = random.Random(f"{trait}:{staff_person_id(staff)}")
    return round(clamp(rng.gauss(0.0, spread), -1.0, 1.0), 2)


def coach_veteran_trust(staff: dict[str, Any] | None) -> float:
    return _close_call_lean(staff, "veteran_trust", {}, VETERAN_TRUST_SPREAD)


def coach_defense_lean(staff: dict[str, Any] | None) -> float:
    return _close_call_lean(staff, "defense_lean", HEAD_COACH_DEFENSE_LEAN, DEFENSE_LEAN_SPREAD)


def initialize_save_staff_slots(canonical: dict[str, Any], seed: int,
                                shares: dict[str, float] | None = None) -> list[dict[str, Any]]:
    """The opening staffs. shares: filled with each team's coordinator salaries, which leave its staff budget."""
    slots: list[dict[str, Any]] = []
    evidence = staff_bio_evidence(canonical)
    head_names = {
        staff["team_id"]: staff["name"]
        for staff in canonical.get("staff_profiles", [])
        if staff.get("role") == "head_coach" and staff.get("name")
    }
    used_names: set[str] = {evidence_name(name) for name in head_names.values()}
    for slot in sorted(canonical.get("gameplay_staff_slots", []), key=lambda item: (item["team_id"], item["slot"])):
        record = neutral_starting_coordinator(deepcopy(slot))
        score = staff_grade(record)
        contract = staff_contract(record["slot"], score, seed, record["id"])
        term_rng = random.Random(f"{seed}:{record['id']}:initial_staff_term")
        contract["years_remaining"] = 2 + int(term_rng.random() * 4)
        record.update(
            {
                "contract": contract,
                "morale": 64.0,
                "job_security": round(clamp(58 + (score - 60) * 0.35, 35, 88), 2),
                "market_status": "employed",
                "role_preference": record["slot"],
                "original_team_id": record["team_id"],
            }
        )
        real_name = head_names.get(record["team_id"]) if record["slot"] == "head_coach" else None
        initialize_staff_bio(record, seed, score, evidence.get(evidence_name(real_name or record["name"])))
        if not real_name:
            # Made-up staff: a gender and a name from that gender's list, unique in the league (faces follow in
            # faces.ensure_save_staff_faces once the real head coaches are named). Own random stream.
            identity = draw_staff_identity(f"{seed}:{record['id']}", record["slot"], used_names)
            record.update(name=identity["name"], gender=identity["gender"])
            used_names.add(evidence_name(identity["name"]))
        slots.append(record)
    # Seeded salaries are generated independently by role, while legality is
    # team-wide. Normalize only the handful of staffs whose rounded starting
    # contracts exceed their budget; relative salaries and grades stay intact.
    for team in canonical.get("teams", []):
        team_slots = [record for record in slots if record.get("team_id") == team.get("id")]
        spend = sum(staff_budget_salary(record) for record in team_slots)
        budget = staff_budget_for_team(canonical, team.get("id"))
        if not team_slots or spend <= budget:
            continue
        factor = max(0.1, (budget - 0.01) / spend)
        for record in team_slots:
            contract = record.setdefault("contract", {})
            contract["annual_salary_millions"] = round(staff_budget_salary(record) * factor, 2)
        rounded_spend = sum(staff_budget_salary(record) for record in team_slots)
        if rounded_spend > budget:
            largest = max(team_slots, key=staff_budget_salary)
            contract = largest.setdefault("contract", {})
            contract["annual_salary_millions"] = round(max(0.8, staff_budget_salary(largest) - (rounded_spend - budget) - 0.01), 2)
    if shares is not None:
        for record in slots:
            if record["slot"] in COORDINATOR_SLOTS:
                shares[record["team_id"]] = round(shares.get(record["team_id"], 0.0) + staff_budget_salary(record), 2)
    return [record for record in slots if record["slot"] not in COORDINATOR_SLOTS]


def staff_contract(slot: str, score: float, seed: int, key: str) -> dict[str, Any]:
    rng = random.Random(f"{seed}:{key}:staff_contract")
    base = {
        "head_coach": 8.0,
        "offensive_coordinator": 3.4,
        "defensive_coordinator": 3.4,
        "development_lead": 2.4,
        "scouting_lead": 2.2,
        "performance_lead": 2.2,
    }.get(slot, 2.0)
    annual = base + max(0.0, score - 60.0) * 0.12 + rng.uniform(-0.18, 0.18)
    return {
        "annual_salary_millions": round(max(0.8, annual), 2),
        "years_remaining": 2 + int(rng.random() > 0.58),
        "guarantee_level": "standard",
    }


def staff_market_report(canonical: dict[str, Any], save: dict[str, Any], slot: str | None = None, limit: int | None = None) -> dict[str, Any]:
    candidates = generate_staff_market(canonical, save, slot=slot)
    if limit is not None:
        candidates = candidates[: max(0, limit)]
    return {
        "slot": slot,
        "candidate_count": len(candidates),
        "candidates": candidates,
        "notes": "Deterministic fictional staff market. Candidates are gameplay staff, not real NBA staff claims.",
    }


def generate_staff_market(canonical: dict[str, Any], save: dict[str, Any], slot: str | None = None) -> list[dict[str, Any]]:
    seed = staff_save_seed(save)
    slots = [slot] if slot else STAFF_SLOTS
    candidates: list[dict[str, Any]] = []
    unavailable_sources = active_staff_market_sources(save)
    for former in save.get("former_staff", []):
        preferred_slot = former.get("role_preference") or former.get("slot")
        if slot and preferred_slot != slot:
            continue
        market_source_id = former.get("market_source_id") or former.get("id")
        if market_source_id in unavailable_sources or former.get("market_status") == "retired":
            continue
        unavailable_sources.add(market_source_id)
        candidate = deepcopy(former)
        candidate["team_id"] = None
        candidate["slot"] = preferred_slot
        candidate["role_preference"] = preferred_slot
        candidate["status"] = "fictional_gameplay_staff_market"
        candidate["market_status"] = "free_agent"
        candidate["former_staff_id"] = former.get("id")
        candidate["id"] = stable_id("staff_market_former", candidate.get("name"), preferred_slot, former.get("id"))
        candidate["market_source_id"] = market_source_id or candidate["id"]
        score = judged_grade(candidate)
        ask = staff_contract(preferred_slot, score, seed, candidate["id"])
        spread = market_ask_spread(seed, candidate["id"]) if preferred_slot == "head_coach" else 0.0
        candidate["asking_salary_millions"] = round(float(ask["annual_salary_millions"]) * 0.95 + spread, 2)
        candidate["asking_years"] = 2 if score < 68 else 3
        price_first_timer(candidate)
        candidate["grade"] = round(shown_grade(candidate), 2)
        candidates.append(candidate)
    pool = save.get("staff_market_pool")
    for staff_slot in slots:
        if staff_slot not in STAFF_SLOTS:
            continue
        available = (
            generated_staff_candidates(seed, staff_slot) if pool is None
            else (staff for staff in pool if staff.get("slot") == staff_slot)
        )
        for staff in available:
            if staff_person_id(staff) in unavailable_sources:
                continue
            candidate = deepcopy(staff)
            score = judged_grade(candidate)
            ask = staff_contract(staff_slot, score, seed, candidate["id"])
            spread = market_ask_spread(seed, candidate["id"]) if staff_slot == "head_coach" else 0.0
            candidate["asking_salary_millions"] = round(ask["annual_salary_millions"] * 1.08 + spread, 2)
            candidate["asking_years"] = 3 if staff_slot == "head_coach" or score >= 68 else 2
            price_first_timer(candidate)
            candidate["grade"] = round(shown_grade(candidate), 2)
            candidates.append(candidate)
    for candidate in candidates:
        if candidate.get("slot") == "head_coach":
            candidate["asking_salary_millions"] = round(clamp(candidate["asking_salary_millions"], *MARKET_ASK_RANGE), 2)
    apply_market_faces(save, seed, candidates)
    return sorted(
        candidates,
        key=lambda item: (
            -float(item.get("grade") or 0),
            float(item.get("asking_salary_millions") or 0),
            candidate_rank(item),
            item.get("slot") or "",
            item.get("name") or "",
        ),
    )


_MARKET_FACE_CACHE: dict[tuple, dict[str, dict[str, Any]]] = {}


def apply_market_faces(save: dict[str, Any], seed: int, candidates: list[dict[str, Any]]) -> None:
    """Faces (and gender-matched names) for staff-market candidates, avoiding faces held in the league.

    Before the first offseason the market is generated on the fly (no stored pool); its faces are then handed out
    in one fixed order over the whole generated market, so a candidate shows the same face whether the market is
    listed for one role or all of them, and keeps it when hired."""
    missing = [candidate for candidate in candidates if not candidate.get("headshot_url")]
    if not missing:
        return
    held = faces.save_staff_people(save)
    if save.get("staff_market_pool") is None:
        key = (seed, tuple(sorted(person.get("face_id") or person.get("headshot_url") or "" for person in held)))
        by_id = _MARKET_FACE_CACHE.get(key)
        if by_id is None:
            full = [candidate for slot in STAFF_SLOTS for candidate in generated_staff_candidates(seed, slot)]
            faces.ensure_staff_faces(full, held=held)
            by_id = {candidate["id"]: candidate for candidate in full}
            if len(_MARKET_FACE_CACHE) >= 16:
                _MARKET_FACE_CACHE.pop(next(iter(_MARKET_FACE_CACHE)))
            _MARKET_FACE_CACHE[key] = by_id
        for candidate in missing:
            source = by_id.get(candidate.get("id"))
            if source:
                candidate.update({field: source.get(field) for field in ("name", "gender", "face_id", "headshot_url", "headshot_source")})
    faces.ensure_staff_faces([candidate for candidate in candidates if not candidate.get("headshot_url")], held=held)


def generated_staff_candidates(
    seed: int, staff_slot: str, *, season: str | None = None, grades: list[int] | None = None,
) -> list[dict[str, Any]]:
    candidates = []
    desired_grades = generated_market_grade_ladder(staff_slot) if grades is None else grades
    for rank, desired_grade in enumerate(desired_grades, start=1):
        first_time = desired_grade < 0
        key = f"{staff_slot}:{rank}"
        if season:
            key = f"{season}:{key}"
        if first_time:
            drawn = random.Random(f"{seed}:first_timer:{key}").gauss(FIRST_TIMER_MEAN, FIRST_TIMER_SPREAD)
            desired_grade = clamp(drawn, *FIRST_TIMER_BOUNDS)      # the true grade, as a screen would show it
        rng = random.Random(f"{seed}:staff_market:{key}")
        first = FIRST_NAMES[int(rng.random() * len(FIRST_NAMES)) % len(FIRST_NAMES)]
        last = LAST_NAMES[int(rng.random() * len(LAST_NAMES)) % len(LAST_NAMES)]
        archetype = SLOT_ARCHETYPES[staff_slot][rank % len(SLOT_ARCHETYPES[staff_slot])]
        base = 60.0 + (desired_grade - 60.0) / 1.75 + rng.gauss(0, 0.8)
        if season:
            # New intake uses a narrower spread around its target grade while
            # keeping different strengths within each role.
            base = 60.0 + (desired_grade - 62.275) / 1.9775
        traits = {
            key: round(clamp(base + rng.gauss(0, 1.8 if season else 3.2), 20, 92), 2)
            for key in SLOT_SKILLS[staff_slot]
        }
        personality = {
            "adaptability": round(clamp(base + rng.gauss(0, 3.6), 20, 92), 2),
            "communication": round(clamp(base + rng.gauss(0, 3.6), 20, 92), 2),
            "ambition": round(clamp(base + rng.gauss(0, 4.4), 20, 94), 2),
        }
        identity = draw_staff_identity(f"{seed}:staff_market:{key}", staff_slot)
        if first_time:   # the drawn grade exactly; the skills still differ among themselves
            raw = (60.0 + (strength_for(desired_grade) - 60.0) / 1.75
                   - (personality["communication"] - 50) * 0.08 - (personality["adaptability"] - 50) * 0.05)
            shift = raw - sum(traits.values()) / len(traits)
            traits = {trait: round(value + shift, 2) for trait, value in traits.items()}
        candidate = {
            "id": stable_id("staff_market", staff_slot, season, rank, first, last),
            "team_id": None,
            "slot": staff_slot,
            "name": identity["name"],
            "gender": identity["gender"],
            "archetype": archetype,
            "style_tags": [archetype.replace(" ", "_"), staff_slot],
            "skill_traits": traits,
            "personality_traits": personality,
            "status": "fictional_gameplay_staff_market",
            "confidence": 0.5,
            "source_ids": ["src_gameplay_staff_seed_v1"],
            "notes": "Generated free-agent gameplay staff candidate for staff-management V1.",
            "market_status": "free_agent",
            "role_preference": staff_slot,
        }
        candidate["market_source_id"] = candidate["id"]
        if first_time:
            candidate["background"] = "Assistant coach in " + random.Random(f"{seed}:assistant:{key}").choice(ASSISTANT_CITIES)
            candidate.update(first_time_head_coach=True, archetype="first-time head coach",
                             style_tags=["first_time_head_coach", staff_slot])
        initialize_staff_bio(
            candidate, seed, judged_grade(candidate),
            young=first_time or (bool(season) and staff_slot != "head_coach" and desired_grade < 80),
        )
        candidates.append(candidate)
    return candidates


def staff_team_report(canonical: dict[str, Any], save: dict[str, Any], team_query: str) -> dict[str, Any]:
    team = resolve_team(canonical, team_query)
    slots = sorted([slot for slot in save.get("staff_slots", []) if slot.get("team_id") == team["id"]], key=lambda item: item["slot"])
    real_context = sorted([staff for staff in canonical.get("staff_profiles", []) if staff["team_id"] == team["id"]], key=lambda item: item["role"])
    spent = round(sum(staff_budget_salary(slot) for slot in slots), 2)
    budget = staff_budget_for_team(canonical, team["id"], save)
    return {
        "team": team,
        "real_staff_context": real_context,
        "budget": {
            "annual_spend_millions": spent,
            "annual_budget_millions": budget,
            "available_millions": round(budget - spent, 2),
            "spend_pct": round(spent / budget * 100.0, 1) if budget else 0.0,
        },
        "dashboard_staff_slots": [{**deepcopy(slot), "grade": round(shown_grade(slot), 2)} for slot in slots],
        "staff_action_permissions": staff_action_permissions(save, team["id"]),
        "gameplay_staff_slots": [
            {**slot, "grade": round(shown_grade(slot), 2), "effect_summary": staff_effect_summary(slot), "effect_rows": staff_effect_rows(slot)}
            for slot in slots
        ],
        "notes": "Real staff context is flavor/source context. Gameplay staff slots are the mutable save-state staff who drive systems.",
    }


def staff_budget_for_team(canonical: dict[str, Any], team_id: str, save: dict[str, Any] | None = None) -> float:
    strategic = next((state for state in canonical.get("team_strategic_states", []) if state.get("team_id") == team_id), {})
    pressure = float(strategic.get("pressure") or 55.0)
    ceiling = float(strategic.get("contention_ceiling") or 55.0)
    deterministic_market = ((sum(ord(char) for char in team_id) % 17) - 8) * 0.55
    phase = str(strategic.get("phase") or "")
    phase_bonus = 2.4 if "contending" in phase else -1.8 if phase in {"rebuilding", "developing"} else 0.0
    budget = 33.0 + (pressure - 50.0) * 0.07 + (ceiling - 55.0) * 0.08 + deterministic_market + phase_bonus
    share = float(((save or {}).get("bench_budget_share") or {}).get(team_id) or 0.0)
    return round(clamp(budget, 27.0, 47.0) - share, 2)


def evaluate_staff_hire(canonical: dict[str, Any], save: dict[str, Any], staff_id: str, team_query: str, slot: str) -> dict[str, Any]:
    team = resolve_team(canonical, team_query)
    candidate = staff_candidate_by_id(canonical, save, staff_id, slot)
    current = current_staff_slot(save, team["id"], slot)
    front_office = next((profile for profile in canonical.get("front_office_profiles", []) if profile["team_id"] == team["id"]), {})
    strategic = next((state for state in canonical.get("team_strategic_states", []) if state["team_id"] == team["id"]), {})
    current_grade = judged_grade(current) if current else 48.0
    candidate_grade = judged_grade(candidate)
    upgrade = candidate_grade - current_grade
    pressure = float(front_office.get("owner_pressure") or strategic.get("pressure") or 50.0)
    discipline = float(front_office.get("financial_discipline") or 55.0)
    fit = slot_fit_bonus(slot, strategic)
    score = upgrade * 1.15 + fit + (pressure - 50.0) * 0.05 - max(0.0, candidate_grade - 72.0) * (discipline - 50.0) * 0.01
    decision = "strong_target" if score >= 8 else "target" if score >= 2 else "monitor" if score >= -4 else "pass"
    reasons = []
    if upgrade > 4:
        reasons.append("clear_staff_upgrade")
    if fit > 1:
        reasons.append("team_context_fit")
    if pressure > 65:
        reasons.append("owner_pressure_pushes_action")
    if discipline > 65 and candidate.get("asking_salary_millions", 0) > role_salary_anchor(slot) * 1.4:
        reasons.append("financial_discipline_caution")
    if not reasons:
        reasons.append("marginal_staff_market_case")
    return {
        "team": team,
        "slot": slot,
        "candidate": candidate,
        "current_staff": current,
        "current_grade": round(shown_grade(current) if current else current_grade, 2),
        "candidate_grade": round(shown_grade(candidate), 2),
        "upgrade": round(shown_grade(candidate) - (shown_grade(current) if current else current_grade), 2),
        "fit_bonus": round(fit, 2),
        "decision_score": round(score, 2),
        "decision": decision,
        "reasons": reasons,
        "notes": "Staff hire evaluation uses role grade, current staff quality, team strategic context, pressure, and financial discipline.",
    }


def negotiate_staff_hire(
    canonical: dict[str, Any],
    save: dict[str, Any],
    staff_id: str,
    team_query: str,
    slot: str,
    seed: int = 1,
    offer_salary_millions: float | None = None,
    offer_years: int | None = None,
) -> dict[str, Any]:
    team = resolve_team(canonical, team_query)
    permission = staff_change_permission(save, team["id"], slot)
    if not permission["can_negotiate"]:
        return {"status": "season_limit_blocked", "accepted": False, "decision": "reject_season_limit", "team_id": team["id"], "slot": slot, "notes": permission["negotiate_reason"]}
    evaluation = evaluate_staff_hire(canonical, save, staff_id, team_query, slot)
    team = evaluation["team"]
    candidate = evaluation["candidate"]
    rng = random.Random(f"{seed}:{staff_id}:{team['id']}:{slot}:staff_negotiation")
    asking_salary = float(candidate.get("asking_salary_millions") or role_salary_anchor(slot))
    asking_years = int(candidate.get("asking_years") or 2)
    score = float(evaluation["decision_score"])
    max_offer = max_staff_offer_millions(canonical, save, team["id"], slot)
    raw_offer = float(offer_salary_millions) if offer_salary_millions is not None else asking_salary * clamp(0.9 + score * 0.012 + rng.uniform(-0.025, 0.025), 0.82, 1.12)
    team_offer = min(raw_offer, max_offer)
    offer_years = int(offer_years) if offer_years is not None else (asking_years if score >= 0 else max(1, asking_years - 1))
    min_salary = asking_salary * (0.96 if candidate.get("market_status") == "free_agent" else 1.0)
    budget = staff_budget_snapshot(canonical, save, team["id"], slot, team_offer)
    budget_ok = budget["available_after_offer_millions"] >= -0.01
    accepted = team_offer >= min_salary and score >= -1.5 and budget_ok
    negotiation = {
        "id": stable_id("staff_negotiation", save.get("state", {}).get("current_date"), team["id"], slot, staff_id, seed),
        "date": save.get("state", {}).get("current_date"),
        "staff_id": staff_id,
        "team_id": team["id"],
        "slot": slot,
        "seed": seed,
        "staff_ask": {"annual_salary_millions": round(asking_salary, 2), "years": asking_years},
        "team_offer": {"annual_salary_millions": round(team_offer, 2), "years": offer_years},
        "budget": budget,
        "budget_legal": budget_ok,
        "offer_capped_by_budget": round(raw_offer, 2) > round(team_offer, 2),
        "max_offer_millions": round(max_offer, 2),
        "accepted": accepted,
        "decision": "accept" if accepted else ("reject_budget" if not budget_ok else "reject"),
        "candidate": candidate,
        "evaluation": evaluation,
        "status": "accepted_pending_hire" if accepted else ("budget_blocked" if not budget_ok else "rejected"),
        "notes": "Deterministic staff negotiation. Candidate weighs salary, years, role fit, and job quality. Team offers are capped by remaining staff budget for this role.",
    }
    save.setdefault("pending_staff_negotiations", [])
    save["pending_staff_negotiations"] = [
        item for item in save["pending_staff_negotiations"] if item.get("id") != negotiation["id"]
    ]
    save["pending_staff_negotiations"].append(negotiation)
    return negotiation


def hire_staff_from_save(
    save: dict[str, Any],
    negotiation_id: str,
    canonical: dict[str, Any] | None = None,
    *,
    offseason_appointment: bool = False,
) -> dict[str, Any]:
    pending = save.get("pending_staff_negotiations", [])
    negotiation = next((item for item in pending if item.get("id") == negotiation_id), None)
    if not negotiation:
        return {"status": "not_found", "negotiation_id": negotiation_id, "notes": "No pending staff negotiation with this id exists in the save."}
    if not negotiation.get("accepted"):
        return {"status": "not_applied", "negotiation_id": negotiation_id, "notes": "Rejected staff negotiations cannot be hired."}
    if negotiation.get("budget_legal") is False:
        return {"status": "not_applied", "negotiation_id": negotiation_id, "notes": "This staff deal exceeded the staff budget."}
    team_id = negotiation["team_id"]
    slot_name = negotiation["slot"]
    permission = staff_change_permission(save, team_id, slot_name)
    if not permission["can_negotiate"]:
        return {"status": "season_limit_blocked", "negotiation_id": negotiation_id, "notes": permission["negotiate_reason"]}
    if canonical is not None:
        offered_salary = float((negotiation.get("team_offer") or {}).get("annual_salary_millions") or 0.0)
        budget = staff_budget_snapshot(canonical, save, team_id, slot_name, offered_salary)
        if budget["available_after_offer_millions"] < -0.01:
            negotiation["budget"] = budget
            negotiation["budget_legal"] = False
            negotiation["status"] = "budget_blocked"
            return {
                "status": "not_applied",
                "negotiation_id": negotiation_id,
                "budget": budget,
                "notes": "The staff budget changed after negotiation; this deal is no longer legal.",
            }
    offered = negotiation["candidate"]
    source_id = staff_person_id(offered)
    if source_id in active_staff_market_sources(save):
        return {"status": "not_applied", "negotiation_id": negotiation_id, "notes": "This candidate is no longer available."}
    # Use the live profile for offers carried across an offseason.
    try:
        candidate = staff_candidate_by_id(canonical or {}, save, offered["id"], slot=slot_name)
    except ValueError:
        if save.get("staff_lifecycle_season"):
            return {"status": "not_applied", "negotiation_id": negotiation_id, "notes": "This candidate is no longer available."}
        candidate = deepcopy(offered)
    current = current_staff_slot(save, team_id, slot_name)
    if current:
        former = deepcopy(current)
        if not is_interim_staff(former):
            former["market_status"] = "fired"
            former["last_team_id"] = team_id
            former["staff_left_on"] = (save.get("state") or {}).get("current_date")
            former["team_id"] = None
            save.setdefault("former_staff", []).append(former)
    candidate.update(
        {
            "market_source_id": candidate.get("market_source_id") or candidate.get("former_staff_id") or candidate.get("id"),
            "id": stable_id("save_staff", team_id, slot_name, candidate["id"]),
            "team_id": team_id,
            "slot": slot_name,
            "status": "fictional_gameplay_staff_hired",
            "market_status": "employed",
            "contract": {
                "annual_salary_millions": negotiation["team_offer"]["annual_salary_millions"],
                "years_remaining": negotiation["team_offer"]["years"],
                "guarantee_level": "standard",
            },
            "morale": 68.0,
            "job_security": round(clamp(62 + (float(candidate.get("reputation", 60)) - 60) * 0.25, 35, 85), 2),
            "staff_hired_on": (save.get("state") or {}).get("current_date"),
        }
    )
    initialize_staff_bio(candidate, staff_save_seed(save), judged_grade(candidate))
    candidate.pop("grade", None)
    candidate.pop("staff_left_on", None)
    save["staff_slots"] = [
        slot for slot in save.get("staff_slots", []) if not (slot.get("team_id") == team_id and slot.get("slot") == slot_name)
    ]
    save["staff_slots"].append(candidate)
    save["staff_slots"].sort(key=lambda item: (item.get("team_id") or "", item.get("slot") or "", item.get("id") or ""))
    source_id = candidate.get("market_source_id")
    if source_id:
        save["former_staff"] = [
            staff for staff in save.get("former_staff", [])
            if staff_person_id(staff) != source_id
        ]
        if "staff_market_pool" in save:
            save["staff_market_pool"] = [
                staff for staff in save["staff_market_pool"]
                if staff_person_id(staff) != source_id
            ]
    save["pending_staff_negotiations"] = [item for item in pending if item.get("id") != negotiation_id]
    if not offseason_appointment:
        record_staff_season_change(save, team_id, slot_name, "hired")
    log = staff_transaction_log(save, "staff_hire", negotiation_id, [team_id], {"staff": candidate, "previous_staff": current}, [negotiation])
    if offseason_appointment:
        log["staff_token_exempt"] = True
    save.setdefault("transaction_logs", []).append(log)
    team_abbrev = str(team_id).replace("team_", "").upper()
    headline = f"{team_abbrev} hires {candidate['name']} as {ROLE_LABELS.get(slot_name, slot_name)}."
    append_news_item_once(save, news_item(save, "staff_hire", headline))
    from .save import add_league_event

    candidate_grade = round(shown_grade(candidate), 2)
    add_league_event(
        save,
        "staff_hire",
        headline,
        team_ids=[team_id],
        importance=0.74 if candidate_grade > shown_scale(89) else 0.38,
        details={
            "staff_id": candidate.get("id"),
            "staff_name": candidate.get("name"),
            "slot": slot_name,
            "staff_grade": candidate_grade,
            "action": "hire",
            "staff_token_exempt": offseason_appointment,
            "season": (save.get("meta") or {}).get("season"),
        },
    )
    resolve_matching_staff_retention_window(save, team_id, slot_name, "resolved_replaced")
    queue_press_event_if_user_involved(save, "staff_hire", headline, [team_id])
    return {"status": "applied", "transaction_log": log, "staff": candidate, "previous_staff": current}


def fire_staff_from_save(save: dict[str, Any], team_id: str, slot: str, reason: str | None = None) -> dict[str, Any]:
    current = current_staff_slot(save, team_id, slot)
    if not current:
        return {"status": "not_found", "team_id": team_id, "slot": slot}
    # Accepting a vacancy after a contract expires is a retention decision,
    # not a second dismissal. Only the actual expired incumbent qualifies.
    contract_expired = reason == "contract expired; interim accepted" and current.get("market_status") == "contract_expired_pending_user_decision"
    permission = staff_change_permission(save, team_id, slot)
    if not contract_expired and not permission["can_fire"]:
        return {"status": "season_limit_blocked", "team_id": team_id, "slot": slot, "notes": permission["fire_reason"]}
    fired = deepcopy(current)
    if not is_interim_staff(fired):
        fired["market_status"] = "expired_contract" if contract_expired else "fired"
        fired["last_team_id"] = team_id
        fired["staff_left_on"] = (save.get("state") or {}).get("current_date")
        fired["team_id"] = None
        save.setdefault("former_staff", []).append(fired)
    interim = interim_staff(
        team_id,
        slot,
        save.get("state", {}).get("current_date") or "unknown",
        len(save.get("transaction_logs", [])),
        fired.get("id"),
        fired.get("name"),
        seed=staff_save_seed(save),
    )
    save["staff_slots"] = [
        staff for staff in save.get("staff_slots", []) if not (staff.get("team_id") == team_id and staff.get("slot") == slot)
    ]
    save["staff_slots"].append(interim)
    save["staff_slots"].sort(key=lambda item: (item.get("team_id") or "", item.get("slot") or "", item.get("id") or ""))
    faces.ensure_save_staff_faces(save)
    if not contract_expired:
        record_staff_season_change(save, team_id, slot, "fired")
    log = staff_transaction_log(save, "staff_fire", stable_id("staff_fire", team_id, slot, save.get("state", {}).get("current_date")), [team_id], {"fired_staff": fired, "interim_staff": interim}, [])
    log["staff_token_exempt"] = contract_expired
    save.setdefault("transaction_logs", []).append(log)
    reason_text = f" Reason: {reason}." if reason else ""
    headline = f"{fired['name']} fired from {ROLE_LABELS.get(slot, slot)}.{reason_text}"
    append_news_item_once(save, news_item(save, "staff_fire", headline))
    from .save import add_league_event

    fired_grade = round(shown_grade(fired), 2)
    add_league_event(
        save,
        "staff_fire",
        headline,
        team_ids=[team_id],
        importance=0.76 if fired_grade > 82 or slot == "head_coach" else 0.52,
        details={
            "staff_id": fired.get("id"),
            "staff_name": fired.get("name"),
            "slot": slot,
            "staff_grade": fired_grade,
            "fired_staff_grade": fired_grade,
            "action": "fire",
            "reason": reason,
            "season": (save.get("meta") or {}).get("season"),
            "staff_token_exempt": contract_expired,
        },
    )
    resolve_matching_staff_retention_window(save, team_id, slot, "resolved_interim_accepted")
    queue_press_event_if_user_involved(save, "staff_fire", headline, [team_id])
    return {"status": "applied", "transaction_log": log, "fired_staff": fired, "interim_staff": interim}


def pending_staff_retention_window(save: dict[str, Any], window_id: str | None = None) -> dict[str, Any] | None:
    user_team_id = (save.get("meta") or {}).get("user_team_id")
    return next(
        (
            window
            for window in save.get("staff_retention_windows", [])
            if window.get("status") == "pending_user_decision"
            and window.get("team_id") == user_team_id
            and (not window_id or window.get("id") == window_id)
        ),
        None,
    )


def staff_retention_snapshot(canonical: dict[str, Any], save: dict[str, Any], window_id: str | None = None) -> dict[str, Any]:
    window = pending_staff_retention_window(save, window_id)
    if not window:
        return {"status": "clear", "window": None}
    staff = next((item for item in save.get("staff_slots", []) if item.get("id") == window.get("staff_id")), None)
    if not staff:
        return {"status": "invalid", "window": deepcopy(window), "notes": "The expiring staff member is no longer assigned."}
    current_salary = staff_budget_salary(staff) or 2.0
    ask = round(max(0.75, current_salary * 1.08), 2)
    ask_years = int((staff.get("contract") or {}).get("asking_years") or 2)
    budget = staff_budget_snapshot(canonical, save, str(window["team_id"]), str(window["slot"]), 0.0)
    return {
        "status": "required",
        "window": deepcopy(window),
        "staff": {**deepcopy(staff), "grade": round(shown_grade(staff), 2)},
        "staff_grade": round(shown_grade(staff), 1),
        "effect_rows": staff_effect_rows(staff),
        "ask_millions": ask,
        "ask_years": ask_years,
        "max_offer_millions": float(budget.get("max_offer_millions") or 0.0),
        "budget": budget,
    }


def resolve_staff_retention_re_sign(
    canonical: dict[str, Any],
    save: dict[str, Any],
    window_id: str,
    salary_millions: float | None = None,
    years: int | None = None,
) -> dict[str, Any]:
    snapshot = staff_retention_snapshot(canonical, save, window_id)
    if snapshot.get("status") != "required":
        return snapshot
    window = snapshot["window"]
    staff = next((item for item in save.get("staff_slots", []) if item.get("id") == window.get("staff_id")), None)
    if not staff:
        return {"status": "not_found", "window_id": window_id}
    ask = float(snapshot["ask_millions"])
    max_offer = float(snapshot["max_offer_millions"])
    offer = round(float(salary_millions if salary_millions is not None else min(ask, max_offer)), 2)
    term = max(1, min(5, int(years if years is not None else snapshot["ask_years"])))
    if offer <= 0 or offer > max_offer + 0.001:
        return {"status": "budget_blocked", "offer_millions": offer, "max_offer_millions": max_offer, "snapshot": snapshot}
    context = 58.0 + min(20.0, staff_grade(staff) / 4.0)
    interest = staff_retention_interest_score(offer, ask, term, int(snapshot["ask_years"]), context)
    if interest < 58.0:
        return {"status": "rejected", "interest": interest, "offer_millions": offer, "ask_millions": ask, "snapshot": snapshot}
    staff["contract"] = {
        "annual_salary_millions": offer,
        "years_remaining": term,
        "guarantee_level": "standard",
    }
    staff["market_status"] = "employed"
    staff["status"] = "active"
    resolve_matching_staff_retention_window(save, str(window["team_id"]), str(window["slot"]), "resolved_re_signed")
    team_abbrev = str(window.get("team_abbrev") or str(window.get("team_id") or "").replace("team_", "").upper())
    headline = f"{team_abbrev} re-signs {staff.get('name')} as {ROLE_LABELS.get(window.get('slot'), window.get('slot'))}."
    log = staff_transaction_log(
        save,
        "staff_hire",
        stable_id("staff_retention", window_id, offer, term),
        [str(window["team_id"])],
        {"staff": deepcopy(staff), "retained": True},
        [{"decision": "re_sign", "interest": interest, "ask_millions": ask}],
    )
    save.setdefault("transaction_logs", []).append(log)
    append_news_item_once(save, news_item(save, "staff_hire", headline))
    from .save import add_league_event

    add_league_event(
        save,
        "staff_hire",
        headline,
        team_ids=[str(window["team_id"])],
        importance=0.74 if staff_grade(staff) > 89 else 0.38,
        details={
            "staff_id": staff.get("id"),
            "staff_name": staff.get("name"),
            "slot": window.get("slot"),
            "staff_grade": round(shown_grade(staff), 2),
            "action": "retain",
        },
    )
    return {"status": "re_signed", "interest": interest, "staff": deepcopy(staff), "transaction_log": log}


def staff_retention_interest_score(
    offer_millions: float,
    ask_millions: float,
    years: int,
    preferred_years: int,
    context_score: float,
) -> float:
    salary_part = 52.0 * min(1.3, max(0.0, offer_millions) / max(ask_millions, 0.1))
    years_part = 16.0 * min(1.0, max(1, years) / max(1, preferred_years))
    context_part = (clamp(context_score, 0.0, 100.0) - 50.0) * 0.42
    return round(clamp(salary_part + years_part + context_part, 0.0, 100.0), 1)


def resolve_matching_staff_retention_window(save: dict[str, Any], team_id: str, slot: str, status: str) -> None:
    for window in save.get("staff_retention_windows", []):
        if window.get("team_id") == team_id and window.get("slot") == slot and window.get("status") == "pending_user_decision":
            window["status"] = status


def queue_press_event_if_user_involved(save: dict[str, Any], kind: str, headline: str, team_ids: list[str | None]) -> None:
    from .save import queue_aggregated_press_event

    date = save.get("state", {}).get("current_date") or "unknown"
    queue_aggregated_press_event(save, kind, headline, team_ids, date)


def interim_staff(
    team_id: str,
    slot: str,
    date: str,
    nonce: int = 0,
    previous_id: str | None = None,
    previous_name: str | None = None,
    *,
    seed: int | None = None,
) -> dict[str, Any]:
    keys = SLOT_SKILLS.get(slot, ["general_management"])
    identity = draw_staff_identity(
        f"{team_id}:{slot}:{date}:{nonce}:{previous_id}:interim_staff", slot,
        {evidence_name(previous_name)} if previous_name else None,
    )
    staff = {
        "id": stable_id("interim_staff", team_id, slot, date, nonce, previous_id),
        "team_id": team_id,
        "slot": slot,
        "name": identity["name"],
        "gender": identity["gender"],
        "archetype": "interim replacement",
        "previous_staff_id": previous_id,
        "style_tags": ["interim", slot],
        "skill_traits": {key: 50.0 for key in keys},
        "personality_traits": {"adaptability": 50.0, "communication": 50.0, "ambition": 45.0},
        "status": "interim_staff_vacancy",
        "confidence": 0.3,
        "source_ids": ["src_gameplay_staff_seed_v1"],
        "notes": f"Temporary save-state interim {ROLE_LABELS.get(slot, slot)} after a firing.",
        "contract": {"annual_salary_millions": role_salary_anchor(slot) * 0.35, "years_remaining": 1, "guarantee_level": "interim"},
        "morale": 50.0,
        "job_security": 25.0,
        "market_status": "employed",
        "role_preference": slot,
    }
    if seed is not None:
        initialize_staff_bio(staff, seed, staff_grade(staff), young=True)
    return staff


def current_staff_slot(save: dict[str, Any], team_id: str, slot: str) -> dict[str, Any] | None:
    return next((staff for staff in save.get("staff_slots", []) if staff.get("team_id") == team_id and staff.get("slot") == slot), None)


def staff_budget_snapshot(canonical: dict[str, Any], save: dict[str, Any], team_id: str, slot: str, offered_salary_millions: float) -> dict[str, Any]:
    current = current_staff_slot(save, team_id, slot)
    current_salary = staff_budget_salary(current)
    spent = sum(
        staff_budget_salary(staff)
        for staff in save.get("staff_slots", [])
        if staff.get("team_id") == team_id
    )
    budget = staff_budget_for_team(canonical, team_id, save)
    max_offer = max(0.0, budget - (spent - current_salary))
    projected = spent - current_salary + float(offered_salary_millions)
    current_is_interim = is_interim_staff(current)
    return {
        "annual_budget_millions": round(budget, 2),
        "current_spend_millions": round(spent, 2),
        "replaced_salary_millions": round(current_salary, 2),
        "max_offer_millions": round(max_offer, 2),
        "projected_spend_millions": round(projected, 2),
        "available_after_offer_millions": round(budget - projected, 2),
        "current_slot_is_interim": current_is_interim,
        "interim_replacement_credit_millions": round(current_salary if current_is_interim else 0.0, 2),
        "notes": "The current staff salary in this exact role is credited back before testing the new offer. Interim salaries still count against other open roles.",
    }


def max_staff_offer_millions(canonical: dict[str, Any], save: dict[str, Any], team_id: str, slot: str) -> float:
    return float(staff_budget_snapshot(canonical, save, team_id, slot, 0.0)["max_offer_millions"])


def staff_budget_salary(staff: dict[str, Any] | None) -> float:
    if not staff:
        return 0.0
    return float((staff.get("contract") or {}).get("annual_salary_millions") or 0.0)


def is_interim_staff(staff: dict[str, Any] | None) -> bool:
    if not staff:
        return False
    return staff.get("status") == "interim_staff_vacancy" or (staff.get("contract") or {}).get("guarantee_level") == "interim"


def staff_season_change_usage(save: dict[str, Any], team_id: str, slot: str) -> dict[str, Any]:
    season = str((save.get("meta") or {}).get("season") or "")
    stored = ((save.get("staff_season_changes") or {}).get(team_id) or {}).get(slot) or {}
    if stored.get("season") == season:
        return {"season": season, "fired": bool(stored.get("fired")), "hired": bool(stored.get("hired"))}
    usage = {"season": season, "fired": False, "hired": False}

    def this_season(item: dict[str, Any]) -> bool:
        recorded_season = item.get("season") or (item.get("details") or {}).get("season")
        if recorded_season:
            return str(recorded_season) == season
        # Older saves did not label staff transactions with their season.
        try:
            start_year = int(season.split("-")[0])
        except (TypeError, ValueError):
            return False
        date = str(item.get("date") or "")
        return f"{start_year}-07-01" <= date < f"{start_year + 1}-07-01"

    for item in save.get("transaction_logs", []):
        kind = item.get("transaction_type")
        if kind not in {"staff_fire", "staff_hire"} or team_id not in (item.get("teams") or []) or not this_season(item):
            continue
        assets = item.get("assets") or {}
        if assets.get("retained"):
            continue
        staff = assets.get("fired_staff" if kind == "staff_fire" else "staff") or {}
        if staff.get("slot") != slot or item.get("staff_token_exempt"):
            continue
        if kind == "staff_fire" and is_interim_staff(staff):
            continue
        usage["fired" if kind == "staff_fire" else "hired"] = True
    for item in save.get("staff_firing_history", []):
        if item.get("team_id") == team_id and item.get("slot") == slot and this_season(item):
            usage["fired"] = True
    for item in save.get("league_events", []):
        kind = item.get("kind")
        details = item.get("details") or {}
        if kind in {"staff_fire", "staff_hire"} and team_id in (item.get("team_ids") or []) and details.get("slot") == slot and this_season(item):
            if details.get("action") != "retain" and not details.get("staff_token_exempt") and details.get("reason") != "contract expired; interim accepted":
                usage["fired" if kind == "staff_fire" else "hired"] = True
    return usage


def staff_change_permission(save: dict[str, Any], team_id: str, slot: str) -> dict[str, Any]:
    usage = staff_season_change_usage(save, team_id, slot)
    current = current_staff_slot(save, team_id, slot)
    interim = is_interim_staff(current)
    used = usage["fired"] or usage["hired"]
    valid_slot = slot in STAFF_SLOTS
    can_fire = valid_slot and bool(current) and not interim and not used
    # Appointing the permanent replacement completes the original firing cycle.
    can_negotiate = valid_slot and (interim or not used)
    limit_reason = f"You have already used this position's replacement for {usage['season']}. Available again next season."
    return {
        "season": usage["season"],
        "can_fire": can_fire,
        "can_negotiate": can_negotiate,
        "fire_reason": "" if can_fire else ("Hire a permanent replacement for this interim." if interim else limit_reason if used else "No staff member to fire."),
        "negotiate_reason": "" if can_negotiate else (limit_reason if valid_slot else "Unknown staff position."),
    }


def staff_action_permissions(save: dict[str, Any], team_id: str) -> dict[str, Any]:
    return {slot: staff_change_permission(save, team_id, slot) for slot in STAFF_SLOTS}


def initialize_staff_season_changes(save: dict[str, Any], transactions: list[dict[str, Any]], events: list[dict[str, Any]]) -> None:
    # Existing saves may have moved the relevant firing out of their hot tail.
    # Materialize only the role counters; leave their historical lists intact.
    snapshot = {
        **save,
        "transaction_logs": [item for item in transactions if item.get("transaction_type") in {"staff_fire", "staff_hire"}],
        "league_events": [item for item in events if item.get("kind") in {"staff_fire", "staff_hire"}],
    }
    team_ids = {staff.get("team_id") for staff in save.get("staff_slots", []) if staff.get("team_id")}
    save["staff_season_changes"] = {
        team_id: {slot: staff_season_change_usage(snapshot, team_id, slot) for slot in STAFF_SLOTS}
        for team_id in team_ids
    }


def record_staff_season_change(save: dict[str, Any], team_id: str, slot: str, action: str) -> None:
    usage = staff_season_change_usage(save, team_id, slot)
    usage[action] = True
    save.setdefault("staff_season_changes", {}).setdefault(team_id, {})[slot] = usage


def staff_candidate_by_id(canonical: dict[str, Any], save: dict[str, Any], staff_id: str, slot: str | None = None) -> dict[str, Any]:
    unavailable = active_staff_market_sources(save)
    for collection in [save.get("former_staff", []), generate_staff_market(canonical, save, slot=slot)]:
        for candidate in collection:
            if candidate["id"] != staff_id:
                continue
            preferred_role = candidate.get("role_preference") or candidate["slot"]
            if slot and preferred_role != slot:
                continue
            if candidate.get("market_status") == "retired" or staff_person_id(candidate) in unavailable:
                raise ValueError(f"Staff candidate {staff_id!r} is no longer available.")
            return deepcopy(candidate)
    raise ValueError(f"No staff candidate found with id {staff_id!r}")


def active_staff_market_sources(save: dict[str, Any]) -> set[str]:
    return {
        staff_person_id(staff)
        for staff in [*save.get("staff_slots", []), *save.get("retired_staff", [])]
        if staff.get("team_id") or staff.get("market_status") == "retired"
    }


def staff_save_seed(save: dict[str, Any]) -> int:
    return int((save.get("meta") or {}).get("seed", 1))


def staff_grade(staff: dict[str, Any] | None) -> float:
    """The grade the game decides with (pay, hiring, firing, effects). Screens show shown_grade instead."""
    return clamp(grade_strength(staff), 1, 99) if staff else 0.0


# Shown grades (PASS83-COACH-MARKET): the deciding grade stopped at 99, so several different coaches looked the same.
# Up to the knee the two are equal; above it the same strength is squeezed toward the ceiling without ever reaching it,
# so the order never changes and nobody ties at the top. The low end is squeezed toward zero the same way.
GRADE_KNEE = 75.0
GRADE_CEILING = 99.0
GRADE_LOW_KNEE = 30.0


def shown_scale(strength: float) -> float:
    """A grade or grade threshold on the deciding scale, as screens show it."""
    value = float(strength)
    if value > GRADE_KNEE:
        room = GRADE_CEILING - GRADE_KNEE
        return GRADE_KNEE + room * (1.0 - math.exp(-(value - GRADE_KNEE) / room))
    if value < GRADE_LOW_KNEE:
        return GRADE_LOW_KNEE * math.exp((value - GRADE_LOW_KNEE) / GRADE_LOW_KNEE)
    return value


def strength_for(shown: float) -> float:
    """shown_scale backwards, for the range a new first-timer is drawn in."""
    if shown <= GRADE_KNEE:
        return shown
    span = GRADE_CEILING - GRADE_KNEE
    return GRADE_KNEE - span * math.log(1 - (shown - GRADE_KNEE) / span)


def shown_grade(staff: dict[str, Any] | None) -> float:
    return shown_scale(grade_strength(as_seen(staff))) if staff else 0.0


# First-time head coaches are a gamble (PASS83-COACH-MARKET). Until one has coached half a season, screens show ranges,
# and everyone who judges them (computer teams, asking price, market order) judges the range's middle. The engine plays
# games with the true traits. Star workload and rotation depth are not hidden: the plan already shows them.
GRADE_HALF_WIDTH = 10.0          # a shown grade range is this far either side of its middle
RANGE_HALF_WIDTH = 9.5           # the same for each rating
FIRST_LOOK_ERROR = 9.5           # how far, in grade points, the middle of a range can be from the truth
GRADE_PER_TRAIT_POINT = 1.98     # a shift of one point on every trait moves the grade by this much


def unproven(staff: dict[str, Any] | None) -> bool:
    return bool(staff and staff.get("first_time_head_coach")
                and (staff.get("slot") or staff.get("role_preference")) == "head_coach")


def as_seen(staff: dict[str, Any] | None) -> dict[str, Any] | None:
    """The coach as he can be judged: an unproven one's traits moved off the truth by a fixed seeded error. A copy for
    judging and showing only; never save it."""
    if not unproven(staff) or staff.get("seen_only"):
        return staff
    rng = random.Random(f"first-look:{staff_person_id(staff)}")
    shift = rng.uniform(-FIRST_LOOK_ERROR, FIRST_LOOK_ERROR) / GRADE_PER_TRAIT_POINT
    skills = dict(staff.get("skill_traits") or {})
    noise = {key: rng.uniform(-2.5, 2.5) for key in sorted(skills)}
    level = sum(noise.values()) / max(1, len(noise))     # no net noise: the trait middles add up to the grade's
    skills = {key: round(float(value) + shift + noise[key] - level, 2) for key, value in skills.items()}
    personality = dict(staff.get("personality_traits") or {})
    talk = rng.uniform(-2.0, 2.0)
    for key, move in (("communication", talk), ("adaptability", -talk * 1.6), ("ambition", rng.uniform(-3.0, 3.0))):
        if personality.get(key) is not None:
            personality[key] = round(float(personality[key]) + shift + move, 2)
    seen = {**staff, "skill_traits": skills, "personality_traits": personality, "seen_only": True}
    return seen


def judged_grade(staff: dict[str, Any] | None) -> float:
    """The deciding grade as a team can know it: the truth, except for an unproven coach."""
    return staff_grade(as_seen(staff))


def veiled(staff: dict[str, Any]) -> dict[str, Any]:
    """An unproven coach's record as it may leave the server: the middles and the ranges, nothing exact."""
    seen = as_seen(staff)
    hidden = {"reputation", "reputation_grade_target", "rating_change_log", "seen_only"}
    out = {key: value for key, value in seen.items() if key not in hidden}
    strength = grade_strength(seen)
    out["grade"] = round(shown_scale(strength), 1)
    # The same width at the top, where the shown scale is squeezed: shown numbers never differ by more than strength does.
    middle = shown_scale(strength)
    out["grade_range"] = [math.floor(middle - GRADE_HALF_WIDTH), min(math.ceil(middle + GRADE_HALF_WIDTH), int(GRADE_CEILING))]
    traits = dict(seen.get("skill_traits") or {})
    traits.update({key: (seen.get("personality_traits") or {}).get(key)
                   for key in ("communication", "adaptability", "ambition")})
    out["trait_ranges"] = {key: [math.floor(value - RANGE_HALF_WIDTH), math.ceil(value + RANGE_HALF_WIDTH)]
                           for key, value in traits.items() if value is not None}
    return out


_PLAIN = frozenset({str, int, float, bool, type(None)})   # nothing to look inside: most of any answer


def veil_payload(value: Any) -> Any:
    """Every unproven coach anywhere in an answer to the browser, veiled. Every answer passes through here, so it looks
    only inside containers, copies only the path down to a coach it hides and hands everything else back as it is.
    The save is not touched."""
    if isinstance(value, dict):
        if "skill_traits" in value and value.get("first_time_head_coach") and "trait_ranges" not in value:
            value = veiled(value)
        changed = None
        for key, item in value.items():
            if item.__class__ not in _PLAIN:
                new = veil_payload(item)
                if new is not item:
                    changed = changed if changed is not None else dict(value)
                    changed[key] = new
    elif isinstance(value, (list, tuple)):
        changed = None
        for index, item in enumerate(value):
            if item.__class__ not in _PLAIN:
                new = veil_payload(item)
                if new is not item:
                    changed = changed if changed is not None else list(value)
                    changed[index] = new
    else:
        return value
    return value if changed is None else changed


def settle_first_timer(save: dict[str, Any], staff: dict[str, Any]) -> None:
    """Half a season coached: the exact ratings show from now on. The user hears about their own coach once."""
    if not staff.pop("first_time_head_coach", None):
        return
    if staff.get("team_id") and staff.get("team_id") == (save.get("meta") or {}).get("user_team_id"):
        headline = f"{staff.get('name')} has half a season as head coach: grade {round(shown_grade(staff))}."
        append_news_item_once(save, news_item(save, "staff_hire", headline))


def settle_first_timers(save: dict[str, Any], today: str) -> None:
    """On simulation dates: any first-time head coach with half a season behind them."""
    season = str((save.get("meta") or {}).get("season") or "")
    for staff in save.get("staff_slots") or []:
        if unproven(staff) and season and _regular_season_service(staff, season, str(today)[:10])[0] >= 0.5:
            settle_first_timer(save, staff)


def grade_strength(staff: dict[str, Any] | None) -> float:
    """A coach's traits on the grade's scale, with no limits."""
    if not staff:
        return 0.0
    values = [float(value) for value in (staff.get("skill_traits") or {}).values()]
    if not values:
        return 50.0
    personality = staff.get("personality_traits") or {}
    modifier = (float(personality.get("communication") or 50) - 50) * 0.08 + (float(personality.get("adaptability") or 50) - 50) * 0.05
    raw = sum(values) / len(values) + modifier
    return 60 + (raw - 60) * 1.75


# The head coach market (PASS83-COACH-MARKET): a few experienced coaches about as good as the lower half of those
# employed (they grade about 51 to 81), a few first-time head coaches, and the rest clearly worse. Nobody generated
# matches the best employed coaches.
FIRST_TIMER = -1           # a first-time head coach; their true level is drawn (FIRST_TIMER_LEVELS)
# Every first-timer is expected to be the same (PASS83): what they are underneath varies.
FIRST_TIMER_MEAN, FIRST_TIMER_SPREAD = 69.5, 8.0
FIRST_TIMER_BOUNDS = (50.0, 86.0)
HEAD_COACH_MARKET = [79, 76, FIRST_TIMER, 73, FIRST_TIMER, 69, FIRST_TIMER, 64, FIRST_TIMER, 59, 57, 55, 53, 51, 49, 47, 45, 43, 41, 39]
# Later summers' intake: experienced coaches in the order they are used when the market has room, and first-timers to
# keep that many waiting.
HEAD_COACH_INTAKE = [77, 66, 55, 61, 50, 46]
FIRST_TIMER_INTAKE = [FIRST_TIMER] * 4
FIRST_TIMERS_AVAILABLE = 4
FIRST_TIME_PRICE = 0.8


def price_first_timer(candidate: dict[str, Any]) -> None:
    """Nobody has paid them to run a team yet: cheaper and shorter, until they have half a season."""
    if unproven(candidate):
        candidate["asking_salary_millions"] = round(candidate["asking_salary_millions"] * FIRST_TIME_PRICE, 2)
        candidate["asking_years"] = 2


def generated_market_grade_ladder(slot: str) -> list[float]:
    if slot == "head_coach":
        return list(HEAD_COACH_MARKET)
    if slot in {"offensive_coordinator", "defensive_coordinator"}:
        return [74, 70, 68, 66, 64, 62, 60, 58, 56, 54, 52, 50, 48, 46, 44, 42]
    return [72, 69, 67, 65, 63, 61, 59, 57, 55, 53, 51, 49, 47, 45, 43, 41]


def apply_head_coach_reputation(slot: dict[str, Any], coach_name: str, grade: float | None = None) -> None:
    """Calibrate a real head coach's slot once to his reputation grade. ``grade`` rates a coach the table lacks
    (the replayed 2025-26 season's documented interim, data/research/staffs_2025_26.json); saves never pass it."""
    target = HEAD_COACH_REPUTATION_GRADES.get(normalize_name(coach_name)) if grade is None else float(grade)
    if target is None or slot.get("slot") != "head_coach" or slot.get("rating_change_log"):
        return
    # Calibrate once. Reapplying on every save load kept nudging the ratings, so the same season simulated in one
    # call or day by day drifted apart once development started reading the save's head coach (2026-11-19).
    if slot.get("coach_reputation_source") == "bleacher_report_2026_soft_rank":
        return
    # Spread fix (RATINGS-SPREAD-1203): the old target squeezed the grade's distance from 60 by 1.75 and then blended
    # in 25% of the made-up starting values, so the best coach (grade 93) landed at 79 and nobody reached the 80s.
    # The reputation grade is now the trait level itself (93 shows as about 90), with a small seeded wobble kept.
    skill_target = clamp(target, 25.0, 99.0)
    traits = slot.setdefault("skill_traits", {})
    weights = {
        "rotation_management": 0.98,
        "locker_room": 1.03,
        "scheme_balance": 1.0,
    }
    for key, weight in weights.items():
        old = float(traits.get(key) or skill_target)
        traits[key] = round(clamp(old * 0.1 + skill_target * weight * 0.9, 20.0, 99.0), 2)
    personality = slot.setdefault("personality_traits", {})
    personality["communication"] = round(clamp(float(personality.get("communication") or skill_target) * 0.1 + skill_target * 0.9, 20, 99), 2)
    personality["adaptability"] = round(clamp(float(personality.get("adaptability") or skill_target) * 0.1 + skill_target * 0.9, 20, 99), 2)
    slot["reputation"] = round(staff_grade(slot), 2)
    slot["reputation_grade_target"] = target
    slot["coach_reputation_source"] = "bleacher_report_2026_soft_rank"
    slot["notes"] = (
        f"{slot.get('notes', '')} Head-coach gameplay grade softly calibrated from user-supplied 2026 coach ranking; "
        "ranking is treated as reputation input, not hard truth."
    ).strip()


def normalize_name(value: str) -> str:
    return " ".join(str(value or "").strip().lower().replace(".", "").split())


def staff_effect_summary(staff: dict[str, Any]) -> dict[str, Any]:
    staff = as_seen(staff)
    grade = staff_grade(staff)
    slot = staff.get("slot")
    if slot == "performance_lead":
        return {
            "injury_prevention": round((grade - 60) * 0.004, 3),
            "conditioning": round((float((staff.get("skill_traits") or {}).get("conditioning") or grade) - 60) * 0.004, 3),
            "recovery": round((float((staff.get("skill_traits") or {}).get("recovery_planning") or grade) - 60) * 0.004, 3),
        }
    if slot == "development_lead":
        return {"development_multiplier_delta": round((grade - 60) * 0.006, 3)}
    if slot == "scouting_lead":
        return {"scouting_noise_delta": round(-(grade - 60) * 0.08, 3)}
    if slot in COORDINATOR_SLOTS:
        return {"coach_star_equivalent": round(clamp(coordinator_engine_rating(staff) / 20, 0, 5), 2)}
    if slot == "head_coach":
        return {"coach_star_equivalent": round(clamp(grade / 20, 0, 5), 2)}
    return {"grade": round(shown_scale(grade), 2)}


def staff_effect_rows(staff: dict[str, Any]) -> list[dict[str, Any]]:
    staff = as_seen(staff)
    grade = staff_grade(staff)
    slot = staff.get("slot")
    traits = staff.get("skill_traits") or {}
    if slot == "head_coach":
        return [
            effect_row("Coach stars", grade, "Overall staff quality translated to the 0-5 coach star scale.", stars=grade / 20),
            effect_row("Rotation management", traits.get("rotation_management", grade), "Game-plan minutes for each opponent, and easing players back in after injuries."),
            effect_row("Player relations", traits.get("locker_room", grade), "Player buy-in (a small boost at both ends) and the head coach's share of player development."),
            effect_row("Game management", traits.get("scheme_balance", grade), "In-game adjustments at both ends, with a larger edge in the playoffs."),
            effect_row("Star workload", star_workload_score(coach_star_workload(staff)),
                       star_workload_text(coach_star_workload(staff))),
            effect_row("Rotation depth", rotation_depth_score(coach_rotation_depth(staff)),
                       rotation_depth_text(coach_rotation_depth(staff))),
            *close_call_rows(staff),
        ]
    if slot == "offensive_coordinator":
        return [
            effect_row("Coach stars", coordinator_engine_rating(staff), "Average of the three ratings below, the ones the game sim uses (60 = 3 stars, no effect).",
                       stars=coordinator_engine_rating(staff) / 20),
            effect_row("Shot quality", traits.get("shot_quality", grade), "The main offensive coaching effect for any roster."),
            effect_row("Spacing design", traits.get("spacing_design", grade), "An offensive boost from how he spaces the floor."),
            effect_row("Creator usage", traits.get("player_usage", grade), "An offensive boost from how he uses your ball handlers."),
        ]
    if slot == "defensive_coordinator":
        return [
            effect_row("Coach stars", coordinator_engine_rating(staff), "Average of the three ratings below, the ones the game sim uses (60 = 3 stars, no effect).",
                       stars=coordinator_engine_rating(staff) / 20),
            effect_row("Coverage design", traits.get("coverage_design", grade), "The main defensive coaching effect for any roster."),
            effect_row("Matchup scheming", traits.get("matchup_adjustment", grade), "Hiding weak defenders, targeting the opponent's, game-plan minutes and playoff edge."),
            effect_row("Discipline", traits.get("discipline", grade), "Fewer defensive breakdowns and fewer fouls."),
        ]
    if slot == "development_lead":
        return [
            effect_row("Growth boost", grade, "Monthly development odds for young and role-changing players."),
            effect_row("Skill work", traits.get("skill_development", grade), "Trait-level growth from training and role clarity."),
            effect_row("Prospect patience", traits.get("prospect_patience", grade), "Helps raw players grow without overreacting to early mistakes."),
            effect_row("Feedback clarity", traits.get("feedback_clarity", grade), "Growth rate, with extra focus on reads, decisions and team defense."),
        ]
    if slot == "scouting_lead":
        return [
            effect_row("Scouting accuracy", grade, "Narrows draft fog and improves outlier detection."),
            effect_row("Talent eval", traits.get("talent_eval", grade), "General board quality and prospect ranking signal."),
            effect_row("Risk modeling", traits.get("risk_modeling", grade), "Better odds of catching bust risk and hidden upside."),
            effect_row("Global coverage", traits.get("international_coverage", grade), "Improves nontraditional prospect reads."),
        ]
    if slot == "performance_lead":
        return [
            effect_row("Availability", grade, "Overall health, fatigue, recovery, and return-to-play support."),
            effect_row("Injury prevention", traits.get("injury_prevention", grade), "Modestly lowers injury odds on every body part."),
            effect_row("Conditioning", traits.get("conditioning", grade), "Slows fatigue accumulation during heavy workloads."),
            effect_row("Recovery planning", traits.get("recovery_planning", grade), "Shortens recovery and rust windows."),
        ]
    return [effect_row("Staff grade", grade, "General staff quality.")]


def close_call_rows(staff: dict[str, Any]) -> list[dict[str, Any]]:
    """The close-call habits as working-style rows. A habit a coach does not have gets no row. For a real coach the
    words describe his past record, not a fixed personality."""
    rows = []
    real = not made_up_coach(staff)
    lean = coach_defense_lean(staff)
    if abs(lean) >= 0.05:
        if real:
            text = f"{'Defenders' if lean > 0 else 'Scorers'} have played more on his teams."
        else:
            text = f"In close calls he gives {'the better defender' if lean > 0 else 'the better scorer'} the minutes."
        rows.append(effect_row("Defense or scoring", 50 + 50 * lean, text))
    trust = coach_veteran_trust(staff)
    if abs(trust) >= 0.05:
        rows.append(effect_row("Veteran trust", 50 + 50 * trust,
                               f"In close calls he gives the {'veteran' if trust > 0 else 'young player'} the minutes."))
    return rows


def with_record(staff: dict[str, Any]) -> dict[str, Any]:
    """A head coach as the screens show him: his close-call habits in words. Others are unchanged."""
    lines = [row["description"] for row in close_call_rows(staff)]
    return {**staff, "record": lines} if lines else staff


def coordinator_engine_rating(staff: dict[str, Any]) -> float:
    """A coordinator's average effect rating: the game sim uses his three skill ratings (each as stars, rating / 20)
    and none of his personality, so this, not the staff grade, is the honest star shorthand for his impact."""
    traits = staff.get("skill_traits") or {}
    values = [float(traits.get(key) or staff_grade(staff) or NEUTRAL_STAFF_RATING) for key in SLOT_SKILLS.get(staff.get("slot"), [])]  # as save.trait_value
    return sum(values) / len(values) if values else staff_grade(staff)


def effect_row(label: str, value: Any, description: str, stars: float | None = None) -> dict[str, Any]:
    numeric = clamp(float(value or 0.0), 0, 100)
    return {
        "label": label,
        "value": round(numeric, 2),
        "bar_value": round(numeric, 2),
        "stars": round(clamp(float(stars), 0, 5), 2) if stars is not None else None,
        "description": description,
    }


def staff_role_effect(slot: str) -> str:
    return ROLE_EFFECTS.get(slot, "General staff quality affects save-state team operations.")


def staff_turnover_draw(save: dict[str, Any], season: str, team_id: str, decision: str) -> float:
    return random.Random(f"{staff_save_seed(save)}:{season}:{team_id}:staff_turnover:{decision}").random()


def staff_win_gap(record: dict[str, Any], expected_pct: float) -> tuple[int, float]:
    wins = int(record.get("wins") or 0)
    games = wins + int(record.get("losses") or 0)
    return games, 82 * (wins / games - expected_pct) if games else 0.0


def remember_opening_coaching_staff(save: dict[str, Any]) -> None:
    season = str((save.get("meta") or {}).get("season") or "")
    if not season or (save.get("staff_opening_coaches") or {}).get("season") == season:
        return
    save["staff_opening_coaches"] = {
        "season": season,
        "teams": {
            staff["team_id"]: staff_person_id(staff)
            for staff in save.get("staff_slots", [])
            if staff.get("slot") == "head_coach" and staff.get("team_id")
        },
    }


def staff_turnover_recommendation(
    team: dict[str, Any], current: dict[str, Any], date: str, action: str, reason: str,
    *, review_period: str, win_gap: float | None = None,
) -> dict[str, Any]:
    return {
        "id": stable_id("ai_staff_rec", date, team["id"], current["slot"], action),
        "team_id": team["id"],
        "team_abbrev": team["abbrev"],
        "slot": current["slot"],
        "role_label": ROLE_LABELS[current["slot"]],
        "current_staff": compact_staff(current),
        "candidate": None,
        "candidate_id": None,
        "current_grade": round(shown_grade(current), 2),
        "candidate_grade": None,
        "upgrade": 0.0,
        "trigger_score": 100.0,
        "action": action,
        "firing_reason": reason,
        "review_period": review_period,
        "wins_vs_preseason_per_82": round(win_gap, 2) if win_gap is not None else None,
    }


def offseason_coaching_recommendations(canonical: dict[str, Any], save: dict[str, Any]) -> list[dict[str, Any]]:
    from .save import human_controlled_team_ids

    season = save["meta"]["season"]
    date = save["state"]["current_date"]
    humans = human_controlled_team_ids(save)
    expectations = (save.get("staff_preseason_expectations") or {}).get(season)
    if expectations is None:
        expectations = staff_win_expectations(canonical.get("team_strategic_states", []))
    record_coach_titles(save)
    losses_by_team = lost_wins_by_team(save)
    seed = staff_save_seed(save)
    opening = save.get("staff_opening_coaches") or {}
    opening_heads = opening["teams"] if opening.get("season") == season else {}
    recommendations = []
    for team in sorted(canonical.get("teams", []), key=lambda row: row["id"]):
        team_id = team["id"]
        # COACHES-FREE-AGENTS: the season against what this roster was expected to do (coach_review).
        review = team_review(canonical, save, team_id, expectations.get(team_id, 0.5), losses_by_team)
        head = current_staff_slot(save, team_id, "head_coach")
        context = review_context(save, head, review) if head and review else None
        if context:
            remember_review(save, head, review)
        if team_id in humans:
            continue
        if not review or review["games"] < 70:
            continue
        if not head:
            continue
        season_firings = {
            row["slot"] for row in save.get("staff_firing_history", [])
            if row.get("season") == season and row.get("team_id") == team_id
        }
        new_head = (
            "head_coach" in season_firings or is_interim_staff(head)
            or opening_heads.get(team_id, staff_person_id(head)) != staff_person_id(head)
        )
        if is_interim_staff(head):
            # The historical fit retained 10 of 33 interims through the following opening.
            if "head_coach" in season_firings and staff_turnover_draw(save, season, team_id, "interim") < 1 / 3:
                recommendations.append(staff_turnover_recommendation(
                    team, head, date, "retain_interim", "interim kept after season review", review_period="offseason",
                ))
        elif staff_retires_after_season(head, seed, season):
            new_head = True
        elif staff_change_permission(save, team_id, "head_coach")["can_fire"]:
            chance = head_coach_firing_chance(review["gap"], offseason=True, **context)
            if staff_turnover_draw(save, season, team_id, "summer_head") < chance:
                recommendations.append(staff_turnover_recommendation(
                    team, head, date, "fire_only", firing_reason(review, context), review_period="offseason",
                    win_gap=review["gap"],
                ))
                new_head = True

    return recommendations


def simulate_ai_staff_changes(
    canonical: dict[str, Any],
    save: dict[str, Any],
    from_date: str,
    through_date: str,
    seed: int = 1,
    limit: int = 8,
    *,
    vacancies_only: bool = False,
) -> dict[str, Any]:
    from .save import human_controlled_team_ids

    rng = random.Random(f"{seed}:{from_date}:{through_date}:ai_staff_changes")
    teams = sorted(canonical.get("teams", []), key=lambda item: item["abbrev"])
    states = {state.get("team_id"): state for state in canonical.get("team_strategic_states", [])}
    offices = {profile.get("team_id"): profile for profile in canonical.get("front_office_profiles", [])}
    recommendations: list[dict[str, Any]] = []
    reserved_candidate_ids: set[str] = set()
    season = str((save.get("meta") or {}).get("season") or "")
    humans = human_controlled_team_ids(save)
    firing_history = save.get("staff_firing_history") or []
    save_phase = str((save.get("state") or {}).get("phase") or "")
    offseason = save_phase in {"offseason", "draft_lottery", "draft", "re_signing", "free_agency", "training_camp"}
    seasonal_review = through_date[5:] in {"02-05", "09-01", "10-01"} or offseason
    head_review = (
        save_phase == "regular_season" and from_date[:7] != through_date[:7]
        and through_date[5:7] in {"11", "12", "01", "02", "03", "04"}
    )
    expectations = (save.get("staff_preseason_expectations") or {}).get(season)
    if expectations is None:
        expectations = staff_win_expectations(list(states.values()))
    if head_review:
        note_departures(canonical, save, through_date)
    losses_by_team = lost_wins_by_team(save) if head_review else {}
    market_by_slot = {}
    for team in teams:
        team_id = team["id"]
        if team_id in humans:
            continue
        slots = {staff["slot"]: staff for staff in save.get("staff_slots", []) if staff.get("team_id") == team_id}
        record = save.get("team_records", {}).get(team_id, {})
        state = states.get(team_id, {})
        office = offices.get(team_id, {})
        team_pressure = float(state.get("pressure") or office.get("owner_pressure") or 55.0)
        games, win_gap = staff_win_gap(record, expectations.get(team_id, 0.5))
        if vacancies_only:
            recent_skid, injury_burden = {}, 0.0
        else:
            injury_burden = staff_team_injury_burden(canonical, save, team_id)
            recent_skid = staff_recent_skid(save, team_id)
        legacy_expectation = clamp(0.25 + float(state.get("contention_ceiling") or 55.0) / 170.0, 0.25, 0.72)
        win_pct = float(record.get("wins") or 0) / max(1, games)
        underperforming = games >= 20 and win_pct + 0.12 < legacy_expectation and injury_burden < 18.0
        for slot in STAFF_SLOTS:
            if not (current := slots.get(slot)):
                continue
            interim = is_interim_staff(current)
            if vacancies_only and (not interim or slot not in COACHING_SLOTS):
                continue
            permission = staff_change_permission(save, team_id, slot)
            if not permission["can_negotiate"]:
                continue
            fired_this_season = any(
                item.get("team_id") == team_id and item.get("slot") == slot and item.get("season") == season
                for item in firing_history
            )
            if slot == "head_coach":
                if not interim:
                    if (not head_review or games < IN_SEASON_MIN_GAMES or fired_this_season
                            or not permission["can_fire"]):
                        continue
                    review = team_review(canonical, save, team_id, expectations.get(team_id, 0.5), losses_by_team)
                    context = review_context(save, current, review)
                    chance = head_coach_firing_chance(in_season_gap(review), offseason=False, **context)
                    if staff_turnover_draw(save, season, team_id, f"monthly_head:{through_date[:7]}") < chance:
                        recommendations.append(staff_turnover_recommendation(
                            team, current, through_date, "fire_only", firing_reason(review, context),
                            review_period="in_season", win_gap=review["gap"],
                        ))
                    continue
                # Review the interim from an in-season dismissal once, during the summer.
                if fired_this_season and not vacancies_only:
                    continue
            if not interim and (fired_this_season or not permission["can_fire"]):
                continue

            score, reasons = ai_staff_trigger_score(current, slot, state, team_pressure, underperforming, through_date)
            support_signal = staff_support_failure_signal(canonical, save, team_id, slot, seasonal_review)
            if support_signal:
                score += support_signal["score"]
                reasons.append(support_signal["reason"])
            if slot != "head_coach":
                score -= 6.0
            if fired_this_season and interim:
                score += 9.0
                reasons.append("interim_review_due")

            if slot not in market_by_slot:
                market_by_slot[slot] = generate_staff_market(canonical, save, slot=slot)[:18]
            market_sample = market_by_slot[slot]
            current_grade = judged_grade(current)
            best_market_grade = max((judged_grade(candidate) for candidate in market_sample), default=0.0)
            if current_grade <= 68 and best_market_grade >= 82:
                score += 10.0
                reasons.append("rare_elite_staff_market_candidate")
            elif best_market_grade >= 88 and best_market_grade - current_grade >= 7.0:
                score += 8.0
                reasons.append("elite_staff_market_upgrade_available")
            elif current_grade <= 76 and best_market_grade >= 82 and best_market_grade - current_grade >= 6.0:
                score += 5.5
                reasons.append("clear_staff_market_upgrade_available")
            if (not interim or slot not in COACHING_SLOTS) and score < (28 if seasonal_review else 36):
                continue

            max_offer = max_staff_offer_millions(canonical, save, team_id, slot)
            candidates = []
            for candidate in market_sample:
                if candidate["id"] in reserved_candidate_ids:
                    continue
                if slot in COACHING_SLOTS and interim and candidate.get("former_staff_id") and candidate["former_staff_id"] == current.get("previous_staff_id"):
                    continue
                ask = float(candidate.get("asking_salary_millions") or role_salary_anchor(slot))
                upgrade = judged_grade(candidate) - current_grade
                minimum_upgrade = 5.0
                if judged_grade(candidate) >= 82 and current_grade <= 68:
                    minimum_upgrade = 3.0
                if interim and slot in COACHING_SLOTS:
                    minimum_upgrade = 0.0
                if slot in COACHING_SLOTS:
                    min_salary = ask * (0.96 if candidate.get("market_status") == "free_agent" else 1.0)
                    if min_salary > max_offer:
                        continue
                elif max_offer and ask > max_offer * 1.08:
                    continue
                if upgrade < minimum_upgrade:
                    continue
                candidates.append((upgrade + min(8.0, max_offer - ask) * 0.12, candidate, ask))
            if not candidates:
                continue
            _, candidate, ask = max(candidates, key=lambda item: (item[0], item[1].get("grade", 0), item[1].get("name", "")))
            better_replacement = judged_grade(candidate) - current_grade >= 7.0 and judged_grade(candidate) >= 80.0
            if better_replacement:
                reasons.append("immediate_better_replacement_available")
            reserved_candidate_ids.add(candidate["id"])
            recommendations.append({
                "id": stable_id("ai_staff_rec", through_date, team_id, slot, candidate["id"]),
                "team_id": team_id,
                "team_abbrev": team["abbrev"],
                "slot": slot,
                "role_label": ROLE_LABELS[slot],
                "current_staff": compact_staff(current),
                "candidate": candidate,
                "candidate_id": candidate["id"],
                "current_grade": round(shown_grade(current), 2),
                "candidate_grade": round(shown_grade(candidate), 2),
                "upgrade": round(shown_grade(candidate) - shown_grade(current), 2),
                "trigger_score": round(score + rng.uniform(-1.5, 1.5), 2),
                "reasons": reasons,
                "action": "hire_replacement" if interim else "fire_then_hire",
                "firing_reason": (
                    support_signal["reason"].replace("_", " ") if support_signal else
                    staff_firing_reason(slot, record, legacy_expectation, recent_skid, underperforming, injury_burden,
                                        seasonal_review, replacement_available=better_replacement)
                ),
                "recommended_offer": {
                    "annual_salary_millions": round(min(ask, max_offer), 2),
                    "years": int(candidate.get("asking_years") or 2),
                },
                "max_offer_millions": round(max_offer, 2),
            })
    recommendations.sort(key=lambda item: (-float(item["trigger_score"]), -float(item["upgrade"]), item["team_abbrev"], item["slot"]))
    return {
        "from_date": from_date,
        "through_date": through_date,
        "seed": seed,
        "recommendation_count": min(len(recommendations), max(0, limit)),
        "recommendations": recommendations[:max(0, limit)],
        "notes": "Seeded coach reviews and staff market recommendations for AI teams.",
    }


def staff_team_injury_burden(canonical: dict[str, Any], save: dict[str, Any], team_id: str) -> float:
    injured = {
        state.get("player_id")
        for state in save.get("health_states", [])
        if state.get("availability_status") and state.get("availability_status") != "active"
    }
    burden = 0.0
    for player in canonical.get("players", []):
        if player.get("team_id") == team_id and player.get("id") in injured:
            burden += float(player.get("minutes_projection") or 0.0)
    return round(burden, 2)


def staff_support_failure_signal(canonical: dict[str, Any], save: dict[str, Any], team_id: str, slot: str, seasonal_review: bool) -> dict[str, Any] | None:
    if not seasonal_review:
        return None
    if slot == "development_lead":
        signal = staff_development_signal(save, team_id)
        if signal["failed"]:
            return {"score": 13.0, "reason": "team_development_lagged_expectations"}
    if slot == "scouting_lead":
        signal = staff_draft_return_signal(save, team_id)
        if signal["failed"]:
            return {"score": 12.0, "reason": "recent_draft_return_disappointed"}
    if slot == "performance_lead":
        missed = staff_team_games_missed(canonical, save, team_id)
        if missed >= 170:
            return {"score": 12.0, "reason": "team_injury_burden_too_high"}
    return None


def staff_development_signal(save: dict[str, Any], team_id: str) -> dict[str, Any]:
    # Coverage-only records must not change the existing staff grading sample.
    events = [event for event in save.get("development_events", []) if event.get("team_id") == team_id and event.get("trait_deltas")]
    if len(events) < 12:
        return {"failed": False, "event_count": len(events), "positive_gain": 0.0}
    positive = sum(
        max(0.0, float(delta))
        for event in events
        for delta in (event.get("trait_deltas") or {}).values()
    )
    expected = max(1.2, len(events) * 0.075)
    return {"failed": positive < expected, "event_count": len(events), "positive_gain": round(positive, 3), "expected": round(expected, 3)}


def staff_draft_return_signal(save: dict[str, Any], team_id: str) -> dict[str, Any]:
    rookies = [
        rookie for rookie in save.get("incoming_rookies", [])
        if rookie.get("team_id") == team_id and int(rookie.get("overall_pick") or 999) <= 20
    ]
    if not rookies:
        return {"failed": False, "rookie_count": 0}
    poor = [
        rookie for rookie in rookies
        if float(rookie.get("current_ability") or 50.0) < 45.0 and float(rookie.get("potential") or 60.0) < 66.0
    ]
    return {"failed": len(poor) >= max(1, len(rookies)), "rookie_count": len(rookies), "poor_return_count": len(poor)}


def staff_team_games_missed(canonical: dict[str, Any], save: dict[str, Any], team_id: str) -> int:
    team_player_ids = {player.get("id") for player in canonical.get("players", []) if player.get("team_id") == team_id}
    team_player_ids.update(
        player.get("id")
        for player in save.get("generated_players", [])
        if player.get("team_id") == team_id or (save.get("roster_overrides") or {}).get(player.get("id")) == team_id
    )
    return sum(
        int(state.get("games_missed") or 0)
        for state in save.get("health_states", [])
        if state.get("player_id") in team_player_ids
    )


def staff_recent_skid(save: dict[str, Any], team_id: str, window: int = 17) -> dict[str, int]:
    logs = [
        log for log in save.get("team_game_logs", [])
        if log.get("team_id") == team_id and log.get("result") in {"W", "L"}
    ]
    logs = sorted(logs, key=lambda item: str(item.get("date") or ""))[-window:]
    wins = sum(1 for log in logs if log.get("result") == "W")
    losses = sum(1 for log in logs if log.get("result") == "L")
    return {"wins": wins, "losses": losses, "games": len(logs)}


def staff_firing_reason(
    slot: str,
    record: dict[str, Any],
    expected_pct: float,
    recent_skid: dict[str, int],
    underperforming: bool,
    injury_burden: float,
    seasonal_review: bool,
    replacement_available: bool = False,
) -> str:
    if replacement_available:
        return "immediate better replacement available"
    if recent_skid.get("games", 0) >= 8 and recent_skid.get("losses", 0) >= 10:
        return f"on {recent_skid.get('wins', 0)}-{recent_skid.get('losses', 0)} skid"
    wins = int(record.get("wins") or 0)
    losses = int(record.get("losses") or 0)
    games = wins + losses
    expected_wins = int(round(expected_pct * max(82, games or 82)))
    if underperforming and games:
        return f"disappointing season: {wins}-{losses}, expected {expected_wins}+ wins"
    if injury_burden >= 18.0:
        return "interim review after injuries clouded evaluation"
    if seasonal_review:
        return f"{ROLE_LABELS.get(slot, slot)} review after season checkpoint"
    return "staff performance review"


def compact_staff(staff: dict[str, Any] | None) -> dict[str, Any]:
    if not staff:
        return {"name": "Vacant", "grade": 0.0}
    contract = staff.get("contract") or {}
    return {
        "id": staff.get("id"),
        "name": staff.get("name"),
        "slot": staff.get("slot"),
        "grade": round(shown_grade(staff), 2),
        "salary_millions": round(float(contract.get("annual_salary_millions") or 0), 2),
        "years_remaining": int(contract.get("years_remaining") or 0),
        "status": staff.get("status"),
    }


def ai_staff_trigger_score(
    current: dict[str, Any],
    slot: str,
    state: dict[str, Any],
    pressure: float,
    underperforming: bool,
    through_date: str,
) -> tuple[float, list[str]]:
    grade = judged_grade(current)
    security = float(current.get("job_security") or clamp(58 + (grade - 60) * 0.35, 35, 88))
    contract = current.get("contract") or {}
    phase = str(state.get("phase") or state.get("timeline") or "")
    reasons: list[str] = []
    score = 0.0
    if is_interim_staff(current):
        score += 32
        reasons.append("interim_placeholder")
    if int(contract.get("years_remaining") or 0) <= 0:
        score += 22
        reasons.append("expired_staff_contract")
    if grade < 56:
        score += (56 - grade) * 0.85 + 8
        reasons.append("staff_grade_below_league_standard")
    if grade >= 86 and not is_interim_staff(current):
        score -= 5.5
        reasons.append("high_grade_job_security")
    elif grade < 72:
        score += (72 - grade) * 0.20
        reasons.append("staff_grade_pressure")
    if security >= 72:
        score -= min(7.0, (security - 72) * 0.28)
    elif security <= 48:
        score += min(7.0, (48 - security) * 0.32)
        reasons.append("low_job_security")
    if underperforming and slot in VOLATILE_STAFF_SLOTS:
        score += 8 + max(0.0, pressure - 65) * 0.10
        reasons.append("team_underperforming_expectations")
    if pressure >= 76 and slot in VOLATILE_STAFF_SLOTS:
        score += 5
        reasons.append("owner_pressure")
    if phase in {"rebuilding", "developing"} and slot in {"development_lead", "scouting_lead"}:
        score += 4
        reasons.append("phase_values_development_and_scouting")
    if phase in {"contending", "contending_with_future_upside"} and slot in VOLATILE_STAFF_SLOTS:
        score += 3
        reasons.append("phase_values_win_now_staff")
    if through_date[5:] in {"02-05", "09-01", "10-01"}:
        score += 3
        reasons.append("calendar_review_point")
    if not reasons:
        reasons.append("soft_staff_market_monitoring")
    return score, reasons


def candidate_rank(candidate: dict[str, Any]) -> int:
    try:
        return int(str(candidate.get("id", "")).split("-")[-3])
    except (ValueError, IndexError):
        return int(round(100 - float(candidate.get("grade") or 0)))


def slot_fit_bonus(slot: str, strategic: dict[str, Any]) -> float:
    needs = " ".join(str(item) for item in strategic.get("needs", []))
    timeline = str(strategic.get("phase") or strategic.get("timeline") or "")
    bonus = 0.0
    if slot == "offensive_coordinator" and any(token in needs for token in ["creation", "shooting", "spacing"]):
        bonus += 2.0
    if slot == "defensive_coordinator" and any(token in needs for token in ["defense", "rim", "poa"]):
        bonus += 2.0
    if slot == "development_lead" and any(token in timeline for token in ["rebuild", "upside", "youth"]):
        bonus += 2.2
    if slot == "scouting_lead" and any(token in timeline for token in ["rebuild", "future"]):
        bonus += 1.8
    if slot == "performance_lead" and any(token in timeline for token in ["contending", "older"]):
        bonus += 1.6
    return bonus


def role_salary_anchor(slot: str) -> float:
    return {
        "head_coach": 8.0,
        "offensive_coordinator": 3.4,
        "defensive_coordinator": 3.4,
        "development_lead": 2.4,
        "scouting_lead": 2.2,
        "performance_lead": 2.2,
    }.get(slot, 2.0)


def resolve_team(canonical: dict[str, Any], query: str) -> dict[str, Any]:
    low = query.strip().lower()
    matches = [team for team in canonical.get("teams", []) if team["abbrev"].lower() == low or team["id"].lower() == low]
    matches = matches or [team for team in canonical.get("teams", []) if low in team["name"].lower()]
    if not matches:
        raise ValueError(f"No team found matching {query!r}")
    return matches[0]


def staff_transaction_log(save: dict[str, Any], transaction_type: str, proposal_id: str, teams: list[str], assets: dict[str, Any], evaluations: list[dict[str, Any]]) -> dict[str, Any]:
    log = TransactionLog(
        id=stable_id("transaction_log", transaction_type, proposal_id, save.get("state", {}).get("current_date")),
        date=save.get("state", {}).get("current_date") or "",
        transaction_type=transaction_type,
        proposal_id=proposal_id,
        status="applied_to_save_ledger",
        teams=teams,
        assets=assets,
        evaluations=evaluations,
        source_ids=["src_gameplay_staff_seed_v1"],
        notes="Staff transaction applied to league_save_v1 only. Canonical preseason data remains immutable.",
    )
    return {**to_plain(log), "season": (save.get("meta") or {}).get("season")}


def news_item(save: dict[str, Any], kind: str, headline: str) -> dict[str, Any]:
    date = save.get("state", {}).get("current_date") or ""
    return {
        "id": stable_id("news", kind, date, headline),
        "date": date,
        "kind": kind,
        "headline": headline,
        "status": "unread",
    }


def append_news_item_once(save: dict[str, Any], item: dict[str, Any]) -> None:
    items = save.setdefault("news_items", [])
    marker = (item.get("kind"), item.get("date"), item.get("headline"))
    if marker in {(news.get("kind"), news.get("date"), news.get("headline")) for news in items}:
        return
    items.append(item)
