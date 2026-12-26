"""Your owner and your job (OWNER-JOB-REPUTATION, build step 4; design: docs/agents/tasks/owner-job-reputation-design.md).

Every team's owner has three things: **patience** (how long he gives a plan), **spending** (minds every tax dollar,
normal, or pays to win: the front office's existing owner habits) and up to two **favourites** (the team's icons and
long-serving stars; never random).

Once a year, when the season's expectations are set, the user's owner offers two or three plans he would accept and
the user picks one (the middle one stands if the user does not choose): a results target from the expected wins and
the team's direction, a money line, and sometimes a personal ask ("keep Player X").

The **job-security meter** is the user team's owner confidence (the Owner bar), 0 to 100. It moves:

- a little each month with wins against the plan's pace (injuries and departures allowed for, as for coaches);
- the main step when the season ends: the plan's target met or missed, and the result against expectations;
- when the money line is crossed (judged on the season's payroll at its end);
- when a favourite is traded (unless the return is clearly strong);
- a title: a large rise, and the next season protected;
- reputation slows a fall (a proven general manager is given more time).

Four stages, each announced: secure, under review (the hot seat), ultimatum (one condition and a date), fired. No
dice: the meter and its thresholds decide, and both are shown. Never fired without an ultimatum first; firing comes at
the end of a season, or in mid-season only after an ultimatum and a collapse far below the plan (never during the
playoffs or on deadline day). The first season in any job is protected.

Stage 2 saves only, and only while the setting is on (Settings > Game, and the new-save screen). Off: no plan, no
meter, no firing for the user; the other general managers still come and go (general_managers.py).
"""
from __future__ import annotations

import random
from typing import Any

STORE = "owner_job"
SETTING = "owner_job"
# Where the meter starts in every new job, a new save included (OWNER-FOLLOWUPS; user 2026-12-02: "Keep 66").
# A honeymoon: the owner just picked you. From here a GM who misses his plan by a little every season is fired after
# his third, and one who has two bad years and then turns it round survives (scripts/probe_owner_meter.py); real
# general managers who are fired have usually had three or four seasons.
START_METER = 66.0
# The first meeting (opening week of the first season, when the forecast exists) moves it once:
FIRST_MEETING_PATIENT = 4.0           # a patient owner (patience 60+) gives more rope; an impatient one (under 38) less
FIRST_MEETING_WEAK_ROSTER = 4.0       # inherited a weak roster (under 35 expected wins): he knows it is a rebuild
FIRST_MEETING_CONTENDER = -4.0        # inherited a contender (55+ expected wins): he expects results now
WEAK_ROSTER_WINS, CONTENDER_WINS = 35.0, 55.0
SECURE, REVIEW = 45.0, 30.0           # at or above SECURE: secure; at or above REVIEW: under review; below: ultimatum
TITLE_FLOOR = 62.0                    # a champion starts the next season at least here
MID_SEASON_FIRING_METER = 8.0
MID_SEASON_FIRING_PACE = -14.0        # wins per 82 short of the plan's pace
MONTHLY_POINTS_PER_WIN = 0.35         # per win per 82 above or below expectation, each month (capped)
MONTHLY_CAP = 3.0
FAVOURITE_TRADE_POINTS = -10.0
STRONG_RETURN = 1.15                  # incoming value at least this share of the outgoing: no penalty
# The January talk (PASS 12): at most one a season, and only if the season has really changed.
TALK_FROM, TALK_UNTIL = "01-05", "01-25"
TALK_PACE = 8.0                       # wins per 82 under or over the plan's pace
TALK_MIN_GAMES = 20
NOTHING_TO_WIN_METER = 85.0           # this secure, with no money line to loosen, a promise buys nothing
LOWERED_MET_POINTS = 3.0              # a plan talked down in January and then met earns only a little


def enabled(save: dict[str, Any]) -> bool:
    from .general_managers import enabled as stage2
    settings = save.get("game_settings") or {}
    return stage2(save) and settings.get(SETTING, True) is not False


def user_team(save: dict[str, Any]) -> str | None:
    meta = save.get("meta") or {}
    if meta.get("out_of_work"):
        return None
    return meta.get("user_team_id")


def _season(save: dict[str, Any]) -> str:
    return str((save.get("meta") or {}).get("season") or "")


def _start(label: str) -> int:
    return int(label[:4]) if label[:4].isdigit() else 2026


def job(save: dict[str, Any]) -> dict[str, Any]:
    value = save.get(STORE)
    if not isinstance(value, dict):
        value = {"meter_history": [], "plans": {}, "stage": "secure", "ultimatum": None, "events": [],
                 "job_started": _season(save), "protected_until": _season(save)}
        save[STORE] = value
    return value


# --------------------------------------------------------------------------------------------- the owners ----

def owner_profile(save: dict[str, Any], team_id: str, active: dict[str, Any] | None = None) -> dict[str, Any]:
    """Patience (seeded, leaning on the front office's own patience), spending (the existing owner habits), and
    favourites (the team's icons and long-serving stars on the roster)."""
    seed = int((save.get("meta") or {}).get("seed") or 1)
    row = ((save.get("front_office_traits") or {}).get("teams") or {}).get(team_id) or {}
    habits = {b.get("key") for b in row.get("biases") or []}
    spending = "frugal" if "tax_averse" in habits else "spender" if "spends_tax" in habits else "normal"
    rng = random.Random(f"{seed}:{team_id}:owner-patience-v1")
    patience = round(max(15.0, min(90.0, rng.gauss(52.0, 16.0))), 1)
    return {"team_id": team_id, "patience": patience, "spending": spending,
            "favourites": favourites(save, team_id, active) if active is not None else []}


def favourites(save: dict[str, Any], team_id: str, active: dict[str, Any]) -> list[dict[str, Any]]:
    from .franchise_ties import franchise_tie
    rows = []
    for player in active.get("players") or []:
        if player.get("team_id") != team_id:
            continue
        tie = franchise_tie(save, player, team_id)
        if tie.get("icon") or (tie.get("loyal") and tie.get("star")):
            rows.append((0 if tie.get("icon") else 1, -int(tie.get("seasons") or 0), str(player.get("name")), player))
    rows.sort(key=lambda r: r[:3])
    return [{"player_id": p["id"], "name": p.get("name"), "why": "a franchise icon" if k == 0 else "a long-serving star"}
            for k, _, _, p in rows[:2]]


# ----------------------------------------------------------------------------------------------- the plans ----

PLAN_TARGETS = {
    # id: (label, judged by, value, difficulty)
    "title": ("Win the title", "series_wins", 4, 4.0),
    "conference_finals": ("Reach the conference finals", "series_wins", 2, 3.0),
    "playoff_round": ("Win a playoff round", "series_wins", 1, 2.0),
    "playoffs": ("Make the playoffs", "playoffs", 1, 1.5),
    "play_in": ("Reach the play-in", "seed", 10, 1.0),
    "wins": ("Win at least {n} games", "wins", 0, 1.0),       # n: the expected wins plus WINS_PLAN_MARGIN
    "develop": ("Develop the young players; the record does not matter this year", "develop", 0, 1.0),
}
WINS_PLAN_MARGIN = 3


def make_option(pid: str, expected_wins: float) -> dict[str, Any]:
    label, judged_by, value, difficulty = PLAN_TARGETS[pid]
    if pid == "wins":
        value = int(round(expected_wins)) + WINS_PLAN_MARGIN
        label = label.format(n=value)
    return {"id": pid, "label": label, "judged_by": judged_by, "value": value, "difficulty": difficulty}


def chosen_option(plan: dict[str, Any]) -> dict[str, Any]:
    built = make_option(plan.get("chosen") or "playoffs", float(plan.get("expected_wins") or 41))
    stored = next((o for o in plan.get("options") or [] if o.get("id") == plan.get("chosen")), {})
    return {**built, **stored}


def offered_plans(expected_wins: float, phase: str | None, owner: dict[str, Any]) -> list[str]:
    """The plans this owner would accept, hardest first. A patient owner of a weak team offers a rebuild; an
    impatient owner of a strong team offers only 'contend now'."""
    patient, impatient = owner["patience"] >= 60, owner["patience"] < 38
    if expected_wins >= 58:
        plans = ["title", "conference_finals"] if impatient else ["title", "conference_finals", "playoff_round"]
    elif expected_wins >= 50:
        plans = ["conference_finals", "playoff_round"] if impatient else ["conference_finals", "playoff_round", "playoffs"]
    elif expected_wins >= 42:
        plans = ["playoff_round", "playoffs"] if impatient else ["playoff_round", "playoffs", "play_in"]
    elif expected_wins >= 35:
        plans = ["playoffs", "play_in"] if impatient else ["playoffs", "play_in", "wins"]
    elif impatient:
        plans = ["play_in", "wins"]           # a weak roster, an owner in a hurry: beat the forecast at least
    else:
        plans = ["wins", "develop"]           # a weak roster: beat the forecast, or a development year
    if patient and phase in {"rebuilding", "exiting"} and "develop" not in plans:
        plans.append("develop")
    return plans


def money_line(owner: dict[str, Any]) -> dict[str, Any] | None:
    if owner["spending"] == "frugal":
        return {"kind": "under_tax", "label": "Stay under the luxury tax", "over_by_millions": 0.0}
    if owner["spending"] == "normal":
        return {"kind": "near_tax", "label": "Stay within $10M of the luxury tax", "over_by_millions": 10.0}
    return None


def start_season(canonical: dict[str, Any], save: dict[str, Any], active: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """The owner's meeting: offer the season's plans once (when the season's expectations are set)."""
    team_id = user_team(save)
    if not team_id or not enabled(save):
        return None
    season = _season(save)
    state = job(save)
    if season in state["plans"]:
        return state["plans"][season]
    expectations = (save.get("staff_preseason_expectations") or {}).get(season) or {}
    if team_id not in expectations:
        return None
    from .save import add_news, canonical_with_save
    active = active if active is not None else canonical_with_save(canonical, save)
    owner = owner_profile(save, team_id, active)
    expected = round(82 * float(expectations[team_id]), 1)
    phase = ((save.get("team_plans") or {}).get(team_id) or {}).get("window_phase")
    ids = offered_plans(expected, phase, owner)
    options = [make_option(pid, expected) for pid in ids]
    ask = None
    if owner["favourites"]:
        fav = owner["favourites"][0]
        ask = {"player_id": fav["player_id"], "name": fav["name"], "label": f"Keep {fav['name']}", "why": fav["why"]}
    today = str((save.get("state") or {}).get("current_date") or "")
    chosen = ids[len(ids) // 2] if len(ids) > 1 else ids[0]
    plan = {"season": season, "team_id": team_id, "expected_wins": expected, "phase": phase, "options": options,
            "chosen": chosen, "chosen_by": "default", "money_line": money_line(owner), "ask": ask, "owner": owner,
            "offered_on": today, "choose_by": _days_after(today, 21), "result": None}
    state["plans"][season] = plan
    first_meeting(save, state, season, owner, expected, today)
    for label in sorted(state["plans"])[:-3]:
        del state["plans"][label]
    add_news(save, "owner", f"The owner's plan for {season}: choose one of {len(options)} targets by {plan['choose_by']} "
                            f"(expected wins {expected:.0f}). Until then: \"{chosen_option(plan)['label']}\".", date_value=today or None)
    return plan


def first_meeting_steps(owner: dict[str, Any], expected_wins: float) -> list[tuple[float, str]]:
    """The one-time moves at the first meeting of a job: the owner's patience and the roster he handed you."""
    steps = []
    if float(owner.get("patience") or 50) >= 60:
        steps.append((FIRST_MEETING_PATIENT, "a patient owner"))
    elif float(owner.get("patience") or 50) < 38:
        steps.append((-FIRST_MEETING_PATIENT, "an impatient owner"))
    if expected_wins < WEAK_ROSTER_WINS:
        steps.append((FIRST_MEETING_WEAK_ROSTER, f"he knows a {expected_wins:.0f}-win roster is a rebuild"))
    elif expected_wins >= CONTENDER_WINS:
        steps.append((FIRST_MEETING_CONTENDER, f"he expects a {expected_wins:.0f}-win roster to contend now"))
    return steps


def first_meeting(save: dict[str, Any], state: dict[str, Any], season: str, owner: dict[str, Any],
                  expected_wins: float, today: str) -> None:
    """Once per job, in the first season's opening week: set the honeymoon by the owner and the roster."""
    if state.get("first_meeting_done") or season != str(state.get("job_started") or season):
        return
    state["first_meeting_done"] = season
    steps = first_meeting_steps(owner, expected_wins)
    if not steps:
        return
    team_id = user_team(save)
    before = meter(save)
    after = round(max(0.0, min(100.0, before + sum(d for d, _ in steps))), 2)
    save.setdefault("owner_confidence", {})[team_id] = after
    state["events"].append({"date": today, "kind": "first_meeting", "delta": round(after - before, 2), "meter": after,
                            "reason": "first meeting: " + "; ".join(words for _, words in steps)})


def choose_plan(save: dict[str, Any], plan_id: str) -> dict[str, Any]:
    state = job(save)
    plan = state["plans"].get(_season(save))
    if not plan:
        return {"status": "blocked", "reason": "The owner has not offered this season's plans yet."}
    if plan_id not in {o["id"] for o in plan["options"]}:
        return {"status": "blocked", "reason": "The owner did not offer that plan."}
    today = str((save.get("state") or {}).get("current_date") or "")
    if plan.get("chosen_by") == "user" or (plan.get("choose_by") and today > plan["choose_by"]):
        return {"status": "blocked", "reason": "This season's plan is set."}
    plan.update(chosen=plan_id, chosen_by="user", chosen_on=today)
    return {"status": "chosen", "plan": plan}


def _days_after(day: str, days: int) -> str:
    from datetime import date, timedelta
    try:
        return (date.fromisoformat(day[:10]) + timedelta(days=days)).isoformat()
    except ValueError:
        return day


# ------------------------------------------------------------------------------------------ the January talk ----

def talk_reading(canonical: dict[str, Any], save: dict[str, Any], team_id: str, plan: dict[str, Any]) -> dict[str, Any] | None:
    """What has happened so far, from things the player can see: the pace against the plan's, how many of the missing
    wins are injuries, and a top-two player who will not play again this regular season."""
    record = (save.get("team_records") or {}).get(team_id) or {}
    wins, games = int(record.get("wins") or 0), int(record.get("wins") or 0) + int(record.get("losses") or 0)
    if games < TALK_MIN_GAMES:
        return None
    season = _season(save)
    option = chosen_option(plan)
    planned = float(option["value"]) if option["judged_by"] == "wins" else float(plan.get("expected_wins") or 41)
    rows = (save.get("staff_season_expectations") or {}).get(season) or {}
    states = {s.get("player_id"): s for s in save.get("health_states") or []}

    def injured_wins(tid: str) -> float:      # the user's own trades are not injuries: departed players do not count
        detail = rows.get(tid) or {}
        record_row = (save.get("team_records") or {}).get(tid) or {}
        played = max(1, int(record_row.get("wins") or 0) + int(record_row.get("losses") or 0))
        return sum(float(worth) * min(1.0, int((states.get(pid) or {}).get("games_missed") or 0) / played)
                   for pid, worth in (detail.get("key_players") or {}).items() if pid not in (detail.get("left") or {}))

    typical = sum(injured_wins(t) for t in rows) / len(rows) if rows else 0.0
    mine = rows.get(team_id) or {}
    top_two = sorted((mine.get("key_players") or {}).items(), key=lambda item: (-float(item[1]), str(item[0])))[:2]
    season_over = f"{_start(season) + 1}-04-13"
    star = next((pid for pid, _ in top_two
                 if pid not in (mine.get("left") or {}) and (states.get(pid) or {}).get("availability_status") == "out"
                 and str(states[pid].get("return_date") or "") > season_over), None)
    name = next((p.get("name") for p in (canonical or {}).get("players") or [] if p.get("id") == star), None)
    return {"wins": wins, "losses": games - wins, "pace": round(82 * wins / games - planned, 1),
            "injury_wins": round(injured_wins(team_id) - typical, 1), "star_out": (name or "a top player") if star else None}


def next_plan(plan: dict[str, Any], step: int) -> str | None:
    """The plan one step easier (step 1) or harder (-1) among those this owner offered."""
    ids = [o["id"] for o in plan.get("options") or []]
    if plan.get("chosen") not in ids:
        return None
    index = ids.index(plan["chosen"]) + step
    return ids[index] if 0 <= index < len(ids) else None


def offer_talk(canonical: dict[str, Any], save: dict[str, Any], today: str) -> dict[str, Any] | None:
    """In January, once: the owner will hear the general manager if the season has really changed. Not answering means
    hold, so nothing else has to happen."""
    team_id = user_team(save)
    if not team_id or not enabled(save) or not TALK_FROM <= today[5:10] <= TALK_UNTIL:
        return None
    plan = job(save)["plans"].get(_season(save))
    if not plan or plan.get("talk") or plan.get("result"):
        return plan.get("talk") if plan else None
    reading = talk_reading(canonical, save, team_id, plan)
    if not reading:
        return None
    if reading["pace"] >= TALK_PACE:
        kind, to = "ahead", next_plan(plan, -1)
    elif reading["pace"] <= -TALK_PACE or reading["star_out"]:
        kind, to = "behind", next_plan(plan, 1)
    else:
        return None
    if not to or (kind == "ahead" and not plan.get("money_line") and meter(save) >= NOTHING_TO_WIN_METER):
        return None
    # A question whose only other answer is "no" is nothing to decide: the talk for being behind comes only when the
    # owner would agree (looked at again each day of the window, as injuries and the record move).
    patience = float((plan.get("owner") or {}).get("patience") or 50)
    if kind == "behind" and not talk_reply(kind, patience, job(save).get("stage") or "secure", reading)[0]:
        return None
    talk = {"kind": kind, "offered_on": today, "answer_by": f"{today[:4]}-{TALK_UNTIL}", "from": plan["chosen"],
            "to": to, "to_label": make_option(to, float(plan.get("expected_wins") or 41))["label"], "reading": reading,
            "answer": None, "reply": None}
    plan["talk"] = talk
    from .save import add_news
    add_news(save, "owner", f"The owner wants a word about the season ({reading['wins']}-{reading['losses']}).",
             date_value=today)
    from .sim_watch import watch_owner_talk
    watch_owner_talk(save, today)
    return talk


def talk_reply(kind: str, patience: float, stage: str, reading: dict[str, Any]) -> tuple[bool, str]:
    """The owner's answer to the ask. No dice: patience, the job-security stage and whether injuries explain it."""
    if kind == "ahead":
        return True, "Good. I will hold you to it."
    if stage == "ultimatum":
        return False, "No. My condition stands."
    shortfall = max(0.0, -float(reading["pace"]))
    if reading["star_out"]:
        return True, f"Agreed. Nobody planned on losing {reading['star_out']}."
    if shortfall and float(reading["injury_wins"]) >= shortfall / 2:
        return True, "Agreed. The injuries explain it."
    if patience >= 60 and stage == "secure":
        return True, "Agreed. I can be patient with you."
    if patience < 38:
        return False, "No. I gave you this roster to win with."
    if stage == "review":
        return False, "No. You are already on thin ice."
    return False, "No. Injuries do not explain this."


def looser_line(line: dict[str, Any] | None) -> dict[str, Any] | None:
    """One step easier: under the tax, then within $10M of it, then no line."""
    if line and line.get("kind") == "under_tax":
        return money_line({"spending": "normal"})
    return None


def answer_talk(save: dict[str, Any], ask: bool) -> dict[str, Any]:
    """Hold the plan, or ask for the one a step away. Asking and being refused costs nothing."""
    plan = job(save)["plans"].get(_season(save)) if user_team(save) and enabled(save) else None
    talk = (plan or {}).get("talk")
    today = str((save.get("state") or {}).get("current_date") or "")
    if not talk or talk.get("answer") or today > str(talk.get("answer_by") or ""):
        return {"status": "blocked", "reason": "The owner is not waiting for an answer."}
    talk["answered_on"] = today
    if not ask:
        talk.update(answer="hold", reply="Then we stay the course.")
    else:
        patience = float((plan.get("owner") or {}).get("patience") or 50)
        agreed, reply = talk_reply(talk["kind"], patience, job(save).get("stage") or "secure", talk["reading"])
        talk.update(answer="yes" if agreed else "no", reply=reply)
        if agreed:
            plan["chosen"] = talk["to"]
            if talk["kind"] == "ahead" and plan.get("money_line"):     # a promise buys room to spend this season
                talk["money_line_from"] = plan["money_line"]
                plan["money_line"] = looser_line(plan["money_line"])
                talk["reply"] += f" {plan['money_line']['label']}." if plan["money_line"] else " Spend what it takes."
    return {"status": "answered", "talk": talk, "plan": plan}


def talk_view(save: dict[str, Any], plan: dict[str, Any]) -> dict[str, Any] | None:
    """The talk as Home shows it: what the owner thinks, and what each button is worth, said before the click."""
    talk = plan.get("talk")
    today = str((save.get("state") or {}).get("current_date") or "")
    if not talk or today > str(talk.get("answer_by") or ""):
        return None
    if talk.get("answer"):
        return {"answered": True, "line": talk["reply"]}
    reading = talk["reading"]
    record = f"{reading['wins']}-{reading['losses']}"
    lower = lambda label: label[:1].lower() + label[1:]
    now = make_option(talk["from"], float(plan.get("expected_wins") or 41))["label"]
    if talk["kind"] == "ahead":
        line = f"{record}. Better than I expected. How far can this go?"
        money = plan.get("money_line")
        if money:
            after = looser_line(money)
            prize = f"{after['label']} allowed this season" if after else "No spending limit this season"
        else:
            prize = "Worth more if you keep it"
        ask = {"label": f"Promise: {lower(talk['to_label'])}", "note": f"{prize}. Miss it and your job is less safe."}
    else:
        line = (f"{record}, and {reading['star_out']} is out for the year. What do you want to do?" if reading.get("star_out")
                else f"{record} is well short of what I expected. What do you want to do?")
        ask = {"label": f"Ask for: {lower(talk['to_label'])}", "note": "Meeting it counts for less."}
    return {"answered": False, "line": line, "answer_by": talk["answer_by"], "ask": ask,
            "hold": {"label": f"Keep: {lower(now)}", "note": "Nothing changes."}}


def talk_waiting(save: dict[str, Any]) -> bool:
    plan = job(save)["plans"].get(_season(save)) if user_team(save) and enabled(save) else None
    view = talk_view(save, plan) if plan else None
    return bool(view) and not view["answered"]


def talk_story(save: dict[str, Any]) -> dict[str, Any] | None:
    """One line for Storylines once the talk is answered."""
    plan = job(save)["plans"].get(_season(save)) if user_team(save) and enabled(save) else None
    talk = (plan or {}).get("talk") or {}
    if not talk.get("answer"):
        return None
    label = talk["to_label"][:1].lower() + talk["to_label"][1:]
    asked = f"promised to {label}" if talk["kind"] == "ahead" else f"asked to {label} instead"
    line = {"hold": "You kept the plan after the owner's January talk.",
            "yes": f"You {asked}, and the owner agreed.",
            "no": f"You {asked}, and the owner said no."}[talk["answer"]]
    return {"date": talk.get("answered_on"), "line": line}


def costly_favourites(save: dict[str, Any], team_id: str) -> list[dict[str, Any]]:
    """The favourites still here whose trade would cost something: one who asked to leave costs nothing."""
    if not team_id or team_id != user_team(save) or not enabled(save):
        return []
    from .player_people import asked_to_leave
    plan = job(save)["plans"].get(_season(save)) or {}
    moved = save.get("roster_overrides") or {}
    return [f for f in (plan.get("owner") or {}).get("favourites") or []
            if moved.get(f["player_id"], team_id) == team_id and not asked_to_leave(save, f["player_id"])]


def strong_return(outgoing_value: float, incoming_value: float) -> bool:
    return outgoing_value > 0 and incoming_value >= STRONG_RETURN * outgoing_value


def opening_plan(plan: dict[str, Any]) -> dict[str, Any]:
    """The plan as it stood before any January talk: what an ultimatum asks for."""
    talk = plan.get("talk") or {}
    return chosen_option({**plan, "chosen": talk["from"]} if talk.get("answer") == "yes" else plan)


# ----------------------------------------------------------------------------------------------- the meter ----

def meter(save: dict[str, Any]) -> float:
    team_id = (save.get("meta") or {}).get("user_team_id")
    return float((save.get("owner_confidence") or {}).get(team_id, START_METER))


def stage_for(value: float) -> str:
    return "secure" if value >= SECURE else "review" if value >= REVIEW else "ultimatum"


def _reputation_factor(save: dict[str, Any]) -> float:
    from .general_managers import USER_PERSON_ID, store
    from .reputation import person_reputation
    value = store(save)
    person = (value or {}).get("people", {}).get(USER_PERSON_ID)
    if not person:
        return 1.0
    return max(0.6, min(1.2, 1.0 - (person_reputation(person) - 50.0) / 100.0))


def move_meter(save: dict[str, Any], delta: float, reason: str, kind: str, floor: float = 0.0) -> dict[str, Any] | None:
    """Move the meter (falls are slowed by reputation), record why, and announce a change of stage."""
    team_id = user_team(save)
    if not team_id or not enabled(save) or abs(delta) < 0.01:
        return None
    state = job(save)
    if delta < 0:
        delta *= _reputation_factor(save)
    before = meter(save)
    after = round(max(min(before, floor), 0.0, min(100.0, before + delta)), 2)
    protected = _season(save) <= str(state.get("protected_until") or "")
    if protected:
        after = max(after, REVIEW)       # a protected season never reaches the ultimatum
    save.setdefault("owner_confidence", {})[team_id] = after
    today = str((save.get("state") or {}).get("current_date") or "")
    event = {"date": today, "kind": kind, "delta": round(after - before, 2), "meter": after, "reason": reason}
    state["events"].append(event)
    state["events"] = state["events"][-80:]
    _restage(save, state, after, today)
    return event


def _restage(save: dict[str, Any], state: dict[str, Any], value: float, today: str) -> None:
    from .save import add_news
    new = stage_for(value)
    old = state.get("stage") or "secure"
    if new == old:
        return
    state["stage"] = new
    if new == "review":
        text = "The owner has put you under review: the news has you on the hot seat."
    elif new == "ultimatum":
        plan = state["plans"].get(_season(save)) or {}
        late = today[5:7] in {"02", "03", "04", "05", "06"} and today[5:] >= "02-01"
        target_season = _next_label(_season(save)) if late or not plan else _season(save)
        expected = float(plan.get("expected_wins") or 41)
        condition = opening_plan(plan) if plan else make_option("playoffs", expected)
        if late or condition["id"] == "develop":
            # Judged next season, on a result: what the roster should at least manage.
            pick = "playoffs" if expected >= 42 else "play_in" if expected >= 36 else "wins"
            condition = make_option(pick, expected)
        state["ultimatum"] = {"issued": today, "season": target_season, "target": condition["label"],
                              "judged_by": condition["judged_by"], "value": condition["value"]}
        text = f"Ultimatum from the owner: \"{condition['label'].lower()} in {target_season}, or we make a change.\""
    else:
        state["ultimatum"] = None
        text = "The owner is satisfied again: your job is secure."
    state.setdefault("stage_history", []).append({"date": today, "stage": new})
    add_news(save, "owner", text, date_value=today or None)


def _next_label(label: str) -> str:
    start = _start(label) + 1
    return f"{start}-{str(start + 1)[-2:]}"


def monthly_review(canonical: dict[str, Any], save: dict[str, Any], through_date: str) -> None:
    """Each month of the regular season: a small step with the wins against expectation (injuries allowed for), and a
    mid-season firing only after an ultimatum and a collapse far below the plan."""
    team_id = user_team(save)
    if not team_id or not enabled(save):
        return
    state = job(save)
    month = through_date[:7]
    if state.get("last_month") == month:
        return
    state["last_month"] = month
    season = _season(save)
    expectations = (save.get("staff_preseason_expectations") or {}).get(season) or {}
    if team_id not in expectations:
        return
    from .coach_review import team_review
    review = team_review(canonical, save, team_id, float(expectations[team_id]))
    if not review or review["games"] < 8:
        return
    weight = min(1.0, review["games"] / 30.0)
    delta = max(-MONTHLY_CAP, min(MONTHLY_CAP, MONTHLY_POINTS_PER_WIN * review["gap"] * weight))
    move_meter(save, delta, f"{review['wins']}-{review['losses']}, {review['gap']:+.0f} wins per 82 against the "
                            f"{review['expected_wins']:.0f} expected", "month")
    if (state.get("stage") == "ultimatum" and meter(save) <= MID_SEASON_FIRING_METER
            and review["gap"] <= MID_SEASON_FIRING_PACE and review["games"] >= 30
            and season > str(state.get("protected_until") or "") and not _deadline_day(save, through_date)):
        fire_user(canonical, save, f"{review['wins']}-{review['losses']}, a collapse far below the plan after the "
                                   f"owner's ultimatum")


def _deadline_day(save: dict[str, Any], day: str) -> bool:
    from .save import season_start_year_from_date, trade_deadline_date
    try:
        return trade_deadline_date(season_start_year_from_date(day)) == day[:10]
    except Exception:  # noqa: BLE001
        return False


def plan_met(save: dict[str, Any], team_id: str, kind: str, target: int) -> bool:
    if kind == "wins":
        record = (save.get("team_records") or {}).get(team_id) or {}
        return int(record.get("wins") or 0) >= int(target)
    playoffs = save.get("playoff_state") or {}
    series = sum(1 for row in playoffs.get("series") or [] if row.get("winner_team_id") == team_id)
    in_playoffs = any(team_id in (row.get("team_ids") or []) for row in playoffs.get("series") or [])
    if kind == "series_wins":
        return series >= target
    if kind == "playoffs":
        return in_playoffs
    if kind == "seed":
        return in_playoffs or _seed(save, team_id) <= target
    return True     # develop: judged on development, not results (see season_end)


def _seed(save: dict[str, Any], team_id: str) -> int:
    """10 when the team reached the play-in or better, else 15 (only 'seed <= 10' is ever asked)."""
    import json
    playoffs = save.get("playoff_state") or {}
    seeded = {t for seeds in (playoffs.get("locked_seeds") or {}).values() for t in (seeds or {}).values()}
    if team_id in seeded or team_id in json.dumps(playoffs.get("play_in") or {}):
        return 10
    return 15


def season_end(canonical: dict[str, Any], save: dict[str, Any]) -> dict[str, Any] | None:
    """When the playoffs end: the plan's verdict, the money line, a title, and the ultimatum's verdict (firing)."""
    team_id = user_team(save)
    if not team_id or not enabled(save):
        return None
    state = job(save)
    season = _season(save)
    plan = state["plans"].get(season)
    if not plan or plan.get("result"):
        return None
    from .coach_review import team_review
    review = team_review(canonical, save, team_id, float(((save.get("staff_preseason_expectations") or {}).get(season)
                                                          or {}).get(team_id, 0.5))) or {}
    gap = float(review.get("gap") or 0.0)
    option = chosen_option(plan)
    difficulty = float(option["difficulty"])
    champion = (save.get("playoff_state") or {}).get("champion_team_id") == team_id
    def reached(target: dict[str, Any]) -> bool:
        if target["id"] == "develop":
            return development_met(canonical, save, team_id)
        return plan_met(save, team_id, target["judged_by"], target["value"])

    met = reached(option)
    talk = plan.get("talk") or {}
    moved = talk.get("kind") if talk.get("answer") == "yes" else None
    before = opening_plan(plan)
    if champion:
        delta, words = 30.0, "won the title"
    elif moved == "behind" and met:
        delta, words = LOWERED_MET_POINTS, f"met the plan you talked down to ({option['label'].lower()})"
    elif moved == "ahead" and met:
        delta, words = 6.0 + 4.0 * difficulty, f"kept your promise ({option['label'].lower()})"
    elif met:
        delta, words = 6.0 + 4.0 * difficulty, f"met the plan ({option['label'].lower()})"
    else:
        # A missed bar costs most when it was a low one; one missed season moves you about one stage.
        # The plan missed costs what it is worth. A talk never makes a miss cheaper: a season that also misses the
        # plan agreed in October costs that plan's (larger or equal) miss.
        bar = difficulty
        if moved == "behind" or (moved == "ahead" and not reached(before)):
            bar = min(difficulty, float(before["difficulty"]))
        words = "broke your promise" if moved == "ahead" else "missed the plan"
        delta, words = -(6.0 + 2.0 * (5.0 - bar)), f"{words} ({option['label'].lower()})"
    delta += max(-6.0, min(6.0, 0.4 * gap))
    # One season moves you down at most one stage: from secure you land under review, never straight at the ultimatum.
    floor = REVIEW + 0.5 if meter(save) >= SECURE else 0.0
    move_meter(save, delta, f"{words}; {review.get('wins', 0)}-{review.get('losses', 0)} against "
                            f"{review.get('expected_wins', 0):.0f} expected", "season", floor=floor)
    money = money_verdict(canonical, save, team_id, plan.get("money_line"))
    if money and money["over"]:
        move_meter(save, -6.0 if money["kind"] == "under_tax" else -4.0,
                   f"payroll ${money['payroll']:.0f}M, past the owner's line ({money['label'].lower()})", "money")
    if champion:
        save["owner_confidence"][team_id] = max(meter(save), TITLE_FLOOR)
        state["protected_until"] = _next_label(season)
        _restage(save, state, meter(save), str((save.get("state") or {}).get("current_date") or ""))
    plan["result"] = {"met": met, "champion": champion, "gap": gap, "money": money, "meter": meter(save)}
    verdict = None
    ultimatum = state.get("ultimatum")
    if ultimatum and ultimatum.get("season") == season and not champion:
        kept = plan_met(save, team_id, ultimatum["judged_by"], ultimatum["value"])
        if not kept and season > str(state.get("protected_until") or ""):
            verdict = fire_user(canonical, save, f"the owner's condition ({ultimatum['target'].lower()}) was not met")
        elif kept:
            move_meter(save, 8.0, f"met the owner's condition ({ultimatum['target'].lower()})", "ultimatum")
            if state.get("stage") == "ultimatum":
                state["stage"] = "review"
                state["ultimatum"] = None
    return {"plan": plan, "fired": verdict}


def development_met(canonical: dict[str, Any], save: dict[str, Any], team_id: str) -> bool:
    """A development year is met when under-24 players played real minutes for this team: at least two of them averaged
    20 minutes or more over 30 games here (whoever they play for now; games for another team don't count)."""
    stats = save.get("player_season_stats") or {}
    from .save import canonical_with_save
    active = canonical_with_save(canonical, save)
    young = 0
    for player in active.get("players") or []:
        age = _age(player, _season(save))
        season = stats.get(player.get("id")) or {}
        row = (season.get("by_team") or {season.get("team_id"): season}).get(team_id) or {}
        games = float(row.get("games") or 0)
        if age is not None and age < 24 and games >= 30 and float(row.get("minutes") or 0) / max(1.0, games) >= 20:
            young += 1
    return young >= 2


def _age(player: dict[str, Any], season: str) -> float | None:
    value = player.get("display_age", player.get("age"))
    return float(value) if value is not None else None


def money_verdict(canonical: dict[str, Any], save: dict[str, Any], team_id: str, line: dict[str, Any] | None) -> dict[str, Any] | None:
    if not line:
        return None
    from .save import canonical_with_save, team_cap_summary
    try:
        cap = team_cap_summary(canonical_with_save(canonical, save), save, team_id)
    except Exception:  # noqa: BLE001
        return None
    payroll, tax = float(cap.get("salary_total_millions") or 0), float(cap.get("tax_line_millions") or 0)
    return {"kind": line["kind"], "label": line["label"], "payroll": payroll, "tax_line": tax,
            "over": payroll > tax + float(line.get("over_by_millions") or 0)}


def favourite_traded(save: dict[str, Any], player_ids: list[str], outgoing_value: float, incoming_value: float) -> None:
    """Called when the user's trade sends players away: trading the owner's favourite costs standing, unless the
    return is clearly strong."""
    team_id = user_team(save)
    if not team_id or not enabled(save):
        return
    plan = job(save)["plans"].get(_season(save)) or {}
    favs = {f["player_id"]: f for f in (plan.get("owner") or {}).get("favourites") or []}
    from .player_people import asked_to_leave
    for pid in player_ids:
        if pid not in favs:
            continue
        if asked_to_leave(save, pid):   # he asked out (PLAYERS-AS-PEOPLE design section 9): the owner does not blame you
            move_meter(save, 0.0, f"traded {favs[pid]['name']}, who had asked to leave", "favourite")
            continue
        if strong_return(outgoing_value, incoming_value):
            move_meter(save, 0.0, f"traded {favs[pid]['name']}, but the return was strong", "favourite")
            continue
        move_meter(save, FAVOURITE_TRADE_POINTS, f"traded the owner's favourite, {favs[pid]['name']}", "favourite")


def _user_flow(save: dict[str, Any], proposal: dict[str, Any]) -> tuple[list[str], float, float] | None:
    """The players the user's team sends away in this deal, and what the deal is worth to that team each way."""
    team_id = user_team(save)
    from .transactions import trade_team_flows
    try:
        flows = trade_team_flows(proposal.get("proposal") or proposal)
    except Exception:  # noqa: BLE001
        return None
    moved = [str(a.get("id")) for tid, outgoing, _ in flows if tid == team_id for a in outgoing if a.get("kind") == "player"]
    if not moved:
        return None
    evaluations = proposal.get("evaluations") or (proposal.get("proposal") or {}).get("evaluations") or []
    mine = next((e for e in evaluations if e.get("perspective_team_id") == team_id), {})
    return moved, float(mine.get("outgoing_value") or 0.0), float(mine.get("incoming_value") or 0.0)


def note_trade(save: dict[str, Any], proposal: dict[str, Any]) -> None:
    """A trade was applied: if the user's team sent away the owner's favourite, judge the return."""
    if not user_team(save) or not enabled(save):
        return
    flow = _user_flow(save, proposal)
    if flow:
        favourite_traded(save, *flow)


def trade_warnings(save: dict[str, Any], proposal: dict[str, Any]) -> list[dict[str, str]]:
    """The Trade Room's line for a deal not yet made, on the same judgement ``note_trade`` will make."""
    if not user_team(save) or not enabled(save):
        return []
    favs = {f["player_id"]: f for f in costly_favourites(save, user_team(save))}
    flow = _user_flow(save, proposal) if favs else None
    if not flow or strong_return(flow[1], flow[2]):
        return []
    return [{"player_id": pid, "name": favs[pid]["name"], "text": favourite_words(favs[pid]["name"])}
            for pid in flow[0] if pid in favs]


def favourite_words(name: str) -> str:
    return f"{name} is the owner's favourite. Trading them costs job security unless the return is clearly strong."


def fire_user(canonical: dict[str, Any], save: dict[str, Any], reason: str) -> dict[str, Any]:
    """The user is fired: the send-off, then out of work (job_market.py)."""
    from .job_market import user_fired
    return user_fired(canonical, save, reason)


def status_view(save: dict[str, Any]) -> dict[str, Any]:
    """What the Your Job view shows."""
    if not enabled(save):
        return {"enabled": False}
    state = job(save)
    value = meter(save)
    plan = state["plans"].get(_season(save))
    owner_row = talk = None
    if plan and user_team(save):
        favourites_now = costly_favourites(save, user_team(save))
        who = plan.get("owner") or {}
        owner_row = {"patience": who.get("patience"), "spending": who.get("spending"),
                     "favourites": [f["name"] for f in favourites_now]}
        talk = talk_view(save, plan)
        if plan.get("ask"):     # "Keep X" names every favourite whose trade costs something
            names = " and ".join(owner_row["favourites"])
            plan = {**plan, "ask": {**plan["ask"], "label": f"Keep {names}"} if names else None}
    return {"owner": owner_row, "talk": talk, "enabled": True, "meter": value, "stage": state.get("stage") or stage_for(value),
            "thresholds": {"secure": SECURE, "review": REVIEW}, "plan": plan, "ultimatum": state.get("ultimatum"),
            "protected": _season(save) <= str(state.get("protected_until") or ""),
            "events": list(reversed(state.get("events") or []))[:20],
            "out_of_work": (save.get("meta") or {}).get("out_of_work")}
