"""Expose the Python game engine as JSON-compatible application actions.

This is an interface boundary, not a second rules engine. CLI, browser, and
future native clients should share these domain mutations; per-save locks
serialize cooperating local processes as well as requests in this process.
"""

from __future__ import annotations

import base64
import json
import math
import binascii
import os
import random
import sys
import threading
from contextlib import nullcontext
from copy import deepcopy
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Iterable

from . import draft_recap
from . import scout_calls
from . import training_focus
from .contract_ai import (
    apply_contract_to_save,
    extension_candidates_report,
    extension_contract_window,
    free_agents_report,
    negotiate_extension,
    projected_retirement_start_year,
    with_contract_context,
    with_extension_context,
)
from .minutes_rule import apply_plan, clean_youth, lasting_health, release_rule, rule_for, rule_starting_five
from .draft import draft_board_report, generate_draft_order, whole_prospect_age
from .diagnostics import diagnostic_runtime
from .extension_analysis import extension_analysis_payload
from .four_factor_projection import project_four_factors, project_league_four_factors  # trade room, Profile tab (TRADE-FORECASTS)
from .fantasy_draft import (
    apply_fantasy_draft_pick,
    fantasy_draft_room,
    resolve_fantasy_team,
    simulate_fantasy_draft_all,
    simulate_fantasy_draft_one,
    simulate_fantasy_draft_until_human,
    toggle_fantasy_draft_watchlist,
)
from .ingest import apply_birthdate_overrides, apply_headshot_link_overrides, build_universe, enrich_player_external_metadata, load_player_external_metadata
from .history_store import active_season_floor, load_history_records, validate_save_components
from .save_locking import save_lock
from .simulation_progress import emit_progress, simulation_stop_requested
from .sim_watch import INJURY_STOP_CHOICES, injury_stops, talk_stops
from .save_recovery import (
    MAX_ARCHIVE_BYTES, create_export, ensure_new_save_path, previous_backup_path,
    recover_previous_save, restore_export, list_checkpoints, restore_checkpoint, CHECKPOINT_NAME,
)
from .resource_paths import game_resource_root
from .save import (
    schedule_for_save,
    ROSTER_SEASON_MAXIMUM,
    team_place_summary,
    decline_watch_value,
    advance_save,
    add_news,
    annotate_lottery_odds_context,
    box_score_view,
    calendar_view,
    canonical_with_save,
    league_holding,
    advance_lifecycle_to,
    create_league_save,
    display_minutes_projection,
    display_rating_averages,
    display_rating_tertiles,
    ensure_game_settings,
    ensure_league_save_defaults,
    extension_deadline_date,
    extension_start_season_from_date_save,
    is_rookie_for_awards,
    league_events_view,
    league_leaders,
    league_standings,
    load_save,
    morale_report,
    next_event_date,
    narrative_settings_view,
    per_game_stat,
    player_attribute_summary,
    player_display_attribute_summary,
    RATING_SCALE,
    player_health_label,
    player_deal_starts,
    injury_timeline,
    player_option_table,
    player_salary_table,
    player_unavailable_for_rotation,
    playoff_leaders,
    playoff_stat_line,
    playoff_picture,
    postseason_exit_required,
    lottery_event_pending,
    lottery_pause_date,
    mark_lottery_event_seen,
    initialize_postseason,
    repair_unplayed_playoff_round,
    press_conferences_enabled,
    PRESS_CONFERENCES_AVAILABLE,
    process_ai_actions,
    recent_rookie_protected_player_ids,
    refresh_roster_cutdowns,
    save_legal_actions_for_date,
    save_active_contract_season,
    save_standings_for_draft,
    save_status,
    season_start_year_from_date,
    simulate_next_playoff_game,
    simulate_playoff_round,
    auto_starting_five,
    starting_five_after_minutes,
    starting_lineup_slots,
    unavailable_player_ids_for_starting_five,
    social_feed_view,
    run_draft_lottery,
    set_save_date_phase,
    team_cap_summary,
    team_dashboard,
    share_trait_index,
    team_identity_report,
    team_id_to_abbrev,
    team_rotation_projection,
    trade_deadline_date,
    write_save,
)
from .schema import CANONICAL_SEASON, CANONICAL_START_DATE, to_plain
from .spatial import player_spatial_profile
from .staff import (
    fire_staff_from_save,
    hire_staff_from_save,
    negotiate_staff_hire,
    resolve_staff_retention_re_sign,
    staff_budget_snapshot,
    staff_grade,
    shown_grade,
    veil_payload,
    staff_market_report,
    staff_retention_snapshot,
    staff_team_report,
)
from .storage import JSON_FILENAME, load_universe_json
from .transactions import (
    apply_trade_to_save,
    canonical_with_pending_pick_terms,
    contract_for_player,
    clean_pick_protection_summary,
    current_salary,
    evaluate_trade,
    fallback_asset_valuation,
    find_trade,
    find_trade_for_assets,
    market_trade_target_value,
    pick_by_id,
    pick_asset_value,
    pick_display_label,
    pick_obligation_context_note,
    pick_obligation_label,
    pick_swap_asset_value,
    pick_swap_by_id,
    pick_swap_display_label,
    prune_trade_offers_touching_assets,
    resolve_team,
    team_by_id,
    trade_candidate_with_current_asset_labels,
    trade_headline_from_payload,
    trade_offer_fingerprint,
    tradeable_pick_swaps_for_team,
    tradeable_picks_for_team,
    with_transaction_context,
)
from .pick_presentation import draft_assets_display, pick_presentation, receiver_view, swap_presentation
from .trade_morale import project_trade_morale  # trade room (TRADE-FORECASTS)
from .utils import copy_plain, stable_id


PROSPECT_SCOUT_TRAIT_ORDER = (
    "shooting", "shot_creation", "defense", "athleticism", "passing", "rim_pressure",
    "rebounding", "rim_protection", "feel", "size", "motor", "nba_readiness",
)
PROSPECT_CARD_RATING_DEPENDENCIES = {
    "shooting": {"shooting"}, "release": {"shooting", "nba_readiness", "motor"},
    "range": {"shooting", "shot_creation", "feel"}, "versatility": {"shooting", "shot_creation", "feel"},
    "spacing": {"shooting", "shot_creation", "feel"}, "creation": {"shot_creation"},
    "handle": {"shot_creation", "passing", "athleticism", "feel"},
    "passing": {"passing", "feel", "nba_readiness"},
    "rim_pressure": {"rim_pressure", "athleticism", "size"}, "defense": {"defense"},
    "def_effort": {"defense", "motor", "athleticism", "nba_readiness"},
    "screen_nav": {"defense", "athleticism", "feel", "motor"},
    "steal": {"defense", "athleticism"}, "block": {"rim_protection"},
    "rim_deterrence": {"rim_protection", "size", "defense", "athleticism"},
    "rebounding": {"rebounding"}, "oreb": {"rebounding", "size", "motor"},
    "athleticism": {"athleticism"}, "lateral_agility": {"athleticism", "defense", "motor"},
    "stamina": {"motor", "nba_readiness", "athleticism"}, "iq": {"feel"},
    "scheme_iq": {"feel", "defense", "nba_readiness", "passing"},
    "portability": {"shooting", "defense", "feel", "nba_readiness", "athleticism", "size"},
    "playoff": {"feel", "nba_readiness", "shot_creation"},
}


def prospect_visible_traits(coverage: Any) -> set[str]:
    """The scouting traits revealed at this much coverage."""
    try:
        coverage = float(coverage or 0)
    except (TypeError, ValueError):
        coverage = 0
    count = 12 if coverage >= 100 else 11 if coverage >= 90 else 9 if coverage >= 75 else 7 if coverage >= 60 else 5 if coverage >= 45 else 3 if coverage >= 20 else 0
    return set(PROSPECT_SCOUT_TRAIT_ORDER[:count])


def prospect_card_ratings(prospect: dict[str, Any], scout: dict[str, Any], report: dict[str, Any]) -> dict[str, Any]:
    """Return only player-card ratings supported by this team's revealed scout traits."""
    try:
        coverage = float(scout.get("scouted_pct") or 0)
    except (TypeError, ValueError):
        coverage = 0
    visible = prospect_visible_traits(coverage)
    if not visible:
        return {"ratings": {}, "ratings_revealed": 0, "ratings_total": len(PROSPECT_CARD_RATING_DEPENDENCIES)}

    from .prospect_cards import prospect_rating_projection

    projected = scout.get("ratings")
    if projected is None:
        projected = prospect_rating_projection({}, prospect, report, coverage)["ratings"]
    ratings = {
        key: projected[key]
        for key, dependencies in PROSPECT_CARD_RATING_DEPENDENCIES.items()
        if key in projected and dependencies.issubset(visible)
    }
    return {
        "ratings": ratings,
        "ratings_revealed": len(ratings),
        "ratings_total": len(PROSPECT_CARD_RATING_DEPENDENCIES),
    }


APP_ACTION_PROTOCOL_VERSION = "app_actions_v1"
DEFAULT_SAVE_DIR = "saves"
_READ_CACHE: dict[str, dict[str, Any]] = {}
_READ_CACHE_GUARD = threading.Lock()
# One lock per save path: only one thread builds a save's read context; the rest wait and share it.
_READ_BUILD_LOCKS: dict[str, threading.RLock] = {}
# Each entry owns a full save, active universe and rendered read payloads.
# Keep the two most recently used careers, rather than retaining every opened
# path for the server's lifetime. In-flight requests retain their own context.
_READ_CACHE_LIMIT = 2


class AppActionError(ValueError):
    pass


# The save's own fields that choose its starting universe (baselines.baseline_for_save reads only these), kept per save
# file until the file changes. Every request used to load the whole save to read them: 0.1 to 0.15 s of the server's
# time on a three-season career, a dozen times after each sim day (pass 2, 2026-12-13).
_BASELINE_FIELDS: dict[str, tuple[tuple[int, ...], dict[str, Any]]] = {}


def _baseline_fields(save_path: Path) -> dict[str, Any]:
    from .save import _file_stamp

    key = os.path.abspath(os.fspath(save_path))
    stamp = _file_stamp(key)
    cached = _BASELINE_FIELDS.get(key)
    if cached is not None and cached[0] == stamp:
        return cached[1]
    save = load_save(save_path)
    meta = save.get("meta") or {}
    fields = {"version": save.get("version"),
              "meta": {"starting_data_version": meta.get("starting_data_version"), "canonical_hash": meta.get("canonical_hash")}}
    if len(_BASELINE_FIELDS) > 8:
        _BASELINE_FIELDS.clear()
    _BASELINE_FIELDS[key] = (stamp, fields)
    return fields


def dispatch_app_action(
    action: str,
    payload: dict[str, Any] | None = None,
    *,
    root: str | Path = ".",
    save_dir: str | Path | None = None,
    canonical: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Dispatch one read or mutation and serialize access to an active save."""
    action = str(action or "").replace("-", "_")
    root_path = Path(root)
    payload = dict(payload or {})
    if action == "diagnostic_runtime":
        return diagnostic_runtime(root_path)
    data = canonical or load_app_canonical(root_path)
    saves = Path(save_dir) if save_dir is not None else root_path / DEFAULT_SAVE_DIR
    validate_app_save_paths(saves, payload)
    saves.mkdir(parents=True, exist_ok=True)

    if action == "runtime_status":
        return runtime_status(root_path, saves)
    if action == "teams":
        return teams_payload(data)
    if action == "team_previews":
        from .team_previews import team_previews
        return team_previews(root_path, data)
    if action == "list_saves":
        return list_saves(saves)
    if action == "create_save":
        return create_save_action(root_path, data, saves, payload)
    if action == "restore_save":
        encoded = payload.get("archive_base64")
        if not isinstance(encoded, str) or len(encoded) > ((MAX_ARCHIVE_BYTES + 2) // 3) * 4:
            raise AppActionError("Choose an NBA GM backup smaller than 128 MB.")
        try:
            archive = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error) as exc:
            raise AppActionError("The backup upload is malformed. Select the exported backup again.") from exc
        name = str(payload.get("save_name") or "restored_save")
        save_path = resolve_app_save_path(saves, {"save_name": safe_filename(name)})
        result = restore_export(save_path, archive)
        invalidate_read_cache(save_path)
        return result

    if action == "problem_report":
        from .problem_report import create_problem_report
        chosen = resolve_app_save_path(saves, payload) if (payload.get("save_path") or payload.get("save_name")) else None
        return create_problem_report(root_path, saves, payload, chosen)

    save_path = resolve_app_save_path(saves, payload)
    if action == "league_changes":
        # PASS61-STALE: what moved in the league since the counter a screen was drawn at (league_changes.py). Cheap: the
        # journal is kept in memory after each write, and names come from the base league (no save is read).
        from .league_changes import changes_since, saw
        saw(save_path)
        return changes_since(data, save_path, payload.get("since"))
    if save_path.exists() and action not in {"export_save", "recover_save"}:
        from .baselines import baseline_for_save

        data = baseline_for_save(data, _baseline_fields(save_path))
    if action == "export_save":
        return {"filename": f"{safe_filename(save_path.stem)}.nbagm.zip", "archive_base64": base64.b64encode(create_export(save_path)).decode("ascii")}
    if action == "recover_save":
        with save_lock(save_path):
            version = payload.get("version")
            result = restore_checkpoint(save_path, str(version)) if version else recover_previous_save(save_path)
            invalidate_read_cache(save_path)
            return result
    if action in MUTATING_ACTIONS:
        with save_lock(save_path):
            # A mutating request may build and return the replacement dashboard
            # snapshot itself. Clear the old revision before dispatch so that
            # fresh snapshot remains available to follow-up modal reads.
            invalidate_read_cache(save_path)
            from .save import action_runtime_scope
            with action_runtime_scope():
                result = dispatch_save_action(action, payload, root_path, data, save_path)
            from .league_changes import saw
            saw(save_path)  # PASS61-STALE: the league as this answer left it (it held the lock: nothing else wrote)
            return result
    # A trade-talk move (and a call you place, trade_call) writes the save (an accepted deal changes the league) but keeps its league for the next reply,
    # so it is not on the mutating list (that would drop the kept league). It holds the save's lock all the same: it
    # read the save outside the lock, and a real-time-clock day landing between its read and its write was lost
    # (PASS1-1213).
    # PASS6-PLAN: a pocket write changes only the save's trade_pocket and keeps the league it read (trade_pocket.py),
    # so it is not on the mutating list either; it holds the lock the same way. PASS6-NEGO: so does a real offer.
    if action in {"dashboard_snapshot", "team_assets", "player_card", "prospect_card", "coach_card", "free_agency_room", "team_wants", "sim_recap", "trade_talk", "trade_call", "trade_off_market",
                  "trade_pocket_save", "trade_pocket_update", "trade_pocket_remove", "make_trade_offer"}:
        with save_lock(save_path):
            result = dispatch_save_action(action, payload, root_path, data, save_path)
            from .league_changes import saw
            saw(save_path)  # PASS61-STALE: the league this answer was computed on, its own trade included
            return result
    from .league_changes import saw
    saw(save_path)  # PASS61-STALE: a read: the league as it began (a move landing during it makes it look older, never newer)
    return dispatch_save_action(action, payload, root_path, data, save_path)


# Team-control actions refused while the user is between jobs (job_market.py).
BETWEEN_JOBS_BLOCKED = {
    "set_rotation_minutes", "set_minutes_plan", "rotation_plan", "coach_handover", "set_starting_five", "set_player_rest", "set_pair_preference", "set_rest_override", "apply_trade", "apply_trade_candidate",
    "submit_free_agent_offer", "submit_extension_offer", "contract_talks_act", "waive_player", "buyout_player",
    "claim_waiver", "decide_option", "qualifying_offer", "offer_sheet_decision", "hire_staff", "fire_staff",
    "negotiate_staff", "resolve_staff_retention", "set_team_block", "two_way_sign", "two_way_release",
    "two_way_convert", "two_way_qualifying_offer", "camp_invite", "camp_to_two_way", "submit_roster",
    "fill_roster_minimum", "respond_user_trade_offer", "draft_apply_current", "renounce_cap_hold", "apply_contract",
    "sign_and_trade_quote", "make_trade_offer", "draft_accept_offer", "set_training_focus",
}

MUTATING_ACTIONS = {
    "set_training_focus",
    "owner_choose_plan",
    "owner_talk",
    "job_offer_answer",
    "job_skip_ahead",
    "advance_save",
    "advance_re_signing",
    "advance_free_agency",
    "apply_contract",
    "submit_extension_offer",
    "contract_talks_act",
    "player_talk_answer",
    "apply_trade",
    "apply_trade_candidate",
    "draft_apply_current",
    "draft_accept_offer",
    "draft_reveal_lottery",
    "draft_sim_all",
    "draft_sim_to_user",
    "fantasy_draft_pick",
    "fantasy_draft_sim_one",
    "fantasy_draft_sim_all",
    "fantasy_draft_sim_to_user",
    "fantasy_draft_watchlist",
    "fire_staff",
    "hire_staff",
    "negotiate_staff",
    "process_ai_actions",
    "respond_user_trade_offer",
    "resolve_staff_retention",
    "waive_player",
    "buyout_player",
    "claim_waiver",
    "set_rotation_minutes",
    "set_minutes_plan",
    "rotation_plan",
    "coach_handover",
    "set_player_rest",
    "set_pair_preference",
    "set_rest_override",
    "set_team_block",
    "set_team_wants",
    "acknowledge_team_wants",
    "set_starting_five",
    "simulate_playoff_all",
    "simulate_playoff_game",
    "simulate_playoff_round",
    "submit_free_agent_offer",
    "renounce_cap_hold",
    "decide_option",
    "qualifying_offer",
    "offer_sheet_decision",
    "update_game_settings",
    "season_slideshow",
    "season_slideshow_seen",
}


def runtime_status(root: Path, save_dir: Path) -> dict[str, Any]:
    return {
        "protocol_version": APP_ACTION_PROTOCOL_VERSION,
        "engine": "nba_gm_data",
        "root": str(root),
        "save_dir": str(save_dir),
        "runtime": {
            "python_embeddable": True,
            "macos_standalone_target": True,
            "ios_standalone_target": True,
            "requires_remote_backend": False,
        },
        "actions": sorted(
            {
                "runtime_status",
                "diagnostic_runtime",
                "teams",
                "list_saves",
                "league_changes",
                "create_save",
                "export_save",
                "restore_save",
                "recover_save",
                "home",
                "dashboard_snapshot",
                "save_status",
                "team_dashboard",
                "team_assets",
                "standings",
                "dashboard-summary-leaders",
                "dashboard_summary_leaders",
                "dashboard_trends",
                "league_leaders",
                "league_traits",
                "league_events",
                "player_finder",
                "manual_figures",
                "team_wants",
                "player_card",
                "prospect_card",
                "coach_card",
                "social_feed",
                "calendar",
                "development_projection",
                "league_outlook",
                "box_score",
                "morale",
                "free_agents",
                "free_agency_room",
                "submit_free_agent_offer",
                "free_agent_offer_quote",
                "renounce_cap_hold",
                "offseason_checklist",
                "decide_option",
                "qualifying_offer",
                "offer_sheet_decision",
                "two_way_sign",
                "two_way_release",
                "two_way_convert",
                "two_way_qualifying_offer",
                "camp_invite",
                "camp_to_two_way",
                "submit_roster",
                "fill_roster_minimum",
                "scout_calls",
                "set_training_focus",
                "sign_and_trade_options",
                "sign_and_trade_quote",
                "sign_and_trade_submit",
                "advance_free_agency",
                "staff_market",
                "staff_room",
                "staff_retention_room",
                "negotiate_staff",
                "hire_staff",
                "fire_staff",
                "resolve_staff_retention",
                "draft_board",
                "draft_room",
                "draft_apply_current",
                "draft_offers",
                "draft_accept_offer",
                "draft_sim_current",
                "draft_sim_to_user",
                "draft_sim_all",
                "fantasy_draft_room",
                "fantasy_draft_pick",
                "fantasy_draft_sim_one",
                "fantasy_draft_sim_to_user",
                "fantasy_draft_sim_all",
                "fantasy_draft_watchlist",
                "playoff_room",
                "playoff_matchup",
                "playoff_leaders",
                "playoff_injuries",
                "simulate_playoff_all",
                "simulate_playoff_game",
                "simulate_playoff_round",
                "evaluate_trade",
                "find_trade",
                "find_trade_for_assets",
                "apply_trade_candidate",
                "make_trade_offer",
                "user_trade_offers",
                "respond_user_trade_offer",
                "roster_cutdown",
                "waive_player",
                "buyout_player",
                "claim_waiver",
                "waiver_room",
                "set_rotation_minutes",
                "preview_minutes_plan",
                "set_minutes_plan",
                "rotation_plan",
                "coach_desk",
                "coach_handover",
                "set_player_rest",
                "set_rest_override",
                "set_team_block",
                "set_team_wants",
                "acknowledge_team_wants",
                "set_starting_five",
                "apply_contract",
                "extension_room",
                "submit_extension_offer",
                "contract_talks_room",
                "contract_talks_act",
                "contract_promises",
                "contract_talks_quote",
                "contract_comparables",
                "player_talk",
                "player_talk_answer",
                "narrative_settings",
                "advance_save",
                "sim_recap",
                "apply_trade",
                "process_ai_actions",
                "update_game_settings",
            }
        ),
    }


def teams_payload(canonical: dict[str, Any]) -> dict[str, Any]:
    teams = []
    for team in sorted(canonical.get("teams", []), key=lambda item: str(item.get("abbrev") or "")):
        teams.append(
            {
                "id": team.get("id"),
                "abbrev": team.get("abbrev"),
                "name": team.get("name") or team.get("full_name") or team.get("abbrev"),
                "city": team.get("city"),
            }
        )
    return {"teams": teams}


def load_app_canonical(root: Path) -> dict[str, Any]:
    json_path = root / "data" / "canonical" / JSON_FILENAME
    if json_path.exists():
        canonical = load_universe_json(json_path)
    else:
        canonical = to_plain(build_universe(root))
        # CONTRACT-TERMS: the same evidence-based contract history as the stored file (see load_universe_json).
        from .contract_history import apply_contract_history
        apply_contract_history(canonical, root)
    enrich_player_external_metadata(canonical.get("players") or [], load_player_external_metadata(root))
    apply_headshot_link_overrides(canonical.get("players") or [], root)
    apply_birthdate_overrides(canonical.get("players") or [], root)
    canonical["_allow_internal_caches"] = True
    canonical["_baseline_directory"] = str(root / "data/canonical/baselines")
    return canonical


# The start screen's row for each save, by file stamp (LOAD-SPEED). Listing read every save in full on each page load
# (0.6-0.9 s for five saves); a save is only replaced by a rename, so a changed save has a new stamp and is read again.
_SAVE_LIST_ROWS: dict[str, tuple[tuple[int, ...], dict[str, Any]]] = {}


def _save_list_stamp(path: Path) -> tuple[int, ...] | None:
    try:
        st = path.stat()
    except OSError:
        return None
    return (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns)


def list_saves(save_dir: Path) -> dict[str, Any]:
    saves = []
    paths = set(save_dir.glob("*.json"))
    # A lost manifest must remain discoverable through its previous snapshot.
    paths.update(path.with_name(path.name.removesuffix(".previous.nbagm.zip")) for path in save_dir.glob("*.json.previous.nbagm.zip"))
    for archive in save_dir.glob("*.json.backup-*.nbagm.zip"):
        kept = CHECKPOINT_NAME.match(archive.name)
        if kept:
            paths.add(archive.with_name(kept.group("save")))
    for path in sorted(paths):
        try:
            path = resolve_app_save_path(save_dir, {"save_path": str(path.absolute())})
        except AppActionError:
            # Never inspect a manifest or recovery archive outside this directory.
            continue
        recovery_available = previous_backup_path(path).is_file()
        versions = list_checkpoints(path)
        stamp = _save_list_stamp(path)
        known = _SAVE_LIST_ROWS.get(str(path))
        if stamp is not None and known is not None and known[0] == stamp:
            saves.append({**known[1], "recovery_available": recovery_available, "versions": versions})
            continue
        try:
            save = load_save(path)
            save = ensure_league_save_defaults(save)
        except Exception as exc:
            saves.append({"path": str(path), "name": path.stem, "status": "unreadable", "error": str(exc), "recovery_available": recovery_available, "versions": versions})
            continue
        row = {
            "path": str(path),
            "name": path.stem,
            "status": "ok",
            "save_id": save.get("meta", {}).get("id"),
            "team": save.get("meta", {}).get("user_team_abbrev"),
            "season": save.get("meta", {}).get("season"),
            "current_date": save.get("state", {}).get("current_date"),
            "phase": save.get("state", {}).get("phase"),
            "ai_difficulty": save.get("meta", {}).get("ai_difficulty"),
        }
        if stamp is not None and stamp == _save_list_stamp(path):
            _SAVE_LIST_ROWS[str(path)] = (stamp, row)
        saves.append({**row, "recovery_available": recovery_available, "versions": versions})
    return {"save_count": len(saves), "saves": saves}


def warm_recent_save(root: Path, save_dir: Path, canonical: dict[str, Any]) -> str | None:
    """Open the most recently played save once, in the background, when the server starts (LOAD-SPEED).

    The first save opened on a just-started server waited on one-time work (rating tables, trade values, the draft
    board): about 14 s before Home could draw. This does that work while the page is still loading, for the save most
    likely to be opened (the newest file). A read like the page's own first request: nothing is written, and the
    page's request for the same save joins this one instead of starting its own. Returns the save warmed."""
    candidates = []
    for path in save_dir.glob("*.json"):
        if path.name.startswith("."):
            continue
        stamp = _save_list_stamp(path)
        if stamp is not None:
            candidates.append((stamp[3], path))
    if not candidates:
        return None
    path = max(candidates)[1]
    try:
        save = load_save(path)
    except Exception:  # noqa: BLE001 - an unreadable save is the page's to report
        return None
    from .save import is_league_save
    if not is_league_save(save) or (save.get("fantasy_draft_state") or {}).get("status") == "in_progress":
        return None
    # The page's first request when the save opens (app-sim.js loadDashboardSnapshot): the same cached answer.
    dispatch_app_action("dashboard_snapshot", {"save_path": str(path), "leader_limit": 9, "prospect_limit": 8},
                        root=root, save_dir=save_dir, canonical=canonical)
    # The draft board on Home's Roster screen: only the board before draft night, which only reads. Draft night can
    # set up the live draft (a write), so that is left to the page.
    year = current_draft_year(save)
    if (str((save.get("state") or {}).get("phase") or "") != "draft"
            and not draft_started_for_year(save.get("draft_state") or {}, year)):
        dispatch_app_action("draft_room", {"save_path": str(path), "seed": 7},
                            root=root, save_dir=save_dir, canonical=canonical)
    # The fit panel's league tables (FIT-1213): about 4 s the first time a Fit button is pressed otherwise.
    from .pair_fit import warm as warm_pair_fit
    warm_pair_fit(root)
    return str(path)


def create_save_action(root: Path, canonical: dict[str, Any], save_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    team_query = str(payload.get("team") or "GSW")
    seed = payload.get("seed")
    if team_query.lower() == "random":
        team_query = random_team_abbrev(canonical, None if seed is None else int(seed))
    seed_int = int(seed if seed is not None else random.SystemRandom().randint(1, 2_147_483_647))
    team = resolve_team(canonical, team_query)
    save_name = payload.get("save_name") or f"{team['abbrev'].lower()}_{seed_int}"
    save_path = resolve_app_save_path(save_dir, {"save_name": safe_filename(str(save_name))})
    with save_lock(save_path):
        ensure_new_save_path(save_path)
        return _create_save_action_at_path(root, canonical, save_path, payload, team, seed_int)


def _create_save_action_at_path(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any], team: dict[str, Any], seed_int: int) -> dict[str, Any]:
    save = create_league_save(
        root,
        canonical,
        team["abbrev"],
        save_path,
        seed=seed_int,
        ai_difficulty=str(payload.get("ai_difficulty") or "normal"),
        game_mode=str(payload.get("game_mode") or "standard"),
        ratings_model=str(payload.get("ratings_model") or "inputs_v1"),
    )
    ensure_game_settings(save)
    # OWNER-JOB-REPUTATION: your name in the table of general managers, and the owner-and-job switch. The switch is
    # chosen here only: update_game_settings ignores it, so owners cannot be turned off (or on) mid-save.
    if str(payload.get("gm_name") or "").strip():
        save["meta"]["gm_name"] = str(payload["gm_name"]).strip()[:40]
    if "owner_job" in payload:
        save["game_settings"]["owner_job"] = bool(payload.get("owner_job"))
    # Chosen at creation (user, 2026-12-08): update_game_settings no longer changes it from the GUI.
    if "players_speak_up" in payload:
        save["game_settings"]["players_speak_up"] = bool(payload.get("players_speak_up"))
    if save.get("general_managers") and save["meta"].get("gm_name"):
        save["general_managers"]["people"]["gm_user"]["name"] = save["meta"]["gm_name"]
    if (save.get("fantasy_draft_state") or {}).get("status") == "in_progress":
        save["state"]["phase"] = "fantasy_draft"
        save["state"]["legal_actions"] = ["fantasy_draft_pick"]
    else:
        save["state"]["legal_actions"] = save_legal_actions_for_date(save, save["state"]["current_date"])
    write_save(save_path, save)
    return {
        "status": "created",
        "save_path": str(save_path),
        "save": save_status(root, canonical, save_path),
        "game_settings": save.get("game_settings", {}),
    }


# Answers that are big and can hold no coach, so they are not searched for one. tests/test_coach_market.py checks that.
NO_STAFF_ACTIONS = frozenset({"player_finder"})


# Pages that only read the save and always give the same answer until it changes: the answer is kept with the read
# context, which is thrown away with every change of the save, so opening one again costs nothing.
KEPT_READS = frozenset({"player_finder", "roster_cutdown", "league_leaders", "league_traits", "extension_room"})
_KEPT_READS_LIMIT = 40


def _kept_read(action: str, payload: dict[str, Any], root: Path, canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    context = dashboard_read_context(canonical, save_path)
    kept = context.setdefault("kept_reads", {})
    key = (action, json.dumps(payload, sort_keys=True, default=str))
    if key not in kept:
        result = _dispatch_save_action(action, payload, root, canonical, save_path)
        if save_file_revision(save_path) != context["revision"]:
            return result
        _cache_put(kept, key, result, _KEPT_READS_LIMIT)
        return result
    return kept[key]


def dispatch_save_action(action: str, payload: dict[str, Any], root: Path, canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    # An unproven coach's exact ratings never leave the server (PASS83-COACH-MARKET).
    result = (_kept_read if action in KEPT_READS else _dispatch_save_action)(action, payload, root, canonical, save_path)
    return result if action in NO_STAFF_ACTIONS else veil_payload(result)


def _dispatch_save_action(action: str, payload: dict[str, Any], root: Path, canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    if action in MUTATING_ACTIONS:
        gate_save = ensure_league_save_defaults(load_save(save_path), canonical)
        if action in BETWEEN_JOBS_BLOCKED and (gate_save.get("meta") or {}).get("out_of_work"):
            # OWNER-JOB-REPUTATION: between jobs there is no team to run (the old one has a new general manager).
            return {"status": "blocked", "reason": "You are between jobs: your old team has a new general manager."}
        if (gate_save.get("fantasy_draft_state") or {}).get("status") == "in_progress":
            allowed = {
                "fantasy_draft_pick",
                "fantasy_draft_sim_one",
                "fantasy_draft_sim_to_user",
                "fantasy_draft_sim_all",
                "fantasy_draft_watchlist",
                "update_game_settings",
            }
            if action not in allowed:
                raise AppActionError("Complete the fantasy draft before using the rest of the front office.")
    if action == "save_status":
        return {"save": save_status(root, canonical, save_path), "game_settings": current_game_settings(canonical, save_path)}
    if action == "home":
        return home_payload(root, canonical, save_path)
    if action == "dashboard_snapshot":
        return dashboard_snapshot_payload(root, canonical, save_path, payload)
    if action == "team_page":
        return team_page_payload(root, canonical, save_path, payload)
    if action == "team_identity":
        return team_identity_payload(root, canonical, save_path, payload)
    if action == "team_dashboard":
        team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
        result = team_dashboard(root, canonical, save_path, team)
        read = team_front_office_read(canonical, save_path, team)
        if read is not None:
            result["front_office_read"] = read
        return result
    if action == "fantasy_draft_room":
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
        write_save(save_path, save)
        return fantasy_room_view(canonical, save, team)
    if action == "fantasy_draft_pick":
        return fantasy_draft_pick_action(canonical, save_path, payload)
    if action == "fantasy_draft_sim_one":
        return fantasy_draft_sim_one_action(canonical, save_path, payload)
    if action == "fantasy_draft_sim_to_user":
        return fantasy_draft_sim_to_user_action(canonical, save_path, payload)
    if action == "fantasy_draft_sim_all":
        return fantasy_draft_sim_all_action(canonical, save_path, payload)
    if action == "fantasy_draft_watchlist":
        return fantasy_draft_watchlist_action(canonical, save_path, payload)
    if action == "team_assets":
        return team_assets_payload(canonical, save_path, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    if action == "set_team_block":
        return set_team_block_action(canonical, save_path, payload)
    if action in {"team_wants", "set_team_wants", "acknowledge_team_wants"}:
        return team_wants_action(canonical, save_path, payload, action)
    if action == "standings":
        return league_standings(canonical, save_path)
    if action in {"dashboard_summary_leaders", "dashboard-summary-leaders"}:
        return dashboard_summary_leaders_payload(canonical, save_path, limit=int(payload.get("limit") or 10))
    if action == "trade_team_impact":
        return trade_team_impact_payload(canonical, save_path, payload)
    if action == "trade_forecast":        # the Trade Room's team numbers, league rank and minutes after a deal
        from .trade_forecast import trade_forecast_payload
        context = dashboard_read_context(canonical, save_path)
        league = transaction_read_active(context)
        found = trade_forecast_payload(canonical, context, league, payload)
        from .trade_forecast import trade_cap_note
        return {**found, "cap_note": cap_note_or_none(lambda: trade_cap_note(league, context["save"], payload))}
    if action == "trade_locker_note":     # PASS7: what the room is likely to make of the trade (trade room side panel)
        return trade_locker_note_payload(canonical, save_path, payload)
    if action == "home_storylines":
        return home_storylines_payload(canonical, save_path, context=dashboard_read_context(canonical, save_path))
    if action == "trade_history":  # TRADE-REGRADES: League > Trades
        from .trade_report_cards import trade_history_payload; return trade_history_payload(canonical, load_save(save_path))
    if action == "record_book":
        return record_book_payload(canonical, save_path)
    if action == "general_managers":
        return general_managers_payload(canonical, save_path)
    if action == "owner_job":
        return owner_job_payload(canonical, save_path)
    if action == "owner_choose_plan":
        return owner_choose_plan_action(canonical, save_path, payload)
    if action == "owner_talk":
        return owner_talk_action(canonical, save_path, payload)
    if action == "job_offer_answer":
        return job_offer_answer_action(canonical, save_path, payload)
    if action == "job_skip_ahead":
        from .job_market import skip_ahead
        return skip_ahead(root, canonical, save_path, dispatch_save_action, int(payload.get("seed") or 1))
    if action == "team_outlook":
        return team_outlook_payload(canonical, save_path, [str(value) for value in payload.get("player_ids") or []])
    if action == "team_injury_risk":
        return team_injury_risk_payload(canonical, save_path, [str(value) for value in payload.get("player_ids") or []])
    if action == "player_outlook":
        return player_outlook_payload(canonical, save_path, str(payload.get("player_id") or ""))
    if action == "player_closest":
        return player_closest_payload(canonical, save_path, str(payload.get("player_id") or ""))
    if action == "dashboard_trends":
        return dashboard_trends_payload(canonical, save_path, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    if action == "league_leaders":
        return league_leaders(canonical, save_path, stat=str(payload.get("stat") or "points"), limit=int(payload.get("limit") or 20))
    if action == "league_traits":
        return league_traits_payload(canonical, save_path, trait=str(payload.get("trait") or "overall"), limit=int(payload.get("limit") or 80))
    if action == "player_finder":
        return player_finder_payload(canonical, save_path)
    if action == "manual_figures":
        from .manual_figures import manual_figures
        return manual_figures(load_save(save_path))
    if action == "player_card":
        return player_card_payload(canonical, save_path, str(payload.get("player_id") or payload.get("id") or ""))
    if action == "prospect_card":
        return prospect_card_payload(canonical, save_path, str(payload.get("prospect_id") or ""), str(payload.get("year") or ""))
    if action == "coach_card":
        context = dashboard_read_context(canonical, save_path)
        from .coach_cards import coach_card_details
        staff = context['save'].get('staff_slots', [])
        coach = next((row for row in staff if str(row.get('id')) == str(payload.get('staff_id') or '')), None)
        if coach is None:   # a candidate on the market: the same card, from the keep-or-replace list
            from .staff import staff_candidate_by_id
            coach = staff_candidate_by_id(canonical, context['save'], str(payload.get('staff_id') or '')) or None
        if coach is None:
            raise AppActionError('That coach is no longer available.')
        details = coach_card_details(coach, staff)
        if str(coach.get('slot') or coach.get('role_preference') or coach.get('role') or '') == 'scouting_lead':
            active = transaction_read_active(context)
            team = resolve_team(active, user_team_abbrev(canonical, save_path))
            calls = scout_calls.card(active, context['save'], team['id'], coach, save_path)
            if calls:
                details['calls'] = calls
        if str(coach.get('slot') or '') == 'development_lead':
            active = transaction_read_active(context)
            team = resolve_team(active, user_team_abbrev(canonical, save_path))
            mine = training_focus.team_lead(context['save'], team['id'])
            if mine and mine.get('id') == coach.get('id'):   # your own lead, not a candidate or a rival's
                details['projects'] = training_focus.card(active, context['save'], team['id'])
        return details
    if action == "league_events":
        return league_events_view(
            canonical,
            save_path,
            limit=int(payload.get("limit") or 25),
            kind=payload.get("kind"),
            major_only=bool(payload.get("major_only", False)),
            recent_days=payload.get("recent_days"),
        )
    if action == "social_feed":
        team = payload.get("team") or user_team_abbrev(canonical, save_path)
        return social_feed_view(canonical, save_path, str(team), limit=int(payload.get("limit") or 12))
    if action == "calendar":
        return calendar_view(root, canonical, save_path, from_date=payload.get("from_date"), through_date=payload.get("through_date"))
    if action == "development_projection":
        return development_projection_view(canonical, save_path, str(payload.get("team") or user_team_abbrev(canonical, save_path)),
                                           int(payload.get("years") or 3))
    if action == "league_outlook":
        return league_outlook_view(canonical, save_path)
    if action == "box_score":
        return box_score_view(canonical, save_path, str(payload["game_id"]))
    if action == "morale":
        return morale_report(canonical, save_path, payload.get("team"))
    if action == "free_agents":
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        active = with_transaction_context(canonical_with_save(canonical, save))
        report = free_agents_report(active, team_query=payload.get("team"), position=payload.get("position"))
        for candidate in report.get("candidates", []):
            player_id = str(candidate.get("player_id") or "")
            if player_id:
                candidate["ratings"] = player_display_attribute_summary(active, player_id)
        if payload.get("include_current"):
            retired_ids = {str(player_id) for player_id in save.get("retired_player_ids", [])}
            free_agent_ids = {str(player_id) for player_id in save.get("free_agent_player_ids", [])}
            players_by_id = {
                str(player.get("id") or ""): player
                for player in active.get("players", [])
                if player.get("id")
            }
            unsigned_ids = free_agent_ids | {
                player_id
                for player_id, player in players_by_id.items()
                if not player.get("team_id")
            }
            report_by_id = {
                str(candidate.get("player_id") or candidate.get("id") or ""): candidate
                for candidate in report.get("candidates", [])
            }
            report["candidates"] = [
                candidate
                for candidate in report.get("candidates", [])
                if str(candidate.get("player_id") or candidate.get("id") or "") not in unsigned_ids
                and players_by_id.get(str(candidate.get("player_id") or candidate.get("id") or ""), {}).get("team_id")
            ]
            report["candidate_count"] = len(report["candidates"])
            current_candidates: list[dict[str, Any]] = []
            for player in active.get("players", []):
                player_id = str(player.get("id") or "")
                if not player_id or player_id in retired_ids:
                    continue
                if player_id not in unsigned_ids:
                    continue
                entry = dict(report_by_id.get(player_id) or {})
                entry.update({
                    "id": player_id,
                    "player_id": player_id,
                    "name": player.get("name") or entry.get("name") or "Unknown",
                    "team_id": None,
                    "team_abbrev": None,
                    "position": player.get("position"),
                    "age": player.get("age"),
                    "minutes_projection": display_minutes_projection(player),
                    "ratings": player_display_attribute_summary(active, player_id),
                    "current_free_agent": True,
                })
                if not entry.get("projected_aav_millions"):
                    entry["projected_aav_millions"] = round(
                        max(1.8, display_minutes_projection(player) * 0.45),
                        2,
                    )
                current_candidates.append(entry)
            current_candidates.sort(
                key=lambda candidate: (
                    float((candidate.get("ratings") or {}).get("overall") or 0.0),
                    float(candidate.get("projected_aav_millions") or 0.0),
                    str(candidate.get("name") or ""),
                ),
                reverse=True,
            )
            report["current_candidates"] = current_candidates
            report["current_candidate_count"] = len(current_candidates)
        limit = payload.get("limit")
        if limit:
            report["candidates"] = report.get("candidates", [])[: int(limit)]
            if "current_candidates" in report:
                report["current_candidates"] = report["current_candidates"][: int(limit)]
        return report
    if action == "free_agency_room":
        team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
        seed = int(payload.get("seed") or 1)
        context = dashboard_read_context(canonical, save_path)
        save = context["save"]
        phase = str((save.get("state") or {}).get("phase") or "")
        market_state = save.get("free_agency_state") or {}
        from .play import free_agency_ai_day_processed

        if phase in {"re_signing", "free_agency"} and (
            market_state.get("season") != save.get("meta", {}).get("season")
            or (
                phase == "free_agency"
                and market_state.get("status") != "completed"
                and not free_agency_ai_day_processed(market_state)
            )
        ):
            from .play import initialize_free_agency_market

            initialize_free_agency_market(canonical, save_path, team, seed)
            invalidate_read_cache(save_path)
            context = dashboard_read_context(canonical, save_path)
        phase_key = ("free_agency_room", team, seed)
        cached = context.setdefault("phase_payloads", {}).get(phase_key)
        if cached is None:
            cached = free_agency_room_payload(
                canonical,
                save_path,
                team,
                seed,
                prepared_save=context["save"],
                prepared_active=context["active"],
            )
            context["phase_payloads"][phase_key] = cached
        return cached
    if action == "extension_room":
        return extension_room_payload(canonical, save_path, str(payload.get("team") or user_team_abbrev(canonical, save_path)), payload.get("player_id"), _shared=True)
    if action == "submit_extension_offer":
        return submit_extension_offer_action(root, canonical, save_path, payload)
    if action == "contract_talks_room":
        return contract_talks_room_action(canonical, save_path, payload)
    if action == "contract_talks_act":
        return contract_talks_act_action(root, canonical, save_path, payload)
    if action == "contract_talks_quote":
        return contract_talks_quote_action(canonical, save_path, payload)
    if action == "contract_comparables":
        return contract_comparables_action(canonical, save_path, payload)
    if action == "contract_promises":
        return contract_promises_action(canonical, save_path, payload)
    if action == "player_talk":
        return player_talk_action(canonical, save_path, payload)
    if action == "player_talk_answer":
        return player_talk_answer_action(canonical, save_path, payload)
    if action == "submit_free_agent_offer":
        return submit_free_agent_offer_action(canonical, save_path, payload)
    if action == "free_agent_offer_quote":
        return free_agent_offer_quote_action(canonical, save_path, payload)
    if action == "renounce_cap_hold":
        return renounce_cap_hold_action(canonical, save_path, payload)
    if action == "offseason_checklist":
        return offseason_checklist_action(canonical, save_path, payload)
    if action == "decide_option":
        return decide_option_action(canonical, save_path, payload)
    if action == "qualifying_offer":
        return qualifying_offer_action(canonical, save_path, payload)
    if action == "offer_sheet_decision":
        return offer_sheet_decision_action(canonical, save_path, payload)
    if action in ROSTER_EDGE_ACTIONS:
        # FA-REAL slice 4: two-way contracts, camp deals, the opening roster and sign-and-trades.
        return roster_edge_action(action, root, canonical, save_path, payload)
    if action == "advance_re_signing":
        return advance_re_signing_action(canonical, save_path, payload, root)
    if action == "advance_free_agency":
        return advance_free_agency_action(canonical, save_path, payload, root)
    if action == "staff_market":
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        return staff_market_report(canonical, save, slot=payload.get("slot"), limit=payload.get("limit"))
    if action == "staff_room":
        return staff_room_payload(canonical, save_path, str(payload.get("team") or user_team_abbrev(canonical, save_path)), slot=payload.get("slot"), limit=payload.get("limit"))
    if action == "staff_retention_room":
        return staff_retention_room_payload(canonical, save_path, payload.get("window_id"))
    if action == "scout_calls":
        return scout_calls_action(canonical, save_path, payload)
    if action == "set_training_focus":
        return set_training_focus_action(canonical, save_path, payload)
    if action == "negotiate_staff":
        return negotiate_staff_action(canonical, save_path, payload)
    if action == "hire_staff":
        return hire_staff_action(canonical, save_path, str(payload["negotiation_id"]))
    if action == "fire_staff":
        return fire_staff_action(canonical, save_path, payload)
    if action == "resolve_staff_retention":
        return resolve_staff_retention_action(canonical, save_path, payload)
    if action == "draft_board":
        context = dashboard_read_context(canonical, save_path)
        active, save = context["active"], context["save"]
        team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
        board = draft_board_report(active, team["id"], str(payload.get("year") or current_draft_year(save)), limit=payload.get("limit"))
        return enrich_draft_board_scouting(active, save, team["id"], board)
    if action == "draft_room":
        context = dashboard_read_context(canonical, save_path)
        team = str(payload.get("team") or context["save"].get("meta", {}).get("user_team_abbrev") or "GSW")
        year = str(payload.get("year") or current_draft_year(context["save"]))
        seed = int(payload.get("seed") or 1)
        existing_state = context["save"].get("draft_state") or {}
        phase = str((context["save"].get("state") or {}).get("phase") or "")
        if phase == "draft" and (not (
            existing_state.get("year") == year
            and existing_state.get("status") in {"in_progress", "completed"}
            and existing_state.get("draft")
        ) or draft_owners_changed(context["save"])):
            from .play import ensure_live_draft_state

            ensure_live_draft_state(canonical, save_path, year, seed)
            invalidate_read_cache(save_path)
            context = dashboard_read_context(canonical, save_path)
        phase_key = ("draft_room", team, year, seed)
        cached = context.setdefault("phase_payloads", {}).get(phase_key)
        if cached is None:
            # Two asks at once share one build (LOAD-SPEED). The league's own lock: the lottery note adds trade values
            # to the shared league in place, as transaction_read_active does, so the two must not run side by side.
            with _context_build_lock(context):
                cached = context["phase_payloads"].get(phase_key)
                if cached is None:
                    cached = draft_room_payload(
                        canonical,
                        save_path,
                        team,
                        year,
                        seed,
                        prepared_save=context["save"],
                        prepared_active=context["active"],
                    )
                    context["phase_payloads"][phase_key] = cached
        return cached
    if action == "draft_reveal_lottery":
        return draft_reveal_lottery_action(canonical, save_path, payload)
    if action == "draft_lottery_event":
        return draft_lottery_event_action(canonical, save_path, payload)
    if action == "draft_apply_current":
        return draft_apply_current_action(canonical, save_path, payload)
    if action == "draft_offers":
        return draft_offers_action(canonical, save_path, payload)
    if action == "draft_accept_offer":
        return draft_accept_offer_action(canonical, save_path, payload)
    if action == "draft_sim_current":
        return draft_sim_current_action(canonical, save_path, payload)
    if action == "draft_sim_to_user":
        return draft_sim_action(canonical, save_path, payload, mode="to_user")
    if action == "draft_sim_all":
        return draft_sim_action(canonical, save_path, payload, mode="all")
    if action == "playoff_room":
        return playoff_room_payload(canonical, save_path)
    if action == "playoff_matchup":
        # Its own request, after the bracket is drawn: five pools take longer to work out than the whole bracket.
        return {"matchup": playoff_matchup(canonical, ensure_league_save_defaults(load_save(save_path), canonical))}
    if action == "playoff_injuries":
        return playoff_injuries_payload(canonical, save_path)
    if action == "playoff_leaders":
        return playoff_leaders_payload(canonical, save_path, stat=str(payload.get("stat") or "points"), limit=int(payload.get("limit") or 10))
    if action == "simulate_playoff_all":
        return simulate_playoff_action(canonical, save_path, root, int(payload.get("seed") or 1), mode="all")
    if action == "simulate_playoff_game":
        return simulate_playoff_action(canonical, save_path, root, int(payload.get("seed") or 1), mode="game")
    if action == "simulate_playoff_round":
        return simulate_playoff_action(canonical, save_path, root, int(payload.get("seed") or 1), mode="round")
    if action == "find_trade":
        active = active_canonical(canonical, save_path)
        report = find_trade(
            active,
            str(payload["player"]),
            str(payload.get("for_team") or user_team_abbrev(canonical, save_path)),
            limit=int(payload.get("limit") or 10),
            seed=int(payload.get("seed") or 1),
        )
        return enhance_trade_finder_report(active, report, save_path)
    if action == "find_trade_for_assets":
        active = transaction_read_active(dashboard_read_context(canonical, save_path))   # a search only reads
        from .trade_pick_terms import compile_pick_rules, attach_compiled_rules
        seller = str(payload.get("seller_team") or user_team_abbrev(canonical, save_path))
        user = str(payload.get("for_team") or user_team_abbrev(canonical, save_path))
        recipient = user if resolve_team(active,seller)['id'] != resolve_team(active,user)['id'] else payload.get('buyer_team')
        rules = payload.get('pick_rules') or []
        active, assets, terms = compile_pick_rules(active,rules,[{'team':seller,'recipient':recipient,'assets':payload.get('assets') or []}])
        report = find_trade_for_assets(
            active,
            seller, assets[0], user,
            limit=int(payload.get("limit") or 10),
            seed=int(payload.get("seed") or 1),
            buyer_team=str(payload["buyer_team"]) if payload.get("buyer_team") else None,
            three_team=not terms,  # a pick condition is written for a two-team deal
            give_away=bool(payload.get("give_away")),  # "Just get rid of it": offers below the package's value too
            # TRADE-ANYTHING-ELSE: offers good on value that break one fixable rule, shown apart from the legal ones
            near_legal=bool(payload.get("near_legal")) and not terms and not payload.get("give_away"),
        )
        if terms:
            report['candidates'] = [attach_compiled_rules(c,terms,rules,int(payload.get('seed') or 1)) for c in report.get('candidates',[])]
        if report.get("unavailable"):
            # The day each one can be moved (UI notes Dec 11: "say when he can be moved"), from the same reading of the
            # rules the near-legal offers use (trade_near_legal.tradable_from); None when no date applies.
            today = str((active.get("meta") or {}).get("current_date") or CANONICAL_START_DATE)
            report["unavailable_from"] = trade_finder_unavailable_from(active, assets[0], today)
        return enhance_trade_finder_report(active, report, save_path)
    if action == "evaluate_trade":
        # PASS6-NEGO: the Builder's Check is private. It writes nothing (no dealing, no bid, no standing, no counter)
        # and answers with the assistant GM's read of each computer team instead of its exact numbers
        # (trade_offers.private_read); a real offer is "make_trade_offer".
        # It only reads, so it shares the league and the valuations the page was drawn from (2026-12-24: each check
        # built both again).
        context = dashboard_read_context(canonical, save_path)
        active, save = transaction_read_active(context), context["save"]
        user_team_id = save.get("meta", {}).get("user_team_id")
        today = str(payload.get("date") or save.get("state", {}).get("current_date") or CANONICAL_START_DATE)[:10]
        if payload.get('transfers'):
            from .multi_team_trades import evaluate_multi_team_trade
            candidate = evaluate_multi_team_trade(active, payload['transfers'], pick_rules=payload.get('pick_rules'),
                seed=int(payload.get('seed') or 1), date=save['state']['current_date'])
        else:
            from .trade_pick_terms import compile_pick_rules, attach_compiled_rules
            rules = payload.get('pick_rules') or []
            active, assets, terms = compile_pick_rules(active,rules,[
                {'team':payload['from_team'],'recipient':payload['to_team'],'assets':payload.get('from_assets') or []},
                {'team':payload['to_team'],'recipient':payload['from_team'],'assets':payload.get('to_assets') or []}])
            candidate = evaluate_trade(
                active,
                str(payload["from_team"]),
                str(payload["to_team"]),
                assets[0], assets[1],
                seed=int(payload.get("seed") or 1),
                date=payload.get("date") or save.get("state", {}).get("current_date") or CANONICAL_START_DATE,
                context_ready=True,
            )
            if terms:
                candidate = attach_compiled_rules(candidate,terms,rules,int(payload.get('seed') or 1))
        from .play import draft_standing_offer
        standing = draft_standing_offer(active, save, candidate)
        result = private_trade_check(active, save, standing or candidate, user_team_id, today)
        # PASS16: what this trade would stop you doing, with the check that already runs (none while editing).
        if (result.get("legality") or {}).get("status") == "legal":
            from .cap_consequences import for_trade
            found = cap_note_or_none(lambda: for_trade(active, save, str(user_team_id), result))
            if found:
                result = {**result, "cap_note": found}
        read = result.get("private_read")
        if standing and read:   # their offer as it stands: the assistant GM does not second-guess a yes already given
            from .trade_offers import BAND_WORDS
            for row in (read, *read["teams"]):
                row.update(band="yes", word=BAND_WORDS["yes"], line="This is their offer for the pick on the clock.")
            for evaluation in result.get("evaluations") or []:
                if evaluation.get("read"):
                    evaluation["read"] = {key: read[key] for key in ("band", "word", "line")}
        return result
    if action == "apply_trade_candidate":
        return apply_trade_candidate_action(canonical, save_path, payload)
    if action == "trade_market":
        return trade_market_payload(canonical, save_path, context=dashboard_read_context(canonical, save_path))
    if action == "user_trade_offers":
        return user_trade_offers_payload(canonical, save_path)
    if action == "respond_user_trade_offer":
        return respond_user_trade_offer_action(canonical, save_path, payload)
    if action == "trade_talk":
        return trade_talk_action(canonical, save_path, payload)
    if action == "make_trade_offer":
        return make_trade_offer_action(canonical, save_path, payload)
    if action == "trade_finder_alternative":
        return trade_finder_alternative_action(canonical, save_path, payload)
    if action in {"trade_pick_years", "trade_redirect", "trade_help_check"}:  # PASS2-1213 trade help: read-only previews
        from .trade_help_actions import trade_help_action
        return trade_help_action(action, canonical, save_path, payload)
    if action in {"trade_pocket", "trade_pocket_restore", "trade_pocket_calendar",
                  "trade_pocket_save", "trade_pocket_update", "trade_pocket_remove"}:  # PASS6-PLAN pocketed deals
        from .trade_pocket import trade_pocket_action
        return trade_pocket_action(action, canonical, save_path, payload)
    if action == "trade_off_market":
        return trade_off_market_action(canonical, save_path, payload)
    if action == "trade_call":
        return trade_call_action(canonical, save_path, payload)
    if action == "set_starting_five":
        return set_starting_five_action(root, canonical, save_path, payload)
    if action == "set_rotation_minutes":
        return set_rotation_minutes_action(root, canonical, save_path, payload)
    if action == "preview_minutes_plan":
        return minutes_plan_action(root, canonical, save_path, payload, apply=False)
    if action == "set_minutes_plan":
        return minutes_plan_action(root, canonical, save_path, payload, apply=True)
    if action == "rotation_plan":
        return rotation_plan_action(root, canonical, save_path, payload)
    if action == "coach_desk":
        return coach_desk_action(canonical, save_path, payload)
    if action == "coach_handover":
        return coach_handover_action(root, canonical, save_path, payload)
    if action == "team_fit":
        return team_fit_action(root, canonical, save_path, payload)
    if action == "move_fit":
        return move_fit_action(root, canonical, save_path, payload)
    if action == "roster_fit":
        return roster_fit_action(root, canonical, save_path, payload)
    if action == "lineup_fit":
        return lineup_fit_action(root, canonical, save_path, payload)
    if action == "extension_board":
        return extension_board_action(canonical, save_path)
    if action == "payroll_room":
        return payroll_room_action(canonical, save_path, payload)
    if action == "set_pair_preference":
        return set_pair_preference_action(root, canonical, save_path, payload)
    if action == "set_player_rest":
        return set_player_rest_action(root, canonical, save_path, payload)
    if action == "set_rest_override":
        return set_rest_override_action(root, canonical, save_path, payload)
    if action == "roster_cutdown":
        return roster_cutdown_payload(canonical, save_path)
    if action == "waive_player":
        return waive_player_action(root, canonical, save_path, payload)
    if action == "buyout_player":
        return waive_player_action(root, canonical, save_path, payload, buyout=True)
    if action == "waiver_room":
        return waiver_room_payload(canonical, save_path)
    if action == "claim_waiver":
        from .waivers import submit_claim
        saved = ensure_league_save_defaults(load_save(save_path), canonical)
        try:
            claim = submit_claim(canonical_with_save(canonical, saved), saved, str(payload.get('waiver_id') or ''),
                                 saved['meta']['user_team_id'], cut_id=payload.get('cut_player_id'))
        except ValueError as exc:
            raise AppActionError(str(exc)) from exc
        write_save(save_path, saved)
        return {'status': 'claim_submitted', 'claim': claim, 'room': waiver_room_payload(canonical, save_path)}
    if action == "narrative_settings":
        return narrative_settings_view(save_path, test_connection=bool(payload.get("test_connection", False)))
    if action == "season_slideshow":
        return season_slideshow_action(canonical, save_path, payload)
    if action == "season_slideshow_seen":
        return season_slideshow_seen_action(canonical, save_path, payload)
    if action == "advance_save":
        # PLAYERS-AS-PEOPLE slice 4: the game's own sim buttons say "interactive"; they stop for a trade request that
        # has no answer yet (scripts and scorecards don't, so a hands-off team is never held up).
        from .player_people import stop_for_requests, stop_for_requests_reset
        token = stop_for_requests(bool(payload.get("interactive")))
        try:
            return advance_action(root, canonical, save_path, payload)
        finally:
            stop_for_requests_reset(token)
    if action == "sim_recap":
        return sim_recap_action(canonical, save_path, payload)
    if action == "process_ai_actions":
        return process_ai_actions(canonical, save_path, seed=int(payload.get("seed") or 1), execute=bool(payload.get("execute", True)), limit=int(payload.get("limit") or 30))
    if action == "apply_trade":
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        date_value = payload.get("date") or save.get("state", {}).get("current_date") or CANONICAL_START_DATE
        return apply_trade_to_save(save_path, str(payload["proposal_id"]), date=str(date_value), canonical=canonical)
    if action == "apply_contract":
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        date_value = payload.get("date") or save.get("state", {}).get("current_date") or CANONICAL_START_DATE
        return apply_contract_to_save(save_path, str(payload["negotiation_id"]), date=str(date_value))
    if action == "update_game_settings":
        return update_game_settings_action(canonical, save_path, payload.get("settings") or {})
    raise AppActionError(f"Unknown app action {action!r}")


def fantasy_room_view(canonical: dict[str, Any], save: dict[str, Any], team_query: str) -> dict[str, Any]:
    """The fantasy draft room with each player's photo (display only; the draft itself is untouched)."""
    room = fantasy_draft_room(canonical, save, team_query)
    faces = {str(player.get("id")): player.get("headshot_url") for player in canonical.get("players", [])
             if player.get("headshot_url")}

    def shown(rows: Any) -> list[dict[str, Any]]:
        return [{**row, "headshot_url": faces.get(str(row.get("player_id")))} for row in rows or []]

    for key in ("available_players", "viewer_roster", "watchlist"):
        if key in room:
            room[key] = shown(room[key])
    return room


def fantasy_draft_pick_action(
    canonical: dict[str, Any],
    save_path: Path,
    payload: dict[str, Any],
) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    team = resolve_fantasy_team(canonical, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    result = apply_fantasy_draft_pick(
        canonical,
        save,
        team["id"],
        str(payload.get("player_id") or "") or None,
        auto=bool(payload.get("auto")),
    )
    human_team_ids = {
        str(team_id)
        for team_id in payload.get("human_team_ids") or []
        if team_id
    }
    ai_picks = (
        simulate_fantasy_draft_until_human(canonical, save, human_team_ids)
        if human_team_ids
        else []
    )
    write_save(save_path, save)
    return {
        **result,
        "ai_picks": ai_picks,
        "room": fantasy_room_view(canonical, save, team["abbrev"]),
    }


def fantasy_draft_sim_one_action(
    canonical: dict[str, Any],
    save_path: Path,
    payload: dict[str, Any],
) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    team = resolve_fantasy_team(canonical, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    result = simulate_fantasy_draft_one(canonical, save, {team["id"]})
    write_save(save_path, save)
    return {
        **result,
        "applied_count": 1 if result.get("selection") else 0,
        "picks": [result["selection"]] if result.get("selection") else [],
        "room": fantasy_room_view(canonical, save, team["abbrev"]),
    }


def fantasy_draft_sim_to_user_action(
    canonical: dict[str, Any],
    save_path: Path,
    payload: dict[str, Any],
) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    team = resolve_fantasy_team(canonical, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    applied = simulate_fantasy_draft_until_human(canonical, save, {team["id"]})
    write_save(save_path, save)
    return {
        "status": (save.get("fantasy_draft_state") or {}).get("status"),
        "applied_count": len(applied),
        "picks": applied,
        "room": fantasy_room_view(canonical, save, team["abbrev"]),
    }


def fantasy_draft_watchlist_action(
    canonical: dict[str, Any],
    save_path: Path,
    payload: dict[str, Any],
) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    team = resolve_fantasy_team(canonical, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    result = toggle_fantasy_draft_watchlist(
        save,
        team["id"],
        str(payload.get("player_id") or ""),
    )
    write_save(save_path, save)
    return {
        **result,
        "room": fantasy_room_view(canonical, save, team["abbrev"]),
    }


def fantasy_draft_sim_all_action(
    canonical: dict[str, Any],
    save_path: Path,
    payload: dict[str, Any],
) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    team = resolve_fantasy_team(canonical, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    applied = simulate_fantasy_draft_all(canonical, save)
    write_save(save_path, save)
    return {
        "status": (save.get("fantasy_draft_state") or {}).get("status"),
        "applied_count": len(applied),
        "picks": applied,
        "room": fantasy_room_view(canonical, save, team["abbrev"]),
    }


def league_activity_copy(event: dict[str, Any]) -> tuple[str, list[str]]:
    """Reusable newsroom copy; all facts come from the recorded deal or current profiles."""
    groups = event.get("activity_groups") or []
    people = [p for g in groups for p in g.get("subjects", [])]
    details = event.get("details") or {}
    kind = event.get("kind")
    variant = sum(ord(c) for c in str(event.get("id") or "")) % 2
    comments = []

    def package(subjects):
        if len(subjects) <= 2:
            return " and ".join(p["name"] for p in subjects)
        players = sum(p.get("kind") == "player" for p in subjects)
        picks = len(subjects) - players
        return " and ".join([*([f"{players} players"] if players else []), *([f"{picks} draft pick{'s' if picks != 1 else ''}"] if picks else [])])

    headline = event.get("headline") or "Around the league"
    if len(groups) == 2 and all(g.get("subjects") for g in groups):
        first, second = groups
        incoming, outgoing = package(first["subjects"]), package(second["subjects"])
        headline = (f"Deal done: The {first['team_name']} land {incoming}, sending {outgoing} to the {second['team_name']}." if variant else f"A new chapter: The {first['team_name']} bring in {incoming}, with {outgoing} heading to the {second['team_name']} in return.")
        for group in groups:
            comments.append(f"The full return for the {group['team_name']}: " + ", ".join(p["name"] for p in group["subjects"]) + ".")
    elif len(people) == 1:
        person = people[0]
        team = groups[0].get("team_name") or person.get("team")
        if kind in {"extension", "signing", "free_agent_signing"} and details.get("annual_salary") and details.get("years"):
            years = int(details["years"])
            total = float(details["annual_salary"]) * years / 1_000_000
            deal = "extension" if kind == "extension" else "deal"
            headline = f"{person['name']} {'is staying with' if kind == 'extension' else 'is joining'} the {team} on a {years}-year, ${total:.1f} million {deal}."
            if details.get("departure_text"):   # COACHES-FREE-AGENTS: why he left his old team
                headline = f"{headline[:-1]}, {details['departure_text']}."
            comments.append(f"The agreement pays {person['name']} ${float(details['annual_salary']) / 1_000_000:.1f} million per year across {years} season{'s' if years != 1 else ''}.")
        elif person.get("kind") == "staff":
            role = person.get("role", "staff member").lower()
            headline = f"A change on the sidelines: The {team} part ways with {role} {person['name']}." if kind == "staff_fire" else f"A fresh voice for the {team}: {person['name']} takes over as {role}."
            comments.append(f"{person['name']} carries a {person['grade']:.1f} staff grade as a {role}.")
            replacement = person.get("replacement")
            if replacement:
                comments.append(f"{replacement['label']}: {replacement['name']}, whose staff grade is {replacement['grade']:.1f}.")
    for person in people:
        if person.get("kind") != "player":
            continue
        age = f"At age {float(person['age']):g}, " if person.get("age") is not None else ""
        rating = f"{person['overall']:.1f} overall" if person.get("overall") is not None else "an unrated overall"
        upside = person.get("upside_remaining")
        growth = f", with {upside:.1f} OVR of upside still available" if upside is not None and upside > 0 else ", with no remaining OVR upside projected" if upside == 0 else ""
        comments.append(f"{age}{person['name']} checks in at {rating}{growth}.")
        if person.get("season_games"):
            comments.append(f"{person['name']} is averaging {person['season_points']:.1f} points through {person['season_games']} appearances this season.")
        if person.get("salary_millions") is not None:
            comments.append(f"The current contract for {person['name']} pays ${person['salary_millions']:.1f} million this season, with {person['contract_years_remaining']} season{'s' if person['contract_years_remaining'] != 1 else ''} remaining.")
    return headline, comments


def mark_better_offer_refusal(candidate: dict[str, Any], competition: dict[str, Any]) -> dict[str, Any]:
    """The partner turns the user's offer down because another team's offer for the shopped player is better
    (TRADE-MARKET). Its own valuation is unchanged; only its answer is."""
    updated = deepcopy(candidate)
    updated["accepted_by_all"] = False
    for evaluation in updated.get("evaluations") or []:
        if evaluation.get("perspective_team_id") == competition.get("seller_id"):
            evaluation["accepted"] = False
            evaluation["decision"] = "reject_better_offer"
            evaluation.setdefault("decision_reasons", []).append(competition.get("text") or "It has a better offer.")
    updated["market_competition"] = competition
    return updated


def standing_price_ask(active: dict[str, Any], save: dict[str, Any], candidate: dict[str, Any], partner_ids: list[str],
                       day: str) -> dict[str, Any] | None:
    """A two-team offer the partner would accept, but whose general manager you have pressed too hard: he wants this
    much more value over his own price (trade_standing.price_premium). None when standing does not matter here."""
    from .trade_market import evaluation_price
    from .trade_standing import price_premium, standing
    if (candidate.get("proposal") or {}).get("transfers") or len(partner_ids) != 1:
        return None
    partner = partner_ids[0]
    premium = price_premium(standing(save, partner, day))
    evaluation = next((e for e in candidate.get("evaluations") or [] if e.get("perspective_team_id") == partner), None)
    if premium <= 0 or not evaluation or not evaluation.get("accepted"):
        return None
    if evaluation_price(evaluation) >= premium:
        return None
    abbrev = (team_by_id(active, partner) or {}).get("abbrev") or "They"
    return {"team_id": partner, "required_price": premium,
            "text": f"{abbrev} wants a little more from you after how your recent talks went."}


def private_trade_check(active: dict[str, Any], save: dict[str, Any], candidate: dict[str, Any],
                        user_team_id: str | None, today: str) -> dict[str, Any]:
    """PASS6-NEGO: the Builder's Check as the GUI gets it: every fact about the deal (legality, salaries, payroll,
    asset values, your own team's valuation, promise warnings) and, for each computer team, the assistant GM's read
    (trade_offers.private_read) in place of its exact numbers, its yes or no and its counter. Writes nothing. A deal
    whose other teams are all run by people keeps their engine evaluations (the multiplayer trade desk)."""
    from .trade_offers import _human_ids, hide_willingness, private_read
    result = enhance_trade_candidate(active, candidate, save=save)
    if not user_team_id:
        return result
    read = private_read(active, save, candidate, user_team_id, today)
    if read is None:
        return result
    hide_willingness(result, _human_ids(save, active), keep_answer=False)
    by_team = {row["team_id"]: row for row in read["teams"]}
    for evaluation in result.get("evaluations") or []:
        row = by_team.get(evaluation.get("perspective_team_id"))
        if row:
            evaluation["read"] = {key: row[key] for key in ("band", "word", "line")}
    result["private_read"] = read
    from .front_office import office_hints
    from .trade_market import dealings
    partner = read["teams"][0]["team_id"]
    result["partner_read"] = office_hints(active, partner, dealings(save, partner))
    return result


def make_trade_offer_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """PASS6-NEGO: "Make offer" in the Trade Builder: the deal goes to that GM as a real offer, inside the talks
    (trade_offers.make_offer). Returns his answer as a talk (the Builder draws it, and it is in the Offers inbox), or
    status "illegal" with the rule when the deal can't go through (nothing is sent or saved)."""
    from . import trade_offers as offers
    from . import trade_talks as talks
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    user_id = (save.get("meta") or {}).get("user_team_id")
    if not user_id:
        raise AppActionError("Offers need a team of your own.")
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)[:10]
    active = talk_league(canonical, save_path, save)
    try:
        result = offers.make_offer(active, save, payload, user_id, today, seed=int(payload.get("seed") or 7))
    except (offers.OfferError, talks.TalkError, KeyError) as exc:
        raise AppActionError(str(exc) or "That offer could not be sent.") from exc
    if result["status"] == "illegal":
        return {"status": "illegal", "answer": result["answer"]}
    offer = result["offer"]
    if result["status"] == "over":
        offer.setdefault("offer_context", {}).update(status="rejected_by_user", responded_date=today)
    write_talk_save(canonical, save_path, save, active)
    view = trade_talk_view(active, save, offer, user_id, trade_presentation_context(active, save))
    return {"status": result["status"], "proposal_id": (offer.get("proposal") or {}).get("id"), "talk": view,
            "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save, prepared_active=active)}


def mark_standing_refusal(candidate: dict[str, Any], ask: dict[str, Any]) -> dict[str, Any]:
    """The partner turns the user's offer down because of its standing with the user (TRADE-TALKS-2). Its valuation
    is unchanged; only its answer is."""
    updated = deepcopy(candidate)
    updated["accepted_by_all"] = False
    for evaluation in updated.get("evaluations") or []:
        if evaluation.get("perspective_team_id") == ask.get("team_id"):
            evaluation["accepted"] = False
            evaluation["decision"] = "reject_standing"
            evaluation.setdefault("decision_reasons", []).append(ask.get("text"))
    updated["standing_ask"] = ask
    return updated


def team_front_office_read(canonical: dict[str, Any], save_path: Path, team_query: str) -> dict[str, Any] | None:
    """Your assistant GM's read on another team's front office, for its team page (TRADE-FOLLOWUPS). The same words as
    the trade window and the Trade Market board (front_office.office_hints): the traits the engine uses, sharpening
    with your dealings with that team. None for your own team and for leagues without front-office traits."""
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    if not save.get("front_office_traits"):
        return None
    return team_front_office_read_for(save, canonical_with_save(canonical, save), team_query)


def team_front_office_read_for(save: dict[str, Any], active: dict[str, Any], team_query: str) -> dict[str, Any] | None:
    """``team_front_office_read`` on an already prepared save and league (the dashboard snapshot)."""
    from .front_office import office_hints
    from .save import human_controlled_team_ids
    from .trade_market import dealings
    if not save.get("front_office_traits"):
        return None
    team = resolve_team(active, team_query)
    if team["id"] in set(human_controlled_team_ids(save)):
        return None
    return office_hints(active, team["id"], dealings(save, team["id"]))


def trade_market_payload(canonical: dict[str, Any], save_path: Path, *,
                         context: dict[str, Any] | None = None) -> dict[str, Any]:
    """The Trade Market board (TRADE-MARKET): shopped players, interest, talks, final offers, front-office reads.
    context: the save's shared read context, whose league and trade values are already built (LOAD-SPEED)."""
    from .trade_market import market_board
    if context is not None:
        return market_board(transaction_read_active(context), context["save"])
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = with_transaction_context(canonical_with_save(canonical, save))
    return market_board(active, save)


def assistant_gm_messages(active: dict[str, Any], save: dict[str, Any], feed: dict[str, Any]) -> list[dict[str, Any]]:
    """Actionable reminders and recent major events, using existing game rules."""
    today = safe_date((save.get("state") or {}).get("current_date"))
    if not today:
        return []
    user_abbrev = str((save.get("meta") or {}).get("user_team_abbrev") or "")
    team = next((t for t in active.get("teams", []) if t.get("abbrev") == user_abbrev), {})
    contracts = {c.get("player_id"): c for c in active.get("contracts", [])}
    messages = []
    deadline = trade_deadline_date(season_start_year_from_date(today.isoformat()))
    if today.isoformat() == deadline:
        messages.append({"id": f"trade-deadline:{deadline}", "date": deadline, "kind": "trade_deadline", "title": "Trade deadline today", "text": "Trade deadline today. Last chance to make a deal.", "target": "trade-deadline"})
    if "extensions" in set(save_legal_actions_for_date(save, today.isoformat())):
        for player in active.get("players", []):
            if player.get("team_id") != team.get("id") or not extension_contract_window(contracts.get(player.get("id")), player)["eligible"]:
                continue
            from .contract_ai import extension_deadline_for
            if today.isoformat() > extension_deadline_for(contracts.get(player.get("id")), player,
                                                          season_start_year_from_date(today.isoformat()), save):
                continue
            totals = (save.get("player_season_stats") or {}).get(player["id"], {})
            games = int(totals.get("games") or 0)
            minutes = float(totals.get("minutes") or 0) / games if games else display_minutes_projection(player)
            if minutes <= 25:
                continue
            messages.append({"id": f"extension:{save.get('meta', {}).get('season')}:{player['id']}", "date": today.isoformat(), "kind": "extension_eligible", "title": "Time to talk extension", "text": f"{player['name']} is extension eligible.", "target": "contracts", "player_id": player["id"]})
    for event in feed.get("events", []):
        event_day = safe_date(event.get("date"))
        if not event_day or not today - timedelta(days=7) <= event_day <= today:
            continue
        subjects = [p for g in event.get("activity_groups", []) for p in g.get("subjects", [])]
        kind = event.get("kind")
        fired = next((p for p in subjects if p.get("kind") == "staff" and float(p.get("grade") or 0) >= 75), None)
        if kind == "staff_fire" and fired:
            text = f"{fired['name']} ({fired['grade']:.0f}) was fired by {fired['team']}."
            title = "A coach to watch"
        elif kind == "trade" and float(event.get("importance") or 0) >= 0.7:
            trade_teams = list(dict.fromkeys(str(group.get("team")) for group in event.get("activity_groups", []) if group.get("team")))
            text = f"{'–'.join(trade_teams[:2])} just made a trade." if trade_teams else "A major trade just landed."
            title = "A deal just went down"
        elif kind in {"extension", "signing", "free_agent_signing"} and any(float(p.get("overall") or 0) >= 85 for p in subjects):
            star = next(p for p in subjects if float(p.get("overall") or 0) >= 85)
            text = f"{star['name']} signed an extension." if kind == "extension" else f"{star['name']} signed with {star.get('team') or 'a new team'}."
            title = "Big news around the league"
        else:
            continue
        messages.append({"id": f"league:{event['id']}", "date": event_day.isoformat(), "kind": kind, "title": title, "text": text, "target": "league-wire", "event_id": event["id"]})
    # CONTRACT-TERMS part 3: option decisions on your team (the player's call, with his reason) in the last week, and
    # your own team options still waiting for you.
    option_records = ((save.get("offseason_decisions") or {}).get("options") or {}).values()
    for record in sorted(option_records, key=lambda r: str(r.get("date") or "")):
        if record.get("team_id") != team.get("id"):
            continue
        decided_day = safe_date(record.get("date"))
        salary = float(record.get("salary") or 0) / 1e6
        kind_words = {"player_option": "player option", "early_termination": "early termination option",
                      "team_option": "team option", "rookie_option": "rookie-scale option"}.get(record.get("kind"), "option")
        if record.get("status") == "pending":
            messages.insert(0, {"id": f"option-due:{record.get('season')}:{record.get('player_id')}", "date": today.isoformat(),
                                "kind": "option_due", "title": "Option decision due",
                                "text": f"{record.get('name')}'s ${salary:.1f}M {kind_words} for {record.get('season')} is your call by {record.get('deadline')}.",
                                "target": "option-decisions", "player_id": record.get("player_id")})
        elif record.get("decided_by") == "player" and decided_day and today - timedelta(days=7) <= decided_day <= today:
            verb = "picked up" if record.get("status") == "exercised" else "declined"
            messages.insert(0, {"id": f"option-decided:{record.get('season')}:{record.get('player_id')}", "date": decided_day.isoformat(),
                                "kind": "option_decision", "title": f"{record.get('name')} {verb} his option",
                                "text": f"{record.get('name')} {verb} his ${salary:.1f}M {kind_words}. {record.get('reason') or ''}".strip(),
                                "target": "option-decisions", "player_id": record.get("player_id")})
    # FA-REAL slice 3: a rival signed one of your restricted free agents to an offer sheet (your Match or Pass).
    from .offer_sheets import pending_sheets
    for sheet in pending_sheets(save):
        if sheet.get("rights_team_id") != team.get("id"):
            continue
        messages.insert(0, {"id": f"offer-sheet:{sheet['id']}", "date": sheet["signed_date"], "kind": "offer_sheet",
                            "title": "Offer sheet: match or pass",
                            "text": (f"{sheet.get('name')} signed an offer sheet with {team_id_to_abbrev(sheet['bidder_team_id'])}: "
                                     f"{len(sheet['salaries'])} years, ${sum(sheet['salaries']) / 1e6:.1f}M. We have until "
                                     f"the end of {sheet['match_deadline']} to match."),
                            "target": "offer-sheet", "player_id": sheet["player_id"], "sheet_id": sheet["id"]})
    # TRADE-MARKET: final offers waiting for you, notable players being shopped and bidding wars (capped per day).
    from .trade_market import assistant_texts
    messages = assistant_texts(active, save, today.isoformat()) + messages
    return messages[:12]


def league_activity_payload(canonical: dict[str, Any], save_path: Path, prepared_save: dict[str, Any] | None = None, *, prepared_active: dict[str, Any] | None = None) -> dict[str, Any]:
    """Attach current display profiles to the recorded transaction headlines."""
    save = prepared_save if prepared_save is not None else ensure_league_save_defaults(load_save(save_path), canonical)
    feed = league_events_view(canonical, save_path, limit=60, kind="transactions", prepared_save=save, also=("honor", 12))
    active = prepared_active if prepared_active is not None else with_transaction_context(canonical_with_save(canonical, save))
    players = {str(p["id"]): p for p in active.get("players", [])}
    departed = {str(p["id"]): p for p in active.get("retired_players") or []}
    teams = {str(t["id"]): t for t in active.get("teams", [])}
    valuations = {str(v.get("player_id")): v for v in active.get("player_asset_valuations", [])}
    profiles = {}

    def team_label(tid):
        return teams.get(str(tid), {}).get("abbrev") or str(tid or "").removeprefix("team_").upper()

    def subject(asset, team_id):
        pid = str(asset.get("id") or asset.get("player_id") or "")
        player = players.get(pid) or departed.get(pid)
        if player:
            if pid not in profiles:
                # A player who has since retired or left still shows as himself, with the rating he left with.
                attrs = player_display_attribute_summary(league_holding(active, player["id"]) or active, player["id"])
                totals = (save.get("player_season_stats") or {}).get(pid, {})
                games = int(totals.get("games") or 0)
                salary_table = player_salary_table(active, pid)
                current_season = str(save.get("meta", {}).get("season") or CANONICAL_SEASON)
                remaining = [season for season, salary in salary_table.items() if season >= current_season and salary is not None]
                profiles[pid] = {
                    "salary_millions": salary_table.get(current_season), "contract_years_remaining": len(remaining),
                    "kind": "player", "id": pid, "name": player.get("name"), "headshot_url": player.get("headshot_url"),
                    "age": player.get("display_age", player.get("age")), "position": player.get("position"),
                    "overall": attrs.get("overall"),
                    "upside_remaining": round(max(0.0, min(5.0, float(valuations.get(pid, {}).get("development_upside") or 0) / 22 * 5)), 1),
                    "season_points": round(float(totals.get("points") or 0) / games, 1) if games else None,
                    "season_games": games,
                }
            return {**profiles[pid], "team": team_label(team_id or player.get("team_id"))}
        return {"kind": "pick", "name": asset.get("label") or "Draft pick", "team": team_label(asset.get("original_team_id") or team_id), "season": asset.get("season"), "round": asset.get("round")}

    # Trades made on a draft day are news for the whole league (Home's storylines list them).
    draft_days = {str(item.get("date") or "") for item in (save.get("draft_state") or {}).get("ai_draft_trade_history") or []}
    for event in feed.get("events", []):
        if event.get("kind") == "trade" and str(event.get("date") or "") in draft_days:
            event["draft_night"] = True
        details = event.get("details") or {}
        groups = []
        if details.get('transfers'):
            from .transactions import trade_team_flows
            for tid, _, incoming in trade_team_flows(details):
                groups.append({'team': team_label(tid), 'team_name': teams.get(str(tid), {}).get('name') or team_label(tid),
                               'label': 'Receives', 'subjects': [subject(a, tid) for a in incoming]})
        elif details.get("from_assets") or details.get("to_assets"):
            for assets_key, receiving_key in [("from_assets", "to_team_id"), ("to_assets", "from_team_id")]:
                tid = details.get(receiving_key)
                groups.append({"team": team_label(tid), "team_name": teams.get(str(tid), {}).get("name") or team_label(tid), "label": "Receives", "subjects": [subject(a, tid) for a in details.get(assets_key, [])]})
        else:
            tids = event.get("team_ids") or []
            tid = details.get("team_id") or (tids[0] if tids else None)
            pids = list(dict.fromkeys([*(event.get("player_ids") or []), *([details["player_id"]] if details.get("player_id") else [])]))
            subjects = [subject({"id": pid}, tid) for pid in pids if str(pid) in players or str(pid) in departed]
            if not subjects and str(event.get("kind") or "").startswith("staff"):
                name = details.get("staff_name") or details.get("name")
                for log in reversed(save.get("transaction_logs", [])):
                    if str(log.get("date") or "")[:10] != str(event.get("date") or "")[:10]:
                        continue
                    assets = log.get("assets") or {}
                    staff = assets.get("fired_staff") if log.get("transaction_type") == "staff_fire" else assets.get("staff")
                    if not staff or not (str(staff.get("id")) == str(details.get("staff_id")) or staff.get("name") == name or str(staff.get("name") or "?") in str(event.get("headline") or "")):
                        continue
                    subjects = [{"kind": "staff", "id": staff.get("id"), "name": staff.get("name"), "headshot_url": staff.get("headshot_url"), "role": str(staff.get("slot") or staff.get("role_preference") or "Staff").replace("_", " "), "grade": round(shown_grade(staff), 1), "team": team_label(tid or (log.get("teams") or [None])[0])}]
                    replacement = assets.get("interim_staff") or assets.get("previous_staff")
                    if replacement:
                        subjects[0]["replacement"] = {"name": replacement.get("name"), "grade": round(shown_grade(replacement), 1), "label": "Interim replacement" if assets.get("interim_staff") else "Previous staff member"}
                    break
            groups = [{"team": team_label(tid), "team_name": teams.get(str(tid), {}).get("name") or team_label(tid), "subjects": subjects}]
        event["activity_groups"] = groups
        event["activity_headline"], event["activity_comments"] = league_activity_copy(event)
    from .trade_report_cards import attach_report_cards; attach_report_cards(save, feed.get("events", []), {tid: t.get("name") or tid for tid, t in teams.items()})
    feed["assistant_messages"] = assistant_gm_messages(active, save, feed)
    return feed


def extension_window_marks(today: str) -> dict[str, list[str]]:
    """The year bar's extension window (UI notes Dec 11: "Shouldn't there be a tick ... indicating the extension window"):
    the last day extensions can be signed before the summer break and the first day after it, for the years around
    today (the bar keeps the ones in its year). Read off the game's own rule (contract_ai.extension_window_open_on), so
    the marks move if the rule does."""
    from datetime import date, timedelta
    from .contract_ai import extension_window_open_on
    closes: list[str] = []
    opens: list[str] = []
    year = int(str(today or CANONICAL_START_DATE)[:4])
    for y in (year - 1, year, year + 1):
        day, end = date(y, 5, 1), date(y, 9, 1)
        was = extension_window_open_on(day.isoformat())
        while day < end:
            nxt = day + timedelta(days=1)
            now = extension_window_open_on(nxt.isoformat())
            if was and not now:
                closes.append(day.isoformat())
            elif now and not was:
                opens.append(nxt.isoformat())
            was, day = now, nxt
    return {"closes": closes, "opens": opens}


def scout_call_news(canonical: dict[str, Any], save_path: Path, prepared_save: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Your scouting lead's calls for the coming class, for Home's storylines. Yours only."""
    save = prepared_save if prepared_save is not None else load_save(save_path)
    if not save.get("scout_calls"):
        return []
    abbrev = str((save.get("meta") or {}).get("user_team_abbrev") or "").upper()
    team = next((t for t in canonical.get("teams", []) if str(t.get("abbrev")).upper() == abbrev), None)
    return scout_calls.news(save, team["id"]) if team else []


def home_payload(
    root: Path,
    canonical: dict[str, Any],
    save_path: Path,
    *,
    prepared_save: dict[str, Any] | None = None,
    prepared_active: dict[str, Any] | None = None,
) -> dict[str, Any]:
    status = save_status(root, canonical, save_path, prepared_save=prepared_save)
    deadline = trade_deadline_date(season_start_year_from_date(status.get("current_date") or CANONICAL_START_DATE))
    return {
        "save": status,
        "trade_deadline": {"date": deadline, "is_today": status.get("current_date") == deadline},
        "extension_window": extension_window_marks(status.get("current_date") or CANONICAL_START_DATE),
        # The dashboard only needs counts. Full historical AI bundles can grow to
        # megabytes over long saves and are available through their dedicated views.
        "pending": {
            "current_date": status.get("current_date"),
            "phase": status.get("phase"),
            "pending_counts": dict(status.get("pending_counts") or {}),
        },
        "league_events": league_activity_payload(canonical, save_path, prepared_save, prepared_active=prepared_active),
        "scout_calls": scout_call_news(canonical, save_path, prepared_save),
        "game_settings": current_game_settings(canonical, save_path, prepared_save=prepared_save),
        "day_clock": day_clock_payload(root, canonical, save_path, prepared_save),
    }


def day_clock_payload(root: Path, canonical: dict[str, Any], save_path: Path, prepared_save: dict[str, Any] | None) -> dict[str, Any]:
    from .day_clock import day_clock
    save = prepared_save if prepared_save is not None else ensure_league_save_defaults(load_save(save_path), canonical)
    return day_clock(root, canonical, save)


def dashboard_snapshot_payload(
    root: Path,
    canonical: dict[str, Any],
    save_path: Path,
    payload: dict[str, Any],
) -> dict[str, Any]:
    """Build the regular-season command surface from one immutable read context."""
    context = dashboard_read_context(canonical, save_path)
    save = context["save"]
    active = context["active"]
    cache_key = (
        str(payload.get("team") or save.get("meta", {}).get("user_team_abbrev") or "GSW"),
        str(payload.get("from_date") or ""),
        str(payload.get("through_date") or ""),
        str(payload.get("draft_year") or ""),
        int(payload.get("leader_limit") or 9),
        int(payload.get("prospect_limit") or 8),
    )
    cached = context["snapshots"].get(cache_key)
    if cached is not None:
        return cached
    active = transaction_read_active(context)
    home = context.get("home")
    if home is None:
        home = home_payload(root, canonical, save_path, prepared_save=save, prepared_active=active)
        context["home"] = home
    phase = str((save.get("state") or {}).get("phase") or "")
    pending = home.get("save", {}).get("pending_counts") or {}
    phase_only = (
        phase in {"fantasy_draft", "play_in", "playoffs", "draft_lottery", "draft", "re_signing", "free_agency"}
        or int(pending.get("staff") or 0) > 0
        # A roster over or under the limit in the season (after a two-for-one trade) still needs the standings,
        # scores and calendar on Home (user, 2026-12-07): only the offseason's roster screens take the whole page.
        or (phase != "regular_season" and (int(pending.get("cutdowns") or 0) > 0
                                           or int(pending.get("roster_minimum") or 0) > 0))
    )
    stat = save_path.stat()
    revision = f"{stat.st_mtime_ns:x}-{stat.st_size:x}"
    team_query = str(payload.get("team") or save.get("meta", {}).get("user_team_abbrev") or "GSW")
    # Your live promises come with the page: asked for afterwards, they drew the whole of Home a second time.
    promises = contract_promises_action(canonical, save_path, {}, prepared_save=save)
    if phase_only:
        # The offseason pages load their own data, but the depth chart's morale faces read this one (user notes,
        # 2026-12-09: "Where are the smiley faces?"); it is a lookup, about a millisecond.
        result = {"revision": revision, "home": home, "contract_promises": promises, "phase_only": True,
                  "morale": morale_report(canonical, save_path, team_query, prepared_save=save, prepared_active=active)}
        context["snapshots"][cache_key] = result
        return result
    dashboard = team_dashboard(
        root,
        canonical,
        save_path,
        team_query,
        prepared_save=save,
        prepared_active=active,
        persist_repairs=False,
    )
    read = team_front_office_read_for(save, active, team_query)  # TRADE-FOLLOWUPS: another team's front office
    if read is not None:
        dashboard = {**dashboard, "front_office_read": read}
    next_game = (dashboard.get("next_games") or [{}])[0]
    opponent_query = next_game.get("opponent_team_id")
    opponent = (
        team_dashboard(
            root,
            canonical,
            save_path,
            str(opponent_query),
            prepared_save=save,
            prepared_active=active,
            persist_repairs=False,
        )
        if opponent_query
        else None
    )
    current_day = safe_date((save.get("state") or {}).get("current_date")) or date.today()
    week_start = current_day - timedelta(days=current_day.weekday())
    calendar_from = str(payload.get("from_date") or week_start.isoformat())
    calendar_through = str(payload.get("through_date") or (week_start + timedelta(days=6)).isoformat())
    offers = user_trade_offers_payload(
        canonical,
        save_path,
        prepared_save=save,
        prepared_active=(
            with_transaction_context(active)
            if save.get("user_trade_offers")
            else active
        ),
    )
    result = {
        "revision": revision,
        "home": home,
        "contract_promises": promises,
        "dashboard": dashboard,
        "standings": league_standings(canonical, save_path, prepared_save=save),
        "summary_leaders": dashboard_summary_leaders_payload(
            canonical,
            save_path,
            limit=int(payload.get("leader_limit") or 9),
            prepared_save=save,
            prepared_active=active,
        ),
        "trends": dashboard_trends_payload(
            canonical,
            save_path,
            team_query,
            prepared_save=save,
            prepared_active=active,
        ),
        "morale": morale_report(
            canonical,
            save_path,
            team_query,
            prepared_save=save,
            prepared_active=active,
        ),
        "calendar": calendar_view(
            root,
            canonical,
            save_path,
            from_date=calendar_from,
            through_date=calendar_through,
            prepared_save=save,
        ),
        "offers": offers,
        "opponent": opponent,
        "prospects": enrich_draft_board_scouting(active, save, dashboard["team"]["id"], draft_board_report(
            active,
            team_query,
            str(payload.get("draft_year") or current_draft_year(save)),
            limit=None,
        )),
        # FA-REAL slice 2: stop 4 (set the roster) from rollover to the rookie-option deadline.
        "set_roster": set_roster_payload(canonical, save, active, team_query),
    }
    context["snapshots"][cache_key] = result
    return result


def set_roster_payload(canonical: dict[str, Any], save: dict[str, Any], active: dict[str, Any],
                       team_query: str) -> dict[str, Any] | None:
    """The user's stop-4 checklist while it matters: preseason, and the regular season through the rookie-option
    deadline (only when an option is still open then)."""
    from .save import rookie_option_deadline_for
    phase = str((save.get("state") or {}).get("phase") or "")
    today = str((save.get("state") or {}).get("current_date") or "")
    if phase not in {"preseason", "regular_season"} or today > rookie_option_deadline_for(save):
        return None
    team = resolve_team(active, team_query)
    if team["id"] != (save.get("meta") or {}).get("user_team_id"):
        return None
    checklist = offseason_checklist_payload(canonical, save, team_query, active=active)
    if phase == "regular_season" and not checklist.get("pending_count"):
        return None
    return checklist


WANT_DISPLAY_FIELDS = ("overall", "offense", "defense")


def wants_for_display(active: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    """Trade-want thresholds on OVR/OFF/DEF are stored and matched on the AI's own scale (trade_wants.player_facts);
    the screen shows them on the one display scale (OVERALL-SCALE, 2026-11-21). Returns a converted copy."""
    from .save import display_rating_from_summary

    def shown(want: dict[str, Any]) -> dict[str, Any]:
        conditions = [
            {**c, "value": display_rating_from_summary(active, c["field"], c["value"])}
            if c.get("field") in WANT_DISPLAY_FIELDS and isinstance(c.get("value"), (int, float)) else dict(c)
            for c in want.get("conditions") or []
        ]
        return {**want, "conditions": conditions} if "conditions" in want else dict(want)

    out = dict(payload)
    for group in ("entries", "suggestions", "recommended"):
        if isinstance(payload.get(group), list):
            out[group] = [shown(want) for want in payload[group]]
    return out


def wants_from_display(active: dict[str, Any], entries: Any, stored: list[dict[str, Any]] | None = None) -> Any:
    """Inverse of wants_for_display for wants the user saves: typed OVR/OFF/DEF thresholds go back to the AI's scale.
    A threshold the user left as shown keeps its stored value exactly (`stored`: the saved wants), so re-saving never
    drifts. Anything malformed passes through untouched for normalize_wants to reject."""
    from .save import display_rating_from_summary, display_rating_to_summary
    if not isinstance(entries, list):
        return entries
    previous = {(w.get("id"), c.get("field"), c.get("op"), display_rating_from_summary(active, c["field"], c["value"])): c["value"]
                for w in stored or [] for c in w.get("conditions") or []
                if c.get("field") in WANT_DISPLAY_FIELDS and isinstance(c.get("value"), (int, float))}

    def engine_value(want: dict[str, Any], c: dict[str, Any]) -> float:
        typed = float(c["value"])
        kept = previous.get((want.get("id"), c["field"], c.get("op"), round(typed, 1)))
        return kept if kept is not None else display_rating_to_summary(active, c["field"], typed)

    out = []
    for want in entries:
        if isinstance(want, dict) and isinstance(want.get("conditions"), list):
            want = {**want, "conditions": [
                {**c, "value": engine_value(want, c)}
                if isinstance(c, dict) and c.get("field") in WANT_DISPLAY_FIELDS
                and isinstance(c.get("value"), (int, float)) and not isinstance(c.get("value"), bool)
                and math.isfinite(float(c["value"])) else c
                for c in want["conditions"]]}
        out.append(want)
    return out


def team_page_payload(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Everything one team's page needs (the pop-up opened from a standings row), for any team: its dashboard (the
    roster rows the depth chart reads, staff, record), its general manager, its strategic window, the fit tier the AI
    gives each player, its trading block, and its wants with the assets of yours that fit them. Reads the save's shared
    read context, so a second team costs a fraction of a second."""
    from .general_managers import league_table
    from .season_expectations import on_pace
    from .trade_standing import view as standing_view, words as standing_words
    from .trade_wants import asset_matches, wants_payload
    from .window_projection import TIER_ORDER, TIER_WORDS

    context = dashboard_read_context(canonical, save_path)
    save = context["save"]
    active = transaction_read_active(context)
    team = resolve_team(active, str(payload.get("team") or save.get("meta", {}).get("user_team_abbrev") or "GSW"))
    tid = team["id"]
    mine = (save.get("meta") or {}).get("user_team_id")
    dashboard = team_dashboard(root, canonical, save_path, team["abbrev"], prepared_save=save, prepared_active=active,
                               persist_repairs=False)
    read = team_front_office_read_for(save, active, team["abbrev"])
    if read is not None:
        dashboard = {**dashboard, "front_office_read": read}
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)[:10]
    morale = morale_report(canonical, save_path, team["abbrev"], prepared_save=save, prepared_active=active)

    # The general manager (Stage 2 saves): his record and reputation, and how he feels about dealing with you.
    gm = None
    table = league_table(save, {"teams": list(canonical.get("teams") or [])})
    if table.get("enabled"):
        gm = next((dict(row) for row in table.get("rows") or [] if row.get("team_id") == tid), None)
        if gm and not gm.get("user"):
            gm["standing"] = standing_view(save, tid, today)
    plan = (save.get("team_plans") or {}).get(tid) or {}
    state = next((row for row in active.get("team_strategic_states", []) if row.get("team_id") == tid), {})
    window = {"phase": plan.get("window_phase") or state.get("window_phase"), "strategy": plan.get("strategy"),
              "league_rank": plan.get("league_rank"), "reason": plan.get("strategy_reason")}

    # The fit tiers the AI uses (window_projection.importance_tier), each player listed under his tier.
    players = {p["id"]: p for p in active.get("players", []) if p.get("team_id") == tid}
    tiers_by_player = plan.get("importance_tiers") or state.get("importance_tiers") or {}
    tiers = []
    for tier in TIER_ORDER:
        rows = []
        for player_id, value in tiers_by_player.items():
            player = players.get(player_id)
            if value != tier or not player:
                continue
            attrs = player_display_attribute_summary(active, player_id)
            rows.append({"id": player_id, "name": player.get("name"), "position": compact_position(player.get("position")),
                         "age": player.get("display_age", player.get("age")), "overall": attrs.get("overall"),
                         "headshot_url": player.get("headshot_url")})
        rows.sort(key=lambda row: (-(row["overall"] or 0), str(row["name"])))
        tiers.append({"tier": tier, "label": TIER_WORDS[tier], "players": rows})

    # The trading block: what a computer team lists (or what you listed, for your own team).
    manual = (save.get("team_trade_blocks") or {}).get(tid)
    block_players = []
    for entry in active.get("trade_block_entries", []):
        player = players.get(entry.get("player_id"))
        if entry.get("team_id") != tid or not player:
            continue
        attrs = player_display_attribute_summary(active, player["id"])
        words = [BLOCK_REASON_WORDS[reason] for reason in entry.get("reasons") or [] if reason in BLOCK_REASON_WORDS]
        block_players.append({"id": player["id"], "name": player.get("name"), "position": compact_position(player.get("position")),
                              "age": player.get("display_age", player.get("age")), "overall": attrs.get("overall"),
                              "willingness": entry.get("willingness"), "score": entry.get("block_score"), "reasons": words,
                              "headshot_url": player.get("headshot_url")})
    block_players.sort(key=lambda row: (-(row["score"] or 0), str(row["name"])))
    block_picks = []
    pick_ids = set((save.get("team_trade_block_picks") or {}).get(tid) or [])
    if pick_ids:
        block_picks = [{"id": pick["id"], "label": pick_display_label(active, pick).split(";")[0].split("\n")[0]} for pick in tradeable_picks_for_team(active, tid)
                       if pick["id"] in pick_ids]

    # Its wants, and which of your players and picks fit each one.
    wants = wants_for_display(active, wants_payload(active, save, tid))
    assets = []
    if mine and mine != tid:
        assets = [{"kind": "player", "id": p["id"], "label": p.get("name")} for p in active.get("players", [])
                  if p.get("team_id") == mine and not p.get("_inactive_player")]
        assets += [{"kind": "pick", "id": pick["id"], "label": pick_display_label(active, pick).split(";")[0].split("\n")[0]}
                   for pick in tradeable_picks_for_team(active, mine)]
        assets += [{"kind": "pick_swap", "id": swap["id"], "label": str(swap.get("label") or "Swap right").split(";")[0].split("\n")[0]}
                   for swap in tradeable_pick_swaps_for_team(active, mine)]
    fits: dict[str, list[dict[str, Any]]] = {}
    for asset in assets:
        for match in asset_matches(active, tid, {"kind": asset["kind"], "id": asset["id"]}):
            fits.setdefault(match["want_id"], []).append({"kind": asset["kind"], "id": asset["id"], "label": asset["label"],
                                                          "status": match.get("status"), "score": round(float(match.get("score") or 0), 2)})
    for rows in fits.values():
        rows.sort(key=lambda row: (-row["score"], str(row["label"])))
    return {
        "team": {"id": tid, "abbrev": team["abbrev"], "name": team.get("name"), "conference": team.get("conference")},
        "is_user_team": tid == mine,
        "pace": on_pace(active, save, tid),
        "identity": team_identity_for(root, context, save_path, tid),
        "rivals": team_rivals_for(root, context, canonical, save_path, tid),
        "dashboard": dashboard, "gm": gm, "window": window,
        "morale": {"players": [{"player": {"id": (row.get("player") or {}).get("id")}, "morale": row.get("morale")}
                               for row in morale.get("players") or []],
                   "team_morale": morale.get("team_morale"), "fan_confidence": morale.get("fan_confidence")},
        "tiers": tiers,
        "block": {"players": block_players, "picks": block_picks, "listed_by_gm": manual is not None},
        "wants": {"entries": [w for w in wants.get("entries", []) if w.get("active") is not False],
                  "roster": wants.get("roster", []), "fits": fits},
    }


def rivalry_history(root: Path, context: dict[str, Any], canonical: dict[str, Any], save_path: Path):
    """The save's rivalry history (rivalries.py), built once per save revision on the shared read context."""
    from .rivalries import Rivalries
    cached = context["snapshots"].get("rivalries")
    if cached is None:
        cached = context["snapshots"]["rivalries"] = Rivalries(root, context["save"], list(canonical.get("teams") or []), save_path)
    return cached


def team_rivals_for(root: Path, context: dict[str, Any], canonical: dict[str, Any], save_path: Path, team_id: str) -> list[dict[str, Any]]:
    """One team's top rivals, or nothing when the history cannot be read (the page still opens without it)."""
    try:
        return rivalry_history(root, context, canonical, save_path).team_rows(team_id)
    except Exception as exc:  # noqa: BLE001 - a decorative section must never take its page down with it
        print(f"rivalries unavailable: {exc!r}", file=sys.stderr)
        return []


def league_identity_table(root: Path, context: dict[str, Any], save_path: Path) -> dict[str, dict[str, Any]]:
    """Every team's playstyle identity (team_identity.league_identities), built once per save revision on the shared
    read context: about a second for the league, asked for only outside a sim."""
    from .history_store import active_season_floor, load_history_records
    from .player_archetype import player_archetype
    from .team_identity import VERSION, league_identities
    key = ("team_identity", VERSION)
    cached = context["snapshots"].get(key)
    if cached is not None:
        return cached
    # Built outside the context's build lock: it only reads, and Home's other requests must not wait on it.
    save = context["save"]
    active = transaction_read_active(context)
    archived = load_history_records(save_path, save, "player_game_logs", event_date_from=active_season_floor(save))
    logs = {str(row.get("id") or ""): row for row in archived}
    logs.update({str(row.get("id") or ""): row for row in save.get("player_game_logs") or [] if isinstance(row, dict)})
    table = league_identities(root, active, save, list(logs.values()),
                              label_for=lambda player_id: player_archetype(active, player_id))
    context["snapshots"][key] = table
    return table


def team_identity_for(root: Path, context: dict[str, Any], save_path: Path, team_id: str) -> dict[str, Any] | None:
    """One team's playstyle identity, or None when it cannot be built (the page still opens without it)."""
    try:
        return league_identity_table(root, context, save_path).get(team_id)
    except Exception as exc:  # noqa: BLE001 - a decorative section must never take its page down with it
        print(f"team identity unavailable: {exc!r}", file=sys.stderr)
        return None


def team_identity_payload(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """The team_identity action: one team's identity (your team when none is named), for Home's Roster screen."""
    context = dashboard_read_context(canonical, save_path)
    save = context["save"]
    active = transaction_read_active(context)
    team = resolve_team(active, str(payload.get("team") or save.get("meta", {}).get("user_team_abbrev") or "GSW"))
    return {"team": {"id": team["id"], "abbrev": team["abbrev"]},
            "identity": team_identity_for(root, context, save_path, team["id"])}


def team_wants_action(canonical, save_path, payload, action="team_wants"):
    from .trade_wants import (VERSION, normalize_wants, ownership_keys, wants_payload,
                              clear_wants_cache, asset_matches)
    assets = payload.get('assets', [])
    if not isinstance(assets, list):
        raise AppActionError('Assets must be a list.')
    if action == 'team_wants':
        # The dashboard already owns these projections for this save revision.
        # Edits below keep their fresh, privately owned validation inputs.
        context = dashboard_read_context(canonical, save_path)
        save = context['save']
        active = transaction_read_active(context)
    else:
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        active = with_transaction_context(canonical_with_save(canonical, save))
    team = resolve_team(active, str(payload.get('team') or save.get('meta', {}).get('user_team_abbrev') or 'GSW'))
    tid = team['id']
    record = save.get('team_trade_wants', {}).get(tid, {})
    if action != 'team_wants':
        if tid != save.get('meta', {}).get('user_team_id'):
            raise AppActionError("Only your team's wants can be edited.")
        if payload.get('revision') is not None and payload['revision'] != record.get('revision', 0):
            raise AppActionError('Wants changed. Refresh before editing them again.')
        if action == 'set_team_wants':
            allowed = {p['id'] for p in active.get('players', []) if p.get('team_id') == tid}
            allowed.update(w.get('target_player_id') for w in record.get('entries', []) if w.get('kind') == 'upgrade')
            try:
                entries = normalize_wants(wants_from_display(active, payload.get('entries'), record.get('entries')), allowed)
            except ValueError as error:
                raise AppActionError(str(error)) from error
            from .trade_wants import player_facts, swap_want_issue
            from .save import player_position_tokens
            previous = {w['id']: w for w in record.get('entries', [])}
            for want in entries:
                if previous.get(want.get('id')) == want:
                    continue   # unchanged since it was saved (review, Dec 15)
                issue = swap_want_issue(active, tid, want)
                if issue:
                    raise AppActionError(issue)
            for want in entries:
                if want['kind'] == 'upgrade':
                    target = next((p for p in active['players'] if p['id'] == want['target_player_id']), None)
                    if target and target.get('team_id') == tid:
                        want['target_snapshot'] = {'facts': player_facts(active, target), 'positions': player_position_tokens(target)}
                    elif previous.get(want['id'], {}).get('target_player_id') == want['target_player_id']:
                        want['target_snapshot'] = previous[want['id']].get('target_snapshot')
            record = {'version': VERSION, 'entries': entries, 'revision': record.get('revision', 0)+1,
                      'reminder_seen': ownership_keys(active, tid)}
        else:
            current = wants_payload(active, save, tid)
            if payload.get('reminder_token') != current['reminder_token']:
                raise AppActionError('New acquisitions arrived. Review the updated reminder.')
            record = {**record, 'reminder_seen': ownership_keys(active, tid)}
        save.setdefault('team_trade_wants', {})[tid] = record
        write_save(save_path, save)
        active['team_trade_wants'] = deepcopy(save['team_trade_wants'])
        clear_wants_cache(active)
    result = wants_for_display(active, wants_payload(active, save, tid))
    result['teams'] = [{'id': t['id'], 'abbrev': t['abbrev']} for t in active.get('teams', [])]
    result['editable'] = tid == save.get('meta', {}).get('user_team_id')
    result['matches'] = {a['id']: deepcopy(asset_matches(active, tid, a)) for a in assets[:80]
                         if isinstance(a, dict) and a.get('kind') in {'player', 'pick', 'pick_swap'} and isinstance(a.get('id'), str)}
    return result


# The trade-block reasons (transactions.trade_block_score) in the words the Recommended button shows.
BLOCK_REASON_WORDS = {
    "older_than_team_timeline": "Older than the group you are building around",
    "upgradeable_expensive_rotation_slot": "Paid like a starter, plays like a reserve",
    "negative_contract_value": "His contract costs more than his play is worth",
    "position_surplus": "You are deep at his position",
    "health_risk_for_win_now_team": "An injury risk for a team trying to win now",
    "blocked_prospect": "A young player with no minutes here",
}
BLOCK_RECOMMENDATION_MIN_SCORE = 28.0   # the score at which a computer team lists a player (build_trade_block_entries)


def team_block_recommendation(active: dict[str, Any], team_id: str, limit: int = 6) -> list[dict[str, Any]]:
    """The players a computer front office would list for this team, best case first (the Recommended button on your
    trade block). The same scoring computer teams use for their own blocks, with nobody listed by hand: a read only,
    nothing is saved until the user accepts it (set_team_block). Core players and LeBron James are never suggested."""
    from types import SimpleNamespace
    from .transactions import fallback_asset_valuation, goat_exception_player, trade_block_score
    state = next((row for row in active.get("team_strategic_states", []) if row.get("team_id") == team_id), None)
    if not state:
        return []
    values = {row.get("player_id"): row for row in active.get("player_asset_valuations", [])}
    plan = (active.get("team_plans") or {}).get(team_id) or {}
    core = set(plan.get("core_ids") or state.get("core_candidates") or [])
    reading = SimpleNamespace(team_id=team_id, phase=state.get("phase"), excesses=list(state.get("excesses") or []))
    neutral = {"player_value": 0.0, "on_court_value": 0.0, "contract_surplus": 0.0, "health_risk": 0.0, "development_upside": 0.0}
    rows = []
    for player in active.get("players", []):
        if player.get("team_id") != team_id or player.get("_inactive_player") or player["id"] in core or goat_exception_player(player):
            continue
        valuation = values.get(player["id"]) or fallback_asset_valuation(player)
        score, reasons, _preferred = trade_block_score(active, player, SimpleNamespace(**{**neutral, **valuation}), reading)
        words = [BLOCK_REASON_WORDS[reason] for reason in reasons if reason in BLOCK_REASON_WORDS]
        if score < BLOCK_RECOMMENDATION_MIN_SCORE or not words:
            continue
        rows.append({"player_id": player["id"], "name": player.get("name"), "score": round(float(score), 1), "reasons": words})
    rows.sort(key=lambda row: (row["score"], str(row["player_id"])), reverse=True)
    return rows[:limit]


def set_team_block_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    if team["id"] != save.get("meta", {}).get("user_team_id"):
        raise AppActionError("Only your team's trade block can be edited.")
    ids = payload.get("player_ids")
    pick_ids = payload.get("pick_ids", save.get("team_trade_block_picks", {}).get(team["id"], []))
    for values in (ids, pick_ids):
        if not isinstance(values, list) or any(not isinstance(value, str) for value in values) or len(values) > 6 or len(set(values)) != len(values):
            raise AppActionError("Choose up to six different assets for the trade block.")
    if len(ids) + len(pick_ids) > 6:
        raise AppActionError("Choose up to six assets total for the trade block.")
    roster = {p["id"] for p in active.get("players", []) if p.get("team_id") == team["id"]}
    if any(player_id not in roster for player_id in ids):
        raise AppActionError("Every player on your trade block must belong to your team.")
    eligible_picks = {pick["id"] for pick in tradeable_picks_for_team(active, team["id"])} if pick_ids else set()
    if any(pick_id not in eligible_picks for pick_id in pick_ids):
        raise AppActionError("Every pick on your trade block must be owned by your team and available to trade.")
    save.setdefault("team_trade_blocks", {})[team["id"]] = ids
    save.setdefault("team_trade_block_picks", {})[team["id"]] = pick_ids
    write_save(save_path, save)
    return {"status": "updated", "team_block_player_ids": ids, "team_block_pick_ids": pick_ids}


def draft_asset_pick_payload(active: dict[str, Any], pick: dict[str, Any], phase: str, source_pick: dict[str, Any] | None = None) -> dict[str, Any]:
    from .trade_pick_terms import pick_rule_lock_reason
    teams = {row["id"]: row.get("abbrev") for row in active.get("teams", [])}
    condition = pick_display_label(active, pick) if pick.get("_ranked_entitlement") else pick_obligation_context_note(active, pick)
    protection = clean_pick_protection_summary(pick)
    no_conditions = {"unprotected", "unprotected; no additional conditions", "unprotected. no additional conditions"}
    if protection.lower().strip(". ") in no_conditions:
        protection = ""
    if condition.lower().strip(". ") in no_conditions:
        condition = ""
    if pick.get("_apron_frozen"):
        from .frozen_picks import LABELS
        condition = LABELS[pick["_apron_frozen"]]
    elif pick.get("_obligation_locked") and not condition:
        notes = []
        for obligation in pick.get("_obligations", []):
            if not obligation.get("_fallback_lock"):
                continue
            primary = pick_by_id(active, obligation.get("primary_pick_id")) or {}
            original = teams.get(primary.get("original_team_id")) or "TBD"
            receiver = teams.get(obligation.get("receiver_team_id")) or "TBD"
            primary_label = f"{primary.get('season', '----')} R{primary.get('round', '?')} {original}"
            protection_label = pick_obligation_label(obligation)
            notes.append(f"Fallback for {primary_label} ({protection_label}); {receiver} receives this pick if the primary lands in its protected range")
        if not notes:
            notes.append('Unavailable: conditional draft obligation requires review')
        condition = "; ".join(notes)
    label = pick_display_label(active, pick)
    if condition and condition not in label:
        label += f"; {condition}"
    return {
        "kind": "pick", "id": pick.get("id"), "value": pick.get("id"),
        "pick_presentation": pick_presentation(active, pick),
        "label": label, "season": pick.get("season"), "round": pick.get("round"),
        "original_team_id": pick.get("original_team_id"),
        "original_team_abbrev": teams.get(pick.get("original_team_id")) or team_id_to_abbrev(pick.get("original_team_id")),
        "current_owner_team_id": pick.get("current_owner_team_id"),
        "current_owner_team_abbrev": teams.get(pick.get("current_owner_team_id")) or team_id_to_abbrev(pick.get("current_owner_team_id")),
        "protection_summary": protection,
        "has_protection": bool(protection or any(term.get("type") == "protected_pick" for term in pick.get("_obligations", []))),
        "condition_summary": condition,
        "has_conditions": bool(condition or protection or pick.get("_obligation_locked")),
        "terms_editable": not bool(pick_rule_lock_reason(pick)),
        "terms_lock_reason": pick_rule_lock_reason(pick),
        **({"frozen": True} if pick.get("_apron_frozen") == "frozen" else {}),
        "trade_value": round(pick_asset_value(pick, phase), 2),
    }


def shooting_line(totals: dict[str, Any]) -> dict[str, Any]:
    """This season's shooting for a player in a trade list or an offer: FG%, 3P% and true shooting (None with no shots)."""
    made, tries, threes, three_tries, points, free = (float((totals or {}).get(key) or 0.0) for key in ("fgm", "fga", "fg3m", "fg3a", "points", "fta"))
    load = tries + 0.44 * free
    return {"fg_pct": round(made / tries * 100, 1) if tries else None,
            "fg3_pct": round(threes / three_tries * 100, 1) if three_tries else None,
            "ts_pct": round(points / (2.0 * load) * 100, 1) if load else None}


def season_minutes(totals: dict[str, Any]) -> float:
    """Minutes a game this season for a player in a trade list, an offer or a found deal."""
    return round(float((totals or {}).get("minutes") or 0.0) / max(1, int((totals or {}).get("games") or 0)), 1)


def team_assets_payload(canonical: dict[str, Any], save_path: Path, team_query: str) -> dict[str, Any]:
    context = dashboard_read_context(canonical, save_path)
    save = context["save"]
    active = transaction_read_active(context)
    team = resolve_team(active, team_query)
    cached = context.setdefault("team_assets", {}).get(team["id"])
    if cached is not None:
        return cached
    values = {item.get("player_id"): item for item in active.get("player_asset_valuations", [])}
    team_state = next((state for state in active.get("team_strategic_states", []) if state.get("team_id") == team["id"]), {})
    phase = str(team_state.get("phase") or "balanced")
    current_date = save.get("state", {}).get("current_date")
    team_games = int((save.get("team_records", {}).get(team["id"]) or {}).get("wins", 0)) + int((save.get("team_records", {}).get(team["id"]) or {}).get("losses", 0))
    stats = save.get("player_season_stats", {})
    health = {state.get("player_id"): state for state in save.get("health_states", [])}
    from .teammates import ties_for_team
    people_ties = ties_for_team(active, save, team["id"])   # your own team only (empty for other teams)
    # Who can't be traded today (just traded or signed, and the like): the trade lists mark the row (UI notes Dec 11),
    # with the day he can be, from the trade rules' own reading (trade_finance_search, trade_near_legal).
    from .trade_finance_search import unavailable_players
    from .trade_near_legal import tradable_from
    held_today = unavailable_players(active, str(current_date or CANONICAL_START_DATE))
    players = []
    for player in active.get("players", []):
        if player.get("team_id") != team["id"]:
            continue
        valuation = values.get(player.get("id"), fallback_asset_valuation(player))
        attrs = player_display_attribute_summary(active, player["id"])
        offense_parts = [
            float(attrs.get(key))
            for key in ("shooting", "creation", "passing")
            if attrs.get(key) is not None
        ]
        totals = stats.get(player["id"], {})
        games = max(1, int(totals.get("games") or 0))
        salary = contract_summary(contract_for_player(active, player["id"]), str(active.get("meta", {}).get("active_season") or ""))
        players.append(
            {
                "kind": "player",
                "id": player["id"],
                "value": player["name"],
                "name": player.get("name"),
                "label": player.get("name"),
                "headshot_url": player.get("headshot_url"),
                "position": compact_position(player.get("position")),
                "age": player.get("display_age", player.get("age")),
                "height": height_label(player),
                "mpg": display_minutes_projection(player),
                "ppg": round(float(totals.get("points") or 0.0) / games, 1) if totals else 0.0,
                "rpg": round(float(totals.get("rebounds") or 0.0) / games, 1) if totals else 0.0,
                "apg": round(float(totals.get("assists") or 0.0) / games, 1) if totals else 0.0,
                "gp": int(totals.get("games") or 0),
                "season_mpg": season_minutes(totals),
                **shooting_line(totals),
                "team_games": team_games,
                "health": health_label(health.get(player["id"]), current_date),
                "ties": people_ties.get(str(player["id"]), []),
                "contract": salary,
                "contract_terms": block_contract_terms(contract_for_player(active, player["id"]), str(active.get("meta", {}).get("active_season") or "")),
                "salary_by_year": player_salary_table(active, player["id"]),
                "option_by_year": player_option_table(active, player),
                "primary_off_role": player.get("primary_off_role"), "primary_def_role": player.get("primary_def_role"),
                "ratings": attrs,
                "trade_value": round(market_trade_target_value(player, valuation), 2),
                "health_risk": round(float(valuation.get("health_risk") or 0), 1),
                "injury_body": injury_body_compact(active, player, health.get(player["id"])),
                "upside_remaining": round(max(0.0, min(5.0, float(valuation.get("development_upside") or 0) / 22.0 * 5.0)), 1),
                **({"trade_hold": {"until": tradable_from(active, player["id"], str(current_date or CANONICAL_START_DATE))}}
                   if player["id"] in held_today else {}),
            }
        )
    players.sort(key=lambda item: (float(item.get("trade_value") or 0), float(item.get("mpg") or 0), item.get("name") or ""), reverse=True)
    used_picks = {pick_id for pick_id, owner in (save.get("draft_pick_overrides") or {}).items() if owner == "used_draft_pick"}
    source_picks = {pick.get("id"): pick for pick in canonical.get("draft_picks", [])}
    picks = []
    for pick in tradeable_picks_for_team(active, team["id"]):
        if pick.get("id") in used_picks:
            continue
        picks.append(draft_asset_pick_payload(active, pick, phase, source_picks.get(pick.get("id"))))
    picks.sort(key=lambda item: (float(item.get("trade_value") or 0), str(item.get("season") or ""), -int(item.get("round") or 9)), reverse=True)
    swaps = []
    for swap in tradeable_pick_swaps_for_team(active, team["id"]):
        pick_a = pick_by_id(active, swap.get("team_a_pick_id"))
        pick_b = pick_by_id(active, swap.get("team_b_pick_id"))
        swaps.append(
            {
                "kind": "pick_swap",
                "pick_presentation": swap_presentation(active, pick_swap_by_id(active, swap.get("id"))),
                "id": swap.get("id"),
                # The two picks the right swaps: the trade screens show the right with its pick and move it with the
                # pick when the holder would otherwise keep it without either (transactions.split_swap_right_issues).
                "pick_ids": [pid for pid in (swap.get("team_a_pick_id"), swap.get("team_b_pick_id")) if pid],
                "value": swap.get("id"),
                "label": pick_swap_display_label(active, pick_swap_by_id(active, swap.get("id"))),
                "season": swap.get("season"),
                "round": swap.get("round"),
                "original_team_ids": [
                    item.get("original_team_id")
                    for item in (pick_a, pick_b)
                    if item and item.get("original_team_id")
                ],
                "original_team_abbrevs": [
                    next(
                        (team_row.get("abbrev") for team_row in active.get("teams", []) if team_row.get("id") == item.get("original_team_id")),
                        team_id_to_abbrev(item.get("original_team_id")),
                    )
                    for item in (pick_a, pick_b)
                    if item and item.get("original_team_id")
                ],
                "condition_summary": pick_swap_display_label(active, pick_swap_by_id(active, swap.get("id"))),
                "current_owner_team_id": swap.get("current_rights_holder_team_id"),
                "current_owner_team_abbrev": team.get("abbrev"),
                "has_conditions": True,
                "trade_value": round(pick_swap_asset_value(active, swap, phase), 2),
            }
        )
    swaps.sort(key=lambda item: (float(item.get("trade_value") or 0), str(item.get("season") or "")), reverse=True)
    compact_pick_ids = {pick["id"] for pick in picks}
    extended_picks = [*picks, *swaps]
    for pick in active.get("draft_picks", []):
        if pick.get("id") in compact_pick_ids or pick.get("id") in used_picks or pick.get("status") in {"used_draft_pick", "expired_draft_pick"}:
            continue
        if pick.get("status") == "forfeited":
            if pick.get("original_team_id") == team["id"]:
                extended_picks.append({
                    "kind": "pick", "id": pick["id"], "status": "forfeited", "is_additional": True,
                    "season": pick.get("season"), "round": pick.get("round"),
                    "original_team_id": pick.get("original_team_id"),
                    "original_team_abbrev": team.get("abbrev"),
                    "current_owner_team_id": None, "current_owner_team_abbrev": None,
                    "label": f"{pick.get('season')} R{pick.get('round')} {team.get('abbrev')} — forfeited; no owner",
                    "trade_value": 0, "pick_presentation": None, "has_protection": False,
                })
            continue
        involved_in_condition = any(team["id"] in {obligation.get(field) for field in ("sender_team_id", "receiver_team_id", "current_rights_holder_team_id", "original_rights_holder_team_id")} for obligation in pick.get("_obligations", []))
        if team["id"] not in {pick.get("original_team_id"), pick.get("current_owner_team_id")} and not involved_in_condition:
            continue
        extended_picks.append({**draft_asset_pick_payload(active, pick, phase, source_picks.get(pick.get("id"))), "is_additional": True})
    current_season = str(save.get("meta", {}).get("season") or CANONICAL_SEASON)
    cap_by_year = {
        season_label_for_app(season_start_year_for_app(current_season) + offset): team_cap_summary(
            active,
            save,
            team["id"],
            season=season_label_for_app(season_start_year_for_app(current_season) + offset),
        )
        for offset in range(4)
    }
    teams_by_id = {item.get("id"): item for item in active.get("teams", [])}
    players_by_id = {item.get("id"): item for item in active.get("players", [])}
    league_block = []
    for entry in sorted(
        active.get("trade_block_entries", []),
        key=lambda item: (float(item.get("block_score") or 0), str(item.get("player_id") or "")),
        reverse=True,
    ):
        player = players_by_id.get(entry.get("player_id"))
        block_team = teams_by_id.get(entry.get("team_id"))
        if not player or not block_team or block_team.get("id") == team.get("id"):
            continue
        attrs = player_display_attribute_summary(active, player["id"])
        offense_parts = [
            float(attrs.get(key))
            for key in ("shooting", "creation", "passing")
            if attrs.get(key) is not None
        ]
        # The trade block's "show for each player" lines (minutes, roles, contracts, stats) read the same fields as
        # your own players' rows above.
        totals = stats.get(player["id"], {})
        games = max(1, int(totals.get("games") or 0))
        league_block.append(
            {
                "player_id": player.get("id"),
                "name": player.get("name"),
                "headshot_url": player.get("headshot_url"),
                "team_id": block_team.get("id"),
                "team_abbrev": block_team.get("abbrev"),
                "age": player.get("display_age", player.get("age")),
                "height": height_label(player),
                "position": compact_position(player.get("position")),
                "overall": attrs.get("overall"),
                "offense": attrs.get('offense', round(sum(offense_parts) / len(offense_parts), 1) if offense_parts else attrs.get("overall")),
                "defense": attrs.get("defense"),
                "contract": contract_summary(contract_for_player(active, player["id"]), str(active.get("meta", {}).get("active_season") or "")),
                "contract_terms": block_contract_terms(contract_for_player(active, player["id"]), str(active.get("meta", {}).get("active_season") or "")),
                "salary_by_year": player_salary_table(active, player["id"]),
                "option_by_year": player_option_table(active, player),
                "mpg": display_minutes_projection(player),
                "ppg": round(float(totals.get("points") or 0.0) / games, 1) if totals else 0.0,
                "rpg": round(float(totals.get("rebounds") or 0.0) / games, 1) if totals else 0.0,
                "apg": round(float(totals.get("assists") or 0.0) / games, 1) if totals else 0.0,
                "gp": int(totals.get("games") or 0),
                "primary_off_role": player.get("primary_off_role"), "primary_def_role": player.get("primary_def_role"),
                "trade_value": round(market_trade_target_value(player, values.get(player.get("id"), fallback_asset_valuation(player))), 2),
                "block_score": entry.get("block_score"),
                "willingness": entry.get("willingness"),
                "health": health_label(health.get(player["id"]), current_date),
            }
        )
        if len(league_block) >= 60:
            break
    from .trade_wants import wants_payload
    # A frozen pick can't be traded, but it is still the team's pick: its own lists show it, marked.
    frozen = [{**row, "is_additional": False} for row in extended_picks
              if row.get("frozen") and row.get("current_owner_team_id") == team["id"]]
    draft_assets = draft_assets_display(active, [*picks, *swaps, *frozen], team["id"])
    extended_draft_assets = draft_assets_display(active, extended_picks, team["id"])
    # Shared pick conditions in a few words: what this team holds, and what the user's team would get for it.
    user_team_id = save.get("meta", {}).get("user_team_id")
    for asset in [*picks, *swaps, *draft_assets, *extended_draft_assets]:
        if asset.get("kind", "pick") not in {"pick", "pick_swap"} or asset.get("status") == "forfeited":
            continue
        kind = asset.get("kind", "pick")
        view = receiver_view(active, kind, asset.get("id"), team["id"])
        if view:
            asset["holder_view"] = view
        if user_team_id and user_team_id != team["id"]:
            view = receiver_view(active, kind, asset.get("id"), user_team_id)
            if view:
                asset["user_view"] = view
    from .trade_payroll import builder_payroll
    result = {
        "team": team,
        "trade_payroll": builder_payroll(active, team["id"], players),
        "record": (save.get("team_records") or {}).get(team["id"], {}),
        "cap": team_cap_summary(active, save, team["id"]),
        "cap_by_year": cap_by_year,
        "players": players,
        "picks": picks,
        "pick_swaps": swaps,
        "draft_assets": draft_assets,
        "extended_draft_assets": extended_draft_assets,
        "league_block": league_block,
        "team_block_player_ids": [player_id for player_id in save.get("team_trade_blocks", {}).get(team["id"], []) if any(p["id"] == player_id for p in players)],
        "team_block_pick_ids": [pick_id for pick_id in save.get("team_trade_block_picks", {}).get(team["id"], []) if any(p["id"] == pick_id for p in picks)],
        "wants": wants_for_display(active, wants_payload(active, save, team['id'])),
        # Your own team only: who a front office in your place would list (the Recommended button).
        "block_recommendation": team_block_recommendation(active, team["id"]) if team["id"] == user_team_id else [],
        "assets": [*players, *picks, *swaps],
    }
    context["team_assets"][team["id"]] = result
    return result


def prospect_card_payload(canonical: dict[str, Any], save_path: Path, prospect_id: str, year: str = "") -> dict[str, Any]:
    from .play import prospect_scout_display, scouting_report_for
    from .college_season import FIRST_PLAYED_SEASON, label as season_label, real_prospect_seasons
    from .prospect_cards import college_production, prospect_inputs_profile
    from .spatial import prospect_spatial_profile

    context = dashboard_read_context(canonical, save_path)
    save = context['save']
    active = transaction_read_active(context)
    team = resolve_team(active, user_team_abbrev(canonical, save_path))
    saved_class = (save.get('draft_state') or {}).get('draft') or {}
    prospect = next((row for row in [*saved_class.get('draft_prospects', []), *active.get('draft_prospects', [])]
                     if str(row.get('id')) == prospect_id), None)
    if prospect is None:
        board = draft_board_report(active, team['abbrev'], year or current_draft_year(save), limit=None)
        prospect = next((row.get('prospect', row) for row in board.get('entries', []) if str(row.get('prospect', row).get('id')) == prospect_id), None)
    if prospect is None:
        raise AppActionError(f'No prospect found with id {prospect_id!r}.')
    scout = prospect_scout_display(active, prospect, team['id'], save)
    report = scouting_report_for(active, prospect_id, team['id'], prospect=prospect)
    visible = prospect_card_ratings(prospect, scout, report)
    profile = prospect_inputs_profile(active, prospect, report, prospect_visible_traits(scout.get('scouted_pct')), save)
    boards = prospect_two_boards(active, team, prospect, year or current_draft_year(save))
    style = prospect_style_payload(context, active, prospect, report, scout.get('scouted_pct'), comps=True,
                                   team_id=team['id'], year=year or current_draft_year(save))
    from .real_prospects import college_card, real_entry_for, scouting_card
    from .faces import prospect_headshot_url
    real = real_entry_for({**prospect, 'draft_year': prospect.get('draft_year') or year or current_draft_year(save)}) or {}
    college = real.get('college')
    # College games are played as the save's calendar reaches them (college_season.py, display only).
    today_text = str((save.get('state') or {}).get('current_date') or '')[:10]
    today = date.fromisoformat(today_text) if today_text else None
    seed = (save.get('meta') or {}).get('seed') or 0
    if college:
        # Real college player: his real seasons before the career began, then the ones played in this save.
        career, logs = college_card(college)['seasons'], []
        if today:
            career = real_prospect_seasons(college, career, prospect_id, seed, today,
                                           prospect.get('draft_year') or year or current_draft_year(save))
        season = career[0] if career else {'college_team': college.get('team'), 'season': season_label(FIRST_PLAYED_SEASON)}
    elif real:
        # Real high-school or international prospect: no college games to show (none are invented).
        season, logs, career = {'college_team': prospect.get('source_team')}, [], []
    else:
        season, logs = college_production(prospect, today)
        career = [season]
    upside_unlocked = float(scout.get('scouted_pct') or 0) >= 100
    from .save import display_rating_to_summary, positional_rating_reference
    # The same growth meter as a signed player's card: 22 points of growth on the AI's overall scale fill it.
    growth = (display_rating_to_summary(active, 'overall', scout.get('potential') or 0)
              - display_rating_to_summary(active, 'overall', scout.get('now') or 0))
    reference, reference_label = positional_rating_reference(active, prospect.get('position'))
    return {
        'rating_league_averages': reference, 'rating_average_label': reference_label,
        'is_prospect': True, 'player_id': prospect_id, 'name': prospect.get('name'),
        'headshot_url': prospect_headshot_url(prospect),
        'position': compact_position(prospect.get('position')), 'age': whole_prospect_age(prospect.get('age')),
        'height': height_label(prospect), 'draft_year': prospect.get('draft_year'),
        'source_team': prospect.get('source_team'), 'overall': scout.get('now'),
        'ratings': visible['ratings'], 'scouting_coverage': scout.get('scouted_pct', 0),
        'inputs_profile': profile,
        'upside_unlocked': upside_unlocked,
        'upside_remaining': round(max(0, min(5, growth / 22 * 5)), 1) if upside_unlocked else None,
        'scout_call': scout_calls.for_prospect(save, team['id'], prospect_id),
        'board_rank': boards.get('consensus_rank') or prospect.get('rank'),
        'rank_range': ({'low': boards['consensus_middle'][0], 'high': boards['consensus_middle'][1]} if boards else prospect.get('rank_range') or {}),
        'draft_boards': boards,
        'season': season, 'career_seasons': career,
        'recent_games': logs, 'recent_game_table': logs[-5:],
        'college_profile': college_card(college) if college else None,
        'scouting_profile': prospect_scouting_profile(scouting_card(real.get('scouting')), prospect, visible['ratings'], reference),
        'spatial_profile': prospect_spatial_profile(active, prospect, include_chart=True),
        **style,
    }


def prospect_scouting_profile(
    real: dict[str, Any] | None, prospect: dict[str, Any], ratings: dict[str, Any], reference: dict[str, Any],
) -> dict[str, Any] | None:
    """The card's "Scouts like" and "Concerns": a real prospect's public notes, or for anyone without them notes read
    from the ratings his scouts have revealed (prospect_notes.py). `generated` tells the card the notes are the game's."""
    if real and (real.get("strengths") or real.get("weaknesses")):
        return real
    from .prospect_notes import generated_scouting_notes

    notes = generated_scouting_notes(prospect, ratings, reference)
    if real:
        return {**real, **notes}
    return {"generated": True, "rank_label": None, "rank_hint": None, "where": None, "declare_note": None, **notes}


def prospect_two_boards(active: dict[str, Any], team: dict[str, Any], prospect: dict[str, Any], year: Any) -> dict[str, Any]:
    """The prospect card's two boards: the league consensus (rank and spread) and the user's scouts' board (rank,
    monthly change, now-vs-upside read, coverage), with a plain sentence for any gap between them."""
    from .draft_scouting import class_scouting, previous_month_ranks, where_scouts_differ

    prospect_id = str(prospect.get('id') or prospect.get('prospect_id') or '')
    draft_year = str(prospect.get('draft_year') or year or '')
    try:
        scouting = class_scouting(active, draft_year)
    except (KeyError, ValueError, TypeError):
        return {}
    report = (scouting['reports'].get(team['id']) or {}).get(prospect_id)
    consensus = scouting['consensus'].get(prospect_id)
    if not report or not consensus:
        return {}
    previous = previous_month_ranks(active, draft_year, team['id'], scouting['month']).get(prospect_id) if not scouting['ahead'] else None
    differ = where_scouts_differ(scouting, team['id'], prospect_id)
    gap = int(report['scout_rank']) - int(consensus['rank'])
    if differ and abs(gap) >= 2:
        note = f"Your scouts are {differ}."
    elif abs(gap) >= 3:
        note = f"Your scouts rank him {'lower' if gap > 0 else 'higher'} than the league does."
    else:
        note = "Your scouts and the league see him about the same."
    return {
        'month_label': scouting['month_label'],
        'consensus_rank': consensus['rank'], 'consensus_best': consensus['best'], 'consensus_worst': consensus['worst'],
        'consensus_middle': list(consensus['middle']),
        'scout_rank': report['scout_rank'], 'scout_rank_previous': previous,
        'scout_rank_change': (previous - report['scout_rank']) if previous else None,
        'development': report['development'], 'coverage': report['coverage'],
        'scouts_differ': differ, 'note': note,
    }


def injury_body_map(active: dict[str, Any], player: dict[str, Any], state: dict[str, Any] | None) -> dict[str, Any] | None:
    """Per-body-part injury outlook (player card body map); never blocks the card."""
    from .injury_model import body_risk_map
    try:
        return body_risk_map(active, player, state)
    except (KeyError, TypeError, ValueError):
        return None


def injury_body_compact(active: dict[str, Any], player: dict[str, Any], state: dict[str, Any] | None = None,
                        highlight: str | None = None) -> dict[str, Any] | None:
    """Table-sized body map (injury risk shown as a figure, not a ring)."""
    from .injury_model import compact_body_map
    return compact_body_map(injury_body_map(active, player, state), highlight)


def player_card_payload(canonical: dict[str, Any], save_path: Path, player_id: str) -> dict[str, Any]:
    """Return presentation evidence for a player without creating a second rules path."""
    context = dashboard_read_context(canonical, save_path)
    cached = context.setdefault("player_cards", {}).get(player_id)
    if cached is not None:
        return cached
    save = context["save"]
    active = transaction_read_active(context)
    player = next((item for item in active.get("players", []) if str(item.get("id")) == player_id), None)
    if not player and any(str(item.get("id")) == player_id for item in active.get("retired_players") or []):
        # A player who retired or left the league is not in the live league. His page is the one place that shows a
        # past player in full, so it gets a league that still lists him (built on the first such request).
        active = context.get("active_with_retired")
        if active is None:
            active = context["active_with_retired"] = with_transaction_context(
                canonical_with_save(canonical, save, include_retired=True))
        player = next((item for item in active.get("players", []) if str(item.get("id")) == player_id), None)
    if not player:
        raise AppActionError(f"No player found with id {player_id!r}.")
    player_team_id = str(player.get("team_id") or "")
    team = next((item for item in active.get("teams", []) if str(item.get("id")) == player_team_id), {})
    attrs = player_display_attribute_summary(active, player_id)
    valuation = next(
        (item for item in active.get("player_asset_valuations", []) if str(item.get("player_id")) == player_id),
        fallback_asset_valuation(player),
    )
    totals = (save.get("player_season_stats") or {}).get(player_id, {})
    games = int(totals.get("games") or 0)
    divisor = max(1, games)
    logs = sorted(
        [
            *load_history_records(save_path, save, "player_game_logs", player_id=player_id, limit=30),
            *[row for row in save.get("player_game_logs", []) if str(row.get("player_id")) == player_id],
        ],
        key=lambda row: (str(row.get("date") or ""), str(row.get("game_id") or "")),
    )[-30:]

    def game_score(row: dict[str, Any]) -> float:
        return round(
            float(row.get("points") or 0.0)
            + 1.2 * float(row.get("rebounds") or 0.0)
            + 1.5 * float(row.get("assists") or 0.0)
            + 3.0 * float(row.get("steals") or 0.0)
            + 3.0 * float(row.get("blocks") or 0.0)
            - 1.5 * float(row.get("turnovers") or row.get("tov") or 0.0),
            1,
        )

    results_by_game = {
        str(result.get("game_id")): result
        for result in [*save.get("game_result_summaries", []), *save.get("game_results", [])]
    }
    teams_by_id = {str(item["id"]): item for item in active.get("teams", [])}
    from .save import schedule_for_save
    from .resource_paths import game_resource_root
    schedule_dates = {}
    for game in [*schedule_for_save(game_resource_root(), save), *save.get("playoff_state", {}).get("games", [])]:
        external = game.get("externalGameId")
        for identifier in (external, game.get("id"), stable_id("game", external) if external else None):
            if identifier and game.get("gameDate"):
                schedule_dates[str(identifier)] = game["gameDate"]
    def recent_game_date(row):
        result_row = results_by_game.get(str(row.get("game_id")), {})
        return row.get("date") or row.get("gameDate") or result_row.get("date") or result_row.get("gameDate") or schedule_dates.get(str(row.get("game_id")))

    def recent_opponent(row: dict[str, Any]) -> dict[str, Any]:
        result = results_by_game.get(str(row.get("game_id")), {})
        home_id, away_id = result.get("home_team_id"), result.get("away_team_id")
        row_team_id = row.get("team_id") or next(
            (key for key, item in teams_by_id.items() if item.get("abbrev") == row.get("team_abbrev")),
            player_team_id,
        )
        opponent_id = away_id if row_team_id == home_id else home_id if row_team_id == away_id else None
        opponent = teams_by_id.get(str(opponent_id), {})
        return {"opponent_team_id": opponent_id, "opponent_abbrev": opponent.get("abbrev")}

    recent_games = [
        {
            "game_id": row.get("game_id"),
            "date": recent_game_date(row),
            "team_abbrev": row.get("team_abbrev"),
            **{key: row.get(key, 0) for key in ["minutes", "points", "rebounds", "assists", "steals", "blocks", "turnovers", "fga", "fg3a", "fta", "ftm"]},
            "game_score": game_score(row),
            **recent_opponent(row),
        }
        for row in logs
    ]
    recent_games.sort(key=lambda row: (str(row.get("date") or ""), str(row.get("game_id") or "")))
    # Keep missed completed games in the five-row table, without inventing
    # played-game logs or changing the player's game-score history.
    table_games = {str(row.get("game_id")): row for row in recent_games if row.get("game_id")}
    joined_date = ""
    for transaction in save.get("transaction_logs", []):
        if transaction.get("transaction_type") != "trade":
            continue
        from .transactions import trade_assets
        if any(asset.get("kind") == "player" and asset.get("id") == player_id
               for asset in trade_assets(transaction.get('assets') or {})):
            joined_date = max(joined_date, str(transaction.get("date") or ""))
    for game_id, result_row in results_by_game.items():
        if player_team_id not in {str(result_row.get("home_team_id")), str(result_row.get("away_team_id"))}:
            continue
        if joined_date and str(result_row.get("date") or "") < joined_date:
            continue
        if game_id not in table_games:
            missed = {"game_id": game_id, "date": recent_game_date({"game_id": game_id}), "team_id": player_team_id,
                      **{key: 0 for key in ("minutes", "points", "rebounds", "assists", "steals", "blocks", "turnovers", "game_score")}}
            table_games[game_id] = {**missed, **recent_opponent(missed)}
    recent_game_table = sorted(table_games.values(), key=lambda row: (str(row.get("date") or ""), str(row.get("game_id") or "")))[-5:]
    # The contract season counted today (Pass 4): from the day the offseason opens, the next one. The save's season label
    # waits for October, so the card counted a finished season as one still to pay all summer.
    current_season = str(active.get("meta", {}).get("active_season") or save.get("meta", {}).get("season") or CANONICAL_SEASON)
    start = season_start_year_for_app(current_season)
    salary_by_year = player_salary_table(active, player_id)
    option_by_year = player_option_table(active, player)
    salary_seasons = [season_label_for_app(start + offset) for offset in range(6)]
    cap_by_year = {
        season: team_cap_summary(active, save, str(player.get("team_id") or ""), season=season)
        for season in salary_seasons[:4]
        if player.get("team_id")
    }
    development_signal = float(valuation.get("development_upside") or 0.0)
    display_upside = max(0.0, min(5.0, development_signal / 22.0 * 5.0))
    result = {
        "player_id": player_id,
        "name": player.get("name"),
        "headshot_url": player.get("headshot_url"),
        "team": team,
        # A player in the league with no team is a free agent: his header says so rather than the deal that ended
        # (UI notes Dec 11: "Contract $45.4M × 1" for a free agent). A retired player is not one.
        "free_agent": not player_team_id and player_id not in set(save.get("retired_player_ids") or [])
        and not any(str(item.get("id")) == player_id for item in active.get("retired_players") or []),
        "position": compact_position(player.get("position")),
        "age": player.get("display_age", player.get("age")),
        "height": height_label(player),
        "ratings": attrs,
        "rating_scale": RATING_SCALE,
        "rating_quartiles": display_rating_tertiles(active),
        "rating_league_averages": display_rating_averages(active),
        "spatial_profile": player_spatial_profile(active, player, include_chart=True),
        "health_risk": round(float(valuation.get("health_risk") or 0.0), 1),
        "injury_body_map": injury_body_map(active, player, next((row for row in save.get("health_states", []) if str(row.get("player_id")) == player_id), None)),
        "upside_remaining": round(display_upside, 1),
        "decline_watch": decline_watch_value(active, player, development_signal),
        "trade_value": round(market_trade_target_value(player, valuation), 1),
        "season": {
            "games": games,
            "team_games": sum(int((save.get("team_records", {}).get(player_team_id) or {}).get(key) or 0) for key in ("wins", "losses")),
            "fga_per_game": round(float(totals.get("fga") or 0) / divisor, 1),
            "fg_pct": round(float(totals.get("fgm") or 0) / float(totals["fga"]) * 100, 1) if totals.get("fga") else None,
            "fg3a_per_game": round(float(totals.get("fg3a") or 0) / divisor, 1),
            "fg3m_per_game": round(float(totals.get("fg3m") or 0) / divisor, 1),
            "fg3_pct": round(float(totals.get("fg3m") or 0) / float(totals["fg3a"]) * 100, 1) if totals.get("fg3a") else None,
            "mpg": round(float(totals.get("minutes") or 0.0) / divisor, 1) if totals else 0.0,
            "ppg": round(float(totals.get("points") or 0.0) / divisor, 1) if totals else 0.0,
            "rpg": round(float(totals.get("rebounds") or 0.0) / divisor, 1) if totals else 0.0,
            "apg": round(float(totals.get("assists") or 0.0) / divisor, 1) if totals else 0.0,
            "spg": round(float(totals.get("steals") or 0.0) / divisor, 1) if totals else 0.0,
            "bpg": round(float(totals.get("blocks") or 0.0) / divisor, 1) if totals else 0.0,
            "topg": round(float(totals.get("turnovers") or 0.0) / divisor, 1) if totals else 0.0,
            "fta_per_game": round(float(totals.get("fta") or 0.0) / divisor, 1) if totals else 0.0,
            "ft_pct": round(float(totals.get("ftm") or 0.0) / max(1.0, float(totals.get("fta") or 0.0)) * 100.0, 1) if totals else 0.0,
            # Screen assists (new ratings only; None when the save's box scores do not track them).
            "screen_assists_per_game": (round(float(totals["screen_assists"]) / divisor, 1)
                                        if totals and totals.get("screen_assists") is not None else None),
        },
        "recent_games": recent_games,
        "recent_game_table": recent_game_table,
        "salary_seasons": [{"season": season, "salary_millions": salary_by_year.get(season),
                            "option": option_by_year.get(season)} for season in salary_seasons],
        "deal_starts": player_deal_starts(active, player_id),   # where an extension begins (save.contract_deal_starts)
        "cap_by_year": cap_by_year,
    }
    # PLAYERS-AS-PEOPLE: a known public reputation (hand-set personalities only; the traits themselves stay hidden).
    from .player_people import personality
    result["reputation"] = personality(player_id)["reputation"]
    from .player_people import mood_summary
    result["mood"] = mood_summary(save, player_id)   # your own players only
    from .teammates import ties_for_team
    from .player_people import _current_team
    result["ties"] = ties_for_team(canonical, save, _current_team(canonical, save, player_id) or "").get(str(player_id), [])
    # PLAYER-FRIENDS: his friends (any player), and where he wants to go if he has asked out (when that is known).
    from .player_friends import friends_view, wish_view
    result["friends"] = friends_view(active, save, str(player_id), (save.get("meta") or {}).get("user_team_id"))
    result["wish"] = wish_view(active, save, str(player_id))
    from .career_stats import career_record, player_career_seasons, rate_stats
    career = career_record(player)
    rookie = next((row for row in save.get("incoming_rookies", []) if row.get("player_id") == player_id), {})
    result["draft_year"] = player.get("draft_year") or rookie.get("draft_year") or career.get("draft_year")
    result["draft_position"] = player.get("draft_position") or rookie.get("overall_pick") or career.get("draft_position")
    result["draft_status"] = player.get("draft_status") or career.get("draft_status")
    result["season"]["season"] = str(save.get("meta", {}).get("season") or CANONICAL_SEASON)
    result["season"]["team_abbrevs"] = [team["abbrev"]] if team.get("abbrev") else []
    result["season"].update(rate_stats(totals))   # the Advanced view of this season
    result["career_seasons"] = player_career_seasons(player, save, result["season"], save_path)
    # The banner (UI notes 10, 11, 13, 2026-12-11): his playstyle label from the inputs the engine plays with, his
    # trophy case, and the injury he is out with now.
    from .player_archetype import player_archetype
    result["archetype"] = player_archetype(active, player_id)
    from . import honors
    from .hall_of_fame import trophy_case
    honors.ensure_for_reading(canonical, save, save_path)
    result["trophies"] = trophy_case(save, player)
    result["injury_now"] = current_injury(save, player_id)
    if 'post_creation' in attrs:
        result['offensive_contributions'] = [
            {'key': key, 'label': label, 'rating': attrs[key], 'modeled': True}
            for key, label in (('post_creation', 'Post creation'), ('assisted_finishing', 'Assisted finishing'),
                               ('screening', 'Screening'), ('offensive_rebounding', 'Offensive rebounding'))
        ]
    from . import ratings_model
    if ratings_model.uses_inputs_model(active):
        from .player_profile import player_profile
        inputs_profile = player_profile(active, player_id)
        if inputs_profile:
            inputs_profile["coach"]["minutes_projection"] = display_minutes_projection(player)
            today = str((save.get("state") or {}).get("current_date") or "")
            active_injury = next((
                event for event in save.get("injury_events", [])
                if str(event.get("player_id")) == player_id
                and str(event.get("start_date") or "")[:10] <= today < str(event.get("return_date") or "9999")[:10]
            ), None)
            from .contract_only import card_note
            contract_only_note = card_note(player_id)
            if contract_only_note:
                inputs_profile["coach"]["availability_note"] = contract_only_note
            elif active_injury:
                returns = str(active_injury.get("return_date") or "")[:10]
                inputs_profile["coach"]["availability_note"] = f"Out (injured){f' · expected back {returns}' if returns else ''}"
            else:
                from .sim import rust_display
                state_row = next((row for row in save.get("health_states", []) if str(row.get("player_id")) == player_id), None)
                rust = rust_display(state_row)
                # A player can be back with his rust gone but his minutes still limited: rust_display then has no
                # rust fields (this read them unconditionally and the whole player card failed).
                if rust.get("rust_penalty"):
                    inputs_profile["coach"]["availability_note"] = (
                        f"Rusty after injury · in-game ratings −{rust['rust_penalty']} · fades in about {rust['rust_days']} days")
                elif rust.get("minutes_limit_pct"):
                    games = int(rust.get("minutes_limit_games") or 0)
                    inputs_profile["coach"]["availability_note"] = (
                        f"Back from injury · minutes limited to about {rust['minutes_limit_pct']}% "
                        f"for {games} more game{'s' if games != 1 else ''}")
            result["inputs_profile"] = inputs_profile
    user_team_id = (save.get("meta") or {}).get("user_team_id")
    if player_team_id and player_team_id == user_team_id:
        training = training_focus.player_line(active, save, user_team_id, player_id)
        if training:
            result["training"] = training
    context["player_cards"][player_id] = result
    return result


def current_injury(save: dict[str, Any], player_id: str) -> dict[str, Any] | None:
    """The injury he is out with today, for the card's banner: {"label", "return_date", "games_left", "severity"}.

    Games left uses the same reading of days as the game's other injury marks (about 2.4 days a game)."""
    today = str((save.get("state") or {}).get("current_date") or "")[:10]
    if not today:
        return None
    event = next((
        row for row in save.get("injury_events", [])
        if str(row.get("player_id")) == player_id
        and str(row.get("start_date") or "")[:10] <= today < str(row.get("return_date") or "9999")[:10]
    ), None)
    if event is None:
        return None
    from datetime import date
    back = str(event.get("return_date") or "")[:10]
    games_left = None
    try:
        days = (date.fromisoformat(back) - date.fromisoformat(today)).days
        # Pass 4: no games count in the summer (no team plays until opening night): the return date says it.
        games_left = None if injury_timeline(back, today).get("schedule") == "unknown" else max(1, round(days / 2.4))
    except ValueError:
        back = ""
    label = str(event.get("diagnosis") or event.get("body_part") or "injury").strip()
    return {"label": label[:1].upper() + label[1:], "return_date": back or None, "games_left": games_left,
            "severity": str(event.get("severity") or "")}


def player_closest_payload(canonical: dict[str, Any], save_path: Path, player_id: str) -> dict[str, Any]:
    """The three players most like him in size, skill and playstyle, with production weighted lightly (UI note 12;
    the measure is described in player_similarity). The league's profiles are built once per save revision."""
    from .player_similarity import closest
    context = dashboard_read_context(canonical, save_path)
    active = transaction_read_active(context)
    return {"player_id": player_id, "closest": similar_player_rows(active, closest(similarity_table(context, active), player_id))}


def similarity_table(context: dict[str, Any], active: dict[str, Any]) -> dict[str, Any]:
    """The league's closest-player profiles (player_similarity.profiles), built once per save revision."""
    from .player_similarity import profiles
    table = context.get("similarity_profiles")
    if table is None:
        with _context_build_lock(context):
            table = context.get("similarity_profiles")
            if table is None:
                table = context["similarity_profiles"] = profiles(active, context["save"])
    return table


def similar_player_rows(active: dict[str, Any], matches: list[tuple[str, float]]) -> list[dict[str, Any]]:
    """The closest-players strip's rows for [(player id, distance)]: face, name, team, label, likeness (0-100)."""
    from .player_archetype import player_archetype
    players = {str(item.get("id")): item for item in active.get("players", [])}
    teams = {str(item.get("id")): item for item in active.get("teams", [])}
    rows = []
    for other_id, gap in matches:
        other = players.get(other_id) or {}
        archetype = player_archetype(active, other_id) or {}
        rows.append({"player_id": other_id, "name": other.get("name"), "headshot_url": other.get("headshot_url"),
                     "position": compact_position(other.get("position")),
                     "team_abbrev": (teams.get(str(other.get("team_id") or "")) or {}).get("abbrev"),
                     "label": archetype.get("label"), "likeness": round(max(0.0, 100.0 - gap))})
    return rows


def prospect_style_payload(context: dict[str, Any], active: dict[str, Any], prospect: dict[str, Any],
                           report: dict[str, Any], coverage: Any, *, comps: bool = False, team_id: str = "",
                           year: str = "") -> dict[str, Any]:
    """A prospect's playstyle label now and at his peak, and (comps=True) the three prime-age players his peak
    profile is closest to (prospect_comps). Empty until his scouts have seen enough of him to show any rating."""
    from .prospect_comps import plays_like, prime_pool, prospect_style
    if not prospect_visible_traits(coverage):
        return {}
    style = prospect_style(active, prospect, report, context["save"])
    if not style:
        return {}
    out: dict[str, Any] = {"archetype": style["now"]}
    if style.get("peak"):
        out["archetype_peak"] = {**style["peak"], "age": style["peak_age"]}
    if comps:
        pool = context.get("prime_pool")
        if pool is None:
            pool = context["prime_pool"] = prime_pool(active)
        table = similarity_table(context, active)
        matches = None
        if team_id:
            matches = class_comps(context, active, team_id, str(prospect.get("draft_year") or year or ""),
                                  table, pool).get(str(prospect.get("id")))
        out["plays_like"] = similar_player_rows(active, matches or plays_like(table, style["peak_profile"], pool=pool))
    return out


def class_comps(context: dict[str, Any], active: dict[str, Any], team_id: str, year: str, table: dict[str, Any],
                pool: set[str]) -> dict[str, list[tuple[str, float]]]:
    """Every scouted prospect of the year's class with his "Plays like" list, handed out across the class so no veteran
    is named for more than a few (prospect_comps.class_plays_like). Built once per save revision and class."""
    from .draft import draft_board_report
    from .play import prospect_scout_display, scouting_report_for
    from .prospect_comps import class_plays_like, prospect_style
    cache = context.setdefault("class_comps", {})
    key = (team_id, year)
    if key not in cache:
        save = context["save"]
        team = next((item for item in active.get("teams", []) if str(item.get("id")) == str(team_id)), None)
        profiles = {}
        board = draft_board_report(active, team["abbrev"], year or current_draft_year(save), limit=None) if team else {}
        for entry in board.get("entries") or []:
            prospect = entry.get("prospect") or entry
            scout = prospect_scout_display(active, prospect, team_id, save)
            if not prospect_visible_traits(scout.get("scouted_pct")):
                continue
            report = scouting_report_for(active, prospect["id"], team_id, prospect=prospect)
            style = prospect_style(active, prospect, report, save)
            if style:
                profiles[str(prospect["id"])] = style["peak_profile"]
        cache[key] = class_plays_like(table, profiles, pool=pool)
    return cache[key]


def player_finder_payload(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    context = dashboard_read_context(canonical, save_path)
    save = context["save"]
    active = transaction_read_active(context)
    teams = {team["id"]: team for team in active.get("teams", [])}
    values = {item.get("player_id"): item for item in active.get("player_asset_valuations", [])}
    stats = save.get("player_season_stats", {})
    health = {state.get("player_id"): state for state in save.get("health_states", [])}
    current_date = save.get("state", {}).get("current_date")
    team_games = {
        team_id: int(record.get("wins") or 0) + int(record.get("losses") or 0)
        for team_id, record in (save.get("team_records") or {}).items()
    }
    rows: list[dict[str, Any]] = []
    salary_seasons: set[str] = set()
    for player in active.get("players", []):
        if player.get("_inactive_player"):
            continue
        team_id = player.get("team_id")
        attrs = player_display_attribute_summary(active, player["id"])
        valuation = values.get(player["id"], {})
        totals = stats.get(player["id"], {})
        games = int(totals.get("games") or 0) if totals else 0
        salary_by_year = player_salary_table(active, player["id"])
        salary_seasons.update(str(season) for season in salary_by_year)
        row = {
            "id": player["id"],
            "name": player.get("name"),
            "headshot_url": player.get("headshot_url"),
            "health_risk": round(float(valuation["health_risk"]), 1) if valuation.get("health_risk") is not None else None,
            "injury_body": injury_body_compact(active, player, health.get(player["id"])),
            "upside_remaining": round(max(0.0, min(5.0, float(valuation["development_upside"]) / 22.0 * 5.0)), 1) if valuation.get("development_upside") is not None else None,
            "team_id": team_id,
            "team_abbrev": teams.get(team_id, {}).get("abbrev", "FA") if team_id else "FA",
            "position": compact_position(player.get("position")),
            "age": player.get("display_age", player.get("age")),
            "height": height_label(player),
            "height_inches": player.get("height_inches"),
            "ratings": attrs,
            "health": player_health_label(health.get(player["id"]), current_date),
            "games": games,
            "team_games": team_games.get(team_id, 0),
            "games_missed": int((player_health_label(health.get(player["id"]), current_date) or {}).get("games_missed") or 0),
            "minutes_projection": display_minutes_projection(player),
            "display_mpg": per_game_stat(totals, "minutes") if games else display_minutes_projection(player),
            "points_per_game": per_game_stat(totals, "points") if totals else 0.0,
            "rebounds_per_game": per_game_stat(totals, "rebounds") if totals else 0.0,
            "assists_per_game": per_game_stat(totals, "assists") if totals else 0.0,
            "steals_per_game": per_game_stat(totals, "steals") if totals else 0.0,
            "blocks_per_game": per_game_stat(totals, "blocks") if totals else 0.0,
            "turnovers_per_game": per_game_stat(totals, "turnovers") if totals else 0.0,
            "salary_by_year": salary_by_year,
            "option_by_year": player_option_table(active, player),
        }
        rows.append(row)
    rows.sort(
        key=lambda row: (
            -float((row.get("ratings") or {}).get("overall") or 0.0),
            -float(row.get("display_mpg") or 0.0),
            str(row.get("name") or ""),
        )
    )
    seasons = sorted(salary_seasons)[:5]
    return {
        "as_of_date": save.get("state", {}).get("current_date"),
        "rows": rows,
        "seasons": seasons,
        "default_sort": "overall",
        "rating_scale": RATING_SCALE,
        "filters": ["player", "team", "position", "height", "age", "overall", "offense", "shooting", "creation", "defense", "spacing", "passing", "rebounding", "rim_deterrence", "athleticism", "games_missed", "display_mpg", "points_per_game", "rebounds_per_game", "assists_per_game", "steals_per_game", "blocks_per_game", "turnovers_per_game", *seasons],
    }


def league_traits_payload(canonical: dict[str, Any], save_path: Path, trait: str = "overall", limit: int = 80) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    teams = {team["id"]: team for team in active.get("teams", [])}
    stats = save.get("player_season_stats", {})
    rows = []
    for player in active.get("players", []):
        team_id = player.get("team_id")
        if not team_id:
            continue
        attrs = player_display_attribute_summary(active, player["id"])
        totals = stats.get(player["id"], {})
        games = max(1, int(totals.get("games") or 0))
        row = {
            "player_id": player["id"],
            "player_name": player.get("name"),
            "position": compact_position(player.get("position")),
            "age": player.get("display_age", player.get("age")),
            "height": height_label(player),
            "team_id": team_id,
            "team_abbrev": teams.get(team_id, {}).get("abbrev", team_id),
            "minutes": display_minutes_projection(player),
            "games": int(totals.get("games") or 0),
            "points_per_game": round(float(totals.get("points") or 0.0) / games, 1) if totals else 0.0,
            "rebounds_per_game": round(float(totals.get("rebounds") or 0.0) / games, 1) if totals else 0.0,
            "assists_per_game": round(float(totals.get("assists") or 0.0) / games, 1) if totals else 0.0,
            "contract": contract_summary(contract_for_player(active, player["id"]), str(active.get("meta", {}).get("active_season") or "")),
            "ratings": attrs,
            "overall": attrs.get("overall"),
            "offense": attrs.get('offense', composite_rating(attrs, ["shooting", "creation", "passing", "rim_pressure"], [0.3, 0.3, 0.2, 0.2])),
            "defense": attrs.get("defense"),
            "spacing": attrs.get("spacing") or composite_rating(attrs, ["shooting", "range", "release", "versatility"], [0.36, 0.36, 0.14, 0.14]),
            "creation": attrs.get("creation"),
            "rim_pressure": attrs.get("rim_pressure"),
            "rebounding": attrs.get("rebounding"),
            "athleticism": attrs.get("athleticism"),
            "disruption": composite_rating(attrs, ["def_effort", "screen_nav", "defense", "portability"], [0.34, 0.24, 0.28, 0.14]),
            "rim_protection": attrs.get("rim_deterrence"),
            "passing": attrs.get("passing"),
        }
        rows.append(row)
    trait_key = {
        "rim": "rim_pressure",
        "reb": "rebounding",
        "defensive_disruption": "disruption",
        "rim_deterrence": "rim_protection",
        "play": "passing",
        "ply": "passing",
    }.get(str(trait or "overall"), str(trait or "overall"))
    rows.sort(key=lambda item: (-float(item.get(trait_key) or 0.0), -float(item.get("minutes") or 0.0), item.get("player_name") or ""))
    return {
        "trait": trait_key,
        "leaders": rows[:limit],
        "as_of_date": save.get("state", {}).get("current_date"),
        "rating_scale": RATING_SCALE,
    }


def dashboard_summary_leaders_payload(
    canonical: dict[str, Any],
    save_path: Path,
    limit: int = 10,
    *,
    prepared_save: dict[str, Any] | None = None,
    prepared_active: dict[str, Any] | None = None,
) -> dict[str, Any]:
    from . import leader_rule
    from .dashboard_metrics import award_teams_payload, award_watch_payload

    save = prepared_save if prepared_save is not None else ensure_league_save_defaults(load_save(save_path), canonical)
    active = prepared_active if prepared_active is not None else canonical_with_save(canonical, save)
    teams = {team["id"]: team for team in active.get("teams", [])}
    stats = save.get("player_season_stats", {})
    active_season = save_active_contract_season(save)
    rows: list[dict[str, Any]] = []
    for player in active.get("players", []):
        team_id = player.get("team_id")
        if not team_id:
            continue
        attrs = player_display_attribute_summary(active, player["id"])
        totals = stats.get(player["id"], {})
        games = int(totals.get("games") or 0) if totals else 0
        divisor = max(1, games)
        row = {
            "player_id": player["id"],
            "player_name": player.get("name"),
            "headshot_url": player.get("headshot_url"),
            "position": compact_position(player.get("position")),
            "age": player.get("display_age", player.get("age")),
            "height": height_label(player),
            "team_id": team_id,
            "team_abbrev": teams.get(team_id, {}).get("abbrev", team_id),
            "rookie": is_rookie_for_awards(player, active_season, save),
            "qualifies": bool(totals) and leader_rule.qualifies(totals, leader_rule.team_games_for(save, team_id)),
            "award_ratings": player_attribute_summary(active, player["id"]),
            "values": {
                "overall": attrs.get("overall"),
                "shooting": attrs.get("shooting"),
                "creation": attrs.get("creation"),
                "defense": attrs.get("defense"),
                "spacing": attrs.get("spacing") or composite_rating(attrs, ["shooting", "range", "release", "versatility"], [0.36, 0.36, 0.14, 0.14]),
                "passing": attrs.get("passing"),
                "rebounding": attrs.get("rebounding"),
                "rim_deterrence": attrs.get("rim_deterrence"),
                "athleticism": attrs.get("athleticism"),
                "minutes": round(float(totals.get("minutes") or 0.0) / divisor, 1) if games else display_minutes_projection(player),
                "points": round(float(totals.get("points") or 0.0) / divisor, 1) if totals else 0.0,
                "rebounds": round(float(totals.get("rebounds") or 0.0) / divisor, 1) if totals else 0.0,
                "assists": round(float(totals.get("assists") or 0.0) / divisor, 1) if totals else 0.0,
                "steals": round(float(totals.get("steals") or 0.0) / divisor, 1) if totals else 0.0,
                "blocks": round(float(totals.get("blocks") or 0.0) / divisor, 1) if totals else 0.0,
                "turnovers": round(float(totals.get("turnovers") or 0.0) / divisor, 1) if totals else 0.0,
            },
        }
        rows.append(row)

    rookie_rows = sorted(
        [item for item in rows if item.get("rookie")],
        key=lambda item: (
            -(
                float(item.get("values", {}).get("points") or 0.0) * 1.18
                + float(item.get("values", {}).get("assists") or 0.0) * 0.92
                + float(item.get("values", {}).get("rebounds") or 0.0) * 0.72
                + float(item.get("values", {}).get("overall") or 0.0) * 0.48
                + float(item.get("values", {}).get("minutes") or 0.0) * 0.18
            ),
            item.get("player_name") or "",
        ),
    )

    fields = [
        ("overall", "OVR"),
        ("shooting", "Shot"),
        ("creation", "Create"),
        ("defense", "Def"),
        ("spacing", "Space"),
        ("passing", "Pass"),
        ("rebounding", "Reb"),
        ("rim_deterrence", "Rim"),
        ("athleticism", "Ath"),
        ("minutes", "MPG"),
        ("points", "PTS"),
        ("rebounds", "REB"),
        ("assists", "AST"),
        ("steals", "STL"),
        ("blocks", "BLK"),
        ("turnovers", "TO"),
    ]
    payload_fields = []
    for key, label in fields:
        leaders = []
        # Per-game box-score lists use the shared qualifying rule (leader_rule.py); ratings and minutes lists do not.
        per_game = key in {"minutes", "points", "rebounds", "assists", "steals", "blocks", "turnovers"}
        pool = ([item for item in rows if item.get("qualifies")] or rows) if per_game else rows   # before any game: everyone, at zero
        ordered = sorted(
            pool,
            key=lambda item: (
                -float(item.get("values", {}).get(key) or 0.0),
                -float(item.get("values", {}).get("minutes") or 0.0),
                item.get("player_name") or "",
            ),
        )
        for item in ordered[: max(1, int(limit))]:
            value = item.get("values", {}).get(key)
            if value is None:
                continue
            leaders.append(
                {
                    "player_id": item.get("player_id"),
                    "player_name": item.get("player_name"),
                    "headshot_url": item.get("headshot_url"),  # display only: Home's leaders show the face
                    "team_id": item.get("team_id"),
                    "team_abbrev": item.get("team_abbrev"),
                    "position": item.get("position"),
                    "age": item.get("age"),
                    "height": item.get("height"),
                    "value": round(float(value), 1),
                }
            )
        payload_fields.append({"key": key, "label": label, "title": f"{label} Top {max(1, int(limit))}", "leaders": leaders})
    return {
        "as_of_date": save.get("state", {}).get("current_date"),
        "limit": max(1, int(limit)),
        "fields": payload_fields,
        "award_races": (award_races := award_watch_payload(rows, {
            **save,
            "player_game_logs": [
                *load_history_records(
                    save_path, save, "player_game_logs",
                    event_date_from=active_season_floor(save),
                ),
                *save.get("player_game_logs", []),
            ],
        }, active)),
        # All-NBA, All-Defensive and All-Rookie "if the vote were today" (the DPOY race's leader makes All-Defense First Team).
        "award_teams": award_teams_payload(rows, save, [row["player_id"] for row in award_races.get("DPOY", [])]),
        "rookies": [
            {
                "player_id": item.get("player_id"),
                "player_name": item.get("player_name"),
                "team_id": item.get("team_id"),
                "team_abbrev": item.get("team_abbrev"),
                "position": item.get("position"),
                "age": item.get("age"),
                "height": item.get("height"),
                "value": round(float(item.get("values", {}).get("overall") or 0.0), 1),
            }
            for item in rookie_rows[: max(1, int(limit))]
        ],
    }


def dashboard_trends_payload(
    canonical: dict[str, Any],
    save_path: Path,
    team_query: str,
    *,
    prepared_save: dict[str, Any] | None = None,
    prepared_active: dict[str, Any] | None = None,
) -> dict[str, Any]:
    save = prepared_save if prepared_save is not None else ensure_league_save_defaults(load_save(save_path), canonical)
    active = prepared_active if prepared_active is not None else canonical_with_save(canonical, save)
    team = resolve_team(active, team_query)
    teams = {item["id"]: item for item in active.get("teams", [])}
    conference_team_ids = {
        item["id"]
        for item in active.get("teams", [])
        if item.get("conference") == team.get("conference")
    }
    standings_points = weekly_standing_rank_points(save, teams, conference_team_ids, team["id"])
    if not standings_points:
        current = league_standings(canonical, save_path).get("standings", [])
        conference_rows = [row for row in current if row.get("team", {}).get("conference") == team.get("conference")]
        rank = next((index + 1 for index, row in enumerate(conference_rows) if row.get("team", {}).get("id") == team["id"]), None)
        if rank:
            standings_points = [{"label": "Now", "value": rank, "record": record_label(save.get("team_records", {}).get(team["id"], {}))}]

    development_lines = player_development_trend_lines(active, save, team["id"])
    efficiency_points = weekly_efficiency_points(save, team["id"])
    identity_by_team = team_identity_report(active, save)
    four_factors = dashboard_four_factors(save, active, team["id"], identity_by_team)
    return {
        "team": {"id": team["id"], "abbrev": team.get("abbrev"), "conference": team.get("conference")},
        "standings": {
            "title": f"{team.get('abbrev')} Weekly Standing",
            "points": standings_points,
            "scale": "conference_rank",
        },
        "development": {
            "title": "Monthly Player Development",
            "lines": development_lines,
            "scale": "estimated_overall",
            "latest_month": latest_development_month_for_team(save, team["id"]),
            "applied_months": sorted(save.get("applied_development_months", [])),
        },
        "efficiency": {
            "title": "Weekly Efficiency",
            "points": efficiency_points,
            "events": weekly_efficiency_events(active, save, save_path, team["id"]),
            "league_average": league_efficiency_average(save),
            "scale": "points_per_100_possessions",
        },
        "four_factors": four_factors,
        # Display only (Home's "against expectation" list): every team's roster rating and its league rank, the same
        # team_identity_report numbers the Team Signals card shows for one team. Already computed above.
        "roster_ranks": [
            {
                "team_id": team_id,
                "overall": (report.get("metrics") or {}).get("overall"),
                "rank": (report.get("ranks") or {}).get("overall"),
            }
            for team_id, report in identity_by_team.items()
        ],
    }


def trade_locker_note_payload(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Display only: a few plain lines on how your locker room is likely to take the proposed player moves (empty when
    there is nothing worth saying). Same request as trade_team_impact. Nothing is saved."""
    from . import locker_room
    from .save import human_controlled_team_ids
    from .trade_morale import compute_trade_morale
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    players_by_id = {player.get("id"): player for player in active.get("players", [])}
    moves: dict[str, str] = {}
    for leg in payload.get("moves") or []:
        destination = resolve_team(active, str(leg.get("to_team")))["id"]
        for player_id in leg.get("player_ids") or []:
            player = players_by_id.get(str(player_id))
            if player is not None and player.get("team_id") != destination:
                moves[str(player_id)] = destination
    humans = set(human_controlled_team_ids(save))
    if not moves or not any(players_by_id[pid].get("team_id") in humans for pid in moves):
        return {"lines": []}
    effect = compute_trade_morale(active, save, moves)
    return {"lines": trade_price_lines(active, moves, humans) + locker_room.trade_note(active, save, effect)}


def trade_price_lines(active: dict[str, Any], moves: dict[str, str], humans: set[str]) -> list[dict[str, str]]:
    """PASS14: why the other side offers less for one of your outgoing players who has asked out in public. Only where
    that buyer's own valuation really takes it off (transactions.asked_out_price_cut); a private request is never in
    the marks it reads."""
    from .transactions import asked_out_price_cut, with_transaction_context
    players = {str(p.get("id")): p for p in active.get("players", [])}
    mine = {pid for pid in moves if (players.get(pid) or {}).get("team_id") in humans}
    if not any(pid in (active.get("people_asked_out") or {}) for pid in mine):
        return []
    priced = with_transaction_context(active)
    lines = []
    for buyer in sorted({moves[pid] for pid in mine}):
        incoming = [{"kind": "player", "id": pid} for pid, to in moves.items() if to == buyer]
        for pid, mark in asked_out_price_cut(priced, incoming, buyer).items():
            if pid in mine:
                why = "is holding out" if mark == "toxic" else "has asked out"
                name = str(players[pid].get("name") or "He")
                lines.append({"kind": "asked_out", "text": f"Buyers offer less for {name}: he {why}.", "tone": "price"})
    return lines


def trade_team_impact_payload(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Display only (the trade room's "what it does" page): the trading teams' ratings and league ranks before and
    after the proposed player moves.

    Runs team_identity_report (the numbers Team > Identity shows) on the league as it is, then on a copy in which
    each traded player wears his new team. Nothing is saved or changed. Picks do not move these ratings. Coaching,
    chemistry and morale are not re-simulated: the after column is the same arithmetic over the new roster and the
    minutes the coach's projection gives it. A team with the GM's own minutes gets them as its next game day will set
    them (save.arrivals_view: an arriving player gets the coach's minutes for him on the new roster, a player who left
    none), so the "Who plays" table and the fit map agree on a newcomer; tonight's injuries still count here."""
    # "Before" and "after" are the coach's reading of the roster at the same moment (in memory; nothing is saved): the
    # league the same page's net ratings and fit map use, built once per save revision and not again for every trade.
    from .trade_forecast import coach_base
    context = dashboard_read_context(canonical, save_path)
    active, save = coach_base(canonical, context)
    teams_by_id = {team["id"]: team for team in active.get("teams", [])}
    players_by_id = {player.get("id"): player for player in active.get("players", [])}
    moves: dict[str, str] = {}
    involved: list[str] = []

    def note(team_id: str | None) -> None:
        if team_id in teams_by_id and team_id not in involved:
            involved.append(team_id)

    for query in payload.get("teams") or []:
        note(resolve_team(active, str(query))["id"])
    for leg in payload.get("moves") or []:
        destination = resolve_team(active, str(leg.get("to_team")))["id"]
        note(destination)
        for player_id in leg.get("player_ids") or []:
            player = players_by_id.get(str(player_id))
            if player is None or player.get("team_id") == destination:
                continue
            note(player.get("team_id"))
            moves[str(player_id)] = destination
    before = context.get("trade_impact_now")
    if before is None:
        before = team_identity_report(active, save)
        context["trade_impact_now"] = before
    after = before
    hypothetical = active
    after_save = save
    if moves:
        # A fresh league view: the internal caches (keys starting with "_") index the real rosters.
        # The ratings model stays: the team ratings before and after must come from the same player ratings.
        from .ratings_model import MODEL_KEY
        hypothetical = {key: value for key, value in active.items() if key == MODEL_KEY or not str(key).startswith("_")}
        hypothetical["players"] = [
            {**player, "team_id": moves[player["id"]]} if player.get("id") in moves else player
            for player in active.get("players", [])
        ]
        share_trait_index(hypothetical, active)
        # PASS 6: the GM's minutes as the next game day seeds them for the new roster (the same rule as the fit map).
        from .coach_view import forecast
        from .save import arrivals_view
        for team_id in involved:
            after_save = forecast(hypothetical, after_save, team_id)
            after_save = arrivals_view(hypothetical, after_save, team_id)
        after = team_identity_report(hypothetical, after_save)

    def minutes(team_id: str) -> list[dict[str, Any]]:
        # The coach's projected minutes (the ones the ratings above are weighted by), now and with the new roster.
        now = team_rotation_projection(active, save, team_id, integer=False)
        then = team_rotation_projection(hypothetical, after_save, team_id, integer=False) if moves else now
        rows = []
        for player_id in {*now, *then}:
            was, will = float(now.get(player_id) or 0.0), float(then.get(player_id) or 0.0)
            if was <= 0 and will <= 0:
                continue
            player = players_by_id.get(player_id) or {}
            rows.append({
                "player_id": player_id,
                "name": player.get("name"),
                "before": round(was, 1) if player_id in now else None,
                "after": round(will, 1) if player_id in then else None,
            })
        rows.sort(key=lambda row: (-(row["after"] or 0.0), -(row["before"] or 0.0), row["name"] or ""))
        return rows

    def side(report: dict[str, dict[str, Any]], team_id: str) -> dict[str, Any]:
        row = report.get(team_id) or {}
        return {"metrics": row.get("metrics") or {}, "ranks": row.get("ranks") or {}}

    return {
        "league_team_count": len(teams_by_id),
        "moved_player_ids": sorted(moves),
        "teams": [
            {
                "team_id": team_id,
                "abbrev": teams_by_id[team_id].get("abbrev"),
                "before": side(before, team_id),
                "after": side(after, team_id),
                "minutes": minutes(team_id),
            }
            for team_id in involved
        ],
    }


def player_outlook_payload(canonical: dict[str, Any], save_path: Path, player_id: str) -> dict[str, Any]:
    """Display only (a player's page, "Projected overall by age"): the same scenario model the extension page and the
    Player Development graph show (extension_analysis.ability_projection: the middle path and its range), for one
    player over this season and the next five (OUTLOOK_SEASONS_AHEAD, as every outlook), as made this quarter
    (kept_outlooks). The save is never written; a free agent is projected with a league-average staff.
    The league is the one every read of this save revision shares (dashboard_read_context): building it again from the
    file took 2 to 3 s of the server's time each time a player's page opened (pass 2, 2026-12-13)."""
    context = dashboard_read_context(canonical, save_path)
    save, active = context["save"], context["active"]
    player = next((row for row in active.get("players", []) if row.get("id") == player_id), None)
    start = int(str((save.get("meta") or {}).get("season") or CANONICAL_SEASON)[:4])
    # A free agent is projected too, with a league-average development staff (no team's staff to read), so the
    # projection is there in the offseason (user notes, 2026-12-09); a retired player has none.
    if player is None or player.get("_inactive_player") or player_id in set(save.get("retired_player_ids") or []):
        return {"player_id": player_id, "start_season": start, "projection": []}
    return {"player_id": player_id, "start_season": start, "projection": kept_outlooks(active, save, save_path, [player], start)[player_id]}


def team_outlook_payload(canonical: dict[str, Any], save_path: Path, player_ids: list[str]) -> dict[str, Any]:
    """Display only (the depth chart's, the trade lists' and the free-agent market's Outlook): player_outlook_payload's
    forecast, the same seasons (OUTLOOK_SEASONS_AHEAD) so the numbers match his page, for many players at once (about a
    tenth of a second each, made once a quarter: kept_outlooks). The save is never written. The league is the shared one
    of this save revision (dashboard_read_context; pass 2, 2026-12-13)."""
    context = dashboard_read_context(canonical, save_path)
    save, active = context["save"], context["active"]
    players = {row.get("id"): row for row in active.get("players", [])}
    start = int(str((save.get("meta") or {}).get("season") or CANONICAL_SEASON)[:4])
    chosen = []
    from . import two_way
    retired = set(save.get("retired_player_ids") or [])
    for player_id in player_ids[:60]:
        player = players.get(player_id)
        # A two-way player is on a team too (the depth chart's Outlook box asks for him with the roster). A free agent
        # is projected as on his page, with a league-average staff (the market's Outlook line, UI notes Dec 10).
        if player and (not player.get("_inactive_player") and player_id not in retired or two_way.is_two_way(save, player_id)):
            chosen.append(player)
    return {"start_season": start, "players": kept_outlooks(active, save, save_path, chosen, start)}


def team_injury_risk_payload(canonical: dict[str, Any], save_path: Path, player_ids: list[str]) -> dict[str, Any]:
    """Display only (the depth chart's Injury risk box, UI notes Dec 11): each player's body map from the injury model
    the sim uses (injury_body_map, as on his card): games a season he is expected to lose to injury, a typical rotation
    player's, and the body part most at risk. Read-only."""
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    players = {row.get("id"): row for row in active.get("players", [])}
    health = {state.get("player_id"): state for state in save.get("health_states", [])}
    result = {}
    for player_id in player_ids[:60]:
        player = players.get(player_id)
        body = injury_body_map(active, player, health.get(player_id)) if player else None
        if not body:
            continue
        top = max(body["parts"], key=lambda part: part["expected_games"], default=None)
        result[player_id] = {
            "games": body["expected_games_total"], "typical": body["typical_games_total"],
            "part": top["label"] if top else None, "part_relative": top["relative"] if top else None,
            "current": body.get("current_label"),
        }
    return {"players": result}


def owner_job_payload(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    """Display only (League > Executives > Your Job): the owner's plan, the job-security meter and its stage, what
    moved it, and, between jobs, the send-off and the offers (owner.py, job_market.py)."""
    from .job_market import offers_view
    from .owner import status_view

    save = ensure_league_save_defaults(load_save(save_path), canonical)
    result = status_view(save)
    result["between_jobs"] = offers_view(save, canonical)
    result["user_team_id"] = (save.get("meta") or {}).get("user_team_id")
    result["gm_name"] = (save.get("meta") or {}).get("gm_name") or "You"
    return result


def general_managers_payload(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    """Display only (League > Executives): every general manager in a job with his record, reputation and habits,
    the candidates waiting for a job, recent changes and Executives of the Year (general_managers.py). Stage 2 saves
    only; other saves get ``enabled: False``. Nothing is saved."""
    from .general_managers import league_table

    save = ensure_league_save_defaults(load_save(save_path), canonical)
    table = league_table(save, {"teams": list(canonical.get("teams") or [])})
    table["user_team_id"] = (save.get("meta") or {}).get("user_team_id")
    table["season"] = (save.get("meta") or {}).get("season")
    # TRADE-TALKS-2: how each general manager feels about dealing with you, and the league's GMs in general.
    from .trade_standing import league_standing, view as standing_view, words as standing_words
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)[:10]
    for row in table.get("rows") or []:
        if not row.get("user"):
            row["standing"] = standing_view(save, row.get("team_id"), today)
    if table.get("enabled"):
        from .trade_standing import shark_level, shark_words
        value = league_standing(save, today)
        shark = shark_level(save, today)  # TRADE-RESULTS: what the other GMs lost to you, before each one's savvy
        table["your_standing"] = {"points": round(value, 1), "words": standing_words(value), "shark": shark,
                                  "shark_words": shark_words(shark)}
    return table


def record_book_payload(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    """Display only (League > Record Book): champions, award winners, franchise records, league single-season
    records and the user's résumé, read from the save's finished seasons (record_book.py). Nothing is saved."""
    from .record_book import build_record_book

    save = ensure_league_save_defaults(load_save(save_path), canonical)
    from . import honors
    honors.ensure_for_reading(canonical, save, save_path)
    book = build_record_book(save, list(canonical.get("teams") or []), save_path)
    from .hall_of_fame import hall_view
    book["hall_of_fame"] = hall_view(save)   # HALL-OF-FAME: read from the stored careers
    # Every person in the book with a picture: real players (retired ones too), made-up players and coaches. Read
    # straight from the universe and the save: building the save's league would take seconds on a long career.
    from .faces import save_staff_people

    people = [*canonical.get("players", []), *(save.get("generated_players") or []), *save_staff_people(save)]
    faces = {str(person.get("id")): person.get("headshot_url") for person in people if person.get("id") and person.get("headshot_url")}
    shown: set[str] = set()
    for row in book["awards"]:
        shown.add(str(row.get("id") or ""))
    for row in book["league"]["player_seasons"]:
        shown.add(row["player_id"])
    for franchise in book["franchises"]:
        shown.update(row["player_id"] for row in franchise["career_leaders"] + franchise["season_leaders"])
    book["faces"] = {person_id: faces[person_id] for person_id in sorted(shown) if person_id in faces}
    hall = book["hall_of_fame"]
    for card in [*(member for row in hall["classes"] for member in row["members"]), *hall["send_offs"], *hall["waiting"]]:
        if card.get("player_id") in faces:
            book["faces"][card["player_id"]] = faces[card["player_id"]]
    return book


def home_storylines_payload(canonical: dict[str, Any], save_path: Path, *,
                            context: dict[str, Any] | None = None) -> dict[str, Any]:
    """Display only (Home's storylines): what the save already records about trade talks, shopped players, streaks,
    key injuries and coaches under pressure, gathered for the front page.

    Nothing here is simulated or predicted, and nothing is saved. Trade talks are the trade market's own ledger
    (each round of a negotiation with its date and what was on the table); streaks come from this season's game
    logs; injuries from the injury log; a coach's pressure is the same wins-against-expectation number the firing
    review uses. The user's own negotiations are left out: they know those."""
    from .coach_review import HOT_SEAT_GAP
    from .save import human_controlled_team_ids
    from .staff import current_staff_slot, staff_win_gap
    from .staff_lifecycle import staff_win_expectations

    # context: the save's shared read context (dashboard_read_context), whose league is already built (LOAD-SPEED).
    if context is not None:
        save, active = context["save"], context["active"]
    else:
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        active = canonical_with_save(canonical, save)
    today = str((save.get("state") or {}).get("current_date") or "")[:10]
    teams = {team["id"]: team for team in active.get("teams", [])}
    players = {player.get("id"): player for player in active.get("players", [])}
    departed = {player.get("id"): player for player in active.get("retired_players") or []}
    humans = human_controlled_team_ids(save)

    def abbrev(team_id: Any) -> str:
        return str(teams.get(team_id, {}).get("abbrev") or str(team_id or "").replace("team_", "").upper())

    def conference(team_id: Any) -> str:
        return str(teams.get(team_id, {}).get("conference") or "")

    def days_back(days: int) -> str:
        return (date.fromisoformat(today) - timedelta(days=days)).isoformat() if today else ""

    overalls: dict[Any, float | None] = {}

    def overall(player_id: Any) -> float | None:
        # The displayed overall (the same number his page shows), so a star's story can lead.
        if player_id not in overalls:
            try:
                league = league_holding(active, player_id)   # a player who has since left keeps his last rating
                overalls[player_id] = round(float(player_display_attribute_summary(league, player_id)["overall"]), 1) if league else None
            except (KeyError, TypeError, ValueError):
                overalls[player_id] = None
        return overalls[player_id]

    def person(player_id: Any, fallback_name: Any = None) -> dict[str, Any]:
        player = players.get(player_id) or departed.get(player_id) or {}
        return {
            "player_id": player_id,
            "overall": overall(player_id),
            "name": player.get("name") or fallback_name,
            "headshot_url": player.get("headshot_url"),
            "position": compact_position(player.get("position")) if player else None,
            "age": player.get("display_age", player.get("age")),
            "team": abbrev(player.get("team_id")) if player.get("team_id") else None,
        }

    def offer(row: dict[str, Any] | None) -> dict[str, list[str]]:
        return {abbrev(team_id): [str(label) for label in labels or []] for team_id, labels in (row or {}).items()}

    book = save.get("trade_market") or {}
    recent = days_back(30)
    talks = []
    for negotiation in (book.get("negotiations") or {}).values():
        buyer, seller = negotiation.get("buyer_id"), negotiation.get("seller_id")
        last = str(negotiation.get("last_date") or negotiation.get("opened") or "")
        if buyer in humans or seller in humans or not last or last < recent:
            continue
        death = negotiation.get("death") or {}
        talks.append({
            "key": negotiation.get("key"),
            "player": person(negotiation.get("player_id"), negotiation.get("player_name")),
            "buyer": abbrev(buyer),
            "buyer_conference": conference(buyer),
            "seller": abbrev(seller),
            "opened": negotiation.get("opened"),
            "status": negotiation.get("status"),
            "outcome": negotiation.get("outcome"),
            "closed_date": negotiation.get("closed_date"),
            "ended": {"date": death.get("date"), "cancelled": death.get("cancelled"),
                      "final_by": [abbrev(team_id) for team_id in death.get("final_by") or []]} if death else None,
            "rounds": [
                {"date": row.get("date"), "offer": offer(row.get("offer")),
                 "final_by": [abbrev(team_id) for team_id in row.get("final_by") or []]}
                for row in negotiation.get("rounds") or []
            ],
        })
    shopped = []
    for entry in (book.get("shopping") or {}).values():
        seller = entry.get("seller_id")
        last = str(entry.get("last_date") or entry.get("started") or "")
        if seller in humans or not last or last < recent:
            continue
        shopped.append({
            "player": person(entry.get("player_id"), entry.get("player_name")),
            "seller": abbrev(seller),
            "started": entry.get("started"),
            "status": entry.get("status"),
            "decide_by": entry.get("decide_by"),
            "interested": [abbrev(team_id) for team_id in entry.get("interested") or []],
            "bids": [
                {"date": bid.get("date"), "leader": abbrev(bid.get("leader")), "leader_conference": conference(bid.get("leader")),
                 "bidders": [abbrev(team_id) for team_id in bid.get("bidders") or []], "offer": offer(bid.get("offer"))}
                for bid in entry.get("bids") or []
            ],
            "sold_date": entry.get("sold_date") or entry.get("agreed_date"),
            "winner": abbrev(entry.get("winner") or entry.get("moved_to")) if (entry.get("winner") or entry.get("moved_to")) else None,
            "cancel_reason": entry.get("cancel_reason"),
        })

    # Streaks: each team's run of results up to today, and a long run that ended in the last few days.
    by_team: dict[str, list[dict[str, Any]]] = {}
    for log in save.get("team_game_logs") or []:
        if log.get("team_id") in teams and log.get("result") in {"W", "L"} and str(log.get("date") or "") <= today:
            by_team.setdefault(log["team_id"], []).append(log)
    streaks = []
    for team_id, logs in by_team.items():
        logs.sort(key=lambda row: str(row.get("date")))
        runs: list[list[dict[str, Any]]] = []
        for log in logs:
            if runs and runs[-1][-1].get("result") == log.get("result"):
                runs[-1].append(log)
            else:
                runs.append([log])
        current = runs[-1]
        if str(current[-1].get("date") or "") < days_back(6):
            continue  # no game in the last week: the season is over, so this is not a live streak
        if len(current) >= 5:
            streaks.append({"team": abbrev(team_id), "result": current[0]["result"], "length": len(current), "since": current[0].get("date")})
        elif len(runs) >= 2 and len(runs[-2]) >= 7 and str(current[0].get("date") or "") >= days_back(4):
            streaks.append({"team": abbrev(team_id), "result": runs[-2][0]["result"], "length": len(runs[-2]), "since": runs[-2][0].get("date"),
                            "ended": current[0].get("date"), "ended_by": abbrev(current[0].get("opponent_team_id"))})

    # Key injuries: regulars (26 projected minutes or more) out for eight games or more, still out or just back.
    injuries = []
    just_back = days_back(5)
    for event in save.get("injury_events") or []:
        start, back = str(event.get("start_date") or ""), str(event.get("return_date") or "")
        if not start or start > today or not back or back < just_back:
            continue
        if float(event.get("player_minutes_projection") or 0.0) < 26.0 or int(event.get("expected_games_missed") or 0) < 8:
            continue
        if event.get("player_id") not in players:
            continue
        injuries.append({
            "player": person(event.get("player_id")),
            "start_date": start,
            "return_date": back,
            "returned": back <= today,
            "diagnosis": event.get("diagnosis"),
            "expected_games_missed": int(event.get("expected_games_missed") or 0),
        })

    # Coaches under pressure: the review's own measure, wins per 82 games against the preseason expectation.
    season = str((save.get("meta") or {}).get("season") or "")
    expectations = (save.get("staff_preseason_expectations") or {}).get(season)
    if expectations is None:
        expectations = staff_win_expectations(active.get("team_strategic_states", []))
    hot_seats = []
    for team_id in teams:
        if team_id in humans:
            continue
        games, gap = staff_win_gap((save.get("team_records") or {}).get(team_id, {}), float(expectations.get(team_id, 0.5)))
        if games < 20 or gap > HOT_SEAT_GAP or team_id not in by_team or str(by_team[team_id][-1].get("date") or "") < days_back(6):
            continue  # a pace only means something while the season is being played
        head = current_staff_slot(save, team_id, "head_coach") or {}
        if not head.get("name"):
            continue
        hot_seats.append({"team": abbrev(team_id), "staff_id": head.get("id"), "name": head.get("name"), "headshot_url": head.get("headshot_url"),
                          "games": games, "wins_vs_expected_per_82": round(gap, 1)})

    # General managers: who lost his job lately and who replaced him, and who is under pressure now (the save's own
    # record of both; the Office's "Changes" list used to show the first, user 2026-12-08: "more storylines stuff").
    managers = save.get("general_managers") or {}
    gm_people = managers.get("people") or {}
    since = days_back(60)
    gm_changes = [{"team": abbrev(row.get("team_id")), "name": row.get("name"), "how": row.get("how"), "reason": row.get("reason"),
                   "date": str(row.get("date") or "")[:10], "hired_name": (gm_people.get(row.get("hired") or "") or {}).get("name")}
                  for row in managers.get("changes") or []
                  if row.get("team_id") not in humans and since and str(row.get("date") or "")[:10] >= since]
    gm_hot_seats = [{"team": abbrev(team_id), "name": (gm_people.get(seat.get("person_id") or "") or {}).get("name"),
                     "since": str(seat.get("since") or "")[:10], "wins_vs_expected": seat.get("gap")}
                    for team_id, seat in sorted((managers.get("hot_seats") or {}).items())
                    if team_id not in humans and (gm_people.get(seat.get("person_id") or "") or {}).get("name")]

    from .owner import talk_story
    return {"date": today, "owner_talk": talk_story(save), "talks": talks, "shopped": shopped, "streaks": streaks, "injuries": injuries, "hot_seats": hot_seats,
            "gm_changes": gm_changes, "gm_hot_seats": gm_hot_seats,
            "rivalries": home_rivalries(canonical, save_path, save, today, context)}


def home_rivalries(canonical: dict[str, Any], save_path: Path, save: dict[str, Any], today: str,
                   context: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Today's rivalry lines: your top rival coming up, and rematches in the playoffs being played (rivalries.py)."""
    from .rivalries import home_entries
    from .sim import espn_team_id_map
    try:
        mine = str((save.get("meta") or {}).get("user_team_id") or "")
        root = game_resource_root()
        shared = context if context is not None else {"save": save, "snapshots": {}}
        history = rivalry_history(root, shared, canonical, save_path)
        by_number = {number: team["id"] for number, team in espn_team_id_map(canonical).items()}
        coming = []
        for game in schedule_for_save(root, save):
            home, away = by_number.get(str(game.get("homeTeamId"))), by_number.get(str(game.get("awayTeamId")))
            day = str(game.get("gameDate") or "")
            if game.get("phase") == "regular" and mine in (home, away) and day > today:
                coming.append({"date": day, "opponent_id": away if home == mine else home, "home": home == mine})
        coming.sort(key=lambda row: row["date"])
        return home_entries(history, mine, today, coming, save.get("playoff_state"))
    except Exception as exc:  # noqa: BLE001 - a storyline must never take the rest of Home's storylines down
        print(f"rivalry storylines unavailable: {exc!r}", file=sys.stderr)
        return []


def league_efficiency_average(save: dict[str, Any]) -> float:
    logs = [row for row in save.get("team_game_logs", []) if float(row.get("possessions") or 0.0) > 0]
    possessions = sum(float(row.get("possessions") or 0.0) for row in logs)
    if possessions <= 0:
        return 112.0
    return round(sum(float(row.get("points") or 0.0) for row in logs) / possessions * 100.0, 1)


def league_spread(values: list[float]) -> dict[str, float] | None:
    """Lowest, quartiles, median and highest of a league column (linear-interpolated quartiles)."""
    ordered = sorted(float(value) for value in values)
    if not ordered:
        return None

    def quantile(fraction: float) -> float:
        position = fraction * (len(ordered) - 1)
        low = int(math.floor(position))
        high = min(low + 1, len(ordered) - 1)
        return ordered[low] + (ordered[high] - ordered[low]) * (position - low)

    return {name: round(quantile(fraction), 1) for name, fraction in
            (("min", 0.0), ("q1", 0.25), ("median", 0.5), ("q3", 0.75), ("max", 1.0))}


def dashboard_four_factors(
    save: dict[str, Any],
    active: dict[str, Any],
    target_team_id: str,
    identity_by_team: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """Return team Four Factors with league-relative ranks and display fills."""
    all_logs = list(save.get("team_game_logs", []))
    logs_by_team: dict[str, list[dict[str, Any]]] = {}
    logs_by_game: dict[str, list[dict[str, Any]]] = {}
    for row in all_logs:
        team_id = str(row.get("team_id") or "")
        if team_id:
            logs_by_team.setdefault(team_id, []).append(row)
        game_id = str(row.get("game_id") or "")
        if game_id:
            logs_by_game.setdefault(game_id, []).append(row)

    results: dict[str, dict[str, float]] = {}
    projections: list[dict[str, dict[str, Any]]] = []

    def preseason_projection() -> dict[str, dict[str, Any]]:
        if not projections:
            from .four_factor_projection import project_league_four_factors
            projections.append(project_league_four_factors(active, save))
        return projections[0]

    for team in active.get("teams", []):
        team_id = str(team.get("id") or "")
        rows = logs_by_team.get(team_id, [])
        fga = sum(float(row.get("fga") or 0.0) for row in rows)
        identity = identity_by_team.get(team_id, {}).get("metrics", {})
        if fga > 0:
            fgm = sum(float(row.get("fgm") or 0.0) for row in rows)
            fg3m = sum(float(row.get("fg3m") or 0.0) for row in rows)
            fta = sum(float(row.get("fta") or 0.0) for row in rows)
            turnovers = sum(float(row.get("turnovers") or 0.0) for row in rows)
            oreb = sum(
                float(row.get("offensive_rebounds") or float(row.get("rebounds") or 0.0) * 0.27)
                for row in rows
            )
            opponent_dreb = 0.0
            for row in rows:
                opponent = next((candidate for candidate in logs_by_game.get(str(row.get("game_id") or ""), []) if candidate.get("team_id") != row.get("team_id")), None)
                if opponent:
                    opponent_dreb += float(
                        opponent.get("defensive_rebounds")
                        or max(0.0, float(opponent.get("rebounds") or 0.0) * 0.73)
                    )
            results[team_id] = {
                "efg": (fgm + 0.5 * fg3m) / max(1.0, fga),
                "tov": turnovers / max(1.0, fga + 0.44 * fta + turnovers),
                "oreb": oreb / max(1.0, oreb + opponent_dreb),
                "ftr": fta / max(1.0, fga),
            }
        elif (projected := preseason_projection().get(team_id)) is not None:
            # Before a team's first game: the engine's expected box score for its roster and the coach's projected
            # minutes (four_factor_projection; TRADE-FORECASTS). On the real 2025-26 rosters and minutes it tracked the
            # real season far better than the identity formula below (correlation with real eFG% .87 vs .55, free-throw
            # rate .87 vs .59, turnover % .74 vs .67, offensive rebound % .78 vs .73; docs/agents/tasks/trade-forecasts.md).
            results[team_id] = dict(projected["fractions"]["offense"])
        else:
            results[team_id] = {
                "efg": 0.515 + (float(identity.get("spacing") or 50.0) - 50.0) * 0.0017,
                "tov": 0.145 - (float(identity.get("creation") or 50.0) - 50.0) * 0.0008,
                "oreb": 0.265 + (float(identity.get("rebounding") or 50.0) - 50.0) * 0.0015,
                "ftr": 0.245 + (float(identity.get("rim_pressure") or 50.0) - 50.0) * 0.0018,
            }

    specs = (("efg", "eFG%", True), ("tov", "TOV%", False), ("oreb", "OREB%", True), ("ftr", "FTR", True))
    payload: list[dict[str, Any]] = []
    team_count = max(1, len(results))
    for key, label, higher_is_better in specs:
        ordered = sorted(results, key=lambda team_id: results[team_id][key], reverse=higher_is_better)
        rank = ordered.index(str(target_team_id)) + 1 if str(target_team_id) in ordered else team_count
        values = [row[key] for row in results.values()]
        value = results.get(str(target_team_id), {}).get(key, 0.0)
        payload.append(
            {
                "key": key,
                "label": label,
                "value": round(value * 100.0, 1),
                "league_average": round((sum(values) / max(1, len(values))) * 100.0, 1),
                "rank": rank,
                "team_count": team_count,
                "score": round(((team_count - rank + 1) / team_count) * 100.0, 1),
                "higher_is_better": higher_is_better,
                # The league's spread for the box plot (lowest, middle half, median, highest); display only.
                "league_spread": league_spread([item * 100.0 for item in values]),
            }
        )
    return payload


def weekly_efficiency_events(active: dict[str, Any], save: dict[str, Any], save_path: Path, team_id: str) -> list[dict[str, Any]]:
    """Dated team events with recorded, rather than invented, rotation changes."""
    today = str(save.get("state", {}).get("current_date") or "")
    players = {p["id"]: p for p in active.get("players", [])}
    names = {**{p["id"]: p.get("name") for p in active.get("retired_players") or []},
             **{p["id"]: p.get("name") for p in active.get("players", [])}}   # past seasons name players who have left
    from .season_archive import full_injury_events
    # Injuries of archived seasons keep their full rows in the season archive files (SEASON-ARCHIVE).
    injuries = [e for e in full_injury_events(save_path, save) if e.get("team_id") == team_id and str(e.get("start_date") or "") <= today]
    # SAVE-WAIT: the database picks out this team's archived games (it decoded every team's, 0.25-0.3 s a Home build
    # by midseason); the check on each row stays, so the list is the same.
    logs = [r for r in [*load_history_records(save_path, save, "player_game_logs", team_id=team_id), *save.get("player_game_logs", [])] if r.get("team_id") == team_id] if injuries else []
    logs = list({r.get("id", f"{r.get('game_id')}:{r.get('player_id')}"): r for r in logs}.values())
    days = sorted({str(r.get("date") or "")[:10] for r in logs})
    values = {v.get("player_id"): v for v in with_transaction_context(active).get("player_asset_valuations", [])} if injuries else {}
    events = []
    def averages(selected_days):
        result = {}
        for r in logs:
            if str(r.get("date") or "")[:10] in selected_days:
                pid = r.get("player_id")
                result[pid] = result.get(pid, 0.0) + float(r.get("minutes") or 0)
        return {pid: minutes / len(selected_days) for pid, minutes in result.items()} if selected_days else {}
    for injury in injuries:
        if int(injury.get("expected_games_missed") or 0) <= 5:
            continue
        pid = injury.get("player_id")
        start = str(injury.get("start_date") or "")[:10]
        expected_return = str(injury.get("return_date") or "")[:10]
        before_days = [d for d in days if d < start][-3:]
        before = averages(before_days)
        minutes = float(injury.get("player_minutes_projection") or before.get(pid) or display_minutes_projection(players.get(pid, {})))
        historical_starters = {other for other, amount in sorted(before.items(), key=lambda item: -item[1])[:5] if amount > 0}
        starter = bool(injury["was_starter"]) if "was_starter" in injury else pid in historical_starters if before_days else pid in save.get("starting_lineups", {}).get(team_id, {}).get("slots", {}).values()
        if not starter and minutes <= 25:
            continue
        returns = sorted(str(r.get("date") or "")[:10] for r in logs if r.get("player_id") == pid and expected_return and str(r.get("date") or "")[:10] >= expected_return and float(r.get("minutes") or 0) > 0)
        returned = returns[0] if returns else None
        during_days = [d for d in days if start <= d and (not returned or d < returned)][:3]
        during = averages(during_days)
        distribution = [{"name": names.get(other) or other, "minutes": round(amount - before.get(other, 0), 1)} for other, amount in during.items() if other != pid and amount - before.get(other, 0) >= 0.5] if before_days else []
        risk = injury.get("health_risk")
        risk_source = "At injury"
        if risk is None:
            risk = values.get(pid, {}).get("health_risk")
            risk_source = "Current health risk"
        from .injury_model import event_part
        common = {"player_name": names.get(pid) or pid, "body_area": str(injury.get("body_area") or "injury").replace("_", " "), "expected_games_missed": injury.get("expected_games_missed"), "health_risk": risk, "risk_label": risk_source,
                  "injury_body": injury_body_compact(active, players[pid], None, event_part(injury)) if pid in players else None, "minutes_lost": round(minutes, 1), "distribution": sorted(distribution, key=lambda r: -r["minutes"]), "distribution_note": "Observed average minutes gained in the first games during the absence" if before_days and during_days else "Minute redistribution is not yet available", "injury_date": start}
        events.append({**common, "id": injury["id"], "date": start, "kind": "injury", "color": "red", "title": f"{common['player_name']} injured"})
        if returned and returned <= today:
            events.append({**common, "id": injury["id"] + "-return", "date": returned, "kind": "injury_return", "color": "green", "title": f"{common['player_name']} returned to the lineup"})
    staff_logs = [r for r in save.get("transaction_logs", []) if r.get("transaction_type") in {"staff_fire", "staff_hire"} and team_id in r.get("teams", []) and str(r.get("date") or "") <= today]
    consumed = set()
    def coach(staff, label):
        return {"name": staff.get("name", "Unknown coach"), "grade": round(shown_grade(staff), 1), "label": label, "role": str(staff.get("slot") or staff.get("role_preference") or "coach").replace("_", " ")}
    for log in staff_logs:
        if log.get("id") in consumed:
            continue
        assets = log.get("assets") or {}
        firing = log.get("transaction_type") == "staff_fire"
        old = assets.get("fired_staff") if firing else assets.get("previous_staff")
        new = assets.get("interim_staff") if firing else assets.get("staff")
        paired = next((r for r in staff_logs if firing and r.get("transaction_type") == "staff_hire" and r.get("date") == log.get("date") and ((r.get("assets") or {}).get("staff") or {}).get("slot") == (old or {}).get("slot")), None)
        if paired:
            new = paired.get("assets", {}).get("staff")
            consumed.add(paired.get("id"))
        coaches = ([coach(old, "Fired" if firing else "Previous")] if old else []) + ([coach(new, "Interim replacement" if firing and not paired else "Hired")] if new else [])
        events.append({"id": log.get("id"), "date": str(log.get("date"))[:10], "kind": "staff_replacement" if paired else log.get("transaction_type"), "color": "yellow" if paired else "red" if firing else "green", "title": "Coach replaced" if paired else "Coach fired" if firing else "Coach hired", "coaches": coaches})
    return sorted(events, key=lambda e: (e["date"], e["id"]))


def weekly_efficiency_points(save: dict[str, Any], team_id: str) -> list[dict[str, Any]]:
    logs = sorted(
        [
            log for log in save.get("team_game_logs", [])
            if str(log.get("team_id")) == str(team_id) and str(log.get("date") or "")[:10]
        ],
        key=lambda item: str(item.get("date") or ""),
    )
    if not logs:
        return []
    buckets: dict[str, list[dict[str, Any]]] = {}
    for log in logs:
        day = date.fromisoformat(str(log.get("date"))[:10])
        week_start = day - timedelta(days=day.weekday())
        buckets.setdefault(week_start.isoformat(), []).append(log)
    points: list[dict[str, Any]] = []
    for label, rows in sorted(buckets.items()):
        possessions = sum(float(row.get("possessions") or 0.0) for row in rows)
        if possessions <= 0:
            possessions = 100.0 * len(rows)
        offense = sum(float(row.get("points") or 0.0) for row in rows) / possessions * 100.0
        defense = sum(float(row.get("opponent_points") or 0.0) for row in rows) / possessions * 100.0
        points.append(
            {
                "label": label[5:],
                "date": label,
                "offense": round(offense, 1),
                "defense": round(defense, 1),
                "net": round(offense - defense, 1),
                "possessions": possessions,
                "games": len(rows),
            }
        )
    return points


def weekly_standing_rank_points(
    save: dict[str, Any],
    teams: dict[str, dict[str, Any]],
    conference_team_ids: set[str],
    target_team_id: str,
) -> list[dict[str, Any]]:
    logs = sorted(
        [
            log for log in save.get("team_game_logs", [])
            if log.get("team_id") in conference_team_ids and str(log.get("date") or "")[:10]
        ],
        key=lambda item: (str(item.get("date") or ""), str(item.get("team_id") or "")),
    )
    if not logs:
        return []
    records = {team_id: {"wins": 0, "losses": 0, "point_diff": 0} for team_id in conference_team_ids}
    first_day = safe_date(logs[0].get("date"))
    next_cutoff = first_day + timedelta(days=7) if first_day else None
    points: list[dict[str, Any]] = []
    for log in logs:
        log_day = safe_date(log.get("date"))
        while next_cutoff and log_day and log_day >= next_cutoff and records[target_team_id]["wins"] + records[target_team_id]["losses"] > 0:
            points.append(standing_rank_point(next_cutoff.isoformat(), records, teams, target_team_id))
            next_cutoff += timedelta(days=7)
        record = records.setdefault(str(log.get("team_id")), {"wins": 0, "losses": 0, "point_diff": 0})
        if str(log.get("result") or "").upper() == "W":
            record["wins"] += 1
        else:
            record["losses"] += 1
        record["point_diff"] += int(log.get("points") or 0) - int(log.get("opponent_points") or 0)
    final_date = str(logs[-1].get("date") or "")[:10]
    final_point = standing_rank_point(final_date, records, teams, target_team_id)
    if not points or points[-1].get("label") != final_point.get("label"):
        points.append(final_point)
    return points[-16:]


def standing_rank_point(label: str, records: dict[str, dict[str, int]], teams: dict[str, dict[str, Any]], target_team_id: str) -> dict[str, Any]:
    ordered = sorted(
        records.items(),
        key=lambda item: (
            -win_pct_value(item[1]),
            -int(item[1].get("wins") or 0),
            -int(item[1].get("point_diff") or 0),
            teams.get(item[0], {}).get("abbrev") or item[0],
        ),
    )
    rank = next((index + 1 for index, (team_id, _record) in enumerate(ordered) if team_id == target_team_id), len(ordered))
    return {"label": label[5:] if len(label) >= 7 else label, "value": rank, "record": record_label(records.get(target_team_id, {}))}


def win_pct_value(record: dict[str, Any]) -> float:
    wins = int(record.get("wins") or 0)
    losses = int(record.get("losses") or 0)
    games = wins + losses
    return wins / games if games else 0.0


def record_label(record: dict[str, Any]) -> str:
    return f"{int(record.get('wins') or 0)}-{int(record.get('losses') or 0)}"


def safe_date(value: Any) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def development_overall_path(active: dict[str, Any], player: dict[str, Any], deltas_by_month: list[tuple[str, dict[str, float]]]) -> tuple[float, list[float]]:
    """OVR at the start and after each month, on the one display scale the card and tables use.

    Today's hidden ratings are walked back through the saved monthly development changes, then valued at every month
    end. New-ratings mode: the engine's fitted impact on the display line (save.display_ratings_for_traits), so
    today's point equals the card (OVERALL-SCALE, 2026-11-21); the 94 inputs are held at today's values, so earlier
    points are approximate. Other modes: the summary formula, graded. Minutes are held at today's projection, so the
    line isolates development (skill change), not role changes."""
    player_id = player["id"]
    from .save import display_ratings_for_traits, presentation_rating_value, trait_values_by_player
    current = dict(trait_values_by_player(active).get(player_id, {}))
    meta = active.get("meta", {})

    def overall(traits: dict[str, float]) -> float:
        shown = display_ratings_for_traits(active, player, traits)
        if shown is not None:
            return shown["overall"]
        context = {"meta": meta, "players": [player],
                   "traits": [{"player_id": player_id, "trait_key": key, "value": value} for key, value in traits.items()]}
        return presentation_rating_value(player_attribute_summary(context, player_id).get("overall") or 0.0)

    states = [current]
    for _month, deltas in reversed(deltas_by_month):
        previous = dict(states[-1])
        for key, delta in deltas.items():
            if key in previous:
                previous[key] = previous[key] - float(delta or 0.0)
        states.append(previous)
    states.reverse()  # start, after month 1, ..., today
    values = [overall(traits) for traits in states]
    return values[0], values[1:]


def player_development_trend_lines(active: dict[str, Any], save: dict[str, Any], team_id: str) -> list[dict[str, Any]]:
    players = {player["id"]: player for player in active.get("players", []) if player.get("team_id") == team_id}
    if not players:
        return []
    season_start = season_start_year_for_app(save_active_contract_season(save))
    first_month = f"{season_start}-10"
    last_month = f"{season_start + 1}-06"
    events_by_player: dict[str, list[dict[str, Any]]] = {}
    for event in save.get("development_events", []):
        player_id = event.get("player_id")
        month = str(event.get("month") or event.get("date") or "")[:7]
        if player_id in players and first_month <= month <= last_month:
            events_by_player.setdefault(str(player_id), []).append(event)
    paths: dict[str, tuple[float, list[tuple[str, float]]]] = {}
    for player_id, events in events_by_player.items():
        by_month: dict[str, dict[str, float]] = {}
        for event in sorted(events, key=lambda item: str(item.get("month") or item.get("date") or "")):
            month = str(event.get("month") or event.get("date") or "")[:7]
            bucket = by_month.setdefault(month, {})
            for key, delta in (event.get("trait_deltas") or {}).items():
                bucket[key] = bucket.get(key, 0.0) + float(delta or 0.0)
        ordered = sorted(by_month.items())
        start, values = development_overall_path(active, players[player_id], ordered)
        paths[player_id] = (start, [(month, value) for (month, _), value in zip(ordered, values)])
    moved_ids = sorted(
        paths,
        key=lambda player_id: (
            -abs((paths[player_id][1][-1][1] if paths[player_id][1] else paths[player_id][0]) - paths[player_id][0]),
            -display_minutes_projection(players[player_id]),
            players[player_id].get("name") or "",
        ),
    )
    minute_ids = [
        player["id"]
        for player in sorted(players.values(), key=display_minutes_projection, reverse=True)
        if player["id"] not in moved_ids
    ]
    top_ids = (moved_ids + minute_ids)[:16]
    lines: list[dict[str, Any]] = []
    for player_id in top_ids:
        if player_id not in paths:
            continue
        start, monthly = paths[player_id]
        points = [{"label": "Start", "season_slot": 0, "value": round(start, 2)}]
        for month, value in monthly:
            year = int(month[:4])
            month_number = int(month[5:7])
            month_index = (year - season_start) * 12 + month_number - 10
            points.append(
                {
                    "label": month[5:] if len(month) >= 7 else month,
                    "season_slot": max(1, min(9, month_index + 1)),
                    "value": round(value, 2),
                }
            )
        lines.append(
            {
                "player_id": player_id,
                "name": players[player_id].get("name"),
                "position": compact_position(players[player_id].get("position")),
                "points": points,
            }
        )
    return lines


def latest_development_month_for_team(save: dict[str, Any], team_id: str) -> str:
    season_start = season_start_year_for_app(save_active_contract_season(save))
    first_month = f"{season_start}-10"
    last_month = f"{season_start + 1}-06"
    months = [
        str(event.get("month") or event.get("date") or "")[:7]
        for event in save.get("development_events", [])
        if event.get("team_id") == team_id
        and first_month <= str(event.get("month") or event.get("date") or "")[:7] <= last_month
    ]
    return max(months) if months else ""


def composite_rating(attrs: dict[str, Any], keys: list[str], weights: list[float]) -> float:
    total = 0.0
    weight_total = 0.0
    for key, weight in zip(keys, weights):
        value = attrs.get(key)
        if value is None:
            continue
        total += float(value) * float(weight)
        weight_total += float(weight)
    return round(total / weight_total, 1) if weight_total else 0.0


def set_starting_five_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    if team.get("id") != save.get("meta", {}).get("user_team_id"):
        return {"status": "blocked", "reason": "Only the user team's Starting 5 can be edited."}
    release_rule(active, save, team["id"])
    if payload.get("auto"):
        save.setdefault("starting_lineups", {}).pop(team["id"], None)
        starting_lineup_slots(active, save, team["id"], persist=True)
        write_save(save_path, save, restore_point=False)   # a starting five is not a move anyone rolls back to
        return {"status": "updated", "dashboard": team_dashboard(root, canonical, save_path, team["abbrev"])}
    roster_ids = {player.get("id") for player in active.get("players", []) if player.get("team_id") == team["id"]}
    raw_slots = payload.get("slots") or {}
    if not isinstance(raw_slots, dict):
        raise AppActionError("Starting 5 slots must be a slot-to-player dictionary.")
    cleaned: dict[str, str] = {}
    used: set[str] = set()
    for slot in ["1", "2", "3", "4", "5"]:
        player_id = raw_slots.get(slot) or raw_slots.get(int(slot))
        if not player_id:
            continue
        player_id = str(player_id)
        if player_id not in roster_ids:
            raise AppActionError(f"Player {player_id!r} is not on {team['abbrev']}.")
        if player_id in used:
            raise AppActionError("A player cannot occupy multiple Starting 5 slots.")
        cleaned[slot] = player_id
        used.add(player_id)
    if len(cleaned) < 5:
        return {"status": "blocked", "reason": "Choose all five starters before saving the Starting 5."}
    save.setdefault("starting_lineups", {})[team["id"]] = {
        "slots": cleaned,
        "source": "user",
        "updated_date": save.get("state", {}).get("current_date"),
    }
    starting_lineup_slots(active, save, team["id"], persist=True)
    write_save(save_path, save, restore_point=False)   # a starting five is not a move anyone rolls back to
    return {"status": "updated", "dashboard": team_dashboard(root, canonical, save_path, team["abbrev"])}


def full_strength_five(canonical: dict[str, Any], save: dict[str, Any], team_id: str, plan: dict[str, float],
                       lasting: set[str]) -> dict[str, str]:
    """The GM's starting five with everyone available: his own five where he set one (a starter who is out keeps his
    place), the rest as the coach would pick them from the minutes plan."""
    roster = {player["id"] for player in canonical.get("players", []) if player.get("team_id") == team_id}
    stored = (save.get("starting_lineups") or {}).get(team_id) or {}
    own = stored.get("slots") if isinstance(stored, dict) and stored.get("source") == "user" else None
    own = own if isinstance(own, dict) else {}
    five: dict[str, str] = {}
    for slot in ("1", "2", "3", "4", "5"):
        player_id = own.get(slot) or own.get(int(slot))
        if player_id in roster and player_id not in lasting and player_id not in five.values():
            five[slot] = player_id
    if len(five) < 5:
        auto = auto_starting_five(canonical, save, team_id, projection=plan, unavailable_ids=set(lasting))
        for slot in ("1", "2", "3", "4", "5"):
            if slot not in five and auto.get(slot) and auto[slot] not in five.values():
                five[slot] = auto[slot]
        for slot in ("1", "2", "3", "4", "5"):
            if slot not in five:
                spare = next((player_id for player_id in auto.values() if player_id not in five.values()), None)
                if spare:
                    five[slot] = spare
    return five


def set_rotation_minutes_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Save the GM's minutes plan: each player's minutes with everyone available, 240 in all. A player who is out keeps
    his minutes for when he is back, and on game nights the coach spreads them over the others on top of theirs
    (save.user_override_coach_fill). UI notes Dec 11: the minutes saved used to be tonight's, with the injured at 0 and
    their minutes given away for good."""
    from .contract_only import is_contract_only
    from .save import rotation_plans
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    if team.get("id") != save.get("meta", {}).get("user_team_id"):
        return {"status": "blocked", "reason": "Only the user team's rotation can be edited."}
    raw_minutes = payload.get("minutes") or {}
    if not isinstance(raw_minutes, dict):
        raise AppActionError("Rotation minutes must be a player-to-minutes dictionary.")
    roster = {player["id"]: player for player in active.get("players", []) if player.get("team_id") == team["id"]}
    from .rotation_plans import drop_departed
    drop_departed(save, team["id"], set(roster))   # players who left: out of the plans and the next game's numbers
    cleaned: dict[str, int] = {}
    for player_id, value in raw_minutes.items():
        player_id = str(player_id)
        if player_id not in roster:
            raise AppActionError(f"Player {player_id!r} is not on {team['abbrev']}.")
        minutes = int(round(float(value)))
        if minutes < 0 or minutes > 48:
            raise AppActionError("Each player must be between 0 and 48 minutes.")
        cleaned[player_id] = minutes
    submitted_total = sum(cleaned.values())
    if submitted_total != 240:
        return {"status": "blocked", "reason": "Rotation minutes must total exactly 240.", "total_minutes": submitted_total, "remaining_minutes": 240 - submitted_total}
    locked_ids = payload.get("locked_player_ids", list(cleaned))
    if not isinstance(locked_ids, list) or any(player_id not in roster for player_id in locked_ids):
        raise AppActionError("Locked minutes must reference players on your team.")
    locked_ids = list(dict.fromkeys(locked_ids))
    # Minutes set by hand switch the win-now / youth rule off; the five it was starting carries over.
    ruled_five = None
    if rule_for(save, team["id"]):
        # At full strength: a starter who is out keeps his place, and his minutes (UI notes Dec 11).
        ruled_five = rule_starting_five(active, save, team["id"], health_by_player=lasting_health(save))
        ruled_minutes = rotation_plans(active, save, team["id"])[1]
        save["minutes_rules"].pop(team["id"], None)
        save.setdefault("starting_lineups", {})[team["id"]] = {"slots": ruled_five, "source": "user"}
    if not locked_ids:
        save.setdefault("rotation_overrides", {}).pop(team["id"], None)
        save.setdefault("rotation_locked_player_ids", {})[team["id"]] = []
        automatic = team_rotation_projection(active, save, team["id"], integer=True)
        automatic_total = sum(int(round(automatic.get(player_id, 0.0))) for player_id in roster)
        if automatic_total != 240:
            return {
                "status": "blocked",
                "reason": "There are not enough healthy players to assign all 240 minutes.",
                "total_minutes": automatic_total,
                "remaining_minutes": 240 - automatic_total,
            }
        write_save(save_path, save, restore_point=False)   # minutes are not a move anyone rolls back to
        return {"status": "updated", "total_minutes": automatic_total,
                **_minutes_reply(root, canonical, save_path, active, save, team, payload)}
    promote = bool(payload.get("update_starters"))
    lasting = {player_id for player_id in roster if is_contract_only(player_id)}
    if promote:
        # The five and the plan as they were, with everyone available: a starter who is out keeps his place. The five
        # used to be tonight's, so a fill-in standing in for an injured starter was saved as a starter.
        if ruled_five:
            minutes_before, five_before = ruled_minutes, dict(ruled_five)
        else:
            minutes_before = rotation_plans(active, save, team["id"])[1]
            five_before = full_strength_five(active, save, team["id"], minutes_before, lasting)
    save.setdefault("rotation_overrides", {})[team["id"]] = {
        player_id: cleaned.get(player_id, 0)
        for player_id in roster
    }
    # Tonight's minutes (the plan with the coach's fill-ins for players who are out) must be playable.
    tonight = team_rotation_projection(active, save, team["id"], integer=True)
    tonight_total = sum(int(round(tonight.get(player_id, 0.0))) for player_id in roster)
    if tonight_total != 240:
        return {
            "status": "blocked",
            "reason": "There are not enough healthy players to assign all 240 minutes.",
            "total_minutes": tonight_total,
            "remaining_minutes": 240 - tonight_total,
        }
    recommendations = save.setdefault("rotation_recommendations", {})
    save.setdefault("rotation_locked_player_ids", {})[team["id"]] = locked_ids
    for player_id in roster:
        recommendations.pop(player_id, None)
    if promote:
        plan_after = {player_id: float(cleaned.get(player_id, 0)) for player_id in roster}
        # Only players who can play tonight move into the five; a starter who is out keeps his place.
        # Only players the GM moved this time can change the five (PASS2-1213: the coach's rebalancing of the others
        # used to swap starters). Older pages send no list: every player whose number changed counts.
        moved = payload.get("moved_player_ids")
        moved = {str(pid) for pid in moved} if isinstance(moved, list) else None
        five = starting_five_after_minutes(active, five_before, minutes_before, plan_after,
                                           unavailable_player_ids_for_starting_five(save) | lasting, moved)
        if five != five_before:
            save.setdefault("starting_lineups", {})[team["id"]] = {
                "slots": five, "source": "user", "updated_date": save.get("state", {}).get("current_date"),
            }
    write_save(save_path, save, restore_point=False)   # minutes are not a move anyone rolls back to
    return {"status": "updated", "total_minutes": tonight_total,
            **_minutes_reply(root, canonical, save_path, active, save, team, payload)}


def _minutes_reply(root: Path, canonical: dict[str, Any], save_path: Path, active: dict[str, Any], save: dict[str, Any],
                   team: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    """PASS2-1213: a minutes change answers with only what the Minutes chart needs (save.rotation_slice) when the page
    asks for it ("light"); other callers still get the whole team page."""
    from .save import rotation_slice
    if payload.get("light"):
        return {"rotation": rotation_slice(root, active, save, team["id"]), "seq": payload.get("seq")}
    return {"dashboard": team_dashboard(root, canonical, save_path, team["abbrev"])}


def rotation_plan_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """PASS2-1213: named plans and the next game (rotation_plans). payload "op":
    "create" (without: [ids], name?): a plan that starts as the usual minutes with the coach covering those players;
    "save_next" (name?): the next game's minutes as a plan for its absences ("Save as plan");
    "rename" (plan, name), "update" (plan, minutes), "remove" (plan);
    "pick" (plan: id or "healthy" or ""): the plan for the next game only;
    "next_minutes" (pins: {id: minutes}): the GM's numbers for the next game only ({} clears them).
    "save_next", "pick" and "next_minutes" carry the page's game_id: when the next game is another one by now (it tipped off while
    the GM was editing), nothing is saved and the reply carries the chart's fields for the new next game.
    Replies like the other minutes actions (light: the chart's fields only)."""
    from . import rotation_plans as rp
    from .contract_only import is_contract_only
    from .save import rotation_plans
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    if team.get("id") != save.get("meta", {}).get("user_team_id"):
        return {"status": "blocked", "reason": "Only your own team's rotation can be changed."}
    team_id = team["id"]
    rp.clean_expired(save, team_id)
    roster = [player for player in active.get("players", []) if player.get("team_id") == team_id]
    # Players who left the team (traded, released) are forgotten with this change: out of the Healthy minutes, the
    # plans' minutes and the next game's numbers. A plan naming one as an absence stays, marked, until removed.
    rp.drop_departed(save, team_id, {player["id"] for player in roster})
    op = str(payload.get("op") or "")
    try:
        if op == "create":
            without = [str(pid) for pid in payload.get("without") or []]
            # A contract-only player (signed for his contract, never dressed) is never available to a plan.
            health = {player["id"]: ({"player_id": player["id"], "availability_status": "out"}
                                     if player["id"] in without or is_contract_only(player["id"]) else {"player_id": player["id"]})
                      for player in roster}
            minutes = team_rotation_projection(active, {**save, "rotation_plans": {}}, team_id, integer=True,
                                               _roster=roster, _health_by_player=health)
            plan = rp.create_plan(active, save, team_id, without, minutes, payload.get("name"))
        elif op == "save_next":
            view = rp.pregame(root, active, save, team_id)
            if not view:
                return {"status": "blocked", "reason": "There is no game scheduled."}
            if payload.get("game_id") is not None and str(payload["game_id"]) != str(view["game"]["id"]):
                return {"status": "blocked", "stale_game": True,
                        "reason": "That game has been played. The chart now shows the next one; nothing was saved.",
                        **_minutes_reply(root, canonical, save_path, active, save, team, payload)}
            usual = rotation_plans(active, save, team_id)[1]
            without = [pid for pid in view["out"] if view["out"][pid] != "contract_only" and float(usual.get(pid, 0.0)) > 0]
            if not without:
                return {"status": "blocked", "reason": "Nobody who plays is out for the next game: Healthy already covers it."}
            plan = rp.create_plan(active, save, team_id, without, rp.plan_minutes_from_game(view), payload.get("name"))
            rp.set_next_game(save, team_id, {"game_id": view["game"]["id"], "date": view["game"]["date"]}, pins={}, plan=plan["id"])
        elif op in {"rename", "update", "remove"}:
            minutes = payload.get("minutes") if op == "update" else None
            if minutes is not None and not isinstance(minutes, dict):
                raise AppActionError("A plan's minutes are a player-to-minutes dictionary.")
            plan = rp.update_plan(save, team_id, str(payload.get("plan") or ""), name=payload.get("name") if op == "rename" else None,
                                  minutes=minutes, remove=op == "remove")
        elif op in {"pick", "next_minutes"}:
            game = rp.team_next_game(root, active, save, team_id)
            if not game:
                return {"status": "blocked", "reason": "There is no game scheduled."}
            asked = payload.get("game_id")
            if asked is not None and str(asked) != str(game["game_id"]):
                return {"status": "blocked", "stale_game": True,
                        "reason": "That game has been played. The chart now shows the next one; nothing was saved.",
                        **_minutes_reply(root, canonical, save_path, active, save, team, payload)}
            if op == "pick":
                choice = str(payload.get("plan") or "")
                if choice not in {"", "healthy"} and choice not in {plan["id"] for plan in rp.plans_of(save, team_id)}:
                    raise AppActionError("That plan is gone.")
                rp.set_next_game(save, team_id, game, plan=choice)
            else:
                pins = payload.get("pins") or {}
                ids = {player["id"] for player in roster}
                if not isinstance(pins, dict) or any(str(pid) not in ids or not 0 <= float(value) <= 48 for pid, value in pins.items()):
                    raise AppActionError("Minutes for the next game are your players, 0 to 48 each.")
                if pins:
                    # The numbers must fit the game as it will be played (the plan picked for it included, the GM's
                    # earlier numbers for it replaced by these; the others share the rest, nobody passes his cap):
                    # numbers that do not fit would be dropped by the game (sim.pinned_game_pool).
                    entry = rp.next_game_entry(save, team_id)
                    kept = ({**entry, "pins": {}} if entry and entry.get("plan") and str(entry.get("game_id")) == str(game["game_id"])
                            else None)
                    view = rp.pregame(root, active, {**save, "rotation_plans": {**(save.get("rotation_plans") or {}),
                                      team_id: {**rp.team_store(save, team_id), "next_game": kept}}}, team_id, game)
                    playing = {pid: float(value) for pid, value in (view or {}).get("base", {}).items()}
                    if any(str(pid) not in playing for pid in pins):
                        return {"status": "blocked", "reason": "A player you set is not in the game's rotation (out or not dressed)."}
                    _, over, short = rp.share_minutes(playing, {str(k): float(v) for k, v in pins.items()}, view.get("caps"))
                    if over > 1e-6:
                        return {"status": "blocked", "reason": f"Your numbers add up to {round(over)} more than 240."}
                    if short > 1e-6:
                        return {"status": "blocked", "reason": f"{round(short)} minutes are left that nobody else can take."}
                rp.set_next_game(save, team_id, game, pins=pins)
            plan = None
        else:
            raise AppActionError("Unknown plan change.")
    except ValueError as error:
        return {"status": "blocked", "reason": str(error)}
    write_save(save_path, save, restore_point=False)   # minutes are not a move anyone rolls back to
    # No league rebuild for the reply: the chart's numbers read the plans and the next game's numbers from the save.
    return {"status": "updated", "plan": plan, **_minutes_reply(root, canonical, save_path, active, save, team, payload)}


def _coach_desk_team(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]):
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    if team.get("id") != save.get("meta", {}).get("user_team_id"):
        raise AppActionError("The coach plans your own team only.")
    from .coach_view import read_current
    read_current(active, save, team["id"])   # in memory: the same plan the chart shows
    return save, active, team


def coach_desk_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """The coach's plan screen (coach_desk). Reads only. Always: why his plan differs from an average coach's, and what
    handing him the unlocked minutes would do. With "staff_id": that head coach's plan beside the current one."""
    from . import coach_desk
    from .save import rotation_plans, team_head_coach
    from .staff import staff_candidate_by_id

    save, active, team = _coach_desk_team(canonical, save_path, payload)
    team_id = team["id"]
    roster = {player["id"]: player.get("name") for player in active.get("players", []) if player.get("team_id") == team_id}
    head = team_head_coach(save, team_id)
    staff_id = str(payload.get("staff_id") or "")
    coach = head
    if staff_id and staff_id != str((head or {}).get("id")):
        coach = staff_candidate_by_id(canonical, save, staff_id, slot="head_coach")
    if not coach:
        return {"status": "blocked", "reason": "You have no head coach."}
    current, yours = rotation_plans(active, save, team_id)
    theirs = current if coach is head else coach_desk.plan_for(active, save, team_id, coach)
    # Any other head coach can also be seen without your best player: both coaches plan the same short roster.
    star = None if coach is head else coach_desk.best_player(active, team_id)
    without = bool(star and payload.get("without"))
    if without:
        short = coach_desk.without_player(active, star["id"])
        current = coach_desk.plan_for(short, save, team_id, head) if head else current
        theirs = coach_desk.plan_for(short, save, team_id, coach)
        roster.pop(star["id"], None)
    after, blocked = coach_desk.hand_over_minutes(active, save, team_id)
    override = (save.get("rotation_overrides") or {}).get(team_id) or {}
    locked = set((save.get("rotation_locked_player_ids") or {}).get(team_id, list(override)))
    players = [{"id": pid, "name": name, "current": int(round(current.get(pid, 0))),
                "coach": int(round(theirs.get(pid, 0))), "yours": int(round(yours.get(pid, 0))),
                "handover": after.get(pid), "locked": pid in locked} for pid, name in roster.items()]
    before = "yours" if coach is head else "current"
    return {
        "status": "ok",
        "coach": {"name": coach.get("name"), "current": coach is head},
        "current_name": (head or {}).get("name"),
        "players": players,
        "best_player": star and star.get("name"),
        "without": without,
        "reasons": [] if without else coach_desk.reasons(active, save, team_id, coach, roster,
                                      {row["id"]: row[before] for row in players},
                                      {row["id"]: row["coach"] for row in players},
                                      None if coach is head else head),
        "handover_blocked": blocked,
        "can_undo": coach_desk.can_undo(save, team_id),
    }


def coach_handover_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """"op" "apply": the coach's split for the unlocked, non-zero players. "undo": the minutes as they were."""
    from . import coach_desk

    save, active, team = _coach_desk_team(canonical, save_path, payload)
    op = str(payload.get("op") or "apply")
    reason = coach_desk.undo(save, team["id"]) if op == "undo" else coach_desk.hand_over(active, save, team["id"])
    if reason:
        return {"status": "blocked", "reason": reason}
    write_save(save_path, save, restore_point=False)   # minutes are not a move anyone rolls back to
    return {"status": "updated", "dashboard": team_dashboard(root, canonical, save_path, team["abbrev"])}


def minutes_plan_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any], *,
                        apply: bool) -> dict[str, Any]:
    """Home's win-now / youth slider and its Reset button (minutes_rule.py). Previewing changes nothing."""
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    if team.get("id") != save.get("meta", {}).get("user_team_id"):
        return {"status": "blocked", "reason": "Only the user team's rotation can be edited."}
    mode = str(payload.get("mode") or "")
    if mode not in {"rule", "off", "reset"}:
        raise AppActionError("Choose rule, off or reset.")
    if mode == "rule":
        try:
            clean_youth(payload.get("youth"))
        except (TypeError, ValueError):
            raise AppActionError("The youth setting is a number from 0 to 100.") from None
    pins = payload.get("pins")
    if pins is not None:
        if not isinstance(pins, dict):
            raise AppActionError("Pinned minutes must be a player-to-minutes dictionary.")
        mine = {player["id"] for player in active.get("players", []) if player.get("team_id") == team["id"]}
        if any(str(pid) not in mine or not 0 <= float(value) <= 48 for pid, value in pins.items()):
            raise AppActionError("Pinned minutes must be your players, 0 to 48 each.")
    plan = save if apply else dict(save)   # apply_plan replaces the dictionaries it changes, never edits them
    apply_plan(active, plan, team["id"], mode, payload.get("youth"), pins)
    minutes = team_rotation_projection(active, plan, team["id"], integer=True)
    if sum(minutes.values()) != 240:
        return {"status": "blocked", "reason": "There are not enough healthy players to assign all 240 minutes."}
    if apply:
        recommendations = save.setdefault("rotation_recommendations", {})
        for player_id in minutes:
            recommendations.pop(player_id, None)
        from .rotation_plans import drop_departed
        drop_departed(save, team["id"], {player["id"] for player in active.get("players", []) if player.get("team_id") == team["id"]})
        starting_lineup_slots(active, save, team["id"], persist=True)
        write_save(save_path, save, restore_point=False)   # minutes are not a move anyone rolls back to
        return {"status": "updated", **_minutes_reply(root, canonical, save_path, active, save, team, payload)}
    plan = {**plan, "starting_lineups": dict(plan.get("starting_lineups") or {})}
    five = starting_lineup_slots(active, plan, team["id"], persist=False)
    from .save import rotation_plans
    # "minutes" are tonight's; "plan_minutes" are with everyone available, as the sliders show them (UI notes Dec 11).
    return {"status": "preview", "minutes": {player_id: int(value) for player_id, value in minutes.items()},
            "plan_minutes": {player_id: int(value) for player_id, value in rotation_plans(active, plan, team["id"])[1].items()},
            "starting_five": five}


def _fit_projection(active: dict[str, Any], save: dict[str, Any], team_id: str, without: Iterable[str] = (),
                    adding: Iterable[str] = ()) -> dict[str, Any]:
    """PASS 6: the GM's roster as the game will play it, now or after a move (a trade, a signing): each player's
    minutes with everyone available and the five at full strength, from the game's own rules, on a copy of the league.

    The minutes are the GM's plan (rotation_plans), and after a move the plan the game itself will set on the next
    game day (arrivals_view: an arriving player gets the coach's own minutes for him on the new roster, from the
    minutes freed by whoever left and then a minute at a time from the biggest plans; a player who left is dropped).
    Without a plan of the GM's, the coach's projection for the new roster. The five is the GM's own five less anyone
    who left, an open place filled the way the game fills it (tonight_starting_five over the plan, players out for
    good excluded), or the automatic five. Nothing is saved: the GM's plan and five are unchanged. Returns
    {"minutes": {id: minutes}, "five": [ids in slot order], "source": "plan" | "coach" | "rule"}."""
    from .contract_only import is_contract_only
    from .ratings_model import MODEL_KEY
    from .save import arrivals_view, rotation_plans, tonight_starting_five, SLOT_KEYS
    from .minutes_rule import rule_for, rule_starting_five
    gone, new = {str(i) for i in without}, [str(i) for i in adding]
    view_active = active
    if gone or new:
        moves = {**{pid: None for pid in gone}, **{pid: team_id for pid in new}}
        # A fresh league view (as trade_team_impact_payload builds one): the internal caches index the real rosters.
        view_active = {key: value for key, value in active.items() if key == MODEL_KEY or not str(key).startswith("_")}
        view_active["players"] = [{**p, "team_id": moves[str(p.get("id"))]} if str(p.get("id")) in moves else p
                                  for p in active.get("players", [])]
        share_trait_index(view_active, active)
    if view_active is not active:
        from .coach_view import forecast
        save = forecast(view_active, save, team_id)
    view = arrivals_view(view_active, save, team_id)
    plan = rotation_plans(view_active, view, team_id)[1]
    roster = [p for p in view_active.get("players", []) if p.get("team_id") == team_id]
    roster_ids = {str(p.get("id")) for p in roster}
    own = (save.get("rotation_overrides") or {}).get(team_id)
    source = "rule" if rule_for(save, team_id) else "plan" if isinstance(own, dict) and own else "coach"
    if rule_for(save, team_id):
        slots = dict(rule_starting_five(view_active, {**view, "starting_lineups": dict(view.get("starting_lineups") or {})}, team_id) or {})
    else:
        stored = (save.get("starting_lineups") or {}).get(team_id) or {}
        raw = stored.get("slots") if isinstance(stored, dict) and stored.get("source") != "coach" else {}
        raw = raw if isinstance(raw, dict) else {}
        slots: dict[str, str] = {}
        for slot in SLOT_KEYS:
            pid = raw.get(slot) or raw.get(int(slot))
            if pid in roster_ids and pid not in slots.values():
                slots[slot] = pid
        if len(slots) < 5:
            lasting = {str(p.get("id")) for p in roster if is_contract_only(p)}
            slots = (tonight_starting_five(view_active, team_id, slots, lasting, plan) if slots
                     else auto_starting_five(view_active, view, team_id, projection=plan, unavailable_ids=lasting))
    five = [slots[key] for key in sorted(slots, key=int) if slots[key] in roster_ids]
    minutes = {pid: float(plan.get(pid, 0.0) or 0.0) for pid in roster_ids}
    return {"minutes": minutes, "five": list(dict.fromkeys(five))[:5], "source": source}


def _fit_minutes(active: dict[str, Any], save: dict[str, Any], team_id: str, adding: list[str],
                 without: Iterable[str] = ()) -> dict[str, float]:
    """Minutes for the fit's likely fives: the team's plan (everyone available). An incoming player (a trade or a
    signing) gets the minutes the game will give him on the roster after the move (PASS 6, _fit_projection): never
    none, and never his old team's minutes."""
    from .save import rotation_plans
    minutes = dict(rotation_plans(active, save, team_id)[1])
    if adding:
        after = _fit_projection(active, save, team_id, without, adding)["minutes"]
        for pid in adding:
            minutes[str(pid)] = float(after.get(str(pid), 0.0))
    return minutes


def team_fit_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """FIT-1213: a player's fit with each teammate (pair_fit.team_fit). payload: player_id, and for a trade or a signing
    `without` (players leaving) and `adding` (players joining) to read the roster after the move."""
    from .pair_fit import team_fit
    context = dashboard_read_context(canonical, save_path)
    save, active = context["save"], context["active"]
    user_team = str(save.get("meta", {}).get("user_team_id") or "")
    team_id = user_team
    if payload.get("team"):
        team_id = resolve_team(active, str(payload["team"])).get("id") or user_team
    without = [str(i) for i in payload.get("without") or []]
    adding = [str(i) for i in payload.get("adding") or []]
    player_id = str(payload.get("player_id") or "")
    if not player_id:
        raise AppActionError("Choose a player.")
    out = team_fit(root, active, save, team_id, player_id, minutes=_fit_minutes(active, save, team_id, adding, without),
                   without=without, adding=adding)
    out["editable"] = team_id == user_team and not without and not adding
    if out["editable"]:
        from .pair_fit import mark_holds
        mark_holds(out, unavailable_player_ids_for_starting_five(save))
    return out


def move_fit_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """FIT-1213: the basketball side of a trade or a signing for the GM's team (pair_fit.move_fit): how each incoming
    player fits once the outgoing players have left, and the fit that leaves with the outgoing players. payload:
    `without` (the GM's players leaving), `adding` (players joining)."""
    from .pair_fit import move_fit
    context = dashboard_read_context(canonical, save_path)
    save, active = context["save"], context["active"]
    team_id = str(save.get("meta", {}).get("user_team_id") or "")
    mine = {str(p.get("id")) for p in active.get("players", []) if p.get("team_id") == team_id}
    without = [str(i) for i in payload.get("without") or [] if str(i) in mine]
    adding = [str(i) for i in payload.get("adding") or [] if str(i) not in mine]
    minutes = _fit_minutes(active, save, team_id, adding, without)
    return move_fit(root, active, save, team_id, without=without, adding=adding, minutes=minutes)


_SMALL_CACHE_GUARD = threading.Lock()


def _cache_put(cache: dict[Any, Any], key: Any, value: Any, limit: int) -> None:
    """Store in a small first-in-first-out cache. The server answers requests on several threads, so the oldest entry
    is evicted under a lock (two requests evicting at once raised KeyError: Pass 5 review)."""
    with _SMALL_CACHE_GUARD:
        cache[key] = value
        while len(cache) > limit:
            cache.pop(next(iter(cache)), None)


_LINEUP_FIT_CACHE: dict[str, dict[str, Any]] = {}


def lineup_fit_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """PASS 5: the five on the floor and how the shown players connect (fit_map.read): links between named teammates
    from the game's own rules, the five's few standout notes, each player's role from his own inputs, and every
    one-player substitution from the bench so a preview is instant. Read-only, from the shared read of the save.
    payload: `five` (the five the page shows), `ids` (every player it shows, the five included), `minutes` (each one's
    minutes as shown), and for a trade or a signing `without` (the GM's players leaving) and `adding` (players joining),
    `focus` (only the pairs with these players) and `swaps` (false: no bench previews).

    PASS 6: a move is read as the game will play it (_fit_projection): every player's minutes and the five after the
    move are the plan the game will set (an arriving player gets the coach's minutes for him: never none, never his old
    team's), and `base` defaults to the GM's five now, so the page compares the five now with the five after the move,
    each read on its own (`base_five`; a player the move sends away is read in the five now only). `before`: each of
    the GM's players' role now; `projection`: what the minutes are (the GM's plan, the coach's projection, a rule).

    PASS 6.1: `team` reads another team's roster as its coach plans it (`foreign`: true; no moves, nothing of the
    GM's changes: the managed team stays the GM's). `group`: the players the fit map holds when they are not one five
    (more than five, or fewer); the read adds `group` {ids, pairs}, each pair in its own likely five (fit_map.read).

    `trade` (the Trade Room's court): `without` and `adding` are read for the other team too, on its coach's plan."""
    from . import fit_map as FM
    context = dashboard_read_context(canonical, save_path)
    save, active = context["save"], context["active"]
    trade = bool(payload.get("trade"))
    if trade:   # the same league as the trade's net rating and ranks, whatever page was read before it
        from .trade_forecast import coach_base
        active, save = coach_base(canonical, context)
    user_team = str(save.get("meta", {}).get("user_team_id") or "")
    team_id = user_team
    if payload.get("team"):
        team_id = str(resolve_team(active, str(payload["team"])).get("id") or user_team)
    foreign = team_id != user_team
    players = {str(p.get("id")): p for p in active.get("players", [])}
    mine = [pid for pid, p in players.items() if p.get("team_id") == team_id]
    moves = not foreign or trade
    without = {str(i) for i in payload.get("without") or [] if str(i) in mine} if moves else set()
    adding = [str(i) for i in payload.get("adding") or [] if str(i) in players and str(i) not in mine][:15 if trade else 4] if moves else []
    roster = [pid for pid in mine if pid not in without] + adding
    ids = [str(i) for i in payload.get("ids") or [] if str(i) in roster] or roster
    ids = list(dict.fromkeys(ids))
    asked_minutes: dict[str, float] = {}
    for pid, value in (payload.get("minutes") or {}).items():
        try:
            if str(pid) in ids:
                asked_minutes[str(pid)] = max(0.0, min(48.0, float(value)))
        except (TypeError, ValueError):
            continue
    asked_five = [str(i) for i in payload.get("five") or [] if str(i) in ids]
    focus = [str(i) for i in payload.get("focus") or [] if str(i) in ids] or None
    # `base`: the five every other five is compared with (the GM's own five; for a move, his five now, which may hold
    # players the move sends away).
    asked_base = [str(i) for i in payload.get("base") or [] if str(i) in ids or str(i) in without]
    swaps = bool(payload.get("swaps", True))
    group = [str(i) for i in payload.get("group") or [] if str(i) in ids] if payload.get("group") is not None else None
    key = json.dumps([context.get("revision"), team_id, ids, asked_five, asked_minutes, sorted(without), adding, swaps, focus,
                      asked_base, group, trade], sort_keys=True, default=str)
    hit = _LINEUP_FIT_CACHE.get(key)
    if hit is not None:
        return hit
    move = bool(without or adding)
    now = _fit_projection(active, save, team_id)
    after = _fit_projection(active, save, team_id, without, adding) if move else now
    minutes = dict(asked_minutes) if asked_minutes else {pid: float(after["minutes"].get(pid, 0.0)) for pid in ids}
    for pid in ids:
        minutes.setdefault(pid, 0.0)
    five = asked_five
    if len(set(five)) != 5:
        # The five as the game will set it (the GM's five at full strength, less anyone a move sends away, an open
        # place filled the game's way), then by minutes when the page shows fewer players.
        five = [pid for pid in after["five"] if pid in ids][:5]
        five += [pid for pid in sorted(ids, key=lambda pid: (-minutes.get(pid, 0.0), pid)) if pid not in five][:5 - len(five)]
    base = asked_base if len(set(asked_base)) == 5 else ([pid for pid in now["five"]] if move and len(now["five"]) == 5 else None)
    # Review, Dec 15: a starter who stays but was not in the page's list is read in, never called "leaving".
    stray = [pid for pid in (base or []) if pid not in ids and pid not in without]
    if stray:
        ids = ids + stray
        for pid in stray:
            minutes.setdefault(pid, float(after["minutes"].get(pid, 0.0)))
    leaving = [pid for pid in (base or []) if pid not in ids]
    for pid in leaving:
        minutes[pid] = float(now["minutes"].get(pid, 0.0))
    out = FM.read(root, active, ids, list(dict.fromkeys(five)), minutes, swaps=swaps, focus=focus, base=base, leaving=leaving,
                  group=group)
    out.update({"team_id": team_id, "adding": adding, "without": sorted(without), "foreign": foreign})
    if foreign:
        team = next((t for t in active.get("teams", []) if str(t.get("id")) == team_id), {})
        out["team"] = {"id": team_id, "abbrev": str(team.get("abbrev") or ""), "name": str(team.get("name") or team.get("abbrev") or "")}
    out["before"] = {pid: {"name": players[pid].get("name"), "plan": {"starts": pid in now["five"], "minutes": round(now["minutes"].get(pid, 0.0), 1),
                                                                   "text": FM.plan_text(pid in now["five"], now["minutes"].get(pid, 0.0))}}
                     for pid in mine} if move else {}
    source = after["source"] if move and not asked_minutes else "shown" if asked_minutes else after["source"]
    source = "theirs" if foreign else source
    out["projection"] = {"source": source, "move": move, **PROJECTION_WORDS.get((source, move), PROJECTION_WORDS[("plan", False)])}
    _cache_put(_LINEUP_FIT_CACHE, key, out, 24)
    return out


# What the map's minutes and five are, in the page's words (PASS 6): a label and the hover text behind it.
PROJECTION_WORDS = {
    ("theirs", False): {"label": "Their coach's minutes", "why": "Each player's minutes as their coach plans them, with everyone available."},
    ("plan", False): {"label": "Your minutes plan", "why": "Each player's minutes in your plan, with everyone available."},
    ("shown", False): {"label": "Your minutes as set", "why": "Each player's minutes as the chart shows them, with everyone available."},
    ("coach", False): {"label": "The coach's projection", "why": "You have not set minutes: the coach's own minutes, with everyone available."},
    ("rule", False): {"label": "Your minutes rule", "why": "The minutes your win-now or youth rule gives, with everyone available."},
    ("plan", True): {"label": "Projected after the move",
                     "why": "What the game will play on the next game day: your plan for the players who stay, and for each newcomer "
                            "the coach's own minutes for him on the new roster, taken first from the minutes of the players who "
                            "leave, then a minute at a time from the biggest plans. Your five stays, with an open place filled "
                            "by the coach. Nothing changes until you decide."},
    ("coach", True): {"label": "The coach's projection after the move",
                      "why": "You have not set minutes: the coach's own minutes and five for the roster after the move, with "
                             "everyone available. Nothing changes until you decide."},
    ("rule", True): {"label": "Your minutes rule after the move",
                     "why": "The minutes and five your win-now or youth rule gives the roster after the move. Nothing changes until you decide."},
    ("shown", True): {"label": "Minutes as shown", "why": "Each player's minutes as the page shows them."},
}


def roster_fit_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """OFFER-PROTO-1215: what a player lets the GM's team do and what it would lose (roster_fit.py). Read-only.
    payload: `player_id` for one player's card (his own team's player: what he gives, and the rotation without him; any
    other player: the rotation with him in it); or `without` / `adding` for a trade or a signing (what changes for the
    players who stay); or `scan` for the Minutes chart (each player's effect if he left the rotation or joined it).
    `minutes` (optional, the GM's players only) replaces the plan's minutes, so Minutes reads the chart as it stands."""
    from . import roster_fit as RF
    context = dashboard_read_context(canonical, save_path)
    save, active = context["save"], context["active"]
    team_id = str(save.get("meta", {}).get("user_team_id") or "")
    players = {str(p.get("id")): p for p in active.get("players", [])}
    mine = {pid for pid, p in players.items() if p.get("team_id") == team_id}
    without = [str(i) for i in payload.get("without") or [] if str(i) in mine]
    adding = [str(i) for i in payload.get("adding") or [] if str(i) in players and str(i) not in mine]
    plan = _fit_minutes(active, save, team_id, adding, without)
    for pid, value in (payload.get("minutes") or {}).items():
        try:
            if str(pid) in mine:
                plan[str(pid)] = max(0.0, min(48.0, float(value)))
        except (TypeError, ValueError):
            continue
    before = RF.rotation(root, active, team_id, plan)
    out: dict[str, Any] = {"team_id": team_id}
    if payload.get("scan"):
        rows = {}
        base = RF.pair_options(root, before)
        for member in before:
            changed = dict(plan)
            playing_now = member.minutes > 0
            changed[member.pid] = 0.0 if playing_now else max(1.0, float(players[member.pid].get("minutes_projection") or 0.0))
            c = RF.compare(root, before, RF.rotation(root, active, team_id, changed), base)
            lines = [f"{RF.PF._first(r['name'])} {r['text']}" for r in c["pairs"] if r["status"] in ("lost", "gained", "eased", "new")][:2]
            lines += [j["text"] for j in c["jobs"] if j["status"] in ("lost", "gained")][:1]
            if lines:
                rows[member.pid] = {"when": "out" if playing_now else "in", "lines": lines[:2]}
        out["scan"] = rows
        return out
    player_id = str(payload.get("player_id") or "")
    if player_id:
        player = players.get(player_id)
        if not player:
            raise AppActionError("That player is not in this league.")
        if player_id in mine:
            me = next((m for m in before if m.pid == player_id), None)
            in_rotation = bool(me and me.minutes > 0)
            if in_rotation:
                members = before
                view = RF.compare(root, before, RF.rotation(root, active, team_id, plan, without=[player_id]))
            else:
                # No planned minutes (out hurt, or out of the rotation): what he would do in it.
                lifted = dict(plan, **{player_id: max(1.0, float(player.get("minutes_projection") or 0.0))})
                members = RF.rotation(root, active, team_id, lifted)
                view = RF.compare(root, before, members)
            out.update({"mode": "ours", "in_rotation": in_rotation})
        else:
            members = RF.rotation(root, active, team_id, _fit_minutes(active, save, team_id, [player_id]), adding=[player_id])
            view = RF.compare(root, before, members)
            out.update({"mode": "outside", "in_rotation": False})
        would = not out["in_rotation"]
        out.update({"player_id": player_id, "name": player.get("name"),
                    "standouts": RF.standouts(members, player_id, would)[:3], "gives": RF.gives(root, members, player_id, would)[:4],
                    "gets": RF.gets(root, members, player_id, would)[:2], "jobs": view["jobs"][:3],
                    "teammates": RF.by_teammate(view["pairs"])[:4]})
        if any(row["key"] == "space" for row in out["standouts"]):
            out["shooting"] = RF.shooting_evidence(save, save_path, player)
        if player_id in mine:
            seen = RF.seen_together(save, team_id, player_id, [m.pid for m in RF.playing(members) if m.pid != player_id])
            names_by_id = {m.pid: m.short for m in members}
            seen["pairs"] = [{"player_id": k, "name": names_by_id.get(k, ""), "minutes": v} for k, v in list(seen["pairs"].items())[:3]]
            out["seen"] = seen if seen["pairs"] else None
        else:
            out["seen"] = None
        return out
    after = RF.rotation(root, active, team_id, plan, without=without, adding=adding)
    view = RF.compare(root, before, after)
    out.update({"without": without, "adding": adding, "jobs": view["jobs"][:3], "teammates": RF.by_teammate(view["pairs"])[:5],
                "left": view["left"], "joined": view["joined"]})
    return out


def set_pair_preference_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """FIT-1213: Auto / Together / Stagger for two of the GM's players (soft: the coach keeps the minutes, health, fouls
    and the score first). Returns the selected player's fit again."""
    from .pair_fit import MODES, set_preference, team_fit
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team_id = str(save.get("meta", {}).get("user_team_id") or "")
    a, b = str(payload.get("player_id") or ""), str(payload.get("partner_id") or "")
    mode = str(payload.get("mode") or "auto")
    if mode not in MODES:
        raise AppActionError("Choose Auto, Together or Stagger.")
    mine = {str(p.get("id")) for p in active.get("players", []) if p.get("team_id") == team_id}
    if a not in mine or b not in mine or a == b:
        raise AppActionError("Both players must be on your team.")
    set_preference(save, team_id, a, b, mode, str((save.get("state") or {}).get("current_date") or ""))
    write_save(save_path, save)
    out = team_fit(root, active, save, team_id, a, minutes=_fit_minutes(active, save, team_id, []))
    out["editable"] = True
    out["status"] = "updated"
    return out


USER_REST_MAX_GAMES = 5


def set_player_rest_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Rest one of the GM's players for his team's next N games (1-5), or cancel it (games 0). His minutes target is
    kept; while he sits, the coach places his minutes (absence fill) and he recovers fatigue like any day off."""
    from .health import default_state_dict
    from .save import AWARD_MIN_GAMES, award_games_max
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    team_id = str(save.get("meta", {}).get("user_team_id") or "")
    player_id = str(payload.get("player_id") or "")
    active = canonical_with_save(canonical, save)
    player = next((p for p in active.get("players", []) if p.get("id") == player_id), None)
    if not player or player.get("team_id") != team_id:
        raise AppActionError("Only players on your team can be rested.")
    try:
        games = int(payload.get("games") or 0)
    except (TypeError, ValueError) as error:
        raise AppActionError("Rest length must be a number of games.") from error
    if games < 0 or games > USER_REST_MAX_GAMES:
        raise AppActionError(f"Rest a player for 1 to {USER_REST_MAX_GAMES} games (0 cancels).")
    current = str(save.get("state", {}).get("current_date") or "")
    states = save.setdefault("health_states", [])
    state = next((row for row in states if row.get("player_id") == player_id), None)
    if ((state or {}).get("user_rest") or {}).get("kind") == "holdout":
        # PLAYERS-AS-PEOPLE: he is refusing to play (player_talks); resting or un-resting him changes nothing.
        return {"status": "blocked", "reason": f"{player.get('name')} is refusing to play."}
    if games and state and str(state.get("availability_status") or "active") != "active":
        return {"status": "blocked", "reason": f"{player.get('name')} is injured and already out."}
    if state is None:
        state = default_state_dict(player_id, current or "2026-10-01")
        states.append(state)
    if games:
        state["user_rest"] = {"games_left": games, "games": games, "since": current, "team_id": team_id}
        state.pop("rest_suggestion", None)
    else:
        state.pop("user_rest", None)
    warning = ""
    if games and save.get("state", {}).get("phase") == "regular_season":
        record = (save.get("team_records") or {}).get(team_id, {})
        team_games = int(record.get("wins", 0)) + int(record.get("losses", 0))
        played = int(((save.get("player_season_stats") or {}).get(player_id) or {}).get("games") or 0)
        reach_after = award_games_max(played, team_games, state)
        reach_before = reach_after + games
        if reach_after < AWARD_MIN_GAMES <= reach_before:
            warning = (f"{player.get('name')} can now play at most {reach_after} games this season: below the "
                       f"{AWARD_MIN_GAMES} games needed for season awards.")
        elif reach_after < AWARD_MIN_GAMES:
            warning = f"{player.get('name')} can no longer reach the {AWARD_MIN_GAMES} games needed for season awards."
    write_save(save_path, save, restore_point=False)   # a rest choice is not a move anyone rolls back to
    return {
        "status": "updated",
        "player_id": player_id,
        "games": games,
        "warning": warning,
        "dashboard": team_dashboard(root, canonical, save_path, team_abbrev_for_id(active, team_id)),
    }


def set_rest_override_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Cancel the coach's planned rest for one of the GM's players in the game the coach planned it for
    (payload keep_playing true), or hand the decision back to the coach (false). Only coach rest: an injured player
    or one the GM rested himself is not touched. The note lives on the health state and ends after that game.
    A player the coach has shut down for the season is brought back the same way, for the rest of the season."""
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    team_id = str(save.get("meta", {}).get("user_team_id") or "")
    player_id = str(payload.get("player_id") or "")
    active = canonical_with_save(canonical, save)
    player = next((p for p in active.get("players", []) if p.get("id") == player_id), None)
    if not player or player.get("team_id") != team_id:
        raise AppActionError("Only players on your team can be kept in.")
    state = next((row for row in save.get("health_states", []) if row.get("player_id") == player_id), None)
    keep = bool(payload.get("keep_playing"))
    if keep and (state or {}).get("rest_shutdown"):
        # The coach shut him down for the season (team out of the race): the GM brings him back. From now on the coach
        # only rests him on ordinary nights (health.without_lifted_shutdown); until the season ends.
        for key in ("rest_shutdown", "rest_game_id", "rest_date", "rest_reason"):
            state.pop(key, None)
        state["shutdown_lifted"] = {"team_id": team_id, "date": str(save.get("state", {}).get("current_date") or "")}
    elif keep:
        suggestion = (state or {}).get("rest_suggestion")
        if not suggestion or not suggestion.get("game_id"):
            return {"status": "blocked", "reason": f"The coach has no rest planned for {player.get('name')}."}
        if not suggestion.get("coach_decides"):
            return {"status": "blocked", "reason": "Your coach is only suggesting rest, so nothing needs cancelling."}
        if player_unavailable_for_rotation({k: v for k, v in state.items() if k != "rest_suggestion"}):
            return {"status": "blocked", "reason": f"{player.get('name')} is already out (injured or resting)."}
        state["rest_override"] = {"game_id": str(suggestion["game_id"]), "date": str(suggestion.get("date") or "")}
        suggestion["overridden"] = True
    elif state:
        state.pop("rest_override", None)
        state.pop("shutdown_lifted", None)   # the coach may shut him down again
        (state.get("rest_suggestion") or {}).pop("overridden", None)
    write_save(save_path, save, restore_point=False)   # a rest choice is not a move anyone rolls back to
    return {
        "status": "updated",
        "player_id": player_id,
        "keep_playing": keep,
        "dashboard": team_dashboard(root, canonical, save_path, team_abbrev_for_id(active, team_id)),
    }


def team_abbrev_for_id(canonical: dict[str, Any], team_id: str) -> str:
    return next((team["abbrev"] for team in canonical.get("teams", []) if team.get("id") == team_id), "")


def extension_room_payload(
    canonical: dict[str, Any],
    save_path: Path,
    team_query: str,
    player_id: Any = None,
    _context: dict[str, Any] | None = None,
    _shared: bool = False,
    _lean: bool = False,
) -> dict[str, Any]:
    """Return cap-aware extension choices without creating pending state.

    ``_context`` (contract talks): when given, it receives the loaded save and the league with extension context
    the payload was built from, so a caller can reuse them instead of building them again.
    ``_shared`` (read-only opens: the extension page, the talks window, a quote): the leagues come from the read cache
    for this save revision instead of being built again (PASS1-1213). A caller that changes the save leaves it off.
    ``_lean`` (Home's status list, PASS 5): with ``_shared``, the save is the read cache's own (same file revision, so
    it is not parsed again) and each candidate's outlook analysis is left out (the list shows none of it). Every
    other field is the full payload's."""
    shared = dashboard_read_context(canonical, save_path) if _shared else None
    save = shared["save"] if (_lean and shared is not None) else ensure_league_save_defaults(load_save(save_path), canonical)
    if shared is not None and _snapshot_id(save) and _snapshot_id(save) == _snapshot_id(shared["save"]):
        active = shared["active"]
    else:
        shared = None
        active = canonical_with_save(canonical, save)
    team = resolve_team(active, team_query)
    user_team_id = str(save.get("meta", {}).get("user_team_id") or "")
    if str(team.get("id") or "") != user_team_id:
        raise AppActionError("Contract extensions can only be negotiated for the user-controlled team.")

    current = str(save.get("state", {}).get("current_date") or CANONICAL_START_DATE)
    phase = str(save.get("state", {}).get("phase") or "")
    legal = "extensions" in set(save_legal_actions_for_date(save, current))
    # His outlook on the page is the one every page shows this quarter, when its seasons are the page's (kept_outlooks).
    outlook_start = int(str((save.get("meta") or {}).get("season") or CANONICAL_SEASON)[:4])
    # Extension candidates need only the extension projections, not every free agent's suitors (same candidates, faster).
    extension_active = extension_read_active(shared) if shared is not None else with_extension_context(active)
    report = extension_candidates_report(extension_active, team.get("abbrev"))
    if _context is not None:
        _context.update(save=save, active=extension_active, team=team, date=current)
    players = {str(player.get("id")): player for player in active.get("players", [])}
    requested_id = str(player_id or "")
    # The seed submit_extension_offer_action uses when the app sends none (the app never does).
    room_seed = int(save.get("meta", {}).get("seed") or 1)
    team_rows: dict[str, dict[str, Any]] = {}
    # One shared cache for the league tax-pool projection (payroll facts per team and season).
    tax_context = dict(active, _trade_financial_facts={})

    def team_cap_rows(season: str) -> dict[str, Any]:
        if season not in team_rows:
            team_rows[season] = extension_team_cap_row(tax_context, save, team["id"], season)
        return dict(team_rows[season])

    candidates: list[dict[str, Any]] = []
    for candidate in report.get("candidates", []):
        candidate_id = str(candidate.get("player_id") or candidate.get("id") or "")
        if requested_id and candidate_id != requested_id:
            continue
        player = players.get(candidate_id)
        if not player:
            continue
        start_season = effective_extension_start_season(active, player, current)
        # CONTRACT-TERMS: the CBA's term limit (veteran: five seasons including this one; rookie scale: five new
        # seasons) on top of his retirement plans, and the first-year limit (his max; for a veteran also 140% of the
        # greater of his salary and the average salary).
        cba_years = int(candidate.get("max_new_years") or 0) or 5
        safe_years = extension_safe_year_limit_for_app(player, start_season, min(5, cba_years))
        from .contract_ai import (extension_designated_share, extension_first_year_limit, extension_first_year_rule,
                                  signing_season_for_date)
        current_contract = next((c for c in active.get("contracts", []) if c.get("player_id") == candidate_id), None)
        # STAR-CONTRACTS: the designated maximums (the 30% rookie max, the 35% supermax) when he qualifies.
        signing_season = signing_season_for_date(current)
        designated, _rule = extension_designated_share(save, player, team["id"], start_season,
                                                       str(candidate.get("extension_kind") or "veteran"), signing_season)
        first_year_limit = extension_first_year_limit(current_contract, player, start_season,
                                                      str(candidate.get("extension_kind") or "veteran"),
                                                      designated) / 1_000_000
        # CONTRACT-TERMS: the most the first season may pay for each salary path and length: every season must fit
        # under the hard cap (a rising deal's later seasons are larger), and the first season under the CBA limit.
        from .contract_ai import EXTENSION_MAX_RAISE
        from .contract_terms import SALARY_PATHS, factor_table, multipliers, path_rate
        season_spaces = extension_season_spaces(active, save, team["id"], candidate_id, start_season, max(1, safe_years))
        max_aav_by_path = extension_max_aav_by_path(first_year_limit, season_spaces, safe_years)
        max_aav_by_years = dict(max_aav_by_path["flat"])
        preferred_years = min(max(1, int(candidate.get("projected_years") or 3)), max(1, safe_years))
        current_year = season_start_year_for_app(save_active_contract_season(save))
        cap_rows = extension_cap_projection(active, save, team["id"], season_label_for_app(current_year), 4)
        eligible = bool(candidate.get("eligible")) and not bool(candidate.get("manual_review_required")) and safe_years > 0 and legal
        # CONTRACT-TERMS: each player's own deadline (rookie scale and deals with more than a season left: the day
        # before opening night; a deal in its last season: through the season).
        from .save import extension_contract_start_year, extension_window_closed_for_player, player_extension_deadline
        player_deadline = player_extension_deadline(save, player, extension_contract_start_year(save, current), current_contract)
        closed_text = None
        if eligible and extension_window_closed_for_player(save, active, player, current):
            eligible = False
            closed_text = (f"His extension window closed on {player_deadline}: "
                           + ("he will be a restricted free agent next summer." if candidate.get("extension_kind") == "rookie_scale"
                              else "he can extend again next July, or re-sign when his deal ends."))
            candidate = {**candidate, "eligibility_status": closed_text}
        contract_seasons = list((contract_for_player(active, candidate_id) or {}).get("seasons") or [])
        # Offer-builder facts (additive), all from the rule submit_extension_offer_action applies:
        # his price from you, the market ask it starts from, and the multi-season cap table with the tax rule.
        # STAR-FA-PRICES: his price is the one AI teams pay (contract_ai.extension_price).
        from .contract_ai import extension_price
        priced = extension_price(extension_active, player, current_contract, start_season,
                                 str(candidate.get("extension_kind") or "veteran"), save=save, team_id=team["id"],
                                 signing_season=signing_season)
        # STAR-CONTRACTS: a star's price is the first season of a deal with full raises (``reference`` rising), so the
        # shapes are valued against that; a max deal is his max with raises.
        candidate = {**candidate, "extension_market_millions": priced["market_millions"],
                     "extension_price_millions": priced["price_millions"],
                     "waits_for_free_agency": priced["waits_for_free_agency"],
                     "extension_price_reference": priced["reference"], "extension_max_deal": priced["max_deal"],
                     "extension_max_rule": priced["max_rule"]}
        candidate_terms = extension_offer_terms(candidate, candidate_id, room_seed)
        last_cap_year = max(current_year + 3, season_start_year_for_app(start_season) + max(1, safe_years) - 1)
        cap_table = [
            {
                **team_cap_rows(season_label_for_app(year)),
                "player_salary_millions": round(sum(
                    float(row.get("salary") or 0.0) for row in contract_seasons if str(row.get("season")) == season_label_for_app(year)
                ) / 1_000_000, 2),
            }
            for year in range(current_year, last_cap_year + 1)
        ]
        candidates.append(
            {
                **candidate,
                **candidate_terms,
                "cap_table": cap_table,
                "eligibility_reason": closed_text or extension_eligibility_reason(candidate, legal, safe_years),
                "first_year_limit_millions": round(first_year_limit, 2),
                "first_year_rule": extension_first_year_rule(current_contract, player, start_season,
                                                             str(candidate.get("extension_kind") or "veteran"), designated),
                "max_aav_by_path": max_aav_by_path,
                # What each shape is worth to him against the flat, option-free extension his price was set on.
                "terms_factors": factor_table(EXTENSION_MAX_RAISE, priced["reference"]),
                "max_raise_pct": round(EXTENSION_MAX_RAISE * 100),
                "contract_history_text": contract_history_text(current_contract),
                "extension_deadline": player_deadline,
                "player_id": candidate_id,
                "name": player.get("name") or candidate.get("name"),
                "position": player.get("position") or candidate.get("position"),
                "age": player.get("display_age", player.get("age")),
                "height": player.get("height_display") or player.get("height"),
                "eligible": eligible,
                "start_season": start_season,
                "safe_years": safe_years,
                "preferred_years": preferred_years,
                "max_aav_by_years": max_aav_by_years,
                "cap_projection": cap_rows,
                "current_contract_seasons": contract_seasons,
                "analysis": None if _lean else extension_analysis_payload(
                    active, player, season_label_for_app(current_year), start_season, safe_years,
                    projection=kept_outlooks(active, save, save_path, [player], outlook_start)[player["id"]]
                    if outlook_start == current_year else None),
            }
        )
    candidates.sort(
        key=lambda item: (
            bool(item.get("eligible")),
            float(item.get("projected_aav_millions") or 0.0),
            str(item.get("name") or ""),
        ),
        reverse=True,
    )
    return {
        "status": "open" if legal else "closed",
        "date": current,
        "phase": phase,
        "deadline": extension_deadline_date(int(current[:4]) if current[:4].isdigit() else 2026),
        "team": team,
        "candidate_count": len(candidates),
        "candidates": candidates,
        # The limits submit_extension_offer_action checks (additive).
        "offer_rules": {
            "minimum_aav_millions": EXTENSION_MINIMUM_AAV_MILLIONS,
            "max_years": 5,
            "tax_may_be_exceeded": True,
            "limit": "hard_cap",
            "flat_salary": False,
            "options": True,
            "salary_paths": ["rising", "flat", "declining"],
            "accept_margin_millions": EXTENSION_ACCEPT_MARGIN_MILLIONS,
        },
    }


EXTENSION_MINIMUM_AAV_MILLIONS = 1.8
EXTENSION_ACCEPT_MARGIN_MILLIONS = 0.001  # submit accepts when offer + 0.001 reaches his price


def extension_offer_terms(candidate: dict[str, Any], player_id: str, seed: int) -> dict[str, Any]:
    """His price for an extension with your team: the rule submit_extension_offer_action applies.

    STAR-FA-PRICES: the same price AI teams pay (contract_ai.extension_price): his open-market price next summer
    (``extension_market_millions``, set by extension_room_payload) less the early-signing discount, never above the
    first-year limit. When that limit is clearly below his market value he waits for free agency
    (``waits_for_free_agency``) and submit refuses. Without a guarantee the price rises by the same security premium
    free agents ask (contract_protection.security_penalty). He signs when the offer reaches the price. A candidate
    without the market fields (a thin test row) is priced from his model ask (``projected_aav_millions``) the same
    way. His flexibility with your team (38 + 0.18 x team fit, plus a fixed personal swing of -15..+15 from the seed
    and his id, kept in 8..92) no longer lowers the price; it still feeds his interest in the deal.
    """
    from .contract_ai import EXTENSION_EARLY_DISCOUNT
    from .contract_protection import security_penalty

    ask = float(candidate.get("projected_aav_millions") or 0.0)
    market = float(candidate.get("extension_market_millions") or 0.0) or ask
    price = float(candidate.get("extension_price_millions") or 0.0) or market * (1.0 - EXTENSION_EARLY_DISCOUNT)
    fit = float(candidate.get("team_fit_score") or 50.0)
    flexibility = round(max(8.0, min(92.0, 38.0 + fit * 0.18 + (sum(ord(char) for char in f"{seed}:{player_id}:extension") % 31) - 15)), 1)
    lines: dict[str, float] = {}
    offers: dict[str, float] = {}
    premiums: dict[str, float] = {}
    for key, guaranteed in (("guaranteed", True), ("non_guaranteed", False)):
        security = security_penalty(candidate, guaranteed)
        line = price * (1 + security / 100)
        lines[key] = line
        premiums[key] = security
        offers[key] = max(EXTENSION_MINIMUM_AAV_MILLIONS, smallest_extension_offer_accepted(line))
    return {
        "market_ask_millions": round(market, 2),
        "flexibility": flexibility,
        "ask_share": round(price / market, 4) if market else 1.0,
        "security_premium_pct": premiums,
        "accept_line_millions": lines,
        "accept_offer_millions": offers,
        "extension_price_millions": round(price, 2),
        "waits_for_free_agency": bool(candidate.get("waits_for_free_agency")),
    }


def extension_offer_accepted(aav_millions: float, line: float) -> bool:
    """The comparison submit_extension_offer_action makes (offer rounded to cents first)."""
    return round(float(aav_millions), 2) + EXTENSION_ACCEPT_MARGIN_MILLIONS >= line


def smallest_offer_at_or_above(value: float, step: float = 0.1) -> float:
    """The smallest offer on the builder's $0.1M steps that is not below `value`."""
    import math

    steps = math.ceil(round(float(value) / step, 9))
    offer = round(steps * step, 1)
    # The engine compares the offer with the unrounded threshold, so never return an offer a hair below it.
    return offer if offer >= float(value) else round(offer + step, 1)


def smallest_extension_offer_accepted(line: float, step: float = 0.1) -> float:
    """The smallest offer on the builder's $0.1M steps that submit accepts for this price."""
    offer = smallest_offer_at_or_above(max(0.0, float(line) - EXTENSION_ACCEPT_MARGIN_MILLIONS), step)
    while not extension_offer_accepted(offer, line):
        offer = round(offer + step, 1)
    while offer - step > 0 and extension_offer_accepted(round(offer - step, 1), line):
        offer = round(offer - step, 1)
    return offer


def extension_team_cap_row(active: dict[str, Any], save: dict[str, Any], team_id: str, season: str) -> dict[str, Any]:
    """One season of the team's cap with the luxury-tax rule the game charges (trade_tax): the tax line, the
    bracket size and rates (repeat taxpayers pay more), and the share of the tax payout the team receives if it
    ends the season under the line, projected from today's league payrolls."""
    from . import trade_tax

    cap = team_cap_summary(active, save, team_id, season=season)
    repeater = trade_tax.is_repeat_taxpayer(active, team_id, season)
    line = float(trade_tax._tx().cap_lines_for_season(season)["tax_line"])
    return {
        "season": season,
        "salary_total_millions": cap.get("salary_total_millions"),
        "tax_line_millions": cap.get("tax_line_millions"),
        "hard_cap_millions": cap.get("hard_cap_millions"),
        "tax_space_millions": cap.get("tax_space_millions"),
        "hard_cap_space_millions": cap.get("hard_cap_space_millions"),
        "unresolved_contract_count": cap.get("unresolved_contract_count"),
        "tax_rule": {
            "line_millions": line / 1_000_000,
            "bracket_millions": line * trade_tax.BRACKET_SHARE_OF_TAX_LINE / 1_000_000,
            "rates": list(trade_tax.REPEATER_RATES if repeater else trade_tax.NON_REPEATER_RATES),
            "step_after": trade_tax.RATE_STEP_AFTER,
            "repeater": repeater,
        },
        "payout_share_if_under_millions": round(trade_tax.pool_share_if_under(active, team_id, season) / 1_000_000, 2),
    }


EXTENSION_STATUS_REASONS = {
    "original_contract_shorter_than_three_years": "Only players whose original contract ran three or more seasons can extend.",
    "not_in_extension_window": "He can extend only in the last two seasons of his contract.",
    "no_salary_seasons_remaining": "His contract has no seasons left to extend.",
    "manual_review_required": "His current contract is not fully known, so the game cannot extend it.",
    "not_extension_eligible": "He is not eligible for an extension.",
}


def contract_history_text(contract: dict[str, Any] | None) -> str | None:
    """What the game knows about when his contract was signed (CONTRACT-TERMS contract_history), in plain words."""
    from .contract_history import history_words
    history = (contract or {}).get("contract_history")
    if history:
        return history_words(history)
    if (contract or {}).get("signed_season"):
        return f"Signed in {contract['signed_season']} for {contract.get('original_contract_years') or '?'} seasons."
    return None


def extension_eligibility_reason(candidate: dict[str, Any], legal: bool, safe_years: int) -> str | None:
    """Plain words for why submit_extension_offer_action would block him (None when he can be extended)."""
    if not legal:
        return "Extensions are closed from the June 17 switch to July 6 (the July moratorium); they reopen on July 6."
    if candidate.get("manual_review_required"):
        return EXTENSION_STATUS_REASONS["manual_review_required"]
    if not candidate.get("eligible"):
        return (candidate.get("eligibility_text")
                or EXTENSION_STATUS_REASONS.get(str(candidate.get("eligibility_status") or ""), EXTENSION_STATUS_REASONS["not_extension_eligible"]))
    if safe_years <= 0:
        return "He plans to retire before an extension would start."
    return None


def submit_extension_offer_action(
    root: Path,
    canonical: dict[str, Any],
    save_path: Path,
    payload: dict[str, Any],
) -> dict[str, Any]:
    player_id = str(payload.get("player_id") or "")
    if not player_id:
        raise AppActionError("Choose an extension-eligible player.")
    room = extension_room_payload(canonical, save_path, user_team_abbrev(canonical, save_path), player_id)
    candidate = next((item for item in room.get("candidates", []) if item.get("player_id") == player_id), None)
    if not candidate or not candidate.get("eligible"):
        reason = ((candidate or {}).get("eligibility_reason") or (candidate or {}).get("eligibility_status")
                  or "The player is not currently extension eligible.")
        return {"status": "blocked", "reason": str(reason), "room": room}
    if candidate.get("waits_for_free_agency"):
        from . import contract_talks
        # STAR-FA-PRICES: the extension rules cap his raise clearly below his market value (contract_ai.extension_price).
        return {"status": "blocked", "reason": contract_talks.WAITS_TEXT, "room": room}

    years = int(payload.get("years") or candidate.get("preferred_years") or 1)
    if years < 1 or years > int(candidate.get("safe_years") or 0):
        return {"status": "blocked", "reason": "That term extends beyond the player's safe retirement window.", "room": room}
    aav_millions = round(float(payload.get("aav_millions") or 0.0), 2)
    # CONTRACT-TERMS: the salary path and final-season option, and what that shape is worth to him.
    from .contract_terms import normalize_option, normalize_path, option_problem
    salary_path = normalize_path(payload.get("salary_path"), "flat")
    option = normalize_option(payload.get("option"))
    problem = option_problem(years, option)
    if problem:
        return {"status": "blocked", "reason": problem, "room": room}
    factor = float(((candidate.get("terms_factors") or {}).get(salary_path) or {}).get(option, {}).get(str(years)) or 1.0)
    maximum = float(((candidate.get("max_aav_by_path") or {}).get(salary_path) or candidate.get("max_aav_by_years") or {}).get(str(years)) or 0.0)
    if aav_millions < 1.8 or aav_millions > maximum + 0.001:
        return {
            "status": "blocked",
            "reason": f"The first-year salary must be between $1.8M and ${maximum:.1f}M for {years} year(s) on this salary path.",
            "room": room,
        }

    ctx = extension_offer_context(canonical, save_path, room, candidate, player_id, payload)
    save, team, current = ctx["save"], ctx["team"], ctx["current"]
    ask_millions, acceptance_line = ctx["ask_millions"], ctx["acceptance_line"]
    interest = extension_offer_interest(ctx, aav_millions)
    if not extension_offer_accepted(aav_millions * factor, acceptance_line):
        needed = smallest_extension_offer_accepted(acceptance_line / factor)
        return {
            "status": "rejected",
            "accepted": False,
            "player_id": player_id,
            "player_name": candidate.get("name"),
            "offer": {"aav_millions": aav_millions, "years": years},
            "ask_millions": round(ask_millions, 2),
            "interest": interest,
            "needed_millions": max(EXTENSION_MINIMUM_AAV_MILLIONS, needed),
            "reason": f"He signs this extension with you from ${max(EXTENSION_MINIMUM_AAV_MILLIONS, needed):.1f}M in the first season{'' if ctx['guaranteed'] else ' without a guarantee'}; this offer is ${max(0.0, needed - aav_millions):.1f}M short.",
            "room": room,
        }
    pending = extension_agreement_entry(ctx, candidate, player_id, aav_millions, years, salary_path, option, factor, interest)
    return apply_extension_agreement(root, canonical, save_path, save, pending, current, candidate, player_id,
                                     aav_millions, years, team)


def extension_offer_context(canonical: dict[str, Any], save_path: Path, room: dict[str, Any], candidate: dict[str, Any],
                            player_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    """What an extension agreement is built from: the save, the engine's own negotiation record for him, and the
    shown-price rule's numbers (extension_offer_terms). Shared by submit_extension_offer_action and contract talks."""
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team = room["team"]
    current = str(save.get("state", {}).get("current_date") or CANONICAL_START_DATE)
    seed = int(payload.get("seed") or save.get("meta", {}).get("seed") or 1)
    result = negotiate_extension(active, str(candidate.get("name") or player_id), str(team.get("abbrev")), seed=seed, max_rounds=3, date=current)
    negotiation = dict(result.get("negotiation") or {})
    # STAR-FA-PRICES: his interest is measured against his market value (the price his extension is set from).
    ask_millions = float(candidate.get("extension_market_millions") or candidate.get("projected_aav_millions") or 0.0)
    from .contract_protection import guarantee_choice
    guaranteed = guarantee_choice(payload.get('guaranteed', True))
    # One rule for the price shown in the extension builder and the decision here (extension_offer_terms).
    terms = extension_offer_terms(candidate, player_id, seed)
    price_key = "guaranteed" if guaranteed else "non_guaranteed"
    return {
        "save": save, "team": team, "current": current, "seed": seed, "negotiation": negotiation,
        "ask_millions": ask_millions, "guaranteed": guaranteed,
        "security": float(terms["security_premium_pct"][price_key]),
        "flexibility": float(terms["flexibility"]),
        "acceptance_line": float(terms["accept_line_millions"][price_key]),
    }


def extension_offer_interest(ctx: dict[str, Any], aav_millions: float) -> float:
    interest = round(max(0.0, min(100.0, 50.0 + (aav_millions / max(ctx["ask_millions"], 0.1) - 1.0) * 110.0 + ctx["flexibility"] * 0.12)), 1)
    return max(0.0, interest - ctx["security"])


def extension_agreement_entry(ctx: dict[str, Any], candidate: dict[str, Any], player_id: str, aav_millions: float,
                              years: int, salary_path: str, option: str, factor: float, interest: float) -> dict[str, Any]:
    """The accepted offer, decision and negotiation record an agreed extension is applied from."""
    team, current, seed, guaranteed = ctx["team"], ctx["current"], ctx["seed"], ctx["guaranteed"]
    negotiation = dict(ctx["negotiation"])
    negotiation_id = negotiation.get("id") or stable_id("contract_negotiation", "extension", current, team["id"], player_id, seed, "gui")
    offer = {
        "id": stable_id("contract_offer", negotiation_id, "gui_user", player_id, years, round(aav_millions * 1_000_000)),
        "negotiation_id": negotiation_id,
        "team_id": team["id"],
        "player_id": player_id,
        "offer_type": "extension",
        "guaranteed": guaranteed,
        "round": 1,
        "years": years,
        "start_season": candidate.get("start_season"),
        "annual_salary": aav_millions * 1_000_000,
        "total_value": aav_millions * 1_000_000 * sum(1.0 + (0.08 if salary_path == "rising" else -0.08 if salary_path == "declining" else 0.0) * k
                                                      for k in range(years)),
        "salary_path": salary_path,
        "option": option,
        "max_raise": 0.08,
        "terms_factor": factor,
        "role_promise": "current_team_extension",
        "status": "accepted",
        "notes": "Interactive GUI extension offer.",
    }
    decision = {
        "id": stable_id("signing_decision", negotiation_id, "gui_user_extension"),
        "negotiation_id": negotiation_id,
        "player_id": player_id,
        "team_id": team["id"],
        "accepted": True,
        "decision": "accept",
        "accepted_offer": offer,
        "player_score": interest,
        "team_score": 70.0,
        "reasons": ["interactive_extension_offer_met_player_threshold"],
    }
    negotiation.update(
        {
            "id": negotiation_id,
            "player_name": candidate.get("name"),
            "player_id": player_id,
            "team_id": team["id"],
            "negotiation_type": "extension",
            "date": current,
            "offers": [offer],
            "rounds": 1,
            "status": "agreement",
            "final_decision_id": decision["id"],
            "current_contract_seasons": candidate.get("current_contract_seasons") or [],
        }
    )
    return {"negotiation": negotiation, "decision": decision, "accepted": True}


def apply_extension_agreement(root: Path, canonical: dict[str, Any], save_path: Path, save: dict[str, Any],
                              pending: dict[str, Any], current: str, candidate: dict[str, Any], player_id: str,
                              aav_millions: float, years: int, team: dict[str, Any], *, dashboard: bool = True,
                              write: bool = True) -> dict[str, Any]:
    """Write the agreement into the save and apply it (apply_contract_to_save), as every user extension is.
    ``write=False`` (contract talks, pass 4): the agreement is applied to the save in hand by the same rule
    (apply_contract_to_save_state) and nothing is written: the caller writes the save once, with the talks' own changes."""
    negotiation_id = pending["negotiation"]["id"]
    save.setdefault("pending_contract_negotiations", []).append(pending)
    if write:
        write_save(save_path, save)
        applied = apply_contract_to_save(save_path, negotiation_id, date=current)
    else:
        from .contract_ai import apply_contract_to_save_state
        applied = {**apply_contract_to_save_state(save, negotiation_id, date=current), "save": str(save_path)}
    if applied.get("status") != "applied":
        return {"status": "not_applied", "reason": applied.get("notes") or applied.get("status"), "apply_result": applied}
    return {
        "status": "applied",
        "accepted": True,
        "player_id": player_id,
        "player_name": candidate.get("name"),
        "offer": {"aav_millions": aav_millions, "years": years, "start_season": candidate.get("start_season")},
        "apply_result": applied,
        **({"dashboard": team_dashboard(root, canonical, save_path, str(team.get("abbrev")))} if dashboard else {}),
    }


def contract_talks_context(canonical: dict[str, Any], save_path: Path, player_id: str, *,
                           shared: bool = False) -> dict[str, Any] | None:
    """The extension room row for one of the user's players and the facts contract talks read (CONTRACT-TALKS).
    ``shared``: a read-only open, which may use the read cache's leagues (see extension_room_payload)."""
    from . import contract_talks

    ctx: dict[str, Any] = {}
    room = extension_room_payload(canonical, save_path, user_team_abbrev(canonical, save_path), player_id, _context=ctx, _shared=shared)
    if (ctx.get("save") is not None and contract_talks.behind(ctx["save"], player_id, str(ctx.get("date") or ""))
            and contract_talks_catch_up(canonical, save_path, player_id)):
        ctx = {}
        room = extension_room_payload(canonical, save_path, user_team_abbrev(canonical, save_path), player_id, _context=ctx, _shared=shared)
    candidate = next((item for item in room.get("candidates", []) if item.get("player_id") == player_id), None)
    if not candidate:
        return None
    active, save, team, today = ctx["active"], ctx["save"], ctx["team"], str(ctx["date"])
    player = next((p for p in active.get("players", []) if str(p.get("id")) == player_id), {})
    retire_years = extension_safe_year_limit_for_app(player, str(candidate.get("start_season") or ""), 5) if player else 0
    facts = contract_talks.gather_facts(active, save, candidate, team, today, retire_years=retire_years)
    return {"room": room, "candidate": candidate, "save": save, "team": team, "today": today, "facts": facts}


def extension_stance(save: dict[str, Any], team_id: str, candidate: dict[str, Any], pid: str, today: str) -> dict[str, Any]:
    """Where an extension talk with him would stand today: {status, word, title} (Home's list; Keep's Talk button)."""
    from . import contract_talks

    row: dict[str, Any] = {}
    try:
        record = contract_talks.current_record(save, team_id, pid, today, "extension")
        if record is None and not candidate.get("eligible"):
            row.update(status="not_yet", word="Not yet",
                       title=str(candidate.get("eligibility_reason") or EXTENSION_STATUS_REASONS.get(
                           str(candidate.get("eligibility_status") or ""), "He is not eligible for an extension today.")))
        elif record is None:
            # What talks would open with today, from the same facts new_record reads (gather_facts copies the
            # candidate's wait flag and checks asked-out; the full facts score his fit with every team, which the
            # list does not need: review, Dec 15). Nothing is stored.
            if contract_talks._asked_out(save, pid):
                row.update(status="asked_out", word="Asked out", title=contract_talks.ASKED_OUT_TEXT)
            elif candidate.get("waits_for_free_agency"):
                row.update(status="waits", word="Waits for free agency", title=contract_talks.WAITS_TEXT)
            else:
                closes = candidate.get("extension_deadline") or contract_talks.season_end_date(today)
                row.update(status="willing", word="Will talk",
                           title=f"He will talk about an extension. His window closes {contract_talks.day_label(closes)}." if closes
                           else "He will talk about an extension.")
        else:
            status, hold = record.get("status"), record.get("hold") or {}
            # PASS 6: an offer of his that waits for you stays on Home after the sim's notice has gone.
            standing = (contract_talks.standing_counter(record, int(record["counter_years"]), today)
                        if status == "open" and record.get("counter_years") else None)
            if standing:
                until = str(standing.get("until") or today)[:10]
                row.update(status="offer", word="Offer waits",
                           title=("He made you an offer, good today only. Open his talks to answer." if until <= today
                                  else f"He made you an offer, open through {contract_talks.day_label(until)}. "
                                       "Open his talks to answer."))
            elif status in {"open", "waiting"}:
                row.update(status="talking", word="Talking", title="Waiting for his answer" if status == "waiting" else "Talks are under way")
            elif status == "on-hold" and hold.get("reason") == "stepped_away":
                row.update(status="on_hold", word="You stepped away", title="You can reopen talks any day.")
            elif status == "on-hold" and str(hold.get("until") or "") > today:   # a hold lapses on its date (roster_status)
                row.update(status="on_hold", word=f"On hold to {contract_talks.day_label(hold.get('until'))}",
                           title=f"Talks are on hold. You can talk again on {contract_talks.day_label(hold.get('until'))}.")
            elif status == "signed":
                row.update(status="signed", word="Signed", title="He signed an extension.")
            elif status == "over":
                row.update(status="over", word="Talks over", title=contract_talks.ENDING_WORDS.get(
                    str(record.get("ending") or ""), "He ended talks. He'll look at free agency."))
            elif record.get("waits_for_free_agency"):
                row.update(status="asked_out" if record.get("waits_text") == contract_talks.ASKED_OUT_TEXT else "waits",
                           word="Asked out" if record.get("waits_text") == contract_talks.ASKED_OUT_TEXT else "Waits for free agency",
                           title=str(record.get("waits_text") or contract_talks.WAITS_TEXT))
            else:
                row.update(status="willing", word="Will talk", title="He will talk about an extension.")
    except Exception:     # one player's facts could not be read: say so, never guess
        row.update(status="unknown", word="Unknown", title="His stance could not be read right now. Open his card to see it.")
    return row


def extension_board_action(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    """OFFER-PROTO-1215: Home's "Can be extended" list, before visiting anybody: for each of the user's players with
    an extension window, where talks would stand if he were asked today. Read-only: a talks record not begun is read
    from the facts a new record would open with (asked out, the candidate's wait flag, his window), never stored, so
    looking is not a refusal; stored talks are read as they
    are (a calendar jump's catch-up happens when his talks are opened). No salary, ask or range is sent.
    status: offer (his offer waits for your answer) | willing | waits (waits for free agency) | asked_out | on_hold |
    talking | over | signed | not_yet | unknown."""
    from . import contract_talks

    ctx: dict[str, Any] = {}
    try:
        # The team from the read cache's save (user_team_abbrev would parse the whole save file again).
        abbrev = str((dashboard_read_context(canonical, save_path)["save"].get("meta") or {}).get("user_team_abbrev") or "GSW")
        room = extension_room_payload(canonical, save_path, abbrev, None, _context=ctx, _shared=True, _lean=True)
    except AppActionError as error:
        return {"rows": [], "reason": str(error)}
    if ctx.get("save") is None:
        return {"rows": [], "reason": "The save could not be read."}
    active, save, team, today = ctx["active"], ctx["save"], ctx["team"], str(ctx["date"])
    players = {str(p.get("id")): p for p in active.get("players", [])}
    deadline = room.get("deadline")
    rows = []
    for candidate in room.get("candidates", []):
        pid = str(candidate.get("player_id") or "")
        player = players.get(pid) or {}
        row: dict[str, Any] = {"player_id": pid, "name": candidate.get("name") or player.get("name")}
        row.update(extension_stance(save, str(team.get("id")), candidate, pid, today))
        rows.append(row)
    return {"date": today, "deadline": deadline, "rows": rows}


# Stances in which no extension talk can be had today (a talk you stepped away from can be reopened).
NO_TALK_TODAY = {"not_yet", "waits", "asked_out", "over", "signed", "on_hold"}


def keep_talk_reasons(rows: list[dict[str, Any]], save: dict[str, Any], team_id: str,
                      candidates: list[dict[str, Any]], today: str) -> None:
    """Gives a row ``no_talk`` (why, in words) when its Talk button would lead to no talk today. Your free agents have
    their signing page; with no extension room read at all, nothing is ruled out."""
    by_id = {str(c.get("player_id")): c for c in candidates or []}
    if not by_id:
        return
    for row in rows:
        if row.get("free_agent"):
            continue
        stance = extension_stance(save, team_id, by_id.get(row["player_id"]) or {}, row["player_id"], today)
        if stance.get("status") in NO_TALK_TODAY and stance.get("word") != "You stepped away":
            row["no_talk"] = stance["title"]


# Contract-window answers after which no extension will come: he can only stay by a new deal in the summer.
NEVER_EXTENDS = {"original_contract_shorter_than_three_years", "rookie_option_declined", "no_salary_seasons_remaining",
                 "manual_review_required", "not_extension_eligible"}


def only_stays_by_summer_deal(save: dict[str, Any], team_id: str, candidate: dict[str, Any],
                              contract: dict[str, Any] | None, player: dict[str, Any], today: str) -> bool:
    """True when no extension talk can happen now or before his deal ends (the rules never allow one, or this is his
    last season and its deadline has passed), or when he has made clear he won't extend. False: an extension is open
    today or will be (the contract's window opens later, or another summer comes before the deal ends)."""
    from . import contract_talks
    from .contract_ai import extension_contract_window

    player_id = str(player.get("id"))
    record = contract_talks.current_record(save, team_id, player_id, today, "extension") or {}
    if (record.get("status") == "over" or record.get("waits_for_free_agency") or candidate.get("waits_for_free_agency")
            or contract_talks._asked_out(save, player_id)):
        return True
    if not contract:
        return True
    window = extension_contract_window(contract, player)
    if window["eligibility_status"] in NEVER_EXTENDS:
        return True
    deadline = str(candidate.get("extension_deadline") or "")
    return bool(window["eligible"]) and bool(deadline) and today > deadline and window["years_remaining"] < 2


def summer_ask_millions(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], season: str) -> float:
    """His opening ask as a free agent for a deal starting ``season``, by the free-agency room's own rules
    (play.opening_market: the standing price with the opening margin outside the top 60, else the star and fitted
    asks, which contract_ai.open_market_price_millions mirrors for a season ahead)."""
    from .contract_ai import OPENING_ASK_MARGIN, open_market_price_millions, summer_role_price_millions

    ask = summer_role_price_millions(active, save, player, season, margin=OPENING_ASK_MARGIN)
    return float(ask if ask is not None else open_market_price_millions(active, player, season, save))


def keep_price_ranges(priced: dict[str, Any], candidates: list[dict[str, Any]]):
    """Pass 11: what keeping one of your players should cost, as a range and never the number.
    - He can extend today, or will be able to before his deal ends: the range his talks hold or would open with
      (contract_talks.new_record on the same facts, nothing stored), else the same width and his same place in it
      around the room's extension price (``extension_market_millions``).
    - His only way to stay is a new deal in the summer (``only_stays_by_summer_deal``): the same band around his
      free-agent opening ask (``summer_ask_millions``), for the years a free agent of his age wants, never more than
      the game's year limit for him."""
    from . import contract_talks
    from .play import free_agency_preferred_years

    active, save, team = priced.get("active"), priced.get("save"), priced.get("team")
    today = str(priced.get("date") or "")
    rows = {str(c.get("player_id")): c for c in candidates or []}
    index = {str(p.get("id")): p for p in (active or {}).get("players", [])}

    def of(player_id: str, start_season: str, most: float) -> tuple[float, float, int, bool] | None:
        player = index.get(player_id)
        if not player or not save:
            return None
        candidate = rows.get(player_id) or {}
        team_id = str(team.get("id"))
        contract = next((c for c in active.get("contracts", []) if str(c.get("player_id")) == player_id), None)
        summer = only_stays_by_summer_deal(save, team_id, candidate, contract, player, today)
        longest = max(1, extension_safe_year_limit_for_app(player, start_season, 5))
        market, years = 0.0, min(3, longest)
        if not summer:
            record = contract_talks.current_record(save, team_id, player_id, today, "extension")
            if record is None and candidate.get("eligible"):
                retire = extension_safe_year_limit_for_app(player, str(candidate.get("start_season") or ""), 5)
                facts = contract_talks.gather_facts(active, save, candidate, team, today, retire_years=retire)
                book = save.get(contract_talks.BOOK_KEY) or {}
                attempt = int((book.get("attempts") or {}).get(f"{team_id}|{player_id}|{contract_talks.season_start_year(today)}") or 0) + 1
                record = contract_talks.new_record(facts, today, attempt)
            if record and record.get("ranges"):
                length = str(record.get("preferred_years"))
                length = length if length in record["ranges"] else sorted(record["ranges"])[0]
                low, high = record["ranges"][length]
                return round(low, 1), round(high, 1), int(length), bool(record.get("max_deal")) or low >= most - 0.05
            market = float(candidate.get("extension_market_millions") or 0.0)
        if not market:
            try:
                market = summer_ask_millions(active, save, player, start_season)
            except (KeyError, ValueError, TypeError):
                return None
            years = min(longest, max(1, free_agency_preferred_years(player, market, save)))
        position = contract_talks.range_position((save.get("meta") or {}).get("seed") or 1, player_id, team_id, today)
        low, high = contract_talks.band(market, market, contract_talks.RANGE_WIDTH, position)
        return round(low, 1), round(high, 1), years, market >= most - 0.05

    return of


def payroll_room_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """PASS61-MONEY: what a draft contract for one of the user's players (``player_id`` with ``draft`` {aav, years,
    salary_path, option}, or none; ``kind`` "plan" for the payroll page's planner) leaves for his other players whose
    deals are coming up: each one's limits by route (extension today, Bird rights when his deal ends), the team's
    lines and payroll in that season with the draft in it, the tax his salary would cost and what crossing each apron
    shuts. Read-only (payroll_room.build, from the read cache's league): nothing is written, and nobody's asking price
    or valuation is sent."""
    from . import payroll_room

    context = dashboard_read_context(canonical, save_path)
    save, active = context["save"], context["active"]
    abbrev = str((save.get("meta") or {}).get("user_team_abbrev") or user_team_abbrev(canonical, save_path))
    team = resolve_team(active, abbrev)
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)
    priced: dict[str, Any] = {}   # the save and league the room's own prices were made from
    try:
        room = extension_room_payload(canonical, save_path, abbrev, None, _context=priced, _shared=True, _lean=True)
        candidates = room.get("candidates") or []
    except AppActionError:
        candidates = []
    draft = payload.get("draft") if isinstance(payload.get("draft"), dict) else None
    kind = str(payload.get("kind") or "") or None
    if kind == "keep":   # pass 11: several of your own next deals at once
        from . import cap_ledger, keep_both
        from .save import trait_values_by_player
        indexed = dict(active, _trait_values_by_player=trait_values_by_player(active),
                       _players_by_id={p["id"]: p for p in active.get("players", [])})
        picks = [p for p in payload.get("picks") or [] if isinstance(p, dict)]
        kept = keep_both.build(save, active, team, today, candidates, picks,
                               keep_price_ranges(priced, candidates),
                               lambda pid: player_display_attribute_summary(indexed, pid)["overall"])
        keep_talk_reasons(kept["players"], save, str(team["id"]), candidates, today)
        return kept
    return payroll_room.build(save, active, team, today, candidates, player_id=str(payload.get("player_id") or "") or None,
                              draft=draft, kind=kind if kind in {"extension", "re_signing", "free_agent", "plan"} else None)


def contract_talks_catch_up(canonical: dict[str, Any], save_path: Path, player_id: str) -> bool:
    """CONTRACT-TALKS (UI notes Dec 10: "It's September 16 and there's no answer"): the offseason's calendar jumps
    skip the talks' daily update, so an answer due on the way waited for the next simulated day. Before his talks are
    shown or acted on, the days since their last update are played (his answer dated on its own day) and the save is
    written, under the save's lock. Nothing is written when the talks are up to date."""
    from . import contract_talks

    with save_lock(save_path):
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        today = str((save.get("state") or {}).get("current_date") or "")
        if not contract_talks.catch_up(canonical, save, today, player_id=player_id):
            return False
        write_save(save_path, save)
    invalidate_read_cache(save_path)
    return True


# The old extension rule's price fields: never sent with contract talks (his number there follows another rule).
EXTENSION_PRICE_FIELDS = ("flexibility", "ask_share", "security_premium_pct", "accept_line_millions", "accept_offer_millions")


def contract_talks_panels(room: dict[str, Any], candidate: dict[str, Any]) -> dict[str, Any]:
    """The Contract Extension tab's analysis and cap data for the talks screen (ability projection, comparable
    contracts, succession, the cap table with the tax rule): the extension room's row for him without the old
    price rule's fields."""
    return {"candidate": {key: value for key, value in candidate.items() if key not in EXTENSION_PRICE_FIELDS},
            "offer_rules": room.get("offer_rules"), "deadline": room.get("deadline")}


# ---------------------------------------------------------------------------------------------- talks with free agents
FREE_AGENT_PRICE_FIELDS = ("accept_floor_millions", "accept_floor_offer_millions", "accept_floor_by_years", "offer_rule",
                           "sign_bar_today")


def contract_talks_free_agent_route(canonical: dict[str, Any], save_path: Path, player_id: str) -> str | dict[str, Any] | None:
    """Which talks a player gets (CONTRACT-TALKS 2.14): "re_signing" or "free_agent"; None for the extension path;
    or a blocked answer with ``use_signing_page`` for a free agent who keeps the signing page."""
    from . import contract_talks, contract_talks_fa

    save = ensure_league_save_defaults(load_save(save_path), canonical)
    kind, reason = contract_talks_fa.talks_kind(save, player_id)
    team_id = str((save.get("meta") or {}).get("user_team_id") or "")
    if kind in contract_talks.FREE_AGENT_KINDS:
        return kind
    if kind is None:
        return {"status": "blocked", "use_signing_page": True, "eligibility_reason": reason, "talks": None}
    record = ((save.get(contract_talks.BOOK_KEY) or {}).get("talks") or {}).get(contract_talks.talks_key(team_id, player_id))
    if (record and record.get("kind") in contract_talks.FREE_AGENT_KINDS and record.get("status") == "over"
            and player_id not in set(save.get("free_agent_player_ids") or [])):
        # A finished free-agent talk (he signed elsewhere): shown as it ended.
        facts = contract_talks_fa.stub_facts(record, save)
        today = str((save.get("state") or {}).get("current_date") or "")
        return {"status": "ok", "kind": record.get("kind"), "eligibility_reason": None,
                "talks": contract_talks.public_talks(record, facts, today, save), "panels": None, "payment": None}
    return None


def contract_talks_fa_context(canonical: dict[str, Any], save_path: Path, player_id: str, kind: str) -> dict[str, Any]:
    from . import contract_talks_fa
    from .contract_ai import with_extension_context

    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = with_extension_context(canonical_with_save(canonical, save))
    team = resolve_team(active, str((save.get("meta") or {}).get("user_team_abbrev") or user_team_abbrev(canonical, save_path)))
    player = next((p for p in active.get("players", []) if str(p.get("id")) == player_id), None)
    if player is None:
        raise AppActionError(f"No free agent found with id {player_id!r}.")
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)
    facts = contract_talks_fa.gather_fa_facts(active, save, player, team, today, kind)
    return {"save": save, "active": active, "team": team, "player": player, "today": today, "facts": facts}


def contract_talks_fa_minimum_block(facts: dict[str, Any]) -> str | None:
    if float(facts["ask"]) <= float(facts["min_salary_millions"]) + 1.0:
        return "He asks for about his minimum salary: sign him from his signing page in one click."
    return None


def contract_talks_fa_record(save: dict[str, Any], facts: dict[str, Any], today: str) -> dict[str, Any]:
    from . import contract_talks, contract_talks_fa
    record = contract_talks.current_record(save, facts["team_id"], facts["player_id"], today, facts["kind"])
    if record is None:
        record = contract_talks.preview_record(save, facts, today)
    contract_talks_fa.refresh_market(record, facts, today)
    return record


def contract_talks_fa_room(canonical: dict[str, Any], save_path: Path, player_id: str, kind: str) -> dict[str, Any]:
    """Read-only: the talks screen's data for one of your free agents in June or a free agent on the market."""
    from . import contract_talks

    ctx = contract_talks_fa_context(canonical, save_path, player_id, kind)
    save, facts, today = ctx["save"], ctx["facts"], ctx["today"]
    blocked = contract_talks_fa_minimum_block(facts)
    if blocked and contract_talks.current_record(save, facts["team_id"], player_id, today, kind) is None:
        return {"status": "blocked", "use_signing_page": True, "eligibility_reason": blocked, "talks": None}
    record = contract_talks_fa_record(save, facts, today)
    talks = contract_talks.public_talks(record, facts, today, save)
    return {"status": "ok", "kind": kind, "eligibility_reason": None, "talks": talks,
            "panels": contract_talks_fa_panels(canonical, save_path, ctx),
            "payment": contract_talks_fa_payment(ctx, talks)}


def contract_talks_fa_panels(canonical: dict[str, Any], save_path: Path, ctx: dict[str, Any]) -> dict[str, Any]:
    """The free-agent room's row for him and its cap data, without the exact-price fields (his accept floors, the
    offer rule, today's bar) or any rival's salary or interest score."""
    room = free_agency_room_payload(canonical, save_path, str(ctx["team"].get("abbrev")), 1, prepared_save=ctx["save"],
                                    prepared_active=ctx["active"], only_player_id=str(ctx["player"]["id"]))
    row = next((c for c in room.get("candidates") or [] if str(c.get("id")) == str(ctx["player"]["id"])), None)
    candidate = None
    if row is not None:
        candidate = {k: v for k, v in row.items() if k not in FREE_AGENT_PRICE_FIELDS}
        if candidate.get("highest_offer"):
            candidate["highest_offer"] = {k: v for k, v in candidate["highest_offer"].items() if k not in {"aav_millions", "interest_score"}}
        if candidate.get("legal"):
            candidate["legal"] = {k: v for k, v in candidate["legal"].items() if k != "at_price"}   # priced at his floor
    rules = {k: v for k, v in (room.get("offer_rules") or {}).items()}
    return {"candidate": candidate, "offer_rules": rules, "cap": room.get("cap"), "cap_by_year": room.get("cap_by_year"),
            "cap_ledger": room.get("cap_ledger"), "signing_season": room.get("signing_season"), "phase": room.get("phase")}


def contract_talks_fa_payment(ctx: dict[str, Any], talks: dict[str, Any]) -> dict[str, Any]:
    """What the screen needs to draw the payment choice for the current draft: the legal routes (the same quote the
    old offer builder uses), the legal salary range and the most years he can sign for."""
    from .play import signing_cap_check
    facts = ctx["facts"]
    draft = talks.get("lastOffer") or {}
    years = int(draft.get("years") or (talks.get("range") or {}).get("years") or facts["preferred_years"] or 1)
    years = max(1, min(years, max(1, int(facts["safe_years"] or 1))))
    aav = float(draft.get("aav") or (talks.get("range") or {}).get("high") or facts["ask"] or facts["min_salary_millions"])
    check = signing_cap_check(ctx["active"], ctx["save"], str(ctx["team"].get("abbrev")), aav, bird=facts.get("bird"),
                              player=ctx["player"], years=years, raise_rate=offer_raise_rate({"salary_path": draft.get("salary_path") or "rising"}))
    bird = facts.get("bird")
    return {"draft": {"aav_millions": aav, "years": years},
            "quote": {**quote_view(check), "cap_note": signing_cap_note(ctx["active"], ctx["save"], ctx["team"], ctx["player"], check)},
            "salary": {"min_millions": facts["min_salary_millions"], "max_millions": facts["max_salary_millions"]},
            "max_years": int(facts["safe_years"] or 0),
            "bird_rights": ({"level": bird.get("level"), "max_years": bird.get("max_years"),
                             "raise_pct": round(float(bird.get("raise") or 0.0) * 100)} if bird else None)}


def contract_talks_fa_act(root: Path, canonical: dict[str, Any], save_path: Path, player_id: str, kind: str,
                          payload: dict[str, Any]) -> dict[str, Any]:
    """One move in talks with a free agent. An agreed deal is signed through submit_free_agent_offer's own path
    (cap check, route, payment schedule, Bird rights, option, salary path, guarantee) with ``auto_apply``."""
    from . import contract_talks, contract_talks_fa

    ctx = contract_talks_fa_context(canonical, save_path, player_id, kind)
    save, facts, today = ctx["save"], ctx["facts"], ctx["today"]
    move = str(payload.get("move") or "").strip().lower()
    raw_terms = payload.get("terms") or {}
    route = raw_terms.get("route") if isinstance(raw_terms, dict) else None
    seed = int(payload.get("seed") or 1)

    def public(record: dict[str, Any], status: str = "ok", **extra: Any) -> dict[str, Any]:
        talks = contract_talks.public_talks(record, facts, today, save)
        return {"status": status, "kind": kind, "talks": talks, "payment": contract_talks_fa_payment(ctx, talks), **extra}

    blocked = contract_talks_fa_minimum_block(facts)
    existing = contract_talks.current_record(save, facts["team_id"], player_id, today, kind)
    if blocked and existing is None:
        return {"status": "blocked", "use_signing_page": True, "reason": blocked, "talks": None}
    if existing is not None:
        contract_talks_fa.refresh_market(existing, facts, today)
    try:
        if move in {"leave_on_table", "withdraw"}:
            if kind != "free_agent":
                raise contract_talks.TalksError("Only an offer on the open market can be left on the table.")
            record = existing
            if record is None or record.get("status") not in {"open"} and move == "leave_on_table":
                raise contract_talks.TalksError("Make him an offer first.")
            if move == "withdraw":
                done = contract_talks_fa.withdraw_bid(save, record, today)
            else:
                contract_talks.check_seen(record, payload, today)
                terms = contract_talks.normalize_terms(raw_terms, "rising") if raw_terms else dict((record.get("last_offer") or {}).get("terms") or {})
                if not terms:
                    raise contract_talks.TalksError("Make him an offer first.")
                problem = contract_talks.terms_problem(facts, record, terms)
                if problem:
                    raise contract_talks.TalksError(problem)
                done = contract_talks_fa.place_bid(ctx["active"], save, facts, record, terms, today, route=route, seed=seed)
            if not done["ok"]:
                raise contract_talks.TalksError(done["message"])
            contract_talks.book(save)["talks"][record["key"]] = record
            write_save(save_path, save)
            return public(record)
        result = contract_talks.act(save, facts, move, {"stance": payload.get("stance"), "terms": raw_terms,
                                                         "seen": payload.get("seen"), "expect": payload.get("expect")}, today)
    except (contract_talks.TalksError, ValueError) as exc:
        record = contract_talks_fa_record(save, facts, today)
        return {**public(record, "stale" if isinstance(exc, contract_talks.TalksStale) else "blocked"), "reason": str(exc)}
    record = result["record"]
    if kind == "free_agent":
        contract_talks_fa.refresh_market(record, facts, today)
    write_save(save_path, save)
    sign = result.get("sign")
    if not sign:
        return public(record)
    terms = sign["terms"]
    offer_payload = {"player_id": player_id, "years": terms["years"], "aav_millions": terms["aav"],
                     "salary_path": terms["salary_path"], "option": terms["option"], "guaranteed": terms["guaranteed"],
                     "route": route, "auto_apply": True, "seed": seed}
    factor = 1.0 + contract_talks.promise_worth(facts, terms["promises"])
    signed = submit_free_agent_offer_core(canonical, save_path, offer_payload, talks_agreed=True, promise_factor=factor)
    applied = (signed.get("apply_result") or {}).get("status") == "applied"
    if not applied:
        reason = signed.get("reason") or ((signed.get("negotiation") or {}).get("decision") or {}).get("cap_message") \
            or (signed.get("apply_result") or {}).get("notes") or "The deal could not be completed."
        fresh = ensure_league_save_defaults(load_save(save_path), canonical)
        record = contract_talks.book(fresh)["talks"][record["key"]]
        contract_talks._say(record, today, {"kind": "agent", "text": f"The deal could not be completed: {reason}", "tag": "failed"})
        write_save(save_path, fresh)
        save = fresh
        return {**public(record, "not_applied"), "reason": reason, "cap_check": signed.get("cap_check")}
    signed_save = ensure_league_save_defaults(load_save(save_path), canonical)
    record = contract_talks.complete_signing(signed_save, facts["team_id"], player_id, sign, today)
    write_save(save_path, signed_save)
    save = signed_save
    # No team dashboard in the answer (pass 4): the page refreshes Home right after a signing, and building it here
    # kept the signed page waiting about two seconds longer.
    return {"status": "signed", "kind": kind, "talks": contract_talks.public_talks(record, facts, today, signed_save),
            "apply_result": signed.get("apply_result"), "cap_check": signed.get("cap_check")}


def contract_talks_quote_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Read-only: is a draft offer in talks legal, how it would be paid, what it locks in, and the salary year by year.
    Never says whether he accepts."""
    from . import contract_talks
    from .contract_terms import schedule

    player_id = str(payload.get("player_id") or "")
    routed = contract_talks_free_agent_route(canonical, save_path, player_id)
    terms = contract_talks.normalize_terms(payload.get("terms") or {}, "rising" if isinstance(routed, str) else "flat")
    route = (payload.get("terms") or {}).get("route")
    if isinstance(routed, str):
        ctx = contract_talks_fa_context(canonical, save_path, player_id, routed)
        facts = ctx["facts"]
        record = contract_talks_fa_record(ctx["save"], facts, ctx["today"])
        problem = contract_talks.terms_problem(facts, record, terms)
        from .play import signing_cap_check
        check = signing_cap_check(ctx["active"], ctx["save"], str(ctx["team"].get("abbrev")), terms["aav"],
                                  bird=facts.get("bird"), player=ctx["player"], years=max(1, terms["years"]), route=route,
                                  raise_rate=offer_raise_rate({"salary_path": terms["salary_path"]}))
        view = {**quote_view(check), "cap_note": signing_cap_note(ctx["active"], ctx["save"], ctx["team"], ctx["player"], check)}
        if problem:
            view = {**view, "ok": False, "message": problem}
        return {"status": "ok", "kind": routed, "player_id": player_id, "quote": view}
    if isinstance(routed, dict):
        return {**routed, "quote": None}
    context = contract_talks_context(canonical, save_path, player_id, shared=True)
    if context is None:
        return {"status": "blocked", "reason": "He is not on your team.", "quote": None}
    facts = context["facts"]
    record = (contract_talks.current_record(context["save"], facts["team_id"], player_id, context["today"], "extension")
              or contract_talks.preview_record(context["save"], facts, context["today"]))
    problem = contract_talks.terms_problem(facts, record, terms)
    from .contract_ai import EXTENSION_MAX_RAISE
    start = int(str(facts.get("start_season") or "2027-28")[:4])
    rows = [{"season": f"{start + k}-{str(start + k + 1)[-2:]}", "salary_millions": round(v / 1e6, 3)}
            for k, v in enumerate(schedule(terms["aav"] * 1e6, max(1, terms["years"]), terms["salary_path"], EXTENSION_MAX_RAISE))]
    return {"status": "ok", "kind": "extension", "player_id": player_id,
            "quote": {"ok": problem is None, "message": problem or "", "route": "extension", "label": "Extension",
                      "locks": "An extension adds these seasons to his current contract.", "schedule": rows,
                      "total_millions": round(sum(r["salary_millions"] for r in rows), 2)}}


def contract_comparables_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Read-only (OFFER-PROTO-1215): signed contracts of players like him for the talks' comparables plot, adjusted to
    the cap of the season his new deal starts (``start_season``; the contract season counted today when absent)."""
    from .contract_ai import with_extension_context
    from .extension_analysis import comparable_contracts

    player_id = str(payload.get("player_id") or "")
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = with_extension_context(canonical_with_save(canonical, save))
    player = next((p for p in active.get("players", []) if str(p.get("id")) == player_id), None)
    if player is None:
        return {"status": "blocked", "reason": "No such player.", "comparables": []}
    current = save_active_contract_season(save)
    start = str(payload.get("start_season") or current)
    if not (len(start) == 7 and start[:4].isdigit() and start[4] == "-" and start[5:].isdigit()):
        start = current
    return {"status": "ok", "player_id": player_id, **comparable_contracts(active, player, current, start)}


def contract_promises_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any], *,
                             prepared_save: dict[str, Any] | None = None) -> dict[str, Any]:
    """Read-only: the live promises the team has made to its players, for a mark beside their names.
    {"team", "promises": {player_id: {"no_trade_until": date | None, "minutes": N | None}}}."""
    from .contract_talks import contract_promises_view

    save = prepared_save if prepared_save is not None else ensure_league_save_defaults(load_save(save_path), canonical)
    team = resolve_team(canonical, str(payload.get("team") or save.get("meta", {}).get("user_team_abbrev") or ""))
    from .owner import costly_favourites
    return {"team": team.get("abbrev"), "promises": contract_promises_view(save, str(team.get("id"))),
            "owner_favourites": [{"player_id": f["player_id"], "name": f["name"]}
                                 for f in costly_favourites(save, str(team.get("id")))]}


def player_talk_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Read-only: the conversation with one of your players who has spoken up (PLAYERS-AS-PEOPLE slice 3)."""
    from .player_talks import talk_room

    player_id = str(payload.get("player_id") or "")
    if not player_id:
        raise AppActionError("Choose one of your players.")
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    return talk_room(canonical_with_save(canonical, save), save, player_id)


def player_talk_answer_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Answer a player who has spoken up: a stance or a promise (PLAYERS-AS-PEOPLE slice 3). Writes the save."""
    from .player_talks import answer

    player_id = str(payload.get("player_id") or "")
    key = str(payload.get("answer") or "")
    minutes = payload.get("minutes")
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    try:
        room = answer(canonical_with_save(canonical, save), save, player_id, key,
                      int(float(minutes)) if minutes not in (None, "") else None)
    except ValueError as error:
        raise AppActionError(str(error)) from error
    write_save(save_path, save)
    return room


def contract_talks_room_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """The talks screen's data for one extension-eligible player on the user's team. Read-only, except that days a
    calendar jump skipped are played for his talks first (contract_talks_catch_up)."""
    from . import contract_talks

    player_id = str(payload.get("player_id") or "")
    if not player_id:
        raise AppActionError("Choose one of your players.")
    routed = contract_talks_free_agent_route(canonical, save_path, player_id)
    if routed is not None:
        return contract_talks_fa_room(canonical, save_path, player_id, routed) if isinstance(routed, str) else routed
    context = contract_talks_context(canonical, save_path, player_id, shared=True)
    if context is None:
        return {"status": "blocked", "eligibility_reason": "He is not on your team.", "talks": None}
    save, facts, today = context["save"], context["facts"], context["today"]
    record = contract_talks.current_record(save, facts["team_id"], player_id, today, "extension")
    if record is None:
        if not facts.get("eligible"):
            return {"status": "blocked", "talks": None,
                    "eligibility_reason": facts.get("eligibility_reason") or "He is not eligible for an extension."}
        record = contract_talks.preview_record(save, facts, today)
    return {"status": "ok", "eligibility_reason": None if facts.get("eligible") else facts.get("eligibility_reason"),
            "talks": contract_talks.public_talks(record, facts, today, save),
            "panels": contract_talks_panels(context["room"], context["candidate"])}


def contract_talks_act_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """One move in contract talks: open (stance ask | offer | final | wait), offer, accept_counter, final_offer,
    step_away, reopen. An agreed extension is applied exactly as submit_extension_offer_action applies one."""
    from . import contract_talks

    player_id = str(payload.get("player_id") or "")
    if not player_id:
        raise AppActionError("Choose one of your players.")
    routed = contract_talks_free_agent_route(canonical, save_path, player_id)
    if routed is not None:
        return (contract_talks_fa_act(root, canonical, save_path, player_id, routed, payload) if isinstance(routed, str)
                else {**routed, "reason": routed.get("eligibility_reason")})
    context = contract_talks_context(canonical, save_path, player_id)
    if context is None:
        return {"status": "blocked", "reason": "He is not on your team.", "talks": None}
    save, facts, today = context["save"], context["facts"], context["today"]
    room, candidate, team = context["room"], context["candidate"], context["team"]

    def agreement(terms: dict[str, Any]) -> dict[str, Any]:
        offer_ctx = extension_offer_context(canonical, save_path, room, candidate, player_id, {"guaranteed": terms["guaranteed"]})
        factor = contract_talks.value_factor_for(facts, terms)
        interest = extension_offer_interest(offer_ctx, terms["aav"])
        return extension_agreement_entry(offer_ctx, candidate, player_id, terms["aav"], terms["years"],
                                         terms["salary_path"], terms["option"], factor, interest)

    move = str(payload.get("move") or "")
    try:
        result = contract_talks.act(save, facts, move, {"stance": payload.get("stance"), "terms": payload.get("terms") or {},
                                                         "seen": payload.get("seen"), "expect": payload.get("expect")},
                                    today, agreement=agreement)
    except (contract_talks.TalksError, ValueError) as exc:
        record = contract_talks.current_record(save, facts["team_id"], player_id, today)
        if record is None and facts.get("eligible"):
            record = contract_talks.preview_record(save, facts, today)
        # "stale": the window was drawn before the talks last moved; it draws them as they are now (PASS1-1213).
        return {"status": "stale" if isinstance(exc, contract_talks.TalksStale) else "blocked", "reason": str(exc),
                "talks": contract_talks.public_talks(record, facts, today, save) if record else None}
    sign = result.get("sign")
    if not sign:
        write_save(save_path, save)
        return {"status": "ok", "talks": contract_talks.public_talks(result["record"], facts, today, save)}
    terms = sign["terms"]
    # One save write for the whole signing (pass 4): his talks, the agreement and the signed talks record go into the
    # save in hand and are written once. It was four writes (talks, agreement, contract, signed record), most of a
    # ten-second answer, and four restore points for one move.
    applied = apply_extension_agreement(root, canonical, save_path, save, sign["agreement"], today, candidate, player_id,
                                        terms["aav"], terms["years"], team, dashboard=False, write=False)
    if applied.get("status") != "applied":
        write_save(save_path, save)            # the talks' own changes stay, as when they were written first
        return {"status": "not_applied", "reason": applied.get("reason"), "apply_result": applied.get("apply_result"),
                "talks": contract_talks.public_talks(result["record"], facts, today, save)}
    signed_save = ensure_league_save_defaults(save, canonical)
    record = contract_talks.complete_signing(signed_save, facts["team_id"], player_id, sign, today)
    write_save(save_path, signed_save)
    return {
        "status": "signed",
        "talks": contract_talks.public_talks(record, facts, today, signed_save),
        "apply_result": applied.get("apply_result"),
        "offer": applied.get("offer"),
        # No team dashboard (pass 4): the page refreshes Home right after; it cost the answer about two seconds.
    }


def effective_extension_start_season(active: dict[str, Any], player: dict[str, Any], current: str) -> str:
    base = extension_start_season_from_date_save(current)
    start = season_start_year_for_app(base)
    paid_years = [
        season_start_year_for_app(str(row.get("season")))
        for row in (contract_for_player(active, str(player.get("id"))) or {}).get("seasons", [])
        if row.get("season") and float(row.get("salary") or 0.0) > 0
    ]
    if paid_years:
        start = max(start, max(paid_years) + 1)
    return season_label_for_app(start)


def extension_safe_year_limit_for_app(player: dict[str, Any], start_season: str, max_years: int) -> int:
    start = season_start_year_for_app(start_season)
    retirement_start = projected_retirement_start_year(player, start)
    return max_years if retirement_start is None else max(0, min(max_years, retirement_start - start))


def extension_max_legal_aav_for_app(
    active: dict[str, Any], save: dict[str, Any], team_id: str, player_id: str, start_season: str, years: int
) -> float:
    start = season_start_year_for_app(start_season)
    spaces: list[float] = []
    contract = contract_for_player(active, player_id) or {}
    salary_by_season = {str(row.get("season")): float(row.get("salary") or 0.0) / 1_000_000 for row in contract.get("seasons", [])}
    for offset in range(max(1, years)):
        season = season_label_for_app(start + offset)
        cap = team_cap_summary(active, save, team_id, season=season)
        spaces.append(max(0.0, float(cap.get("hard_cap_space_millions") or 0.0) + salary_by_season.get(season, 0.0)))
    return round(min(spaces) if spaces else 0.0, 2)


def extension_max_aav_by_path(first_year_limit: float, season_spaces: list[float], safe_years: int) -> dict[str, dict[str, float]]:
    """CONTRACT-TERMS: the most an extension's first season may pay (millions) for each salary path and length: the
    first season under the CBA limit, and every season under the room ``extension_season_spaces`` gives (a rising
    deal's later seasons are larger). Shared by the extension page and the payroll room (PASS61-MONEY)."""
    from .contract_ai import EXTENSION_MAX_RAISE
    from .contract_terms import SALARY_PATHS, multipliers, path_rate
    return {
        path: {str(years): round(min([first_year_limit] + [space / mult for space, mult in zip(
            season_spaces[:years], multipliers(years, path_rate(path, EXTENSION_MAX_RAISE)))]), 2)
               for years in range(1, safe_years + 1)}
        for path in SALARY_PATHS
    }


def extension_season_spaces(active: dict[str, Any], save: dict[str, Any], team_id: str, player_id: str,
                            start_season: str, years: int) -> list[float]:
    """Hard-cap room (millions) in each season an extension would cover, counting his current salary there as
    replaced (the rule extension_max_legal_aav_for_app applies to a flat deal)."""
    start = season_start_year_for_app(start_season)
    contract = contract_for_player(active, player_id) or {}
    salary_by_season = {str(row.get("season")): float(row.get("salary") or 0.0) / 1_000_000 for row in contract.get("seasons", [])}
    spaces = []
    for offset in range(max(1, years)):
        season = season_label_for_app(start + offset)
        cap = team_cap_summary(active, save, team_id, season=season)
        spaces.append(max(0.0, float(cap.get("hard_cap_space_millions") or 0.0) + salary_by_season.get(season, 0.0)))
    return spaces


def extension_cap_projection(active: dict[str, Any], save: dict[str, Any], team_id: str, start_season: str, years: int) -> list[dict[str, Any]]:
    start = season_start_year_for_app(start_season)
    return [
        {
            "season": season_label_for_app(start + offset),
            **team_cap_summary(active, save, team_id, season=season_label_for_app(start + offset)),
        }
        for offset in range(years)
    ]


def season_start_year_for_app(season: str) -> int:
    try:
        return int(str(season).split("-")[0])
    except (TypeError, ValueError):
        return 2026


def season_label_for_app(start: int) -> str:
    return f"{start}-{str(start + 1)[-2:]}"


def roster_cutdown_payload(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    """The opening-roster view (FA-REAL slice 4: the 21-to-15 cutdown): every standard player with his guarantee, what
    waiving him costs and when he would clear waivers, the camp deals, and the two-way places."""
    from .contract_protection import waiver_projection
    from .waivers import buyout_quote
    from . import camp, two_way
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    refresh_roster_cutdowns(canonical, save, apply_ai=False)
    active = canonical_with_save(canonical, save)
    team_id = save.get("meta", {}).get("user_team_id")
    team = team_by_id(active, str(team_id))
    pending = next((item for item in save.get("pending_roster_cutdowns", []) if item.get("team_id") == team_id), None)
    protected = recent_rookie_protected_player_ids(save)
    health_by_player = {row.get("player_id"): row for row in save.get("health_states", [])}
    season = two_way.current_season(save)
    today = str(save.get("state", {}).get("current_date") or "")
    before_opening = today < camp.opening_night(save) and str((save.get("state") or {}).get("phase") or "") not in {
        "regular_season", "play_in", "playoffs"}
    open_places = two_way.open_places(save, str(team_id))
    rows = []
    contracts = {c.get("player_id"): c for c in active.get("contracts", [])}
    for player in active.get("players", []):
        if player.get("team_id") != team_id:
            continue
        attrs = player_display_attribute_summary(active, player["id"])
        override = (save.get("contract_overrides") or {}).get(player["id"]) or {}
        camp_deal = bool(override.get("exhibit_10"))
        seasons = override.get("seasons") or (contracts.get(player["id"]) or {}).get("seasons") or []
        waiver = waiver_projection(active, save, player, team_id)
        draft_pick = camp.own_draft_pick(save, player["id"], str(team_id))
        convertible = before_opening and (camp_deal or bool(draft_pick))
        eligibility = two_way.eligibility(save, player, str(team_id), season, 1) if convertible else {"ok": False}
        rows.append(
            {
                "player_id": player["id"],
                "name": player.get("name"),
                "position": player.get("position"),
                "age": player.get("display_age", player.get("age")),
                "height": player.get("height_display") or player.get("height") or height_label(player),
                "headshot_url": player.get("headshot_url"),
                "primary_off_role": player.get("primary_off_role"), "primary_def_role": player.get("primary_def_role"),
                "minutes": round(display_minutes_projection(player), 1),
                "overall": round(float(attrs.get("overall") or 0.0), 1),
                "health": player_health_label(health_by_player.get(player["id"]), save.get("state", {}).get("current_date")),
                "salary_by_year": player_salary_table(active, player["id"]),
                "option_by_year": player_option_table(active, player),
                "deal_starts": player_deal_starts(active, player["id"]),
                "can_waive": True,
                "waiver": waiver,
                "buyout": buyout_quote(active, save, player, team_id),
                "protected_reason": "Recent draftees receive a retention preference in automatic roster cutdowns." if player["id"] in protected else "",
                # FA-REAL slice 4: the contract kind, its guarantee in words, and the two-way route.
                "contract_kind": "camp" if camp_deal else ("rookie" if draft_pick else "standard"),
                "guarantee": camp.guarantee_words(seasons, season, camp_deal=camp_deal),
                "clears_waivers": waiver.get("clearance_date"),
                "two_way_convertible": bool(convertible and eligibility.get("ok") and open_places > 0),
                "two_way_reason": ("" if convertible and eligibility.get("ok") and open_places > 0 else
                                   eligibility.get("reason") or ("All three two-way places are filled." if convertible
                                                                 else "")),
            }
        )
    rows.sort(key=lambda row: (row["can_waive"], float(row["minutes"]), float(row["overall"]), str(row["name"])), reverse=False)
    short = save.get("pending_roster_minimum") or {}
    roster = camp.roster_view(active, save, str(team_id))
    players_by_id = {p["id"]: p for p in active.get("players", [])}
    for row in roster["two_ways"]:
        row["convert"] = two_way.conversion_quote(active, save, row["player_id"])
        who = players_by_id.get(row["player_id"]) or {}
        row.setdefault("primary_off_role", who.get("primary_off_role"))
        row.setdefault("primary_def_role", who.get("primary_def_role"))
        # What every other player's row carries, so the depth chart's boxes (ratings, contract, stats) work for him too.
        totals = (save.get("player_season_stats") or {}).get(row["player_id"]) or {}
        row.update({
            "display_ratings": player_display_attribute_summary(active, row["player_id"]),
            "salary_by_year": {str(item["season"]): item["salary_millions"] for item in row.get("seasons") or []},
            "games": int(totals.get("games") or 0),
            "points_per_game": per_game_stat(totals, "points"),
            "rebounds_per_game": per_game_stat(totals, "rebounds"),
            "assists_per_game": per_game_stat(totals, "assists"),
        })
    status = "required" if pending else ("short" if short.get("blocking") else "clear")
    from .save import ROSTER_MINIMUM, USER_SHORT_ROSTER_GRACE_DAYS
    return {
        "two_way_candidates": two_way_candidates_view(active, save, str(team_id), season, today, open_places),
        "status": status,
        "date": save.get("state", {}).get("current_date"),
        "team": team,
        "pending": pending,
        "current_count": len(rows),
        "target_count": int((pending or {}).get("target_count") or 15),
        "players": rows,
        "roster": roster,
        "short": short or None,
        "phase": (save.get("state") or {}).get("phase"),
        # The Rules note under the chart states the floor too (UI notes Dec 11): the game's own minimum and grace.
        "roster_minimum": ROSTER_MINIMUM,
        "short_roster_grace_days": USER_SHORT_ROSTER_GRACE_DAYS,
    }


def two_way_candidates_view(active: dict[str, Any], save: dict[str, Any], team_id: str, season: str, today: str,
                             open_places: int, limit: int = 6) -> list[dict[str, Any]]:
    """The best free agents the user could sign to an open two-way place right now (taste deck round 2: the user saw
    players he wanted on two-ways but found no way to sign them from the roster screen). Same eligibility the signing
    applies (two_way.eligibility) and the same preference AI teams use (two_way.candidate_score)."""
    from . import two_way
    if open_places <= 0:
        return []
    restricted = two_way.restricted_two_way_ids(save)
    rows = []
    for player in two_way.eligible_free_agents(active, save, season, today):
        if player["id"] in restricted or not two_way.eligibility(save, player, team_id, season, 1, today=today)["ok"]:
            continue
        rows.append((two_way.candidate_score(active, save, player, team_id, season), player))
    rows.sort(key=lambda item: (-item[0], str(item[1].get("name") or "")))
    pay = round(two_way.pay(season) * two_way.season_fraction_left(save, season, today) / 1e6, 3)
    out = []
    for _score, player in rows[:limit]:
        # The overall his card shows (the display scale), with the ratings and season numbers a two-way player's row
        # carries, so the depth chart's boxes work for him too (UI notes Dec 11: his row showed the engine's internal
        # rating, 57 for a 76 player, and skipped the boxes). The choice of who is listed stays two_way.candidate_score.
        display = player_display_attribute_summary(active, player["id"])
        totals = (save.get("player_season_stats") or {}).get(player["id"]) or {}
        out.append({
            "player_id": player["id"], "name": player.get("name"), "position": player.get("position"),
            "age": player.get("display_age", player.get("age")), "headshot_url": player.get("headshot_url"),
            "height": player.get("height_display") or player.get("height") or height_label(player),
            "overall": round(float(display.get("overall") or 0.0), 1), "display_ratings": display, "pay_millions": pay,
            "primary_off_role": player.get("primary_off_role"), "primary_def_role": player.get("primary_def_role"),
            "two_years": bool(two_way.eligibility(save, player, team_id, season, 2, today=today)["ok"]),
            "games": int(totals.get("games") or 0),
            "points_per_game": per_game_stat(totals, "points"),
            "rebounds_per_game": per_game_stat(totals, "rebounds"),
            "assists_per_game": per_game_stat(totals, "assists"),
        })
    return out


# The outlook is a long view (UI notes Dec 11: "it should only really be updated at most every 3 months"). Each player's
# is made once a quarter (July, October, January, April) and kept beside the save, so every page shows the same numbers
# until the next quarter, whatever his minutes do in between; only "Now", his overall today, stays live. The file is a
# cache, never a save (its name does not end in .json): without it the outlooks are made again from the save.
OUTLOOK_STORE_SUFFIX = ".outlook"
_OUTLOOK_STORE_LOCK = threading.Lock()


def outlook_store_path(save_path: Path) -> Path:
    return save_path.with_name(save_path.name.removesuffix(".json") + OUTLOOK_STORE_SUFFIX)


def outlook_quarter(save: dict[str, Any]) -> str:
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)
    return f"{today[:4]}-Q{(int(today[5:7]) - 1) // 3 + 1}"


def kept_outlooks(active: dict[str, Any], save: dict[str, Any], save_path: Path, players: list[dict[str, Any]],
                  start: int) -> dict[str, list[dict[str, Any]]]:
    """Each player's outlook (extension_analysis.ability_projection: this season and OUTLOOK_SEASONS_AHEAD more) as it
    was made this quarter, with this season's row his overall today. Writes only the cache beside the save."""
    from .extension_analysis import OUTLOOK_SEASONS_AHEAD, ability_projection

    meta = save.get("meta") or {}
    stamp = [outlook_quarter(save), start, meta.get("seed"), meta.get("user_team_id"), meta.get("created_at")]
    path = outlook_store_path(save_path)
    with _OUTLOOK_STORE_LOCK:
        try:
            stored = json.loads(path.read_text())
        except (OSError, ValueError):
            stored = None
        if not isinstance(stored, dict) or stored.get("stamp") != stamp or not isinstance(stored.get("players"), dict):
            stored = {"stamp": stamp, "players": {}}
        kept = stored["players"]
        missing = {player["id"]: player for player in players if player["id"] not in kept}
        for player_id, player in missing.items():
            kept[player_id] = ability_projection(active, player, start, start + OUTLOOK_SEASONS_AHEAD)
        if missing:
            temp = path.with_name(path.name + ".tmp")
            try:
                temp.write_text(json.dumps(stored, separators=(",", ":")))
                temp.replace(path)
            except OSError:
                pass
    result = {}
    for player in players:
        rows = [dict(row) for row in kept.get(player["id"]) or []]
        if rows:
            now = player_display_attribute_summary(active, player["id"])["overall"]
            rows[0].update(overall=now, low=now, high=now)
        result[player["id"]] = rows
    return result


def development_projection_view(canonical: dict[str, Any], save_path: Path, team_query: str, years: int = 3) -> dict[str, Any]:
    """Each player's projected overall for the next seasons (Player Development graph, taste deck round 3): the same
    scenario model the extension page shows (extension_analysis.ability_projection), median and range, as made this
    quarter (kept_outlooks). The save is never written."""
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team = resolve_team(active, team_query)
    start = int(str((save.get("meta") or {}).get("season") or CANONICAL_SEASON)[:4])
    chosen = [player for player in active.get("players", []) if player.get("team_id") == team["id"] and not player.get("_inactive_player")]
    seasons = max(1, min(5, years)) + 1
    out = {player_id: rows[:seasons] for player_id, rows in kept_outlooks(active, save, save_path, chosen, start).items()}
    return {"team": team.get("abbrev"), "start_season": start, "projections": out}


def league_outlook_view(canonical: dict[str, Any], save_path: Path, years: int = 3) -> dict[str, Any]:
    """The Welcome's look ahead (this season and the next three): every rostered player's overall now and in each of the next seasons (the same
    middle line as the Player Development graph), plus the user's players' range around it. Read-only."""
    from .development_outlook import expected_display_path
    from .extension_analysis import outlook_minutes
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    start = int(str((save.get("meta") or {}).get("season") or CANONICAL_SEASON)[:4])
    user = str((save.get("meta") or {}).get("user_team_id"))
    month = str((active.get("meta") or {}).get("current_date") or f"{start}-07")[:7]
    paths: dict[str, list[float]] = {}
    team: dict[str, list[dict[str, Any]]] = {}
    mine = [player for player in active.get("players", []) if player.get("team_id") == user and not player.get("_inactive_player")]
    for player_id, rows in kept_outlooks(active, save, save_path, mine, start).items():
        rows = rows[:years + 1]
        if rows:
            team[player_id] = [{key: row[key] for key in ("low", "overall", "high")} for row in rows]
            paths[player_id] = [row["overall"] for row in rows]
    for player in active.get("players", []):
        if not player.get("team_id") or player.get("_inactive_player") or player["team_id"] == user:
            continue
        ahead = expected_display_path(active, {**player, "minutes_projection": outlook_minutes(player)}, years, month)
        if ahead:
            now = player_display_attribute_summary(active, player["id"])["overall"]
            paths[player["id"]] = [now, *ahead]
    return {"seasons": [season_label_for_app(year) for year in range(start, start + years + 1)], "paths": paths, "team": team}


ROSTER_EDGE_ACTIONS = {
    "two_way_sign", "two_way_release", "two_way_convert", "two_way_qualifying_offer", "camp_invite", "camp_to_two_way",
    "submit_roster", "fill_roster_minimum", "sign_and_trade_options", "sign_and_trade_quote", "sign_and_trade_submit",
}


def _edge_team_id(active: dict[str, Any], save: dict[str, Any], payload: dict[str, Any]) -> str:
    query = payload.get("team")
    if query:
        return resolve_team(active, str(query))["id"]
    return str((save.get("meta") or {}).get("user_team_id"))


def roster_edge_action(action: str, root: Path, canonical: dict[str, Any], save_path: Path,
                       payload: dict[str, Any]) -> dict[str, Any]:
    """FA-REAL slice 4 actions. Every rule is the engine's own (two_way, camp, sign_and_trade): the screens show the
    same answer the save applies (rule 4)."""
    from . import camp, sign_and_trade, two_way
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    if action.startswith("sign_and_trade"):
        # A sign-and-trade competes with today's bids, so they must be in (as opening the free-agency room does).
        from .play import free_agency_ai_day_processed, initialize_free_agency_market
        market = save.get("free_agency_state") or {}
        if (str((save.get("state") or {}).get("phase") or "") == "free_agency" and market.get("status") == "active"
                and not free_agency_ai_day_processed(market)):
            seed = int((save.get("meta") or {}).get("seed") or 1)
            initialize_free_agency_market(canonical, save_path, user_team_abbrev(canonical, save_path), seed)
            invalidate_read_cache(save_path)
            save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team_id = _edge_team_id(active, save, payload)
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)
    player_id = str(payload.get("player_id") or "")
    player = next((p for p in active.get("players", []) if p.get("id") == player_id), None)
    team = team_by_id(active, team_id)

    def done(status: str, **extra: Any) -> dict[str, Any]:
        write_save(save_path, save)
        return {"status": status, **extra, "room": roster_cutdown_payload(canonical, save_path)}

    try:
        if action == "two_way_sign":
            if player is None:
                raise ValueError("Unknown player.")
            if player_id not in set(save.get("free_agent_player_ids") or []):
                raise ValueError("He is not a free agent.")
            refused = two_way.refusal(active, save, player, team_id)
            if refused:
                raise ValueError(refused)
            rec = two_way.sign(save, player, team_id, years=int(payload.get("years") or 1), how="signed", when=today,
                               by="user")
            two_way.refresh_ratings(active, save, teams={team_id})
            return done("signed", two_way=rec)
        if action == "two_way_release":
            if two_way.two_way_team(save, player_id) != team_id:
                raise ValueError("He is not on your two-way contract.")
            rec = two_way.release(save, player_id, when=today, by="user", reason="released by his team")
            return done("released", two_way=rec)
        if action == "two_way_convert":
            if two_way.two_way_team(save, player_id) != team_id:
                raise ValueError("He is not on your two-way contract.")
            result = two_way.convert(active, save, player_id, years=payload.get("years"), when=today, by="user",
                                     reason="")
            return done("converted", result=result)
        if action == "two_way_qualifying_offer":
            row = two_way.user_qualifying_offer(save, active, player_id, bool(payload.get("tender", True)), today)
            write_save(save_path, save)
            return {"status": row["status"], "qualifying_offer": row,
                    "checklist": offseason_checklist_payload(canonical, ensure_league_save_defaults(load_save(save_path), canonical),
                                                             str(team.get("abbrev")))}
        if action == "camp_invite":
            if player is None:
                raise ValueError("Unknown player.")
            row = camp.invite(active, save, player, team_id, when=today, by="user")
            return done("signed", camp_deal=row)
        if action == "camp_to_two_way":
            rec = camp.convert_to_two_way(active, save, player_id, when=today, by="user")
            return done("converted", two_way=rec)
        if action == "submit_roster":
            view = camp.roster_view(active, save, team_id)
            if not view["legal"] or save.get("pending_roster_cutdowns"):
                raise ValueError(f"Your roster has {view['standard_count']} standard players; cut to "
                                 f"{view['standard_limit']} first.")
            row = camp.submit_roster(save, team_id, today, active=active)
            return done("submitted", submitted=row)
        if action == "fill_roster_minimum":
            from .save import fill_user_roster_minimum, update_user_roster_minimum
            signed = fill_user_roster_minimum(canonical, save, int(payload.get("seed") or (save.get("meta") or {}).get("seed") or 1))
            fresh = canonical_with_save(canonical, save)
            update_user_roster_minimum(save, sum(1 for p in fresh.get("players", []) if p.get("team_id") == team_id), today)
            return done("filled", signed=signed)
        if action in {"sign_and_trade_options", "sign_and_trade_quote", "sign_and_trade_submit"}:
            if player is None:
                raise ValueError("Unknown player.")
            active = with_transaction_context(active)
            if action == "sign_and_trade_options":
                return {"status": "ok", "options": sign_and_trade.user_options(active, save, player, team_id)}
            rights = next((r.get("team_id") for r in save.get("re_signing_rights", []) or []
                           if r.get("player_id") == player_id), None)
            sender = str(payload.get("sender") or rights or "")
            receiver = str(payload.get("receiver") or team_id)
            if team_id not in {sender, receiver}:
                raise ValueError("Your team must be one side of the sign-and-trade.")
            terms = sign_and_trade.quote(active, save, player, sender, receiver,
                                         float(payload.get("salary_millions") or 0.0) * 1_000_000,
                                         int(payload.get("years") or sign_and_trade.MIN_YEARS),
                                         outgoing_ids=list(payload.get("outgoing_ids") or []),
                                         pick_ids=list(payload.get("pick_ids") or []), when=today)
            view = {key: terms[key] for key in ("ok", "problems", "notes", "season", "years", "salary", "schedule",
                                                "outgoing_salary", "incoming_salary", "back_salary", "matching_limit",
                                                "via_room", "receiver_apron_after", "first_apron", "outgoing_ids",
                                                "pick_ids", "maximum", "minimum", "sender", "receiver")}
            view["base_year"] = terms.get("base_year")
            view["assets"] = sign_and_trade.asset_names(active, terms)
            standing = lambda: sign_and_trade.tries(save, player_id, receiver, terms["player_name"])
            if action == "sign_and_trade_quote":
                # A check is private: exact on the rules and the money, the assistant GM's guess on who would agree.
                from .cap_consequences import for_sign_and_trade
                view["cap_note"] = cap_note_or_none(lambda: for_sign_and_trade(active, save, team_id, terms))
                return {"status": "quote", "terms": view, "tries": standing(),
                        "read": sign_and_trade.private_read(active, save, terms, team_id) if terms["ok"] else None}
            if not terms["ok"]:
                return {"status": "declined", "terms": view, "tries": standing(),
                        "answer": {"ok": False, "who": "rules", "reason": "; ".join(terms["problems"])}}
            terms, answer = sign_and_trade.propose(active, save, player, terms, team_id, today)
            if not answer["ok"]:
                if answer["who"] == "player":
                    write_save(save_path, save)   # his no counts, also after a reload
                return {"status": "declined", "terms": view, "answer": answer, "tries": standing()}
            view.update(salary=terms["salary"], schedule=terms["schedule"])
            terms["cash"] = not (terms["pick_ids"] or terms["outgoing_ids"])
            record = sign_and_trade.execute(active, save, terms, when=today, by="user",
                                            reasons={team_id: "your proposal"})
            return done("executed", sign_and_trade=record, terms=view)
    except ValueError as error:
        return {"status": "blocked", "reason": str(error)}
    raise AppActionError(f"Unknown roster action {action!r}")


def waive_player_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any], *, buyout: bool = False) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team_id = save.get("meta", {}).get("user_team_id")
    team = team_by_id(active, str(team_id))
    player_id = str(payload.get("player_id") or "")
    player = next((row for row in active.get("players", []) if row.get("id") == player_id), None)
    if not player or player.get("team_id") != team_id:
        raise AppActionError("That player is not on the user-controlled roster.")
    date_value = save.get("state", {}).get("current_date") or CANONICAL_START_DATE
    from .waivers import request_waiver
    obligation = request_waiver(active, save, player, team_id, date_value, buyout=buyout)
    save.setdefault("rotation_recommendations", {}).pop(player_id, None)
    save.setdefault("rotation_snapshots", {}).pop(team_id, None)
    save.setdefault("starting_lineups", {}).pop(team_id, None)
    add_news(save, "roster_cut", f"{team.get('abbrev')} waived {player.get('name')} to reach the roster limit.", date_value=date_value)
    save.setdefault("transaction_logs", []).append(
        {
            "id": stable_id("transaction_log", "roster_cut", date_value, team_id, player_id),
            "date": date_value,
            "transaction_type": "buyout" if buyout else "roster_cut",
            "proposal_id": stable_id("roster_cut", date_value, team_id, player_id),
            "status": "applied_to_save_ledger",
            "teams": [team_id],
            "assets": {"player_id": player_id, "name": player.get("name"), "waived_by_team_id": team_id},
            "evaluations": [],
            "source_ids": ["src_contract_market_config_v1"],
            "notes": "GUI roster cut applied through the shared application-action boundary.",
        }
    )
    waiting = _waiting_offers(save)
    prune_trade_offers_touching_assets(save, {f"player:{player_id}"})
    closed = _close_overtaken_offers(canonical, save, waiting)
    refresh_roster_cutdowns(canonical, save)
    write_save(save_path, save)
    return {
        "status": "waived",
        "waiver": obligation,
        "player_id": player_id,
        "player_name": player.get("name"),
        "closed_offers": closed,   # trade talks the release ended, one line each, for the page to say (pass 1 review)
        "room": roster_cutdown_payload(canonical, save_path),
        "home": home_payload(root, canonical, save_path),
    }


def waiver_room_payload(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    from .waivers import claim_plan, priority, buyout_quote
    saved = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, saved)
    tid = saved['meta']['user_team_id']
    roster = [{'id': p['id'], 'name': p['name'], 'buyout': buyout_quote(active, saved, p, tid)}
              for p in active['players'] if p.get('team_id') == tid]
    rows = []
    for entry in saved.get('waiver_wire', []):
        if entry['status'] != 'pending':
            continue
        options = []
        for cut in [None] + [p['id'] for p in roster]:
            plan = claim_plan(active, saved, entry, tid, cut_id=cut)
            if plan['ok']:
                options.append({'cut_player_id': cut, 'cut_cost_millions': plan['cut_cost_millions']})
        rows.append({'id': entry['id'], 'player_name': entry['player_name'], 'clearance_date': entry['clearance_date'],
                     'contract': entry['contract'].get('seasons', []), 'options': options,
                     'claimed': any(c['team_id'] == tid for c in entry['claims'])})
    return {'players': rows, 'roster': roster, 'priority': priority(active, saved, saved['state']['current_date'])}


def free_agent_offer_floors(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any],
                            team: dict[str, Any], safe_years: int) -> dict[str, Any]:
    """The salary your offer must reach today for this free agent to sign it, for each length and guarantee.

    The rule `play.manual_save_pool_signing` applies (TRADE-VOLUME; a test keeps them equal): the same rule as the AI
    teams' bids. His interest in your offer (salary against his market ask, years, your team's context) must reach his
    bar today and beat the best rival bid. None: no salary wins him from you today.
    """
    from .play import user_offer_contexts, user_offer_floor, user_offer_market_terms

    terms = user_offer_market_terms(active, save, player, team)
    contexts = user_offer_contexts(active, save, player, team)
    by_years: dict[str, dict[str, float | None]] = {"guaranteed": {}, "non_guaranteed": {}}
    for years in range(1, 6):
        context = contexts[years]
        for key, guaranteed in (("guaranteed", True), ("non_guaranteed", False)):
            by_years[key][str(years)] = user_offer_floor(player, years, guaranteed, terms, context)
    default_years = str(max(1, min(4, safe_years or 1)))
    best = terms.get("best_rival")
    return {
        "by_years": by_years,
        "default": {key: by_years[key][default_years] for key in by_years},
        "rule": {"mode": terms["mode"], "bar": terms["bar"], "ask_millions": terms["ask_millions"],
                 "preferred_years": terms["preferred_years"],
                 "best_rival": ({**best, "team_abbrev": team_id_to_abbrev(best["team_id"])} if best else None)},
    }


def free_agency_room_payload(
    canonical: dict[str, Any],
    save_path: Path,
    team_query: str,
    seed: int = 1,
    *,
    prepared_save: dict[str, Any] | None = None,
    prepared_active: dict[str, Any] | None = None,
    only_player_id: str | None = None,
) -> dict[str, Any]:
    """``only_player_id`` (contract talks): the room with that one free agent's row only (the same row)."""
    save = prepared_save if prepared_save is not None else ensure_league_save_defaults(load_save(save_path), canonical)
    phase = str((save.get("state") or {}).get("phase") or "")
    active = prepared_active if prepared_active is not None else canonical_with_save(canonical, save)
    team = resolve_team(active, team_query)
    # PASS 7.1: the 2026 research (likely suitors, the old figure) only in the summer it was written for.
    from .contract_ai import free_agent_research_applies
    from .play import contract_start_season_for_signing as _research_season
    report_by_id = {
        str(item.get("player_id") or item.get("id")): {
            **item,
            "projected_aav_millions": round(float(item.get("projected_aav") or 0.0) / 1_000_000, 2),
        }
        for item in (canonical.get("free_agent_candidates", []) if free_agent_research_applies(_research_season(save)) else [])
        if item.get("player_id") or item.get("id")
    }
    stats = save.get("player_season_stats", {})
    players_by_id = {player["id"]: player for player in active.get("players", [])}
    teams_by_id = {team["id"]: team for team in active.get("teams", [])}
    valuations_by_id = {
        str(item.get("player_id")): item
        for item in active.get("player_asset_valuations", [])
        if item.get("player_id")
    }
    active_offers = [offer for offer in save.get("free_agent_offers", []) if offer.get("status") == "active"]
    state = save.get("free_agency_state") or {}
    ask_changes = state.get("player_ask_changes_millions") or {}
    offers_by_player: dict[str, list[dict[str, Any]]] = {}
    for offer in active_offers:
        offers_by_player.setdefault(str(offer.get("player_id") or ""), []).append(offer)
    pool_ids = list(save.get("free_agent_player_ids") or report_by_id.keys())
    from .waivers import pending_ids
    pool_ids = [pid for pid in pool_ids if pid not in pending_ids(save)]
    if only_player_id is not None:
        pool_ids = [pid for pid in pool_ids if pid == only_player_id]
    team_rotation = [
        player
        for player in active.get("players", [])
        if player.get("team_id") == team["id"] and display_minutes_projection(player) > 0
    ]
    team_position_counts: dict[str, int] = {}
    for roster_player in team_rotation:
        position = compact_position(roster_player.get("position"))
        team_position_counts[position] = team_position_counts.get(position, 0) + 1
    likely_team_ids_by_player = {
        player_id: {str(team_id) for team_id in market.get("likely_suitors", [])}
        for player_id, market in report_by_id.items()
    }
    from .play import contract_start_season_for_signing, extension_safe_year_limit, free_agency_accept_threshold
    from .release_planning import reacquisition_blocked
    signing_season = contract_start_season_for_signing(save)
    market_day = int(state.get("day") or 1)
    current_date = str((save.get("state") or {}).get("current_date") or "")
    health_by_player = {row.get("player_id"): row for row in save.get("health_states", [])}
    from . import cap_ledger
    ledger_payroll = cap_ledger.team_payroll(active, save, team["id"], signing_season, include_reservations=True)
    candidates = []
    for player_id in pool_ids:
        player = players_by_id.get(player_id)
        if not player:
            continue
        market = report_by_id.get(player_id) or {}
        attrs = player_display_attribute_summary(active, player_id)
        totals = stats.get(player_id, {})
        games = int(totals.get("games") or 0)
        divisor = max(1, games)
        # (the market ask comes from the engine rule below: floors["rule"]["ask_millions"])
        offers = offers_by_player.get(str(player_id), [])
        best_offer = max(
            offers,
            key=lambda item: (float(item.get("interest_score") or 0.0), float(item.get("aav_millions") or 0.0)),
            default=None,
        )
        ratings = dict(attrs)
        # Spacing is the engine's own value (player_attribute_summary), not a separate composite (rule 4).
        ratings["spacing"] = round(float(attrs.get("spacing") or attrs.get("range") or attrs.get("shooting") or 50.0), 1)
        valuation = valuations_by_id.get(str(player_id)) or fallback_asset_valuation(player)
        position = compact_position(player.get("position"))
        overall = float(ratings.get("overall") or 50.0)
        position_depth = team_position_counts.get(position, 0)
        projected_fit = 50.0 + (overall - 60.0) * 0.55 + max(-6.0, min(8.0, (2 - position_depth) * 3.0))
        if team["id"] in likely_team_ids_by_player.get(str(player_id), set()):
            projected_fit += 6.0
        projected_fit = round(max(1.0, min(99.0, projected_fit)), 1)
        best_team = teams_by_id.get((best_offer or {}).get("team_id"), {})
        safe_years = extension_safe_year_limit(player, signing_season, 5)
        floors = free_agent_offer_floors(active, save, player, team, safe_years)
        candidates.append(
            {
                "id": player_id,
                "player_id": player_id,
                "name": player.get("name"),
                "position": position,
                "age": player.get("display_age", player.get("age")),
                "height": height_label(player),
                "mpg": display_minutes_projection(player),
                "games": games,
                "previous_mpg": round(float(totals.get("minutes") or 0.0) / divisor, 1) if totals else 0.0,
                "ppg": round(float(totals.get("points") or 0.0) / divisor, 1) if totals else 0.0,
                "rpg": round(float(totals.get("rebounds") or 0.0) / divisor, 1) if totals else 0.0,
                "apg": round(float(totals.get("assists") or 0.0) / divisor, 1) if totals else 0.0,
                "spg": round(float(totals.get("steals") or 0.0) / divisor, 1) if totals else 0.0,
                "bpg": round(float(totals.get("blocks") or 0.0) / divisor, 1) if totals else 0.0,
                "topg": round(float(totals.get("turnovers") or 0.0) / divisor, 1) if totals else 0.0,
                "fta_per_game": round(float(totals.get("fta") or 0.0) / divisor, 1) if totals else 0.0,
                "ft_pct": round(float(totals.get("ftm") or 0.0) / max(1.0, float(totals.get("fta") or 0.0)) * 100.0, 1) if totals else 0.0,
                "health_risk": round(float(valuation.get("health_risk") or 0.0), 1),
                "injury_body": injury_body_compact(active, player),
                "upside_remaining": round(max(0.0, min(5.0, float(valuation.get("development_upside") or 0.0) / 22.0 * 5.0)), 1),
                "trade_value": round(market_trade_target_value(player, valuation), 1),
                "ask_millions": floors["rule"]["ask_millions"],   # the ask rival bids and your offer are judged against
                "ask_change_millions": round(float(ask_changes.get(player_id) or 0.0), 1),
                "team_fit_score": projected_fit,
                "ratings": ratings,
                "snapshot": top_trait_snapshot(ratings),
                "offer_count": len(offers),
                "highest_offer": {
                    "team_id": (best_offer or {}).get("team_id"),
                    "team_abbrev": best_team.get("abbrev") or (team_id_to_abbrev((best_offer or {}).get("team_id")) if best_offer else None),
                    "aav_millions": float((best_offer or {}).get("aav_millions") or 0.0),
                    "years": int((best_offer or {}).get("years") or 0),
                    "interest_score": float((best_offer or {}).get("interest_score") or 0.0),
                    "source": (best_offer or {}).get("source"),
                } if best_offer else None,
                # Offer-builder facts, all from the engine's own signing rules (additive fields):
                "headshot_url": player.get("headshot_url"),
                "health": player_health_label(health_by_player.get(player_id), current_date),
                # What your offer must reach today for him to sign (the rule manual_save_pool_signing applies, the same
                # as the AI bids': today's bar and the best rival bid). The two top fields are for the builder's
                # default length (up to 4 years); accept_floor_by_years has every length. None: no salary wins him.
                "accept_floor_millions": floors["default"],
                "accept_floor_offer_millions": floors["default"],
                "accept_floor_by_years": floors["by_years"],
                "offer_rule": floors["rule"],
                # Longest contract that ends before his projected retirement (longer offers are refused).
                "safe_years": safe_years,
                # Interest a rival bid needs today before he signs it at the end of the day (AI market only).
                "sign_bar_today": float(free_agency_accept_threshold(player, market_day)),
                "signing_blocked_reason": (
                    "Your team released him and stretched the salary; you cannot sign him again yet."
                    if reacquisition_blocked(save, team["id"], player_id, current_date) else None
                ),
                "_floors": floors,
            }
        )
    candidates.sort(key=lambda item: (float(item.get("mpg") or 0), float((item.get("ratings") or {}).get("overall") or 0), float(item.get("ask_millions") or 0)), reverse=True)
    # PLAYER-FRIENDS: his friends and the team they pull him toward (the signing rule's friend points).
    from .player_friends import fa_lean, friends_view
    for candidate in candidates:
        candidate["friends"] = friends_view(active, save, str(candidate["id"]), team["id"])
        candidate["friend_lean"] = fa_lean(active, save, str(candidate["id"])) if candidate["friends"] else None
    from .play import free_agency_bidding_wars, league_minimum_aav_millions

    re_signing_rights = [
        right for right in save.get("re_signing_rights", [])
        if right.get("team_id") == team["id"]
        and right.get("status") == "exclusive_review_window"
        and right.get("season") == save.get("meta", {}).get("season")
    ]
    right_ids = {str(right.get("player_id") or "") for right in re_signing_rights}
    own_candidates = [candidate for candidate in candidates if candidate["id"] in right_ids]
    # KEEP-STARS: what the team's Bird rights allow for each of its own free agents (re-signing room text).
    from .contract_ai import bird_rights_text
    from .play import incumbent_bird_rights
    for candidate in candidates:
        bird = incumbent_bird_rights(active, save, players_by_id.get(candidate["id"], {"id": candidate["id"]}), team["id"])
        if bird:
            candidate["bird_rights"] = {
                "level": bird["level"], "seasons": bird["seasons"], "max_years": bird["max_years"],
                "raise_pct": round(bird["raise"] * 100), "limit_millions": round(bird["limit"] / 1_000_000, 1),
                "text": bird_rights_text(bird),
            }
    cap = team_cap_summary(active, save, team["id"], season=contract_start_season_for_signing(save))
    # FA-REAL: the largest first-year salary the signing rules accept today for an outside free agent (any ten-year
    # veteran: room or an exception, within the aprons; Bird rights and each player's own limits are on his candidate
    # row: candidate.legal).
    veteran = {"id": None, "draft_year": season_start_year_for_app(signing_season) - 10}
    biggest = cap_ledger.most_payable(active, save, team["id"], veteran, season=signing_season, bird=None,
                                      payroll=ledger_payroll, team_abbrev=team.get("abbrev"))
    veteran_minimum = float(cap_ledger.minimum_salary(signing_season, 10))
    cap["max_offer_aav_millions"] = max(league_minimum_aav_millions(), offer_ceiling_millions(biggest, veteran_minimum))
    active_season = str(save.get("meta", {}).get("season") or CANONICAL_SEASON)
    cap_by_year = {
        season_label_for_app(season_start_year_for_app(active_season) + offset): team_cap_summary(
            active,
            save,
            team["id"],
            season=season_label_for_app(season_start_year_for_app(active_season) + offset),
        )
        for offset in range(6)
    }
    signing_events = league_events_view(
        canonical,
        save_path,
        limit=30,
        kind="transactions",
        prepared_save=save,
    ).get("events", [])
    recent_signings = []
    for source_event in signing_events:
        if str(source_event.get("kind") or "") not in {"free_agent_signing", "free_agency_signing", "free_agency"}:
            continue
        event = dict(source_event)
        details = dict(event.get("details") or {})
        player_id = str(details.get("player_id") or next(iter(event.get("player_ids") or []), ""))
        player = players_by_id.get(player_id, {})
        contract = (save.get("contract_overrides") or {}).get(player_id, {})
        contract_seasons = list(contract.get("seasons") or [])
        details["player_name"] = player.get("name") or details.get("player_name")
        details["years"] = int(details.get("years") or len(contract_seasons) or 1)
        event["details"] = details
        recent_signings.append(event)
        if len(recent_signings) >= 8:
            break
    # League moves for the signing wire: every recorded transaction (signings, trades, releases), newest first.
    league_moves = []
    for source_event in signing_events:
        details = dict(source_event.get("details") or {})
        player_id = str(details.get("player_id") or next(iter(source_event.get("player_ids") or []), ""))
        contract_seasons = list(((save.get("contract_overrides") or {}).get(player_id) or {}).get("seasons") or [])
        kind = str(source_event.get("kind") or "")
        league_moves.append({
            "date": source_event.get("date"),
            "kind": kind,
            "headline": source_event.get("headline"),
            "departure_text": details.get("departure_text"),   # why he left his old team (franchise_ties)
            "team_ids": list(source_event.get("team_ids") or []),
            "player_id": player_id or None,
            "player_name": (players_by_id.get(player_id) or {}).get("name") or details.get("player_name"),
            "aav_millions": float(details.get("aav_millions") or 0.0) or None,
            "years": int(details.get("years") or (len(contract_seasons) if kind in {"free_agent_signing", "free_agency_signing", "free_agency"} else 0) or 0) or None,
        })
    user_team_id = team["id"]
    user_offer_history = []
    for item in save.get("pending_contract_negotiations", []) or []:
        negotiation = item.get("negotiation") or {}
        decision = item.get("decision") or {}
        if negotiation.get("team_id") != user_team_id or negotiation.get("negotiation_type") != "free_agent_signing":
            continue
        if str(negotiation.get("date") or "") < f"{season_start_year_for_app(signing_season) - 1}-06-01":
            continue
        offer = next(iter(negotiation.get("offers") or []), {})
        user_offer_history.append({
            "date": negotiation.get("date"),
            "player_id": negotiation.get("player_id"),
            "player_name": negotiation.get("player_name"),
            "aav_millions": round(float(offer.get("annual_salary") or 0.0) / 1_000_000, 2),
            "years": int(offer.get("years") or 0),
            "guaranteed": offer.get("guaranteed", True),
            "accepted": bool(decision.get("accepted")),
            "decision": decision.get("decision"),
            "needed_millions": decision.get("ask_threshold_millions"),
        })
    user_offer_history.sort(key=lambda row: str(row.get("date") or ""), reverse=True)
    roster_count = sum(1 for player in active.get("players", []) if player.get("team_id") == team["id"])
    shown_candidates = (own_candidates if phase == "re_signing" else candidates)[:80]
    if phase != "re_signing":
        # FA-REAL slice 4: young players who could take a two-way or camp deal are listed too (the 80 above are the
        # players with the biggest roles; two-way candidates rarely make that list).
        from .two_way import SERVICE_LIMIT, years_of_service as tw_service
        extra = [c for c in candidates[80:] if float(c.get("age") or 99) <= 26
                 and tw_service(players_by_id.get(c["id"]) or {}, signing_season) < SERVICE_LIMIT]
        shown_candidates = shown_candidates + sorted(
            extra, key=lambda c: -float((c.get("ratings") or {}).get("overall") or 0.0))[:30]
    shown_ids = {id(candidate) for candidate in shown_candidates}
    # FA-REAL slice 4: the other ways to add a player (a two-way contract, a camp deal, a sign-and-trade), each with
    # the engine's own eligibility answer (two_way, camp, sign_and_trade).
    edge_context = roster_edge_room_context(active, save, team["id"], ledger_payroll)
    for candidate in shown_candidates:
        player = players_by_id.get(candidate["id"])
        if player:
            candidate["roster_edge"] = roster_edge_candidate_view(active, save, team["id"], player, edge_context)
    # FA-REAL slices 2-3: restricted free agents (a live qualifying offer). Another team's restricted free agent signs
    # with you only on an offer sheet: the builder shows the sheet's terms, and what he needs from you is his price now
    # (offer_sheets.player_takes_sheet), the same rule the save applies.
    from .offseason_decisions import restricted_player_ids
    from . import offer_sheets as sheets_rules
    restricted = restricted_player_ids(save)
    sheet_stage = sheets_rules.summer_stage(save)
    for candidate in shown_candidates:
        holder = restricted.get(str(candidate.get("id")))
        candidate["restricted"] = ({"team_id": holder, "team_abbrev": team_id_to_abbrev(holder),
                                    "yours": holder == team["id"]} if holder else None)
        pending = sheets_rules.pending_sheet(save, str(candidate.get("id")))
        if pending:
            candidate["offer_sheet_pending"] = {"bidder_abbrev": team_id_to_abbrev(pending["bidder_team_id"]),
                                                "match_deadline": pending["match_deadline"],
                                                "rights_abbrev": team_id_to_abbrev(pending["rights_team_id"])}
        if holder and holder != team["id"]:
            player_row = players_by_id.get(candidate["id"], {})
            blocked = sheets_rules.can_receive_sheet(save, candidate["id"], team["id"])
            from .offseason_decisions import qo_record, rfa_market_price, rfa_reservation
            market_dollars = rfa_market_price(save, candidate["id"], active=active)
            qo_amount = float((qo_record(save, signing_season, candidate["id"]) or {}).get("amount") or 0.0)
            want = max(qo_amount, rfa_reservation(save, player_row, market_dollars, sheet_stage) if market_dollars else qo_amount)
            service = sheets_rules.credited_service(save, player_row, signing_season)
            record = qo_record(save, signing_season, candidate["id"]) or {}
            least = sheets_rules.MAX_QO_MIN_YEARS if record.get("maximum") else sheets_rules.MIN_YEARS
            floor = round(math.ceil(want / 100_000) / 10, 1)
            candidate["offer_sheet"] = {
                "blocked_reason": blocked, "min_years": least, "max_years": sheets_rules.MAX_YEARS,
                "max_raise_pct": round(sheets_rules.SHEET_RAISE * 100), "want_millions": floor,
                "qualifying_offer_millions": round(qo_amount / 1e6, 2), "years_of_service": service,
                "arenas": service in sheets_rules.ARENAS_SERVICE,
                "first_year_limit_millions": (round(cap_ledger.exception_amount("non_taxpayer_mle", signing_season) / 1e6, 3)
                                              if service in sheets_rules.ARENAS_SERVICE else None),
                "routes": list(sheets_rules.SHEET_ROUTES),
                "words": (f"Restricted free agent of {team_id_to_abbrev(holder)}: you can only sign him to an offer "
                          f"sheet ({least}-{sheets_rules.MAX_YEARS} years, raises up to 5%). {team_id_to_abbrev(holder)} "
                          "then has until the end of the next day to match. Your payment stays reserved until it "
                          "decides."),
            }
            # He signs a sheet whose first-year salary reaches his price now (any length the rules allow).
            by_years = {str(y): (floor if least <= y <= sheets_rules.MAX_YEARS else None) for y in range(1, 6)}
            candidate["accept_floor_by_years"] = {"guaranteed": by_years, "non_guaranteed": {str(y): None for y in range(1, 6)}}
            default_years = str(max(least, min(sheets_rules.MAX_YEARS, int(candidate.get("safe_years") or 3))))
            candidate["accept_floor_millions"] = candidate["accept_floor_offer_millions"] = {
                "guaranteed": by_years.get(default_years), "non_guaranteed": None}
    for candidate in candidates:
        floors = candidate.pop("_floors", None)
        if floors is not None and id(candidate) in shown_ids:
            # FA-REAL: his legal salary range and how your team would pay at his price (cap_ledger.quote).
            candidate["legal"] = free_agent_legal_terms(active, save, players_by_id.get(candidate["id"], {}), team,
                                                        ledger_payroll, floors)
    # PASS 5: a market estimate for each shown free agent from real signed deals (extension_analysis.market_estimate):
    # no private floor and no ask goes into it, and it is never under his minimum salary.
    from . import extension_analysis as EA
    deals = _market_deals(save_path, active, signing_season)
    for candidate in shown_candidates:
        legal = candidate.get("legal") or {}
        minimum = float(legal.get("min_millions") or league_minimum_aav_millions())
        overall = float((candidate.get("ratings") or {}).get("overall") or 0.0)
        candidate["market"] = EA.market_estimate(deals, str(candidate.get("position") or ""), overall,
                                                 float(candidate.get("age") or 27), minimum)
    return {
        "signing_season": signing_season,
        "roster_count": roster_count,
        # The save's date: the signing wire never shows a move as happening after it (HONEST-EXTENSIONS).
        "as_of_date": current_date,
        # The rules submit_free_agent_offer applies (signing_cap_check, manual_save_pool_signing, apply_contract).
        "offer_rules": {
            "minimum_aav_millions": league_minimum_aav_millions(),
            "allow_tax_exceed": phase == "re_signing",
            "max_years": 5,            # with full Bird rights (candidate.bird_rights.max_years)
            "outside_max_years": 4,    # every other free agent (KEEP-STARS)
            "flat_salary": False,      # FA-REAL: raises off year one (5%, or 8% with Bird rights), saved year by year
            "max_raise_pct": 5,
            "bird_max_raise_pct": 8,
            "routes": [{"route": r, "label": cap_ledger.ROUTE_LABELS[r], "short": cap_ledger.ROUTE_SHORT[r]}
                       for r in cap_ledger.ROUTES],
            # CONTRACT-TERMS: a salary path and a player or team option on the last season (contract_terms).
            "options_available": True,
            "salary_paths": ["rising", "flat", "declining"],
            "contract_options": ["none", "player", "team"],
            "non_guaranteed_until": "January 10 of each season",
            # Rosters are cut to this before opening night (save.ROSTER_SEASON_MAXIMUM); "Fits our room" counts it.
            "season_roster_maximum": ROSTER_SEASON_MAXIMUM,
            "blocked_reason": (
                "Waived salary requires review before spending more salary room."
                if cap.get("unresolved_waived_contract_count") else None
            ),
        },
        "league_moves": league_moves[:30],
        "user_offer_history": user_offer_history[:20],
        "team": team,
        "phase": phase,
        "state": state,
        "cap": cap,
        "cap_by_year": cap_by_year,
        # FA-REAL: the money calculator's view of your books (holds, exceptions, hard cap, renounce previews).
        "cap_ledger": free_agency_ledger_view(active, save, team["id"], ledger_payroll),
        "team_place": team_place_summary(save, team["id"]),   # PLAYERS-AS-PEOPLE slice 6
        "rating_tertiles": display_rating_tertiles(active),
        "candidates": shown_candidates,
        "re_signing": {
            "active": phase == "re_signing" and state.get("re_signing_status") != "completed",
            "day": int(state.get("re_signing_day") or 1),
            "day_count": int(state.get("re_signing_day_count") or 2),
            "status": state.get("re_signing_status") or "active",
            "candidate_count": len(own_candidates),
            "candidate_ids": sorted(right_ids),
        },
        "active_offers": active_offers,
        "user_offers": [offer for offer in active_offers if offer.get("source") == "user"],
        # Display only (UI notes Dec 10, evening): the free agents you are in talks with, so the page can tell you when
        # one of them signs while the days go by.
        "user_talk_ids": sorted({
            str(record.get("player_id")) for record in ((save.get("contract_talks") or {}).get("talks") or {}).values()
            if isinstance(record, dict) and record.get("team_id") == team["id"] and record.get("player_id")
            and record.get("status") in {"open", "waiting", "on-hold"}
        }),
        "bidding_wars": free_agency_bidding_wars(canonical, save, limit=6),
        "recent_signings": recent_signings,
        # FA-REAL slice 2: the stop's checklist (options, qualifying offers, own free agents, holds) and the dates.
        "offseason_checklist": offseason_checklist_payload(canonical, save, team["abbrev"], active=active),
        "stop": offseason_stop_name(phase, state),
        # FA-REAL slice 3: offer sheets waiting for your Match or Pass, yours as the bidder, and the league's.
        "offer_sheets": sheets_rules.room_view(active, save, team["id"]),
    }


def roster_edge_room_context(active: dict[str, Any], save: dict[str, Any], team_id: str,
                             payroll: dict[str, Any]) -> dict[str, Any]:
    """Team-level facts the free-agency room needs for two-way, camp-deal and sign-and-trade buttons (computed once)."""
    from . import camp, sign_and_trade, two_way
    from .offseason_decisions import restricted_player_ids
    today = str((save.get("state") or {}).get("current_date") or "")
    room = two_way.standard_room(active, save, team_id, today)
    ceiling = payroll.get("hard_cap")
    return {
        "today": today, "season": two_way.current_season(save), "open_places": two_way.open_places(save, team_id),
        "standard_room": room, "camp_open": camp.camp_open(save, today),
        "camp_deals": len(camp.camp_deal_ids(save, team_id)),
        "hard_cap_room": (float(ceiling["amount"]) - float(payroll["apron_payroll"])) if ceiling else None,
        "snt_open": sign_and_trade.window_open(save, today),
        "rights": {r.get("player_id"): r.get("team_id") for r in save.get("re_signing_rights", []) or []},
        "restricted": two_way.restricted_two_way_ids(save),
        "tendered": restricted_player_ids(save),
        "bonus": camp.affiliate_bonus(two_way.current_season(save)),
    }


def roster_edge_candidate_view(active: dict[str, Any], save: dict[str, Any], team_id: str, player: dict[str, Any],
                               ctx: dict[str, Any]) -> dict[str, Any]:
    from . import camp, two_way
    from .cap_ledger import minimum_salary
    season = ctx["season"]
    pid = player["id"]
    restricted = pid in ctx["restricted"]
    eligible = two_way.eligibility(save, player, team_id, season, 1, today=ctx["today"])
    refuses_two_way = two_way.refusal(active, save, player, team_id) if eligible["ok"] and not restricted else ""
    two_way_ok = eligible["ok"] and ctx["open_places"] > 0 and not restricted and not refuses_two_way
    two_way_reason = ("" if two_way_ok else "He is a restricted free agent." if restricted
                      else eligible.get("reason") or refuses_two_way or "All three two-way places are filled.")
    two_years = two_way.eligibility(save, player, team_id, season, 2, today=ctx["today"])["ok"]
    service = two_way.years_of_service(player, season)
    minimum = float(minimum_salary(season, service))
    camp_reason = ""
    if not ctx["camp_open"]:
        camp_reason = "Camp deals are signed between July 1 and opening night."
    elif restricted:
        camp_reason = "He is a restricted free agent."
    elif refused := camp.refusal(active, save, player, team_id):
        camp_reason = refused
    elif ctx["camp_deals"] >= camp.EXHIBIT_10_MAXIMUM:
        camp_reason = f"You already have {camp.EXHIBIT_10_MAXIMUM} camp deals."
    elif ctx["standard_room"]["open"] <= 0:
        camp_reason = ctx["standard_room"]["reason"]
    elif ctx["hard_cap_room"] is not None and ctx["hard_cap_room"] < minimum:
        camp_reason = "Your hard cap leaves no room even for a minimum contract."
    rights = ctx["rights"].get(pid)
    holder = ctx["tendered"].get(pid)
    warning = ""
    if two_way_ok and holder and holder != team_id:
        abbrev = team_id_to_abbrev(holder)
        warning = (f"He is {abbrev}'s restricted free agent: league rules let him leave only on an offer sheet "
                   f"{abbrev} can match.")
    return {
        "two_way": {"warning": warning, "ok": two_way_ok, "reason": two_way_reason, "two_years": bool(two_years and two_way_ok),
                    "pay_millions": round(two_way.pay(season) * two_way.season_fraction_left(save, season, ctx["today"]) / 1e6, 3),
                    "service": service},
        "camp": {"ok": not camp_reason, "reason": camp_reason, "salary_millions": round(minimum / 1e6, 3),
                 "bonus": ctx["bonus"]},
        "sign_and_trade": {"available": bool(ctx["snt_open"] and rights and not restricted),
                           "role": "sender" if rights == team_id else ("receiver" if rights else None),
                           "rights_team_id": rights, "rights_abbrev": team_id_to_abbrev(rights) if rights else None},
    }


def offseason_stop_name(phase: str, state: dict[str, Any]) -> str:
    """Which of the four offseason stops the free-agency room is (plain words for the screens)."""
    if phase == "re_signing":
        return "decide_who_to_keep"
    if phase == "free_agency":
        return "finalize" if state.get("status") == "completed" else "make_offers"
    return phase


def submit_free_agent_offer_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    return submit_free_agent_offer_core(canonical, save_path, payload)


def submit_free_agent_offer_core(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any], *,
                                 talks_agreed: bool = False, promise_factor: float = 1.0) -> dict[str, Any]:
    """submit_free_agent_offer's whole path. CONTRACT-TALKS calls it for a deal agreed in talks (``talks_agreed``:
    the price verdict is the talks' own; every legality check and the way the contract is written are unchanged)."""
    from .play import manual_save_pool_signing, signing_cap_check

    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team_query = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    team = resolve_team(active, team_query)
    player_id = str(payload.get("player_id") or payload.get("id"))
    player = next((item for item in active.get("players", []) if item.get("id") == player_id), None)
    if not player:
        raise AppActionError(f"No free agent found with id {player_id!r}.")
    from .contract_talks_fa import signing_closed
    closed = signing_closed(save, player_id, team["id"])
    if closed:
        return {"status": "blocked", "reason": closed}
    years = max(1, min(5, int(payload.get("years") or 1)))
    aav = float(payload.get("aav_millions") or payload.get("aav") or 0.0)
    sheet = offer_sheet_request(active, save, team, player, payload, years, aav)
    if sheet is not None:
        if not sheet["check"]["ok"] or not sheet["takes"]:
            reason = sheet["check"]["message"] if not sheet["check"]["ok"] else sheet["takes_reason"]
            return {"status": "blocked" if not sheet["check"]["ok"] else "offered", "reason": reason,
                    "cap_check": quote_view(sheet["check"]), "offer_sheet": sheet["view"],
                    "negotiation": {"accepted": False, "decision": {"accepted": False, "decision": "offer_sheet_declined",
                                                                    "ask_threshold_millions": sheet["view"]["want_millions"]}}}
        from .offer_sheets import sign_sheet
        record = sign_sheet(save, player, team["id"], sheet["terms"], sheet["check"]["quote"], by="user",
                            reason="Your offer sheet.")
        write_save(save_path, save)
        return {"status": "offer_sheet_signed", "cap_check": quote_view(sheet["check"]), "offer_sheet": sheet["view"],
                "sheet": record, "negotiation": {"accepted": True, "decision": {"accepted": True, "decision": "offer_sheet"}}}
    # KEEP-STARS: with Bird rights your own free agent can be re-signed over the cap and the hard cap, and only his
    # own team can offer a fifth year (full Bird rights). Everyone else offers at most four years.
    from .play import incumbent_bird_rights
    bird = incumbent_bird_rights(active, save, player, team["id"])
    max_years = int(bird["max_years"]) if bird else 4
    if years > max_years:
        return {"status": "blocked", "reason": (
            f"Only a team with full Bird rights can offer five years; your limit for {player.get('name')} is {max_years}.")}
    route = payload.get("route") or None
    raise_rate = offer_raise_rate(payload)
    from .contract_terms import option_problem
    problem = option_problem(years, payload.get("option") or "none", bird_level=(bird or {}).get("level"))
    if problem:
        return {"status": "blocked", "reason": problem}
    cap = signing_cap_check(active, save, team_query, aav, bird=bird, player=player, years=years, route=route,
                            raise_rate=raise_rate)
    if not cap.get("ok"):
        return {"status": "blocked", "reason": cap.get("message"), "cap_check": quote_view(cap)}
    from .contract_protection import guarantee_choice
    guaranteed = guarantee_choice(payload.get('guaranteed', True))
    negotiation = manual_save_pool_signing(active, save_path, player, team_query, years, aav, int(payload.get("seed") or 1), guaranteed=guaranteed,
                                           route=cap.get("route"), raise_rate=raise_rate,
                                           salary_path=payload.get("salary_path"), option=payload.get("option") or "none",
                                           talks_agreed=talks_agreed, promise_factor=promise_factor)
    result = {"status": "offered", "cap_check": quote_view(cap), "negotiation": negotiation}
    if negotiation.get("accepted") and bool(payload.get("auto_apply", False)):
        applied = apply_contract_to_save(save_path, negotiation["negotiation"]["id"], date=save.get("state", {}).get("current_date") or CANONICAL_START_DATE)
        result["apply_result"] = applied
    return result


def offer_raise_rate(payload: dict[str, Any]) -> float | None:
    """The raise the user picked (percent of year one per year), or None for the largest legal raise.
    CONTRACT-TERMS: ``salary_path`` (rising, flat, declining) takes precedence; declining is the largest legal
    decrease (the money calculator limits it like a raise)."""
    path = payload.get("salary_path")
    if path:
        from .contract_terms import normalize_path
        path = normalize_path(path)
        return None if path == "rising" else 0.0 if path == "flat" else -1.0
    value = payload.get("raise_pct")
    if value is None or value == "":
        return None
    try:
        return max(0.0, float(value)) / 100.0
    except (TypeError, ValueError):
        return None


def cap_note_or_none(build) -> dict[str, Any] | None:
    """PASS16: the consequence note is a warning beside the action; a failure to work it out never stops the check."""
    try:
        return build()
    except Exception as exc:  # noqa: BLE001
        print(f"cap consequences unavailable: {exc!r}", file=sys.stderr)
        return None


def signing_cap_note(active: dict[str, Any], save: dict[str, Any], team: dict[str, Any], player: dict[str, Any],
                     check: dict[str, Any]) -> dict[str, Any] | None:
    from .cap_consequences import for_signing
    payment = check.get("payment") or (check.get("quote") or {}).get("payment")
    if not check.get("ok"):
        return None
    return cap_note_or_none(lambda: for_signing(active, save, str(team["id"]), player, payment))


def quote_view(check: dict[str, Any]) -> dict[str, Any]:
    """A signing quote for the screen (millions, plain words)."""
    quote = check.get("quote") or {}
    payment = quote.get("payment") or {}
    return {
        "ok": bool(check.get("ok")),
        "message": check.get("message") or "",
        "route": payment.get("route"),
        "label": payment.get("label"),
        "locks": quote.get("locks"),
        "schedule": [{"season": row["season"], "salary_millions": round(float(row["salary"]) / 1e6, 3),
                      "cap_charge_millions": round(float(row["cap_charge"]) / 1e6, 3)}
                     for row in payment.get("schedule") or []],
        "total_millions": round(sum(float(row["salary"]) for row in payment.get("schedule") or []) / 1e6, 2),
        "raise_pct": round(float(payment.get("raise_rate") or 0.0) * 100, 1),
        "trade_eligible_date": payment.get("trade_eligible_date"),
        "hard_cap": payment.get("hard_cap"),
        "cap_room_after_millions": round(float(quote["cap_room_after"]) / 1e6, 2) if quote.get("cap_room_after") is not None else None,
        "apron_after_millions": round(float(quote["apron_after"]) / 1e6, 2) if quote.get("apron_after") is not None else None,
        "max_salary_millions": round(float(quote.get("max_salary") or 0.0) / 1e6, 2),
        "min_salary_millions": round(float(quote.get("min_salary") or 0.0) / 1e6, 3),
        "routes": [{"route": r["route"], "label": r["label"], "short": r["short"], "ok": r["ok"], "reason": r["reason"]}
                   for r in quote.get("routes") or []],
    }


_MARKET_DEALS: dict[Any, list[dict[str, Any]]] = {}


def _market_deals(save_path: Path, active: dict[str, Any], season: str, start: str | None = None) -> list[dict[str, Any]]:
    """The league's signed deals for market estimates, once per save file revision and season (about a second).
    ``start``: the season whose cap they are adjusted to, when the new deal starts later than ``season``."""
    from . import extension_analysis as EA
    key = (str(Path(save_path).resolve()), save_file_revision(Path(save_path)), str(season), str(start or season))
    deals = _MARKET_DEALS.get(key)
    if deals is None:
        deals = EA.market_deal_index(active, str(season), str(start or season))
        _cache_put(_MARKET_DEALS, key, deals, 4)
    return deals


def free_agent_legal_terms(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team: dict[str, Any],
                           payroll: dict[str, Any], floors: dict[str, Any]) -> dict[str, Any]:
    """His legal salary range and the way your team would pay at his price today (FA-REAL)."""
    from . import cap_ledger
    from .play import incumbent_bird_rights
    season = payroll["season"]
    service = cap_ledger.years_of_service(player, season)
    bird = incumbent_bird_rights(active, save, player, team["id"])
    previous = float((bird or {}).get("previous_salary") or 0.0) or cap_ledger.player_previous_salary(active, save, player, season)
    maximum = cap_ledger.true_max_salary(season, service, previous)
    minimum = cap_ledger.minimum_salary(season, service)
    ask = float(floors["rule"]["ask_millions"] or 0.0)
    floor = (floors.get("default") or {}).get("guaranteed") if isinstance(floors.get("default"), dict) else floors.get("default")
    price = max(float(floor or 0.0), ask, minimum / 1e6)
    years = 2 if (bird or {}).get("level") == "early" else 1 if price <= minimum / 1e6 + 0.1 else 3
    quote = cap_ledger.quote(active, save, team["id"], player, min(price * 1e6, maximum), years, season=season,
                             bird=bird, payroll=payroll, team_abbrev=team.get("abbrev"))
    most = most_payable_salary(active, save, player, team, payroll, bird)
    return {
        "min_millions": round(minimum / 1e6, 3),
        "max_millions": round(maximum / 1e6, 2),
        "most_you_can_pay_millions": offer_ceiling_millions(most, float(minimum)),
        "years_of_service": service,
        "at_price": {"salary_millions": round(min(price * 1e6, maximum) / 1e6, 2), "years": years,
                     "ok": bool(quote["ok"]), "label": (quote.get("payment") or {}).get("label"),
                     "route": quote.get("route"), "locks": quote.get("locks"), "message": quote.get("message") or ""},
    }


def most_payable_salary(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team: dict[str, Any],
                        payroll: dict[str, Any], bird: dict[str, Any] | None) -> float | None:
    """The largest first-year salary (dollars) the signing rules accept from your team for him today, or None when not
    even his minimum can be paid. Another team's restricted free agent signs only on an offer sheet, so for him it is
    the largest legal sheet (the same checks offer_sheet_request applies)."""
    from . import cap_ledger
    from . import offer_sheets as sheets
    from .offseason_decisions import qo_record, restricted_rights_team
    season = payroll["season"]
    holder = restricted_rights_team(save, str(player.get("id") or ""))
    if not holder or holder == team["id"]:
        return cap_ledger.most_payable(active, save, team["id"], player, season=season, bird=bird, payroll=payroll,
                                       team_abbrev=team.get("abbrev"))
    if sheets.can_receive_sheet(save, str(player["id"]), team["id"]):
        return None

    def sheet_ok(salary: float) -> bool:
        for years in range(sheets.MIN_YEARS, sheets.MAX_YEARS + 1):
            terms = sheets.sheet_terms(save, player, salary, years, season=season)
            if terms["ok"] and sheets.bidder_quote(active, save, team["id"], player, terms, payroll=payroll,
                                                   team_abbrev=team.get("abbrev"))["ok"]:
                return True
        return False

    # The same limits sheet_terms applies.
    service = sheets.credited_service(save, player, season)
    previous = float((qo_record(save, season, str(player["id"])) or {}).get("previous_salary") or 0.0)
    return cap_ledger.largest_accepted(sheet_ok, float(cap_ledger.minimum_salary(season, service)),
                                       float(cap_ledger.true_max_salary(season, service, previous)))


def offer_ceiling_millions(most: float | None, minimum: float) -> float:
    """``most`` as the screen's limit: rounded DOWN to the $0.1M steps offers are made in, so the figure shown is still
    legal. His minimum itself when nothing but a minimum contract fits (which accepts up to $100,000 above it but pays
    the minimum), or nothing at all (the offer preview then says why)."""
    if float(most or 0.0) <= minimum + 100_000:
        return round(minimum / 1e6, 3)
    return max(math.floor(float(most) / 100_000) / 10, round(minimum / 1e6, 3))


def free_agency_ledger_view(active: dict[str, Any], save: dict[str, Any], team_id: str,
                            payroll: dict[str, Any]) -> dict[str, Any]:
    """Your books as the cap ledger sees them: this cap year's breakdown, the table by year, and for each hold the
    room renouncing it would open."""
    from . import cap_ledger
    current = cap_ledger.summary_millions(payroll)
    for hold in current["holds"]:
        preview = cap_ledger.renounce_preview(active, save, team_id, hold["player_id"], season=payroll["season"])
        hold["renounce"] = preview if preview.get("ok") else None
    return {
        "season": payroll["season"],
        "current": current,
        "by_year": cap_ledger.cap_table(active, save, team_id, years=5),
        "words": {
            "cap_room": "Cap room: the salary cap minus your signed salaries, dead money, cap holds and a charge for "
                        "each empty spot below 12 players. Signing with cap room needs the whole first-year salary "
                        "to fit.",
            "hold": "A cap hold keeps a place on your cap for a free agent whose rights you still hold, so you can "
                    "re-sign him over the cap with Bird rights. Renouncing it frees the room but gives up those rights.",
            "mid_level": "Exceptions are yearly budgets for signing players when you are over the cap. You can split "
                         "one across several players.",
            "hard_cap": "A hard cap is a ceiling you can't pass for the rest of the season once you use certain "
                        "exceptions. Bird rights can take you over the aprons, but never past a hard cap.",
        },
    }


def free_agent_offer_quote_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Preview one offer: legal or not, how it would be paid, what it locks in, and the salary year by year. The same
    calculation submit_free_agent_offer applies, so the screen and the save agree (rule 4)."""
    from .play import signing_cap_check, incumbent_bird_rights
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team_query = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    team = resolve_team(active, team_query)
    player_id = str(payload.get("player_id") or payload.get("id"))
    player = next((item for item in active.get("players", []) if item.get("id") == player_id), None)
    if not player:
        raise AppActionError(f"No free agent found with id {player_id!r}.")
    years = max(1, min(5, int(payload.get("years") or 1)))
    aav = float(payload.get("aav_millions") or payload.get("aav") or 0.0)
    sheet = offer_sheet_request(active, save, team, player, payload, years, aav)
    if sheet is not None:
        return {"status": "ok", "player_id": player_id, "years": years, "aav_millions": aav,
                "quote": quote_view(sheet["check"]), "offer_sheet": sheet["view"]}
    bird = incumbent_bird_rights(active, save, player, team["id"])
    check = signing_cap_check(active, save, team_query, aav, bird=bird, player=player, years=years,
                              route=payload.get("route") or None, raise_rate=offer_raise_rate(payload))
    return {"status": "ok", "player_id": player_id, "years": years, "aav_millions": aav,
            "quote": {**quote_view(check), "cap_note": signing_cap_note(active, save, team, player, check)},
            "player_terms": offer_player_terms(active, save, team, player, payload, years, aav, check, bird)}


def offer_player_terms(active: dict[str, Any], save: dict[str, Any], team: dict[str, Any], player: dict[str, Any],
                       payload: dict[str, Any], years: int, aav: float, check: dict[str, Any],
                       bird: dict[str, Any] | None) -> dict[str, Any]:
    """CONTRACT-TERMS: what the offer's shape (salary path, final-season option) is worth to him, and the verdict the
    Submit button would reach with it: the same play.user_offer_decision call manual_save_pool_signing makes."""
    from .contract_protection import guarantee_choice
    from .contract_terms import effect_words, option_problem
    from .play import user_offer_decision, user_offer_shape
    shape = user_offer_shape(check.get("payment") if check.get("ok") else None, bird, years,
                             payload.get("salary_path"), payload.get("option"))
    problem = option_problem(years, payload.get("option") or "none", bird_level=(bird or {}).get("level"))
    guaranteed = guarantee_choice(payload.get("guaranteed", True))
    judged = user_offer_decision(active, save, player, team, years, aav, guaranteed, shape["factor"])
    return {**shape, "option_problem": problem, "floor_millions": judged["floor_millions"],
            "accepts": judged["verdict"] == "accept", "verdict": judged["verdict"],
            "effect": effect_words(shape["factor"], shape["path"], shape["option"])}


def offer_sheet_request(active: dict[str, Any], save: dict[str, Any], team: dict[str, Any], player: dict[str, Any],
                        payload: dict[str, Any], years: int, aav_millions: float) -> dict[str, Any] | None:
    """FA-REAL slice 3: an offer to another team's restricted free agent is an offer sheet. Returns None for anyone
    else; otherwise the legal terms, how you pay (reserved until his team decides) and whether he signs it. The same
    calls sign_sheet and the AI bidders use (rule 4)."""
    from . import offer_sheets as rules
    from .offseason_decisions import restricted_rights_team
    holder = restricted_rights_team(save, str(player.get("id") or ""))
    if not holder or holder == team["id"]:
        return None
    season = cap_ledger_year(save)
    raise_rate = offer_raise_rate(payload)
    terms = rules.sheet_terms(save, player, aav_millions * 1e6, years, season=season,
                              raise_rate=rules.SHEET_RAISE if raise_rate is None else raise_rate,
                              backload=bool(payload.get("backload")))
    blocked = rules.can_receive_sheet(save, str(player["id"]), team["id"])
    if blocked or not terms["ok"]:
        message = blocked or terms["reason"]
        check = {"ok": False, "message": message, "quote": {"ok": False, "message": message, "routes": []}}
    else:
        route = payload.get("route") or None
        quote = rules.bidder_quote(active, save, team["id"], player, terms, route=route,
                                   team_abbrev=team.get("abbrev"))
        quote["routes"] = [row for row in quote.get("routes") or [] if row.get("route") in rules.SHEET_ROUTES]
        if quote.get("ok"):
            quote["locks"] = ((quote.get("locks") or "") + f" Reserved until {team_id_to_abbrev(holder)} decides "
                              "(by the end of the day after you sign).").strip()
        check = {"ok": bool(quote.get("ok")), "message": "" if quote.get("ok") else quote.get("message") or "",
                 "quote": quote, "payment": quote.get("payment")}
    first = float((terms.get("bidder_charges") or [aav_millions * 1e6])[0]) if terms.get("ok") else aav_millions * 1e6
    takes, takes_reason = rules.player_takes_sheet(save, player, float((terms.get("salaries") or [first])[0]),
                                                   rules.summer_stage(save), active)
    view = {"is_offer_sheet": True, "rights_abbrev": team_id_to_abbrev(holder), "legal": bool(terms.get("ok")),
            "reason": terms.get("reason") or blocked or "", "player_signs": takes, "player_reason": takes_reason,
            "backloaded": bool(terms.get("backloaded")), "arenas": bool(terms.get("arenas")),
            "min_years": terms.get("min_years"), "max_years": rules.MAX_YEARS,
            "salaries_millions": [round(v / 1e6, 3) for v in terms.get("salaries") or []],
            "bidder_charges_millions": [round(v / 1e6, 3) for v in terms.get("bidder_charges") or []],
            "want_millions": None}
    from .offseason_decisions import qo_record, rfa_market_price, rfa_reservation
    market = rfa_market_price(save, str(player["id"]), active=active)
    qo = float((qo_record(save, season, str(player["id"])) or {}).get("amount") or 0.0)
    view["want_millions"] = round(max(qo, rfa_reservation(save, player, market, rules.summer_stage(save)) if market else qo) / 1e6, 2)
    return {"terms": terms, "check": check, "takes": takes, "takes_reason": takes_reason, "view": view}


def follow_offer_sheet_advice(canonical: dict[str, Any], save_path: Path, *, everything: bool = False) -> list[dict[str, Any]]:
    """Decide the user's offer sheets the way the assistant GM advises (offer_sheets.incumbent_choice): those due
    today, or all pending ones (``everything``). For hands-off play only; the screens always ask."""
    from .offer_sheets import incumbent_choice, user_decide, user_decisions_due, user_pending
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    waiting = user_pending(save) if everything else user_decisions_due(save)
    done = []
    for sheet in waiting:
        active = canonical_with_save(canonical, save)
        choice = incumbent_choice(active, save, sheet)
        result = user_decide(canonical, save, sheet["id"], bool(choice["match"]))
        if result.get("ok"):
            done.append(result["sheet"])
    if done:
        write_save(save_path, save)
    return done


def cap_ledger_year(save: dict[str, Any]) -> str:
    from .cap_ledger import cap_year
    return cap_year(save)


def offer_sheet_decision_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Match or pass on a rival's offer sheet for one of your restricted free agents (FA-REAL slice 3)."""
    from .offer_sheets import user_decide
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    sheet_id = str(payload.get("sheet_id") or payload.get("player_id") or "")
    result = user_decide(canonical, save, sheet_id, bool(payload.get("match")))
    if not result.get("ok"):
        return {"status": "blocked", "reason": result.get("reason")}
    write_save(save_path, save)
    team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    seed = int(payload.get("seed") or 1)
    return {"status": result["sheet"]["status"], "headline": result["headline"], "sheet": result["sheet"],
            "room": free_agency_room_payload(canonical, save_path, team, seed)}


def renounce_cap_hold_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Give up a free agent's rights to clear his cap hold (FA-REAL). Returns the before/after room and the room."""
    from . import cap_ledger
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team_query = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    team = resolve_team(active, team_query)
    player_id = str(payload.get("player_id") or "")
    preview = cap_ledger.renounce_preview(active, save, team["id"], player_id)
    if not preview.get("ok"):
        return {"status": "blocked", "reason": preview.get("reason") or "No cap hold to renounce."}
    if not cap_ledger.renounce(save, team["id"], player_id, by="user"):
        return {"status": "blocked", "reason": "You no longer hold his rights."}
    name = preview.get("name") or "the player"
    add_news(save, "free_agency", f"{team.get('abbrev')} renounced its rights to {name}, clearing "
             f"${preview['hold_millions']:.1f}M of cap hold.", date_value=(save.get("state") or {}).get("current_date"))
    write_save(save_path, save)
    seed = int(payload.get("seed") or 1)
    return {"status": "renounced", "preview": preview,
            "room": free_agency_room_payload(canonical, save_path, team_query, seed)}


def offseason_checklist_payload(canonical: dict[str, Any], save: dict[str, Any], team_query: str,
                                active: dict[str, Any] | None = None) -> dict[str, Any]:
    """The user's offseason checklist for the stop he is at (FA-REAL slice 2): stop 1 (decide who to keep) from the
    day the offseason opens through the market, stop 4 (set the roster) from rollover to the rookie-option deadline."""
    from .offseason_calendar import offseason_dates
    from .offseason_decisions import stop_four_checklist, stop_one_checklist
    active = active if active is not None else canonical_with_save(canonical, save)
    team = resolve_team(active, team_query)
    phase = str((save.get("state") or {}).get("phase") or "")
    if phase in {"re_signing", "draft", "free_agency", "offseason", "training_camp"}:
        checklist = stop_one_checklist(canonical, save, team["id"], active=active)
        checklist["stop"] = "decide_who_to_keep"
    else:
        checklist = stop_four_checklist(canonical, save, team["id"], active=active)
        checklist["stop"] = "set_the_roster"
    start = int(str((save.get("meta") or {}).get("season") or CANONICAL_SEASON)[:4])
    # Summer dates of this offseason (stop 1); opening night and the autumn deadlines of this season (stop 4).
    checklist["calendar"] = offseason_dates(start + 1 if checklist["stop"] == "decide_who_to_keep" else start, save)
    checklist["today"] = (save.get("state") or {}).get("current_date")
    checklist["phase"] = phase
    checklist["team"] = {"id": team["id"], "abbrev": team.get("abbrev")}
    return checklist


def offseason_checklist_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    return offseason_checklist_payload(canonical, save, str(payload.get("team") or user_team_abbrev(canonical, save_path)))


def decide_option_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Keep (exercise) or decline one of the user's team options (veteran or rookie-scale)."""
    from .offseason_decisions import user_decide_option
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    result = user_decide_option(canonical, save, str(payload.get("player_id") or ""), bool(payload.get("exercise")))
    if not result.get("ok"):
        return {"status": "blocked", "reason": result.get("reason")}
    option = result["option"]
    add_news(save, "contract", f"{option.get('name')}: {option.get('reason')}", date_value=(save.get("state") or {}).get("current_date"))
    write_save(save_path, save)
    team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    return {"status": option["status"], "option": option,
            "checklist": offseason_checklist_payload(canonical, ensure_league_save_defaults(load_save(save_path), canonical), team)}


def qualifying_offer_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Send, skip or withdraw a qualifying offer to one of the user's young free agents."""
    from .offseason_decisions import user_tender, withdraw_qualifying_offer
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    player_id = str(payload.get("player_id") or "")
    if payload.get("withdraw"):
        result = withdraw_qualifying_offer(save, player_id)
    else:
        result = user_tender(save, player_id, bool(payload.get("tender", True)), maximum=bool(payload.get("maximum")))
    if not result.get("ok"):
        return {"status": "blocked", "reason": result.get("reason")}
    record = result["qualifying_offer"]
    add_news(save, "free_agency", f"{record.get('name')}: {record.get('reason')}", date_value=(save.get("state") or {}).get("current_date"))
    write_save(save_path, save)
    team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    return {"status": record["status"], "qualifying_offer": record,
            "checklist": offseason_checklist_payload(canonical, ensure_league_save_defaults(load_save(save_path), canonical), team)}


def advance_re_signing_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any], root: Path | None = None) -> dict[str, Any]:
    from .play import initialize_free_agency_market

    team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    seed = int(payload.get("seed") or 1)
    mode = str(payload.get("mode") or "day")
    from .save_recovery import headless_run
    headless = headless_run()   # a scripted run never shows the room that these steps would build on the way out
    initialize_free_agency_market(canonical, save_path, team, seed)
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    phase = str((save.get("state") or {}).get("phase") or "")
    if phase == "free_agency" and (save.get("free_agency_state") or {}).get("re_signing_status") == "completed":
        # MARKET-OPEN (pass 4): already on the market (in a summer whose draft ends June 29, opening the room closed
        # stop 1): "Open free agency" has nothing left to do.
        return {"status": "open_market", "defaults": [],
                "room": {} if headless else free_agency_room_payload(canonical, save_path, team, seed)}
    if phase != "re_signing":
        return {"status": "blocked", "reason": "Deciding who to keep (stop 1) is not open.", "room": free_agency_room_payload(canonical, save_path, team, seed)}
    # FA-REAL slice 2: stop 1 runs from the day the offseason opens to June 29 with the draft in the middle. Before the
    # draft, "continue" goes to draft night; after it, it closes stop 1 (undecided items take their defaults) and
    # opens the market on June 30.
    from .offseason_calendar import offseason_dates
    end_year = int(str(save.get("meta", {}).get("season") or CANONICAL_SEASON).split("-")[0]) + 1
    calendar = offseason_dates(end_year, save)
    current = str(save.get("state", {}).get("current_date") or "")
    if current < calendar["draft_round_one"]:
        advance_save(root or Path.cwd(), canonical, save_path, to_date=calendar["draft_round_one"], seed=seed)
        return {"status": "draft", "room": {} if headless else free_agency_room_payload(canonical, save_path, team, seed)}
    del mode   # one way forward from the after-draft checklist: the market
    from .play import open_free_agency_from_re_signing
    user_team_id = resolve_team(canonical_with_save(canonical, save), team)["id"]
    notes = open_free_agency_from_re_signing(save, user_team_id, canonical)
    write_save(save_path, save)
    initialize_free_agency_market(canonical, save_path, team, seed)
    return {"status": "open_market", "defaults": notes,
            "room": {} if headless else free_agency_room_payload(canonical, save_path, team, seed)}


def advance_free_agency_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any], root: Path) -> dict[str, Any]:
    from .play import advance_free_agency_day, finish_free_agency_phase, initialize_free_agency_market, simulate_free_agency_to_end

    team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    seed = int(payload.get("seed") or 1)
    mode = str(payload.get("mode") or "day")
    initialize_free_agency_market(canonical, save_path, team, seed)
    # FA-REAL slice 3: a rival's offer sheet for one of your restricted free agents stops the clock for your Match or
    # Pass (``let_sheets_expire``: let it run out instead, as a multiplayer round timer does; he then leaves).
    expire = bool(payload.get("let_sheets_expire"))
    if payload.get("follow_advice"):
        # Hands-off play (the automated GM in the probes): take the assistant GM's advice on sheets that are due.
        follow_offer_sheet_advice(canonical, save_path, everything=(mode == "end"))
    from .save_recovery import headless_run
    # PASS6-CALL: the game's own buttons say "interactive"; "Sim to end" then stops after a market day on which a free
    # agent (or one of your players) calls you, so his offer can be answered on the day it is good for. Scripted runs
    # (the automated GM, probes) never stop for it.
    stop_for_calls = bool(payload.get("interactive")) and not headless_run()
    if mode == "end":
        # FA-REAL slice 2: "end" first finishes the first wave and stops on signing day (stop 3); from signing day it
        # closes the market and runs late summer in the background to camp.
        completed = ((load_save(save_path).get("free_agency_state") or {}).get("status") == "completed")
        if completed:
            result = finish_free_agency_phase(canonical, save_path, root=root, let_sheets_expire=expire) or {}
            result = {**result, "status": result.get("status") if result.get("status") == "decision_needed" else "late_summer"}
        else:
            result = simulate_free_agency_to_end(canonical, save_path, team, seed, root=root, stop_for_calls=stop_for_calls)
    else:
        result = advance_free_agency_day(canonical, save_path, team, seed, root=root, let_sheets_expire=expire)
    # A scripted run never shows the room; building it loads the save and rebuilds the league once more.
    room = ({} if headless_run() and result.get("status") != "decision_needed"
            else free_agency_room_payload(canonical, save_path, team, seed))
    if result.get("status") == "decision_needed":
        names = ", ".join(v.get("name") or "" for v in (room.get("offer_sheets") or {}).get("for_you") or [])
        return {"status": "decision_needed", "result": result, "room": room,
                "reason": f"Match or pass first: {names} signed an offer sheet with another team."}
    calls = list(result.get("talk_calls") or [])
    if result.get("status") == "talk_call":
        # PASS61-MONEY: who called, or the result to act on (a withdrawn offer); results that only tell ride along.
        from .sim_watch import talk_stop_reason
        return {"status": "talk_call", "result": result, "room": room, "talk_stops": calls,
                "reason": talk_stop_reason(calls)}
    return {"status": "advanced", "result": result, "room": room, "talk_stops": calls}


def staff_room_payload(canonical: dict[str, Any], save_path: Path, team_query: str, slot: str | None = None, limit: int | None = None) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    team_report = staff_team_report(canonical, save, team_query)
    market = staff_market_report(canonical, save, slot=slot, limit=limit or 30)
    from .coach_cards import with_star_workload
    from .staff import with_record
    market["candidates"] = [with_record(with_star_workload(candidate)) for candidate in market["candidates"]]
    return {"team_report": team_report, "market": market}


def staff_retention_room_payload(canonical: dict[str, Any], save_path: Path, window_id: str | None = None) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    snapshot = staff_retention_snapshot(canonical, save, str(window_id) if window_id else None)
    slot = ((snapshot.get("window") or {}).get("slot"))
    snapshot["market"] = staff_market_report(canonical, save, slot=slot, limit=8) if slot else {"candidates": []}
    return snapshot


def resolve_staff_retention_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    window_id = str(payload.get("window_id") or "")
    choice = str(payload.get("choice") or "re_sign")
    snapshot = staff_retention_snapshot(canonical, save, window_id or None)
    if snapshot.get("status") != "required":
        return snapshot
    window = snapshot["window"]
    if choice == "re_sign":
        result = resolve_staff_retention_re_sign(
            canonical,
            save,
            str(window["id"]),
            salary_millions=float(payload["salary_millions"]) if payload.get("salary_millions") not in {None, ""} else None,
            years=int(payload["years"]) if payload.get("years") not in {None, ""} else None,
        )
    elif choice == "interim":
        result = fire_staff_from_save(save, str(window["team_id"]), str(window["slot"]), reason="contract expired; interim accepted")
    else:
        raise AppActionError(f"Unsupported staff-retention choice {choice!r}.")
    write_save(save_path, save)
    return {"status": result.get("status"), "result": result, "room": staff_retention_room_payload(canonical, save_path)}


def set_training_focus_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Start, change or end one of your development lead's projects (PASS87)."""

    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    players = {row["id"]: row for row in active.get("players", [])}
    try:
        training_focus.set_focus(save, players, team["id"], str(payload.get("player_id") or ""),
                                 str(payload.get("focus") or "") or None)
    except training_focus.TrainingFocusError as error:
        raise AppActionError(str(error)) from error
    write_save(save_path, save)
    return {"status": "ok"}


def scout_calls_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Your scouting leads' calls, this year's and past ones (PASS86). A read."""

    context = dashboard_read_context(canonical, save_path)
    active, save = context["active"], context["save"]
    team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    return {"status": "ok", "calls": scout_calls.record(active, save, team["id"])}


def negotiate_staff_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    negotiation = negotiate_staff_hire(
        canonical,
        save,
        str(payload["staff_id"]),
        str(payload.get("team") or user_team_abbrev(canonical, save_path)),
        str(payload["slot"]),
        seed=int(payload.get("seed") or 1),
        offer_salary_millions=float(payload["salary_millions"]) if payload.get("salary_millions") not in {None, ""} else None,
        offer_years=int(payload["years"]) if payload.get("years") not in {None, ""} else None,
    )
    write_save(save_path, save)
    return {"status": "season_limit_blocked" if negotiation.get("status") == "season_limit_blocked" else "negotiated", "negotiation": negotiation, "room": staff_room_payload(canonical, save_path, str(payload.get("team") or user_team_abbrev(canonical, save_path)), slot=payload.get("slot"))}


def hire_staff_action(canonical: dict[str, Any], save_path: Path, negotiation_id: str) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    result = hire_staff_from_save(save, negotiation_id, canonical=canonical)
    write_save(save_path, save)
    return {"status": result.get("status"), "result": result, "room": staff_room_payload(canonical, save_path, user_team_abbrev(canonical, save_path))}


def fire_staff_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    team = resolve_team(canonical, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    result = fire_staff_from_save(save, team["id"], str(payload["slot"]), reason=payload.get("reason") or "user decision")
    write_save(save_path, save)
    return {"status": result.get("status"), "result": result, "room": staff_room_payload(canonical, save_path, team["abbrev"])}


def draft_team_ref(teams: dict[str, dict[str, Any]], team_id: str | None) -> dict[str, Any]:
    team = teams.get(str(team_id or "")) or {}
    return {
        "id": team_id,
        "abbrev": team.get("abbrev") or str(team_id or "").removeprefix("team_").upper(),
        "name": team.get("name") or team.get("abbrev") or team_id,
    }


def draft_lottery_view(canonical: dict[str, Any], order: dict[str, Any], year: str, *, revealed: bool) -> dict[str, Any]:
    teams = {team.get("id"): team for team in canonical.get("teams", [])}
    lottery = order.get("lottery") or {}
    pre_order = list(lottery.get("pre_lottery_order") or [])
    odds = lottery.get("odds_by_team") or {}
    context = lottery.get("odds_context_by_team") or {}
    groups = lottery.get("team_groups") or {}
    odds_rows = [
        {
            "seed": index,
            "team": draft_team_ref(teams, team_id),
            "odds": float(odds.get(team_id) or 0.0),
            "context": context.get(team_id) or "",
            # 3-2-1 lottery only: group, balls, and the highest and lowest pick the team can get.
            **(groups.get(team_id) or {}),
        }
        for index, team_id in enumerate(pre_order, start=1)
    ]
    pre_rank = {team_id: index for index, team_id in enumerate(pre_order, start=1)}
    reveal_rows: list[dict[str, Any]] = []
    if revealed:
        lottery_order = sorted(
            (
                row for row in order.get("draft_order") or []
                if int(row.get("round") or 0) == 1 and int(row.get("overall_pick") or 99) <= len(pre_order)
            ),
            key=lambda row: int(row.get("overall_pick") or 99),
        )
        for row in lottery_order:
            original_id = row.get("original_team_id") or row.get("team_id")
            owner_id = row.get("current_owner_team_id") or row.get("owner_team_id") or original_id
            pick_no = int(row.get("overall_pick") or 0)
            starting_seed = pre_rank.get(original_id)
            reveal_rows.append(
                {
                    "pick": pick_no,
                    "pick_id": row.get("pick_id") or row.get("id"),
                    "original_team": draft_team_ref(teams, original_id),
                    "owner_team": draft_team_ref(teams, owner_id),
                    "starting_seed": starting_seed,
                    "movement": (starting_seed - pick_no) if starting_seed else 0,
                    "ownership_changed": owner_id != original_id,
                }
            )
    return {
        "year": str(year),
        "seed": lottery.get("seed") if revealed else None,
        "draw_count": int(lottery.get("draw_count") or 0),
        "format": lottery.get("format") or "weighted_14",
        "odds": odds_rows,
        "reveal": reveal_rows,
        "revealed": bool(revealed),
        "notes": lottery.get("notes") or "Lottery odds are based on the saved season standings.",
    }


# What the screen reads of a picked player. Nothing else of his class record leaves the server: it holds his true
# potential, ceiling and current ability, which only the board's public numbers may stand for.
DRAFT_PICK_FIELDS = ("id", "name", "position", "age", "height_inches", "height", "draft_year", "source_team", "league",
                     "headshot_url", "archetype")


def without_unmade_names(news: list[dict[str, Any]], state: dict[str, Any]) -> list[dict[str, Any]]:
    """Draft trade news minus any reason that names the player of a pick not yet made (a three-team trade's reason names
    what the later buyer wants)."""
    pending = (state.get("draft") or {}).get("pending_draft_selections") or []
    unmade = [str((item.get("prospect") or {}).get("name") or "") for item in pending[int(state.get("current_index") or 0):]]
    return [{key: value for key, value in item.items()
             if key != "reason" or not any(name and name in str(value) for name in unmade)}
            for item in news]


def public_draft_result(result: dict[str, Any], save_path: Path) -> dict[str, Any]:
    """A pick's result without the engine's records (the new rookie's true numbers, the planned pick on the clock)."""
    out = {key: value for key, value in (result or {}).items()
           if key not in {"incoming_rookie", "transaction_log", "current_selection"}}
    told = [key for key in ("draft_trade_news", "presentation_events") if any("reason" in item for item in out.get(key) or [])]
    if told:
        state = load_save(save_path).get("draft_state") or {}
        for key in told:
            out[key] = without_unmade_names(out[key], state)
    return out


def clean_draft_order_item(item: dict[str, Any], teams: dict[str, dict[str, Any]], *, include_prospect: bool) -> dict[str, Any]:
    selection = item.get("selection") or {}
    team_id = selection.get("team_id") or (item.get("team") or {}).get("id")
    # A pick not yet made is named by its pick, not its selection: a selection's id ends in the planned player's name.
    result = {
        "id": (item.get("id") or selection.get("id")) if include_prospect else selection.get("pick_id"),
        "selection": {
            "id": selection.get("id") if include_prospect else selection.get("pick_id"),
            "pick_id": selection.get("pick_id"),
            "overall_pick": selection.get("overall_pick"),
            "round": selection.get("round") or (item.get("pick") or {}).get("round"),
            "team_id": team_id,
            "prospect_id": selection.get("prospect_id") if include_prospect else None,
        },
        "team": draft_team_ref(teams, team_id),
    }
    # Whose pick it was at the start (a pick another team traded you reads "via PHI").
    original = (item.get("pick") or {}).get("original_team_id")
    if original and original != team_id:
        result["via"] = draft_team_ref(teams, original)
    if include_prospect:
        prospect = item.get("prospect") or {}
        result["prospect"] = {key: prospect[key] for key in DRAFT_PICK_FIELDS if prospect.get(key) is not None}
        result["prospect"]["age"] = whole_prospect_age(prospect.get("age"))
        result["explanation"] = (item.get("decision") or {}).get("notes")
    return result


def draft_trade_sides(
    event: dict[str, Any], teams: dict[str, dict[str, Any]], picks: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """One draft-night trade as what each team got, in short labels: this draft's picks as "No. 7" with the player
    taken there, later picks as "2035 2nd (GSW)", players by name. The full wording (protections) is each label's title."""
    sides: dict[str, dict[str, Any]] = {}
    for transfer in (event.get("details") or {}).get("transfers") or []:
        to_team = str(transfer.get("to_team_id") or "")
        side = sides.setdefault(to_team, {"team": draft_team_ref(teams, to_team), "from": [], "assets": []})
        source = draft_team_ref(teams, transfer.get("from_team_id"))["abbrev"]
        if source not in side["from"]:
            side["from"].append(source)
        for asset in transfer.get("assets") or []:
            label = str(asset.get("label") or asset.get("name") or "")
            this_draft = picks.get(str(asset.get("id") or ""))
            if asset.get("kind") == "pick" and this_draft:
                short = f"No. {this_draft['overall_pick']}"
                player = this_draft.get("player")
            elif asset.get("kind") == "pick":
                original = draft_team_ref(teams, asset.get("original_team_id"))["abbrev"]
                short = f"{asset.get('season') or ''} {'1st' if int(asset.get('round') or 1) == 1 else '2nd'} ({original})".strip()
                player = None
            else:
                short, player = str(asset.get("name") or label), None
            side["assets"].append({"label": short, "player": player, "title": label})
    return list(sides.values())


def draft_headline_sides(
    headline: str, overall_pick: Any, teams: dict[str, dict[str, Any]], picks: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """A two-team draft-night trade from its headline ("Pick #13 (owned by CHA) for 2034 R1 PHI (own pick), Pick #34
    (owned by PHI)"): the team that now has the pick gets it, the team that gave it up gets the rest. These trades keep
    no list of transfers, so the headline is all there is. Swap and protection wording stays in the title."""
    import re

    text = str(headline or "")
    if " for " not in text or not overall_pick:
        return []
    given, received = text.split(" for ", 1)
    source = re.search(r"Pick #(\d+) \(owned by ([A-Z]{2,3})\)", given)
    if not source or int(source.group(1)) != int(overall_pick):
        return []
    by_abbrev = {str(team.get("abbrev") or ""): team_id for team_id, team in teams.items()}
    this_draft = {int(info["overall_pick"]): info for info in picks.values()}
    giver = by_abbrev.get(source.group(2), "team_" + source.group(2).lower())
    taken = this_draft.get(int(overall_pick)) or {}
    receiver = taken.get("team_id")
    assets: list[dict[str, Any]] = []
    listed: set[tuple[str, str]] = set()
    for match in re.finditer(r"Pick #(\d+)|(\d{4}) R([12])(?: ([A-Z]{2,3})\b)?", received):
        if match.group(1):
            info = this_draft.get(int(match.group(1))) or {}
            assets.append({"label": f"No. {match.group(1)}", "player": info.get("player"), "title": match.group(0)})
            continue
        year, round_, team = match.group(2), match.group(3), match.group(4)
        if (year, round_) in listed:
            continue   # the same pick's swap or protection wording, not a second pick
        listed.add((year, round_))
        word = "1st" if round_ == "1" else "2nd"
        assets.append({"label": f"{year} {word} ({team})" if team else f"{year} {word} swap", "player": None, "title": received.strip()})
    pick_label = {"label": f"No. {overall_pick}", "player": taken.get("player"), "title": given.replace("Trade completed: ", "")}
    return [
        {"team": draft_team_ref(teams, receiver), "from": [source.group(2)], "assets": [pick_label]},
        {"team": draft_team_ref(teams, giver), "from": [draft_team_ref(teams, receiver)["abbrev"]], "assets": assets},
    ]


def completed_draft_trade_recap(
    save: dict[str, Any], state: dict[str, Any], teams: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Return durable draft-night trade headlines after breaking-news queues drain, each with what every team got
    (from the trade's league event) when it can be found."""
    teams = teams or {}
    draft_date = str((save.get("state") or {}).get("current_date") or "")
    # This draft's picks by id: where each one fell and who was taken with it.
    pending = (state.get("draft") or {}).get("pending_draft_selections") or []
    done = int(state.get("current_index") or 0)
    picks: dict[str, dict[str, Any]] = {}
    for index, item in enumerate(pending):
        pick = item.get("pick") or {}
        overall = pick.get("overall_pick") or (item.get("selection") or {}).get("overall_pick")
        if pick.get("id") and overall:
            picks[str(pick["id"])] = {
                "overall_pick": overall, "player": (item.get("prospect") or {}).get("name") if index < done else None,
                "team_id": (item.get("selection") or {}).get("team_id") or pick.get("current_owner_team_id"),
                "label": f"{pick.get('draft_year') or ''} R{pick.get('round') or ''} {str(pick.get('original_team_id') or '').removeprefix('team_').upper()}",
            }
    by_overall = {info["overall_pick"]: pick_id for pick_id, info in picks.items()}
    events = [
        event for event in save.get("league_events", [])
        if event.get("kind") == "trade" and str(event.get("date") or "") == draft_date and (event.get("details") or {}).get("transfers")
    ]
    used: set[int] = set()

    def event_for(item: dict[str, Any]) -> dict[str, Any] | None:
        if (item.get("details") or {}).get("transfers"):
            return item
        pick_id = by_overall.get(item.get("overall_pick"))
        for index, event in enumerate(events):
            ids = {str(asset.get("id")) for transfer in event["details"]["transfers"] for asset in transfer.get("assets") or []}
            if index not in used and pick_id and pick_id in ids:
                used.add(index)
                return event
        return None
    candidates = [
        *(state.get("ai_draft_trade_history") or []),
        *(state.get("ai_draft_trade_news_queue") or []),
        *[
            event
            for event in save.get("league_events", [])
            if event.get("kind") == "trade" and str(event.get("date") or "") == draft_date
        ],
    ]
    recap: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in candidates:
        headline = str(item.get("headline") or "").strip()
        if not headline:
            continue
        key = str(item.get("proposal_id") or item.get("id") or headline)
        if key in seen or headline in seen:
            continue
        seen.update({key, headline})
        event = event_for(item)
        sides = draft_trade_sides(event, teams, picks) if event else draft_headline_sides(headline, item.get("overall_pick"), teams, picks)
        if event is None and sides:
            # A two-team trade's league event names the pick the long way ("2028 R1 CHA (own pick) for ..."): the
            # same trade, so not a second entry.
            label = (picks.get(by_overall.get(item.get("overall_pick")) or "") or {}).get("label") or ""
            twin = next((other for other in candidates if other is not item and other.get("kind") == "trade"
                         and str(other.get("headline") or "").startswith(f"Trade completed: {label} ")), None)
            if twin is not None:
                seen.add(str(twin.get("headline") or ""))
        if event is not None and event is not item:
            seen.add(str(event.get("headline") or ""))   # the same trade's league event: not a second entry
        elif event is item:
            index = next((i for i, other in enumerate(events) if other is item), None)
            if index in used:
                continue
            if index is not None:
                used.add(index)
        recap.append(
            {
                "id": item.get("id") or stable_id("draft_trade_recap", draft_date, headline),
                "date": item.get("date") or draft_date,
                "overall_pick": item.get("overall_pick"),
                "headline": headline,
                "reason": item.get("reason"),
                "proposal_id": item.get("proposal_id"),
                "sides": sides,
            }
        )
    return recap


PROSPECT_INJURY_AREA_LABELS = {
    "ankle_foot": "Ankle/foot", "knee": "Knee", "back_core": "Back/core", "shoulder_arm_hand": "Shoulder/arm/hand",
}


def prospect_medical_lookup(active: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Existing medical profiles keyed by prospect id (generated ones are rebuilt the same way the draft engine does)."""
    from .health import generated_prospect_medical_profile

    seeds = {str(c.get("season")): c.get("seed") or 0 for c in active.get("draft_classes", [])}
    lookup: dict[str, dict[str, Any]] = {}
    for prospect in active.get("draft_prospects", []):
        medical = prospect.get("medical_profile")
        if not medical and prospect.get("league") == "generated":
            medical = generated_prospect_medical_profile(prospect["id"], prospect["draft_year"], seeds.get(prospect["draft_year"], 0))
        if medical:
            lookup[str(prospect["id"])] = {**medical, "_prospect": prospect}
    return lookup


def prospect_injury_report(medical: dict[str, Any] | None, today: str | None = None) -> dict[str, Any]:
    """Split a prospect's medical profile into history, current injury and projected risk.

    Prospects without a medical profile (imported real prospects) report no data; nothing is invented.
    An injury whose return date is before `today` (ISO date) is no longer current; it is listed in history."""
    from .health import prospect_medical_penalty

    if not medical:
        return {"available": False}
    prospect = medical.get("_prospect") or {}
    profile = {key: value for key, value in medical.items() if key != "_prospect"}
    penalty = prospect_medical_penalty({"medical_profile": profile})
    label = "High" if penalty >= 4 else "Moderate" if penalty >= 1.5 else "Low"

    def area(row: dict[str, Any]) -> str:
        return PROSPECT_INJURY_AREA_LABELS.get(str(row.get("body_area") or ""), str(row.get("body_area") or "Unknown").replace("_", " ").title())

    history = [
        {"body_area": area(row), "severity": str(row.get("severity") or ""), "season": str(row.get("season") or ""), "status": str(row.get("status") or "")}
        for row in profile.get("major_prior_injuries") or []
    ]
    current = profile.get("current_injury")
    if current and today and str(current.get("return_date") or "9999") < str(today):
        history.append({"body_area": area(current), "severity": str(current.get("severity") or ""),
                        "season": str(current.get("start_date") or "")[:4], "status": f"returned {current.get('return_date')}"})
        current = None
    return {
        "available": True,
        "history": history,
        "current": ({"body_area": area(current), "severity": str(current.get("severity") or ""), "return_date": str(current.get("return_date") or "")} if current else None),
        "risk_label": label,
        "risk_penalty": penalty,
        "injury_prone": bool(profile.get("injury_prone")),
    }


def enrich_draft_board_scouting(
    active: dict[str, Any],
    save: dict[str, Any],
    team_id: str,
    board: dict[str, Any],
) -> dict[str, Any]:
    """Attach the same save-aware scouting read to every draft UI surface.

    Movement: change since the scouts' last monthly update when the board has one, else since the season's
    first board (prospect_preseason_ranks)."""
    from .play import prospect_scout_display, scouting_report_for

    medical_by_id = prospect_medical_lookup(active)
    today = (save.get("state") or {}).get("current_date")
    baselines = (save.get("prospect_preseason_ranks") or {}).get(f"{team_id}:{board.get('year')}", {})
    for entry in board.get("entries") or []:
        prospect = entry.get("prospect") or entry
        prospect["injury_report"] = prospect_injury_report(medical_by_id.get(str(prospect.get("id") or prospect.get("prospect_id"))), today)
        scout = prospect_scout_display(active, prospect, team_id, save)
        report = scouting_report_for(active, prospect.get("id") or prospect.get("prospect_id"), team_id, prospect=prospect)
        entry["scout_display"] = {**scout, **prospect_card_ratings(prospect, scout, report)}
        # PASS13: your scouting lead's February call, marked on the board as on his card.
        call = scout_calls.for_prospect(save, team_id, prospect.get("id") or prospect.get("prospect_id"))
        if call:
            entry["lead_call"] = {key: call.get(key) for key in ("lead_name", "league_rank", "made_on", "reason")}
        # The playstyle labels, now and at his peak (prospect_comps), for the boards' Style column.
        style = prospect_style_payload({"save": save}, active, prospect, report, scout.get("scouted_pct"))
        if style:
            entry["style"] = {"now": style["archetype"]["label"],
                              "peak": (style.get("archetype_peak") or {}).get("label"),
                              "peak_age": (style.get("archetype_peak") or {}).get("age")}
        baseline_rank = int(baselines.get(prospect.get("id")) or entry.get("season_start_rank") or entry.get("board_rank") or 999)
        entry["season_start_rank"] = baseline_rank
        if entry.get("scout_rank_change") is not None:
            entry["rank_change"] = int(entry["scout_rank_change"])
            entry["rank_change_basis"] = "month"
        else:
            entry["rank_change"] = baseline_rank - int(entry.get("board_rank") or baseline_rank)
            entry["rank_change_basis"] = "season"
    return board


def draft_lottery_seen(save: dict[str, Any], year: str, team_id: str) -> bool:
    """Whether this team's manager has opened the year's lottery. In a shared league it always counts as seen: members
    may not change the save with the reveal, so nobody can be held at the lottery."""
    if save.get("multiplayer_state"):
        return True
    return team_id in ((save.get("draft_lottery_seen") or {}).get(str(year)) or [])


def draft_started_for_year(state: dict[str, Any], year: str) -> bool:
    """Whether the save's draft room state belongs to this year's draft (last year's stays on the save)."""
    return (state.get("status") in {"in_progress", "completed"}
            and str(year) in {str(state.get("year") or ""), str(state.get("completed_year") or "")})


def draft_room_payload(
    canonical: dict[str, Any],
    save_path: Path,
    team_query: str,
    year: str,
    seed: int = 1,
    *,
    prepared_save: dict[str, Any] | None = None,
    prepared_active: dict[str, Any] | None = None,
    slim: bool = False,
    keep: bool = True,   # False for a turned-down action: it writes nothing
) -> dict[str, Any]:
    from .owner import user_team
    from .play import current_draft_selection, ensure_live_draft_state

    save = prepared_save if prepared_save is not None else ensure_league_save_defaults(load_save(save_path), canonical)
    phase = str((save.get("state") or {}).get("phase") or "")
    existing_state = save.get("draft_state") or {}
    # PASS2-1213 (draft smoothness): after an AI team's pick the page already holds the board (scouting columns, fit,
    # consensus), which does not change when another team picks, so it asks for a slim room: the order, the clock and
    # which prospects are gone, without rebuilding the league (canonical_with_save) or the whole board. The room says
    # "slim" so the page merges it into the one it has. A finished draft, or a draft not yet started, is never slim.
    slim = bool(
        slim
        and prepared_active is None
        and existing_state.get("year") == str(year)
        and existing_state.get("status") == "in_progress"
        and existing_state.get("draft")
        and int(existing_state.get("current_index") or 0) < len((existing_state["draft"].get("pending_draft_selections") or []))
    )
    active = prepared_active if prepared_active is not None else (canonical if slim else canonical_with_save(canonical, save))
    team = resolve_team(active, team_query)
    saved_order = (save.get("draft_orders") or {}).get(str(year)) or {}
    started = draft_started_for_year(existing_state, str(year))
    seen = draft_lottery_seen(save, str(year), team["id"])
    # LOTTERY-EVENT: the lottery is an event on its May date (the sim stops for it), so draft night opens on the board.
    # Before draft night the room shows the odds until the draw, then the drawn order to look back at.
    if phase != "draft" and not started:
        preview_order = saved_order or generate_draft_order(
            active,
            str(year),
            seed=int(seed),
            standings=save_standings_for_draft(canonical, save),
        )
        if not saved_order:
            annotate_lottery_odds_context(canonical, save, preview_order, active=active)
        lottery_revealed = bool(saved_order) and seen
        board = enrich_draft_board_scouting(
            active,
            save,
            team["id"],
            draft_board_report(active, team["abbrev"], str(year), limit=None),
        )
        return {
            "year": str(year),
            "team": team,
            "state": {
                "status": "locked_until_draft",
                "current_index": 0,
                "total_picks": 0,
                "phase": phase,
            },
            "current_selection": None,
            "next_user_selection": None,
            "presentation_stage": "reveal" if lottery_revealed else "odds",
            "lottery_seen": lottery_revealed,
            "lottery": draft_lottery_view(active, preview_order, str(year), revealed=lottery_revealed),
            "previous_picks": [],
            "upcoming": [],
            "upcoming_order": [],
            "draft_board": board,
            "board_context_team": team,
            "trade_news": [],
            "notes": "Review the lottery odds, reveal the saved order, then enter draft night.",
        }
    if (
        existing_state.get("year") == str(year)
        and existing_state.get("status") in {"in_progress", "completed"}
        and existing_state.get("draft")
    ):
        state = existing_state
    else:
        state = ensure_live_draft_state(canonical, save_path, str(year), seed)
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        active = canonical_with_save(canonical, save)
        team = resolve_team(active, team_query)
    current = current_draft_selection(state)
    pending = (state.get("draft") or {}).get("pending_draft_selections") or []
    index = int(state.get("current_index") or 0)
    teams = {item.get("id"): item for item in active.get("teams", [])}
    next_user = next(
        (
            item
            for item in pending[index:]
            if (item.get("selection") or {}).get("team_id") == team["id"]
        ),
        None,
    )
    board_team = team["abbrev"]
    on_clock = clean_draft_order_item(current, teams, include_prospect=False) if current else None
    trade_news = without_unmade_names(state.get("ai_draft_trade_news_queue") or [], state)
    previous_picks = [clean_draft_order_item(item, teams, include_prospect=True) for item in pending[:index]]
    upcoming_order = [clean_draft_order_item(item, teams, include_prospect=False) for item in pending[index:]]
    draft_timeline = []
    for timeline_index, item in enumerate(pending):
        row = clean_draft_order_item(item, teams, include_prospect=timeline_index < index)
        row["draft_status"] = "selected" if timeline_index < index else "current" if timeline_index == index else "upcoming"
        draft_timeline.append(row)
    drafted_by_prospect = {
        str((item.get("selection") or {}).get("prospect_id") or (item.get("prospect") or {}).get("id")): clean_draft_order_item(item, teams, include_prospect=True)
        for item in pending[:index]
        if (item.get("selection") or {}).get("prospect_id") or (item.get("prospect") or {}).get("id")
    }
    if slim:
        return {
            "year": str(year),
            "team": team,
            "slim": True,
            "presentation_stage": "draft",
            "state": {
                "status": state.get("status"),
                "current_index": index,
                "total_picks": len(pending),
                "applied_selection_ids": state.get("applied_selection_ids") or [],
            },
            "current_selection": on_clock,
            "current_pick_is_user_owned": bool(current and (current.get("selection") or {}).get("team_id") == team["id"]),
            "next_user_selection": clean_draft_order_item(next_user, teams, include_prospect=False) if next_user else None,
            "remaining_user_picks": [
                int((item.get("selection") or {}).get("overall_pick") or 0)
                for item in pending[index:]
                if (item.get("selection") or {}).get("team_id") == team["id"]
            ],
            "previous_picks": previous_picks,
            "upcoming": upcoming_order,
            "upcoming_order": upcoming_order,
            "draft_timeline": draft_timeline,
            # Only who is gone: the page marks these on the board it already holds.
            "drafted_prospects": [
                {"prospect_id": prospect_id,
                 "selected_pick": (row.get("selection") or {}).get("overall_pick"),
                 "selected_team": row.get("team")}
                for prospect_id, row in drafted_by_prospect.items()
            ],
            "board_context_team": team,
            "trade_news": trade_news,
            "trade_recap": [],
        }
    # PASS13: when the last pick is in, keep the night's ranks for your picks, once.
    if keep and (state.get("status") == "completed" or index >= len(pending)):
        if team["id"] == user_team(save) and draft_recap.record(active, save, team["id"], str(year)):
            write_save(save_path, save, restore_point=False)
    board = live_draft_board_report(active, save, team, str(year), state)
    for entry in board.get("entries") or []:
        prospect_id = str((entry.get("prospect") or {}).get("id") or (entry.get("prospect") or {}).get("prospect_id") or entry.get("prospect_id") or "")
        drafted = drafted_by_prospect.get(prospect_id)
        entry["draft_status"] = "drafted" if drafted else "available"
        if drafted:
            entry["selected_pick"] = (drafted.get("selection") or {}).get("overall_pick")
            entry["selected_team"] = drafted.get("team")
    # PASS13: what your board shows tonight, kept for the look-back.
    if keep and team["id"] == user_team(save) and draft_recap.remember(save, team["id"], str(year), board.get("entries") or []):
        write_save(save_path, save, restore_point=False)
    saved_order = (save.get("draft_orders") or {}).get(str(year)) or {}   # the live draft may just have written it
    draft_complete = state.get("status") == "completed" or index >= len(pending)
    return {
        "year": str(year),
        "team": team,
        "presentation_stage": "draft",
        "lottery": draft_lottery_view(active, saved_order, str(year), revealed=True) if saved_order else None,
        "state": {
            "status": "completed" if draft_complete else state.get("status"),
            "current_index": index,
            "total_picks": len(pending),
            "applied_selection_ids": state.get("applied_selection_ids") or [],
        },
        "current_selection": on_clock,
        "current_pick_is_user_owned": bool(current and (current.get("selection") or {}).get("team_id") == team["id"]),
        "next_user_selection": clean_draft_order_item(next_user, teams, include_prospect=False) if next_user else None,
        "remaining_user_picks": [
            int((item.get("selection") or {}).get("overall_pick") or 0)
            for item in pending[index:]
            if (item.get("selection") or {}).get("team_id") == team["id"]
        ],
        "previous_picks": previous_picks,
        "upcoming": upcoming_order,
        "upcoming_order": upcoming_order,
        "draft_timeline": draft_timeline,
        "draft_board": board,
        "board_context_team": team,
        "trade_news": trade_news,
        "trade_recap": completed_draft_trade_recap(save, state, teams) if draft_complete else [],
        "draft_classes": draft_recap.views(active, save, team["id"], save_path),
        "war_room": draft_war_room(active, save, team["id"], board),
    }


def draft_war_room(active: dict[str, Any], save: dict[str, Any], team_id: str, board: dict[str, Any]) -> dict[str, Any]:
    """PASS19, what the draft room's scouting lead works from beyond the board: who the lead is, each roster's thin
    spot (from the players on it, never a planned pick), and which prospects your leads called before tonight."""
    from .staff import as_seen, is_interim_staff, staff_grade

    for entry in board.get("entries") or []:
        prospect_id = str((entry.get("prospect") or {}).get("id") or entry.get("prospect_id") or "")
        if scout_calls.for_prospect(save, team_id, prospect_id):
            entry["called"] = True
    lead = next((slot for slot in save.get("staff_slots", []) if slot.get("team_id") == team_id
                 and slot.get("slot") == "scouting_lead" and not is_interim_staff(slot)), None)
    groups = {"PG": "guard", "SG": "guard", "G": "guard", "SF": "wing", "F": "wing", "PF": "big", "C": "big"}
    best: dict[str, dict[str, list[float]]] = {}
    for player in active.get("players", []):
        group = groups.get(str(player.get("position") or "").replace("/", "-").split("-")[0].upper())
        if not group or not player.get("team_id") or player.get("_inactive_player"):
            continue
        rating = float(player_display_attribute_summary(active, player["id"]).get("overall") or 0.0)
        best.setdefault(player["team_id"], {}).setdefault(group, []).append(rating)
    # A thin spot: a team whose two best at a group are among the league's eight weakest there.
    strength = {tid: {g: sum(sorted(rows.get(g, []), reverse=True)[:2]) / 2 for g in ("guard", "wing", "big")}
                for tid, rows in best.items()}
    weakest = {g: sorted(row[g] for row in strength.values())[min(7, len(strength) - 1)] for g in ("guard", "wing", "big")} \
        if strength else {}
    abbrevs = {team.get("id"): team.get("abbrev") for team in active.get("teams", [])}
    needs = {}
    for tid, row in strength.items():
        thin = [g for g in row if row[g] <= weakest[g]]
        if thin:
            needs[abbrevs.get(tid)] = min(thin, key=lambda g: row[g] - weakest[g])
    shown = as_seen(lead) if lead else None
    return {
        "lead": {key: shown.get(key) for key in ("id", "slot", "name", "headshot_url", "headshot_source")}
        | {"grade": round(float(staff_grade(shown)))} if shown else None,
        "needs": needs,
    }


def live_draft_board_report(
    active: dict[str, Any],
    save: dict[str, Any],
    team: dict[str, Any],
    year: str,
    state: dict[str, Any],
) -> dict[str, Any]:
    """The draft-night board: the user's scouts' final (June) board beside the league consensus, for the prospects
    in this draft. Same rows as before the draft; no hidden ratings, and Fit is the GM's need fit only."""
    from .draft_scouting import DRAFT_MONTH

    pending = ((state.get("draft") or {}).get("pending_draft_selections") or [])
    ids = {str((item.get("prospect") or {}).get("id") or (item.get("selection") or {}).get("prospect_id") or "")
           for item in pending}
    ids.discard("")
    try:
        board = draft_board_report(active, team["abbrev"], str(year), limit=None, month=DRAFT_MONTH)
    except (KeyError, ValueError):
        board = {"entries": []}
    entries = [entry for entry in board.get("entries") or [] if str((entry.get("prospect") or {}).get("id")) in ids]
    entries.sort(key=lambda item: (int(item.get("consensus_rank") or 999), int(item.get("board_rank") or 999)))
    return enrich_draft_board_scouting(
        active,
        save,
        team["id"],
        {"team": team, "year": year, "month": board.get("month"), "month_label": board.get("month_label"),
         "entry_count": len(entries), "entries": entries},
    )


def lottery_event_summary(active: dict[str, Any], save: dict[str, Any], order: dict[str, Any], year: str,
                          team: dict[str, Any], *, revealed: bool) -> dict[str, Any]:
    """LOTTERY-EVENT: what the lottery event shows: the odds card (or the drawn order), the date, and where the user's
    own first-round pick(s) landed once revealed."""
    from .offseason_calendar import lottery_date
    event = (save.get("draft_lottery_events") or {}).get(str(year)) or {}
    view = draft_lottery_view(active, order, str(year), revealed=revealed)
    yours = [row["pick"] for row in view.get("reveal") or [] if (row.get("owner_team") or {}).get("id") == team["id"]]
    in_field = any((row.get("team") or {}).get("id") == team["id"] for row in view.get("odds") or [])
    return {"year": str(year), "date": str(event.get("date") or lottery_date(int(year)).isoformat()),
            "team": team, "in_lottery": in_field, "your_picks": yours, "lottery": view,
            "phase": str((save.get("state") or {}).get("phase") or "")}


def draft_lottery_event_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """LOTTERY-EVENT: the waiting lottery event, before the choice (odds only). Opening it is draft_reveal_lottery
    with "event" set, for both buttons: the result is recorded the same way whether the reveal is watched or skipped."""
    save = normalized_read_save(canonical, save_path)
    pending = lottery_event_pending(save)
    if not pending:
        return {"status": "none"}
    year = pending["year"]
    order = (save.get("draft_orders") or {}).get(year) or {}
    active = canonical_with_save(canonical, save)
    team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    return {"status": "pending", "event": lottery_event_summary(active, save, order, year, team, revealed=False)}


def draft_reveal_lottery_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    year = str(payload.get("year") or current_draft_year(save))
    phase = str((save.get("state") or {}).get("phase") or "")
    saved_order = (save.get("draft_orders") or {}).get(year)
    # FA-REAL slice 2: the lottery is drawn in May; its reveal can be watched any time from the playoffs to the draft.
    # LOTTERY-EVENT: never drawn early. Before its date (the playoffs, play-in or regular season) there is nothing to
    # reveal yet; the draw here is only for a save that reached the summer without one.
    if not saved_order:
        if phase not in {"draft_lottery", "draft", "re_signing"}:
            from .offseason_calendar import lottery_date
            when = lottery_date(int(year)).isoformat()
            return {"status": "blocked", "notes": f"The {year} draft lottery is drawn on {when}."}
        saved_order = run_draft_lottery(canonical, save_path, year=year, seed=None, advance_to_draft=False)
    revealed_save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, revealed_save)
    team = resolve_team(active, str(payload.get("team") or user_team_abbrev(canonical, save_path)))
    first_viewing = not draft_lottery_seen(revealed_save, year, team["id"])
    event_waiting = lottery_event_pending(revealed_save) is not None
    if (first_viewing or event_waiting) and not revealed_save.get("multiplayer_state"):
        mark_lottery_event_seen(revealed_save, year, team["id"])
        write_save(save_path, revealed_save)
        invalidate_read_cache(save_path)
    if payload.get("event"):
        # The lottery event (watch or skip): the drawn order and the user's team, without the draft board.
        return {"status": "revealed", "first_viewing": first_viewing,
                "event": lottery_event_summary(active, revealed_save, saved_order, year, team, revealed=True)}
    room = {
        "year": year,
        "team": team,
        "presentation_stage": "reveal",
        "lottery_seen": True,
        "lottery": draft_lottery_view(active, saved_order, year, revealed=True),
        "state": {
            "status": "lottery_revealed",
            "current_index": 0,
            "total_picks": int(saved_order.get("pick_count") or len(saved_order.get("draft_order") or [])),
            "phase": str((revealed_save.get("state") or {}).get("phase") or "draft"),
        },
        "current_selection": None,
        "next_user_selection": None,
        "previous_picks": [],
        "upcoming": [],
        "upcoming_order": [],
        "draft_board": enrich_draft_board_scouting(
            active,
            revealed_save,
            team["id"],
            draft_board_report(active, team["abbrev"], year, limit=None),
        ),
        "board_context_team": team,
        "trade_news": [],
    }
    return {"status": "revealed", "lottery": room["lottery"], "room": room, "first_viewing": first_viewing}


def draft_action_rejection(canonical: dict[str, Any], save: dict[str, Any], team: str, year: str, *, prospect_id: str | None = None, user_pick: bool | None = None) -> dict[str, Any] | None:
    """Reject consumed live picks before draft preparation can write a save."""
    from .draft import draft_selection_rejection

    state = save.get("draft_state") or {}
    if str(state.get("year") or "") != year:
        return None
    queue = (state.get("draft") or {}).get("pending_draft_selections") or []
    index = int(state.get("current_index") or 0)
    if index >= len(queue):
        return None
    candidate = deepcopy(queue[index])
    order = ((save.get("draft_orders") or {}).get(year) or {}).get("draft_order") or []
    slots = [int((item.get("selection") or {}).get("overall_pick") or i + 1) for i, item in enumerate(queue)]
    if len(queue) == len(order) and slots != sorted(int(row.get("overall_pick") or 0) for row in order):
        from .play import draft_pick_identity, saved_order_pending_slots

        mapped = saved_order_pending_slots(queue, order, index)
        row = next(row for row in order if mapped.get(int(row.get("overall_pick") or 0)) is queue[index])
        owner = row.get("current_owner_team_id") or row.get("owner_team_id")
        identity = draft_pick_identity(row)
        candidate.setdefault("selection", {}).update(pick_id=identity, overall_pick=int(row["overall_pick"]), team_id=owner)
        candidate.setdefault("pick", {}).update(id=identity, current_owner_team_id=owner)
    # BUG-BATCH: a consumed pick or prospect is turned down whoever is on the clock. This used to skip the check when
    # the request's pick owner did not match the action (a duplicate sent on another team's pick): the live draft
    # then re-synced pick owners, wrote the save, and only afterwards found the request stale. (The prospect the
    # user chose only counts when the action is theirs to make; otherwise the "not your pick" answer follows.)
    selection = candidate.get("selection") or candidate
    is_user_pick = selection.get("team_id") == resolve_team(canonical, team)["id"]
    if user_pick is not None and user_pick != is_user_pick:
        prospect_id = None
    if prospect_id:
        selection["prospect_id"] = prospect_id
        if candidate.get("selection"):
            candidate["prospect"] = {"id": prospect_id}
    return draft_selection_rejection(save, candidate)


def draft_apply_current_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    from .draft import load_draft_application_save
    from .play import apply_current_draft_selection, current_draft_selection, ensure_live_draft_state, live_draft_maintenance, select_current_draft_prospect
    from .transactions import with_transaction_context

    team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    save = ensure_league_save_defaults(load_draft_application_save(save_path), canonical)
    year = str(payload.get("year") or current_draft_year(save))
    seed = int(payload.get("seed") or 1)
    rejection = draft_action_rejection(canonical, save, team, year, prospect_id=str(payload.get("prospect_id") or ""), user_pick=True)
    if rejection:
        return {"status": rejection["status"], "result": rejection, "room": draft_room_payload(canonical, save_path, team, year, seed, prepared_save=save, keep=False)}
    if str((save.get("state") or {}).get("phase") or "") != "draft" and (save.get("draft_state") or {}).get("status") not in {"in_progress", "completed"}:
        return {"status": "blocked", "notes": "Draft controls unlock during the draft phase.", "room": draft_room_payload(canonical, save_path, team, year, seed, keep=False)}
    # Your own pick: one load and one league build serve the whole action, and one write (with its restore point) records the
    # choice, the upkeep and the pick (it used to write twice, a restore point each). PASS2-1213.
    held = save.get("draft_state") or {}
    live = bool(held.get("draft") and held.get("year") == year and held.get("status") in {"in_progress", "completed"})
    changed, plain_active = live_draft_maintenance(canonical, save, year) if live else (False, None)
    state = save["draft_state"] if live else ensure_live_draft_state(canonical, save_path, year, seed)
    current = current_draft_selection(state)
    user_team = resolve_team(canonical, team)   # only the team's id is needed: no second load of the save and the league
    def leave(reply: dict[str, Any]) -> dict[str, Any]:
        if live and changed:
            write_save(save_path, save)
        return reply
    if not current:
        return leave({"status": "completed", "room": draft_room_payload(canonical, save_path, team, year, seed)})
    if (current.get("selection") or {}).get("team_id") != user_team["id"]:
        return leave({"status": "blocked", "notes": "Use Sim Current Pick while an AI team is on the clock.", "room": draft_room_payload(canonical, save_path, team, year, seed, keep=False)})
    prospect_id = str(payload.get("prospect_id") or "")
    if not prospect_id:
        return leave({"status": "blocked", "notes": "Select an available prospect before making your pick.", "room": draft_room_payload(canonical, save_path, team, year, seed, keep=False)})
    if live:
        current = select_current_draft_prospect(save_path, prospect_id, prepared_save=save, write=False)
        if not current:
            return leave({"status": "blocked", "notes": "That prospect is no longer available.", "room": draft_room_payload(canonical, save_path, team, year, seed, keep=False)})
        active = with_transaction_context(plain_active if plain_active is not None else canonical_with_save(canonical, save))
        result = apply_current_draft_selection(save_path, current, canonical=canonical, user_team=team, seed=seed,
                                               prepared_save=save, prepared_active=active, write_anyway=True)
    else:
        current = select_current_draft_prospect(save_path, prospect_id)
        if not current:
            return {"status": "blocked", "notes": "That prospect is no longer available.", "room": draft_room_payload(canonical, save_path, team, year, seed, keep=False)}
        result = apply_current_draft_selection(save_path, current, canonical=canonical, user_team=team, seed=seed)
    return {"status": result.get("status"), "result": public_draft_result(result, save_path), "room": draft_room_payload(canonical, save_path, team, year, seed)}


def draft_owners_changed(save: dict[str, Any]) -> bool:
    """A pick still to be made was traded since the live draft last looked (a trade made in the Trade Room), so the room
    must show its new owner, who chooses from its own board."""
    state = save.get("draft_state") or {}
    overrides = save.get("draft_pick_overrides") or {}
    pending = (state.get("draft") or {}).get("pending_draft_selections") or []
    for item in pending[int(state.get("current_index") or 0):]:
        selection = item.get("selection") or {}
        owner = overrides.get(selection.get("pick_id"))
        if owner and owner != "used_draft_pick" and owner != selection.get("team_id"):
            return True
    return False


def draft_offer_card(active: dict[str, Any], teams: dict[str, dict[str, Any]], option: dict[str, Any],
                     up: bool = False) -> dict[str, Any]:
    """One offer as the draft room shows it: the other team, the pick you would move to, what you give and get. Who
    is likely gone by then the page works out from its own board (no prospect is named here)."""
    proposal = option["candidate"]["proposal"]
    lower = option.get("lower_pick") or {}
    target = int(option.get("target_overall") or 0)

    def labels(assets: list[dict[str, Any]], skip: str | None) -> list[dict[str, str]]:
        found = []
        for asset in assets or []:
            pick = pick_by_id(active, asset.get("id") or asset.get("value")) or {}
            if pick.get("id") == skip:
                continue
            shown = draft_asset_pick_payload(active, pick, "neutral")
            note = ("swap" if (shown.get("pick_presentation") or {}).get("is_swap") else
                    "protected" if shown.get("protection_summary") else
                    "conditions" if shown.get("has_conditions") else "")
            if pick.get("overall_pick"):
                label = f"No. {pick['overall_pick']}"
            else:
                round_name = "1st" if int(pick.get("round") or 1) == 1 else "2nd"
                label = f"{pick.get('season')} {round_name} {shown.get('original_team_abbrev')}"
            found.append({"label": label + (f", {note}" if note else ""), "title": shown.get("label")})
        return found

    # from_assets leave the proposal's first team: you when moving down, the seller when moving up.
    mine, theirs = (proposal.get("to_assets"), proposal.get("from_assets")) if up else \
        (proposal.get("from_assets"), proposal.get("to_assets"))
    card = {"id": proposal["id"], "team": draft_team_ref(teams, proposal.get("from_team_id" if up else "to_team_id")),
            "moves_to": target if up else lower.get("overall_pick"),
            "gets": labels(theirs, None if up else lower.get("id")),
            "gives": labels(mine, None),
            "give": [asset.get("id") or asset.get("value") for asset in mine or []],
            "get": [asset.get("id") or asset.get("value") for asset in theirs or []]}
    return card


def draft_offer_options(active: dict[str, Any], save: dict[str, Any], payload: dict[str, Any]) -> list[dict[str, Any]]:
    """The offers a Trade up or Trade down press asks for (the same search when one is accepted)."""
    from .play import draft_night_league, draft_user_trade_offers, draft_user_trade_up_offers
    seed = int(payload.get("seed", 7))
    # The team asking (in a shared league each manager trades only its own picks).
    mine = resolve_team(active, str(payload.get("team")))["id"] if payload.get("team") else ""
    if str(payload.get("direction") or "down") == "up":
        return draft_user_trade_up_offers(active, save, seed, int(payload.get("target") or 0), team_id=mine)
    return draft_user_trade_offers(active, save, seed, later=bool(payload.get("later")),
                                   target=int(payload.get("target") or 0), team_id=mine)


def draft_offers_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Trade offers for the draft room's two buttons. A read, asked for after the board is on screen."""
    from .play import draft_night_league

    context = dashboard_read_context(canonical, save_path)
    up = str(payload.get("direction") or "down") == "up"
    with _context_build_lock(context):
        save = context["save"]
        active = transaction_read_active(context)
        options = draft_offer_options(active, save, payload)
        teams = {team["id"]: team for team in active.get("teams", [])}
        shown = draft_night_league(active, save.get("draft_state") or {})
        offers = [draft_offer_card(shown, teams, option, up) for option in options]
    state = save.get("draft_state") or {}
    return {"status": "ready", "current_index": state.get("current_index"), "offers": offers}


def draft_accept_offer_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    from .play import accept_draft_user_offer, live_draft_maintenance
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    year = str((save.get("draft_state") or {}).get("year") or "")
    live_draft_maintenance(canonical, save, year)
    active = with_transaction_context(canonical_with_save(canonical, save))
    result = accept_draft_user_offer(canonical, save, active, int(payload.get("seed", 7)), str(payload.get("offer_id") or ""),
                                     offers=draft_offer_options(active, save, payload))
    if result.get("status") == "accepted":
        write_save(save_path, save)
    team = str(payload.get("team") or save.get("user", {}).get("team_abbrev") or "")
    return {**result, "room": draft_room_payload(canonical, save_path, team, year, int(payload.get("seed", 7)))}


def draft_sim_current_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """An AI team's pick. One save load and one league build serve the whole action (PASS2-1213): the draft's upkeep, the
    AI draft-trade check and the pick all work on the same copy, written once, without a restore point (nobody rolls
    back to one AI pick; the restore point from the start of the draft night and the one at your own pick stay)."""
    from .draft import load_draft_application_save
    from .play import apply_current_draft_selection, current_draft_selection, ensure_live_draft_state, live_draft_maintenance
    from .transactions import with_transaction_context

    team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    save = ensure_league_save_defaults(load_draft_application_save(save_path), canonical)
    year = str(payload.get("year") or current_draft_year(save))
    seed = int(payload.get("seed") or 1)
    rejection = draft_action_rejection(canonical, save, team, year, user_pick=False)
    if rejection:
        return {"status": rejection["status"], "result": rejection, "room": draft_room_payload(canonical, save_path, team, year, seed, prepared_save=save, keep=False)}
    if str((save.get("state") or {}).get("phase") or "") != "draft" and (save.get("draft_state") or {}).get("status") not in {"in_progress", "completed"}:
        return {"status": "blocked", "notes": "Draft controls unlock during the draft phase.", "room": draft_room_payload(canonical, save_path, team, year, seed, keep=False)}
    held = save.get("draft_state") or {}
    live = bool(held.get("draft") and held.get("year") == year and held.get("status") in {"in_progress", "completed"})
    changed, plain_active = live_draft_maintenance(canonical, save, year) if live else (False, None)
    state = save["draft_state"] if live else ensure_live_draft_state(canonical, save_path, year, seed)
    current = current_draft_selection(state)
    user_team = resolve_team(canonical, team)   # only the team's id is needed
    if not current or (current.get("selection") or {}).get("team_id") == user_team["id"]:
        if live and changed:
            write_save(save_path, save, restore_point=False)
        if not current:
            return {"status": "completed", "room": draft_room_payload(canonical, save_path, team, year, seed)}
        return {"status": "blocked", "notes": "Choose a prospect while your team is on the clock.", "room": draft_room_payload(canonical, save_path, team, year, seed, keep=False)}
    if live:
        active = with_transaction_context(plain_active if plain_active is not None else canonical_with_save(canonical, save))
        result = apply_current_draft_selection(save_path, current, canonical=canonical, user_team=team, seed=seed,
                                               restore_point=False, prepared_save=save, prepared_active=active, write_anyway=changed)
    else:
        result = apply_current_draft_selection(save_path, current, canonical=canonical, user_team=team, seed=seed, restore_point=False)
    slim = bool(payload.get("slim_room"))
    # The save as just written is the one the slim room reads (the order and the clock): no third load.
    return {"status": result.get("status"), "result": public_draft_result(result, save_path),
            "room": draft_room_payload(canonical, save_path, team, year, seed, slim=slim, prepared_save=save if (live and slim) else None)}


def draft_sim_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any], mode: str) -> dict[str, Any]:
    from .draft import load_draft_application_save
    from .play import ensure_live_draft_state, sim_entire_draft, sim_to_next_user_pick

    team = str(payload.get("team") or user_team_abbrev(canonical, save_path))
    save = ensure_league_save_defaults(load_draft_application_save(save_path), canonical)
    year = str(payload.get("year") or current_draft_year(save))
    seed = int(payload.get("seed") or 1)
    rejection = draft_action_rejection(canonical, save, team, year)
    if rejection:
        return {"status": rejection["status"], "result": rejection, "room": draft_room_payload(canonical, save_path, team, year, seed, prepared_save=save, keep=False)}
    if str((save.get("state") or {}).get("phase") or "") != "draft" and (save.get("draft_state") or {}).get("status") not in {"in_progress", "completed"}:
        return {"status": "blocked", "notes": "Draft controls unlock during the draft phase.", "room": draft_room_payload(canonical, save_path, team, year, seed, keep=False)}
    # A running draft whose traits are filled needs no upkeep pass here: the sim below does the same upkeep on the copy it
    # loads (one load fewer, PASS2-1213). Anything else still goes through ensure_live_draft_state.
    held = save.get("draft_state") or {}
    running = bool(held.get("draft") and held.get("year") == year and held.get("status") in {"in_progress", "completed"}
                   and (held["draft"].get("draft_prospect_traits") or held.get("status") != "in_progress"))
    if not running:
        ensure_live_draft_state(canonical, save_path, year, seed)
    result = sim_entire_draft(save_path, canonical=canonical, user_team=team, seed=seed) if mode == "all" else sim_to_next_user_pick(canonical, save_path, team, seed=seed)
    from .save_recovery import headless_run
    if headless_run():   # a scripted run never shows the draft room
        return {"status": "simulated", "result": public_draft_result(result, save_path), "room": {}}
    return {"status": "simulated", "result": public_draft_result(result, save_path), "room": draft_room_payload(canonical, save_path, team, year, seed, slim=bool(payload.get("slim_room")))}


def playoff_room_payload(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    picture = playoff_picture(canonical, save_path, prepared_save=save)
    teams = {team["id"]: team for team in canonical.get("teams", [])}

    def team_ref(team_id: str | None) -> dict[str, Any] | None:
        if not team_id:
            return None
        team = teams.get(team_id)
        return {"id": team_id, "abbrev": team.get("abbrev", team_id) if team else team_id, "name": team.get("name") if team else team_id}

    state = dict(initialize_postseason(canonical, save, save_path, int(save.get("meta", {}).get("seed") or 1)))
    repair_unplayed_playoff_round(state)
    playoff_games = {
        str(game.get("externalGameId") or ""): game
        for game in state.get("games", []) or []
        if game.get("externalGameId")
    }
    game_results = {
        str(result.get("game_id") or ""): result
        for result in [*save.get("game_result_summaries", []), *save.get("game_results", [])]
        if result.get("game_id")
    }

    def series_game_row(game_id: str) -> dict[str, Any]:
        game = playoff_games.get(game_id, {})
        result = game_results.get(game_id, {})
        return {
            "game_id": game_id,
            "date": game.get("gameDate"),
            "away_team": team_ref(result.get("away_team_id") or game.get("away_team_id")),
            "home_team": team_ref(result.get("home_team_id") or game.get("home_team_id")),
            "away_score": result.get("away_score"),
            "home_score": result.get("home_score"),
        }

    from .rivalries import Rivalries
    try:
        history = Rivalries(game_resource_root(), save, list(canonical.get("teams") or []), save_path)
    except Exception as exc:  # noqa: BLE001 - the bracket is drawn without the rematch lines
        print(f"rivalries unavailable: {exc!r}", file=sys.stderr)
        history = None
    series_rows = []
    display_series = list(state.get("series") or [])
    if state.get("round") == "play_in":
        for conference, locked in state.get("locked_seeds", {}).items():
            qualifiers = state.get("play_in", {}).get(conference, {})
            seeds = {**locked, "7": qualifiers.get("seed_7_team_id"), "8": qualifiers.get("seed_8_team_id")}
            for high, low in (("1", "8"), ("4", "5"), ("3", "6"), ("2", "7")):
                display_series.append({"id":f"preview:{conference}:{high}", "conference":conference,
                    "round":"first_round", "team_ids":[seeds.get(high), seeds.get(low)], "wins":{},
                    "pending_seed":low if not seeds.get(low) else None, "game_ids":[]})
    for series in display_series:
        team_ids = list(series.get("team_ids") or [])
        wins = series.get("wins") or {}
        game_ids = list(dict.fromkeys(str(game_id) for game_id in series.get("game_ids", []) or [] if game_id))
        game_ids.sort(key=lambda game_id: (str(playoff_games.get(game_id, {}).get("gameDate") or ""), game_id))
        series_rows.append(
            {
                **series,
                "game_ids": game_ids,
                "games": [series_game_row(game_id) for game_id in game_ids],
                "rematch": (history.rematch_line(str(team_ids[0]), str(team_ids[1]), int(state.get("year") or history.season_year))
                            if history and len(team_ids) == 2 and all(team_ids) else None),
                "teams": [team_ref(team_id) for team_id in team_ids],
                "score": [int(wins.get(team_id, 0)) for team_id in team_ids],
                "winner": team_ref(series.get("winner_team_id")),
            }
        )
    # PASS15: one line a series about a surprising lower seed (playoff_surprises), from games played; worked out once a day.
    from .playoff_surprises import save_lines
    try:
        surprises = save_lines(save_path, save, series_rows, teams)
    except Exception as exc:  # noqa: BLE001 - the bracket is drawn without the lines
        print(f"playoff surprises unavailable: {exc!r}", file=sys.stderr)
        surprises = {}
    for row in series_rows:
        found = surprises.get(str(row.get("id")))
        if found:
            team = teams.get(found["team_id"]) or {}
            row["surprise"] = {"text": found["text"], "abbrev": team.get("abbrev") or ""}
    display_play_in = state.get("play_in") or {
        conference: {"status":"not_recorded", "teams":{str(row["seed"]):row["team_id"] for row in rows if 7 <= row["seed"] <= 10}, "games":[]}
        for conference, rows in picture.get("picture", {}).items()
    }
    if not state.get("play_in"):
        for conference, payload in display_play_in.items():
            first = [s for s in state.get("series", []) if s.get("conference") == conference and s.get("round") == "first_round"]
            slots = {s.get("bracket_slot", i):s for i, s in enumerate(first)}
            for seed, slot in ((8, 0), (7, 3)):
                source = slots.get(slot, {})
                ids = source.get("team_ids") or []
                qualifier = source.get("lower_seed_team_id") or (ids[1] if len(ids) > 1 else None)
                if qualifier:
                    payload["teams"][str(seed)] = qualifier
                    payload[f"seed_{seed}_team_id"] = qualifier
    return {
        "current_date": save.get("state", {}).get("current_date"),
        "phase": save.get("state", {}).get("phase"),
        "status": state.get("status") or "picture",
        "round": state.get("round") or "picture",
        "champion": team_ref(state.get("champion_team_id")),
        "picture": picture.get("picture", {}),
        "playoff_state": state,
        "series": series_rows,
        "play_in": {conference: {**payload, "teams": {seed:team_ref(team_id) for seed, team_id in payload.get("teams", {}).items()},
            "games":[series_game_row(str(game_id)) for game_id in payload.get("games", [])]}
            for conference, payload in display_play_in.items()},
        "games": state.get("games") or [],
    }


def playoff_matchup(canonical: dict[str, Any], save: dict[str, Any]) -> dict[str, Any] | None:
    """The bracket's next matchup for the user's team: both starting fives in slot order with this season's averages.
    While the opponent is unknown, who it can be, with their fives when there are two or fewer. None once it is out,
    champion, or never made it."""
    from .rotation_plans import healthy_five, playoff_wait, pregame

    team_id = (save.get("meta") or {}).get("user_team_id")
    if not team_id or (save.get("playoff_state") or {}).get("status") == "completed":
        return None
    try:
        active = canonical_with_save(canonical, save)
        view = pregame(game_resource_root(), active, save, team_id, opponent_five=True)
    except Exception as exc:  # noqa: BLE001 - the bracket is drawn without the matchup
        print(f"playoff matchup unavailable: {exc!r}", file=sys.stderr)
        return None
    if not view:
        return None
    game = view["game"]
    players = {player["id"]: player for player in active.get("players", [])}
    totals = save.get("player_season_stats", {})

    def row(pid: str) -> dict[str, Any]:
        player = players.get(pid) or {}
        stats = totals.get(pid) or {}
        return {"id": pid, "name": player.get("name"), "headshot_url": player.get("headshot_url"),
                **{key: per_game_stat(stats, key) for key in ("points", "rebounds", "assists")}}

    mine = [row(pid) for pid in view["five"]]
    if game.get("waiting"):
        candidates = (playoff_wait(save, team_id) or {}).get("candidates") or []
        if len(candidates) > 2:
            return {"waiting": game["waiting"]}
        abbrevs = {team["id"]: team.get("abbrev") for team in active.get("teams", [])}
        day = str((save.get("state") or {}).get("current_date") or "")[:10]
        return {"waiting": game["waiting"], "mine": mine, "rivals": [
            {"team": abbrevs.get(other), "five": [row(pid) for pid in healthy_five(active, save, other, day)]}
            for other in candidates]}

    return {"opponent": game.get("opponent"), "home": game.get("home"), "date": game.get("date"),
            "mine": mine, "theirs": [row(pid) for pid in view.get("opponent_five") or []]}


def postseason_team_ids(state: dict[str, Any]) -> tuple[set[str], set[str]]:
    """Every team in this postseason, and the ones not yet eliminated (series losers and play-in teams that did
    not qualify are out)."""
    teams: set[str] = set()
    eliminated: set[str] = set()
    for series in state.get("series") or []:
        ids = {str(team_id) for team_id in series.get("team_ids") or [] if team_id}
        teams |= ids
        winner = series.get("winner_team_id")
        if winner:
            eliminated |= ids - {str(winner)}
    for seeds in (state.get("locked_seeds") or {}).values():
        teams |= {str(team_id) for team_id in seeds.values() if team_id}
    for play_in in (state.get("play_in") or {}).values():
        entrants = {str(team_id) for team_id in (play_in.get("teams") or {}).values() if team_id}
        teams |= entrants
        if play_in.get("status") == "completed":
            eliminated |= entrants - {str(play_in.get("seed_7_team_id")), str(play_in.get("seed_8_team_id"))}
    champion = state.get("champion_team_id")
    alive = {str(champion)} if champion else teams - eliminated
    return teams, alive


def playoff_leaders_payload(canonical: dict[str, Any], save_path: Path, *, stat: str = "points", limit: int = 10) -> dict[str, Any]:
    """The Playoff Stats table: every player on a postseason team is listed, with a zero line until his first playoff
    game, so the table is full before Game 1."""
    context = dashboard_read_context(canonical, save_path)
    teams, _alive = postseason_team_ids(context["save"].get("playoff_state") or {})
    roster = [player for player in context["active"].get("players", []) if player.get("team_id") in teams]
    return playoff_leaders(canonical, save_path, stat=stat, limit=limit, include_players=roster)


def playoff_health_row(health_state: dict[str, Any] | None, current_date: str | None) -> dict[str, Any] | None:
    """One player's injury-report line (out, or back but rusty / on a minutes limit); None when he is fine. The same
    fields the Minutes + Availability card and the player card show."""
    from .sim import rust_display
    if not health_state:
        return None
    out = str(health_state.get("availability_status") or "active") != "active"
    label = player_health_label(health_state, current_date)
    rust = {} if out else rust_display(health_state)
    returning = not out and (float(rust.get("rust_penalty") or 0) >= 0.1 or float(rust.get("minutes_limit_pct") or 100) < 100)
    if not out and not returning:
        return None
    days_left = label.get("days_left")
    return {
        "status": "out" if out else "returning",
        "injury": (label.get("diagnosis") or str(label.get("severity") or "").replace("_", " ")) if out else None,
        "severity": label.get("severity") if out else None,
        "return_date": health_state.get("return_date") if out else None,
        "days_left": days_left if out else None,
        "games_estimate": (max(1, round(days_left / 2.4)) if out and days_left is not None
                           and label.get("schedule") != "unknown" else None),   # Pass 4: no count in the summer
        "games_missed": int(health_state.get("games_missed") or 0),
        "rust_penalty": rust.get("rust_penalty"),
        "rust_games": rust.get("rust_games"),
        "minutes_limit_pct": rust.get("minutes_limit_pct"),
        "minutes_limit_games": rust.get("minutes_limit_games"),
    }


def playoff_injuries_payload(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    """Playoff Injuries card: players on teams still in the postseason who are out injured, or back but still rusty
    or on a minutes limit. Only the engine's own health state (the same fields the Minutes + Availability card and
    the player card show); ratings are the displayed OVR/OFF/DEF. "roster" is who is on those teams (name, team,
    ratings), so the browser can add a player to the report as the sim injures him."""
    context = dashboard_read_context(canonical, save_path)
    save, active = context["save"], context["active"]
    state = save.get("playoff_state") or {}
    current_date = save.get("state", {}).get("current_date")
    user_team_id = save.get("meta", {}).get("user_team_id")
    _teams, alive = postseason_team_ids(state)
    teams = {team["id"]: team for team in active.get("teams", [])}
    health = {row.get("player_id"): row for row in save.get("health_states", [])}
    rows = []
    roster = {}
    for player in active.get("players", []):
        team_id = player.get("team_id")
        if team_id not in alive:
            continue
        attrs = player_display_attribute_summary(active, player["id"])
        identity = {
            "player_id": player["id"],
            "name": player.get("name"),
            "headshot_url": player.get("headshot_url"),
            "team_id": team_id,
            "team_abbrev": (teams.get(team_id) or {}).get("abbrev", team_id),
            "position": compact_position(player.get("position")),
            "overall": attrs.get("overall"),
            "offense": attrs.get("offense"),
            "defense": attrs.get("defense"),
            "user_team": team_id == user_team_id,
        }
        roster[player["id"]] = identity
        line = playoff_health_row(health.get(player["id"]), current_date)
        if line:
            rows.append({**identity, **line})
    rows.sort(key=lambda row: (-(float(row.get("overall") or 0)), str(row.get("name") or "")))
    return {
        "as_of": current_date,
        "round": state.get("round"),
        "user_team_id": user_team_id,
        "teams_alive": sorted(alive),
        "players": rows,
        "roster": roster,
    }


def playoff_progress_tables(save: dict[str, Any]) -> dict[str, Any]:
    """What the playoff tables need to move during a sim: each player's playoff line so far, the injury report's
    health lines, and who is still alive. Sent with the end-of-day postseason event; never saved."""
    state = save.get("playoff_state") or {}
    _teams, alive = postseason_team_ids(state)
    current_date = save.get("state", {}).get("current_date")
    stats = [{"player_id": player_id, **playoff_stat_line(totals)}
             for player_id, totals in (save.get("playoff_player_stats") or {}).items()]
    health = []
    for health_state in save.get("health_states", []):
        line = playoff_health_row(health_state, current_date)
        if line:
            health.append({"player_id": health_state.get("player_id"), **line})
    return {"stats": stats, "health": health, "teams_alive": sorted(alive), "round": state.get("round")}


def simulate_playoff_action(canonical: dict[str, Any], save_path: Path, root: Path, seed: int, mode: str, *, hold_postseason: bool = False) -> dict[str, Any]:
    if mode == "all":
        result: dict[str, Any] = {"status": "not_started"}
        for _ in range(8):
            result = simulate_playoff_round(canonical, save_path, seed=seed, root=root, advance_to_offseason=not hold_postseason)
            playoff_state = result.get("playoff_state") or {}
            if simulation_stop_requested() or result.get("lottery_stop") or playoff_state.get("status") == "completed":
                break
    elif mode == "round":
        result = simulate_playoff_round(canonical, save_path, seed=seed, root=root, advance_to_offseason=not hold_postseason)
    else:
        result = simulate_next_playoff_game(canonical, save_path, seed=seed, root=root, advance_to_offseason=not hold_postseason)
    lottery_stop = bool(result.get("lottery_stop"))   # LOTTERY-EVENT: stopped on the lottery day
    status = "stopped" if simulation_stop_requested() else "draft_lottery" if lottery_stop else result.get("status") or "simulated"
    return {"status": status, "lottery_stop": lottery_stop, "result": result, "room": playoff_room_payload(canonical, save_path)}


def trade_presentation_context(canonical: dict[str, Any], save: dict[str, Any]) -> dict[str, Any]:
    """Share inexpensive identity/evidence lookups across an entire offer list."""
    return {
        "players": {str(row["id"]): row for row in canonical.get("players", [])},
        "teams": {str(row["id"]): row for row in canonical.get("teams", [])},
        "valuations": {str(row.get("player_id")): row for row in canonical.get("player_asset_valuations", [])},
        "health": {str(row.get("player_id")): row for row in save.get("health_states", [])},
        "player_evidence": {},
        "team_caps": {},
        "team_phases": {str(row.get("team_id")): str(row.get("phase") or "balanced") for row in canonical.get("team_strategic_states", [])},
    }


def enhance_trade_candidate(
    canonical: dict[str, Any],
    candidate: dict[str, Any],
    *,
    save: dict[str, Any],
    context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Project current player and pick evidence without recalculating a trade."""
    context = context if context is not None else trade_presentation_context(canonical, save)
    pick_context = canonical_with_pending_pick_terms(canonical, candidate.get("pick_trade_terms") or candidate.get("pick_obligation_terms"))
    item = trade_candidate_with_current_asset_labels(pick_context, candidate)
    proposal = item.get("proposal") or {}
    from .transactions import multi_team_participation_issues
    participation = multi_team_participation_issues(canonical, proposal)
    if participation:
        item['legality'] = {**(item.get('legality') or {}), 'status': 'illegal',
                            'issues': list(dict.fromkeys([*(item.get('legality') or {}).get('issues', []), *participation]))}
        item['accepted_by_all'] = False
    active_season = str(save.get("meta", {}).get("season") or canonical.get("meta", {}).get("active_season") or CANONICAL_SEASON)
    from .transactions import trade_transfers, trade_team_flows
    for leg in trade_transfers(proposal):
        receiver_id = str(leg.get('to_team_id') or '')
        for asset in leg['assets']:
            asset_id = str(asset.get("id") or asset.get("value") or "")
            if asset.get("kind") in {"pick", "pick_swap"}:
                # A shared set of conditions is worded for the team receiving it only (user, 2026-12-05).
                view = receiver_view(pick_context, asset["kind"], asset_id, receiver_id)
                if view:
                    asset.update({"receiver_view": view, "receiver_team": context["teams"].get(receiver_id, {}).get("abbrev")})
            if asset.get("kind") == "player":
                player = context["players"].get(asset_id)
                if not player:
                    continue
                evidence = context["player_evidence"].get(asset_id)
                if evidence is None:
                    valuation = context["valuations"].get(asset_id) or fallback_asset_valuation(player)
                    attrs = player_display_attribute_summary(canonical, asset_id)
                    contract = contract_for_player(canonical, asset_id)
                    salary = current_salary(contract)
                    team = context["teams"].get(str(player.get("team_id")), {})
                    evidence = {
                        "name": player.get("name"), "label": player.get("name"),
                        "headshot_url": player.get("headshot_url"),
                        "team_id": player.get("team_id"), "team_abbrev": team.get("abbrev"),
                        "position": compact_position(player.get("position")),
                        "age": player.get("display_age", player.get("age")), "height": height_label(player),
                        "overall": attrs.get("overall"), "ratings": attrs,
                        "upside_remaining": round(max(0.0, min(5.0, float(valuation.get("development_upside") or 0) / 22.0 * 5.0)), 1),
                        "health_risk": round(float(valuation.get("health_risk") or 0), 1),
                        "injury_body": injury_body_compact(canonical, player, context["health"].get(asset_id)),
                        "health": health_label(context["health"].get(asset_id), save.get("state", {}).get("current_date")),
                        "contract": contract_summary(contract, active_season),
                        "contract_terms": block_contract_terms(contract, active_season),
                        "salary_by_year": player_salary_table(canonical, asset_id),
                        "option_by_year": player_option_table(canonical, player),
                        "salary_millions": round(salary / 1_000_000, 2) if salary is not None else None,
                        "trade_value": round(market_trade_target_value(player, valuation), 1),
                        # What the offers pop-up's tick boxes show under a player: his roles and this season's line.
                        "primary_off_role": player.get("primary_off_role"), "primary_def_role": player.get("primary_def_role"),
                        "minutes_projection": display_minutes_projection(player),
                        "games": int((save.get("player_season_stats", {}).get(asset_id) or {}).get("games") or 0),
                        "points_per_game": per_game_stat(save.get("player_season_stats", {}).get(asset_id, {}), "points"),
                        "rebounds_per_game": per_game_stat(save.get("player_season_stats", {}).get(asset_id, {}), "rebounds"),
                        "assists_per_game": per_game_stat(save.get("player_season_stats", {}).get(asset_id, {}), "assists"),
                        **shooting_line(save.get("player_season_stats", {}).get(asset_id) or {}),
                        "season_mpg": season_minutes(save.get("player_season_stats", {}).get(asset_id) or {}),
                    }
                    context["player_evidence"][asset_id] = evidence
                # Returned offers must never share mutable evidence with the cache.
                asset.update(deepcopy(evidence))
            elif asset.get("kind") == "pick":
                pick = pick_by_id(pick_context, asset_id)
                if pick:
                    original = context["teams"].get(str(pick.get("original_team_id")), {})
                    asset.update({"season": pick.get("season"), "round": pick.get("round"),
                                  "original_team_id": pick.get("original_team_id"), "original_team_abbrev": original.get("abbrev"),
                                  "current_owner_team_id": pick.get("current_owner_team_id"),
                                  "pick_presentation": pick_presentation(pick_context, pick),
                                  "condition_summary": pick_obligation_context_note(pick_context, pick),
                                  "trade_value": round(pick_asset_value(pick, context["team_phases"].get(str(pick.get("current_owner_team_id")), "balanced")), 1)})
            elif asset.get("kind") == "pick_swap":
                swap = pick_swap_by_id(pick_context, asset_id)
                if swap:
                    picks = [pick_by_id(pick_context, swap.get(key)) for key in ("team_a_pick_id", "team_b_pick_id")]
                    original_ids = [pick.get("original_team_id") for pick in picks if pick and pick.get("original_team_id")]
                    asset.update({"season": swap.get("season"), "round": swap.get("round"),
                                  "pick_presentation": swap_presentation(pick_context, swap),
                                  "original_team_ids": original_ids,
                                  "original_team_abbrevs": [context["teams"].get(str(team_id), {}).get("abbrev") for team_id in original_ids],
                                  "condition_summary": pick_swap_display_label(pick_context, swap),
                                  "trade_value": round(pick_swap_asset_value(pick_context, swap, context["team_phases"].get(str(swap.get("current_owner_team_id")), "balanced")), 1)})
    finances = {}
    for team_id, outgoing_assets, incoming_assets in trade_team_flows(proposal):
        if not team_id or str(team_id) not in context["teams"]:
            continue
        if team_id not in context["team_caps"]:
            context["team_caps"][team_id] = team_cap_summary(canonical, save, team_id)
        cap = context["team_caps"][team_id]

        def package_salary(assets) -> float | None:
            salaries = [asset.get("salary_millions") for asset in assets if asset.get("kind") == "player"]
            return round(sum(salaries), 2) if all(salary is not None for salary in salaries) else None

        outgoing, incoming = package_salary(outgoing_assets), package_salary(incoming_assets)
        payroll_after = round(cap["salary_total_millions"] + incoming - outgoing, 2) if outgoing is not None and incoming is not None and not cap.get("unresolved_contract_count") else None
        finances[team_id] = {"cap": deepcopy(cap), "outgoing_salary_millions": outgoing,
                             "incoming_salary_millions": incoming, "payroll_after_millions": payroll_after}
    item["team_finances"] = finances
    item["headline"] = trade_headline_from_payload(proposal)
    # CONTRACT-TALKS: players this deal moves whom the user promised not to trade (the deal stays legal).
    from .contract_talks import promise_warnings
    item["promise_warnings"] = promise_warnings(save, proposal)
    # PASS 12: the owner's favourite going out, judged as the trade itself will be.
    from .owner import trade_warnings
    item["owner_warnings"] = trade_warnings(save, item)
    # PASS1-1213: a team that clears its value line and still says no (a franchise cornerstone, a star's price, a core
    # it keeps) says why beside the meter, which must not read as a yes (trade_stars.value_line_refusal).
    # A player his team won't move (a cornerstone or the face of the franchise) says so at any value: "860 short of
    # their price" read as if a price existed (Wagler, Dec 13 playtest). The same standing every talk and call uses.
    from .trade_stars import sale_stance, stance_words, value_line_refusal
    user_team_id = str(save.get("meta", {}).get("user_team_id") or "")
    sent_by = {str(team_id): [a for a in outgoing if a.get("kind") == "player"] for team_id, outgoing, _ in trade_team_flows(proposal)}
    for evaluation in item.get("evaluations") or []:
        team_id = str(evaluation.get("perspective_team_id") or "")
        if evaluation.get("accepted") or not team_id or team_id == user_team_id:
            continue
        abbrev = context["teams"].get(team_id, {}).get("abbrev") or team_id
        refusal = None
        said = " ".join(str(reason or "") for reason in [*(evaluation.get("decision_reasons") or []), *(evaluation.get("reasons") or [])])
        for asset in sent_by.get(team_id, []):
            player = context["players"].get(str(asset.get("id") or asset.get("value") or ""))
            if not player:
                continue
            name = str(player.get("name") or "He")
            stance = sale_stance(canonical, team_id, player)
            # A historic price the package already meets is not why they say no (review, round 2): it is named only
            # when their own reasons name him. A player they won't trade at all is always the reason.
            if stance.get("stance") == "historic" and name not in said:
                continue
            words = stance_words(stance, name, abbrev)
            if words:
                refusal = words
                break
        refusal = refusal or value_line_refusal(evaluation)
        if refusal:
            evaluation["value_line_refusal"] = refusal
    return item


def enhance_trade_finder_report(canonical: dict[str, Any], report: dict[str, Any], save_path: Path) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    user_team_id = save.get("meta", {}).get("user_team_id")
    context = trade_presentation_context(canonical, save)
    candidates = []
    for candidate in report.get("candidates", []):
        candidate = enhance_trade_candidate(canonical, candidate, save=save, context=context)
        candidate = mark_trade_finder_offer(candidate, user_team_id)
        candidates.append(candidate)
    report = {**report, "candidates": candidates, "candidate_count": len(candidates)}
    if report.get("near_legal"):
        # Shown apart and never marked as an offer the user can take: they break a rule until the user fixes them.
        report["near_legal"] = [enhance_trade_candidate(canonical, candidate, save=save, context=context)
                                for candidate in report["near_legal"]]
    return report


def trade_finder_alternative_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """'Close, but do you have anything else?' on a trade the finder found (TRADE-ANYTHING-ELSE): the team answers
    with a different legal package it values about the same, or says plainly that it has nothing else."""
    from .trade_alternatives import finder_alternative
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    user_id = (save.get("meta") or {}).get("user_team_id")
    active = active_canonical(canonical, save_path)
    candidate = trade_candidate_with_current_asset_labels(active, dict(payload.get("candidate") or {}))
    if not candidate.get("proposal") or not user_id:
        raise AppActionError("Action requires a trade candidate payload.")
    unwanted = [str(item) for item in payload.get("unwanted") or []]
    try:
        answer = finder_alternative(active, candidate, unwanted, user_id, seed=int(payload.get("seed") or 7))
    except ValueError as exc:
        raise AppActionError(str(exc)) from exc
    if answer["status"] != "found":
        return {"status": "none", "text": answer["text"]}
    context = trade_presentation_context(active, save)
    found = enhance_trade_candidate(active, answer["candidate"], save=save, context=context)
    return {"status": "found", "candidate": mark_trade_finder_offer(found, user_id)}


def apply_trade_candidate_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = active_canonical(canonical, save_path)
    candidate = trade_candidate_with_current_asset_labels(active, dict(payload.get("candidate") or {}))
    if not candidate.get("proposal"):
        raise AppActionError("Action requires a trade candidate payload.")
    if candidate['proposal'].get('transfers'):
        from .multi_team_trades import evaluate_multi_team_trade, transfers_for_revalidation
        from .transactions import apply_trade_to_state, trade_team_ids
        user = save['meta']['user_team_id']
        if user not in trade_team_ids(candidate):
            raise AppActionError('The controlled team must participate in this trade.')
        fresh = evaluate_multi_team_trade(active, transfers_for_revalidation(candidate), pick_rules=candidate.get('pick_rules'),
            seed=int(candidate.get('evaluation_seed', 1)), date=save['state']['current_date'])
        # PASS61-STALE: the page's "all accept" is never taken on its word: every computer team says yes again today.
        from .league_changes import all_still_agree
        refusal = all_still_agree(active, save, fresh)
        if refusal:
            return {'status': 'not_applied_changed', 'notes': refusal, 'closed_offers': []}
        fresh['offer_context'] = {'status': 'user_override_pending_apply', 'created_by_user': True, 'override_team_id': user}
        pid = fresh['proposal']['id']
        save['pending_trade_proposals'] = [c for c in save.get('pending_trade_proposals', []) if (c.get('proposal') or c).get('id') != pid] + [fresh]
        waiting = _waiting_offers(save)
        result = apply_trade_to_state(save, pid, date=save['state']['current_date'], canonical=canonical, save_label=str(save_path))
        closed: list[str] = []
        if result.get('status') == 'applied':
            closed = _close_overtaken_offers(canonical, save, waiting)
            write_save(save_path, save)
        return {'status': result['status'], 'result': result, 'closed_offers': closed, 'home': home_payload(Path('.'), canonical, save_path)}
    if candidate.get('ui_pick_rules'):
        from .trade_pick_terms import compile_pick_rules, attach_compiled_rules, original_specs_for_rules, candidate_pick_rules
        proposal = candidate['proposal']
        rules = candidate_pick_rules(active,candidate)
        evaluation, assets, terms = compile_pick_rules(active,rules,[
            {'team':proposal['from_team_id'],'recipient':proposal['to_team_id'],'assets':original_specs_for_rules(candidate,'from_assets')},
            {'team':proposal['to_team_id'],'recipient':proposal['from_team_id'],'assets':original_specs_for_rules(candidate,'to_assets')}])
        seed = int(candidate.get('ui_pick_rule_seed') or 1)
        fresh = evaluate_trade(evaluation,proposal['from_team_id'],proposal['to_team_id'],assets[0],assets[1],seed=seed,
                               date=save['state']['current_date'],context_ready=True)
        fresh['offer_context'] = candidate.get('offer_context') or {}
        candidate = attach_compiled_rules(fresh,terms,rules,seed)
    else:
        # PASS61-STALE: the page's yes is never taken on its word (a screen drawn before a trade, or a stale answer, could
        # bring back a deal that no longer stands): the deal is checked again on today's league (legal, and the other
        # team still says yes by the same check that showed the yes), and the trade that runs is the one checked here.
        from .league_changes import recheck_user_trade
        checked = recheck_user_trade(active, save, candidate, save.get("meta", {}).get("user_team_id"),
                                     str(save.get("state", {}).get("current_date") or CANONICAL_START_DATE)[:10])
        if checked["refusal"]:
            return {"status": "not_applied_changed", "notes": checked["refusal"], "closed_offers": []}
        if checked["candidate"] is not None:
            candidate = checked["candidate"]
    user_team_id = save.get("meta", {}).get("user_team_id")
    source = str(payload.get("source") or (candidate.get("offer_context") or {}).get("source") or "builder")
    if source == "trade_finder":
        candidate = accept_trade_finder_offer(candidate, user_team_id)
        if not candidate:
            return {"status": "not_applied_rejected", "notes": "The trade finder candidate is no longer counterparty-approved."}
    elif not candidate.get("accepted_by_all"):
        if not partner_has_accepted(candidate, user_team_id):
            return {"status": "not_applied_rejected", "notes": "The other team rejects this offer."}
        candidate.setdefault("offer_context", {}).update(
            {
                "status": "user_override_pending_apply",
                "created_by_user": True,
                "override_team_id": user_team_id,
            }
        )
    proposal_id = (candidate.get("proposal") or {}).get("id")
    save.setdefault("pending_trade_proposals", [])
    save["pending_trade_proposals"] = [
        item
        for item in save["pending_trade_proposals"]
        if ((item.get("proposal") or {}).get("id") or item.get("id")) != proposal_id
    ]
    save["pending_trade_proposals"].append(candidate)
    date_value = save.get("state", {}).get("current_date") or CANONICAL_START_DATE
    from .transactions import apply_trade_to_state

    waiting = _waiting_offers(save)
    result = apply_trade_to_state(save, proposal_id, date=str(date_value), canonical=canonical, save_label=str(save_path))
    closed: list[str] = []
    if result.get("status") == "applied":
        from .trade_standing import trade_done
        from .transactions import trade_team_ids
        trade_done(save, [t for t in trade_team_ids(candidate) if t != user_team_id], str(date_value)[:10])
        closed = _close_overtaken_offers(canonical, save, waiting)
        write_save(save_path, save)
    return {"status": result.get("status"), "result": result, "closed_offers": closed, "home": home_payload(Path("."), canonical, save_path)}


def _waiting_offers(save: dict[str, Any]) -> list[dict[str, Any]]:
    return [offer for offer in save.get("user_trade_offers") or []
            if (offer.get("offer_context") or {}).get("status") == "pending_user_review"]


def _close_overtaken_offers(canonical: dict[str, Any], save: dict[str, Any],
                            waiting: list[dict[str, Any]] | None = None) -> list[str]:
    """The lines a trade leaves for the page to say: the talks it closed, then (PASS7) how the room took it when the
    trade landed hard on someone. Every place that completes a trade says both the same way, in its completion line."""
    lines = _close_overtaken_core(canonical, save, waiting)
    from .player_people import store
    for row in reversed(store(save).get("reactions") or []):
        if row.get("said"):
            break
        row["said"] = True
        headline = next((item.get("headline") for item in reversed(save.get("inbox_items") or [])
                         if item.get("locker") and item.get("kind") == "player_mood" and str(item.get("player_id")) == str(row.get("lead"))
                         and str(item.get("date")) == str(row.get("date"))), None)
        if headline and row.get("date") == str((save.get("state") or {}).get("current_date") or "")[:10]:
            lines.append(headline)
            break
    return lines


def _close_overtaken_core(canonical: dict[str, Any], save: dict[str, Any],
                          waiting: list[dict[str, Any]] | None = None) -> list[str]:
    """PASS1-1213 review: a trade made in the builder (or a release) closes, at once, the waiting offers and talks that
    used a piece it moved, as a trade made in talks does (the trade itself already closes an offer whose original deal
    held a moved piece; this also catches a price or a deal on the table in talks). Returns one line per talk the move
    closed, whichever step closed it, for the page to say: before, a talk just vanished (two talks with one team closed
    for one reason give one line). ``waiting``: the offers that
    were open before the move (taken before the trade ran)."""
    from . import trade_talks as talks
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)[:10]
    waiting = waiting if waiting is not None else _waiting_offers(save)
    names = talks.team_names(canonical)
    user_id = (save.get("meta") or {}).get("user_team_id")
    # What of yours each talk's deal used, read before the pass closes them (closing clears a talk's deal).
    moved_by_offer = {}
    for offer in waiting:
        pieces = [*talks.live_pieces(offer, user_id), *talks.live_pieces(offer, user_id, whole=True)]
        moved_by_offer[id(offer)] = next(((asset, sender) for asset, sender in pieces
                                          if talks.moved_in_save(save, asset, sender)), None)
    talks.prune_stale_offers(save, today, names)
    abbrevs = {team.get("id"): team.get("abbrev") for team in canonical.get("teams") or []}
    lines = []
    for offer in waiting:
        context = offer.get("offer_context") or {}
        if context.get("status") == "pending_user_review":
            continue
        moved = moved_by_offer.get(id(offer))
        talk = offer.get("talk") or {}
        team = talk.get("partner_abbrev") or abbrevs.get(talk.get("partner_id") or talks.partner_id(offer, user_id)) or ""
        who = f"{team} talks" if team else "A trade talk"
        if moved:
            lines.append(f"{who} closed: their deal used {talks._asset_word(moved[0])}.")
        else:
            reason = str(context.get("unavailable_reason") or "").strip()
            lines.append(f"{who} closed. {reason}".strip())
    return list(dict.fromkeys(lines))   # PASS61-STALE: two talks with one team closed for one reason: said once


def user_trade_offers_payload(
    canonical: dict[str, Any],
    save_path: Path,
    *,
    prepared_save: dict[str, Any] | None = None,
    prepared_active: dict[str, Any] | None = None,
) -> dict[str, Any]:
    save = prepared_save if prepared_save is not None else ensure_league_save_defaults(load_save(save_path), canonical)
    pending = [
        offer for offer in save.get("user_trade_offers", [])
        if (offer.get("offer_context") or {}).get("status") == "pending_user_review"
    ]
    from .trade_talks import LEAGUE_WIDE, off_market_list
    off_market: list[dict[str, Any]] = []
    if any(key.startswith(f"{LEAGUE_WIDE}|") for key in ((save.get("trade_market") or {}).get("not_available") or {})):
        prepared_active = prepared_active if prepared_active is not None else active_canonical(canonical, save_path)
        today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)[:10]
        off_market = off_market_list(save, prepared_active, today)
    if not pending:
        return {"offer_count": 0, "offers": [], "off_market": off_market}
    active = prepared_active if prepared_active is not None else active_canonical(canonical, save_path)
    offers = []
    presentation = trade_presentation_context(active, save)
    from .trade_talks import group_key
    user_id = (save.get("meta") or {}).get("user_team_id")
    grouped: dict[str, list[dict[str, Any]]] = {}
    for offer in pending:
        grouped.setdefault(group_key(offer, user_id), []).append(offer)
    # TALKS-YOU-CALL: your own calls sit at the top of the inbox, after a team's call back (TALKS-CALLBACK).
    from .trade_talks import is_user_call
    for group in sorted(grouped.values(), key=lambda rows: (not (rows[0].get("talk") or {}).get("called_back"),
                                                             not (is_user_call(rows[0]) or (rows[0].get("offer_context") or {}).get("source") == "user_offer"))):
        offer = group[0]
        item = enhance_trade_candidate(active, offer, save=save, context=presentation)
        # PASS6-NEGO: an AI team's offer shows its deal, never its exact willingness numbers.
        from .trade_offers import _human_ids, hide_willingness
        hide_willingness(item, _human_ids(save, active))
        # TRADE-TALKS: an offer about one player opens as a conversation (trade_talks.py).
        talk = trade_talk_view(active, save, offer, user_id, presentation)
        if talk is not None:
            item["talk"] = talk
        item["repeat_count"] = sum(_trade_offer_repeat_count(row) for row in group)
        item["repeat_dates"] = list(dict.fromkeys(
            str(value)
            for row in group
            for value in (row.get("repeat_dates") or [
                (row.get("offer_context") or {}).get("created_date"),
                (row.get("offer_context") or {}).get("last_proposed_date"),
            ])
            if value
        ))
        item["duplicate_offer_ids"] = [
            str((row.get("proposal") or {}).get("id") or row.get("id"))
            for row in group[1:]
            if (row.get("proposal") or {}).get("id") or row.get("id")
        ]
        offers.append(item)
    return {"offer_count": len(offers), "offers": offers, "off_market": off_market}


def _trade_offer_repeat_count(offer: dict[str, Any]) -> int:
    try:
        return max(1, int(offer.get("repeat_count") or 1))
    except (TypeError, ValueError):
        return 1


def _pending_trade_offer_group_count(save: dict[str, Any]) -> int:
    from .trade_talks import group_key
    user_id = (save.get("meta") or {}).get("user_team_id")
    return len({
        group_key(item, user_id)
        for item in save.get("user_trade_offers", [])
        if (item.get("offer_context") or {}).get("status") == "pending_user_review"
    })


def _stale_offer_reason(league: dict[str, Any], save: dict[str, Any], offer: dict[str, Any],
                        user_id: str | None) -> str | None:
    """PASS1-1213: why accepting this offer as made can no longer go ahead (None when it can): the offer's own state,
    or a piece of its deal no longer with the side giving it (from the save's own roster and pick records)."""
    from . import trade_talks as talks
    names = talks.team_names(league)
    reason = talks.state_reason(league, save, offer, user_id, names)
    if reason:
        return reason
    moved = next(((asset, sender) for asset, sender in talks.live_pieces(offer, user_id, whole=True)
                  if talks.moved_in_save(save, asset, sender)), None)
    return talks.gone_words(save, moved[0], moved[1], user_id, names) if moved else None


def _failed_apply_reason(league: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], user_id: str | None,
                         result: dict[str, Any]) -> str:
    """PASS1-1213: an offer the trade path refused to run (an asset moved, or the salaries no longer work), in words."""
    from . import trade_talks as talks
    moved = _stale_offer_reason(league, save, offer, user_id)
    if moved:
        return moved
    issues = [str(i) for i in (result.get("issues") or (result.get("legality") or {}).get("issues") or []) if i]
    words = next((w for w in map(talks.rule_words, issues) if w), "")
    if result.get("status") == "not_applied_salary_legality":
        return f"It can't go through anymore. {words or 'The salaries no longer work for this trade.'}"
    return f"It can't go through anymore. {words}" if words else "Part of this deal has changed since the offer was made."


def _offer_unavailable(canonical: dict[str, Any], save_path: Path, save: dict[str, Any], offer: dict[str, Any],
                       proposal_id: str, reason: str, user_id: str | None, today: str, *, close: bool = True,
                       active: dict[str, Any] | None = None) -> dict[str, Any]:
    """PASS1-1213: the answer to a move on an offer that no longer applies: status "unavailable", the plain reason,
    and ``closed`` (True: the offer is closed and has left the inbox; False: only this move was out of date and the
    talk goes on). Closing it, when it was still waiting, is the only change written."""
    from .trade_talks import close_unavailable
    if close and close_unavailable(save, offer, reason, today, user_id):
        if active is not None:
            write_talk_save(canonical, save_path, save, active)
        else:
            write_save(save_path, save, restore_point=False)
    return {"status": "unavailable", "proposal_id": proposal_id, "reason": reason, "closed": bool(close),
            "talk": offer.get("talk"),
            "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save, prepared_active=active)}


def respond_user_trade_offer_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    proposal_id = str(payload.get("proposal_id") or "")
    if not proposal_id:
        raise AppActionError("Action requires proposal_id.")
    def decline_response(status: str) -> dict[str, Any]:
        if payload.get("summary_only") is True:
            # Declining changes the inbox only; the client already has each
            # offer's player evidence and does not need league projections.
            pending_ids = [
                (item.get("proposal") or {}).get("id") or item.get("id")
                for item in save.get("user_trade_offers", [])
                if (item.get("offer_context") or {}).get("status") == "pending_user_review"
            ]
            return {"status": status, "proposal_id": proposal_id,
                    "pending_offer_ids": pending_ids, "offer_count": _pending_trade_offer_group_count(save)}
        return {"status": status, "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save)}

    offer = next(
        (
            item for item in save.get("user_trade_offers", [])
            if ((item.get("proposal") or {}).get("id") or item.get("id")) == proposal_id
        ),
        None,
    )
    if not offer:
        if payload.get("summary_only") is True:
            return decline_response("not_found")
        return {"status": "not_found", "proposal_id": proposal_id}
    decision = str(payload.get("decision") or "reject")
    from .trade_talks import group_key
    user_id = (save.get("meta") or {}).get("user_team_id")
    fingerprint = group_key(offer, user_id)
    today = str(save.get("state", {}).get("current_date") or CANONICAL_START_DATE)[:10]
    listed = offer  # the inbox entry itself (a three-team accept below works on a copy)
    if decision == "accept":
        # PASS1-1213: accepting an offer that no longer applies (already answered, lapsed, or a piece of it has moved
        # since the window was drawn) is refused with a plain reason, and nothing else changes.
        stale = _stale_offer_reason(canonical, save, offer, user_id)
        if stale is not None:
            return _offer_unavailable(canonical, save_path, save, offer, proposal_id, stale, user_id, today)
        # PASS61-STALE: a computer team whose roster or picks changed since it made this offer is asked again.
        from .league_changes import offer_needs_recheck, offer_still_agreed
        if offer_needs_recheck(save, offer):
            changed = offer_still_agreed(active_canonical(canonical, save_path), save, offer, user_id, today)
            if changed:
                return _offer_unavailable(canonical, save_path, save, offer, proposal_id, changed, user_id, today)
    from .trade_market import record_dealing
    from .transactions import trade_team_ids
    for team_id in trade_team_ids(offer):
        record_dealing(save, team_id, str(save.get("state", {}).get("current_date") or "")[:10], "reply")
    if decision == "accept":
        if (offer.get('offer_context') or {}).get('status') != 'pending_user_review':
            return decline_response('not_pending')
        if (offer.get('proposal') or {}).get('transfers'):
            offer = deepcopy(offer)
            offer.setdefault('offer_context', {}).update(status='user_override_pending_apply', created_by_user=True,
                override_team_id=save['meta']['user_team_id'])
        save.setdefault("pending_trade_proposals", []).append(offer)
        from .transactions import apply_trade_to_state

        waiting = _waiting_offers(save)  # PASS61-STALE: the talks open before it, to say which this trade closes
        result = apply_trade_to_state(save, proposal_id, date=save.get("state", {}).get("current_date") or CANONICAL_START_DATE, canonical=canonical, save_label=str(save_path))
        closed: list[str] = []
        if result.get("status") == "applied":
            mark_user_offer_status(save, proposal_id, "accepted_executed")
            from .trade_standing import trade_done
            trade_done(save, [t for t in trade_team_ids(offer) if t != user_id],
                       str(save.get("state", {}).get("current_date") or "")[:10])
            for duplicate in save.get("user_trade_offers", []):
                duplicate_id = (duplicate.get("proposal") or {}).get("id") or duplicate.get("id")
                duplicate_context = duplicate.get("offer_context") or {}
                if duplicate_id != proposal_id and duplicate_context.get("status") == "pending_user_review" and group_key(duplicate, user_id) == fingerprint:
                    duplicate_context["status"] = "duplicate_offer_accepted"
                    duplicate_context["resolved_by_offer_id"] = proposal_id
            # PASS1-1213: talks whose deal used a piece that just moved close too (offers about others stay).
            # PASS61-STALE: and the page says which (before, they vanished; this offer and its copies are not among them).
            waiting = [item for item in waiting if (item.get("offer_context") or {}).get("status")
                       not in {"accepted_executed", "duplicate_offer_accepted"}]
            closed = _close_overtaken_offers(canonical, save, waiting)
            write_save(save_path, save)
        elif result.get("status") in {"not_applied_stale_assets", "not_applied_salary_legality"}:
            # PASS1-1213: the trade rules or the rosters moved on since the offer was made: it no longer applies.
            save["pending_trade_proposals"] = [c for c in save.get("pending_trade_proposals", [])
                                               if ((c.get("proposal") or {}).get("id") or c.get("id")) != proposal_id]
            return _offer_unavailable(canonical, save_path, save, listed, proposal_id,
                                      _failed_apply_reason(canonical, save, listed, user_id, result), user_id, today,
                                      close=True)
        return {"status": result.get("status"), "result": result, "closed_offers": closed,
                "offers": user_trade_offers_payload(canonical, save_path)}
    offer_status = (offer.get("offer_context") or {}).get("status")
    if offer_status != "pending_user_review":
        return decline_response("rejected" if offer_status == "rejected_by_user" else "not_pending")
    for pending_offer in save.get("user_trade_offers", []):
        pending_context = pending_offer.get("offer_context") or {}
        if pending_context.get("status") == "pending_user_review" and group_key(pending_offer, user_id) == fingerprint:
            pending_context["status"] = "rejected_by_user"
            pending_context["responded_date"] = save.get("state", {}).get("current_date")
    write_save(save_path, save)
    return decline_response("rejected")


def trade_talk_tiles(active: dict[str, Any], save: dict[str, Any], player_ids: list[str],
                     context: dict[str, Any]) -> list[dict[str, Any]]:
    """The players named in a talk, as trade tiles (the same evidence the offer cards show)."""
    from .transactions import player_by_id
    user_id = (save.get("meta") or {}).get("user_team_id")
    tiles = []
    for player_id in player_ids:
        player = player_by_id(active, player_id)
        if not player:
            continue
        holder = {"proposal": {"id": f"talk-tile-{player_id}", "from_team_id": player.get("team_id"),
                               "to_team_id": user_id, "from_assets": [{"kind": "player", "id": player_id,
                                                                       "label": player.get("name")}],
                               "to_assets": []}}
        shown = enhance_trade_candidate(active, holder, save=save, context=context)
        tiles.extend(shown["proposal"]["from_assets"])
    return tiles


def trade_talk_view(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], user_id: str | None,
                    context: dict[str, Any]) -> dict[str, Any] | None:
    """What the offers inbox draws for a talk: the thread, the players asked about, the package on the table and
    the moves open now. An opener is built fresh until you answer it (then it is stored on the offer)."""
    from . import trade_talks as talks
    if talks.talk_kind(offer, user_id) is None:
        return None
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)[:10]
    try:
        talk = offer.get("talk") or talks.new_talk(active, save, offer, str(user_id), today)
    except Exception:  # a talk that cannot be opened leaves the plain offer card
        return None
    if talk is None:
        return None
    partner = talk["partner_id"]
    view = {key: talk.get(key) for key in ("kind", "stage", "partner_id", "subject_id", "want", "chosen", "final",
                                            "asks_left", "outcome", "thread", "struck", "origin", "presses")}
    view["can_counter"] = talks.can_counter(talk) and talk.get("stage") in {"build", "offer"}
    view["called_back"] = talk.get("called_back")  # TALKS-CALLBACK: its call, not yet answered
    view["thinking"] = bool(talk.get("thinking"))
    table = talk.get("table") or {}
    view["table"] = "agreed" if table.get("agreed") else "counter" if table.get("counter") else None
    if talks.is_shopping_call(offer):
        view["origin"] = "shopping"
        view["decide_by"] = (offer.get("offer_context") or {}).get("decide_by")
    if (offer.get("offer_context") or {}).get("premium_for_off_market"):
        view["origin"] = "premium"
    view["partner_abbrev"] = (team_by_id(active, partner) or {}).get("abbrev") or partner
    try:  # TRADE-RESULTS: how this GM feels about dealing with you, when it is more than plain "Good"
        from .trade_standing import view as standing_view
        feel = standing_view(save, partner, today)
        view["standing"] = {"words": feel["words"], "why": feel["why"]} if feel["words"] != "Good" else None
    except Exception:  # noqa: BLE001 - a save without GM records
        view["standing"] = None
    view["options"] = trade_talk_tiles(active, save, list(talk.get("options") or []), context)
    view["moves"] = talks.moves(talk)
    chosen = talk.get("chosen") or talk.get("subject_id")
    if talk.get("stage") in {"offer", "build"} and any(p != chosen for p in talk.get("options") or []):
        # Pass 4: the other players a buyer named that are still worth talking about: a no about this one goes on
        # about them (the GUI says so, and offers "End talks" for all of it).
        view["others"] = [talks._name(active, p) for p in talks.targets_left(active, save, talk, str(user_id), today,
                                                                              without=[chosen])]
    view["respond_by"] = ((offer.get("offer_context") or {}).get("final_offer") or {}).get("respond_by")
    if talk.get("kind") == "offer":  # PASS6-NEGO: your offer from the Builder, to load back into it
        view["offered"] = deepcopy(talk.get("last_package"))
        view["multi"] = bool(talk.get("multi"))
    # PASS61-DESK: their first deal in this conversation, to read, load back into the trade workspace and pocket.
    view["original"] = talks.original_of(talk)
    view["talk_id"] = (offer.get("proposal") or {}).get("id") or offer.get("id")
    package = talks.current_package(talk)
    if package is not None:
        # PASS61-DESK: the deal on the table as the trade workspace puts it in its tiles (teams, asset ids, conditions).
        view["table_deal"] = talks.table_package(package)
        if talk.get("kind") == "offer" or (table.get("agreed") and package.get("transfers")):
            # PASS61-DESK: a three-team deal of yours they said yes to is checked the way it runs, in any talk.
            from .trade_offers import offer_candidate
            clean = {k: v for k, v in package.items() if k not in {"agreed", "counter", "memory_n"}}
            try:
                current = enhance_trade_candidate(active, offer_candidate(active, clean, today, talks._seed(offer)),
                                                  save=save, context=context)
            except Exception:
                current = enhance_trade_candidate(active, {"proposal": {"id": f"{offer.get('id')}-table", **clean}},
                                                  save=save, context=context)
        elif talk.get("kind") == "multi":
            current = enhance_trade_candidate(active, talks.multi_candidate(offer, package), save=save, context=context)
        elif package.get("id") == (offer.get("proposal") or {}).get("id"):
            current = enhance_trade_candidate(active, offer, save=save, context=context)
        else:
            try:
                current = enhance_trade_candidate(active, talks.fresh_candidate(active, package, today, talks._seed(offer)),
                                                  save=save, context=context)
            except Exception:
                current = enhance_trade_candidate(active, {"proposal": {**package}}, save=save, context=context)
        from .contract_talks import promise_warnings
        warnings = promise_warnings(save, current) if save.get("contract_talks") else []
        if warnings:
            current["promise_warnings"] = warnings
        from .trade_offers import _human_ids, hide_willingness
        view["current"] = hide_willingness(current, _human_ids(save, active))
    return view


def trade_talk_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """One move in a trade talk (TRADE-TALKS): ask about a player, ask for its best offer, ask for more, say a
    player is not available, walk away, or accept the package on the table (checked again on today's rosters)."""
    from . import trade_talks as talks
    from .trade_market import record_dealing
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    proposal_id = str(payload.get("proposal_id") or "")
    move = str(payload.get("move") or "")
    user_id = (save.get("meta") or {}).get("user_team_id")
    offer = next((item for item in save.get("user_trade_offers", [])
                  if ((item.get("proposal") or {}).get("id") or item.get("id")) == proposal_id
                  and (item.get("offer_context") or {}).get("status") == "pending_user_review"), None)
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)[:10]
    if not offer and user_id:
        # PASS1-1213: a window drawn before the offer closed (you traded the player away, it lapsed, you answered it).
        closed = next((item for item in save.get("user_trade_offers", [])
                       if ((item.get("proposal") or {}).get("id") or item.get("id")) == proposal_id), None)
        if closed is not None:
            reason = _stale_offer_reason(canonical, save, closed, user_id) or talks.STATE_WORDS[talks.UNAVAILABLE]
            return _offer_unavailable(canonical, save_path, save, closed, proposal_id, reason, user_id, today)
    if not offer or not user_id:
        return {"status": "not_found", "proposal_id": proposal_id,
                "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save)}
    # An accepted trade changes the league and works in its own copy; every other move shares the kept league.
    if move == "accept":
        drop_talk_league(save_path)
        active = with_transaction_context(canonical_with_save(canonical, save))
    else:
        active = talk_league(canonical, save_path, save)
    # PASS1-1213: every move is checked again first: the offer's state, the player it is about and the deal on the
    # table (each piece still with the side giving it), the team's stance on its own player, and what you name.
    stale = talks.unavailable_check(active, save, offer, user_id, today, move, payload)
    if stale is not None:
        return _offer_unavailable(canonical, save_path, save, offer, proposal_id, stale["reason"], user_id, today,
                                  close=stale["close"], active=active)
    key = talks.group_key(offer, user_id)
    group = [item for item in save.get("user_trade_offers", [])
             if (item.get("offer_context") or {}).get("status") == "pending_user_review"
             and talks.group_key(item, user_id) == key]
    talk = offer.get("talk")
    partner = talks.partner_id(offer, user_id)
    record_dealing(save, partner, today, "reply")

    def close_group(status: str) -> None:
        for item in group:
            context = item.setdefault("offer_context", {})
            context["status"] = status
            context["responded_date"] = today

    if move == "accept":
        package = talks.current_package(talk or {})
        if package is None:
            raise AppActionError("There is no offer on the table yet.")
        if talk.get("kind") == "offer" or (package.get("agreed") and package.get("transfers")):
            # PASS61-DESK: a three-team deal of yours they said yes to (a counter you sent from the trade workspace)
            # runs through the same path as your own offers, checked again first.
            return _accept_offer_talk(canonical, save_path, save, active, offer, talk, package, user_id, today,
                                      close_group)
        if talk.get("kind") == "multi":
            return _accept_multi_talk(canonical, save_path, save, active, offer, talk, package, user_id, today,
                                      close_group)
        fresh = talks.fresh_candidate(active, package, today, talks._seed(offer))
        if (fresh.get("legality") or {}).get("status") == "illegal":
            # PASS1-1213: the trade rules no longer allow the deal on the table (a payroll or roster changed since).
            issue = next(iter((fresh.get("legality") or {}).get("issues") or []), "")
            reason = f"It can't go through anymore. {talks.rule_words(issue) or 'It no longer passes the trade rules.'}"
            # Pass 4: a buyer that named other players asks about them instead of ending the talk.
            ask = talks.carry_on(active, save, offer, talk, talk.get("chosen") or talk.get("subject_id"), user_id, today)
            if ask:
                talk["thread"].append(talks._line("them", f"That deal {reason[3:]} {ask}", today))
                write_save(save_path, save)
                return {"status": "changed", "reason": reason, "talk": talk,
                        "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save)}
            return _offer_unavailable(canonical, save_path, save, offer, proposal_id, reason, user_id, today,
                                      active=active)
        partner_eval = next((e for e in fresh.get("evaluations") or [] if e.get("perspective_team_id") == partner), {})
        min_price = talks.shop_min_price(save, offer, talk.get("chosen") or talk.get("subject_id"))
        beaten = min_price is not None and talks.partner_price(fresh, partner) < min_price
        agreed = bool(partner_eval.get("accepted"))
        if (offer.get("offer_context") or {}).get("premium_for_off_market"):
            agreed = talks.premium_still_good(offer, fresh, partner)  # its deliberate premium (TRADE-TALKS-2)
        if (fresh.get("legality") or {}).get("status") != "legal" or not agreed or beaten:
            # Pass 4: a buyer that named other players asks about them instead of ending the talk.
            ask = talks.carry_on(active, save, offer, talk, talk.get("chosen") or talk.get("subject_id"), user_id, today)
            talk["thread"].append(talks._line("them", "Things have changed on our end. That deal is off the table."
                                              + (f" {ask}" if ask else ""), today))
            if not ask:
                talks._close(talk, "changed")
                close_group("rejected_by_user")
            write_save(save_path, save)
            return {"status": "changed", "talk": talk,
                    "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save)}
        fresh.setdefault("offer_context", {}).update(status="user_override_pending_apply", created_by_user=True,
                                                     override_team_id=user_id, source="trade_talk")
        fresh_id = (fresh.get("proposal") or {}).get("id")
        save["pending_trade_proposals"] = [c for c in save.get("pending_trade_proposals", [])
                                           if ((c.get("proposal") or {}).get("id") or c.get("id")) != fresh_id] + [fresh]
        from .transactions import apply_trade_to_state
        before = talks.standing_mark(save, partner, today)  # PASS3-1214: how the deal leaves that GM, said if it moved him
        waiting = _waiting_offers(save)  # PASS61-STALE: the talks open before it, to say which this trade closes
        result = apply_trade_to_state(save, fresh_id, date=today, canonical=canonical, save_label=str(save_path))
        if result.get("status") == "applied":
            from .trade_offers import done as offer_done
            offer_done(save, talk)  # PASS6-NEGO: an offer of yours he remembers became this trade
            talks._close(talk, "accepted")
            close_group("accepted_executed")
            from .trade_standing import trade_done
            trade_done(save, [partner], today)
            try:  # a note must never cost the trade: the save below still runs (Pass 3 review)
                note = talks.deal_note(save, partner, (team_by_id(active, partner) or {}).get("abbrev") or partner,
                                       today, before)
            except Exception:  # noqa: BLE001
                note = None
            # PASS1-1213: talks whose deal used a piece that just moved close too (offers about others stay).
            # PASS61-STALE: and the page says which (before, they vanished without a word).
            waiting = [item for item in waiting if (item.get("offer_context") or {}).get("status") != "accepted_executed"]
            closed = _close_overtaken_offers(canonical, save, waiting)
            write_save(save_path, save)
            if note:
                return {"status": "applied", "result": result, "standing_note": note, "closed_offers": closed,
                        "offers": user_trade_offers_payload(canonical, save_path)}
            return {"status": "applied", "result": result, "closed_offers": closed,
                    "offers": user_trade_offers_payload(canonical, save_path)}
        elif result.get("status") in {"not_applied_stale_assets", "not_applied_salary_legality"}:
            save["pending_trade_proposals"] = [c for c in save.get("pending_trade_proposals", [])
                                               if ((c.get("proposal") or {}).get("id") or c.get("id")) != fresh_id]
            return _offer_unavailable(canonical, save_path, save, offer, proposal_id,
                                      _failed_apply_reason(active, save, offer, user_id, result), user_id, today,
                                      active=active)
        return {"status": result.get("status"), "result": result,
                "offers": user_trade_offers_payload(canonical, save_path)}
    if talk is None:
        talk = talks.new_talk(active, save, offer, user_id, today)
        if talk is None:
            raise AppActionError("This offer is not a conversation.")
        offer["talk"] = talk
    talks.note_original(talk)  # PASS61-DESK: their first deal stays as it was, whatever this move changes
    try:
        talk = talks.act(active, save, offer, move, payload, user_id, today)
    except talks.TalkError as exc:
        raise AppActionError(str(exc)) from exc
    if talk["stage"] == "over":
        close_group("rejected_by_user")
    if move == "not_available" and payload.get("scope") == "league":
        # Off the market for everyone: other teams' waiting talks about him end too (premium offers aside).
        for item in save.get("user_trade_offers", []):
            context = item.setdefault("offer_context", {})
            if (context.get("status") == "pending_user_review" and item is not offer
                    and not context.get("premium_for_off_market")
                    and talks.offer_remembered(save, item, today)):
                context["status"] = "off_market"
                context["responded_date"] = today
    write_talk_save(canonical, save_path, save, active)
    return {"status": "over" if talk["stage"] == "over" else "open", "talk": talk,
            "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save, prepared_active=active)}


def _accept_multi_talk(canonical: dict[str, Any], save_path: Path, save: dict[str, Any], active: dict[str, Any],
                       offer: dict[str, Any], talk: dict[str, Any], package: dict[str, Any], user_id: str, today: str,
                       close_group) -> dict[str, Any]:
    """Accept the three-team package on the table: it runs through the normal multi-team path, which checks it again
    on today's rosters under the same rule it was made with (TRADE-TALKS-2)."""
    from . import trade_talks as talks
    from .transactions import apply_trade_to_state, trade_team_ids
    candidate = deepcopy(talks.multi_candidate(offer, package))
    candidate.pop("talk", None)
    for key in ("bounded_ai_acceptance", "joiner_team_ids", "pick_rules", "evaluation_seed"):
        if key in offer and key not in candidate:
            candidate[key] = deepcopy(offer[key])
    candidate["offer_context"] = {**(offer.get("offer_context") or {}), "status": "user_override_pending_apply",
                                  "created_by_user": True, "override_team_id": user_id, "source": "trade_talk"}
    proposal_id = (candidate.get("proposal") or {}).get("id")
    save["pending_trade_proposals"] = [c for c in save.get("pending_trade_proposals", [])
                                       if ((c.get("proposal") or {}).get("id") or c.get("id")) != proposal_id] + [candidate]
    waiting = _waiting_offers(save)  # PASS61-STALE: the talks open before it, to say which this trade closes
    result = apply_trade_to_state(save, proposal_id, date=today, canonical=canonical, save_label=str(save_path))
    if result.get("status") == "applied":
        talks._close(talk, "accepted")
        close_group("accepted_executed")
        from .trade_standing import trade_done
        trade_done(save, [t for t in trade_team_ids(candidate) if t != user_id], today)
        # PASS1-1213 (talks overtaken close); PASS61-STALE: and the page says which.
        waiting = [item for item in waiting if (item.get("offer_context") or {}).get("status") != "accepted_executed"]
        closed = _close_overtaken_offers(canonical, save, waiting)
        write_save(save_path, save)
        return {"status": "applied", "result": result, "closed_offers": closed,
                "offers": user_trade_offers_payload(canonical, save_path)}
    save["pending_trade_proposals"] = [c for c in save.get("pending_trade_proposals", [])
                                       if ((c.get("proposal") or {}).get("id") or c.get("id")) != proposal_id]
    moved = _stale_offer_reason(active, save, {**offer, "proposal": candidate.get("proposal") or {}}, user_id)
    if moved:  # PASS1-1213: a piece of the three-team deal is no longer with the team giving it
        return _offer_unavailable(canonical, save_path, save, offer, (offer.get("proposal") or {}).get("id"), moved,
                                  user_id, today, active=active)
    talk["thread"].append(talks._line("them", "Things have changed on our end. That deal is off the table.", today))
    talks._close(talk, "changed")
    close_group("rejected_by_user")
    write_save(save_path, save)
    return {"status": "changed", "result": result, "talk": talk,
            "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save)}


def _accept_offer_talk(canonical: dict[str, Any], save_path: Path, save: dict[str, Any], active: dict[str, Any],
                       offer: dict[str, Any], talk: dict[str, Any], package: dict[str, Any], user_id: str, today: str,
                       close_group) -> dict[str, Any]:
    """PASS6-NEGO: accept the deal on the table in your offer talk (his yes, or his counter): checked again on today's
    rosters (pick conditions and three-team deals included) and run through the normal trade path."""
    from . import trade_offers as offers
    from . import trade_talks as talks
    from .transactions import apply_trade_to_state, trade_team_ids
    proposal_id = (offer.get("proposal") or {}).get("id")
    fresh, yes = offers.accept_check(active, save, talk, package, user_id, today, talks._seed(offer))
    if not yes:
        issue = next(iter((fresh.get("legality") or {}).get("issues") or []), "")
        words = talks.rule_words(issue)
        talk["thread"].append(talks._line("them", ("That deal can't go through anymore. " + words).strip()
                                          if (fresh.get("legality") or {}).get("status") != "legal"
                                          else "Things have changed on our end. That deal is off the table.", today))
        offers.mark_table(save, talk, "changed")   # PASS61 review: a three-team deal's third team remembers it too
        talk["table"] = None
        talk["stage"] = "build"
        write_save(save_path, save)
        return {"status": "changed", "talk": trade_talk_view(active, save, offer, user_id,
                                                             trade_presentation_context(active, save)),
                "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save)}
    fresh.setdefault("offer_context", {}).update(status="user_override_pending_apply", created_by_user=True,
                                                 override_team_id=user_id, source="trade_offer")
    fresh_id = (fresh.get("proposal") or {}).get("id")
    save["pending_trade_proposals"] = [c for c in save.get("pending_trade_proposals", [])
                                       if ((c.get("proposal") or {}).get("id") or c.get("id")) != fresh_id] + [fresh]
    partner = talk["partner_id"]
    before = talks.standing_mark(save, partner, today)
    waiting = _waiting_offers(save)
    result = apply_trade_to_state(save, fresh_id, date=today, canonical=canonical, save_label=str(save_path))
    if result.get("status") == "applied":
        offers.done(save, talk)
        talks._close(talk, "accepted")
        close_group("accepted_executed")
        from .trade_standing import trade_done
        trade_done(save, [t for t in trade_team_ids(fresh) if t != user_id], today)
        try:  # a note must never cost the trade
            note = talks.deal_note(save, partner, (team_by_id(active, partner) or {}).get("abbrev") or partner,
                                   today, before)
        except Exception:  # noqa: BLE001
            note = None
        # PASS61-DESK: the talk that became this trade (and its group) is not one the trade "closed": it was said as
        # "ATL talks closed: their deal used Deni Avdija." right after you accepted ATL's deal.
        waiting = [item for item in waiting if (item.get("offer_context") or {}).get("status") != "accepted_executed"]
        closed = _close_overtaken_offers(canonical, save, waiting)
        write_save(save_path, save)
        return {"status": "applied", "result": result, "standing_note": note, "closed_offers": closed,
                "offers": user_trade_offers_payload(canonical, save_path)}
    save["pending_trade_proposals"] = [c for c in save.get("pending_trade_proposals", [])
                                       if ((c.get("proposal") or {}).get("id") or c.get("id")) != fresh_id]
    if result.get("status") in {"not_applied_stale_assets", "not_applied_salary_legality"}:
        return _offer_unavailable(canonical, save_path, save, offer, proposal_id,
                                  _failed_apply_reason(active, save, offer, user_id, result), user_id, today,
                                  active=active)
    return {"status": result.get("status"), "result": result,
            "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save)}


def trade_call_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """You call an AI team about one of its players (TALKS-YOU-CALL): its answer opens a talk in your inbox, or ends
    the call at once ("not available"). A talk already waiting with that team about him is reopened."""
    from . import trade_talks as talks
    from .transactions import player_by_id
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    user_id = (save.get("meta") or {}).get("user_team_id")
    player_id = str(payload.get("player_id") or "")
    if not player_id or not user_id:
        raise AppActionError("Action requires player_id.")
    today = str((save.get("state") or {}).get("current_date") or CANONICAL_START_DATE)[:10]
    active = talk_league(canonical, save_path, save)
    player = player_by_id(active, player_id) or {}
    team = resolve_team(active, str(payload["team"])) if payload.get("team") else team_by_id(active, player.get("team_id"))
    if not team:
        raise AppActionError("He is not on a team you can call.")
    try:
        offer, talk = talks.place_call(active, save, team["id"], player_id, user_id, today)
    except talks.TalkError as exc:
        raise AppActionError(str(exc)) from exc
    write_talk_save(canonical, save_path, save, active)
    proposal_id = ((offer or {}).get("proposal") or {}).get("id")
    return {"status": "over" if talk.get("stage") == "over" else "open", "proposal_id": proposal_id,
            "talk": {**talk, "partner_abbrev": team.get("abbrev")},
            "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save, prepared_active=active)}


def trade_off_market_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Put a player you took off the market league-wide back on it (TRADE-TALKS-2)."""
    from .trade_talks import put_back
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    player_id = str(payload.get("player_id") or "")
    if not player_id:
        raise AppActionError("Action requires player_id.")
    changed = put_back(save, player_id)
    if changed:
        write_save(save_path, save)
    return {"status": "back_on_market" if changed else "not_found", "player_id": player_id,
            "offers": user_trade_offers_payload(canonical, save_path, prepared_save=save)}


def mark_trade_finder_offer(candidate: dict[str, Any], user_team_id: str | None) -> dict[str, Any]:
    partner_id = next(
        (
            evaluation.get("perspective_team_id")
            for evaluation in candidate.get("evaluations", [])
            if evaluation.get("perspective_team_id") != user_team_id and evaluation.get("accepted")
        ),
        None,
    )
    if not partner_id:
        return candidate
    candidate["offer_context"] = {
        **(candidate.get("offer_context") or {}),
        "status": "finder_offer_pending_user_acceptance",
        "source": "trade_finder",
        "finder_partner_team_id": partner_id,
        "finder_partner_accepted": True,
    }
    return candidate


def accept_trade_finder_offer(candidate: dict[str, Any], user_team_id: str | None) -> dict[str, Any] | None:
    if candidate.get("near_legal"):
        return None  # TRADE-ANYTHING-ELSE: breaks a rule as it stands; the user fixes it in the builder first
    candidate = mark_trade_finder_offer(candidate, user_team_id)
    context = candidate.get("offer_context") or {}
    if context.get("status") != "finder_offer_pending_user_acceptance":
        return None
    for evaluation in candidate.get("evaluations", []):
        if evaluation.get("perspective_team_id") == user_team_id:
            evaluation["accepted"] = True
            evaluation["decision"] = "accept_user_selected_finder_offer"
            evaluation.setdefault("reasons", []).append("user_selected_finder_offer")
    candidate["accepted_by_all"] = True
    candidate["offer_context"] = {**context, "status": "finder_offer_user_accepted", "user_team_id": user_team_id}
    return candidate


def partner_has_accepted(candidate: dict[str, Any], user_team_id: str | None) -> bool:
    return any(
        evaluation.get("perspective_team_id") != user_team_id and evaluation.get("accepted")
        for evaluation in candidate.get("evaluations", [])
    )


def mark_user_offer_status(save: dict[str, Any], proposal_id: str, status: str) -> None:
    for offer in save.get("user_trade_offers", []):
        if ((offer.get("proposal") or {}).get("id") or offer.get("id")) == proposal_id:
            offer.setdefault("offer_context", {})["status"] = status


def season_slideshow_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """A season slideshow (year-end recap or preseason outlook). The current season's is built on first request
    when the season-end or season-start hook has not stored it yet (a new career's first outlook)."""
    from .season_slides import (available_slideshows, build_farewells, ensure_preseason_outlook, ensure_year_end_recap,
                                pending_slideshow, stored_outlook, stored_recap, team_refs)
    from .season_expectations import with_recap_slide

    save = ensure_league_save_defaults(load_save(save_path), canonical)
    kind = str(payload.get("kind") or "")
    if kind not in {"recap", "outlook", "farewell"}:
        raise AppActionError("Choose the year-end recap, the preseason outlook or the farewells.")
    current = str((save.get("meta") or {}).get("season") or "")
    season = str(payload.get("season") or current)
    if kind == "farewell":
        # HALL-OF-FAME: read from the retired greats' stored careers; nothing is built or saved.
        data = build_farewells(save, season, canonical, save_path)
        if data is None:
            raise AppActionError("That slideshow is not available yet.")
        return {"slideshow": data, "available": available_slideshows(save), "pending": pending_slideshow(save)}
    data = stored_recap(save, season, save_path) if kind == "recap" else stored_outlook(save, season, save_path)
    from .season_slides import OUTLOOK_FORMAT
    if kind == "outlook" and data is not None and season == current and data.get("format") != OUTLOOK_FORMAT \
            and str((save.get("state") or {}).get("phase") or "") == "preseason":
        data = None   # an older layout, rebuilt below while the season has not started
    if data is None and season == current:
        data = (ensure_year_end_recap(canonical, save, save_path) if kind == "recap"
                else ensure_preseason_outlook(canonical, save, save_path))
        if data is not None:
            write_save(save_path, save)
    if data is None:
        raise AppActionError("That slideshow is not available yet.")
    if kind == "recap":
        data = with_recap_slide(canonical, save, data, team_refs(canonical))
    return {"slideshow": data, "available": available_slideshows(save), "pending": pending_slideshow(save)}


def season_slideshow_seen_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Record that a slideshow has opened, so it opens by itself only once."""
    from .season_slides import available_slideshows, mark_seen, pending_slideshow

    save = ensure_league_save_defaults(load_save(save_path), canonical)
    kind = str(payload.get("kind") or "")
    if kind not in {"recap", "outlook", "farewell"}:
        raise AppActionError("Choose the year-end recap, the preseason outlook or the farewells.")
    mark_seen(save, kind, str(payload.get("season") or (save.get("meta") or {}).get("season") or ""))
    write_save(save_path, save)
    return {"status": "seen", "available": available_slideshows(save), "pending": pending_slideshow(save)}


def sim_recap_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    """The recap of a sim step that just ended (sim_recap.py). Read-only; asked for once, when the step ends."""
    from .sim_recap import build_sim_recap

    from_date, through_date = str(payload.get("from_date") or "")[:10], str(payload.get("through_date") or "")[:10]
    try:
        date.fromisoformat(from_date), date.fromisoformat(through_date)
    except ValueError as exc:
        raise AppActionError("The recap needs the first and last day of the stretch.") from exc
    context = dashboard_read_context(canonical, save_path)
    save = context["save"]
    if not (save.get("game_settings") or {}).get("sim_recap", False):
        return {"recap": None}
    return {"recap": build_sim_recap(context["active"], save, save_path, from_date, through_date)}


def advance_action(root: Path, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    prepared_save = copy_plain(normalized_read_save(canonical, save_path)) if save_path.exists() else None
    from .contract_talks import alert_ids
    alerts_before = alert_ids(prepared_save) if prepared_save is not None else set()   # PASS61: contract_alerts below
    saved_seed = (prepared_save or {}).get("meta", {}).get("seed")
    seed = int(payload["seed"] if payload.get("seed") is not None else (saved_seed if saved_seed is not None else 1))
    deadline_stop = None
    postseason_stop = None
    option_stop = None
    lottery_stop = None
    # LOTTERY-EVENT: the game's own sim buttons ("interactive") stop on the draft lottery's May date, and nothing is
    # simulated until the person playing has opened it (watched the reveal or skipped to the result).
    from .player_people import stopping_for_requests
    interactive = stopping_for_requests()
    lottery_hold = lottery_event_pending(prepared_save) if interactive and prepared_save is not None else None
    if prepared_save is not None and not lottery_hold:
        current = prepared_save.get("state", {}).get("current_date") or CANONICAL_START_DATE
        if payload.get("postseason_exit"):
            if not postseason_exit_required(prepared_save):
                raise ValueError("The completed postseason is not awaiting a lottery handoff.")
            year = str(prepared_save["playoff_state"].get("year") or int(prepared_save["meta"]["season"][:4]) + 1)
            prepared_save["postseason_exit_confirmed"] = year
            from .offseason_calendar import offseason_dates
            payload = {"to_date":max(current, offseason_dates(int(year))["offseason_opens"]), "postseason_exit":True}
            write_save(save_path, prepared_save)
        elif postseason_exit_required(prepared_save):
            snapshot = dashboard_snapshot_payload(root, canonical, save_path, {"leader_limit":9, "prospect_limit":8})
            return {"status":"postseason_complete", "result":{"through_date":current, "games_simulated":0},
                    "home":snapshot["home"], "dashboard_snapshot":snapshot}
        if payload.get("draft_enter"):
            year = str(int(prepared_save["meta"]["season"][:4]) + 1)
            if not prepared_save.get("draft_orders", {}).get(year):
                raise ValueError("Reveal the lottery before entering draft night.")
            from .offseason_calendar import offseason_dates
            payload = {"to_date":max(current, offseason_dates(int(year))["draft_round_one"]), "draft_enter":True}
        deadline = trade_deadline_date(season_start_year_from_date(current))
        target = (
            add_days(current, int(payload["days"])) if payload.get("days") is not None
            else next_event_date(root, canonical, prepared_save) if payload.get("next_event") or payload.get("postseason_sim")
            else payload.get("to_date")
        )
        # Approval applies only when resuming from this deadline, never to an
        # earlier date or a future season's deadline.
        approved = current == deadline and payload.get("trade_deadline_confirmed") == deadline
        if target and current <= deadline <= target and not approved:
            deadline_stop = {"date": deadline, "requested_to_date": target}
            payload = {**payload, "to_date": deadline, "next_event": False}
            payload.pop("days", None)
        # FA-REAL slice 2: the rookie-scale option deadline (October 31 or the next weekday) stops the calendar when
        # the user still has an option to decide; advancing again lets an undecided one lapse.
        option_stop = rookie_option_stop(canonical, prepared_save, current, target) if not deadline_stop else None
        if option_stop:
            payload = {**payload, "to_date": option_stop["date"], "next_event": False}
            payload.pop("days", None)
        boundary = f"{int(prepared_save.get('meta', {}).get('season', current[:4])[:4]) + 1}-04-13"
        postseason_approved = prepared_save.get("postseason_entry_confirmed") == boundary
        if prepared_save.get("playoff_state", {}).get("games"):
            # Careers already played under the old playoff controls have
            # crossed this boundary; don't pretend their games haven't begun.
            prepared_save["postseason_entry_confirmed"] = boundary
            postseason_approved = True
        if current >= boundary and payload.get("postseason_confirmed") == boundary:
            prepared_save["postseason_entry_confirmed"] = boundary
            postseason_approved = True
        if not deadline_stop and target and not postseason_approved and (
            current <= boundary <= target
            or prepared_save.get("state", {}).get("phase") in {"play_in", "playoffs"}
        ):
            stop_date = max(current, boundary)
            postseason_stop = {"date": boundary, "requested_to_date": target}
            payload = {**payload, "to_date": stop_date, "next_event": False}
            payload.pop("days", None)
        # LOTTERY-EVENT: a day, week or month sim that would cross the lottery date ends on it. (The postseason
        # buttons stop inside the playoff loop, save.simulate_playoff_day.)
        lottery_day = (lottery_pause_date(prepared_save, current, target)
                       if target and payload.get("postseason_sim") is None
                       and not (deadline_stop or option_stop or postseason_stop) else None)
        if lottery_day:
            lottery_stop = {"date": lottery_day, "requested_to_date": target}
            payload = {**payload, "to_date": lottery_day, "next_event": False}
            payload.pop("days", None)
    # PASS61-STOP: a plain sim from the game's own buttons may drop its first day when Stop comes before anything of it
    # is shown (save.drop_first_day_if_stopped): prepared_save is this action's own copy, written only by the advance.
    # Not after an answer this action put into that copy (an exit, a confirmation), which only the save would keep.
    droppable = interactive and not any(payload.get(key) for key in (
        "postseason_exit", "draft_enter", "postseason_confirmed", "trade_deadline_confirmed"))
    drop_kwargs = {"drop_unshown_first_day": True} if droppable else {}
    if lottery_hold:
        current = prepared_save.get("state", {}).get("current_date") or CANONICAL_START_DATE
        result = {"status": "draft_lottery", "through_date": current, "games_simulated": 0}
    elif deadline_stop and current == deadline:
        result = {"status": "trade_deadline", "through_date": current, "games_simulated": 0}
    elif postseason_stop:
        result = advance_save(root, canonical, save_path, to_date=payload["to_date"], seed=seed,
                              prepared_save=prepared_save, stop_before_postseason_games=True)
    elif payload.get("tipoff_through") is not None and prepared_save is not None:
        # REAL-TIME-CLOCK: the games tipping off now, on the day the clock is running. Anything that must be answered
        # before that day starts has already stopped it above, as for a one-day sim.
        if option_stop and option_stop["date"] == current:
            result = {"status": "advanced", "through_date": current, "games_simulated": 0}
        else:
            from .day_clock import play_tipoffs
            result = play_tipoffs(root, canonical, save_path, prepared_save, int(payload["tipoff_through"]), seed)
            deadline_stop = option_stop = postseason_stop = lottery_stop = None   # they belong to the day's end
    elif payload.get("postseason_sim") is not None:
        mode = payload["postseason_sim"]
        if mode not in {"game", "series", "all"}:
            raise ValueError("Unknown postseason simulation mode.")
        if prepared_save is None or prepared_save.get("state", {}).get("phase") not in {"play_in", "playoffs"}:
            raise ValueError("Postseason simulation is only available during the postseason.")
        if prepared_save.get("playoff_state", {}).get("status") == "completed":
            result = advance_save(root, canonical, save_path, next_event=True, seed=seed, prepared_save=prepared_save)
        else:
            advance_save(root, canonical, save_path, to_date=current, seed=seed,
                         prepared_save=prepared_save, stop_before_postseason_games=True, playoff_games_follow=True)
            before_games = len(prepared_save.get("schedule_state", {}).get("simulated_game_ids", []))
            simulated = simulate_playoff_action(canonical, save_path, root, seed, mode="round" if mode == "series" else mode, hold_postseason=True)
            after = load_save(save_path)
            emit_progress(after, "saved")   # the games are played and written: now Home is being built
            result = {**simulated["result"], "status":"stopped" if simulation_stop_requested() else simulated.get("status"),
                      "lottery_stop":bool(simulated.get("lottery_stop")),
                      "through_date":after["state"]["current_date"],
                      "games_simulated":len(after.get("schedule_state", {}).get("simulated_game_ids", [])) - before_games}
    elif payload.get("days") is not None:
        current = (prepared_save or {}).get("state", {}).get("current_date") or CANONICAL_START_DATE
        target = add_days(current, int(payload["days"]))
        checkpoint_args = (root, canonical, save_path, target, seed, int(payload.get("checkpoint_days") or 31))
        result = (
            advance_with_checkpoints(*checkpoint_args, prepared_save=prepared_save, **drop_kwargs)
            if prepared_save is not None
            else advance_with_checkpoints(*checkpoint_args)
        )
    elif payload.get("to_date") and payload.get("checkpoint_days") is not None:
        # Milestone buttons still need intermediate AI checkpoints. The user
        # sees one action, but records, injuries, and team needs evolve before
        # the deadline or season-end target is reached.
        checkpoint_args = (
            root,
            canonical,
            save_path,
            str(payload["to_date"]),
            seed,
            int(payload.get("checkpoint_days") or 31),
        )
        result = (
            advance_with_checkpoints(*checkpoint_args, prepared_save=prepared_save, **drop_kwargs)
            if prepared_save is not None
            else advance_with_checkpoints(*checkpoint_args)
        )
    else:
        advance_kwargs = {
            "to_date": payload.get("to_date"),
            "next_event": bool(payload.get("next_event", False)),
            "seed": seed,
            "pause_at_champion":not bool(payload.get("postseason_exit")),
        }
        if prepared_save is not None:
            advance_kwargs["prepared_save"] = prepared_save
            advance_kwargs.update(drop_kwargs)
        result = advance_save(root, canonical, save_path, **advance_kwargs)
    if bool(payload.get("process_ai", True)):
        # advance_save owns the chronological AI pass after games, health, and
        # development are committed. Re-running it here repeats expensive
        # candidate searches against an unchanged date without adding context.
        result = {
            **result,
            "ai_processing": {
                "status": "processed_during_advance",
                "applied_count": int(result.get("ai_applied_count") or 0),
            },
        }
    if not save_path.exists():
        # Retain the lightweight seam used by callers that supply their own
        # persistence layer or a mocked advancement backend.
        return {"status": "stopped" if result.get("status") == "stopped" else "advanced", "result": result, "home": home_payload(root, canonical, save_path)}
    if result.get("status") == "stopped":
        # Stopped on the way there (the Stop button or a hurt player): the deadline or boundary ahead is not reached.
        deadline_stop = option_stop = postseason_stop = None
    status = ("stopped" if result.get("status") == "stopped" else "trade_deadline" if deadline_stop
              else "rookie_option_deadline" if option_stop else "postseason" if postseason_stop else "advanced")
    lottery_checkpoint = None
    from .save_recovery import headless_run
    if interactive:
        # SAVE-WAIT: the read Home's data is built from (the same save, normalized the same way), instead of reading
        # the new save once for this check and again for Home.
        pending = lottery_hold or lottery_event_pending(
            normalized_read_save(canonical, save_path) if headless_run()
            else dashboard_read_context(canonical, save_path)["save"])
        if pending:
            status = "draft_lottery"
            lottery_checkpoint = {**pending, "requested_to_date": (lottery_stop or {}).get("requested_to_date")}
    if headless_run():
        # A scripted run never shows the home screen; building it costs seconds per step late in a career.
        return {"status": status, "trade_deadline_checkpoint": deadline_stop, "postseason_checkpoint": postseason_stop,
                "rookie_option_checkpoint": option_stop, "lottery_checkpoint": lottery_checkpoint, "result": result,
                "home": {}, "dashboard_snapshot": None}
    snapshot = dashboard_snapshot_payload(
        root,
        canonical,
        save_path,
        {"leader_limit": 9, "prospect_limit": 8},
    )
    # PASS6-CALL: offers from your players (or free agents) that came during the sim: his call, his counter, a call
    # back. The sim stopped at the end of that day; the page shows each with a button that opens his talks.
    return {"status": status, "trade_deadline_checkpoint": deadline_stop, "postseason_checkpoint": postseason_stop,
            "rookie_option_checkpoint": option_stop, "lottery_checkpoint": lottery_checkpoint, "result": result,
            "home": snapshot["home"], "dashboard_snapshot": snapshot, "injury_stops": injury_stops(),
            "talk_stops": talk_stops(), "contract_alerts": new_contract_alerts(canonical, save_path, alerts_before, result),
            **sim_end_home_answers(canonical, save_path)}


def new_contract_alerts(canonical: dict[str, Any], save_path: Path, before: set[str], result: dict[str, Any]) -> list[dict[str, Any]]:
    """PASS61: the contract-talk alerts this advance added (a call, a counter, a result), for the buttons that advance
    without the live updates (the draft's and the market's "Next phase"): the page shows each as a notice, as a watched
    sim does. A watched sim has shown them already (the page keeps each notice once). Reuses the read Home was just
    built from; a dropped first day (Stop) added nothing."""
    if result.get("dropped_day"):
        return []
    try:
        from .contract_talks import new_alerts
        return new_alerts(dashboard_read_context(canonical, save_path)["save"], before)
    except Exception:  # noqa: BLE001 - the notices are extras; the advance itself is done
        return []


def sim_end_home_answers(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    """Today's storylines and the trade market, sent with a sim's result (pass 3, 2026-12-14).

    Home asked for them once the page had been drawn, so every sim ended in two steps: the page, then a second or so
    later the storylines list changing under the user. Both reuse the read the snapshot just built (about 50 ms
    together). A failure here leaves them out, and the page asks for them as before.
    """
    answers: dict[str, Any] = {}
    try:
        context = dashboard_read_context(canonical, save_path)
        answers["home_storylines"] = home_storylines_payload(canonical, save_path, context=context)
        answers["trade_market"] = trade_market_payload(canonical, save_path, context=context)
    except Exception:
        return {}
    return answers


def rookie_option_stop(canonical: dict[str, Any], save: dict[str, Any], current: str, target: str | None) -> dict[str, Any] | None:
    """Stop at the rookie-scale option deadline if the user has an option there still to decide."""
    from .save import rookie_option_deadline_for
    from .offseason_decisions import user_pending_options
    if not target:
        return None
    deadline = rookie_option_deadline_for(save)
    if not (current < deadline <= target):   # a one-day step onto the date stops too (the real-time clock moves this way)
        return None
    pending = user_pending_options(canonical, save, kinds={"rookie_option"})
    if not pending:
        return None
    return {"date": deadline, "requested_to_date": target, "pending": [
        {"player_id": r["player_id"], "name": r.get("name"), "salary_millions": round(r["salary"] / 1e6, 2),
         "season": r["season"]} for r in pending]}


def advance_with_checkpoints(
    root: Path,
    canonical: dict[str, Any],
    save_path: Path,
    target: str,
    seed: int,
    checkpoint_days: int,
    *,
    prepared_save: dict[str, Any] | None = None,
    drop_unshown_first_day: bool = False,
) -> dict[str, Any]:
    save = prepared_save if prepared_save is not None else ensure_league_save_defaults(load_save(save_path), canonical)
    # Keep the legacy argument for callers; core advancement owns daily steps.
    return advance_save(root, canonical, save_path, to_date=target, seed=seed, prepared_save=save, pause_at_champion=True,
                        **({"drop_unshown_first_day": True} if drop_unshown_first_day else {}))


def owner_choose_plan_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    from .owner import choose_plan
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    result = choose_plan(save, str(payload.get("plan_id") or ""))
    if result.get("status") == "chosen":
        write_save(save_path, save)
        invalidate_read_cache(save_path)
    return result


def owner_talk_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    from .owner import answer_talk
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    result = answer_talk(save, bool(payload.get("ask")))
    if result.get("status") == "answered":
        write_save(save_path, save)
        invalidate_read_cache(save_path)
    return result


def job_offer_answer_action(canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    from .job_market import answer_offer
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    result = answer_offer(canonical, save, str(payload.get("team_id") or ""), bool(payload.get("accept")))
    if result.get("status") in {"hired", "declined"}:
        write_save(save_path, save)
        invalidate_read_cache(save_path)
    return result


DAY_SECONDS_CHOICES = (60, 120, 240, 480)   # REAL-TIME-CLOCK: how long one day lasts


def update_game_settings_action(canonical: dict[str, Any], save_path: Path, settings: dict[str, Any]) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    game_settings = ensure_game_settings(save)
    if "press_conferences_enabled" in settings and PRESS_CONFERENCES_AVAILABLE:   # removed for now (save.py)
        game_settings["press_conferences_enabled"] = bool(settings.get("press_conferences_enabled"))
    if "coach_rests_players" in settings:
        # Let the head coach rest the GM's players by the AI coaches' rule (back-to-backs, fatigue, age, late season).
        game_settings["coach_rests_players"] = bool(settings.get("coach_rests_players"))
    if "players_speak_up" in settings:
        # PLAYERS-AS-PEOPLE: off means your players keep their moods to themselves (no complaints or trade requests).
        game_settings["players_speak_up"] = bool(settings.get("players_speak_up"))
    if "sim_recap" in settings:
        game_settings["sim_recap"] = bool(settings.get("sim_recap"))
    if "real_time_clock" in settings:
        game_settings["real_time_clock"] = bool(settings.get("real_time_clock"))
    if "day_seconds" in settings:
        if settings.get("day_seconds") not in DAY_SECONDS_CHOICES:
            raise AppActionError("Choose how long a day lasts from the list.")
        game_settings["day_seconds"] = settings["day_seconds"]
    if "injury_stop" in settings:
        if settings.get("injury_stop") not in INJURY_STOP_CHOICES:
            raise AppActionError("Choose off, your starters or your own list.")
        game_settings["injury_stop"] = settings["injury_stop"]
    if "injury_stop_player_ids" in settings:
        chosen = settings.get("injury_stop_player_ids")
        if not isinstance(chosen, list) or len(chosen) > 30 or not all(isinstance(value, str) for value in chosen):
            raise AppActionError("The injury list is a list of your players.")
        game_settings["injury_stop_player_ids"] = list(dict.fromkeys(chosen))
    current = save.get("state", {}).get("current_date")
    if current:
        save["state"]["legal_actions"] = save_legal_actions_for_date(save, current)
    write_save(save_path, save)
    return {"status": "updated", "game_settings": game_settings, "press_conferences_enabled": press_conferences_enabled(save)}


def current_game_settings(
    canonical: dict[str, Any],
    save_path: Path,
    *,
    prepared_save: dict[str, Any] | None = None,
) -> dict[str, Any]:
    save = prepared_save if prepared_save is not None else ensure_league_save_defaults(load_save(save_path), canonical)
    return ensure_game_settings(save)


def active_canonical(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    return with_transaction_context(canonical_with_save(canonical, save))


def trade_finder_unavailable_from(active: dict[str, Any], specs: list[dict[str, Any]], today: str) -> list[dict[str, Any]]:
    """For each player in a finder search who can't be traded yet: his name and the first day he can be (or None).

    The screen sends each player as {kind, value} with the id (older screens: the name); engine callers use {id}.
    """
    from .trade_finance_search import unavailable_players
    from .trade_near_legal import tradable_from
    held = unavailable_players(active, today)
    names = {str(p.get("id")): p.get("name") for p in active.get("players", [])}
    ids_by_name = {name: pid for pid, name in names.items() if pid in held}
    chosen: list[str] = []
    for spec in specs or []:
        if spec.get("kind") != "player":
            continue
        ref = str(spec.get("id") or spec.get("value") or "")
        pid = ref if ref in held else ids_by_name.get(ref)
        if pid and pid not in chosen:
            chosen.append(pid)
    return [{"name": names.get(pid) or pid, "date": tradable_from(active, pid, today)} for pid in chosen]


def resolve_app_save_path(save_dir: Path, payload: dict[str, Any]) -> Path:
    boundary = save_dir.resolve()
    raw = payload.get("save_path") or payload.get("path")
    if raw:
        path = Path(raw)
        if not path.is_absolute():
            if path.parts and path.parts[0] == save_dir.name:
                path = boundary.parent / path
            else:
                path = boundary / path
    else:
        save_name = payload.get("save_name") or payload.get("save_id")
        if not save_name:
            raise AppActionError("Action requires save_path, path, save_name, or save_id.")
        name = str(save_name)
        path = boundary / (name if name.endswith(".json") else f"{name}.json")
    try:
        path = path.resolve()
        path.relative_to(boundary)
        # Recovery and locking also open predictable companion paths. Check
        # these even when the manifest is missing and only recovery remains.
        for companion in (
            previous_backup_path(path), path.with_name(path.name + ".restore-pending.nbagm.zip"),
            path.with_name(f".{path.name}.lock"), path.with_name(path.name + ".pre-history-v1.bak"),
        ):
            companion.resolve().relative_to(boundary)
    except (ValueError, OSError, RuntimeError) as exc:
        raise AppActionError("Save paths must stay inside the configured save directory.") from exc
    return path


def validate_app_save_paths(save_dir: Path, payload: dict[str, Any]) -> None:
    """Preflight both path aliases, including fields ignored by some actions."""
    for key in ("save_path", "path"):
        if payload.get(key):
            resolve_app_save_path(save_dir, {key: payload[key]})


def save_file_revision(path: Path) -> tuple[int, int]:
    stat = path.stat()
    return stat.st_mtime_ns, stat.st_size


def normalized_read_save(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    """Reuse a dashboard-normalized save without forcing active projections."""
    key = str(save_path.resolve())
    revision = save_file_revision(save_path)
    with _READ_CACHE_GUARD:
        cached = _READ_CACHE.get(key)
        if cached and cached.get("revision") == revision and cached.get("canonical_identity") == canonical.get("_baseline_identity", id(canonical)):
            validate_save_components(save_path, cached["save"])
            _READ_CACHE[key] = _READ_CACHE.pop(key)
            return cached["save"]
    return ensure_league_save_defaults(load_save(save_path), canonical)


def _cached_read_context(key: str, revision: tuple[int, int], canonical_identity: Any, save_path: Path) -> dict[str, Any] | None:
    with _READ_CACHE_GUARD:
        cached = _READ_CACHE.get(key)
        if cached and cached.get("revision") == revision and cached.get("canonical_identity") == canonical_identity:
            validate_save_components(save_path, cached["save"])
            _READ_CACHE[key] = _READ_CACHE.pop(key)
            return cached
    return None


def dashboard_read_context(canonical: dict[str, Any], save_path: Path) -> dict[str, Any]:
    key = str(save_path.resolve())
    canonical_identity = canonical.get("_baseline_identity", id(canonical))
    cached = _cached_read_context(key, save_file_revision(save_path), canonical_identity, save_path)
    if cached is not None:
        return cached
    # One build per save at a time (LOAD-SPEED). Opening a save sends about a dozen reads at once; each used to
    # build the same league side by side, and on a just-started server every one of them took 15-25 s. The others
    # now wait for the first build and share it. Builds only read, so no writer waits on this lock.
    with _READ_CACHE_GUARD:
        build_lock = _READ_BUILD_LOCKS.setdefault(key, threading.RLock())
    with build_lock:
        revision = save_file_revision(save_path)
        cached = _cached_read_context(key, revision, canonical_identity, save_path)
        if cached is not None:
            return cached
        save = ensure_league_save_defaults(load_save(save_path), canonical)
        carried = _talk_league_for_reads(key, save, canonical_identity)
        active = carried["base"] if carried else canonical_with_save(canonical, save)
        active["_read_only_league"] = True   # nothing edits it in place: playoff_level keeps each team's rotation
        context = {
            "revision": revision,
            "canonical_identity": canonical_identity,
            "save": save,
            "active": active,
            "snapshots": {},
            "phase_payloads": {},
            "build_lock": threading.RLock(),
        }
        if carried:
            context["dashboard_active"] = carried["active"]
        with _READ_CACHE_GUARD:
            _READ_CACHE.pop(key, None)
            _READ_CACHE[key] = context
            while len(_READ_CACHE) > _READ_CACHE_LIMIT:
                _READ_CACHE.pop(next(iter(_READ_CACHE)))
        return context


def _context_build_lock(context: dict[str, Any]) -> Any:
    lock = context.get("build_lock")
    return lock if lock is not None else nullcontext()


def transaction_read_active(context: dict[str, Any]) -> dict[str, Any]:
    """Share valuations across the dashboard, feed, assets and player cards.

    The owning context is discarded whenever the save revision changes, so
    trades, contracts, health and development still get fresh projections.
    Built once even when several reads ask at the same moment (LOAD-SPEED).
    """
    cached = context.get("dashboard_active")
    if cached is None:
        with _context_build_lock(context):
            cached = context.get("dashboard_active")
            if cached is None:
                cached = with_transaction_context(context["active"])
                context["dashboard_active"] = cached
    return cached


def contract_read_active(context: dict[str, Any]) -> dict[str, Any]:
    """Lazily build the expensive contract market projection once per revision."""
    cached = context.get("contract_active")
    if isinstance(cached, dict):
        return cached
    with _context_build_lock(context):
        cached = context.get("contract_active")
        if isinstance(cached, dict):
            return cached
        active = with_contract_context(context["active"])
        context["contract_active"] = active
        return active


def extension_read_active(context: dict[str, Any]) -> dict[str, Any]:
    """The league with extension projections, built once per save revision (PASS1-1213: opening contract talks rebuilt
    it every time, 1.5-3 s). Built on the shared transaction league, which ``with_extension_context`` starts from."""
    cached = context.get("extension_active")
    if isinstance(cached, dict):
        return cached
    with _context_build_lock(context):
        cached = context.get("extension_active")
        if isinstance(cached, dict):
            return cached
        active = with_extension_context(transaction_read_active(context))
        context["extension_active"] = active
        return active


def invalidate_read_cache(save_path: Path) -> None:
    with _READ_CACHE_GUARD:
        _READ_CACHE.pop(str(save_path.resolve()), None)
    drop_talk_league(save_path)


# TALK-REPLY-SPEED: the league a reply in a trade talk works in, kept for the next reply.
# A reply used to build the league from the save twice (to answer, then again to draw the inbox) and again on the
# next reply, because writing the save changes the read cache's key. What a reply changes in the save is the talk
# and the office's memory of you (user_trade_offers, and the trade_market ledger's not-available, refused-price,
# call, lowball, dealing and standing entries); the league built from the save does not read those, so the league
# that answered is still the right one afterwards (tests/test_talk_reply_speed.py checks that key by key). It is kept
# under the save's own snapshot id, which every write replaces: anything else that changes the save makes the next
# reply build a fresh league. An accepted trade changes the league itself and keeps nothing.
_TALK_LEAGUE: dict[str, dict[str, Any]] = {}
_TALK_LEAGUE_GUARD = threading.Lock()


def drop_talk_league(save_path: Path) -> None:
    with _TALK_LEAGUE_GUARD:
        _TALK_LEAGUE.pop(str(save_path.resolve()), None)


def _snapshot_id(save: dict[str, Any]) -> str | None:
    return (save.get("meta") or {}).get("save_snapshot_id") or None


def talk_league(canonical: dict[str, Any], save_path: Path, save: dict[str, Any]) -> dict[str, Any]:
    """The league for a reply in a talk about this save: the one the last reply kept, or the one the screens already
    built (the read cache), when it is for exactly this save; otherwise built here from ``save``."""
    key = str(save_path.resolve())
    identity = canonical.get("_baseline_identity", id(canonical))
    snapshot = _snapshot_id(save)
    if snapshot:
        with _TALK_LEAGUE_GUARD:
            held = _TALK_LEAGUE.get(key)
        if held is not None and held["snapshot"] == snapshot and held["identity"] == identity:
            return held["active"]
        with _READ_CACHE_GUARD:
            cached = _READ_CACHE.get(key)
        if (cached is not None and cached.get("canonical_identity") == identity
                and _snapshot_id(cached["save"]) == snapshot and cached.get("dashboard_active") is not None):
            return cached["dashboard_active"]
    return with_transaction_context(canonical_with_save(canonical, save))


def write_talk_save(canonical: dict[str, Any], save_path: Path, save: dict[str, Any], active: dict[str, Any]) -> None:
    """Write the save after a move in a talk (no restore point: see write_save) and keep the league that answered it
    for the next reply. Not for an accepted trade, which writes the save the ordinary way.

    The screens' next read reuses it too (PASS1-1213): when the league that answered came from the read cache, its
    base league is kept with it, and ``dashboard_read_context`` builds the new revision's context from the pair
    instead of rebuilding the league (1-1.5 s after every talk move: opening a counteroffer, a player's page, the
    Trade Room's team lists). Everything else in the read context (Home's snapshot, team lists, cards) is built
    fresh, since those read the talk."""
    key = str(save_path.resolve())
    identity = canonical.get("_baseline_identity", id(canonical))
    with save_lock(save_path):
        with _READ_CACHE_GUARD:
            cached = _READ_CACHE.get(key)
        with _TALK_LEAGUE_GUARD:
            held = _TALK_LEAGUE.get(key)
        base = None
        if cached is not None and cached.get("dashboard_active") is active and cached.get("canonical_identity") == identity:
            base = cached.get("active")
        elif held is not None and held.get("active") is active and held.get("identity") == identity:
            base = held.get("base")
        write_save(save_path, save, restore_point=False)
        snapshot = _snapshot_id(save)
        with _TALK_LEAGUE_GUARD:
            _TALK_LEAGUE.clear()
            if snapshot:
                _TALK_LEAGUE[key] = {"snapshot": snapshot, "active": active, "base": base, "identity": identity}


def _talk_league_for_reads(key: str, save: dict[str, Any], identity: Any) -> dict[str, Any] | None:
    """The kept talk league and its base, when they were built for exactly this save (same snapshot id) and the base
    is known; otherwise None and the read context builds its own."""
    snapshot = _snapshot_id(save)
    if not snapshot:
        return None
    with _TALK_LEAGUE_GUARD:
        held = _TALK_LEAGUE.get(key)
    if held is None or held.get("base") is None or held["snapshot"] != snapshot or held["identity"] != identity:
        return None
    return held


def user_team_abbrev(canonical: dict[str, Any], save_path: Path) -> str:
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    return str(save.get("meta", {}).get("user_team_abbrev") or "GSW")


def random_team_abbrev(canonical: dict[str, Any], seed: int | None) -> str:
    teams = sorted(canonical.get("teams", []), key=lambda item: item.get("abbrev", ""))
    rng = random.Random(seed) if seed is not None else random.SystemRandom()
    return str(rng.choice(teams)["abbrev"]) if teams else "GSW"


def safe_filename(value: str) -> str:
    cleaned = "".join(char.lower() if char.isalnum() else "_" for char in value).strip("_")
    return cleaned or stable_id("save_name", value)


def add_days(value: str, days: int) -> str:
    return (date.fromisoformat(str(value)[:10]) + timedelta(days=int(days))).isoformat()


def current_draft_year(save: dict[str, Any]) -> str:
    phase = str((save.get("state") or {}).get("phase") or "")
    season = str((save.get("meta") or {}).get("season") or CANONICAL_SEASON)
    start = int(season.split("-")[0])
    if phase in {"draft_lottery", "draft", "re_signing", "free_agency", "offseason"}:
        start += 1
    return str(start + 1 if phase not in {"draft_lottery", "draft", "re_signing", "free_agency", "offseason"} else start)


def compact_position(position: Any) -> str:
    text = str(position or "-").upper().replace("POSITION_", "")
    for separator in ["/", ",", "-", " "]:
        if separator in text:
            text = text.split(separator)[0]
            break
    text = text.strip()
    return text if text in {"PG", "SG", "SF", "PF", "C"} else text[:3] or "-"


def height_label(player: dict[str, Any]) -> str:
    inches = player.get("height_inches")
    if inches:
        value = int(round(float(inches)))
        return f"{value // 12}'{value % 12}\""
    return str(player.get("height") or "--")


def health_label(state: dict[str, Any] | None, current_date: str | None = None) -> dict[str, Any]:
    if not state:
        return {"status": "healthy", "label": "Healthy"}
    status = str(state.get("availability_status") or "active")
    if status == "active":
        from .sim import rust_display
        return {"status": "healthy", "label": "Healthy", "games_missed": int(state.get("games_missed") or 0), **rust_display(state)}
    severity = state.get("injury_severity") or state.get("current_injury_severity") or "out"
    display = player_health_label(state, current_date)
    return {
        "status": status,
        "label": display.get("label") or str(severity).replace("_", " "),
        "return_date": state.get("return_date"),
        "days_left": display.get("days_left"),
        "games_missed": int(state.get("games_missed") or 0),
        # Pass 4: whether a games count can be known (save.player_health_label), so no screen guesses one.
        **{key: display[key] for key in ("games_left", "schedule", "beyond_schedule") if key in display},
    }


def _pending_option(row: dict[str, Any]) -> str | None:
    """The option kind of a contract season still to be decided (an exercised option is signed money)."""
    from .offseason_decisions import OPTION_TYPES
    kind = str(row.get("option_type") or "")
    return kind if kind in OPTION_TYPES and not row.get("option_exercised") else None


def block_contract_terms(contract: dict[str, Any] | None, active_season: str) -> list[dict[str, Any]]:
    """Summarize remaining deals by actual extension boundaries, not annual raises.

    The boundaries are where a later deal starts (save.contract_deal_starts), not the season it was signed in: an
    extension signed in 2032-33 that starts in 2034-35 splits there (Pass 4: Acuff read as one $43.7M deal). Signed
    seasons only: an option year still to be decided is someone's choice, not a signed year (user, 2026-12-06), and
    `contract_summary` names it after the terms, as the screens do (contractSpan)."""
    from .save import contract_deal_starts
    contract = contract or {}
    rows = sorted((row for row in contract.get("seasons", [])
                   if str(row.get("season") or "") >= active_season and float(row.get("salary") or 0) > 0
                   and not _pending_option(row)),
                  key=lambda row: str(row.get("season") or ""))
    starts = set(contract_deal_starts(contract))
    terms = []
    for row in rows:
        if not terms or str(row.get("season") or "") in starts:
            terms.append({"salary": float(row["salary"]), "years": 1, "start_season": row["season"]})
        else:
            terms[-1]["years"] += 1
    return terms


_OPTION_NAMES = {"team_option": "team option", "player_option": "player option",
                 "early_termination": "early termination option"}


def contract_summary(contract: dict[str, Any] | None, active_season: str = "") -> str:
    """"$43.7M × 1, $56.4M × 2 + player option": the signed terms, then the option years by name (contractSpan)."""
    if not contract:
        return ""
    season = active_season or str(contract.get("_active_season") or "")
    terms = block_contract_terms(contract, season)
    text = ", ".join(f"${term['salary'] / 1_000_000:.1f}M × {term['years']}" for term in terms)
    options = [_OPTION_NAMES[kind] for row in sorted(contract.get("seasons", []), key=lambda row: str(row.get("season") or ""))
               if str(row.get("season") or "") >= season and float(row.get("salary") or 0) > 0
               and (kind := _pending_option(row))]
    words = " + ".join(f"{options.count(name)} {name}s" if options.count(name) > 1 else name
                       for name in dict.fromkeys(options))
    if not text and options:
        first = next(row for row in sorted(contract.get("seasons", []), key=lambda row: str(row.get("season") or ""))
                     if str(row.get("season") or "") >= season and float(row.get("salary") or 0) > 0)
        text = f"${float(first['salary']) / 1_000_000:.1f}M"
    return f"{text} + {words}" if words else text


def top_trait_snapshot(attrs: dict[str, Any]) -> str:
    labels = [
        ("shooting", "shoot"),
        ("creation", "create"),
        ("defense", "def"),
        ("rim_deterrence", "rim"),
        ("passing", "pass"),
        ("rebounding", "reb"),
    ]
    top = sorted(labels, key=lambda item: float(attrs.get(item[0]) or 0.0), reverse=True)[:3]
    return ", ".join(f"{label} {float(attrs.get(key) or 0):.0f}" for key, label in top)
