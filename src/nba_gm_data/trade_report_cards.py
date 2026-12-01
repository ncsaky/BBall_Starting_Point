"""Trade report cards and re-drafts (TRADE-REGRADES; board "Next up" item 4, "A game that remembers").

Three things, all read from what the game already recorded; nothing here changes a result or draws a random number:

1. **The reporter's grade at the time.** Every trade log carries each team's own valuation of the deal (what it got,
   what it gave, and the "team direction" adjustment: tax savings, a contender's fit, a rebuilder's fit). A neutral
   value of each package is the average of the receiver's and the giver's view; a team's grade is what it got less
   what it gave, plus part of its direction adjustment, against the size of the deal. One plain reason goes with it.
   Shown as the first comment on the trade's News post (``attach_report_cards``) and on League > Trades.
2. **The yearly re-grade.** At each season rollover (``season_review``), every trade of the past six seasons is
   graded again by what each side actually got: the production of the players it received while they played for it
   after the trade, and of the player a received pick became. Stored in the save (``trade_report_cards``), so a
   trade's grade builds a history and each front office a trade record (good, fair and bad deals).
3. **The re-draft.** Three seasons after a draft its class is ranked by what the players did (steals and busts).

Production is a box-score game score (points, shooting, rebounds, assists, steals, blocks, turnovers) above a
bench-level player (0.33 a minute), turned into rough wins (0.0127 a point: Giannis Antetokounmpo's first simulated
season is about 15 wins, a bench player's about 0). Both constants were measured on a finished 2026-27 save.
"""
from __future__ import annotations

import logging
import re
from pathlib import Path
from typing import Any

LOG = logging.getLogger(__name__)

STORE_KEY = "trade_report_cards"
REPLACEMENT_PER_MINUTE = 0.33
WINS_PER_POINT = 0.0127
REGRADE_SEASONS = 6          # a trade is re-graded at the next six rollovers, then its grade is final
REDRAFT_AFTER = 3            # seasons after the draft
DIRECTION_WEIGHT = 0.6       # share of a team's direction adjustment (tax savings, fit) a reporter credits
MIN_DEAL_SIZE = 20.0         # trade-value floor for the size of a deal, so tiny swaps don't swing wildly
SEEDED_REAL_CLASSES = (2024, 2025, 2026)
REAL_SEASON = "2025-26"
LEAGUE_TWO_POINT_PCT = 0.53  # real 2025-26 box scores lack two-point attempts; estimated at the league rate

# A reporter's ladder: score is the team's edge against the size of the deal (grade at the time) ...
AT_TRADE_LADDER = ((0.45, "A+"), (0.28, "A"), (0.16, "A-"), (0.07, "B+"), (-0.05, "B"), (-0.12, "B-"),
                   (-0.2, "C+"), (-0.3, "C"), (-0.42, "C-"), (-0.6, "D"))
# ... and, looking back, the wins it got beyond what the other side got.
REGRADE_LADDER = ((4.0, "A+"), (2.5, "A"), (1.5, "A-"), (0.75, "B+"), (-0.75, "B"), (-1.5, "B-"), (-2.5, "C+"),
                  (-3.5, "C"), (-4.5, "C-"), (-6.0, "D"))
PHASE_TEAM = {"peak": "A contender", "entering": "A team on the rise", "exiting": "A team past its peak",
              "rebuilding": "A rebuilding team"}
TAX_NOTE = re.compile(r"saves about \$([\d.]+)M")


# --------------------------------------------------------------------------------------------- shared measures


def production(line: dict[str, Any], *, estimate_fga: bool = False) -> float:
    """Game score of a box line (one game or a season's totals); rebounds count 0.4 as offensive and defensive
    rebounds are not split in the logs. Fouls are not recorded."""
    g = lambda key: float(line.get(key) or 0.0)  # noqa: E731
    fgm, fga = g("fgm"), g("fga")
    if estimate_fga and not fga:
        twos_made = max(0.0, (g("points") - g("ftm") - 3 * g("fg3m")) / 2)
        fgm, fga = twos_made + g("fg3m"), twos_made / LEAGUE_TWO_POINT_PCT + g("fg3a")
    return (g("points") + 0.4 * fgm - 0.7 * fga - 0.4 * (g("fta") - g("ftm")) + 0.4 * g("rebounds") + g("steals")
            + 0.7 * g("assists") + 0.7 * g("blocks") - g("turnovers"))


def wins_added(line: dict[str, Any], *, estimate_fga: bool = False) -> float:
    """Rough wins above a bench-level player."""
    minutes = float(line.get("minutes") or 0.0)
    return (production(line, estimate_fga=estimate_fga) - REPLACEMENT_PER_MINUTE * minutes) * WINS_PER_POINT


def letter(score: float, ladder: tuple[tuple[float, str], ...]) -> str:
    for floor, grade in ladder:
        if score >= floor:
            return grade
    return "F"


def verdict(edge: float, wins: dict[str, float]) -> str:
    """good, fair or bad, from a team's edge in wins; a small edge in a big deal is still fair."""
    band = max(0.75, 0.12 * max([abs(value) for value in wins.values()] or [0.0]))
    return "good" if edge >= band else "bad" if edge <= -band else "fair"


def _season_of(day: str) -> str:
    """The season a date belongs to (July 1 to June 30)."""
    year, month = int(day[:4]), int(day[5:7])
    start = year if month >= 7 else year - 1
    return f"{start}-{str(start + 1)[2:]}"


def _variant(key: str, count: int) -> int:
    return sum(ord(c) for c in str(key)) % count


def store(save: dict[str, Any]) -> dict[str, Any]:
    cards = save.setdefault(STORE_KEY, {})
    cards.setdefault("version", 1)
    cards.setdefault("trades", {})
    cards.setdefault("classes", {})
    cards.setdefault("reviewed_seasons", [])
    return cards


# --------------------------------------------------------------------------------------------- grade at the time


def is_trade_log(log: dict[str, Any]) -> bool:
    return (log.get("transaction_type") == "trade" and str(log.get("status") or "applied") in {"applied_to_save_ledger", "applied"}
            and bool(log.get("evaluations")))


def receipts(log: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    from .season_slides import trade_receipts
    return trade_receipts(log)


def _plain_pick(asset: dict[str, Any]) -> str:
    number = re.match(r"Pick #(\d+)", str(asset.get("label") or ""))
    if number:
        return f"pick {number.group(1)} of {asset.get('season') or 'the'} draft"
    rnd = "first" if int(asset.get("round") or 1) == 1 else "second"
    original = str(asset.get("original_team_id") or "").removeprefix("team_").upper()
    return f"{asset.get('season') or ''} {rnd}-round pick{f' ({original})' if original else ''}".strip()


def _asset_summary(asset: dict[str, Any]) -> dict[str, Any]:
    if asset.get("kind") == "player":
        return {"kind": "player", "id": asset.get("id"), "name": asset.get("label") or asset.get("id"),
                "minutes": float(asset.get("minutes_projection") or 0.0)}
    if asset.get("kind") == "pick":
        return {"kind": "pick", "id": asset.get("id"), "name": _plain_pick(asset), "season": str(asset.get("season") or ""),
                "round": int(asset.get("round") or 1), "status": "pending"}
    swap = re.match(r"(\d{4}) R(\d)", str(asset.get("label") or ""))
    name = f"{swap.group(1)} {'first' if swap.group(2) == '1' else 'second'}-round pick swap" if swap else "a pick swap"
    return {"kind": asset.get("kind") or "other", "id": asset.get("id"), "name": name}


def package_values(log: dict[str, Any]) -> dict[str, dict[str, float]]:
    """What each team got and gave as the game's trade value sees it. Two-team deals average the receiver's and the
    giver's view of each package (each side values its own players a little higher); multi-team deals use each
    team's own view."""
    evaluations = {row.get("perspective_team_id"): row for row in log.get("evaluations") or [] if isinstance(row, dict)}
    teams = [team for team in log.get("teams") or [] if team in evaluations]
    out: dict[str, dict[str, float]] = {}
    for team in teams:
        mine = evaluations[team]
        got, gave = float(mine.get("incoming_asset_value") or 0.0), float(mine.get("outgoing_value") or 0.0)
        if len(teams) == 2:
            other = evaluations[teams[1] if team == teams[0] else teams[0]]
            got = (got + float(other.get("outgoing_value") or 0.0)) / 2
            gave = (gave + float(other.get("incoming_asset_value") or 0.0)) / 2
        tax = TAX_NOTE.search(str(mine.get("notes") or ""))
        out[team] = {"got": got, "gave": gave, "direction": float(mine.get("strategic_adjustment") or 0.0),
                     "tax_saving": float(tax.group(1)) if tax else 0.0, "phase": mine.get("window_phase")}
    return out


def _role(minutes: float) -> str:
    return "a starter" if minutes >= 28 else "a rotation player" if minutes >= 18 else "a reserve"


def _picks_phrase(picks: list[dict[str, Any]]) -> str:
    firsts = sum(1 for pick in picks if pick.get("round") == 1)
    seconds = len(picks) - firsts
    parts = [f"{'a' if firsts == 1 else firsts} first-round pick{'s' if firsts != 1 else ''}"] if firsts else []
    if seconds:
        parts.append(f"{'a' if seconds == 1 else seconds} second-round pick{'s' if seconds != 1 else ''}")
    return " and ".join(parts)


def _package_phrase(assets: list[dict[str, Any]]) -> str:
    players = [str(a["name"]).rstrip(".") for a in sorted((a for a in assets if a["kind"] == "player"), key=lambda a: -a.get("minutes", 0))]
    picks = [a for a in assets if a["kind"] == "pick"]
    parts = players[:2] + ([f"{len(players) - 2} more players"] if len(players) > 2 else [])
    if picks and len(picks) + len(parts) <= 3:
        parts.extend(("the " + p["name"]) if not p["name"].startswith("pick ") else p["name"] for p in picks)
    elif picks:
        parts.append(_picks_phrase(picks))
    if any(a["kind"] == "pick_swap" for a in assets):
        parts.append("a pick swap")
    return ", ".join(parts[:-1]) + (" and " if len(parts) > 1 else "") + parts[-1] if parts else "little"


def _reason(key: str, score: float, values: dict[str, float], got: list[dict[str, Any]], gave: list[dict[str, Any]]) -> str:
    """One plain reason, picked from the facts that drove the grade."""
    phase = values.get("phase")
    best = max((a for a in got if a["kind"] == "player"), key=lambda a: a.get("minutes", 0), default=None)
    lost = max((a for a in gave if a["kind"] == "player"), key=lambda a: a.get("minutes", 0), default=None)
    picks = [a for a in got if a["kind"] == "pick"]
    firsts = sum(1 for pick in picks if pick.get("round") == 1)
    v = _variant(key, 2)
    if values["tax_saving"] >= 10 and values["direction"] >= 8:
        saving = f"about ${values['tax_saving']:.0f}M in luxury tax"
        if score < -0.12:
            return f"Saves {saving}, but {_package_phrase(gave)} {'brings' if v else 'fetches'} only {_package_phrase(got)}."
        return f"Saves {saving} and still gets {_package_phrase(got)} back." if v else f"A money move: saves {saving}."
    if phase in {"peak", "entering"} and best and best.get("minutes", 0) >= 24 and score > -0.12:
        verb = "adds" if v else "brings in"
        return f"{PHASE_TEAM[phase]} {verb} {best['name']}, {_role(best['minutes'])}, for {_package_phrase(gave)}."
    if phase in {"rebuilding", "exiting"} and firsts and score > -0.12:
        return f"{PHASE_TEAM[phase]} stocks up: {_package_phrase(got)} for {_package_phrase(gave)}."
    if score >= 0.12:
        if best:
            return (f"Gets {best['name']}, {_role(best['minutes'])}, for {_package_phrase(gave)}." if v else
                    f"Wins the deal on value: {_package_phrase(got)} for {_package_phrase(gave)}.")
        return f"Gets more than it gives: {_package_phrase(got)} for {_package_phrase(gave)}."
    if score <= -0.12:
        if lost:
            return (f"Gives up {lost['name']}, {_role(lost['minutes'])}, for only {_package_phrase(got)}." if v else
                    f"Pays a lot: {_package_phrase(gave)} for {_package_phrase(got)}.")
        return f"Pays more than it gets back: {_package_phrase(gave)} for {_package_phrase(got)}."
    return (f"A fair swap: {_package_phrase(got)} for {_package_phrase(gave)}." if v else
            f"Even on value: {_package_phrase(got)} for {_package_phrase(gave)}.")


def grade_at_trade(log: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """{team_id: {grade, score, reason}} for a logged trade; empty when the log carries no valuations."""
    if not is_trade_log(log):
        return {}
    values = package_values(log)
    got_by_team = {team: [_asset_summary(a) for a in assets] for team, assets in receipts(log).items()}
    out = {}
    for team, value in values.items():
        size = max(MIN_DEAL_SIZE, (value["got"] + value["gave"]) / 2)
        score = (value["got"] - value["gave"] + DIRECTION_WEIGHT * value["direction"]) / size
        got = got_by_team.get(team, [])
        gave = [a for other, assets in got_by_team.items() if other != team for a in assets] if len(values) == 2 else []
        if len(values) > 2:  # multi-team: what this team sent out
            gave = [_asset_summary(a) for edge in (log.get("assets") or {}).get("transfers") or []
                    if edge.get("from_team_id") == team for a in edge.get("assets") or []]
        reason = _reason(f"{log.get('id')}{team}", score, value, got, gave)
        out[team] = {"grade": letter(score, AT_TRADE_LADDER), "score": round(score, 3),
                     "reason": re.sub(r"\.\.$", ".", reason[0].upper() + reason[1:])}
    return out


def report_card_lines(grades: dict[str, dict[str, Any]], team_names: dict[str, str]) -> list[str]:
    return [f"Grade for the {team_names.get(team) or team.removeprefix('team_').upper()}: {card['grade']}. {card['reason']}"
            for team, card in grades.items()]


def attach_report_cards(save: dict[str, Any], events: list[dict[str, Any]], team_names: dict[str, str]) -> None:
    """Put the reporter's grades first among a trade post's comments (League > News). Matched by date and teams."""
    try:
        trade_events = [e for e in events if e.get("kind") == "trade"]
        if not trade_events:
            return
        logs: dict[tuple[str, frozenset], list[dict[str, Any]]] = {}
        for log in save.get("transaction_logs") or []:
            if log.get("transaction_type") == "trade":
                logs.setdefault((str(log.get("date") or "")[:10], frozenset(log.get("teams") or [])), []).append(log)
        stored = {}
        for record in (save.get(STORE_KEY) or {}).get("trades", {}).values():
            stored.setdefault((record.get("date"), frozenset(record.get("teams") or [])), []).append(record)
        for event in trade_events:
            key = (str(event.get("date") or "")[:10], frozenset(event.get("team_ids") or []))
            players = set(event.get("player_ids") or [])
            grades = {}
            for log in logs.get(key, []):
                ids = {a.get("id") for assets in receipts(log).values() for a in assets}
                if not players or players & ids or len(logs[key]) == 1:
                    grades = grade_at_trade(log)
                    break
            if not grades:
                for record in stored.get(key, []):
                    grades = record.get("at_trade") or {}
                    break
            if grades:
                event["activity_comments"] = report_card_lines(grades, team_names) + list(event.get("activity_comments") or [])
                event["report_card"] = {team: card["grade"] for team, card in grades.items()}
    except Exception as exc:  # the News page never fails over a grade
        LOG.warning("trade report cards skipped: %s", exc)


# --------------------------------------------------------------------------------------------- the ledger


def track_trades(save: dict[str, Any]) -> int:
    """Add every logged trade not yet in the ledger, with its grade at the time. Idempotent."""
    cards = store(save)
    added = 0
    for log in save.get("transaction_logs") or []:
        if not is_trade_log(log) or str(log.get("id")) in cards["trades"]:
            continue
        day = str(log.get("date") or "")[:10]
        if len(day) < 10:
            continue
        sides = {team: {"assets": [_asset_summary(a) for a in assets], "wins": 0.0, "minutes": 0.0, "by_player": {},
                        "by_season": {}} for team, assets in receipts(log).items() if team}
        cards["trades"][str(log.get("id"))] = {
            "id": str(log.get("id")), "date": day, "season": _season_of(day), "teams": list(log.get("teams") or []),
            "at_trade": grade_at_trade(log), "sides": sides, "regrades": [], "final": False,
        }
        added += 1
    return added


def _season_game_lines(save: dict[str, Any], save_path: str | Path | None, season: str,
                       player_ids: set[str]) -> dict[str, list[dict[str, Any]]]:
    """Regular-season game logs of the given players for one season (history file plus rows still in memory)."""
    start = int(season[:4])
    floor, ceiling = f"{start}-07-01", f"{start + 1}-06-30"
    rows: dict[str, dict[str, dict[str, Any]]] = {pid: {} for pid in player_ids}
    if save_path is not None and save.get("history_store") and player_ids:
        from .history_store import load_history_records
        from .save import validate_save_components
        try:
            validate_save_components(save_path, save)
            for pid in sorted(player_ids):
                for row in load_history_records(save_path, save, "player_game_logs", player_id=pid, event_date_from=floor,
                                                _validated=True):
                    rows[pid][str(row.get("id") or row.get("game_id"))] = row
        except Exception as exc:
            LOG.warning("trade re-grade history read failed: %s", exc)
    memory = list(save.get("player_game_logs") or []) + list(((save.get("_history_to_archive") or {}).get("player_game_logs")) or [])
    for row in memory:
        pid = row.get("player_id")
        if pid in rows:
            rows[pid][str(row.get("id") or row.get("game_id"))] = row
    return {pid: [row for row in found.values() if floor <= str(row.get("date") or "") <= ceiling] for pid, found in rows.items()}


def _season_totals(save: dict[str, Any], pid: str) -> dict[str, float]:
    season = dict((save.get("player_season_stats") or {}).get(pid) or {})
    playoff = (save.get("playoff_player_stats") or {}).get(pid) or {}
    for key in ("points", "fgm", "fga", "fta", "ftm", "rebounds", "steals", "assists", "blocks", "turnovers", "minutes", "games"):
        season[key] = float(season.get(key) or 0.0) + float(playoff.get(key) or 0.0)
    return season


def _draft_class(save: dict[str, Any], year: int) -> list[dict[str, Any]]:
    out = []
    for rookie in save.get("incoming_rookies") or []:
        if str(rookie.get("draft_year")) != str(year) or not rookie.get("player_id"):
            continue
        pick = int(rookie.get("overall_pick") or 0)
        selection = re.match(r"draft_selection_pick-(.+?-\d{4}-\d)", str(rookie.get("selection_id") or ""))
        out.append({"id": rookie["player_id"], "name": rookie.get("name"), "pick": pick, "round": 1 if 0 < pick <= 30 else 2,
                    "team_id": rookie.get("team_id"), "pick_id": f"pick_{selection.group(1)}" if selection else None})
    order = {int(row.get("overall_pick") or 0): row for row in ((save.get("draft_orders") or {}).get(str(year)) or {}).get("draft_order") or []}
    for row in out:
        row["slot_pick_id"] = (order.get(row["pick"]) or {}).get("pick_id")
    return sorted(out, key=lambda row: row["pick"])


def _resolve_picks(cards: dict[str, Any], save: dict[str, Any], draft_year: int, season: str) -> None:
    """Picks of this year's draft become the players taken with them (or are marked traded on / not conveyed)."""
    drafted = _draft_class(save, draft_year)
    # The draft order's slots name the pick used at each place; a selection's own id can carry a pre-lottery pick id.
    by_pick_id: dict[str, dict[str, Any]] = {row["slot_pick_id"]: row for row in drafted if row.get("slot_pick_id")}
    for row in drafted:
        if row.get("pick_id"):
            by_pick_id.setdefault(row["pick_id"], row)
    for record in cards["trades"].values():
        if record.get("final"):
            continue
        for team, side in record["sides"].items():
            for asset in side["assets"]:
                if asset["kind"] != "pick" or asset.get("status") != "pending" or asset.get("season") != str(draft_year):
                    continue
                row = by_pick_id.get(str(asset.get("id")))
                if row is None:
                    asset["status"] = "not_conveyed"
                elif row.get("team_id") != team:
                    asset.update(status="traded_on", player_id=row["id"], player_name=row["name"], pick_no=row["pick"])
                else:
                    asset.update(status="drafted", player_id=row["id"], player_name=row["name"], pick_no=row["pick"],
                                 since=f"{draft_year}-06-01")


def _regrade_trades(cards: dict[str, Any], save: dict[str, Any], save_path: str | Path | None, season: str) -> int:
    start = int(season[:4])
    # A trade made after the regular season (draft night, the summer) waits for a season it played in.
    open_trades = [r for r in cards["trades"].values() if not r.get("final") and r["date"] <= f"{start + 1}-04-15"]
    wanted: set[str] = set()
    for record in open_trades:
        for side in record["sides"].values():
            for asset in side["assets"]:
                if asset["kind"] == "player" or asset.get("status") == "drafted":
                    wanted.add(str(asset.get("player_id") or asset.get("id")))
    lines = _season_game_lines(save, save_path, season, wanted)
    playoffs = save.get("playoff_player_stats") or {}
    for record in open_trades:
        for team, side in record["sides"].items():
            season_wins = 0.0
            for asset in side["assets"]:
                pid = str(asset.get("player_id") or asset.get("id")) if (asset["kind"] == "player" or asset.get("status") == "drafted") else None
                if not pid:
                    continue
                since = asset.get("since") or record["date"]
                games = [row for row in lines.get(pid, []) if row.get("team_id") == team and str(row.get("date") or "") >= since]
                wins = sum(wins_added(row) for row in games)
                minutes = sum(float(row.get("minutes") or 0.0) for row in games)
                post = playoffs.get(pid) or {}
                if post.get("team_id") == team and since <= f"{start + 1}-04-15":
                    wins += wins_added(post)
                    minutes += float(post.get("minutes") or 0.0)
                if games or minutes:
                    entry = side["by_player"].setdefault(pid, {"name": asset.get("player_name") or asset.get("name"), "wins": 0.0, "minutes": 0.0, "games": 0})
                    entry["wins"] = round(entry["wins"] + wins, 2)
                    entry["minutes"] = round(entry["minutes"] + minutes, 1)
                    entry["games"] += len(games) + int(post.get("games") or 0) * (post.get("team_id") == team)
                    season_wins += wins
                    side["minutes"] = round(side["minutes"] + minutes, 1)
            side["by_season"][season] = round(season_wins, 2)
            side["wins"] = round(sum(side["by_season"].values()), 2)
        wins = {team: side["wins"] for team, side in record["sides"].items()}
        grades = {}
        for team, value in wins.items():
            others = [w for other, w in wins.items() if other != team]
            edge = value - (sum(others) / len(others) if others else 0.0)
            grades[team] = {"grade": letter(edge, REGRADE_LADDER), "edge": round(edge, 2), "verdict": verdict(edge, wins), "wins": value}
        record["regrades"] = [r for r in record["regrades"] if r.get("season") != season] + [{"season": season, "grades": grades}]
        pending = any(a["kind"] == "pick" and a.get("status") == "pending" for side in record["sides"].values() for a in side["assets"])
        if len(record["regrades"]) >= REGRADE_SEASONS and not pending:
            record["final"] = True
    return len(open_trades)


def _seed_real_classes(cards: dict[str, Any], canonical: dict[str, Any]) -> None:
    from .season_slides import _name_key, real_season_summary
    real = (real_season_summary() or {}).get("players") or {}
    for year in SEEDED_REAL_CLASSES:
        if str(year) in cards["classes"]:
            continue
        players = {}
        for player in canonical.get("players") or []:
            if str(player.get("draft_year")) != str(year) or not player.get("draft_position"):
                continue
            pick = int(player["draft_position"]) + (30 if int(player.get("draft_round") or 1) == 2 and int(player["draft_position"]) <= 30 else 0)
            entry = {"name": player.get("name"), "pick": pick, "round": int(player.get("draft_round") or 1), "team_id": None, "seasons": {}}
            line = real.get(_name_key(player.get("name"))) if year < int(REAL_SEASON[:4]) + 1 else None
            if line:
                entry["seasons"][REAL_SEASON] = round(wins_added(line, estimate_fga=True), 2)
            players[player["id"]] = entry
        if players:
            cards["classes"][str(year)] = {"year": year, "players": players, "redraft": None, "source": "real"}


def _add_class(cards: dict[str, Any], save: dict[str, Any], year: int) -> None:
    if str(year) in cards["classes"]:
        return
    drafted = _draft_class(save, year)
    if drafted:
        cards["classes"][str(year)] = {"year": year, "redraft": None, "source": "game", "players": {
            row["id"]: {"name": row["name"], "pick": row["pick"], "round": row["round"], "team_id": row["team_id"], "seasons": {}}
            for row in drafted}}


def redraft_order(players: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    rows = [{"id": pid, "name": p.get("name"), "pick": p.get("pick"), "team_id": p.get("team_id"),
             "wins": round(sum((p.get("seasons") or {}).values()), 2)} for pid, p in players.items()]
    rows.sort(key=lambda row: (-row["wins"], row["pick"] or 999, row["id"]))
    for index, row in enumerate(rows, start=1):
        row["redraft"] = index
        row["move"] = (row["pick"] or index) - index
    return rows


def _class_seasons(cards: dict[str, Any], save: dict[str, Any], season: str) -> list[str]:
    start = int(season[:4])
    finished = []
    for key, entry in cards["classes"].items():
        year = int(key)
        if not (year <= start <= year + REDRAFT_AFTER - 1) or entry.get("redraft"):
            continue
        for pid, player in entry["players"].items():
            totals = _season_totals(save, pid)
            if totals.get("minutes"):
                player["seasons"][season] = round(wins_added(totals), 2)
        if start == year + REDRAFT_AFTER - 1:
            entry["redraft"] = redraft_order(entry["players"])
            entry["redraft_season"] = season
            finished.append(key)
    return finished


def season_review(canonical: dict[str, Any], save: dict[str, Any], save_path: str | Path | None, season: str) -> dict[str, Any]:
    """The rollover's look back: re-grade trades, turn this June's picks into players, add the season to the draft
    classes and re-draft the class three seasons on. Runs once a season; never raises into the rollover."""
    try:
        cards = store(save)
        if season in cards["reviewed_seasons"]:
            return {"status": "already_reviewed"}
        track_trades(save)
        draft_year = int(season[:4]) + 1
        _seed_real_classes(cards, canonical)
        regraded = _regrade_trades(cards, save, save_path, season)
        _resolve_picks(cards, save, draft_year, season)
        finished = _class_seasons(cards, save, season)
        _add_class(cards, save, draft_year)
        cards["reviewed_seasons"].append(season)
        _review_news(save, cards, season, finished, {team["id"]: team.get("name") for team in canonical.get("teams") or []})
        return {"status": "reviewed", "regraded": regraded, "redrafts": finished}
    except Exception as exc:
        LOG.warning("trade re-grade skipped for %s: %s", season, exc)
        return {"status": "failed", "error": str(exc)}


def _team_abbrev(team_id: str | None) -> str:
    return str(team_id or "").removeprefix("team_").upper()


def _review_news(save: dict[str, Any], cards: dict[str, Any], season: str, finished: list[str],
                 team_names: dict[str, str]) -> None:
    from .save import add_news
    day = f"{int(season[:4]) + 1}-10-01"
    months = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
              "November", "December")
    graded = [(record, record["regrades"][-1]) for record in cards["trades"].values()
              if record["regrades"] and record["regrades"][-1]["season"] == season and len(record["sides"]) >= 2]
    if graded:
        best = max(graded, key=lambda item: (max(g["edge"] for g in item[1]["grades"].values()), item[0]["id"]))
        team, grade = max(best[1]["grades"].items(), key=lambda kv: kv[1]["edge"])
        if grade["edge"] >= 0.75:
            side = best[0]["sides"][team]
            star = max(side["by_player"].values(), key=lambda row: row["wins"], default=None)
            what = f"trade for {star['name']}" if star else "trade"
            month = months[int(best[0]["date"][5:7]) - 1]
            add_news(save, "trade_regrade", f"The best trade of {season}, graded again: the {team_names.get(team) or _team_abbrev(team)}' "
                     f"{month} {what} is an {grade['grade']} now, {grade['wins']:.1f} wins from what they got."
                     if grade["grade"].startswith("A") else
                     f"The best trade of {season}, graded again: the {team_names.get(team) or _team_abbrev(team)}' {month} {what} "
                     f"is a {grade['grade']} now, {grade['wins']:.1f} wins from what they got.", date_value=day)
    for key in finished:
        rows = cards["classes"][key]["redraft"] or []
        if not rows:
            continue
        top = rows[0]
        steal = max(rows, key=lambda row: (row["move"], -row["redraft"]))
        add_news(save, "redraft", f"The {key} draft three seasons on: {top['name']} (picked {top['pick']}) would go first now; "
                 f"{steal['name']} (picked {steal['pick']}) is the class's biggest steal.", date_value=day)


# --------------------------------------------------------------------------------------------- the page


def front_office_records(cards: dict[str, Any], current: dict[str, dict[str, Any]] | None = None) -> dict[str, dict[str, Any]]:
    """Each team's trade record: its latest re-grade on every re-graded trade, and its reporters' grades at the time."""
    records: dict[str, dict[str, Any]] = {}
    points = {"A+": 4.3, "A": 4.0, "A-": 3.7, "B+": 3.3, "B": 3.0, "B-": 2.7, "C+": 2.3, "C": 2.0, "C-": 1.7, "D": 1.0, "F": 0.0}
    trades = dict(cards.get("trades") or {})
    for key, record in (current or {}).items():
        trades.setdefault(key, record)
    for record in trades.values():
        latest = record["regrades"][-1]["grades"] if record.get("regrades") else {}
        for team in record.get("sides") or {}:
            row = records.setdefault(team, {"team_id": team, "good": 0, "fair": 0, "bad": 0, "trades": 0, "wins_edge": 0.0,
                                            "grade_points": [], "regraded": 0})
            row["trades"] += 1
            at = (record.get("at_trade") or {}).get(team)
            if at:
                row["grade_points"].append(points.get(at["grade"], 3.0))
            if team in latest:
                row[latest[team]["verdict"]] += 1
                row["wins_edge"] = round(row["wins_edge"] + latest[team]["edge"], 2)
                row["regraded"] += 1
    for row in records.values():
        marks = row.pop("grade_points")
        row["average_grade_then"] = round(sum(marks) / len(marks), 2) if marks else None
    return records


def trade_history_payload(canonical: dict[str, Any], save: dict[str, Any]) -> dict[str, Any]:
    """League > Trades: front-office records, every trade (grade then and now), and the draft re-drafts."""
    cards = save.get(STORE_KEY) or {}
    teams = {team["id"]: team for team in canonical.get("teams") or []}
    user = (save.get("meta") or {}).get("user_team_id")
    current: dict[str, dict[str, Any]] = {}
    tracked = set((cards.get("trades") or {}).keys())
    for log in save.get("transaction_logs") or []:
        if is_trade_log(log) and str(log.get("id")) not in tracked:
            day = str(log.get("date") or "")[:10]
            current[str(log.get("id"))] = {"id": str(log.get("id")), "date": day, "season": _season_of(day) if len(day) == 10 else "",
                                           "teams": list(log.get("teams") or []), "at_trade": grade_at_trade(log), "regrades": [],
                                           "sides": {team: {"assets": [_asset_summary(a) for a in assets], "wins": 0.0, "by_player": {}}
                                                     for team, assets in receipts(log).items() if team}}

    def team_ref(team_id: str) -> dict[str, Any]:
        team = teams.get(team_id) or {}
        return {"id": team_id, "abbrev": team.get("abbrev") or _team_abbrev(team_id), "name": team.get("name") or _team_abbrev(team_id),
                "mine": team_id == user}

    rows = []
    for record in list((cards.get("trades") or {}).values()) + list(current.values()):
        latest = record["regrades"][-1] if record.get("regrades") else None
        sides = []
        for team, side in record["sides"].items():
            at = (record.get("at_trade") or {}).get(team) or {}
            now = (latest or {}).get("grades", {}).get(team) or {}
            assets = []
            for asset in side["assets"]:
                item = {"kind": asset["kind"], "name": asset.get("name"), "status": asset.get("status")}
                if asset.get("player_name"):
                    item["became"] = f"{asset['player_name']} (pick {asset.get('pick_no')})"
                pid = str(asset.get("player_id") or asset.get("id"))
                if pid in side.get("by_player", {}):
                    item["wins"] = side["by_player"][pid]["wins"]
                assets.append(item)
            sides.append({"team": team_ref(team), "assets": assets, "grade_then": at.get("grade"), "reason": at.get("reason"),
                          "grade_now": now.get("grade"), "verdict": now.get("verdict"), "wins": side.get("wins", 0.0),
                          "edge": now.get("edge")})
        rows.append({"id": record["id"], "date": record["date"], "season": record.get("season"), "sides": sides,
                     "regraded_after": latest.get("season") if latest else None, "final": bool(record.get("final")),
                     "mine": any(side["team"]["mine"] for side in sides)})
    rows.sort(key=lambda row: (row["date"], row["id"]), reverse=True)
    records = [{**row, "team": team_ref(team)} for team, row in front_office_records(cards, current).items()]
    records.sort(key=lambda row: (-(row["good"] - row["bad"]), -row["wins_edge"], -(row["average_grade_then"] or 0), row["team"]["abbrev"]))
    classes = []
    for key, entry in sorted((cards.get("classes") or {}).items(), reverse=True):
        order = entry.get("redraft") or redraft_order(entry.get("players") or {})
        counted = sorted({season for p in (entry.get("players") or {}).values() for season in (p.get("seasons") or {})})
        if not counted:
            continue
        classes.append({"year": int(key), "final": bool(entry.get("redraft")), "seasons": counted,
                        "rows": [{**row, "team": team_ref(row["team_id"]) if row.get("team_id") else None} for row in order]})
    return {"records": records, "trades": rows, "classes": classes, "user_team_id": user,
            "seasons_reviewed": list(cards.get("reviewed_seasons") or [])}
