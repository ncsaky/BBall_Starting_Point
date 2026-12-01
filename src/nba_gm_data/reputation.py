"""Reputation for every general manager, the user included (OWNER-JOB-REPUTATION, build step 3).

One number, 0 to 100 with 50 the league middle, built the same way for everyone (design section 4):

- a starting point: real general managers from the sourced judgement of their front office (savvy), assistants a
  little below the middle, the user "unproven" near the middle;
- wins against expectations across the career (the main part), shrunk toward nothing while the record is short;
- playoff series won and titles;
- how the last job ended: fired after seasons well short costs some standing.

It decides how attractive a candidate is when a job opens (general_managers.fill_job), and later how soon and how good
the user's offers are and how fast the owner's meter falls. Executive of the Year is chosen each summer.
"""
from __future__ import annotations

import statistics
from typing import Any

START_REAL_SHARE = 0.6        # how much of a real office's savvy (above or below 50) its general manager starts with
START_ASSISTANT = 44.0
START_ASSISTANT_SAVVY_SHARE = 0.3
START_USER = 47.0
POINTS_PER_WIN = 1.6          # per win per 82 above expectation, career average (full weight after a few seasons)
RECORD_SHRINK = 2.0           # seasons of prior: the average counts n / (n + 2)
SERIES_POINTS = 1.2
TITLE_POINTS = 6.0
FIRED_POINTS = -3.0
FLOOR, CEILING = 5.0, 95.0


def _start(person: dict[str, Any]) -> float:
    traits = person.get("traits") or {}
    savvy = float(traits.get("savvy") or 50.0)
    if person.get("origin") == "user":
        return START_USER
    if person.get("origin") == "assistant":
        return START_ASSISTANT + START_ASSISTANT_SAVVY_SHARE * (savvy - 50.0)
    # A real general manager: his office's judgement is the public reputation the research found.
    return 50.0 + START_REAL_SHARE * (savvy - 50.0) + min(6.0, 0.4 * float(person.get("seasons_before_save") or 0))


def person_reputation(person: dict[str, Any]) -> float:
    record = person.get("record") or []
    gaps = [float(r["gap"]) for r in record if r.get("gap") is not None]
    score = _start(person)
    if gaps:
        score += POINTS_PER_WIN * statistics.fmean(gaps) * len(gaps) / (len(gaps) + RECORD_SHRINK)
    score += SERIES_POINTS * sum(int(r.get("series_wins") or 0) for r in record)
    score += TITLE_POINTS * len(person.get("titles") or [])
    jobs = [j for j in person.get("jobs") or [] if j.get("to") is not None]
    if jobs and jobs[-1].get("how") == "fired":
        score += FIRED_POINTS
    return round(max(FLOOR, min(CEILING, score)), 1)


def reputation_words(score: float) -> str:
    if score >= 75:
        return "one of the most respected executives in the league"
    if score >= 62:
        return "well regarded"
    if score >= 52:
        return "solid"
    if score >= 44:
        return "unproven" if score < 50 else "middling"
    if score >= 35:
        return "under a cloud"
    return "damaged"


def executive_of_the_year(save: dict[str, Any], season_label: str) -> dict[str, Any] | None:
    """The general manager whose team did most against what its roster was expected to do, with a lift for a deep
    playoff run, and a change from the season before. Recorded once per season."""
    from .general_managers import store
    value = store(save)
    if value is None:
        return None
    done = {row.get("season") for row in value.get("executive_of_the_year") or []}
    if season_label in done:
        return None
    best, best_score = None, None
    for person in value["people"].values():
        rows = [r for r in person.get("record") or [] if r.get("season") == season_label]
        if not rows:
            continue
        row = rows[-1]
        prior = [r for r in person.get("record") or [] if r.get("team_id") == row["team_id"] and r.get("season") < season_label]
        improvement = (row["wins"] - prior[-1]["wins"]) if prior else 0
        score = float(row["gap"]) + 1.5 * int(row.get("series_wins") or 0) + 0.15 * improvement
        if best_score is None or score > best_score or (score == best_score and person["id"] < best["person_id"]):
            best_score = score
            best = {"season": season_label, "person_id": person["id"], "name": person["name"], "team_id": row["team_id"],
                    "wins": row["wins"], "losses": row["losses"], "expected": row["expected"],
                    "series_wins": row.get("series_wins", 0)}
    if best:
        value.setdefault("executive_of_the_year", []).append(best)
        person = value["people"].get(best["person_id"])
        if person is not None:
            person.setdefault("awards", []).append({"season": season_label, "award": "executive_of_the_year"})
    return best
