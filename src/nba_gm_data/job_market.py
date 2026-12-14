"""Fired, between jobs, and hired again (OWNER-JOB-REPUTATION, build step 5; design section 3).

- **Fired**: a send-off (record with the team, best and worst season, the owner's stated reason), then the user is out
  of work. The save keeps pointing at the old team (the least invasive route the design found: no screen has to cope
  with "no team") but ``meta['out_of_work']`` takes it out of the human set (save.human_controlled_team_ids), so it is
  an AI team everywhere. What a human leaves behind is cleared so the AI plans the team itself: typed minutes, the
  starting five and locked players, trade wants and the trade block, and everything waiting in the user's queues.
  Promises made to players stay behind (the successor is not bound by them). A new general manager takes the job.
- **Between jobs**: the sim buttons work with no team to run, or the user skips ahead; the sim stops when an offer
  arrives (simulation_progress stop request).
- **Openings** come from other general managers being fired or retiring (general_managers.season_review). While the
  user is out of work, each opening first goes to the user if his reputation clears the team's bar; the team waits up
  to OFFER_DAYS for an answer, then hires from the pool.
- **A floor**: an offer always arrives within about a year. If none has by FLOOR_DAYS, the next opening (or, failing
  that, the league's worst-run job) is offered whatever the reputation.
- **Accepting** points the save at the new team: what follows the user is the name, reputation, record and standing
  with agents and other general managers; the new team's general manager goes to the pool.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

OFFER_DAYS = 14
FLOOR_DAYS = 330
USER_QUEUE_KEYS = ("pending_roster_cutdowns", "staff_retention_windows", "user_trade_offers", "pending_trade_proposals",
                   "pending_contract_negotiations", "pending_staff_negotiations", "pending_press_events",
                   "pending_offseason_review", "pending_contracts")
WAITING = {None, "", "pending", "open", "required", "pending_user_decision", "active", "unread", "waiting",
           "proposed", "offered", "new", "awaiting_user", "in_progress"}


def _today(save: dict[str, Any]) -> str:
    return str((save.get("state") or {}).get("current_date") or "")


def _days(a: str, b: str) -> int:
    try:
        return (date.fromisoformat(b[:10]) - date.fromisoformat(a[:10])).days
    except ValueError:
        return 0


def out_of_work(save: dict[str, Any]) -> dict[str, Any] | None:
    value = (save.get("meta") or {}).get("out_of_work")
    return value if isinstance(value, dict) else None


def _abbrev(team_id: str | None) -> str:
    return str(team_id or "").replace("team_", "").upper()


# ------------------------------------------------------------------------------------------- the hand-over ----

def clear_human_settings(save: dict[str, Any], team_id: str) -> dict[str, int]:
    """Everything a human leaves on a team that would stop the AI from running it (the proof script's findings)."""
    import json
    removed: dict[str, int] = {}
    for key in ("rotation_overrides", "rotation_locked_player_ids", "starting_lineups", "minutes_rules",
                "rotation_plans", "team_trade_wants", "team_trade_blocks"):   # rotation_plans: named plans, next-game pick
        if team_id in (save.get(key) or {}):
            save[key].pop(team_id, None)
            removed[key] = 1
    for key in USER_QUEUE_KEYS:
        value = save.get(key)
        if not isinstance(value, list):
            continue
        keep = [r for r in value if not (isinstance(r, dict) and team_id in json.dumps(r, default=str)
                                         and r.get("status") in WAITING)]
        if key in {"user_trade_offers", "pending_press_events", "pending_offseason_review"}:
            keep = []
        if len(keep) != len(value):
            removed[key] = len(value) - len(keep)
            save[key] = keep
    if (save.get("pending_roster_minimum") or {}).get("team_id") == team_id:
        save.pop("pending_roster_minimum", None)
        removed["pending_roster_minimum"] = 1
    offers = save.get("free_agent_offers")
    if isinstance(offers, list):
        keep = [r for r in offers if not (r.get("team_id") == team_id and r.get("source") == "user" and r.get("status") in WAITING)]
        if len(keep) != len(offers):
            removed["free_agent_offers"] = len(offers) - len(keep)
            save["free_agent_offers"] = keep
    # Promises made to players stay behind: the successor is not bound by them (no broken-promise penalty later).
    for promise in ((save.get("contract_talks") or {}).get("promises") or []):
        if promise.get("team_id") == team_id and promise.get("status") == "live":
            promise["status"] = "left_behind"
            removed["promises_left_behind"] = removed.get("promises_left_behind", 0) + 1
    # PLAYERS-AS-PEOPLE (design section 9): the players start again with the next general manager, a step calmer,
    # and nothing they were waiting on is owed any more.
    from .player_people import reset_for_new_manager
    calmer = reset_for_new_manager(save, team_id)
    if calmer:
        removed["players_calmer"] = calmer
    # Undecided options of the user's: the team's new general manager decides them (offseason_decisions treats the
    # team as an AI team from now on; a pending record would otherwise wait for a user who has left).
    options = ((save.get("offseason_decisions") or {}).get("options") or {})
    for key, record in list(options.items()):
        if record.get("team_id") == team_id and record.get("status") == "pending":
            options.pop(key)
            removed["pending_options"] = removed.get("pending_options", 0) + 1
    return removed


def release_user_team(save: dict[str, Any], reason: str, how: str = "fired") -> dict[str, Any]:
    """The user leaves the team: out of work, the team handed to the AI."""
    meta = save.setdefault("meta", {})
    team_id = meta.get("user_team_id")
    today = _today(save)
    removed = clear_human_settings(save, team_id) if team_id else {}
    meta["out_of_work"] = {"since": today, "from_team_id": team_id, "how": how, "reason": reason, "offers": [],
                           "declined": []}
    from .general_managers import USER_PERSON_ID, store
    value = store(save)
    if value is not None and team_id:
        person = value["people"].get(USER_PERSON_ID)
        if person:
            person["status"] = "available"
            person["team_id"] = None
            for job in person.get("jobs") or []:
                if job.get("team_id") == team_id and job.get("to") is None:
                    job.update(to=int(str(meta.get("season") or "2026")[:4]), how=how, reason=reason)
        if value["teams"].get(team_id) == USER_PERSON_ID:
            value["teams"].pop(team_id, None)
    return {"team_id": team_id, "cleared": removed}


def take_over_team(canonical: dict[str, Any], save: dict[str, Any], team_id: str) -> dict[str, Any]:
    """Point the save at another team: the user is its general manager from today."""
    from .general_managers import USER_PERSON_ID, store, _season_start
    meta = save.setdefault("meta", {})
    team = next((t for t in canonical.get("teams") or [] if t.get("id") == team_id), None)
    if team is None:
        raise ValueError(f"unknown team {team_id}")
    previous = meta.get("user_team_id") or (meta.get("out_of_work") or {}).get("from_team_id")
    # PLAYERS-AS-PEOPLE (design section 9): agencies remember the general manager, not the team. His standing with each
    # agency moves with him; the team he left starts fresh with them (its name as a place to play stays with it).
    agencies = ((save.get("contract_talks") or {}).get("agencies") or {})
    if previous and previous != team_id and previous in agencies:
        agencies[team_id] = agencies.pop(previous)
    meta["user_team_id"] = team_id
    meta["user_team_abbrev"] = team["abbrev"]
    meta.pop("out_of_work", None)
    today = _today(save)
    value = store(save)
    if value is not None:
        season = _season_start(save)
        outgoing_id = value["teams"].get(team_id)
        if outgoing_id and outgoing_id != USER_PERSON_ID:
            outgoing = value["people"][outgoing_id]
            outgoing.update(status="available", team_id=None, available_since=season + 1)
            for job in outgoing.get("jobs") or []:
                if job.get("team_id") == team_id and job.get("to") is None:
                    job.update(to=season, how="replaced", reason="replaced by the owner's new hire")
        person = value["people"].get(USER_PERSON_ID)
        if person:
            from .general_managers import first_season
            start = first_season(today, season)
            person.update(status="employed", team_id=team_id, since=start, hired_on=today)
            person.setdefault("jobs", []).append({"team_id": team_id, "from": start, "to": None, "how": None})
        value["teams"][team_id] = USER_PERSON_ID
    from .owner import START_METER, job
    state = job(save)
    label = str(meta.get("season") or "")
    from .general_managers import first_season
    start_year = first_season(today, int(label[:4]) if label[:4].isdigit() else 2026)
    first = f"{start_year}-{str(start_year + 1)[-2:]}"
    state.update(stage="secure", ultimatum=None, job_started=first, protected_until=first)
    state.pop("first_meeting_done", None)
    state["plans"] = {}
    save.setdefault("owner_confidence", {})[team_id] = START_METER
    return {"team_id": team_id, "previous_team_id": previous}


def _next_label(label: str) -> str:
    start = int(label[:4]) + 1 if label[:4].isdigit() else 2027
    return f"{start}-{str(start + 1)[-2:]}"


# ------------------------------------------------------------------------------------------------ fired ----

def send_off(canonical: dict[str, Any], save: dict[str, Any], team_id: str, reason: str) -> dict[str, Any]:
    from .general_managers import USER_PERSON_ID, store
    value = store(save) or {}
    person = (value.get("people") or {}).get(USER_PERSON_ID) or {}
    rows = [r for r in person.get("record") or [] if r.get("team_id") == team_id]
    best = max(rows, key=lambda r: r["wins"], default=None)
    worst = min(rows, key=lambda r: r["wins"], default=None)
    return {"team_id": team_id, "team": _abbrev(team_id), "date": _today(save), "reason": reason,
            "seasons": len(rows), "wins": sum(r["wins"] for r in rows), "losses": sum(r["losses"] for r in rows),
            "best": best, "worst": worst, "titles": sum(1 for r in rows if r.get("champion"))}


def user_fired(canonical: dict[str, Any], save: dict[str, Any], reason: str) -> dict[str, Any]:
    from .save import add_news
    meta = save.get("meta") or {}
    team_id = meta.get("user_team_id")
    if not team_id or out_of_work(save):
        return {"status": "noop"}
    record = send_off(canonical, save, team_id, reason)
    release = release_user_team(save, reason, "fired")
    out_of_work(save)["send_off"] = record
    from .owner import job
    job(save)["events"].append({"date": _today(save), "kind": "fired", "delta": 0, "meter": None, "reason": reason})
    add_news(save, "front_office", f"{_abbrev(team_id)} fires its general manager: {reason}.", date_value=_today(save) or None)
    # The old job opens like any other: a new general manager from the pool.
    from .general_managers import fill_job, _season_start
    hired = fill_job(save, team_id, _season_start(save), _today(save), int(meta.get("seed") or 1),
                     exclude={"gm_user"})
    if hired:
        add_news(save, "front_office", f"{_abbrev(team_id)} hires {hired['name']} as general manager.",
                 date_value=_today(save) or None)
    from .simulation_progress import request_simulation_stop_from_game
    try:
        request_simulation_stop_from_game()
    except Exception:  # noqa: BLE001 - the stop is a courtesy for the game window
        pass
    return {"status": "fired", "send_off": record, "cleared": release["cleared"]}


# ---------------------------------------------------------------------------------------------- offers ----

def team_bar(save: dict[str, Any], team_id: str) -> float:
    """The reputation a team asks of its next general manager: a good job (strong roster, big spender, patient owner)
    asks more; the worst-run teams take a chance on anyone."""
    from .owner import owner_profile
    expectations = (save.get("staff_preseason_expectations") or {}).get(str((save.get("meta") or {}).get("season") or "")) or {}
    strength = float(expectations.get(team_id, 0.5))
    owner = owner_profile(save, team_id)
    bar = 30.0 + 40.0 * (strength - 0.3) + (5.0 if owner["spending"] == "spender" else 0.0) + 0.08 * (owner["patience"] - 50.0)
    return round(max(25.0, min(75.0, bar)), 1)


def user_reputation(save: dict[str, Any]) -> float:
    from .general_managers import USER_PERSON_ID, store
    from .reputation import START_USER, person_reputation
    value = store(save) or {}
    person = (value.get("people") or {}).get(USER_PERSON_ID)
    return person_reputation(person) if person else START_USER


def consider_openings(save: dict[str, Any], openings: list[str]) -> list[str]:
    """While out of work: openings the user's reputation clears (or, past the floor, the first one) become offers.
    Returns the team ids now waiting for the user's answer (the AI hires elsewhere)."""
    state = out_of_work(save)
    if not state or state.get("proof_no_offers"):   # scripts/probe_team_handover.py picks the next team itself
        return []
    from .save import add_news
    today = _today(save)
    rep = user_reputation(save)
    past_floor = _days(state.get("since") or today, today) >= FLOOR_DAYS
    held = []
    for team_id in openings:
        if team_id == state.get("from_team_id") or team_id in state.get("declined", []):
            continue
        bar = team_bar(save, team_id)
        if rep >= bar or (past_floor and not held and not _live_offers(save)):
            state.setdefault("offers", []).append({"team_id": team_id, "date": today, "expires": _plus(today, OFFER_DAYS),
                                                   "bar": bar, "reputation": rep, "status": "open",
                                                   "floor": rep < bar})
            held.append(team_id)
            add_news(save, "front_office", f"{_abbrev(team_id)} wants to interview you for its general manager's job.",
                     date_value=today or None)
    if held:
        from .simulation_progress import request_simulation_stop_from_game
        try:
            request_simulation_stop_from_game()
        except Exception:  # noqa: BLE001
            pass
    return held


def _live_offers(save: dict[str, Any]) -> list[dict[str, Any]]:
    state = out_of_work(save) or {}
    return [o for o in state.get("offers") or [] if o.get("status") == "open"]


def _plus(day: str, days: int) -> str:
    try:
        return (date.fromisoformat(day[:10]) + timedelta(days=days)).isoformat()
    except ValueError:
        return day


def daily_check(canonical: dict[str, Any], save: dict[str, Any]) -> None:
    """Each sim day while out of work: expire unanswered offers (the team hires from the pool) and apply the floor."""
    state = out_of_work(save)
    if not state or state.get("proof_no_offers"):
        return
    today = _today(save)
    from .general_managers import fill_job, store, _season_start
    value = store(save)
    for offer in state.get("offers") or []:
        if offer.get("status") == "open" and today > str(offer.get("expires") or ""):
            offer["status"] = "expired"
            if value is not None and offer["team_id"] not in value["teams"]:
                fill_job(save, offer["team_id"], _season_start(save), today, int((save.get("meta") or {}).get("seed") or 1),
                         exclude={"gm_user"})
    if value is not None and _days(state.get("since") or today, today) >= FLOOR_DAYS and not _live_offers(save) \
            and not state.get("floor_used"):
        # Nobody has called in a year: the league's worst-run job opens (its owner wants a change) and is offered.
        team_id = worst_run_job(save)
        if team_id:
            state["floor_used"] = today
            person = value["people"].get(value["teams"].get(team_id))
            from .general_managers import _leave
            from .save import add_news
            if person:
                _leave(save, team_id, person, "fired", "the owner wanted a change", _season_start(save), today)
                add_news(save, "front_office", f"{_abbrev(team_id)} fires general manager {person['name']}: the owner "
                                               f"wanted a change.", date_value=today or None)
            consider_openings(save, [team_id])


def worst_run_job(save: dict[str, Any]) -> str | None:
    from .general_managers import USER_PERSON_ID, store
    from .reputation import person_reputation
    value = store(save)
    state = out_of_work(save) or {}
    if value is None:
        return None
    rows = [(person_reputation(value["people"][pid]), tid) for tid, pid in value["teams"].items()
            if pid != USER_PERSON_ID and tid != state.get("from_team_id") and pid in value["people"]]
    return min(rows)[1] if rows else None


def answer_offer(canonical: dict[str, Any], save: dict[str, Any], team_id: str, accept: bool) -> dict[str, Any]:
    state = out_of_work(save)
    if not state:
        return {"status": "blocked", "reason": "You have a job."}
    offer = next((o for o in state.get("offers") or [] if o.get("team_id") == team_id and o.get("status") == "open"), None)
    if offer is None:
        return {"status": "blocked", "reason": "That offer is no longer open."}
    from .save import add_news
    if not accept:
        offer["status"] = "declined"
        state.setdefault("declined", []).append(team_id)
        from .general_managers import fill_job, _season_start
        fill_job(save, team_id, _season_start(save), _today(save), int((save.get("meta") or {}).get("seed") or 1),
                 exclude={"gm_user"})
        return {"status": "declined"}
    offer["status"] = "accepted"
    # The other teams that were holding their job for you hire someone else now.
    from .general_managers import fill_job, store, _season_start
    value = store(save)
    for other in state.get("offers") or []:
        if other is not offer and other.get("status") == "open":
            other["status"] = "withdrawn"
            if value is not None and other["team_id"] not in value["teams"]:
                fill_job(save, other["team_id"], _season_start(save), _today(save),
                         int((save.get("meta") or {}).get("seed") or 1), exclude={"gm_user"})
    send_off_record = state.get("send_off")
    result = take_over_team(canonical, save, team_id)
    save.setdefault("meta", {}).setdefault("job_history", []).append(
        {"left": send_off_record, "hired_by": team_id, "date": _today(save)})
    add_news(save, "front_office", f"{_abbrev(team_id)} names you its general manager.", date_value=_today(save) or None)
    return {"status": "hired", **result}


def offers_view(save: dict[str, Any], canonical: dict[str, Any]) -> dict[str, Any] | None:
    """Each open offer with what makes the job a real decision: the roster's expected strength, the cap position and
    the owner's type and plan."""
    state = out_of_work(save)
    if not state:
        return None
    from .owner import owner_profile
    from .save import canonical_with_save, team_cap_summary
    active = canonical_with_save(canonical, save)
    season = str((save.get("meta") or {}).get("season") or "")
    expectations = (save.get("staff_preseason_expectations") or {}).get(season) or {}
    rows = []
    for offer in state.get("offers") or []:
        if offer.get("status") != "open":
            continue
        tid = offer["team_id"]
        owner = owner_profile(save, tid, active)
        try:
            cap = team_cap_summary(active, save, tid)
        except Exception:  # noqa: BLE001
            cap = {}
        roster = sorted((p for p in active.get("players") or [] if p.get("team_id") == tid),
                        key=lambda p: -float(p.get("overall") or 0))
        rows.append({**offer, "team": _abbrev(tid), "expected_wins": round(82 * float(expectations.get(tid, 0.5)), 1),
                     "payroll_millions": cap.get("salary_total_millions"), "tax_line_millions": cap.get("tax_line_millions"),
                     "owner": {"patience": owner["patience"], "spending": owner["spending"],
                               "favourites": owner["favourites"]},
                     "best_players": [{"id": p["id"], "name": p.get("name")} for p in roster[:5]]})
    others = [{"team": _abbrev(o["team_id"]), "status": o["status"]} for o in state.get("offers") or [] if o.get("status") != "open"]
    return {"since": state.get("since"), "from_team": _abbrev(state.get("from_team_id")), "reason": state.get("reason"),
            "send_off": state.get("send_off"), "offers": rows, "past_offers": others,
            "reputation": user_reputation(save), "floor_in_days": max(0, FLOOR_DAYS - _days(state.get("since") or _today(save), _today(save)))}


# ------------------------------------------------------------------------------------------- skip ahead ----

SKIP_MAX_DAYS = 400
SKIP_MAX_STEPS = 120


def skip_step(save: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """The next sim step with no team to run (the hands-off runner's choices, scripts/overnight_market_health.py)."""
    from .offseason_calendar import offseason_dates
    from .save import draft_completed_for_year, postseason_exit_required, season_start_year_from_date, trade_deadline_date
    current = _today(save)
    phase = (save.get("state") or {}).get("phase")
    end_year = int(str((save.get("meta") or {}).get("season") or "2026")[:4]) + 1
    if postseason_exit_required(save):
        return "advance_save", {"postseason_exit": True}
    if phase in {"play_in", "playoffs"}:
        return "advance_save", {"postseason_sim": "all", "postseason_confirmed": f"{end_year}-04-13"}
    if phase == "draft_lottery":
        if (save.get("draft_orders") or {}).get(str(end_year)):
            return "advance_save", {"draft_enter": True}
        return "draft_reveal_lottery", {"year": str(end_year)}
    if phase == "draft":
        if draft_completed_for_year(save, end_year):
            return "advance_save", {"to_date": offseason_dates(end_year)["after_draft"]}
        return "draft_sim_all", {"year": str(end_year)}
    if phase == "re_signing":
        return "advance_re_signing", {"mode": "open_market"}
    if phase == "free_agency":
        done = (save.get("free_agency_state") or {}).get("status") == "completed"
        return "advance_free_agency", {"mode": "end" if done else "day", "follow_advice": True}
    if phase == "training_camp":
        if current >= f"{end_year}-09-01":
            return "advance_save", {"next_event": True}
        return "advance_save", {"to_date": f"{current[:4]}-10-01"}
    target = _plus(current, 31)
    start = season_start_year_from_date(current)
    deadline = trade_deadline_date(start)
    payload: dict[str, Any] = {}
    if current == deadline:
        payload["trade_deadline_confirmed"] = current
    boundaries = [d for d in (deadline, f"{start + 1}-04-13") if d > current]
    payload["to_date"] = min([target, *boundaries])
    return "advance_save", payload


def skip_ahead(root: Any, canonical: dict[str, Any], save_path: Any, dispatch: Any, seed: int) -> dict[str, Any]:
    """Between jobs, 'skip ahead': play the league on until a team calls (or SKIP_MAX_DAYS pass). ``dispatch`` is
    app_actions.dispatch_save_action (each step is an ordinary sim action)."""
    from .save import ensure_league_save_defaults, load_save
    steps, started = 0, None
    while steps < SKIP_MAX_STEPS:
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        state = out_of_work(save)
        if not state:
            return {"status": "hired", "steps": steps}
        started = started or _today(save)
        if _live_offers(save):
            return {"status": "offer", "steps": steps, "current_date": _today(save)}
        if _days(started, _today(save)) >= SKIP_MAX_DAYS:
            return {"status": "limit", "steps": steps, "current_date": _today(save)}
        action, payload = skip_step(save)
        before = (_today(save), (save.get("state") or {}).get("phase"))
        dispatch(action, {**payload, "seed": seed}, root, canonical, save_path)
        after_save = load_save(save_path)
        if (_today(after_save), (after_save.get("state") or {}).get("phase")) == before and action == "advance_save":
            return {"status": "stuck", "steps": steps, "action": action, "current_date": before[0]}
        steps += 1
        from .simulation_progress import simulation_stop_requested
        if simulation_stop_requested():
            return {"status": "stopped", "steps": steps, "current_date": _today(after_save)}
    return {"status": "limit", "steps": steps}
