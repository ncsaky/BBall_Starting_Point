"""Find pick years: help finish a trade already on the table (PASS2-1213, second priority, item 1).

The user has a deal on the table (Trade Builder, a finder card or trade talks) that one or more teams turn down. The
players, teams, routes and the number and round of picks in each leg stay frozen. This search changes only *which* of
the user's own picks go to which team:

- **Years first** (``find_pick_years``): each team still gets the same number of picks of each round. The picks
  can be the deal's own picks moved between recipients (any source: a pick keeps its own source and conditions
  wherever it goes) or another year of the same pick (same original team, same conditions). When Washington sends
  two seconds to each of two teams and only one says no, the search may give the stricter team the better seconds
  and the other team the cheaper ones. Every allocation is tried, not only the one that gives the refusing team the
  most. ``sources='any'`` widens the replacements to any unconditioned pick of the round (shown as such).
- **Terms** (``find_pick_terms``): separately, the conditions the user already wrote into the package (a protected
  range on a first, or a swap the user is creating) can be adjusted. A protection range can move; a new swap can move
  to another season. Nothing is ever added: no extra pick, no new swap, no new obligation, and a swap is never turned
  into an outright pick.

Objective: the smallest cost to the user that every team accepts, then the fewest changed picks. Cost is the
picks' league value (``league_pick_value``: how the rest of the league prices each pick, the average of every
computer team's own price for it), shown with each pick's likely range. Washington has no front office of its own
(the GM is the user), so its own trade evaluation is not the yardstick (coordinator, Dec 13).

How it stays exact and fast:
- A team's verdict depends only on what it sends and receives (``transactions.evaluate_trade_for_team``; the
  personality term reads only the set of teams in the deal). So each recipient's pick sets are checked on their own
  (``team_verdict``: the same two-step check ``evaluate_trade_participants`` runs, first without and then with the
  team's roster plan), and only the sets it accepts are combined.
- Combining is a branch-and-bound walk over the recipients (``joint_allocations``). League values add pick by pick,
  so the bound is the exact cost of the picks chosen so far plus the cheapest accepted set of each team still to
  choose: it never cuts off a cheaper allocation. Small spaces are walked in full.
- The few best allocations are then confirmed with the normal whole-deal check (legality including the Stepien rule,
  ownership and swap dependencies, and every team's acceptance), the same path the Trade Builder uses.
- When a budget runs out the answer says so (``search.limited``) with the reason.

Pure: a deal in, ranked proposals out. Nothing is written to the save or the league.
"""
from __future__ import annotations

import heapq
import itertools
import time
from collections import Counter
from copy import deepcopy
from types import SimpleNamespace
from typing import Any, Callable


LEGAL_STUB = {"status": "legal", "issues": [], "manual_review": []}

MAX_TEAM_CHECKS = 500       # one team's own evaluation of one pick set (about 5-15 ms each on a developed save)
MAX_OPTIONS_PER_TEAM = 220  # pick sets tried for one recipient before the search says it was limited
MAX_NODES = 250_000         # steps of the joint walk
KEEP_BEST = 24              # allocations kept for the whole-deal check (several can be the same picks dealt out another way)
MAX_FULL_CHECKS = 10        # whole-deal checks
RESULTS = 3                 # proposals returned
EPS = 1e-6

PROTECTION_STEP = 0.02     # protected ranges closer than this in odds are one option (terms search)
STALE_MARKERS = ("is not on", "is not owned by", "is not held by", "No pick found", "No player found",
                 "was forfeited", "locked as protection collateral")


def _tx():
    from . import transactions
    return transactions


# ------------------------------------------------------------------------------------------------ the deal


def _ident(asset: dict[str, Any]) -> str:
    return str(asset.get("id") or asset.get("value") or "")


def deal_legs(deal: dict[str, Any]) -> list[dict[str, Any]]:
    """Directed legs {from_team_id, to_team_id, assets: [{kind, id}]} of a two- or multi-team deal."""
    from .trade_alternatives import proposal_legs
    proposal = deal.get("proposal") or deal
    return [{"from_team_id": leg["from_team_id"], "to_team_id": leg["to_team_id"],
             "assets": [{"kind": a.get("kind"), "id": _ident(a)} for a in leg["assets"]]}
            for leg in proposal_legs(proposal)]


def deal_rules(deal: dict[str, Any]) -> list[dict[str, Any]]:
    """The conditions the user wrote into the deal (protected ranges, new swaps) in the builder's rule shape."""
    return deepcopy(deal.get("ui_pick_rules") or deal.get("pick_rules") or [])


def moved_text(canonical: dict[str, Any], legs: list[dict[str, Any]]) -> str:
    """Plain words for a deal that has gone stale: which player or pick is no longer with the team sending it
    ("Vince Williams Jr. is no longer with Washington."), or a general line when the change is elsewhere
    (``moved_asset`` alone gives "" then)."""
    return moved_asset(canonical, legs) or "Something in this deal has changed since it was made."


def moved_asset(canonical: dict[str, Any], legs: list[dict[str, Any]]) -> str:
    """The first player or pick in the deal no longer with the team sending it, in plain words; "" if none."""
    tx = _tx()
    names = {t["id"]: t.get("name") or t.get("abbrev") or t["id"] for t in canonical.get("teams") or []}
    for leg in legs:
        sender = leg["from_team_id"]
        for asset in leg["assets"]:
            ident = _ident(asset)
            if asset.get("kind") == "player":
                player = tx.player_by_id(canonical, ident)
                if player is None:  # the builder may name a player rather than give his id
                    try:
                        player = tx.resolve_player(canonical, ident, sender)
                    except ValueError:
                        label = ident if " " in ident else "A player in this deal"   # a name, never an internal id
                        return f"{label} is no longer with {names.get(sender, sender)}."
                if player.get("team_id") != sender:
                    return f"{player.get('name') or ident} is no longer with {names.get(sender, sender)}."
            elif asset.get("kind") == "pick":
                pick = tx.pick_by_id(canonical, ident)
                if pick is None or pick.get("current_owner_team_id") != sender:
                    label = tx.pick_label(canonical, pick).split("\n")[0] if pick else "A pick in this deal"
                    return f"{label} is no longer {names.get(sender, sender)}'s to trade."
    return ""


def is_multi(deal: dict[str, Any]) -> bool:
    return bool((deal.get("proposal") or deal).get("transfers"))


def _spec_legs(legs: list[dict[str, Any]], swap_ids: dict[str, str] | None = None) -> list[dict[str, Any]]:
    """Legs as the evaluators take them ({kind, value}); a pick that a rule turned into a new swap goes back to its
    pick id (the rule makes the swap again)."""
    swap_ids = swap_ids or {}
    out = []
    for leg in legs:
        assets = []
        for a in leg["assets"]:
            if a["kind"] == "pick_swap" and a["id"] in swap_ids:
                assets.append({"kind": "pick", "value": swap_ids[a["id"]]})
            else:
                assets.append({"kind": a["kind"], "value": a["id"]})
        out.append({"from_team_id": leg["from_team_id"], "to_team_id": leg["to_team_id"], "assets": assets})
    return out


def _swap_grants(deal: dict[str, Any]) -> dict[str, str]:
    """New swap ids in an evaluated deal -> the pick each was made from (``transfers_for_revalidation``)."""
    return {t["id"]: t.get("primary_pick_id") or t.get("team_a_pick_id")
            for t in deal.get("pick_obligation_terms") or []
            if t.get("type") == "pick_swap" and t.get("pending_asset_grant")}


# ------------------------------------------------------------------------------------------------ checks


def full_check(canonical: dict[str, Any], legs: list[dict[str, Any]], rules: list[dict[str, Any]], *, multi: bool,
               user_id: str, seed: int, date: str, deal: dict[str, Any] | None = None) -> dict[str, Any]:
    """The normal whole-deal check (the Trade Builder's path, without the screen text): returns the evaluated
    candidate with ``_ok`` (legal, and every computer team accepts under the deal's own rule)."""
    tx = _tx()
    if multi:
        from .multi_team_trades import evaluate_multi_team_trade
        from .trade_alternatives import deal_accepts
        result = evaluate_multi_team_trade(canonical, legs, pick_rules=deepcopy(rules), seed=seed, date=date,
                                           include_presentation=False, search_only=False)
        human = {**canonical, "_human_team_ids": sorted(set(canonical.get("_human_team_ids") or []) | {user_id})}
        result["_ok"] = deal_accepts(human, deal or {}, result)
        return result
    from .trade_pick_terms import compile_pick_rules, attach_compiled_rules
    a, b = legs[0]["from_team_id"], legs[0]["to_team_id"]
    sends = {(leg["from_team_id"], leg["to_team_id"]): leg["assets"] for leg in legs}
    sides = [{"team": a, "recipient": b, "assets": sends.get((a, b), [])},
             {"team": b, "recipient": a, "assets": sends.get((b, a), [])}]
    active, assets, terms = compile_pick_rules(canonical, deepcopy(rules), sides)
    result = tx.evaluate_trade_decision(active, a, b, assets[0], assets[1], seed=seed, date=date, context_ready=True)
    if terms:
        result = attach_compiled_rules(result, terms, rules, seed)
    partner_ok = all(e.get("accepted") for e in result.get("evaluations") or []
                     if e.get("perspective_team_id") != user_id)
    result["_ok"] = (result.get("legality") or {}).get("status") == "legal" and partner_ok
    return result


def team_verdict(canonical: dict[str, Any], proposal: Any, team_id: str, seed: int, config: dict[str, Any]):
    """One team's own verdict on a deal, as the whole-deal check reaches it when every team passes the preliminary
    screen: (accepted, evaluation) from ``transactions.evaluate_trade_team`` (legality is checked once for the whole
    deal, separately)."""
    tx = _tx()
    viable, evaluation = tx.evaluate_trade_team(canonical, proposal, team_id, seed, config, legality=LEGAL_STUB)
    return bool(viable and evaluation.accepted), evaluation


# ------------------------------------------------------------------------------------------------ picks


def condition_key(canonical: dict[str, Any], pick: dict[str, Any] | None, sources: str = "same") -> tuple | None:
    """Which picks can stand in for this one: (round, original team, its conditions). None when the pick is tied to
    other obligations (a swap, a nested or ranked entitlement, collateral) and must stay as it is. ``sources='any'``
    lets an unconditioned pick of another team stand in too (shown as such)."""
    tx = _tx()
    if not pick or pick.get("status") in {"used_draft_pick", "expired_draft_pick", "forfeited"}:
        return None
    if (pick.get("_obligation_locked") or pick.get("_nested_entitlement") or pick.get("_ranked_entitlement")
            or pick.get("_tied_pick") or pick.get("_obligations")):
        return None
    protection = tx.normalize_pick_protection_text(pick)
    if protection in {"unprotected", "unprotected; no additional conditions"}:
        protection = ""
    source = pick.get("original_team_id") if sources == "same" or protection else "*"
    return (int(pick.get("round") or 0), source, protection)


def _phase_counts(canonical: dict[str, Any], user_id: str) -> Counter:
    """How many computer teams are in each phase (a pick's price depends only on the buyer's phase)."""
    humans = set(canonical.get("_human_team_ids") or []) | {user_id}
    return Counter(_phase(canonical, t["id"]) for t in canonical.get("teams") or [] if t["id"] not in humans)


def league_pick_value(canonical: dict[str, Any], pick_id: str, user_id: str, phases: Counter | None = None) -> float:
    """A pick's league value: the average of every computer team's own price for it (``pick_asset_value`` at that
    team's phase), the number cost is ranked and shown by. Washington, the user's team, has no front office of its own:
    the GM is the user, so its own evaluation is not the yardstick."""
    tx = _tx()
    pick = tx.pick_by_id(canonical, pick_id)
    phases = phases if phases is not None else _phase_counts(canonical, user_id)
    total = sum(phases.values())
    if not pick or not total:
        return 0.0
    return sum(count * float(tx.pick_asset_value(pick, phase)) for phase, count in phases.items()) / total


def user_pick_value(canonical: dict[str, Any], pick_ids, user_id: str, phases: Counter | None = None) -> float:
    """The league value of these picks together (see ``league_pick_value``)."""
    phases = phases if phases is not None else _phase_counts(canonical, user_id)
    return sum(league_pick_value(canonical, p, user_id, phases) for p in pick_ids)


def _phase(canonical: dict[str, Any], team_id: str) -> str:
    state = next((s for s in canonical.get("team_strategic_states") or [] if s.get("team_id") == team_id), {})
    return str(state.get("phase") or "neutral")


def exposure(canonical: dict[str, Any], pick_id: str) -> dict[str, Any]:
    """What a pick could become: its likely slot and range (overall pick numbers, the middle 80%), and the chance of a
    top-10 or top-4 pick for a first. ``projected`` is False when the year is too far out to say."""
    tx = _tx()
    pick = tx.pick_by_id(canonical, pick_id) or {}
    round_no = int(pick.get("round") or 2)
    offset = 30 if round_no == 2 else 0
    out = {"pick_id": pick_id, "label": tx.pick_label(canonical, pick) if pick else pick_id,
           "season": str(pick.get("season") or ""), "round": round_no,
           "original_team_id": pick.get("original_team_id")}
    if pick.get("overall_pick"):
        slot = int(pick["overall_pick"])
        return {**out, "projected": True, "known": True, "expected_pick": slot, "range": [slot, slot]}
    odds = None
    try:
        odds = tx.pick_position_odds(pick)
    except Exception:  # noqa: BLE001 - presentation only: an older pick without odds is shown without a range
        odds = None
    if odds and sum(odds) > 0:
        total = float(sum(odds))
        probs = [p / total for p in odds]
        expected = sum((i + 1) * p for i, p in enumerate(probs))
        cumulative, low, high = 0.0, None, None
        for i, p in enumerate(probs):
            cumulative += p
            if low is None and cumulative >= 0.10:
                low = i + 1
            if high is None and cumulative >= 0.90:
                high = i + 1
        row = {**out, "projected": True, "known": False, "expected_pick": round(expected + offset, 1),
               "range": [int(low or 1) + offset, int(high or 30) + offset]}
        if round_no == 1:
            row["chance_top_10"] = round(sum(probs[:10]), 3)
            row["chance_top_4"] = round(sum(probs[:4]), 3)
        return row
    slot = pick.get("projected_pick_slot")
    if slot:
        return {**out, "projected": False, "known": False, "expected_pick": round(float(slot) + (
            offset if float(slot) <= 30 else 0), 1), "range": None}
    return {**out, "projected": False, "known": False, "expected_pick": None, "range": None}


# ------------------------------------------------------------------------------------------------ search


class _Budget:
    def __init__(self) -> None:
        self.team_checks = 0
        self.full_checks = 0
        self.nodes = 0
        self.notes: list[str] = []

    def note(self, text: str) -> None:
        if text not in self.notes:
            self.notes.append(text)


def _slots(canonical, legs, rules, user_id, sources):
    """The user's outgoing picks that can change ({recipient, pick_id, key}) and the ones that stay, with why."""
    tx = _tx()
    ruled = set()
    for rule in rules:
        ruled.add(str(rule.get("pick_id") or ""))
        ruled.update(str(x) for x in rule.get("fallback_pick_ids") or [])
        if rule.get("other_pick_id"):
            ruled.add(str(rule["other_pick_id"]))
    owned = {p["id"] for p in tx.tradeable_picks_for_team(canonical, user_id)}
    slots, fixed = [], []
    for leg in legs:
        if leg["from_team_id"] != user_id:
            continue
        for asset in leg["assets"]:
            if asset["kind"] == "pick_swap":
                fixed.append({"id": asset["id"], "why": "a swap right stays as it is"})
                continue
            if asset["kind"] != "pick":
                continue
            pick = tx.pick_by_id(canonical, asset["id"])
            if asset["id"] in ruled:
                fixed.append({"id": asset["id"], "why": "it carries a condition you set (see the terms search)"})
                continue
            if asset["id"] not in owned:
                fixed.append({"id": asset["id"], "why": "you can't trade it now"})
                continue
            key = condition_key(canonical, pick, sources)
            if key is None:
                fixed.append({"id": asset["id"], "why": "it is tied to another obligation (a swap or collateral)"})
                continue
            slots.append({"recipient": leg["to_team_id"], "pick_id": asset["id"], "key": key})
    return slots, fixed, ruled


def _pools(canonical, user_id, classes, blocked, sources):
    """round -> the user's picks that can fill that round's places: the deal's own picks of the round (any source,
    so they can move between recipients) and every other year of the same source and conditions (``sources='any'``:
    also any unconditioned pick of the round)."""
    tx = _tx()
    rounds = {key[0] for key in classes}
    pools: dict[int, list[str]] = {r: [] for r in rounds}
    for pick in tx.tradeable_picks_for_team(canonical, user_id):
        if pick["id"] in blocked:
            continue
        key = condition_key(canonical, pick, sources)
        if key in classes or (sources == "any" and key is not None and key[0] in rounds and not key[2]):
            pools[key[0]].append(pick["id"])
    for key in pools:
        pools[key].sort(key=lambda pid: (str((tx.pick_by_id(canonical, pid) or {}).get("season") or ""), pid))
    return pools


def _part_options(part_slots, pools, budget, team_abbrev):
    """Every pick set the recipient could get in place of its movable picks: the same count of each kind."""
    counts = Counter(s["key"][0] for s in part_slots)
    per_key = [list(itertools.combinations(pools[key], n)) for key, n in sorted(counts.items())]
    total = 1
    for choices in per_key:
        total *= max(1, len(choices))
    options = [tuple(sorted(itertools.chain.from_iterable(combo))) for combo in itertools.product(*per_key)]
    return options, total


def _assignment_legs(base_legs, user_id, parts: dict[str, tuple[str, ...]]):
    """The deal's legs with each recipient's movable picks set to ``parts`` (appended to its first leg from you)."""
    legs = deepcopy(base_legs)
    placed = set()
    for leg in legs:
        if leg["from_team_id"] == user_id and leg["to_team_id"] in parts and leg["to_team_id"] not in placed:
            placed.add(leg["to_team_id"])
            leg["assets"] = leg["assets"] + [{"kind": "pick", "id": p} for p in parts[leg["to_team_id"]]]
    for tid, picks in parts.items():
        if tid not in placed and picks:
            legs.append({"from_team_id": user_id, "to_team_id": tid, "assets": [{"kind": "pick", "id": p} for p in picks]})
    return [leg for leg in legs if leg["assets"]]


def _stepien_ok(canonical, legs) -> bool:
    tx = _tx()
    return not tx.stepien_guardrail_issues(canonical, SimpleNamespace(transfers=legs))


def _refusals(result, user_id, names) -> list[dict[str, Any]]:
    out = []
    for e in result.get("evaluations") or []:
        if e.get("perspective_team_id") == user_id or e.get("accepted"):
            continue
        out.append({"team_id": e.get("perspective_team_id"), "team": names.get(e.get("perspective_team_id")),
                    "net": round(float(e.get("net_value") or 0.0), 2),
                    "needs": round(float(e.get("acceptance_threshold") or 0.0), 2),
                    "reasons": list(e.get("decision_reasons") or [])[:3]})
    issues = (result.get("legality") or {}).get("issues") or []
    if issues:
        out.append({"team_id": None, "team": None, "reasons": list(issues)})
    return out


def _team_rows(result, user_id, names):
    return [{"team_id": e.get("perspective_team_id"), "team": names.get(e.get("perspective_team_id")),
             "accepted": bool(e.get("accepted")) if e.get("perspective_team_id") != user_id else None,
             "net": round(float(e.get("net_value") or 0.0), 2),
             "needs": round(float(e.get("acceptance_threshold") or 0.0), 2)}
            for e in result.get("evaluations") or []]


def _changes(canonical, original_parts, new_parts, names) -> list[dict[str, Any]]:
    """Each changed pick, paired with the one it replaces in the same recipient's part (same kind, by year)."""
    tx = _tx()
    out = []
    for tid in sorted(new_parts):
        old, new = set(original_parts.get(tid, ())), set(new_parts[tid])
        gone = sorted(old - new, key=lambda p: str((tx.pick_by_id(canonical, p) or {}).get("season") or ""))
        came = sorted(new - old, key=lambda p: str((tx.pick_by_id(canonical, p) or {}).get("season") or ""))
        by_key: dict[Any, list[str]] = {}
        for pid in came:
            by_key.setdefault(int((tx.pick_by_id(canonical, pid) or {}).get("round") or 0), []).append(pid)
        for pid in gone:
            key = int((tx.pick_by_id(canonical, pid) or {}).get("round") or 0)
            match = (by_key.get(key) or [None])
            replacement = match.pop(0) if match and match[0] else None
            out.append({"team_id": tid, "team": names.get(tid), "out": pid,
                        "out_label": tx.pick_label(canonical, tx.pick_by_id(canonical, pid) or {}),
                        "in": replacement,
                        "in_label": tx.pick_label(canonical, tx.pick_by_id(canonical, replacement) or {}) if replacement else None})
    return out


def _proposal_text(change_rows, names) -> str:
    parts = []
    for row in change_rows:
        if row["in"]:
            parts.append(f"{row['team']} gets {_short(row['in_label'])} instead of {_short(row['out_label'])}")
    return "; ".join(parts) + "." if parts else ""


def _label(canonical: dict[str, Any], asset_id: str) -> str:
    tx = _tx()
    pick = tx.pick_by_id(canonical, asset_id)
    if pick:
        return tx.pick_label(canonical, pick)
    swap = tx.pick_swap_by_id(canonical, asset_id)
    return str((swap or {}).get("label") or asset_id)


def _short(label: str | None) -> str:
    return str(label or "").split("\n")[0].split(";")[0].strip()


def joint_allocations(options: dict[str, list[tuple[float, int, tuple[str, ...]]]], exact: Callable[[dict], float],
                      feasible: Callable[[dict], bool], *, keep: int = KEEP_BEST, max_nodes: int = MAX_NODES):
    """The ``keep`` best ways to give every recipient one of its accepted pick sets with no pick used twice: lowest
    ``exact`` cost, then fewest changes. ``options``: recipient -> [(floor cost, changes, picks)], where the floor
    never exceeds the pick set's share of the exact cost (see the module notes); ``feasible`` rejects an allocation
    the joint rules forbid (the Stepien rule). Returns ([(cost, changes, parts)], steps walked, finished)."""
    order = sorted(options, key=lambda t: (len(options[t]), t))
    rows = {t: sorted(options[t]) for t in order}
    if any(not rows[t] for t in order):
        return [], 0, True
    suffix = [0.0] * (len(order) + 1)
    for i in range(len(order) - 1, -1, -1):
        suffix[i] = suffix[i + 1] + rows[order[i]][0][0]
    kept: list[tuple[float, int, str, dict[str, tuple[str, ...]]]] = []   # heap: the worst kept on top
    state = {"nodes": 0, "stop": False}

    def worst():
        return (-kept[0][0], -kept[0][1]) if len(kept) >= keep else (float("inf"), 0)

    def walk(i, used, floor, edits, chosen):
        if state["stop"]:
            return
        state["nodes"] += 1
        if state["nodes"] > max_nodes:
            state["stop"] = True
            return
        if floor + suffix[i] > worst()[0] + EPS:
            return
        if i == len(order):
            parts = dict(chosen)
            if not feasible(parts):
                return
            cost = exact(parts)
            signature = "|".join(f"{t}:{','.join(parts[t])}" for t in sorted(parts))
            row = (-cost, -edits, signature, parts)
            if len(kept) < keep:
                heapq.heappush(kept, row)
            elif (cost, edits) < worst():
                heapq.heapreplace(kept, row)
            return
        tid = order[i]
        for cost, n_edits, option in rows[tid]:
            if used & set(option):
                continue
            if floor + cost + suffix[i + 1] > worst()[0] + EPS:
                break  # sorted by floor cost: the rest are dearer
            chosen.append((tid, option))
            walk(i + 1, used | set(option), floor + cost, edits + n_edits, chosen)
            chosen.pop()

    walk(0, frozenset(), 0.0, 0, [])
    ranked = sorted(((-c, -e, sig, parts) for c, e, sig, parts in kept), key=lambda r: (round(r[0], 6), r[1], r[2]))
    return [(c, e, parts) for c, e, _sig, parts in ranked], state["nodes"], not state["stop"]


def find_pick_years(canonical: dict[str, Any], deal: dict[str, Any], user_id: str, *, seed: int = 1,
                    date: str | None = None, sources: str = "same", results: int = RESULTS,
                    max_team_checks: int = MAX_TEAM_CHECKS, max_options: int = MAX_OPTIONS_PER_TEAM,
                    max_nodes: int = MAX_NODES, verdict: Callable | None = None) -> dict[str, Any]:
    """Re-pick which of the user's picks go to which team in ``deal`` (years first; see the module notes).

    ``deal``: an evaluated candidate or a bare {"proposal": ...} (two-team from/to assets or multi-team transfers),
    with the user's conditions in ``ui_pick_rules``/``pick_rules``. ``sources``: 'same' (default: same original team
    and conditions) or 'any' (any unconditioned pick of the same round). ``verdict``: tests only (a stand-in for
    ``team_verdict`` taking (legs, team_id))."""
    started = time.perf_counter()
    tx = _tx()
    canonical = tx.with_transaction_context(canonical)
    canonical = {**canonical, "_human_team_ids": sorted(set(canonical.get("_human_team_ids") or []) | {user_id})}
    date = date or (deal.get("proposal") or {}).get("date") or (canonical.get("meta") or {}).get("current_date")
    config = tx.default_transaction_model_config()
    names = {t["id"]: t.get("abbrev") for t in canonical.get("teams") or []}
    multi = is_multi(deal)
    rules = deal_rules(deal)
    legs = deal_legs(deal)
    grants = _swap_grants(deal)
    legs = [{**leg, "assets": [{"kind": "pick", "id": grants[a["id"]]} if a["kind"] == "pick_swap" and a["id"] in grants
                               else a for a in leg["assets"]]} for leg in legs]
    budget = _Budget()

    def finish(payload: dict[str, Any]) -> dict[str, Any]:
        payload["search"] = {"team_checks": budget.team_checks, "full_checks": budget.full_checks,
                             "walk_steps": budget.nodes, "limited": bool(budget.notes), "notes": budget.notes,
                             "seconds": round(time.perf_counter() - started, 3)}
        return payload

    try:
        original = full_check(canonical, _spec_legs(legs), rules, multi=multi, user_id=user_id, seed=seed, date=date,
                              deal=deal)
    except (ValueError, KeyError, TypeError) as exc:
        return finish({"status": "stale", "text": moved_text(canonical, legs), "issues": [str(exc)]})
    budget.full_checks += 1
    issues = (original.get("legality") or {}).get("issues") or []
    if any(any(m in issue for m in STALE_MARKERS) for issue in issues):
        return finish({"status": "stale", "text": moved_text(canonical, legs), "issues": issues})
    slots, fixed, ruled = _slots(canonical, legs, rules, user_id, sources)
    recipients = sorted({s["recipient"] for s in slots})
    original_parts = {tid: tuple(sorted(s["pick_id"] for s in slots if s["recipient"] == tid)) for tid in recipients}
    movable = {s["pick_id"] for s in slots}
    kept_picks = [a["id"] for leg in legs if leg["from_team_id"] == user_id for a in leg["assets"]
                  if a["kind"] == "pick" and a["id"] not in movable]
    phases = _phase_counts(canonical, user_id)
    base_cost = user_pick_value(canonical, [s["pick_id"] for s in slots] + kept_picks, user_id, phases)
    head = {"original": {"accepted": bool(original.get("_ok")), "cost": round(base_cost, 2),
                         "refusals": _refusals(original, user_id, names), "teams": _team_rows(original, user_id, names)},
            "fixed": [{**f, "label": _label(canonical, f["id"])} for f in fixed]}
    if not slots:
        return finish({**head, "status": "nothing_to_change",
                       "text": "None of your picks in this deal can change without changing its terms."})
    # Teams that receive none of the picks that can change: their verdict can't move.
    refusing = {r["team_id"] for r in head["original"]["refusals"] if r["team_id"]}
    stuck = sorted(refusing - set(recipients))
    if stuck:
        return finish({**head, "status": "blocked",
                       "text": " ".join(f"{names.get(t)} turns it down for reasons pick years can't change."
                                        for t in stuck)})
    if issues and not all("Stepien" in issue for issue in issues):
        return finish({**head, "status": "blocked", "text": "The deal breaks a rule that pick years can't fix.",
                       "issues": issues})

    keys = sorted({s["key"] for s in slots})
    rounds = sorted({k[0] for k in keys})
    in_deal = {a["id"] for leg in legs for a in leg["assets"] if a["kind"] in {"pick", "pick_swap"}}
    pools = _pools(canonical, user_id, keys, (in_deal - movable) | ruled, sources)
    base_legs = [{**leg, "assets": [a for a in leg["assets"] if not (leg["from_team_id"] == user_id
                                                                      and a["kind"] == "pick" and a["id"] in movable)]}
                 for leg in legs]

    # The rules' own canonical (a protected first or a new swap priced in), shared by every per-team check.
    from .trade_pick_terms import compile_pick_rules
    sides = [{"team": leg["from_team_id"], "recipient": leg["to_team_id"], "assets": leg["assets"]}
             for leg in _spec_legs(base_legs)]
    try:
        priced, compiled, _terms = compile_pick_rules(canonical, deepcopy(rules), sides)
    except ValueError as exc:
        return finish({**head, "status": "blocked", "text": str(exc)})
    team_ids = tx.trade_team_ids(SimpleNamespace(transfers=legs))
    normalized: dict[tuple[str, str], dict[str, Any]] = {}

    def norm(team_id, spec):
        key = (team_id, f"{spec['kind']}:{spec.get('value')}")
        if key not in normalized:
            normalized[key] = tx.normalize_assets(priced, tx.team_by_id(priced, team_id), [spec])[0]
        return dict(normalized[key])

    probe_fixed = [{"from_team_id": s["team"], "to_team_id": s["recipient"],
                    "assets": [norm(s["team"], spec) for spec in specs]} for s, specs in zip(sides, compiled)]

    def check(team_id: str, picks: tuple[str, ...]) -> bool:
        budget.team_checks += 1
        probe = _assignment_legs(probe_fixed, user_id, {team_id: ()})
        probe = [dict(leg) for leg in probe]
        extra = [norm(user_id, {"kind": "pick", "value": p}) for p in picks]
        for leg in probe:
            if leg["from_team_id"] == user_id and leg["to_team_id"] == team_id:
                leg["assets"] = leg["assets"] + extra
                break
        else:
            probe.append({"from_team_id": user_id, "to_team_id": team_id, "assets": extra})
        if verdict is not None:
            return bool(verdict(probe, team_id))
        proposal = SimpleNamespace(id="pick_years_probe", date=date, team_ids=team_ids, transfers=probe,
                                   format="multi_team_v1")
        ok, _evaluation = team_verdict(priced, proposal, team_id, seed, config)
        return ok

    # Per recipient: every pick set it could get, the ones it accepts, cheapest first (league value).
    user_values = {}
    for round_no in rounds:
        for pid in pools[round_no]:
            user_values[pid] = league_pick_value(canonical, pid, user_id, phases)

    def floor_cost(picks):  # league values add pick by pick: this is the set's exact share of the cost
        return sum(user_values[pid] for pid in picks)

    accepted_options: dict[str, list[tuple[float, int, tuple[str, ...]]]] = {}
    closest: dict[str, Any] = {}
    for tid in recipients:
        part_slots = [s for s in slots if s["recipient"] == tid]
        options, total = _part_options(part_slots, pools, budget, names.get(tid))
        options.sort(key=lambda o: (floor_cost(o), len(set(o) - set(original_parts[tid])), o))
        if total > max_options:
            budget.note(f"{names.get(tid)}: {total} pick sets; the {max_options} cheapest for you were checked.")
            # Keep the original set in the checked list, so a deal that already works is never lost.
            head_options = options[:max_options]
            if original_parts[tid] not in head_options:
                head_options.append(original_parts[tid])
            options = head_options
        rows = []
        for option in options:
            if budget.team_checks >= max_team_checks:
                budget.note("The per-team check budget ran out before every pick set was checked.")
                break
            if check(tid, option):
                rows.append((floor_cost(option), len(set(option) - set(original_parts[tid])), option))
        rows.sort()
        accepted_options[tid] = rows
        if not rows:
            closest[tid] = names.get(tid)
    if closest:
        return finish({**head, "status": "none",
                       "text": " ".join(f"{name} turns down every set of these picks you could send."
                                        for name in closest.values()),
                       "refusing": sorted(closest)})

    # Joint walk: disjoint sets for every recipient, cheapest for the user, then fewest changes.
    def exact(parts):
        return user_pick_value(canonical, [p for ps in parts.values() for p in ps] + kept_picks, user_id, phases)

    def feasible(parts):
        return _stepien_ok(canonical, _assignment_legs(base_legs, user_id, parts))

    ranked, walked, complete = joint_allocations(accepted_options, exact, feasible, keep=KEEP_BEST, max_nodes=max_nodes)
    budget.nodes += walked
    if not complete:
        budget.note("The joint walk over every allocation hit its step limit.")
    proposals, seen_sets = [], set()
    for cost, edits, parts in ranked:
        if len(proposals) >= results:
            break
        if edits == 0:
            continue  # the deal on the table itself
        pick_set = frozenset(p for ps in parts.values() for p in ps)
        if pick_set in seen_sets:
            continue  # the same picks dealt out another way: the first (fewest changes) stands for them
        if budget.full_checks >= MAX_FULL_CHECKS + 1:
            budget.note("The whole-deal check budget ran out.")
            break
        legs_now = _assignment_legs(base_legs, user_id, parts)
        result = full_check(canonical, _spec_legs(legs_now), rules, multi=multi, user_id=user_id, seed=seed,
                            date=date, deal=deal)
        budget.full_checks += 1
        if not result.get("_ok"):
            budget.note("An allocation every team accepted on its own failed the whole-deal check.")
            continue
        seen_sets.add(pick_set)
        changes = _changes(canonical, original_parts, parts, names)
        changed_in = [c["in"] for c in changes if c.get("in")]
        proposals.append({
            "cost": round(cost, 2), "cost_change": round(cost - base_cost, 2), "edits": edits,
            "changes": changes, "summary": _proposal_text(changes, names),
            "parts": {tid: list(ps) for tid, ps in parts.items()},
            "exposure": [exposure(canonical, pid) for pid in changed_in],
            "teams": _team_rows(result, user_id, names),
            "legs": _spec_legs(legs_now), "pick_rules": deepcopy(rules),
            "candidate": {k: v for k, v in result.items() if k != "_ok"},
        })
    status = "found" if proposals else "none"
    payload = {**head, "status": status, "proposals": proposals}
    if not proposals:
        payload["text"] = ("Your deal already works; no cheaper set of these picks does." if original.get("_ok")
                           else "No set of these picks gets every team to yes.")
    elif original.get("_ok"):
        payload["text"] = "Your deal already works; this set costs you less."
    return finish(payload)


# ------------------------------------------------------------------------------------------------ brute force


def brute_force_pick_years(canonical: dict[str, Any], deal: dict[str, Any], user_id: str, *, seed: int = 1,
                           date: str | None = None, sources: str = "same", limit: int = 5000) -> list[dict[str, Any]]:
    """Every allocation of the user's equivalent picks, each checked with the whole-deal check: (cost, edits, parts)
    for the ones every team accepts, cheapest first. For tests: no pruning, no decomposition."""
    tx = _tx()
    canonical = tx.with_transaction_context(canonical)
    canonical = {**canonical, "_human_team_ids": sorted(set(canonical.get("_human_team_ids") or []) | {user_id})}
    date = date or (deal.get("proposal") or {}).get("date") or (canonical.get("meta") or {}).get("current_date")
    multi, rules = is_multi(deal), deal_rules(deal)
    grants = _swap_grants(deal)
    legs = [{**leg, "assets": [{"kind": "pick", "id": grants[a["id"]]} if a["kind"] == "pick_swap" and a["id"] in grants
                               else a for a in leg["assets"]]} for leg in deal_legs(deal)]
    slots, _fixed, ruled = _slots(canonical, legs, rules, user_id, sources)
    movable = {s["pick_id"] for s in slots}
    in_deal = {a["id"] for leg in legs for a in leg["assets"] if a["kind"] in {"pick", "pick_swap"}}
    pools = _pools(canonical, user_id, sorted({s["key"] for s in slots}), (in_deal - movable) | ruled, sources)
    base_legs = [{**leg, "assets": [a for a in leg["assets"] if not (leg["from_team_id"] == user_id
                                                                      and a["kind"] == "pick" and a["id"] in movable)]}
                 for leg in legs]
    recipients = sorted({s["recipient"] for s in slots})
    original = {tid: tuple(sorted(s["pick_id"] for s in slots if s["recipient"] == tid)) for tid in recipients}
    kept_picks = [a["id"] for leg in legs if leg["from_team_id"] == user_id for a in leg["assets"]
                  if a["kind"] == "pick" and a["id"] not in movable]
    per_part = {tid: _part_options([s for s in slots if s["recipient"] == tid], pools, None, tid)[0] for tid in recipients}
    rows, count = [], 0
    for combo in itertools.product(*(per_part[t] for t in recipients)):
        flat = [p for option in combo for p in option]
        if len(flat) != len(set(flat)):
            continue
        count += 1
        if count > limit:
            raise RuntimeError("brute force space too large for a test")
        parts = dict(zip(recipients, combo))
        legs_now = _assignment_legs(base_legs, user_id, parts)
        result = full_check(canonical, _spec_legs(legs_now), rules, multi=multi, user_id=user_id, seed=seed,
                            date=date, deal=deal)
        if result.get("_ok"):
            edits = sum(len(set(parts[t]) - set(original[t])) for t in recipients)
            rows.append({"cost": round(user_pick_value(canonical, flat + kept_picks, user_id), 6), "edits": edits, "parts": parts})
    rows.sort(key=lambda r: (r["cost"], r["edits"], sorted(r["parts"].items())))
    return rows


# ------------------------------------------------------------------------------------------------ terms


def _rule_variants(canonical: dict[str, Any], rule: dict[str, Any], user_id: str, receiver: str | None,
                   taken: set[str]) -> list[tuple[str, dict[str, Any], str | None]]:
    """Other versions of one condition the user wrote, adding nothing: (what changed, the new rule, the pick that
    replaces the rule's pick in the deal or None). A protected range moves (same fallback pick; ranges the league no
    longer allows are skipped). A new swap moves to another season with the same two teams' picks of the same round,
    both unconditioned and owned today."""
    tx = _tx()
    from .pick_rules import new_protection_issue
    from .trade_pick_terms import pick_rule_lock_reason
    out = []
    pick = tx.pick_by_id(canonical, rule.get("pick_id")) or {}
    round_no = int(pick.get("round") or 1)
    if rule.get("type") == "protected_pick":
        low, high = int(rule.get("from") or 1), int(rule.get("through") or 1)
        top = 30 if round_no == 1 else 60
        try:
            odds = tx.pick_position_odds(pick)
        except Exception:  # noqa: BLE001 - without odds every range is tried
            odds = None
        offset = 30 if round_no == 2 else 0
        total = float(sum(odds)) if odds else 0.0

        def chance(through):  # the chance the pick lands in low..through (the user keeps it)
            if not total:
                return float(through)
            return sum(odds[i] for i in range(len(odds)) if low <= i + 1 + offset <= through) / total

        last = None
        for through in range(low, top + 1):
            if through == high or new_protection_issue(low, through, round_no):
                continue
            # Ranges that change the odds by under two points read the same to every team: keep one of each.
            here = chance(through)
            if last is not None and abs(here - last) < PROTECTION_STEP and abs(here - chance(high)) >= PROTECTION_STEP:
                continue
            last = here
            out.append((f"protected {low}-{through} (was {low}-{high})", {**rule, "through": through}, None))
    elif rule.get("type") == "pick_swap" and receiver:
        other = tx.pick_by_id(canonical, rule.get("other_pick_id")) or {}
        mine = [p for p in tx.tradeable_picks_for_team(canonical, user_id)
                if p.get("original_team_id") == pick.get("original_team_id") and int(p.get("round") or 0) == round_no
                and p["id"] not in taken and not pick_rule_lock_reason(p) and p["id"] != pick.get("id")]
        theirs = {str(p.get("season")): p for p in tx.tradeable_picks_for_team(canonical, receiver)
                  if p.get("original_team_id") == other.get("original_team_id") and int(p.get("round") or 0) == round_no
                  and p["id"] not in taken and not pick_rule_lock_reason(p)}
        for candidate in mine:
            match = theirs.get(str(candidate.get("season")))
            if match:
                out.append((f"swap moved to {candidate.get('season')} (was {pick.get('season')})",
                            {**rule, "pick_id": candidate["id"], "other_pick_id": match["id"]}, candidate["id"]))
    return out


def _user_outgoing_value(result: dict[str, Any], user_id: str) -> float:
    evaluation = next((e for e in result.get("evaluations") or [] if e.get("perspective_team_id") == user_id), {})
    return float(evaluation.get("outgoing_value") or 0.0)


def protection_exposure(canonical: dict[str, Any], rule: dict[str, Any]) -> dict[str, Any]:
    """For a protected pick: the chance it lands in the protected range (the user keeps it and the fallback goes
    instead), from the same odds the pick's price uses."""
    tx = _tx()
    pick = tx.pick_by_id(canonical, rule.get("pick_id")) or {}
    row = exposure(canonical, rule.get("pick_id"))
    try:
        odds = tx.pick_position_odds(pick)
    except Exception:  # noqa: BLE001 - presentation only
        odds = None
    if odds and sum(odds) > 0 and rule.get("type") == "protected_pick":
        low, high = int(rule.get("from") or 1), int(rule.get("through") or 1)
        offset = 30 if int(pick.get("round") or 1) == 2 else 0
        total = float(sum(odds))
        row["chance_protected"] = round(sum(odds[i] for i in range(len(odds)) if low <= i + 1 + offset <= high) / total, 3)
    return row


def find_pick_terms(canonical: dict[str, Any], deal: dict[str, Any], user_id: str, *, seed: int = 1,
                    date: str | None = None, results: int = RESULTS, max_checks: int = 40) -> dict[str, Any]:
    """Adjust the conditions the user wrote into ``deal`` (protected ranges, new swaps), one condition at a time, then
    pairs while the budget lasts: the cheapest change every team accepts (the user's own value of what it sends),
    then the smallest change. Nothing is added; a swap stays a swap."""
    started = time.perf_counter()
    tx = _tx()
    canonical = tx.with_transaction_context(canonical)
    canonical = {**canonical, "_human_team_ids": sorted(set(canonical.get("_human_team_ids") or []) | {user_id})}
    date = date or (deal.get("proposal") or {}).get("date") or (canonical.get("meta") or {}).get("current_date")
    names = {t["id"]: t.get("abbrev") for t in canonical.get("teams") or []}
    multi, rules = is_multi(deal), deal_rules(deal)
    grants = _swap_grants(deal)
    legs = [{**leg, "assets": [{"kind": "pick", "id": grants[a["id"]]} if a["kind"] == "pick_swap" and a["id"] in grants
                               else a for a in leg["assets"]]} for leg in deal_legs(deal)]
    sent = {a["id"]: leg["to_team_id"] for leg in legs if leg["from_team_id"] == user_id for a in leg["assets"]
            if a["kind"] == "pick"}
    mine = [i for i, rule in enumerate(rules) if rule.get("pick_id") in sent]
    checks = {"full": 0, "notes": []}

    def finish(payload):
        payload["search"] = {"full_checks": checks["full"], "limited": bool(checks["notes"]), "notes": checks["notes"],
                             "seconds": round(time.perf_counter() - started, 3)}
        return payload

    if not mine:
        return finish({"status": "nothing_to_change", "text": "You haven't set any conditions on your picks here."})
    original = full_check(canonical, _spec_legs(legs), rules, multi=multi, user_id=user_id, seed=seed, date=date,
                          deal=deal)
    checks["full"] += 1
    base_cost = _user_outgoing_value(original, user_id)
    taken = {a["id"] for leg in legs for a in leg["assets"]} | {
        str(x) for r in rules for x in [r.get("pick_id"), r.get("other_pick_id"), *(r.get("fallback_pick_ids") or [])] if x}
    variants = {i: _rule_variants(canonical, rules[i], user_id, sent.get(rules[i]["pick_id"]), taken) for i in mine}
    trials = [((i, v),) for i in mine for v in variants[i]]
    if len(mine) > 1:
        trials += [((i, a), (j, b)) for x, i in enumerate(mine) for j in mine[x + 1:]
                   for a in variants[i] for b in variants[j]]
    found = []
    for trial in trials:
        if checks["full"] >= max_checks:
            checks["notes"].append(f"Checked {max_checks - 1} of {len(trials)} versions of your conditions.")
            break
        new_rules, new_legs = deepcopy(rules), deepcopy(legs)
        for index, (_text, rule, replacement) in trial:
            old_pick = new_rules[index]["pick_id"]
            new_rules[index] = rule
            if replacement:
                for leg in new_legs:
                    leg["assets"] = [{"kind": "pick", "id": replacement} if a["kind"] == "pick" and a["id"] == old_pick
                                     else a for a in leg["assets"]]
        try:
            result = full_check(canonical, _spec_legs(new_legs), new_rules, multi=multi, user_id=user_id, seed=seed,
                                date=date, deal=deal)
        except ValueError:
            continue
        checks["full"] += 1
        if result.get("_ok"):
            cost = _user_outgoing_value(result, user_id)
            found.append({"cost": round(cost, 2), "cost_change": round(cost - base_cost, 2), "edits": len(trial),
                          "changes": [text for _i, (text, _r, _p) in trial], "pick_rules": new_rules,
                          "legs": _spec_legs(new_legs),
                          "exposure": [protection_exposure(canonical, rule) for _i, (_t, rule, _p) in trial],
                          "teams": _team_rows(result, user_id, names),
                          "candidate": {k: v for k, v in result.items() if k != "_ok"}})
    if original.get("_ok"):  # the deal works already: only versions that cost the user less are worth showing
        found = [r for r in found if r["cost_change"] < -0.05]
    found.sort(key=lambda r: (r["cost"], r["edits"], r["changes"]))
    payload = {"original": {"accepted": bool(original.get("_ok")), "cost": round(base_cost, 2),
                            "refusals": _refusals(original, user_id, names)},
               "status": "found" if found else "none", "proposals": found[:results]}
    if not found:
        payload["text"] = "No version of your conditions gets every team to yes."
    return finish(payload)
