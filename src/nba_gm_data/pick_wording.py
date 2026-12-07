"""One line per team for a connected set of conditional picks ("best of ...", "worst of ...").

A year-and-round's conditional picks (swaps, chains of swaps, ranked pools) are read the way the game settles them:
the real settlement code (``save.resolve_pick_obligations_for_year``) runs on every finishing order of the picks
involved, and each team's result is written as the shortest "best of / worst of" expression that matches all of them.
A bracket is settled first: ``MIL: best of MIA, [worst of POR, MIL]``. Because the words are checked against the
settlement itself, they cannot drift from what the game does. When no expression fits, a plain rank sentence is used,
and when even that fails the caller keeps its older wording.

Protections are read with protections not applying (every pick finishes outside every protected range); the caller
adds a plain sentence for what a protection does.
"""

from __future__ import annotations

from collections import OrderedDict
from copy import deepcopy
from itertools import combinations, permutations
from typing import Any

from .pick_rules import ordinal, protection_bounds

MAX_PICKS = 6                 # 720 finishing orders; larger pools keep the older wording
_CACHE: "OrderedDict[str, Any]" = OrderedDict()
_CACHE_LIMIT = 128


# ------------------------------------------------------------------------------------------------ expressions
# An expression is ("leaf", index) or (op, (child, ...)) with op "best" or "worst"; children of one op are flattened.

def _combine(op: str, left: tuple, right: tuple) -> tuple:
    kids: list[tuple] = []
    for side in (left, right):
        kids.extend(side[1] if side[0] == op else (side,))
    return (op, tuple(kids))


def _cost(expr: tuple) -> int:
    return 1 if expr[0] == "leaf" else 1 + sum(_cost(kid) for kid in expr[1])


def _leaves(expr: tuple) -> frozenset[int]:
    return frozenset([expr[1]]) if expr[0] == "leaf" else frozenset(i for kid in expr[1] for i in _leaves(kid))


def _sort_key(expr: tuple) -> tuple:
    return (0, expr[1]) if expr[0] == "leaf" else (1, min(_leaves(expr)), expr[0])


def _render(expr: tuple, names: list[str], top: bool = True) -> str:
    if expr[0] == "leaf":
        return names[expr[1]]
    text = f"{expr[0]} of " + ", ".join(_render(kid, names, False) for kid in sorted(expr[1], key=_sort_key))
    return text if top else f"[{text}]"


def _rank(expr: tuple) -> tuple:
    return (_cost(expr), repr(expr))


def _build_tables(count: int):
    """Every best/worst combination of disjoint picks: [(leaves, {finishing order -> pick chosen}, expression)]."""
    orders = list(permutations(range(count)))        # orders[p][leaf] = that pick's finishing rank (0 = best)
    table: dict[frozenset[int], dict[tuple, tuple]] = {
        frozenset([leaf]): {tuple(leaf for _ in orders): ("leaf", leaf)} for leaf in range(count)}
    for size in range(2, count + 1):
        for subset in combinations(range(count), size):
            whole = frozenset(subset)
            found: dict[tuple, tuple] = {}
            for width in range(0, size - 1):
                for others in combinations(subset[1:], width):
                    left = frozenset((subset[0], *others))
                    for f_table, f_expr in table[left].items():
                        for g_table, g_expr in table[whole - left].items():
                            for op in ("best", "worst"):
                                chosen = tuple(f if (orders[p][f] < orders[p][g]) == (op == "best") else g
                                               for p, (f, g) in enumerate(zip(f_table, g_table)))
                                expr = _combine(op, f_expr, g_expr)
                                if chosen not in found or _rank(expr) < _rank(found[chosen]):
                                    found[chosen] = expr
            table[whole] = found
    flat = [(leaves, tab, expr) for leaves, tabs in table.items() for tab, expr in tabs.items()]
    flat.sort(key=lambda item: _rank(item[2]))
    return orders, flat


_TABLES: dict[int, Any] = {}


def _tables(count: int):
    if count not in _TABLES:
        _TABLES[count] = _build_tables(count)
    return _TABLES[count]


def _words_for(held: list[list[int]], count: int, names: list[str], orders, flat) -> str | None:
    """Words for one team. ``held[p]`` = the picks it ends with (best first) when the picks finish in order ``p``."""
    size = len(held[0])
    if size == 0 or any(len(row) != size for row in held):
        return None
    if size == 1:
        wanted = tuple(row[0] for row in held)
        for _, tab, expr in flat:
            if tab == wanted:
                return _render(expr, names)
        # Close but not exact: a later swap that cannot run in a few finishing orders (marked with *).
        near = max(flat, key=lambda item: (sum(a == b for a, b in zip(item[1], wanted)), -_cost(item[2])))
        if sum(a == b for a, b in zip(near[1], wanted)) >= 0.85 * len(wanted):
            return _render(near[2], names) + "*"
    places = {tuple(sorted(sum(1 for other in range(count) if orders[p][other] < orders[p][leaf]) for leaf in row))
              for p, row in enumerate(held)}
    if len(places) == 1:
        place = next(iter(places))
        everyone = ", ".join(names)
        if size == 1:
            word = "best" if place[0] == 0 else "worst" if place[0] == count - 1 else f"{ordinal(place[0] + 1)} best"
            return f"{word} of {everyone}"
        if place == tuple(range(size)):
            return f"the {size} best of {everyone}"
        if place == tuple(range(count - size, count)):
            return f"the {size} worst of {everyone}"
        return f"the {', '.join(ordinal(i + 1) for i in place[:-1])} and {ordinal(place[-1] + 1)} best of {everyone}"
    wanted_sets = [frozenset(row) for row in held]
    fits = [(tab, expr) for _, tab, expr in flat if all(tab[p] in wanted_sets[p] for p in range(len(wanted_sets)))]
    # Each piece is one of the team's picks; pieces may start from the same teams' picks but never end on the same pick.
    found = None

    def search(chosen: list, start: int) -> None:
        nonlocal found
        if found is not None:
            return
        if len(chosen) == size:
            if all(frozenset(tab[p] for tab, _ in chosen) == wanted_sets[p] for p in range(len(wanted_sets))):
                found = list(chosen)
            return
        for index in range(start, len(fits)):
            tab, expr = fits[index]
            if all(tab[p] != other[p] for other, _ in chosen for p in range(len(wanted_sets))):
                search(chosen + [(tab, expr)], index + 1)
                if found is not None:
                    return
    search([], 0)
    if found is None:
        return None
    pieces = sorted((expr for _, expr in found), key=_sort_key)
    return f"{'two' if size == 2 else size} picks: " + "; ".join(_render(expr, names) for expr in pieces)


# ------------------------------------------------------------------------------------------------ settlement runs
def _run(terms: list[dict[str, Any]], rows: list[dict[str, Any]], season: str) -> dict[str, str] | None:
    from .save import resolve_pick_obligations_for_year
    save = {"pick_obligations": deepcopy(terms), "draft_pick_overrides": {}, "locked_pick_assets": [],
            "state": {"current_date": "2000-01-01"}}
    order = {"draft_order": deepcopy(rows)}
    try:
        resolve_pick_obligations_for_year(save, order, season)
    except (ValueError, KeyError, TypeError):
        return None
    return {row["id"]: save["draft_pick_overrides"].get(row["id"]) or row["current_owner_team_id"]
            for row in order["draft_order"]}


def settlement_runs(terms: list[dict[str, Any]], owners: dict[str, str | None], ids: list[str], round_no: int,
                    season: str, *, slots: list[int] | None = None):
    """[(slot of each pick, {team: [pick indexes best first]})] for every finishing order, from the real settlement."""
    count = len(ids)
    ceiling = max([protection_bounds(t)[1] for t in terms if t.get("type") == "protected_pick"]
                  + [int(n) for t in terms for n in (t.get("subject_protected_top_n") or {}).values()] + [0])
    last = 30 if round_no == 1 else 60
    slots = slots or list(range(last - count + 1, last + 1))
    if slots[0] <= ceiling:
        return None
    runs = []
    for rank_of in permutations(range(count)):
        slot_of = [slots[rank_of[i]] for i in range(count)]
        rows = [{"id": pid, "overall_pick": slot_of[i], "current_owner_team_id": owners.get(pid)} for i, pid in enumerate(ids)]
        final = _run(terms, rows, season)
        if final is None:
            return None
        held: dict[str, list[int]] = {}
        for i in sorted(range(count), key=lambda leaf: slot_of[leaf]):
            held.setdefault(final[ids[i]], []).append(i)
        runs.append((rank_of, held))
    return runs


def team_words(terms: list[dict[str, Any]], owners: dict[str, str | None], ids: list[str], names: list[str],
               round_no: int, season: str) -> list[tuple[str, str]] | None:
    """[(team id, words)] in the order teams first appear in the pool; teams that only keep their own pick are left out."""
    count = len(ids)
    if count < 2 or count > MAX_PICKS or len(set(names)) != count:
        return None
    runs = settlement_runs(terms, owners, ids, round_no, season)
    if runs is None:
        return None
    orders, flat = _tables(count)
    assert [rank for rank, _ in runs] == orders
    result = []
    teams = {team for _, held in runs for team in held}
    first_held = {team: min([i for i in range(count) if owners.get(ids[i]) == team] or [count]) for team in teams}
    for team in sorted(teams, key=lambda t: (first_held[t], str(t))):
        held = [held_by.get(team, []) for _, held_by in runs]
        own = [i for i in range(count) if owners.get(ids[i]) == team]
        if all(row == sorted(own, key=lambda leaf, rank=rank: rank[leaf]) for row, (rank, _) in zip(held, runs)):
            continue
        words = _words_for(held, count, names, orders, flat)
        if words is None:
            return None
        result.append((team, words))
    return result


def remember(key: str, build):
    if key in _CACHE:
        _CACHE.move_to_end(key)
        return _CACHE[key]
    value = build()
    _CACHE[key] = value
    while len(_CACHE) > _CACHE_LIMIT:
        _CACHE.popitem(last=False)
    return value
