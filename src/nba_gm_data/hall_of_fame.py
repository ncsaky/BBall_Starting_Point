"""Send-offs for retiring greats and the Hall of Fame (HALL-OF-FAME, 2026-12-01; board "Next up" item 4).

When a player leaves the league (he retires, or an unsigned veteran's career quietly ends), his whole career is summed
up once and kept in the save (``save["hall_of_fame"]["retirees"]``): his real seasons before the save began, every
season the save played, his awards (real ones up to 2025-26 from ``data/research/nba_awards_2004_2026.json``, the
save's own after that) and his titles. A real career earns a send-off: a farewell card and a news item. Each summer
the Hall of Fame inducts a class from the retirees who have waited long enough. Selection reads only those stored
careers; nothing here changes a game result, a rating or a roster.

The career value
    One number per season for what his box-score line was worth: scoring efficiency, points, rebounds, assists,
    steals and blocks, turnovers and minutes, weighted so that a career adds up to roughly real career win shares
    (fitted on 62 active players' real careers against Basketball-Reference's career win shares, December 2026:
    LeBron James 246 here against 278 real, Stephen Curry 160 against 149, Rudy Gobert 120 against 127; typical
    error 9). Seasons below zero count as zero, so a long tail does not erase a great career.

The Hall of Fame score (95 = a sure thing on the first ballot; 57 = can get in)
    0.30 x career value  +  0.45 x his best five seasons' value  +  awards  +  titles.
    Awards: MVP 10, Finals MVP 5, Defensive Player 4, All-NBA First Team 6, Second 4.5, Third 3, All-Defensive
    First 2, Second 1.25, Rookie, Sixth Man 1, Most Improved 0.5. Each title 4.
    Checked on today's players as if they retired now (real careers and awards to 2025-26): 12 at 95 or more
    (LeBron James 302, Kevin Durant 175, ... Russell Westbrook 100), Damian Lillard 90, Joel Embiid 85, Draymond Green
    84, Jimmy Butler 77, Paul George 72, DeMar DeRozan 63, Klay Thompson 58, Kyle Lowry 57, Kevin Love 55, Mike
    Conley 47, Nikola Vučević 49: 28 at 57 or more, about the number of today's players expected to get in.
    Box-score value alone over-rates rebounding centres without recognition, so awards and titles carry the most.
    Aimed at the real Hall: Basketball-Reference's list shows about three NBA players inducted a year since 2006
    (2 to 7), modern ones with 1,000-1,500 games and 100-200 career win shares, the borderline near 100
    (Allen Iverson 99, Tracy McGrady 97, Chris Bosh 106).

The waiting period
    Three full seasons retired (the real rule is four, cut from five in 2015). A save is usually played for about ten
    seasons; with four, a star who retires in the save's first summer would only be eligible in its fifth, and most
    saves would see two or three classes. Three still makes him wait.

The yearly class
    Every eligible retiree at or above the sure-thing line goes in on his first ballot. Then the best of the rest at
    or above the bar fill the class up to three, so borderline careers can wait a few summers, as real ones do. A class
    can be empty.
"""

from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path
from typing import Any

KEY = "hall_of_fame"
WAIT_SEASONS = 3          # full seasons retired before he can be inducted (real rule: four)
LOCK_SCORE = 95.0         # inducted on his first ballot
BAR_SCORE = 57.0          # can be inducted when a class has room
CLASS_TARGET = 3          # a class is filled up to this many with candidates above the bar
SEND_OFF_SCORE = 45.0     # a career this good gets a farewell (about 38 of today's players; also any franchise icon)
STORE_SCORE = 20.0        # careers below this are not kept (too small for the Hall or a send-off)

# A season's value, fitted to real career win shares (see the module notes): weights per point, rebound, ...
VALUE_WEIGHTS = {
    "efficiency": 0.0192,   # per point above 1.12 points a shooting attempt (field goal attempts + 0.44 x free throw attempts)
    "points": 0.0023,
    "rebounds": 0.0044,
    "assists": 0.0104,
    "stocks": 0.0136,       # steals + blocks
    "turnovers": -0.0197,
    "minutes": -0.0086,     # per 36 minutes played: the bar a bench player clears
}
POINTS_PER_ATTEMPT = 1.12
CAREER_SHARE = 0.30
PEAK_SHARE = 0.45
PEAK_SEASONS = 5
AWARD_POINTS = {
    "MVP": 10.0, "FMVP": 5.0, "DPOY": 4.0,
    "ALL_NBA_1": 6.0, "ALL_NBA_2": 4.5, "ALL_NBA_3": 3.0,
    "ALL_DEF_1": 2.0, "ALL_DEF_2": 1.25,
    "ROY": 1.0, "ROTY": 1.0, "SMOY": 1.0, "MIP": 0.5,
}
TITLE_POINTS = 4.0
# Awards shown on a card, biggest first, with the words used for them.
AWARD_WORDS = (
    ("MVP", "MVP", "MVPs"),
    ("FMVP", "Finals MVP", "Finals MVPs"),
    ("DPOY", "Defensive Player of the Year", "Defensive Player awards"),
    ("ALL_NBA", "All-NBA team", "All-NBA teams"),
    ("ALL_DEF", "All-Defensive team", "All-Defensive teams"),
    ("ROY", "Rookie of the Year", "Rookie of the Year"),
    ("SMOY", "Sixth Man of the Year", "Sixth Man awards"),
    ("MIP", "Most Improved Player", "Most Improved awards"),
)
STAT_KEYS = ("games", "minutes", "points", "rebounds", "assists", "steals", "blocks", "turnovers", "fga", "fgm", "fta", "ftm", "fg3m")


# ------------------------------------------------------------------------------------------------- small helpers


def _number(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _start(label: Any) -> int | None:
    head = str(label or "").split("-")[0]
    return int(head) if head.isdigit() else None


def _end(label: Any) -> int | None:
    start = _start(label)
    return start + 1 if start is not None else None


def _label(start: int) -> str:
    return f"{start}-{str(start + 1)[-2:]}"


def name_key(name: Any) -> str:
    """A name for matching across sources: no accents, punctuation or suffixes ("Jaren Jackson Jr." -> "jaren jackson")."""
    text = unicodedata.normalize("NFKD", str(name or "")).encode("ascii", "ignore").decode("ascii").lower()
    text = re.sub(r"[^a-z ]+", " ", text)
    return " ".join(part for part in text.split() if part not in {"jr", "sr", "ii", "iii", "iv"})


def award_code(award: dict[str, Any]) -> str:
    code = str(award.get("award") or award.get("code") or "").strip().upper()
    return "ROY" if code == "ROTY" else code


def award_family(code: str) -> str:
    for family in ("ALL_NBA", "ALL_DEF", "ALL_ROOKIE"):
        if code.startswith(family):
            return family
    return code


def season_value(totals: dict[str, Any]) -> float:
    """What one season's box-score line was worth, in roughly real win shares (can be below zero)."""
    if not totals or _number(totals.get("games")) <= 0:
        return 0.0
    attempts = _number(totals.get("fga")) + 0.44 * _number(totals.get("fta"))
    points = _number(totals.get("points"))
    w = VALUE_WEIGHTS
    return (
        w["efficiency"] * (points - POINTS_PER_ATTEMPT * attempts)
        + w["points"] * points
        + w["rebounds"] * _number(totals.get("rebounds"))
        + w["assists"] * _number(totals.get("assists"))
        + w["stocks"] * (_number(totals.get("steals")) + _number(totals.get("blocks")))
        + w["turnovers"] * _number(totals.get("turnovers"))
        + w["minutes"] * _number(totals.get("minutes")) / 36.0
    )


# --------------------------------------------------------------------------------------------- the real awards


def _resource_root() -> Path:
    from .resource_paths import game_resource_root
    return game_resource_root()


@lru_cache(maxsize=2)
def _real_awards_table(path: str, modified: int) -> dict[str, dict[str, list[str]]]:
    rows = json.loads(Path(path).read_text(encoding="utf-8")).get("players") or {}
    return {name_key(row.get("name")): dict(row.get("awards") or {}) for row in rows.values()}


def real_awards(player: dict[str, Any]) -> dict[str, list[str]]:
    """His real awards from 2003-04 to 2025-26 ({code: [season labels]}), matched by name."""
    path = _resource_root() / "data/research/nba_awards_2004_2026.json"
    if not path.exists():
        return {}
    table = _real_awards_table(str(path), path.stat().st_mtime_ns)
    return {code: list(seasons) for code, seasons in (table.get(name_key(player.get("name"))) or {}).items()}


# -------------------------------------------------------------------------------------------------- one career


def first_save_season(save: dict[str, Any]) -> int:
    starts = [_start(row.get("season")) for row in save.get("season_history") or []]
    starts.append(_start((save.get("meta") or {}).get("season")))
    starts = [start for start in starts if start is not None]
    return min(starts) if starts else 2026


def save_seasons(save: dict[str, Any], save_path: str | Path | None = None) -> list[tuple[str, dict[str, Any]]]:
    """(season label, {player_id: season totals}) for every season the save has played, oldest first: archived
    seasons put back when the save's folder is known, and the live season when it is not yet in the history."""
    from .season_archive import full_season_history
    out: list[tuple[str, dict[str, Any]]] = []
    seen: set[str] = set()
    for entry in full_season_history(save_path, save):
        label = str(entry.get("season") or "")
        if label and label not in seen:
            seen.add(label)
            out.append((label, entry.get("player_season_stats") or {}))
    label = str((save.get("meta") or {}).get("season") or "")
    if label and label not in seen and save.get("player_season_stats"):
        out.append((label, save.get("player_season_stats") or {}))
    return sorted(out, key=lambda item: _start(item[0]) or 0)


def _real_seasons(player: dict[str, Any], before: int) -> list[dict[str, Any]]:
    from .career_stats import career_record
    from .research import ESPN_TEAM_ID_TO_ABBREV
    rows = []
    for row in (career_record(player) or {}).get("seasons") or []:
        start = _start(row.get("season"))
        if start is None or start >= before or _number(row.get("games")) <= 0:
            continue
        teams = [ESPN_TEAM_ID_TO_ABBREV.get(str(team), "") for team in row.get("team_ids") or []]
        rows.append({"season": str(row["season"]), "teams": [team for team in teams if team],
                     **{key: _number(row.get(key)) for key in STAT_KEYS}})
    return rows


def _titles(save: dict[str, Any], player: dict[str, Any], before: int) -> list[str]:
    """Seasons he won the title: real ones (his playoff team, else his last team, in the year that team won) and the
    save's (his team at the end of a season the save played, from the franchise ledger)."""
    from .franchise_ties import LEDGER_KEY, _career_seasons, _real_playoffs, real_champions
    won: set[str] = set()
    playoffs, first_covered = _real_playoffs(player)
    career = {row["season"]: row for row in _career_seasons(player)}
    for season, champion in real_champions().items():
        if (_start(season) or 0) >= before:
            continue
        if playoffs is not None and season >= first_covered:
            if playoffs.get(season) == champion:
                won.add(season)
        elif (career.get(season) or {}).get("teams") and career[season]["teams"][-1] == champion:
            won.add(season)
    for season, entry in (save.get(LEDGER_KEY) or {}).items():
        if entry.get("champion") and (entry.get("teams") or {}).get(player.get("id")) == entry["champion"]:
            won.add(season)
    return sorted(won)


def _save_awards(save: dict[str, Any], player_id: str) -> dict[str, list[str]]:
    found: set[tuple[str, str]] = set()
    rows = [row for row in save.get("league_awards") or [] if isinstance(row, dict)]
    for entry in save.get("season_history") or []:
        rows.extend(row for row in entry.get("awards") or [] if isinstance(row, dict))
        finals = entry.get("finals_mvp")
        if isinstance(finals, dict) and finals.get("player_id"):
            rows.append({**finals, "award": "FMVP", "season": entry.get("season")})
    finals = save.get("finals_mvp")
    if isinstance(finals, dict) and finals.get("player_id"):
        rows.append({**finals, "award": "FMVP", "season": finals.get("season") or (save.get("meta") or {}).get("season")})
    for row in rows:
        if str(row.get("player_id") or "") == player_id and row.get("season") and award_code(row):
            found.add((award_code(row), str(row["season"])))
    out: dict[str, list[str]] = {}
    for code, season in sorted(found):
        out.setdefault(code, []).append(season)
    return out


def career_summary(
    player: dict[str, Any],
    save: dict[str, Any],
    save_path: str | Path | None = None,
    *,
    seasons: list[tuple[str, dict[str, Any]]] | None = None,
) -> dict[str, Any]:
    """His whole career in one small record: seasons, teams, totals, best season, awards, titles, value and score."""
    player_id = str(player.get("id") or "")
    before = first_save_season(save)
    rows = _real_seasons(player, before)
    for label, table in (seasons if seasons is not None else save_seasons(save, save_path)):
        totals = table.get(player_id)
        if not isinstance(totals, dict) or _number(totals.get("games")) <= 0:
            continue
        teams = [str(team) for team in totals.get("team_abbrevs") or [] if team] or ([str(totals["team_abbrev"])] if totals.get("team_abbrev") else [])
        rows.append({"season": label, "teams": teams, **{key: _number(totals.get(key)) for key in STAT_KEYS}})
    rows.sort(key=lambda row: _start(row["season"]) or 0)
    for row in rows:
        row["value"] = season_value(row)

    totals = {key: sum(row[key] for row in rows) for key in STAT_KEYS}
    games = int(totals["games"])
    per_game = {short: round(totals[key] / games, 1) if games else 0.0
                for short, key in (("ppg", "points"), ("rpg", "rebounds"), ("apg", "assists"))}

    team_rows: list[dict[str, Any]] = []
    for row in rows:
        for team in dict.fromkeys(row["teams"]):
            current = next((item for item in team_rows if item["abbrev"] == team), None)
            if current is None:
                team_rows.append({"abbrev": team, "seasons": 1, "first": row["season"], "last": row["season"]})
            else:
                current["seasons"] += 1
                current["last"] = row["season"]

    awards = real_awards(player) if before > 2025 else {}
    awards = {code: [season for season in seasons_ if (_start(season) or 0) < before] for code, seasons_ in awards.items()}
    for code, seasons_ in _save_awards(save, player_id).items():
        awards[code] = sorted(set(awards.get(code, [])) | set(seasons_))
    awards = {code: seasons_ for code, seasons_ in awards.items() if seasons_}
    titles = _titles(save, player, before)

    best = max(rows, key=lambda row: row["value"], default=None)
    best_line = None
    if best:
        g = max(1.0, best["games"])
        best_line = {
            "season": best["season"], "team": (best["teams"] or [""])[-1], "games": int(best["games"]),
            "ppg": round(best["points"] / g, 1), "rpg": round(best["rebounds"] / g, 1), "apg": round(best["assists"] / g, 1),
            "awards": sorted(code for code, seasons_ in awards.items() if best["season"] in seasons_),
        }

    summary = {
        "player_id": player_id,
        "name": str(player.get("name") or player_id),
        "position": player.get("position"),
        "headshot_url": player.get("headshot_url"),
        "age": round(_number(player.get("display_age", player.get("age"))), 1) or None,
        "first": rows[0]["season"] if rows else None,
        "last": rows[-1]["season"] if rows else None,
        "seasons": len(rows),
        "games": games,
        "totals": {key: int(round(totals[key])) for key in ("points", "rebounds", "assists", "steals", "blocks")},
        "per_game": per_game,
        "teams": team_rows,
        "best": best_line,
        "awards": awards,
        "titles": titles,
        "value": round(sum(max(0.0, row["value"]) for row in rows), 1),
        "peak": round(sum(sorted((max(0.0, row["value"]) for row in rows), reverse=True)[:PEAK_SEASONS]), 1),
        "season_values": [[row["season"], round(row["value"], 1)] for row in rows],
    }
    summary.update(hall_score(summary))
    return summary


def hall_score(summary: dict[str, Any]) -> dict[str, Any]:
    """The Hall of Fame score and its parts (career, peak, awards, titles)."""
    career = CAREER_SHARE * _number(summary.get("value"))
    peak = PEAK_SHARE * _number(summary.get("peak"))
    awards = sum(AWARD_POINTS.get("ROY" if code == "ROTY" else code, 0.0) * len(seasons)
                 for code, seasons in (summary.get("awards") or {}).items())
    titles = TITLE_POINTS * len(summary.get("titles") or [])
    parts = {"career": round(career, 1), "peak": round(peak, 1), "awards": round(awards, 1), "titles": round(titles, 1)}
    return {"score": round(sum(parts.values()), 1), "parts": parts}


def award_counts(awards: dict[str, list[str]]) -> list[dict[str, Any]]:
    """Awards grouped for a card, biggest first: [{"code", "count", "label"}] (All-NBA counts every team)."""
    families: dict[str, int] = {}
    for code, seasons in (awards or {}).items():
        family = award_family("ROY" if code == "ROTY" else code)
        families[family] = families.get(family, 0) + len(seasons)
    out = []
    for code, one, many in AWARD_WORDS:
        count = families.get(code, 0)
        if count:
            out.append({"code": code, "count": count, "label": one if count == 1 else many})
    return out


# ------------------------------------------------------------------------------------------- the save's record


def state(save: dict[str, Any]) -> dict[str, Any]:
    book = save.setdefault(KEY, {})
    book.setdefault("retirees", {})
    book.setdefault("classes", {})
    return book


def _icon_team(save: dict[str, Any], player: dict[str, Any], summary: dict[str, Any]) -> str | None:
    """The team he was an icon of (a long run as its star, or a decade there), if any."""
    from .franchise_ties import franchise_tie
    best = None
    for team in sorted(summary.get("teams") or [], key=lambda row: -row["seasons"]):
        try:
            tie = franchise_tie(save, player, f"team_{team['abbrev'].lower()}")
        except Exception:   # noqa: BLE001 - a missing ledger or team never blocks a retirement
            continue
        if tie.get("icon"):
            best = team["abbrev"]
            break
    return best


def send_off_line(summary: dict[str, Any]) -> str:
    """The news headline: who, how long, and the biggest things he won."""
    bits = []
    titles = len(summary.get("titles") or [])
    if titles:
        bits.append(f"{titles} title{'s' if titles > 1 else ''}")
    for row in award_counts(summary.get("awards") or {})[:2]:
        # A one-off trophy reads as its name ("MVP"); a team selection always has its count ("1 All-NBA team").
        single = row["count"] == 1 and row["code"] not in {"ALL_NBA", "ALL_DEF"}
        bits.append(row["label"] if single else f"{row['count']} {row['label']}")
    seasons = int(summary.get("seasons") or 0)
    head = f"{summary['name']} retires after {seasons} season{'s' if seasons != 1 else ''}"
    return f"{head}: {', '.join(bits)}." if bits else f"{head}."


def record_departures(
    save: dict[str, Any],
    players: dict[str, dict[str, Any]],
    player_ids: list[str],
    current_season: str,
    save_path: str | Path | None = None,
    *,
    retired: bool = True,
    date_value: str | None = None,
) -> list[dict[str, Any]]:
    """Sum up the careers of players leaving the league this summer and keep the ones worth remembering. Players who
    retire with a real career get a send-off (a news item; the card reads the stored summary). Calling it again for
    the same players changes nothing."""
    book = state(save)
    todo = [pid for pid in player_ids if pid and pid not in book["retirees"] and pid in players]
    if not todo:
        return []
    seasons = save_seasons(save, save_path)
    from .save import add_news
    kept = []
    for player_id in todo:
        player = players[player_id]
        summary = career_summary(player, save, seasons=seasons)
        if summary["score"] < STORE_SCORE or not summary["seasons"]:
            continue
        summary["icon"] = _icon_team(save, player, summary)
        summary["retired_after"] = summary["last"]
        summary["left"] = current_season
        summary["how"] = "retired" if retired else "left"
        summary["send_off"] = bool(summary["score"] >= SEND_OFF_SCORE or summary["icon"])
        book["retirees"][player_id] = summary
        kept.append(summary)
        if summary["send_off"]:
            add_news(save, "send_off", send_off_line(summary), date_value=date_value)
    return kept


def eligible(summary: dict[str, Any], class_year: int) -> bool:
    last_end = _end(summary.get("last"))
    return last_end is not None and class_year - last_end >= WAIT_SEASONS


def choose_class(save: dict[str, Any], class_year: int) -> list[dict[str, Any]]:
    """Who goes in this summer (does not record anything): locks on their first ballot, then the best of the rest
    above the bar up to the class target."""
    book = state(save)
    inducted = {pid for ids in book["classes"].values() for pid in ids}
    pool = sorted(
        (row for pid, row in book["retirees"].items() if pid not in inducted and eligible(row, class_year)),
        key=lambda row: (-_number(row.get("score")), row.get("name") or ""),
    )
    chosen = [row for row in pool if _number(row.get("score")) >= LOCK_SCORE]
    for row in pool:
        if len(chosen) >= CLASS_TARGET:
            break
        if row not in chosen and _number(row.get("score")) >= BAR_SCORE:
            chosen.append(row)
    return chosen


def induct_class(save: dict[str, Any], class_year: int, *, date_value: str | None = None) -> list[dict[str, Any]]:
    """Announce this summer's class (once a summer; an empty class is remembered too)."""
    book = state(save)
    key = str(class_year)
    if key in book["classes"]:
        return [book["retirees"][pid] for pid in book["classes"][key] if pid in book["retirees"]]
    chosen = choose_class(save, class_year)
    book["classes"][key] = [row["player_id"] for row in chosen]
    for row in chosen:
        first_year = (_end(row.get("last")) or class_year) + WAIT_SEASONS
        row["inducted"] = class_year
        row["ballot"] = class_year - first_year + 1
    if chosen:
        from .save import add_news
        names = [row["name"] for row in chosen]
        listed = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
        add_news(save, "hall_of_fame", f"Hall of Fame class of {class_year}: {listed}.", date_value=date_value)
    return chosen


def summer(
    save: dict[str, Any],
    players: dict[str, dict[str, Any]],
    retired_ids: list[str],
    current_season: str,
    save_path: str | Path | None = None,
    *,
    date_value: str | None = None,
) -> dict[str, Any]:
    """The offseason's work, in order: this summer's retirements are remembered, then the class is inducted."""
    kept = record_departures(save, players, retired_ids, current_season, save_path, date_value=date_value)
    year = _end(current_season)
    inducted = induct_class(save, year, date_value=date_value) if year else []
    return {"remembered": len(kept), "send_offs": sum(1 for row in kept if row.get("send_off")), "inducted": len(inducted)}


# ------------------------------------------------------------------------------------------------- the views


def _card(row: dict[str, Any]) -> dict[str, Any]:
    keep = ("player_id", "name", "position", "headshot_url", "age", "first", "last", "seasons", "games", "totals", "per_game", "teams",
            "best", "titles", "score", "icon", "inducted", "ballot", "how", "left", "retired_after", "season_values")
    return {**{key: row.get(key) for key in keep}, "awards": award_counts(row.get("awards") or {}),
            "all_nba": sum(len(seasons) for code, seasons in (row.get("awards") or {}).items() if code.startswith("ALL_NBA"))}


def hall_view(save: dict[str, Any]) -> dict[str, Any]:
    """The Hall of Fame (classes, newest first), send-offs (newest first) and the next candidates."""
    book = save.get(KEY) or {}
    retirees = book.get("retirees") or {}
    classes = []
    for year, ids in sorted((book.get("classes") or {}).items(), key=lambda item: -int(item[0])):
        classes.append({"year": int(year), "members": [_card(retirees[pid]) for pid in ids if pid in retirees]})
    send_offs = sorted((_card(row) for row in retirees.values() if row.get("send_off")),
                       key=lambda row: (-(_start(row.get("left")) or 0), -_number(row.get("score"))))
    meta = save.get("meta") or {}
    next_year = (_end(meta.get("season")) or 0) + (1 if (book.get("classes") or {}).get(str(_end(meta.get("season")))) is not None else 0)
    inducted = {pid for ids in (book.get("classes") or {}).values() for pid in ids}
    waiting = sorted(
        (_card(row) | {"eligible": (_end(row.get("last")) or 0) + WAIT_SEASONS}
         for pid, row in retirees.items() if pid not in inducted and _number(row.get("score")) >= BAR_SCORE),
        key=lambda row: (row["eligible"], -_number(row.get("score"))),
    )
    return {
        "classes": [row for row in classes if row["members"]],
        "members": sum(len(row["members"]) for row in classes),
        "send_offs": send_offs,
        "waiting": waiting,
        "next_class_year": next_year,
        "rules": {"wait_seasons": WAIT_SEASONS, "lock": LOCK_SCORE, "bar": BAR_SCORE, "class_target": CLASS_TARGET},
    }


def season_send_offs(save: dict[str, Any], season: str) -> list[dict[str, Any]]:
    """The send-offs of the summer after ``season`` (the offseason page and the season-end slides show these)."""
    rows = [row for row in (save.get(KEY) or {}).get("retirees", {}).values() if row.get("send_off") and row.get("left") == season]
    return [_card(row) for row in sorted(rows, key=lambda row: -_number(row.get("score")))]


def season_class(save: dict[str, Any], season: str) -> list[dict[str, Any]]:
    year = _end(season)
    book = save.get(KEY) or {}
    ids = (book.get("classes") or {}).get(str(year)) or []
    return [_card(book["retirees"][pid]) for pid in ids if pid in (book.get("retirees") or {})]


# ------------------------------------------------------------------------------------------ the arena's banners


def titles_won_in_save(save: dict[str, Any], team_id: str | None) -> list[str]:
    """The years (season end, "2029") a team won the title in this save, oldest first: every finished season the
    franchise ledger keeps, the season history's champions, and the live season once its Finals are over. The arena
    background hangs these beside the franchise's real banners (gui/arena-banners.js)."""
    from .franchise_ties import LEDGER_KEY
    abbrev = str(team_id or "").replace("team_", "").upper()
    if not abbrev:
        return []
    won: set[str] = set()
    for season, entry in (save.get(LEDGER_KEY) or {}).items():
        if str(entry.get("champion") or "").upper() == abbrev and _end(season):
            won.add(str(_end(season)))
    for entry in save.get("season_history") or []:
        if str((entry.get("playoff_state") or {}).get("champion_team_id") or "") == team_id and _end(entry.get("season")):
            won.add(str(_end(entry.get("season"))))
    playoffs = save.get("playoff_state") or {}
    season = (save.get("meta") or {}).get("season")
    if playoffs.get("status") == "completed" and str(playoffs.get("champion_team_id") or "") == team_id and _end(season):
        won.add(str(_end(season)))
    return sorted(won)



# ------------------------------------------------------------------------------------------- the trophy case

# The player card's trophy case (UI note 11): one ribbon per award or title, biggest first. All-Rookie teams and the
# coach's award are left out (the case is for a player's honours as a pro).
TROPHY_ORDER = ("TITLE", "MVP", "FMVP", "DPOY", "ROY", "SMOY", "MIP", "ALL_NBA_1", "ALL_NBA_2", "ALL_NBA_3",
                "ALL_DEF_1", "ALL_DEF_2")
TROPHY_LABELS = {
    "TITLE": "NBA champion", "MVP": "Most Valuable Player", "FMVP": "Finals MVP", "DPOY": "Defensive Player of the Year",
    "ROY": "Rookie of the Year", "SMOY": "Sixth Man of the Year", "MIP": "Most Improved Player",
    "ALL_NBA_1": "All-NBA First Team", "ALL_NBA_2": "All-NBA Second Team", "ALL_NBA_3": "All-NBA Third Team",
    "ALL_DEF_1": "All-Defensive First Team", "ALL_DEF_2": "All-Defensive Second Team",
}


def trophy_case(save: dict[str, Any], player: dict[str, Any]) -> list[dict[str, str]]:
    """[{"code", "label", "season"}] for every title and award he has won: his real ones before the save began
    (awards 2003-04 to 2025-26, titles by his team) and the save's own, biggest honour first, then oldest first."""
    before = first_save_season(save)
    found: set[tuple[str, str]] = set()
    for code, seasons in real_awards(player).items():
        for season in seasons:
            if (_start(season) or 0) < before:
                found.add((award_code({"award": code}), str(season)))
    for code, seasons in _save_awards(save, str(player.get("id") or "")).items():
        for season in seasons:
            found.add((code, str(season)))
    for season in _titles(save, player, before):
        found.add(("TITLE", str(season)))
    rank = {code: index for index, code in enumerate(TROPHY_ORDER)}
    rows = [{"code": code, "label": TROPHY_LABELS[code], "season": season} for code, season in found if code in rank]
    return sorted(rows, key=lambda row: (rank[row["code"]], _start(row["season"]) or 0)) + _period_trophies(save, player)


def _period_trophies(save: dict[str, Any], player: dict[str, Any]) -> list[dict[str, Any]]:
    """In-season honors (honors.py), one counted entry per kind: {"code", "label", "count", "when"}."""
    from . import honors

    mine = [row for row in honors.awards(save) if row.get("player_id") == player.get("id")]
    out = []
    for kind in ("POTM", "POTW", "ROTM"):
        rows = sorted((row for row in mine if row.get("kind") == kind), key=lambda row: row["start"])
        if rows:
            out.append({"code": kind, "label": honors.LABELS[kind], "count": len(rows),
                        "when": [honors.span_name(row) for row in rows]})
    return out
