"""Your draft class, that night and a year later (PASS13).

Draft night keeps one small record in the save: for each of your picks and the five after it, where the league had him
and where your scouts had him that night, and the "Today" figure your board showed for him. Everything else is read
from what the save already keeps. Only numbers the draft board and the player card already show: no true potential and no hidden rating.
"""
from __future__ import annotations

from typing import Any

NEXT = 5


def _rookies(save: dict[str, Any], year: str) -> list[dict[str, Any]]:
    rows = [row for row in save.get("incoming_rookies", []) if str(row.get("draft_year")) == str(year)]
    return sorted(rows, key=lambda row: int(row.get("overall_pick") or 999))


def _moves(details: dict[str, Any]) -> list[tuple[str, str, list[dict[str, Any]]]]:
    """A trade as (from, to, assets). Two-team trades and bigger ones are stored differently."""
    if details.get("transfers"):
        return [(row.get("from_team_id"), row.get("to_team_id"), row.get("assets") or []) for row in details["transfers"]]
    first, second = details.get("from_team_id"), details.get("to_team_id")
    return [(first, second, details.get("from_assets") or []), (second, first, details.get("to_assets") or [])]


def _label(save: dict[str, Any], asset: dict[str, Any], year: str) -> str:
    """"No. 26" for a pick in this draft, "2028 1st (PHX)" for a later one, a player by name."""
    if asset.get("kind") != "pick":
        return str(asset.get("name") or asset.get("label") or "")
    if str(asset.get("season")) == str(year):
        order = ((save.get("draft_orders") or {}).get(str(year)) or {}).get("draft_order") or []
        overall = next((row.get("overall_pick") for row in order
                        if asset.get("id") in (row.get("pick_id"), row.get("id"))), None)
        if overall:
            return f"No. {overall}"
    original = str(asset.get("original_team_id") or "").removeprefix("team_").upper()
    return f"{asset.get('season')} {'1st' if int(asset.get('round') or 1) == 1 else '2nd'} ({original})"


def _paid(save: dict[str, Any], team_id: str, year: str, prospect_id: str) -> list[str]:
    """What your team gave up in the trade that brought this pick, if it came in a trade."""
    pick_id = next((
        (log.get("assets") or {}).get("pick_id") for log in save.get("transaction_logs", [])
        if log.get("transaction_type") == "draft_selection"
        and (log.get("assets") or {}).get("prospect_id") == prospect_id
        and str((log.get("assets") or {}).get("draft_year")) == str(year)), None)
    if not pick_id:
        return []
    for event in reversed(save.get("league_events", [])):
        if event.get("kind") != "trade":
            continue
        moves = _moves(event.get("details") or {})
        if any(to == team_id and any(a.get("id") == pick_id for a in assets) for _, to, assets in moves):
            return [_label(save, asset, year) for source, _, assets in moves if source == team_id for asset in assets]
    return []


def _abbrev(active: dict[str, Any], team_id: str) -> str:
    """The team's short name, or "" when this league has no such team (there is then nothing to keep)."""
    return next((str(team.get("abbrev") or "") for team in active.get("teams", []) if team.get("id") == team_id), "")


def _seen(save: dict[str, Any], team_id: str, year: str) -> dict[str, Any] | None:
    """The kept board figures, if they are this team's board for this draft (a new job has its own scouts)."""
    seen = save.get("draft_board_seen") or {}
    return seen if str(seen.get("year")) == str(year) and seen.get("team_id") == team_id else None


def remember(save: dict[str, Any], team_id: str, year: str, entries: list[dict[str, Any]]) -> bool:
    """Keep the "Today" figure the board shows for each prospect still available. The board shows another figure for a
    prospect once he is picked, so the night's number has to be kept while it is on screen. True when the save changed."""
    seen = _seen(save, team_id, year) or {}
    now = dict(seen.get("now") or {})
    before = dict(now)
    for entry in entries:
        value = (entry.get("scout_display") or {}).get("now")
        if value is not None and entry.get("draft_status") != "drafted":
            now[str((entry.get("prospect") or {}).get("id"))] = value
    if now == before:
        return False
    save["draft_board_seen"] = {"year": str(year), "team_id": team_id, "now": now}
    return True


def remember_unwatched(active: dict[str, Any], save: dict[str, Any], team_id: str, year: str) -> None:
    """A draft about to run without you: keep what your board shows before anyone is picked."""
    if not _abbrev(active, team_id) or _seen(save, team_id, year) or _rookies(save, year):
        return
    remember(save, team_id, year, _board(active, save, team_id, year))


def _board(active: dict[str, Any], save: dict[str, Any], team_id: str, year: str) -> list[dict[str, Any]]:
    """Your June board as draft night sends it to the screen."""
    from .app_actions import enrich_draft_board_scouting
    from .draft import draft_board_report
    from .draft_scouting import DRAFT_MONTH

    report = draft_board_report(active, _abbrev(active, team_id), year, limit=None, month=DRAFT_MONTH)
    return enrich_draft_board_scouting(active, save, team_id, report).get("entries") or []


def record(active: dict[str, Any], save: dict[str, Any], team_id: str, year: str) -> bool:
    """Keep this class, once. True when the save changed (the caller writes it)."""
    year = str(year)
    if year in (save.get("draft_recaps") or {}):
        return False
    rookies = _rookies(save, year)
    mine = [row for row in rookies if row.get("team_id") == team_id]
    if not mine or not _abbrev(active, team_id):
        return False
    from .draft import draft_board_report
    from .draft_scouting import DRAFT_MONTH

    board = draft_board_report(active, _abbrev(active, team_id), year, limit=None, month=DRAFT_MONTH)
    ranks = {(entry.get("prospect") or {}).get("id"): entry for entry in board.get("entries") or []}
    today = (_seen(save, team_id, year) or {}).get("now") or {}

    def kept(row: dict[str, Any]) -> dict[str, Any]:
        entry = ranks.get(row.get("prospect_id")) or {}
        return {"pick": row.get("overall_pick"), "prospect_id": row.get("prospect_id"), "player_id": row.get("player_id"),
                "name": row.get("name"), "position": row.get("position"), "team_id": row.get("team_id"),
                "league_rank": entry.get("consensus_rank"), "scout_rank": entry.get("board_rank"),
                "board_today": today.get(str(row.get("prospect_id")))}

    rows = []
    for row in mine:
        place = rookies.index(row)
        rows.append({**kept(row), "paid": _paid(save, team_id, year, row.get("prospect_id")),
                     "next": [kept(other) for other in rookies[place + 1:place + 1 + NEXT]]})
    save.setdefault("draft_recaps", {})[year] = {"team_id": team_id, "rows": rows}
    return True


def biggest_gap(rows: list[dict[str, Any]]) -> str | None:
    """One line on the pick your scouts and the league saw most differently. Which of them was right is not known."""
    ranked = [row for row in rows if row.get("league_rank") and row.get("scout_rank")]
    if not ranked:
        return None
    row = max(ranked, key=lambda item: abs(item["league_rank"] - item["scout_rank"]))
    gap = row["league_rank"] - row["scout_rank"]
    if not gap:
        return None
    places = f"{abs(gap)} {'place' if abs(gap) == 1 else 'places'}"
    return f"Your scouts had {row['name']} {places} {'higher' if gap > 0 else 'lower'} than the league."


def views(active: dict[str, Any], save: dict[str, Any], team_id: str, save_path: Any = None) -> list[dict[str, Any]]:
    """Every class this team has kept, newest first, with what each name has done since."""
    from .career_stats import player_career_seasons, season_summary
    from .save import player_display_attribute_summary

    players = {p["id"]: p for p in [*(active.get("retired_players") or []), *active.get("players", [])]}
    gone = {p["id"] for p in active.get("retired_players") or []}
    abbrevs = {team.get("id"): team.get("abbrev") for team in active.get("teams", [])}
    label = str((save.get("meta") or {}).get("season") or "")
    careers: dict[str, dict[str, Any]] = {}

    def since(item: dict[str, Any]) -> dict[str, Any]:
        """His latest season with a game in it, his overall today and where he is."""
        out = {key: item.get(key) for key in ("pick", "name", "position", "player_id", "league_rank", "scout_rank")}
        out["your_board"] = item.get("board_today")
        player_id = item.get("player_id")
        player = players.get(player_id)
        if not player:
            return out
        if player_id not in careers:
            current = season_summary((save.get("player_season_stats") or {}).get(player_id, {}), label)
            seasons = player_career_seasons(player, save, current, save_path)
            careers[player_id] = next((season for season in seasons if season.get("games")), {})
        season = careers[player_id]
        out.update({"season": season.get("season"), "games": season.get("games") or 0,
                    "ppg": season.get("ppg"), "rpg": season.get("rpg"), "apg": season.get("apg")})
        if player_id in gone:
            out["where"] = "Retired"
        else:
            out["where"] = abbrevs.get(player.get("team_id")) or "Free agent"
            out["overall_now"] = player_display_attribute_summary(active, player_id).get("overall")
        return out

    out = []
    for year, held in sorted((save.get("draft_recaps") or {}).items(), reverse=True):
        if held.get("team_id") != team_id:
            continue
        rows = [{**since(row), "paid": row.get("paid") or [], "next": [since(other) for other in row.get("next") or []]}
                for row in held.get("rows") or []]
        out.append({"year": year, "team": abbrevs.get(team_id), "gap_line": biggest_gap(held.get("rows") or []),
                    "rows": rows})
    return out
