"""Your scouting lead makes a call (PASS86): each year, two prospects they believe in more than the league does.

One from the league's 11th to 30th, one from its 31st to 50th. A better lead leans harder on true upside, so is right
more often ("right": among the best two of those ten ranks by true potential; chance is one in five). The call is a fixed
function of the lead, the class and the career seed, so reopening, undoing or hiring them back cannot change it. It is
made on the first of a month, February to June, and only for the coming class. No hidden rating, lean or hit rate is
ever stored in the save or sent to the screen. Computer teams make no calls and nothing about their drafts changes.
"""
from __future__ import annotations

import math
import random
import statistics
from datetime import date
from typing import Any

from .draft_scouting import DEFAULT_WEIGHTS, TRAIT_WORDS, class_records, class_scouting, public_view, scout_grade
from .staff_lifecycle import staff_person_id

CALL_MONTHS = (2, 3, 4, 5, 6)                 # a call is dated the 1st of one of these, in the draft's year
POOLS = ((11, 30), (31, 50))                  # league ranks each of the two names comes from
BAND = 10                                     # "right" is measured against the ten ranks a prospect sits in
# How hard a lead leans on true upside, by skill (talent counts twice, risk once): a weak lead barely beats chance
# (about 1 in 4), an average one is right about 1 in 3, an excellent one about 1 in 2.
LEAN = ((48.0, 0.15), (58.0, 0.37), (68.0, 0.82))
STANDS_OUT = 0.8                              # how far above the rest a skill must be to be the reason


def skill(lead: dict[str, Any]) -> float:
    traits = lead.get("skill_traits") or {}
    return (2.0 * float(traits.get("talent_eval", 60.0)) + float(traits.get("risk_modeling", 60.0))) / 3.0


def lean(value: float) -> float:
    if value <= LEAN[0][0]:
        return LEAN[0][1]
    for (low, a), (high, b) in zip(LEAN, LEAN[1:]):
        if value <= high:
            return a + (b - a) * (value - low) / (high - low)
    return LEAN[-1][1]


def league_order(canonical: dict[str, Any], year: str) -> tuple[list[dict[str, Any]], dict[str, dict[str, float]], int]:
    """The class as the league saw it on February 1: its public numbers only, the same whoever your staff is."""
    prospects, traits, class_seed = class_records(canonical, year)

    def grade(prospect: dict[str, Any]) -> float:
        view = public_view(prospect, 4, class_seed)
        floor = view["current"] - max(0.0, float(prospect.get("current_ability") or 0) - float(prospect.get("floor") or 0))
        return scout_grade({"weights": DEFAULT_WEIGHTS}, view["current"], view["potential"], view["ceiling"], floor,
                           float(prospect.get("volatility") or 0.0), 0.0)
    order = sorted(prospects, key=lambda p: (-grade(p), int(p.get("rank") or 999), str(p["id"])))
    return order, traits, class_seed


def _spread(values: list[float]) -> tuple[float, float]:
    return statistics.fmean(values), statistics.pstdev(values) or 1.0


def picks(canonical: dict[str, Any], year: str, lead: dict[str, Any], seed: int) -> list[dict[str, Any]]:
    """This lead's names for this class: the prospect, the league's rank then, and one honest reason."""
    order, traits, class_seed = league_order(canonical, year)
    rng = random.Random(f"{seed}:{year}:{class_seed}:{staff_person_id(lead)}:scout_call")
    weight = lean(skill(lead))
    everyone = [p for p in order[POOLS[0][0] - 1:POOLS[-1][1]]]
    named = []
    for low, high in POOLS:
        options, chances = [], []
        for start in range(low - 1, high, BAND):
            band = order[start:min(start + BAND, high)]
            if not band:
                continue
            mean, sd = _spread([float(p.get("potential") or 0.0) for p in band])
            for place, prospect in enumerate(band, start=start + 1):
                options.append((place, prospect))
                chances.append(math.exp(weight * (float(prospect.get("potential") or 0.0) - mean) / sd))
        if not options:
            continue
        place, prospect = rng.choices(options, weights=chances)[0]
        named.append({"prospect_id": prospect["id"], "name": prospect.get("name"), "position": prospect.get("position"),
                      "league_rank": place, "reason": reason(prospect, everyone, traits)})
    return named


def reason(prospect: dict[str, Any], others: list[dict[str, Any]], traits: dict[str, dict[str, float]]) -> str:
    """The skill that most sets this prospect apart from those ranked around them, if one really does."""
    best, word = 0.0, ""
    for key, value in sorted((traits.get(prospect["id"]) or {}).items()):
        if key == "nba_readiness" or key not in TRAIT_WORDS:
            continue
        mean, sd = _spread([traits[p["id"]][key] for p in others if key in traits.get(p["id"], {})])
        if (value - mean) / sd > best:
            best, word = (value - mean) / sd, TRAIT_WORDS[key]
    if best >= STANDS_OUT:
        return f"Their {word} stands out."
    if float(prospect.get("age") or 20.0) <= 19.5:
        return "Young for this class, with room to grow."
    return "No one skill stands out. It is the whole package."


def coming_class(today: date) -> int:
    return today.year + 1 if today.month >= 7 else today.year


def due(lead: dict[str, Any], today: date) -> date | None:
    """The date this lead's call for the coming class is dated, once it has arrived: February 1, or for a lead hired
    later the next first of a month up to June."""
    year = coming_class(today)
    hired = str(lead.get("staff_hired_on") or "")[:10]
    for month in CALL_MONTHS:
        day = date(year, month, 1)
        if hired <= day.isoformat():
            return day if day <= today else None
    return None


def leads(save: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Each human team's scouting lead (an empty or interim seat makes no calls)."""
    from .save import human_controlled_team_ids
    from .staff import is_interim_staff

    teams = human_controlled_team_ids(save)
    return {slot["team_id"]: slot for slot in save.get("staff_slots", [])
            if slot.get("slot") == "scouting_lead" and slot.get("team_id") in teams and not is_interim_staff(slot)}


def waiting(save: dict[str, Any], today: str) -> list[tuple[str, dict[str, Any], date]]:
    """Calls that have come due and are not in the save yet. Cheap: looks at the calendar and the staff only."""
    try:
        now = date.fromisoformat(str(today)[:10])
    except ValueError:
        return []
    made = {(row["team_id"], row["draft_year"], row["lead_id"]) for row in save.get("scout_calls", [])}
    out = []
    for team_id, lead in sorted(leads(save).items()):
        day = due(lead, now)
        if day and (team_id, str(coming_class(now)), staff_person_id(lead)) not in made:
            out.append((team_id, lead, day))
    return out


def make_due(canonical: dict[str, Any], save: dict[str, Any], today: str) -> list[dict[str, Any]]:
    """Write down any call that has come due. ``canonical`` is the league as this save has it."""
    rows = []
    for team_id, lead, day in waiting(save, today):
        year = str(day.year)
        seed = int((save.get("meta") or {}).get("seed", 1))
        for named in picks(canonical, year, lead, seed):
            rows.append({"team_id": team_id, "draft_year": year, "made_on": day.isoformat(),
                         "lead_id": staff_person_id(lead), "lead_name": lead.get("name"), **named})
    if rows:
        save.setdefault("scout_calls", []).extend(rows)
    return rows


def next_call(lead: dict[str, Any], today: date) -> date:
    """When this lead makes their next call: this class's date, or next February once June has passed them by."""
    year = coming_class(today)
    return due(lead, date(year, 6, 30)) or date(year + 1, 2, 1)


def for_prospect(save: dict[str, Any], team_id: str, prospect_id: str) -> dict[str, Any] | None:
    """The latest call one of this team's leads made on this prospect, if any."""
    rows = [row for row in save.get("scout_calls", [])
            if row.get("team_id") == team_id and row.get("prospect_id") == prospect_id]
    return max(rows, key=lambda row: row["made_on"]) if rows else None


def news(save: dict[str, Any], team_id: str) -> list[dict[str, Any]]:
    """The coming class's calls as news, one item for each call day: the lead and the names."""
    try:
        year = str(coming_class(date.fromisoformat(str((save.get("state") or {}).get("current_date"))[:10])))
    except ValueError:
        return []
    items: dict[tuple[str, str], dict[str, Any]] = {}
    for row in save.get("scout_calls", []):
        if row.get("team_id") != team_id or row.get("draft_year") != year:
            continue
        item = items.setdefault((row["made_on"], row["lead_id"]), {
            "date": row["made_on"], "lead_id": row["lead_id"], "lead_name": row["lead_name"],
            "draft_year": year, "prospects": []})
        item["prospects"].append({"prospect_id": row["prospect_id"], "name": row["name"]})
    return [items[key] for key in sorted(items)]


def card(active: dict[str, Any], save: dict[str, Any], team_id: str, lead: dict[str, Any],
         save_path: Any = None) -> dict[str, Any] | None:
    """The "Calls" table on a scouting lead's card: what this person called for this team, newest first, at most six,
    and what became of each name. No verdict. None when there is nothing to say (someone who never worked here)."""
    from .career_stats import player_career_seasons, season_summary

    person = staff_person_id(lead)
    rows = [row for row in record(active, save, team_id) if row.get("lead_id") == person][:6]
    if not rows:
        current = leads(save).get(team_id)
        if not current or staff_person_id(current) != person:
            return None
        try:
            today = date.fromisoformat(str((save.get("state") or {}).get("current_date"))[:10])
        except ValueError:
            return None
        day = next_call(current, today)
        return {"rows": [], "first_call": f"{day:%B} {day.day}"}
    players = {p["id"]: p for p in [*(active.get("retired_players") or []), *active.get("players", [])]}
    label = str((save.get("meta") or {}).get("season") or "")
    for row in rows:
        player = players.get((row.get("now") or {}).get("player_id"))
        if not player:
            continue
        current = season_summary((save.get("player_season_stats") or {}).get(player["id"], {}), label)
        played = [season for season in player_career_seasons(player, save, current, save_path) if season.get("games")]
        # A handful of games is not a season to judge by, unless that is all there is.
        regular = [season for season in played if season["games"] >= 20] or played
        if regular:
            best = max(regular, key=lambda season: season["ppg"])
            row["best"] = {key: best[key] for key in ("season", "games", "ppg", "rpg", "apg")}
    return {"rows": rows, "first_call": None}


def record(active: dict[str, Any], save: dict[str, Any], team_id: str) -> list[dict[str, Any]]:
    """Every call this team's leads have made, newest first, with what the league thinks now and, once drafted, where
    the prospect went and what they are today. Only what any screen already shows about them."""
    from .save import player_display_attribute_summary

    # A draft is over once it has produced rookies; a name from that class with no rookie row went undrafted.
    held = {str(row.get("draft_year")) for row in save.get("incoming_rookies", [])}
    departed = {p["id"]: p for p in active.get("retired_players") or []}
    drafted = {row.get("prospect_id"): row for row in save.get("incoming_rookies", [])}
    players = {p["id"]: p for p in active.get("players", [])}
    today = str((save.get("state") or {}).get("current_date") or "")
    boards: dict[str, dict[str, Any]] = {}
    out = []
    for row in save.get("scout_calls", []):
        if row.get("team_id") != team_id:
            continue
        item = dict(row)
        rookie = drafted.get(row["prospect_id"])
        if rookie:
            item["drafted"] = {"pick": rookie.get("overall_pick"), "team": rookie.get("team_abbrev")}
            player = players.get(rookie.get("player_id"))
            if player:
                item["now"] = {"overall": player_display_attribute_summary(active, player["id"]).get("overall"),
                               "age": player.get("age"), "team_id": player.get("team_id"), "player_id": player["id"]}
            elif rookie.get("player_id") in departed:
                item["now"] = {"out": True, "player_id": rookie.get("player_id")}
        elif row["draft_year"] in held:
            item["undrafted"] = True
        elif row["draft_year"] == str(coming_class(date.fromisoformat(today[:10]))):
            year = row["draft_year"]
            if year not in boards:
                boards[year] = class_scouting(active, year)["consensus"]
            item["league_now"] = (boards[year].get(row["prospect_id"]) or {}).get("rank")
        out.append(item)
    return sorted(out, key=lambda item: (item["made_on"], -item["league_rank"]), reverse=True)
