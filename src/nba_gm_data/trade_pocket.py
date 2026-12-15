"""Pocketed trade proposals (PASS6-PLAN, Dec 15).

The user can put a whole Trade Builder proposal in their pocket, legal or not: every team, every asset each team sends
and where it goes (a two-team deal or a routed multi-team deal), the pick conditions written into it (protections and
swap rights) and an optional name. The pocket lives in the save, per career and per team you run
(``save["trade_pocket"][team_id]``), and is written only by the three pocket actions, each with a revision guard like
the wants list's (``set_team_wants``).

Nothing here tells a computer front office anything. A pocketed deal stores no answer, reserves no acceptance and is
never shown to another team: restoring one puts it back in the Builder, and the other side's read is whatever the
Builder's own check (``evaluate_trade``) says when the user asks.

What a pocketed deal's row says (``deal_status``), worked out against the league as it is today:
- ``legal``: legal now;
- ``waiting``: illegal only for reasons with a date (a player signed or traded recently, trading closed until the
  window reopens): legal from that date, because ...;
- ``illegal``: a rule without a date (salaries, roster size, aprons...);
- ``moved`` / ``retired``: a player or pick is no longer with the team that was sending it;
- ``changed``: every asset is there but a pick condition no longer applies (the pick's draft position is known, ...).

Reminders: a deal can ask to be reminded when it becomes legal. ``reminders_due(save, day, active)`` (pure) lists the
deals whose wait is over on ``day``; ``post_reminders(save, notices, day)`` marks them and adds one news line each. The
coordinator calls them from the sim's stops; nothing in this module runs on its own.

The calendar's plan (``calendar_plan``): the sim stops ahead (trade deadline, rookie options, the end of the regular
season, the lottery: the same functions ``advance_action`` uses, read only) and the key dates and pocket reminder dates
to mark on Home's month.
"""
from __future__ import annotations

import json
from copy import deepcopy
from datetime import date, timedelta
from types import SimpleNamespace
from typing import Any

VERSION = 1
MAX_DEALS = 30
MAX_NAME = 60
RULE_FIELDS = ("pick_id", "type", "from", "through", "fallback_pick_ids", "other_pick_id", "benefit")
REMINDER_KIND = "pocket_reminder"


class PocketError(ValueError):
    """A pocket request the game refuses, in words the page shows as they are."""


def _tx():
    from . import transactions
    return transactions


def _short_date(iso: str | None) -> str:
    try:
        value = date.fromisoformat(str(iso)[:10])
    except (TypeError, ValueError):
        return ""
    return f"{value.strftime('%b')} {value.day}"


def _ident(asset: dict[str, Any]) -> str:
    return str(asset.get("id") or asset.get("value") or "")


# ------------------------------------------------------------------------------------------------ the store


def pocket_record(save: dict[str, Any], team_id: str) -> dict[str, Any]:
    """The team's pocket as stored ({version, revision, deals}); an empty one when there is none (not written)."""
    record = ((save.get("trade_pocket") or {}).get(str(team_id)) or {})
    return {"version": VERSION, "revision": int(record.get("revision") or 0), "deals": list(record.get("deals") or [])}


def _check_revision(record: dict[str, Any], revision: Any) -> None:
    if revision is not None and int(revision) != int(record.get("revision") or 0):
        raise PocketError("Your pocketed deals changed. Refresh before changing them again.")


def _store(save: dict[str, Any], team_id: str, record: dict[str, Any]) -> dict[str, Any]:
    record = {"version": VERSION, "revision": int(record.get("revision") or 0) + 1, "deals": record["deals"]}
    save.setdefault("trade_pocket", {})[str(team_id)] = record
    return record


def _team_id(active: dict[str, Any], ref: Any) -> str:
    """A team id from what the page sends (an id or an abbreviation)."""
    text = str(ref or "").strip()
    teams = active.get("teams") or []
    if any(t.get("id") == text for t in teams):
        return text
    found = next((t["id"] for t in teams if str(t.get("abbrev") or "").upper() == text.upper()), None)
    if not found:
        raise PocketError(f"No team {text or '(none)'} in this league.")
    return found


def _abbrev(active: dict[str, Any], team_id: str | None) -> str:
    if not team_id:
        return ""
    team = next((t for t in active.get("teams") or [] if t.get("id") == team_id), None)
    return str((team or {}).get("abbrev") or team_id)


def asset_label(active: dict[str, Any], kind: str, ident: str) -> str:
    """A player's name, or a pick or swap right's one-line label (without the "(own pick)" note)."""
    tx = _tx()
    if kind == "player":
        player = tx.player_by_id(active, ident) or _retired(active).get(ident)
        return str((player or {}).get("name") or ident)
    if kind == "pick":
        pick = tx.pick_by_id(active, ident)
        text = tx.pick_label(active, pick) if pick else ident
    else:
        swap = tx.pick_swap_by_id(active, ident)
        text = (tx.pick_swap_display_label(active, swap) if swap else ident) or ident
    return str(text).split("\n")[0].replace(" (own pick)", "").strip()


def _retired(active: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {p.get("id"): p for p in active.get("retired_players") or [] if p.get("id")}


def _clean_rules(rules: Any) -> list[dict[str, Any]]:
    if not isinstance(rules, list):
        return []
    clean = []
    for rule in rules[:12]:
        if not isinstance(rule, dict) or rule.get("enabled") is False or not rule.get("pick_id"):
            continue
        if rule.get("type") not in {"protected_pick", "pick_swap"}:
            continue
        row = {key: deepcopy(rule[key]) for key in RULE_FIELDS if key in rule}
        if "fallback_pick_ids" in row:
            row["fallback_pick_ids"] = [str(p) for p in row["fallback_pick_ids"] or []]
        clean.append(row)
    return clean


def normalize_deal(active: dict[str, Any], user_id: str, payload: dict[str, Any], *, deal_id: str, day: str) -> dict[str, Any]:
    """A deal from the Builder as stored: directed legs with each asset's label, the conditions, the teams in their
    Builder order (the main partner first), an optional name and the reminder choice."""
    transfers = payload.get("transfers")
    if not isinstance(transfers, list) or not transfers:
        raise PocketError("Pick at least one player or pick before pocketing a deal.")
    legs: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for raw in transfers:
        if not isinstance(raw, dict):
            raise PocketError("This deal can't be read.")
        sender, receiver = _team_id(active, raw.get("from_team_id")), _team_id(active, raw.get("to_team_id"))
        if sender == receiver:
            raise PocketError("A team can't send an asset to itself.")
        assets = []
        for spec in raw.get("assets") or []:
            kind, ident = str((spec or {}).get("kind") or ""), _ident(spec or {})
            if kind not in {"player", "pick", "pick_swap"} or not ident:
                raise PocketError("This deal has an asset the game can't read.")
            if (kind, ident) in seen:
                raise PocketError("An asset is in this deal twice.")
            seen.add((kind, ident))
            assets.append({"kind": kind, "id": ident, "label": asset_label(active, kind, ident)})
        if assets:
            leg = next((row for row in legs if row["from_team_id"] == sender and row["to_team_id"] == receiver), None)
            if leg is None:
                legs.append({"from_team_id": sender, "to_team_id": receiver, "assets": assets})
            else:
                leg["assets"].extend(assets)
    if not legs:
        raise PocketError("Pick at least one player or pick before pocketing a deal.")
    teams = list(dict.fromkeys(t for leg in legs for t in (leg["from_team_id"], leg["to_team_id"])))
    if user_id not in teams:
        raise PocketError("Your team has to be in a deal you pocket.")
    if len(teams) > 6:
        raise PocketError("A trade can include at most six teams.")
    partner = _team_id(active, payload.get("partner")) if payload.get("partner") else None
    others = [t for t in teams if t != user_id]
    if partner not in others:
        partner = others[0] if others else None
    extra = [t for t in [_safe_team(active, ref) for ref in payload.get("extra_teams") or []] if t in others and t != partner]
    extra += [t for t in others if t != partner and t not in extra]
    name = " ".join(str(payload.get("name") or "").split())[:MAX_NAME]
    others_words = " and ".join(_abbrev(active, t) for t in [partner, *extra] if t)
    return {"id": deal_id, "name": name, "auto_title": f"Deal with {others_words}" if others_words else "Deal",
            "saved_on": day, "team_id": user_id, "partner_id": partner,
            "extra_team_ids": extra, "legs": legs, "pick_rules": _clean_rules(payload.get("pick_rules")),
            "remind": bool(payload.get("remind")), "remind_date": None, "reminded_on": None}


def _safe_team(active: dict[str, Any], ref: Any) -> str | None:
    try:
        return _team_id(active, ref)
    except PocketError:
        return None


def _new_id(record: dict[str, Any], day: str) -> str:
    used = {d.get("id") for d in record["deals"]}
    n = len(record["deals"]) + 1
    while f"pocket-{day}-{n}" in used:
        n += 1
    return f"pocket-{day}-{n}"


def _user(save: dict[str, Any], user_id: str | None) -> str:
    return str(user_id or (save.get("meta") or {}).get("user_team_id") or "")


def pocket_deal(save: dict[str, Any], active: dict[str, Any], payload: dict[str, Any], day: str,
                user_id: str | None = None) -> dict[str, Any]:
    """Add the Builder's deal to the user's pocket (mutates ``save["trade_pocket"]`` only). Returns the new deal."""
    user_id = _user(save, user_id)
    if not user_id:
        raise PocketError("Pocketing a deal needs a team you run.")
    record = pocket_record(save, user_id)
    _check_revision(record, payload.get("revision"))
    if len(record["deals"]) >= MAX_DEALS:
        raise PocketError(f"Your pocket holds {MAX_DEALS} deals. Remove one first.")
    deal = normalize_deal(active, user_id, payload.get("deal") if isinstance(payload.get("deal"), dict) else payload,
                          deal_id=_new_id(record, day), day=day)
    status = deal_status(active, save, deal, day)
    deal["remind_date"] = status.get("legal_from") if status["state"] in {"waiting", "illegal"} else None
    record["deals"] = [*record["deals"], deal]
    _store(save, user_id, record)
    return deal


def update_deal(save: dict[str, Any], active: dict[str, Any] | None, payload: dict[str, Any], day: str,
                user_id: str | None = None) -> dict[str, Any]:
    """Rename a pocketed deal or turn its reminder on or off (mutates ``save["trade_pocket"]`` only)."""
    user_id = _user(save, user_id)
    record = pocket_record(save, user_id)
    _check_revision(record, payload.get("revision"))
    deal = next((d for d in record["deals"] if d.get("id") == payload.get("id")), None)
    if deal is None:
        raise PocketError("That pocketed deal is gone. Refresh the list.")
    deal = deepcopy(deal)
    if "name" in payload:
        deal["name"] = " ".join(str(payload.get("name") or "").split())[:MAX_NAME]
    if "remind" in payload:
        deal["remind"] = bool(payload.get("remind"))
        deal["reminded_on"] = None
        if deal["remind"] and active is not None:
            status = deal_status(active, save, deal, day)
            deal["remind_date"] = status.get("legal_from") if status["state"] in {"waiting", "illegal"} else None
    record["deals"] = [deal if d.get("id") == deal["id"] else d for d in record["deals"]]
    _store(save, user_id, record)
    return deal


def remove_deal(save: dict[str, Any], payload: dict[str, Any], user_id: str | None = None) -> None:
    """Take a deal out of the pocket (mutates ``save["trade_pocket"]`` only)."""
    user_id = _user(save, user_id)
    record = pocket_record(save, user_id)
    _check_revision(record, payload.get("revision"))
    kept = [d for d in record["deals"] if d.get("id") != payload.get("id")]
    if len(kept) == len(record["deals"]):
        raise PocketError("That pocketed deal is gone. Refresh the list.")
    record["deals"] = kept
    _store(save, user_id, record)


# ------------------------------------------------------------------------------------------------ revalidation


def gone_assets(active: dict[str, Any], save: dict[str, Any], deal: dict[str, Any]) -> list[dict[str, Any]]:
    """Every asset no longer with the team that was sending it, with plain words for where it went."""
    tx = _tx()
    retired_ids = set(str(p) for p in save.get("retired_player_ids") or []) | set(_retired(active))
    out = []
    for leg in deal.get("legs") or []:
        sender = leg["from_team_id"]
        sender_abbrev = _abbrev(active, sender)
        for asset in leg.get("assets") or []:
            kind, ident = asset["kind"], _ident(asset)
            label = asset.get("label") or ident
            words = ""
            reason = "moved"
            if kind == "player":
                player = tx.player_by_id(active, ident)
                if ident in retired_ids or (player is None and ident in _retired(active)):
                    words, reason = f"{label} has retired.", "retired"
                elif player is None:
                    words = f"{label} is no longer in the league."
                elif player.get("team_id") != sender:
                    where = player.get("team_id")
                    words = (f"{label} is now with {_abbrev(active, where)}." if where
                             else f"{label} is a free agent now.")
            elif kind == "pick":
                pick = tx.pick_by_id(active, ident)
                if pick is None:
                    words = f"{label} is no longer {sender_abbrev}'s to trade."
                # Review, Dec 15: after the lottery every pick of the coming draft has its slot (overall_pick), and
                # no pick has the status "future": only a used pick is used.
                elif pick.get("status") == "used_draft_pick":
                    words, reason = f"{label} was used in the draft.", "used"
                elif pick.get("status") in {"expired_draft_pick", "forfeited"}:
                    words, reason = f"{label} can't be traded any more.", "used"
                elif pick.get("current_owner_team_id") != sender:
                    words = f"{label} now belongs to {_abbrev(active, pick.get('current_owner_team_id'))}."
            else:
                swap = tx.pick_swap_by_id(active, ident)
                holder = (swap or {}).get("current_rights_holder_team_id") or (swap or {}).get("original_rights_holder_team_id") \
                    or (swap or {}).get("receiver_team_id")
                if swap is None or str(swap.get("status") or "active") not in {"active", "pending_resolution", ""}:
                    words, reason = f"{label} is no longer in force.", "used"
                elif holder != sender:
                    words = f"{label} is now held by {_abbrev(active, holder)}."
            if words:
                out.append({"kind": kind, "id": ident, "label": label, "team": sender_abbrev,
                            "to_team": _abbrev(active, leg["to_team_id"]), "reason": reason, "words": words})
    return out


def _remaining_legs(deal: dict[str, Any], gone: list[dict[str, Any]]) -> list[dict[str, Any]]:
    missing = {(g["kind"], g["id"]) for g in gone}
    legs = []
    for leg in deal.get("legs") or []:
        assets = [a for a in leg["assets"] if (a["kind"], _ident(a)) not in missing]
        if assets:
            legs.append({**leg, "assets": assets})
    return legs


def _sides(legs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{"team": leg["from_team_id"], "recipient": leg["to_team_id"],
             "assets": [{"kind": a["kind"], "value": _ident(a)} for a in leg["assets"]]} for leg in legs]


def rule_flags(active: dict[str, Any], deal: dict[str, Any], legs: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """(the conditions that still apply, the ones that no longer do with the reason in plain words). Each condition is
    checked on its own against the deal as it stands, by the Builder's own compiler (trade_pick_terms)."""
    from .trade_pick_terms import compile_pick_rules
    tx = _tx()
    sides = _sides(legs)
    in_deal = {a["value"] for side in sides for a in side["assets"] if a["kind"] == "pick"}
    valid, flagged = [], []
    for rule in deal.get("pick_rules") or []:
        pick = tx.pick_by_id(active, str(rule.get("pick_id")))
        label = asset_label(active, "pick", str(rule.get("pick_id"))) if pick else "A pick"
        what = "protection" if rule.get("type") == "protected_pick" else "swap right"
        if rule.get("pick_id") not in in_deal:
            flagged.append({"pick_id": rule.get("pick_id"), "type": rule.get("type"),
                            "words": f"The {what} on {label} no longer applies: the pick is no longer in this deal."})
            continue
        try:
            compile_pick_rules(active, [rule], sides, _materialize=False)
        except (ValueError, KeyError, TypeError) as exc:
            flagged.append({"pick_id": rule.get("pick_id"), "type": rule.get("type"),
                            "words": f"The {what} on {label} no longer applies: {str(exc).rstrip('.')}."})
            continue
        valid.append(rule)
    return valid, flagged


def build_proposal(active: dict[str, Any], legs: list[dict[str, Any]], rules: list[dict[str, Any]], day: str):
    """(the league with the conditions in it, the proposal) exactly as the Builder's check builds them: a two-team
    TradeProposal, or the multi-team transfer graph of ``evaluate_multi_team_trade``."""
    tx = _tx()
    from .schema import TradeProposal
    from .trade_pick_terms import compile_pick_rules
    from .utils import stable_id
    teams = list(dict.fromkeys(t for leg in legs for t in (leg["from_team_id"], leg["to_team_id"])))
    sides = _sides(legs)
    if len(teams) == 2:
        a, b = teams
        forward = [s for s in sides if s["team"] == a]
        backward = [s for s in sides if s["team"] == b]
        pair = [{"team": a, "recipient": b, "assets": forward[0]["assets"] if forward else []},
                {"team": b, "recipient": a, "assets": backward[0]["assets"] if backward else []}]
        league, assets, _ = compile_pick_rules(active, deepcopy(rules), pair)
        team_a, team_b = tx.resolve_team(league, a), tx.resolve_team(league, b)
        proposal = TradeProposal(
            id=stable_id("pocket_check", day, a, b, json.dumps(assets, sort_keys=True)), date=day,
            from_team_id=a, to_team_id=b, from_assets=tx.normalize_assets(league, team_a, assets[0]),
            to_assets=tx.normalize_assets(league, team_b, assets[1]), status="evaluated",
            source_ids=["src_transaction_model_config_v1"], notes="Pocketed deal, legality only.")
        return league, proposal
    league, assets, _ = compile_pick_rules(active, deepcopy(rules), sides)
    edges = []
    for side, selected in zip(sides, assets):
        sender, receiver = tx.resolve_team(league, side["team"]), tx.resolve_team(league, side["recipient"])
        edges.append({"from_team_id": sender["id"], "to_team_id": receiver["id"], "from_abbrev": sender["abbrev"],
                      "to_abbrev": receiver["abbrev"], "assets": tx.normalize_assets(league, sender, selected)})
    proposal = SimpleNamespace(id=stable_id("pocket_check", day, json.dumps(sides, sort_keys=True)), date=day,
                               format="multi_team_v1", team_ids=sorted(teams), transfers=edges)
    return league, proposal


def trading_open_on(save: dict[str, Any] | None, day: str) -> bool:
    """Whether trades can be made on ``day``: today by the save's own list of what is allowed, other days by the
    calendar's rule (``save.legal_actions_for_date``)."""
    from .save import legal_actions_for_date
    state = (save or {}).get("state") or {}
    if save is not None and state.get("current_date") == day and state.get("legal_actions"):
        return "trades" in state["legal_actions"] or "draft_trades" in state["legal_actions"]
    return "trades" in legal_actions_for_date(day)


def first_trade_day(save: dict[str, Any] | None, day: str, limit: int = 420) -> str | None:
    """The first day on or after ``day`` that trades can be made (None if none within ``limit`` days)."""
    current = date.fromisoformat(str(day)[:10])
    for _ in range(limit):
        iso = current.isoformat()
        if trading_open_on(save, iso):
            return iso
        current += timedelta(days=1)
    return None


def legality_view(active: dict[str, Any], save: dict[str, Any], legs: list[dict[str, Any]], rules: list[dict[str, Any]],
                  day: str) -> dict[str, Any]:
    """{state: legal | waiting | illegal, reasons: [...], legal_from} for the legs as they stand. Reasons are plain
    words; a reason with a date (a recent signing or trade, a closed trade window) makes the deal ``waiting`` when it
    is the only kind of reason."""
    tx = _tx()
    from .trade_near_legal import rule_of, rule_kind, tradable_from
    user_id = str((save.get("meta") or {}).get("user_team_id") or "")
    try:
        league, proposal = build_proposal(active, legs, rules, day)
        legality = tx.trade_legality(league, proposal, tx.default_transaction_model_config())
    except (ValueError, KeyError, TypeError) as exc:
        return {"state": "illegal", "reasons": [{"kind": "other", "text": str(exc)}], "legal_from": None}
    reasons: list[dict[str, Any]] = []
    dates: list[str] = []
    for issue in [*legality.get("issues", []), *legality.get("manual_review", [])]:
        if rule_kind(issue) == "hold":
            rule = rule_of(league, issue, user_id, day) or {"kind": "hold", "text": str(issue)}
            if rule.get("date"):
                dates.append(rule["date"])
            else:
                rule = {**rule, "kind": "hold_undated"}
        else:
            rule = rule_of(league, issue, user_id, day) or {"kind": "other", "text": str(issue)}
        if all(r["text"] != rule["text"] for r in reasons):
            reasons.append(rule)
    # Held players the rule texts did not name (a label the parser can't find): their dates still count.
    for leg in legs:
        for asset in leg["assets"]:
            if asset["kind"] == "player":
                when = tradable_from(league, _ident(asset), day)
                if when and when > day and when not in dates and any(r["kind"] == "hold" for r in reasons):
                    dates.append(when)
    wait_until = max(dates) if dates else day
    opens = first_trade_day(save, wait_until) if (dates or not trading_open_on(save, day)) else day
    if not trading_open_on(save, wait_until if dates else day) and opens:
        reasons.append({"kind": "window", "text": f"Trading is closed until {_short_date(opens)}.", "date": opens})
    if not reasons:
        return {"state": "legal", "reasons": [], "legal_from": day}
    dated = all(r["kind"] in {"hold", "window"} for r in reasons)
    legal_from = opens if (dates or any(r["kind"] == "window" for r in reasons)) else None
    return {"state": "waiting" if dated and legal_from else "illegal", "reasons": reasons, "legal_from": legal_from}


def deal_status(active: dict[str, Any], save: dict[str, Any], deal: dict[str, Any], day: str) -> dict[str, Any]:
    """What the deal's row says today: {state, words, because, reasons, legal_from, gone, rule_flags}."""
    gone = gone_assets(active, save, deal)
    legs = _remaining_legs(deal, gone)
    valid, flagged = rule_flags(active, deal, legs)
    view: dict[str, Any] = {"gone": gone, "rule_flags": flagged, "legal_from": None, "reasons": []}
    if gone:
        retired = [g for g in gone if g["reason"] == "retired"]
        view.update(state="retired" if retired and len(retired) == len(gone) else "moved",
                    words="Player retired" if retired and len(retired) == len(gone) else "Asset moved",
                    because=gone[0]["words"])
        return view
    if flagged:
        view.update(state="changed", words="Condition changed", because=flagged[0]["words"])
        return view
    legality = legality_view(active, save, legs, valid, day)
    view.update(reasons=legality["reasons"], legal_from=legality["legal_from"])
    if legality["state"] == "legal":
        view.update(state="legal", words="Legal now", because="")
    elif legality["state"] == "waiting":
        view.update(state="waiting", words=f"Legal from {_short_date(legality['legal_from'])}",
                    because=legality["reasons"][0]["text"])
    else:
        other = next((r for r in legality["reasons"] if r["kind"] not in {"hold", "window"}), legality["reasons"][0])
        dated = next((r for r in legality["reasons"] if r["kind"] in {"hold", "window"} and r is not other), None)
        view.update(state="illegal", words="Not legal",
                    because=" ".join(r["text"] for r in (other, dated) if r))
    return view


def deal_view(active: dict[str, Any], save: dict[str, Any], deal: dict[str, Any], day: str) -> dict[str, Any]:
    """A pocketed deal as the list shows it: its title, what each team sends and gets, and its status today."""
    user_id = deal.get("team_id")
    teams = list(dict.fromkeys([user_id, deal.get("partner_id"), *(deal.get("extra_team_ids") or []),
                                *[t for leg in deal["legs"] for t in (leg["from_team_id"], leg["to_team_id"])]]))
    teams = [t for t in teams if t]
    status = deal_status(active, save, deal, day)
    gone = {(g["kind"], g["id"]) for g in status["gone"]}
    row = lambda a: {"kind": a["kind"], "id": _ident(a), "label": a.get("label") or _ident(a),  # noqa: E731
                     "gone": (a["kind"], _ident(a)) in gone}
    give = [row(a) for leg in deal["legs"] if leg["from_team_id"] == user_id for a in leg["assets"]]
    get = [row(a) for leg in deal["legs"] if leg["to_team_id"] == user_id for a in leg["assets"]]
    others = [_abbrev(active, t) for t in teams if t != user_id]
    title = deal.get("name") or deal.get("auto_title") or ("Deal with " + " and ".join(others) if others else "Deal")
    return {"id": deal["id"], "name": deal.get("name") or "", "title": title, "saved_on": deal.get("saved_on"),
            "teams": [_abbrev(active, t) for t in teams], "partner": _abbrev(active, deal.get("partner_id")),
            "multi": len(teams) > 2, "gives": give, "gets": get, "remind": bool(deal.get("remind")),
            "remind_date": deal.get("remind_date"), "reminded_on": deal.get("reminded_on"), "status": status,
            "rules": len(deal.get("pick_rules") or [])}


def pocket_view(active: dict[str, Any], save: dict[str, Any], day: str) -> dict[str, Any]:
    """The user's pocket for the Trade Room: every deal with its status today, newest first."""
    user_id = str((save.get("meta") or {}).get("user_team_id") or "")
    record = pocket_record(save, user_id)
    deals = [deal_view(active, save, deal, day) for deal in reversed(record["deals"])]
    return {"revision": record["revision"], "today": day, "deals": deals, "limit": MAX_DEALS}


def restore_view(active: dict[str, Any], save: dict[str, Any], deal_id: str, day: str) -> dict[str, Any]:
    """A pocketed deal ready for the Builder: the teams in Builder order, each team's assets still with it, where each
    goes, the conditions that still apply; and, apart, the assets that are gone and the conditions that no longer
    apply, so the page can show them instead of dropping them. Legality is worked out on what is left."""
    user_id = str((save.get("meta") or {}).get("user_team_id") or "")
    record = pocket_record(save, user_id)
    deal = next((d for d in record["deals"] if d.get("id") == deal_id), None)
    if deal is None:
        raise PocketError("That pocketed deal is gone. Refresh the list.")
    gone = gone_assets(active, save, deal)
    legs = _remaining_legs(deal, gone)
    valid, flagged = rule_flags(active, deal, legs)
    teams = list(dict.fromkeys(t for t in [user_id, deal.get("partner_id"), *(deal.get("extra_team_ids") or [])] if t))
    sides = {_abbrev(active, t): [] for t in teams}
    routes: dict[str, str] = {}
    for leg in legs:
        sender, receiver = _abbrev(active, leg["from_team_id"]), _abbrev(active, leg["to_team_id"])
        for asset in leg["assets"]:
            sides.setdefault(sender, []).append({"kind": asset["kind"], "id": _ident(asset)})
            routes[f"{sender}:{asset['kind']}:{_ident(asset)}"] = receiver
    legality = legality_view(active, save, legs, valid, day) if legs else {"state": "empty", "reasons": [], "legal_from": None}
    view = deal_view(active, save, deal, day)
    return {**view, "builder": {"partner": _abbrev(active, deal.get("partner_id")),
                                "extra_teams": [_abbrev(active, t) for t in deal.get("extra_team_ids") or []],
                                "sides": sides, "routes": routes, "pick_rules": valid},
            "gone": gone, "rule_flags": flagged, "legality": legality}


# ------------------------------------------------------------------------------------------------ reminders


def reminders_due(save: dict[str, Any], day: str, active: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Pure. The pocketed deals whose reminder is due on ``day``: reminder on, not yet sent, and the date the deal
    could become legal (``remind_date``, from its date-based reasons) reached. With the league (``active``) each
    notice says where the deal stands today; a deal that is still waiting on a later date (a new hold) is left for
    that date. Notices: {team_id, deal_id, name, date, state, text}. Cheap on days nothing is due (no league work)."""
    notices = []
    for team_id, record in (save.get("trade_pocket") or {}).items():
        for deal in (record or {}).get("deals") or []:
            when = deal.get("remind_date")
            if not deal.get("remind") or deal.get("reminded_on") or not when or str(when) > str(day):
                continue
            if active is None:
                notices.append({"team_id": team_id, "deal_id": deal["id"], "name": deal.get("name") or "", "date": day,
                                "state": "due", "text": f"Your pocketed deal {_quoted(deal)} could be made from today."})
                continue
            status = deal_status(active, save, deal, day)
            if status["state"] == "waiting" and status.get("legal_from") and status["legal_from"] > str(day):
                # A new hold since it was pocketed: remind on the new date (review, Dec 15: left as it was, the league
                # was built again every sim day until then).
                deal["remind_date"] = status["legal_from"]
                record["revision"] = int(record.get("revision") or 0) + 1
                continue
            if status["state"] == "legal":
                text = f"Your pocketed deal {_quoted(deal)} is legal now."
            else:
                text = f"Your pocketed deal {_quoted(deal)} can be made from today, but not as it stands: {status['because']}"
            notices.append({"team_id": team_id, "deal_id": deal["id"], "name": deal.get("name") or "", "date": day,
                            "state": status["state"], "text": text})
    return notices


def remind_day(canonical: dict[str, Any], save: dict[str, Any], day: str) -> list[dict[str, Any]]:
    """A sim day's end (save.py, after the contract talks' day): the pocketed deals whose reminder is due today get
    their news line (``post_reminders``) and the sim watch's notice, which stops a sim someone is watching
    (``sim_watch.watch_pocket_reminder``). The league is built only on a day something is due."""
    if not reminders_due(save, day):
        return []
    from .save import canonical_with_save
    from .transactions import with_transaction_context
    active = with_transaction_context(canonical_with_save(canonical, save))
    notices = reminders_due(save, day, active)
    if not notices:
        return []
    post_reminders(save, notices, day)
    from .sim_watch import watch_pocket_reminder
    for notice in notices:
        watch_pocket_reminder(save, notice)
    return notices


def _quoted(deal: dict[str, Any]) -> str:
    return f"“{deal.get('name') or deal.get('auto_title') or 'Deal'}”"


def post_reminders(save: dict[str, Any], notices: list[dict[str, Any]], day: str) -> list[dict[str, Any]]:
    """Mark each notice's deal as reminded and add one news line each (``save["news_items"]``, kind
    ``pocket_reminder``; private to the user: no league event, no social post). Mutates the save; returns the news
    items added."""
    from .utils import stable_id
    added = []
    for notice in notices:
        record = (save.get("trade_pocket") or {}).get(notice["team_id"])
        if not record:
            continue
        changed = False
        for deal in record.get("deals") or []:
            if deal.get("id") == notice["deal_id"] and not deal.get("reminded_on"):
                deal["reminded_on"] = day
                changed = True
        if not changed:
            continue
        record["revision"] = int(record.get("revision") or 0) + 1
        item = {"id": stable_id("news", REMINDER_KIND, day, notice["deal_id"]), "date": day, "kind": REMINDER_KIND,
                "headline": notice["text"], "status": "unread", "team_ids": [notice["team_id"]]}
        news = save.setdefault("news_items", [])
        if all(row.get("id") != item["id"] for row in news):
            news.append(item)
            added.append(item)
    return added


# ------------------------------------------------------------------------------------------------ the calendar


def calendar_plan(canonical: dict[str, Any], save: dict[str, Any], day: str, active: dict[str, Any] | None = None) -> dict[str, Any]:
    """What Home's month needs to offer "Sim through <date>" honestly: the stops a sim would make on the way (in date
    order; the first one is where any longer sim ends) and the dates worth marking (the trade deadline, the end of the
    regular season, the lottery, the draft, free agency, pocket reminders). The stop rules are the ones
    ``advance_action`` applies, called read-only; the existing stops still apply as they do now."""
    from .app_actions import rookie_option_stop
    from .offseason_calendar import offseason_dates
    from .save import lottery_pause_date, season_end_year, season_start_year_from_date, trade_deadline_date
    stops: list[dict[str, Any]] = []
    start_year = season_start_year_from_date(day)
    deadline = trade_deadline_date(start_year)
    if day < deadline:
        stops.append({"date": deadline, "kind": "trade_deadline", "label": "Trade deadline",
                      "text": f"The sim stops at the trade deadline on {_short_date(deadline)} first."})
    far = f"{start_year + 1}-08-31"
    try:
        option = rookie_option_stop(canonical, save, day, far)
    except Exception:  # noqa: BLE001 - a missing option list must not take the calendar down
        option = None
    if option:
        stops.append({"date": option["date"], "kind": "rookie_options", "label": "Rookie options due",
                      "text": f"The sim stops on {_short_date(option['date'])} for your rookie-scale options first."})
    # The season the day belongs to (review, Dec 15: meta.season only turns on October 1, so in July to September
    # the season's end, the lottery and the draft were last season's).
    season = f"{start_year}-{str(start_year + 1)[-2:]}"
    boundary = f"{int(season[:4]) + 1}-04-13"
    phase = str((save.get("state") or {}).get("phase") or "")
    approved = save.get("postseason_entry_confirmed") == boundary or bool((save.get("playoff_state") or {}).get("games"))
    if not approved and day <= boundary and phase not in {"play_in", "playoffs"}:
        stops.append({"date": boundary, "kind": "postseason", "label": "Regular season ends",
                      "text": f"The sim stops at the end of the regular season ({_short_date(boundary)}) first."})
    try:
        lottery = lottery_pause_date(save, day, far)
    except Exception:  # noqa: BLE001
        lottery = None
    if lottery:
        stops.append({"date": lottery, "kind": "lottery", "label": "Draft lottery",
                      "text": f"The sim stops for the draft lottery on {_short_date(lottery)} first."})
    stops.sort(key=lambda row: row["date"])
    end_year = season_end_year(season)
    dates = offseason_dates(end_year, save)
    marks = [{"date": deadline, "kind": "trade_deadline", "label": "Trade deadline"},
             {"date": f"{end_year}-04-12", "kind": "season_end", "label": "Last day of the regular season"},
             {"date": dates["lottery"], "kind": "lottery", "label": "Draft lottery"},
             {"date": dates["draft_round_one"], "kind": "draft", "label": "Draft"},
             {"date": dates["market_opens"], "kind": "free_agency", "label": "Free agency opens"}]
    if option:
        marks.append({"date": option["date"], "kind": "rookie_options", "label": "Rookie options due"})
    user_id = str((save.get("meta") or {}).get("user_team_id") or "")
    for deal in pocket_record(save, user_id)["deals"]:
        if deal.get("remind") and deal.get("remind_date") and not deal.get("reminded_on"):
            marks.append({"date": deal["remind_date"], "kind": "pocket", "deal_id": deal["id"],
                          "label": f"Your pocketed deal {_quoted(deal)} can be made from this day"})
    marks = [m for m in marks if m["date"] >= day]
    marks.sort(key=lambda row: row["date"])
    return {"today": day, "stops": stops, "marks": marks, "first_stop": stops[0] if stops else None}


# ------------------------------------------------------------------------------------------------ the page's actions

READ_ACTIONS = {"trade_pocket", "trade_pocket_restore", "trade_pocket_calendar"}
WRITE_ACTIONS = {"trade_pocket_save", "trade_pocket_update", "trade_pocket_remove"}
ACTIONS = READ_ACTIONS | WRITE_ACTIONS


def trade_pocket_action(action: str, canonical: dict[str, Any], save_path, payload: dict[str, Any]) -> dict[str, Any]:
    """The page's pocket actions. Reads use the screens' shared league (the read cache). A write changes only
    ``trade_pocket`` in the save (the league it was checked against is kept for the next read, as a talk reply's is:
    the league does not read the pocket)."""
    from .app_actions import (AppActionError, dashboard_read_context, transaction_read_active, write_talk_save)
    from .save import load_save
    context = dashboard_read_context(canonical, save_path)
    save = context["save"]
    active = transaction_read_active(context)
    day = str((save.get("state") or {}).get("current_date") or (active.get("meta") or {}).get("current_date") or "")
    try:
        if action == "trade_pocket":
            return pocket_view(active, save, day)
        if action == "trade_pocket_restore":
            return restore_view(active, save, str(payload.get("id") or ""), day)
        if action == "trade_pocket_calendar":
            return calendar_plan(canonical, save, day, active)
        if action in WRITE_ACTIONS:
            # The pocket is written on the save as it is on disk, so nothing else in it changes.
            raw = load_save(save_path)
            user_id = str((save.get("meta") or {}).get("user_team_id") or "")
            if action == "trade_pocket_save":
                result_id = pocket_deal(raw, active, payload, day, user_id)["id"]
            elif action == "trade_pocket_update":
                result_id = update_deal(raw, active, payload, day, user_id)["id"]
            else:
                remove_deal(raw, payload, user_id)
                result_id = None
            write_talk_save(canonical, save_path, raw, active)
            # The read cache still holds the save from before this write: answer from the one just written.
            view = pocket_view(active, {**save, "trade_pocket": raw.get("trade_pocket")}, day)
            return {**view, "saved_id": result_id}
    except PocketError as exc:
        raise AppActionError(str(exc)) from exc
    raise AppActionError(f"Unknown pocket action: {action}")
