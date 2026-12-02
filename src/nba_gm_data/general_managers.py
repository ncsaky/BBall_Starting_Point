"""General managers as people (OWNER-JOB-REPUTATION, build step 2; design: docs/agents/tasks/owner-job-reputation-design.md).

Today's front-office traits (front_office.py: savvy, urgency, patience, loyalty, habits, connections) belong to a team.
Here they belong to a named person, the team's general manager, and move with him:

- The 30 real decision-makers start in their jobs (data/research/front_office_reputations_2026_11.json), with the year
  they took charge where the research gives it. The user is a person too ("You" until a name is typed).
- Behind them sits a pool of candidates: rising assistants (made-up names, traits drawn like an unreputed office's)
  and fired general managers waiting for a second chance.
- Each summer, when the playoffs end, every AI general manager is reviewed against the same expected wins that judge
  coaches (coach_review.team_review), on a gentler curve: a general manager's exit follows the recent record less
  closely than a coach's (Stanford GSB study), the median tenure is about five seasons, and four to six jobs change a
  year. A long-serving champion is close to unfireable. A few retire.
- A change of general manager changes how the team trades: the incoming person's traits replace the outgoing one's in
  ``save['front_office_traits']`` (the owner's spending habits stay with the team). The news says who came in and
  what he is known for.

Dice are used for AI general managers only (seeded by the save); the user is never judged here (the owner meter is
owner.py, with no dice). Stage 2 saves only (user 2026-11-29: "I really only care about the Stage 2 engine"); saves on
today's engine have no general managers and are unchanged.
"""
from __future__ import annotations

import random
import statistics
from typing import Any

STORE = "general_managers"
USER_PERSON_ID = "gm_user"
PERSON_TRAITS = ("savvy", "urgency", "patience", "loyalty")
OWNER_HABITS = {"tax_averse", "spends_tax"}   # the owner's spending: stays with the team when the GM leaves

# The real decision-maker of each team and the season he took charge (start year). From the research file's
# "decision_maker" lines; Pat Riley's 1995 from the design's sourced reference (Hoops Rumors longest-tenured list).
# Koby Altman (Cleveland GM from June 2017, president 2022), Lawrence Frank (Clippers, head of basketball operations
# from August 2017) and Tim Connelly (Minnesota, May 2022): Basketball-Reference executives pages and Hoops Rumors'
# longest-tenured list (data/research/front_office_current_tenures_2026.csv, OWNER-FOLLOWUPS).
# None: the research names him but not the year; treated as an established regime of DEFAULT_TENURE seasons.
REAL_GMS: dict[str, tuple[str, int | None]] = {
    "ATL": ("Onsi Saleh", 2025), "BOS": ("Brad Stevens", 2021), "BKN": ("Sean Marks", 2016),
    "CHA": ("Jeff Peterson", 2024), "CHI": ("Bryson Graham", 2026), "CLE": ("Koby Altman", 2017),
    "DAL": ("Masai Ujiri", 2026), "DEN": ("Ben Tenzer", 2025), "DET": ("Trajan Langdon", 2024),
    "GSW": ("Mike Dunleavy Jr.", 2023), "HOU": ("Rafael Stone", 2020), "IND": ("Chad Buchanan", 2017),
    "LAC": ("Lawrence Frank", 2017), "LAL": ("Rob Pelinka", 2017), "MEM": ("Zach Kleiman", 2019),
    "MIA": ("Pat Riley", 1995), "MIL": ("Jon Horst", 2017), "MIN": ("Tim Connelly", 2022),
    "NOP": ("Joe Dumars", 2025), "NYK": ("Leon Rose", 2020), "OKC": ("Sam Presti", 2007),
    "ORL": ("Anthony Parker", 2023), "PHI": ("Mike Gansey", 2026), "PHX": ("Brian Gregory", 2025),
    "POR": ("Joe Cronin", 2021), "SAC": ("Scott Perry", 2025), "SAS": ("Brian Wright", 2019),
    "TOR": ("Bobby Webster", 2025), "UTA": ("Danny Ainge", 2021), "WAS": ("Will Dawkins", 2023),
}
DEFAULT_TENURE = 5
POOL_SIZE = 10                 # available candidates kept in the pool
SECOND_CHANCE_WAIT = 1         # seasons a fired general manager sits out before teams consider him

# Summer firing chance by the blended win gap (wins per 82 against the adjusted expectation; this season half, the
# two before a quarter each). Gentler than coaches' (coach_review.SUMMER_CHANCES). Scaled by the seasons in the job
# (TENURE_FACTOR): owners rarely move in a general manager's second or third season, judge hardest in his fourth to
# sixth, and a ten-year man is no safer than anyone else unless he won a title there. Calibrated, with the in-season
# firings below, against real changes of the top basketball decision-maker 2006-07 to 2024-25 (OWNER-FOLLOWUPS,
# data/research/front_office_changes_2006_2026.csv; scripts/probe_gm_turnover.py): about 4.8 jobs change a season,
# 1.5 of them in season, tenures at exit median 4 (middle half 3 to 7), 7% after one season, 17% after ten or more.
FIRING_CHANCES = ((-12.0, 0.57), (-7.0, 0.44), (-3.0, 0.30), (2.0, 0.13), (999.0, 0.037))
TENURE_FACTOR = {1: 0.15, 2: 0.25, 3: 0.5, 4: 1.3, 5: 1.3, 6: 1.3, 7: 1.1, 8: 1.1, 9: 1.1}   # 10+: 1.0
RETIRE_BASE, RETIRE_PER_YEAR_OVER_12 = 0.02, 0.008


def enabled(save: dict[str, Any]) -> bool:
    from .sim import save_game_engine
    try:
        return save_game_engine(save) == "stage2"
    except Exception:  # noqa: BLE001 - a malformed engine setting means today's engine
        return False


def store(save: dict[str, Any]) -> dict[str, Any] | None:
    value = save.get(STORE)
    return value if isinstance(value, dict) and value.get("teams") else None


def _season_start(save: dict[str, Any]) -> int:
    text = str((save.get("meta") or {}).get("season") or "2026-27")[:4]
    return int(text) if text.isdigit() else 2026


def _abbrev(team_id: str) -> str:
    return str(team_id or "").replace("team_", "").upper()


def _person_id(name: str, salt: str = "") -> str:
    from .utils import normalize_name
    return "gm_" + normalize_name(name).replace(" ", "-") + (f"-{salt}" if salt else "")


def traits_of(row: dict[str, Any]) -> dict[str, Any]:
    """The person-carried part of a front-office traits row."""
    return {**{t: float(row.get(t) or 50.0) for t in PERSON_TRAITS},
            "biases": [dict(b) for b in row.get("biases") or [] if b.get("key") not in OWNER_HABITS],
            "connections": [dict(c) for c in row.get("connections") or []],
            "from_reputation": list(row.get("from_reputation") or []),
            "why": dict(row.get("why") or {}), "sources": dict(row.get("sources") or {})}


def composure_for(seed: int, person_id: str) -> float:
    """How a general manager reacts to pressure (build step 6): low gets desperate, high gets decisive. Nobody
    documents it, so it is drawn for everyone, seeded by the save and the person."""
    rng = random.Random(f"{seed}:{person_id}:composure-v1")
    return round(max(10.0, min(95.0, rng.gauss(55.0, 18.0))), 1)


def ensure_general_managers(save: dict[str, Any], canonical: dict[str, Any]) -> dict[str, Any] | None:
    """Create the league's general managers once (Stage 2 league saves with front-office traits)."""
    existing = store(save)
    if existing is not None or not enabled(save):
        return existing
    traits = (save.get("front_office_traits") or {}).get("teams") or {}
    if not traits:
        return None
    seed = int((save.get("meta") or {}).get("seed") or 1)
    season = _season_start(save)
    user_team = (save.get("meta") or {}).get("user_team_id")
    people: dict[str, dict[str, Any]] = {}
    teams: dict[str, str] = {}
    for team in sorted(canonical.get("teams") or [], key=lambda t: t["id"]):
        tid, abbrev = team["id"], team.get("abbrev") or _abbrev(team["id"])
        if tid == user_team:
            continue
        name, since = REAL_GMS.get(abbrev, (None, None))
        row = traits.get(tid) or {}
        pid = _person_id(name) if name else f"gm_{abbrev.lower()}-unnamed"
        people[pid] = {
            "id": pid, "name": name or f"{abbrev} general manager", "origin": "real", "status": "employed",
            "team_id": tid, "since": int(since) if since else season - DEFAULT_TENURE + 1,
            "since_known": since is not None, "traits": traits_of(row), "composure": composure_for(seed, pid),
            "seasons_before_save": max(0, season - int(since)) if since else DEFAULT_TENURE - 1,
            "record": [], "jobs": [{"team_id": tid, "from": int(since) if since else None, "to": None, "how": None}],
            "titles": [],
        }
        teams[tid] = pid
    people[USER_PERSON_ID] = user_person(save, season)
    if user_team:
        teams[user_team] = USER_PERSON_ID
        from .owner import START_METER
        save.setdefault("owner_confidence", {})[user_team] = START_METER   # a new save is a new job: the honeymoon
    value = {"version": 1, "teams": teams, "people": people, "changes": [], "reviewed": [], "seed": seed}
    save[STORE] = value
    refill_pool(save, season)
    return value


def user_person(save: dict[str, Any], season: int) -> dict[str, Any]:
    meta = save.get("meta") or {}
    team = meta.get("user_team_id")
    return {"id": USER_PERSON_ID, "name": str(meta.get("gm_name") or "You"), "origin": "user",
            "status": "employed" if team else "available", "team_id": team, "since": season, "since_known": True,
            "traits": None, "composure": None, "record": [], "titles": [],
            "jobs": [{"team_id": team, "from": season, "to": None, "how": None}] if team else []}


# ----------------------------------------------------------------------------------------------- the pool ----

def _draw_traits(seed: int, person_id: str) -> dict[str, Any]:
    from .front_office import MISJUDGMENTS, measured_spread, reputation_data, _clip, DRAW_CLIP
    spread = measured_spread(reputation_data())
    out: dict[str, Any] = {}
    for trait in PERSON_TRAITS:
        mean, sd = spread[trait]
        rng = random.Random(f"{seed}:{person_id}:{trait}:gm-trait-v1")
        out[trait] = _clip(mean + sd * max(-DRAW_CLIP, min(DRAW_CLIP, rng.gauss(0.0, 1.0))))
    biases = []
    if out["savvy"] < 55.0:
        keys = sorted(MISJUDGMENTS)
        biases.append({"key": keys[random.Random(f"{seed}:{person_id}:bias:gm-trait-v1").randrange(len(keys))],
                       "why": None, "sources": []})
    if random.Random(f"{seed}:{person_id}:picks:gm-trait-v1").random() < 0.15:
        biases.append({"key": "values_picks", "why": None, "sources": []})
    return {**out, "biases": biases, "connections": [], "from_reputation": [], "why": {}, "sources": {}}


def refill_pool(save: dict[str, Any], season: int) -> None:
    """Keep POOL_SIZE candidates available: rising assistants from the league's front offices."""
    from .staff_names import draw_name
    value = save[STORE]
    seed = int(value.get("seed") or 1)
    people = value["people"]
    available = [p for p in people.values() if p["status"] == "available" and p["origin"] != "user"]
    used = {p["name"] for p in people.values()}
    serial = 0
    while len(available) < POOL_SIZE:
        serial += 1
        rng = random.Random(f"{seed}:{season}:{serial}:gm-assistant-v1")
        name = draw_name(rng, "male" if rng.random() < 0.9 else "female")
        if name in used:
            continue
        used.add(name)
        pid = _person_id(name, str(season))
        # Assistants come from front offices around the league; a well-run office's assistant is a little sharper.
        origin_team = sorted(value["teams"])[int(rng.random() * len(value["teams"])) % len(value["teams"])]
        traits = _draw_traits(seed, pid)
        person = {"id": pid, "name": name, "origin": "assistant", "status": "available", "team_id": None,
                  "since": None, "since_known": True, "traits": traits, "composure": composure_for(seed, pid),
                  "record": [], "jobs": [], "titles": [], "assistant_of": origin_team, "available_since": season,
                  "gender": "female" if name.split()[0] in _female_firsts() else "male"}
        people[pid] = person
        available.append(person)


def _female_firsts() -> set[str]:
    from .staff_names import ALL_FIRST_NAMES
    return set(ALL_FIRST_NAMES.get("female") or [])


# ---------------------------------------------------------------------------------------- traits that travel ----

def apply_person_to_team(save: dict[str, Any], team_id: str, person: dict[str, Any]) -> None:
    """The team's front-office traits become the incoming general manager's (the owner's spending habits stay)."""
    teams = (save.get("front_office_traits") or {}).get("teams") or {}
    row = teams.get(team_id)
    if row is None or not person.get("traits"):
        return
    carried = person["traits"]
    owner_habits = [b for b in row.get("biases") or [] if b.get("key") in OWNER_HABITS]
    for trait in PERSON_TRAITS:
        row[trait] = float(carried[trait])
    row["biases"] = [dict(b) for b in carried.get("biases") or []] + owner_habits
    row["connections"] = [dict(c) for c in carried.get("connections") or []]
    row["from_reputation"] = list(carried.get("from_reputation") or [])
    row["why"] = dict(carried.get("why") or {})
    row["sources"] = dict(carried.get("sources") or {})
    row["regime_new"] = True
    row["general_manager"] = person["id"]


def current_traits(save: dict[str, Any], team_id: str) -> dict[str, Any] | None:
    row = ((save.get("front_office_traits") or {}).get("teams") or {}).get(team_id)
    return traits_of(row) if row else None


# --------------------------------------------------------------------------------------------- the review ----

def seasons_in_job(person: dict[str, Any], season: int) -> int:
    return max(1, season - int(person.get("since") or season) + 1)


def blended_gap(person: dict[str, Any], team_id: str, gap: float) -> float:
    earlier = [float(r["gap"]) for r in person.get("record") or [] if r.get("team_id") == team_id and r.get("gap") is not None]
    earlier = earlier[-3:-1] if earlier and earlier[-1] == gap else earlier[-2:]
    if not earlier:
        return gap
    return 0.5 * gap + 0.5 * statistics.fmean(earlier)


def firing_chance(gap: float, *, seasons: int, titles_here: int, since_title: int | None,
                  second_poor: bool) -> float:
    """The chance this summer's review ends a general manager's job. ``gap``: blended wins per 82 against expectation."""
    chance = next(value for limit, value in FIRING_CHANCES if gap <= limit)
    if since_title == 0:
        return 0.0
    if titles_here and seasons >= 8:
        return 0.0 if gap > -12 else chance * 0.1     # a long-serving champion: close to unfireable
    if titles_here:
        chance *= 0.25 if (since_title is not None and since_title <= 4) else 0.5
    chance *= TENURE_FACTOR.get(max(1, seasons), 1.0)
    if second_poor:
        chance *= 1.35
    return min(0.8, chance)


def retire_chance(seasons: int) -> float:
    return RETIRE_BASE + RETIRE_PER_YEAR_OVER_12 * max(0, seasons - 12)


def _known_for(person: dict[str, Any]) -> str:
    from .front_office import MISJUDGMENTS, PREFERENCES, _level_words
    traits = person.get("traits") or {}
    words = []
    biggest = max(PERSON_TRAITS, key=lambda t: abs(float(traits.get(t) or 50) - 50.0))
    if abs(float(traits.get(biggest) or 50) - 50.0) >= 12:
        words.append(_level_words(biggest, float(traits[biggest])))
    for bias in traits.get("biases") or []:
        text = MISJUDGMENTS.get(bias.get("key")) or PREFERENCES.get(bias.get("key"))
        if text:
            words.append(text.split(" (")[0])
            break
    return "; ".join(words) if words else "a measured, middle-of-the-road approach"


def season_review(canonical: dict[str, Any], save: dict[str, Any], seed: int,
                  between: Any = None) -> list[dict[str, Any]]:
    """When the playoffs end: record every general manager's season, then fire or retire AI general managers and fill
    their jobs. Runs once a season. Returns the changes.

    ``between``: called after the seasons are recorded and before the AI changes (the user's owner gives his verdict
    there, owner.season_end), so a user fired today is out of work when this summer's jobs open."""
    value = store(save)
    if value is None:
        return []
    season_label = str((save.get("meta") or {}).get("season") or "")
    if season_label in value["reviewed"]:
        return []
    value["reviewed"].append(season_label)
    value["reviewed"] = value["reviewed"][-12:]
    season = _season_start(save)
    from .coach_review import lost_wins_by_team, team_review
    from .save import add_news, human_controlled_team_ids
    expectations = (save.get("staff_preseason_expectations") or {}).get(season_label) or {}
    losses = lost_wins_by_team(save)
    champion = (save.get("playoff_state") or {}).get("champion_team_id")
    series_wins = {}
    for row in (save.get("playoff_state") or {}).get("series", []) or []:
        if row.get("winner_team_id"):
            series_wins[row["winner_team_id"]] = series_wins.get(row["winner_team_id"], 0) + 1
    humans = human_controlled_team_ids(save)
    people = value["people"]
    reviews: dict[str, dict[str, Any]] = {}
    for team_id, pid in sorted(value["teams"].items()):
        person = people.get(pid)
        if not person:
            continue
        review = team_review(canonical, save, team_id, float(expectations.get(team_id, 0.5)), losses)
        if not review:
            continue
        row = {"season": season_label, "team_id": team_id, "wins": review["wins"], "losses": review["losses"],
               "expected": review["expected_wins"], "gap": review["gap"], "series_wins": series_wins.get(team_id, 0),
               "champion": team_id == champion}
        person.setdefault("record", []).append(row)
        if row["champion"]:
            person.setdefault("titles", []).append({"season": season_label, "team_id": team_id})
        reviews[team_id] = {**row, "person_id": pid}
    today = str((save.get("state") or {}).get("current_date") or "")
    if between is not None:
        between()
    from .reputation import executive_of_the_year
    winner = executive_of_the_year(save, season_label)
    if winner:
        add_news(save, "award", f"Executive of the Year: {winner['name']} ({_abbrev(winner['team_id'])}), "
                                f"{winner['wins']}-{winner['losses']} with a roster expected to win {winner['expected']:.0f}.",
                 date_value=today or None)
    changes: list[dict[str, Any]] = []
    for team_id, row in sorted(reviews.items()):
        pid = value["teams"].get(team_id)
        person = people.get(pid) or {}
        if team_id in humans or pid == USER_PERSON_ID or pid != row["person_id"]:
            continue                       # the user's job, or one that changed hands today (the user was fired)
        seasons = seasons_in_job(person, season)
        titles_here = [t for t in person.get("titles") or [] if t.get("team_id") == team_id]
        since_title = (season - max(int(str(t["season"])[:4]) for t in titles_here)) if titles_here else None
        records_here = [r for r in person.get("record") or [] if r.get("team_id") == team_id]
        second_poor = len(records_here) >= 2 and float(records_here[-2]["gap"]) < -5 and row["gap"] < -3
        gap = blended_gap(person, team_id, float(row["gap"]))
        chance = firing_chance(gap, seasons=seasons, titles_here=len(titles_here), since_title=since_title,
                               second_poor=second_poor)
        rng = random.Random(f"{value.get('seed')}:{season_label}:{team_id}:{pid}:gm-review-v1")
        roll = rng.random()
        if roll < chance:
            reason = _firing_reason(row, gap, second_poor, seasons)
            changes.append(_leave(save, team_id, person, "fired", reason, season, today))
        elif rng.random() < retire_chance(seasons):
            changes.append(_leave(save, team_id, person, "retired",
                                  f"steps down after {seasons} season{'s' if seasons != 1 else ''} in charge", season, today))
    held: set[str] = set()
    if (save.get("meta") or {}).get("out_of_work"):
        from .job_market import consider_openings
        held = set(consider_openings(save, [c["team_id"] for c in changes]))
    for change in changes:
        hired = None if change["team_id"] in held else fill_job(save, change["team_id"], season, today, seed)
        change["hired"] = hired["id"] if hired else None
        team = _abbrev(change["team_id"])
        verb = "fires" if change["how"] == "fired" else "loses"
        headline = (f"{team} {verb} general manager {change['name']} ({change['reason']})." if change["how"] == "fired"
                    else f"{team} general manager {change['name']} {change['reason']}.")
        if hired:
            headline += f" {hired['name']} takes over ({_known_for(hired)})."
        add_news(save, "front_office", headline, date_value=today or None)
        change["headline"] = headline
    value["changes"].extend(changes)
    value["changes"] = value["changes"][-120:]
    value["hot_seats"] = {}        # a new season: pressure is judged again from its first months
    refill_pool(save, season)
    return changes


def _firing_reason(row: dict[str, Any], gap: float, second_poor: bool, seasons: int) -> str:
    record = f"{row['wins']}-{row['losses']}"
    if row["gap"] <= -3:
        text = f"{record}, {abs(row['gap']):.0f} wins short of the {row['expected']:.0f} expected"
        if second_poor:
            text += ", a second season well short"
        return text
    if gap <= -3:
        return f"{record}, after seasons below what the roster was expected to do"
    return f"{record}; the owner wanted a new direction after {seasons} season{'s' if seasons != 1 else ''}"


def _leave(save: dict[str, Any], team_id: str, person: dict[str, Any], how: str, reason: str, season: int,
           today: str) -> dict[str, Any]:
    value = save[STORE]
    person["traits"] = current_traits(save, team_id) or person.get("traits")
    person["status"] = "available" if how == "fired" else "retired"
    person["team_id"] = None
    person["available_since"] = season + SECOND_CHANCE_WAIT if how == "fired" else None
    for job in person.get("jobs") or []:
        if job.get("team_id") == team_id and job.get("to") is None:
            job.update(to=season, how=how, reason=reason)
    value["teams"].pop(team_id, None)
    return {"season": season, "date": today, "team_id": team_id, "person_id": person["id"], "name": person["name"],
            "how": how, "reason": reason}


def candidate_score(person: dict[str, Any]) -> float:
    """How attractive a candidate is: the reputation where one exists (reputation.py), else judgement and record."""
    from .reputation import person_reputation
    return person_reputation(person)


def fill_job(save: dict[str, Any], team_id: str, season: int, today: str, seed: int,
             exclude: set[str] | None = None) -> dict[str, Any] | None:
    """Hire the open job's general manager from the pool: one of the three most attractive candidates (seeded), never
    the person this team just let go."""
    value = save[STORE]
    exclude = set(exclude or ())
    fired_here = {c["person_id"] for c in value.get("changes") or [] if c.get("team_id") == team_id}
    pool = [p for p in value["people"].values()
            if p["status"] == "available" and p["origin"] != "user" and p["id"] not in exclude | fired_here
            and int(p.get("available_since") or 0) <= season]
    if not pool:
        refill_pool(save, season)
        pool = [p for p in value["people"].values() if p["status"] == "available" and p["origin"] == "assistant"]
    ranked = sorted(pool, key=lambda p: (-candidate_score(p), p["id"]))[:3]
    if not ranked:
        return None
    rng = random.Random(f"{value.get('seed')}:{season}:{team_id}:gm-hire-v1")
    chosen = ranked[min(len(ranked) - 1, int(rng.random() * len(ranked)))]
    hire(save, team_id, chosen, season, today)
    return chosen


def first_season(today: str, season: int) -> int:
    """The start year of a new hire's first season: hired during the regular season (October to mid-April), the season
    under way (it counts); after it (mid-April to September), the next season. From the date, since the save's
    season label changes in October."""
    try:
        year, month, day = int(today[:4]), int(today[5:7]), int(today[8:10])
    except (TypeError, ValueError):
        return season + 1 if str(today)[5:7] >= "04" else season
    return year - 1 if month <= 3 or (month == 4 and day <= 15) else year


def hire(save: dict[str, Any], team_id: str, person: dict[str, Any], season: int, today: str) -> None:
    value = save[STORE]
    person["status"] = "employed"
    person["team_id"] = team_id
    person["since"] = first_season(today, season)
    person["hired_on"] = today
    person.setdefault("jobs", []).append({"team_id": team_id, "from": person["since"], "to": None, "how": None})
    value["teams"][team_id] = person["id"]
    apply_person_to_team(save, team_id, person)
    # The assistant GM's read on this office came from dealings with the man who just left: it starts over.
    from .trade_market import LEDGER_KEY
    ((save.get(LEDGER_KEY) or {}).get("dealings") or {}).pop(team_id, None)


# ------------------------------------------------------------------------------------------------- views ----

def person_for_team(save: dict[str, Any], team_id: str) -> dict[str, Any] | None:
    value = store(save)
    if value is None:
        return None
    return value["people"].get(value["teams"].get(team_id) or "")


def career_summary(person: dict[str, Any]) -> dict[str, Any]:
    record = person.get("record") or []
    wins = sum(int(r.get("wins") or 0) for r in record)
    losses = sum(int(r.get("losses") or 0) for r in record)
    gaps = [float(r["gap"]) for r in record if r.get("gap") is not None]
    return {"seasons": len(record), "wins": wins, "losses": losses,
            "gap_per_season": round(statistics.fmean(gaps), 1) if gaps else None,
            "series_wins": sum(int(r.get("series_wins") or 0) for r in record),
            "titles": len(person.get("titles") or [])}


def league_table(save: dict[str, Any], active: dict[str, Any]) -> dict[str, Any]:
    """Every general manager in a job, the candidates, and the recent changes (the GM page and league table)."""
    value = store(save)
    if value is None:
        return {"enabled": False, "rows": [], "candidates": [], "changes": []}
    from .reputation import person_reputation, reputation_words
    season = _season_start(save)
    teams = {t["id"]: t for t in active.get("teams") or []}
    rows = []
    for team_id, pid in value["teams"].items():
        person = value["people"].get(pid)
        if not person:
            continue
        team = teams.get(team_id) or {}
        score = person_reputation(person)
        rows.append({"person_id": pid, "name": person["name"], "team_id": team_id, "team": team.get("abbrev") or _abbrev(team_id),
                     "user": pid == USER_PERSON_ID, "seasons_in_job": seasons_in_job(person, season),
                     "since": person.get("since"), "since_known": person.get("since_known", True),
                     "career": career_summary(person), "reputation": score, "reputation_words": reputation_words(score),
                     "known_for": _known_for(person) if person.get("traits") else None,
                     "status": "employed"})
    rows.sort(key=lambda r: (-r["reputation"], r["name"]))
    for rank, row in enumerate(rows, 1):
        row["rank"] = rank
    candidates = [{"person_id": p["id"], "name": p["name"], "origin": p["origin"],
                   "reputation": person_reputation(p), "career": career_summary(p),
                   "last_team": next((_abbrev(j["team_id"]) for j in reversed(p.get("jobs") or []) if j.get("team_id")), None)}
                  for p in value["people"].values() if p["status"] == "available" and p["origin"] != "user"]
    candidates.sort(key=lambda r: (-r["reputation"], r["name"]))
    changes = [dict(c) for c in reversed(value.get("changes") or [])][:20]
    return {"enabled": True, "rows": rows, "candidates": candidates[:12], "changes": changes,
            "executives_of_the_year": list(reversed(value.get("executive_of_the_year") or []))[:10]}


# ------------------------------------------------------------------------------------- the hot seat (step 6) ----

HOT_SEAT_GAP = -6.0          # blended wins per 82 short of expectation that puts an AI general manager on the hot seat
HOT_SEAT_MIN_GAMES = 20


def update_hot_seats(canonical: dict[str, Any], save: dict[str, Any], today: str) -> dict[str, dict[str, Any]]:
    """Monthly, in the regular season: which AI general managers are under pressure, and how much (0.3 to 1). Composure
    decides how each reacts (front_office.traits_view applies it). Announced once per stretch on the hot seat."""
    value = store(save)
    if value is None:
        return {}
    from .coach_review import lost_wins_by_team, team_review
    from .save import add_news, human_controlled_team_ids
    season_label = str((save.get("meta") or {}).get("season") or "")
    season = _season_start(save)
    expectations = (save.get("staff_preseason_expectations") or {}).get(season_label) or {}
    losses = lost_wins_by_team(save)
    humans = human_controlled_team_ids(save)
    seats = value.setdefault("hot_seats", {})
    for team_id, pid in sorted(value["teams"].items()):
        person = value["people"].get(pid) or {}
        if team_id in humans or pid == USER_PERSON_ID or team_id not in expectations:
            seats.pop(team_id, None)
            continue
        review = team_review(canonical, save, team_id, float(expectations[team_id]), losses)
        if not review or review["games"] < HOT_SEAT_MIN_GAMES or seasons_in_job(person, season) < 2:
            seats.pop(team_id, None)
            continue
        share = min(1.0, review["games"] / 82.0)
        earlier = [float(r["gap"]) for r in person.get("record") or [] if r.get("team_id") == team_id][-2:]
        gap = share * review["gap"] + (1.0 - share) * (statistics.fmean(earlier) if earlier else review["gap"])
        if gap > HOT_SEAT_GAP:
            seats.pop(team_id, None)
            continue
        level = round(max(0.3, min(1.0, (HOT_SEAT_GAP - gap) / 8.0 + 0.3)), 2)
        style = "desperate" if float(person.get("composure") or 50.0) < 50.0 else "decisive"
        if team_id not in seats:
            add_news(save, "front_office", f"{_abbrev(team_id)} general manager {person.get('name')} is on the hot seat "
                                           f"({review['wins']}-{review['losses']} against {review['expected_wins']:.0f} expected).",
                     date_value=today or None)
            seats[team_id] = {"since": today, "person_id": pid}
        seats[team_id].update(level=level, style=style, gap=round(gap, 1))
    return seats


# In-season firings (OWNER-FOLLOWUPS, user 2026-12-01: "rare in-season firings, at a realistic rate"). Checked with the
# hot seats, once a month from December to April (never in the playoffs or on deadline day). Two kinds, as in real life:
# a general manager on the hot seat whose season is collapsing (Dell Demps, Ernie Grunfeld, Nico Harrison), and a rare
# change that is not about this season's record (a new owner, a clash with ownership: Neil Olshey, Sam Hinkie).
# Calibrated against real changes of the top basketball decision-maker since 2006 (data/research/front_office_changes_
# 2006_2026.csv; report in docs/agents/tasks/owner-followups.md).
# Real in-season changes: about 1.5 a season (30% of all), 7 in November-December, 2 in January, 6 in February, 5 in
# March and 10 in the last weeks of the regular season (April). A check on the 1st looks back on the month before.
MIDSEASON_MONTH_WEIGHT = {"12": 0.6, "01": 0.8, "02": 0.6, "03": 1.0, "04": 1.8}
MIDSEASON_HOT_CHANCE = 0.085      # per monthly check, at full hot-seat pressure (level 1.0); scaled by the level
MIDSEASON_ANY_CHANCE = 0.0055    # per monthly check, any general manager past his first season whose team is not
MIDSEASON_ANY_MAX_GAP = 3.0       # beating its forecast by more than this (wins per 82): a new direction from above


def midseason_firings(canonical: dict[str, Any], save: dict[str, Any], today: str, seed: int) -> list[dict[str, Any]]:
    """Monthly, in the regular season, after update_hot_seats: the rare in-season firing of an AI general manager. The
    job is filled at once (an interim from the pool, as real teams name one) unless the user, between jobs, is
    offered it."""
    value = store(save)
    month = str(today)[5:7]
    if value is None or month not in MIDSEASON_MONTH_WEIGHT:
        return []
    from .owner import _deadline_day
    if _deadline_day(save, today):
        return []
    season_label = str((save.get("meta") or {}).get("season") or "")
    checked = value.setdefault("midseason_checked", [])
    key = f"{season_label}:{today[:7]}"
    if key in checked:
        return []
    checked.append(key)
    value["midseason_checked"] = checked[-12:]
    from .save import add_news, human_controlled_team_ids
    season = _season_start(save)
    humans = human_controlled_team_ids(save)
    seats = value.get("hot_seats") or {}
    records = save.get("team_records") or {}
    weight = MIDSEASON_MONTH_WEIGHT[month]
    expectations = (save.get("staff_preseason_expectations") or {}).get(season_label) or {}
    from .coach_review import lost_wins_by_team, team_review
    lost = lost_wins_by_team(save)
    changes = []
    for team_id, pid in sorted(value["teams"].items()):
        person = value["people"].get(pid) or {}
        if team_id in humans or pid == USER_PERSON_ID or seasons_in_job(person, season) < 2:
            continue
        seat = pressure_for(save, team_id)
        level = float(seat.get("level") or 0.0) if seat else 0.0
        review = team_review(canonical, save, team_id, float(expectations[team_id]), lost) \
            if team_id in expectations else None
        calm = review is None or float(review.get("gap") or 0.0) <= MIDSEASON_ANY_MAX_GAP
        chance = weight * ((MIDSEASON_ANY_CHANCE if calm else 0.0) + MIDSEASON_HOT_CHANCE * level)
        rng = random.Random(f"{value.get('seed')}:{season_label}:{today[:7]}:{team_id}:{pid}:gm-midseason-v1")
        if rng.random() >= chance:
            continue
        record = records.get(team_id) or {}
        wins, losses = int(record.get("wins") or 0), int(record.get("losses") or 0)
        if seat:
            reason = f"{wins}-{losses} in mid-season, {abs(float(seat.get('gap') or 0)):.0f} wins short of expectations"
        else:
            reason = f"{wins}-{losses}; the owner wanted a new direction in mid-season"
        change = _leave(save, team_id, person, "fired", reason, season, today)
        change["midseason"] = True
        seats.pop(team_id, None)
        changes.append(change)
    if not changes:
        return []
    held: set[str] = set()
    if (save.get("meta") or {}).get("out_of_work"):
        from .job_market import consider_openings
        held = set(consider_openings(save, [c["team_id"] for c in changes]))
    for change in changes:
        hired = None if change["team_id"] in held else fill_job(save, change["team_id"], season, today, seed)
        change["hired"] = hired["id"] if hired else None
        headline = f"{_abbrev(change['team_id'])} fires general manager {change['name']} ({change['reason']})."
        if hired:
            headline += f" {hired['name']} takes over ({_known_for(hired)})."
        add_news(save, "front_office", headline, date_value=today or None)
        change["headline"] = headline
    value["changes"].extend(changes)
    value["changes"] = value["changes"][-120:]
    return changes


def pressure_for(save: dict[str, Any], team_id: str) -> dict[str, Any] | None:
    value = save.get(STORE)
    if not isinstance(value, dict):
        return None
    seat = (value.get("hot_seats") or {}).get(team_id)
    if not seat or value.get("teams", {}).get(team_id) != seat.get("person_id"):
        return None
    return seat


def apply_pressure(row: dict[str, Any], seat: dict[str, Any]) -> dict[str, Any]:
    """The traits a general manager trades with while on the hot seat. Desperate (low composure): pays more for help
    now, spends picks, misjudges more. Decisive (high composure): acts sooner and concedes less, same judgement.
    Stays inside the traits' own limits (front_office.TRAIT_FLOOR/TRAIT_CEILING and every term's cap)."""
    from .front_office import TRAIT_CEILING, TRAIT_FLOOR
    level = float(seat.get("level") or 0.0)
    out = dict(row)
    clip = lambda v: round(min(TRAIT_CEILING, max(TRAIT_FLOOR, v)), 1)   # noqa: E731
    if seat.get("style") == "desperate":
        out["urgency"] = clip(float(row["urgency"]) + 25.0 * level)
        out["savvy"] = clip(float(row["savvy"]) - 12.0 * level)
        if level >= 0.5 and not any(b.get("key") == "underrates_picks" for b in row.get("biases") or []):
            out["biases"] = list(row.get("biases") or []) + [{"key": "underrates_picks", "why": "under pressure", "sources": []}]
    else:
        out["patience"] = clip(float(row["patience"]) - 25.0 * level)
        out["urgency"] = clip(float(row["urgency"]) + 8.0 * level)
    out["pressure"] = {"style": seat.get("style"), "level": level}
    return out
