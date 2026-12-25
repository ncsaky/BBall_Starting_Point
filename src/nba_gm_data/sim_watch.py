"""What a running sim watches for the person playing (AFTER-SIM-RECAP):

- a chosen player gets hurt and will miss games: the sim stops at the end of that day, as the Stop button does;
- an AI team sends them a trade offer: the sim's progress updates carry it, so it can be shown as it arrives;
- one of their players (or a free agent) makes them an offer in contract talks (PASS6-CALL): his call, his answer
  with a counter, a call back. The progress updates carry it and the sim stops at the end of that day;
- a result in their contract talks (PASS61-MONEY): a deal agreed on a later day, an answer without a counter, a lapse,
  a deadline, a bid withdrawn. The progress updates carry each; one they can act on also stops the sim.

All act only on a sim someone is watching (one with a Stop button). None changes a game or what the save records.
"""

from __future__ import annotations

from typing import Any, Iterable

from .simulation_progress import (emit_progress, request_simulation_stop_from_game, simulation_can_stop, watch_state)

# Settings > Game > Stop when hurt.
INJURY_STOP_CHOICES = ("off", "starters", "chosen")
# Without a saved starting five, the starters are the five expected to play most.
STARTERS = 5


# ------------------------------------------------------------------------------------------------ injuries


def starter_ids(save: dict[str, Any], players: Iterable[dict[str, Any]] = ()) -> list[str]:
    team_id = (save.get("meta") or {}).get("user_team_id")
    slots = ((save.get("starting_lineups") or {}).get(team_id) or {}).get("slots") or {}
    saved = [str(value) for value in slots.values() if value]
    if saved:
        return saved
    roster = [player for player in players if player.get("team_id") == team_id]
    roster.sort(key=lambda player: (-float(player.get("minutes_projection") or 0.0), str(player.get("id"))))
    return [str(player.get("id")) for player in roster[:STARTERS]]


def watched_player_ids(save: dict[str, Any], players: Iterable[dict[str, Any]] = ()) -> set[str]:
    """The players whose injury stops a sim: none unless the user picked the starters or their own list."""
    settings = save.get("game_settings") or {}
    choice = settings.get("injury_stop") or "off"
    if choice == "off":
        return set()
    if choice == "chosen":
        return {str(value) for value in settings.get("injury_stop_player_ids") or []}
    return set(starter_ids(save, players))


def games_cost(event: dict[str, Any]) -> int:
    return int(event.get("expected_games_missed") or 0)


def watch_new_injuries(save: dict[str, Any], events: list[dict[str, Any]], players: dict[str, dict[str, Any]]) -> None:
    """Called with the injuries just added to the save. A watched player who will miss games stops the sim."""
    state = watch_state()
    if state is None or not events or not simulation_can_stop():
        return
    team_id = (save.get("meta") or {}).get("user_team_id")
    watched = watched_player_ids(save, players.values())
    for event in events:
        player_id = str(event.get("player_id") or "")
        player = players.get(player_id) or {}
        if player_id not in watched or (event.get("team_id") or player.get("team_id")) != team_id or games_cost(event) < 1:
            continue
        state.setdefault("injuries", []).append({
            "player_id": player_id, "name": player.get("name") or player_id, "headshot_url": player.get("headshot_url"),
            "diagnosis": event.get("diagnosis") or f"{event.get('body_area') or 'Injury'}".replace("_", " "),
            "games": games_cost(event), "date": event.get("start_date"), "return_date": event.get("return_date"),
        })
        request_simulation_stop_from_game()


def injury_stops() -> list[dict[str, Any]]:
    """The watched injuries that stopped this request's sim (empty when none did)."""
    return list((watch_state() or {}).get("injuries") or [])


# ------------------------------------------------------------------------------------------------ trade offers


def _pending(save: dict[str, Any]) -> list[dict[str, Any]]:
    return [offer for offer in save.get("user_trade_offers", []) or []
            if (offer.get("offer_context") or {}).get("status") == "pending_user_review"]


def _offer_id(offer: dict[str, Any]) -> str:
    return str((offer.get("proposal") or {}).get("id") or offer.get("id") or "")


def _asset_name(asset: dict[str, Any]) -> str:
    kind = str(asset.get("kind") or "")
    if kind == "player":
        return str(asset.get("label") or asset.get("id") or "A player")
    season, round_no = asset.get("season"), asset.get("round")
    which = {1: "1st", 2: "2nd"}.get(int(round_no) if str(round_no or "").isdigit() else 0, "")
    if kind.startswith("pick") and season and which:
        return f"{season} {which}{' swap' if kind == 'pick_swap' else ''}"
    return str(asset.get("label") or kind.replace("_", " ") or "An asset")


def offer_notice(save: dict[str, Any], offer: dict[str, Any]) -> dict[str, Any]:
    """The little a live notice shows: who is asking, what you would get and what you would give."""
    proposal = offer.get("proposal") or {}
    user = (save.get("meta") or {}).get("user_team_id")
    sides = (proposal.get("from_team_id"), proposal.get("to_team_id"))
    gets: list[str] = []
    gives: list[str] = []
    partner = None
    if user in sides:
        from_user = sides[0] == user
        partner = sides[1] if from_user else sides[0]
        # A side's assets are what that side sends away.
        gives = [_asset_name(a) for a in proposal.get("from_assets" if from_user else "to_assets") or []]
        gets = [_asset_name(a) for a in proposal.get("to_assets" if from_user else "from_assets") or []]
    else:
        from .transactions import trade_team_ids
        others = sorted(team for team in trade_team_ids(offer) if team != user)
        partner = others[0] if others else None
    notice = {"id": _offer_id(offer), "team_id": partner, "gets": gets, "gives": gives}
    # TRADE-TALKS: an offer about one player opens as a conversation, so the notice names him, not a full deal.
    from .trade_talks import is_shopping_call, subject_id, talk_kind
    kind = talk_kind(offer, user)
    if kind in {"buy", "sell"}:
        subject = subject_id(offer)
        assets = (proposal.get("from_assets") or [])
        name = next((_asset_name(a) for a in assets if str(a.get("id")) == subject), "a player")
        notice.update(talk="shopping" if is_shopping_call(offer) else kind, player=name)
    return notice


def _callback_key(offer: dict[str, Any]) -> str | None:
    """TALKS-CALLBACK: a talk the team called back about, once per callback."""
    talk = offer.get("talk") or {}
    count = int(talk.get("callbacks") or 0)
    return f"{_offer_id(offer)}|callback|{count}" if count and talk.get("called_back") else None


def _seen_keys(offers: list[dict[str, Any]]) -> set[str]:
    return {_offer_id(offer) for offer in offers} | {key for key in map(_callback_key, offers) if key}


def start_watching_offers(save: dict[str, Any]) -> None:
    """Remember the offers already waiting, so only new ones are reported (once per request)."""
    state = watch_state()
    if state is not None and "offers" not in state:
        state["offers"] = _seen_keys(_pending(save))


def report_new_offers(save: dict[str, Any]) -> None:
    """Send a progress update when offers have arrived since the last one. Costs nothing on other days."""
    state = watch_state()
    if state is None or "offers" not in state:
        return
    pending = _pending(save)
    fresh = [offer for offer in pending if _offer_id(offer) not in state["offers"]]
    called = [offer for offer in pending if offer not in fresh and _callback_key(offer)
              and _callback_key(offer) not in state["offers"]]
    if not fresh and not called:
        return
    state["offers"].update(_seen_keys(fresh + called))
    try:
        from .trade_talks import group_key

        notices = [offer_notice(save, offer) for offer in fresh]
        # The page skips notices for offers it already had when the sim started (by ``offer_id``, else ``id``): a
        # call back gets its own key, and keeps the talk's ``id`` so "View offer" still finds its card.
        notices += [{**offer_notice(save, offer), "talk": "callback", "offer_id": _callback_key(offer)}
                    for offer in called]
        user = (save.get("meta") or {}).get("user_team_id")
        count = len({group_key(offer, user) for offer in pending})
    except Exception:
        return   # a notice that cannot be written must not stop the sim
    emit_progress(save, "offers", offers=notices, offer_count=count)


# ------------------------------------------------------------------------------------------------ contract talks


def watching_for_talks() -> bool:
    """A sim someone is watching, which may stop (or take a jump's days one at a time) for an offer in contract talks.
    Scripted runs (no Stop button, or NBA_GM_HEADLESS) never do, so they keep their calendar and results."""
    if not simulation_can_stop():
        return False
    from .save_recovery import headless_run
    return not headless_run()


def watch_talk_offer(save: dict[str, Any], alert: dict[str, Any]) -> None:
    """Called when an offer from one of the user's players (or a free agent) has just arrived (contract_talks
    .offer_waiting): the progress updates carry it at once, and a watched sim stops at the end of the day."""
    state = watch_state()
    if state is None:
        return
    state.setdefault("talks", []).append(dict(alert))
    emit_progress(save, "talks", talk_offers=[dict(alert)])
    if watching_for_talks():
        request_simulation_stop_from_game()


def watch_owner_talk(save: dict[str, Any], today: str) -> None:
    """PASS12: the owner's January talk was opened today. Shown and stopped for like an agent's call. Called on the day
    the talk is created only, so it stops a watched sim once; the talk itself is the same watched or not."""
    state = watch_state()
    if state is None:
        return
    alert = {"id": f"owner|{today}", "what": "owner", "name": "The owner", "date": today}
    state.setdefault("talks", []).append(alert)
    emit_progress(save, "talks", talk_offers=[alert])
    if watching_for_talks():
        request_simulation_stop_from_game()


def talk_stops() -> list[dict[str, Any]]:
    """The offers in contract talks that arrived during this request's sim, and the results the user can act on
    (empty when none did)."""
    return list((watch_state() or {}).get("talks") or [])


def watch_talk_result(save: dict[str, Any], alert: dict[str, Any]) -> None:
    """PASS61-MONEY: a result in the user's contract talks came today (contract_talks.contract_result). The progress
    updates carry it at once (the page shows it as a notice). One the user can act on (``stops``) is also one of the
    sim's stops: it goes with the sim's result and a watched sim stops at the end of the day."""
    state = watch_state()
    if state is None:
        return
    emit_progress(save, "talks", talk_offers=[dict(alert)])
    if alert.get("stops"):
        state.setdefault("talks", []).append(dict(alert))
        if watching_for_talks():
            request_simulation_stop_from_game()


def stopping(calls: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """The offers and results among ``calls`` that stop a sim (an offer always does; a result when ``stops``)."""
    return [call for call in calls if call.get("stops", True)]


def talk_stop_reason(calls: Iterable[dict[str, Any]]) -> str:
    """Why a run of market days stopped, in words: who called, then each result to act on."""
    stops = stopping(calls)
    names = " and ".join(dict.fromkeys(str(c.get("name") or "A player") for c in stops if not c.get("result")))
    parts = [f"{names}'s agent called. Answer before the next market day."] if names else []
    parts += [str(c.get("text") or "") for c in stops if c.get("result")]
    return " ".join(part for part in parts if part)


def watch_pocket_reminder(save: dict[str, Any], notice: dict[str, Any]) -> None:
    """PASS6-1215: a pocketed deal's reminder came due today (trade_pocket.remind_day). Shown like an agent's call (the
    same notice list, ``what`` "pocket"): the progress updates carry it and a watched sim stops at the end of the day,
    so the user can restore the deal on the day it can be made."""
    state = watch_state()
    if state is None:
        return
    alert = {"id": f"pocket|{notice.get('deal_id')}|{notice.get('date')}", "what": "pocket",
             "deal_id": notice.get("deal_id"), "team_id": notice.get("team_id"),
             "name": notice.get("name") or "Pocketed deal", "date": notice.get("date"),
             "state": notice.get("state"), "text": notice.get("text")}
    state.setdefault("talks", []).append(alert)
    emit_progress(save, "talks", talk_offers=[alert])
    if watching_for_talks():
        request_simulation_stop_from_game()
