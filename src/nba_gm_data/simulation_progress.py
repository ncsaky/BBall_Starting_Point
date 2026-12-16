"""Read-only, request-local simulation telemetry; never part of a saved game."""
from contextlib import contextmanager
from contextvars import ContextVar
from copy import deepcopy
from threading import Event
from typing import Callable, Any

_listener: ContextVar[Callable[[dict[str, Any]], None] | None] = ContextVar("simulation_progress", default=None)
_stop_event: ContextVar[Event | None] = ContextVar("simulation_stop_event", default=None)
# What this request has noticed for the person playing (sim_watch.py): offers already reported, why it stopped.
_watch: ContextVar[dict[str, Any] | None] = ContextVar("simulation_watch", default=None)

# What Home's box score shows, sent with your own team's games so it can follow a week or a month as it plays.
BOX_LINE_KEYS = ("player_id", "player_name", "team_id", "team_abbrev", "minutes", "points", "rebounds", "assists", "steals",
                 "blocks", "turnovers", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "plus_minus", "coach_calls",
                 "in_game_injury")


@contextmanager
def progress_listener(callback, *, stop_event: Event | None = None):
    token = _listener.set(callback)
    stop_token = _stop_event.set(stop_event)
    watch_token = _watch.set({})
    try:
        yield
    finally:
        _watch.reset(watch_token)
        _stop_event.reset(stop_token)
        _listener.reset(token)


def progress_listener_active() -> bool:
    return _listener.get() is not None


def simulation_stop_requested() -> bool:
    event = _stop_event.get()
    return bool(event and event.is_set())


def simulation_can_stop() -> bool:
    """A sim someone is watching: it has a Stop button. Scripted runs and tests have none."""
    return _stop_event.get() is not None


def request_simulation_stop_from_game() -> None:
    """Stop at the end of the day, exactly as the Stop button does."""
    event = _stop_event.get()
    if event is not None:
        if isinstance(event, SimulationStop):
            event.by_game = True   # PASS61-STOP: the game has a reason of its own to show; its day is never dropped
        event.set()


def watch_state() -> dict[str, Any] | None:
    return _watch.get()


def emit_progress(save, kind, *, game=None, series_id=None, rotation=None, team_signals=None, opponent=None, calendar=None,
                  offers=None, offer_count=None, next_game_plan=None, rotation_plan_list=None, talk_offers=None):
    callback = _listener.get()
    if callback is None:
        return
    event = {"kind":kind, "date":save.get("state", {}).get("current_date"),
             "phase":save.get("state", {}).get("phase")}
    if game:
        event["game"] = {key:game.get(key) for key in ("game_id", "home_team_id", "away_team_id", "home_score", "away_score")}
        user = (save.get("meta") or {}).get("user_team_id")
        if user and user in (game.get("home_team_id"), game.get("away_team_id")) and game.get("player_lines"):
            event["game"]["player_lines"] = [{key: line.get(key) for key in BOX_LINE_KEYS}
                                             for line in game["player_lines"] if line.get("minutes")]
            event["game"]["overtime_periods"] = max(
                (int(line.get("overtime_periods") or 0) for line in game.get("team_lines") or []), default=0)
    if rotation is not None:
        event["rotation"] = rotation
    if team_signals is not None:
        event["team_signals"] = team_signals
    if opponent is not None:
        event["opponent"] = opponent
    if next_game_plan is not None or rotation_plan_list is not None:
        # PASS2-1213: the Minutes chart's Next game and plan tabs, only on a day they changed (save.py).
        event["next_game_plan"] = next_game_plan
        event["rotation_plan_list"] = rotation_plan_list or []
    if calendar is not None:
        event["calendar"] = calendar
    if offers is not None:
        event["new_user_trade_offers"] = offers
    if offer_count is not None:
        event["pending_user_trade_offer_count"] = offer_count
    if talk_offers is not None:
        # PASS6-CALL: an offer from one of the user's players (or a free agent) arrived today (sim_watch.watch_talk_offer).
        event["talk_offers"] = talk_offers
    if series_id:
        event["series_id"] = series_id
    if save.get("playoff_state"):
        event["playoffs"] = deepcopy(save["playoff_state"])
        if kind == "postseason":
            # The playoff stats and injury tables move with the day (their lines, not a second request).
            try:
                from .app_actions import playoff_progress_tables
                event["playoff_tables"] = playoff_progress_tables(save)
            except Exception:
                pass
    try:
        callback(event)
    except Exception:
        # A lost browser or failed observer must not change simulation outcomes.
        pass


class SimulationStop(Event):
    """PASS61-STOP: the stop flag of one watched sim. The Stop button sets it with ``stop_by_user``; the game sets it
    for a reason of its own (a watched player hurt, an agent's call: request_simulation_stop_from_game). The server
    notes each update it sends (``note_sent``), so the flag also knows whether anything of the sim but its first
    date has reached the page."""

    def __init__(self) -> None:
        super().__init__()
        self.by_user = False
        self.by_game = False
        self.shown = False

    def stop_by_user(self) -> None:
        self.by_user = True
        self.set()

    def note_sent(self, event: dict[str, Any]) -> None:
        if event.get("kind") not in ("start", "date"):
            self.shown = True


def first_day_may_drop() -> bool:
    """The Stop button was pressed while nothing of this sim but its first date has reached the page (no game, offer
    or call), and the game has no reason of its own to stop that it means to show (a hurt player, an agent's call).
    Then the first day can be dropped instead of played out, saved and shown (save.drop_first_day_if_stopped)."""
    event = _stop_event.get()
    if not (isinstance(event, SimulationStop) and event.is_set() and event.by_user
            and not event.by_game and not event.shown):
        return False
    watch = _watch.get() or {}
    return not (watch.get("injuries") or watch.get("talks"))
