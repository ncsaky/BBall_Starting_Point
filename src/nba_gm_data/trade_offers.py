"""Private Builder checks, real offers, and GMs who remember (PASS6-NEGO; docs/agents/tasks/pass6-1215-nego.md).

Three parts, all on the user's path only (AI-vs-AI trading and AI offers to the user never call any of it):

1. **The private read** (``private_read``). A check in the Trade Builder writes nothing and no longer shows the other
   team's exact numbers (its net value, its price, the gap, its yes or no). It gets one of five plain bands from the
   assistant GM, from the same margin the team's real answer uses (its own check, plus the extra it wants for poor
   standing, the best rival bid for a player it is shopping, and what it remembers of your earlier offers), moved
   by one hidden offset per GM per READ_PERIOD_DAYS. The offset is at most READ_SPREAD points either way, less the
   better your assistant knows that office (real dealings, never private checks), so the read is never more than one
   band from the real answer and the band edges are never the team's own line.
2. **Real offers** (``make_offer``). "Make offer" sends the deal to that GM as a talk you started (kind "offer", one
   open talk per team, in the Offers inbox like every talk). He answers with his own unchanged check: a deal, his
   exact counter (trade_counters.user_counter), or no in words. Every offer counts against his patience for
   PATIENCE_DAYS; past his comfort it is pressing (standing, and a chance he ends the talks). Lowballs work as in
   talks you call. Accepting runs through the talks' accept path in app_actions.
3. **Memory** (``save["trade_market"]["offer_memory"]``). Each GM remembers the substantive offers you made him. An
   offer he would have taken (his yes, or his counter) that did not become a trade is an anchor: a materially worse
   offer about the same main piece while the memory is alive gets a believable reaction (he points to the earlier
   offer, puts it back on the table if it still works for him, and wants at least about that level for a while;
   standing dips). The memory fades over MEMORY_GONE_DAYS and is waived by changed circumstances (an injury to a
   player in either deal, a trade or signing by either team, deadline week, other bids for the piece). Never a ban.
"""
from __future__ import annotations

import zlib
from copy import deepcopy
from datetime import date
from typing import Any

from . import trade_value_scale as tvs

OFFER_SOURCE = "user_offer"

# ------------------------------------------------------------------------------------------------ the private read
BAND_EDGES = (("yes", 4.0), ("close", -4.0), ("more", -20.0))   # read value at or above the edge; below all: short
BAND_ORDER = ("no", "short", "more", "close", "yes")
READ_SPREAD = {"reputation": 3.5, "rough": 2.75, "sharp": 2.0}   # the hidden offset's reach, by how well he is known
READ_PERIOD_DAYS = 14
BAND_WORDS = {"yes": "Would likely accept", "close": "Close", "more": "They'd want more", "short": "Well short",
              "no": "Not interested"}
BAND_LINES = {"yes": "{abbrev} should take this.", "close": "Could go either way.",
              "more": "Not enough for {abbrev} yet.", "short": "Far from what {abbrev} would take."}
PRECISION_WORDS = {"reputation": "From its reputation", "rough": "From your first dealings",  # front_office words
                   "sharp": "From several dealings"}

# ------------------------------------------------------------------------------------------------ memory
MEMORY_KEEP = 12
MEMORY_FULL_DAYS, MEMORY_GONE_DAYS = 7, 30
MATERIAL = 5.0            # an offer this far below (x the deal's star scale) is materially worse: about half a second
MEMORY_GM = -2.0          # standing with him when you go backwards (x the memory's strength)
HISTORY_DAYS = 60         # remembered offers said in a new talk's thread
PATIENCE_DAYS = 14        # offers sent to one GM count against his patience this long
ROSTER_CHANGE_TYPES = {"trade", "waiver_claim"}


class OfferError(ValueError):
    pass


def _tx():
    from . import transactions
    return transactions


def _talks():
    from . import trade_talks
    return trade_talks


def _day(value: Any) -> str:
    return str(value or "")[:10]


def _days_between(a: str, b: str) -> int:
    try:
        return date.fromisoformat(_day(b)).toordinal() - date.fromisoformat(_day(a)).toordinal()
    except ValueError:
        return 0


def _human_ids(save: dict[str, Any], active: dict[str, Any] | None = None) -> set[str]:
    from .save import human_controlled_team_ids
    ids = set(human_controlled_team_ids(save))
    ids |= set((active or {}).get("_human_team_ids") or [])
    user = (save.get("meta") or {}).get("user_team_id")
    return ids | ({user} if user else set())


def _evaluation(candidate: dict[str, Any], team_id: str) -> dict[str, Any]:
    return next((e for e in candidate.get("evaluations") or [] if e.get("perspective_team_id") == team_id), {}) or {}


def partner_ids(candidate: dict[str, Any], human: set[str]) -> list[str]:
    return [t for t in _tx().trade_team_ids(candidate) if t not in human]


def _abbrev(active: dict[str, Any], team_id: str | None) -> str:
    return (_tx().team_by_id(active, team_id) or {}).get("abbrev") or str(team_id or "").removeprefix("team_").upper()


def rule_refusal(evaluation: dict[str, Any]) -> str | None:
    """A no that is not about value (a cornerstone or icon, a star's price, a core he keeps, his roster plan, draft
    spending): the reason his check gives, in its own words. None when the only reasons are his value line and the
    trade rules (the rules are said apart, as legality)."""
    rules = {str(i) for i in evaluation.get("legality_issues") or []}
    for reason in evaluation.get("decision_reasons") or []:
        text = str(reason or "").strip()
        if not text or text.lower().startswith("net value") or text in rules:
            continue
        return text.removeprefix("Core commitment: ").strip()
    return None


def _gm_person(save: dict[str, Any], team_id: str | None) -> str:
    from .general_managers import store
    records = store(save)
    return str(((records or {}).get("teams") or {}).get(team_id) or "")


def read_precision(save: dict[str, Any], team_id: str) -> str:
    """How well your assistant knows that office: the same steps as front_office.office_hints."""
    from .trade_market import dealings
    count = dealings(save, team_id)
    return "reputation" if count <= 0 else "rough" if count < 3 else "sharp"


def read_offset(save: dict[str, Any], team_id: str, user_id: str | None, today: str) -> float:
    """A fixed number in [-1, 1) for this GM, you and this READ_PERIOD_DAYS stretch (no game dice: every check in the
    stretch gives the same answer, so repeating checks teaches nothing new)."""
    try:
        period = date.fromisoformat(_day(today)).toordinal() // READ_PERIOD_DAYS
    except ValueError:
        period = 0
    key = f"read|{team_id}|{_gm_person(save, team_id)}|{user_id}|{period}"
    return (zlib.crc32(key.encode()) % 20000) / 10000.0 - 1.0


def band_for(value: float) -> str:
    return next((band for band, edge in BAND_EDGES if value >= edge), "short")


def _rival_floor(active: dict[str, Any], save: dict[str, Any], candidate: dict[str, Any], user_id: str,
                 today: str) -> tuple[float | None, dict[str, Any] | None]:
    """The best rival bid for a player the partner is shopping, read on a copy of the ledger (a private check writes
    no bid)."""
    from .trade_market import user_offer_competition
    ledger = save.get("trade_market") or {}
    shopping = ledger.get("shopping") or {}
    ids = {str(a.get("id")) for a in _all_assets(candidate) if a.get("kind") == "player"}
    shopped = {pid: shopping[pid] for pid in ids if pid in shopping}
    if not shopped:
        return None, None
    scratch = {**save, "trade_market": {**ledger, "shopping": deepcopy(shopped)}}
    try:
        competition = user_offer_competition(active, scratch, candidate, user_id, today)
    except Exception:  # noqa: BLE001 - a ledger the market code cannot read: no rival floor
        return None, None
    if not competition:
        return None, None
    seller = _evaluation(candidate, competition.get("seller_id") or "")
    if seller.get("accepted") and not competition.get("beaten"):
        return None, competition  # his own check takes it and it leads the bids (or he prefers it): no floor
    return competition.get("required_price"), competition


def _all_assets(candidate: dict[str, Any]) -> list[dict[str, Any]]:
    proposal = candidate.get("proposal") or {}
    if proposal.get("transfers"):
        return [a for leg in proposal["transfers"] for a in leg.get("assets") or []]
    return [*(proposal.get("from_assets") or []), *(proposal.get("to_assets") or [])]


def floors(active: dict[str, Any], save: dict[str, Any], candidate: dict[str, Any], partner: str, user_id: str,
           today: str, *, package: dict[str, Any] | None = None) -> dict[str, Any]:
    """What his price must reach besides his own check, each part named: the standing premium (two-team deals), the
    best rival bid for a player he is shopping, and what he remembers of your earlier offers."""
    from .trade_standing import price_premium, standing
    two_team = not (candidate.get("proposal") or {}).get("transfers")
    out: dict[str, Any] = {"standing": None, "rival": None, "memory": None, "competition": None}
    if two_team:
        try:
            premium = price_premium(standing(save, partner, today))
        except Exception:  # noqa: BLE001
            premium = 0.0
        out["standing"] = premium or None
    rival, competition = _rival_floor(active, save, candidate, user_id, today)
    if (competition or {}).get("seller_id") == partner:
        out["rival"], out["competition"] = rival, competition
    if two_team:
        pkg = package or package_of(candidate)
        check = memory_check(active, save, partner, user_id, pkg, None, _scale(candidate, partner), today)
        if check and check.get("floor") is not None:
            out["memory"] = check["floor"]
            out["memory_check"] = check
    values = [v for v in (out["standing"], out["rival"], out["memory"]) if v is not None]
    out["needed"] = max(values) if values else None
    return out


def _price(candidate: dict[str, Any], partner: str) -> float:
    from .trade_market import evaluation_price
    evaluation = _evaluation(candidate, partner)
    return evaluation_price(evaluation) if evaluation else 0.0


def _scale(candidate: dict[str, Any], partner: str) -> float:
    return tvs.evaluation_scale(_evaluation(candidate, partner))


def team_read(active: dict[str, Any], save: dict[str, Any], candidate: dict[str, Any], partner: str, user_id: str,
              today: str, *, needed: float | None = None) -> dict[str, Any]:
    """One team's read of a deal: band, headline, line and how well he is known."""
    from .trade_market import evaluation_price
    evaluation = _evaluation(candidate, partner)
    abbrev = _abbrev(active, partner)
    precision = read_precision(save, partner)
    out = {"team_id": partner, "abbrev": abbrev, "precision": precision,
           "precision_words": PRECISION_WORDS[precision]}
    refusal = rule_refusal(evaluation)
    if refusal:
        return {**out, "band": "no", "word": BAND_WORDS["no"], "line": refusal}
    scale = tvs.evaluation_scale(evaluation)
    gap = float(evaluation.get("net_value") or 0.0) - float(evaluation.get("acceptance_threshold") or 0.0)
    effective = gap if needed is None else min(gap, evaluation_price(evaluation) - needed)
    value = effective / scale + READ_SPREAD[precision] * read_offset(save, partner, user_id, today)
    band = band_for(value)
    return {**out, "band": band, "word": BAND_WORDS[band], "line": BAND_LINES[band].format(abbrev=abbrev)}


def private_read(active: dict[str, Any], save: dict[str, Any], candidate: dict[str, Any], user_id: str,
                 today: str) -> dict[str, Any] | None:
    """The assistant GM's read of every computer team in the deal, and the headline (the weakest team's). None when
    every other team is run by a person. Writes nothing."""
    human = _human_ids(save, active)
    partners = partner_ids(candidate, human)
    if not partners:
        return None
    teams = []
    for partner in partners:
        floor = floors(active, save, candidate, partner, user_id, today)
        row = team_read(active, save, candidate, partner, user_id, today, needed=floor["needed"])
        competition = floor.get("competition") or {}
        if competition.get("player_name") and row["band"] != "no":
            row["market"] = f"Other teams are bidding for {competition['player_name']}."
        memory = floor.get("memory_check") or {}
        if memory and row["band"] != "no" and _price(candidate, partner) < memory["floor"]:
            row["memory"] = "He remembers a better offer you made."
        teams.append(row)
    worst = min(teams, key=lambda row: BAND_ORDER.index(row["band"]))
    legal = (candidate.get("legality") or {}).get("status") == "legal"
    issues = [*((candidate.get("legality") or {}).get("issues") or []), *((candidate.get("legality") or {}).get("manual_review") or [])]
    read = {"band": worst["band"], "word": worst["word"], "line": worst["line"], "teams": teams, "legal": legal,
            "precision": worst["precision"], "precision_words": worst["precision_words"]}
    if not legal:
        read.update(word="Not possible", line=str(issues[0]) if issues else "A trade rule blocks this deal.",
                    if_legal=worst["word"], band="blocked", if_legal_band=worst["band"])
    remembered = []
    for partner in partners:
        remembered += history_lines(active, save, partner, user_id, today, limit=2)
    if remembered:
        read["remembered"] = remembered[:3]
    return read


# ------------------------------------------------------------------------------------------------ hiding the numbers
HIDDEN_FIELDS = ("net_value", "acceptance_threshold", "acceptance_gap", "acceptance_score", "incoming_value",
                 "outgoing_value", "incoming_asset_value", "strategic_adjustment", "personality_adjustments",
                 "deal_scale", "notes")


def hide_willingness(item: dict[str, Any], human: set[str], *, keep_answer: bool = True) -> dict[str, Any]:
    """Take the computer teams' willingness numbers out of a deal shown to you (their net value, price, gap, score,
    their roster values of each side, strategy and manager-lean points, the formula note, "Net value X is below the
    required Y"). ``keep_answer`` False (a private check) also takes out their yes or no and the counter. Your own
    team's evaluation is left as it is. Changes ``item`` in place and returns it."""
    for evaluation in item.get("evaluations") or []:
        if evaluation.get("perspective_team_id") in human:
            continue
        for field in HIDDEN_FIELDS:
            evaluation.pop(field, None)
        evaluation["decision_reasons"] = [r for r in evaluation.get("decision_reasons") or []
                                          if not str(r or "").lower().startswith("net value")]
        evaluation["willingness_hidden"] = True
        if not keep_answer:
            for field in ("accepted", "decision", "value_line_refusal", "reasons"):
                evaluation.pop(field, None)
    if not keep_answer:
        for field in ("accepted_by_all", "counter_offer", "counter_closed", "final_declined", "market_competition",
                      "standing_ask", "offer_package"):
            item.pop(field, None)
    competition = item.get("market_competition")
    if isinstance(competition, dict):
        item["market_competition"] = {k: v for k, v in competition.items()
                                      if k in {"player_id", "player_name", "seller_id", "beaten", "text", "interested",
                                               "decide_by"}}
    counter = item.get("counter")
    if isinstance(counter, dict):
        counter.pop("asking_net", None)
        for step in counter.get("steps") or []:
            if isinstance(step, dict):
                for key in [k for k in step if "net" in k or "price" in k or "gap" in k]:
                    step.pop(key, None)
    return item


# ------------------------------------------------------------------------------------------------ packages
def _spec(asset: Any, active: dict[str, Any] | None = None, team_id: str | None = None) -> dict[str, Any] | None:
    """A plain asset spec. The Builder names players by name (its 'value'); they are resolved to ids on the sending
    team the way the trade check resolves them, so the offer, its memory and its words all use the same ids."""
    if not isinstance(asset, dict):
        return None
    kind, ident = str(asset.get("kind") or ""), str(asset.get("id") or asset.get("value") or "")
    if kind not in {"player", "pick", "pick_swap"} or not ident:
        return None
    if kind == "player" and active is not None:
        try:
            ident = str(_tx().resolve_player(active, ident, team_id)["id"])
        except ValueError as exc:
            raise OfferError(str(exc)) from exc
    spec = {"kind": kind, "id": ident, "label": asset.get("label") or asset.get("name")}
    if not spec["label"]:
        # The offers inbox and the trade summary read the label: always a name, never empty.
        from .trade_counters import asset_label
        spec["label"] = asset_label(active, spec) if active is not None else ident
    return spec


def package_from_payload(active: dict[str, Any], payload: dict[str, Any], user_id: str) -> dict[str, Any]:
    """The deal the Builder sends, with team ids and plain asset specs: two-team ({from_team_id, to_team_id,
    from_assets, to_assets}) or three-team ({transfers}), with its pick conditions."""
    tx = _tx()
    rules = payload.get("pick_rules") or []
    if payload.get("transfers"):
        legs = []
        for leg in payload["transfers"]:
            sender = tx.resolve_team(active, str(leg.get("from_team_id")))["id"]
            assets = [s for s in (_spec(a, active, sender) for a in leg.get("assets") or []) if s]
            legs.append({"from_team_id": sender,
                         "to_team_id": tx.resolve_team(active, str(leg.get("to_team_id")))["id"], "assets": assets})
        if user_id not in {t for leg in legs for t in (leg["from_team_id"], leg["to_team_id"])}:
            raise OfferError("Your team must be part of the deal.")
        package = {"transfers": legs}
    else:
        from_id = tx.resolve_team(active, str(payload.get("from_team")))["id"]
        to_id = tx.resolve_team(active, str(payload.get("to_team")))["id"]
        if user_id not in {from_id, to_id}:
            raise OfferError("Your team must be part of the deal.")
        package = {"from_team_id": from_id, "to_team_id": to_id,
                   "from_assets": [s for s in (_spec(a, active, from_id) for a in payload.get("from_assets") or []) if s],
                   "to_assets": [s for s in (_spec(a, active, to_id) for a in payload.get("to_assets") or []) if s]}
        if not package["from_assets"] and not package["to_assets"]:
            raise OfferError("Put something in the deal first.")
    if rules:
        package["pick_rules"] = deepcopy(rules)
    return package


def package_of(candidate: dict[str, Any]) -> dict[str, Any]:
    proposal = candidate.get("proposal") or {}
    if proposal.get("transfers"):
        return {"transfers": [{"from_team_id": leg.get("from_team_id"), "to_team_id": leg.get("to_team_id"),
                               "assets": [s for s in map(_spec, leg.get("assets") or []) if s]}
                              for leg in proposal["transfers"]]}
    return {"from_team_id": proposal.get("from_team_id"), "to_team_id": proposal.get("to_team_id"),
            "from_assets": [s for s in map(_spec, proposal.get("from_assets") or []) if s],
            "to_assets": [s for s in map(_spec, proposal.get("to_assets") or []) if s]}


def offer_candidate(active: dict[str, Any], package: dict[str, Any], today: str, seed: int) -> dict[str, Any]:
    """The package checked on today's rosters, exactly as the trade that runs if it is accepted (pick conditions
    compiled, three-team deals under the multi-team check)."""
    tx = _tx()
    rules = package.get("pick_rules") or []
    if package.get("transfers"):
        from .multi_team_trades import evaluate_multi_team_trade
        legs = [{"from_team_id": leg["from_team_id"], "to_team_id": leg["to_team_id"],
                 "assets": [{"kind": a["kind"], "value": a["id"]} for a in leg.get("assets") or []]}
                for leg in package["transfers"]]
        return evaluate_multi_team_trade(active, legs, pick_rules=rules or None, seed=seed, date=today)
    specs = lambda side: [{"kind": a["kind"], "value": a["id"]} for a in package.get(side) or []]
    if not rules:
        return tx.evaluate_trade(active, package["from_team_id"], package["to_team_id"], specs("from_assets"),
                                 specs("to_assets"), seed=seed, date=today, context_ready=True)
    from .trade_pick_terms import attach_compiled_rules, compile_pick_rules
    abbrev = lambda team: _abbrev(active, team)
    compiled, assets, terms = compile_pick_rules(active, rules, [
        {"team": abbrev(package["from_team_id"]), "recipient": abbrev(package["to_team_id"]), "assets": specs("from_assets")},
        {"team": abbrev(package["to_team_id"]), "recipient": abbrev(package["from_team_id"]), "assets": specs("to_assets")}])
    candidate = tx.evaluate_trade(compiled, package["from_team_id"], package["to_team_id"], assets[0], assets[1],
                                  seed=seed, date=today, context_ready=True)
    return attach_compiled_rules(candidate, terms, rules, seed) if terms else candidate


def _sides(package: dict[str, Any], partner: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """(what he sends, what you send) in a two-team package."""
    if package.get("from_team_id") == partner:
        return list(package.get("from_assets") or []), list(package.get("to_assets") or [])
    return list(package.get("to_assets") or []), list(package.get("from_assets") or [])


def _ids(package: dict[str, Any]) -> set[str]:
    if package.get("transfers"):
        return {str(a.get("id")) for leg in package["transfers"] for a in leg.get("assets") or []}
    return {str(a.get("id")) for side in ("from_assets", "to_assets") for a in package.get(side) or []}


def main_piece(active: dict[str, Any], package: dict[str, Any], partner: str) -> str | None:
    """What the deal is about: the most valuable player he would send, else the most valuable player you would send,
    else the earliest pick in it."""
    if package.get("transfers"):
        return None
    tx = _tx()
    values = tx.player_asset_values_by_id(active)

    def worth(asset: dict[str, Any]) -> float:
        row = values.get(asset.get("id")) or {}
        return float(row.get("player_value") or row.get("trade_value") or 0.0)

    theirs, yours = _sides(package, partner)
    for side in (theirs, yours):
        players = [a for a in side if a.get("kind") == "player"]
        if players:
            return str(max(players, key=lambda a: (worth(a), str(a.get("id"))))["id"])
    picks = sorted([a for a in theirs + yours if a.get("kind") in {"pick", "pick_swap"}], key=lambda a: str(a.get("id")))
    return str(picks[0]["id"]) if picks else None


def words(active: dict[str, Any], package: dict[str, Any], user_id: str) -> tuple[str, str]:
    """(what you send, what you get) in short words."""
    from .trade_counters import _words

    def join(items: list[str]) -> str:
        if not items:
            return "nothing"
        return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} and {items[-1]}"

    if package.get("transfers"):
        give = [_words(active, a) for leg in package["transfers"] if leg["from_team_id"] == user_id for a in leg["assets"]]
        get = [_words(active, a) for leg in package["transfers"] if leg["to_team_id"] == user_id for a in leg["assets"]]
        return join(give), join(get)
    partner = package["to_team_id"] if package.get("from_team_id") == user_id else package["from_team_id"]
    theirs, yours = _sides(package, partner)
    return join([_words(active, a) for a in yours]), join([_words(active, a) for a in theirs])


# ------------------------------------------------------------------------------------------------ memory
def _book(save: dict[str, Any]) -> dict[str, Any]:
    from .trade_market import ledger
    return ledger(save).setdefault("offer_memory", {})


def entries(save: dict[str, Any], team_id: str | None) -> list[dict[str, Any]]:
    """What the GM now in that job remembers (a new GM starts fresh)."""
    rows = ((save.get("trade_market") or {}).get("offer_memory") or {}).get(team_id or "") or []
    gm = _gm_person(save, team_id)
    return [row for row in rows if not gm or not row.get("gm") or row.get("gm") == gm]


def remember(save: dict[str, Any], team_id: str, entry: dict[str, Any]) -> dict[str, Any]:
    book = _book(save)
    rows = book.setdefault(team_id, [])
    entry = {**entry, "gm": _gm_person(save, team_id), "n": 1 + max([int(r.get("n") or 0) for r in rows] or [0])}
    rows.append(entry)
    del rows[:-MEMORY_KEEP]
    return entry


def _injured_now(save: dict[str, Any], ids: set[str], today: str) -> set[str]:
    day = _day(today)
    return {str(row.get("player_id")) for row in save.get("injury_events") or []
            if str(row.get("player_id")) in ids
            and str(row.get("start_date") or "")[:10] <= day < str(row.get("return_date") or "9999")[:10]}


def _roster_changed(save: dict[str, Any], teams: set[str], since: str, today: str) -> bool:
    from .transactions import SIGNING_TRANSACTION_TYPES
    kinds = ROSTER_CHANGE_TYPES | set(SIGNING_TRANSACTION_TYPES)
    for log in reversed(save.get("transaction_logs") or []):
        day = _day(log.get("date"))
        if day <= _day(since):
            break
        if day > _day(today) or log.get("transaction_type") not in kinds:
            continue
        if teams & set(log.get("teams") or []):
            return True
    return False


def _shopped_since(save: dict[str, Any], piece: str | None, since: str) -> bool:
    entry = (((save.get("trade_market") or {}).get("shopping") or {}).get(piece or "") or {})
    if entry.get("status") not in {"shopping", "bidding"}:
        return False
    return _day(entry.get("last_date") or entry.get("start_date") or "") > _day(since)


def strength(active: dict[str, Any], save: dict[str, Any], entry: dict[str, Any], package: dict[str, Any] | None,
             user_id: str, today: str) -> tuple[float, str]:
    """How strongly he holds a remembered offer against you today (0 to 1), and why it is less than full."""
    from .trade_talks import deadline_week
    days = _days_between(entry.get("date"), today)
    if days >= MEMORY_GONE_DAYS:
        return 0.0, "time"
    value = 1.0 if days <= MEMORY_FULL_DAYS else (MEMORY_GONE_DAYS - days) / (MEMORY_GONE_DAYS - MEMORY_FULL_DAYS)
    why = "time" if value < 1.0 else ""
    players = {str(i) for i in (entry.get("players") or [])}
    if package is not None:
        players |= {str(a.get("id")) for side in ("from_assets", "to_assets") for a in package.get(side) or []
                    if a.get("kind") == "player"}
    hurt_then = set(entry.get("injured") or [])
    if _injured_now(save, players, today) - hurt_then:
        return 0.0, "injury"
    if _roster_changed(save, {user_id, entry.get("team_id")}, entry.get("date"), today):
        return 0.0, "roster"
    if deadline_week(today) and not deadline_week(entry.get("date")):
        value, why = value * 0.5, "deadline"
    if _shopped_since(save, entry.get("piece"), entry.get("date")):
        value, why = value * 0.5, "market"
    return round(value, 3), why


def _anchor_ref(entry: dict[str, Any]) -> float | None:
    """The level he holds you to: your own offer's price in that exchange."""
    if entry.get("answer") not in {"yes", "counter"} or entry.get("outcome") == "done":
        return None
    try:
        return float(entry.get("price"))
    except (TypeError, ValueError):
        return None


def memory_check(active: dict[str, Any], save: dict[str, Any], partner: str, user_id: str,
                 package: dict[str, Any] | None, price: float | None, scale: float, today: str) -> dict[str, Any] | None:
    """The remembered offer (his yes or his counter that never became a trade) he would hold a new offer about the
    same main piece against, or None: {"entry", "strength", "why", "floor", "worse"}. ``floor`` is what his price
    must reach while the memory lasts: your earlier offer's price less MATERIAL at full strength, the allowed drop
    growing as the memory fades (MATERIAL / strength). ``worse``: ``price`` is below it, so he reacts."""
    if not package or package.get("transfers"):
        return None
    piece = main_piece(active, package, partner)
    best = None
    for entry in entries(save, partner):
        ref = _anchor_ref(entry)
        if ref is None or not piece or entry.get("piece") != piece:
            continue
        power, why = strength(active, save, entry, package, user_id, today)
        if power <= 0.0:
            continue
        material = MATERIAL * max(1.0, float(entry.get("scale") or 1.0), scale)
        floor = round(ref - material / power, 3)
        check = {"entry": entry, "strength": power, "why": why, "floor": floor,
                 "worse": price is not None and price < floor, "ref": ref}
        if best is None or floor > best["floor"]:
            best = check
    return best


def _short_date(day: str) -> str:
    try:
        value = date.fromisoformat(_day(day))
    except ValueError:
        return str(day)
    return f"{value.strftime('%b')} {value.day}"


def when_words(day: str, today: str) -> str:
    days = _days_between(day, today)
    if days <= 0:
        return "Earlier today"
    if days == 1:
        return "Yesterday"
    if days < 7:
        return f"{days} days ago"
    if days < 14:
        return "Last week"
    if days < 21:
        return "Two weeks ago"
    if days < 28:
        return "Three weeks ago"
    return f"On {_short_date(day)}"


ANSWER_WORDS = {"yes": "he said yes", "counter": "he countered", "no": "he said no", "short": "he said it was well short",
                "rule": "he wasn't interested", "ended": "he ended the talks"}
OUTCOME_WORDS = {"withdrawn": "you withdrew it", "replaced": "you changed it", "walked": "you walked away",
                 "done": "the trade went through", "declined": "you turned down his counter"}


def entry_words(active: dict[str, Any], entry: dict[str, Any], user_id: str, today: str) -> str:
    """'Two weeks ago you offered A and B for C; he said yes, and you withdrew it.'"""
    give, get = entry.get("give_words") or "a deal", entry.get("get_words") or "nothing"
    text = f"{when_words(entry.get('date'), today)} you offered {give} for {get}; {ANSWER_WORDS.get(entry.get('answer'), 'he said no')}"
    outcome = OUTCOME_WORDS.get(entry.get("outcome"))
    if entry.get("answer") in {"yes", "counter"} and outcome:
        text += f", and {outcome}"
    return text + "."


def history_lines(active: dict[str, Any], save: dict[str, Any], partner: str, user_id: str, today: str, *,
                  piece: str | None = None, limit: int = 2) -> list[str]:
    """What he remembers of your recent offers, newest first, in plain words (the same main piece first)."""
    rows = [e for e in entries(save, partner) if _days_between(e.get("date"), today) <= HISTORY_DAYS]
    rows.sort(key=lambda e: (piece is not None and e.get("piece") == piece, str(e.get("date")), int(e.get("n") or 0)),
              reverse=True)
    return [entry_words(active, e, user_id, today) for e in rows[:limit]]


def mark_outcome(save: dict[str, Any], partner: str | None, entry_n: Any, outcome: str) -> None:
    for row in ((save.get("trade_market") or {}).get("offer_memory") or {}).get(partner or "") or []:
        if row.get("n") == entry_n and row.get("outcome") in {None, "open"}:
            row["outcome"] = outcome


def mark_table(save: dict[str, Any], talk: dict[str, Any], outcome: str) -> None:
    """How the deal on the table ended, for every team that remembers it: the partner and, for a three-team deal of
    yours, the third team (PASS61 review: a withdrawal or a failed accept left the third team's memory at "yes")."""
    table = talk.get("table") or {}
    if table.get("memory_n") is not None:
        mark_outcome(save, talk.get("partner_id"), table["memory_n"], outcome)
    for team, entry_n in (table.get("memory_others") or {}).items():
        mark_outcome(save, team, entry_n, outcome)


def recent_offers(save: dict[str, Any], partner: str, today: str) -> int:
    return sum(1 for e in entries(save, partner) if 0 <= _days_between(e.get("date"), today) < PATIENCE_DAYS)


# ------------------------------------------------------------------------------------------------ real offers
def open_offer(save: dict[str, Any], partner: str) -> dict[str, Any] | None:
    """Your open offer talk with that team (one at a time per team)."""
    return next((item for item in save.get("user_trade_offers") or []
                 if (item.get("offer_context") or {}).get("source") == OFFER_SOURCE
                 and (item.get("offer_context") or {}).get("status") == "pending_user_review"
                 and (item.get("talk") or {}).get("partner_id") == partner
                 and (item.get("talk") or {}).get("stage") != "over"), None)


def _main_partner(package: dict[str, Any], user_id: str) -> str | None:
    if package.get("transfers"):
        sending = sorted(((len(leg.get("assets") or []), leg["from_team_id"]) for leg in package["transfers"]
                          if leg.get("to_team_id") == user_id and leg.get("from_team_id") != user_id),
                         key=lambda row: (-row[0], str(row[1])))
        if sending:
            return sending[0][1]
        return next((t for leg in package["transfers"] for t in (leg["to_team_id"], leg["from_team_id"]) if t != user_id),
                    None)
    return package["to_team_id"] if package.get("from_team_id") == user_id else package["from_team_id"]


def _new_offer(active: dict[str, Any], save: dict[str, Any], package: dict[str, Any], partner: str, user_id: str,
               today: str) -> dict[str, Any]:
    stamp = len(save.get("user_trade_offers") or [])
    offer_id = f"offer-{partner}-{_day(today)}-{stamp}"
    if package.get("transfers"):
        proposal = {"id": offer_id, "transfers": deepcopy(package["transfers"])}
    else:
        proposal = {"id": offer_id, **{k: deepcopy(package[k]) for k in ("from_team_id", "to_team_id", "from_assets",
                                                                        "to_assets")}}
    talk = {"kind": "offer", "origin": "offer", "partner_id": partner, "subject_id": None, "stage": "build",
            "options": [], "struck": [], "chosen": None, "ladder": [], "step": 0, "asks_left": 0, "final": False,
            "thread": [], "outcome": None, "opened": _day(today), "asks_used": 0, "presses": 0, "chain": [],
            "multi": bool(package.get("transfers"))}
    offer = {"id": offer_id, "proposal": proposal,
             "offer_context": {"source": OFFER_SOURCE, "status": "pending_user_review", "created_date": _day(today),
                               "last_proposed_date": _day(today)},
             "repeat_count": 1, "repeat_dates": [_day(today)], "talk": talk}
    lines = history_lines(active, save, partner, user_id, today, piece=main_piece(active, package, partner), limit=1)
    if lines:
        talk["thread"].append({"who": "memo", "text": lines[0], "date": _day(today)})
    save.setdefault("user_trade_offers", []).append(offer)
    return offer


def _comfort(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], partner: str, today: str) -> int:
    """Offers he takes calmly in PATIENCE_DAYS: one, plus the asks his patience allows (fewer for poor standing, more
    for a GM who is friendly or owes you)."""
    from .trade_standing import patience_cut
    talks = _talks()
    return 1 + max(0, talks.asks_allowed(active, offer, partner) - patience_cut(talks._standing(save, partner, today)))


def _press(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], partner: str,
           today: str, *, roll_key: str = "") -> bool:
    """An offer past his comfort: like pressing (standing with him and a little league-wide, and a chance he ends
    the talks, rising with each one). Returns True when he ends them. ``roll_key`` keeps another team's roll in the
    same offer its own (PASS61-DESK: every computer team in a three-team offer)."""
    from . import trade_standing as standing
    talks = _talks()
    over = recent_offers(save, partner, today) + 1 - _comfort(active, save, offer, partner, today)
    if over <= 0:
        return False
    standing.change(save, partner, today, gm=standing.PRESS_GM, league=standing.PRESS_LEAGUE,
                    why="kept sending offers")
    talk["presses"] = int(talk.get("presses") or 0) + 1
    if talks._roll(offer, f"offers|{over}|{_day(today)}{roll_key}") < talks.walk_out_chance(active, partner, over):
        standing.change(save, partner, today, gm=standing.WALKED_OUT_GM, why="talks ended over too many offers")
        return True
    return False


def _record(active: dict[str, Any], save: dict[str, Any], partner: str, user_id: str, package: dict[str, Any],
            candidate: dict[str, Any], answer: str, today: str, *, counter: dict[str, Any] | None = None,
            offer_id: str | None = None) -> dict[str, Any]:
    from .trade_market import evaluation_price
    evaluation = _evaluation(candidate, partner)
    give, get = words(active, package, user_id)
    # PASS61-DESK: a three-team deal is remembered as one ("... for a 2035 first-round pick in a three-team deal with
    # ORL"): the memo of it reads wrong without the team that took the player.
    others = sorted({t for leg in package.get("transfers") or [] for t in (leg["from_team_id"], leg["to_team_id"])}
                    - {user_id, partner}, key=str)
    if others:
        get += f" in a three-team deal with {_and([_abbrev(active, t) for t in others])}"
    players = sorted(a["id"] for side in ("from_assets", "to_assets") for a in package.get(side) or []
                     if a.get("kind") == "player") if not package.get("transfers") else sorted(
        a["id"] for leg in package["transfers"] for a in leg["assets"] if a.get("kind") == "player")
    entry = {"date": _day(today), "team_id": partner, "offer_id": offer_id, "package": deepcopy(package),
             "piece": main_piece(active, package, partner), "players": players,
             "price": round(evaluation_price(evaluation), 3) if evaluation else None,
             "scale": round(tvs.evaluation_scale(evaluation), 3), "answer": answer, "outcome": "open",
             "injured": sorted(_injured_now(save, set(players), today)), "give_words": give, "get_words": get}
    if counter is not None:
        entry["counter"] = deepcopy(counter)
    return remember(save, partner, entry)


def _two_team_yes(candidate: dict[str, Any], partner: str, needed: float | None) -> bool:
    return _talks()._partner_says_yes(candidate, partner, needed)


def _all_yes(candidate: dict[str, Any], human: set[str]) -> bool:
    """Every computer team in the deal says yes. Your own team's engine opinion is never asked (the offer is your
    call): a three-team check's accepted_by_all counts every team, yours too, so it is not used here, the same as the
    trade itself (multi_team_trades.apply_multi_team_trade_to_state counts only the computer teams)."""
    if (candidate.get("legality") or {}).get("status") != "legal":
        return False
    partners = partner_ids(candidate, human)
    return bool(partners) and all(_evaluation(candidate, t).get("accepted") for t in partners)


def _line(who: str, text: str, today: str) -> dict[str, Any]:
    return {"who": who, "text": text, "date": _day(today)}


def make_offer(active: dict[str, Any], save: dict[str, Any], payload: dict[str, Any], user_id: str,
               today: str, *, seed: int = 7) -> dict[str, Any]:
    """'Make offer' in the Builder: the deal goes to that GM as a real offer. Returns {"status", "offer", "talk",
    "answer"}; status "illegal" (nothing sent, nothing saved), "open" or "over"."""
    package = package_from_payload(active, payload, user_id)
    partner = _main_partner(package, user_id)
    human = _human_ids(save, active)
    if not partner or partner in human:
        raise OfferError("Offers go to computer-run teams. Send this one from the trade desk.")
    candidate = offer_candidate(active, package, today, seed)
    from .play import draft_standing_offer   # draft night: the buyer's own offer for your pick gets its own yes
    candidate = draft_standing_offer(active, save, candidate) or candidate
    if (candidate.get("legality") or {}).get("status") != "legal":
        issue = next(iter((candidate.get("legality") or {}).get("issues") or []), "")
        return {"status": "illegal", "answer": "That one can't go through." + (
            f" {_talks().rule_words(issue)}" if _talks().rule_words(issue) else f" {issue}" if issue else "")}
    offer = open_offer(save, partner) or _new_offer(active, save, package, partner, user_id, today)
    _talks().note_original(offer["talk"])   # PASS61-DESK: his first counter stays as it was
    answer_offer(active, save, offer, package, candidate, user_id, today, final=bool(payload.get("final_offer")),
                 seed=seed)
    return {"status": "over" if offer["talk"]["stage"] == "over" else "open", "offer": offer, "talk": offer["talk"]}


def reoffer(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
            payload: dict[str, Any], user_id: str, today: str) -> None:
    """Your changed offer in an open offer talk (the trade workspace's Send counter): ``send`` is what you send,
    ``receive`` what you ask for, ``pick_rules`` the conditions on picks. PASS61-DESK: ``transfers`` (three teams: a
    player of his you redirected to a third team) is a real offer to every team in it (``three_team_offer``)."""
    partner = talk["partner_id"]
    if payload.get("transfers"):
        three_team_offer(active, save, offer, talk, payload, user_id, today)
        return
    package = {"from_team_id": user_id, "to_team_id": partner,
               "from_assets": [s for s in (_spec(a, active, user_id) for a in payload.get("send") or []) if s],
               "to_assets": [s for s in (_spec(a, active, partner) for a in payload.get("receive") or []) if s]}
    if not package["from_assets"] and not package["to_assets"]:
        raise _talks().TalkError("Put something in the deal first.")
    if payload.get("pick_rules"):
        package["pick_rules"] = deepcopy(list(payload["pick_rules"]))
    candidate = offer_candidate(active, package, today, _talks()._seed(offer))
    if (candidate.get("legality") or {}).get("status") != "legal":
        issue = next(iter((candidate.get("legality") or {}).get("issues") or []), "")
        talk["thread"].append(_line("you", _offer_words(active, package, user_id, False), today))
        talk["thread"].append(_line("them", "That one can't go through." + (
            f" {_talks().rule_words(issue)}" if _talks().rule_words(issue) else ""), today))
        return
    answer_offer(active, save, offer, package, candidate, user_id, today, final=bool(payload.get("final_offer")),
                 seed=_talks()._seed(offer))


def _offer_words(active: dict[str, Any], package: dict[str, Any], user_id: str, final: bool) -> str:
    give, get = words(active, package, user_id)
    lead = "My final offer:" if final else "How about"
    conditions = _talks().condition_words(active, package)   # PASS61-DESK: protections and swaps, said
    return f"{lead} {give} for {get}" + ("." if final else "?") + (f" Conditions: {conditions}." if conditions else "")


def _and(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def three_team_offer(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
                     payload: dict[str, Any], user_id: str, today: str, *, seed: int | None = None) -> str:
    """PASS61-DESK: a three-team deal you send inside a talk (a counter whose incoming player you redirected to a third
    team, or a three-team deal you changed): a real offer to every computer team in it, said in this conversation's
    thread. It gets a yes or a no (Pass 6: three-team offers get no counters). Each computer team counts it against its
    patience (``_press``: past its comfort it costs standing and it may end the talks) and remembers it with its own
    answer. A yes puts the deal on the table, to accept in place. A no leaves the talk where it was: their last offer
    stands when one is on the table, else it is your move again; a talk that began as your own three-team offer closes
    on a no, as in Pass 6. Returns "illegal", "yes", "no" or "over"."""
    from .trade_market import record_dealing
    talks = _talks()
    seed = talks._seed(offer) if seed is None else seed
    partner = talk["partner_id"]
    abbrev = _abbrev(active, partner)
    human = _human_ids(save, active)
    try:
        package = package_from_payload(active, {"transfers": payload.get("transfers"),
                                                "pick_rules": payload.get("pick_rules") or []}, user_id)
    except (OfferError, ValueError, KeyError) as exc:
        raise talks.TalkError(str(exc) or "That deal can't be read.") from exc
    legs = package.get("transfers") or []
    teams = list(dict.fromkeys(t for leg in legs for t in (leg["from_team_id"], leg["to_team_id"])))
    if partner not in teams:
        raise talks.TalkError(f"{abbrev} has to stay in the deal: these are its talks.")
    if len(teams) < 3:
        raise talks.TalkError("A three-team offer needs a third team.")
    subject = talk.get("chosen") or talk.get("subject_id")
    if subject and talk.get("kind") in {"buy", "sell"}:
        sender = user_id if talk["kind"] == "buy" else partner
        if not any(str(a.get("id")) == str(subject) for leg in legs if leg["from_team_id"] == sender
                   for a in leg.get("assets") or []):
            raise talks.TalkError(f"These talks are about {talks._name(active, subject)}: he stays in the deal.")
    try:
        candidate = offer_candidate(active, package, today, seed)
    except (ValueError, KeyError, TypeError) as exc:
        raise talks.TalkError(str(exc) or "That deal can't go through.") from exc
    partners = sorted((t for t in teams if t not in human), key=lambda t: (t != partner, str(t)))
    others = [_abbrev(active, t) for t in teams if t not in {user_id, partner}]
    give, get = words(active, package, user_id)
    conditions = talks.condition_words(active, package)
    talk["thread"].append(_line("you", f"How about a three-team deal with {_and(others)}: {give} for {get}?"
                                + (f" Conditions: {conditions}." if conditions else ""), today))
    if talk.get("kind") == "offer":
        (offer.get("offer_context") or {})["last_proposed_date"] = _day(today)
        talk["last_package"] = deepcopy(package)
    legality = candidate.get("legality") or {}
    if legality.get("status") != "legal":
        issue = next(iter(legality.get("issues") or []), "")
        rule = talks.rule_words(issue)
        talk["thread"].append(_line("them", "That one can't go through." + (f" {rule}" if rule else ""), today))
        return "illegal"
    if talk.get("kind") == "offer":  # your new offer replaces what was on the table (as ``answer_offer``)
        _supersede(save, talk, partner)
        talk.pop("table", None)
        talk["final"] = False
    for team in partners:
        record_dealing(save, team, today, "offer")
    walked = [team for team in partners
              if _press(active, save, offer, talk if team == partner else {"presses": 0}, team, today,
                        roll_key="" if team == partner else f"|{team}")]
    yes_teams = {t for t in partners if t not in walked and _evaluation(candidate, t).get("accepted")}
    yes = bool(partners) and len(yes_teams) == len(partners)
    conversation = offer.get("id") if talk.get("kind") == "offer" else (offer.get("proposal") or {}).get("id")
    entries = {t: _record(active, save, t, user_id, package, candidate,
                          "ended" if t in walked else "yes" if t in yes_teams else "no", today, offer_id=conversation)
               for t in partners}
    if partner in walked:
        talk["thread"].append(_line("them", f"We're not getting anywhere. {abbrev} is moving on.", today))
        talks._close(talk, "they_walked")
        return "over"
    if yes:
        _supersede(save, talk, partner)
        others = {t: entries[t]["n"] for t in partners if t != partner}
        talk.update(stage="offer", table={**package, "agreed": True, "memory_n": entries[partner]["n"],
                                          "memory_others": others}, final=True, asks_left=0)
        talk["thread"].append(_line("them", "You have a deal.", today))
        return "yes"
    refusing = [_abbrev(active, t) for t in partners if t not in yes_teams]
    text = "That doesn't work for us." if refusing == [abbrev] else f"That doesn't work for {_and(refusing)}."
    if talk.get("kind") == "offer" and talk.get("multi"):
        talk["thread"].append(_line("them", text, today))
        talks._close(talk, "no_deal")
        return "over"
    if talks.current_package(talk) is not None:
        text += " Our last offer stands."
    else:
        talk["stage"] = "build"
    talk["thread"].append(_line("them", text, today))
    return "no"


def _supersede(save: dict[str, Any], talk: dict[str, Any], partner: str) -> None:
    """A new offer replaces what was on the table: your yes'd offer is withdrawn, his counter turned down."""
    table = talk.get("table") or {}
    outcome = "replaced" if table.get("agreed") else "declined"
    if table.get("memory_n") is not None:
        mark_outcome(save, partner, table["memory_n"], outcome)
    for team, entry_n in (table.get("memory_others") or {}).items():  # PASS61-DESK: the third team of yours
        mark_outcome(save, team, entry_n, outcome)


def answer_offer(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], package: dict[str, Any],
                 candidate: dict[str, Any], user_id: str, today: str, *, final: bool = False, seed: int = 7) -> None:
    """His answer to a legal offer, written into the talk: a deal, his counter, or no; with memory and patience."""
    from . import trade_standing as standing
    from .trade_counters import package_key, user_counter
    from .trade_market import record_dealing, user_offer_competition
    talks = _talks()
    talk = offer["talk"]
    partner = talk["partner_id"]
    abbrev = _abbrev(active, partner)
    human = _human_ids(save, active)
    multi = bool(package.get("transfers"))
    _supersede(save, talk, partner)
    talk.pop("table", None)
    talk["last_package"] = deepcopy(package)
    talk["final"] = False
    talk["thread"].append(_line("you", _offer_words(active, package, user_id, final), today))
    (offer.get("offer_context") or {})["last_proposed_date"] = _day(today)
    record_dealing(save, partner, today, "offer")
    evaluation = _evaluation(candidate, partner)
    from .trade_market import evaluation_price
    price = evaluation_price(evaluation) if evaluation else 0.0
    scale = tvs.evaluation_scale(evaluation)
    memory = None if multi else memory_check(active, save, partner, user_id, package, price, scale, today)
    floor = floors(active, save, candidate, partner, user_id, today, package=package)
    needed = floor["needed"]
    from .play import draft_standing_offer
    standing_offer = draft_standing_offer(active, save, candidate) is not None
    # Patience: an offer past his comfort is pressing, and he may end the talks.
    if not standing_offer and _press(active, save, offer, talk, partner, today):
        _record(active, save, partner, user_id, package, candidate, "ended", today, offer_id=offer.get("id"))
        talk["thread"].append(_line("them", f"We're not getting anywhere. {abbrev} is moving on.", today))
        talks._close(talk, "they_walked")
        return
    # The market: an offer for a player he is shopping joins the bids (the real offer records your bid).
    competition = None
    try:
        competition = user_offer_competition(active, save, candidate, user_id, today)
    except Exception:  # noqa: BLE001
        competition = None
    beaten = bool((competition or {}).get("beaten"))
    rival = f"{(competition or {}).get('text')}" if beaten and (competition or {}).get("text") else ""
    worse = bool(memory and memory.get("worse"))
    yes = standing_offer or (
        (_all_yes(candidate, human) if multi else _two_team_yes(candidate, partner, needed)) and not beaten)
    rule = None if multi else rule_refusal(evaluation)
    if yes:
        entry = _record(active, save, partner, user_id, package, candidate, "yes", today, offer_id=offer.get("id"))
        talk.update(stage="offer", table={**package, "agreed": True, "memory_n": entry["n"]}, final=True, asks_left=0)
        if worse:
            standing.change(save, partner, today, gm=round(MEMORY_GM * memory["strength"], 2),
                            why="went back on a better offer")
            talk["thread"] = [line for line in talk.get("thread") or [] if line.get("who") != "memo"]
            talk["thread"].append(_line("them", f"{_memory_lead(memory, today)} Fine. You have a deal.", today))
        else:
            talk["thread"].append(_line("them", "You have a deal.", today))
        return
    gap = float(evaluation.get("net_value") or 0.0) - float(evaluation.get("acceptance_threshold") or 0.0)
    lowball = not multi and rule is None and gap < -talks.LOWBALL_GAP * scale
    if worse:
        # He points to the better offer, asks for at least that level, and it costs you a little with him. His line
        # says what he remembers, so the talk's opening note about it is dropped (it would say the same thing twice).
        talk["thread"] = [line for line in talk.get("thread") or [] if line.get("who") != "memo"]
        _record(active, save, partner, user_id, package, candidate, "no", today, offer_id=offer.get("id"))
        standing.change(save, partner, today, gm=round(MEMORY_GM * memory["strength"], 2),
                        why="went back on a better offer")
        lead = f"{_memory_lead(memory, today)} We're not going backwards."
        again = _retable(active, save, offer, talk, memory["entry"], partner, user_id, today, needed, seed)
        talk["thread"].append(_line("them", f"{lead} {again}".strip(), today))
        if talk.get("stage") != "offer":
            talk["stage"] = "build"
        return
    if multi or final or rule is not None:
        answer = "no"
        if rule is not None:
            answer, text = "rule", f"We're not interested. {rule}"
        elif final:
            text = f"We'll pass. Talks on this deal are over for now."
        else:
            refusing = [_abbrev(active, t) for t in partner_ids(candidate, human) if not _evaluation(candidate, t).get("accepted")]
            text = ("That doesn't work for us." if not refusing or refusing == [abbrev]
                    else f"That doesn't work for {', '.join(refusing)}.")
        _record(active, save, partner, user_id, package, candidate, answer, today, offer_id=offer.get("id"))
        talk["thread"].append(_line("them", (rival + " " if rival else "") + text, today))
        if final or multi:
            talks._close(talk, "no_deal")
        else:
            talk["stage"] = "build"
        return
    if lowball and talks._lowball_cost(active, save, offer, talk, today):
        _record(active, save, partner, user_id, package, candidate, "ended", today, offer_id=offer.get("id"))
        talk["thread"].append(_line("them", f"We're not getting anywhere. {abbrev} is moving on.", today))
        talks._close(talk, "they_walked")
        return
    chain = talk.setdefault("chain", [])
    key = package_key(package["from_assets"], package["to_assets"])
    chain.append({"package": key})
    counters = sum(1 for c in chain if c.get("asking_net") is not None)
    counter = None
    if not lowball and not package.get("pick_rules") and counters < _comfort(active, save, offer, partner, today):
        try:
            counter = user_counter(active, candidate, user_id, seed=seed, date=today, chain=chain,
                                   required_margin=needed)
        except (ValueError, KeyError, TypeError):
            counter = None
    if counter is not None and _two_team_yes(counter, partner, needed):
        proposal = counter.get("proposal") or {}
        mine = {"from_team_id": proposal.get("from_team_id"), "to_team_id": proposal.get("to_team_id"),
                "from_assets": [s for s in map(_spec, proposal.get("from_assets") or []) if s],
                "to_assets": [s for s in map(_spec, proposal.get("to_assets") or []) if s]}
        info = counter.get("counter") or {}
        chain.append({"package": info.get("package") or package_key(mine["from_assets"], mine["to_assets"]),
                      "asking_net": info.get("asking_net")})
        counter_price = evaluation_price(_evaluation(counter, partner))
        entry = _record(active, save, partner, user_id, package, candidate, "counter", today,
                        counter={**mine, "price": round(counter_price, 3)}, offer_id=offer.get("id"))
        last = bool(info.get("final_offer"))
        talk.update(stage="offer", table={**mine, "counter": True, "memory_n": entry["n"]}, final=last, asks_left=0)
        change = talks._pick_change(active, partner, package, mine)
        give, get = words(active, mine, user_id)
        text = change or f"{'Our final word:' if last else 'Close. We would do it as'} {give} for {get}."
        if change and last:
            text += " That's our final offer."
        talk["thread"].append(_line("them", (rival + " " if rival else "") + text, today))
        return
    _record(active, save, partner, user_id, package, candidate, "short" if lowball else "no", today,
            offer_id=offer.get("id"))
    text = "That's well short. We don't see a deal there." if lowball else "That doesn't work for us."
    talk["thread"].append(_line("them", (rival + " We'd need more.") if rival else text, today))
    talk["stage"] = "build"


def _memory_lead(memory: dict[str, Any], today: str) -> str:
    entry = memory["entry"]
    said = "we said yes" if entry.get("answer") == "yes" else "we were close"
    return (f"{when_words(entry.get('date'), today)} you offered {entry.get('give_words')} for "
            f"{entry.get('get_words')}, and {said}.")


def _retable(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
             entry: dict[str, Any], partner: str, user_id: str, today: str, needed: float | None, seed: int) -> str:
    """The remembered deal back on the table when his check still takes it today; the words that go with it."""
    package = entry.get("counter") if entry.get("answer") == "counter" else entry.get("package")
    if not package or package.get("transfers"):
        return ""
    package = {k: deepcopy(package[k]) for k in ("from_team_id", "to_team_id", "from_assets", "to_assets")
               if k in package}
    try:
        fresh = offer_candidate(active, package, today, seed)
    except (ValueError, KeyError, TypeError):
        return ""
    if not _two_team_yes(fresh, partner, needed):
        return "That deal isn't there for us anymore either."
    talk.update(stage="offer", table={**package, "counter": True, "memory_n": entry.get("n")}, final=False,
                asks_left=0)
    return "We'd still do that one."


def withdraw(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
             today: str) -> None:
    """You withdraw your offer (or turn down his counter) and end these talks. He remembers it."""
    table = talk.get("table") or {}
    mark_table(save, talk, "withdrawn" if table.get("agreed") else "declined")
    talk["thread"].append(_line("you", "I'm withdrawing the offer." if table.get("agreed") or not table
                                else "We'll pass on that.", today))
    talk["thread"].append(_line("them", "Understood.", today))
    _talks()._close(talk, "walked_away")


def done(save: dict[str, Any], talk: dict[str, Any]) -> None:
    """The deal on the table went through (PASS61-DESK: each team of a three-team deal of yours remembers it so)."""
    table = talk.get("table") or {}
    marks = dict(table.get("memory_others") or {})
    if table.get("memory_n") is not None:
        marks[talk.get("partner_id") or ""] = table["memory_n"]
    book = (save.get("trade_market") or {}).get("offer_memory") or {}
    for team, entry_n in marks.items():
        for row in book.get(team) or []:
            if row.get("n") == entry_n:
                row["outcome"] = "done"


def accept_check(active: dict[str, Any], save: dict[str, Any], talk: dict[str, Any], package: dict[str, Any],
                 user_id: str, today: str, seed: int) -> tuple[dict[str, Any], bool]:
    """The deal on the table checked again on today's rosters: (candidate, he still says yes)."""
    candidate = offer_candidate(active, {k: v for k, v in package.items() if k not in {"agreed", "counter", "memory_n"}},
                                today, seed)
    from .play import draft_standing_offer
    standing = draft_standing_offer(active, save, candidate)
    if standing:
        return standing, True
    if (candidate.get("legality") or {}).get("status") != "legal":
        return candidate, False
    if package.get("transfers"):
        return candidate, _all_yes(candidate, _human_ids(save, active))
    partner = talk["partner_id"]
    needed = floors(active, save, candidate, partner, user_id, today, package=package)["needed"]
    return candidate, _two_team_yes(candidate, partner, needed)


def record_talk_offer(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
                      package: dict[str, Any], candidate: dict[str, Any], user_id: str, today: str) -> None:
    """Your own package in a talk a team started or you called about (trade_talks._your_offer, which checked it as
    ``candidate``): remembered with his answer, read from the talk after it answered."""
    table = talk.get("table") or {}
    if talk.get("stage") == "over":
        answer = "ended"
    elif table.get("agreed"):
        answer = "yes"
    elif table.get("counter"):
        answer = "counter"
    else:
        answer = "no" if rule_refusal(_evaluation(candidate, talk["partner_id"])) is None else "rule"
    counter = None
    if answer == "counter":
        counter = {k: deepcopy(table[k]) for k in ("from_team_id", "to_team_id", "from_assets", "to_assets") if k in table}
    entry = _record(active, save, talk["partner_id"], user_id, package, candidate, answer, today, counter=counter,
                    offer_id=(offer.get("proposal") or {}).get("id"))
    if table and answer in {"yes", "counter"}:
        table["memory_n"] = entry["n"]
