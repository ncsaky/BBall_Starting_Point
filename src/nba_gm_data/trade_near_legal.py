"""Near-legal offers in the Trade Finder (TRADE-ANYTHING-ELSE part 2; docs/agents/tasks/trade-anything-else.md).

User, 2026-12-11: "show also offers that are not legal but good on value ... imagine it's an offer that the team is
bringing to the user and they're saying, we would agree to this, but it's not legal ... If you can make this work
without losing value, we would agree to it."

Beside its legal offers the finder lists, apart, offers the other team accepts on value that break a trade rule the
user can fix in the Trade Builder (or, for a player who can't be traded yet, by waiting). Each names the rule in plain
words (``rule_of``). Where they come from, at little extra cost:
- the packages the search already sets aside as rule-blocked (salary matching, aprons and hard caps, roster size:
  ``trade_finance_search.classify_movements`` "repairable"), the closest NEAR_LEGAL_REPAIRS of each team given a
  quick check (an illegal deal is valued without its roster plan, which is cheap);
- the offers the search already checked that broke another rule (a pick rule);
- when a shopped or wanted player can't be traded yet (just signed or traded), the same search run as if he could:
  what teams would offer once he can, with the date.

An offer is kept only when (1) every rule it breaks is one the user can fix (salary, aprons, roster size, the
back-to-back first-round pick rule, a player not yet tradable; never a player who is not there, LeBron James, or a
swap right sent without its pick), (2) the other team's own check accepts
it as if it were legal, checked in full with its roster plan (``evaluate_trade_participants`` with a legal verdict),
(3) it is inside the finder's fair window for the user, and (4) it has other players than every legal offer shown
from the same team (never a legal offer with its picks moved to other years, or a pick added on top): at most one per
team, NEAR_LEGAL_SHOWN in all.
They never reach the accept path: their real verdict stays illegal, and the finder only opens them in the builder."""
from __future__ import annotations

import json
from datetime import date, timedelta
from typing import Any

NEAR_LEGAL_SHOWN = 4        # near-legal offers the finder shows (at most one per team)
NEAR_LEGAL_REPAIRS = 3      # rule-blocked packages per team given a quick value check (the search's closest first)
NEAR_LEGAL_QUICK = 36       # quick value checks one search spends at most
NEAR_LEGAL_FULL = 6         # full "as if legal" checks one search spends at most

# What the rule texts of trade_legality say, by the kind of rule (lower case). Anything else is not near-legal.
FIXABLE = (
    ("salary", ("incoming salary exceeds practical matching tolerance",)),
    ("apron", ("hard-cap/apron guardrail", "is hard-capped at", "without room under its hard cap", "hard-cap overage")),
    ("roster", ("roster hard maximum", "roster minimum")),
    # A swap right sent without either of its picks is left out: the search adds swap rights as filler, and its only
    # fix is reshuffling picks (the pick padding the user does not want), not a deal worth showing.
    ("pick", ("stepien",)),
    ("hold", ("signed recently and cannot be traded", "was traded within the last")),
)


def _tx():
    from . import transactions
    return transactions


def rule_kind(issue: str) -> str | None:
    low = str(issue or "").lower()
    for kind, needles in FIXABLE:
        if any(needle in low for needle in needles):
            return kind
    return None


def tradable_from(canonical: dict[str, Any], player_id: str, today: str) -> str | None:
    """The first day a player who can't be traded yet can be (ISO date), or None when unknown."""
    tx = _tx()
    current = tx.parse_iso_date(today)
    if current is None:
        return None
    days: list[date] = []
    contract = tx.contract_for_player(canonical, player_id) or {}
    override = (canonical.get("contract_overrides") or {}).get(player_id) or {}
    eligible = tx.parse_iso_date(override.get("trade_eligible_date") or contract.get("trade_eligible_date"))
    if eligible and eligible > current:
        days.append(eligible)
    for log in canonical.get("transaction_logs", []) or []:
        if log.get("status") not in {"applied_to_save_ledger", "applied"}:
            continue
        on = tx.parse_iso_date(log.get("date"))
        if on is None or on > current:
            continue
        kind = log.get("transaction_type")
        if kind == "trade" and player_id in tx.transaction_log_player_ids(log):
            end = on + timedelta(days=tx.RECENTLY_TRADED_DAYS)
            if end > current:
                days.append(end)
        elif (kind in tx.SIGNING_TRANSACTION_TYPES and not eligible
              and player_id in {str(p) for p in tx.transaction_log_signed_player_ids(log)}):
            end = date(on.year, tx.RECENTLY_SIGNED_UNLOCK_MONTH, tx.RECENTLY_SIGNED_UNLOCK_DAY)
            if on <= current < end:
                days.append(end)
    return max(days).isoformat() if days else None


def _short_date(iso: str | None) -> str:
    try:
        value = date.fromisoformat(str(iso)[:10])
    except ValueError:
        return ""
    return f"{value.strftime('%b')} {value.day}"


def rule_of(canonical: dict[str, Any], issue: str, user_id: str, today: str) -> dict[str, Any] | None:
    """One broken rule in plain words: {"kind", "text"} (and "date" for a player not yet tradable), or None when the
    user can't fix it."""
    tx = _tx()
    kind = rule_kind(issue)
    if kind is None:
        return None
    text = str(issue)
    abbrev = text.split(" ", 1)[0] if text[:2].isupper() else ""
    user_abbrev = (tx.team_by_id(canonical, user_id) or {}).get("abbrev")
    who = "you" if abbrev and abbrev == user_abbrev else abbrev or "a team"
    whose = "your" if who == "you" else f"{who}'s"
    low = text.lower()
    if kind == "salary":
        words = f"Salaries don't match: {who} would take in too much salary."
    elif kind == "apron":
        if "is hard-capped at" in low:
            amount = text.split("hard-capped at", 1)[1].split(" this season", 1)[0].strip()
            words = f"{'You are' if who == 'you' else who + ' is'} hard-capped this season ({amount}): this goes over it."
        elif "without room" in low:
            words = f"It would leave {who} no room under {whose} hard cap to fill the roster."
        elif "overage" in low:
            words = f"It would put {who} further over the apron in a later season."
        else:
            words = f"It would put {who} over the apron."
    elif kind == "roster":
        words = (f"{'You' if who == 'you' else who} would have too many players." if "maximum" in low
                 else f"{'You' if who == 'you' else who} would have too few players.")
    elif kind == "pick":
        words = f"{'You' if who == 'you' else who} would have no first-round pick in back-to-back years."
    else:  # hold
        name = text.split(" signed recently", 1)[0].split(" was traded within", 1)[0]
        player = next((p for p in canonical.get("players", []) if p.get("name") == name), None)
        when = tradable_from(canonical, player["id"], today) if player else None
        verb = "signed recently" if "signed recently" in low else "was traded recently"
        words = f"{name} {verb}" + (f": he can be traded from {_short_date(when)}." if when else " and can't be traded yet.")
        return {"kind": kind, "text": words, "date": when}
    return {"kind": kind, "text": words}


def rules_of(canonical: dict[str, Any], issues: list[str], user_id: str, today: str) -> list[dict[str, Any]] | None:
    """Every broken rule in plain words (one line per kind and wording), or None when any can't be fixed."""
    out: list[dict[str, Any]] = []
    for issue in issues or []:
        rule = rule_of(canonical, issue, user_id, today)
        if rule is None:
            return None
        if all(r["text"] != rule["text"] for r in out):
            out.append(rule)
    return out or None


def _legal_view(candidate: dict[str, Any], user_id: str) -> dict[str, Any]:
    """The candidate as the finder's fair-window check would see it if it were legal and the other team said yes."""
    return {**candidate, "legality": {"status": "legal", "issues": [], "manual_review": []},
            "evaluations": [e if e.get("perspective_team_id") == user_id else {**e, "accepted": True}
                            for e in candidate.get("evaluations") or []]}


def _value_ok(canonical: dict[str, Any], candidate: dict[str, Any], user_id: str) -> bool:
    """Quick look: every other team's value of the deal is at its threshold or above (no core it won't break up),
    and the deal is inside the finder's window for the user."""
    tx = _tx()
    others = [e for e in candidate.get("evaluations") or [] if e.get("perspective_team_id") != user_id]
    if not others:
        return False
    for evaluation in others:
        if float(evaluation.get("net_value") or 0.0) < float(evaluation.get("acceptance_threshold") or 0.0):
            return False
        if any(str(r).startswith("Core commitment:") for r in evaluation.get("decision_reasons") or []):
            return False
    view = _legal_view(candidate, user_id)
    return (tx.user_facing_trade_candidate_issue(canonical, view, user_id) is None
            and not tx.user_star_price_issue(canonical, view, user_id))


def _partner(candidate: dict[str, Any], user_id: str) -> str:
    proposal = candidate.get("proposal") or {}
    return str(proposal.get("to_team_id") if proposal.get("from_team_id") == user_id else proposal.get("from_team_id"))


def shape(candidate: dict[str, Any], user_id: str) -> tuple:
    """A deal's shape: its other team and the players in it. Two deals of one shape differ only in their picks (a
    pick-year variant, or a pick or swap right added on top), so a near-legal offer of the same shape as a legal one
    from that team adds nothing the user can't already take."""
    proposal = candidate.get("proposal") or {}
    players = frozenset(str(a.get("id")) for key in ("from_assets", "to_assets") for a in proposal.get(key) or []
                        if a.get("kind") == "player")
    return _partner(candidate, user_id), players


def full_verdict(canonical: dict[str, Any], candidate: dict[str, Any], seed: int, config: dict[str, Any] | None):
    """The other team's full check of the deal as if it were legal (with its roster plan): (accepted, its evaluation
    as a plain dict) or (False, None)."""
    tx = _tx()
    from .schema import TradeProposal, to_plain
    raw = candidate.get("proposal") or {}
    try:
        proposal = TradeProposal(id=raw["id"], date=raw.get("date") or "", from_team_id=raw["from_team_id"],
                                 to_team_id=raw["to_team_id"], from_assets=list(raw.get("from_assets") or []),
                                 to_assets=list(raw.get("to_assets") or []), status="evaluated",
                                 source_ids=list(raw.get("source_ids") or []), notes=str(raw.get("notes") or ""))
        evaluations = tx.evaluate_trade_participants(canonical, proposal, {"status": "legal", "issues": [],
                                                                           "manual_review": []},
                                                     seed, config or tx.default_transaction_model_config(),
                                                     include_presentation=False)
    except (KeyError, ValueError, TypeError):
        return False, None
    human = set(canonical.get("_human_team_ids") or [])
    others = [e for e in evaluations if e.perspective_team_id not in human]
    if not others or not all(e.accepted for e in others):
        return False, None
    return True, to_plain(others[0])


def near_legal_offers(canonical: dict[str, Any], *, user_team: dict[str, Any], seller: dict[str, Any],
                      target: list[dict[str, Any]], target_specs: list[dict[str, Any]], searched: list[dict[str, Any]],
                      repairs: list[tuple[dict[str, Any], list[dict[str, Any]]]], shown: list[dict[str, Any]],
                      seed: int, config: dict[str, Any] | None, rerun) -> list[dict[str, Any]]:
    """The near-legal offers for one finder search, best first (see the module notes)."""
    tx = _tx()
    user_id = user_team["id"]
    today = str((canonical.get("meta") or {}).get("current_date") or tx.CANONICAL_START_DATE)[:10]
    selling = seller["id"] == user_id
    pool = [c for c in searched if (c.get("legality") or {}).get("status") == "illegal"
            and not (c.get("proposal") or {}).get("transfers")]
    blocks = [(repairs, canonical)]
    from .trade_finance_search import unavailable_players
    held = unavailable_players(canonical, today)
    lift = {a["id"] for a in target if a.get("kind") == "player" and a.get("id") in held
            and any(rule_kind(i) == "hold" for i in _hold_issues(canonical, a, today))}
    if lift:
        # The player can't be traded yet: what teams would offer once he can (the search run as if he could).
        facts = dict(canonical.get("_trade_financial_facts") or {})
        facts[("unavailable", today)] = frozenset(set(held) - lift)
        lifted = {**canonical, "_trade_financial_facts": facts}
        try:
            raw = rerun(lifted)
        except (ValueError, KeyError):
            raw = {}
        pool += [c for c in raw.get("candidates") or [] if (c.get("legality") or {}).get("status") == "illegal"
                 and not (c.get("proposal") or {}).get("transfers")]
        blocks.append((raw.get("repairs") or [], canonical))
    quick = 0
    seen = {json.dumps([c["proposal"].get("from_assets"), c["proposal"].get("to_assets")], sort_keys=True, default=str)
            for c in pool}
    queue: list[tuple[float, int, dict[str, Any], dict[str, Any]]] = []
    for options_by_team, _ in blocks:
        for team, options in options_by_team:
            for order, option in enumerate(options[:NEAR_LEGAL_REPAIRS]):
                queue.append((float(option.get("_repair_score") or 0.0), order, team, option))
    queue.sort(key=lambda row: (row[1], row[0], str(row[2].get("id"))))
    for _, _, team, option in queue:
        if quick >= NEAR_LEGAL_QUICK:
            break
        if selling:
            args = (seller["abbrev"], team["abbrev"], target_specs, option["assets"])
        else:
            args = (user_team["abbrev"], seller["abbrev"], option["assets"], target_specs)
        quick += 1
        try:
            report = tx.evaluate_trade_decision(canonical, *args, seed=seed, context_ready=True, date=tx.transaction_reference_date(canonical))
        except (ValueError, KeyError):
            continue
        candidate = tx.candidate_from_decision(report)
        key = json.dumps([candidate["proposal"].get("from_assets"), candidate["proposal"].get("to_assets")],
                            sort_keys=True, default=str)
        if key not in seen and (candidate.get("legality") or {}).get("status") == "illegal":
            seen.add(key)
            pool.append(candidate)
    ranked = []
    for candidate in pool:
        rules = rules_of(canonical, (candidate.get("legality") or {}).get("issues") or [], user_id, today)
        if rules is None or (candidate.get("legality") or {}).get("manual_review"):
            continue
        if not _value_ok(canonical, candidate, user_id):
            continue
        ranked.append((tx.candidate_sort_score(_legal_view(candidate, user_id), user_id), candidate, rules))
    ranked.sort(key=lambda row: (-row[0], str((row[1].get("proposal") or {}).get("id"))))
    legal_shapes = {shape(c, user_id) for c in shown if not (c.get("proposal") or {}).get("transfers")}
    kept: list[dict[str, Any]] = []
    teams: set[str] = set()
    full = 0
    for _, candidate, rules in ranked:
        if len(kept) >= NEAR_LEGAL_SHOWN or full >= NEAR_LEGAL_FULL:
            break
        partner = _partner(candidate, user_id)
        if partner in teams or shape(candidate, user_id) in legal_shapes:
            continue  # one per team, and never a legal offer shown with other picks
        full += 1
        ok, verdict = full_verdict(canonical, candidate, seed, config)
        if not ok:
            continue
        teams.add(partner)
        prepared = tx.prepare_ai_trade_candidate(canonical, candidate, seed=seed,
                                                 date=(candidate.get("proposal") or {}).get("date"), config=config)
        from .trade_market import evaluation_price
        prepared["near_legal"] = {
            "team_id": partner,
            "team": (tx.team_by_id(canonical, partner) or {}).get("abbrev"),
            "rules": rules,
            "price": round(evaluation_price(verdict), 2) if verdict else None,
            "text": "We'd do this if you can make it legal.",
        }
        kept.append(prepared)
    return kept


def _hold_issues(canonical: dict[str, Any], asset: dict[str, Any], today: str) -> list[str]:
    """The trade-rule words for a player who can't be traded yet (signed or traded recently), if that is why."""
    tx = _tx()
    out = []
    name = asset.get("label") or (tx.player_by_id(canonical, asset.get("id")) or {}).get("name") or asset.get("id")
    if asset.get("id") in tx.recently_signed_player_ids(canonical, today):
        out.append(f"{name} signed recently and cannot be traded until Dec. 1.")
    if asset.get("id") in tx.recently_traded_player_ids(canonical, today):
        out.append(f"{name} was traded within the last {tx.RECENTLY_TRADED_DAYS} days.")
    return out
