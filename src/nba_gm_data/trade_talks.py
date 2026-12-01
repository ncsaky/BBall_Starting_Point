"""Trade talks as a conversation (TRADE-TALKS; docs/agents/tasks/trade-talks.md).

An AI team's offer to the user no longer arrives as a full take-it-now deal. It opens with interest, and the deal
forms over a few exchanges, like contract talks:

1. **Opener.** Buying one of your players: "DEN is looking for a starting-level guard in his mid-20s. Would you move
   A, B or C?" (A is the player in the offer the market search found; B and C are your other players who fit the same
   want). Selling you one of its players: "DEN would listen on X." You pick a player, say none of them are available,
   or ask for its best offer straight away.
2. **Offer rounds.** The AI opens with the package it likes most among those it accepts; each "ask for more" moves one
   step toward the most it will give. How many asks it allows comes from its patience (the count it uses for counters
   in the trade window, ``trade_counters.counter_round_limit``). An impatient office, or any office in deadline week
   (``trade_market.user_offer_terms``), sends its best at once and calls it final.
3. **Over.** You accept (the deal is checked again on today's rosters and runs through the normal trade path), walk
   away, or say the player is not available.

The AI's valuations and acceptance rules are unchanged: every package shown is one its own check accepts (the same
check the trade finder uses for the user), and the most it gives is the best of those. Only the order in which you see
them, and how you answer, is new.

"Not available" is remembered in the trade-market ledger (``save["trade_market"]["not_available"]``): for
NOT_AVAILABLE_DAYS that team's new offers involving that player are dropped before they reach your inbox, and he is
never listed in its openers. AI-vs-AI trading never reads it.
"""
from __future__ import annotations

import zlib
from datetime import date
from typing import Any

NOT_AVAILABLE_DAYS = 60
OPTION_COUNT = 3              # players named in an opener (the one the search found, plus up to two alternatives)
OPTION_VALUE_BAND = 0.25      # an alternative's trade value is within this share of the subject's (at least 8 points)
OPTION_AGE_BAND = 4.0
LADDER_SEARCH_LIMIT = 10      # packages the one-buyer finder returns for a player
TALK_KINDS = ("buy", "sell")


def _tx():
    from . import transactions
    return transactions


def _day(value: Any) -> str:
    return str(value or "")[:10]


def _after(day: str, days: int) -> str:
    return date.fromordinal(date.fromisoformat(day).toordinal() + days).isoformat()


# ------------------------------------------------------------------------------------------------ shape of an offer


def talk_kind(offer: dict[str, Any], user_id: str | None) -> str | None:
    """'buy' when the AI team asks for one of your players, 'sell' when it offers you one of its own, else None
    (three-team deals and salary-for-picks offers keep the plain offer card)."""
    proposal = offer.get("proposal") or {}
    if not user_id or proposal.get("transfers") or (offer.get("offer_context") or {}).get("kind"):
        return None
    if subject_id(offer) is None:
        return None
    if proposal.get("from_team_id") == user_id and proposal.get("to_team_id"):
        return "buy"
    if proposal.get("to_team_id") == user_id and proposal.get("from_team_id"):
        return "sell"
    return None


def subject_id(offer: dict[str, Any]) -> str | None:
    """The player the offer is about. The user-offer search always puts the seller first (``from_team``) with the
    one player it is shopping or being asked for."""
    for asset in (offer.get("proposal") or {}).get("from_assets") or []:
        if asset.get("kind") == "player" and asset.get("id"):
            return str(asset["id"])
    return None


def partner_id(offer: dict[str, Any], user_id: str | None) -> str | None:
    proposal = offer.get("proposal") or {}
    sides = [proposal.get("from_team_id"), proposal.get("to_team_id")]
    return next((t for t in sides if t and t != user_id), None)


def group_key(offer: dict[str, Any], user_id: str | None) -> str:
    """One inbox card per talk (an AI team and the player it is about), else per identical deal."""
    kind = talk_kind(offer, user_id)
    if kind:
        return f"talk|{partner_id(offer, user_id)}|{subject_id(offer)}"
    return _tx().trade_offer_fingerprint(offer)


# ------------------------------------------------------------------------------------------------ "not available"


def _memory(save: dict[str, Any]) -> dict[str, Any]:
    from .trade_market import ledger
    return ledger(save).setdefault("not_available", {})


def remember_not_available(save: dict[str, Any], team_id: str, player_ids: list[str], today: str) -> None:
    book = _memory(save)
    until = _after(_day(today), NOT_AVAILABLE_DAYS)
    for player_id in player_ids:
        if player_id:
            book[f"{team_id}|{player_id}"] = {"team_id": team_id, "player_id": player_id, "date": _day(today),
                                              "until": until}


def not_available(save: dict[str, Any], team_id: str | None, player_id: str | None, today: str) -> bool:
    row = ((save.get("trade_market") or {}).get("not_available") or {}).get(f"{team_id}|{player_id}")
    return bool(row) and _day(today) <= str(row.get("until") or "")


def offer_remembered(save: dict[str, Any], offer: dict[str, Any], today: str) -> bool:
    """A new offer from a team about a player you told it is not available (either side of the deal)."""
    book = (save.get("trade_market") or {}).get("not_available") or {}
    if not book:
        return False
    from .save import human_controlled_team_ids
    humans = set(human_controlled_team_ids(save))
    tx = _tx()
    teams = [t for t in tx.trade_team_ids(offer) if t not in humans]
    players = [str(a.get("id")) for leg in tx.trade_transfers(offer.get("proposal") or offer)
               for a in leg.get("assets") or [] if a.get("kind") == "player"]
    return any(not_available(save, team, player, today) for team in teams for player in players)


def prune_memory(save: dict[str, Any], today: str) -> None:
    book = (save.get("trade_market") or {}).get("not_available")
    if not book:
        return
    for key in [k for k, row in book.items() if _day(today) > str(row.get("until") or "")]:
        del book[key]


# ------------------------------------------------------------------------------------------------ the opener


AGE_WORDS = ((22.5, "early 20s"), (26.5, "mid-20s"), (29.5, "late 20s"), (33.5, "early 30s"))


def age_words(age: float) -> str:
    return next((words for limit, words in AGE_WORDS if age <= limit), "mid-30s")


def level_words(row: dict[str, Any]) -> str:
    minutes = float(row.get("minutes") or 0.0)
    if minutes >= 26.0 or int(row.get("minutes_rank") or 99) <= 5:
        return "starting-level"
    return "rotation" if minutes >= 15.0 else "bench"


def want(active: dict[str, Any], buyer_id: str, row: dict[str, Any]) -> tuple[str, dict[str, Any] | None]:
    """What the buying team is looking for, in its own target's words when one fits, else his profile."""
    from . import trade_targets as tt
    try:
        for target in tt.team_trade_targets(active, buyer_id):
            if tt.target_match(target, row) is not None:
                return str(target["label"]), target
    except Exception:  # a league without plans or strategy states still talks, in profile words
        pass
    bucket = tt.BUCKET_WORDS.get(row.get("bucket"), "player")
    return f"a {level_words(row)} {bucket} in his {age_words(float(row.get('age') or 27.0))}", None


def _unmovable(active: dict[str, Any], today: str) -> set[str]:
    tx = _tx()
    return set(tx.recently_traded_player_ids(active, today)) | set(tx.recently_signed_player_ids(active, today))


def alternatives(active: dict[str, Any], save: dict[str, Any], buyer_id: str, user_id: str, row: dict[str, Any],
                 target: dict[str, Any] | None, today: str, exclude: set[str] = frozenset()) -> list[str]:
    """Your other players the buyer would ask about with him: the same want (its target, or the same position group),
    a similar trade value and age, and none you told it are not available."""
    from . import trade_targets as tt
    rows = tt.player_rows(active)
    band = max(8.0, float(row["market"]) * OPTION_VALUE_BAND)
    blocked = _unmovable(active, today)
    picks = []
    for other in rows.values():
        if other["team_id"] != user_id or other["id"] == row["id"] or other["id"] in exclude or other["id"] in blocked:
            continue
        if not_available(save, buyer_id, other["id"], today):
            continue
        if abs(other["market"] - row["market"]) > band or abs(other["age"] - row["age"]) > OPTION_AGE_BAND:
            continue
        if target is not None:
            if tt.target_match(target, other) is None:
                continue
        elif other["bucket"] != row["bucket"]:
            continue
        picks.append((abs(other["market"] - row["market"]), other["id"]))
    return [player_id for _, player_id in sorted(picks)[:OPTION_COUNT - 1]]


def new_talk(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], user_id: str,
             today: str) -> dict[str, Any] | None:
    """The opening of a talk for an offer (not stored until you answer)."""
    from . import trade_targets as tt
    kind = talk_kind(offer, user_id)
    subject, partner = subject_id(offer), partner_id(offer, user_id)
    if kind is None or not partner:
        return None
    row = tt.player_rows(active).get(subject)
    if row is None:
        return None
    talk = {"kind": kind, "partner_id": partner, "subject_id": subject, "stage": "opener", "options": [subject],
            "struck": [], "chosen": None, "ladder": [], "step": 0, "asks_left": 0, "final": False, "thread": [],
            "outcome": None, "opened": _day(today)}
    abbrev = _abbrev(active, partner)
    if kind == "buy":
        words, target = want(active, partner, row)
        talk["want"] = words
        talk["options"] += alternatives(active, save, partner, user_id, row, target, today)
        names = _name_list(active, talk["options"])
        talk["thread"].append(_line("them", f"{abbrev} is looking for {words}. Would you move {names}?", today))
    else:
        talk["want"] = None
        talk["thread"].append(_line("them", f"{abbrev} would listen on {_name(active, subject)}. Interested?", today))
    return talk


# ------------------------------------------------------------------------------------------------ offers and rounds


def _abbrev(active: dict[str, Any], team_id: str | None) -> str:
    team = next((t for t in active.get("teams", []) if t.get("id") == team_id), None) or {}
    return str(team.get("abbrev") or team_id or "They")


def _name(active: dict[str, Any], player_id: str | None) -> str:
    player = _tx().player_by_id(active, player_id) or {}
    return str(player.get("name") or player_id or "him")


def _name_list(active: dict[str, Any], ids: list[str], joiner: str = "or") -> str:
    names = [_name(active, i) for i in ids]
    if len(names) <= 1:
        return "".join(names)
    return f"{', '.join(names[:-1])} {joiner} {names[-1]}"


def _line(who: str, text: str, today: str) -> dict[str, Any]:
    return {"who": who, "text": text, "date": _day(today)}


def _partner_eval(candidate: dict[str, Any], partner: str) -> dict[str, Any] | None:
    return next((e for e in candidate.get("evaluations") or [] if e.get("perspective_team_id") == partner), None)


def partner_price(candidate: dict[str, Any], partner: str) -> float:
    """How far over its own price the AI team is with this package (its textbook value of the deal)."""
    from .trade_market import evaluation_price
    evaluation = _partner_eval(candidate, partner)
    return evaluation_price(evaluation) if evaluation else 0.0


def _user_net(candidate: dict[str, Any], user_id: str) -> float:
    evaluation = _partner_eval(candidate, user_id) or {}
    return float(evaluation.get("net_value") or 0.0)


def _accepted_by_partner(candidate: dict[str, Any], partner: str) -> bool:
    evaluation = _partner_eval(candidate, partner)
    return bool(evaluation and evaluation.get("accepted")) and (candidate.get("legality") or {}).get("status") == "legal"


def _specs(assets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{"kind": a.get("kind"), "id": a.get("id"), "label": a.get("label")} for a in assets or []]


def _package(candidate: dict[str, Any], partner: str, user_id: str) -> dict[str, Any]:
    proposal = candidate.get("proposal") or {}
    return {"id": proposal.get("id"), "from_team_id": proposal.get("from_team_id"),
            "to_team_id": proposal.get("to_team_id"), "from_assets": _specs(proposal.get("from_assets")),
            "to_assets": _specs(proposal.get("to_assets")), "price": round(partner_price(candidate, partner), 2),
            "user_net": round(_user_net(candidate, user_id), 2)}


def _package_key(package: dict[str, Any]) -> tuple:
    def ids(assets):
        return tuple(sorted(f"{a.get('kind')}:{a.get('id')}" for a in assets or []))
    return ids(package.get("from_assets")), ids(package.get("to_assets"))


def _seed(offer: dict[str, Any]) -> int:
    return 1 + zlib.crc32(str((offer.get("proposal") or {}).get("id") or "talk").encode()) % 9973


def ladder(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], player_id: str, user_id: str,
           steps: int) -> list[dict[str, Any]]:
    """The packages the AI team would show for this player, from the one it likes most to the most it would give:
    every package is one its own unchanged check accepts. At most ``steps`` of them, evenly spread, always keeping
    its first and its best."""
    tx = _tx()
    partner, kind = talk["partner_id"], talk["kind"]
    user_abbrev, partner_abbrev = _abbrev(active, user_id), _abbrev(active, partner)
    spec = [{"kind": "player", "id": player_id}]
    try:
        if kind == "buy":
            report = tx.find_trade_for_assets(active, user_abbrev, spec, user_abbrev, limit=LADDER_SEARCH_LIMIT,
                                              seed=_seed(offer), buyer_team=partner_abbrev)
        else:
            report = tx.find_trade_for_assets(active, partner_abbrev, spec, user_abbrev, limit=LADDER_SEARCH_LIMIT,
                                              seed=_seed(offer))
        found = [c for c in report.get("candidates") or [] if _accepted_by_partner(c, partner)]
    except (ValueError, KeyError):
        found = []
    if player_id == talk["subject_id"]:
        # The deal the market search found is always one of its offers, priced again on today's rosters.
        original = _package(offer, partner, user_id)
        try:
            today = str((active.get("meta") or {}).get("current_date") or "")[:10] or None
            again = fresh_candidate(active, original, today, _seed(offer)) if today else None
        except (ValueError, KeyError):
            again = None
        if again is not None and _accepted_by_partner(again, partner):
            found.insert(0, again)
    packages, seen = [], set()
    for candidate in found:
        package = _package(candidate, partner, user_id)
        key = _package_key(package)
        if key not in seen:
            seen.add(key)
            packages.append(package)
    packages = frontier(packages)
    steps = max(1, steps)
    if len(packages) <= steps:
        return packages
    if steps == 1:
        return [packages[-1]]
    picks = sorted({round(i * (len(packages) - 1) / (steps - 1)) for i in range(steps)})
    return [packages[i] for i in picks]


def frontier(packages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The packages a real negotiation moves along: each one the AI team likes less and you like more than the one
    before it (a package worse for both sides than another is never offered). Ordered from its first offer to its
    best. Your side is the engine's own view of the deal for your team."""
    ordered = sorted(packages, key=lambda p: (-p["price"], -p["user_net"]))
    out: list[dict[str, Any]] = []
    for package in ordered:
        if out and package["user_net"] <= out[-1]["user_net"]:
            continue  # it costs the AI less but gives you no more than its last offer: skipped
        out.append(package)
    return out


def asks_allowed(active: dict[str, Any], offer: dict[str, Any], partner: str) -> int:
    """How many times you can ask for more before its last offer, which is its best: none for an impatient office or
    in deadline week (its offer is final), else its counter count in the trade window."""
    if (offer.get("offer_context") or {}).get("final_offer"):
        return 0
    from .trade_counters import counter_round_limit
    return counter_round_limit(active, partner, 0)


def package_words(active: dict[str, Any], package: dict[str, Any], side_team: str) -> str:
    """The assets one team sends in a package, in short words: 'Peyton Watson and a 2028 first-round pick'."""
    from .trade_counters import _words
    assets = package["from_assets"] if package.get("from_team_id") == side_team else package["to_assets"]
    words = [_words(active, a) for a in assets]
    if not words:
        return "nothing"
    return words[0] if len(words) == 1 else f"{', '.join(words[:-1])} and {words[-1]}"


def _offer_line(active: dict[str, Any], talk: dict[str, Any], package: dict[str, Any], *, best: bool) -> str:
    partner = talk["partner_id"]
    name = _name(active, talk["chosen"])
    if talk["kind"] == "buy":
        lead = "Our best for" if best else "For"
        return f"{lead} {name}: {package_words(active, package, partner)}."
    user = package["to_team_id"] if package.get("from_team_id") == partner else package["from_team_id"]
    if best:
        return f"Our lowest price for {name}: {package_words(active, package, user)}."
    return f"For {name} we'd want {package_words(active, package, user)}."


def _final_words(offer: dict[str, Any], *, again: bool = False) -> str:
    final = (offer.get("offer_context") or {}).get("final_offer") or {}
    when = final.get("respond_by")
    if when:
        return f" It's final: answer by {_short_date(when)}."
    return "" if again else " That's as far as we go."


def _short_date(day: str) -> str:
    try:
        value = date.fromisoformat(str(day)[:10])
    except ValueError:
        return str(day)
    return f"{value.strftime('%b')} {value.day}"


# ------------------------------------------------------------------------------------------------ moves


class TalkError(ValueError):
    pass


def _open(talk: dict[str, Any]) -> None:
    if talk.get("stage") == "over":
        raise TalkError("These talks are over.")


def _start_offer(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], player_id: str, user_id: str,
                 today: str, *, best: bool) -> None:
    asks = asks_allowed(active, offer, talk["partner_id"])
    packages = ladder(active, offer, talk, player_id, user_id, 1 if best else asks + 1)
    name = _name(active, player_id)
    if not packages:
        talk["struck"].append(player_id)
        talk["options"] = [p for p in talk["options"] if p != player_id]
        if talk["options"]:
            rest = _name_list(active, talk["options"])
            talk["thread"].append(_line("them", f"We can't make the numbers work on {name}. Would you move {rest}?",
                                        today))
            talk["stage"] = "opener"
        else:
            talk["thread"].append(_line("them", f"We can't make the numbers work on {name}. We'll keep looking.",
                                        today))
            _close(talk, "no_deal")
        return
    talk.update(stage="offer", chosen=player_id, ladder=packages, step=0,
                asks_left=0 if best else min(asks, len(packages) - 1))
    talk["final"] = best or talk["asks_left"] == 0
    line = _offer_line(active, talk, packages[0], best=talk["final"])
    talk["thread"].append(_line("them", line + (_final_words(offer) if talk["final"] else ""), today))


def _close(talk: dict[str, Any], outcome: str) -> None:
    talk.update(stage="over", outcome=outcome)


def act(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], move: str, payload: dict[str, Any],
        user_id: str, today: str) -> dict[str, Any]:
    """Apply one of your moves to the talk on ``offer`` (stored on the offer as ``talk``) and return the talk. Moves:
    ask_about (player_id), best_offer (player_id, optional), ask_more, not_available (player_id, or all), walk_away.
    Accepting is ``accept_package`` (it needs the league to run the trade)."""
    talk = offer.get("talk") or new_talk(active, save, offer, user_id, today)
    if talk is None:
        raise TalkError("This offer is not a conversation.")
    _open(talk)
    partner = talk["partner_id"]
    abbrev = _abbrev(active, partner)
    player_id = str(payload.get("player_id") or "") or None
    if move in {"ask_about", "best_offer"}:
        player_id = player_id or talk.get("chosen") or talk["subject_id"]
        if player_id not in talk["options"]:
            raise TalkError("That player is not part of these talks.")
        if move == "best_offer":
            talk["thread"].append(_line("you", "Just send your best offer.", today))
        elif talk["kind"] == "buy":
            talk["thread"].append(_line("you", f"What would you give for {_name(active, player_id)}?", today))
        else:
            talk["thread"].append(_line("you", "What would it take?", today))
        _start_offer(active, offer, talk, player_id, user_id, today, best=move == "best_offer")
    elif move == "ask_more":
        if talk["stage"] != "offer":
            raise TalkError("There is no offer on the table yet.")
        talk["thread"].append(_line("you", "You'll have to do better." if talk["kind"] == "buy"
                                    else "That's too much.", today))
        if talk["final"] or talk["asks_left"] <= 0 or talk["step"] >= len(talk["ladder"]) - 1:
            talk["final"] = True
            talk["thread"].append(_line("them", "That's our best offer." + _final_words(offer, again=True), today))
        else:
            talk["step"] += 1
            talk["asks_left"] -= 1
            last = talk["step"] >= len(talk["ladder"]) - 1 or talk["asks_left"] <= 0
            talk["final"] = last
            package = talk["ladder"][talk["step"]]
            line = _offer_line(active, talk, package, best=last)
            talk["thread"].append(_line("them", line + (_final_words(offer) if last else ""), today))
    elif move == "not_available":
        everyone = payload.get("all") or (talk["stage"] == "opener" and not player_id)
        ids = list(talk["options"]) if everyone else [player_id or talk.get("chosen") or talk["subject_id"]]
        remember_not_available(save, partner, ids, today)
        names = _name_list(active, ids, "and")
        if talk["kind"] == "buy":
            talk["thread"].append(_line("you", f"{names} {'is' if len(ids) == 1 else 'are'} not available.", today))
        else:
            talk["thread"].append(_line("you", "Not interested.", today))
        talk["options"] = [p for p in talk["options"] if p not in ids]
        talk["struck"] += ids
        if talk["options"] and talk["kind"] == "buy":
            talk.update(stage="opener", chosen=None, ladder=[], step=0, asks_left=0, final=False)
            talk["thread"].append(_line("them", f"Understood. Would you move {_name_list(active, talk['options'])}?",
                                        today))
        else:
            talk["thread"].append(_line("them", "Understood. We won't ask again for a while.", today))
            _close(talk, "not_available")
    elif move == "walk_away":
        talk["thread"].append(_line("you", "We'll pass.", today))
        talk["thread"].append(_line("them", f"Understood. {abbrev} will keep looking." if talk["kind"] == "buy"
                                    else "Understood. Call us if that changes.", today))
        _close(talk, "walked_away")
    else:
        raise TalkError(f"Unknown move: {move}")
    offer["talk"] = talk
    return talk


def current_package(talk: dict[str, Any]) -> dict[str, Any] | None:
    if talk.get("stage") != "offer" or not talk.get("ladder"):
        return None
    return talk["ladder"][min(talk["step"], len(talk["ladder"]) - 1)]


def fresh_candidate(active: dict[str, Any], package: dict[str, Any], today: str, seed: int) -> dict[str, Any]:
    """The package checked again on today's rosters (the exact deal that runs if you accept it)."""
    tx = _tx()
    return tx.evaluate_trade(active, package["from_team_id"], package["to_team_id"],
                             [{"kind": a["kind"], "value": a["id"]} for a in package["from_assets"]],
                             [{"kind": a["kind"], "value": a["id"]} for a in package["to_assets"]],
                             seed=seed, date=today, context_ready=True)


def moves(talk: dict[str, Any]) -> list[str]:
    """The moves open to you now (the GUI draws exactly these)."""
    stage = talk.get("stage")
    if stage == "opener":
        return ["ask_about", "not_available", "best_offer"]
    if stage == "offer":
        out = ["accept"]
        if not talk.get("final"):
            out.append("ask_more")
        return out + ["not_available", "walk_away"]
    return []
