"""PASS61-STALE: what moved in the league, and the checks that keep a trade screen from going stale.

The change journal. Every save write (``save.write_save``) compares the league's ownership records before and after
(players' teams ``roster_overrides``, picks' owners ``draft_pick_overrides``, pick-swap rights in ``pick_obligations``,
retirements) and notes each piece that changed hands: one counter step per write that moved anything, and a short list
of what moved (``save["league_changes"] = {"seq", "entries"}``; the latest ``KEEP`` entries). Because it reads the
records themselves, no path can skip it: your trades from any door, computer teams' trades, signings, releases, waiver
claims, draft picks used, retirements. The reason ("trade", "signed", ...) and the piece's name come from the
transaction logs that write added. Nothing else reads or changes the journal, and it draws no random numbers.

The page asks with the counter its screens were drawn at (``changes_since``) and redraws only the screens whose pieces
or teams moved. Every answer of the app server carries the counter it was computed at (``saw`` / ``take``, put in the
reply by app_server.py), so an answer computed before a move is never shown as current.

The re-check. ``recheck_user_trade``: a trade the page says the other side agreed to is checked again on today's
league before it runs (legal, and the computer team still says yes by the same check that showed the yes), and the
trade that runs is the one checked here, never the page's copy. ``offer_still_agreed``: an offer a computer team made
you is asked again when that team's roster or picks changed since it made it.
"""

from __future__ import annotations

import os
import re
import threading
from typing import Any

KEEP = 600  # entries kept: well over a season's trades and signings; a page further behind reloads its trade screens

_JOURNALS: dict[str, tuple[tuple[int, ...], dict[str, Any]]] = {}
_GUARD = threading.Lock()
_LOCAL = threading.local()
_UNSET = object()

SIGNED_KINDS = ("signing", "re_signing", "qualifying_offer", "offer_sheet", "contract")
WAIVED_KINDS = ("roster_cut", "release", "waiver_clearance", "buyout", "waive")


def empty() -> dict[str, Any]:
    return {"seq": 0, "entries": []}


# ------------------------------------------------------------------------------------------------ the journal at write


def _swap_holders(save: dict[str, Any]) -> dict[str, Any]:
    out = {}
    for obligation in save.get("pick_obligations") or []:
        if obligation.get("type") != "pick_swap" or not obligation.get("id"):
            continue
        status = str(obligation.get("status") or "active")
        holder = (obligation.get("current_rights_holder_team_id") or obligation.get("original_rights_holder_team_id")
                  or obligation.get("receiver_team_id"))
        out[str(obligation["id"])] = holder if status in {"active", "pending_resolution", ""} else "used"
    return out


def _clean_label(text: Any) -> str:
    """A pick's label as the trade tiles show it: "2035 R2 OKC (owned by POR)" -> "2035 R2 OKC"."""
    return re.sub(r"\s*\((?:owned by [^)]*|own pick)\)", "", str(text or "")).split("\n")[0].strip()


def _new_logs(previous: dict[str, Any], working: dict[str, Any]) -> tuple[dict[str, str], dict[str, str], dict[str, str]]:
    """From the transaction logs this write added: (why each asset moved, its name, the team a trade took it from)."""
    seen = {str(log.get("id")) for log in previous.get("transaction_logs") or []}
    why: dict[str, str] = {}
    names: dict[str, str] = {}
    senders: dict[str, str] = {}
    for log in working.get("transaction_logs") or []:
        if str(log.get("id")) in seen:
            continue
        kind = str(log.get("transaction_type") or "")
        assets = log.get("assets") or {}
        if kind == "trade":
            from .transactions import transaction_log_flows
            try:
                flows = transaction_log_flows(log)
            except (KeyError, TypeError, IndexError, AttributeError):
                flows = []
            for team, outgoing, _incoming in flows:
                for asset in outgoing or []:
                    ident = str(asset.get("id") or asset.get("value") or "")
                    if not ident:
                        continue
                    why[ident] = "trade"
                    senders[ident] = team
                    if asset.get("label") or asset.get("name"):
                        names[ident] = _clean_label(asset.get("label") or asset.get("name"))
            continue
        if not isinstance(assets, dict):
            continue
        word = ("claim" if kind == "waiver_claim" else "drafted" if kind == "draft_selection"
                else "waived" if any(part in kind for part in WAIVED_KINDS)
                else "signed" if any(part in kind for part in SIGNED_KINDS) else kind or "moved")
        player = assets.get("player_id")
        if player:
            why[str(player)] = word
            if assets.get("name"):
                names[str(player)] = str(assets["name"])
        if kind == "draft_selection" and assets.get("pick_id"):
            why[str(assets["pick_id"])] = "drafted"
    return why, names, senders


def moves(previous: dict[str, Any], working: dict[str, Any]) -> list[dict[str, Any]]:
    """Every piece that changed hands between two versions of a save: {kind, id, from, to, why, name}. A piece whose
    holder was not recorded before (it had never moved in this career) has "from" from the trade log when a trade
    moved it, else None (the read fills it from the league)."""
    why, names, senders = _new_logs(previous, working)
    out: list[dict[str, Any]] = []

    def changed(kind: str, before: dict[str, Any], after: dict[str, Any]) -> None:
        if before is after or before == after:
            return
        for ident, holder in after.items():
            was = before.get(ident, _UNSET)
            if was is not _UNSET and was == holder:
                continue
            entry = {"kind": kind, "id": str(ident), "from": senders.get(str(ident)) if was is _UNSET else was,
                     "to": holder}
            out.append(entry)
        for ident in before.keys() - after.keys():
            out.append({"kind": kind, "id": str(ident), "from": before[ident], "to": None})

    changed("player", previous.get("roster_overrides") or {}, working.get("roster_overrides") or {})
    changed("pick", previous.get("draft_pick_overrides") or {}, working.get("draft_pick_overrides") or {})
    changed("swap", _swap_holders(previous), _swap_holders(working))
    retired = set(map(str, working.get("retired_player_ids") or [])) - set(map(str, previous.get("retired_player_ids") or []))
    for entry in out:
        if entry["kind"] == "player" and entry["id"] in retired:
            entry["to"] = "retired"
            retired.discard(entry["id"])
    for ident in sorted(retired):
        out.append({"kind": "player", "id": ident, "from": (previous.get("roster_overrides") or {}).get(ident),
                    "to": "retired"})
    for entry in out:
        reason = why.get(entry["id"])
        if entry["to"] == "retired":
            reason = "retired"
        elif entry["kind"] == "pick" and entry["to"] == "used_draft_pick":
            reason = "drafted"
        if reason:
            entry["why"] = reason
        if names.get(entry["id"]):
            entry["name"] = names[entry["id"]]
    return out


def note_write(previous: dict[str, Any] | None, working: dict[str, Any]) -> dict[str, Any]:
    """save.write_save, before the write: the journal of the save on disk (``previous``), plus one counter step and
    its entries if this write moves anything. Mutates ``working``; returns its journal. Never raises: a journal that
    cannot be built must not cost the save (the counter then stays where it was)."""
    try:
        if previous is None:
            journal = working.get("league_changes") or empty()
            journal = {"seq": int(journal.get("seq") or 0), "entries": list(journal.get("entries") or [])}
        else:
            old = previous.get("league_changes") or empty()
            journal = {"seq": int(old.get("seq") or 0), "entries": list(old.get("entries") or [])}
            found = moves(previous, working)
            if found:
                journal["seq"] += 1
                day = str((working.get("state") or {}).get("current_date") or "")[:10]
                for entry in found:
                    entry["seq"] = journal["seq"]
                    entry["date"] = day
                journal["entries"] = _trim(journal["entries"] + found)
    except Exception:  # noqa: BLE001
        journal = (previous or {}).get("league_changes") or working.get("league_changes") or empty()
    working["league_changes"] = journal
    return journal


def _trim(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The latest KEEP entries, each counter step whole or not at all: a step cut in half would give a page one step
    behind a partial list with no reset (PASS61 review). A step dropped this way makes such a page read everything
    again (changes_since's reset), as for any page further behind than the journal keeps."""
    if len(entries) <= KEEP:
        return entries
    split = entries[-KEEP - 1].get("seq")
    return [entry for entry in entries[-KEEP:] if entry.get("seq") != split]


def remember(path: str | os.PathLike[str], journal: dict[str, Any]) -> None:
    """save.write_save, after the new file is in place: its journal, for ``journal_of`` without reading the file."""
    from .save import _file_stamp
    key = os.path.abspath(os.fspath(path))
    try:
        stamp = _file_stamp(key)
    except OSError:
        return
    with _GUARD:
        _JOURNALS.pop(key, None)
        while len(_JOURNALS) >= 8:
            _JOURNALS.pop(next(iter(_JOURNALS)))
        _JOURNALS[key] = (stamp, {"seq": int(journal.get("seq") or 0), "entries": list(journal.get("entries") or [])})


def journal_of(path: str | os.PathLike[str]) -> dict[str, Any]:
    """The journal of the save at ``path`` as it is on disk (empty when there is none)."""
    from .save import _file_stamp, load_save
    key = os.path.abspath(os.fspath(path))
    try:
        stamp = _file_stamp(key)
    except OSError:
        return empty()
    cached = _JOURNALS.get(key)
    if cached is not None and cached[0] == stamp:
        return cached[1]
    try:
        journal = load_save(key).get("league_changes") or empty()
    except Exception:  # noqa: BLE001
        return empty()
    remember_at = _file_stamp(key) if os.path.exists(key) else None
    if remember_at == stamp:
        with _GUARD:
            while len(_JOURNALS) >= 8:
                _JOURNALS.pop(next(iter(_JOURNALS)))
            _JOURNALS[key] = (stamp, journal)
    return journal


def seq_of(path: str | os.PathLike[str]) -> int:
    return int(journal_of(path).get("seq") or 0)


# ------------------------------------------------------------------------------------------------ the counter on answers


def forget() -> None:
    """app_server.py, before an action: no counter from an earlier request on this thread."""
    _LOCAL.seq = None


def saw(path: str | os.PathLike[str] | None) -> None:
    """app_actions.dispatch_app_action: the counter of the league this answer was computed on (a read: as it began;
    an action holding the save's lock: as it left it)."""
    if path is None or not os.path.exists(os.fspath(path)):
        return
    try:
        _LOCAL.seq = seq_of(path)
    except Exception:  # noqa: BLE001
        _LOCAL.seq = None


def take() -> int | None:
    """app_server.py, after an action: the counter it saw (None when it read no save)."""
    seq = getattr(_LOCAL, "seq", None)
    _LOCAL.seq = None
    return seq


# ------------------------------------------------------------------------------------------------ the read


_PICK_ID = re.compile(r"pick_future-([a-z]{3})-(\d{4})-(\d)")


def _pick_name(ident: str) -> str:
    found = _PICK_ID.search(ident)
    return f"{found.group(2)} R{found.group(3)} {found.group(1).upper()}" if found else "A draft pick"


def _player_names(canonical: dict[str, Any] | None) -> dict[str, str]:
    cache = getattr(_player_names, "cache", None)
    if cache is not None and cache[0] is canonical:
        return cache[1]
    names = {str(p.get("id")): str(p.get("name")) for p in (canonical or {}).get("players") or [] if p.get("id") and p.get("name")}
    _player_names.cache = (canonical, names)  # type: ignore[attr-defined]
    return names


def words(entry: dict[str, Any], abbrevs: dict[str, str]) -> str:
    """What happened to one piece, in a few plain words ("Efe Fall II was traded to TOR")."""
    kind, why = entry.get("kind"), entry.get("why") or ""
    name = entry.get("name") or ("A player" if kind == "player" else "A draft pick")
    to_id, from_id = entry.get("to"), entry.get("from")
    to = abbrevs.get(str(to_id), "") if to_id not in (None, "retired", "used_draft_pick", "used") else ""
    frm = abbrevs.get(str(from_id), "") if from_id else ""
    if kind == "player":
        if to_id == "retired":
            return f"{name} retired"
        if why == "trade" and to:
            return f"{name} was traded to {to}"
        if why == "claim" and to:
            return f"{name} was claimed off waivers by {to}"
        if why == "drafted" and to:
            return f"{name} was drafted by {to}"
        if why == "signed" and to:
            return f"{name} signed with {to}"
        if not to:
            return f"{name} was waived by {frm}" if frm and why in {"waived", ""} else f"{name} is a free agent now"
        return f"{name} is now with {to}"
    if kind == "pick":
        if to_id == "used_draft_pick" or why == "drafted":
            return f"{name} was used in the draft"
        if to:
            return f"{name} went to {to} in a trade" if why == "trade" else f"{name} now belongs to {to}"
        return f"{name} can no longer be traded"
    if to_id == "used" or not to:
        return f"The {name} swap is no longer in force"
    return f"The {name} swap went to {to}" + (" in a trade" if why == "trade" else "")


def changes_since(canonical: dict[str, Any] | None, save_path: str | os.PathLike[str], since: Any) -> dict[str, Any]:
    """The page's "what moved since N": {seq, reset, changes}. reset: the page's counter is ahead of the save (it was
    restored to an earlier point) or further behind than the journal keeps; its trade screens read everything again.
    Each change: {seq, date, kind, id, name, from, to (team abbreviations or None), teams, why, words}."""
    journal = journal_of(save_path)
    seq = int(journal.get("seq") or 0)
    entries = journal.get("entries") or []
    try:
        since_n = max(0, int(since or 0))
    except (TypeError, ValueError):
        since_n = 0
    oldest = int(entries[0].get("seq") or 0) if entries else seq + 1
    reset = since_n > seq or (since_n < seq and since_n < oldest - 1)
    picked = [] if reset else [entry for entry in entries if int(entry.get("seq") or 0) > since_n]
    teams = {str(team.get("id")): str(team.get("abbrev") or "") for team in (canonical or {}).get("teams") or []}
    players = _player_names(canonical) if any(e.get("kind") == "player" and not e.get("name") for e in picked) else {}
    # A piece that had never moved in this career before has no "from" in the journal (unless a trade log named it):
    # it was with the team the league started it with.
    first = {}
    if any(entry.get("from") is None and entry.get("kind") in {"player", "pick"} for entry in picked):
        first = {("player", str(p.get("id"))): p.get("team_id") for p in (canonical or {}).get("players") or []}
        first.update({("pick", str(k.get("id"))): k.get("current_owner_team_id") or k.get("original_team_id")
                      for k in (canonical or {}).get("draft_picks") or []})
    out = []
    for entry in picked:
        if entry.get("from") is None and first.get((entry.get("kind"), str(entry.get("id")))):
            entry = {**entry, "from": first[(entry.get("kind"), str(entry.get("id")))]}
        item = dict(entry)
        if not item.get("name"):
            if item.get("kind") == "player":
                from .trade_talks import _name_from_id
                item["name"] = players.get(item["id"]) or _name_from_id(item["id"])
            else:
                item["name"] = _pick_name(item["id"])
        item["words"] = words(item, teams)
        abbrev = lambda team: teams.get(str(team)) if team not in (None, "retired", "used_draft_pick", "used") else None
        item["from"], item["to"] = abbrev(entry.get("from")), abbrev(entry.get("to"))
        item["teams"] = [team for team in (item["from"], item["to"]) if team]
        out.append(item)
    return {"seq": seq, "reset": reset, "changes": out}


# ------------------------------------------------------------------------------------------------ the re-checks


def recheck_user_trade(active: dict[str, Any], save: dict[str, Any], candidate: dict[str, Any], user_id: str | None,
                       today: str, *, trusted: bool = False) -> dict[str, Any]:
    """A two-team trade the page brings back as agreed, checked again on today's league before it runs: {candidate:
    the deal as checked here, the one that runs (None when no computer team is in it: a person decides), refusal: why
    it can't go through now, or None}. The yes is the one the screen showed: each computer team's own check of the
    deal, run again with the same seed and pick conditions (transactions.prepare_ai_trade_candidate, the engine's own
    re-check of a kept offer). ``trusted``: an offer from the save itself (a computer team's own offer keeps its own
    yes, ai_acceptance_override); never the page's copy. A talk's deal is checked by the talks (accept_check)."""
    from copy import deepcopy

    from . import trade_offers as offers
    from . import trade_talks as talks
    from .transactions import prepare_ai_trade_candidate
    human = offers._human_ids(save, active)
    if not offers.partner_ids(candidate, human):
        return {"candidate": None, "refusal": None}
    base = {key: deepcopy(value) for key, value in candidate.items() if trusted or key != "ai_acceptance_override"}
    try:
        fresh = prepare_ai_trade_candidate(active, base, seed=int(candidate.get("evaluation_seed") or 1), date=today)
    except (ValueError, KeyError, TypeError, IndexError) as exc:
        return {"candidate": None, "refusal": f"It can't go through anymore. {_plain_issue(str(exc))}".strip()}
    legality = fresh.get("legality") or {}
    if legality.get("status") != "legal":
        issues = [str(i) for i in [*(legality.get("issues") or []), *(legality.get("manual_review") or [])] if i]
        said = next((w for w in map(talks.rule_words, issues) if w), "") or (_plain_issue(issues[0]) if issues else "")
        return {"candidate": fresh, "refusal": f"It can't go through anymore. {said or 'It no longer passes the trade rules.'}"}
    # A computer team's own three-team offer is judged by the rule it was made under, as the trade is when it runs
    # (PASS61 review: a narrow plain no that its bounded rule accepts closed the offer as "changed course").
    bounded = trusted and bool(candidate.get("bounded_ai_acceptance")) and bool((candidate.get("proposal") or {}).get("transfers"))
    refused = _refusers(active, fresh, offers.partner_ids(fresh, human), bounded=bounded,
                        joiners=set(candidate.get("joiner_team_ids") or []))
    if refused:
        names = ", ".join(offers._abbrev(active, team) for team in refused)
        return {"candidate": fresh, "refused": refused,
                "refusal": f"{names} won't do this deal now. Things have changed since it was checked."}
    return {"candidate": fresh, "refusal": None}


def _refusers(active: dict[str, Any], fresh: dict[str, Any], partners: list[str], *, bounded: bool = False,
              joiners: set[str] | None = None) -> list[str]:
    """The computer teams in ``partners`` that won't do ``fresh`` today. Each team's own yes, or with ``bounded`` the
    rule a computer team's three-team offer was made under (multi_team_trades.bounded_multi_team_accept: the main teams
    within the two-team negotiation bounds, joining teams outright), the rule apply_multi_team_trade_to_state uses for
    it. Only the teams that say no are named (all of them if the deal as a whole falls outside the rule)."""
    from . import trade_offers as offers
    plain_no = [team for team in partners if not offers._evaluation(fresh, team).get("accepted")]
    if not bounded:
        return plain_no
    from .multi_team_trades import bounded_multi_team_accept
    if bounded_multi_team_accept(active, fresh, set(joiners or ())):
        return []
    return plain_no or list(partners)


def all_still_agree(active: dict[str, Any], save: dict[str, Any], fresh: dict[str, Any]) -> str | None:
    """A three-team deal the page brings back as agreed, already checked again on today's league (``fresh``): None when
    it is legal and every computer team in it says yes, else why not."""
    from . import trade_offers as offers
    from . import trade_talks as talks
    legality = fresh.get("legality") or {}
    if legality.get("status") != "legal":
        issues = [str(i) for i in [*(legality.get("issues") or []), *(legality.get("manual_review") or [])] if i]
        said = next((w for w in map(talks.rule_words, issues) if w), "") or (_plain_issue(issues[0]) if issues else "")
        return f"It can't go through anymore. {said or 'It no longer passes the trade rules.'}"
    human = offers._human_ids(save, active)
    refused = [team for team in offers.partner_ids(fresh, human) if not offers._evaluation(fresh, team).get("accepted")]
    if refused:
        return f"{', '.join(offers._abbrev(active, team) for team in refused)} won't do this deal now. Things have changed since it was checked."
    return None


def _plain_issue(text: str) -> str:
    """A rule check's words without the internal names some of them carry."""
    return re.sub(r"\b(?:pick_future|player|rookie_player|draft_prospect)[-_][\w-]+", "that piece", str(text or "")).strip()


def touched_teams_since(save: dict[str, Any], teams: set[str], day: str) -> list[dict[str, Any]]:
    """Journal entries from ``day`` on that moved a piece to or from one of ``teams``."""
    out = []
    for entry in (save.get("league_changes") or {}).get("entries") or []:
        if str(entry.get("date") or "") >= str(day or "") and ({entry.get("from"), entry.get("to")} & teams):
            out.append(entry)
    return out


def offer_needs_recheck(save: dict[str, Any], offer: dict[str, Any]) -> bool:
    """A computer team's offer to you whose team (any computer team in it) traded, signed, released or lost a piece
    since the offer was made. Cheap: the journal only, no league."""
    from . import trade_offers as offers
    partners = set(offers.partner_ids(offer, offers._human_ids(save, None)))
    context = offer.get("offer_context") or {}
    since = str(context.get("last_proposed_date") or context.get("created_date") or "")[:10]
    return bool(partners and since and touched_teams_since(save, partners, since))


def offer_still_agreed(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], user_id: str | None,
                       today: str) -> str | None:
    """An offer a computer team made you (``offer_needs_recheck``), its own check run again on today's league: None when
    it still says yes, else the reason it is off. The offer as the save keeps it (a team's own offer keeps its own
    yes when it made it on purpose: ai_acceptance_override)."""
    from . import trade_offers as offers
    checked = recheck_user_trade(active, save, offer, user_id, today, trusted=True)
    if not checked.get("refusal"):
        return None
    if "won't do this deal" in checked["refusal"]:
        # Only the teams that now say no (PASS61 review: a partner that still said yes was blamed too).
        partners = checked.get("refused") or offers.partner_ids(offer, offers._human_ids(save, active))
        names = ", ".join(sorted(offers._abbrev(active, team) for team in partners))
        return f"{names} changed course after a move of their own: that offer is off."
    return checked["refusal"]
