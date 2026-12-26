"""PASS16: what this signing or trade will stop you doing for the rest of the season, and what it adds in tax.

Worked out on a trial copy of the team, before and after the move, by asking the rules that enforce each thing:
cap_ledger.quote for the exceptions and the hard cap, sign_and_trade's apron test, transactions' trade guardrails, the
tax as the season charges it. A warning only; nothing is written and nothing is blocked. None when the move changes no
limit and no tax. A rule the game does not enforce is never mentioned."""
from __future__ import annotations

from copy import deepcopy
from typing import Any

from . import cap_ledger, keep_both, payroll_room
from .frozen_picks import YEARS_AHEAD

SHOWN = 3                  # limits named on screen; the rest are behind the note
TAX_WORTH_SAYING = 0.5e6   # a smaller change in the bill goes unsaid
# A first-year man: the cheapest player there is, so an exception is "gone" only when nobody at all fits under it.
PROBE = {"id": "cap_consequences_probe", "name": ""}
EXCEPTIONS = ("non_taxpayer_mle", "taxpayer_mle", "bi_annual")


def _money(dollars: float) -> str:
    return f"${dollars / 1e6:.1f}M"


def standing(view: dict[str, Any], save: dict[str, Any], team_id: str, season: str, today: str) -> dict[str, Any]:
    """Where the team stands and what it may still do, each answer from the rule that would refuse it."""
    from .sign_and_trade import over_first_apron
    from .transactions import adds_past_apron, adds_past_hard_cap, default_transaction_model_config, \
        matching_applies, team_current_salary_total
    # Aprons and hard caps go by the ledger's apron payroll, salary matching by the salaries (as the trade check does).
    pay = cap_ledger.team_payroll(view, save, team_id, season, today=today)
    figures = keep_both.figures(view, save, team_id, season, today)
    total = team_current_salary_total(view, team_id)
    ceiling = pay.get("hard_cap")
    triggered = float(ceiling["amount"]) if ceiling else None
    step = 250_001.0      # one dollar more than a trade over the second apron may add
    probe = {**PROBE, "draft_year": int(season[:4])}
    small = float(cap_ledger.minimum_salary(season, 0)) + 200_000
    can = {route: cap_ledger.quote(view, save, team_id, probe, small, 1, season=season, route=route, bird=None,
                                   today=today, payroll=pay)["ok"] for route in (*EXCEPTIONS, "room_mle")}
    apron = float(pay["apron_payroll"])
    can["add_salary"] = not (adds_past_apron(apron, apron + step, season) or adds_past_hard_cap(apron, apron + step, triggered))
    # Matching bites when the trade ends over the tax line; taking back more than it allows adds at least its flat part,
    # so it is gone for good only when even that much would put the team over.
    plus = min(float(default_transaction_model_config()["salary_matching"]["incoming_plus"]), 5_000_000)
    can["big_return"] = not matching_applies(total + plus, season)
    can["combine"] = apron <= pay["lines"]["second_apron"]
    can["sign_and_trade"] = not over_first_apron(apron, pay["lines"])
    return {"can": can, "hard_cap": ceiling, "apron_payroll": apron,
            "second_apron": float(pay["lines"]["second_apron"]), "frozen_year": int(season[:4]) + 1 + YEARS_AHEAD, **{
        "tax_bill": figures["tax_bill"]}}


def _lost(before: dict[str, Any], after: dict[str, Any]) -> list[str]:
    from .transactions import default_transaction_model_config
    gone = {key for key, could in before["can"].items() if could and not after["can"][key]}
    rules = default_transaction_model_config()["salary_matching"]
    words = []
    if "add_salary" in gone:
        words.append("add salary or combine salaries in a trade" if "combine" in gone else "add salary in a trade")
    elif "big_return" in gone:
        words.append(f"take back more than {round(float(rules['incoming_multiplier']) * 100)}% of the salary you send "
                     f"plus {_money(min(float(rules['incoming_plus']), 5_000_000))}")
    if "combine" in gone and "add_salary" not in gone:
        words.append("combine salaries in a trade")
    full, small = "non_taxpayer_mle" in gone, "taxpayer_mle" in gone
    if full and (small or not after["can"]["taxpayer_mle"]):
        words.append("use the mid-level")
    elif full:
        words.append("use the full mid-level")
    elif small:
        words.append("use the taxpayer mid-level")
    # Using cap room swaps the full mid-level for the smaller room one: say so, or it reads as no mid-level at all.
    if (full or small) and after["can"].get("room_mle"):
        words[-1] += " (the room mid-level takes its place)"
    if "sign_and_trade" in gone:
        words.append("take in a player by sign-and-trade")
    if "bi_annual" in gone:
        words.append("use the bi-annual")
    return words


def note(before: dict[str, Any], after: dict[str, Any]) -> dict[str, Any] | None:
    lines: list[str] = []
    cap, had = after["hard_cap"], before["hard_cap"]
    if cap and (not had or float(cap["amount"]) < float(had["amount"])):
        left = float(cap["amount"]) - after["apron_payroll"]
        lines.append(f"Hard cap at {cap_ledger.HARD_CAP_WORDS[cap['level']]} ({_money(float(cap['amount']))}) until "
                     f"June 30. " + (f"{_money(left)} left under it after this." if left >= 0
                                         else f"{_money(-left)} over it after this."))
    over = after["apron_payroll"] >= before["apron_payroll"] and after["apron_payroll"] > after["second_apron"]
    if over:
        # "There" needs something to point at; a line above that names the apron already does.
        named = any("second apron" in line for line in lines)
        word = "Still over" if before["apron_payroll"] > before["second_apron"] else "Over"
        lead = "" if named else f"{word} the second apron. "
        lines.append(f"{lead}Finish the season there and your {after['frozen_year']} first-round pick is frozen.")
    lost = _lost(before, after)
    if lost:
        lines.append("You can no longer: " + ", ".join(lost[:SHOWN]) + ".")
    now, was = after["tax_bill"], before["tax_bill"]
    if abs(now - was) >= TAX_WORTH_SAYING:
        lines.append(f"Tax bill {_money(now)}, {'up' if now > was else 'down'} from {_money(was)}.")
    if not lines:
        return None
    return {"lines": lines, "more": lost[SHOWN:]}


def _today(save: dict[str, Any]) -> str:
    return str((save.get("state") or {}).get("current_date") or "")[:10]


def _trial(save: dict[str, Any]) -> dict[str, Any]:
    return {**save, "cap_ledger": deepcopy(save.get("cap_ledger") or {"version": 1, "seasons": {}})}


def _moved(view: dict[str, Any], save: dict[str, Any], player_id: str, team_id: str) -> tuple[dict, dict]:
    contract = next((c for c in view.get("contracts", []) if str(c.get("player_id")) == player_id), None) or {}
    return payroll_room.hypothetical(view, save, team_id, player_id, list(contract.get("seasons") or []),
                                     contract.get("signed_season"))


def for_signing(active: dict[str, Any], save: dict[str, Any], team_id: str, player: dict[str, Any],
                payment: dict[str, Any] | None) -> dict[str, Any] | None:
    """A free agent signed as ``payment`` (the legal quote's own)."""
    if not payment:
        return None
    today, season = _today(save), str(payment["season"])
    view, after_save = payroll_room.hypothetical(active, _trial(save), team_id, str(player.get("id")),
                                                 cap_ledger.contract_seasons(payment), season)
    cap_ledger.commit(after_save, team_id, str(player.get("id")), payment, today)
    return note(standing(active, save, team_id, season, today),
                standing(view, after_save, team_id, season, today))


def for_sign_and_trade(active: dict[str, Any], save: dict[str, Any], team_id: str,
                       terms: dict[str, Any]) -> dict[str, Any] | None:
    """A legal sign-and-trade (``sign_and_trade.quote``'s terms) that brings the player to ``team_id``."""
    if not terms.get("ok") or terms.get("receiver") != team_id:
        return None
    today, season, pid = _today(save), str(terms["season"]), str(terms["player_id"])
    seasons = [{"season": r["season"], "salary": int(round(r["salary"]))} for r in terms["schedule"]]
    view, after_save = payroll_room.hypothetical(active, _trial(save), team_id, pid, seasons, season)
    for other in terms.get("outgoing_ids") or []:
        view, after_save = _moved(view, after_save, str(other), str(terms["sender"]))
    if terms.get("via_room"):
        cap_ledger.commit(after_save, team_id, pid, {"route": "cap_room", "season": season, "years": len(seasons),
                                                     "amount": terms["salary"], "salary": terms["salary"]}, today)
    cap_ledger.trigger_hard_cap(after_save, team_id, season, "first_apron", "receiving a sign-and-trade", today)
    return note(standing(active, save, team_id, season, today),
                standing(view, after_save, team_id, season, today))


def for_trade(active: dict[str, Any], save: dict[str, Any], team_id: str,
              candidate: dict[str, Any]) -> dict[str, Any] | None:
    """A trade: the players leave and arrive, and adding salaries together hard caps at the second apron."""
    from .transactions import teams_that_combine, trade_team_flows
    today, season = _today(save), cap_ledger.cap_year(save)
    view, after_save = active, save
    moved = False
    for tid, outgoing, incoming in trade_team_flows(candidate):
        if tid != team_id:
            continue
        others = {a["id"]: other for other, _out, into in trade_team_flows(candidate) if other != team_id
                  for a in into if a.get("kind") == "player"}
        for asset in outgoing:
            if asset.get("kind") == "player" and asset["id"] in others:
                view, after_save = _moved(view, after_save, str(asset["id"]), others[asset["id"]])
                moved = True
        for asset in incoming:
            if asset.get("kind") == "player":
                view, after_save = _moved(view, after_save, str(asset["id"]), team_id)
                moved = True
    if not moved:
        return None
    if team_id in teams_that_combine(active, candidate):
        after_save = _trial(after_save)
        cap_ledger.trigger_hard_cap(after_save, team_id, season, "second_apron", "combining salaries in a trade", today)
    return note(standing(active, save, team_id, season, today),
                standing(view, after_save, team_id, season, today))
